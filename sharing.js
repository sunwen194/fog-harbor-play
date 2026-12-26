(()=>{
 const q=id=>document.getElementById(id);
 const modal=q('handoff'),url=new URL(location.href);
 url.hash='';url.search='';
 const home=url.href;
 const app=window.HARBOR_APP_ID;
 const canShare=!!navigator.share;
 const liveHost=!['localhost','127.0.0.1'].includes(location.hostname)&&location.protocol==='https:';
 let invitation='',message='',generation=0;
 const draw=()=>{
   const text=message;
   q('shareText').value=text;
   q('qr').replaceChildren();
   if(text.startsWith('http')){
     const code=qrcode(0,'M');
     code.addData(text,'Byte');code.make();
     q('qr').innerHTML=code.createSvgTag({cellSize:5,margin:20,scalable:true});
   }
   q('sendLink').hidden=!canShare||!text.startsWith('http');
   q('copyRoom').hidden=!invitation||text===invitation;
   q('shareHelp').textContent=invitation?'把邀请私发给好友。持链接的人可以加入本房。':'手机扫码或复制网址，在浏览器打开游戏。';
   q('copyLink').textContent=text.startsWith('http')?'复制网址':'复制房间码'
 };
 async function clipboard(value,button){
   const id=generation;
   try{await navigator.clipboard.writeText(value);if(id===generation)button.textContent='已复制'}
   catch{
     if(id!==generation)return;
     const field=q('shareText');field.value=value;field.focus();field.select();field.setSelectionRange(0,value.length);
     let copied=false;try{copied=document.execCommand('copy')}catch{}
     if(copied){button.textContent='已复制';field.value=message}
     else q('shareHelp').textContent='已选中内容，请长按复制或使用快捷键。'
   }
 }
 function open(token=''){
   invitation=token;generation++;
   message=token?(liveHost?home+'#'+token:token):home;
   q('shareTitle').textContent=token?'邀请好友入座':'雾港夜局 · 网页版';
   q('copyRoom').textContent='复制房间码';
   draw();
   if(!modal.open)modal.showModal()
 }
 q('roomPortal').onclick=()=>open();
 q('shareDone').onclick=()=>modal.close();
 q('copyLink').onclick=()=>clipboard(message,q('copyLink'));
 q('copyRoom').onclick=()=>clipboard(invitation,q('copyRoom'));
 q('sendLink').onclick=()=>navigator.share({title:'雾港夜局',text:invitation?'一起玩雾港夜局':'雾港夜局 · 好友牌桌',url:message}).catch(()=>{});
 modal.onclose=()=>{generation++;if(window.harborConfig)q('canvas').focus()};
 const other=window.harborShare.copy;
 window.harborShare.copy=async text=>{
   text=String(text);
   const token=text.split('#').pop();
   if(!/^P\.[a-f\d-]{36}\.(hk|asia|jp)\.[a-f\d]{24}\.[a-f\d]{24}$/i.test(token)||token.split('.')[1]!==app)return other(text);
   open(token);await clipboard(message,q('copyLink'))
 };
 q('dock').classList.toggle('invited',!!(location.hash&&q('create').hidden));
 if(!isSecureContext)q('hint').textContent='本地网页可联机。浏览器语音需要 HTTPS。';
 const update=()=>{document.body.classList.toggle('offline',!navigator.onLine);q('netHint').hidden=navigator.onLine};
 window.addEventListener('online',update);window.addEventListener('offline',update);update();
 q('reloadWeb').onclick=()=>location.reload();
})()