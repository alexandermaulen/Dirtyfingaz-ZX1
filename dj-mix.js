(()=> {
 "use strict";
 const $=id=>document.getElementById(id);
 const decks={
  A:{audio:$("djAudioA"),source:null,gain:null,url:null},
  B:{audio:$("djAudioB"),source:null,gain:null,url:null}
 };
 let mode="ALONE",role="A",audioContext=null,masterGain=null,sendDestination=null,remoteGain=null,remoteSource=null,peer=null,dataChannel=null;
 let fader=.5,origin=Math.random().toString(36).slice(2),lastStamp=0,lastOrigin="",connected=false;
 const status=$("djPeerStatus"),peerState=$("djPeerState"),faderInput=$("djFader");
 const clamp=n=>Math.max(0,Math.min(1,Number(n)||0));
 const fmt=n=>{if(!Number.isFinite(n))return"00:00";const m=Math.floor(n/60),s=Math.floor(n%60);return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")};
 function note(message){if(status)status.textContent=message}
 function setPeerState(message){if(peerState)peerState.textContent=message}
 function ensureAudio(){
  if(audioContext)return;
  const C=window.AudioContext||window.webkitAudioContext;
  if(!C){note("AUDIO WEB NO DISPONIBLE EN ESTE NAVEGADOR");return}
  audioContext=new C();masterGain=audioContext.createGain();masterGain.gain.value=.92;masterGain.connect(audioContext.destination);
  sendDestination=audioContext.createMediaStreamDestination();remoteGain=audioContext.createGain();remoteGain.gain.value=0;remoteGain.connect(masterGain);
  Object.entries(decks).forEach(([key,d])=>{d.source=audioContext.createMediaElementSource(d.audio);d.gain=audioContext.createGain();d.source.connect(d.gain);d.gain.connect(masterGain)});
  applyGains();
 }
 async function resumeAudio(){ensureAudio();if(audioContext&&audioContext.state!=="running")await audioContext.resume()}
 function applyGains(){
  if(!audioContext)return;
  const a=Math.cos(fader*Math.PI/2),b=Math.sin(fader*Math.PI/2);
  if(mode==="ALONE"){
   decks.A.gain.gain.setTargetAtTime(a,audioContext.currentTime,.018);
   decks.B.gain.gain.setTargetAtTime(b,audioContext.currentTime,.018);
   remoteGain.gain.setTargetAtTime(0,audioContext.currentTime,.018);
  }else{
   const local=role==="A"?a:b,remote=role==="A"?b:a;
   decks[role].gain.gain.setTargetAtTime(local,audioContext.currentTime,.018);
   decks[role==="A"?"B":"A"].gain.gain.setTargetAtTime(0,audioContext.currentTime,.018);
   remoteGain.gain.setTargetAtTime(remote,audioContext.currentTime,.018);
  }
 }
 function renderFader(){faderInput.value=String(Math.round(fader*100));$("djFaderOutput").textContent=Math.round((1-fader)*100)+"% A / "+Math.round(fader*100)+"% B";applyGains()}
 function sendFader(){
  if(!dataChannel||dataChannel.readyState!=="open")return;
  const stamp=Date.now();lastStamp=stamp;lastOrigin=origin;
  dataChannel.send(JSON.stringify({type:"crossfader",value:fader,stamp,origin}));
 }
 function setFader(value,remote=false,stamp=Date.now(),remoteOrigin=""){
  fader=clamp(value);renderFader();
  if(remote){lastStamp=stamp;lastOrigin=remoteOrigin}
  else if(mode==="AMIGO")sendFader();
 }
 function setRole(next){
  if(peer)return;
  role=next==="B"?"B":"A";$("djDecks").dataset.localRole=role;
  document.querySelectorAll("[data-dj-role]").forEach(b=>b.classList.toggle("active",b.dataset.djRole===role));
  $("djLocalRole").textContent="ESTE TELÉFONO · DECK "+role;
  applyGains();
 }
 function setMode(next){
  mode=next==="AMIGO"?"AMIGO":"ALONE";
  document.querySelectorAll("[data-dj-mode]").forEach(b=>b.classList.toggle("active",b.dataset.djMode===mode));
  $("djDecks").classList.toggle("amigo",mode==="AMIGO");
  $("djPeer").hidden=mode!=="AMIGO";$("djRole").hidden=mode!=="AMIGO";
  $("djFaderCaption").textContent=mode==="ALONE"?"MEZCLA LOCAL · A Y B EN ESTE TELÉFONO":connected?"FADER COMPARTIDO · SINCRONIZADO":"CONECTA EL OTRO TELÉFONO PARA HABILITAR EL FADER";
  faderInput.disabled=mode==="AMIGO"&&!connected;
  if(mode==="AMIGO"){setRole(role);if(!connected)setPeerState("SIN ENLACE")}
  else if(peer){disconnectPeer()}
  renderFader();
 }
 function disconnectPeer(){
  try{dataChannel?.close()}catch(e){}
  try{peer?.close()}catch(e){}
  dataChannel=null;peer=null;connected=false;document.querySelectorAll("[data-dj-role]").forEach(b=>b.disabled=false);
  if(remoteSource){try{remoteSource.disconnect()}catch(e){}remoteSource=null}
  if(remoteGain&&audioContext)remoteGain.gain.setTargetAtTime(0,audioContext.currentTime,.02);
  faderInput.disabled=mode==="AMIGO";setPeerState("DESCONECTADO");$("djFaderCaption").textContent=mode==="AMIGO"?"CONECTA EL OTRO TELÉFONO PARA HABILITAR EL FADER":"MEZCLA LOCAL · A Y B EN ESTE TELÉFONO";
 }
 function setConnected(value){
  connected=value;faderInput.disabled=mode==="AMIGO"&&!connected;
  setPeerState(value?"● CONECTADO":"○ "+(peer?.connectionState||"DESCONECTADO"));
  $("djFaderCaption").textContent=value?"FADER COMPARTIDO · SINCRONIZADO":"CONECTA EL OTRO TELÉFONO PARA HABILITAR EL FADER";
  if(value&&dataChannel?.readyState==="open")sendFader();
 }
 function setupDataChannel(channel){
  dataChannel=channel;
  channel.onopen=()=>{setConnected(true);sendFader();note("ENLACE P2P ACTIVO · FADER COMPARTIDO")};
  channel.onclose=()=>{setConnected(false);note("ENLACE CERRADO · VUELVE A EMPAREJAR")};
  channel.onerror=()=>note("ERROR EN CANAL DE CONTROL");
  channel.onmessage=event=>{
   let msg;try{msg=JSON.parse(event.data)}catch(e){return}
   if(msg.type!=="crossfader"||!Number.isFinite(Number(msg.value)))return;
   const stamp=Number(msg.stamp)||0,remoteOrigin=String(msg.origin||"");
   if(stamp>lastStamp||(stamp===lastStamp&&remoteOrigin>lastOrigin))setFader(msg.value,true,stamp,remoteOrigin);
  };
 }
 async function waitForIce(pc){
  if(pc.iceGatheringState==="complete")return;
  await new Promise(resolve=>{
   let done=false;const finish=()=>{if(done)return;done=true;pc.removeEventListener("icegatheringstatechange",check);resolve()};
   const check=()=>{if(pc.iceGatheringState==="complete")finish()};
   pc.addEventListener("icegatheringstatechange",check);setTimeout(finish,14000);
  });
 }
 function encode(value){return btoa(unescape(encodeURIComponent(JSON.stringify(value))))}
 function decode(value){return JSON.parse(decodeURIComponent(escape(atob(value.trim()))))}
 function newPeer(){
  ensureAudio();
  if(!audioContext)throw new Error("Audio Web no disponible");
  const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});document.querySelectorAll("[data-dj-role]").forEach(b=>b.disabled=true);
  pc.ontrack=event=>{
   if(remoteSource){try{remoteSource.disconnect()}catch(e){}}
   const stream=event.streams?.[0];if(!stream)return;
   remoteSource=audioContext.createMediaStreamSource(stream);remoteSource.connect(remoteGain);
   note("AUDIO DEL OTRO DECK RECIBIDO");
  };
  pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")setConnected(true);else if(["failed","disconnected","closed"].includes(pc.connectionState))setConnected(false)};
  pc.ondatachannel=event=>setupDataChannel(event.channel);
  return pc;
 }
 function addLocalAudioTrack(pc){
  const d=decks[role];if(!d.source||!d.audio.src)throw new Error("Carga una pista en este teléfono antes de crear el enlace");
  d.source.connect(sendDestination);
  pc.addTrack(sendDestination.stream.getAudioTracks()[0],sendDestination.stream);
 }
 async function createInvite(){
  try{
   if(!decks[role].audio.src)throw new Error("Carga una pista en el deck asignado antes de crear el enlace");
   await resumeAudio();disconnectPeer();peer=newPeer();dataChannel=peer.createDataChannel("zx1-dj-control");setupDataChannel(dataChannel);addLocalAudioTrack(peer);
   const offer=await peer.createOffer();await peer.setLocalDescription(offer);await waitForIce(peer);
   $("djCodeOutput").value=encode({kind:"ZX1-DJ-OFFER",role,sdp:peer.localDescription});
   note("INVITACIÓN CREADA · CÓPIALA Y ENVÍALA A TU AMIGO");setPeerState("ESPERANDO RESPUESTA");
  }catch(error){note("NO SE PUDO CREAR: "+error.message)}
 }
 async function acceptInvite(){
  try{
   await resumeAudio();const invite=decode($("djCodeInput").value);
   if(invite.kind!=="ZX1-DJ-OFFER"||!invite.sdp)throw new Error("El código no es una invitación ZX1 válida");
   if(!decks[invite.role==="A"?"B":"A"].audio.src)throw new Error("Carga una pista en el deck asignado antes de aceptar la invitación");
   disconnectPeer();setRole(invite.role==="A"?"B":"A");peer=newPeer();addLocalAudioTrack(peer);
   await peer.setRemoteDescription(invite.sdp);const answer=await peer.createAnswer();await peer.setLocalDescription(answer);await waitForIce(peer);
   $("djCodeOutput").value=encode({kind:"ZX1-DJ-ANSWER",sdp:peer.localDescription});
   note("RESPUESTA CREADA · ENVÍALA AL TELÉFONO QUE GENERÓ LA INVITACIÓN");setPeerState("ESPERANDO CONEXIÓN");
  }catch(error){note("NO SE PUDO UNIR: "+error.message)}
 }
 let hardwareSelectedDeck="A";
 const hardwareScratchWasPlaying={A:false,B:false};
 function hardwareState(){const state={fader,mode,connected,decks:{}};Object.entries(decks).forEach(([key,d])=>{state.decks[key]={loaded:!!d.audio.src,playing:!d.audio.paused,currentTime:Number(d.audio.currentTime)||0,duration:Number(d.audio.duration)||0,name:$("djName"+key)?.textContent||"SIN PISTA"}});return state}
 function publishHardwareState(){const frame=$("mixer-frame");if(frame?.contentWindow)frame.contentWindow.postMessage({type:"zx1-djmix-state",state:hardwareState()},location.origin)}
 async function hardwarePlay(key){const d=decks[key];if(!d?.audio.src){note("CARGA UNA PISTA EN DECK "+key);publishHardwareState();return}try{await resumeAudio();await d.audio.play();$("djPlay"+key).textContent="PAUSE";$("djPlatter"+key).classList.add("playing");publishHardwareState()}catch(error){note("NO SE PUDO REPRODUCIR: "+error.message)}}
 function hardwarePause(key){const d=decks[key];if(!d)return;d.audio.pause();$("djPlay"+key).textContent="PLAY";$("djPlatter"+key).classList.remove("playing");publishHardwareState()}
 function hardwareCue(key){const d=decks[key];if(!d?.audio.src){note("CARGA UNA PISTA EN DECK "+key);return}d.audio.pause();d.audio.currentTime=0;$("djPlay"+key).textContent="PLAY";$("djPlatter"+key).classList.remove("playing");publishHardwareState()}
 function hardwareScratchStart(key){const d=decks[key];if(!d?.audio.src)return;hardwareScratchWasPlaying[key]=!d.audio.paused;d.audio.pause();$("djPlay"+key).textContent="PLAY";$("djPlatter"+key).classList.remove("playing")}
 function hardwareScratch(key,delta){const d=decks[key];if(!d?.audio.src||!Number.isFinite(delta))return;const max=Number.isFinite(d.audio.duration)?d.audio.duration:Math.max(0,d.audio.currentTime+delta);d.audio.currentTime=Math.max(0,Math.min(max,d.audio.currentTime+delta));publishHardwareState()}
 async function hardwareScratchEnd(key){if(!hardwareScratchWasPlaying[key]){publishHardwareState();return}hardwareScratchWasPlaying[key]=false;await hardwarePlay(key)}
 function hardwareLoadFile(key,file){const d=decks[key];if(!d||!file)return;if(d.url)URL.revokeObjectURL(d.url);d.url=URL.createObjectURL(file);d.audio.src=d.url;d.audio.load();$("djName"+key).textContent=file.name||"AUDIO CARGADO";note("PISTA CARGADA EN DECK "+key);publishHardwareState()}\n window.ZX1DJMixHardware={state:publishHardwareState,select:key=>{hardwareSelectedDeck=key==="B"?"B":"A";publishHardwareState()},loadFile:hardwareLoadFile,play:hardwarePlay,pause:hardwarePause,cue:hardwareCue,scratchStart:hardwareScratchStart,scratch:hardwareScratch,scratchEnd:hardwareScratchEnd,setFader:value=>{setFader(value);publishHardwareState()}};
 async function connectAnswer(){
  try{
   const answer=decode($("djCodeInput").value);
   if(answer.kind!=="ZX1-DJ-ANSWER"||!answer.sdp)throw new Error("El código no es una respuesta ZX1 válida");
   if(!peer)throw new Error("Primero crea una invitación en este teléfono");
   await peer.setRemoteDescription(answer.sdp);note("RESPUESTA APLICADA · NEGOCIANDO ENLACE");
  }catch(error){note("NO SE PUDO CONECTAR: "+error.message)}
 }
 document.querySelectorAll("[data-dj-mode]").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.djMode)));
 document.querySelectorAll("[data-dj-role]").forEach(b=>b.addEventListener("click",()=>setRole(b.dataset.djRole)));
 faderInput.addEventListener("input",()=>setFader(Number(faderInput.value)/100));
 $("djCreateInvite").addEventListener("click",createInvite);
 $("djAcceptInvite").addEventListener("click",acceptInvite);
 $("djConnectAnswer").addEventListener("click",connectAnswer);
 $("djCopyCode").addEventListener("click",async()=>{
  const value=$("djCodeOutput").value;if(!value){note("NO HAY CÓDIGO PARA COPIAR");return}
  try{await navigator.clipboard.writeText(value);note("CÓDIGO COPIADO")}catch(e){$("djCodeOutput").focus();$("djCodeOutput").select();note("SELECCIONA Y COPIA EL CÓDIGO")}
 });
 $("djHangup").addEventListener("click",()=>{disconnectPeer();note("ENLACE CERRADO POR ESTE TELÉFONO")});
 Object.entries(decks).forEach(([key,d])=>{
  const load=$("djLoad"+key),file=$("djFile"+key),play=$("djPlay"+key),cue=$("djCue"+key),platter=$("djPlatter"+key);
  load.addEventListener("click",()=>file.click());
  file.addEventListener("change",()=>{
   const f=file.files?.[0];if(!f)return;
   if(d.url)URL.revokeObjectURL(d.url);d.url=URL.createObjectURL(f);d.audio.src=d.url;d.audio.load();
   $("djName"+key).textContent=f.name;note("PISTA CARGADA EN DECK "+key);publishHardwareState();
  });
  d.audio.addEventListener("loadedmetadata",()=>{$("djTime"+key).textContent="00:00 / "+fmt(d.audio.duration);publishHardwareState()});
  d.audio.addEventListener("timeupdate",()=>{$("djTime"+key).textContent=fmt(d.audio.currentTime)+" / "+fmt(d.audio.duration);if(key===hardwareSelectedDeck)publishHardwareState()});
  d.audio.addEventListener("ended",()=>{play.textContent="PLAY";platter.classList.remove("playing");publishHardwareState()});
  play.addEventListener("click",async()=>{
   if(!d.audio.src){note("CARGA UN ARCHIVO DE AUDIO EN DECK "+key);return}
   try{await resumeAudio();if(d.audio.paused){await d.audio.play();play.textContent="PAUSE";platter.classList.add("playing")}else{d.audio.pause();play.textContent="PLAY";platter.classList.remove("playing")}}
   catch(error){note("NO SE PUDO REPRODUCIR: "+error.message)}
  });
  cue.addEventListener("click",()=>{d.audio.currentTime=0;d.audio.pause();play.textContent="PLAY";platter.classList.remove("playing")});
 });
 setMode("ALONE");renderFader();publishHardwareState();
 window.addEventListener("pagehide",()=>{disconnectPeer();Object.values(decks).forEach(d=>{d.audio.pause();if(d.url)URL.revokeObjectURL(d.url)})});
})();