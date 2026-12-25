import {lineupName} from '../dist/core/opening-goal.mjs';
import {formation} from '../dist/core/opening-style.mjs';
import {validXI} from '../dist/core/xi-trial.mjs';
const ms=Date.parse;
const leagues={'bel.1':'belgium-first-division-a','afc.champions':'afc-champions-league','por.1':'portugal-primeira-liga'};
const alias={'bel.1':{'RAAL La Louvière':'La Louvière','Waasland-Beveren':'SK Beveren','Sint-Truidense':'Sint-Truiden'},'por.1':{Estrela:'Estrela da Amadora',Braga:'SC Braga'}};
const same=(g,side,name)=>[g[side],alias[g.code]?.[g[side]]].some(v=>v&&lineupName(v)===lineupName(name));
const site='https://www.sportsgambler.com/lineups/football/';
const portugal='https://nerdytips.com/football-predictions-for-primeira-liga-portugal';
export function sportsXI(g,index,h,id,at){
 const slug=leagues[g.code];
 if(!slug||!/^\d+$/.test(id)||!index.includes('rel="#lineup'+id+'"')||!index.includes('id="lineup'+id+'"'))return;
 const headers=[...h.matchAll(/<h3><span>([^<]+) Predicted Lineup<\/span> <span class="lineups-toggle-formation">([\d-]+)<\/span>/g)];
 if(headers.length!==2||!same(g,'home',headers[0][1])||!same(g,'away',headers[1][1]))return;
 const halves=h.split('class="lineups-home reverse"')[1]?.split('class="lineups-away"');
 if(halves?.length!==2)return;
 const names=[],roles=[],formations=[];
 for(const [i,half] of halves.entries()){
  const shape=formation(headers[i][2]);
  if(!shape)return;
  const lines=half.split(/<div class="players-line(?: goalie)?">/).slice(1).map(row=>
   [...row.matchAll(/<span class="player-name">([^<]+)<\/span>/g)].map(m=>m[1].trim()));
  if(lines.map(x=>x.length).join('-')!=='1-'+shape)return;
  names.push(lines.flat());formations.push(shape);
  roles.push(lines.flatMap((row,j)=>row.map(()=>j===0?'keeper':j===1?'defence':j===lines.length-1?'attack':'other')));
 }
 const x={url:site+slug+'/#lineup'+id,names,roles,formations,kind:'predicted',at};
 if(validXI(x,g.start,ms(at),g.code))return x;
}
export function portugueseXI(g,h,url,at){
 if(g.code!=='por.1'||!h.includes(portugal)||!h.includes('data-status="Not Started" data-kick-ts="'+ms(g.start)/1000+'"'))return;
 const panel=h.split('>Predicted Lineups</h2>')[1];
 const time=Number(panel?.match(/class="md-xi-when"><span data-nt-dt="(\d+)"/)?.[1])*1000;
 if(!(time<=ms(at)&&time>ms(at)-48*3600000))return;
 const lists=[...panel.matchAll(/<ul class="md-xi-team" aria-label="([^"]+)">([^]*?)<\/ul>/g)];
 if(lists.length!==2||!same(g,'home',lists[0][1])||!same(g,'away',lists[1][1]))return;
 const names=[],roles=[];
 for(const list of lists){
  const players=[...list[2].matchAll(/class="md-xi-pl [^>]*title="(?:\d+ )?([^"·]+) · ([A-Z]+) · /g)];
  names.push(players.map(m=>m[1].trim()));
  roles.push(players.map(m=>m[2]==='GK'?'keeper':/^(CB|LB|RB|LWB|RWB)$/.test(m[2])?'defence':/^(ST|CF|RW|LW)$/.test(m[2])?'attack':'other'));
 }
 const x={url,at,updated:new Date(time).toISOString(),names,roles,kind:'predicted'};
 if(roles.every(a=>a.filter(x=>x==='keeper').length===1)&&validXI(x,g.start,ms(at),g.code))return x;
}
export async function moreXI(g,fixture,get){
 if(g.code==='por.1'){
  const {value}=await get(portugal);
  const entries=[...value.matchAll(/"homeTeam":\{"@type":"SportsTeam","name":"([^"]+)"\},"awayTeam":\{"@type":"SportsTeam","name":"([^"]+)"\},"eventStatus":"https:\/\/schema.org\/EventScheduled","url":"(https:\/\/nerdytips\.com\/match-details\/[a-z0-9-]+-prediction-\d+)","startDate":"([^"]+)"/g)]
   .filter(m=>same(g,'home',m[1])&&same(g,'away',m[2])&&ms(g.start)===ms(m[4]));
  if(entries.length===1){
   const url=entries[0][3],d=await get(url),x=portugueseXI(g,d.value,url,d.at);
   if(x)return x;
  }
 }
 // fixture comes only from a directory and match page verified against kickoff, sides and competition.
 if(!leagues[g.code]||!/^\d+$/.test(fixture))return;
 const index=await get(site+leagues[g.code]+'/');
 if(!index.value.includes('rel="#lineup'+fixture+'"'))return;
 const data=await get('https://www.sportsgambler.com/lineups/lineups-load2.php?id='+fixture);
 return sportsXI(g,index.value,data.value,fixture,data.at);
}
