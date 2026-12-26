(()=>{
  if(!window.harborNativeHome)return;
  const ambience=new Audio("tavern.wav");ambience.preload="auto";ambience.loop=true;ambience.volume=.82;
  const click=new Audio("ui_press.wav");click.preload="auto";click.volume=.65;
  let muted=false,active=true,pending=false;
  const canPlay=()=>active&&!document.hidden&&!muted;
  function resume(){
    if(!canPlay()||!ambience.paused||pending)return;
    pending=true;
    try{Promise.resolve(ambience.play()).catch(()=>{}).finally(()=>{pending=false;if(!canPlay())ambience.pause()})}catch{pending=false}
  }
  function stop(){ambience.pause();click.pause();}
  window.harborAudio={
    setMuted(v){muted=!!v;if(muted)stop();else resume()},
    tap(){if(!canPlay())return;try{click.currentTime=0;Promise.resolve(click.play()).catch(()=>{})}catch{};resume()},
    background(){active=false;stop()},
    foreground(){active=true;resume()}
  };
  // Native WebView allows autoplay. Strict webviews get a retry on real gestures.
  for(const name of ["pointerdown","touchstart","keydown"])document.addEventListener(name,resume,{capture:true,passive:true});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();else resume()});
  window.addEventListener("pagehide",stop);
})();
