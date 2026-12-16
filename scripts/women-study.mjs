import {page} from '../dist/catalog/fotmob.mjs';
// Public reads never receive the private transport or its headers.
export async function wslEvidence(known,read=fetch){
 const get=async path=>{
  const response=await read('https://www.fotmob.com/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('WSL 2 unavailable');
  return page(await response.text());
 };
 const p=await get('leagues/9294/fixtures/wsl-2');
 const {id,gender}=p.details;
 if(id!==9294||gender!=='female')throw Error('Wrong competition');
 const games=p.fixtures.allMatches.map(({id,home,away,status})=>({id,home,away,status}));
 const reports={};
 const pending=games.filter(m=>/^\d+$/.test(m.id)&&m.status.finished&&!m.status.cancelled&&!m.status.awarded&&m.status.reason?.short==='FT'&&known[m.id]!==m.status.scoreStr);
 for(const m of pending.slice(0,6)){
  const {general:g,header,content}=await get('match/'+m.id);
  const {leagueId,matchId,homeTeam,awayTeam}=g;
  const events=content.matchFacts.events.events.filter(x=>x.type==='Goal').map(({type,time,isHome,isPenaltyShootoutEvent})=>({type,time,isHome,isPenaltyShootoutEvent}));
  reports[m.id]={general:{leagueId,matchId,homeTeam,awayTeam},header:{status:header.status},content:{matchFacts:{events:{events}}}};
 }
 return {at:new Date().toISOString(),schedule:{details:{id,gender},fixtures:{allMatches:games}},reports};
}
import {formline} from './refresh-service.mjs';
import {women} from '../dist/core/womens-soccer.mjs';

export async function runStudy(token,send=fetch){
 if(!token)throw Error('Missing Site credential');
 const api=formline(token,send);
 const codes=[...Object.keys(women),'wsl2','dfb2'];
 const pending=codes.slice(),failed=[],delayed=[];
 await Promise.all([1,2].map(async()=>{
  while(pending.length){
   const id=pending.shift();
   try{
    let r=await api.women(id);
    if(id==='wsl2'&&r.known&&r.failed){
     const evidence=await wslEvidence(r.known).catch(()=>null);
     if(evidence)r=await api.women(id,evidence);
    }
    if(!r.verified||!Number.isFinite(Date.parse(r.at)))failed.push(id);
    else if(r.failed)delayed.push(id);
   }catch{failed.push(id)}
  }
 }));
 if(delayed.length)console.log('::warning::Retained previous data for '+delayed.join(', '));
 if(failed.length)throw Error('Unverified women’s study groups: '+failed.join(', '));
 console.log('Read back '+codes.length+' independent study groups, '+delayed.length+' with coverage gaps.');
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/scripts/women-study.mjs')){
 const token=process.env.SITE_ACCESS;
 delete process.env.SITE_ACCESS;
 runStudy(token).catch(e=>{console.error(e.message);process.exitCode=1});
}
