import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../creator-engine.html", import.meta.url), "utf8");

function extractFunction(name) {
  const marker = "function " + name + "(";
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, "Missing production function: " + name);
  let open = source.indexOf("{", start + marker.length);
  assert.notEqual(open, -1, "Missing function body: " + name);
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = open; i < source.length; i++) {
    const ch = source[i], next = source[i + 1];
    if (lineComment) { if (ch === "\n") lineComment = false; continue; }
    if (blockComment) { if (ch === "*" && next === "/") { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === "\\") { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && next === "/") { lineComment = true; i++; continue; }
    if (ch === "/" && next === "*") { blockComment = true; i++; continue; }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("Unterminated function: " + name);
}

function classList() {
  const values = new Set();
  return {
    add(...names) { names.forEach(name => values.add(name)); },
    remove(...names) { names.forEach(name => values.delete(name)); },
    contains(name) { return values.has(name); }
  };
}
function makeButton() { return { classList: classList() }; }

const frames = [], messages = [], diagnostics = [], vibrations = [], styles = {};
const buttons = Array.from({ length: 16 }, makeButton);
const state = {
  playing: true,
  ctx: { currentTime: 0, state: "running" },
  bpm: 120,
  timeSignature: "4/4",
  activePatternId: "PATTERN_01",
  transportPatternId: "PATTERN_01",
  activePad: 1,
  songMode: false,
  songOrder: [],
  songPosition: 0,
  playheadQueue: [],
  playheadFrame: 0,
  playheadCurrentEvent: null,
  playheadStep: -1,
  activeStepButton: null,
  transportVisualDiscardedSteps: 0,
  stepGrid: { children: buttons, style: { setProperty(key, value) { styles[key] = value; } } },
  parent: { postMessage(message) { messages.push(message); } },
  location: { origin: "https://zx1.test" },
  navigator: { vibrate(ms) { vibrations.push(ms); } },
  requestAnimationFrame(callback) { frames.push(callback); return frames.length; },
  cancelAnimationFrame() {},
  publishPianoState() {},
  recordAudioDiagnostic(type, details) { diagnostics.push({ type, details }); }
};
for (const name of ["musicalTimebase", "updatePlayheadFromAudioClock", "queuePlayhead", "stopPlayheadClock"]) {
  vm.runInNewContext(extractFunction(name) + ";globalThis.__loaded=" + name, state);
  state[name] = state.__loaded;
  delete state.__loaded;
}

// A delayed paint consumes only the latest step that is actually due.
for (let step = 0; step < 4; step++) state.queuePlayhead(step, "A", "PATTERN_01", step * 0.125, 0.125);
state.ctx.currentTime = 0.26;
state.updatePlayheadFromAudioClock();
assert.equal(state.playheadStep, 2);
assert.equal(state.transportVisualDiscardedSteps, 2);
assert.equal(buttons[0].classList.contains("step-hit"), false);
assert.equal(buttons[1].classList.contains("step-hit"), false);
assert.equal(buttons[2].classList.contains("step-hit"), true);
assert.equal(buttons[3].classList.contains("step-hit"), false);
assert.deepEqual(vibrations, [8]);
assert.ok(diagnostics.some(item => item.type === "playhead-visual-skip" && item.details.discarded === 2));
console.log("PASS · delayed UI skips stale visual steps and flashes only the current AudioContext step");

// Interpolation follows currentTime, not requestAnimationFrame timestamps or wall-clock timers.
state.ctx.currentTime = 0.3125;
state.updatePlayheadFromAudioClock();
assert.ok(Math.abs(parseFloat(styles["--zx1-playhead-x"]) - 15.625) < 0.01);
assert.ok(Math.abs(parseFloat(styles["--zx1-playhead-progress"]) - 15.625) < 0.01);
assert.equal(buttons[3].classList.contains("step-hit"), false);
console.log("PASS · playhead line and bar interpolate from AudioContext.currentTime");

// The next step is not illuminated before its scheduled audio time.
state.ctx.currentTime = 0.374;
state.updatePlayheadFromAudioClock();
assert.equal(state.playheadStep, 2);
assert.equal(buttons[3].classList.contains("step-hit"), false);
state.ctx.currentTime = 0.376;
state.updatePlayheadFromAudioClock();
assert.equal(state.playheadStep, 3);
assert.equal(buttons[3].classList.contains("step-hit"), true);
assert.deepEqual(vibrations, [8, 8]);
console.log("PASS · future steps are never shown before their scheduled time; step flash and haptic fire on entry");

state.stopPlayheadClock();
assert.equal(state.playheadQueue.length, 0);
assert.equal(state.playheadCurrentEvent, null);
assert.equal(styles["--zx1-playhead-x"], "0%");
assert.equal(state.activeStepButton, null);
console.log("PASS · stopping transport clears queued/current playhead state and visual position");

assert.ok(source.includes(".step-grid::before") && source.includes(".step-grid::after"));
assert.ok(source.includes("@keyframes zx1-step-hit"));
assert.ok(source.includes("visualDiscardedSteps:transportVisualDiscardedSteps"));
console.log("PASS · playhead progress bar, vertical line, step flash and diagnostics are wired");
console.log("ZX1 PLAYHEAD TESTS COMPLETE · simulated AudioContext clock · no physical iPhone test");
