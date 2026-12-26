// The engine requests standard Godot paths. Only remap the two files from this game's base directory.
(()=>{
 const nativeFetch=window.fetch.bind(window);
 const engineData={"index.wasm": {"path": "game-engine.bin?rev=acc2ab7b22", "bytes": 32012415, "mime": "application/wasm"}, "index.pck": {"path": "game-data.bin?rev=9baf36967a", "bytes": 11058444, "mime": "application/octet-stream"}};
 const resources=new Map(Object.entries(engineData).map(([k,v])=>[new URL(k,location.href).href,v]));
 window.harborSizes=Object.fromEntries(Object.entries(engineData).map(([k,v])=>[k,v.bytes]));
 window.fetch=async (input,init)=>{
   const key=new URL(input instanceof Request?input.url:input,location.href).href;
   const record=resources.get(key);
   if(!record)return nativeFetch(input,init);
   const res=await nativeFetch(record.path,{...init,credentials:'same-origin'});
   if(!res.ok)throw Error('资源加载失败 '+res.status);
   const opts={headers:{'Content-Type':record.mime,'Content-Length':String(record.bytes)}};
   let source=res.body;
   if(source&&typeof DecompressionStream==='function'){
     source=source.pipeThrough(new DecompressionStream('gzip'));
     return new Response(source,opts)
   }
   const data=fflate.gunzipSync(new Uint8Array(await res.arrayBuffer()));
   if(data.length!==record.bytes)throw Error('资源不完整，请刷新页面');
   return new Response(data,opts)
 };
 const fit=()=>{
   const cvs=document.getElementById('canvas'),safety=getComputedStyle(document.getElementById('safe'));
   const pad=['Top','Right','Bottom','Left'].map(edge=>parseFloat(safety['padding'+edge])||0);
   const width=Math.max(200,window.innerWidth-pad[1]-pad[3]);
   const height=Math.max(112,window.innerHeight-pad[0]-pad[2]);
   const w=Math.min(width,height*16/9),h=w*9/16;
   // Keep the GPU buffer stable on orientation changes, including in WebKit.
   // Pointer scaling uses the displayed canvas rect.
   const renderWidth=1600;
   if(cvs.width!==renderWidth||cvs.height!==renderWidth*9/16){
     cvs.width=renderWidth;cvs.height=renderWidth*9/16;
   }
   Object.assign(cvs.style,{width:w+'px',height:h+'px',left:(pad[3]+(width-w)/2)+'px',top:(pad[0]+(height-h)/2)+'px',right:'auto',bottom:'auto',margin:'0'});
 };
 window.addEventListener('resize',fit);
 window.addEventListener('orientationchange',()=>setTimeout(fit,250));
 window.addEventListener('pageshow',fit);
 window.visualViewport?.addEventListener('resize',fit);
 window.harborFit=fit;
 fit()
})();
