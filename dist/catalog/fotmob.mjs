import links from '../data/minute-links.json' with {type:'json'};
const root='https://www.fotmob.com';
export const competitions={
 'ita.3':[147,'ITA','serie-c','abc'],'fra.3':[8970,'FRA','ligue-3'],'ned.3':[9195,'NED','tweede-divisie'],
 'ger.3':[208,'GER','3-liga'],'esp.3':[8968,'ESP','primera-federacion','ab'],
 'por.3':[9112,'POR','liga-3','ab'],'por.2':[185,'POR','liga-portugal-2']
};
export const scheduleURL=id=>{const [n,,slug]=competitions[id.slice(0,5)];return root+'/leagues/'+n+'/fixtures/'+slug};
export const reportURL=id=>root+'/match/'+id;
export function page(html){
 const data=html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
 if(!data)throw Error('Missing FotMob data');
 return JSON.parse(data[1]).props.pageProps;
}
export function schedule(p,key,season){
 const [id,country,,groups]=competitions[key],d=p.details;
 if(d.id!==id||d.country!==country||d.gender!=='male'||d.selectedSeason!==season)throw Error('Unexpected competition or season');
 if(key==='esp.3'){
  const tables=p.table[0].data.tables;
  const ids=['Group 1','Group 2'].flatMap(name=>{
   const group=tables.filter(t=>t.leagueName===name);
   if(group.length!==1||group[0].table.all.length!==20)throw Error('Incomplete Spanish groups');
   return group[0].table.all.map(t=>String(t.id));
  });
  if(new Set(ids).size!==40||ids.some(id=>!/^\d+$/.test(id)))throw Error('Ambiguous Spanish membership');
 }
 const result={};
 for(const g of groups||['']){
  const tag=key==='ita.3'?'Girone '+g.toUpperCase():key==='por.3'?'3 Zona '+g.toUpperCase():'Group '+(g==='a'?1:2);
  const members=groups&&new Set(p.table[0].data.tables.find(t=>t.leagueName===tag).table.all.map(t=>String(t.id)));
  const matches=[],seen=new Set();
  for(const m of p.fixtures.allMatches){
   const s=m.status;
   if(groups&&(!members.has(String(m.home.id))||!members.has(String(m.away.id))))continue;
   if(key==='por.3'&&(m.group!==g.toUpperCase()||Number(m.round)>18||Date.parse(s.utcTime)>=Date.UTC(Number(season.slice(5)),1,1)))continue;
   if(key==='esp.3'&&m.group!=null&&String(m.group)!==tag.slice(-1))continue;
   if(!/^\d+$/.test(m.home.id)||!/^\d+$/.test(m.away.id)||m.home.id===m.away.id||!/^\d+$/.test(m.id)||seen.has(m.id)||!Number.isFinite(Date.parse(s.utcTime))||s.cancelled||s.awarded||s.started&&!s.finished||s.finished&&(s.reason?.short!=='FT'||!/^\d+ - \d+$/.test(s.scoreStr)))continue;
   seen.add(m.id); matches.push(m);
  }
  if(matches.length<(groups?members.size:10))throw Error('Empty FotMob schedule');
  result[key+g]=matches;
 }
 return result;
}
export function minutes(p,m,key){
 const g=p.general,s=p.header.status;
 if(String(g.matchId)!==m.id||String(g.homeTeam.id)!==m.home.id||String(g.awayTeam.id)!==m.away.id||
   ![g.leagueId,g.parentLeagueId].includes(competitions[key.slice(0,5)][0])||Date.parse(s.utcTime)!==Date.parse(m.status.utcTime)||
   !s.finished||s.cancelled||s.awarded||s.reason?.short!=='FT'||s.scoreStr!==m.status.scoreStr)throw Error('Report mismatch');
 const score=[0,0],early=[];
 for(const e of p.content.matchFacts.events.events){
  if(e.type!=='Goal'||e.isPenaltyShootoutEvent)continue;
  if(typeof e.isHome!=='boolean'||!Number.isInteger(e.time)||e.time<1||e.time>90)throw Error('Invalid goal');
  score[e.isHome?0:1]++;
  if(score.join()!==e.newScore?.join())throw Error('Goal sequence');
  if(e.time<=5)early.push([e.isHome?m.home.id:m.away.id,e.time]);
 }
 if(score.join(' - ')!==s.scoreStr)throw Error('Incomplete report');
 return early;
}
const boards=new Map();
export async function getBoard(id,year){
 const key=id.slice(0,5),url=scheduleURL(key),season=year+'/'+(year+1);
 const old=boards.get(url);
 if(old?.expires>Date.now()&&old.season===season)return old.task;
 const task=fetch(url,{redirect:'manual',signal:AbortSignal.timeout(9000)}).then(async r=>{
  if(!r.ok)throw Error('FotMob HTTP '+r.status);
  return schedule(page(await r.text()),key,season);
 });
 boards.set(url,{season,task,expires:Date.now()+600000});
 task.catch(()=>{if(boards.get(url)?.task===task)boards.delete(url)});
 return task;
}
export function minuteTeam(id,team){
 return String(team).startsWith('fm-')?team.slice(3):links[id]?.[team]?.[0];
}
export async function fotmobRows(id,year){
 const matches=(await getBoard(id,year))[id];
 const team=t=>({id:'fm-'+t.id,name:t.name,short:t.shortName,
  aliases:Object.values(links[id]??{}).find(x=>x[0]===t.id)?.slice(1)??[]});
 return matches.map(m=>({id:'fm-'+m.id,start:m.status.utcTime,home:team(m.home),away:team(m.away),
  scores:m.status.finished?m.status.scoreStr.split(' - ').map(Number):undefined,source:scheduleURL(id),sourceName:'FotMob'}));
}
