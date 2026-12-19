import links from '../data/shot-links.json' with {type:'json'};
import {identify} from './shot-recovery.mjs';
export const relayKey='soccer-picks/v1/shadow-shot-relay';
const numeric=s=>typeof s==='string'&&/^\d{1,12}$/.test(s);
const valid=n=>Number.isInteger(n)&&n>=0&&n<=50;
export function acceptMaps(store,data,games,now){
 const at=new Date(now).toISOString();
 for(const [code,batch] of Object.entries(data)){
  if(!Object.hasOwn(links,code)||!Array.isArray(batch.rows)||batch.rows.length>15)throw Error('Invalid league batch');
  const dest=store[code]??={rows:{},links:{}};
  for(const {h,a,id,start,stats} of batch.rows){
   const t=Date.parse(start);
   if(![h,a,id].every(numeric)||h===a||!(t<=now-21600000&&t>now-365*86400000)||
     !Array.isArray(stats)||stats.length!==2||stats.some(s=>!valid(s.shots)||!valid(s.box)||s.shots<s.box))throw Error('Invalid shot row');
   dest.rows[id]??={h,a,id,start:new Date(t).toISOString(),stats:stats.map(({shots,box})=>({shots,box})),seen:at};
  }
  for(const game of games.filter(g=>g.code===code&&Date.parse(g.start)>now)){
   const teams=identify(batch.fixtures,game);
   if(teams?.every(numeric))dest.links[game.id]={code,ids:game.teams,start:game.start,teams,seen:at};
  }
  for(const [id,x] of Object.entries(dest.rows))if(Date.parse(x.start)<now-365*86400000)delete dest.rows[id];
  for(const [id,x] of Object.entries(dest.links))if(Date.parse(x.start)<now)delete dest.links[id];
  dest.at=at;
 }
 return store;
}
export async function relay(request,bucket,games,labKey){
 if(request.headers.has('Origin'))return new Response(null,{status:403});
 const old=await bucket.get(relayKey),store=await old?.json()??{};
 const now=Date.now();
 if(request.method==='GET'){
  const live=(await (await bucket.get(labKey))?.json())?.recovery??{};
  const codes=[...new Set(games.filter(g=>Object.hasOwn(links,g.code)&&!g.result&&!g.missing&&Date.parse(g.start)>now).map(g=>g.code))];
  return Response.json(Object.fromEntries(codes.map(code=>[code,{at:store[code]?.at,
   known:[...new Set([...Object.keys(live.rows?.[code]??{}),...Object.keys(store[code]?.rows??{})])]}])),{headers:{'Cache-Control':'no-store'}});
 }
 if(request.method!=='POST')return new Response(null,{status:405});
 try{
  const text=await request.text();
  if(text.length>500000)throw Error();
  const data=JSON.parse(text);
  acceptMaps(store,data,games,now);
  const saved=await bucket.put(relayKey,JSON.stringify(store),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}});
  if(!saved)return new Response(null,{status:409});
  return Response.json({saved:Object.keys(data).length});
 }catch{return new Response(null,{status:400})}
}
