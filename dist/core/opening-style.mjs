import {lineupName} from './opening-goal.mjs';
export const styleURL=(league,key)=>'https://site.api.espn.com/apis/site/v2/sports/soccer/'+league+'/summary?event='+key+'&lang=en&region=us';
export const formation=x=>typeof x==='string'&&/^[1-5](-[1-5]){2,4}$/.test(x)&&x.split('-').reduce((a,b)=>a+Number(b),0)===10?x:null;

// A completed game's XI and commentary can inform only subsequent fixtures.
export function readStyle(d,league,[id,season,start,h,a,goals,phase],seen){
 const c=d.header?.competitions?.[0],teams=[h,a];
 if(!c?.status?.type?.completed||String(c.id)!==id||d.header.league?.slug!==league||
    Date.parse(c.date)!==Date.parse(start)||!Array.isArray(goals))return null;
 const sides=teams.map((team,i)=>c.competitors?.find(t=>t.homeAway===(i?'away':'home')&&String(t.id)===team));
 if(!sides.every(Boolean))return null;
 const commentary=d.commentary??[];
 if(!commentary.some(r=>r.play?.period?.number===1&&r.play.clock?.value>=300)||
   !commentary.some(r=>(r.play?.period?.number===1&&r.play.type?.type==='kickoff'&&r.play.clock?.value===0)||(r.time?.value===0&&r.text==='First Half begins.')))return null;
 const stats=teams.map(team=>{
  const squad=d.rosters?.find(s=>String(s.team.id)===team);
  const players=(squad?.roster??[]).filter(p=>p.starter===true).map(p=>lineupName(p.athlete?.displayName));
  return {xi:players.length===11&&players.every(Boolean)&&new Set(players).size===11?players:[],
   shape:formation(squad?.formation),shots:0,box:0,corners:0,shooters:[]};
 });
 if(commentary.some(r=>r.time?.value<300&&!r.play&&/^(Attempt |Goal[.!]|Corner,|Penalty (saved|missed))| hits the (bar|post) /i.test(r.text)))return null;
 const used=new Set();
 for(const row of commentary){
  const p=row.play;
  if(p?.period?.number!==1||p.clock?.value>=300)continue;
  const type=p.type?.type,corner=type==='corner-awarded';
  if(!corner&&!/^shot-|^goal$|^penalty-(?:missed|saved|scored)/.test(type)&&
   !/^Attempt (?:saved|missed|blocked)\.|^Goal[.!]| hits the (?:bar|post) |^Penalty (?:saved|missed)/i.test(row.text??''))continue;
  if(/own.goal|cancelled|overturned/i.test(type+' '+row.text))continue;
  if(!Number.isInteger(p.clock?.value)||p.clock.value<0||!p.id)return null;
  if(used.has(p.id))continue;
  used.add(p.id);
  const side=sides.findIndex(t=>p.team?.id?String(p.team.id)===String(t.id):
   p.team?.displayName&&lineupName(t.team?.displayName)===lineupName(p.team.displayName));
  if(side<0)return null;
  const s=stats[side];
  if(corner){s.corners++;continue}
  if(/^goal$/.test(type)&&!goals.some(g=>g[0]===teams[side]&&g[1]===p.clock.value))continue;
  s.shots++;
  if(/inside the box|side of the box|centre of the box|six yard box|close range|penalty spot|^Penalty/i.test(row.text))s.box++;
  const shooter=lineupName(p.participants?.[0]?.athlete?.displayName);
  if(s.xi.includes(shooter))s.shooters.push(shooter);
 }
 return {id,season,start,h,a,phase,stats,seen};
}
