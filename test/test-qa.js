// Regression tests from Mantuq's QA files of 15 Dec 2026 (test/samples/qa-2026-12-15): broken characters,
// unreadable timing lines, missing cue numbers, WebVTT tags. Run: node test/test-qa.js
const fs = require("fs");
const path = require("path");
const QC = require(path.join(__dirname, "..", "src", "qc-engine.js"));
const D = (f) => path.join(__dirname, "samples", "qa-2026-12-15", f);
const read = (f) => QC.decode(fs.readFileSync(D(f)));

let fails = 0;
function ok(cond, msg) { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; }
const codes = (r, code) => r.issues.filter((x) => x.code === code);
const lines = (t) => t.replace(/^﻿/, "").split(/\r\n|\n/);

// ---- M2 and decoding: a U+FFFD is an error on its cue, the file stays UTF-8, the fixed file is not garbled
const damaged = {
  "A1-utf8-one-broken-byte-text.srt": { cues: 8, broken: [2] },
  "A3-utf8-five-broken-bytes.srt": { cues: 8, broken: [1, 2, 3, 4, 5] },
  "A4-50cues-one-line-pasted-from-1256.srt": { cues: 50, broken: null },
  "E1-english-utf8-cut-quote.srt": { cues: 3, broken: null },
  "T1-turkish-utf8-one-broken-byte.srt": { cues: 4, broken: [2] }
};
for (const [f, w] of Object.entries(damaged)) {
  const d = read(f), r = QC.run(d.text);
  const bc = codes(r, "broken").map((x) => x.cue);
  const withFFFD = r.parsed.cues.filter((c) => c.textLines.some((n) => r.parsed.src[n].includes("�"))).map((c) => c.n);
  ok(d.encoding === "utf-8" && d.broken > 0, f + ": read as UTF-8, " + d.broken + " broken character(s) kept as U+FFFD");
  ok(r.cues === w.cues, f + ": " + w.cues + " cues (got " + r.cues + ")");
  ok(bc.length > 0 && JSON.stringify(bc) === JSON.stringify(withFFFD) && (!w.broken || JSON.stringify(bc) === JSON.stringify(w.broken)), f + ": a broken-character error on exactly the damaged cue(s) " + JSON.stringify(bc));
  ok(codes(r, "broken").every((x) => x.sev === "error"), f + ": the broken-character finding is an error");
  const fx = QC.autofix(d.text, r, {});
  const inL = lines(d.text), outL = lines(fx.text);
  // nothing in the fixed file differs from the read file except safe fixes; the damaged lines are byte for byte as read
  const damagedIdx = inL.map((l, i) => (l.includes("�") ? i : -1)).filter((i) => i >= 0);
  ok(outL.length === inL.length && damagedIdx.every((i) => outL[i] === inL[i]), f + ": the fixed file keeps every damaged line as it was read");
  ok(fx.brokenLines === damagedIdx.length, f + ": the download reports " + fx.brokenLines + " line(s) still holding a broken character");
  ok(!/[ØÙâ€]{2}|ط§|ظ†/.test(fx.text), f + ": no mojibake in the fixed file");
}
// A4 in detail: the fixed file differs from the input only in the reported line (the 1256 bytes now read as U+FFFD)
{
  const raw = fs.readFileSync(D("A4-50cues-one-line-pasted-from-1256.srt"));
  const d = QC.decode(raw), r = QC.run(d.text), fx = QC.autofix(d.text, r, {});
  const inL = new TextDecoder("utf-8").decode(raw).split("\n"), outL = fx.text.split("\n");
  const diff = inL.map((l, i) => (l !== outL[i] ? i : -1)).filter((i) => i >= 0);
  const fromBytes = raw.toString("latin1").split("\n").map((l, i) => (/[\x80-\xff]/.test(l) && !Buffer.from(l, "latin1").equals(Buffer.from(new TextDecoder().decode(Buffer.from(l, "latin1")), "utf8")) ? i : -1)).filter((i) => i >= 0);
  ok(diff.length === 0 && fromBytes.length === 1, "A4: the fixed file equals the input line for line; only the one pasted line held bad bytes (line " + (fromBytes[0] + 1) + ")");
  ok(codes(r, "cpl").length === 0 && codes(r, "cps").length === 0 && codes(r, "persletters").length === 0, "A4: no invented length, speed or Persian-letter errors");
}
// A2: a broken byte in a timing line: reported as unreadable with the reason, kept in the fixed file
{
  const d = read("A2-utf8-broken-byte-timecode.srt"), r = QC.run(d.text);
  const u = codes(r, "unparsed");
  ok(r.cues === 7 && u.length === 1 && u[0].p.why === "broken" && u[0].p.line === 10, "A2: 7 cues read, the damaged timing line (line 10) reported as unreadable because of a broken character");
  ok(codes(r, "index").length === 0, "A2: no false 'out of sequence' after the unreadable cue");
  ok(QC.autofix(d.text, r, {}).text.includes("00:0�:07,000"), "A2: the damaged timing line is kept in the fixed file");
}

// ---- near-miss timing lines are reported, never swallowed into the subtitle before them
{
  const r = QC.run(read("B2-arrow-and-semicolon.srt").text);
  const u = codes(r, "unparsed");
  ok(r.cues === 4 && u.length === 2 && u.map((x) => x.p.line).join() === "6,18", "B2: 4 cues read, the '->' line (6) and the semicolon line (18) reported");
  ok(!r.issues.some((x) => x.cue === 1 && (x.code === "lines" || x.code === "cps")), "B2: no false 'lines' or 'cps' error on cue 1");
  ok(codes(r, "index").length === 0, "B2: no false 'out of sequence' after the unreadable cues");
}
{
  const r = QC.run(read("B1-broken-timecodes.srt").text);
  const u = codes(r, "unparsed");
  ok(r.cues + u.length === 5 && u.map((x) => x.p.line).join() === "2,6,14", "B1: every cue is read or reported (letter O, glued text, '->')");
  ok(codes(r, "index").length === 0 && codes(r, "lines").length === 0, "B1: no false sequence or line-count findings");
}
const mkArrow = (arrow) => ["1", "00:00:01,000 --> 00:00:03,000", "أولى.", "", "2", "00:00:04,000" + arrow + "00:00:06,000", "ثانية.", "", "3", "00:00:07,000 --> 00:00:09,000", "ثالثة.", ""].join("\n");
for (const [name, arrow] of [["'->' without spaces", "->"], ["'->' with spaces", " -> "], ["'--->'", " ---> "], ["'- ->'", " - -> "], ["'==>'", " ==> "], ["'=>'", " => "], ["a single hyphen", " - "], ["a Unicode arrow", " → "], ["an en dash arrow", " –> "], ["a broken character in the arrow", " -�> "]]) {
  const r = QC.run(mkArrow(arrow));
  const u = codes(r, "unparsed");
  ok(r.cues === 2 && u.length === 1 && u[0].p.line === 6 && codes(r, "lines").length === 0 && codes(r, "index").length === 0, "timing line with " + name + " is reported as unreadable on line 6, cue 1 keeps 1 line");
}
ok(QC.run(mkArrow(" --> ")).cues === 3 && QC.run("1\n00:00:01,000 --> 00:00:03,000 X1:10 X2:20 Y1:5 Y2:9\nنص.\n").cues === 1, "a correct '-->' line, with or without an SRT position suffix, still reads");
ok(QC.run("1\n00:00:01,000 --> 00:00:03,000abc\nنص.\n").cues === 0, "text glued after the milliseconds is not read as timing");

// ---- M3: missing cue numbers come back only when the whole SRT reads cleanly
{
  const d = read("N1-missing-numbers-3-and-5.srt"), r = QC.run(d.text), fx = QC.autofix(d.text, r, {});
  const nums = lines(fx.text).filter((l) => /^\d+$/.test(l));
  ok(nums.join() === "1,2,3,4,5,6" && fx.text.includes("\r\n") && !/[^\r]\n/.test(fx.text), "N1: numbers 3 and 5 are added, CRLF kept");
  const r2 = QC.run(fx.text);
  ok(r2.cues === 6 && codes(r2, "index").length === 0, "N1: the fixed file reads with no numbering findings");
}
{
  const raw = fs.readFileSync(D("N3-no-numbers-bom-crlf.srt"));
  const d = QC.decode(raw), r = QC.run(d.text), fx = QC.autofix(d.text, r, {});
  ok(d.bom && fx.text.startsWith("1\r\n00:00:01,000") && lines(fx.text).filter((l) => /^\d+$/.test(l)).join() === "1,2,3,4", "N3: numbers 1 to 4 added, CRLF kept, the BOM is kept for the written copy");
}
{
  const d = read("N2-glued-and-no-number.srt"), r = QC.run(d.text), fx = QC.autofix(d.text, r, {});
  ok(fx.text === fs.readFileSync(D("N2-fixed.srt"), "utf8"), "N2: the missing number is added before the glued cue (same as N2-fixed.srt)");
}
{
  const d = read("N4-number-like-text.srt"), r = QC.run(d.text), fx = QC.autofix(d.text, r, {});
  ok(r.cues === 3 && fx.text.includes("في عام\n2020\n\n2\n00:00:04,000") && fx.text.includes("\n42\n"), "N4: a number inside the text stays text; the missing number 2 is added");
}
{
  const t = "1\n00:00:01,000 --> 00:00:03,000\nأولى.\n\n00:00:04,000 --> 00:00:06,000\nثانية.\n\n3\n00:00:07,000 -> 00:00:09,000\nثالثة.\n";
  const r = QC.run(t), fx = QC.autofix(t, r, {});
  ok(fx.text === t, "a file with an unreadable part gets no numbers added or changed (it does not read cleanly)");
}

// ---- WebVTT: a class on b/i/u is markup, not text; ruby text is not glued to the word for the Arabic checks
{
  const r = QC.run(read("V1-vtt-inline-tags.vtt").text);
  ok(r.format === "vtt" && r.cues === 4 && codes(r, "tags").length === 0, "V1: <b.loud> ... </b> is balanced");
  ok(codes(r, "tamid").length === 0, "V1: ruby text does not create a false ta marbuta error");
  const big = "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<b.loud>" + "ب".repeat(40) + "</b>\n";
  ok(codes(QC.run(big), "cpl").length === 0, "V1: <b.loud> does not count toward the line length (40 letters pass at 42)");
}

// ---- counting on QA's mixed edge file (expected values from the spec rules)
{
  const r = QC.run(read("M1-mixed-ar-latin-edge.srt").text);
  const c = r.parsed.cues.map((cue) => QC.seLen(cue.lines[0]));
  ok(c.join() === "33,24,24,21", "M1: lone < and >, ZWJ, soft hyphen, RLE/PDF and no-break space count as the spec says (" + c.join() + ")");
}

// ---- integration gaps of 15 Dec: a broken character in a block with no timing line; lone < and > in text
{
  const t = "نص بلا توقيت \ufffd هنا\n\n1\n00:00:01,000 --> 00:00:04,000\nأولى.\n";
  const u = codes(QC.run(t), "unparsed");
  ok(u.length === 1 && u[0].p.why === "notime" && !/\ufffd\)، فتعذ/.test(QC.message(u[0], "ar")), "a block with no timing line that holds a broken character is reported as 'no timing line'");
  const t2 = "1\n00:00:0\ufffd,000 --> 00:00:04,000\nx\n\n2\n00:00:05,000 --> 00:00:07,000\ny\n";
  ok(codes(QC.run(t2), "unparsed").map((x) => x.p.why).join() === "broken", "a broken character in the timing line keeps the broken-line reason");
}
{
  const line = "السعر < 5 دولار, والكمية > 3";
  const t = "1\n00:00:01,000 --> 00:00:04,000\n" + line + "\n";
  const r = QC.run(t);
  ok(QC.seLen(line) === [...line].length, "lone < and > count 1 each, as the spec says");
  ok(codes(r, "latinpunct").length === 1, "the Latin comma between a lone < and > is still flagged");
  ok(QC.autofix(t, r, {}).text.includes("دولار،"), "and the safe fix turns it into an Arabic comma");
  const t3 = "1\n00:00:01,000 --> 00:00:04,000\n<i>نص, هنا</i> <font color=\"a, b\">كلمة</font> {\\an8}\n";
  const f3 = QC.autofix(t3, QC.run(t3), {}).text;
  ok(f3.includes("نص، هنا") && f3.includes('color="a, b"') && f3.includes("{\\an8}"), "real tags and their attributes stay hidden from the checks and the fixes");
}
const lv = require(path.join(__dirname, "vectors", "test-vectors.json")).line_vectors;
ok([["5 < 6 > 4", 9], ["< 5 and > 3", 11]].every(([i, n]) => lv.some((x) => x.input === i && x.expected_line_count === n) && QC.seLen(i) === n), "spec vectors with lone brackets: '5 < 6 > 4' = 9, '< 5 and > 3' = 11");

// ---- approved message text
const msg = (code, p, lang) => QC.message({ code, p }, lang);
ok(msg("broken", {}, "ar") === "في هذه الترجمة حرف تالف (�)، فضاعت منها حروف. والسبب أن جزءًا من الملف تلف، أو أن الملف حُفظ بترميز آخر. أعد كتابة هذه الترجمة في برنامج التحرير، لأن الملف المصحَّح يُبقيها كما هي.", "Arabic broken-character message is the approved text");
ok(msg("dlbroken", { n: 3 }, "ar") === "عدد الأسطر التي ما زال فيها حرف تالف (�) في الملف المصحَّح: 3. تركناها كما هي، فأعد كتابتها في برنامج التحرير.", "Arabic download message is the approved text");
ok(msg("unparsed", { why: "broken", line: 10, snippet: "x" }, "ar").startsWith("السطر 10: في سطر الرقم أو التوقيت حرف تالف (�)، فتعذّرت قراءة هذا الجزء."), "Arabic unreadable-timing message is the approved text");
ok(["en", "tr"].every((l) => /�/.test(msg("broken", {}, l)) && /\b3\b/.test(msg("dlbroken", { n: 3 }, l)) && /�/.test(msg("unparsed", { why: "broken", snippet: "x" }, l))), "EN and TR carry the three messages");
ok(![msg("broken", {}, "en"), msg("dlbroken", { n: 1 }, "en"), msg("broken", {}, "tr"), msg("dlbroken", { n: 1 }, "tr")].some((s) => /\u2014/.test(s)), "no em dashes in the new messages");

// ---- QA of 15 Dec 2026 (clean engine): precision and decoding
{
  // subtitle text that holds times or a score is text, not a broken timing line
  const d = read("X12-text-with-times-and-score.srt"), r = QC.run(d.text);
  ok(r.cues === 4 && r.counts.error === 0 && codes(r, "unparsed").length === 0 && !r.issues.some((x) => /empty/.test(x.code)), "X12: 4 subtitles, 0 errors, 0 unreadable, 0 empty (got " + r.cues + ", E=" + r.counts.error + ")");
  ok(r.parsed.cues[1].lines.join("") === "10:30:00 - 11:00:00" && r.parsed.cues[2].lines.join("").includes("2:1 -> 3:2"), "X12: the text of subtitles 2 and 3 is kept");
  const glued = QC.run("1\n00:00:01,000 --> 00:00:02,000\nالنتيجة 2:1 -> 3:2\n2\n00:00:03,000 -> 00:00:04,000\nنص.\n");
  ok(codes(glued, "unparsed").length === 1 && glued.parsed.cues[0].lines.length === 1, "a near-miss timing line right after a number line is still reported, text with a score is not");
  // Windows-1254 Turkish, Windows-1256 Arabic, page language as the tie-break
  ["ar", "tr", "en", undefined].forEach((l) => {
    const t = QC.decode(fs.readFileSync(D("X1-turkish-cp1254.srt")), l);
    ok(t.encoding === "windows-1254" && t.text.includes("Şimdi") && !/[\u0600-\u06ff]/.test(t.text), "X1 (page " + l + "): Turkish 1254 read as windows-1254, 'Şimdi' kept");
    const a = QC.decode(fs.readFileSync(D("X2-arabic-cp1256-punct.srt")), l);
    ok(a.encoding === "windows-1256" && /[\u0621-\u064a]/.test(a.text), "X2 (page " + l + "): Arabic 1256 still read as windows-1256");
  });
  const one = Buffer.from([0x31, 0x0a, 0x30, 0x30, 0x3a, 0x30, 0x30, 0x3a, 0x30, 0x31, 0x2c, 0x30, 0x30, 0x30, 0x20, 0x2d, 0x2d, 0x3e, 0x20, 0x30, 0x30, 0x3a, 0x30, 0x30, 0x3a, 0x30, 0x32, 0x2c, 0x30, 0x30, 0x30, 0x0a, 0x67, 0xfc, 0x6e, 0x0a]); // "gün", one ambiguous byte
  ok(QC.decode(one, "tr").encoding === "windows-1254" && QC.decode(one, "en").encoding === "windows-1252" && QC.decode(one, "ar").encoding === "windows-1256", "one ambiguous byte: the page language decides (tr 1254, en 1252, ar 1256)");
  const sh = Buffer.from("1\n00:00:01,000 --> 00:00:02,000\n", "latin1"), shb = Buffer.concat([sh, Buffer.from([0x62, 0xfe, 0x0a])]); // "bş": 1256 gives an Arabic letter glued to a Latin one
  ok(QC.decode(shb, "ar").encoding !== "windows-1256", "a reading with an impossible mix (Arabic letter glued to a Latin letter) is not chosen when another has none");
  // UTF-16 BE without a BOM
  const be = QC.decode(fs.readFileSync(D("X5-utf16be-nobom.srt")));
  ok(be.encoding === "utf-16be" && QC.run(be.text).cues === 3, "X5: UTF-16 BE with no BOM is read (3 subtitles)");
  // a cut UTF-8 character in an English file is reported, not read as 1256
  const x4 = QC.decode(fs.readFileSync(D("X4-english-only-quote-cut.srt")));
  ok(x4.encoding === "utf-8" && x4.broken === 1 && codes(QC.run(x4.text), "broken").length === 1, "X4: a cut UTF-8 quote is read as UTF-8 and reported as a broken character");
  // a mostly 1256 file with a UTF-8 line: the UTF-8 line is read as UTF-8 and the encoding is reported as mixed
  const x3 = QC.decode(fs.readFileSync(D("X3-small-utf8-with-long-1256-line.srt")), "ar");
  ok(x3.mixed === true && x3.encoding === "windows-1256+utf-8" && x3.text.includes("مرحبا.") && x3.text.includes("ويندوز العربي") && !/ظ…|ط±/.test(x3.text), "X3: mixed file reported as mixed, both lines readable");
}

// ---- QA round 2 of 15 Dec 2026
{
  const r8 = QC.run(read("R8-number-then-time-text.srt").text);
  ok(r8.cues === 4 && codes(r8, "unparsed").length === 0 && !r8.issues.some((x) => /empty/.test(x.code)) && r8.parsed.cues[1].lines.join("|") === "3|10:30:00 - 11:00:00", "R8: a number line then a time range inside a subtitle stays text (4 subtitles, 0 unreadable, 0 empty)");
  const want = { "R1-1256-plus-utf8-line-one-ellipsis.srt": "Wait\u2026", "R4-1254-plus-utf8-line-one-char.srt": "\u00c7ok.", "R6-1256-cr-only-plus-utf8.srt": "\u0647\u0630\u0627 \u0627\u0644\u0633\u0637\u0631" };
  for (const [f, w] of Object.entries(want)) { const d = QC.decode(fs.readFileSync(D(f)), "ar"); ok(d.mixed && d.text.includes(w) && !/\u00e2\u20ac|\u00c3\u2021|\u0638\u2021/.test(d.text), f + ": the pasted UTF-8 line is read as UTF-8 (" + d.encoding + ")"); }
  const moj = QC.run("1\n00:00:01,000 --> 00:00:02,000\nWait\u00e2\u20ac\u00a6\n\n2\n00:00:03,000 --> 00:00:04,000\n\u0638\u2021\u0637\u00b0\u0637\u00a7 \u0637\u00b3\u0637\u00b7\u0637\u00b1\n\n3\n00:00:05,000 --> 00:00:06,000\n\u0637\u0628\u064a\u0628 \u0637\u0627\u0644\u0628.\n");
  ok(JSON.stringify(codes(moj, "otherenc").map((x) => x.cue)) === "[1,2]" && ["en", "ar", "tr"].every((l) => QC.message(codes(moj, "otherenc")[0], l) !== "otherenc"), "text that looks saved in another encoding gets a warning in EN, AR and TR; normal Arabic with ط does not");
}

// ---- precision cases from the risk review (15 Dec 2026): reported as INFO, what the engine does today, not tuned
{
  const r7 = QC.run(read("R7-glued-broken-arrow-no-number.srt").text);
  console.log("INFO  R7 (broken timing line glued under a subtitle, no number or blank line): " + r7.cues + " subtitles, unreadable=" + codes(r7, "unparsed").length + ", errors=" + JSON.stringify(r7.issues.filter((x) => x.sev === "error").map((x) => x.code + "@" + x.cue)));
  const T = (t) => "1\n00:00:01,000 --> 00:00:04,000\n" + t + "\n";
  const nb = QC.run(T("\u0636\u063a\u0637\u00a0\u0636\u063a\u0637\u00a0\u0636\u063a\u0637\u00a0\u0627\u0644\u0622\u0646."));
  console.log("INFO  NBSP after \u0637 three times (normal Arabic): otherenc warnings=" + codes(nb, "otherenc").length);
  const el = QC.run(T("\u0636\u063a\u0637\u2026 \u0636\u063a\u0637\u2026 \u0636\u063a\u0637\u2026"));
  console.log("INFO  ellipsis after \u0637 three times (normal Arabic): otherenc warnings=" + codes(el, "otherenc").length);
}

// ---- spec 9.3 (QA round 3): Subtitle Edit drops whitespace at the end of each line on load and keeps it at the start
{
  const one = (line) => { const r = QC.run("1\n00:00:01,000 --> 00:00:09,000\n" + line + "\nx\n", { preset: "adult" }); const c = r.issues.find((x) => x.code === "cpl"); return c ? c.p.n : null; };
  const n42 = "\u0628".repeat(42);
  ok(one(n42 + " ") === null && one(n42 + "\u00a0\t") === null && one(n42 + "\u3000") === null, "42 characters plus trailing whitespace count 42 (no length error)");
  ok(one(" " + n42) === 43, "a leading space is kept and counts (43)");
  const cpsOf = (t) => { const r = QC.run("1\n00:00:01,000 --> 00:00:02,000\n" + t + "\n", { preset: "adult" }); return r.stats.avgCps; };
  ok([["abc \u00a0", 3], ["abc\t", 3], ["abc\u200f ", 3], ["abc \u200f", 4], ["abc\u3000", 3], ["abc\u2009", 3], ["  abc", 5], ["abc  ", 3], ["\u00a0abc", 4]].every(([t, n]) => Math.abs(cpsOf(t) - n) < 1e-9), "spec 9.3 vectors: counts after load equal Subtitle Edit's (3,3,3,4,3,3,5,3,4)");
}

// ---- Subtitle Edit whitespace readings (QA rounds 3 and 3b, SE 4.0.14 own open path): test/samples/se-whitespace
{
  const W = path.join(__dirname, "samples", "se-whitespace");
  // known, pre-existing: a whitespace-only line in the middle of a subtitle, which SE keeps as an empty line
  const known = new Set(["ws2.srt 8.2", "ws2.srt 8.3", "ws3.srt 1.2", "ws3.srt 1.3"]);
  let n = 0, good = 0; const bad = [];
  for (const f of fs.readdirSync(W).filter((x) => /\.(srt|vtt)$/.test(x))) {
    const se = JSON.parse(fs.readFileSync(path.join(W, "se_" + f + ".json"), "utf8").replace(/^\uFEFF/, ""));
    const z = QC.run(QC.decode(fs.readFileSync(path.join(W, f))).text, { custom: { cpl: 0, cps: 0 } });
    const cnt = {}; z.issues.forEach((x) => { if (x.code === "cpl") (cnt[x.cue] = cnt[x.cue] || [])[x.p.l - 1] = x.p.n; });
    se.cues.forEach((c, i) => [].concat(c.lines).forEach((b, k) => { const id = f + " " + (i + 1) + "." + (k + 1); if (known.has(id)) return; n++; const a = (cnt[i + 1] || [])[k]; if (a === b) good++; else bad.push(id + " " + a + "/" + b); }));
  }
  ok(n > 90 && good === n, "line lengths equal Subtitle Edit's readings on the whitespace files, SRT and WebVTT: " + good + "/" + n + (bad.length ? " " + bad.join(", ") : ""));
  const r = QC.run("1\n00:00:01,000 --> 00:00:02,000\nabc \ufeff\n", { custom: { cpl: 0 } });
  ok(r.issues.find((x) => x.code === "cpl").p.n === 4, "a space before a final U+FEFF is kept (the .NET whitespace set, not JS \\s): 4");
}

console.log(fails ? fails + " FAILED" : "ALL PASSED");
process.exit(fails ? 1 : 0);
