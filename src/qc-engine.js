/*
 * Mantuq Arabic Subtitle QC engine.
 * Clean-room rules written for Mantuq Studio from public subtitling conventions
 * (42 CPL, 20 cps by default with 17 and 13 as options, 1 s minimum, under 8 s maximum, 1-frame gap) and standard Arabic
 * orthography. Runs entirely in the browser; no file content is sent anywhere.
 * Also loads in Node for tests: module.exports = MantuqQC.
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- presets
  var PRESETS = {
    adult:    { label: "Mantuq house, adult (42 CPL, 20 cps)",    cpl: 42, cps: 20, lines: 2, minDur: 1.0,   maxDur: 7.999, gapFrames: 1 },
    adult17:  { label: "Mantuq house, adult, client option (42 CPL, 17 cps)", cpl: 42, cps: 17, lines: 2, minDur: 1.0,   maxDur: 7.999, gapFrames: 1 },
    children: { label: "Mantuq house, children (42 CPL, 13 cps)", cpl: 42, cps: 13, lines: 2, minDur: 1.0,   maxDur: 7.999, gapFrames: 1 },
    streamAr: { label: "Streaming Arabic, adult (42 CPL, 20 cps)", cpl: 42, cps: 20, lines: 2, minDur: 0.833, maxDur: 7, gapFrames: 2 },
    streamArKids: { label: "Streaming Arabic, children (42 CPL, 17 cps)", cpl: 42, cps: 17, lines: 2, minDur: 0.833, maxDur: 7, gapFrames: 2 },
    broadcast:{ label: "Mantuq, tighter (37 CPL, 15 cps)",  cpl: 37, cps: 15, lines: 2, minDur: 1.0,   maxDur: 6, gapFrames: 2 }
  };

  // ---------------------------------------------------------------- character counting
  // Follows Subtitle Edit's default counting: tags removed, a line break is not a
  // character, combining marks (harakat, shadda, tanween) belong to their base letter,
  // and control / format characters (bidi marks, zero-width) are not counted. Parity test against
  // Subtitle Edit 4 (15 Dec 2026): Subtitle Edit counts a zero-width joiner and a soft hyphen as one
  // character each and this function does not; text between a lone < and a later > is read as a tag.
  var TAG_RE = /<[^>]+>|\{\\[^}]*\}/g;
  // a Latin comma, semicolon or question mark directly after an Arabic letter (marks allowed in between)
  var LATIN_AFTER_AR = /[\u0621-\u064A\u0671-\u06D3][\u064B-\u0652\u0670]*[,;?](?![0-9])/;
  var NOCOUNT_RE = /[\p{M}\p{Cc}\p{Cf}]/u;
  function seLen(text) {
    var s = String(text).replace(TAG_RE, "");
    var n = 0;
    for (var ch of s) { if (!NOCOUNT_RE.test(ch)) n++; }
    return n;
  }

  // ---------------------------------------------------------------- parsing
  var TC_RE = /^\s*(\d{1,3}:)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,3}:)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
  // anything that looks like a cue timing line, readable or not (frames, typos); used to find where cues start
  var LOOSE_TC = /\d+:\d+\S*\s*-->\s*\d/;
  var FRAMES_TC = /^\s*\d{1,3}:\d{2}:\d{2}:\d{2}\s*-->/;

  function toSec(h, m, s, ms) {
    var hh = h ? parseInt(h, 10) : 0;
    return hh * 3600 + parseInt(m, 10) * 60 + parseInt(s, 10) + parseInt((ms + "00").slice(0, 3), 10) / 1000;
  }

  function fmt(t) {
    if (!(t >= 0)) return "?";
    var ms = Math.round(t * 1000);
    var h = Math.floor(ms / 3600000); ms -= h * 3600000;
    var m = Math.floor(ms / 60000); ms -= m * 60000;
    var s = Math.floor(ms / 1000); ms -= s * 1000;
    function p(x, n) { x = String(x); while (x.length < n) x = "0" + x; return x; }
    return p(h, 2) + ":" + p(m, 2) + ":" + p(s, 2) + "," + p(ms, 3);
  }

  // Every cue keeps the line numbers it came from, so the fixed file can be written by editing those lines
  // in place and copying every other line unchanged.
  function parse(text) {
    var t = String(text).replace(/^\ufeff/, "");
    var out = { format: "srt", cues: [], problems: [], eol: /\r\n/.test(t) ? "\r\n" : "\n", bom: /^\ufeff/.test(String(text)) };
    var L = t.replace(/\r\n?/g, "\n").split("\n");
    out.src = L;
    if (/^WEBVTT/.test(L[0] || "")) out.format = "vtt";
    var vtt = out.format === "vtt";
    function blank(k) { return k < L.length && L[k].trim() === ""; }
    function startsCue(k) {
      if (k >= L.length) return true;
      if (LOOSE_TC.test(L[k])) return true;
      if (k + 1 < L.length && LOOSE_TC.test(L[k + 1]) && L[k].trim() !== "") return true; // number or cue id, then timing
      return vtt && /^(NOTE|STYLE|REGION)\b/.test(L[k]);
    }
    // a run of empty or space-only lines ends a block only when a new cue (or the end) follows;
    // otherwise it is part of the subtitle and is reported as a space-only line
    var blocks = [], cur = null, k = 0;
    while (k < L.length) {
      if (blank(k)) {
        var e = k; while (blank(e)) e++;
        if (!cur || startsCue(e)) { if (cur) { blocks.push(cur); cur = null; } k = e; continue; }
        for (; k < e; k++) cur.push(k);
        continue;
      }
      if (!cur) cur = [];
      cur.push(k); k++;
    }
    if (cur) blocks.push(cur);
    // a timing line inside a block means the blank line before it is missing: split there
    var split = [];
    blocks.forEach(function (b) {
      var start = 0;
      for (var x = 1; x < b.length; x++) {
        if (LOOSE_TC.test(L[b[x]]) && x - start > 1) {
          var cutAt = /^\s*\d+\s*$/.test(L[b[x - 1]]) && x - 1 > start ? x - 1 : x;
          if (cutAt > start + 1 || !LOOSE_TC.test(L[b[start]])) { split.push({ idx: b.slice(start, cutAt), joined: false }); start = cutAt; split.joinNext = true; }
        }
      }
      split.push({ idx: b.slice(start), joined: start > 0 });
    });
    var expectIdx = 1, seq = 0;
    split.forEach(function (blk) {
      var idx = blk.idx;
      if (vtt && /^(WEBVTT|NOTE|STYLE|REGION)\b/.test(L[idx[0]])) return;
      var tcAt = -1;
      for (var q = 0; q < Math.min(idx.length, 3); q++) { if (TC_RE.test(L[idx[q]])) { tcAt = q; break; } }
      if (tcAt < 0) {
        var looseAt = -1;
        for (q = 0; q < Math.min(idx.length, 3); q++) { if (LOOSE_TC.test(L[idx[q]])) { looseAt = q; break; } }
        var why = looseAt >= 0 ? (FRAMES_TC.test(L[idx[looseAt]]) ? "frames" : "badtime") : "notime";
        out.problems.push({ line: idx[looseAt >= 0 ? looseAt : 0] + 1, why: why, snippet: idx.slice(0, 2).map(function (n) { return L[n]; }).join(" / ").slice(0, 80) });
        return;
      }
      var m = L[idx[tcAt]].match(TC_RE);
      seq++;
      var idLabel = tcAt > 0 ? L[idx[tcAt - 1]].trim() : "";
      var textIdx = idx.slice(tcAt + 1);
      var cue = {
        n: seq,
        id: idLabel,
        idLine: tcAt > 0 ? idx[tcAt - 1] : -1,
        tcLine: idx[tcAt],
        textLines: textIdx,
        start: toSec(m[1] && m[1].slice(0, -1), m[2], m[3], m[4]),
        end: toSec(m[5] && m[5].slice(0, -1), m[6], m[7], m[8]),
        lines: textIdx.map(function (n) { return L[n]; }),
        rawTc: L[idx[tcAt]].trim(),
        noBlankBefore: blk.joined
      };
      if (out.format === "srt") {
        if (!/^\d+$/.test(idLabel)) cue.badIndex = true;
        // a number is out of sequence only if it follows neither the previous number nor its position,
        // so one wrong number is reported once instead of on every cue after it
        else if (parseInt(idLabel, 10) !== expectIdx && parseInt(idLabel, 10) !== seq) cue.indexJump = parseInt(idLabel, 10);
        expectIdx = (/^\d+$/.test(idLabel) ? parseInt(idLabel, 10) : expectIdx) + 1;
      }
      out.cues.push(cue);
    });
    return out;
  }

  // ---------------------------------------------------------------- Arabic helpers
  var AR_LETTER = /[ء-يٱ-ۓ]/;
  var AR_WORD_RE = /[ء-يـً-ٰٟٱ-ۓ]+/g;
  var HARAKAT_RE = /[ً-ْ]/;
  function isArabic(s) { return AR_LETTER.test(s); }
  function bare(w) { return w.replace(/[ً-ٰٟـ]/g, ""); }

  // High-frequency words that are always written with hamza on or under the alef,
  // or with madda. Each maps the hamza-less spelling to the correct one. Words whose
  // correct form depends on grammar (ان, انه) are handled separately as "review".
  var HAMZA = {
    "انا": "أنا", "انت": "أنت", "انتم": "أنتم", "انتما": "أنتما", "انتن": "أنتن",
    "اين": "أين", "اذا": "إذا", "اذن": "إذن", "الى": "إلى", "اول": "أول", "اولا": "أولًا",
    "احد": "أحد", "اخر": "آخر", "الاخر": "الآخر", "اكثر": "أكثر", "اقل": "أقل",
    "اريد": "أريد", "اعرف": "أعرف", "اعتقد": "أعتقد", "اظن": "أظن", "استطيع": "أستطيع",
    "اسف": "آسف", "اسفة": "آسفة", "الان": "الآن", "لان": "لأن", "ايضا": "أيضًا", "امس": "أمس",
    "ابي": "أبي", "امي": "أمي", "اخي": "أخي", "اختي": "أختي", "ابدا": "أبدًا", "احيانا": "أحيانًا",
    "اي": "أي", "ام": "أم", "او": "أو", "اما": "أما", "الا": "إلا", "اسرة": "أسرة",
    "الاسلام": "الإسلام", "اسلام": "إسلام", "الانسان": "الإنسان", "انسان": "إنسان", "الايمان": "الإيمان",
    "ايمان": "إيمان", "امراة": "امرأة", "المراة": "المرأة", "مساله": "مسألة", "مسالة": "مسألة",
    "سال": null, "يسال": null, "شئ": "شيء", "شي": "شيء", "اشياء": "أشياء", "ابن": null
  };
  // Words whose first letter is part of the root, not a و ف ب ل ك prefix: never strip it
  // (واحد is not و + أحد).
  var ROOT_INITIAL = { "واحد": 1, "الواحد": 1, "بابي": 1, "فاتن": 1, "لاعب": 1, "كامل": 1 };
  // Real words as written that look like a prefix + a hamza word (كانت is not ك + أنت). Never split these.
  var WHOLE_OK = {};
  ("كان كانت كانا كانوا كانتا كانو كام كامل كاملة كاد كادت كادوا كاف كافي كافية كاس كاي كاو كاين كاينة " +
   "باي باين باينة باين بان بانت بانوا بام بامي باب " +
   "لام لاما لامت لامه لامها لاموا لان لاين " +
   "فلان فلانة لفلان وفلان " +
   "فاي فان فانوس فاو " +
   "وان واي واو").split(" ").forEach(function (w) { if (w) WHOLE_OK[w] = 1; });
  // Spellings that are never correct, and spellings with two readings (Egyptian الي is اللي; MSA الي is إلى)
  var MISSPELL = { "هذة": "هذه", "هاذا": "هذا", "هاذه": "هذه", "هاذي": "هذي", "لاكن": "لكن", "ذالك": "ذلك", "هاكذا": "هكذا", "هاؤلاء": "هؤلاء", "هاولاء": "هؤلاء" };
  var SPELL_REVIEW = { "الي": "إلى / اللي" };
  var HAMZA_REVIEW = { "ان": "أن / إن", "انه": "أنه / إنه", "انها": "أنها / إنها", "انك": "أنك / إنك", "انني": "أنني / إنني", "امام": "أمام / إمام" };

  // Words that end in alef maqsura (ى), and words that end in ya (ي), in standard spelling.
  var MAQSURA_WORDS = { "حتي": "حتى", "متي": "متى", "لدي_": null, "مستشفي": "مستشفى", "مصطفي": "مصطفى",
    "موسي": "موسى", "عيسي": "عيسى", "يحيي": null, "اولي": null, "الاولي": null, "كبري": "كبرى",
    "الكبري": "الكبرى", "اخري": "أخرى", "الاخري": "الأخرى", "مبني": null, "معني": null, "المعني": null,
    "تعالي": null, "سوي": null, "ادني": "أدنى", "اعلي": "أعلى", "مدي": "مدى", "المدي": "المدى", "هدي": null };
  // Standard ya written as dotless ya, the common Egyptian convention. Flagged as a
  // house-style question, not an error.
  var DOTLESS_YA = { "فى": "في", "الذى": "الذي", "التى": "التي", "هى": "هي", "اللى": "اللي", "علىّ": null,
    "يعنى": "يعني", "انى": "إني", "عندى": "عندي", "لى": "لي", "بى": "بي", "كى": "كي", "شئ": null };

  // Words ending in ه that really end in ه (not ta marbuta), so the heuristic skips them.
  var HA_OK = ["الله", "لله", "بالله", "والله", "تالله", "الوجه", "وجه", "الإله", "اله", "الفقه", "فقه", "التنبيه",
    "الشبه", "شبه", "الاتجاه", "اتجاه", "المياه", "مياه", "الانتباه", "انتباه", "الأفواه", "اشتباه", "الاشتباه",
    "هذه", "فيه", "عليه", "إليه", "اليه", "منه", "عنه", "له", "به", "لديه", "معه", "انه", "أنه", "إنه", "لكنه",
    "كله", "نفسه", "مثله", "بيته", "قلبه", "ربه", "رأيه", "يده", "عنده", "وحده", "بعده", "قبله", "حوله", "ذاته",
    "مكانه", "اسمه", "أبوه", "ابوه", "أخوه", "اخوه", "تراه", "رآه", "سواه", "نراه", "أعطاه", "دعاه", "إياه",
    "المتشابه", "متشابه", "النزيه", "نزيه", "الكريه", "سفيه", "الرفاه", "رفاه", "شفاه", "الشفاه", "جباه", "مباه", "أواه", "آه", "اوه", "أوه", "طه", "ماه"];
  HA_OK = HA_OK.concat(["الجاه", "الدكتوراه", "التوجه", "الموجه", "الترفيه", "التوجيه", "التشبيه", "الاله", "المكاره", "السفه", "المياه", "الاتجاه", "الانتباه", "الشفاه", "الاشتباه", "التنزيه", "النزيه", "الكريه", "الفواكه", "الوجيه", "الشبيه", "السفيه", "الفقيه", "المشبوه", "المكروه", "المفقوه"]);
  var HA_OK_SET = {}; HA_OK.forEach(function (w) { HA_OK_SET[w] = 1; });

  // Very common words written with ه instead of ة. These are reported with a fix.
  var TA_MARBUTA = ["الحياه", "حياه", "الصلاه", "صلاه", "الزكاه", "سنه", "السنه", "ساعه", "الساعه",
    "دقيقه", "القاهره", "الجامعه", "جامعه", "المدرسه", "مدرسه", "الحكومه", "حكومه", "الشركه", "شركه", "العائله",
    "عائله", "الحقيقه", "حقيقه", "الطريقه", "طريقه", "الفكره", "فكره", "القصه", "قصه", "المشكله", "مشكله", "لحظه",
    "فرصه", "كلمه", "رساله", "الرساله", "حاله", "الحاله", "مدينه", "المدينه", "دوله", "الدوله", "قريه", "سياره",
    "السياره", "الغرفه", "غرفه", "الليله", "ليله", "الجنه", "جنه", "الامه", "امه_", "السلامه", "سلامه", "الرحمه",
    "رحمه", "البركه", "بركه", "الطاقه", "صوره", "الصوره", "المرحله", "مرحله", "الخطه", "خطه", "العمليه", "عمليه"];
  var TA_SET = {}; TA_MARBUTA.forEach(function (w) { if (w.slice(-1) !== "_") TA_SET[w] = w.slice(0, -1) + "ة"; });

  // ---------------------------------------------------------------- the checks
  var PRESET_LABELS = {
    ar: { adult: "مواصفة منطوق، للبالغين (42 حرفًا، 20 حرفًا/ث)", adult17: "مواصفة منطوق، للبالغين عند طلب العميل (42 حرفًا، 17 حرفًا/ث)", children: "مواصفة منطوق، للأطفال (42 حرفًا، 13 حرفًا/ث)", streamAr: "منصات البث، للبالغين (42 حرفًا، 20 حرفًا/ث)", streamArKids: "منصات البث، للأطفال (42 حرفًا، 17 حرفًا/ث)", broadcast: "مواصفة منطوق الأضيق (37 حرفًا، 15 حرفًا/ث)" },
    tr: { adult: "Mantuq, yetişkin (42 karakter, 20 kr/sn)", adult17: "Mantuq, yetişkin, müşteri seçeneği (42 karakter, 17 kr/sn)", children: "Mantuq, çocuk (42 karakter, 13 kr/sn)", streamAr: "Yayın platformu Arapça, yetişkin (42 karakter, 20 kr/sn)", streamArKids: "Yayın platformu Arapça, çocuk (42 karakter, 17 kr/sn)", broadcast: "Mantuq, daha sıkı (37 karakter, 15 kr/sn)" }
  };
  var CATS_I18N = {
    ar: { format: "الملف وتسلسل الترجمات", timing: "التوقيت", length: "الطول وسرعة القراءة", ortho: "الإملاء العربي", punct: "الترقيم والمسافات", rtl: "اتجاه النص", style: "الاتساق" },
    tr: { format: "Dosya ve numaralandırma", timing: "Zamanlama", length: "Satır uzunluğu ve okuma hızı", ortho: "Arapça yazım", punct: "Noktalama ve boşluk", rtl: "Sağdan sola ve yön işaretleri", style: "Tutarlılık" }
  };
  function presetLabel(k, lang) { return (PRESET_LABELS[lang] || {})[k] || PRESETS[k].label; }
  function catLabel(k, lang) { return (CATS_I18N[lang] || {})[k] || CATS[k]; }

  var CATS = {
    format: "File and numbering",
    timing: "Timing",
    length: "Line length and reading speed",
    ortho: "Arabic orthography",
    punct: "Punctuation and spacing",
    rtl: "Right-to-left and direction marks",
    style: "Consistency"
  };

  // ---------------------------------------------------------------- messages
  // Every finding is a code plus parameters; the text is built per language.
  // p.l is the line number inside the cue, p.w a word, p.f its fix.
  function q(s) { return "«" + s + "»"; }
  var MSG = {
    en: {
      unparsed: function (p) { return (p.line ? "Line " + p.line + ": " : "") + ({ frames: "the timing is in frames (00:00:04:12); SRT needs milliseconds (00:00:04,480). Convert it in Subtitle Edit.", badtime: "the timing could not be read.", notime: "no timing line, so this part is not a subtitle." }[p.why] || "this part could not be read as a subtitle.") + " It is copied unchanged into the fixed file: \"" + p.snippet + "\""; },
      noblank: function () { return "No empty line between this subtitle and the one before it, so they were joined in the file. Add an empty line between them."; },
      indexmissing: function () { return "Cue number missing or not a number before the timecode."; },
      indexjump: function (p) { return "Cue number " + p.got + " is out of sequence."; },
      empty: function () { return "Empty subtitle: timecode with no text."; },
      blankline: function () { return "Line containing only spaces."; },
      negdur: function (p) { return "End time is not after start time (" + p.tc + ")."; },
      short: function (p) { return "On screen " + p.d + " s, minimum " + p.min + " s."; },
      long: function (p) { return "On screen " + p.d + " s, maximum " + p.max + " s."; },
      overlap: function (p) { return "Overlaps the next subtitle by " + p.s + " s."; },
      gap: function (p) { return "Gap to the next subtitle is " + p.ms + " ms, minimum " + p.fr + (p.fr === 1 ? " frame (" : " frames (") + p.minms + " ms at " + p.fps + " fps)."; },
      order: function () { return "Starts before the previous subtitle: cues are out of time order."; },
      lines: function (p) { return p.n + " lines, maximum " + p.max + "."; },
      cpl: function (p) { return "Line " + p.l + " is " + p.n + " characters, limit " + p.max + "."; },
      cps: function (p) { return "Reading speed " + p.cps + " cps (" + p.n + " characters in " + p.d + " s), limit " + p.max + "."; },
      unneeded2: function (p) { return "The two lines would fit on one line (" + p.n + " characters with the joining space)."; },
      trim: function (p) { return "Line " + p.l + ": leading or trailing space."; },
      dblspace: function (p) { return "Line " + p.l + ": double space inside the line."; },
      latinpunct: function (p) { return "Line " + p.l + ": Latin comma, semicolon or question mark in Arabic text; Arabic uses ، ؛ ؟"; },
      spacebefore: function (p) { return "Line " + p.l + ": space before a punctuation mark."; },
      spaceafter: function (p) { return "Line " + p.l + ": no space after ، ؛ or ؟"; },
      leadpunct: function (p) { return "Line " + p.l + ": line starts with punctuation. This usually means punctuation was moved to fix display in a left-to-right editor; it will show at the wrong end on players that handle Arabic correctly."; },
      trailingdash: function (p) { return "Line " + p.l + ": dialogue dash at the end of the line; in Arabic it belongs at the start."; },
      repeat: function (p) { return "Line " + p.l + ": repeated word " + q(p.w) + "."; },
      tags: function (p) { return "Unbalanced <" + p.t + "> tags (" + p.o + " opened, " + p.c + " closed)."; },
      bidi: function (p) { return "Direction embedding characters are unbalanced (" + p.o + " opened, " + p.c + " closed). Some players will reverse the rest of the line."; },
      override: function () { return "Contains a direction override character (LRO or RLO), which forces letter order and often scrambles Arabic."; },
      mixed: function () { return "Latin text inside an Arabic subtitle. Check that punctuation and numbers around it display in the right order."; },
      tatweel: function () { return "Tatweel (ـ) used to stretch letters. It adds width and is not standard in subtitles."; },
      digitsmix: function () { return "Western (0-9) and Arabic-Indic (٠-٩) digits in the same subtitle."; },
      persdigits: function () { return "Persian or Urdu digits (۰-۹) in Arabic text. Arabic uses ٠-٩ or 0-9."; },
      persletters: function () { return "Persian or Urdu letter forms (ی ک ہ ھ ے) in Arabic text, usually from a Persian keyboard. Arabic uses ي ك ه."; },
      dbldiac: function () { return "The same diacritic is typed twice on one letter."; },
      straydiac: function () { return "A diacritic stands alone at the start of a word, not on a letter."; },
      tamid: function () { return "Ta marbuta (ة) in the middle of a word. It only appears at the end of a word."; },
      maqmid: function () { return "Alef maqsura (ى) in the middle of a word. It only appears at the end of a word."; },
      hamza: function (p) { return q(p.w) + " is missing its hamza: " + p.f + "."; },
      hamzarev: function (p) { return q(p.w) + " needs a hamza: " + p.f + ", depending on the sentence."; },
      misspell: function (p) { return q(p.w) + " is misspelled: " + p.f + "."; },
      spellrev: function (p) { return q(p.w) + ": check the spelling. It may be " + p.f + ", depending on the sentence."; },
      maqsura: function (p) { return q(p.w) + " ends in ya where standard spelling has alef maqsura: " + p.f + "."; },
      dotlessya: function (p) { return q(p.w) + " is written with dotless ya (ى). Standard spelling is " + p.f + "; check the client's house style."; },
      tamarbuta: function (p) { return q(p.w) + " ends in ha where it should end in ta marbuta: " + p.f + "."; },
      "tamarbuta?": function (p) { return q(p.w) + " ends in ha (ه). If it is a feminine noun, it should end in ta marbuta (ة)."; },
      digitsfile: function (p) { return "The file mixes digit styles: " + p.w + " Western, " + p.i + " Arabic-Indic, " + p.p + " Persian. Pick one and apply it throughout."; },
      diacmix: function (p) { return p.d + " of " + p.a + " Arabic subtitles carry diacritics and the rest do not. That is fine if they only remove ambiguity; check that it is deliberate."; },
      tanween: function (p) { return "Tanween fath is placed both before the alef (" + p.b + "x, ًا) and after it (" + p.a + "x, اً). Use one convention."; },
      ellipsis: function () { return "Both three dots (...) and the single ellipsis character (…) are used."; },
      masool: function () { return "Both مسؤول and مسئول appear. Both are accepted; use one."; },
      dotlessyafile: function (p) { return "Final ya is written dotless (ى) in " + p.n + " places. This is a common Egyptian convention; most streaming Arabic style guides require the dotted ي."; }
    },
    ar: {
      unparsed: function (p) { return (p.line ? "السطر " + p.line + ": " : "") + ({ frames: "التوقيت مكتوب بالإطارات (\u206600:00:04:12\u2069)، وملف SRT يحتاج إلى التوقيت بالملّي ثانية (\u206600:00:04,480\u2069). حوّله في Subtitle Edit.", badtime: "تعذّرت قراءة التوقيت.", notime: "لا يوجد سطر توقيت، فهذا الجزء ليس ترجمة." }[p.why] || "تعذّرت قراءة هذا الجزء على أنه ترجمة.") + " ويُنسخ كما هو إلى الملف المصحَّح: " + q(p.snippet); },
      noblank: function () { return "لا يوجد سطر فارغ بين هذه الترجمة والترجمة السابقة، فاندمجتا في الملف. أضف سطرًا فارغًا بينهما."; },
      indexmissing: function () { return "رقم الترجمة قبل التوقيت مفقود أو ليس رقمًا."; },
      indexjump: function (p) { return "رقم الترجمة " + p.got + " خارج التسلسل."; },
      empty: function () { return "ترجمة فارغة: توقيت بلا نص."; },
      blankline: function () { return "سطر لا يحتوي إلا على مسافات."; },
      negdur: function (p) { return "وقت النهاية ليس بعد وقت البداية (" + p.tc + ")."; },
      short: function (p) { return "مدة الظهور " + p.d + " ث، والحد الأدنى " + p.min + " ث."; },
      long: function (p) { return "مدة الظهور " + p.d + " ث، والحد الأقصى " + p.max + " ث."; },
      overlap: function (p) { return "تتداخل مع الترجمة التالية بمقدار " + p.s + " ث."; },
      gap: function (p) { return "الفاصل قبل الترجمة التالية " + p.ms + " ملّي ثانية، والحد الأدنى بالإطارات: " + p.fr + " (" + p.minms + " ملّي ثانية عند " + p.fps + " إطارًا في الثانية)."; },
      order: function () { return "تبدأ قبل الترجمة السابقة: الترتيب الزمني مختل."; },
      lines: function (p) { return "عدد الأسطر " + p.n + "، والحد الأقصى " + p.max + "."; },
      cpl: function (p) { return "السطر " + p.l + ": عدد الحروف " + p.n + "، والحد " + p.max + "."; },
      cps: function (p) { return "سرعة القراءة " + p.cps + " حرف/ث (عدد الحروف " + p.n + " في " + p.d + " ث)، والحد " + p.max + "."; },
      unneeded2: function (p) { return "يتسع سطر واحد لهذين السطرين (عدد الحروف مع المسافة بينهما: " + p.n + ")."; },
      trim: function (p) { return "السطر " + p.l + ": مسافة في أوله أو آخره."; },
      dblspace: function (p) { return "السطر " + p.l + ": مسافة مزدوجة داخل السطر."; },
      latinpunct: function (p) { return "السطر " + p.l + ": علامة ترقيم لاتينية (فاصلة أو فاصلة منقوطة أو علامة استفهام) في نص عربي؛ وصورتها العربية: ، ؛ ؟"; },
      spacebefore: function (p) { return "السطر " + p.l + ": مسافة قبل علامة الترقيم."; },
      spaceafter: function (p) { return "السطر " + p.l + ": لا مسافة بعد ، أو ؛ أو ؟"; },
      leadpunct: function (p) { return "السطر " + p.l + ": يبدأ بعلامة ترقيم. يحدث هذا عادة حين تُنقل العلامة لتبدو صحيحة في برنامج تحرير يعرض النص من اليسار إلى اليمين، فتظهر في الطرف الخاطئ في المشغلات التي تعرض العربية عرضًا صحيحًا."; },
      trailingdash: function (p) { return "السطر " + p.l + ": شرطة الحوار في آخر السطر، ومكانها في العربية أوله."; },
      repeat: function (p) { return "السطر " + p.l + ": كلمة مكررة " + q(p.w) + "."; },
      tags: function (p) { return "وسوم <" + p.t + "> غير متوازنة (فتح: " + p.o + "، إغلاق: " + p.c + ")."; },
      bidi: function (p) { return "علامات تضمين الاتجاه غير متوازنة (فتح: " + p.o + "، إغلاق: " + p.c + "). بعض المشغلات ستعكس بقية السطر."; },
      override: function () { return "تحتوي على علامة فرض اتجاه (LRO أو RLO) تفرض ترتيب الحروف، وكثيرًا ما تشوّه النص العربي."; },
      mixed: function () { return "نص لاتيني داخل ترجمة عربية. تأكّد من أن علامات الترقيم والأرقام حوله تظهر بالترتيب الصحيح."; },
      tatweel: function () { return "تطويل (ـ) لمدّ الحروف. يزيد عرض السطر، وليس من أعراف الترجمة على الشاشة."; },
      digitsmix: function () { return "أرقام غربية (0-9) وأرقام هندية (٠-٩) في الترجمة نفسها."; },
      persdigits: function () { return "أرقام فارسية أو أردية (۰-۹) في نص عربي. وفي العربية تُستخدم ٠-٩ أو 0-9."; },
      persletters: function () { return "حروف فارسية أو أردية (ی ک ہ ھ ے) في نص عربي، غالبًا من لوحة مفاتيح فارسية. في العربية: ي ك ه."; },
      dbldiac: function () { return "الحركة نفسها مكتوبة مرتين على حرف واحد."; },
      straydiac: function () { return "حركة منفردة في أول الكلمة لا تقع على حرف."; },
      tamid: function () { return "تاء مربوطة (ة) في وسط الكلمة، ولا تقع إلا في آخرها."; },
      maqmid: function () { return "ألف مقصورة (ى) في وسط الكلمة، ولا تقع إلا في آخرها."; },
      hamza: function (p) { return q(p.w) + " بلا همزة، والصواب: " + p.f + "."; },
      hamzarev: function (p) { return q(p.w) + " تحتاج إلى همزة: " + p.f + " بحسب السياق."; },
      misspell: function (p) { return q(p.w) + " خطأ إملائي، والصواب: " + p.f + "."; },
      spellrev: function (p) { return "راجع كتابة " + q(p.w) + "، فقد تكون " + p.f + " بحسب السياق."; },
      maqsura: function (p) { return q(p.w) + " تنتهي بياء، والصواب بألف مقصورة: " + p.f + "."; },
      dotlessya: function (p) { return q(p.w) + " مكتوبة بياء غير منقوطة (ى)، والإملاء القياسي " + p.f + "؛ راجع دليل أسلوب العميل."; },
      tamarbuta: function (p) { return q(p.w) + " تنتهي بهاء، والصواب بتاء مربوطة: " + p.f + "."; },
      "tamarbuta?": function (p) { return q(p.w) + " تنتهي بهاء (ه). إن كانت اسمًا مؤنثًا فالصواب تاء مربوطة (ة)."; },
      digitsfile: function (p) { return "يخلط الملف أنماط الأرقام (غربية: " + p.w + "، هندية: " + p.i + "، فارسية: " + p.p + "). اختر نمطًا واحدًا والتزمه في الملف كله."; },
      diacmix: function (p) { return "عدد الترجمات المشكولة " + p.d + " من أصل " + p.a + "، والباقي بلا تشكيل. لا بأس إن كان التشكيل لرفع اللبس فقط؛ تأكّد من أنه مقصود."; },
      tanween: function (p) { return "تنوين الفتح موضوع قبل الألف (ًا: " + p.b + ") وبعدها (اً: " + p.a + "). التزم طريقة واحدة."; },
      ellipsis: function () { return "استُعملت النقاط الثلاث (...) وعلامة الحذف الواحدة (…) معًا."; },
      masool: function () { return "وردت الكتابتان «مسؤول» و«مسئول» معًا. كلتاهما مقبولة؛ التزم إحداهما."; },
      dotlessyafile: function (p) { return "الياء الأخيرة غير منقوطة (ى)، وعدد المواضع: " + p.n + ". هذا عُرف مصري شائع، وأغلب أدلة الأسلوب العربية في منصات البث تطلب الياء المنقوطة (ي)."; }
    },
    tr: {
      unparsed: function (p) { return (p.line ? p.line + ". satır: " : "") + ({ frames: "zamanlama kare olarak yazılmış (00:00:04:12); SRT milisaniye ister (00:00:04,480). Subtitle Edit'te dönüştürün.", badtime: "zamanlama okunamadı.", notime: "zamanlama satırı yok, bu bölüm bir altyazı değil." }[p.why] || "bu bölüm altyazı olarak okunamadı.") + " Düzeltilmiş dosyaya olduğu gibi kopyalanır: \"" + p.snippet + "\""; },
      noblank: function () { return "Bu altyazı ile öncekinin arasında boş satır yok, bu yüzden dosyada birleşmişler. Aralarına boş bir satır ekleyin."; },
      indexmissing: function () { return "Zaman kodundan önce altyazı numarası yok veya sayı değil."; },
      indexjump: function (p) { return p.got + " numaralı altyazı sıra dışında."; },
      empty: function () { return "Boş altyazı: metinsiz zaman kodu."; },
      blankline: function () { return "Yalnızca boşluk içeren satır."; },
      negdur: function (p) { return "Bitiş zamanı başlangıçtan sonra değil (" + p.tc + ")."; },
      short: function (p) { return "Ekranda " + p.d + " sn, en az " + p.min + " sn olmalı."; },
      long: function (p) { return "Ekranda " + p.d + " sn, en fazla " + p.max + " sn olmalı."; },
      overlap: function (p) { return "Sonraki altyazıyla " + p.s + " sn çakışıyor."; },
      gap: function (p) { return "Sonraki altyazıya boşluk " + p.ms + " ms; en az " + p.fr + " kare (" + p.fps + " fps'de " + p.minms + " ms) olmalı."; },
      order: function () { return "Önceki altyazıdan önce başlıyor: altyazılar zaman sırasında değil."; },
      lines: function (p) { return p.n + " satır, en fazla " + p.max + "."; },
      cpl: function (p) { return p.l + ". satır " + p.n + " karakter, sınır " + p.max + "."; },
      cps: function (p) { return "Okuma hızı saniyede " + p.cps + " karakter (" + p.d + " sn'de " + p.n + " karakter), sınır " + p.max + "."; },
      unneeded2: function (p) { return "İki satır tek satıra sığar (birleştirme boşluğuyla " + p.n + " karakter)."; },
      trim: function (p) { return p.l + ". satır: başta veya sonda boşluk."; },
      dblspace: function (p) { return p.l + ". satır: satır içinde çift boşluk."; },
      latinpunct: function (p) { return p.l + ". satır: Arapça metinde Latin virgül, noktalı virgül veya soru işareti; Arapçada ، ؛ ؟ kullanılır."; },
      spacebefore: function (p) { return p.l + ". satır: noktalama işaretinden önce boşluk."; },
      spaceafter: function (p) { return p.l + ". satır: ، ؛ veya ؟ işaretinden sonra boşluk yok."; },
      leadpunct: function (p) { return p.l + ". satır: satır noktalama işaretiyle başlıyor. Bu genellikle işaretin soldan sağa bir editörde doğru görünsün diye taşındığı anlamına gelir; Arapçayı doğru gösteren oynatıcılarda yanlış uçta görünür."; },
      trailingdash: function (p) { return p.l + ". satır: diyalog çizgisi satır sonunda; Arapçada başta olmalı."; },
      repeat: function (p) { return p.l + ". satır: tekrarlanan kelime " + q(p.w) + "."; },
      tags: function (p) { return "<" + p.t + "> etiketleri dengesiz (" + p.o + " açılış, " + p.c + " kapanış)."; },
      bidi: function (p) { return "Yön gömme karakterleri dengesiz (" + p.o + " açılış, " + p.c + " kapanış). Bazı oynatıcılar satırın kalanını ters çevirir."; },
      override: function () { return "Harf sırasını zorlayan bir yön geçersiz kılma karakteri (LRO veya RLO) içeriyor; Arapçayı sık sık bozar."; },
      mixed: function () { return "Arapça altyazı içinde Latin metin. Çevresindeki noktalama ve sayıların doğru sırada göründüğünü kontrol edin."; },
      tatweel: function () { return "Harfleri uzatmak için tatvil (ـ) kullanılmış. Genişlik ekler, altyazıda standart değildir."; },
      digitsmix: function () { return "Aynı altyazıda Batı (0-9) ve Arap-Hint (٠-٩) rakamları."; },
      persdigits: function () { return "Arapça metinde Farsça veya Urduca rakamlar (۰-۹). Arapçada ٠-٩ veya 0-9 kullanılır."; },
      persletters: function () { return "Arapça metinde Farsça veya Urduca harf biçimleri (ی ک ہ ھ ے), genellikle Farsça klavyeden. Arapçada ي ك ه kullanılır."; },
      dbldiac: function () { return "Aynı hareke bir harfe iki kez yazılmış."; },
      straydiac: function () { return "Kelime başında bir harfe bağlı olmayan hareke."; },
      tamid: function () { return "Kelime ortasında te merbuta (ة); yalnızca kelime sonunda bulunur."; },
      maqmid: function () { return "Kelime ortasında elif maksura (ى); yalnızca kelime sonunda bulunur."; },
      hamza: function (p) { return q(p.w) + " hemzesiz yazılmış; doğrusu: " + p.f + "."; },
      hamzarev: function (p) { return q(p.w) + " hemze gerektirir: cümleye göre " + p.f + "."; },
      misspell: function (p) { return q(p.w) + " yanlış yazılmış: " + p.f + "."; },
      spellrev: function (p) { return q(p.w) + ": yazımı kontrol edin. Cümleye göre " + p.f + " olabilir."; },
      maqsura: function (p) { return q(p.w) + " ye ile bitiyor; standart yazımı elif maksura ile: " + p.f + "."; },
      dotlessya: function (p) { return q(p.w) + " noktasız ye (ى) ile yazılmış. Standart yazımı " + p.f + "; müşterinin üslup kılavuzuna bakın."; },
      tamarbuta: function (p) { return q(p.w) + " he ile bitiyor; te merbuta ile bitmeli: " + p.f + "."; },
      "tamarbuta?": function (p) { return q(p.w) + " he (ه) ile bitiyor. Dişil bir isimse te merbuta (ة) ile bitmeli."; },
      digitsfile: function (p) { return "Dosyada rakam biçimleri karışık: " + p.w + " Batı, " + p.i + " Arap-Hint, " + p.p + " Farsça. Birini seçip her yerde kullanın."; },
      diacmix: function (p) { return p.a + " Arapça altyazının " + p.d + " tanesinde hareke var, diğerlerinde yok. Yalnızca anlam belirsizliğini gidermek içinse sorun değil; bilinçli olduğunu kontrol edin."; },
      tanween: function (p) { return "Fetha tenvini hem eliften önce (" + p.b + " kez, ًا) hem sonra (" + p.a + " kez, اً) konmuş. Tek bir kullanım seçin."; },
      ellipsis: function () { return "Hem üç nokta (...) hem tek üç nokta karakteri (…) kullanılmış."; },
      masool: function () { return "مسؤول ve مسئول yazımlarının ikisi de geçiyor. İkisi de kabul edilir; birini kullanın."; },
      dotlessyafile: function (p) { return "Son ye " + p.n + " yerde noktasız (ى) yazılmış. Bu yaygın bir Mısır kullanımıdır; yayın platformlarının Arapça kılavuzlarının çoğu noktalı ي ister."; }
    }
  };
  function message(issue, lang) {
    var code = issue.code === "index" ? ((issue.p || {}).kind === "missing" ? "indexmissing" : "indexjump") : issue.code;
    var set = MSG[lang] || MSG.en, f = set[code] || MSG.en[code];
    var out = f ? f(issue.p || {}) : issue.code;
    return lang === "tr" ? out.replace(/(\d)\.(\d)/g, "$1,$2") : out; // Turkish decimal comma
  }

  function run(text, opts) {
    opts = opts || {};
    var P = Object.assign({}, PRESETS[opts.preset || "adult"] || PRESETS.adult, opts.custom || {});
    var fps = opts.fps || 25;
    var gapMin = P.gapFrames / fps;
    var parsed = parse(text);
    var cues = parsed.cues;
    var issues = [];
    function add(sev, cat, code, cue, p, fix) {
      var it = { sev: sev, cat: cat, code: code, cue: cue ? cue.n : null, tc: cue ? fmt(cue.start) : "", p: p || {}, fix: fix || null };
      it.msg = message(it, "en");
      issues.push(it);
      return it;
    }
    function f2(x) { return x.toFixed(2); }

    parsed.problems.forEach(function (p) { add("error", "format", "unparsed", null, { snippet: p.snippet, line: p.line, why: p.why }); });
    if (!cues.length) {
      return { ok: false, format: parsed.format, preset: P, fps: fps, cues: 0, issues: issues, stats: null };
    }

    // file-wide accumulators for consistency checks
    var diacCues = 0, arCues = 0, westDigits = 0, indicDigits = 0, persDigits = 0;
    var tanweenBefore = 0, tanweenAfter = 0, ellipsis3 = 0, ellipsis1 = 0;
    var masoolW = 0, masoolY = 0, cpsList = [], overCps = 0, overCpl = 0;
    var dotlessYa = [];
    // "is this ه really ة?" guesses are shown only when the file shows the habit (a sure case, or many guesses);
    // in standard text nearly every guess is a correct word (الجاه, التوجه, رحمه الله)
    var taGuess = [], taSure = 0;

    cues.forEach(function (c, i) {
      var vis = c.lines.filter(function (l) { return l.trim() !== ""; });
      var txt = vis.join("\n");
      var plain = txt.replace(TAG_RE, "");
      var dur = c.end - c.start;
      var ar = isArabic(plain);
      if (ar) arCues++;

      // ---- format
      if (c.badIndex) add("warn", "format", "index", c, { kind: "missing" });
      else if (c.indexJump) add("warn", "format", "index", c, { kind: "jump", got: c.indexJump });
      if (c.noBlankBefore) add("warn", "format", "noblank", c);
      if (!vis.length) add("error", "format", "empty", c);
      if (c.lines.some(function (l) { return l !== "" && l.trim() === ""; })) add("info", "punct", "blankline", c);

      // ---- timing
      if (dur <= 0) add("error", "timing", "negdur", c, { tc: c.rawTc });
      else {
        if (dur < P.minDur - 0.0005) add("warn", "timing", "short", c, { d: f2(dur), min: P.minDur.toFixed(3) });
        if (dur > P.maxDur + 0.0005) add("warn", "timing", "long", c, { d: f2(dur), max: P.maxDur });
      }
      var nx = cues[i + 1];
      if (nx) {
        var gap = nx.start - c.end;
        if (gap < -0.0005) add("error", "timing", "overlap", c, { s: Math.abs(gap).toFixed(3) });
        else if (gap < gapMin - 0.0005) add("warn", "timing", "gap", c, { ms: Math.round(gap * 1000), fr: P.gapFrames, minms: Math.round(gapMin * 1000), fps: fps });
        if (nx.start < c.start - 0.0005) add("error", "timing", "order", nx);
      }

      // ---- length
      if (vis.length > P.lines) add("error", "length", "lines", c, { n: vis.length, max: P.lines });
      vis.forEach(function (l, k) {
        var L = seLen(l.trim());
        if (L > P.cpl) { overCpl++; add("error", "length", "cpl", c, { l: k + 1, n: L, max: P.cpl }); }
      });
      if (dur > 0 && vis.length) {
        var nch = vis.reduce(function (a, l) { return a + seLen(l.trim()); }, 0);
        var cps = nch / dur;
        cpsList.push(cps);
        if (cps > P.cps + 0.05) { overCps++; add(cps > P.cps + 3 ? "error" : "warn", "length", "cps", c, { cps: cps.toFixed(1), n: nch, d: f2(dur), max: P.cps }); }
      }
      if (vis.length === 2) {
        var a = seLen(vis[0].trim()), b = seLen(vis[1].trim());
        if (a + b + 1 <= P.cpl && /* joined with a space */ !/^[-‐‑]/.test(vis[1].trim())) add("info", "length", "unneeded2", c, { n: a + b + 1 });
      }

      // ---- punctuation and spacing (all lines)
      vis.forEach(function (l, k) {
        var L1 = { l: k + 1 };
        if (/^\s+\S/.test(l) || /\S\s+$/.test(l)) add("info", "punct", "trim", c, L1, "trim");
        if (/\S {2,}\S/.test(l)) add("info", "punct", "dblspace", c, L1, "dblspace");
        if (isArabic(l)) {
          if (LATIN_AFTER_AR.test(l.replace(TAG_RE, ""))) add("warn", "punct", "latinpunct", c, L1, "latinpunct");
          if (/\s[،؛؟!:.]/.test(l) && !/\s\.\.\./.test(l)) add("warn", "punct", "spacebefore", c, L1);
          if (/[،؛؟][^\s"'»)\]<]/.test(l)) add("warn", "punct", "spaceafter", c, L1);
          var tl = l.replace(TAG_RE, "").trim();
          if (/^[.،,!?؟:;]+\s*[؀-ۿ]/.test(tl)) add("warn", "rtl", "leadpunct", c, L1);
          if (/[؀-ۿ]\s*[-‐‑]$/.test(tl)) add("warn", "rtl", "trailingdash", c, L1);
          var rep = tl.match(/(^|\s)([؀-ۿ]+)\s+\2(?=\s|$|[،.؟!])/);
          if (rep) add("warn", "style", "repeat", c, { l: k + 1, w: rep[2] });
        }
        if (/\.\.\./.test(l)) ellipsis3++;
        if (/…/.test(l)) ellipsis1++;
      });
      ["i", "b", "u"].forEach(function (t) {
        var o = (txt.match(new RegExp("<" + t + ">", "gi")) || []).length, cl = (txt.match(new RegExp("</" + t + ">", "gi")) || []).length;
        if (o !== cl) add("warn", "format", "tags", c, { t: t, o: o, c: cl });
      });

      // ---- RTL control characters
      var emb = (txt.match(/[‪‫‭‮]/g) || []).length, pdf = (txt.match(/‬/g) || []).length;
      if (emb !== pdf) add("warn", "rtl", "bidi", c, { o: emb, c: pdf });
      if (/[‭‮]/.test(txt)) add("warn", "rtl", "override", c);
      if (ar && /[A-Za-z]{2,}/.test(plain)) add("info", "rtl", "mixed", c);

      if (!ar) return;
      // ---- Arabic orthography
      // only tatweel that stretches a word; بـ10, هـ (Hijri) and الـ28 are correct conventions
      if (/[ء-ي]ـ+[ء-ي]/.test(txt)) add("warn", "ortho", "tatweel", c, null, "tatweel");
      var w = (plain.match(/[0-9]/g) || []).length, ind = (plain.match(/[٠-٩]/g) || []).length, pers = (plain.match(/[۰-۹]/g) || []).length;
      westDigits += w; indicDigits += ind; persDigits += pers;
      if (w && (ind || pers)) add("warn", "ortho", "digitsmix", c);
      if (pers) add("warn", "ortho", "persdigits", c);
      if (/[یکھہے]/.test(plain)) add("error", "ortho", "persletters", c, null, "persletters");
      if (HARAKAT_RE.test(plain)) diacCues++;
      if (/اً/.test(plain)) tanweenAfter++;
      if (/ًا/.test(plain)) tanweenBefore++;
      if (/([ً-ْ])\1/.test(plain)) add("warn", "ortho", "dbldiac", c);
      if (/(^|\s)[ً-ْ]/.test(plain)) add("warn", "ortho", "straydiac", c);
      if (/ة[ء-ي]/.test(plain)) add("error", "ortho", "tamid", c);
      if (/ى[ء-ي]/.test(plain)) add("error", "ortho", "maqmid", c);

      (plain.match(AR_WORD_RE) || []).forEach(function (raw) {
        var wd = bare(raw);
        // conjunction/preposition prefixes و ف ب ل ك are stripped for the lookups
        var stems = [wd];
        // strip a prefix only when the whole word is not itself a real word; ك is never stripped from a short
        // stem (كأنت, كأنا are rare, كانت and كانا are common)
        if (/^[وفبلك]/.test(wd) && wd.length > 3 && !ROOT_INITIAL[wd] && !WHOLE_OK[wd] && !(wd[0] === "ك" && wd.length <= 4)) stems.push(wd.slice(1));
        if (/^(وال|فال|بال|كال)/.test(wd)) stems.push("ال" + wd.slice(3));
        for (var s = 0; s < stems.length; s++) {
          var st = stems[s], pre = wd.slice(0, wd.length - st.length);
          if (st === "للى") continue;
          if (MISSPELL[st]) { add("warn", "ortho", "misspell", c, { w: wd, f: pre + MISSPELL[st] }, { from: wd, to: pre + MISSPELL[st] }); return; }
          if (SPELL_REVIEW[st] && s === 0) { add("info", "ortho", "spellrev", c, { w: wd, f: SPELL_REVIEW[st] }); return; }
          if (HAMZA[st] && /^[بل]$/.test(pre) && st.length <= 3) { add("info", "ortho", "hamzarev", c, { w: wd, f: pre + HAMZA[st] }); return; }
          if (HAMZA[st]) { add("warn", "ortho", "hamza", c, { w: wd, f: pre + HAMZA[st] }, { from: wd, to: pre + HAMZA[st] }); return; }
          if (HAMZA_REVIEW[st] && s === 0) { add("info", "ortho", "hamzarev", c, { w: wd, f: HAMZA_REVIEW[st] }); return; }
          if (MAQSURA_WORDS[st]) { add("warn", "ortho", "maqsura", c, { w: wd, f: pre + MAQSURA_WORDS[st] }, { from: wd, to: pre + MAQSURA_WORDS[st] }); return; }
          if (DOTLESS_YA[st]) { dotlessYa.push(c.n); add("info", "ortho", "dotlessya", c, { w: wd, f: pre + DOTLESS_YA[st] }, { from: wd, to: pre + DOTLESS_YA[st] }); return; }
          if (TA_SET[st] && !/^ال/.test(st)) { taGuess.push([c, { w: wd }]); return; }
          if (TA_SET[st]) { taSure++; add("warn", "ortho", "tamarbuta", c, { w: wd, f: pre + TA_SET[st] }, { from: wd, to: pre + TA_SET[st] }); return; }
        }
        // generic ta marbuta heuristic: definite noun ending in ه, not a known ه word
        if (/^(و|ف|ب|ك)?ال[ء-ي]{2,}ه$/.test(wd) && !HA_OK_SET[wd] && !HA_OK_SET[wd.replace(/^[وفبك]/, "")]) {
          taGuess.push([c, { w: wd }]);
        }
        if (/ؤول|ئول/.test(wd)) { if (/ؤول/.test(wd)) masoolW++; else masoolY++; }
      });
    });

    var taWords = {}; taGuess.forEach(function (g) { taWords[g[1].w] = 1; });
    if (taSure >= 2 || Object.keys(taWords).length >= 10) taGuess.forEach(function (g) { add("info", "ortho", "tamarbuta?", g[0], g[1]); });

    // ---- file-wide consistency
    var digitKinds = (westDigits ? 1 : 0) + (indicDigits ? 1 : 0) + (persDigits ? 1 : 0);
    if (digitKinds > 1) add("warn", "style", "digitsfile", null, { w: westDigits, i: indicDigits, p: persDigits });
    if (arCues && diacCues && diacCues / arCues > 0.02 && diacCues / arCues < 0.6) add("info", "style", "diacmix", null, { d: diacCues, a: arCues });
    if (tanweenBefore && tanweenAfter) add("warn", "style", "tanween", null, { b: tanweenBefore, a: tanweenAfter });
    if (ellipsis3 && ellipsis1) add("info", "style", "ellipsis", null);
    if (masoolW && masoolY) add("info", "style", "masool", null);
    if (dotlessYa.length > 3) add("info", "style", "dotlessyafile", null, { n: dotlessYa.length });

    var stats = null;
    if (cpsList.length) {
      var sorted = cpsList.slice().sort(function (a, b) { return a - b; });
      stats = {
        avgCps: cpsList.reduce(function (a, b) { return a + b; }, 0) / cpsList.length,
        peakCps: sorted[sorted.length - 1],
        medianCps: sorted[Math.floor(sorted.length / 2)],
        overCps: overCps, overCpl: overCpl,
        runtime: cues[cues.length - 1].end - cues[0].start,
        arabicShare: arCues / cues.length
      };
    }
    var counts = { error: 0, warn: 0, info: 0 };
    issues.forEach(function (x) { counts[x.sev]++; });
    return { ok: true, format: parsed.format, preset: P, fps: fps, cues: cues.length, parsed: parsed, issues: issues, counts: counts, stats: stats };
  }

  // ---------------------------------------------------------------- safe auto-fix
  // Edits only the subtitle text lines, in place, and copies every other line of the file unchanged:
  // headers, timings, VTT settings, cue ids and any part that could not be read. Changes that cannot alter
  // meaning: spacing, Latin , ; ? right after Arabic, tatweel between letters, Persian letter forms,
  // and (optionally) one digit style. Spelling suggestions are never written. Tags are never touched.
  function fixText(l, fixes, opts) {
    // work outside tags only
    return l.split(/(<[^>]+>|\{\\[^}]*\})/).map(function (seg, n) {
      if (n % 2) return seg;
      if (!isArabic(seg)) return seg;
      seg = seg.replace(/([\u0621-\u064A])ـ+(?=[\u0621-\u064A\u064B-\u0652])/g, "$1")
               .replace(/ی/g, "ي").replace(/ک/g, "ك").replace(/[ہھ]/g, "ه").replace(/ے/g, "ي")
               .replace(/([\u0621-\u064A\u0671-\u06D3][\u064B-\u0652\u0670]*)\s*([,;?])(?![0-9])/g, function (m, a, p) { return a + { ",": "،", ";": "؛", "?": "؟" }[p]; })
               .replace(/([^\s])\s+([،؛؟])/g, "$1$2");
      (fixes || []).forEach(function (f) {
        if (!opts.keepDotlessYa || !/ى$/.test(f.from)) {
          seg = seg.replace(new RegExp("(^|[^\\u0621-\\u064A])" + f.from + "(?=$|[^\\u0621-\\u064A])", "g"), "$1" + f.to);
        }
      });
      if (opts.digits === "western") seg = seg.replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); }).replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
      if (opts.digits === "indic") seg = seg.replace(/[0-9]/g, function (d) { return String.fromCharCode(0x0660 + +d); }).replace(/[۰-۹]/g, function (d) { return String.fromCharCode(0x0660 + d.charCodeAt(0) - 0x06F0); });
      return seg;
    }).join("");
  }
  function autofix(text, result, opts) {
    opts = opts || {};
    var parsed = result.parsed;
    var L = parsed.src.slice();
    var byCue = {};
    // Dictionary spellings (hamza, alef maqsura, ta marbuta, dotless ya) are never written into the file:
    // a word can be right as written (كانت, لام), so they stay suggestions the user accepts by hand.
    var SPELLING = { hamza: 1, maqsura: 1, tamarbuta: 1, dotlessya: 1, misspell: 1 };
    result.issues.forEach(function (x) { if (x.cue && x.fix && typeof x.fix === "object" && !SPELLING[x.code]) (byCue[x.cue] = byCue[x.cue] || []).push(x.fix); });
    var changed = 0;
    // cue numbers are rewritten only in a cleanly read SRT, and only where a number line already exists
    var renumber = parsed.format === "srt" && !parsed.problems.length;
    parsed.cues.forEach(function (c) {
      if (renumber && c.idLine >= 0 && /^\s*\d+\s*$/.test(L[c.idLine]) && L[c.idLine].trim() !== String(c.n)) { L[c.idLine] = String(c.n); changed++; }
      c.textLines.forEach(function (n) {
        var o = L[n];
        if (o.trim() === "") return;
        var l = o.replace(/^\s+|\s+$/g, "").replace(/(\S) {2,}(?=\S)/g, "$1 ");
        l = fixText(l, byCue[c.n], opts);
        if (l !== o) { L[n] = l; changed++; }
      });
    });
    return { text: L.join(parsed.eol), changedLines: changed };
  }

  var api = { PRESETS: PRESETS, CATS: CATS, message: message, presetLabel: presetLabel, catLabel: catLabel, seLen: seLen, parse: parse, run: run, autofix: autofix, fmt: fmt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MantuqQC = api;
})(typeof self !== "undefined" ? self : this);
