import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const engine = readFileSync(new URL("../creator-engine.html", import.meta.url), "utf8");

function extractFunction(source, name) {
  const marker = "function " + name + "(";
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, "Production function not found: " + name);
  // Find the function body's opening brace, not an object literal in default parameters
  // such as "details={}". The brace is the first one outside the parameter list.
  let open = -1, parenDepth = 1, headerQuote = null, headerEscaped = false;
  for (let i = start + marker.length; i < source.length; i++) {
    const ch = source[i];
    if (headerQuote) {
      if (headerEscaped) { headerEscaped = false; continue; }
      if (ch === "\\") { headerEscaped = true; continue; }
      if (ch === headerQuote) headerQuote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { headerQuote = ch; continue; }
    if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth--;
    else if (ch === "{" && parenDepth === 0) { open = i; break; }
  }
  assert.notEqual(open, -1, "Function body not found: " + name);

  let depth = 0;
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (lineComment) {
      if (ch === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === "*" && next === "/") { blockComment = false; i++; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === "\\") { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && next === "/") { lineComment = true; i++; continue; }
    if (ch === "/" && next === "*") { blockComment = true; i++; continue; }
    if (ch === "'" || ch === '"' || ch === "\`") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}" ) {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error("Unterminated production function: " + name);
}

// Default-parameter object literals must not be mistaken for a function body.
{
  const declaration = extractFunction(engine, "recordAudioDiagnostic");
  assert.ok(declaration.includes("details={}"));
  assert.ok(declaration.includes("audioLoggerEvents.splice"));
  assert.ok(declaration.endsWith("}"));
  log("PASS · function extractor preserves default object parameters and the complete function body");
}

function loadFunctions(names, sandbox) {
  // Runtime harnesses do not need production telemetry side effects unless a test
  // explicitly loads the logger implementation or supplies its own stub.
  if (typeof sandbox.recordAudioDiagnostic !== "function" && !names.includes("recordAudioDiagnostic")) {
    sandbox.recordAudioDiagnostic = () => null;
  }
  for (const name of names) {
    const declaration = extractFunction(engine, name);
    vm.runInNewContext(declaration + "; globalThis.__loaded = " + name + ";", sandbox);
    sandbox[name] = sandbox.__loaded;
    delete sandbox.__loaded;
  }
}

function log(message) { console.log("PASS · " + message); }

function schedulerHarness(options = {}) {
  const scheduled = [];
  const state = {
    playing: true,
    ctx: { currentTime: options.now || 0, state: "running" },
    bpm: 120,
    timeSignature: options.timeSignature || "4/4",
    loopStart: 0,
    loopEnd: options.loopEnd ?? 15,
    looping: false,
    recording: false,
    loopRecordEnabled: false,
    stepIndex: options.step || 0,
    nextStepTime: options.next || 0,
    transportGeneration: 1,
    transportEndTime: 0,
    transportMissedSteps: 0,
    transportRecoveredSteps: 0,
    sequenceStartTime: 0,
    transportMaxLateness: 0,
    transportLastRecoveryAt: 0,
    scheduler: null,
    schedulerLastPollAt: 0,
    schedulerMaxPollGapMs: 0,
    schedulerPollTicks: 0,
    performance: { now: () => 0 },
    setInterval(fn, ms) { assert.equal(ms, 20); return 51; },
    playheadQueue: [],
    songMode: false,
    transportPatternId: "PATTERN_01",
    songOrder: [],
    songPosition: 0,
    activePatternId: "PATTERN_01",
    transportPatternId: "PATTERN_01",
    activeBank: "A",
    activePad: 1,
    playheadStep: -1,
    pianoData: {},
    padHitData: { PATTERN_01: Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,[]])) },
    patternData: { PATTERN_01: { 1: Array(32).fill(true) } },
    location: { origin: "https://zx1.test" },
    parent: { postMessage() {} },
    setTimeout(fn) { fn(); },
    queuePlayhead(step, bank, patternId, at) { state.playheadQueue.push({ step, bank, patternId, at }); },
    playPad(pad, at, options) { scheduled.push({ step: state.stepIndex, pad, at, options }); },
    refreshSteps() {},
    publishPianoState() {},
    scheduleMetronome() {},
    recordAudioDiagnostic() { return null; },
    stopTransport() { state.playing = false; },
    stopRecordingOnly() { state.recording = false; },
  };
  loadFunctions(["musicalTimebase", "transportLookaheadSeconds", "recoverTransportSchedule", "advanceTransportStep", "scheduleStep"], state);
  return { state, scheduled };
}

// PAD sub-step events are scheduled at their fractional AudioContext time, independently of the sixteenth grid.
{
  const result = schedulerHarness();
  const state = result.state;
  state.padHitData.PATTERN_01[1] = Array.from({ length: 32 }, () => []);
  state.padHitData.PATTERN_01[1][2] = [0.5];
  state.scheduleStep();
  const stepTwo = result.scheduled.filter(item => item.step === 2 && item.pad === 1);
  assert.equal(stepTwo.length, 2);
  assert.ok(Math.abs(stepTwo[0].at - 0.25) < 1e-9);
  assert.ok(Math.abs(stepTwo[1].at - 0.3125) < 1e-9);
  log("PASS · scheduler places a recorded 1/32 PAD hit halfway between sixteenth-note steps");
}

// Normal playback: all 16 steps should be scheduled once and in order.
{
  const result = schedulerHarness();
  const state = result.state;
  for (let ms = 0; ms <= 2100 && state.playing; ms += 20) {
    state.ctx.currentTime = ms / 1000;
    state.scheduleStep();
  }
  const steps = result.scheduled.map(item => item.step);
  assert.deepEqual(steps, Array.from({ length: 16 }, (_, i) => i));
  log("production scheduler plays a normal 16-step pattern in order");
}

// 5/4 must schedule all twenty sixteenth-note slots and wrap only after the fifth quarter note.
{
  const result = schedulerHarness({ timeSignature: "5/4", loopEnd: 19 });
  const state = result.state;
  state.looping = true;
  for (let ms = 0; ms <= 2750; ms += 20) {
    state.ctx.currentTime = ms / 1000;
    state.scheduleStep();
  }
  const steps = result.scheduled.map(item => item.step);
  assert.deepEqual(steps.slice(0, 22), [...Array.from({ length: 20 }, (_, i) => i), 0, 1]);
  assert.ok(Math.abs((result.scheduled[20].at - result.scheduled[0].at) - 2.5) < 0.01);
  log("PASS · 5/4 scheduler plays all twenty sixteenth-note steps before bar wrap");
}

// Full-bar loop must complete all 16 sixteenth-note steps before wrapping.
{
  const result = schedulerHarness();
  const state = result.state;
  state.looping = true;
  for (let ms = 0; ms <= 2250 && state.playing; ms += 20) {
    state.ctx.currentTime = ms / 1000;
    state.scheduleStep();
  }
  const steps = result.scheduled.map(item => item.step);
  assert.deepEqual(steps.slice(0, 18), [...Array.from({ length: 16 }, (_, i) => i), 0, 1]);
  assert.ok(Math.abs((result.scheduled[16].at - result.scheduled[0].at) - 2) < 0.01);
  log("PASS · full-bar loop spans 16 sixteenth notes and wraps after four beats");
}


// Empty steps advance the playhead clock without creating audio voices.
{
  const result = schedulerHarness();
  result.state.patternData = { PATTERN_01: { 1: Array(32).fill(false) } };
  result.state.scheduleStep();
  assert.equal(result.scheduled.length, 0);
  assert.deepEqual(result.state.playheadQueue.map(item => item.step), Array.from({ length: 8 }, (_, i) => i));
  log("PASS · empty steps advance the transport and playhead without triggering audio");
}

// Opt-in audio logger stays disabled by default and keeps a bounded recent-event ring.
{
  const state = {
    audioLoggerEnabled: false,
    audioLoggerEvents: [],
    audioLoggerSequence: 0,
    performance: { now: () => 1234.56 },
    ctx: { currentTime: 2.5, state: "running" },
    bpm: 120,
    stepIndex: 3,
    transportPatternId: "PATTERN_01",
  };
  loadFunctions(["recordAudioDiagnostic", "audioLoggerSnapshot"], state);
  assert.equal(state.recordAudioDiagnostic("ignored"), null);
  assert.equal(state.audioLoggerSnapshot().count, 0);
  state.audioLoggerEnabled = true;
  for (let i = 0; i < 130; i++) state.recordAudioDiagnostic("test-event", { index: i });
  const snapshot = state.audioLoggerSnapshot();
  assert.equal(snapshot.enabled, true);
  assert.equal(snapshot.count, 128);
  assert.equal(snapshot.events[0].details.index, 2);
  assert.equal(snapshot.events[127].details.index, 129);
  log("PASS · opt-in audio logger is off by default and retains only the latest 128 events");
}

// TAP tempo keeps a rolling five-tap median instead of resetting after each BPM update.
{
  const times = [1000, 1500, 2000, 2500, 3000, 3500];
  const state = {
    bpm: 100,
    bpmTapTimes: [],
    performance: { now: () => times.shift() },
    setBpm: (value, preserveTap) => { state.bpm = Math.round(value); state.preserveTap = preserveTap; return state.bpm; },
  };
  loadFunctions(["tapBpm"], state);
  for (let i = 0; i < 6; i++) state.tapBpm();
  assert.equal(state.bpm, 120);
  assert.equal(state.bpmTapTimes.length, 5);
  assert.equal(state.preserveTap, true);
  log("PASS · TAP tempo calculates from a rolling five-tap interval median");
}

// Adaptive lookahead keeps at least 900 ms queued and expands after measured scheduler stalls.
{
  const state = {};
  loadFunctions(["transportLookaheadSeconds"], state);
  assert.equal(state.transportLookaheadSeconds(60 / 120 / 4), 1);
  assert.equal(state.transportLookaheadSeconds(60 / 240 / 4), 0.9);
  assert.equal(state.transportLookaheadSeconds(60 / 40 / 4), 1.5);
  state.schedulerMaxPollGapMs = 200;
  assert.ok(Math.abs(state.transportLookaheadSeconds(60 / 120 / 4) - 1.17) < 1e-9);
  state.schedulerMaxPollGapMs = 1000;
  assert.ok(Math.abs(state.transportLookaheadSeconds(60 / 120 / 4) - 1.97) < 1e-9);
  log("PASS · adaptive lookahead expands after measured scheduler stalls and remains bounded");
}

// Production start primes the AudioContext lookahead synchronously before the polling timer.
{
  const result = schedulerHarness();
  const state = result.state;
  loadFunctions(["ensureTransportScheduler", "primeTransportScheduler"], state);
  assert.equal(state.primeTransportScheduler(), true);
  assert.deepEqual(result.scheduled.map(item => item.step), Array.from({ length: 8 }, (_, i) => i));
  assert.equal(state.scheduler, 51);
  state.ctx.currentTime = 0.2; // 200 ms stall immediately after transport start
  state.scheduleStep();
  assert.deepEqual(result.scheduled.map(item => item.step), Array.from({ length: 10 }, (_, i) => i));
  const expected = [0.003, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1, 1.125];
  result.scheduled.forEach((item, index) => {
    assert.ok(Math.abs(item.at - expected[index]) <= 0.003);
  });
  log("PASS · transport start primes eight musical steps before polling; 200 ms startup stall preserves phase");
}

// Real scheduler polling gaps are measured and immediately feed the adaptive lookahead.
{
  const result = schedulerHarness();
  const state = result.state;
  const times = [1000, 1200];
  state.performance.now = () => times.shift();
  state.scheduler = 51;
  state.scheduleStep();
  state.scheduleStep();
  assert.equal(state.schedulerPollTicks, 2);
  assert.equal(state.schedulerMaxPollGapMs, 200);
  assert.ok(Math.abs(state.transportLookaheadSeconds(60 / 120 / 4) - 1.17) < 1e-9);
  log("PASS · scheduler measures a 200 ms main-thread gap and extends lookahead to 1170 ms");
}

// A 200 ms main-thread stall after the lookahead is primed must not lose queued musical steps.
{
  const result = schedulerHarness();
  const state = result.state;
  state.scheduleStep();
  state.ctx.currentTime = 0.02;
  state.scheduleStep();
  assert.deepEqual(result.scheduled.map(item => item.step), Array.from({ length: 9 }, (_, i) => i));
  state.ctx.currentTime = 0.22; // 200 ms main-thread stall from the preceding scheduler tick
  state.scheduleStep();
  assert.deepEqual(result.scheduled.map(item => item.step), Array.from({ length: 10 }, (_, i) => i));
  const expected = [0.003, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1, 1.125];
  result.scheduled.forEach((item, index) => {
    assert.ok(Math.abs(item.at - expected[index]) <= 0.003,
      "scheduled event must remain on the AudioContext musical phase");
  });
  log("PASS · primed 200 ms stall preserves step order and audio-clock phase without catch-up bursts");
}

// Cold-start recovery re-anchors time but never advances past the pending logical step.
{
  const result = schedulerHarness({ now: 0.2, next: 0, step: 0 });
  const state = result.state;
  state.scheduleStep();
  assert.deepEqual(result.scheduled.map(item => item.step), Array.from({ length: 8 }, (_, i) => i));
  assert.equal(state.transportMissedSteps, 0);
  assert.equal(state.transportRecoveredSteps, 2);
  assert.equal(state.stepIndex, 8);
  assert.equal(state.transportLastRecoveryAt, 0.2);
  assert.ok(Math.abs(state.transportMaxLateness - 0.2) < 1e-9);
  const expectedTimes = [0.203, 0.328, 0.453, 0.578, 0.703, 0.828, 0.953, 1.078];
  result.scheduled.forEach((item, index) => assert.ok(Math.abs(item.at - expectedTimes[index]) < 1e-9));
  state.ctx.currentTime = 0.22;
  state.scheduleStep();
  assert.deepEqual(result.scheduled.map(item => item.step), Array.from({ length: 9 }, (_, i) => i));
  log("PASS · cold-start recovery preserves every pending step and resumes in order without a burst");
}

// Late-but-not-skipped events contribute to measured transport lateness.
{
  const result = schedulerHarness({ now: 0.2, next: 0.18, step: 1 });
  const state = result.state;
  state.transportMissedSteps = 0;
  state.transportMaxLateness = 0;
  state.transportLastRecoveryAt = 0;
  state.scheduleStep();
  assert.equal(result.scheduled[0].at, 0.203);
  assert.equal(state.transportMissedSteps, 0);
  assert.ok(Math.abs(state.transportMaxLateness - 0.023) < 1e-9);
  assert.equal(state.transportLastRecoveryAt, 0.2);
  log("PASS · late-but-not-skipped events contribute their real AudioContext scheduling delay to telemetry");
}

// Transport state exposes measurable missed-step and lateness diagnostics in milliseconds.
{
  const state = {
    playing: true,
    recording: false,
    recordArmed: false,
    stepIndex: 6,
    loopStart: 0,
    loopEnd: 15,
    looping: true,
    loopRecordEnabled: false,
    transportMissedSteps: 0,
    transportRecoveredSteps: 7,
    transportVisualDiscardedSteps: 0,
    playheadStep: 5,
    playheadQueue: [{ step: 6, at: 1.1 }],
    transportMaxLateness: 0.1875,
    transportLastRecoveryAt: 2.5,
    schedulerPollTicks: 120,
    schedulerMaxPollGapMs: 180,
    activeVoiceNodes: new Set([{}, {}]),
    activeVoiceHighWater: 5,
    ctx: { currentTime: 1, state: "running" },
    bpm: 120,
    timeSignature: "4/4",
  };
  loadFunctions(["musicalTimebase", "transportLookaheadSeconds", "transportStateSnapshot"], state);
  const snapshot = state.transportStateSnapshot();
  assert.equal(snapshot.missedSteps, 0);
  assert.equal(snapshot.recoveredSteps, 7);
  assert.equal(snapshot.visualDiscardedSteps, 0);
  assert.equal(snapshot.playheadStep, 5);
  assert.equal(snapshot.playheadQueueDepth, 1);
  assert.equal(snapshot.maxLatenessMs, 187.5);
  assert.equal(snapshot.lastRecoveryAt, 2.5);
  assert.equal(snapshot.stepIndex, 6);
  assert.equal(snapshot.stepsPerCycle, 16);
  assert.equal(snapshot.stepDurationMs, 125);
  assert.equal(snapshot.loopDurationMs, 2000);
  assert.equal(snapshot.schedulerPollTicks, 120);
  assert.equal(snapshot.maxPollGapMs, 180);
  assert.equal(snapshot.activeVoiceNodes, 2);
  assert.equal(snapshot.activeVoiceHighWater, 5);
  assert.equal(snapshot.lookaheadMs, 1150);
  log("PASS · transport telemetry separates dropped steps from recovered scheduling delays");
}

// A long stall re-anchors the clock without advancing the pending step or Song Mode cursor.
{
  const result = schedulerHarness({ now: 1.9, next: 0, step: 14 });
  const state = result.state;
  state.looping = true;
  state.loopEnd = 15;
  state.songMode = true;
  state.songOrder = ["PATTERN_01", "PATTERN_02"];
  state.transportSongPosition = 0;
  state.recording = false;
  state.loopRecordEnabled = false;
  state.stopRecordingOnly = () => {};
  const recovery = state.recoverTransportSchedule(1.9, 0.125);
  assert.equal(recovery.stopped, false);
  assert.equal(recovery.skipped, 0);
  assert.equal(recovery.recovered, 16);
  assert.equal(state.transportMissedSteps, 0);
  assert.equal(state.transportRecoveredSteps, 16);
  assert.equal(state.stepIndex, 14);
  assert.equal(state.transportSongPosition, 0);
  assert.equal(state.transportPatternId, "PATTERN_01");
  assert.ok(Math.abs(state.nextStepTime - 1.903) < 1e-9);
  log("PASS · long-stall recovery retains the pending step and Song Mode cursor");
}

// Song-pattern changes happen once at the loop boundary and use the transport cursor, not UI state.
{
  const result = schedulerHarness({ step: 1, next: 0.5 });
  const state = result.state;
  state.loopEnd = 1;
  state.looping = true;
  state.recording = false;
  state.loopRecordEnabled = false;
  state.stopRecordingOnly = () => {};
  state.songMode = true;
  state.songOrder = ["PATTERN_01", "PATTERN_02"];
  state.songPosition = 0;
  state.transportSongPosition = 0;
  state.transportPatternId = "PATTERN_01";
  state.advanceTransportStep();
  assert.equal(state.stepIndex, 0);
  assert.equal(state.songPosition, 0);
  assert.equal(state.transportSongPosition, 1);
  assert.equal(state.transportPatternId, "PATTERN_02");
  assert.equal(state.activePatternId, "PATTERN_01");
  log("PASS · loop boundary advances one transport pattern without changing UI pattern before audio boundary");
}

// Playhead consumes due events using AudioContext time and collapses delayed frames to the latest due event.
{
  const messages = [];
  let raf = null;
  const state = {
    playing: true,
    ctx: { currentTime: 1, state: "running" },
    bpm: 120,
    playheadQueue: [
      { step: 2, bank: "A", patternId: "PATTERN_01", at: 0.5, duration: 0.125 },
      { step: 3, bank: "A", patternId: "PATTERN_02", at: 0.75, duration: 0.125 },
      { step: 4, bank: "A", patternId: "PATTERN_02", at: 1.25, duration: 0.125 },
    ],
    playheadFrame: 9,
    playheadCurrentEvent: null,
    transportVisualDiscardedSteps: 0,
    playheadStep: 1,
    activePatternId: "PATTERN_01",
    songMode: true,
    songOrder: ["PATTERN_01", "PATTERN_02"],
    songPosition: 0,
    activePad: 1,
    parent: { postMessage(message) { messages.push(message); } },
    location: { origin: "https://zx1.test" },
    refreshSteps() { throw new Error("playhead must not trigger a full pattern refresh"); },
    publishPianoState() {},
    requestAnimationFrame(fn) { raf = fn; return 10; },
  };
  loadFunctions(["updatePlayheadFromAudioClock"], state);
  state.updatePlayheadFromAudioClock();
  assert.equal(state.playheadStep, 3);
  assert.equal(state.activePatternId, "PATTERN_02");
  assert.equal(state.songPosition, 1);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].step, 3);
  assert.equal(state.playheadQueue.length, 1);
  assert.equal(typeof raf, "function");
  log("PASS · audio-clock playhead applies latest due event and does not replay stale visual callbacks");
}

// The playhead queue preserves ordered events until the AudioContext-clock render pass can resolve due steps.
{
  let raf = null;
  const state = {
    ctx: { currentTime: 0.5, state: "running" },
    bpm: 120,
    transportVisualDiscardedSteps: 0,
    playheadQueue: [
      { step: 0, bank: "A", patternId: "PATTERN_01", at: 0.1, duration: 0.125 },
      { step: 1, bank: "A", patternId: "PATTERN_01", at: 0.3, duration: 0.125 },
      { step: 2, bank: "A", patternId: "PATTERN_01", at: 0.8, duration: 0.125 },
    ],
    playheadFrame: 0,
    playheadCurrentEvent: null,
    requestAnimationFrame(fn) { raf = fn; return 12; },
  };
  loadFunctions(["updatePlayheadFromAudioClock", "queuePlayhead"], state);
  state.queuePlayhead(3, "A", "PATTERN_02", 1.0, 0.125);
  assert.deepEqual(state.playheadQueue.map(item => item.step), [0, 1, 2, 3]);
  assert.equal(state.playheadQueue[0].at, 0.1);
  assert.equal(typeof raf, "function");
  log("PASS · playhead queue preserves ordered due and future events until the audio-clock render pass");
}

// BPM changes must preserve the scheduled audio-clock phase and must not emit an immediate click.
{
  let intervalId = 0;
  const cleared = [];
  const sandbox = {
    bpm: 120,
    bpmTapTimes: [],
    bpmText: { textContent: "" },
    playing: true,
    nextStepTime: 1.375,
    stepIndex: 4,
    loopStart: 0,
    sequenceStartTime: 0,
    metronomeEnabled: true,
    metronomeTimer: 41,
    nextMetronomeTime: 1.25,
    metronomeBeat: 2,
    metronomeStep: 0,
    timeSignature: "4/4",
    ctx: { currentTime: 1 },
    publishRadioState() {},
    parent: { postMessage() {} },
    location: { origin: "https://zx1.test" },
    readFiniteNumber(value) { return Number(value); },
    setInterval() { return ++intervalId; },
    clearInterval(id) { cleared.push(id); },
  };
  loadFunctions(["musicalTimebase", "stopMetronomeTimer", "updateMetronomeTimer", "setBpm"], sandbox);
  sandbox.setBpm(128);
  assert.deepEqual(cleared, []);
  assert.equal(sandbox.metronomeBeat, 1);
  assert.equal(sandbox.metronomeStep, 4);
  assert.equal(sandbox.nextMetronomeTime, 1.375);
  assert.equal(sandbox.metronomeTimer, 41);
  assert.equal(sandbox.bpm, 128);
  assert.ok(Math.abs(sandbox.sequenceStartTime - (1.375 - 4 * (60 / 128 / 4))) < 1e-12);
  log("PASS · BPM change re-anchors the musical position at the next unscheduled audio step");
  log("PASS · BPM change preserves metronome phase and polling timer without an immediate click");
}

// Standalone metronome polling is stopped while AudioContext is suspended and restarted on resume.
{
  const cleared = [];
  let nextInterval = 30, starts = 0;
  const state = {
    metronomeEnabled: true,
    ctx: { state: "suspended", currentTime: 0 },
    metronomeTimer: 12,
    nextMetronomeTime: 0.5,
    playing: false,
    scheduleMetronome() {},
    clearInterval(id) { cleared.push(id); },
    setInterval(fn, ms) { assert.equal(ms, 20); starts++; return ++nextInterval; },
  };
  loadFunctions(["stopMetronomeTimer", "updateMetronomeTimer"], state);
  state.updateMetronomeTimer();
  assert.deepEqual(cleared, [12]);
  assert.equal(state.metronomeTimer, null);
  state.ctx.state = "running";
  state.updateMetronomeTimer();
  assert.equal(starts, 1);
  assert.equal(state.metronomeTimer, 31);
  state.playing = true;
  state.updateMetronomeTimer();
  assert.deepEqual(cleared, [12, 31]);
  assert.equal(state.metronomeTimer, null);
  log("PASS · standalone metronome polling pauses on AudioContext suspension and restarts only when running");
}

// Metronome lookahead must prime every sixteenth-note step before a 200 ms main-thread stall at high tempo.
{
  const ticks = [];
  const state = {
    ctx: { currentTime: 0.1, state: "running" },
    metronomeEnabled: true,
    bpm: 240,
    timeSignature: "4/4",
    metronomeStep: 0,
    nextMetronomeTime: 0.25,
    metronomeTick(force, at, step) { ticks.push({ at, step }); },
  };
  loadFunctions(["musicalTimebase", "scheduleMetronome"], state);
  state.scheduleMetronome();
  assert.equal(ticks.length, 12);
  for (let i = 1; i < ticks.length; i++) assert.ok(Math.abs(ticks[i].at - ticks[i - 1].at - 0.0625) < 1e-9);
  state.ctx.currentTime = 0.3; // 200 ms main-thread stall; already scheduled audio remains queued
  state.scheduleMetronome();
  assert.equal(ticks.length, 16);
  assert.ok(Math.abs(ticks[12].at - 1.0) < 1e-9);
  log("PASS · per-step metronome primes audio ahead of a 200 ms main-thread stall");
}

// A delayed metronome poll skips stale clicks and advances the accent phase instead of bursting.
{
  const ticks = [], diagnostics = [];
  const state = {
    ctx: { currentTime: 0.8, state: "running" },
    metronomeEnabled: true,
    bpm: 120,
    timeSignature: "4/4",
    metronomeBeat: 0,
    metronomeStep: 0,
    nextMetronomeTime: 0.25,
    metronomeTick(force, at, step) { ticks.push({ at, step }); },
    recordAudioDiagnostic(type, details) { diagnostics.push({ type, details }); },
  };
  loadFunctions(["musicalTimebase", "scheduleMetronome"], state);
  state.scheduleMetronome();
  assert.equal(ticks.length, 8);
  assert.ok(Math.abs(ticks[0].at - 0.803) < 1e-9);
  assert.ok(Math.abs(ticks[1].at - ticks[0].at - 0.125) < 1e-9);
  assert.ok(diagnostics.some(item => item.type === "metronome-pulse-skip" && item.details.missed === 5));
  log("PASS · delayed metronome poll skips stale pulses and keeps bar accent phase aligned");
}

// Count-in polling must not queue clicks while the AudioContext is suspended; it resumes on its frozen clock.
{
  const clicks = [];
  let poll = null;
  const state = {
    ctx: { currentTime: 0, state: "suspended" },
    audio() { return state.ctx; },
    bpm: 120,
    timeSignature: "4/4",
    recordArmed: true,
    recording: false,
    recordMode: "MIDI",
    metronomeBeat: 0,
    countInTimer: null,
    transport: { textContent: "" },
    metronomeTick(force, at) { clicks.push(at); },
    setInterval(fn, ms) { assert.equal(ms, 20); poll = fn; return 5; },
    clearInterval() {},
  };
  loadFunctions(["musicalTimebase", "beginCountIn"], state);
  state.beginCountIn(false);
  poll();
  assert.deepEqual(clicks, []);
  state.ctx.state = "running";
  poll();
  assert.deepEqual(clicks, [0.06]);
  log("PASS · count-in pauses click scheduling during AudioContext suspension and resumes from audio time");
}

// MIDI count-in schedules the transport immediately on AudioContext time after queuing four clicks.
{
  const clicks = [];
  let poll = null, finish = null;
  let recordings = 0;
  const state = {
    ctx: { currentTime: 0, state: "running" },
    audio() { return state.ctx; },
    bpm: 120,
    timeSignature: "4/4",
    recordArmed: true,
    recording: false,
    recordingStartAt: 0,
    recordMode: "MIDI",
    metronomeBeat: 0,
    countInTimer: null,
    transport: { textContent: "" },
    metronomeTick(force, at) { clicks.push(at); },
    setInterval(fn) { poll = fn; return 7; },
    clearInterval() {},
    setTimeout(fn) { finish = fn; return 8; },
    beginRecording() { recordings++; },
    startTransport(...args) { state.started = args; },
  };
  loadFunctions(["musicalTimebase", "beginCountIn"], state);
  state.beginCountIn(false);
  for (const now of [0, 0.45, 0.95, 1.45]) {
    state.ctx.currentTime = now;
    poll();
  }
  assert.deepEqual(clicks, [0.06, 0.56, 1.06, 1.56]);
  assert.deepEqual(state.started, [false, true, 2.06]);
  assert.equal(state.recording, true);
  assert.equal(state.recordingStartAt, 2.06);
  assert.equal(state.countInTimer, null);
  assert.equal(finish, null, "MIDI transport start must not wait for a wall-clock timeout");
  assert.equal(recordings, 1);
  log("PASS · MIDI count-in primes transport at its scheduled AudioContext start without a wall-clock handoff");
}

// Compound-meter count-in must count the six eighth-note pulses of a 6/8 bar.
{
  const clicks = [];
  let poll = null;
  const state = {
    ctx: { currentTime: 0, state: "running" },
    audio() { return state.ctx; },
    bpm: 120,
    timeSignature: "6/8",
    recordArmed: true,
    recording: false,
    recordMode: "MIDI",
    metronomeBeat: 0,
    countInTimer: null,
    transport: { textContent: "" },
    metronomeTick(force, at) { clicks.push(at); },
    setInterval(fn) { poll = fn; return 9; },
    clearInterval() {},
    setTimeout(fn) { fn(); },
    beginRecording() {},
    startTransport(...args) { state.started = args; },
  };
  loadFunctions(["musicalTimebase", "beginCountIn"], state);
  state.beginCountIn(false);
  for (const now of [0, 0.3, 0.55, 0.8, 1.05, 1.3]) {
    state.ctx.currentTime = now;
    poll();
  }
  assert.deepEqual(clicks, [0.06, 0.31, 0.56, 0.81, 1.06, 1.31]);
  assert.deepEqual(state.started, [false, true, 1.56]);
  log("PASS · 6/8 count-in plays six eighth-note pulses across one dotted-quarter grouped bar");
}

// AUDIO count-in waits for the AudioContext clock, including across suspension, before MediaRecorder starts.
{
  let poll = null, audioPoll = null, recordings = 0;
  const cleared = [];
  const state = {
    ctx: { currentTime: 0, state: "running" },
    audio() { return state.ctx; },
    bpm: 120,
    timeSignature: "4/4",
    recordArmed: true,
    recording: false,
    recordingStartAt: 0,
    recordMode: "AUDIO",
    metronomeBeat: 0,
    countInTimer: null,
    transport: { textContent: "" },
    metronomeTick() {},
    setInterval(fn, ms) { assert.equal(ms, 20); if (!poll) { poll = fn; return 7; } audioPoll = fn; return 8; },
    clearInterval(id) { cleared.push(id); },
    beginRecording() { recordings++; },
    startTransport(...args) { state.started = args; state.playing = true; },
  };
  loadFunctions(["musicalTimebase", "scheduleAudioRecordingStart", "beginCountIn"], state);
  state.beginCountIn(false);
  for (const now of [0, 0.45, 0.95, 1.45]) {
    state.ctx.currentTime = now;
    poll();
  }
  assert.deepEqual(state.started, [false, true, 2.06]);
  assert.equal(state.recording, false);
  state.ctx.state = "suspended";
  state.ctx.currentTime = 1.5;
  audioPoll();
  assert.equal(recordings, 0, "capture must not start while AudioContext is suspended");
  state.ctx.state = "running";
  state.ctx.currentTime = 2.0;
  audioPoll();
  assert.equal(recordings, 0, "capture must wait for the scheduled audio-clock boundary");
  state.ctx.currentTime = 2.06;
  audioPoll();
  assert.equal(state.recording, true);
  assert.equal(state.recordingStartAt, 2.06);
  assert.equal(recordings, 1);
  assert.ok(cleared.includes(7));
  assert.ok(cleared.includes(8));
  log("PASS · AUDIO count-in starts MediaRecorder only when the running AudioContext reaches its scheduled start");
}

// AudioContext suspension pauses the scheduler and preserves pending visual events; resume restarts once.
{
  let intervalId = 40, rafId = 70;
  const cleared = [], cancelled = [];
  let intervalStarts = 0, rafStarts = 0;
  const state = {
    playing: true,
    ctx: { state: "suspended" },
    scheduler: 9,
    playheadFrame: 12,
    playheadQueue: [{ step: 3, bank: "A", patternId: "PATTERN_01", at: 1.5 }],
    metronomeEnabled: false,
    clearInterval(id) { cleared.push(id); },
    cancelAnimationFrame(id) { cancelled.push(id); },
    setInterval(fn, ms) { assert.equal(ms, 20); intervalStarts++; return ++intervalId; },
    requestAnimationFrame() { rafStarts++; return ++rafId; },
    scheduleStep() {},
    updatePlayheadFromAudioClock() {},
  };
  loadFunctions(["ensureTransportScheduler", "handleAudioContextStateChange"], state);
  state.handleAudioContextStateChange();
  assert.deepEqual(cleared, [9]);
  assert.deepEqual(cancelled, [12]);
  assert.equal(state.scheduler, null);
  assert.equal(state.playheadFrame, 0);
  assert.equal(state.playheadQueue.length, 1, "pending playhead events survive suspension");
  state.ctx.state = "running";
  state.handleAudioContextStateChange();
  state.handleAudioContextStateChange();
  assert.equal(intervalStarts, 1, "resume starts only one scheduler interval");
  assert.equal(rafStarts, 1, "resume restarts one visual clock for pending events");
  assert.equal(state.scheduler, 41);
  log("PASS · AudioContext suspension pauses transport polling; resume restarts scheduler once and preserves playhead timeline");
}

// Stop reconciles the next step from AudioContext time, not the scheduler's future cursor.
{
  const state = {
    ctx: { currentTime: 0.2 },
    playheadQueue: [
      { step: 3, bank: "A", patternId: "PATTERN_01", at: 0.1 },
      { step: 4, bank: "A", patternId: "PATTERN_01", at: 0.3 },
    ],
    playheadStep: 2,
    activePatternId: "PATTERN_01",
    stepIndex: 6,
    loopStart: 0,
    loopEnd: 15,
    looping: true,
    songMode: false,
    songOrder: ["PATTERN_01"],
    songPosition: 0,
    transportSongPosition: 0,
    transportPatternId: "PATTERN_01",
    publishPianoState() {},
  };
  loadFunctions(["reconcileTransportPosition"], state);
  assert.equal(state.reconcileTransportPosition(), 4);
  assert.equal(state.stepIndex, 4, "the next step is after the latest event actually due");
  log("PASS · stop position is derived from AudioContext time rather than lookahead cursor");
}

// A permanently closed AudioContext is discarded so the next user gesture can build a fresh graph.
{
  const closed = { state: "closed" };
  const state = { ctx: closed };
  loadFunctions(["discardClosedAudioContext"], state);
  assert.equal(state.discardClosedAudioContext(), true);
  assert.equal(state.ctx, null);
  const running = { state: "running" };
  state.ctx = running;
  assert.equal(state.discardClosedAudioContext(), false);
  assert.equal(state.ctx, running);
  log("PASS · a closed AudioContext is discarded for user-gesture recreation; a running context is preserved");
}

// A closed AudioContext during active playback stops the transport and shows a retry message.
{
  let stopped = 0, notices = 0;
  const state = {
    playing: true,
    recordArmed: false,
    ctx: { state: "closed", currentTime: 1 },
    scheduler: 19,
    playheadFrame: 0,
    metronomeEnabled: false,
    clearInterval() {},
    cancelAnimationFrame() {},
    stopTransport() { stopped++; state.playing = false; },
    notify(message) { assert.ok(message.includes("AUDIO CONTEXT CERRADO") && message.includes("PLAY")); notices++; },
  };
  loadFunctions(["handleAudioContextStateChange"], state);
  state.handleAudioContextStateChange();
  assert.equal(stopped, 1);
  assert.equal(notices, 1);
  assert.equal(state.scheduler, null);
  log("PASS · closed AudioContext stops active playback and presents a retry action");
}

// A closed AudioContext cancels an armed count-in without leaving REC or its timer active.
{
  let notices = 0, cleared = 0, removed = 0;
  const state = {
    playing: false,
    recordArmed: true,
    countInTimer: 17,
    ctx: { state: "closed", currentTime: 1 },
    scheduler: 19,
    playheadFrame: 0,
    metronomeEnabled: false,
    recordButton: { classList: { remove() { removed++; } } },
    transport: { textContent: "" },
    clearInterval(id) { if (id === 17) cleared++; },
    cancelAnimationFrame() {},
    stopTransport() { throw new Error("must not stop a transport that never started"); },
    notify(message) { assert.ok(message.includes("AUDIO CONTEXT CERRADO") && message.includes("REC")); notices++; },
  };
  loadFunctions(["handleAudioContextStateChange"], state);
  state.handleAudioContextStateChange();
  assert.equal(notices, 1);
  assert.equal(cleared, 1);
  assert.equal(removed, 1);
  assert.equal(state.countInTimer, null);
  assert.equal(state.recordArmed, false);
  assert.equal(state.transport.textContent, "DETENIDO");
  assert.equal(state.scheduler, null);
  log("PASS · closed AudioContext cancels armed count-in and resets its REC indicator");
}

// A rejected AudioContext.resume() cannot leave the UI in a false playing state.
{
  let stopped = 0, notices = 0, warnings = 0;
  const state = {
    playing: true,
    console: { warn() { warnings++; } },
    stopTransport() { stopped++; state.playing = false; },
    notify(message) { assert.ok(message.includes("AUDIO BLOQUEADO")); notices++; },
  };
  loadFunctions(["handleAudioResumeFailure"], state);
  state.handleAudioResumeFailure(new Error("NotAllowedError"));
  assert.equal(stopped, 1);
  assert.equal(notices, 1);
  assert.equal(warnings, 1);
  state.playing = false;
  state.handleAudioResumeFailure(new Error("NotAllowedError"));
  assert.equal(stopped, 1, "resume failure while stopped must not call stop again");
  log("PASS · rejected AudioContext.resume() reports failure and does not leave transport falsely playing");
}

// stopTransport must reconcile the actual position and stop active voices before clearing the queue.
{
  const cleared = [];
  let released = 0;
  const state = {
    playing: true,
    ctx: { currentTime: 0.2 },
    parent: { postMessage() {} },
    location: { origin: "https://zx1.test" },
    playheadQueue: [
      { step: 3, bank: "A", patternId: "PATTERN_01", at: 0.1 },
      { step: 4, bank: "A", patternId: "PATTERN_01", at: 0.3 },
    ],
    playheadStep: 2,
    activePatternId: "PATTERN_01",
    stepIndex: 6,
    loopStart: 0,
    loopEnd: 15,
    looping: true,
    songMode: false,
    songOrder: ["PATTERN_01"],
    songPosition: 0,
    transportSongPosition: 0,
    transportPatternId: "PATTERN_01",
    transportGeneration: 1,
    transportEndTime: 0,
    countInTimer: null,
    transport: { textContent: "" },
    playButton: { textContent: "" },
    recordButton: { classList: { remove() {} } },
    metronomeEnabled: false,
    recording: false,
    recordArmed: false,
    audioRecorder: null,
    audioRecordStream: null,
    scheduler: 77,
    clearInterval(id) { cleared.push(id); },
    stopPlayheadClock() { state.playheadQueue.length = 0; },
    releaseAllNotes() { released++; },
    refreshSteps() {},
    publishRadioState() {},
  };
  loadFunctions(["reconcileTransportPosition", "stopTransport"], state);
  const result = state.stopTransport(false);
  assert.equal(result.stepIndex, 4);
  assert.equal(state.playing, false);
  assert.equal(state.scheduler, null);
  assert.deepEqual(cleared, [77]);
  assert.equal(released, 1);
  assert.equal(state.playButton.textContent, "CONTINUE");
  log("PASS · stopTransport reconciles the audible step and releases active voices before clearing playhead events");
}

// Stopping on a Song Mode loop boundary continues from the next pattern, not a scheduled future pattern.
{
  const state = {
    ctx: { currentTime: 1.9 },
    playheadQueue: [
      { step: 15, bank: "A", patternId: "PATTERN_01", at: 1.8 },
      { step: 0, bank: "A", patternId: "PATTERN_02", at: 2.0 },
    ],
    playheadStep: 14,
    activePatternId: "PATTERN_01",
    stepIndex: 2,
    loopStart: 0,
    loopEnd: 15,
    looping: true,
    songMode: true,
    songOrder: ["PATTERN_01", "PATTERN_02"],
    songPosition: 0,
    transportSongPosition: 1,
    transportPatternId: "PATTERN_02",
    publishPianoState() {},
  };
  loadFunctions(["reconcileTransportPosition"], state);
  state.reconcileTransportPosition();
  assert.equal(state.stepIndex, 0);
  assert.equal(state.activePatternId, "PATTERN_02");
  assert.equal(state.songPosition, 1);
  assert.equal(state.transportPatternId, "PATTERN_02");
  log("PASS · Song Mode stop at loop boundary resumes from the next audible pattern");
}

// A non-looping transport keeps its final step scheduled until its AudioContext end time.
{
  const result = schedulerHarness({ step: 15, next: 0 });
  const state = result.state;
  state.looping = false;
  let stops = 0;
  state.stopTransport = reset => { stops++; state.playing = false; if (reset) state.stepIndex = state.loopStart; };
  state.scheduleStep();
  assert.deepEqual(result.scheduled.map(item => item.step), [15]);
  assert.equal(state.playing, true);
  assert.equal(state.transportEndTime, 0.125);
  state.ctx.currentTime = 0.124;
  state.scheduleStep();
  assert.equal(stops, 0);
  state.ctx.currentTime = 0.125;
  state.scheduleStep();
  assert.equal(stops, 1);
  assert.equal(state.playing, false);
  assert.equal(state.stepIndex, state.loopStart);
  log("PASS · non-looping transport stops after the last scheduled step reaches audio time");
}

// PAD hits retain fractional sixteenth positions for 1/32 and triplet recording.
{
  const state = { quantizeEnabled: true, quantizeDivision: "1/4" };
  loadFunctions(["padQuantizeQuantum", "recordedPadPosition"], state);
  assert.equal(state.recordedPadPosition(5.4), 4);
  assert.equal(state.recordedPadPosition(6.1), 8);
  state.quantizeDivision = "1/8";
  assert.equal(state.recordedPadPosition(5.1), 6);
  state.quantizeDivision = "1/16";
  assert.equal(state.recordedPadPosition(5.6), 6);
  state.quantizeDivision = "1/32";
  assert.equal(state.padQuantizeQuantum(), 0.5);
  assert.equal(state.recordedPadPosition(5.6), 5.5);
  state.quantizeDivision = "1/16T";
  assert.ok(Math.abs(state.recordedPadPosition(1.34) - 4/3) < 1e-9);
  state.quantizeDivision = "1/32T";
  assert.equal(state.padQuantizeQuantum(), 1/3);
  assert.ok(Math.abs(state.recordedPadPosition(1.34) - 4/3) < 1e-9);
  state.quantizeEnabled = false;
  assert.equal(state.recordedPadPosition(5.375), 5.375);
  log("PASS · PAD MIDI quantization retains fractional 1/32 and triplet hit positions");
}

// Indexed PAD hit grids survive project save/load normalization and legacy event-list migration.
{
  const state = {};
  loadFunctions(["emptyPadHitGrid", "normalizePadHitGrid"], state);
  const indexed = state.emptyPadHitGrid();
  indexed[3] = [0.5, 1/3];
  assert.deepEqual(state.normalizePadHitGrid(indexed), indexed);
  assert.deepEqual(state.normalizePadHitGrid(JSON.parse(JSON.stringify(indexed))), indexed);
  const legacy = state.normalizePadHitGrid([{ step: 2, offset: 0.25 }, { step: 2, offset: 0.75 }]);
  assert.deepEqual(Array.from(legacy[2]), [0.25, 0.75]);
  assert.equal(legacy.length, 32);
  log("PASS · PAD subdivision grids normalize indexed and legacy event-list project data");
}

// PAD MIDI recording selects the pattern audible at AudioContext time, not a future lookahead pattern.
{
  const state = {
    audio() {},
    setActivePad() {},
    playPad() {},
    recording: true,
    playing: true,
    recordingStartAt: 0,
    recordMode: "MIDI",
    bpm: 120,
    timeSignature: "4/4",
    ctx: { currentTime: 0.13 },
    sequenceStartTime: 0,
    loopStart: 0,
    loopEnd: 15,
    quantizeEnabled: true,
    quantizeDivision: "1/8",
    activePatternId: "PATTERN_01",
    playheadQueue: [
      { step: 1, bank: "A", patternId: "PATTERN_02", at: 0.1 },
      { step: 2, bank: "A", patternId: "PATTERN_03", at: 0.2 },
    ],
    songMode: true,
    songOrder: ["PATTERN_01", "PATTERN_02", "PATTERN_03"],
    songPosition: 0,
    patternData: {
      PATTERN_01: { 2: Array(16).fill(false) },
      PATTERN_02: { 2: Array(16).fill(false) },
      PATTERN_03: { 2: Array(16).fill(false) },
    },
    publishPianoState() {},
    refreshSteps() {},
    publishRadioState() {},
  };
  state.padHitData = { PATTERN_01: { 2: [] }, PATTERN_02: { 2: [] }, PATTERN_03: { 2: [] } };
  loadFunctions(["musicalTimebase", "padQuantizeQuantum", "recordedPadPosition", "audiblePatternAtCurrentTime", "hitPad"], state);
  state.hitPad(2);
  assert.equal(state.patternData.PATTERN_02[2][2], true);
  assert.equal(state.patternData.PATTERN_01[2][2], false);
  assert.equal(state.patternData.PATTERN_03[2][2], false);
  assert.equal(state.activePatternId, "PATTERN_02");
  assert.equal(state.songPosition, 1);
  log("PASS · PAD MIDI hits are written to the currently audible Song Mode pattern, not a future queued pattern");
}

// A recorded PAD hit can be stored at a fractional step and replayed as a triplet event.
{
  const state = {
    audio() {}, setActivePad() {}, playPad() {},
    recording: true, playing: true, recordingStartAt: 0, recordMode: "MIDI",
    bpm: 120, timeSignature: "4/4", ctx: { currentTime: 0.1875 },
    sequenceStartTime: 0, loopStart: 0, loopEnd: 15,
    quantizeEnabled: true, quantizeDivision: "1/32",
    activePatternId: "PATTERN_01", playheadQueue: [], songMode: false,
    songOrder: ["PATTERN_01"], songPosition: 0,
    patternData: { PATTERN_01: { 1: Array(32).fill(false) } },
    padHitData: { PATTERN_01: { 1: Array.from({ length: 32 }, () => []) } },
    publishPianoState() {}, refreshSteps() {}, publishRadioState() {},
  };
  loadFunctions(["musicalTimebase", "padQuantizeQuantum", "recordedPadPosition", "audiblePatternAtCurrentTime", "hitPad"], state);
  state.hitPad(1);
  assert.equal(state.patternData.PATTERN_01[1][1], false);
  assert.deepEqual(state.padHitData.PATTERN_01[1][1], [0.5]);
  state.ctx.currentTime = 1/6;
  state.quantizeDivision = "1/16T";
  assert.ok(Math.abs(state.recordedPadPosition(4/3) - 4/3) < 1e-9);
  log("PASS · PAD recording stores fractional 1/32 hits as event offsets, not rounded boolean steps");
}

// RadioRoom Playlist import must retain existing PATTERN_IDs, not only BANK IDs.
{
  const start = engine.indexOf('runtime.register("creator.radio.apply-state"');
  assert.notEqual(start, -1);
  const end = engine.indexOf('\nruntime.on("command:failed"', start);
  assert.ok(end > start);
  const handler = engine.slice(start, end);
  assert.ok(handler.includes('songOrder=Array.isArray(d.songOrder)?d.songOrder.filter(x=>typeof x==="string"&&!!patternData[x]):songOrder'));
  const availablePatterns = new Set(["PATTERN_01", "PATTERN_02", "A"]);
  const requested = ["PATTERN_01", "PATTERN_02", "UNKNOWN"];
  const accepted = requested.filter(id => availablePatterns.has(id));
  assert.deepEqual(accepted, ["PATTERN_01", "PATTERN_02"]);
  log("RadioRoom Playlist import retains valid PATTERN_IDs and rejects unknown IDs");
}
// Concurrent UI and pad actions share one AudioContext resume operation.
{
  let resumeCalls = 0;
  const state = {
    ctx: { state: "suspended", resume() { resumeCalls++; return Promise.resolve().then(() => { state.ctx.state = "running"; }); } },
    audioResumePromise: null,
    startMeterTimer() {},
    handleAudioContextStateChange() {},
    handleAudioResumeFailure(error) { throw error; },
  };
  loadFunctions(["resumeAudioContext"], state);
  await Promise.all([state.resumeAudioContext(), state.resumeAudioContext(), state.resumeAudioContext()]);
  assert.equal(resumeCalls, 1);
  assert.equal(state.ctx.state, "running");
  log("PASS · concurrent play and pad actions deduplicate AudioContext resume");
}

// Audio diagnostics report PCM estimates separately from JavaScript heap measurements.
{
  const state = {
    samples: {
      "A:1": { duration: 2, length: 88200, numberOfChannels: 2, sampleRate: 44100 },
      "B:2": { duration: 1, length: 48000, numberOfChannels: 1, sampleRate: 48000 },
    },
    pianoData: {
      PATTERN_01: { 1: [{}, {}], 2: [{}] },
      PATTERN_02: { 1: [{}] },
    },
    ctx: { state: "running", sampleRate: 44100, latencyHint: "interactive", baseLatency: 0.01, outputLatency: 0.02 },
    activeVoiceNodes: new Set([{}, {}]),
    activeVoicePad: new Map([[{}, 1], [{}, 2]]),
    playbackCursors: [{}],
    patternData: { PATTERN_01: {}, PATTERN_02: {} },
    playing: true,
    scheduler: 1,
    playheadFrame: 2,
    transportMissedSteps: 0,
    transportRecoveredSteps: 0,
    audioLoggerEnabled: false,
    audioLoggerEvents: [],
    transportMaxLateness: 0.001,
    schedulerPollTicks: 40,
    schedulerMaxPollGapMs: 180,
    bpm: 120,
    recording: false,
    recordArmed: false,
    audioRecorder: null,
    audioRecordChunks: [],
    meterTimer: 3,
    metronomeTimer: null,
    tunerFrame: 0,
    tunerSource: null,
    fxState: { delay: false, reverb: true },
    performance: { memory: { usedJSHeapSize: 1000, totalJSHeapSize: 2000, jsHeapSizeLimit: 3000 } },
  };
  loadFunctions(["transportLookaheadSeconds", "audioDiagnosticsSnapshot"], state);
  const report = state.audioDiagnosticsSnapshot();
  assert.equal(report.samples.count, 2);
  assert.equal(report.samples.totalDurationSeconds, 3);
  assert.equal(report.samples.estimatedPcmBytes, 897600);
  assert.equal(report.voices.activeTrackedNodes, 2);
  assert.equal(report.patterns.count, 2);
  assert.equal(report.patterns.midiNotes, 4);
  assert.equal(report.audioContext.latencyHint, "interactive");
  assert.equal(report.audioContext.baseLatency, 0.01);
  assert.equal(report.jsHeap.usedJSHeapSize, 1000);
  assert.equal(report.knownPersistentGraphNodes, 24);
  log("PASS · diagnostics separates sample PCM estimates, tracked voices, scheduler state and browser heap");
}

// Diagnostics must report unavailable heap metrics honestly when performance.memory is absent.
{
  const state = {
    samples: {}, pianoData: {}, ctx: null,
    activeVoiceNodes: new Set(), activeVoicePad: new Map(), playbackCursors: [],
    patternData: {}, playing: false, scheduler: null, playheadFrame: 0,
    transportMissedSteps: 0, transportRecoveredSteps: 0, audioLoggerEnabled: false, audioLoggerEvents: [], transportMaxLateness: 0, schedulerPollTicks: 0, schedulerMaxPollGapMs: 0, recording: false,
    recordArmed: false, audioRecorder: null, audioRecordChunks: [],
    meterTimer: null, metronomeTimer: null, tunerFrame: 0, tunerSource: null,
    fxState: {}, performance: {},
  };
  loadFunctions(["audioDiagnosticsSnapshot"], state);
  const report = state.audioDiagnosticsSnapshot();
  assert.equal(report.jsHeapSupported, false);
  assert.equal(report.jsHeap, null);
  assert.equal(report.audioContext.state, "not-created");
  log("PASS · diagnostics reports unsupported browser heap metrics as unavailable, not zero");
}

// Source-level guards protect the hot paths against reintroducing known per-tick allocations.
{
  assert.ok(!extractFunction(engine, "scheduleStep").includes(".filter("));
  const playheadSource = extractFunction(engine, "updatePlayheadFromAudioClock");
  assert.ok(playheadSource.includes('if(playing&&ctx.state==="running")playheadFrame=requestAnimationFrame'));
  assert.ok(!playheadSource.includes("if(playing)playheadFrame=requestAnimationFrame"));
  const queuePlayheadSource = extractFunction(engine, "queuePlayhead");
  assert.ok(queuePlayheadSource.includes("if(playheadQueue.length>64){const discarded=playheadQueue.length-64;playheadQueue.splice(0,discarded)"));
  assert.ok(queuePlayheadSource.includes("playheadQueue.splice(index,0,event)"));
  const tunerLoopSource = extractFunction(engine, "tunerLoop");
  assert.ok(tunerLoopSource.includes("if(!tunerData||tunerData.length!==tunerAnalyser.fftSize)tunerData=new Float32Array"));
  assert.ok(tunerLoopSource.includes("getFloatTimeDomainData(tunerData)"));
  const audioSource = extractFunction(engine, "audio");
  assert.ok(audioSource.includes("latencyHint:\"interactive\""));
  assert.ok(audioSource.includes("resumeAudioContext()"));
  const meterSource = extractFunction(engine, "startMeterTimer");
  assert.ok(meterSource.includes("if(!meterData||meterData.length!==analyser.fftSize)meterData=new Uint8Array"));
  assert.ok(meterSource.includes("getByteTimeDomainData(meterData)"));
  assert.ok(engine.includes("const cursorIndex=playbackCursors.indexOf(cursor);if(cursorIndex!==-1)playbackCursors.splice(cursorIndex,1)"));
  log("PASS · interactive AudioContext latency preference and scheduler, tuner, meter and sample-cursor guards");
}

console.log("ZX1 AUDIO RUNTIME REGRESSION BASELINE COMPLETE · simulated clock only · no real device audio test");
