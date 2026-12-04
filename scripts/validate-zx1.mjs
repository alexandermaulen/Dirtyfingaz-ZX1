import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";

const read = (path) => fs.readFileSync(path, "utf8");
const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };

for (const file of ["index.html", "creator-zx1.html", "creator-engine.html"]) {
  const html = read(file);
  const tags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let parsed = 0;
  for (const [, attrs, source] of tags) {
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (type && !["text/javascript", "application/javascript", "module"].includes(type)) continue;
    if (!source.trim()) continue;
    try {
      new vm.Script(source, { filename: file + ":inline-" + (++parsed) });
    } catch (error) {
      errors.push(file + " inline script " + parsed + ": " + error.message);
    }
  }
  check(parsed > 0, file + " has no parsed inline JavaScript");
  console.log("JS syntax OK:", file, "(" + parsed + " inline scripts)");
}

const agent = read("zp-agent.js");
check(agent.includes('root.addEventListener("touchstart"') &&
  agent.includes('root.addEventListener("touchmove"') &&
  agent.includes('event.touches.length!==2') &&
  agent.includes('persistAgentGeometry()'),
  "Agent window must support persistent two-finger pinch resizing");
const registry = JSON.parse(read("zp-agent-registry.json"));
const engine = read("creator-engine.html");
const shell = read("index.html");
const gui = read("creator-zx1.html");
for (const view of ["home", "creator", "mixer", "music", "radio", "community"]) {
  check(shell.includes('data-view="' + view + '"'), "Host navigation view missing: " + view);
}
check(shell.includes('src="./creator-zx1.html"'), "Host shell must load the preserved ZX1 Creator module");
const djMix=read("dj-mix.js");
const djHardware=read("dj-mix.html");
check(shell.includes('data-dj-mode="ALONE"')&&shell.includes('data-dj-mode="AMIGO"')&&
  !shell.includes('data-dj-mode="DUO"')&&shell.includes('id="djFader"')&&
  shell.includes('id="djAudioA"')&&shell.includes('id="djAudioB"'),
  "DJ MIX must expose exactly ALONE/AMIGO modes, a shared crossfader and two local deck sources");
check(djMix.includes('new RTCPeerConnection')&&djMix.includes('createMediaStreamDestination')&&
  djMix.includes('pc.addTrack')&&djMix.includes('createMediaStreamSource')&&
  djMix.includes('type:"crossfader"'),
  "DJ MIX AMIGO must exchange deck audio and synchronize the shared crossfader over WebRTC");
check(djMix.includes('faderInput.disabled=mode==="AMIGO"&&!connected')&&
  djMix.includes('faderInput.disabled=mode==="AMIGO"')&&
  djMix.includes('if(!decks[role].audio.src)')&&
  djMix.includes('setRole(invite.role==="A"?"B":"A")'),
  "DJ MIX AMIGO must keep the fader unavailable until paired, require a local track and assign opposite A/B roles");
check(shell.includes('event.source!==djFrame?.contentWindow')&&
  shell.includes('event.origin!==location.origin')&&
  shell.includes('data?.type!=="zx1-djmix-command"')&&
  shell.includes('api.loadFile(deck,data.value)')&&shell.includes('api.scratchStart(deck)')&&
  shell.includes('api.scratchEnd(deck)')&&shell.includes('api.setKnob(deck,data.value.name,data.value.value)'),
  "DJ hardware host bridge must validate origin/source and route the complete hardware command set");
check(djHardware.includes("window.parent.postMessage({type:'zx1-djmix-command',protocolVersion:1,action,deck:selectedDeck,value},window.location.origin)")&&
  djHardware.includes("event.origin!==window.location.origin||event.source!==window.parent")&&
  djHardware.includes("send('load-file',file)")&&djHardware.includes("send('scratch',delta*.018)"),
  "DJ hardware iframe must send same-origin commands, transfer selected audio files and drive platter scrubbing");
check(djMix.includes("d.level.connect(d.preFader)")&&
  djMix.includes("d.preFader.connect(d.gain)")&&
  djMix.includes("d.delayWet.connect(d.preFader)")&&
  djMix.includes("d.preFader.connect(d.streamDestination)")&&
  djMix.includes("d.streamDestination.stream.getAudioTracks()[0]")&&
  djMix.includes("d?.preFader?.disconnect(d.streamDestination)")&&
  !djMix.includes("d.source.connect(sendDestination)"),
  "DJ MIX P2P must transmit each deck's processed pre-fader signal, excluding crossfader attenuation, and clean up its stream route");
check(!djHardware.includes("new AudioContext")&&!djHardware.includes("new window.AudioContext")&&
  !djHardware.includes("createMediaElementSource"),
  "DJ hardware view must not create a duplicate audio engine or AudioContext");
check(shell.includes('id="creator-frame"') && shell.includes("zp-host-home-request"), "Host shell/Creator return bridge missing");
check(fs.existsSync("creator-zx1.html"), "Preserved ZX1 Creator module missing");
const survey = read("CM-ZX1-SURVEY.md");
const storage = read("zp-storage.js");
for (const file of ["zp-storage.js", "zp-core.js", "zp-layout.js", "zp-agent.js", "vendor/lame.min.js", "dj-mix.js"]) {
  const source = file === "zp-storage.js" ? storage : read(file);
  try { new vm.Script(source, { filename: file }); console.log("JS syntax OK:", file); }
  catch (error) { errors.push(file + ": " + error.message); }
}
check(storage.includes("const DB_VERSION = 4;") && storage.includes("const HISTORY_STORE = \"projectHistory\";"),
  "History IndexedDB v4 store missing");
for (const method of ["listHistory", "saveHistorySnapshot", "getHistorySnapshot", "replaceProjectSamples"]) {
  check(storage.includes("function " + method + "("), "History storage method missing: " + method);
}
for (const command of ["creator.history.create", "creator.history.list", "creator.history.restore"]) {
  check(engine.includes('runtime.register("' + command + '"'), "History engine command missing: " + command);
}
for (const id of ["zp-project-history", "zp-history-project-snapshot", "zp-history-module-snapshot", "zp-history-list", "zp-history-prev", "zp-history-next", "zp-history-restore"]) {
  check(gui.includes(id), "History GUI control missing: " + id);
}
check(storage.includes('const version = "V" + String(sequence).padStart(3, "0")'), "Sequential V001 history IDs missing");
const historySaveStart = storage.indexOf("function saveHistorySnapshot(");
const historySaveEnd = storage.indexOf("function getHistorySnapshot(", historySaveStart);
check(historySaveStart >= 0 && historySaveEnd > historySaveStart, "History snapshot sequence function not found");
if (historySaveStart >= 0 && historySaveEnd > historySaveStart) {
  const records = [],transactions=[];
  const transactMock = async (storeName,mode,action) => {
    const txn={storeName,mode};transactions.push(txn);
    let historyRequest;
    const store={
      getAll(){historyRequest={result:records.slice(),onsuccess:null};txn.read=true;return historyRequest;},
      put(item){txn.write=true;records.push(item);return {result:item.version};}
    };
    const output=action(store);
    if(historyRequest?.onsuccess)historyRequest.onsuccess();
    return output&&output.result!==undefined?output.result:output;
  };
  const makeSave = new Function("transact", "HISTORY_STORE",
    storage.slice(historySaveStart, historySaveEnd) + "; return saveHistorySnapshot;");
  const save = makeSave(transactMock, "projectHistory");
  const first = await save("project-a", { scope: "PROJECT", data: { marker: 1 } });
  const second = await save("project-a", { scope: "PROJECT", data: { marker: 2 } });
  check(first.version === "V001" && second.version === "V002", "History versions must advance V001, V002");
  check(records.every(item => item.projectId === "project-a"), "History snapshots must remain scoped to their project");
  check(transactions.every(txn=>txn.storeName==="projectHistory"&&txn.mode==="readwrite"&&txn.read&&txn.write)&&
    !storage.slice(historySaveStart,historySaveEnd).includes("listHistory(id)"),
    "History sequence allocation and record write must share one readwrite transaction");
}

check(engine.includes("HISTORY_MODULE_FIELDS") && engine.includes("SAMPLE_EDITOR") && engine.includes("MIXER_FX"),
  "Module snapshot contract missing");


const padBootstrap = gui.split('<script id="zp-pad-bootstrap">')[1]?.split('</script>')[0];
check(!!padBootstrap, "PAD bootstrap script missing");
if (padBootstrap) {
  const host = { children: [], dataset: {}, append(node) { this.children.push(node); }, querySelectorAll(selector) { return selector === ".p" ? this.children.filter(node => node.className === "p") : []; } };
  const documentMock = {
    getElementById(id) { return host.children.find(node => node.id === id) || (id === "pads" ? host : null); },
    createElement(tag) { return { tagName: tag.toUpperCase(), dataset: {}, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } }; }
  };
  vm.runInNewContext(padBootstrap, { document: documentMock, console });
  check(host.children.length === 9, "PAD bootstrap must create exactly nine pads");
  check(host.children.map(node => node.id).join(",") === Array.from({length:9}, (_,i) => "PAD_" + String(i+1).padStart(2,"0")).join(","), "PAD IDs must be PAD_01 through PAD_09");
}


check(Array.isArray(registry.utilitySystem?.groups) && registry.utilitySystem.groups.length === 8,
  "UTILITY must declare the eight survey-defined groups");
check(gui.includes("utilityGroupDefinitions") && gui.includes("utility-search-hit"),
  "UTILITY grouping/search highlight contract missing");
check(gui.includes("FAVORITES ONLY"), "UTILITY favorites filter missing");
check(gui.includes("pianoMode=false") && gui.includes("buildPiano();setPianoMode(false);"),
  "PATTERN EDIT must start closed with the step sequencer visible");
const patternEditOpenStart=gui.indexOf("const setPatternEditOpen=open=>");
const patternEditOpenEnd=gui.indexOf("const wavEditShortcut",patternEditOpenStart);
const patternEditOpenBlock=patternEditOpenStart>=0&&patternEditOpenEnd>patternEditOpenStart?gui.slice(patternEditOpenStart,patternEditOpenEnd):"";
check(patternEditOpenBlock.includes("setPianoMode(false)") &&
  !patternEditOpenBlock.includes("setPianoMode(active)"),
  "PATTERN EDIT must open the visible 9x16 step grid by default; Piano Roll is opt-in");
check(gui.includes("const setPatternEditOpen=open=>") &&
  gui.includes("patternButton?.addEventListener('click',event=>{") &&
  gui.includes("event.preventDefault();") && gui.includes("event.stopPropagation();") &&
  gui.includes("setPatternEditOpen(!scr.classList.contains('pr'))") &&
  gui.includes("window.addEventListener('zp-pattern-edit-close',()=>setPatternEditOpen(false))") &&
  gui.includes("setPianoMode(false)"),
  "PATTERN EDIT open/close toggle contract missing");
check(!gui.includes("setTimeout(()=>setPianoMode(scr.classList.contains('pr')),0)"),
  "Legacy asynchronous PATTERN EDIT duplicate handler must be removed");
check(gui.includes("const scr=$('#scr'),v2=document.querySelector('.v2'),grid=$('#gr'),bpm=$('#bpmWheel'),browse=$('#browse');") &&
  gui.includes("if(!scr||!v2||!grid||!bpm||!browse)return;") &&
  !gui.includes("menu=$('#menu')") &&
  !gui.includes("!menu||!browse"),
  "PATTERN EDIT initializer must not depend on the nonexistent #menu element");
check(!gui.includes('id="len"') && !gui.includes("$('#len')") && !gui.includes("const lens="),
  "Legacy LEN transport control/listener must be removed");
check(gui.includes('id="zpLen" aria-label="NOTE LENGTH 1">NOTE LEN 1') &&
  gui.includes('id="zpSnap" aria-label="SNAP GRID 1/16">SNAP 1/16'),
  "Piano controls must use explicit NOTE LEN and SNAP labels");
check(gui.includes("const syncPianoControls=()=>") &&
  gui.includes("lengthButton.textContent='NOTE LEN '+length") &&
  gui.includes("snapButton.textContent='SNAP '+engineDivision") &&
  gui.includes("syncPianoControls()"),
  "NOTE LEN and SNAP must render from the single Piano Roll state");
check(gui.includes("defaultLength=selected.length") &&
  gui.includes("if(n)upsertNote({...n,length:defaultLength})"),
  "Selected-note length must synchronize with NOTE LEN and persist through the engine upsert command");

check(gui.includes("creator.quantize.set") &&
  gui.includes("pianoEngineState={...pianoEngineState,quantizeEnabled:state.quantizeEnabled,quantizeDivision:state.quantizeDivision}") &&
  gui.includes("window.addEventListener('zp-agent-runtime-context'") &&
  gui.includes("syncPianoControls()"),
  "Piano SNAP must send quantization commands and resync from engine radio state");
check(gui.includes("order=['OFF','1/16','1/8','1/4']") &&
  gui.includes("enabled:next!=='OFF'"),
  "Piano SNAP cycle must explicitly enable/disable engine quantization");
check(gui.includes('id="bpmWheel" class="bpm-wheel" role="slider"') &&
  gui.includes('aria-valuemin="40" aria-valuemax="240" aria-valuenow="120">BPM:120'),
  "BPM wheel must initialize from the engine default and expose its accessible value/range");
check(gui.includes("let bpmValue=120,lastY=null,remainder=0") &&
  gui.includes("const syncBpmDisplay=value=>") &&
  gui.includes("bpm.setAttribute('aria-valuenow',String(bpmValue))"),
  "BPM UI must use a single bounded display synchronization function");
check(gui.includes('<div class="scr" id="scr">\n   <div class="ph">') &&
  !gui.includes('<div class="v2">\n    <div class="ph">') &&
  gui.includes("const ph=scr.querySelector('.ph')"),
  "One persistent transport dock must serve Sample and Pattern Edit without a duplicate");
check((gui.match(/id="play"/g)||[]).length===1 && (gui.match(/id="stop"/g)||[]).length===1,
  "Persistent transport must retain exactly one PLAY and one STOP control");
check(gui.includes('id="waveZoom"') &&
  gui.includes("waveZoomButton?.addEventListener('click'") &&
  gui.includes("waveOffset+visible/waveZoom") &&
  gui.includes("viewSpan=1/waveZoom"),
  "Sample waveform zoom must render a viewport and map gestures back to absolute sample positions");
const transportStart=gui.indexOf('<div class="ph">');
const transportEnd=gui.indexOf('</div>',transportStart);
const transportDock=transportStart>=0&&transportEnd>transportStart?gui.slice(transportStart,transportEnd):"";
check(transportDock.includes('id="lcdMenu"') &&
  gui.includes("$('#lcdMenu')?.addEventListener('click',()=>{") &&
  gui.includes("zpBridgeSend?.('creator.system.menu.open',{})"),
  "LCD MENU must live in the shared transport dock and reuse the existing system menu contract");
check(gui.includes("window.__zpWavePlayheadStep=d.step;wave()") &&
  gui.includes("const step=Number(window.__zpWavePlayheadStep)") &&
  gui.includes("trimState?.transients?.length"),
  "Waveform must render engine-authoritative pattern playhead and transient markers after redraw");
check(engine.includes("bpm=120,stepIndex=0") &&
  engine.includes("manualChopMarkers=[];bpm=120;") &&
  engine.includes("Number(d?.bpm)||120") &&
  engine.includes('readFiniteNumber(value,120,"BPM")'),
  "New-project, restore and BPM fallback defaults must agree at 120 BPM");
check(gui.includes("window.addEventListener('zp-agent-runtime-context'") &&
  gui.includes("if(Number.isFinite(Number(state.bpm)))syncBpmDisplay(state.bpm)"),
  "BPM wheel must synchronize with project and restored engine radio state");
check(gui.includes("window.addEventListener('zp-engine-result'") &&
  gui.includes("creator.bpm.adjust','creator.bpm.set','creator.bpm.tap'") &&
  gui.includes("if(Number.isFinite(Number(data?.bpm)))syncBpmDisplay(data.bpm)"),
  "BPM optimistic display must reconcile with acknowledged engine command results");
check(gui.includes("if(d.type==='zp-engine-bpm-state'&&d.protocolVersion===1&&d.source==='creator.engine'){syncBpmDisplay(d.bpm)}"),
  "BPM wheel must reconcile with authoritative engine BPM state messages");
check(gui.includes("bpm.addEventListener('keydown'") &&
  gui.includes("event.key==='Home'||event.key==='End'"),
  "BPM slider must support keyboard adjustment and min/max shortcuts");
check(gui.includes("window.addEventListener('zp-engine-error'") &&
  gui.includes("window.addEventListener('zp-engine-timeout'") &&
  gui.includes("window.zpBridgeSend?.('creator.bpm.state',{})"),
  "BPM wheel must recover authoritative state after rejected or timed-out commands");


check(gui.includes("1/16T"), "Triplet quantization UI missing");
check(engine.includes('"1/16T":2/3'), "Triplet quantization engine mapping missing");
check(engine.includes('runtime.register("creator.metronome.accent.set"'), "Metronome accent command missing");
check(engine.includes('runtime.register("creator.metronome.signature.set"'), "Time-signature command missing");
check(survey.includes("CM-ZX1-01") && survey.includes("CM-ZX1-58"),
  "Versioned master survey is incomplete");
check(survey.includes("- [x] CM-ZX1-04") && !survey.includes("- [ ] CM-ZX1-04"),
  "CM-ZX1-04 must be confirmed in the active survey checklist");
check(registry.controlIdentity?.internalIdAttribute === "data-control-id" &&
  registry.controlIdentity?.renderTechnicalIds === false &&
  registry.controlIdentity?.pads?.ids === "PAD_01 through PAD_09",
  "CM-ZX1-04 control identity contract missing");
check(gui.includes('<script id="zx1-control-identity">') &&
  gui.includes(".b,.knob,.p,.lcd-action,.bpm-wheel") &&
  gui.includes('dataset.controlModule=module'),
  "Dynamic control identity registration missing");
check(gui.includes('pad.dataset.controlId=id') &&
  gui.includes('aria-label', gui.indexOf('<script id="zp-pad-bootstrap">')),
  "PAD identity/accessibility metadata missing");

for (const command of registry.utilitySystem?.engineCommands || []) {
  check(engine.includes('runtime.register("' + command + '"'), "Registry command not registered in engine: " + command);
}


/* AUD-003 · transport integration contracts */
check(gui.includes('const oldPlay=document.getElementById("play")') &&
  gui.includes('const play=oldPlay.cloneNode(true);oldPlay.replaceWith(play);play.addEventListener("click",()=>zpBridgeSend("creator.transport.toggle"))'),
  "PLAY must replace the detached demo node and dispatch exactly the engine transport toggle");
check(gui.includes('const oldStop=document.getElementById("stop")') &&
  gui.includes('const stop=oldStop.cloneNode(true);oldStop.replaceWith(stop);bindLongPress(stop,()=>zpBridgeSend("creator.transport.stop"),()=>openTransportMenu("stop"))'),
  "STOP must dispatch engine stop on tap and open its action menu on long press");
check(gui.includes('function bindLongPress(el,shortAction,longAction,delay=480)') &&
  gui.includes('if(!fired)shortAction()') && gui.includes('fired=true;longAction()'),
  "Transport long-press handler must distinguish short and long gestures");
check(engine.includes('runtime.register("creator.transport.toggle",()=>togglePlay())') &&
  engine.includes('runtime.register("creator.transport.stop",()=>stopTransport())') &&
  engine.includes('runtime.register("creator.transport.continue",()=>startTransport(true))') &&
  engine.includes('runtime.register("creator.transport.reset",()=>stopTransport(true))') &&
  engine.includes('runtime.register("creator.transport.state"'),
  "Transport toggle, stop, continue, reset and state commands must be registered");
check(engine.includes('function togglePlay(){if(playing)return stopTransport(false);return startTransport(stepIndex>loopStart)}') &&
  engine.includes('function stopTransport(resetPosition=false)'),
  "Transport toggle must preserve continuation position and stop must expose reset semantics");
check(engine.includes('const state={...projectSnapshot(),playing,recording,recordArmed,stepIndex,selectedStepIndex}') &&
  engine.includes('type:"zp-engine-radio-state"'),
  "Engine must publish authoritative transport state to the GUI");
check(!gui.includes("tm=setInterval(()=>{cells().forEach(c=>c.classList.toggle('hd2'") &&
  !gui.includes("let tm=null,st=0;const cells="),
  "Detached local visual transport timer must not remain in the GUI source");


/* AUD-004 · native PATTERN EDIT mobile activation and open/close contract */
check(gui.includes("const patternEditControl=[...document.querySelectorAll(\"#rows .b\")].find(el=>el.textContent.replace(/\\s/g,\"\")===\"PATTERNEDIT\");"), "AUD-004: PATTERN EDIT is located in the hardware row and upgraded to a native button");
check(gui.includes("document.createElement(\"button\")"), "AUD-004: PATTERN EDIT native button creation exists");
check(gui.includes("nativePatternEdit.type=\"button\""), "AUD-004: PATTERN EDIT uses type=button");
check(gui.includes("nativePatternEdit.className=patternEditControl.className+\" pattern-edit-trigger\""), "AUD-004: PATTERN EDIT preserves original visual class");
check(gui.includes("nativePatternEdit.style.touchAction=\"manipulation\""), "AUD-004: PATTERN EDIT uses touch-action manipulation");
check(gui.includes("const patternButton=document.querySelector('#rows .pattern-edit-trigger')") &&
  gui.includes("||[...document.querySelectorAll('#rows .b')].find(el=>el.textContent.replace(/\\s/g,'').toUpperCase()==='PATTERNEDIT')"),
  "AUD-004: PATTERN EDIT resolves through the native hardware button");
check(gui.includes("patternButton?.addEventListener('click',event=>{") &&
  gui.includes("event.preventDefault();") && gui.includes("event.stopPropagation();") &&
  gui.includes("setPatternEditOpen(!scr.classList.contains('pr'))"), "AUD-004: PATTERN EDIT native click toggles open/close");
check(gui.includes("patternButton?.setAttribute('aria-controls','gr zpPianoViewport')"), "AUD-004: PATTERN EDIT explicitly controls the step grid and Piano Roll viewports");
check(gui.includes("pianoViewport.id='zpPianoViewport'"), "AUD-004: Piano Roll viewport has stable control ID");
check(gui.includes("scr.classList.toggle('pr',active)"), "AUD-004: LCD pattern-edit state toggles");
check(gui.includes("patternButton?.setAttribute('aria-expanded',String(active))"), "AUD-004: aria-expanded follows open/close state");
check(gui.includes("setPianoMode(false)"), "AUD-004: opening PATTERN EDIT always starts in the step-sequencer view");
check(gui.includes("window.addEventListener('zp-pattern-edit-close',()=>setPatternEditOpen(false))"), "AUD-004: external close event closes PATTERN EDIT");
check(gui.includes("pianoViewport.hidden=!pianoMode"), "AUD-004: Piano Roll viewport visibility follows Piano Roll mode");
check(gui.includes("viewport.hidden=pianoMode"), "AUD-004: step grid viewport visibility follows Piano Roll mode");

/* AUD-005 · PAD bank selection contract */
check(gui.includes('b.addEventListener(\'click\',()=>{window.zpBridgeSend?.("creator.bank.select",{bank:b.dataset.bank})})') &&
  !gui.includes("bank.forEach(x=>x.classList.remove('lit'));b.classList.add('lit')"),
  "A-E bank buttons must dispatch authoritative bank selection instead of changing only local styling");
check(engine.includes('runtime.register("creator.bank.select"') &&
  engine.includes('activeBank=p.bank;') && engine.includes('publishRadioState()'),
  "Engine must accept bank selection and publish the authoritative active bank");
check(gui.includes('document.querySelectorAll("#rows .b[data-bank]").forEach(b=>b.classList.toggle("lit",b.dataset.bank===state.activeBank))'),
  "GUI bank highlight must reconcile from authoritative engine radio state");


/* Repository integrity · local assets and GUI-to-engine command parity */
for (const file of ["index.html", "creator-zx1.html", "creator-engine.html"]) {
  const html = read(file);
  for (const [, reference] of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)) {
    if (/^(?:https?:|data:|#|\/\/)/i.test(reference)) continue;
    const localPath = reference.split(/[?#]/)[0].replace(/^\.\//, "");
    check(fs.existsSync(path.resolve(localPath)), file + " local asset missing: " + reference);
  }
}
const agentSource = read("zp-agent.js");
const agentCommands = [...new Set([...agentSource.matchAll(/send\("(creator\.[^"]+)"/g)].map(match => match[1]))];
for (const command of agentCommands) {
  check(engine.includes('runtime.register("' + command + '"'), "Agent command is not registered by engine: " + command);
}
console.log("Repository integrity checks:", "local assets and", agentCommands.length, "agent commands");


/* AUD-006 · touch step painting contract */
check(gui.includes("gr.addEventListener('pointerdown',e=>{") &&
  gui.includes("gr.setPointerCapture?.(e.pointerId)") &&
  gui.includes("noteCommand('creator.pattern.step.toggle',{step,padId})") &&
  gui.includes("elementFromPoint(e.clientX,e.clientY)?.closest?.('#gr .c')") &&
  gui.includes(".gr .c{touch-action:none;user-select:none}"),
  "AUD-006: step cells must support reliable touch and drag editing");
check(gui.includes("visited:new Set()") &&
  gui.includes("swipePattern.visited.clear();swipePattern.visited.add(padId+':'+step)") &&
  gui.includes("if(!swipePattern.visited.has(key))") &&
  gui.includes("swipePattern.visited.clear();"),
  "AUD-006: a PAD/step cell must be toggled at most once during one drag gesture");


/* AUD-007 · Protected LCD geometry and finite numeric inputs */
const patternStyleBlocks=[...gui.matchAll(/\.scr\.pr\s*\{([^}]*)\}/g)].map(match=>match[1]);
const importantPatternHeights=patternStyleBlocks.flatMap(block=>{
  const height=block.match(/\bheight\s*:\s*([^;]+?)\s*!important\b/i);
  return height?[height[1].trim()]:[];
});
check(importantPatternHeights.includes("260px"),
  "Pattern Edit LCD must preserve the pre-audit deployed 260px height until device measurement is approved");
check(gui.includes(".scr.pr{height:260px!important"),
  "Pattern Edit LCD must keep its verified pre-audit height override");
const finiteHelperStart=engine.indexOf("function readFiniteNumber(");
const finiteHelperLine=finiteHelperStart>=0?engine.slice(finiteHelperStart).split(/\r?\n/,1)[0]:"";
const finiteHelperEnd=finiteHelperStart+finiteHelperLine.length;
check(finiteHelperStart>=0&&finiteHelperLine.length>0&&finiteHelperEnd>finiteHelperStart,
  "Shared finite numeric input guard missing");
if(finiteHelperStart>=0&&finiteHelperLine.length>0&&finiteHelperEnd>finiteHelperStart){
  const readFiniteNumber=new Function(finiteHelperLine+";return readFiniteNumber;")();
  check(readFiniteNumber("123",0,"TEST")===123,"Finite numeric parser must accept numeric strings");
  let invalidRejected=false;
  try{readFiniteNumber("NaN",0,"TEST")}catch(error){invalidRejected=error.code==="INVALID_INPUT"}
  check(invalidRejected,"Finite numeric parser must reject NaN");
  let emptyRejected=false;
  try{readFiniteNumber("",0,"TEST")}catch(error){emptyRejected=error.code==="INVALID_INPUT"}
  check(emptyRejected,"Finite numeric parser must reject empty numeric input");
}
check(engine.includes('readFiniteNumber(v,undefined,"IN/OUT")')&&
  engine.includes('readFiniteNumber(value,120,"BPM")')&&
  engine.includes('readFiniteNumber(payload.value,undefined,"Valor de control")'),
  "IN/OUT, BPM and control values must use finite numeric validation");
check(engine.includes('readFiniteNumber(input.step,undefined,"Paso MIDI")')&&
  engine.includes('readFiniteNumber(input.pitch,60,"Pitch")')&&
  engine.includes('readFiniteNumber(input.velocity,100,"Velocity")'),
  "Piano Roll step, pitch and velocity must reject invalid numeric input");
check(engine.includes("function startMeterTimer()")&&engine.includes("function stopMeterTimer()")&&
  !engine.includes("let lastMeterSent=0;setInterval("),
  "Audio meter must not run an unconditional idle interval");
check(gui.includes('id="zx1-value-feedback"')&&gui.includes('aria-live="polite"')&&
  gui.includes('d?.type!=="zp-engine-value-feedback"')&&
  gui.includes("clearTimeout(zx1ValueFeedbackTimer)"),
  "AUD-008: engine value feedback must reach the LCD without changing its geometry");
check(engine.includes('window.addEventListener("pagehide",()=>{stopTransport(false);releaseAllNotes();stopMetronomeTimer();stopMeterTimer();stopTuner()});'),
  "Engine pagehide must stop transport, active voices, meter and tuner resources");

/* AUD-009 · Independent pattern, bank and sample identities */
const sampleSlotSource=engine.match(/const sampleSlot=\(pad,bank=activeBank\)=>[^;]+;/)?.[0]||"";
check(!!sampleSlotSource,"Sample slot identity function missing");
if(sampleSlotSource){
  const sampleSlot=new Function("activeBank",sampleSlotSource+";return sampleSlot;")("B");
  check(sampleSlot(4)==="B:4"&&sampleSlot(4,"C")==="C:4"&&sampleSlot(4,"A")==="A:4",
    "Sample identity must include bank and PAD independently");
}
const ensurePatternStart=engine.indexOf("function ensurePattern(");
const ensurePatternEnd=engine.indexOf("\nfunction resetPatterns",ensurePatternStart);
check(ensurePatternStart>=0&&ensurePatternEnd>ensurePatternStart,
  "Pattern initialization function missing");
if(ensurePatternStart>=0&&ensurePatternEnd>ensurePatternStart){
  const model=new Function("const patternData={},pianoData={},patternMeta={};"+
    engine.slice(ensurePatternStart,ensurePatternEnd)+
    ";return {ensurePattern,patternData,pianoData,patternMeta};")();
  model.ensurePattern("AUDIT_TEST","AUDIT TEST");
  check(Array.from({length:9},(_,i)=>i+1).every(pad=>
    Array.isArray(model.patternData.AUDIT_TEST[pad])&&model.patternData.AUDIT_TEST[pad].length===16&&
    model.patternData.AUDIT_TEST[pad].every(value=>value===false)&&
    Array.isArray(model.pianoData.AUDIT_TEST[pad])&&model.pianoData.AUDIT_TEST[pad].length===0),
    "Each pattern must initialize 9 independent PAD rows with 16 steps and separate MIDI notes");
}
const bankSelectStart=engine.indexOf('runtime.register("creator.bank.select",');
const patternSelectStart=engine.indexOf('runtime.register("creator.pattern.select",',bankSelectStart);
const patternListStart=engine.indexOf('runtime.register("creator.pattern.list",',patternSelectStart);
const bankSelectHandler=bankSelectStart>=0&&patternSelectStart>bankSelectStart?engine.slice(bankSelectStart,patternSelectStart):"";
const patternSelectHandler=patternSelectStart>=0&&patternListStart>patternSelectStart?engine.slice(patternSelectStart,patternListStart):"";
check(bankSelectHandler.includes("activeBank=p.bank;")&&!bankSelectHandler.includes("activePatternId="),
  "Changing bank must not implicitly change the active pattern");
check(patternSelectHandler.includes("activePatternId=id;")&&!patternSelectHandler.includes("activeBank="),
  "Changing pattern must not implicitly change the active sample bank");
check(engine.includes('const BANKS=["A","B","C","D","E"];'),
  "ZX1 must retain the five A–E sample banks");
check(storage.includes('const PROJECT_SAMPLE_STORE = "projectSamplesV3";')&&
  storage.includes('keyPath: ["projectId", "bank", "pad"]')&&
  storage.includes('store.delete([String(projectId || "current"), String(bank || "A"), Number(pad)])'),
  "Project samples must remain isolated by project, bank and PAD in IndexedDB");
check(engine.includes("assetStorage.getProjectSamples(currentProjectId)")&&
  engine.includes("validateStoredSampleRecord(item)")&&
  engine.includes("sampleSlot(valid.pad,valid.bank)")&&
  engine.includes("assetStorage.saveProjectSample(currentProjectId"),
  "Project load/save must validate and persist samples separately using bank-aware sample identities");
const snapshotStart=engine.indexOf("function projectSnapshot()");
const snapshotEnd=engine.indexOf("\nconst HISTORY_MODULE_FIELDS",snapshotStart);
const snapshotSource=snapshotStart>=0&&snapshotEnd>snapshotStart?engine.slice(snapshotStart,snapshotEnd):"";
check(snapshotSource.includes("activeBank")&&snapshotSource.includes("activePatternId")&&
  snapshotSource.includes("patterns")&&snapshotSource.includes("pianoNotes")&&!snapshotSource.includes("samples"),
  "Project state must preserve pattern/bank metadata while sample buffers remain in separate storage");

check(gui.includes('#zp-engine{position:fixed!important;left:-10000px!important;top:0!important;width:1px!important;height:1px!important;border:0!important;opacity:0!important;pointer-events:none!important}')&&
  engine.includes('const frameElement=window.frameElement;if(frameElement){const bounds=frameElement.getBoundingClientRect();if(bounds.width<=1||bounds.height<=1)return}'),
  "AUD-010: the hidden 1x1 engine iframe must not run its canvas animation loop");
check(engine.includes('navigator.wakeLock?.request("screen")?.catch(()=>{})'),
  "AUD-011: Wake Lock permission rejection must be handled without an unhandled promise");
/* AUD-012 · Accessible labels and state on generated controls */
check(gui.includes('projectLabels[0].htmlFor="zp-project-select"')&&
  gui.includes('projectLabels[1].htmlFor="zp-project-name"')&&
  gui.includes('historyModule?.setAttribute("aria-label","Módulo para crear snapshot")')&&
  gui.includes('historyListLabel.htmlFor="zp-history-list"'),
  "AUD-012: project and history fields must expose programmatic labels");
check(gui.includes('pitchLabel.htmlFor="zp-sample-pitch"')&&
  gui.includes('timeLabel.htmlFor="zp-sample-time"')&&
  gui.includes('samplePitch?.setAttribute("aria-label","Pitch de la muestra en semitonos")')&&
  gui.includes('sampleTime?.setAttribute("aria-label","Velocidad de reproducción de la muestra")'),
  "AUD-012: Sample Edit range controls must expose accessible names");
check(gui.includes('patternMenu.querySelector(".zp-pattern-close")?.setAttribute("aria-label"')&&
  gui.includes('transportMenu.querySelector(".zp-transport-close")?.setAttribute("aria-label"')&&
  gui.includes('utilityPanel.querySelector(".zp-utility-close")?.setAttribute("aria-label"')&&
  gui.includes('document.querySelectorAll(".zp-project-close").forEach(button=>button.setAttribute("aria-label"')&&
  gui.includes('noteTools.querySelector("#zpLongClose")?.setAttribute("aria-label"'),
  "AUD-012: icon-only close controls must have accessible names");
check(gui.includes("stepModeButton.setAttribute('aria-pressed',String(pianoMode))")&&
  gui.includes("drawButton.setAttribute('aria-pressed',String(drawMode))")&&
  gui.includes("nudgeButton.setAttribute('aria-pressed',String(freeMove))"),
  "AUD-012: Piano/Step, Draw/Select and free-move toggles must expose pressed state");
/* AUD-013 · Touch painting and horizontal grid navigation */
check(gui.includes(".gr .c{touch-action:none;user-select:none}")&&
  gui.includes(".mid.step-sequencer-mode .grid-viewport")&&
  gui.includes("overflow-x:auto!important;overflow-y:hidden!important")&&
  gui.includes("touch-action:pan-x pan-y"),
  "AUD-013: step cells must preserve drag painting while the sequencer viewport retains horizontal pan");
check(gui.includes("let zoom=1;const applyZoom=()=>{grid.style.width=(zoom*100)+'%';grid.style.minWidth=(zoom*100)+'%'")&&
  gui.includes("zoom=Math.min(2.5")&&gui.includes("zoom=Math.max(1"),
  "AUD-013: sequencer zoom must remain bounded and must drive the scrollable grid width");
check(gui.includes("gr.setPointerCapture?.(e.pointerId)")&&
  gui.includes("document.elementFromPoint(e.clientX,e.clientY)?.closest?.('#gr .c')"),
  "AUD-013: pointer capture and hit testing must remain connected for touch painting");
/* AUD-014 · Safe and atomic project import preflight */
const importHelperStart=engine.indexOf("function sanitizeImportedProjectValue(");
const importHelperEnd=engine.indexOf("async function importProjectFile(",importHelperStart);
check(importHelperStart>=0&&importHelperEnd>importHelperStart,
  "Project import sanitizer and preflight must exist");
if(importHelperStart>=0&&importHelperEnd>importHelperStart){
  const prepareImport=new Function("BANKS",engine.slice(importHelperStart,importHelperEnd)+
    ";return prepareProjectImport;")(["A","B","C","D","E"]);
  const validPayload={format:"dirtyfingaz-zx1-project",formatVersion:1,
    data:{patterns:{PATTERN_01:{1:Array(16).fill(false)}},pianoNotes:{PATTERN_01:{1:[
      {id:'bad"]selector',step:0,pitch:60},{id:"safe_id",step:1,pitch:62},{id:"safe_id",step:2,pitch:64}
    ]}},activePatternId:"PATTERN_01",songOrder:["PATTERN_01","__proto__"]},
    samples:[{bank:"B",pad:2,sampleRate:44100,length:3,channels:[[0,.25,-.25]],range:{start:0,end:1},name:"KICK"}]};
  const prepared=prepareImport(validPayload);
  check(prepared.data.songOrder.length===1&&prepared.samples.length===1&&
    prepared.samples[0].bank==="B"&&prepared.samples[0].pad===2,
    "Import preflight must preserve valid project data and banked samples while filtering unknown pattern order entries");
  const importedIds=prepared.data.pianoNotes.PATTERN_01[1].map(note=>note.id);
  check(importedIds.every(id=>/^[A-Za-z0-9_-]{1,120}$/.test(id))&&new Set(importedIds).size===importedIds.length,
    "Imported MIDI note identifiers must be safe for CSS selectors and unique within each PAD");
  let prototypeRejected=false;
  try{prepareImport(JSON.parse('{"format":"dirtyfingaz-zx1-project","formatVersion":1,"data":{"patterns":{"PATTERN_01":{},"__proto__":{"x":1}}},"samples":[]}'))}
  catch(error){prototypeRejected=error.code==="INVALID_INPUT"}
  check(prototypeRejected,"Import must reject dangerous object keys before data reaches Object.assign maps");
  let badChannelRejected=false;
  try{prepareImport({...validPayload,samples:[{...validPayload.samples[0],channels:[[0,1]]}]})}
  catch(error){badChannelRejected=error.code==="INVALID_INPUT"}
  check(badChannelRejected,"Import must reject sample channel lengths that do not match sample metadata");
  let duplicateRejected=false;
  try{prepareImport({...validPayload,samples:[validPayload.samples[0],validPayload.samples[0]]})}
  catch(error){duplicateRejected=error.code==="INVALID_INPUT"}
  check(duplicateRejected,"Import must reject duplicate bank/PAD sample identities");
  let invalidRangeRejected=false;
  try{prepareImport({...validPayload,samples:[{...validPayload.samples[0],range:{start:.9,end:.1}}]})}
  catch(error){invalidRangeRejected=error.code==="INVALID_INPUT"}
  check(invalidRangeRejected,"Import must reject invalid IN/OUT ranges");
}
check(engine.includes("let importedId=null,previousProjectId=currentProjectId,loadAttempted=false;")&&
  engine.includes("await assetStorage.deleteProject(importedId)"),
  "A failed project import must remove the partially written project and its banked samples");
check(engine.includes("let importedId=null,previousProjectId=currentProjectId,loadAttempted=false;")&&
  engine.includes("if(loadAttempted&&previousProjectId){try{await loadSession(previousProjectId)}"),
  "A failed project activation must restore the previously active project after rolling back the import");

/* AUD-015 · Expired requests must not execute after engine readiness */
const queueHelperStart=gui.indexOf("const removeQueuedRequest=requestId=>");
const queueHelperEnd=gui.indexOf("const sendPacket=packet=>",queueHelperStart);
check(queueHelperStart>=0&&queueHelperEnd>queueHelperStart,
  "GUI/engine bridge must expose queued-request removal");
if(queueHelperStart>=0&&queueHelperEnd>queueHelperStart){
  const queue=[],removeQueuedRequest=new Function("queue",gui.slice(queueHelperStart,queueHelperEnd)+";return removeQueuedRequest;")(queue);
  queue.push({requestId:"expired"},{requestId:"active"});
  check(removeQueuedRequest("expired")===true&&queue.length===1&&queue[0].requestId==="active"&&
    removeQueuedRequest("missing")===false,
    "A timed-out queued packet must be removed without disturbing other pending commands");
}
check(gui.includes("pending.delete(requestId);removeQueuedRequest(requestId)")&&
  gui.includes("dispatch(\"zp-engine-timeout\",{requestId,command})")&&
  gui.includes("if(!item)return;"),
  "Timed-out queued commands and late ACK/error responses must not dispatch stale results");
/* AUD-016 · User-facing error feedback and technical detail isolation */
const failureHelperStart=gui.indexOf("const zx1FailureText=detail=>");
const failureHelperEnd=gui.indexOf("const showZX1Failure=",failureHelperStart);
check(failureHelperStart>=0&&failureHelperEnd>failureHelperStart,
  "GUI must translate engine errors into concise user-facing status");
if(failureHelperStart>=0&&failureHelperEnd>failureHelperStart){
  const failureText=new Function(gui.slice(failureHelperStart,failureHelperEnd)+";return zx1FailureText;")();
  check(failureText({error:{code:"INVALID_INPUT",message:"internal detail"}})==="ERROR · VALOR NO VÁLIDO"&&
    failureText({error:{code:"SAMPLE_NOT_FOUND"}})==="ERROR · ELEMENTO NO DISPONIBLE"&&
    failureText({result:{error:{code:"MIC_UNAVAILABLE"}}})==="ERROR · AUDIO NO DISPONIBLE"&&
    failureText({error:{code:"CLIPBOARD_EMPTY"}})==="ERROR · PORTAPAPELES VACÍO"&&
    failureText({error:{code:"NO_EMPTY_PADS"}})==="ERROR · NO HAY PADS LIBRES"&&
    failureText({error:{code:"UNSUPPORTED"}})==="ERROR · FUNCIÓN NO DISPONIBLE"&&
    failureText({error:{code:"QuotaExceededError"}})==="ERROR · NO SE PUDO GUARDAR",
    "Engine error codes must map to safe and understandable LCD messages");
  check(failureText({error:{code:"SECRET_TOKEN",message:"private internal detail"}})==="ERROR · ACCIÓN NO DISPONIBLE",
    "Unknown technical messages must not be exposed in the LCD status");
}
check(gui.includes('showZX1Failure("ERROR · MOTOR NO RESPONDE")')&&
  gui.includes('showZX1Failure(zx1FailureText(ev.detail))')&&
  gui.includes('showZX1Failure(zx1FailureText(ev.detail))'),
  "Timeout and engine errors must reach the LCD status");
check(gui.includes('.zx1-value-feedback[data-kind="error"]')&&
  gui.includes('display.dataset.kind="error"')&&gui.includes('role="status" aria-live="polite"'),
  "Error feedback must be announced accessibly and visually distinguished without changing LCD geometry");

/* AUD-017 · Isolate corrupted stored samples during project recovery */
const storedSampleStart=engine.indexOf("function validateStoredSampleRecord(item){");
const storedSampleEnd=engine.indexOf('async function loadSession(projectId="current")',storedSampleStart);
check(storedSampleStart>=0&&storedSampleEnd>storedSampleStart,
  "Stored sample validation helper must exist before project restore");
if(storedSampleStart>=0&&storedSampleEnd>storedSampleStart){
  const validateStoredSample=new Function("BANKS",engine.slice(storedSampleStart,storedSampleEnd)+";return validateStoredSampleRecord;")(["A","B","C","D","E"]);
  const valid=validateStoredSample({bank:"C",pad:3,sampleRate:44100,length:4,
    channels:[new Float32Array(4),[0,.1,.2,.3]],range:{start:.1,end:.9},name:"SNARE"});
  check(valid?.bank==="C"&&valid.pad===3&&valid.range.start===.1&&valid.range.end===.9&&valid.name==="SNARE",
    "Valid banked sample records must remain restorable");
  check(validateStoredSample({bank:"Z",pad:3,sampleRate:44100,length:4,channels:[[0,0,0,0]]})===null,
    "Stored samples with an unknown bank must be isolated");
  check(validateStoredSample({bank:"A",pad:10,sampleRate:44100,length:4,channels:[[0,0,0,0]]})===null,
    "Stored samples outside PAD 1–9 must be isolated");
  check(validateStoredSample({bank:"A",pad:1,sampleRate:44100,length:4,channels:[[0,0]]})===null,
    "Stored sample channels with inconsistent lengths must be isolated");
  check(validateStoredSample({bank:"A",pad:1,sampleRate:44100,length:4,channels:Array.from({length:9},()=>[0,0,0,0])})===null,
    "Stored samples with unsupported channel counts must be isolated");
  check(validateStoredSample({bank:"A",pad:1,sampleRate:44100,length:4,channels:[[0,0,0,0]],range:{start:.9,end:.1}})===null,
    "Stored samples with invalid IN/OUT ranges must be isolated");
}
check(engine.includes("let skippedStoredSamples=0;")&&
  engine.includes("if(!valid){skippedStoredSamples++;")&&
  engine.includes("catch(error){skippedStoredSamples++;"),
  "A single damaged sample must not abort restoration of the complete project");
check(engine.includes('console.warn("Sample local omitido por metadata/canales inválidos"')&&
  engine.includes('skippedSamples:skippedStoredSamples'),
  "Skipped sample records must remain in storage and be reported in recovery diagnostics");
/* AUD-019 · Atomic project and banked-sample deletion */
const deleteStart=storage.indexOf("function deleteProject(projectId)");
const deleteEnd=storage.indexOf("root.DirtyfingazStorage",deleteStart);
check(deleteStart>=0&&deleteEnd>deleteStart,
  "Project delete implementation must exist");
if(deleteStart>=0&&deleteEnd>deleteStart){
  const state={projects:[{id:"target"},{id:"other"}],samples:[
    {projectId:"target",bank:"A",pad:1},{projectId:"target",bank:"E",pad:9},{projectId:"other",bank:"A",pad:1}
  ]};
  const transactions=[];
  const open=()=>Promise.resolve({transaction(names,mode){
    const tx={oncomplete:null,onerror:null,onabort:null};
    transactions.push({names,mode});
    tx.objectStore=name=>{
      if(name==="projects")return {delete(id){state.projects=state.projects.filter(item=>item.id!==id)}};
      if(name==="projectSamplesV3")return {openCursor(){
        const ordered=state.samples.slice(),request={result:null,onsuccess:null};let index=0;
        const advance=()=>{
          const item=ordered[index++];
          request.result=item?{
            value:item,
            delete(){state.samples=state.samples.filter(candidate=>candidate!==item)},
            continue(){queueMicrotask(advance)}
          }:null;
          if(request.onsuccess)request.onsuccess();
          if(!item)queueMicrotask(()=>tx.oncomplete?.());
        };
        queueMicrotask(advance);return request;
      }};
      throw new Error("Unexpected object store: "+name);
    };
    return tx;
  }});
  const removeProject=new Function("open","PROJECT_STORE","PROJECT_SAMPLE_STORE",
    storage.slice(deleteStart,deleteEnd)+";return deleteProject;")(open,"projects","projectSamplesV3");
  const removed=await removeProject("target");
  check(removed.deleted==="target"&&state.projects.length===1&&state.projects[0].id==="other"&&
    state.samples.length===1&&state.samples[0].projectId==="other",
    "Deleting a project must remove only its own banked samples while preserving other projects");
  check(transactions.length===1&&transactions[0].mode==="readwrite"&&
    transactions[0].names.includes("projects")&&transactions[0].names.includes("projectSamplesV3"),
    "Project metadata and its sample records must be deleted in one readwrite transaction");
  let recoveryProtected=false;try{await removeProject("current")}catch(error){recoveryProtected=/recuperación/.test(error.message)}
  check(recoveryProtected,"The current recovery project must remain protected from deletion");
}


/* AUD-020 · Do not switch active project until storage preflight succeeds */
const sessionStart=engine.indexOf('async function loadSession(projectId="current"){');
const projectListAt=engine.indexOf("await assetStorage.listProjects()",sessionStart);
const projectReadAt=engine.indexOf("await assetStorage.loadProject(targetProjectId)",sessionStart);
const sampleReadAt=engine.indexOf("await assetStorage.getProjectSamples(targetProjectId)",sessionStart);
const activeSwitchAt=engine.indexOf("currentProjectId=targetProjectId",sessionStart);
const nameSwitchAt=engine.indexOf("currentProjectName=targetProjectName",sessionStart);
const stateResetAt=engine.indexOf("resetPatterns();",sessionStart);
check(sessionStart>=0&&projectListAt>sessionStart&&projectReadAt>projectListAt&&
  sampleReadAt>projectReadAt&&activeSwitchAt>sampleReadAt&&nameSwitchAt>sampleReadAt&&
  stateResetAt>activeSwitchAt&&stateResetAt>nameSwitchAt,
  "Project metadata, data and samples must all load before switching identity or clearing active state");



/* AUD-021 · Production deployment target isolation */
const pagesWorkflow=read(".github/workflows/pages.yml");
check(pagesWorkflow.includes("workflow_dispatch:")&&!pagesWorkflow.includes("  push:")&&!pagesWorkflow.includes("branches: [main]"),
  "GitHub Pages deployment must remain manual-only; pushes to main must not publish automatically");
const wranglerConfig=JSON.parse(read("wrangler.jsonc"));
check(wranglerConfig.name==="dirtyfingaz-zx1",
  "Cloudflare production worker name must remain dirtyfingaz-zx1");


/* ZX1 · Contextual LCD STEP MENU contract */
const contextualMenuListener=gui.includes(`$('#lcdMenu')?.addEventListener('click',()=>{if(midContainer.classList.contains("step-sequencer-mode"))openStepMenu();else zpBridgeSend?.('creator.system.menu.open',{})});`);
check(contextualMenuListener,
  "LCD MENU must open STEP MENU only in active Step Sequencer mode and preserve SYSTEM MENU otherwise");
check(gui.includes("if(pianoMode)window.__zx1CloseStepMenu?.();") &&
  gui.includes("if(!active)window.__zx1CloseStepMenu?.();"),
  "Switching to Piano Roll or closing Pattern Edit must close the STEP MENU");
check(gui.includes("const stepMenu=document.createElement(\"div\")") &&
  gui.includes("function openStepMenu()") && gui.includes("window.__zx1OpenStepMenu=openStepMenu"),
  "The contextual STEP MENU must reuse the existing single menu instance");
const stepGridCssStart=gui.indexOf(".mid.step-sequencer-mode .grid-viewport{");
const stepGridCssEnd=gui.indexOf("}",stepGridCssStart);
const stepGridCss=stepGridCssStart>=0&&stepGridCssEnd>stepGridCssStart?gui.slice(stepGridCssStart,stepGridCssEnd):"";
check(gui.includes('const setPatternEditOpen=open=>')&&
  gui.includes('setPianoMode(false);')&&
  gui.includes("step-sequencer-mode',patternOpen&&!pianoMode)")&&
  stepGridCss.includes("display:block!important")&&stepGridCss.includes("min-height:0!important")&&
  stepGridCss.includes("flex:1 1 auto!important"),
  "Opening PATTERN EDIT must select Step mode and keep the grid viewport visible");
check(gui.includes('const corner=mk(\'em\',\'grid-corner\',\'PAD\')') &&
  gui.includes('for(let s=1;s<=16;s++)') && gui.includes('for(let pad=1;pad<=9;pad++)') &&
  gui.includes('for(let step=0;step<16;step++)'),
  "The LCD Step Sequencer must preserve one 9 PAD × 16 step grid");
check(gui.includes("noteCommand('creator.pattern.step.toggle',{step,padId})") &&
  engine.includes('runtime.register("creator.pattern.step.toggle"') &&
  engine.includes('parent.postMessage({type:"zp-engine-pattern-state"'),
  "The 9×16 LCD grid must toggle and render the real engine pattern state");
check(gui.includes('run("creator.clipboard.copy",{type:"sequencer-step",pad:padId,step})') &&
  gui.includes('run("creator.clipboard.paste",{pad:padId,step})') &&
  engine.includes('else if(type==="sequencer-step")'),
  "STEP MENU copy/paste must preserve the selected PAD and step through the engine clipboard contract");

/* AUD-022 · Main CI must validate without deploying */
const mainWorkflow=read(".github/workflows/ci.yml");
check(mainWorkflow.includes("name: ZX1 main CI")&&mainWorkflow.includes("branches: [main]")&&
  mainWorkflow.includes("node scripts/validate-zx1.mjs")&&
  !mainWorkflow.includes("pages: write")&&!mainWorkflow.includes("deploy-pages"),
  "Main must have a read-only CI workflow that validates the source without deploying");

check(gui.includes('id="zx1-piano-roll-crt-reference"') &&
  gui.includes('grid-template-columns:32px repeat(16,minmax(29px,1fr))!important') &&
  gui.includes('border-left:2px solid #ff3939!important') &&
  gui.includes('pianoGrid.style.minWidth=(520*zoom)'),
  "Piano Roll must preserve the reference CRT grid, glowing note treatment, red playhead and horizontal zoom");

/* Existing ZX1 full-bleed viewport contract */
check(gui.includes('id="zx1-full-bleed-viewport"') && gui.includes('width:auto!important') && gui.includes('max-width:none!important') && gui.includes('border:0!important') && gui.includes('box-shadow:none!important') &&
  gui.includes('const naturalWidth=430') && gui.includes('unit.style.setProperty("width",(availableWidth/Math.max(.2,scale))+"px","important")') && gui.includes('unit.style.setProperty("max-width","none","important")'),
  "mobile viewport must expand dynamically to the available width without the outer chassis frame");


/* AUDIO-ARCH-2026 · deterministic musical clock contract */
const clockSource=read("zx1-musical-clock.js");
const clockSandbox={};
vm.runInNewContext(clockSource,clockSandbox,{filename:"zx1-musical-clock.js"});
const clock=clockSandbox.ZX1MusicalClock;
check(!!clock&&clock.PPQ===960,"Audio clock must expose the 960-PPQ timing core");
check(clock.ticksForDivision("1/4")===960&&clock.ticksForDivision("1/8")===480&&
  clock.ticksForDivision("1/16")===240&&clock.ticksForDivision("1/32")===120,
  "Straight note divisions must map to correct integer PPQ ticks");
check(clock.ticksForDivision("1/8T")===320&&clock.ticksForDivision("1/16T")===160&&
  clock.ticksForDivision("1/8D")===720,
  "Triplet and dotted divisions must preserve exact PPQ timing");
check(clock.ticksPerBeat("6/8")===480&&clock.ticksPerBar("6/8")===2880&&
  clock.ticksPerBar("4/4")===3840&&clock.beatStartTick(0,1,"6/8")===480,
  "Meter model must derive beat/bar ticks from numerator and denominator");
check(Math.abs(clock.secondsForDivision(120,"1/16")-.125)<1e-10&&
  Math.abs(clock.secondsForDivision(90,"1/16")-1/6)<1e-10&&
  Math.abs(clock.tickAtSeconds(clock.secondsForDivision(120,"1/16"),120)-240)<1e-8,
  "BPM/tick conversion must remain deterministic without millisecond rounding");
check(Math.abs(clock.swingOffsetTicks(1,240,.67)-81.6)<1e-8&&
  clock.swingOffsetTicks(0,240,.67)===0,
  "Swing must offset off-beat subdivisions without shifting downbeats");
let invalidMeterRejected=false;
try{clock.parseMeter("4/5")}catch(error){invalidMeterRejected=true}
check(invalidMeterRejected,"Unsupported time signatures must be rejected");
check(engine.includes('<script src="./zx1-musical-clock.js"></script>')&&
  engine.includes('ZX1MusicalClock.secondsForDivision(bpm,"1/16")')&&
  !engine.includes("60/bpm/4"),
  "Creator transport, recording and offline render must use the shared PPQ division function");

if (errors.length) {
  console.error("\nVALIDATION FAILED");
  for (const error of errors) console.error(" -", error);
  process.exitCode = 1;
} else {
  console.log("ZX1 survey contracts OK:", registry.utilitySystem.groups.length, "UTILITY groups");
}

/* AGENT-A01 · opaque interaction and eight-direction resize contract */
const agentCss = read("zp-agent.css");
check(agentCss.includes("#zp-agent-window,#zp-agent-window.engaged") && agentCss.includes("opacity:1!important") && agentCss.includes("#zp-agent-window.idle-resting"), "AGENT-A01: agent window must remain fully opaque in every interaction/idle state");
check(agentSource.includes("const resizeDirections=[\"n\",\"s\",\"e\",\"w\",\"ne\",\"nw\",\"se\",\"sw\"]") && agentSource.includes("zx1.agent.geometry.v1") && agentSource.includes("function restoreAgentGeometry()"), "AGENT-A01: agent window must resize from all edges/corners and persist geometry locally");

/* AGENT-A02 · local command memory contract */
check(agentSource.includes("zx1.agent.commands.v1") && agentSource.includes("function renderCommandMemory()") && agentSource.includes("commandItems.push") && agentSource.includes("data-command-view") && agentSource.includes("window.confirm("), "AGENT-A02: command memory must persist locally and expose CRUD, filters and delete confirmation");
check(agentSource.includes("Object.entries(actions).forEach") && agentSource.includes("runAction(item.actionId)"), "AGENT-A02: saved commands must bind only to registered allowlisted actions");

/* AGENT-A03 · bank commands must target the bank selector, not the pattern selector */
for (const bank of ["A","B","C","D","E"]) check(agentSource.includes(`"bank.${bank}":{label:"Seleccionar banco ${bank}",risk:"low",run:()=>send("creator.bank.select",{bank:"${bank}"})}`), "AGENT-A03: bank "+bank+" command must call creator.bank.select");
