import {openingCompetitionId} from '../core/opening-competition.mjs';
import {xiKey} from './xi-trial.mjs';
export function matchEvidence(event,state){
 const code=openingCompetitionId(event);
 if(!code||!event.providerId||!event.home?.id||!event.away?.id)return;
 const id=[code,event.providerId,event.home.id,event.away.id,Date.parse(event.start)].join(':');
 const r=state?.records?.[id],check=state?.checks?.[id];
 if(!check&&!r)return;
 const rows=new Map();
 for(const x of [r?.predicted,r?.reported,r?.confirmed,r?.latest]){
  if(!x||Date.parse(x.at)>=Date.parse(event.start))continue;
  for(const url of x.urls??[x.url]){
   if(!url)continue;
   const name=x.urls?new URL(url).hostname:x.source;
   if(!rows.has(url)||Date.parse(x.at)>Date.parse(rows.get(url).at))rows.set(url,{name,url,status:x.kind,at:x.at});
  }
 }
 for(const e of check?.evidence??[]){
  const previous=rows.get(e.url);
  if(previous&&e.status==='pending')continue;
  rows.set(e.url??e.name,e);
 }
 const sheet=x=>x&&Date.parse(x.at)<Date.parse(event.start)?{names:x.names,at:x.at,source:{name:x.source,url:x.url},estimate:x.estimate}:undefined;
 const preview=[r?.latest,r?.predicted].find(x=>x?.kind==='predicted'&&(!r.confirmed||Date.parse(x.at)<=Date.parse(r.confirmed.at)));
 return {audit:r?.audits?.at(-1),standing:r?.standing,preview:sheet(preview),confirmed:r?.conflict?undefined:sheet(r?.confirmed),original:r?.predicted?.url,checked:check?.at,failed:check?.failed,conflict:r?.conflict,rows:[...rows.values()]};
}
export async function lineupEvidence(event,bucket){
 if(!bucket||event.sport!=='soccer')return;
 try{return matchEvidence(event,await (await bucket.get(xiKey))?.json())}
 catch{return {unavailable:true,rows:[]}}
}
