// Packs test/vectors/char-classes.json into the compact strings embedded in src/qc-engine.js.
// Each class is a list of inclusive ranges; each range is written as (gap from the previous range end, length),
// in base 36, comma separated. Run: node tools/pack-char-classes.js
"use strict";
const path = require("path");
const cc = require(path.join(__dirname, "..", "test", "vectors", "char-classes.json"));
function pack(ranges) {
  const out = []; let prev = 0;
  for (const [a, b] of ranges) { out.push((a - prev).toString(36), (b - a).toString(36)); prev = b; }
  return out.join(",");
}
for (const k of ["removed", "mark", "other"]) console.log(`  var CC_${k.toUpperCase()} = "${pack(cc[k])}";`);
