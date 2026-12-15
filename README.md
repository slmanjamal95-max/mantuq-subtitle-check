# mantuq-subtitle-check

An Arabic-aware checker for SRT and WebVTT subtitle files. Use it as a small JavaScript library or from the command line.

[اقرأ بالعربية](README.ar.md)

General subtitle tools focus on timing and line length. This checker adds the mistakes that make Arabic subtitles look careless: a missing hamza, ha written where ta marbuta belongs, ya written for alef maqsura, letters from a Persian keyboard, mixed digit styles, Latin punctuation inside Arabic text, or right-to-left marks that break a line, and it checks the usual timing and length problems in the same pass.

- No dependencies. One engine file, about 50 KB.
- Runs offline. Nothing is uploaded: the file is read on your own machine or in your own browser.
- Line length is counted the way Subtitle Edit counts it with its default setting, tested line by line against Subtitle Edit 4 on Arabic, Turkish and English files. A few rare characters count differently (see [Known limits](#known-limits)).
- Messages in English, Arabic and Turkish.
- MIT licence.

The same engine runs the free browser tool at [tools.mantuqstudio.com/qc](https://tools.mantuqstudio.com/qc/), where you can try it without installing anything.

## What it checks

Length and reading speed
- Characters per line, counted as Subtitle Edit counts them: tags are removed, a line break is not a character, and diacritics (harakat, shadda, tanween) and direction marks do not count.
- Reading speed in characters per second, number of lines, and two-line subtitles that would fit on one line.

Timing
- Minimum and maximum duration, overlaps, gaps shorter than the spec allows (in frames, at the frame rate you give), cues out of order, negative durations and broken numbering.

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

Files can be UTF-8 (with or without BOM), UTF-16, or Windows Arabic (code page 1256).

### Safe fixes

`--fix` writes a corrected copy and changes only what cannot alter meaning: spacing, Latin punctuation after Arabic letters turned into ، ؛ ؟, tatweel, Persian letter forms, existing cue numbers, put back in order when the file reads cleanly, and the digit style if you choose one. Spelling suggestions (hamza, ta marbuta, alef maqsura) are never written into the file, because a word can be right as written. Timing and wording are never changed.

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
const fixed = QC.autofix(srtText, result, { digits: "western" }); // { text, changedLines }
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

126 checks: 111 for the engine (counting, parsing, every rule, the safe fixes, timing boundaries) and 15 for the command line.

## Known limits

- A zero-width joiner or a soft hyphen is not counted here but counts as one character in Subtitle Edit.
- Text between a lone `<` and a later `>` is read as a tag and not counted.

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
