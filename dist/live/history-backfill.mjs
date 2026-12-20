// Supplemental display records never enter ranking, settlement or training.
const ms=Date.parse;
const numeric=x=>typeof x==='string'&&/^\d{1,14}$/.test(x);
const sixHours=21600000;
export const historyCache=new Map();
const pending=new Map();
export function loadHistory(code,changed){
 if(!/^[a-z0-9_.]+$/.test(code)||Date.now()-(pending.get(code)??0)<1800000)return;
 pending.set(code,Date.now());
 fetch('./api/picks?teamHistory='+encodeURIComponent(code),{cache:'no-store'}).then(async r=>{
  if(!r.ok)throw Error();
  const d=await r.json();
  if(d.code===code){historyCache.set(code,d);changed()}
 }).catch(()=>{historyCache.set(code,{...historyCache.get(code),failed:true});changed()});
}
export function mergeHistory(rows,code,cutoff,names){
 const result=new Map(rows.map(r=>[String(r[0]),r]));
 const fixtures=new Set(rows.map(r=>[ms(r[2]),r[3],r[4]].join()));
 for(const r of historyCache.get(code)?.rows??[]){
  const [key,,start,h,a,,,,seen,,home,away]=r;
  if(!(ms(seen)<=ms(cutoff)&&ms(start)+sixHours<=ms(cutoff)))continue;
  const old=result.get(key);
  if(old&&(old[3]!==h||old[4]!==a||ms(old[2])!==ms(start)))continue;
  names.set(h,home);names.set(a,away);
  if(old&&Array.isArray(old[5]))continue;
  const fixture=[ms(start),h,a].join();
  if(!old&&fixtures.has(fixture))continue;
  fixtures.add(fixture);
  result.set(key,r);
 }
 return [...result.values()];
}
function valid(r,code,now){
 if(!Array.isArray(r)||r.length!==12)return false;
 const [key,season,start,h,a,goals,phase,url,seen,minutes,home,away]=r;
 if(![key,h,a].every(numeric)||h===a||!Number.isInteger(season)||Math.abs(new Date(start).getUTCFullYear()-season)>2||
    !(ms(start)+sixHours<=now&&ms(start)>now-850*86400000)||typeof minutes!=='boolean'||
    ![home,away].every(x=>typeof x==='string'&&x.trim()&&x.length<130)||phase!=='competition'||typeof url!=='string')return false;
 const source=url==='https://www.espn.com/soccer/match/_/gameId/'+key||
  /^https:\/\/www\.fotmob\.com\/match\/\d+$/.test(url)||
  (code==='ger.2'&&/^https:\/\/datencenter\.dfb\.de\/datencenter\/2-bundesliga\/[0-9-]+\/[0-9]+-spieltag\/[a-z0-9-]+$/.test(url));
 return source&&Array.isArray(goals)&&goals.length<=20&&goals.every(g=>Array.isArray(g)&&g.length===2&&[h,a].includes(g[0])&&Number.isInteger(g[1])&&
  (minutes?g[1]>=1&&g[1]<=5:g[1]>=0&&g[1]<300));
}
export function reconcileHistory(old,input,code,now){
 if(!Array.isArray(input.rows)||input.rows.length>500||!input.rows.every(r=>valid(r,code,now)))throw Error('Invalid history');
 const stamp=new Date(now).toISOString(),byId=new Map((old?.rows??[]).map(r=>[r[0],r]));
 let added=0,conflicts=0;
 for(const row of input.rows){
  const prior=byId.get(row[0]);
  if(prior){
   if(ms(prior[2])!==ms(row[2])||prior[3]!==row[3]||prior[4]!==row[4]||JSON.stringify(prior[5])!==JSON.stringify(row[5])||prior[9]!==row[9])conflicts++;
   continue;
  }
  byId.set(row[0],row.with(8,stamp));added++;
 }
 return {code,attempt:stamp,success:input.failed?old?.success:stamp,failed:!!input.failed,added,conflicts,
  rows:[...byId.values()].filter(r=>ms(r[2])>now-850*86400000).sort((a,b)=>ms(b[2])-ms(a[2])).slice(0,1600)};
}
export async function historyResponse(req,bucket,code){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!bucket)return reply({},503);
 const key='history-backfill/v1/'+code,entry=await bucket.get(key),old=await entry?.json()??{code,rows:[]};
 if(req.method==='GET')return reply(old);
 if(req.method!=='POST'||req.headers.has('Origin')||req.headers.get('X-Formline-Job')!=='shot-relay')return reply({},403);
 const body=await req.text();
 if(body.length>350000)return reply({},413);
 let doc;
 try{doc=reconcileHistory(old,JSON.parse(body),code,Date.now())}catch{return reply({},400)}
 const saved=await bucket.put(key,JSON.stringify(doc),{onlyIf:entry?{etagMatches:entry.etag}:{etagDoesNotMatch:'*'}});
 if(!saved)return reply({},409);
 return reply({attempt:doc.attempt,added:doc.added,count:doc.rows.length,conflicts:doc.conflicts});
}
