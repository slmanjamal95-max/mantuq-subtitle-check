#!/usr/bin/env node
// mantuq-subtitle-check: check SRT and VTT subtitle files from the command line.
// Uses the same engine as the browser tool. No network access: files are read and checked locally.
"use strict";
const fs = require("fs");
const path = require("path");
const QC = require(path.join(__dirname, "..", "src", "qc-engine.js"));
const VERSION = require(path.join(__dirname, "..", "package.json")).version;

const HELP = `mantuq-subtitle-check ${VERSION}
Check SRT and VTT subtitle files: line length (counted as Subtitle Edit counts it), reading speed,
duration, gaps, overlaps, cue order, and Arabic spelling and punctuation.

Usage:
  mantuq-subtitle-check [options] <file> [more files]

Options:
  -p, --preset <name>   Spec to check against (default: adult). See --list-presets.
      --fps <n>         Frame rate for the minimum gap (default: 25).
  -f, --format <fmt>    Report format: text (default), json or csv.
  -l, --lang <code>     Language of the messages: en (default), ar or tr.
      --fix <out>       Write a copy with the safe fixes applied (one input file only).
      --digits <style>  With --fix: western (0-9) or indic (٠-٩) digits in the fixed copy.
      --strict          Exit with code 1 on warnings too, not only on errors.
      --list-presets    Show the specs and their limits.
  -h, --help            Show this help.
  -v, --version         Show the version.

Exit codes: 0 no errors, 1 errors found (or warnings with --strict), 2 a file could not be read or bad options.`;

function fail(msg) { process.stderr.write(msg + "\n"); process.exit(2); }

function parseArgs(argv) {
  const o = { preset: "adult", fps: 25, format: "text", lang: "en", fix: null, digits: "", strict: false, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) fail("Missing value for " + a); return argv[++i]; };
    if (a === "-h" || a === "--help") { process.stdout.write(HELP + "\n"); process.exit(0); }
    else if (a === "-v" || a === "--version") { process.stdout.write(VERSION + "\n"); process.exit(0); }
    else if (a === "--list-presets") o.list = true;
    else if (a === "-p" || a === "--preset") o.preset = val();
    else if (a === "--fps") o.fps = Number(val());
    else if (a === "-f" || a === "--format") o.format = val();
    else if (a === "-l" || a === "--lang") o.lang = val();
    else if (a === "--fix") o.fix = val();
    else if (a === "--digits") o.digits = val();
    else if (a === "--strict") o.strict = true;
    else if (a.startsWith("-") && a !== "-") fail("Unknown option: " + a + "\nRun with --help to see the options.");
    else o.files.push(a);
  }
  if (!QC.PRESETS[o.preset]) fail("Unknown preset: " + o.preset + ". Known: " + Object.keys(QC.PRESETS).join(", "));
  if (!(o.fps > 0 && o.fps < 1000)) fail("--fps must be a positive number");
  if (!/^(text|json|csv)$/.test(o.format)) fail("--format must be text, json or csv");
  if (!/^(en|ar|tr)$/.test(o.lang)) fail("--lang must be en, ar or tr");
  if (o.digits && !/^(western|indic)$/.test(o.digits)) fail("--digits must be western or indic");
  if (o.fix && o.files.length !== 1) fail("--fix takes exactly one input file");
  return o;
}

// Reads UTF-8 (with or without BOM), UTF-16 (with or without BOM) and Windows Arabic (1256).
// Returns the text and whether the fixed copy should carry a BOM.
function decode(buf) {
  const u = new Uint8Array(buf);
  let bom = (u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) || (u[0] === 0xff && u[1] === 0xfe) || (u[0] === 0xfe && u[1] === 0xff);
  if (u[0] === 0xff && u[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(u), bom };
  if (u[0] === 0xfe && u[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(u), bom };
  let z = 0; const n = Math.min(u.length, 2000);
  for (let i = 1; i < n; i += 2) if (u[i] === 0) z++;
  if (n > 20 && z > n / 4) return { text: new TextDecoder("utf-16le").decode(u), bom: true };
  try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(u), bom }; }
  catch (e) {
    const t = new TextDecoder("utf-8").decode(u), bad = (t.match(/�/g) || []).length;
    if (/[؀-ۿ]/.test(t) && (bad <= 3 || bad < t.length / 200)) return { text: t, bom };
    return { text: new TextDecoder("windows-1256").decode(u), bom: true };
  }
}

const SEV = { en: { error: "FIX", warn: "CHECK", info: "NOTE" }, ar: { error: "يُصحَّح", warn: "يُراجَع", info: "ملاحظة" }, tr: { error: "DÜZELT", warn: "KONTROL", info: "NOT" } };
const csvCell = (s) => { s = String(s == null ? "" : s); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.list) {
    for (const [k, p] of Object.entries(QC.PRESETS)) process.stdout.write(`${k.padEnd(14)} ${QC.presetLabel(k, o.lang)}  (max ${p.lines} lines, ${p.minDur} to ${p.maxDur} s, gap ${p.gapFrames} frame${p.gapFrames > 1 ? "s" : ""})\n`);
    return 0;
  }
  if (!o.files.length) { process.stdout.write(HELP + "\n"); return 2; }

  let worst = 0;
  const reports = [];
  for (const file of o.files) {
    let buf;
    try { buf = fs.readFileSync(file); } catch (e) { process.stderr.write(`${file}: cannot read (${e.code || e.message})\n`); worst = 2; continue; }
    if (buf.length > 5 * 1024 * 1024) { process.stderr.write(`${file}: over 5 MB, too large for a subtitle file\n`); worst = 2; continue; }
    const { text, bom } = decode(buf);
    const r = QC.run(text, { preset: o.preset, fps: o.fps });
    const issues = r.issues.map((x) => ({ sev: x.sev, cat: x.cat, code: x.code, cue: x.cue, time: x.tc, message: QC.message(x, o.lang) }));
    reports.push({ file, format: r.format, preset: o.preset, fps: o.fps, cues: r.cues, counts: r.counts || { error: issues.length, warn: 0, info: 0 }, stats: r.stats || null, issues });
    const c = r.counts || { error: 1, warn: 0 };
    if (!r.ok || c.error > 0 || (o.strict && c.warn > 0)) worst = Math.max(worst, 1);
    if (o.fix && r.ok) {
      const fixed = QC.autofix(text, r, { digits: o.digits });
      fs.writeFileSync(o.fix, (bom ? "﻿" : "") + fixed.text.replace(/^﻿/, ""), "utf8");
      process.stderr.write(`${o.fix}: written, ${fixed.changedLines} line(s) changed by safe fixes\n`);
    }
  }

  if (o.format === "json") process.stdout.write(JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2) + "\n");
  else if (o.format === "csv") {
    const rows = [["file", "cue", "time", "level", "check", "message"]];
    for (const r of reports) for (const x of r.issues) rows.push([r.file, x.cue == null ? "" : x.cue, x.time, x.sev, x.code, x.message]);
    process.stdout.write("﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n");
  } else {
    for (const r of reports) {
      const s = r.stats;
      process.stdout.write(`\n${r.file}  (${r.format || "?"}, ${r.cues} cues, spec ${r.preset})\n`);
      process.stdout.write(`  ${r.counts.error} to fix, ${r.counts.warn} to check, ${r.counts.info} notes` + (s ? `; reading speed average ${s.avgCps.toFixed(1)} cps, peak ${s.peakCps.toFixed(1)}` : "") + "\n");
      for (const x of r.issues) process.stdout.write(`  ${(x.cue == null ? "file" : "#" + x.cue).padEnd(6)} ${(x.time || "").padEnd(12)} ${SEV[o.lang][x.sev].padEnd(8)} ${x.message}\n`);
    }
  }
  return worst;
}

process.exitCode = main();
