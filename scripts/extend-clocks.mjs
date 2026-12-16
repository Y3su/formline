import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {women,womenPhase} from '../dist/core/womens-soccer.mjs';
export const codes={...Object.fromEntries(Object.entries(women).map(([id,v])=>[id,v[0]])),'esp.copa_del_rey':'3951','eng.league_cup':'3920','ned.cup':'3957','ita.coppa_italia':'3956','eng.4':'3916','ksa.1':'21231','jpn.1':'750','aus.1':'3906'};
export function audited(id,body,cutoff){
 const league=codes[id];
 if(!league||!body.leagues?.some(l=>l.slug===id&&String(l.id)===league)||!Array.isArray(body.events)||body.events.length>=1000)throw Error('Incomplete scoreboard '+id);
 const rows=[];
 for(const e of body.events){
  const c=e.competitions?.[0];
  if(women[id]&&!womenPhase(id,e.season?.slug))continue;
  if(!c||!c.uid?.includes('~l:'+league+'~')||!Number.isInteger(e.season?.year)||!c.status?.type?.completed||
    !['STATUS_FULL_TIME','STATUS_FINAL_PEN','STATUS_FINAL_AET','STATUS_FINAL_PENALTIES','STATUS_FINAL_ET'].includes(c.status.type.name)||
    !(Date.parse(c.date)+21600000<cutoff))continue;
  const sides=['home','away'].map(s=>c.competitors.find(t=>t.homeAway===s));
  if(!sides.every(t=>t?.id&&/^\d+$/.test(String(t.score))))continue;
  const ids=sides.map(t=>String(t.id));
  const goals=(c.details??[]).filter(d=>d.scoringPlay&&!d.shootout);
  if(!sides.every((t,i)=>Number(t.score)===goals.filter(d=>String(d.team?.id)===ids[i]).length)||
   !goals.every(d=>ids.includes(String(d.team?.id))&&Number.isInteger(d.clock?.value)&&d.clock.value>0&&d.clock.value<9000&&!/disallow|overturn/i.test(d.type?.text??'')))continue;
  rows.push([String(c.id),e.season.year,c.date,...ids,goals.filter(g=>g.clock.value<300).map(g=>[String(g.team.id),g.clock.value]),'competition']);
 }
 return rows;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.includes('--download')){
  const seed=JSON.parse(fs.readFileSync('dist/data/additional-clocks.json'));
  fs.mkdirSync('.cache',{recursive:true});
  for(const id of Object.keys(codes))for(const {url} of seed[id].sources){
   const month=new URL(url).searchParams.get('dates');
   if(!/^\d{6}$/.test(month)||url!=='https://site.api.espn.com/apis/site/v2/sports/soccer/'+id+'/scoreboard?dates='+month+'&limit=1000')throw Error('Invalid source');
   const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error('ESPN HTTP '+response.status);
   const body=await response.json();
   audited(id,body,Date.now());
   fs.writeFileSync('.cache/clocks-'+id+month+'.json',JSON.stringify(body));
   await new Promise(r=>setTimeout(r,400));
  }
 }
 const output={},cutoff=Date.now();
 for(const id of Object.keys(codes)){
  const rows=new Map(),sources=[];
  for(const file of fs.readdirSync('.cache').filter(f=>f.startsWith('clocks-'+id)&&f.endsWith('.json'))){
   const month=file.slice(-11,-5);
   if(!/^\d{6}$/.test(month))continue;
   const body=JSON.parse(fs.readFileSync('.cache/'+file));
   const valid=audited(id,body,cutoff);
   for(const row of valid)rows.set(row[0],row);
   sources.push({url:'https://site.api.espn.com/apis/site/v2/sports/soccer/'+id+'/scoreboard?dates='+month+'&limit=1000',checkedAt:fs.statSync('.cache/'+file).mtime.toISOString(),accepted:valid.length});
  }
  if(!sources.length)throw Error('Missing inputs for '+id);
  const history=[...rows.values()].sort((a,b)=>Date.parse(b[2])-Date.parse(a[2]));
  console.log(id,history.length,history.filter(r=>r[5].length).length,history[0]?.[2]);
  output[id]={sources,rows:history};
 }
 fs.writeFileSync('dist/data/additional-clocks.json',JSON.stringify(output)+'\n');
}
