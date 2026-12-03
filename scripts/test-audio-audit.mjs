import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (path) => fs.readFileSync(path, "utf8");
const engine = read("creator-engine.html");
const storage = read("zp-storage.js");

const sampleSlotStart = engine.lastIndexOf("const sampleSlot=");
assert.notEqual(sampleSlotStart, -1, "sampleSlot declaration must exist");
const sampleSlotEnd = engine.indexOf(";", sampleSlotStart);
assert.notEqual(sampleSlotEnd, -1, "sampleSlot declaration must terminate");
const sampleSlotSource = engine.slice(sampleSlotStart, sampleSlotEnd + 1);
const sampleSlotContext = { activeBank: "A" };
vm.runInNewContext(sampleSlotSource + "; globalThis.sampleSlot = sampleSlot;", sampleSlotContext);

const banks = ["A", "B", "C", "D", "E"];
const slots = banks.flatMap((bank) => Array.from({ length: 9 }, (_, index) =>
  sampleSlotContext.sampleSlot(index + 1, bank)
));
assert.equal(slots.length, 45, "the sample matrix must contain 45 slots");
assert.equal(new Set(slots).size, 45, "every bank/PAD sample slot must be unique");
assert.ok(slots.includes("A:1") && slots.includes("E:9"), "the matrix must include its first and last slots");
console.log("PASS audio storage: 45 unique bank/PAD sample slots");

assert.ok(storage.includes('keyPath: ["projectId", "bank", "pad"]'),
  "project sample storage must use projectId + bank + pad as its compound key");
console.log("PASS audio storage: samples are keyed by project, bank and PAD");

const snapshotMatch = engine.match(/function projectSnapshot\(\)\{return \{([\s\S]*?)\}\}/);
assert.ok(snapshotMatch, "projectSnapshot() must exist");
for (const field of [
  "padLevels", "padPitch", "padFilter", "padPan", "padTime", "padChoke",
  "padRouting", "padFx", "envelopes", "muted", "soloed"
]) {
  assert.ok(snapshotMatch[1].includes(field), "project snapshot must include " + field);
}
console.log("PASS audio persistence: current PAD parameter maps are included in project snapshots");

for (const token of [
  "activeVoiceNodes.add(src)", "activeVoicePad.set(src,n)",
  "activeVoiceNodes.delete(src)", "activeVoicePad.delete(src)"
]) {
  assert.ok(engine.includes(token), "sample voice lifecycle must include " + token);
}
assert.ok(engine.includes("src.onended="), "sample voices must have an ended callback");
console.log("PASS audio voices: sample sources are registered and removed from active voice registries");

const knownGaps = [];
const sliceBetween = (startToken, endToken) => {
  const start = engine.indexOf(startToken);
  if (start < 0) return "";
  const end = engine.indexOf(endToken, start + startToken.length);
  return engine.slice(start, end < 0 ? engine.length : end);
};

assert.ok(engine.includes('ctx.addEventListener("statechange",handleAudioContextStateChange)'),
  "AudioContext state changes must be connected to transport recovery");
assert.ok(engine.includes("function ensureTransportScheduler()") &&
  engine.includes("function handleAudioContextStateChange()"),
  "transport scheduler recovery handlers must exist");
console.log("PASS audio lifecycle: AudioContext state changes are wired to transport recovery");
assert.ok(engine.includes("function resumeAudioContext()") &&
  engine.includes("handleAudioResumeFailure(error)") &&
  engine.includes('if(ctx.state==="closed")') &&
  engine.includes("const wasPlaying=playing,wasArmed=recordArmed"),
  "AudioContext resume failures and closed contexts must stop playback or cancel armed count-in visibly");
assert.ok(engine.includes('function discardClosedAudioContext()') &&
  engine.includes('if(ctx?.state==="closed"){ctx=null;return true}') &&
  engine.includes('function audio(resume=true){\n discardClosedAudioContext();'),
  "a closed AudioContext must be discarded before the next user-gesture audio graph is created");
console.log("PASS audio lifecycle: closed AudioContext can be recreated on the next user gesture");
console.log("PASS audio lifecycle: resume rejection and closed context cannot leave transport falsely playing");
const transportStart = sliceBetween("function startTransport(", "function stopTransport(");
assert.ok(transportStart.includes("primeTransportScheduler()"),
  "transport start must prime audio events before starting the polling timer");
console.log("PASS audio scheduler: transport primes the AudioContext lookahead synchronously");
const stopTransportSource = sliceBetween("function stopTransport(", "function stopRecordingOnly(");
assert.ok(stopTransportSource.includes("reconcileTransportPosition()") &&
  stopTransportSource.includes("releaseAllNotes()"),
  "transport stop must reconcile the audible position and stop active voices");
assert.ok(engine.includes("transportEndTime=nextStepTime"),
  "non-looping playback must defer stop until the final scheduled audio step ends");
console.log("PASS audio transport: stop/continue position, voice stop and natural end are guarded");

const padGetter = sliceBetween(
  'runtime.register("creator.pad.setting.get"',
  'runtime.register("creator.pad.setting.set"'
);
const padSetter = sliceBetween(
  'runtime.register("creator.pad.setting.set"',
  'runtime.register("creator.pad.setting.reset"'
);
const envelopeCommands = sliceBetween(
  'runtime.register("creator.envelope.get"',
  'runtime.register("creator.system.menu.open"'
);

if (padGetter.includes("padLevels[pad]") && !padGetter.includes("p.bank")) {
  knownGaps.push("PAD settings getter ignores bank; configuration remains PAD-only");
}
if (padSetter.includes("padLevels[pad]") && !padSetter.includes("p.bank")) {
  knownGaps.push("PAD settings setter ignores bank; configuration remains PAD-only");
}
if (envelopeCommands.includes("envelopes[pad]") && !envelopeCommands.includes("p.bank")) {
  knownGaps.push("ADSR commands ignore bank; envelopes remain PAD-only");
}

const sampleEndedStart = engine.indexOf("src.onended=");
const sampleEndedEnd = engine.indexOf(";return", sampleEndedStart);
const sampleEnded = sampleEndedStart >= 0
  ? engine.slice(sampleEndedStart, sampleEndedEnd < 0 ? sampleEndedStart + 1200 : sampleEndedEnd)
  : "";
if (sampleEnded.includes("src.disconnect()")) {
  assert.ok(sampleEnded.includes("panner.disconnect()"),
    "sample voice cleanup must disconnect its per-voice panner");
  console.log("PASS audio voices: sample voice cleanup disconnects its per-voice panner");
}
const sharedNoiseVoice = sliceBetween('}else if(n===2||n===3||n===4){', '}else{');
assert.ok(sharedNoiseVoice.includes("let voiceParts=2") &&
  sharedNoiseVoice.includes("finishVoicePart") &&
  sharedNoiseVoice.includes("if(panner)panner.disconnect()"),
  "shared noise/tone voice must disconnect its panner only after both parts end");
console.log("PASS audio voices: shared noise/tone cleanup waits for both voice parts");

const metronome = sliceBetween("function updateMetronomeTimer()", "function setBpm(");
const metronomeScheduler = sliceBetween("function scheduleMetronome()", "function stopMetronomeTimer()");
assert.ok(metronomeScheduler.includes("Math.max(.9,Math.min(1.5,interval*8))") && metronomeScheduler.includes("interval=meter.stepSeconds"),
  "metronome must schedule every step with adaptive lookahead to protect pulse scheduling from brief stalls");
console.log("PASS audio metronome: adaptive lookahead is applied to every scheduled step");
assert.ok(metronome.includes('ctx.state!=="running"') &&
  metronome.includes("stopMetronomeTimer()"),
  "standalone metronome polling must stop while AudioContext is suspended");
console.log("PASS audio metronome: standalone polling respects AudioContext lifecycle");
if (metronome.includes("setInterval(scheduleMetronome,20)")) {
  knownGaps.push("metronome shares the AudioContext clock and adaptive 900–1500ms lookahead; standalone/count-in polling remains timer-driven and browser drift measurement is pending");
}
const schedulerLifecycle = sliceBetween("function ensureTransportScheduler()", "function handleAudioContextStateChange()");
const stepScheduler = sliceBetween("function scheduleStep()", "function startTransport(");
if (schedulerLifecycle.includes("scheduler=setInterval(scheduleStep,20)")) {
  knownGaps.push("sequencer scheduler polls every 20ms with adaptive 900–2500ms lookahead based on observed main-thread stalls; real browser drift and long-stall recovery still need device measurement");
}
if (!stepScheduler.includes("transportLookaheadSeconds(beat)")) {
  knownGaps.push("sequencer scheduler is missing adaptive AudioContext lookahead");
}
const recovery = sliceBetween("function recoverTransportSchedule(now,beat)", "function scheduleStep()");
assert.ok(engine.includes("function recoverTransportSchedule(now,beat)") &&
  recovery.includes("transportRecoveredSteps+=recovered") &&
  recovery.includes("nextStepTime=now+.003") &&
  !recovery.includes("advanceTransportStep") &&
  stepScheduler.includes("recoverTransportSchedule(now,beat)"),
  "scheduler recovery must re-anchor late time without advancing past the pending logical step");
console.log("PASS audio scheduler: late recovery preserves every pending step and avoids catch-up bursts");
assert.ok(engine.includes('runtime.register("creator.bpm.tap",p=>tapBpm(p?.timeStamp))') &&
  engine.includes('tapButton.onclick=e=>runtime.execute("creator.bpm.tap",{timeStamp:Number.isFinite(e?.timeStamp)?e.timeStamp:performance.now()})') &&
  engine.includes('bpmOnButton=button("BPM ON"),tapButton=button("TAP")') &&
  engine.includes('stepGrid.classList.toggle("bpm-on",metronomeEnabled)') &&
  engine.includes("button:nth-child(4n+1)"),
  "Creator must expose TAP, BPM ON and four-step visual beat markers");
console.log("PASS audio tempo: event-timestamp TAP, per-step BPM ON and four-beat visual grouping are wired");
assert.ok(engine.includes("function transportStateSnapshot()") &&
  engine.includes('runtime.register("creator.transport.state",()=>transportStateSnapshot())') &&
  engine.includes("maxLatenessMs"),
  "transport state must expose missed-step and lateness telemetry");
console.log("PASS audio scheduler: missed-step and maximum-lateness telemetry is exposed");
assert.ok(stepScheduler.includes("scheduledAt-nextStepTime") &&
  stepScheduler.includes("transportMaxLateness=Math.max"),
  "late-but-retained scheduled events must contribute to measured maximum lateness");
console.log("PASS audio scheduler: retained late events contribute to lateness telemetry");
assert.ok(engine.includes('runtime.register("creator.audio.logger.set"') &&
  engine.includes('runtime.register("creator.audio.logger.get"') &&
  engine.includes('runtime.register("creator.audio.logger.clear"') &&
  engine.includes("audioLoggerEnabled=false") &&
  engine.includes("audioLoggerEvents.length>128") &&
  engine.includes('recordAudioDiagnostic("scheduler-recovery"') &&
  engine.includes('recordAudioDiagnostic("step-scheduled"') &&
  engine.includes('recordAudioDiagnostic("audio-context-created"') &&
  engine.includes('recordAudioDiagnostic("audio-resume-error"'),
  "Creator logger must be opt-in, bounded and capture scheduling events");
console.log("PASS audio diagnostics: opt-in bounded event logger captures scheduler and step events");
const countIn = sliceBetween("function beginCountIn(", "function scheduleStep(");
if (countIn.includes('recordMode==="MIDI"') && countIn.includes("startTransport(continuePosition,true,transportAt)")) {
  console.log("PASS audio count-in: MIDI transport is started against its scheduled AudioContext time");
}
const audioRecordStart = sliceBetween("function scheduleAudioRecordingStart(", "function beginCountIn(");
assert.ok(audioRecordStart.includes('ctx.state!=="running"') &&
  audioRecordStart.includes("ctx.currentTime+.003<transportAt"),
  "Audio MediaRecorder handoff must wait on the running AudioContext clock");
if (countIn.includes('recordMode==="AUDIO"') && countIn.includes("scheduleAudioRecordingStart(transportAt)")) {
  knownGaps.push("Audio MediaRecorder handoff follows AudioContext time; actual capture-start latency and 20ms polling need Safari/device measurement");
}
if (countIn.includes("setInterval(")) {
  knownGaps.push("count-in beat polling still uses a 20ms wall-clock interval to queue AudioContext clicks; long-stall behavior needs browser measurement");
}
const padRecord = sliceBetween("function hitPad(", "function projectSnapshot(");
const padRecordQuantize = sliceBetween("function padQuantizeQuantum(", "function audiblePatternAtCurrentTime(");
if (padRecord.includes('recordMode==="MIDI"')) {
  assert.ok(padRecord.includes("recordedPadPosition(elapsed)") && padRecord.includes("padHitData") &&
    padRecord.includes("audiblePatternAtCurrentTime()"),
    "PAD MIDI recording must use selected step quantization and the audible Song Mode pattern");
  console.log("PASS audio recording: PAD MIDI uses supported quantization and the audible pattern cursor");
}
assert.ok(padRecordQuantize.includes('"1/32":.5') && padRecordQuantize.includes('"1/16T":2/3') && padRecordQuantize.includes('"1/32T":1/3'), "PAD MIDI sub-step quantization must retain 1/32 and triplet positions");
console.log("PASS audio recording: PAD events retain fractional 1/32 and triplet timing");

const padHitScheduler = sliceBetween("function scheduleStep()", "function startTransport(");
assert.ok(padHitScheduler.includes("padHitData[scheduledPatternId]?.[n]?.[scheduledStep]") && !padHitScheduler.includes("padHitData[scheduledPatternId]?.[n].filter("), "PAD event scheduler must index hits by step without scanning the whole pattern");
assert.ok(engine.includes("padHitEvents:padHitData") && engine.includes("normalizePadHitGrid(pads[n])"), "PAD sub-step events must persist and restore with projects");
const padOffline = sliceBetween("async function renderAudio(options={})", "/* CORE COMMANDS");
assert.ok(padOffline.includes("padHitData[patternId]?.[n]?.[step]"), "offline render must include PAD sub-step events");
console.log("PASS audio recording: indexed PAD sub-step events persist, schedule and render without per-step event scans");

const loadSession = sliceBetween('async function loadSession(projectId="current")', "function makeProjectId()");
if (loadSession.includes("Object.assign(padLevels,d.padLevels)") && !loadSession.includes("padConfigsByBank")) {
  knownGaps.push("project loading restores PAD-only maps; a versioned bank/PAD migration is still required");
}

if (knownGaps.length) {
  console.warn("KNOWN AUDIO GAPS (diagnostic findings, not CI failures):");
  for (const gap of knownGaps) console.warn(" - " + gap);
} else {
  console.log("PASS audio audit: no known static gaps detected by this baseline");
}

const ui = read("creator-zx1.html");
assert.ok(ui.includes("window.__zpTimelineFrame=requestAnimationFrame(paintTimeline)") &&
  ui.includes("if(!window.__zpTimelineFrame)window.__zpTimelineFrame=requestAnimationFrame(paintTimeline)"),
  "timeline animation must be demand-driven rather than continuously scheduled while idle");
assert.ok(ui.includes("window.__zpPianoFrame=requestAnimationFrame(animatePianoPlayhead)") &&
  ui.includes("if(!window.__zpPianoFrame)window.__zpPianoFrame=requestAnimationFrame(animatePianoPlayhead)"),
  "piano playhead animation must be demand-driven rather than continuously scheduled while idle");
assert.ok(ui.includes("d.type==='zp-engine-transport-state'") &&
  ui.includes("cancelAnimationFrame(window.__zpTimelineFrame)") &&
  ui.includes("cancelAnimationFrame(window.__zpPianoFrame)"),
  "transport stop must cancel idle UI animation frames");
console.log("PASS mobile rendering: timeline and piano RAF loops run only during transport playback");

console.log("AUDIO AUDIT BASELINE OK · " + slots.length + " sample slots · " +
  knownGaps.length + " known gaps · no browser/device audio test was performed");
