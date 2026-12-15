// Tests the command-line tool end to end. Run: node test/test-cli.js (or npm test)
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const BIN = path.join(__dirname, "..", "bin", "mantuq-subtitle-check.js");
const S = (f) => path.join(__dirname, "samples", f);
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8" });

let fails = 0;
function ok(cond, msg) { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) fails++; }

let r = run(S("clean_ar.srt"));
ok(r.status === 0, "clean file exits 0 (got " + r.status + ")");
ok(/6 cues/.test(r.stdout) && /0 to fix/.test(r.stdout), "clean file text report shows 6 cues and 0 to fix");

r = run(S("clean_ar_cp1256.srt"));
ok(r.status === 0 && /6 cues/.test(r.stdout), "Windows-1256 file is decoded and passes");

r = run(S("errors_ar.srt"));
ok(r.status === 1, "file with errors exits 1 (got " + r.status + ")");

r = run("--format", "json", S("errors_ar.srt"));
let j = null; try { j = JSON.parse(r.stdout); } catch (e) {}
ok(j && j.cues === 21 && j.counts.error > 0 && j.issues.some((x) => x.code === "hamza" && x.cue === 1), "JSON report: 21 cues, errors counted, hamza on cue 1");

r = run("--format", "csv", S("errors_ar.srt"));
const lines = r.stdout.replace(/^\ufeff/, "").trim().split(/\r\n/);
ok(lines[0] === "file,cue,time,level,check,message" && lines.length === 1 + j.issues.length, "CSV report: header plus one row per issue");

r = run("--lang", "ar", S("errors_ar.srt"));
ok(/يُصحَّح/.test(r.stdout), "Arabic messages with --lang ar");

r = run("--preset", "broadcast", "--format", "json", S("clean_ar.srt"));
j = JSON.parse(r.stdout);
ok(j.preset === "broadcast", "preset is applied");

r = run("--preset", "nope", S("clean_ar.srt"));
ok(r.status === 2 && /Unknown preset/.test(r.stderr), "unknown preset exits 2");

r = run(path.join(__dirname, "samples", "does-not-exist.srt"));
ok(r.status === 2 && /cannot read/.test(r.stderr), "missing file exits 2");

r = run("--list-presets");
ok(r.status === 0 && /streamAr/.test(r.stdout), "--list-presets lists the specs");

r = run(S("sample_ar.vtt"), "--format", "json");
j = JSON.parse(r.stdout);
ok(j.format === "vtt" && j.cues > 0, "VTT file is read");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "msc-"));
const out = path.join(tmp, "fixed.srt");
r = run("--fix", out, "--digits", "western", S("errors_ar.srt"));
const fixed = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
ok(fixed.length > 0 && !/ـ{2,}/.test(fixed), "--fix writes a fixed copy");
const again = JSON.parse(run("--format", "json", out).stdout);
ok(!again.issues.some((x) => x.code === "latinpunct" || x.code === "tatweel" || x.code === "persletters"), "the fixed copy has no Latin punctuation, tatweel or Persian letter issues");
fs.rmSync(tmp, { recursive: true, force: true });

r = run("--fix", "x.srt", S("clean_ar.srt"), S("errors_ar.srt"));
ok(r.status === 2, "--fix with two inputs exits 2");

console.log(fails ? fails + " FAILED" : "ALL PASSED");
process.exit(fails ? 1 : 0);
