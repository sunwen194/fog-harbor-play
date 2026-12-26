// A separate, invisible rendezvous room for this app. Only opaque routing
// tags are shared. Invites and responses are targeted, never broadcast or cached.
(()=>{
 const key='fog-crew-v2',hint=document.getElementById('friendStatus'),box=document.getElementById('teamOffer');
 const okID=k=>/^[A-F0-9]{16}$/.test(k);
 const tokenOK=t=>typeof t==='string'&&/^P\.[a-f\d-]{36}\.(hk|asia|jp)\.[a-f0-9]{24}\.[a-f0-9]{24}$/i.test(t)&&t.split('.')[1]===window.HARBOR_APP_ID;
 let user='',friends={},tags={},hub=null,allowed=false,canSend=false,current=null,accepted='';
 let retry=0,expiry=0,noticeTimer=0,attempt=0,watch=0,seq=0;
 const pending=new Map(),route=new Map();
 function notice(msg){
  const el=document.getElementById('teamNotice');el.textContent=msg;el.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.hidden=true,3200)
 }
 function ready(){return !!hub?.isJoinedToRoom()}
 function updateHint(){
  hint.textContent=!allowed||!Object.keys(friends).length?'':ready()?'在线 · 可以接收好友邀请':attempt?'好友服务重连中，仍可使用邀请码':'正在连接好友…'
 }
 function dismiss(){clearTimeout(expiry);box.hidden=true;current=null}
 function stop(){
  clearTimeout(retry);clearTimeout(watch);
  const c=hub;hub=null;
  if(c)try{c.disconnect()}catch{}
 }
 function emit(code,payload,nr){
  if(!ready()||!Number.isInteger(nr)||nr<=0)return;
  hub.raiseEvent(code,JSON.stringify(payload),{targetActors:[nr]})
 }
 function reply(code){
  if(current)emit(73,[current.nonce,code],current.sender);
  dismiss()
 }
 function processEvent(code,data,sender){
  if(!ready()||typeof data!=='string'||data.length>280||(code!==72&&code!==73))return;
  const from=route.get(hub.myRoomActors()[sender]?.name);
  if(!from||!Object.prototype.hasOwnProperty.call(friends,from))return;
  let d;try{d=JSON.parse(data)}catch{return}
  if(!Array.isArray(d)||typeof d[0]!=='string'||d[0].length>40)return;
  const [nonce,value,mode]=d;
  if(code===73){
   const req=pending.get(from);
   if(!req||req.nonce!==nonce||req.recipient!==sender)return;
   if(value==='seen'){
    if(!req.seen)notice(friends[from]+' 已收到邀请');
    req.seen=true;return
   }
   pending.delete(from);
   notice(({yes:'好友已接受，正在入座',no:'好友暂时不加入',busy:'好友不在大厅',expired:'邀请已过期'})[value]||'邀请已结束');
   return
  }
  if(!tokenOK(value)||!Number.isInteger(mode)||mode<0||mode>7)return;
  if(current?.nonce===nonce&&current.sender===sender){emit(73,[nonce,'seen'],sender);return}
  if(!allowed||current){emit(73,[nonce,'busy'],sender);return}
  current={nonce,sender,from,token:value,until:Date.now()+45000};
  document.getElementById('teamWho').textContent=friends[from]+' 邀请你组队';
  document.getElementById('teamWhat').textContent=['暗牌交锋','吹牛骰子','德州扑克','炸金花','浦城炸弹','浦城麻将','福州麻将','四川麻将'][mode]+'  ·  '+({hk:'中国香港',asia:'新加坡',jp:'日本'})[value.split('.')[2]];
  box.hidden=false;emit(73,[nonce,'seen'],sender);
  expiry=setTimeout(()=>reply('expired'),45000)
 }
 function pump(){
  const now=Date.now();
  for(const [id,req] of pending){
   if(!canSend||!friends[id]){pending.delete(id);continue}
   if(now>req.until||(!req.seen&&now>req.sent+14000)){
    pending.delete(id);notice(req.seen?'邀请已过期':'好友不在大厅或网络不稳定，可复制邀请');continue
   }
   if(!ready()||req.seen||now<req.next)continue;
   const targets=hub.myRoomActorsArray().filter(a=>a.name===tags[id]&&!a.isSuspended?.());
   if(targets.length!==1)continue;
   req.recipient=targets[0].actorNr;req.next=now+2400;
   emit(72,[req.nonce,req.token,req.mode],req.recipient)
  }
 }
 function reconcile(){
  if((!allowed&&!canSend)||!okID(user)||!Object.keys(friends).length||!tags[user]||!window.Photon){
   stop();updateHint();return
  }
  if(hub||document.hidden||navigator.onLine===false){updateHint();return}
  clearTimeout(retry);
  const L=Photon.LoadBalancing.LoadBalancingClient,c=hub=new L(Photon.ConnectionProtocol.Wss,window.HARBOR_APP_ID,'FogHarbor.Invite.5');
  const fail=()=>{
   if(hub!==c)return;
   stop();attempt++;updateHint();retry=setTimeout(reconcile,Math.min(6000,attempt*850))
  };
  c.onStateChange=s=>{
   if(c!==hub)return;
   if(s===L.State.JoinedLobby){
    c.myActor().setName(tags[user]);
    c.joinRoom('harbor-private-routing',{createIfNotExists:true},{isVisible:false,maxPlayers:20})
   }
   if(s===L.State.Joined){clearTimeout(watch);attempt=0;updateHint();pump()}
   if(s===L.State.Error||s===L.State.Disconnected)fail()
  };
  c.onError=fail;
  c.onOperationResponse=code=>{if(code)fail()};
  c.onActorJoin=()=>{if(c===hub)pump()};
  c.onEvent=(...args)=>{if(c===hub)processEvent(...args)};
  watch=setTimeout(fail,21000);
  c.connectToRegionMaster('hk');updateHint()
 }
 function sync(id,json,tagJSON){
  const next=JSON.parse(json),ids=JSON.parse(tagJSON);
  if(user!==id){stop();dismiss();pending.clear()}
  friends=next;user=id;tags=ids;route.clear();
  for(const id of Object.keys(friends))if(tags[id])route.set(tags[id],id);
  if(current&&!friends[current.from])dismiss();
  try{if(!window.harborAccount?.active())localStorage.setItem(key,JSON.stringify([user,friends,tags]))}catch{}
  reconcile()
 }
 function available(value){
  allowed=!!value;
  if(allowed){canSend=false;pending.clear()}else dismiss();
  reconcile()
 }
 function warm(){canSend=true;reconcile()}
 function stopSending(){canSend=false;pending.clear();reconcile()}
 function send(id,inv,mode){
  const token=inv.split('#').pop();
  if(!okID(id)||!friends[id]||!tokenOK(token)||!okID(user)||!canSend)return;
  if(pending.has(id))return notice('已经邀请 '+friends[id]+'，正在等对方回应');
  if(pending.size>=3)return notice('已有三份待回应的邀请');
  const now=Date.now(),nonce=now.toString(36)+'-'+(++seq);
  pending.set(id,{token,mode:Number(mode),nonce,sent:now,until:now+47000,next:0});
  notice('正在邀请 '+friends[id]+'…');reconcile();pump()
 }
 document.getElementById('refuseTeam').onclick=()=>reply('no');
 document.getElementById('acceptTeam').onclick=()=>{
  if(!current)return;
  if(Date.now()>current.until){reply('expired');return notice('邀请已过期')}
  const token=current.token;reply('yes');
  if(window.harborConfig){accepted=token;available(false)}
  else run(false,token)
 };
 window.harborTeam={sync,available,send,stopSending,warm,take(){const t=accepted;accepted='';return t}};
 try{const saved=JSON.parse(localStorage.getItem(key));if(saved?.[2])sync(saved[0],JSON.stringify(saved[1]),JSON.stringify(saved[2]))}catch{}
 function wake(){
  if(document.hidden)return;
  if(current&&Date.now()>current.until)dismiss();
  reconcile();pump()
 }
 setInterval(()=>{if(pending.size)pump()},450);
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('online',wake);
 window.addEventListener('pageshow',wake);
 window.addEventListener('pagehide',e=>{if(!e.persisted){stop();dismiss();pending.clear()}});
})();
