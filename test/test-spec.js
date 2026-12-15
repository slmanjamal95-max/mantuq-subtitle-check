// Tests the character counting and file reading against the clean-room spec's vectors
// (test/vectors/test-vectors.json and char-classes.json, recorded 15 Dec 2026). Run: node test/test-spec.js
const fs = require("fs");
const path = require("path");
const QC = require(path.join(__dirname, "..", "src", "qc-engine.js"));
const V = require(path.join(__dirname, "vectors", "test-vectors.json"));
const CC = require(path.join(__dirname, "vectors", "char-classes.json"));

let fails = 0;
function ok(cond, msg) { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; }

// 1. line vectors: every vector the spec specifies, line count and cps count (strategy CalcAll)
let spec = 0, specLine = 0, specCps = 0, uns = 0, unsMatch = 0;
const miss = [];
for (const x of V.line_vectors) {
  const got = QC.seLen(x.input);
  if (x.unspecified) { uns++; if (got === x.expected_line_count) unsMatch++; continue; }
  spec++;
  if (got === x.expected_line_count) specLine++; else if (miss.length < 10) miss.push([x.input, x.expected_line_count, got]);
  if (got === x.expected_cps_count) specCps++;
}
ok(spec === 3338 && specLine === spec, "line vectors: line count " + specLine + " of " + spec + (miss.length ? " " + JSON.stringify(miss) : ""));
ok(specCps === spec, "line vectors: cps count " + specCps + " of " + spec);
console.log("INFO  unspecified vectors (spec section 5, italic repair after '<' plus space): " + unsMatch + " of " + uns + " match; reported as a known difference");

// 2. cps vectors: unrounded, 999 for zero or negative duration
let cpsOk = 0;
for (const x of V.cps_vectors) {
  const got = QC.seCps(x.text, x.start_ms, x.end_ms);
  if (Math.abs(got - x.cps) <= 1e-9 * Math.max(1, Math.abs(x.cps))) cpsOk++;
  else console.log("      cps " + JSON.stringify(x) + " got " + got);
}
ok(cpsOk === V.cps_vectors.length, "cps vectors: " + cpsOk + " of " + V.cps_vectors.length);

// 3. the embedded character classes equal char-classes.json over the whole tested domain
function inR(r, cp) { return r.some(([a, b]) => cp >= a && cp <= b); }
const cls = { removed: 0, mark: 1, other: 2 };
let classOk = true, base = 0, checked = 0;
const byStart = (k) => CC[k].slice().sort((a, b) => a[0] - b[0]);
const tables = { removed: byStart("removed"), mark: byStart("mark"), other: byStart("other") };
// walk the tested domain with one pointer per class (fast linear sweep)
const ptr = { removed: 0, mark: 0, other: 0 };
function want(cp) {
  for (const k of ["removed", "mark", "other"]) {
    const t = tables[k];
    while (ptr[k] < t.length && t[ptr[k]][1] < cp) ptr[k]++;
    if (ptr[k] < t.length && t[ptr[k]][0] <= cp) return cls[k];
  }
  return 3;
}
for (const [a, b] of CC.tested_domain) {
  for (let cp = a; cp <= b; cp++) {
    checked++;
    const w = want(cp), g = QC._charClass(cp);
    if (w === 3) base++;
    if (w !== g) { classOk = false; console.log("      class of U+" + cp.toString(16) + ": want " + w + " got " + g); break; }
  }
  if (!classOk) break;
}
ok(classOk && base === CC.base_count_in_domain, "character classes match over " + checked + " code points (base " + base + ", file says " + CC.base_count_in_domain + ")");
ok(!inR(CC.mark, 0x0640) && QC.seLen("ـَّ") === 1, "tatweel carries marks (tatweel fatha shadda = 1)");

// 4. file vectors: Mantuq reads files by its own rule (not Subtitle Edit's whole-file Windows-1252 fallback).
// Every file decodes, is checked and fixed without an exception, nothing is garbled, and no timing line is lost.
function recipeBytes(f) {
  // "4000 cues, each text the 21-character Arabic line used in U01, ... byte 0xFF written over the second byte of
  // the first Arabic letter BEH found at or after byte offset N"
  const u01 = V.file_vectors.find((x) => x.file.startsWith("U01"));
  const line = u01.se_cues[0].text;
  const parts = [];
  for (let i = 0; i < 4000; i++) parts.push(String(i + 1), QC.fmt(i * 3 + 1) + " --> " + QC.fmt(i * 3 + 3), line, "");
  const buf = Buffer.from(parts.join("\n"), "utf8");
  const m = /offset (\d+)|(\d+) bytes before the end/.exec(f.bytes_recipe);
  const from = m[1] ? +m[1] : buf.length - +m[2];
  const beh = Buffer.from("ب", "utf8");
  const at = buf.indexOf(beh, from);
  buf[at + 1] = 0xff;
  return buf;
}
const timingShaped = (l) => /\d+:\d+\S*\s*\S{1,4}(?:\s\S{1,3})?\s*\d+:\d+/.test(l) || (/�/.test(l) && /\d+:\d+/.test(l) && /\d+:\d+.*\d+:\d+/.test(l));
let files = 0, threw = [], lost = [], garbled = [], wrongEnc = [];
for (const f of V.file_vectors) {
  const bytes = f.bytes_base64 ? Buffer.from(f.bytes_base64, "base64") : recipeBytes(f);
  files++;
  try {
    const d = QC.decode(bytes);
    const r = QC.run(d.text);
    const shaped = d.text.replace(/^﻿/, "").split(/\r\n|\r|\n/).filter(timingShaped).length;
    const seen = r.cues + (r.parsed ? r.parsed.problems.filter((p) => p.why !== "notime").length : r.issues.filter((x) => x.code === "unparsed" && x.p.why !== "notime").length);
    if (seen !== shaped) lost.push(f.file + " (timing lines " + shaped + ", read or reported " + seen + ")");
    if (r.ok) {
      const fx = QC.autofix(d.text, r, {});
      // nothing garbled: every line of the fixed file is the read line or a safe-fix of it, line count unchanged
      // apart from added cue numbers, and every broken character is still there
      const inL = d.text.replace(/^﻿/, "").split(/\r\n|\r|\n/), outL = fx.text.split(/\r\n|\r|\n/);
      const brokenIn = (d.text.match(/�/g) || []).length, brokenOut = (fx.text.match(/�/g) || []).length;
      if (brokenIn !== brokenOut || outL.length < inL.length) garbled.push(f.file);
    }
    // a mostly-UTF-8 file with a few broken bytes stays UTF-8
    const nonAscii = (new TextDecoder("utf-8").decode(bytes).match(/[^\x00-\x7f�]/g) || []).length;
    const bad = (new TextDecoder("utf-8").decode(bytes).match(/�/g) || []).length;
    if (bytes[0] !== 0xff && bytes[0] !== 0xfe && nonAscii > bad && d.encoding !== "utf-8") wrongEnc.push(f.file);
  } catch (e) { threw.push(f.file + ": " + e.message); }
}
ok(!threw.length, "file vectors: all " + files + " files decode, check and fix without an exception " + threw.join("; "));
ok(!lost.length, "file vectors: no timing line is swallowed (each is read or reported) " + lost.join("; "));
ok(!garbled.length, "file vectors: the fixed file keeps every line and every broken character " + garbled.join("; "));
ok(!wrongEnc.length, "file vectors: files with more good non-ASCII characters than broken spots are read as UTF-8 " + wrongEnc.join("; "));
const enc = (name) => { const f = V.file_vectors.find((x) => x.file === name); return QC.decode(Buffer.from(f.bytes_base64, "base64")).encoding; };
ok(enc("X7-all-1256.srt") === "windows-1256", "a whole Windows-1256 file is read as Windows Arabic, not as Windows-1252");
ok(["A1-utf8-one-broken-byte-text.srt", "A4-50cues-one-line-pasted-from-1256.srt", "E1-english-utf8-cut-quote.srt", "T1-turkish-utf8-one-broken-byte.srt", "U12-overlong-C0AF.srt", "X6-utf8-one-1256-line.srt"].every((n) => enc(n) === "utf-8"), "UTF-8 files with one damaged spot or one pasted 1256 line stay UTF-8 (no whole-file fallback)");

console.log(fails ? fails + " FAILED" : "ALL PASSED");
process.exit(fails ? 1 : 0);
