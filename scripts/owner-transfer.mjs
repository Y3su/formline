// Temporary read-only archive export inside owner-only Sites authentication.
export async function transfer(request,bucket){
 const url=new URL(request.url);
 const headers={'cache-control':'private,no-store','x-frame-options':'DENY'};
 if(!bucket||Date.now()>Date.parse('2026-12-21T07:00Z'))return new Response(null,{status:410});
 if(request.method==='GET'&&url.pathname==='/api/owner-device'){
  return new Response(`<!doctype html><meta charset=utf-8><title>Formline transfer</title><h1>Formline</h1>
  <p>Save picks, favorites and browser workspace to your private archive for transfer.</p>
  <button>Save private device copy</button><output></output>
  <script type=module>
  import {access,isMemoryOnly} from '/storage.mjs';
  document.querySelector('button').onclick=async()=>{
   const local={};
   for(const k of Object.keys(localStorage))if(/^(formline[.-]|fl-(theme|density|collapse)$)/.test(k))local[k]=localStorage.getItem(k);
   const workspace=await access();
   if(isMemoryOnly())throw Error('Browser storage unavailable');
   const r=await fetch('/api/owner-device',{method:'POST',headers:{'Content-Type':'application/json','X-Formline-Device':'copy'},body:JSON.stringify({local,workspace})});
   document.querySelector('output').textContent=r.ok?'Saved '+Object.keys(local).length+' local settings, '+Object.keys(JSON.parse(local['formline.paper.v1']||'{}')).length+' picks and '+Object.keys(workspace.snapshots).length+' snapshots.':'Save failed';
  };
  </script>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 }
 if(request.method==='POST'&&url.pathname==='/api/owner-device'&&request.headers.get('origin')===url.origin&&request.headers.get('X-Formline-Device')==='copy'){
  const data=await request.text();
  if(data.length>25000000)return new Response(null,{status:413});
  await bucket.put('transfer/device-v1',data);
  return new Response(null,{status:204});
 }
 if(request.method!=='POST'||request.headers.has('Origin')||request.headers.get('X-Formline-Job')!=='private-transfer')return new Response(null,{status:403});
 const {cursor,keys}=await request.json();
 if(!keys){
  const page=await bucket.list({limit:1000,cursor});
  return Response.json({objects:page.objects.map(({key,size,etag})=>({key,size,etag})),cursor:page.truncated?page.cursor:null},{headers});
 }
 if(!Array.isArray(keys)||keys.length>35)return new Response(null,{status:400});
 const out=[];
 for(let i=0;i<keys.length;i+=5)out.push(...await Promise.all(keys.slice(i,i+5).map(async key=>{
  const obj=await bucket.get(key);
  return obj?{key,etag:obj.etag,body:await obj.text()}:null;
 })));
 return Response.json(out,{headers});
}
