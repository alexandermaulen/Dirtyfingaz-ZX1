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
  const events = [], metronomeEvents = [];
  const context = {
    bpm:tempo, ctx:{currentTime:0}, playing:true, stepIndex:0, loopStart:0, loopEnd:15,
    looping, recording:false, loopRecordEnabled:false, songMode:order.length>1,
    songOrder:order.slice(), songPosition:0, activePatternId:order[0], activeBank:"A",
    transportPatternId:order[0], transportSongPosition:0, lastPlayheadPatternId:order[0],
    transportSkippedSteps:0, transportMaxLateMs:0, transportLastLateMs:0,
    metronomeEnabled:true, timeSignature:"4/4", metronomeBeat:0, metronomeEvents,
    metronomeTick(force, at){metronomeEvents.push(at);},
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
const reconcileStart = engine.indexOf("function reconcileTransportPosition()");
const nextSyncFunction = engine.indexOf("\nfunction ", reconcileStart + 1);
const nextAsyncFunction = engine.indexOf("\nasync function ", reconcileStart + 1);
const reconcileEnd = [nextSyncFunction, nextAsyncFunction].filter(index => index >= 0).sort((a,b)=>a-b)[0] ?? -1;
assert.ok(reconcileStart >= 0 && reconcileEnd > reconcileStart, "Audible cursor reconciliation function must exist");
const reconcileSource = engine.slice(reconcileStart, reconcileEnd);
function attachReconcile(state) {
  vm.createContext(state);
  vm.runInContext(reconcileSource, state);
  assert.equal(typeof state.reconcileTransportPosition, "function");
  return state;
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
assert.equal(song.songPosition,0,"Audible song position must not jump ahead of the playhead");
assert.equal(song.transportPatternId,ordered[0],"Scheduled song cursor must wrap after four patterns");
assert.equal(song.transportSongPosition,0,"Scheduled song position must wrap independently");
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


// Stop/Continue must reconcile the scheduler-ahead cursor to the last audible step.
{
  const state = attachReconcile({
    ctx:{currentTime:.2}, transportGeneration:4,
    playheadQueue:[
      {at:.06,step:0,patternId:"PATTERN_A",generation:4},
      {at:.185,step:1,patternId:"PATTERN_A",generation:4},
      {at:.31,step:2,patternId:"PATTERN_B",generation:4}
    ],
    playheadStep:1,lastPlayheadPatternId:"PATTERN_A",
    activePatternId:"PATTERN_B",transportPatternId:"PATTERN_B",
    songMode:true,songOrder:["PATTERN_A","PATTERN_B"],songPosition:1,
    transportSongPosition:1,stepIndex:8,loopStart:0,loopEnd:15,looping:true,
    publishPianoState(){}
  });
  assert.equal(state.reconcileTransportPosition(),2);
  assert.equal(state.stepIndex,2,"Continue must start after the last audible step, not the lookahead cursor");
  assert.equal(state.activePatternId,"PATTERN_A","Visible pattern must return to the last audible pattern");
  assert.equal(state.transportPatternId,"PATTERN_A","Scheduling cursor must restart from the audible pattern");
  assert.equal(state.songPosition,0);
  console.log("PASS · Stop/Continue reconciles a scheduler-ahead cursor to the last audible step and pattern");
}

// Crossing a pattern boundary reconciles to the next pattern only after the last step is audible.
{
  const state = attachReconcile({
    ctx:{currentTime:2.0}, transportGeneration:7,
    playheadQueue:[{at:1.935,step:15,patternId:"PATTERN_A",generation:7}],
    playheadStep:15,lastPlayheadPatternId:"PATTERN_A",
    activePatternId:"PATTERN_B",transportPatternId:"PATTERN_B",
    songMode:true,songOrder:["PATTERN_A","PATTERN_B"],songPosition:1,
    transportSongPosition:1,stepIndex:5,loopStart:0,loopEnd:15,looping:true,
    publishPianoState(){}
  });
  assert.equal(state.reconcileTransportPosition(),0);
  assert.equal(state.activePatternId,"PATTERN_B","Audible loop boundary must advance the visible pattern once");
  assert.equal(state.transportPatternId,"PATTERN_B");
  assert.equal(state.songPosition,1);
  console.log("PASS · audible loop boundary advances Song Mode exactly once");
}


// A delayed main-thread wake must skip expired triggers without re-anchoring the musical grid.
{
  const delayed = makeTransport({tempo:120});
  delayed.patternData.PATTERN_01[1] = Array(16).fill(true);
  delayed.nextStepTime = .06;
  delayed.ctx.currentTime = .30;
  delayed.scheduleStep();
  assert.equal(delayed.transportSkippedSteps,2,"Two expired sixteenth positions must be counted");
  assert.equal(delayed.stepIndex,3,"The transport must advance through expired steps and schedule the current grid step");
  assert.ok(Math.abs(delayed.nextStepTime-.435)<1e-9,"The next event must remain on the original .06 + N×.125 grid");
  assert.equal(delayed.events.length,1,"Expired notes must not be emitted late in a burst");
  assert.ok(Math.abs(delayed.playheadQueue[0].at-.30)<1e-9 && delayed.playheadQueue[0].silent,
    "The playhead must receive a logical catch-up position rather than remain frozen");
  assert.equal(delayed.playheadQueue[0].step,1,"The catch-up cursor must report the last elapsed step");
  assert.ok(Math.abs(delayed.playheadQueue[1].at-.31)<1e-9,"The next scheduled event must retain the original phase");
  assert.ok(delayed.transportMaxLateMs>=240,"Maximum scheduler lateness must be recorded");
  console.log("PASS · delayed scheduler recovery counts missed steps, keeps phase, and avoids burst playback");
}

// Late recovery must cross a pattern boundary exactly once.
{
  const delayedSong = makeTransport({tempo:120,order:["PATTERN_A","PATTERN_B"]});
  delayedSong.stepIndex = 15;
  delayedSong.nextStepTime = .06;
  delayedSong.ctx.currentTime = .30;
  delayedSong.scheduleStep();
  assert.equal(delayedSong.transportSkippedSteps,2);
  assert.equal(delayedSong.transportPatternId,"PATTERN_B","Song scheduler must advance to the next pattern across a missed bar boundary");
  assert.equal(delayedSong.transportSongPosition,1);
  assert.equal(delayedSong.playheadQueue[0].patternId,"PATTERN_B","The catch-up marker must belong to the new pattern after the boundary");
  assert.equal(delayedSong.playheadQueue[1].patternId,"PATTERN_B","The next scheduled step must use the new pattern");
  console.log("PASS · delayed recovery preserves Song Mode pattern order across a bar boundary");
}
