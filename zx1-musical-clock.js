/* DIRTYFINGAZ ZX1 · MUSICAL CLOCK CORE
 * Pure deterministic timing math. No DOM, AudioContext, timers or UI dependencies.
 * PPQ 960 keeps common straight, dotted and triplet divisions integral.
 */
(function(root){
 "use strict";
 const PPQ=960;
 const DIVISIONS=Object.freeze({
  "1/1":PPQ,
  "1/2":PPQ/2,
  "1/4":PPQ/4,
  "1/8":PPQ/8,
  "1/16":PPQ/16,
  "1/32":PPQ/32,
  "1/8T":PPQ/6,
  "1/16T":PPQ/12,
  "1/32T":PPQ/24,
  "1/8D":PPQ/8*3,
  "1/16D":PPQ/16*3,
  "1/32D":PPQ/32*3
 });
 const finite=(value,name)=>{const n=Number(value);if(!Number.isFinite(n))throw new TypeError(name+" must be finite");return n};
 function parseMeter(value){
  const match=String(value||"4/4").trim().match(/^(\d{1,2})\s*\/\s*(1|2|4|8|16|32)$/);
  if(!match)throw new RangeError("Unsupported time signature: "+value);
  const numerator=Number(match[1]),denominator=Number(match[2]);
  if(numerator<1||numerator>32)throw new RangeError("Time-signature numerator out of range");
  return Object.freeze({numerator,denominator});
 }
 function ticksPerBeat(meter="4/4"){const m=typeof meter==="string"?parseMeter(meter):meter;return PPQ*4/m.denominator}
 function ticksPerBar(meter="4/4"){const m=typeof meter==="string"?parseMeter(meter):meter;return m.numerator*ticksPerBeat(m)}
 function ticksForDivision(division){
  const ticks=DIVISIONS[String(division)];
  if(!Number.isInteger(ticks)||ticks<=0)throw new RangeError("Unsupported grid division: "+division);
  return ticks;
 }
 function secondsPerTick(bpm){const tempo=finite(bpm,"BPM");if(tempo<=0)throw new RangeError("BPM must be greater than zero");return 60/(tempo*PPQ)}
 function secondsForTicks(bpm,ticks){return finite(ticks,"ticks")*secondsPerTick(bpm)}
 function secondsForDivision(bpm,division="1/16"){return secondsForTicks(bpm,ticksForDivision(division))}
 function tickAtSeconds(seconds,bpm){return finite(seconds,"seconds")/secondsPerTick(bpm)}
 function barStartTick(barIndex,meter="4/4"){const bar=Math.trunc(finite(barIndex,"barIndex"));if(bar<0)throw new RangeError("barIndex cannot be negative");return bar*ticksPerBar(meter)}
 function beatStartTick(barIndex,beatIndex,meter="4/4"){
  const m=typeof meter==="string"?parseMeter(meter):meter,beat=Math.trunc(finite(beatIndex,"beatIndex"));
  if(beat<0||beat>=m.numerator)throw new RangeError("beatIndex outside bar");
  return barStartTick(barIndex,m)+beat*ticksPerBeat(m);
 }
 function swingOffsetTicks(eventIndex,divisionTicks,ratio=.5){
  const index=Math.trunc(finite(eventIndex,"eventIndex")),step=finite(divisionTicks,"divisionTicks"),s=Math.max(.5,Math.min(.75,finite(ratio,"swing ratio")));
  return index%2===1?(2*s-1)*step:0;
 }
 const api=Object.freeze({PPQ,DIVISIONS,parseMeter,ticksPerBeat,ticksPerBar,ticksForDivision,secondsPerTick,secondsForTicks,secondsForDivision,tickAtSeconds,barStartTick,beatStartTick,swingOffsetTicks});
 root.ZX1MusicalClock=api;
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof globalThis!=="undefined"?globalThis:this);
