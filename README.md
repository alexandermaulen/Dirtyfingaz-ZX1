- Arquitectura de audio 2026: docs/AUDIO-ENGINE-ARCHITECTURE-2026.md (decisiones, auditoría, comparativa y fases de migración).
# DIRTYFINGAZ ZX1

Mobile-first sampler workstation for Safari on iPhone. This branch ports the actual DIRTYFINGAZ ZP Creator hardware GUI and its Creator audio engine into ZX1.

## Creator interface
- ZP Creator hardware shell, LCD display, control layout, button styling, interaction states and mobile scaling.
- Nine touch pads in a 3 × 3 matrix, with stable IDs `PAD_01` through `PAD_09`.
- Hardware controls, rotary encoders, sample display, waveform view, trim markers, transport, pattern controls and project menu.
- Original Creator GUI-to-engine message bridge retained.

## Audio engine and actions
- Independent ZX1 copy of the Creator engine, isolated from ZP project storage.
- Nine sample slots; tap a pad to trigger its sample.
- Sample browsing/import, preview, waveform display and IN/OUT trimming.
- Pattern sequencer and pattern editing controls, with sample banks A–E. BANK_ID is independent from PATTERN_ID; MIDI data and steps belong to patterns, while samples belong to PADs.
- Pattern IDs (`PATTERN_01`, etc.) are stored independently from sample banks A–E. The pattern manager supports create, select, loop, duplicate, MIDI copy/paste and delete; clone remains disabled until its semantics are defined.
- Creator starts with a fresh empty project. Existing saved projects are opened explicitly from Project Manager.
- UTILITY opens a searchable utility center with independently collapsible groups, multiple groups open at once, and a persistent reorderable layout. Includes PAD controls, metronome, BPM/tap, key/scale, tuner, quantization, audio status, master meter, Panic, shortcuts, BPM detection and scale/chord guide.
- Transport: PLAY/CONTINUE, dedicated STOP actions, REC arming with MIDI/AUDIO modes, count-in and overdub, loop boundaries and loop recording, BPM tap and presets. Audio REC captures microphone input into the active PAD sample slot.
- PAD Settings: per-PAD pitch, volume, pan, delay/reverb sends, choke group and MASTER/GROUP_A/GROUP_B routing; independent ADSR knobs and touch curve with zoom, grid, SHIFT precision, preview and restore.
- Sample Edit: destructive reverse/normalize/fades, per-PAD pitch and playback-rate controls, destructive/nondestructive modes, IN/OUT trim and manual waveform chop. Manual slices are saved to available PADs in the same bank without overwriting the source.
- Typed clipboard: BTN_COPY copies PAD, sample range, ADSR, FX, MIDI pattern/note, sequencer step or individual value. Long press opens PASTE. DEL is selection-aware and never deletes an entire PAD or pattern.
- HOME requests the integrated host main view without ejecting standalone Creator. EXIT closes the current context without leaving Creator.
- Transport, recording controls, BPM adjustment, pad settings, effects controls and project manager are retained from the source Creator.
- Local project/sample storage uses ZX1-specific IndexedDB and localStorage keys.
- Project import/export and local persistence are handled by the copied Creator engine.

## Files
- `index.html`: Creator interface adapted and branded as ZX1.
- `creator-engine.html`: isolated Creator audio engine.
- `zp-storage.js`, `zp-core.js`, `zp-ui-system.css`, `vendor/lame.min.js`: engine dependencies.
- `zp-agent.js`, `zp-agent.css`, `zp-agent-registry.json`: contextual agent UI and registry.
- `zp-layout.js`, `zp-layout.css`: Creator layout controls and panel docking.

The previous standalone sampler files `app.js` and `style.css` are removed because the Creator now owns the interface and engine integration.

## Validation
- Static integration and JavaScript syntax checks are performed before commit.
- Physical Safari/iPhone validation remains a separate device test.
- Production deployment is restricted to the Cloudflare Worker `dirtyfingaz-zx1`; GitHub Pages remains manual-only.

## Development flow
Canonical flow for CM-ZX1: `main` is the only development line; do not create new branches. Keep `auxiliary` as an exact mirror of the verified `main` SHA after each accepted change. Leave `test` untouched. The pre-existing `mejoras/auditoria` branch is historical (its PR #3 was merged); do not use or delete it without a separate decision. Notion is the canonical decision/status record; `CM-ZX1-SURVEY.md` is the versioned implementation snapshot. Every change must update both, pass validation, and record the exact commit, CI result, Worker deployment result, and device-QA status.

## Master survey and implementation traceability
- `CM-ZX1-SURVEY.md` is the versioned snapshot of the complete CM-ZX1 master survey, inventory, implementation checklist and feedback log.
- The canonical editable decision record remains [Notion · CM-ZX1](https://app.notion.com/p/41348df94c488065b575ed6c0fafb024?pvs=204).
- `zp-agent-registry.json` records the GUI/engine contract and the survey traceability policy. A checked survey item means the decision is approved, not that its code is complete.
- CM-ZX1-04 identification convention is confirmed and implemented: short functional labels, unique internal IDs, PAD_01–PAD_09, and no persistent technical IDs rendered beneath controls.
- Remaining unresolved decisions: detailed RESONATOR function in CM-ZX1-45 and CM-ZX1-58 BTN_LIMITER.

## Utility Center update
- Eight survey-defined groups: Quick Edit, Metronome & Tempo, Quantization, Audio, Performance, Key & Tuning, Master & Safety, Analysis & Control.
- Independent multi-open groups, saved order, per-tool favorites, favorites-only filtering and highlighted search.
- Metronome controls: level, accent, REC count-in and time signature. Quantization includes OFF, straight divisions and triplets.
- Browser-exposed performance information is reported honestly; Safari does not expose CPU load or general memory usage through a standard web API. The master meter remains peak-only until true LUFS metering is implemented.

## Validation
- `scripts/validate-zx1.mjs` parses inline JavaScript, validates the JSON registry, checks the complete survey snapshot and verifies registered Utility commands.
- The manual-only GitHub Pages workflow runs this validator before uploading the site artifact.


## Control identity · CM-ZX1-04
- Every interactive control receives a unique internal `data-control-id` and a `data-control-module` classification.
- The nine pads are `PAD_01` through `PAD_09`, with concise accessible labels.
- Internal identifiers are metadata only; they are not rendered permanently below controls.
- Dynamically inserted controls are registered by the identity observer. The exhaustive human-reviewed control inventory remains an ongoing task.


## Master inventory and module navigation
- `ZX1-MASTER-INVENTORY.md`: searchable master map of views, engines, navigation, storage, controls, validation files and pending DJ Mix integration.
- DJ Mix is a separate responsive hardware view in `dj-mix.html`. Its same-origin `postMessage` bridge controls the existing host audio engine in `dj-mix.js`: deck selection, file loading, PLAY/PAUSE, CUE, platter scrubbing, crossfader and per-deck GAIN/FILTER/FX. The hardware view does not create a second AudioContext. Advanced vinyl scratch, SYNC, LOOP and multi-band EQ remain separate pending work; physical Safari/iPhone QA is not implied.
- Keep `creator-zx1.html` (Sampler) and `dj-mix.html` (DJ Mix) separate until the audio integration contract is designed and tested.


## DJ MIX · rutas y responsabilidades
- `index.html` + `dj-mix.css` + `dj-mix.js`: módulo DJ MIX HOST existente, con dos decks, carga de audio, PLAY/PAUSE, CUE, crossfader local y modo AMIGO/P2P. Código presente; QA de dispositivo y conexión debe verificarse.
- `dj-mix.html`: nueva DJ MIX HARDWARE VIEW basada en la referencia CRT, con plato visual, menú curvo, tres perillas y fader responsive. Todavía no está conectada al audio del host.
- `creator-zx1.html`: Creator/Sampler, con acceso independiente a `dj-mix.html`.
- `ZX1-MASTER-INVENTORY.md`: mapa maestro con IDs `ZX1-VIEW-01`, `ZX1-VIEW-02`, `ZX1-DJMIX-HOST-01` y `ZX1-ENGINE-01`.
- Próxima fase DJ: conectar la nueva vista hardware a los decks y al crossfader existentes, sin duplicar el motor ni alterar Creator.

## Audio engine architecture 2026

- Architecture decision and migration roadmap: docs/AUDIO-ENGINE-ARCHITECTURE-2026.md.
- Deterministic musical-time core: zx1-musical-clock.js (PPQ 960).
- The Creator sequencer currently uses the shared clock for its sixteenth-note step duration. Meter-aware pattern length and the new scheduler are subsequent migration phases.
