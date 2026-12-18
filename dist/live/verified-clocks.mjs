import archive from '../data/verified-clocks.json' with {type:'json'};
import {auditMonth,clockURL,verifiedSample,clockIds} from '../core/clock-audit.mjs';
import {firstGoalPair} from '../core/first-goal.mjs';
import {openingLineups} from '../core/opening-goal.mjs';
const catalog={'sco.1':13521,'tur.1':11113,'bel.1':28787,'aut.1':26031,'mex.1':2306111,'usa.1':828065,
 'bra.1':1268397,'arg.1':119599,'afc.champions':2740174,'conmebol.libertadores':142091,'eng.fa':108319};
export const covered=id=>Object.hasOwn(clockIds,id);
const live=new Map(),cache=new Map(),requests=new Map();
export function mergeClock(id,data){
 if(!data?.months||!covered(id)||live.get(id)?.attemptedAt>=data.attemptedAt)return;
 live.set(id,data);cache.delete(id);
}
export function sampleFor(id,at=new Date().toISOString()){
 if(!covered(id))return;
 const old=cache.get(id);
 if(old&&Date.parse(old.at)<=Date.parse(at)&&Date.parse(at)-Date.parse(old.at)<60000)return old.sample;
 const {months,check}=archive[id];
 const sample=verifiedSample(id,{...months,...live.get(id)?.months},check,at);
 cache.set(id,{at,sample});return sample;
}
export function activeClocks(){return Object.keys(clockIds).filter(id=>sampleFor(id)?.ready)}
export function auditStatus(id){
 const {ready,rows,asOf}=sampleFor(id),data=live.get(id),{check}=archive[id];
 return {ready,n:rows.length,success:data?.lastSuccess??check.checkedAt??asOf,attempt:data?.attemptedAt,error:data?.error,source:check.url,comparison:check.fotmob};
}
async function corroborate(code,month,get){
 const row=month.rows.filter(r=>r[5].some(g=>g[1]%60)).sort((a,b)=>Math.max(...b[5].map(g=>g[1]))-Math.max(...a[5].map(g=>g[1])))[0];
 if(!row)return;
 const url='https://site.api.espn.com/apis/site/v2/sports/soccer/'+code+'/summary?event='+row[0];
 const d=await get(url,1800000),c=d.header?.competitions?.[0];
 const goals=d.keyEvents?.filter(p=>p.scoringPlay&&p.period?.number===1&&p.clock?.value<300);
 if(d.header?.league?.slug!==code||String(c?.id)!==row[0]||!c.status?.type?.completed||Date.parse(c.date)!==Date.parse(row[2])||
  !['home','away'].every((s,i)=>String(c.competitors?.find(x=>x.homeAway===s)?.id)===row[3+i])||
  goals?.length!==row[5].length||!row[5].every(([t,s])=>goals.some(g=>String(g.team?.id)===t&&g.clock.value===s)))throw Error('Clock mismatch');
 month.summary=url;
}
export async function updateClocks(id,old={},now=Date.now(),get){
 const attemptedAt=new Date(now).toISOString(),months={...old.months};
 const current=attemptedAt.slice(0,7).replace('-','');
 const previous=new Date(Date.UTC(+current.slice(0,4),+current.slice(4)-2,1)).toISOString().slice(0,7).replace('-','');
 try{
  for(const stamp of [previous,current]){
   if(stamp===previous&&Date.parse(old?.lastSuccess)>=Date.parse(current.slice(0,4)+'-'+current.slice(4)+'-02T00:00Z'))continue;
   const data=await get(clockURL(id,stamp),1800000);
   const next=auditMonth(id,stamp,data,attemptedAt);
   const saved=months[stamp]??archive[id].months[stamp];
   if(saved?.rows.some(r=>!next.rows.some(n=>n[0]===r[0]&&JSON.stringify(n)===JSON.stringify(r))))throw Error('Incomplete or conflicting goal log');
   if(next.total&&next.goals>=10&&next.seconds/next.goals<.65)throw Error('Clock precision unavailable');
   if(!saved||saved.total!==next.total||saved.rows.length!==next.rows.length){
    await corroborate(id,next,get);
    months[stamp]=next;
   }
  }
  return {attemptedAt,lastSuccess:attemptedAt,months};
 }catch{return {...old,attemptedAt,error:'Goal clock check incomplete. Retaining verified history.'}}
}
export function loadClocks(id,changed){
 if(Date.now()-(requests.get(id)??0)<1800000)return;
 requests.set(id,Date.now());
 fetch('./api/soccer-opening/'+id,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()})
 .then(data=>{mergeClock(id,data);changed()}).catch(()=>{});
}
export function clockForecast(event,id,at,updates){
 const league=catalog[id]?'ph-soccer-'+catalog[id]:'feed-soccer-'+id;
 if(event.league!==league||event.providerFeed!=='soccer/'+id||!/^\d+$/.test(event.providerId)||
  !(Date.parse(at)<Date.parse(event.start))||!event.home?.id||!event.away?.id||event.home.id===event.away.id)return null;
 const {ready,rows,asOf}=sampleFor(id,at);
 const meta={id,at,asOf,phase:'competition',sample:rows.length,clockAudit:true,check:archive[id].check,
  clockStatus:live.get(id)?.error,attempt:live.get(id)?.attemptedAt,success:live.get(id)?.lastSuccess??asOf};
 if(!ready)return {...meta,kind:'unavailable',minimum:100};
 const season=event.openingSeason??rows[0][1],noGoals=rows.filter(r=>!r[5].length).length;
 const pair=firstGoalPair(rows,{season,start:event.start,phase:'competition',home:event.home.id,away:event.away.id,neutral:event.neutral},at);
 const sheets=openingLineups(updates,at),average=1-noGoals/rows.length;
 return {...meta,sheets,stage:sheets.every(Boolean)?'confirmed':'provisional',pair,kind:pair?'matchup':'average',
  version:'verified-clock-v1',method:pair?'Team matchup · Experimental':'Competition average',noGoals,average,yes:pair?.yes??average,limited:!pair};
}
