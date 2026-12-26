import {rescueResults} from './results.mjs';
import {authorize} from './auth.mjs';
import {bucket} from './storage.mjs';
import {apiResponse} from '../dist/live/api.mjs';
export default {
 async scheduled(event,env,ctx){
  console.log('Result fallback',await rescueResults(ctx.exports.default,env));
 },
 async fetch(request,env){
  const denied=await authorize(request,env);
  if(denied)return denied;
  const url=new URL(request.url);
  if(url.pathname==='/api/device-copy'){
   const record=await bucket(env.DB).get('transfer/device-v1');
   if(!record)return new Response(null,{status:404});
   return new Response(record.stream(),{headers:{'Content-Type':'application/json','Cache-Control':'private,no-store'}});
  }
  if(url.pathname.startsWith('/api/')){
   const h=new Headers(request.headers);
   h.delete('Authorization');h.delete('Cookie');
   return apiResponse(new Request(request,{headers:h}),{BUCKET:bucket(env.DB)});
  }
  const asset=await env.ASSETS.fetch(request);
  const res=new Response(asset.body,asset);
  res.headers.set('Cache-Control','private, no-store');
  res.headers.set('X-Content-Type-Options','nosniff');
  res.headers.set('X-Frame-Options','DENY');
  res.headers.set('Referrer-Policy','no-referrer');
  return res;
 }
};
