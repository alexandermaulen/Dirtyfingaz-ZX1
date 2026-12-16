import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const gui=fs.readFileSync("creator-zx1.html","utf8");
const engine=fs.readFileSync("creator-engine.html","utf8");

assert.match(gui,/bindTrimEncoder\(lx,"start"\)/,"LX debe controlar SAMPLE IN");
assert.match(gui,/bindTrimEncoder\(pe,"end"\)/,"RX debe controlar SAMPLE OUT");
assert.match(gui,/zpBridgeSend\("creator\.sample\.trim\.set",\{target,position:bounded,commit\}\)/,"Los encoders deben enviar el comando de recorte");
assert.doesNotMatch(gui,/Lx navega el contexto|Rx adaptativo|context-scroll/,"Los encoders ya no deben navegar ni desplazar paneles");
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
