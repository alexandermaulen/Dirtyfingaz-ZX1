import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const gui=fs.readFileSync("creator-zx1.html","utf8");
const engine=fs.readFileSync("creator-engine.html","utf8");

assert.match(gui,/bindTrimEncoder\(lx,"start"\)/,"LX debe controlar SAMPLE IN");
assert.match(gui,/bindTrimEncoder\(valueEncoder,"end"\)/,"RX debe controlar SAMPLE OUT mediante el handler único");
assert.match(gui,/function assignSampleEncoderTargets\(\)[\s\S]*?lx:"trim\.start",rx:"trim\.end"/,"Tocar la waveform debe fijar LX=IN y RX=OUT automáticamente");
assert.match(gui,/function beginTrimPointer\(e\)\{[\s\S]*?assignSampleEncoderTargets\(\)/,"La asignación fija debe activarse al tocar la waveform");
assert.match(gui,/if\(!window\.__zpPianoEncoderMode&&sampleContext\)\{/,"Los encoders IN/OUT deben funcionar en contexto Sample sin depender de la fase Touch/Encoder");
assert.match(gui,/if\(sampleContext\)\{[\s\S]*?commit:true/,"Soltar cada encoder debe guardar el marcador correspondiente");
assert.match(gui,/const valueEncoder=pe;/,"RX debe enlazar la perilla física correcta");
assert.doesNotMatch(gui,/const bindTrimEncoder=\(knob,target\)/,"No debe existir un segundo handler de encoder que compita con el handler original");
assert.doesNotMatch(gui,/trim-touch-controls|trim-touch-target|TOUCH · IN|TOUCH · OUT|data-trim-target/,"No deben existir botones táctiles añadidos debajo del CRT");
assert.match(gui,/waveCanvas\.addEventListener\("pointerdown"/,"El toque debe comenzar directamente sobre la waveform del CRT");
assert.match(gui,/const target=Math\.abs\(p-r\.start\)<=Math\.abs\(p-r\.end\)\?"start":"end"/,"El dedo debe seleccionar siempre el marcador IN u OUT más cercano");
assert.doesNotMatch(gui,/if\(window\.__zpTrimPhase===3\)return/,"El modo de encoders no debe bloquear el arrastre táctil de la waveform");
assert.match(gui,/window\.__zpTrimRotor\.range=target==="start"\?\{\.\.\.r,start:next\}:\{\.\.\.r,end:next\}/,"El marcador debe actualizarse visualmente de inmediato durante el arrastre");
assert.match(gui,/Math\.min\(r\.end-\.015,p\)/,"IN debe respetar la separación mínima con OUT");
assert.match(gui,/Math\.max\(r\.start\+\.015,p\)/,"OUT debe respetar la separación mínima con IN");
assert.match(gui,/waveCanvas\.style\.setProperty\("touch-action","none","important"\)/,"Safari debe reservar el gesto Touch para la waveform");
assert.match(gui,/document\.addEventListener\("pointermove",moveTrimPointer,\{capture:true,passive:false\}\)/,"El arrastre debe continuar aunque Safari retargetee el movimiento fuera del canvas");
assert.match(gui,/document\.addEventListener\("pointerup",e=>finishTrimPointer\(e,true\),\{capture:true\}\)/,"Soltar el dedo fuera de la waveform debe confirmar el rango");
assert.match(gui,/waveCanvas\.addEventListener\("pointerdown",beginTrimPointer,\{passive:false\}\)/,"El toque debe iniciar directamente sobre la waveform");
assert.match(gui,/document\.addEventListener\("pointermove",moveTrimPointer/,"La waveform debe conservar el arrastre táctil aunque Safari cambie el destino del puntero");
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

assert.ok(gui.includes("window.__zpSampleEncoderLock=true"),"La asignación automática IN/OUT debe quedar bloqueada mientras se edita un sample");
assert.ok(gui.includes('const side=encoder===lx?"lx":"rx",mode=side==="lx"?"trim.start":"trim.end"'),"LX/RX deben conservar IN/OUT aunque otro menú intente cambiar la asignación");
assert.ok(gui.includes("if(trimState)trimState={...trimState,range:state.range};")&&gui.includes("wave();\n    zpBridgeSend(\"creator.sample.trim.set\""),"Los encoders deben actualizar waveform y readouts localmente mientras giran");
assert.ok(!gui.includes("trimPointers.clear()"),"Cambiar de fase no debe cancelar un gesto Touch ya iniciado");
assert.ok(gui.includes("#wv{")&&gui.includes("touch-action:none"),"La waveform debe reservar el gesto táctil para mover IN/OUT en Safari");

console.log("Sample IN/OUT controls OK · Touch preserved · LX=IN · RX=OUT · bounds · playback · persistence");
