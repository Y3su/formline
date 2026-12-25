import {page,competitions,minuteTeam,getBoard} from '../catalog/fotmob.mjs';
import {sameClub} from './player-sources.mjs';
import {lineupName} from '../core/opening-goal.mjs';

import {women} from '../core/womens-soccer.mjs';
// Require matching directory ID, gender and country before looking up the fixture.
const divisions={
 'eng.1':[47,"ENG","premier-league"],
 'uefa.champions':[42,"INT","champions-league"],
 'uefa.europa':[73,"INT","europa-league"],
 'ita.coppa_italia':[141,"ITA","coppa-italia"],
 'ned.cup':[235,"NED","knvb-cup"],
 'uefa.wchampions':[9375,"INT","womens-champions-league"],
 'eng.w.1':[9227,"ENG","wsl"],
 'esp.w.1':[9907,"ESP","liga-f"],
 'aus.w.1':[9495,"AUS","league-women"],
 'fra.w.1':[9677,"FRA","premiere-ligue-feminine"],
 'usa.nwsl':[9134,"USA","nwsl"],
 'mex.w.1':[9906,"MEX","liga-mx-femenil"],
 'ned.w.1':[10289,"NED","eredivisie-vrouwen"],
 'can.w.nsl':[10872,"CAN","northern-super-league"],
 'concacaf.gold':[298,"INT","concacaf-gold-cup"],
 'afc.asian.cup':[290,"INT","asian-cup"],
 'fifa.worldq.uefa':[10195,"INT","world-cup-qualification-uefa"],
 'fifa.worldq.conmebol':[10199,"INT","world-cup-qualification-conmebol"],
 'esp.copa_del_rey':[138,'ESP','copa-del-rey'],'uefa.europa.conf':[10216,'INT','conference-league'],
 'esp.1':[87,'ESP','laliga'],'ger.1':[54,'GER','bundesliga'],'ita.1':[55,'ITA','serie'],
 'fra.1':[53,'FRA','ligue-1'],'ned.1':[57,'NED','eredivisie'],'por.1':[61,'POR','liga-portugal'],
 'eng.2':[48,'ENG','championship'],'eng.3':[108,'ENG','league-one'],'eng.4':[109,'ENG','league-two'],
 'ger.2':[146,'GER','2-bundesliga'],'esp.2':[140,'ESP','laliga2'],'ita.2':[86,'ITA','serie-b'],
 'fra.2':[110,'FRA','ligue-2'],'ned.2':[111,'NED','eerste-divisie'],'bel.1':[40,'BEL','first-division'],
 'sco.1':[64,'SCO','premiership'],'aut.1':[38,'AUT','bundesliga'],'tur.1':[71,'TUR','super-lig'],
 'bra.1':[268,'BRA','serie'],'arg.1':[112,'ARG','liga-profesional'],'mex.1':[230,'MEX','liga-mx'],
 'usa.1':[130,'USA','mls'],'aus.1':[113,'AUS','league'],'jpn.1':[223,'JPN','j-league'],
 'ksa.1':[536,'KSA','saudi-pro-league'],'eng.fa':[132,'ENG','fa-cup'],'eng.league_cup':[133,'ENG','efl-cup'],
 'uefa.nations':[9806,'INT','uefa-nations-league'],'afc.champions':[525,'INT','afc-champions-league-elite'],
 'caf.nations':[289,'INT','africa-cup-nations'],'uefa.euro':[50,'INT','euro'],'fifa.world':[77,'INT','world-cup'],
 'conmebol.america':[44,'INT','copa-america'],'conmebol.libertadores':[45,'INT','copa-libertadores']
};
const root='https://www.fotmob.com';
const sides=['home','away'];
const lower=id=>competitions[id.slice(0,5)];
export const competition=id=>divisions[id]??lower(id);
export function sheetSource(id){
 const league=competition(id);
 return league?{name:'FotMob',url:root+'/leagues/'+league[0]+'/fixtures/'+league[2]}:null;
}
export function matchReport(p,m,id,url,at,trial=false){
 const g=p.general,status=p.header?.status,l=p.content?.lineup;
 if(!g||!status||String(g.matchId)!==String(m.id)||![g.leagueId,g.parentLeagueId].includes(competition(id)[0])||
    Date.parse(status.utcTime)!==Date.parse(m.status.utcTime)||status.started!==false||status.cancelled||status.awarded||status.finished||
    !(Date.parse(at)<Date.parse(status.utcTime))||!sides.every(s=>String(g[s+'Team']?.id)===String(m[s].id)))throw Error('Match mismatch');
 if(!l||l.source==='lastStartingLineups'||l.lineupType==='lastStarting11')return null;
 const predicted=['predicted','possible','expected'].includes(l.lineupType);
 if(predicted&&!trial)return null;
 if(!predicted&&!['standard','confirmed'].includes(l.lineupType)||String(l.matchId)!==String(m.id))throw Error('Lineup status unavailable');
 const ids=new Set();
 const names=sides.map(side=>{
  const t=l[side+'Team'];
  if(String(t?.id)!==String(m[side].id)||t.starters?.length!==11)throw Error('Incomplete XI');
  const players=t.starters.map(player=>{
   if(!player.id||!lineupName(player.name)||ids.has(String(player.id)))throw Error('Player identity');
   ids.add(String(player.id));
   return player.name;
  });
  if(new Set(players.map(lineupName)).size!==11)throw Error('Duplicate player');
  return players;
 });
 if(trial)return {url,at,kind:predicted?'predicted':l.lineupType==='confirmed'?'confirmed':'reported',names,
  roles:sides.map(s=>l[s+'Team'].starters.map(x=>{const n=x.positionId;return n===11?'keeper':n>=20&&n<40?'defence':n>=80&&n<120?'attack':'other'})),
  formations:sides.map(s=>l[s+'Team'].formation)};
 return {source:{name:'FotMob · '+(l.lineupType==='confirmed'?'confirmed':'reported')+' starters',url},
  observedAt:at,names,official:false,confirmed:l.lineupType==='confirmed',untimed:true};
}
export async function readSupplement(event,id,get,trial=false){
 const spec=competition(id);
 let rows;
 if(lower(id)){
  const d=new Date(event.start);
  rows=(await getBoard(id,d.getUTCFullYear()-Number(d.getUTCMonth()<6)))[id];
 }else{
  const data=page((await get(sheetSource(id).url,600000,'text')).value);
  if(data.details?.gender!==(women[id]?'female':'male')||data.details.id!==spec[0]||data.details.country!==spec[1])throw Error('Invalid competition');
  rows=data.fixtures.allMatches;
 }
 const games=rows.filter(m=>/^\d+$/.test(m.id)&&Date.parse(m.status?.utcTime)===Date.parse(event.start)&&
   !m.status.cancelled&&!m.status.started&&!m.status.awarded&&!m.status.finished&&
   sides.every(s=>lower(id)?String(minuteTeam(id,event[s].id))===String(m[s].id):sameClub(m[s],event[s])));
 if(games.length!==1)throw Error('Fixture not verified');
 const url=root+'/match/'+games[0].id;
 const data=await get(url,45000,'text');
 return matchReport(page(data.value),games[0],id,url,data.at,trial);
}
