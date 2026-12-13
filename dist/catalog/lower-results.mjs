// Fixtures from these providers never use ESPN's participant or event namespace.
import {fotmobRows} from './fotmob.mjs';
import {regions,regionRows,regionURL} from './regional-results.mjs';
export const resultFeeds = {
  ...Object.fromEntries(Object.entries(regions).map(([id,[name,path,,code]])=>[id,{name,provider:code?'ScoresTV':'AS',catalog:path.split('-')[0]}])),
  'ger.3': {name:'3. Liga',provider:'OpenLigaDB',catalog:'2579233'},
  'por.2': {name:'Liga Portugal 2',provider:'É Golo',catalog:'17555'},
  'por.3a': {name:'Liga 3 · Série A',provider:'É Golo'},
  'por.3b': {name:'Liga 3 · Série B',provider:'É Golo'}
};
const portugueseURL=(year,id)=>'https://egolo.pt/jogos/'+year+'-'+String(year+1).slice(-2)+'/'+(id==='por.2'?'liga-portugal-2':'liga-3')+'/';
export const portGroups=Object.entries(resultFeeds).filter(([,s])=>!s.catalog).map(([profile,s])=>({
  id:'feed-soccer-'+profile,providerProfile:profile,name:s.name,country:'Portugal',aliases:['Liga 3 Portugal',s.name],
  sport:'soccer',gender:'Men',ageGroup:'Senior',reserve:false,format:'Team game',fixtures:[],listed:false,
  fixtureCoverage:'unknown',url:portugueseURL(2026,profile),sourceName:s.provider
}));

export function germany(board,year,url) {
  if(!Array.isArray(board)||!board.length||board.some(m=>m.leagueShortcut!=='bl3'||Number(m.leagueSeason)!==year))throw Error('3. Liga identity mismatch');
  const games=new Map();
  for(const m of board){
    const end=m.matchResults?.find(r=>r.resultTypeKind==='After90Minutes');
    const team=t=>({id:'oldb-'+t.teamId,name:t.teamName,aliases:[t.shortName].filter(Boolean)});
    if(!m.team1?.teamId||!m.team2?.teamId||!m.matchID||!m.matchDateTimeUTC?.endsWith('Z')||m.matchIsFinished!==!!end)continue;
    games.set(m.matchID,{id:'bl3-'+m.matchID,home:team(m.team1),away:team(m.team2),start:m.matchDateTimeUTC,
      scores:end?[end.pointsTeam1,end.pointsTeam2]:undefined,source:url});
  }
  return [...games.values()];
}

// Membership for the 2026/27 first phase only. No cross-group or playoff results.
const members={
  'por.3a':'12323 7281 270092 1122 10244 12204 8155 5633 24884 12170'.split(' '),
  'por.3b':'24850 8323 250215 3112 6997 238101 258659 12314 11114 10124'.split(' ')
};
export function portugal(html,year,id) {
  const url=portugueseURL(year,id), group=members[id];
  if((group&&year!==2026)||!html.includes(url)||!html.includes('sp-lp-jogos__item'))throw Error('Unverified season or phase');
  const games=new Map();
  for(const [,status,body] of html.matchAll(/<li class="sp-lp-jogos__item([^"]*)">([\s\S]*?)<\/li>/g)){
    const matchURL=body.match(/href="([^"]+)"/)?.[1], time=body.match(/datetime="(\d{4}-\d\d-\d\dT\d\d:\d\d)"/)?.[1];
    const teams=[...body.matchAll(/teams\/\d+\/(\d+)\.png"[^>]*>\s*<span>([^<]+)<\/span>/g)];
    if(!time||!matchURL?.startsWith(url)||teams.length!==2||group&&teams.some(t=>!group.includes(t[1])))continue;
    const [home,away]=teams.map(t=>({id:'eg-'+t[1],name:t[2].trim()}));
    const score=body.match(/__placar">\s*(\d+)[–-](\d+)\s*</);
    if(status.trim()!==(score?'is-final':'')||!score&&!/__placar">\s*\d\d:\d\d\s*</.test(body))continue;
    // É Golo prints UTC, including during summer. Future kickoffs must match its structured event.
    const start=time+':00Z';
    if(!score){
      const offset=html.indexOf('"url":"'+matchURL+'"');
      const event=html.slice(offset,offset+1200).split('"@type":"ListItem"')[0];
      if(offset<0||!event.includes('EventScheduled')||Date.parse(event.match(/"startDate":"([^"]+)"/)?.[1])!==Date.parse(start))continue;
    }
    const key='eg-'+year+'-'+teams[0][1]+'-'+teams[1][1];
    games.set(key,{id:key,start,home,away,scores:score?[+score[1],+score[2]]:undefined,source:url});
  }
  if(!games.size)throw Error('No verified results');
  return [...games.values()];
}
const cache=new Map();
export async function alternateResults(id,now,get) {
  const d=new Date(now),year=d.getUTCFullYear()-Number(d.getUTCMonth()<6);
  if(id==='ger.3'){
    const url='https://api.openligadb.de/getmatchdata/bl3/'+year;
    return germany(await get(url),year,url);
  }
  const url=regions[id]?regionURL(id,year):portugueseURL(year,id);
  if(!(cache.get(url)?.expires>Date.now())){
    const task=fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Accept:'text/html'}}).then(r=>{
      if(!r.ok)throw Error('Schedule HTTP '+r.status);
      return r.text();
    });
    cache.set(url,{task,expires:Date.now()+600000});
    task.catch(()=>{if(cache.get(url)?.task===task)cache.delete(url);});
  }
  const html=await cache.get(url).task;
  return regions[id]?regionRows(html,id,year):portugal(html,year,id);
}

// Try the independent public schedule first where the original feed rejected hosted requests.
export async function lowerResults(id,now,get){
  const year=new Date(now).getUTCFullYear()-Number(new Date(now).getUTCMonth()<6);
  const original=()=>alternateResults(id,now,get);
  const fotmob=()=>fotmobRows(id,year);
  const [primary,backup]=resultFeeds[id].provider==='ScoresTV'?[fotmob,original]:[original,fotmob];
  return primary().catch(backup);
}
