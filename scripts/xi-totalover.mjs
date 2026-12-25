import {lineupName} from '../dist/core/opening-goal.mjs';
import {validXI} from '../dist/core/xi-trial.mjs';
const root='https://totalover.com/football/';
const league={'afc.champions':[88,'AFC Champions League Elite'],'aus.w.1':[115,'A-League Women']};
const team=(g,s)=>g.code==='aus.w.1'?(g[s].trim()==='Western Sydney'?'Western Sydney Wanderers':g[s].trim())+' W':g[s].trim();
const day=g=>new Date(g.start).toISOString().slice(0,10);
// Read a single JSON object from a public page. Never evaluate page scripts.
function matchObject(text,id){
 const marker='"match":{"id":'+id+',';
 const start=text.indexOf(marker);
 if(start<0)return;
 let depth=0,string=false;
 for(let i=start+8;i<text.length;i++){
  const ch=text[i];
  if(string&&ch==='\\'){i++;continue}
  if(ch==='"')string=!string;
  if(string)continue;
  if(ch==='{')depth++;
  if(ch==='}'&&--depth===0)return JSON.parse(text.slice(start+8,i+1));
 }
}
export function totalReport(g,m,url,at){
 const spec=league[g.code],teams=[m?.teamHome,m?.teamAway];
 if(!spec||!m||m.state?.state!=='NS'||m.is_deleted!==0||m.league?.id!==spec[0]||m.league.name!==spec[1]||
  !url.endsWith('-'+day(g)+'-'+m.id)||Date.parse(m.starting_at)!==Date.parse(g.start)||teams[0]?.id===teams[1]?.id||
  !['home','away'].every((s,i)=>teams[i]?.id&&lineupName(teams[i].name)===lineupName(team(g,s)))||
  g.savedPreview&&!g.savedPreview.endsWith('/'+m.externalId))throw Error('Match mismatch');
 if(teams.some(t=>t.lineup?.length||!t.predictedLineup?.length))return;
 const sides=teams.map(t=>t.predictedLineup.filter(r=>r.type?.developer_name==='PREDICTED_LINEUP'));
 if(sides.some(s=>s.length!==1||s[0].players?.length!==11))return;
 const players=sides.map(s=>s[0].players),ids=players.flat().map(p=>p.player?.id);
 if(!ids.every(Number.isSafeInteger)||new Set(ids).size!==22)return;
 const report={url,at,kind:'predicted',names:players.map(side=>side.map(p=>p.player_name))};
 if(validXI(report,g.start,Date.parse(at),g.code))return report;
}
export async function totalOver(g,get){
 if(!league[g.code])return;
 const d=day(g),list=await get(root+'matches/'+d);
 const pair=lineupName(team(g,'home')+' vs '+team(g,'away'));
 const paths=new Set([...list.value.matchAll(/href="\/football\/match\/([a-z0-9-]+)-(\d{4}-\d\d-\d\d)-(\d+)"/g)]
  .filter(m=>m[2]===d&&lineupName(m[1])===pair).map(m=>m[1]+'-'+d+'-'+m[3]));
 if(paths.size!==1)return;
 const url=root+'match/'+[...paths][0],id=url.split('-').at(-1);
 const {value,at}=await get(url),objects=[];
 for(const [,str] of value.matchAll(/<script[^>]*>self\.__next_f\.push\((\[.*?\])\)<\/script>/gs)){
  const payload=JSON.parse(str)[1];
  if(typeof payload!=='string')continue;
  const m=matchObject(payload,id);
  if(m)objects.push(m);
 }
 if(objects.length!==1)return;
 return {url,at,report:totalReport(g,objects[0],url,at)};
}
