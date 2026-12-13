import {slug,ms,DAYS} from '../core/math.mjs';
import {parseCSV} from '../core/csv.mjs';

const files=new Map();
async function observedCsv(url) {
  const old=files.get(url);
  if(old?.until>Date.now())return old.task;
  const task=fetch(url,{signal:AbortSignal.timeout(8000)}).then(async r=>{
    if(!r.ok)throw Error('Tour stats unavailable');
    return parseCSV(await r.text());
  });
  files.set(url,{until:Date.now()+3600000,task});
  return task;
}
function box(served,won,other,otherWon) {
  if (![served,won,other,otherWon].every(Number.isInteger) || served<=0 || other<=0 ||
    won<0 || otherWon<0 || won>served || otherWon>other) return null;
  return {servePoints:served,serveWon:won,returnPoints:other,returnWon:other-otherWon};
}
function attach(game,home,away,source,surface) {
  if (!home || !away) return false;
  game.result={...game.result,teams:{home,away},statsSource:source};
  if (['Grass','Clay','Hard','Carpet'].includes(surface)) game.surface=surface;
  return true;
}
const scoreKey=sets=>sets.map(s=>s.join('-')).join(' ');
async function archivedStats(history,event,sources) {
  const year=event.start.slice(0,4),atp=event.league==='ATP';
  const files=atp?['ongoing_tourneys.csv',year+'.csv']:['wta_ongoing_tourneys.csv',year+'_wta.csv'];
  for (const name of files) {
    const url='https://stats.tennismylife.org/data/'+name;
    const rows=await observedCsv(url).catch(()=>[]), source={name:'TennisMyLife · completed match statistics',url};
    for (const game of history.filter(g=>!g.result.teams)) {
      const homeWon=game.result.home>game.result.away;
      const w=slug(game[homeWon?'home':'away'].name),l=slug(game[homeWon?'away':'home'].name);
      const scores=scoreKey(game.result.sets.map(pair=>homeWon?pair:[pair[1],pair[0]]));
      const candidates=rows.filter(r=>{
        if(slug(r.winner_name)!==w || slug(r.loser_name)!==l || r.score.replace(/\(\d+\)/g,'')!==scores) return false;
        const stamp=String(r.tourney_date), age=ms(game.start)-ms(stamp.slice(0,4)+'-'+stamp.slice(4,6)+'-'+stamp.slice(6,8));
        const t=slug(r.tourney_name);
        return t && (slug(game.tournament).includes(t)||slug(game.venue).includes(t)) && age>=-DAYS && age<16*DAYS;
      });
      if(candidates.length!==1)continue;
      const r=candidates[0];
      if(['w_svpt','w_1stWon','w_2ndWon','l_svpt','l_1stWon','l_2ndWon'].some(k=>!/^\d+$/.test(r[k])))continue;
      const wp=+r.w_svpt, ww=+r.w_1stWon + +r.w_2ndWon, lp=+r.l_svpt, lw=+r.l_1stWon + +r.l_2ndWon;
      const winner=box(wp,ww,lp,lw),loser=box(lp,lw,wp,ww);
      if(attach(game,homeWon?winner:loser,homeWon?loser:winner,source,r.surface) && !sources.includes(source))sources.push(source);
    }
  }
}
async function wtaStats(history,event,get,sources,at) {
  const code={'LP Open by IND':2076,'IEB+ Argentina Open':2052}[event.tournament];
  if(!code)return;
  const url='https://api.wtatennis.com/tennis/tournaments/'+code+'/'+event.start.slice(0,4)+'/matches';
  const draw=await get(url,300000);
  const names=(r,side)=>slug(r['PlayerNameFirst'+side]+' '+r['PlayerNameLast'+side]);
  for(const h of history.filter(g=>g.tournament===event.tournament&&!g.result.teams).slice(-8)) {
    const rows=draw.matches.filter(r=>r.MatchState==='F' && r.DrawMatchType==='S' && ms(r.LastUpdated)<=ms(at) &&
      Math.abs(ms(r.MatchTimeStamp)-ms(h.start))<12*3600000 &&
      [names(r,'A'),names(r,'B')].sort().join('|')===[slug(h.home.name),slug(h.away.name)].sort().join('|'));
    if(rows.length!==1)continue;
    const r=rows[0], link=url+'/'+r.MatchID+'/stats',stats=await get(link,86400000);
    const s=stats.find(m=>m.setnum===0 && m.matchid===r.MatchID);
    if(!s)continue;
    const a=box(s.totservplayeda,s.ptstotwonserva,s.totservplayedb,s.ptstotwonservb);
    const b=box(s.totservplayedb,s.ptstotwonservb,s.totservplayeda,s.ptstotwonserva);
    const homeA=names(r,'A')===slug(h.home.name), src={name:'WTA match stats · '+h.home.abbr+' / '+h.away.abbr,url:link};
    if(attach(h,homeA?a:b,homeA?b:a,src,'Clay')) sources.push(src);
  }
}
export async function enrichTennis(history,event,get,at) {
  const sources=[];
  if(event.league==='WTA') await wtaStats(history,event,get,sources,at).catch(()=>{});
  await archivedStats(history,event,sources);
  return sources;
}
