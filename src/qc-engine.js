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
  // Clean-room implementation of Subtitle Edit's default count (the "CalcAll" strategy), written only from
  // Mantuq's black-box specification "SPEC - line length counting" (15 Dec 2026) and its test vectors.
  // Order: ASS override blocks, backslash escapes, WebVTT voice tags, WebVTT class tags, i/b/u/font tags,
  // then each remaining code point counts 1, except removed characters (0) and combining marks that sit on a
  // base letter (0). The character classes are the measured tables of test/vectors/char-classes.json, packed
  // by tools/pack-char-classes.js: ranges as (gap from previous end, length) in base 36.
  var CC_REMOVED = "0,v,2o,w,67g,0,3,1,r,4,180h,0";
  var CC_MARK = "lc,33,7o,6,7c,18,2,0,2,1,2,1,2,0,21,a,1d,k,h,0,2u,6,3,5,3,1,2,3,10,0,v,q,2k,a,1n,8,z,3,2,8,2,2,2,4,18,2,3s,w,1j,2,2,h,2,6,b,1,u,2,1l,0,2,6,3,1,3,2,a,0,b,1,u,2,1l,0,2,4,5,1,3,2,4,0,v,1,4,0,c,2,1l,0,2,7,2,2,2,2,l,1,u,2,1l,0,2,6,3,1,3,2,9,1,b,1,v,0,1o,4,4,2,2,3,a,0,15,3,1n,6,2,2,2,3,8,1,c,1,u,2,1l,0,2,6,2,2,2,3,8,1,c,1,u,2,1n,6,2,2,2,3,a,0,b,1,v,1,1z,0,5,5,2,0,2,7,j,1,1q,0,3,6,d,7,2r,0,3,5,2,1,c,5,23,1,s,0,2,0,2,0,5,1,1e,j,2,1,6,a,2,z,a,0,2t,j,o,3,5,2,2,2,3,6,4,3,e,b,2,0,b,3,jk,2,qb,2,u,2,u,1,v,1,1t,v,a,0,1a,2,4c,0,3b,b,5,b,64,4,1m,9,2,s,3,0,1d,e,1u,4,1c,g,13,8,d,2,v,c,1l,d,1d,j,49,2,2,k,5,0,5,2,4,1,5j,1h,7,3,k1,w,2db,2,3y,0,2p,v,ff,5,2y,1,n9x,3,2,9,x,1,29,1,7l,0,4,0,5,0,o,4,2h,1,1f,g,s,h,1h,7,q,c,19,3,1c,d,11,0,1w,d,d,0,9,1,1a,2,1f,0,2,2,3,1,6,1,2,0,16,4,6,1,6l,7,2,1,fn5,0,ki,f,h,f,r2,0,6b,0,46,4,1af,2,2,1,6,3,15,2,5,0,4m,1,10a,2,1i,e,1l,3,1a,a,1y,2,11,d,1r,0,d,2,1d,d,a,2,2o,b,4o,b,m,3,1l,0,2,6,3,1,3,2,a,0,b,1,3,6,4,4,8s,j,6k,6,3,8,s,1,2b,g,2z,c,2u,e,gjp,4,1o,6,t7,19,h,3,f7v,1,43r,4,4,5,9,7,3,6,v,3,45,2,1j0,1i,5,1d,9,0,f,0,n,4,2,e,2sh,6,gzl6,6n";
  var CC_OTHER = "4t,0,jv,1,7,3,8,0,2,0,l,0,b2,0,13,1,8,0,14,0,3,1,4,0,1k,7,s,4,6,g,n,1,5c,0,1d,1,1o,1,2u,d,1o,4,1b,1,g,0,t,1,2,1s,m,19,4i,0,9,1,3,1,n,0,8,0,2,2,5,1,a,1,3,1,5,7,2,3,3,0,6,1,n,4,4,0,7,3,3,1,n,0,8,0,3,0,3,0,3,1,2,0,6,3,3,1,4,2,2,6,5,0,2,6,h,a,4,0,a,0,4,0,n,0,8,0,3,0,6,1,b,0,4,0,4,1,2,e,5,1,d,6,2,6,4,0,9,1,3,1,n,0,8,0,3,0,6,1,a,1,3,1,4,7,3,3,3,0,6,1,j,9,3,0,7,2,4,0,5,2,3,0,2,0,3,2,3,2,4,2,d,3,6,2,4,0,5,1,2,5,2,d,m,4,5,0,9,0,4,0,o,0,h,2,9,0,4,0,5,6,3,0,4,4,5,1,b,7,9,0,4,0,9,0,4,0,o,0,b,0,6,1,a,0,4,0,5,6,3,6,2,0,5,1,b,0,3,d,4,0,9,0,4,0,16,1,9,0,4,0,6,7,2,6,6,1,h,2,8,1,3,0,j,2,p,0,a,0,2,1,8,2,2,3,7,0,2,0,9,5,b,1,4,b,1n,3,u,10,3,0,2,1,3,0,2,1,2,5,5,0,8,0,4,0,2,0,2,1,3,0,e,0,4,1,6,0,2,0,7,1,b,1,5,v,21,0,11,3,14,0,11,0,g,0,e,10,5j,0,2,4,2,1,ai,0,5,1,8,0,2,0,5,1,16,0,5,1,y,0,5,1,8,0,2,0,5,1,g,0,1m,0,5,1,1w,1,x,2,r,5,2f,1,7,1,im,2,2i,6,e,0,8,a,o,8,l,b,e,0,4,0,3,b,2n,1,b,5,b,5,f,1,b,5,2h,7,18,4,1z,9,w,0,d,3,d,3,2,2,17,1,6,a,19,3,r,5,c,2,1r,1,1u,0,u,1,c,5,b,5,f,1,g,1s,25,3,1a,2,39,7,1p,2,g,2,1g,1r,9,7,14,0,3,5,6v,5,7v,1,7,1,13,1,7,1,9,0,2,0,2,0,2,0,w,1,1i,0,g,0,f,1,7,0,k,1,4,0,a,0,d,1,2b,f,3,1,s,0,e,2,w,g,y,e,3x,3,h8,4,14,o,c,k,1ed,1,x,1,z,2,d,0,9,p,5,f,1c,0,1c,0,45,4,1a,0,2,4,2,1,1l,6,3,d,p,8,8,0,8,0,8,0,8,0,8,0,8,0,8,0,8,0,2s,1o,r,0,2i,b,5z,p,d,3,1t,0,2f,1,2w,4,16,2,2n,0,18,4,11,b,1c,0,68,0,59z,9,g7r,15,we,2,1k,8,9p,j,55,7,4v,1,9,1q,1i,3,b,5,1l,7,1y,8,d,5,v,1,2d,a,v,2,27,0,c,3,y,0,1k,8,f,1,b,1,2w,n,t,9,7,1,7,1,7,8,8,0,8,0,1j,9,3j,1,b,5,8md,b,o,3,1e,3,6sv,1,2z,11,8,b,6,4,r,0,6,0,2,0,3,0,3,0,3h,g,a6,f,1t,1,1j,13,f,1,r,5,1g,0,k,0,5,3,6,0,3s,1,2,0,5b,2,7,1,7,1,7,1,4,2,8,0,8,c,3,1,d,0,r,0,k,0,3,0,g,1,f,x,3g,4,4,3,1a,2,2f,2,d,3,2,1a,1b,3l,u,2,1e,e,t,3,11,b,s,4,18,4,v,0,12,3,f,15,4f,1,b,2d,15,7,1h,a,2,3z,8o,8,n,9,9,47,7,1,2,0,19,0,3,2,2,1,o,0,21,7,a,1b,k,0,3,4,y,2,s,4,2,1r,1l,3,l,1,1f,0,3,4,9,0,4,0,s,3,4,3,a,7,a,6,1t,v,14,3,d,8,1j,2,u,1,s,4,r,6,5,b,8,27,22,1i,1g,c,1g,6,7,9r,w,ao,27,3,v,e,1r,0,5,d,q,6,b,5,1i,0,f,b,14,8,27,1,h,0,l,a,j,0,18,1t,8,0,2,0,5,0,g,0,c,5,1o,4,b,5,5,0,9,1,3,1,n,0,8,0,3,0,6,1,a,1,3,1,4,1,2,5,2,4,8,1,8,2,6,7e,21,7,b,4l,1j,1,13,x,1y,a,b,11,1l,7,b,1h,r,2,g,3,h,9r,2c,b,2,cf,1m,zq,pn,2t,34,0,6,a,5h,24b,ts,34g,g8,6ns,fu,6,w,0,b,3,3,2n,v,1,7,9,1z,9,b,0,8,0,m,4,k,of,1y,a,1c,f,i,cpr,3,2d9,30,4,e,2,a,6,b,1,5,3tr,6v,9,14,1,23,7,33,m,1z,55,2g,8,j,3x,2e,0,20,0,3,1,2,1,3,1,5,0,d,0,2,0,8,0,1u,0,5,1,9,0,8,0,t,0,5,0,6,0,2,2,8,0,9h,1,85,1,jj,e,6,0,g,2mn,5i,1,h,10o,5,0,s,0,3,0,2,1,2,0,b,0,5,0,2,0,2,5,2,3,2,0,2,0,2,0,4,0,3,0,2,1,2,0,2,0,2,0,2,0,2,0,3,0,2,1,5,0,8,0,5,0,5,0,2,0,b,0,i,4,4,0,6,0,i,1f,3,7h,19,3,2t,b,g,1,g,0,g,0,12,9,e,2,w,0,1p,3,18,22,u,c,18,4,a,6,3,4t,hn,0,16,0,8d,e,e,2,5,b,39,b,2e,16,d,3,1l,7,b,5,15,7,v,2p,a,2u,6,1m,2,18e,wyg,14,37a,a,67,1,4g3,865,f3,7hd,f9xd,73,6p,f,47b3,1";
  function unpackRanges(s) {
    var p = s.split(","), out = [], prev = 0;
    for (var i = 0; i < p.length; i += 2) { var a = prev + parseInt(p[i], 36), b = a + parseInt(p[i + 1], 36); out.push(a, b); prev = b; }
    return out;
  }
  var R_REMOVED = unpackRanges(CC_REMOVED), R_MARK = unpackRanges(CC_MARK), R_OTHER = unpackRanges(CC_OTHER);
  function inRanges(r, cp) {
    var lo = 0, hi = r.length / 2 - 1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (cp < r[2 * mid]) hi = mid - 1; else if (cp > r[2 * mid + 1]) lo = mid + 1; else return true;
    }
    return false;
  }
  // 0 removed (counts 0, breaks a mark's link), 1 mark, 2 other (counts 1, carries no mark), 3 base
  function charClass(cp) {
    if (inRanges(R_REMOVED, cp)) return 0;
    if (inRanges(R_MARK, cp)) return 1;
    if (inRanges(R_OTHER, cp)) return 2;
    return 3;
  }

  // spec 3.1: from the first "{\", remove "{" ... "}" blocks; after the first, any "{" starts a block
  function stripAss(s) {
    var pos = s.indexOf("{\\");
    while (pos >= 0) {
      var end = s.indexOf("}", pos);
      if (end < 0) break;
      s = s.slice(0, pos) + s.slice(end + 1);
      pos = s.indexOf("{", pos);
    }
    return s;
  }
  // spec 3.3: one voice tag per text ("<v " first, else "<v."); then every "</v>" if one was removed
  function stripVoice(s) {
    var at = s.indexOf("<v ");
    if (at < 0) at = s.indexOf("<v.");
    if (at < 0) return s;
    var end = s.indexOf(">", at);
    if (end < 0) return s;
    s = s.slice(0, at) + s.slice(end + 1);
    return s.split("</v>").join("");
  }
  // spec 3.4: "<c." up to ">" removed; with no ">" the text is cut there; "</c>" removed after a removal (not after a cut)
  function stripClass(s) {
    var removed = false, at = s.indexOf("<c.");
    while (at >= 0) {
      var end = s.indexOf(">", at);
      if (end < 0) return s.slice(0, at);
      s = s.slice(0, at) + s.slice(end + 1);
      removed = true;
      at = s.indexOf("<c.", at);
    }
    return removed ? s.split("</c>").join("") : s;
  }
  // spec 3.5: one left-to-right scan, letters case-insensitive, text made by a removal is not rescanned
  var IBU_ALWAYS = ["<i>", "</i>", "<i/>", "<b>", "</b>", "<b/>", "<u>", "</u>", "<u/>", "</font>", "</ font>", "< /font>"];
  var IBU_SPACED = ["< i>", "< i >", "< /i>", "< /i >", "< / i>", "< / i >", "<i >", "</i >", "</ i>", "</ i >"];
  function lowerAscii(s) { return s.replace(/[A-Z]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 32); }); }
  function stripIbuFont(s) {
    var list = s.indexOf("< ") >= 0 ? IBU_ALWAYS.concat(IBU_SPACED) : IBU_ALWAYS;
    var out = "", i = 0, n = s.length;
    while (i < n) {
      if (s.charCodeAt(i) === 60) {
        if (lowerAscii(s.substr(i, 5)) === "<font") { var e = s.indexOf(">", i + 5); i = e < 0 ? n : e + 1; continue; }
        var m = 0;
        for (var k = 0; k < list.length; k++) {
          var t = list[k];
          if (t.length > m && lowerAscii(s.substr(i, t.length)) === t) m = t.length;
        }
        if (m) { i += m; continue; }
      }
      out += s[i]; i++;
    }
    return out;
  }
  // The count of one line (CPL) or of a whole cue text (the cps count; line breaks add 0).
  function seLen(text) {
    var src = String(text);
    var s = stripAss(src);
    // spec 3.2: \h is a space, \N and \n a line break; a text that is only "\h", "\N" or "\n" stays as two characters
    if (!(src.length === 2 && /^\\[hNn]$/.test(src))) s = s.replace(/\\([hNn])/g, function (m, c) { return c === "h" ? " " : "\n"; });
    s = stripIbuFont(stripClass(stripVoice(s)));
    var n = 0, attach = false;
    for (var ch of s) {
      var k = charClass(ch.codePointAt(0));
      if (k === 0) { attach = false; continue; }
      if (k === 1) { if (!attach) n++; continue; } // a mark that added 1 cannot carry the next mark
      n++;
      attach = k === 3;
    }
    return n;
  }
  // characters per second as the spec defines it: unrounded, 999 for a zero or negative duration
  function seCps(text, startMs, endMs) {
    var d = (endMs - startMs) / 1000;
    if (!(d > 0)) return 999;
    return seLen(text) / d;
  }
  // Mantuq's rule for WebVTT files (not part of the spec): WebVTT cue markup is never shown as text, so its
  // tags (c, i, b, u, v, lang, ruby, rt, with or without classes, and karaoke timestamps) are removed before counting.
  var VTT_MARKUP_RE = /<\/?(?:c|i|b|u|v|lang|ruby|rt)(?:[.\s][^<>]*)?>|<\d{1,3}:\d{2}(?::\d{2})?\.\d{3}>/gi;
  function countText(s, vtt) { return seLen(vtt ? String(s).replace(VTT_MARKUP_RE, "") : s); }

  // Tags hidden from the Arabic and punctuation checks: only real markup, meaning "<" directly followed by a
  // letter or "/letter" (<i>, </font>, <c.x>, <v Name>), the space-spelled italic tags, WebVTT timestamps and
  // ASS blocks. A lone "<" ... ">" (as in "5 < 10 و > 3") is text, so the words between them are still checked.
  // Counting does not use this pattern: it follows the spec (seLen), where lone brackets count 1 each.
  var TAG_SRC = "<\\/?[A-Za-z][^<>]*>|<\\s*\\/?\\s*[ibuIBU]\\s*>|<\\d{1,3}:\\d{2}(?::\\d{2})?\\.\\d{3}>|\\{\\\\[^}]*\\}";
  var TAG_RE = new RegExp(TAG_SRC, "g");
  // a Latin comma, semicolon or question mark directly after an Arabic letter (marks allowed in between)
  var LATIN_AFTER_AR = /[\u0621-\u064A\u0671-\u06D3][\u064B-\u0652\u0670]*[,;?](?![0-9])/;

  // ---------------------------------------------------------------- parsing
  // A readable timing line: "-->" only, and nothing glued after the milliseconds (a space, then cue settings
  // or SRT position, may follow).
  var TC_RE = /^\s*(\d{1,3}:)?(\d{1,2}):(\d{2})[,.](\d{1,4})\s*-->\s*(\d{1,3}:)?(\d{1,2}):(\d{2})[,.](\d{1,4})(?=\s|$)/;
  // Anything that looks like a cue timing line, readable or not (frames, typos, broken characters, near-miss
  // arrows such as "->", "- ->", "==>", "=>", a dash or a Unicode arrow). Used to find where cues start, so a
  // near-miss is reported as unreadable instead of being swallowed into the subtitle before it.
  var LOOSE_ARROW = /\d+:\d+\S*?\s*(?:-{1,3}>|-\s+->|={1,2}>|[\u2013\u2014]-?>|→)\s*\S*\d/;
  // two hh:mm:ss shapes on one line with at most a short separator between them (a single hyphen, no arrow)
  var TIME_PAIR = /^\s*\S{0,3}\d{1,3}:\d{1,2}:\S{2,8}\s*\S{0,4}\s*\d{1,3}:\d{1,2}:\d/;
  var LOOSE_TC = { test: function (l) { return LOOSE_ARROW.test(l) || TIME_PAIR.test(l); } };
  // a cue number line, also when a broken character (U+FFFD) sits in it
  var NUM_LINE = /^\s*(?=[\d\ufffd]*\d)[\d\ufffd]+\s*$/;
  var OTHERENC = /\u00e2\u20ac|\u00c3[\u0080-\u00bf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u2026\u2030\u2039\u203a\u20ac\u2122]/;
  var OTHERENC_AR = /[\u0637\u0638][\u0080-\u00bf\u0152\u0153\u0192\u02c6\u2013-\u2026\u2030\u2039\u203a\u20ac\u2122\u200c\u200d\u067e\u0686\u0698\u0688\u06af\u06a9\u0691\u06ba\u0679\u06be]/g;
  var SE_WS = "\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000";
  var SE_WS_END = new RegExp("[" + SE_WS + "]+$"), SE_WS_START = new RegExp("^[" + SE_WS + "]+");
  var FRAMES_TC = /^\s*\d{1,3}:\d{2}:\d{2}:\d{2}\s*-->/;
  var BROKEN = "�";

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
      // a number, then a timing line (readable or not); in WebVTT a cue id, then a readable timing line
      if (k + 1 < L.length && NUM_LINE.test(L[k]) && LOOSE_TC.test(L[k + 1])) return true;
      if (vtt && k + 1 < L.length && L[k].trim() !== "" && TC_RE.test(L[k + 1])) return true;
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
    // a timing line inside a block means the blank line before it is missing: split there. Inside a block a
    // line counts as a timing line only where one can stand: a readable timing line, or a near-miss right
    // after a line that is only a number. Subtitle text that holds times or a score ("10:30:00 - 11:00:00",
    // "2:1 -> 3:2") stays text.
    var split = [];
    blocks.forEach(function (b) {
      var start = 0;
      for (var x = 1; x < b.length; x++) {
        // a number line right after a timing line that was read is subtitle text (else that subtitle would be empty)
        var canTc = TC_RE.test(L[b[x]]) || (LOOSE_TC.test(L[b[x]]) && NUM_LINE.test(L[b[x - 1]]) && !(x - 2 >= start && TC_RE.test(L[b[x - 2]])));
        if (canTc && x - start > 1) {
          var cutAt = NUM_LINE.test(L[b[x - 1]]) && x - 1 > start ? x - 1 : x;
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
        // a broken character (U+FFFD) in the number or timing line is the reason the part could not be read;
        // a block with no timing line at all stays "no timing line", wherever its broken characters are
        if (looseAt >= 0 && idx.slice(0, looseAt + 1).some(function (n) { return L[n].indexOf(BROKEN) >= 0; })) why = "broken";
        out.problems.push({ line: idx[looseAt >= 0 ? looseAt : 0] + 1, why: why, snippet: idx.slice(0, 2).map(function (n) { return L[n]; }).join(" / ").slice(0, 80) });
        // the unreadable cue still has its number: the next cue is checked against it, not against the cue before
        if (out.format === "srt" && looseAt > 0 && /^\s*\d+\s*$/.test(L[idx[looseAt - 1]])) expectIdx = parseInt(L[idx[looseAt - 1]], 10) + 1;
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
      unparsed: function (p) { return (p.line ? "Line " + p.line + ": " : "") + ({ frames: "the timing is in frames (00:00:04:12); SRT needs milliseconds (00:00:04,480). Convert it in Subtitle Edit.", badtime: "the timing could not be read.", notime: "no timing line, so this part is not a subtitle.", broken: "the number or timing line holds a broken character (\ufffd), so this part could not be read." }[p.why] || "this part could not be read as a subtitle.") + " It is copied unchanged into the fixed file: \"" + p.snippet + "\""; },
      otherenc: function () { return "This subtitle looks like it was saved in another encoding, so its letters show as the wrong characters. Retype it in your subtitle editor."; },
      broken: function () { return "This subtitle holds a broken character (\ufffd), so letters are missing from it. Part of the file was damaged, or the file was saved in another encoding. Retype this subtitle in your subtitle editor, because the fixed file keeps it as it is."; },
      dlbroken: function (p) { return "Lines in the fixed file that still hold a broken character (\ufffd): " + p.n + ". We left them as they are, so retype them in your subtitle editor."; },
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
      unparsed: function (p) { return (p.line ? "السطر " + p.line + ": " : "") + ({ frames: "التوقيت مكتوب بالإطارات (\u206600:00:04:12\u2069)، وملف SRT يحتاج إلى التوقيت بالملّي ثانية (\u206600:00:04,480\u2069). حوّل التوقيت في Subtitle Edit.", badtime: "تعذّرت قراءة التوقيت.", notime: "لا يوجد سطر توقيت، فهذا الجزء ليس ترجمة.", broken: "في سطر الرقم أو التوقيت حرف تالف (\ufffd)، فتعذّرت قراءة هذا الجزء." }[p.why] || "تعذّرت قراءة هذا الجزء على أنه ترجمة.") + " ويُنسخ هذا الجزء كما هو إلى الملف المصحَّح: " + q(p.snippet); },
      otherenc: function () { return "يبدو أن هذه الترجمة حُفظت بترميز آخر، فظهرت حروفها مشوّهة. أعد كتابتها في برنامج التحرير."; },
      broken: function () { return "في هذه الترجمة حرف تالف (\ufffd)، فضاعت منها حروف. والسبب أن جزءًا من الملف تلف، أو أن الملف حُفظ بترميز آخر. أعد كتابة هذه الترجمة في برنامج التحرير، لأن الملف المصحَّح يُبقيها كما هي."; },
      dlbroken: function (p) { return "عدد الأسطر التي ما زال فيها حرف تالف (\ufffd) في الملف المصحَّح: " + p.n + ". تركناها كما هي، فأعد كتابتها في برنامج التحرير."; },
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
      unparsed: function (p) { return (p.line ? p.line + ". satır: " : "") + ({ frames: "zamanlama kare olarak yazılmış (00:00:04:12); SRT milisaniye ister (00:00:04,480). Subtitle Edit'te dönüştürün.", badtime: "zamanlama okunamadı.", notime: "zamanlama satırı yok, bu bölüm bir altyazı değil.", broken: "numara veya zamanlama satırında bozuk bir karakter (\ufffd) var, bu yüzden bu bölüm okunamadı." }[p.why] || "bu bölüm altyazı olarak okunamadı.") + " Düzeltilmiş dosyaya olduğu gibi kopyalanır: \"" + p.snippet + "\""; },
      otherenc: function () { return "Bu altyazı başka bir kodlamayla kaydedilmiş görünüyor, bu yüzden harfleri bozuk çıkıyor. Altyazı düzenleyicinizde yeniden yazın."; },
      broken: function () { return "Bu altyazıda bozuk bir karakter (\ufffd) var, bu yüzden bazı harfler kaybolmuş. Dosyanın bir kısmı bozulmuş ya da dosya başka bir kodlamayla kaydedilmiş. Bu altyazıyı altyazı düzenleyicinizde yeniden yazın, çünkü düzeltilmiş dosya onu olduğu gibi bırakır."; },
      dlbroken: function (p) { return "Düzeltilmiş dosyada hâlâ bozuk karakter (\ufffd) içeren satır sayısı: " + p.n + ". Bunları olduğu gibi bıraktık; altyazı düzenleyicinizde yeniden yazın."; },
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

    var vtt = parsed.format === "vtt";
    cues.forEach(function (c, i) {
      var vis = c.lines.filter(function (l) { return l.trim() !== ""; });
      var txt = vis.join("\n");
      // in WebVTT, ruby annotation text (<rt>) is not part of the sentence for the Arabic checks
      var plain = (vtt ? txt.replace(/<rt(?:[.\s][^<>]*)?>[\s\S]*?<\/rt>/gi, "") : txt).replace(TAG_RE, "");
      var dur = c.end - c.start;
      var ar = isArabic(plain);
      if (ar) arCues++;

      // ---- format
      if (c.badIndex) add("warn", "format", "index", c, { kind: "missing" });
      else if (c.indexJump) add("warn", "format", "index", c, { kind: "jump", got: c.indexJump });
      if (c.noBlankBefore) add("warn", "format", "noblank", c);
      // a broken character (U+FFFD) anywhere in the cue: letters were lost when the file was damaged or decoded
      if ([c.idLine, c.tcLine].concat(c.textLines).some(function (n) { return n >= 0 && parsed.src[n].indexOf(BROKEN) >= 0; })) add("error", "format", "broken", c);
      // UTF-8 text read in a single-byte code page ("â€¦", "Ã‡", or Arabic read in 1256 as ط/ظ plus symbols)
      else if (OTHERENC.test(c.lines.join("\n")) || (c.lines.join("\n").match(OTHERENC_AR) || []).length >= 3) add("warn", "format", "otherenc", c);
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
      // Subtitle Edit drops whitespace at the end of each line when it opens a file and keeps it at the start
      // (observed rule, spec section "Line ends on load"), so lines are counted without their trailing
      // whitespace; cps counts the whole text the same way
      // WebVTT: Subtitle Edit drops whitespace at both ends (spec 9.3). The set is .NET Char.IsWhiteSpace, not JS \s
      // (U+FEFF is not whitespace there; U+0085 is).
      var seVis = vis.map(function (l) { l = l.replace(SE_WS_END, ""); return vtt ? l.replace(SE_WS_START, "") : l; });
      seVis.forEach(function (l, k) {
        var L = countText(l, vtt);
        if (L > P.cpl) { overCpl++; add("error", "length", "cpl", c, { l: k + 1, n: L, max: P.cpl }); }
      });
      if (dur > 0 && vis.length) {
        var nch = countText(seVis.join("\n"), vtt);
        var cps = nch / dur;
        cpsList.push(cps);
        if (cps > P.cps + 0.05) { overCps++; add(cps > P.cps + 3 ? "error" : "warn", "length", "cps", c, { cps: cps.toFixed(1), n: nch, d: f2(dur), max: P.cps }); }
      }
      if (vis.length === 2) {
        var a = countText(vis[0].trim(), vtt), b = countText(vis[1].trim(), vtt);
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
        // a WebVTT class on the tag (<b.loud>) still opens a <b>
        var o = (txt.match(new RegExp("<" + t + (vtt ? "(?:\\.[^<>\\s]*)?" : "") + ">", "gi")) || []).length, cl = (txt.match(new RegExp("</" + t + ">", "gi")) || []).length;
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
    return l.split(new RegExp("(" + TAG_SRC + ")")).map(function (seg, n) {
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
    // Cue numbers are rewritten, and missing ones added, only when the whole SRT reads cleanly (no part that
    // could not be read). A missing number is added on its own line just before the timing line.
    var renumber = parsed.format === "srt" && !parsed.problems.length;
    parsed.cues.forEach(function (c) {
      if (renumber && c.idLine >= 0 && /^\s*\d+\s*$/.test(L[c.idLine]) && L[c.idLine].trim() !== String(c.n)) { L[c.idLine] = String(c.n); changed++; }
      if (renumber && c.idLine < 0) { L[c.tcLine] = String(c.n) + parsed.eol + L[c.tcLine]; changed++; }
      c.textLines.forEach(function (n) {
        var o = L[n];
        if (o.trim() === "") return;
        if (o.indexOf(BROKEN) >= 0) return; // a damaged line is kept exactly as it was read; the user retypes it
        var l = o.replace(/^\s+|\s+$/g, "").replace(/(\S) {2,}(?=\S)/g, "$1 ");
        l = fixText(l, byCue[c.n], opts);
        if (l !== o) { L[n] = l; changed++; }
      });
    });
    var out = L.join(parsed.eol);
    // lines of the fixed file that still hold a broken character, for the message shown with the download
    var brokenLines = out.split(/\r\n|\n/).filter(function (l) { return l.indexOf(BROKEN) >= 0; }).length;
    return { text: out, changedLines: changed, brokenLines: brokenLines };
  }

  // ---------------------------------------------------------------- reading a file
  // Mantuq's rule (not Subtitle Edit's): a file is read as UTF-8 when it is valid UTF-8, or when the non-ASCII
  // characters that decode correctly outnumber the broken spots, or when every broken spot is a cut UTF-8
  // sequence (a lead byte with some of its continuation bytes), so one damaged or pasted line cannot turn the
  // whole file into garbage. Each broken spot becomes U+FFFD and is reported on its cue.
  // Otherwise the file is single-byte, and the code page is chosen from the bytes: non-ASCII bytes that sit
  // inside Latin words mean Turkish (1254) or Western (1252); bytes that stand apart from Latin letters mean
  // Windows Arabic (1256). When the bytes do not settle it, the page language decides (tr 1254, ar 1256,
  // en 1252), unless that reading gives impossible mixes (an Arabic letter glued to a Latin one, or a word made
  // only of accented Latin letters) and another does not. In a single-byte file, lines that are valid UTF-8
  // (pasted from another file) are read as UTF-8 and the encoding is reported as mixed.
  // UTF-16 is recognised by its BOM, or by many zero bytes (odd offsets: LE, even offsets: BE).
  // Takes bytes (Uint8Array, Buffer or ArrayBuffer) and, optionally, the page language ("en", "ar", "tr").
  function isLatinLetter(c) { return (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a); }
  // walks the bytes as UTF-8: good = complete multi-byte characters, cut = a lead byte followed by some (not
  // all) of its continuation bytes, lone = any other byte that cannot start or continue a character
  function utf8Scan(u, from, to) {
    var good = 0, cut = 0, lone = 0, i = from;
    while (i < to) {
      var c = u[i];
      if (c < 0x80) { i++; continue; }
      var need = c >= 0xc2 && c <= 0xdf ? 1 : c >= 0xe0 && c <= 0xef ? 2 : c >= 0xf0 && c <= 0xf4 ? 3 : -1;
      if (need < 0) { lone++; i++; continue; }
      var k = 0;
      while (k < need && i + 1 + k < to && (u[i + 1 + k] & 0xc0) === 0x80) k++;
      if (k === need) good++; else if (k > 0) cut++; else lone++;
      i += 1 + k;
    }
    return { good: good, cut: cut, lone: lone };
  }
  var SB = { tr: "windows-1254", ar: "windows-1256", en: "windows-1252" };
  // impossible mixes in a single-byte reading
  function mixes(text, enc) {
    if (enc === "windows-1256") return (text.match(/[A-Za-z][\u0600-\u06ff\u200c-\u200f]|[\u0600-\u06ff\u200c-\u200f][A-Za-z]/g) || []).length;
    return (text.match(/(^|[^A-Za-z\u00c0-\u024f])[\u00c0-\u024f]{3,}(?![A-Za-z\u00c0-\u024f])/g) || []).length;
  }
  function singleByte(u, lang) {
    var hi = 0, inLatin = 0;
    for (var i = 0; i < u.length; i++) {
      if (u[i] < 0x80) continue;
      hi++;
      var p = i > 0 ? u[i - 1] : 0, q = i + 1 < u.length ? u[i + 1] : 0;
      if (isLatinLetter(p) || isLatinLetter(q)) inLatin++;
    }
    var latin = lang === "en" ? "windows-1252" : "windows-1254";
    // 1252 has no Turkish letters: bytes D0 DD DE F0 FD FE inside Latin words are Turkish (Ğ İ Ş ğ ı ş)
    if (lang === "en") for (i = 0; i < u.length; i++) if ([0xd0, 0xdd, 0xde, 0xf0, 0xfd, 0xfe].indexOf(u[i]) >= 0 && (isLatinLetter(u[i - 1] || 0) || isLatinLetter(u[i + 1] || 0))) { latin = "windows-1254"; break; }
    var share = hi ? inLatin / hi : 0;
    var pick = hi >= 4 && share >= 0.65 ? latin : hi >= 4 && share <= 0.35 ? "windows-1256" : (SB[lang] === "windows-1256" || !SB[lang] ? "windows-1256" : latin);
    var other = pick === "windows-1256" ? latin : "windows-1256";
    var tp = new TextDecoder(pick).decode(u), to = new TextDecoder(other).decode(u);
    if (mixes(tp, pick) > 0 && mixes(to, other) === 0) { pick = other; tp = to; }
    return { enc: pick, text: tp };
  }
  function decode(bytes, lang) {
    if (lang && typeof lang === "object") lang = lang.lang;
    lang = String(lang || "").slice(0, 2);
    var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var bom8 = u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf;
    function res(text, encoding, bom, mixed) { return { text: text, encoding: encoding, bom: bom, broken: (text.match(/\ufffd/g) || []).length, mixed: !!mixed }; }
    if (u[0] === 0xff && u[1] === 0xfe) return res(new TextDecoder("utf-16le").decode(u), "utf-16le", true);
    if (u[0] === 0xfe && u[1] === 0xff) return res(new TextDecoder("utf-16be").decode(u), "utf-16be", true);
    var zo = 0, ze = 0, n = Math.min(u.length, 2000);
    for (var i = 0; i < n; i++) if (u[i] === 0) { if (i % 2) zo++; else ze++; }
    if (n > 20 && zo > n / 4 && zo > ze * 4) return res(new TextDecoder("utf-16le").decode(u), "utf-16le", true);
    if (n > 20 && ze > n / 4 && ze > zo * 4) return res(new TextDecoder("utf-16be").decode(u), "utf-16be", true);
    if (bom8) return res(new TextDecoder("utf-8").decode(u), "utf-8", true); // a UTF-8 BOM settles it
    var t;
    try { return res(new TextDecoder("utf-8", { fatal: true }).decode(u), "utf-8", false); }
    catch (e) { t = new TextDecoder("utf-8").decode(u); }
    var bad = (t.match(/\ufffd/g) || []).length, good = (t.match(/[^\x00-\x7f\ufffd]/g) || []).length;
    if (good > bad) return res(t, "utf-8", false);
    var sc = utf8Scan(u, 0, u.length);
    if (sc.lone === 0 && sc.cut > 0) return res(t, "utf-8", false); // only cut UTF-8 sequences: damaged UTF-8
    var sb = singleByte(u, lang);
    if (sc.good === 0) return res(sb.text, sb.enc, true);
    // some lines are valid UTF-8 inside a single-byte file: read those lines as UTF-8
    var parts = [], start = 0, mixed = false, dec = new TextDecoder(sb.enc), d8 = new TextDecoder("utf-8");
    // lines end at LF, CR LF or a lone CR. A line with one UTF-8 character is read as UTF-8 only when that
    // character is Arabic, a Latin-1 or Latin Extended-A letter, or general punctuation (a 1254 "Ş…" stays 1254)
    for (i = 0; i <= u.length; i++) {
      if (i < u.length && u[i] !== 0x0a && !(u[i] === 0x0d && u[i + 1] !== 0x0a)) continue;
      var end = i < u.length ? i + 1 : i, ls = utf8Scan(u, start, end);
      var seg = u.subarray(start, end), as8 = ls.cut === 0 && ls.lone === 0 && ls.good >= 2;
      if (!as8 && ls.cut === 0 && ls.lone === 0 && ls.good === 1) as8 = /[\u0600-\u06ff\u00c0-\u017f\u2010-\u2026]/.test(d8.decode(seg));
      if (as8) { parts.push(d8.decode(seg)); mixed = true; }
      else parts.push(dec.decode(seg));
      start = end;
    }
    return mixed ? res(parts.join(""), sb.enc + "+utf-8", true, true) : res(sb.text, sb.enc, true);
  }

  var api = { PRESETS: PRESETS, CATS: CATS, message: message, presetLabel: presetLabel, catLabel: catLabel, seLen: seLen, seCps: seCps, decode: decode, _charClass: charClass, parse: parse, run: run, autofix: autofix, fmt: fmt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MantuqQC = api;
})(typeof self !== "undefined" ? self : this);
