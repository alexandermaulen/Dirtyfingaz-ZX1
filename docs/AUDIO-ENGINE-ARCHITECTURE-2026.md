# DIRTYFINGAZ ZX1 · AUDIO ENGINE ARCHITECTURE 2026

> Architecture decision record and implementation roadmap. This defines the target architecture; it does not claim that unimplemented components or device-level performance tests already exist.

- Date: 2026-12-03
- Scope: Creator sampler/sequencer, DJ Mix, shared transport concepts, audio diagnostics and browser performance.
- Compatibility target: modern Chromium and Safari/iOS first; graceful capability detection elsewhere.
- Principle: preserve the approved CRT/hardware UI. Audio architecture changes must not require a visual redesign.

## 1. Executive decision

Build a hybrid Web Audio engine, not a wholesale replacement with a framework:

1. Native Web Audio graph for sample playback, mixing, gain, filtering, envelopes and standard effects.
2. One authoritative musical transport mapped to AudioContext.currentTime.
3. A bounded lookahead scheduler that schedules events ahead of their exact audio times.
4. A Worker-assisted scheduler wake-up only where testing proves it improves resilience; the Worker never becomes the musical clock and never invents audio timestamps.
5. AudioWorklet for custom continuous DSP, scratch/resampling, metering or timing-sensitive processing when a measurable need justifies it.
6. UI animation reads the audio timeline; it never drives sound.
7. One audio runtime per active engine/session, with explicit lifecycle, ownership and disposal. The long-term target is a shared host audio service for Creator and DJ surfaces; migration must be incremental and preserve current behavior.

Do not move all sample playback into AudioWorklet by default. AudioBufferSourceNode already supports scheduled starts on the audio timeline. A custom worklet playback engine would require a robust PCM transfer/ring-buffer architecture and a measurable benefit to justify its complexity.

## 2. Repository baseline: verified from current source

### Creator engine (creator-engine.html)

- Creates an AudioContext with latencyHint: interactive.
- Schedules pattern events using AudioContext.currentTime and AudioBufferSourceNode.start(when).
- The transport scheduler currently wakes via setInterval(scheduleStep, 20) on the main/control thread.
- Lookahead is adaptive, currently approximately 250–750 ms, and expands using observed scheduler poll gaps.
- The scheduler tracks poll gaps, missed/recovered steps, lateness, active voices and high-water marks.
- Recovery reanchors the next event to the future while retaining the pending step; it cannot render audio in the past.
- The playhead queue is rendered against ctx.currentTime with requestAnimationFrame; it is not intended to be the audio clock.
- Voice creation allocates GainNode, BiquadFilterNode and optional StereoPannerNode per trigger. Cleanup and active voice tracking exist.
- Master effects include waveshaping with 2x oversampling, dynamics compression, delay feedback, convolution reverb, resonator and multiband isolator paths.
- AudioContext suspend/resume and closed-state handling are present.

### DJ Mix (index.html + dj-mix.js + dj-mix.html)

- DJ Mix has a separate host-side Web Audio graph and two HTMLAudioElement deck sources.
- The hardware view communicates with the host via a same-origin message bridge; it must not create a duplicate AudioContext.
- Scratch currently adjusts media-element currentTime. This is seek/scrub behavior, not continuous vinyl-rate/pitch scratch.
- The Creator engine and DJ host are separate audio runtimes today. Do not claim they already share one AudioContext or one global transport.

### Baseline risks to address

- Main-thread timer wake-ups can be delayed by layout, scripting, garbage collection, background throttling and mobile browser scheduling.
- The current transport is step-index based with a fixed 16-step grid and 60 / BPM / 4 timing. Time-signature denominator, triplets, swing, tempo maps and bar-relative phase need an explicit musical-time model before extending.
- Per-hit node creation and DSP-heavy master effects need profiling under realistic polyphony and long sessions.
- Multiple independent audio runtimes can compete for CPU and create lifecycle ambiguity when views are hidden or switched.
- Existing diagnostics are useful but need repeatable stress tests and measurable thresholds.

## 3. Reference comparison and adopted lessons

| Reference | Proven design lesson | ZX1 adoption |
|---|---|---|
| W3C Web Audio / AudioWorklet | Dedicated rendering thread, render quanta and strict real-time constraints | Keep real-time DSP out of UI work; use worklets only for suitable DSP |
| Tone.js Transport | One musical timeline, scheduled callbacks receive exact audio time, lookahead balances resilience and responsiveness | Transport API and bounded scheduling horizon |
| Ableton Live | Audio buffer workload must finish before the buffer deadline; CPU meter relates processing time to available buffer time | Engine load telemetry, deadline headroom and drop-out stress tests |
| JUCE/native DSP practice | Explicit buffer ownership, deterministic processing, avoid blocking work on real-time audio threads | No allocation-heavy, blocking or unbounded work in AudioWorklet process() |
| Chromium AudioWorklet patterns | Fixed render blocks and ring buffers for block-size adaptation; ring buffers do not grant extra CPU time | Preallocated buffers and bounded queues only where needed |

These are reference patterns, not claims that a browser can reproduce a native DAW's hardware-driver guarantees.

## 4. Target architecture

### 4.1 Layers

**A. UI / Presentation**
- CRT screens, pads, knobs, waveform, meters and playhead.
- Sends commands and receives immutable state snapshots.
- Draws from audio timestamps; may skip visual frames without affecting sound.
- Never creates audio nodes or schedules musical events directly.

**B. Command and Session API**
- Typed commands: transport.start, transport.pause, transport.stop, transport.seek, tempo.set, meter.set, pattern.select, pattern.update, voice.trigger, mixer.set, fx.set.
- Commands are validated, sequenced and applied at a defined audio time or musical boundary.
- Versioned messages across iframe boundaries; reject unknown protocol versions and stale generations.

**C. Musical Transport**
- Integer musical position, recommended PPQ = 960 ticks per quarter note.
- Tempo map and meter map are explicit.
- ticksPerBeat = PPQ * 4 / denominator.
- ticksPerBar = numerator * ticksPerBeat.
- Step duration derives from the selected grid division, not from a hard-coded assumption that every pattern has sixteen sixteenth notes.
- Support straight notes, eighth/sixteenth notes, triplets, swing, accents, count-in, loop boundaries, song/pattern chaining and tempo changes.
- Convert tick positions to absolute AudioContext.currentTime only at the scheduling boundary.
- Preserve fractional timing; do not round each interval to milliseconds.

**D. Scheduler**
- A bounded priority queue ordered by absolute audio time and stable event sequence.
- Fill only events inside [now + safetyMargin, now + lookAhead].
- Schedule AudioBufferSourceNode start/stop and AudioParam automation against exact audio timestamps.
- Adaptive lookahead uses measured wake-up jitter and device latency, with strict minimum/maximum bounds.
- No duplicate event scheduling: every event has a stable ID and transport generation.
- On late wake-up, never schedule in the past; apply an explicit policy (re-anchor at next valid boundary, report late event, never silently skip a musical step).
- Pause/stop increments a generation and invalidates future queued events; already scheduled voices receive a defined release/stop policy.
- Worker wake-up is optional and benchmark-driven. AudioContext.currentTime remains authoritative.

**E. Voice / Sample Engine**
- Predecoded AudioBuffers for short samples; streaming HTML media only for long-form DJ tracks where seeking/streaming behavior is required.
- Voice allocator with per-pad choke groups, polyphony limits, priority/steal policy and deterministic cleanup.
- Reuse stable routing nodes; allocate per-voice envelope/source nodes only when required and disconnect them on completion.
- Avoid copying sample PCM during playback. Decode, waveform analysis, slicing, persistence and file I/O stay off the real-time path.
- Preload and validate sample metadata before a pattern is armed.

**F. DSP / Mixer**
- Explicit graph: voice → pad processing → groups → inserts/sends → master → output.
- Gain staging and headroom are defined; prevent accidental parallel dry/wet summing or feedback runaway.
- Native nodes for standard filters, gain, panning, delay and compressor where sufficient.
- AudioWorklet for custom DSP requiring sample/block-level control, including future vinyl scratch/resampling and custom meters.
- Convolver/reverb and oversampling are quality modes with CPU budgets; bypassed effects should not perform unnecessary custom work.
- All parameter changes use AudioParam automation rather than abrupt .value changes during playback.

**G. Diagnostics / Performance**
- Report baseLatency, outputLatency when available, sampleRate, context state, scheduler jitter, lookahead, late events, voice count/high-water mark, active effects and underruns.
- Measure audio processing headroom, not only total page CPU.
- Log bounded diagnostic rings; never write logs synchronously from a render callback.
- Expose a reproducible stress test: maximum active voices, dense pattern, effects enabled, long run, tab switching and background/foreground transitions.

### 4.2 Three clocks — strict ownership

1. **Audio clock:** AudioContext.currentTime; only authority for sound.
2. **Musical clock:** integer ticks derived from tempo/meter and mapped onto audio time.
3. **Visual clock:** requestAnimationFrame; reads audio/musical state and renders.

Date.now(), performance.now(), setInterval() and requestAnimationFrame() may measure or wake code, but must never define the time at which a note sounds.

## 5. Latency and resilience policy

- Request latencyHint: interactive for live pads and DJ controls, then inspect actual baseLatency; a requested hint is not a guarantee.
- Read outputLatency when supported, but treat it as an estimate and feature-detect it.
- Lookahead is a resilience buffer, not output latency. It must be tuned from measured scheduler jitter and device behavior.
- Use a safety margin so events are submitted before their intended audio time.
- A visual playhead can be smoothed/interpolated; the audio event must not be delayed to match the screen.
- Mobile background suspension is a platform lifecycle event, not a scheduler bug that can always be defeated. Detect it, preserve position, and resume with an explicit re-anchor policy.

## 6. Performance constraints

- AudioWorklet process() must be deterministic, bounded and allocation-free in steady state.
- No DOM, fetch, IndexedDB, console logging, locks, awaits, unbounded loops or large object creation inside the render callback.
- Preallocate typed arrays and ring buffers. If SharedArrayBuffer is used, first verify cross-origin isolation headers and browser support; otherwise provide a transferable-message fallback.
- Keep event queues and diagnostic buffers bounded.
- Avoid unnecessary AudioNode graph churn and disconnect nodes on lifecycle completion.
- Do not increase sample rate or oversampling globally as a shortcut; test quality/CPU tradeoffs.
- Prefer a stable audio graph over frequent reconstruction.

## 7. Migration plan — preserve behavior and isolate risk

**Phase 0 — Baseline and regression tests**
- Freeze known-good behavior and document current musical semantics.
- Build deterministic timing tests for BPM, meter, divisions, triplets, swing, loop, pause/resume and tempo changes.
- Add stress tests and capture baseline scheduler jitter/late-event counts.

**Phase 1 — Musical clock extraction**
- Introduce pure, testable tick/time conversion functions and meter/grid definitions.
- Keep existing audio scheduling path while routing its calculations through the new model.
- Compare old/new event timestamps offline; require no unexplained drift.

**Phase 2 — Scheduler hardening**
- Replace implicit step mutation with a bounded event queue, stable IDs and transport generations.
- Keep AudioContext.currentTime scheduling.
- Benchmark main-thread lookahead against Worker-assisted wake-up on desktop and mobile Safari before selecting a default.

**Phase 3 — Voice and DSP efficiency**
- Profile allocations and active node count; optimize only measured hotspots.
- Add explicit polyphony/choke/voice-steal policies.
- Separate quality modes for heavy DSP.

**Phase 4 — AudioWorklet DSP**
- Add worklet modules for custom processors only when they improve measurable latency, CPU or behavior.
- Start with a non-destructive meter/processor prototype, then scratch/resampling.
- Keep a native-node fallback for browsers without required capability.

**Phase 5 — Shared runtime and DJ integration**
- Define one versioned host AudioRuntime API.
- Move UI surfaces to commands/state subscriptions.
- Migrate Creator and DJ in small increments; do not merge their current engines until ownership, routing, recording and lifecycle contracts are proven.
- Implement true rate/pitch scratch, beat sync and quantized loop as dedicated engine features, not visual approximations.

**Phase 6 — Validation and release**
- Automated deterministic tests + browser integration tests.
- Desktop Chromium, Android Chromium and Safari/iOS physical-device tests.
- Long-run, background/foreground, orientation, high-polyphony and P2P tests.
- Publish only with CI green and a documented rollback point.

## 8. Acceptance criteria (targets, not current results)

- No missing, duplicated or reordered scheduled events in deterministic transport tests.
- Event timestamp error is bounded by the scheduler's declared safety policy; no scheduling into the past.
- No drift accumulation over long runs; phase is recomputed from absolute musical/audio time, not accumulated frame deltas.
- Pause/resume and tempo changes preserve the documented musical position.
- No unbounded growth in voices, nodes, event queues, diagnostic buffers or memory during a 30-minute stress run.
- No audible dropouts in the defined test matrix; report device/browser/sample-rate and effect/polyphony settings.
- Visual playhead may drop frames but must resynchronize to the audio clock.
- Measure and report p50/p95/p99 scheduler wake-up gap, late-event count, max lateness, base/output latency estimates, active voices and memory trend.
- Do not claim universal zero latency or perfect stability; report measured conditions and limitations.

## 9. Non-negotiable engineering rules

1. Sound is scheduled against audio time, never visual frame time.
2. Musical time is integer/rational and independent of screen refresh.
3. No hidden duplicate transport or competing master clocks.
4. No unbounded work on the audio rendering thread.
5. No major rewrite without deterministic parity tests and rollback.
6. No UI redesign as a side effect of engine refactoring.
7. Distinguish implemented, automated-tested, physically-tested and deployed.
8. Every phase updates the master inventory and survey with evidence.
