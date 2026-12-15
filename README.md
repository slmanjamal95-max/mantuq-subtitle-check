# mantuq-subtitle-check

An Arabic-aware checker for SRT and WebVTT subtitle files. Use it as a small JavaScript library or from the command line.

[اقرأ بالعربية](README.ar.md)

General subtitle tools focus on timing and line length. This checker adds the mistakes that make Arabic subtitles look careless: a missing hamza, ha written where ta marbuta belongs, ya written for alef maqsura, letters from a Persian keyboard, mixed digit styles, Latin punctuation inside Arabic text, or right-to-left marks that break a line, and it checks the usual timing and length problems in the same pass.

- No dependencies. One engine file, about 75 KB.
- Runs offline. Nothing is uploaded: the file is read on your own machine or in your own browser.
- Line length is counted the way Subtitle Edit 4 counts it with its default setting. The counting was built clean-room from a written black-box specification and passes all 3,338 specified test vectors in `test/vectors` (see [Known limits](#known-limits) for the 8 it leaves open).
- Messages in English, Arabic and Turkish.
- MIT licence.

The same engine runs the free browser tool at [tools.mantuqstudio.com/qc](https://tools.mantuqstudio.com/qc/), where you can try it without installing anything.

## What it checks

Length and reading speed
- Characters per line, counted as Subtitle Edit counts them: tags are removed, a line break is not a character, diacritics (harakat, shadda, tanween) on a letter and direction marks such as LRM and RLM do not count, and in SRT, spaces at the start of a line count, while spaces at the end do not (Subtitle Edit drops them when it opens the file; in WebVTT files it drops them at both ends). In WebVTT files, cue markup (`<c.x>`, `<b.loud>`, `<v Name>`, `<lang>`, `<ruby>`, timestamps) is not counted.
- Reading speed in characters per second, number of lines, and two-line subtitles that would fit on one line.

Timing
- Minimum and maximum duration, overlaps, gaps shorter than the spec allows (in frames, at the frame rate you give), cues out of order, negative durations and broken numbering.
- Timing lines that cannot be read (`->` instead of `-->`, a letter O for a zero, text glued to the milliseconds, a broken character) are reported with their line number when they stand where a timing line belongs (at the start of a block or after a cue number).
- Broken characters (U+FFFD) from a damaged or mis-encoded file are reported as errors on their subtitle.

Arabic spelling and punctuation
- Missing or wrong hamza on common words (انا, اين, الى, شئ), with the correction.
- Ha written for ta marbuta (المدرسه), ya written for alef maqsura (حتي), dotless final ya (فى).
- Persian or Urdu letters and digits, mixed Western and Arabic-Indic digits, tatweel.
- Latin comma, semicolon and question mark in Arabic text, spaces before punctuation, punctuation moved to the start of a line.
- Unbalanced direction marks and overrides, dialogue dashes at the wrong end, unbalanced italic tags.
- File-wide consistency: tanween placement, diacritics, ellipsis style, and the two spellings of مسؤول.

Every finding has a level: **fix** (breaks the spec), **check** (very likely wrong, a person should look) or **note** (a question, not an error). The spelling rules catch the most common slips. They do not replace a reviewer, and some notes are questions rather than errors.

## Specs (presets)

| Preset | Characters a line | Characters a second | Duration | Minimum gap |
|---|---|---|---|---|
| `adult` (default) | 42 | 20 | 1 s to under 8 s | 1 frame |
| `adult17` | 42 | 17 | 1 s to under 8 s | 1 frame |
| `children` | 42 | 13 | 1 s to under 8 s | 1 frame |
| `streamAr` | 42 | 20 | 0.833 s to 7 s | 2 frames |
| `streamArKids` | 42 | 17 | 0.833 s to 7 s | 2 frames |
| `broadcast` | 37 | 15 | 1 s to 6 s | 2 frames |

All presets allow two lines. The `stream` presets follow a widely used streaming platform's published Arabic limits. The others are Mantuq Studio's house limits. In the library you can override any limit (see below).

## Command line

Requires Node.js 18 or later.

```
git clone https://github.com/slmanjamal95-max/mantuq-subtitle-check.git
cd mantuq-subtitle-check
node bin/mantuq-subtitle-check.js episode01.srt
```

or install it once:

```
npm install -g .
mantuq-subtitle-check episode01.srt episode02.vtt
```

Options:

```
-p, --preset <name>   Spec to check against (default: adult). See --list-presets.
    --fps <n>         Frame rate for the minimum gap (default: 25).
-f, --format <fmt>    Report format: text (default), json or csv.
-l, --lang <code>     Language of the messages: en (default), ar or tr.
    --fix <out>       Write a copy with the safe fixes applied (one input file only).
    --digits <style>  With --fix: western (0-9) or indic (٠-٩) digits in the fixed copy.
    --strict          Exit with code 1 on warnings too, not only on errors.
    --list-presets    Show the specs and their limits.
```

Exit codes: `0` no errors, `1` errors found (or warnings with `--strict`), `2` a file could not be read or an option was wrong. That makes it easy to use in a script or a CI step:

```
mantuq-subtitle-check --preset streamAr --format csv delivery/*.srt > report.csv
```

Files can be UTF-8 (with or without BOM), UTF-16 (with or without BOM), Windows Arabic (code page 1256), Windows Turkish (1254) or Windows Western (1252). The single-byte code page is chosen from the bytes; when they do not settle it, the optional page language decides (`QC.decode(bytes, "tr")`: tr 1254, ar 1256, en 1252). The command-line tool passes no language, so it uses Arabic (1256) as the tie-break. Lines that are valid UTF-8 inside a single-byte file are read as UTF-8 and the encoding is reported as mixed (for example `windows-1256+utf-8`). A file stays UTF-8 when the characters that read correctly outnumber the broken ones, so one damaged byte or one line pasted from an old file is reported on its subtitle instead of turning the whole file into garbage. The report says which encoding was used.

### Safe fixes

`--fix` writes a corrected copy and changes only what cannot alter meaning: spacing, Latin punctuation after Arabic letters turned into ، ؛ ؟, tatweel, Persian letter forms, cue numbers, put back in order and missing ones added when the whole file reads cleanly, and the digit style if you choose one. Lines with a broken character are left exactly as read, and `--fix` says how many remain, so you can retype them in your subtitle editor. Spelling suggestions (hamza, ta marbuta, alef maqsura) are never written into the file, because a word can be right as written. Timing and wording are never changed.

## Library

```js
const QC = require("mantuq-subtitle-check");

const result = QC.run(srtText, { preset: "adult", fps: 25 });
// result.ok        false if no subtitle could be read
// result.format    "srt" or "vtt"
// result.cues      number of subtitles
// result.counts    { error, warn, info }
// result.stats     { avgCps, peakCps, medianCps, overCps, overCpl, runtime, arabicShare }
// result.issues    [{ sev, cat, code, cue, tc, p, fix, msg }]

for (const issue of result.issues) {
  console.log(issue.cue, issue.tc, issue.sev, QC.message(issue, "ar"));
}

QC.seLen("جراحةً");                     // 5, as Subtitle Edit counts it
QC.seCps("abc", 0, 900);                // 3.333..., characters per second as Subtitle Edit computes it
const { text, encoding, broken, mixed } = QC.decode(bytes, "ar"); // read a file's bytes (Uint8Array or Buffer); the language is optional
const fixed = QC.autofix(srtText, result, { digits: "western" }); // { text, changedLines, brokenLines }
```

Custom limits: pass `custom` to override any field of a preset.

```js
QC.run(text, { preset: "adult", custom: { cpl: 38, cps: 17 } });
```

In a browser, load `src/qc-engine.js` with a script tag. It defines `window.MantuqQC` with the same functions.

## Tests

```
npm test
```

Four suites: the engine (parsing, every rule, the safe fixes, timing boundaries), the spec vectors (3,338 line vectors, 13 reading-speed vectors, the character classes over 203,536 code points, and 123 files read without loss), regression files from QA in `test/samples/qa-2026-12-15`, and the command line.

## Known limits

- When a line contains `<` followed by a space, Subtitle Edit also runs an italic-tag repair that the specification does not describe. The 8 test vectors in that area are not matched.
- Subtitle Edit reads some timing lines this checker reports as unreadable (`->` with spaces, a semicolon or colon before the milliseconds). They are reported on purpose, so they can be fixed before delivery.
- A broken timing line glued to the subtitle above it, with no blank line or cue number before it, is read as part of that subtitle and shows up as a line-count or reading-speed error.
- The counting follows the default strategy only; Subtitle Edit's other counting settings (no spaces, CJK and others) are not available.

## Contributing

Issues and pull requests are welcome, especially:
- words the spelling rules flag wrongly (false alarms), with the sentence they appeared in;
- common slips the rules miss;
- files the parser cannot read (please remove anything private first).

Please add a test for any rule you change.

## Who made it

Made by [Mantuq Studio](https://mantuqstudio.com). We translate what's said, and understand what's seen. Transcripts, captions and SDH, translation in 11+ languages, dubbing scripts and on-screen text. On every edited job, an expert editor checks every line. The checker carries the house limits we deliver to, and we publish it free so that every Arabic subtitler can use it.

## Licence

MIT. See [LICENSE](LICENSE).
