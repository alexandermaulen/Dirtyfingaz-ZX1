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


// Metronome emits one pulse for every sixteenth-note step, not only denominator beats.
assert.ok(source.includes("interval=meter.stepSeconds"), "metronome cadence must use the measured audio step duration");
assert.ok(source.includes("stepPosition=metronomeStep"), "metronome accents must be derived from the step position");
assert.ok(source.includes("metronomeTick(true,clickAt,scheduledBeat*meter.stepsPerBeat)"), "count-in must map beat clicks to their real step positions for correct group accents");
assert.ok(source.includes("metronomeStep=(metronomeStep+1)%meter.stepsPerBar"), "metronome must traverse every step in the selected bar");

function extractFunction(name) {
  const marker = "function " + name + "(";
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, "Missing production function " + name);
  const open = source.indexOf("{", at + marker.length);
  let depth = 0, quote = null, escaped = false;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return source.slice(at, i + 1);
  }
  throw new Error("Unterminated function " + name);
}

const scheduled = [];
const scheduleSandbox = {
  metronomeEnabled: true,
  ctx: { currentTime: 0, state: "running" },
  nextMetronomeTime: 0,
  metronomeStep: 0,
  metronomeBeat: 0,
  musicalTimebase: () => meter("4/4", 120),
  metronomeTick(force, at, step) { scheduled.push({ at, step }); },
  recordAudioDiagnostic() {}
};
vm.runInNewContext(extractFunction("scheduleMetronome") + ";globalThis.run=scheduleMetronome;", scheduleSandbox);
scheduleSandbox.run();
assert.equal(scheduled.length, 8, "first lookahead must schedule eight consecutive 16th-note pulses");
for (let i = 1; i < scheduled.length; i++) {
  assert.ok(Math.abs((scheduled[i].at - scheduled[i - 1].at) - 0.125) < 1e-9, "each pulse must be one 16th-note apart");
  assert.equal(scheduled[i].step, i, "each scheduled pulse must advance exactly one step");
}
console.log("Metronome cadence OK: every sixteenth-note step is scheduled from AudioContext time");
