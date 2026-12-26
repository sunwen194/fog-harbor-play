// Fog Harbor web voice: browser capture/playback without depending on Godot's audio worklet.
(() => {
 const native=window.MobileBridge&&typeof window.MobileBridge.startMic==='function'?window.MobileBridge:null;
 let nativeStarted=false;
 function status(){
  if(nativeStarted){
   try{const current=native.micStatus();if(current!=='idle')stats.permission=state=current;}
   catch{stats.permission=state='busy'}
  }
  return state
 }
 const RATE=16000,SAMPLES=320,FRAME_BYTES=640;
 let ctx,stream,source,processor,silent,captureEpoch=0,state='idle',queue=[];
 let sum=0,count=0,phase=0,pos=0,peak=0,frame=new Int16Array(SAMPLES);
 const lanes=new Map(),stats={captured:0,queued:0,played:0,received:0,lastPeak:0,permission:'idle'};
 function ensure(){
  if(!ctx){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ctx=new C({latencyHint:'interactive'});}
  if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});
  return ctx;
 }
 function unlock(){try{ensure()}catch{}}
 // User gesture is enough to enable output; this never opens the microphone.
 window.addEventListener('pointerdown',unlock,true);
 window.addEventListener('touchstart',unlock,{capture:true,passive:true});
 window.addEventListener('keydown',unlock,true);
 function clearCapture(){
  if(processor){processor.onaudioprocess=null;try{processor.disconnect()}catch{}}
  if(source)try{source.disconnect()}catch{}
  if(silent)try{silent.disconnect()}catch{}
  if(stream)for(const track of stream.getTracks())track.stop();
  processor=source=silent=stream=null;queue=[];sum=count=phase=pos=peak=0;frame=new Int16Array(SAMPLES);
 }
 function encode(samples){const bytes=new Uint8Array(FRAME_BYTES),v=new DataView(bytes.buffer);for(let i=0;i<SAMPLES;i++)v.setInt16(i*2,samples[i],true);return btoa(String.fromCharCode(...bytes))}
 function capture(event){
  if(state!=='active'||!ctx)return;
  const data=event.inputBuffer.getChannelData(0), hz=event.inputBuffer.sampleRate||ctx.sampleRate;
  for(let i=0;i<data.length;i++){
    sum+=data[i];count++;phase+=RATE;
    if(phase<hz)continue;
    const value=Math.max(-1,Math.min(1,sum/Math.max(1,count)));phase-=hz;sum=count=0;
    peak=Math.max(peak,Math.abs(value)); frame[pos++]=Math.round(value*32767);
    if(pos===SAMPLES){
      stats.captured++;stats.lastPeak=peak;
      queue.push([encode(frame),peak]);if(queue.length>15)queue.shift();
      pos=0;peak=0;
    }
  }
 }
 async function startCapture(){
  const mine=++captureEpoch;clearCapture();
  state='requesting';stats.permission=state;
  try{
   if(native){
    unlock();nativeStarted=true;native.startMic();return;
   }
   const a=ensure();
   if(!window.isSecureContext){state=stats.permission='insecure';return}
   if(!a||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw Error('capture_unavailable');
   let mic;
   try{mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false})}
   catch(e){
    if(mine!==captureEpoch||!['OverconstrainedError','NotReadableError','AbortError','TypeError'].includes(e.name))throw e;
    mic=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
   }
   if(mine!==captureEpoch){mic.getTracks().forEach(t=>t.stop());return;}
   stream=mic;
   source=a.createMediaStreamSource(stream);
   processor=a.createScriptProcessor(1024,1,1);
   silent=a.createGain();silent.gain.value=0;
   processor.onaudioprocess=capture;source.connect(processor);processor.connect(silent);silent.connect(a.destination);
   state='active';stats.permission=state;
   for(const track of stream.getAudioTracks())track.onended=()=>{if(mine===captureEpoch){clearCapture();state='unavailable';stats.permission=state}};
   await a.resume().catch(()=>{});
  }catch(err){
   if(mine!==captureEpoch)return;
   clearCapture();state=({NotAllowedError:'denied',PermissionDeniedError:'denied',SecurityError:'denied',NotReadableError:'busy',NotFoundError:'missing',AbortError:'busy'})[err?.name]||'unavailable';
   stats.permission=state;
  }
 }
 function stopCapture(){captureEpoch++;if(nativeStarted){nativeStarted=false;try{native.stopMic()}catch{}}clearCapture();state='idle';stats.permission=state;}
 function drop(id){
  const lane=lanes.get(String(id));
  if(lane)for(const node of lane.nodes){try{node.stop()}catch{}try{node.disconnect()}catch{}}
  lanes.delete(String(id));
 }
 function play(id,text,gain){
  try{
   const a=ensure();if(!a||a.state!=='running')return false;
   const raw=atob(String(text));if(raw.length!==FRAME_BYTES)return false;
   const buffer=a.createBuffer(1,SAMPLES,RATE),samples=buffer.getChannelData(0);
   const level=Math.max(0,Math.min(2,Number(gain)||0));
   for(let i=0;i<SAMPLES;i++){const n=raw.charCodeAt(2*i)|(raw.charCodeAt(2*i+1)<<8);samples[i]=Math.max(-1,Math.min(1,((n&32768)?n-65536:n)*level/32768));}
   stats.received++;
   const key=String(id);let lane=lanes.get(key);
   if(!lane){lane={next:a.currentTime+0.045,nodes:new Set()};lanes.set(key,lane);}
   if(lane.next>a.currentTime+0.28)return false;
   if(lane.next<a.currentTime+0.005)lane.next=a.currentTime+0.04;
   const node=a.createBufferSource();node.buffer=buffer;node.connect(a.destination);
   lane.nodes.add(node);node.onended=()=>{lane.nodes.delete(node);try{node.disconnect()}catch{};stats.played++;};
   node.start(lane.next);lane.next+=buffer.duration;stats.queued++;return true;
  }catch{return false}
 }
 window.harborVoice={
   unlock,startCapture,stopCapture,status,
   drain(){
    if(nativeStarted){
     try{
      const raw=native.readMic(),batch=JSON.parse(raw);
      stats.captured+=batch.length;if(batch.length)stats.lastPeak=batch[batch.length-1][1];
      return raw
     }catch{stopCapture();stats.permission=state='busy';return '[]'}
    }
    const q=queue;queue=[];return JSON.stringify(q)},
   play,drop,dropAll(){for(const id of Array.from(lanes.keys()))drop(id)},
   diagnostics(){return JSON.stringify({...stats,backend:native?'android':'web',context:ctx?ctx.state:'none',lanes:lanes.size})}
 };
 // Stop sending mic when an app page is left or put into the background; no auto mic on return.
 window.addEventListener('pagehide',()=>{stopCapture();window.harborVoice.dropAll()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(state==='active'||(state==='requesting'&&!nativeStarted))){stopCapture();state='paused';stats.permission=state}});
})();
