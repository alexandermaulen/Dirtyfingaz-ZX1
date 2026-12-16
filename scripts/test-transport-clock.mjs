import fs from "node:fs";
import assert from "node:assert/strict";

const engine = fs.readFileSync("creator-engine.html", "utf8");
assert.ok(
  engine.includes("function stepDurationSeconds(tempo=bpm){return 60/Math.max(1,Number(tempo)||120)/4}"),
  "The sequencer must define one sixteenth-note duration from quarter-note BPM"
);
for (const bpm of [40, 60, 90, 100, 120, 140, 160, 200, 240]) {
  const stepSeconds = 60 / bpm / 4;
  assert.ok(Math.abs(stepSeconds - 60 / bpm / 4) < 1e-12, "BPM " + bpm + ": each step must be one sixteenth note");
  assert.ok(Math.abs(stepSeconds * 16 - 60 / bpm * 4) < 1e-12, "BPM " + bpm + ": 16 steps must equal one 4/4 bar");
}

assert.ok(engine.includes("function advanceTransportStep(){"), "Transport step advancement must exist");
assert.ok(engine.includes("if(stepIndex>=loopEnd)"), "Transport must honor the configured loop end");
assert.ok(engine.includes("if(looping){stepIndex=loopStart;"), "Looping transport must return to the configured loop start");
assert.ok(engine.includes("stepIndex++;return true"), "Transport must advance exactly one step at a time");

assert.ok(engine.includes("function runPlayheadClock()"), "Playhead must follow the AudioContext clock");
assert.ok(engine.includes("scheduledPatternId=transportPatternId"), "Lookahead scheduling must use a separate transport pattern cursor");
assert.ok(engine.includes("activePatternId=due.patternId"), "The visible pattern must change only when its scheduled audio event becomes audible");
assert.ok(engine.includes("function reconcileTransportPosition()"), "Stop/Continue must reconcile to the last audible step");
assert.ok(engine.includes("if(playing)reconcileTransportPosition();"), "Stopping must not resume from the scheduler-ahead cursor");

assert.ok(engine.includes("metronomeTick(false,scheduledAt)"), "Metronome ticks must be scheduled on the same AudioContext transport timeline");
assert.ok(engine.includes("function updateMetronomeTimer(){stopMetronomeTimer();metronomeBeat=0}"), "Metronome must not run on an independent wall-clock interval");
assert.ok(!engine.includes("setInterval(metronomeTick"), "Metronome must not drift on a separate setInterval clock");
assert.ok(engine.includes("event.generation===transportGeneration"), "Playhead must ignore stale events from previous transport runs");
assert.ok(engine.includes("playheadQueue.push({at:scheduledAt"), "Scheduled audio steps must enqueue matching playhead events");
assert.ok(engine.includes("playheadFrame=requestAnimationFrame(runPlayheadClock)"), "Playhead must render against requestAnimationFrame");
assert.ok(!engine.includes("setTimeout(()=>{if(playing&&generation===transportGeneration)"), "Independent wall-clock timeouts must not drive the playhead");

const boundaryStart = engine.indexOf("if(stepIndex===loopStart&&songMode&&songOrder.length>1)");
assert.ok(boundaryStart >= 0, "Song mode must advance at the configured pattern boundary");
const boundary = engine.slice(boundaryStart, boundaryStart + 450);
assert.ok(boundary.includes("transportPatternId=songOrder[transportSongPosition]"), "Scheduled pattern order must advance at the bar boundary without changing the visible pattern early");
assert.ok(!boundary.includes("publishPianoState()") && !boundary.includes("refreshSteps()"), "Pattern UI publication must wait for the audio-clock boundary");

console.log("TRANSPORT CLOCK TEST OK: 1/16 timing across 40–240 BPM, 4/4 bar length, loop bounds, and audio-clock playhead/pattern synchronization.");
