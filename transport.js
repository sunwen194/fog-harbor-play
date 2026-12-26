// Photon keeps the same actor for a suspended device. Keep Godot's peer alive
// during that window so RPC ids, seats and private hands do not change.
(()=>{
 let session=null,queue=[],primeKey='',audioCount=0;
 const hidden=()=>typeof document!=='undefined'&&!window.nativeCommand&&document.hidden;
 const blocked=()=>hidden()||(typeof navigator!=='undefined'&&navigator.onLine===false);
 function push(...e){
  if(queue.length<900)queue.push(e);
  else if(session&&!session.failed){session.failed=true;queue=[['error','网络拥堵，请重新连接']]}
 }
 function dispose(c,leave=false){
  if(!c)return;
  try{
   if(leave&&c.isJoinedToRoom()){
    c.raiseEvent(59,1);c.leaveRoom();setTimeout(()=>{try{c.disconnect()}catch{}},300)
   }else c.disconnect()
  }catch{try{c.disconnect()}catch{}}
 }
 function close(){
  const s=session;session=null;primeKey='';queue=[];audioCount=0;
  if(s){clearTimeout(s.timer);clearTimeout(s.watch);dispose(s.c,!s.failed)}
 }
 const valid=(s,c)=>session===s&&!s.failed&&s.c===c;
 function end(s,reason){
  if(session!==s||s.failed)return;
  s.failed=true;clearTimeout(s.watch);clearTimeout(s.timer);push('error',reason)
 }
 function notify(s){
  const msg=s.recovering?'连接中断，正在恢复原座位…':s.hostAway?'房主暂离，等待回来…':'';
  if(s.banner!==msg){push('status',msg);s.banner=msg}
 }
 function repair(s){
  if(session!==s||!s.me||s.failed||s.dialing)return;
  clearTimeout(s.timer);
  if(blocked())return;
  if(s.attempt>=10)return end(s,'原房间暂时无法恢复，请重新进入');
  s.attempt++;s.dialing=true;
  const c=s.c;
  s.watch=setTimeout(()=>down(s,s.c),12500);
  if(s.attempt===1&&c?.reconnectAndRejoin){
   try{
    s.fast=true;
    if(c.reconnectAndRejoin())return
   }catch{}
   finally{s.fast=false}
  }
  dial(s,true)
 }
 function down(s,c){
  if(!valid(s,c)||s.fast||s.retryPending)return;
  clearTimeout(s.watch);
  if(!s.me)return end(s,'网络连接中断，请检查网络或切换节点');
  s.recovering=true;s.live=false;s.dialing=false;s.retryPending=true;notify(s);
  s.timer=setTimeout(()=>{s.retryPending=false;repair(s)},[350,900,1800,3000][Math.min(3,s.attempt)])
 }
 function refresh(s){
  if(!s.live||s.failed)return;
  if(s.owner)push('refresh',0);
  else s.c.raiseEvent(58,1,{targetActors:[1]})
 }
 function joined(s,c){
  const id=c.myActor().actorNr;
  if((s.me&&id!==s.me)||(s.owner&&id!==1))return end(s,'原座位已失效，请重新加入房间');
  clearTimeout(s.timer);clearTimeout(s.watch);
  const resumed=!!s.me;
  s.live=true;s.me=id;s.attempt=0;s.dialing=false;s.retryPending=false;s.recovering=false;
  s.user=c.getUserId?.()||s.user;s.lastProbe=0;
  if(!resumed){push('ready',id);if(!s.owner)push('join',1)}
  if(s.owner){
   const actors=c.myRoomActorsArray?.()||[];
   const now=new Set(actors.map(a=>a.actorNr).filter(i=>i>1));
   if(resumed)for(const prev of s.peers)if(!now.has(prev))push('leave',prev);
   for(const nr of now)if(!s.peers.has(nr))push('join',nr);
   s.peers=now;
  }else{
   const host=c.myRoomActors?.()[1];
   s.hostAway=!!host?.isSuspended?.()
  }
  notify(s);
  if(resumed){push('restored',id);refresh(s)}
 }
 function dial(s,resume){
  const L=Photon.LoadBalancing.LoadBalancingClient;
  const old=s.c,c=s.c=new L(Photon.ConnectionProtocol.Wss,s.app,'FogHarbor.5');
  dispose(old);
  if(s.user)c.setUserId(s.user);
  c.onStateChange=state=>{
   if(!valid(s,c))return;
   if(state===L.State.JoinedLobby){
    if(resume)c.joinRoom(s.room,{rejoin:true});
    else if(s.owner)c.createRoom(s.room,{maxPlayers:4,isVisible:false,isOpen:true,playerTTL:120000,emptyRoomLiveTime:60000});
    else c.joinRoom(s.room)
   }
   if(state===L.State.Joined&&!s.live)joined(s,c);
   if(state===L.State.Error||state===L.State.Disconnected)down(s,c)
  };
  c.onActorJoin=a=>{
   if(!valid(s,c)||!s.live)return;
   if(s.owner&&a.actorNr>1){
    const known=s.peers.has(a.actorNr);s.peers.add(a.actorNr);
    push(known?'refresh':'join',a.actorNr)
   }else if(!s.owner&&a.actorNr===1){s.hostAway=false;notify(s);refresh(s)}
  };
  c.onActorSuspend=a=>{
   if(!valid(s,c)||!s.live)return;
   if(!s.owner&&a.actorNr===1){s.hostAway=true;notify(s)}
   if(s.owner&&a.actorNr>1)push('away',a.actorNr)
  };
  c.onActorLeave=(a,cleanup)=>{
   if(!valid(s,c)||cleanup||!s.live)return;
   if(!s.owner&&a.actorNr===1)end(s,'房主已经离开');
   if(s.owner&&s.peers.delete(a.actorNr))push('leave',a.actorNr)
  };
  c.onEvent=(code,data,id)=>{
   if(!valid(s,c)||!s.live||(s.owner?id===1:id!==1))return;
   if(code===54&&typeof data==='string'&&data.length<90000)push('packet',id,data);
   if(code===57&&!hidden()&&audioCount<28&&typeof data==='string'&&data.length<1300){audioCount++;push('packet',id,data)}
   if(code===55&&!s.owner)end(s,'房间拒绝了加入请求');
   if(code===58&&s.owner&&s.peers.has(id)&&(!s.probes[id]||Date.now()-s.probes[id]>700)){s.probes[id]=Date.now();push('refresh',id)}
   if(code===59){
    if(!s.owner)end(s,'房主已解散房间');
    else if(s.peers.delete(id))push('leave',id)
   }
   if(code===60&&!s.owner){s.hostAway=!!data;notify(s);if(!s.hostAway)refresh(s)}
  };
  c.onError=(code,msg)=>{
   if(!valid(s,c))return;
   if(String(msg).includes('Regions mismatch'))return end(s,'该地区暂不可用，请换节点开房');
   down(s,c)
  };
  c.onOperationResponse=(code,_msg,operation)=>{
   if(!code||!valid(s,c))return;
   if(s.me&&![32758,32748,32747].includes(code))return down(s,c);
   const reasons={32758:'房间不存在或已关闭，请确认双方版本一致',32765:'房间已满',32764:'房间已经关闭',32748:'原座位已失效，请重新加入',32767:'该节点暂不可用'};
   end(s,reasons[code]||('Photon 请求失败 '+operation+' / '+code))
  };
  Photon.setOnLoad(()=>{if(valid(s,c))c.connectToRegionMaster(s.region)})
 }
 function start(app,region,room,owner){
  if(!window.Photon)return false;
  if(primeKey===[app,region,room].join('.')&&session&&session.owner===owner&&!session.failed){primeKey='';return true}
  close();
  const s=session={app,region,room,owner,peers:new Set(),probes:{},me:0,attempt:0,live:false,failed:false,banner:'',lastProbe:0};
  dial(s,false);return true
 }
 function send(to,data,voice=false){
  const s=session;
  if(!s||s.failed||(!s.owner&&to!==1))return false;
  if(!s.live||!s.c.isJoinedToRoom())return !!s.recovering;
  s.c.raiseEvent(voice?57:54,data,to>0?{targetActors:[to]}:{});return true
 }
 function foreground(){
  const s=session;if(!s||s.failed||!s.me||blocked())return;
  if(s.recovering&&!s.dialing){s.retryPending=false;repair(s);return}
  if(!s.live)return;
  if(!s.c.isJoinedToRoom())return down(s,s.c);
  if(s.owner)s.c.raiseEvent(60,0);
  s.c.updateRtt?.();refresh(s)
 }
 function background(){
  const s=session;
  if(s&&s.owner&&s.live&&!s.failed)s.c.raiseEvent(60,1)
 }
 window.fogNet={start,close,send,foreground,background,
  prepare(app,region){
   if(session||app!==window.HARBOR_APP_ID||!['hk','asia','jp'].includes(region)||!window.crypto?.getRandomValues)return;
   const code=Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
   if(start(app,region,code,true))primeKey=[app,region,code].join('.')
  },
  prepared(app,region){
   return session?.owner&&primeKey&&session.app===app&&session.region===region&&!session.failed?session.room:''
  },
  prime(token){
   if(session||typeof token!=='string')return;
   const [,app,region,room]=token.split('#').pop().split('.');
   if(app===window.HARBOR_APP_ID&&['hk','asia','jp'].includes(region)&&/^[a-f0-9]{24}$/.test(room)&&start(app,region,room,false))primeKey=[app,region,room].join('.')
  },
  latency(){
   const s=session;if(!s?.live||!s.c.getRtt)return 0;
   if(Date.now()-s.lastProbe>=5000){s.lastProbe=Date.now();s.c.updateRtt()}
   return Math.max(0,Math.round(s.c.getRtt()||0))
  },
  drain(){if(!queue.length)return '';const out=JSON.stringify(queue);queue=[];audioCount=0;return out},
  reject(id){const s=session;if(s?.live&&s.owner)s.c.raiseEvent(55,0,{targetActors:[id]})}
 };
 if(typeof document!=='undefined'){
  document.addEventListener('visibilitychange',()=>hidden()?background():foreground());
  window.addEventListener('online',foreground);
  window.addEventListener('pageshow',foreground)
 }
})();
