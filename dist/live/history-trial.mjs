import {dayKey} from '../core/picks.mjs';
import {outcome} from '../core/history-trial.mjs';
export const historyTrialKey='history-shadow/v1/trial';
export async function trialResponse(request,bucket,ledger){
 const reply=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
 if(request.headers.get('X-Formline-Job')!=='shot-relay'||request.headers.has('Origin'))return reply({},403);
 const task=new URL(request.url).searchParams.get('historyTrial');
 const entry=await bucket.get(historyTrialKey),state=await entry?.json()??{days:{},results:{}};
 const now=Date.now(),today=dayKey(now);
 if(task==='report')return reply(state.report??{});
 if(task==='field'&&request.method==='GET'){
  const {games,ranking}=await ledger();
  const index=new Map(games.map(g=>[g.id,g]));
  const field=state.days[today]?[]:(ranking._study?.[today]??[]).map(r=>{
   const g=index.get(r.id);
   return {...r,teams:g?.teams,start:g?.start,provider:g?.provider,code:g?.code};
  });
  const results={...state.results},ids=new Set(Object.values(state.days).flat().map(g=>g.id));
  for(const g of games)if(ids.has(g.id)&&g.result)results[g.id]=outcome(g,now)??null;
  const sources={};
  if(field.every(g=>Date.parse(g.start)>now)){
   for(const code of new Set(field.map(g=>g.code))){
    const read=async key=>await (await bucket.get(key+code))?.json();
    const saved=await read('history-backfill/v1/');
    const dynamic=await read('opening-goals/v1/');
    const primary=[...Object.values(dynamic?.records??{}),...Object.values(dynamic?.months??{}).flatMap(m=>(m.rows??[]).map(r=>[...r.slice(0,7),m.url,m.checkedAt]))]
     .filter(r=>Array.isArray(r[5])&&Date.parse(r[8])<=Date.parse(field[0].at)).map(r=>r.slice(0,6));
    sources[code]={primary,rows:(saved?.rows??[]).map(r=>r.slice(0,10))};
   }
  }
  return reply({today,now,days:state.days,results,field,top:ranking._daily?.[today],sources,revision:entry?.etag??null});
 }
 if(task!=='save'||request.method!=='POST')return reply({},405);
 const body=await request.text();
 if(body.length>2000000)return reply({},413);
 const {revision,field,results,report}=JSON.parse(body);
 if(revision!==(entry?.etag??null)||!report||!results)return reply({},409);
 if(field){
  if(state.days[today]||!field.length||!field.every(g=>Date.parse(g.start)>Date.now()&&dayKey(g.at)===today&&
   dayKey(g.start)===today&&g.q>0&&g.q<1&&Math.abs(g.q-g.p)<.030001&&results[g.id]===undefined))return reply({},409);
  state.days[today]=field;
 }
 const checked=new Date().toISOString();
 const saved=await bucket.put(historyTrialKey,JSON.stringify({days:state.days,results,report:{...report,checked}}),
  {onlyIf:entry?{etagMatches:entry.etag}:{etagDoesNotMatch:'*'}});
 return reply({checked},saved?200:409);
}
