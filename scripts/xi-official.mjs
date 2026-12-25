import {validXI} from '../dist/core/xi-trial.mjs';
import {styleURL} from '../dist/core/opening-style.mjs';
const ms=Date.parse;
const root='https://aleagues.com.au/match/a-league-women/';
const slug=name=>({'Western Sydney':'western-sydney-wanderers','Sydney FC':'sydney'}[name.trim()]??name.trim().toLowerCase().replace(/ /g,'-'));
export function leagueURL(g){
 const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Australia/Sydney'}).format(new Date(g.start)).replaceAll('/','-');
 return root+slug(g.home)+'-vs-'+slug(g.away)+'-'+date+'/';
}
export function australianReport(g,url,id,m,p,at){
 if(g.code!=='aus.w.1'||![leagueURL(g),leagueURL(g).slice(0,-1)+'-2/'].includes(url)||!m||m.id!==id||
  m.competition?.code!=='ALW'||m.competition.id!=='9p3nnxhdjahfn8qswpzy8oyc3'||ms(m.kickoff)!==ms(g.start)||m.status!=='scheduled'||
  p.meta?.matchId!==id||m.home?.id===m.away?.id||!['home','away'].every(s=>[m[s].name,m[s].officialName].some(n=>n&&slug(n)===slug(g[s]))))throw Error('Fixture mismatch');
 if(!p.data?.length)return;
 const updated=p.meta.lastUpdated;
 if(p.meta.authority!=='confirmed'||p.data.length!==2||!(ms(updated)<=ms(at)&&ms(updated)>=ms(g.start)-110*60000))return;
 const sides=[m.home,m.away].map(t=>p.data.find(d=>d.teamId===t.id)?.players?.filter(x=>x.isStarter===true)??[]);
 const ids=sides.flat().map(x=>x.id);
 if(!ids.every(Boolean)||new Set(ids).size!==22)return;
 const report={url,at,updated,kind:'confirmed',names:sides.map(side=>side.map(p=>p.name))};
 if(validXI(report,g.start,ms(at),g.code))return report;
}
export async function australian(g,get){
 const base=leagueURL(g);
 for(const url of [base,base.slice(0,-1)+'-2/']){
  let html;
  try{html=(await get(url)).value}catch{continue}
  if(!html.includes('rel="canonical" href="'+url+'"'))continue;
  const id=html.match(/"match\/match-centre":\{"matchId":"([a-z0-9]+)"/)?.[1];
  if(!id)continue;
  const endpoint='https://match.api.aleagues.football/v1/matches/'+id;
  const m=JSON.parse((await get(endpoint)).value).data;
  const d=await get(endpoint+'/lineups');
  return {report:australianReport(g,url,id,m,JSON.parse(d.value),d.at),url,at:d.at};
 }
 throw Error('No matching league page');
}
export async function espn(g,get){
 const id=g.id.split(':')[1];
 if(!/^\d+$/.test(id))throw Error('Missing event');
 const d=await get(styleURL(g.code,id)),p=JSON.parse(d.value),c=p.header?.competitions?.[0];
 if(p.header?.league?.slug!==g.code||String(c?.id)!==id||c.status?.type?.state!=='pre'||ms(c.date)!==ms(g.start)||
  !['home','away'].every((s,i)=>c.competitors.some(t=>t.homeAway===s&&String(t.id)===g.teams[i])))throw Error('Fixture mismatch');
 const url='https://www.espn.com/soccer/match/_/gameId/'+id,at=d.at;
 const sides=g.teams.map(t=>p.rosters?.find(r=>String(r.team.id)===t)?.roster?.filter(x=>x.starter===true)??[]);
 const ids=sides.flat().map(p=>p.athlete?.id);
 if(!ids.every(Boolean)||new Set(ids).size!==22||ms(g.start)-ms(at)>110*60000)return {url,at};
 const report={kind:'reported',names:sides.map(s=>s.map(x=>x.athlete.displayName)),url,at};
 return {url,at,report:validXI(report,g.start,ms(at),g.code)?report:undefined};
}
