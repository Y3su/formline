import fs from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {clockData} from '../dist/core/clock-data.mjs';
import {indexHistory} from '../dist/core/early-matchup.mjs';
const dir='.cache/guardian/';
fs.mkdirSync(dir,{recursive:true});
const dates=new Set(indexHistory(clockData)['eng.1'].filter(r=>r[1]===2026&&r[2]>='2026-09-15'&&r[2]<'2026-12-07').map(r=>r[2].slice(0,10)));
async function read(url){
 await sleep(470);
 const r=await fetch(url,{signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Error('Guardian '+r.status);
 return (await r.text()).replaceAll('&quot;','"');
}
for(const day of dates){
 const file=dir+day+'.json';
 if(fs.existsSync(file))continue;
 const date='2026/'+new Date(day).toLocaleString('en-GB',{month:'short',timeZone:'UTC'}).toLowerCase().slice(0,3)+'/'+day.slice(-2);
 const listing=await read('https://www.theguardian.com/football/premierleague/'+date+'/all');
 const links=[...new Set([...listing.matchAll(/href="(https:\/\/www.theguardian.com\/football\/live\/[^"]+premier-league[^"]*)"/g)].map(m=>m[1]).filter(u=>u.includes('/'+date+'/')))];
 const games=[];
 for(const link of links){
  let html=await read(link);
  const page=html.match(/"oldest":"(\?page=with:block-[a-z0-9]+)"/)?.[1];
  if(page)html=await read(link+page);
  const blocks=[];
  for(const part of html.split('{"id":"').slice(1)){
   const id=part.match(/^([0-9a-f]{24})","elements":/)?.[1];
   const published=Number(part.match(/"blockFirstPublished":(\d+)/)?.[1]);
   const edited=Number(part.match(/"blockLastUpdated":(\d+)/)?.[1]);
   if(!id||!published||!edited)continue;
   const paragraphs=[...part.split('"blockCreatedOn"')[0].matchAll(/"html":"([^"]+)"/g)].map(m=>m[1].replaceAll('&lt;','<').replaceAll('&gt;','>').replace(/<[^>]*>/g,' ').replaceAll('&amp;','&').replace(/\s+/g,' ').trim());
   if(paragraphs.join('').split(/[,;]/).length>=17)
    blocks.push({url:link+'?page=with:block-'+id+'#block-'+id,published:new Date(published).toISOString(),modified:new Date(edited).toISOString(),paragraphs});
  }
  games.push({link,blocks,checked:new Date().toISOString()});
 }
 console.log(day,games.length,games.flatMap(g=>g.blocks).length);
 fs.writeFileSync(file,JSON.stringify(games));
}
