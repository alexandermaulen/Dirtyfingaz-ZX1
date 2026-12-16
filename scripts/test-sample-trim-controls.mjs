import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const gui=fs.readFileSync("creator-zx1.html","utf8");
const engine=fs.readFileSync("creator-engine.html","utf8");

assert.match(gui,/bindTrimEncoder\(lx,"start"\)/,"LX debe controlar SAMPLE IN");
assert.match(gui,/bindTrimEncoder\(valueEncoder,"end"\)/,"RX debe controlar SAMPLE OUT mediante el handler único");
assert.match(gui,/const valueEncoder=pe;/,"RX debe enlazar la perilla física correcta");
assert.doesNotMatch(gui,/const bindTrimEncoder=\(knob,target\)/,"No debe existir un segundo handler de encoder que compita con el handler original");
assert.doesNotMatch(gui,/trim-touch-controls|trim-touch-target|TOUCH · IN|TOUCH · OUT|data-trim-target/,"No deben existir botones táctiles añadidos debajo del CRT");
assert.match(gui,/waveCanvas\.addEventListener\("pointerdown"/,"El toque debe comenzar directamente sobre la waveform del CRT");
assert.match(gui,/const target=Math\.abs\(p-r\.start\)<=Math\.abs\(p-r\.end\)\?"start":"end"/,"El dedo debe seleccionar siempre el marcador IN u OUT más cercano");
assert.doesNotMatch(gui,/if\(window\.__zpTrimPhase===3\)return/,"El modo de encoders no debe bloquear el arrastre táctil de la waveform");
assert.match(gui,/window\.__zpTrimRotor\.range=target==="start"\?\{\.\.\.r,start:next\}:\{\.\.\.r,end:next\}/,"El marcador debe actualizarse visualmente de inmediato durante el arrastre");
assert.match(gui,/Math\.min\(r\.end-\.015,p\)/,"IN debe respetar la separación mínima con OUT");
assert.match(gui,/Math\.max\(r\.start\+\.015,p\)/,"OUT debe respetar la separación mínima con IN");
assert.match(gui,/waveCanvas\.addEventListener\("pointermove",e=>\{const item=trimPointers\.get\(e\.pointerId\);if\(item\)\{e\.preventDefault\(\);sendTrim\(e,false,item\.target\)\}\}\)/,"El arrastre del dedo debe mover el marcador seleccionado sin scroll de Safari");
assert.match(gui,/waveCanvas\.addEventListener\("pointermove"/,"La waveform debe conservar el arrastre táctil");
assert.match(gui,/setTrimPhase\(window\.__zpTrimPhase%3\+1\)/,"START/END debe conservar los modos de interacción");
assert.match(engine,/let start=Math\.max\(0,Math\.min\(\.999,r\.start\)\)\*src\.buffer\.duration,end=Math\.max\(r\.start\+\.015,Math\.min\(1,r\.end\)\)\*src\.buffer\.duration/,"La reproducción debe respetar IN/OUT");
assert.match(engine,/src\.start\(t,start,duration\)/,"El sample debe arrancar desde IN con duración limitada a OUT");
assert.match(engine,/if\(!samples\[slot\]\)throw Object\.assign\(new Error\("NO HAY SAMPLE EN EL PAD ACTIVO"\)/,"No debe aceptar trim sin sample");
assert.match(engine,/if\(payload\.commit\)await assetStorage\.saveProjectSample\(currentProjectId,activePad,samples\[slot\],sampleNames\[slot\],ranges\[slot\],activeBank\)/,"El rango debe persistirse al confirmar");

const trimSource=engine.match(/function setTrimValue\(key,v\)\{[^\n]+\}/)?.[0];
assert.ok(trimSource,"Debe existir el setter de rango de sample");
const sandbox={ranges:{"A:1":{start:0,end:1}},sampleSlot:()=> "A:1",activePad:1,draw(){},publishTrimState(){},publishValueFeedback(){},readFiniteNumber(v){const n=Number(v);if(!Number.isFinite(n))throw Error("invalid");return n}};
vm.runInNewContext(trimSource,sandbox);
sandbox.setTrimValue("start",.8);
assert.equal(sandbox.ranges["A:1"].start,.8);
sandbox.setTrimValue("end",.2);
assert.ok(Math.abs(sandbox.ranges["A:1"].end-.815)<1e-9,"OUT debe respetar la separación mínima respecto de IN");
sandbox.setTrimValue("start",-1);
assert.equal(sandbox.ranges["A:1"].start,0);
sandbox.setTrimValue("end",2);
assert.equal(sandbox.ranges["A:1"].end,1);
console.log("Sample IN/OUT controls OK · LX=IN · RX=OUT · bounds · playback · persistence");
