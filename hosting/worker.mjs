import {recoverResearch,mainCron,soccerCron} from './research.mjs';
import {launch} from '@cloudflare/playwright';
import {endpoint,recoverLineups,recoverPrices} from './pregame.mjs';
import {rescueResults} from './results.mjs';
import {authorize} from './auth.mjs';
import {bucket} from './storage.mjs';
import {apiResponse} from '../dist/live/api.mjs';
export default {
 async scheduled(event,env,ctx){
  if(event.cron===mainCron||event.cron===soccerCron){
   console.log('Research fallback',await recoverResearch(ctx.exports.default,env,bucket(env.DB),event.cron));
   return;
  }
  if(event.cron==='1-56/5 * * * *'){
   console.log('Lineup fallback',await recoverLineups(endpoint(ctx.exports.default,env)));
   return;
  }
  if(event.cron==='2-57/5 * * * *'){
   console.log('Price fallback',await recoverPrices(endpoint(ctx.exports.default,env,true),bucket(env.DB),()=>launch(env.BROWSER)));
   return;
  }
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
