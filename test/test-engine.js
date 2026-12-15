// Tests the QC engine against the sample files. Run: node test/test-engine.js (or npm test)
const fs = require("fs");
const path = require("path");
const QC = require(path.join(__dirname, "..", "src", "qc-engine.js"));
const S = (f) => path.join(__dirname, "samples", f);

let fails = 0;
function ok(cond, msg) { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; }
function decode(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder("windows-1256").decode(buf); }
}
const has = (r, cue, code) => r.issues.some((x) => x.cue === cue && x.code === code);
const hasFile = (r, code) => r.issues.some((x) => x.cue === null && x.code === code);

// character counting matches Subtitle Edit
ok(QC.seLen("جراحةً") === 5, "seLen ignores tanween (جراحةً = 5)");
ok(QC.seLen("<i>abc</i>") === 3, "seLen strips tags");
ok(QC.seLen("‏نص") === 2, "seLen ignores RLM");

// clean file
const clean = QC.run(decode(fs.readFileSync(S("clean_ar.srt"))));
ok(clean.cues === 6, "clean: 6 cues parsed");
ok(clean.counts.error === 0 && clean.counts.warn === 0, "clean: no errors or warnings (got " + JSON.stringify(clean.counts) + ")");
if (clean.issues.length) console.log(clean.issues);

// legacy encoding
const cp = QC.run(decode(fs.readFileSync(S("clean_ar_cp1256.srt"))));
ok(cp.cues === 6 && cp.counts.error === 0, "cp1256 file decodes and passes");

// error file: every planted problem is found
const text = decode(fs.readFileSync(S("errors_ar.srt")));
const r = QC.run(text);
ok(r.cues === 21, "errors: 21 cues parsed (got " + r.cues + ")");
const expect = [
  [1, "short"], [1, "hamza"], [1, "gap"], [2, "hamza"], [2, "latinpunct"], [2, "overlap"],
  [3, "hamza"], [3, "tamarbuta"], [4, "cpl"], [4, "cps"], [4, "repeat"], [5, "tatweel"], [5, "lines"],
  [6, "digitsmix"], [7, "leadpunct"], [8, "hamza"], [8, "spacebefore"], [9, "maqsura"], [10, "persletters"],
  [11, "empty"], [12, "negdur"], [13, "index"], [13, "long"], [14, "tags"], [15, "bidi"], [17, "dotlessya"],
  [18, "unneeded2"], [19, "trailingdash"], [21, "hamzarev"]
];
expect.forEach(([c, code]) => ok(has(r, c, code), "errors: cue " + c + " flags " + code));
ok(hasFile(r, "tanween"), "errors: file-level tanween placement mix");
ok(!has(r, 20, "tamarbuta?"), "errors: one sure ta marbuta error does not switch on ta marbuta guesses");
ok(hasFile(r, "digitsfile"), "errors: file-level digit mix");
ok(!r.issues.some((x) => x.cue === 21 && x.code === "tamarbuta?"), "errors: no false ta marbuta on الأمر");

// VTT
const v = QC.run(decode(fs.readFileSync(S("sample_ar.vtt"))));
ok(v.format === "vtt" && v.cues === 3, "vtt: 3 cues parsed");
ok(has(v, 2, "latinpunct") && has(v, 3, "tamarbuta") && has(v, 2, "gap"), "vtt: punctuation, ta marbuta and gap found");

// presets change the result
const kids = QC.run(text, { preset: "children" });
const stream = QC.run(text, { preset: "streamAr" });
ok(kids.issues.filter((x) => x.code === "cps").length >= stream.issues.filter((x) => x.code === "cps").length, "presets: children flags at least as many cps issues as streaming 20 cps");
// reading-speed default: adult 20 cps, 17 cps a selectable client option, children 13 cps
ok(QC.PRESETS.adult.cps === 20 && QC.PRESETS.adult17.cps === 17 && QC.PRESETS.children.cps === 13, "presets: adult is 20 cps, adult17 is 17 cps, children is 13 cps");
ok(Object.keys(QC.PRESETS)[0] === "adult", "presets: adult (20 cps) is the first and so the default option");
const a20 = QC.run(text, { preset: "adult" }), a17 = QC.run(text, { preset: "adult17" });
ok(a17.issues.filter((x) => x.code === "cps").length >= a20.issues.filter((x) => x.code === "cps").length, "presets: the 17 cps option flags at least as many cps issues as the 20 cps default");
ok(["ar", "tr"].every((l) => /20/.test(QC.presetLabel("adult", l)) && /17/.test(QC.presetLabel("adult17", l))), "presets: AR and TR labels carry 20 for adult and 17 for the option");

// auto-fix removes the safe issues and keeps timing
const fixed = QC.autofix(text, r, { digits: "western" });
const r2 = QC.run(fixed.text);
["latinpunct", "persletters", "tatweel", "digitsmix"].forEach((code) =>
  ok(!r2.issues.some((x) => x.code === code), "autofix: no " + code + " left"));
// spellings are suggestions only: the download never rewrites them (كانت must never become كأنت)
["hamza", "maqsura", "tamarbuta"].forEach((code) =>
  ok(r2.issues.some((x) => x.code === code), "autofix leaves " + code + " for the user to decide"));
ok(r2.cues === r.cues - 0 && !r2.issues.some((x) => x.code === "index"), "autofix: same cues, numbering repaired");
ok(!/أنا هنا/.test(fixed.text) && !/إلى المدرسة/.test(fixed.text), "autofix: spellings are not rewritten in the file");
ok(r2.issues.some((x) => x.code === "overlap"), "autofix: does not touch timing (overlap still reported)");

// regression tests
const mk = (lines) => lines.map((t, i) => [t[0], QC.fmt(1 + i * 3) + " --> " + QC.fmt(3.5 + i * 3), t[1], ""].join("\n")).join("\n");
const rw = QC.run(mk([[1, "رجل واحد آمن بالفكرة."], [2, "الواحد منا يحتاج إلى صبر."]]));
ok(!rw.issues.some((x) => x.code === "hamza"), "واحد is not read as و + أحد (no false hamza)");
const rj = QC.run(mk([[1, "بدأت القصة."], [2, "ثم انتهت."], [7, "ثم عادت."], [4, "وانتهت."], [5, "النهاية."]]));
ok(rj.issues.filter((x) => x.code === "index").length === 1 && has(rj, 3, "index"), "one wrong cue number is reported once, not on every cue after it");

const r42 = QC.run(mk([[1, "لا أصدق أنك فعلت بي هذا\nبعد كل ما مررنا به."]]));
ok(!r42.issues.some((x) => x.code === "unneeded2"), "23 + 19 characters is 43 on one line with the space, so no 'fits on one line' note");

// the fixed file must never lose or change anything it should not
const fixOf = (txt) => QC.autofix(txt, QC.run(txt), { digits: "" }).text;
const frames = "1\r\n00:00:01,000 --> 00:00:03,000\r\nأولى.\r\n\r\n2\r\n00:00:04:12 --> 00:00:06:00\r\nثانية بالإطارات.\r\n\r\n3\r\n00:00:07,000 --> 00:00:09,000\r\nثالثة.\r\n";
ok(fixOf(frames) === frames, "a cue timed in frames is kept, unchanged, in the fixed file");
const rf = QC.run(frames);
ok(rf.issues.some((x) => x.code === "unparsed" && x.p.line === 6 && x.p.why === "frames"), "the frames cue is reported with its line number and the reason");
const spaced = "1\n00:00:01,000 --> 00:00:04,000\nالسطر الأول\n \nالسطر بعد سطر المسافة\n\n2\n00:00:05,000 --> 00:00:07,000\nنص.\n";
const rs = QC.run(spaced);
ok(rs.cues === 2 && has(rs, 1, "blankline") && !rs.issues.some((x) => x.code === "empty" || x.code === "unparsed"), "a space-only line inside a cue does not split it, and is reported");
ok(fixOf(spaced).includes("السطر بعد سطر المسافة"), "text after a space-only line is kept in the fixed file");
const glued = "1\n00:00:01,000 --> 00:00:03,000\nأولى.\n2\n00:00:04,000 --> 00:00:06,000\nثانية.\n";
const rg = QC.run(glued);
ok(rg.cues === 2 && has(rg, 2, "noblank") && rg.issues.filter((x) => x.code === "cps" || x.code === "lines").length === 0, "a missing blank line is reported as that, not as 4 lines and high cps");
const punct = "1\n00:00:01,000 --> 00:00:05,000\nدفع 1,000 دولار, ثم سأل: What? لماذا?\n\n2\n00:00:06,000 --> 00:00:09,000\n{\\pos(10,20)}<font face=\"Arial, sans\">نص, هنا</font>\n";
const fp = fixOf(punct);
ok(fp.includes("1,000") && fp.includes("What?") && fp.includes("{\\pos(10,20)}") && fp.includes('face="Arial, sans"'), "numbers, English, tags and attributes keep their Latin punctuation");
ok(fp.includes("دولار،") && fp.includes("لماذا؟") && fp.includes("نص، هنا"), "Latin , and ? right after Arabic become ، and ؟");
const vtt = "WEBVTT\nKind: captions\nLanguage: ar\n\nSTYLE\n::cue { color: white }\n\nc1\n00:00:01.000 --> 00:00:03.000 align:start line:10%\nمرحبا,  بكم\n";
const fv = fixOf(vtt);
ok(fv.startsWith("WEBVTT\nKind: captions\nLanguage: ar\n\nSTYLE\n::cue { color: white }\n\nc1\n00:00:01.000 --> 00:00:03.000 align:start line:10%\n"), "VTT headers, style block, cue ids and cue settings are kept");
ok(fv.endsWith("مرحبا، بكم\n"), "VTT text is fixed in place");
const tat = "1\n00:00:01,000 --> 00:00:04,000\nجـــميل ـ وهذا ممتد\n";
const ft = fixOf(tat);
ok(ft.includes("جميل ـ وهذا") && !/ {2}/.test(ft), "tatweel inside a word is removed, a tatweel used as a dash stays, no double spaces");
const cleanTxt = decode(fs.readFileSync(S("clean_ar.srt")));
ok(fixOf(cleanTxt) === cleanTxt.replace(/^﻿/, ""), "a clean file comes back byte for byte unchanged");
ok(QC.run("1\n100:00:01,000 --> 100:00:03,000\nنص طويل المدة.\n").cues === 1, "timecodes of 100 hours or more are read");

// كانت is not ك + أنت: real words that look like a prefix + a hamza word are never flagged or changed.
// Synthetic sentences written for this test.
const realWords = [
  [1, "كانت الشمس مشرقة في ذلك الصباح."], [2, "كانا صديقين منذ الطفولة."], [3, "قال لي: بكام الكيلو النهارده؟"],
  [4, "قالت باي وأغلقت الباب."], [5, "الموضوع باين من الأول."], [6, "حرف اللام في أول الكلمة."],
  [7, "كان الجو باردًا، وكانوا في الطريق."], [8, "بان الحق بعد طول انتظار."], [9, "لام نفسه على ما فات."],
  [10, "كام مرة قلت لك؟"]
];
const rr = QC.run(mk(realWords));
ok(!rr.issues.some((x) => x.code === "hamza"), "no false hamza on كانت, كانا, بكام, باي, باين, اللام, كانوا, بان, لام, كام (got: " + rr.issues.filter((x) => x.code === "hamza").map((x) => x.p.w).join(", ") + ")");
ok(QC.autofix(mk(realWords), rr, {}).text === mk(realWords), "the download leaves those sentences byte for byte unchanged");
const realPos = QC.run(mk([[1, "انا هنا وانت هناك."], [2, "اين ذهبت الى البيت؟"], [3, "فانا لا اعرف."]]));
["انا", "انت", "اين", "الى", "اعرف"].forEach((w) => ok(realPos.issues.some((x) => x.code === "hamza" && bareW(x.p.w).endsWith(w)), "still suggests hamza for " + w));
function bareW(w) { return w.replace(/^[وف]/, ""); }

const conv = QC.run(mk([[1, "وُلد سنة 270هـ في بغداد."], [2, "يقدر بـ10 فدادين."], [3, "في الحلقة الـ28 من المسلسل."]]));
ok(!conv.issues.some((x) => x.code === "tatweel"), "tatweel conventions (هـ, بـ10, الـ28) are not flagged");
const std = QC.run(mk([[1, "رحمه الله وأحسن إليه."], [2, "حصل على الدكتوراه في الفقه."], [3, "قال فلان إن التوجه جديد."]]));
ok(!std.issues.some((x) => /^tamarbuta/.test(x.code) || x.code === "hamza"), "standard text: no ta marbuta or hamza guesses on رحمه الله, الدكتوراه, فلان, التوجه");

// correct as written, no correction offered (synthetic sentences)
const sa = QC.run(mk([[1, "وافق الطرف المعني على التقرير."], [2, "صدر التقرير الاولي أمس."], [3, "إنما يتذكر اولي الالباب."], [4, "سال الدم من جرحه."], [5, "المره دي جت امبارح."]]));
ok(!sa.issues.some((x) => ["maqsura", "hamza", "tamarbuta"].includes(x.code)), "no wrong correction on المعني, الاولي, اولي, سال, المره (got: " + sa.issues.filter((x) => ["maqsura", "hamza", "tamarbuta"].includes(x.code)).map((x) => x.p.w).join(", ") + ")");
const im = QC.run(mk([[1, "صلى امام المسجد بالناس."]]));
ok(im.issues.some((x) => x.code === "hamzarev" && /إمام/.test(x.p.f)) && !im.issues.some((x) => x.code === "hamza"), "امام is a question (أمام / إمام), not a correction");

// هذة is always wrong; الي has two readings (إلى, Egyptian اللي) (synthetic sentences)
const hz = QC.run(mk([[1, "هذة هي الحقيقة."], [2, "وهذة أيضًا."], [3, "روح الي قلتلك عليه."]]));
ok(has(hz, 1, "misspell") && has(hz, 2, "misspell") && has(hz, 3, "spellrev") && !has(hz, 3, "hamza"), "هذة is a misspelling, الي is a question (إلى or اللي)");
const hz1 = mk([[1, "هذة هي الحقيقة."]]);
ok(QC.autofix(hz1, QC.run(hz1), {}).text === hz1, "the download does not rewrite هذة: spellings stay suggestions");

// performance: a 2,000-cue file
const big = [];
for (let i = 0; i < 2000; i++) {
  const s = i * 3;
  big.push(String(i + 1), QC.fmt(s) + " --> " + QC.fmt(s + 2.5), "هذا سطر تجريبي رقم " + i, "");
}
const t0 = Date.now();
const rb = QC.run(big.join("\n"));
ok(rb.cues === 2000 && Date.now() - t0 < 2000, "performance: 2,000 cues in " + (Date.now() - t0) + " ms");

// timing boundaries, Mantuq house spec: minimum 1 s, under 8 s (7.999 passes, 8.000 fails), gap 40 ms (one frame at 25 fps)
function twoCues(dur1Ms, gapMs) {
  const a = 1, b = a + dur1Ms / 1000, c = b + gapMs / 1000, d = c + 2;
  return ["1", QC.fmt(a) + " --> " + QC.fmt(b), "نص", "", "2", QC.fmt(c) + " --> " + QC.fmt(d), "نص", ""].join("\n");
}
const timingCodes = (dur1Ms, gapMs, preset) => QC.run(twoCues(dur1Ms, gapMs), { preset: preset, fps: 25 }).issues.filter((x) => x.cue === 1 && x.cat === "timing").map((x) => x.code);
for (const preset of ["adult", "adult17", "children"]) {
  ok(timingCodes(7999, 500, preset).length === 0, preset + ": 7.999 s passes");
  ok(timingCodes(8000, 500, preset).includes("long"), preset + ": 8.000 s fails");
  ok(timingCodes(7500, 500, preset).length === 0, preset + ": 7.5 s passes");
  ok(timingCodes(1000, 500, preset).length === 0, preset + ": 1.000 s passes");
  ok(timingCodes(999, 500, preset).includes("short"), preset + ": 0.999 s fails");
  ok(timingCodes(900, 500, preset).includes("short"), preset + ": 0.9 s fails");
  ok(timingCodes(2000, 40, preset).length === 0, preset + ": 40 ms gap passes at 25 fps");
  ok(timingCodes(2000, 39, preset).includes("gap"), preset + ": 39 ms gap fails at 25 fps");
}
const gapMsg = QC.run(twoCues(2000, 20), { preset: "adult", fps: 25 }).issues.find((x) => x.code === "gap");
ok(gapMsg && gapMsg.msg.indexOf("minimum 1 frame (40 ms at 25 fps)") >= 0, "gap message says 1 frame, singular (" + (gapMsg && gapMsg.msg) + ")");

console.log(fails ? fails + " FAILED" : "ALL PASSED");
process.exit(fails ? 1 : 0);
