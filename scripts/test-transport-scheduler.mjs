import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const engine = fs.readFileSync("creator-engine.html", "utf8");
const start = engine.indexOf("function stepDurationSeconds(");
const end = engine.indexOf("function startTransport(", start);
assert.ok(start >= 0 && end > start, "Transport scheduler block must exist");
const schedulerSource = engine.slice(start, end);

function makeTransport({tempo=120, order=["PATTERN_01"], looping=true}={}) {
  const patternData = Object.fromEntries(order.map(id => [id, Object.fromEntries(
    Array.from({length:9}, (_,i) => [i+1, Array(16).fill(i===0)])
  )]));
  const events = [];
  const context = {
    bpm:tempo, ctx:{currentTime:0}, playing:true, stepIndex:0, loopStart:0, loopEnd:15,
    looping, recording:false, loopRecordEnabled:false, songMode:order.length>1,
    songOrder:order.slice(), songPosition:0, activePatternId:order[0], activeBank:"A",
    metronomeEnabled:true, timeSignature:"4/4", metronomeBeat:0, metronomeEvents:[],
    metronomeTick(force, at){this.metronomeEvents.push(at);this.metronomeBeat=(this.metronomeBeat+1)%4;},
    nextStepTime:.06, transportGeneration:1, playheadQueue:[], playheadStep:-1,
    patternData, pianoData:{}, events,
    stepDurationSeconds:undefined,
    playPad(pad, at, options={}) { events.push({pad,at,patternId:context.activePatternId,bank:options.bank||"A"}); },
    stopRecordingOnly(){this.recording=false;},
    stopTransport(){this.playing=false;},
    publishPianoState(){}, updateScreen(){}, refreshSteps(){}, requestAnimationFrame(){return 1;}
  };
  vm.createContext(context);
  vm.runInContext(schedulerSource, context);
  return context;
}
function tickTo(state, endTime, interval=.01) {
  while(state.ctx.currentTime < endTime) {
    state.scheduleStep();
    state.ctx.currentTime = Math.min(endTime, state.ctx.currentTime + interval);
  }
  state.scheduleStep();
}

const ordered=["PATTERN_01","PATTERN_02","PATTERN_03","PATTERN_04"];
const song=makeTransport({tempo:120,order:ordered});
tickTo(song,8.5);
const scheduled=song.playheadQueue;
assert.ok(scheduled.length>=64, "Four 16-step patterns must be scheduled without gaps");
for(let i=0;i<64;i++){
  const expectedPattern=ordered[Math.floor(i/16)];
  const expectedStep=i%16;
  assert.equal(scheduled[i].patternId,expectedPattern,"Song order mismatch at scheduled event "+i);
  assert.equal(scheduled[i].step,expectedStep,"Step index mismatch at scheduled event "+i);
}
for(let i=1;i<64;i++){
  assert.ok(Math.abs((scheduled[i].at-scheduled[i-1].at)-.125)<1e-8,
    "120 BPM sixteenth-note interval drifted at event "+i);
}
assert.equal(song.activePatternId,"PATTERN_01","Four-pattern song must wrap to its first pattern");
assert.equal(song.songPosition,0,"Song position must wrap to zero after four patterns");
assert.ok(song.metronomeEvents.length>=8,"Metronome must schedule from the shared transport timeline");
for(let i=1;i<8;i++) assert.ok(Math.abs((song.metronomeEvents[i]-song.metronomeEvents[i-1])-.5)<1e-8,"4/4 metronome ticks must stay aligned to each quarter note");

const tempo=makeTransport({tempo:120});
tickTo(tempo,1.0);
tempo.bpm=90;
tickTo(tempo,3.0);
const changed=tempo.playheadQueue.filter(event=>event.at>=1.3);
assert.ok(changed.length>=8,"Tempo change must continue scheduling steps");
for(let i=1;i<changed.length;i++){
  assert.ok(Math.abs((changed[i].at-changed[i-1].at)-(60/90/4))<1e-8,
    "New BPM must govern each unscheduled sixteenth after the transition");
}
assert.ok(tempo.events.length>=20,"Audio pad triggers must be emitted for active sequencer steps");

console.log("TRANSPORT SCHEDULER REGRESSION OK: four-pattern A→B→C→D order, 16 steps per pattern, 1/16 intervals, song wrap, audio triggers, and live BPM changes.");
