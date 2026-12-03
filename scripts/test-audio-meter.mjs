import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../creator-engine.html", import.meta.url), "utf8");
const start = source.indexOf("function musicalTimebase(");
const end = source.indexOf("\nfunction stopMetronomeTimer()", start);
assert.notEqual(start, -1, "musicalTimebase must exist in the production engine");
assert.notEqual(end, -1, "musicalTimebase declaration must be bounded");
const declaration = source.slice(start, end);
const sandbox = { timeSignature: "4/4", bpm: 120, result: null };
vm.runInNewContext(declaration + "; result = musicalTimebase;", sandbox);
const meter = sandbox.result;

function check(signature, expected) {
  const actual = meter(signature, 120);
  for (const [key, value] of Object.entries(expected)) {
    const actualValue = Array.isArray(value) ? Array.from(actual[key]) : actual[key];
    assert.deepEqual(actualValue, value, signature + " " + key);
  }
  return actual;
}

check("4/4", {
  stepsPerBeat: 4, stepsPerBar: 16, stepSeconds: 0.125,
  beatUnitSeconds: 0.5, barSeconds: 2, groups: [2, 2],
  accentBeats: [0, 2]
});
check("3/4", {
  stepsPerBeat: 4, stepsPerBar: 12, barSeconds: 1.5,
  groups: [3], accentBeats: [0]
});
check("5/4", {
  stepsPerBeat: 4, stepsPerBar: 20, barSeconds: 2.5,
  groups: [3, 2], accentBeats: [0, 3]
});
check("2/8", {
  stepsPerBeat: 2, stepsPerBar: 4, barSeconds: 0.5,
  groups: [2], accentBeats: [0]
});
check("3/8", {
  stepsPerBeat: 2, stepsPerBar: 6, barSeconds: 0.75,
  groups: [3], accentBeats: [0]
});
check("6/8", {
  stepsPerBeat: 2, stepsPerBar: 12, beatUnitSeconds: 0.25,
  barSeconds: 1.5, groups: [3, 3], accentBeats: [0, 3]
});
check("7/8", {
  stepsPerBeat: 2, stepsPerBar: 14,
  groups: [2, 2, 3], accentBeats: [0, 2, 4]
});
check("8/8", {
  stepsPerBeat: 2, stepsPerBar: 16, barSeconds: 2,
  groups: [3, 3, 2], accentBeats: [0, 3, 6]
});
check("9/8", {
  stepsPerBeat: 2, stepsPerBar: 18, barSeconds: 2.25,
  groups: [3, 3, 3], accentBeats: [0, 3, 6]
});
check("12/8", {
  stepsPerBeat: 2, stepsPerBar: 24, barSeconds: 3,
  groups: [3, 3, 3, 3], accentBeats: [0, 3, 6, 9]
});
assert.throws(() => meter("16/4", 120), /32-step pattern capacity/);

assert.ok(source.includes("const beat=musicalTimebase().stepSeconds"), "scheduler must use sixteenth-note duration from meter clock");
assert.ok(source.includes("step<meter.stepsPerBar"), "offline export must render every step in the selected bar");
assert.ok(source.includes("syncStepGridToMeter()"), "step grid must follow the selected bar length");
console.log("Musical meter/timebase OK: quarter-note BPM, denominator pulse, compound-meter accents, variable bar lengths, scheduler and export integration");
