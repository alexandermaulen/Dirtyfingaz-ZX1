import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const engine = fs.readFileSync("creator-engine.html", "utf8");
const durationStart = engine.indexOf("function stepDurationSeconds(");
const durationEnd = engine.indexOf("}", durationStart) + 1;
assert.ok(durationStart >= 0 && durationEnd > durationStart, "Audio step duration helper must exist");
const durationSource = engine.slice(durationStart, durationEnd);
const durationContext = {};
vm.runInNewContext(durationSource + ";this.measure=stepDurationSeconds;", durationContext);
const measure = durationContext.measure;
for (const bpm of [40, 60, 90, 100, 120, 140, 160, 200, 240]) {
  const step = measure(bpm);
  assert.ok(Math.abs(step - 60 / bpm / 4) < 1e-12, "BPM " + bpm + ": step must be one sixteenth note");
  assert.ok(Math.abs(step * 16 - 60 / bpm * 4) < 1e-12, "BPM " + bpm + ": 16 steps must equal one 4/4 bar");
}

const advanceStart = engine.indexOf("function advanceTransportStep(){");
assert.ok(advanceStart >= 0, "Transport step advancement function must exist");
const advanceEnd = engine.indexOf("\n}", advanceStart);
assert.ok(advanceEnd > advanceStart, "Transport step advancement function must close");
const advanceSource = engine.slice(advanceStart, advanceEnd + 2);
function advanceCase(state) {
  const context = {
    ...state,
    stopRecordingOnly() { this.recordStopped = true; },
    stopTransport() { this.transportStopped = true; }
  };
  vm.runInNewContext(advanceSource + ";this.advance=advanceTransportStep;", context);
  return { result: context.advance(), state: context };
}
let result = advanceCase({stepIndex:14,loopStart:0,loopEnd:15,looping:true,recording:false,loopRecordEnabled:false});
assert.equal(result.result, true); assert.equal(result.state.stepIndex, 15);
result = advanceCase({stepIndex:15,loopStart:0,loopEnd:15,looping:true,recording:false,loopRecordEnabled:false});
assert.equal(result.result, true); assert.equal(result.state.stepIndex, 0);
result = advanceCase({stepIndex:11,loopStart:4,loopEnd:11,looping:true,recording:false,loopRecordEnabled:false});
assert.equal(result.result, true); assert.equal(result.state.stepIndex, 4);
result = advanceCase({stepIndex:15,loopStart:0,loopEnd:15,looping:false,recording:false,loopRecordEnabled:false});
assert.equal(result.result, false); assert.equal(result.state.transportStopped, true);

assert.ok(engine.includes("function runPlayheadClock()"), "Playhead must follow the AudioContext clock");
assert.ok(engine.includes("playheadQueue.push({at:scheduledAt"), "Scheduled audio steps must enqueue matching playhead events");
assert.ok(engine.includes("playheadFrame=requestAnimationFrame(runPlayheadClock)"), "Playhead must be rendered by requestAnimationFrame");
assert.ok(!engine.includes("setTimeout(()=>{if(playing&&generation===transportGeneration)"), "Per-step wall-clock timeouts must not drive the playhead");
const boundaryStart = engine.indexOf("if(stepIndex===loopStart&&songMode&&songOrder.length>1)");
assert.ok(boundaryStart >= 0, "Song mode must advance at the configured pattern boundary");
const boundaryEnd = engine.indexOf("\n   }", boundaryStart);
const boundary = engine.slice(boundaryStart, boundaryEnd > boundaryStart ? boundaryEnd : boundaryStart + 700);
assert.ok(boundary.includes("activePatternId=songOrder[songPosition]"), "Pattern order must advance once at the bar boundary");
assert.ok(!boundary.includes("publishPianoState()") && !boundary.includes("refreshSteps()"), "Pattern UI publication must wait for the audio-clock playhead boundary");

console.log("TRANSPORT CLOCK TEST OK: 1/16 timing across 40–240 BPM, 4/4 bar length, loop bounds, and audio-clock playhead/pattern boundary synchronization.");
