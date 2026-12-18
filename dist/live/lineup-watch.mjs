import {spanish,spanishMatch,spanishXI} from './spanish-source.mjs';
import {sheetSource,readSupplement} from './soccer-sheets.mjs';
import {openingCompetitionId} from '../core/opening-competition.mjs';
import {lineupName} from '../core/opening-goal.mjs';
import {read,sameClub,european,uefaFixture} from './player-sources.mjs';

const guardian='https://www.theguardian.com/football/';
const ttl=45000;
const iso=t=>new Date(t).toISOString();
const windowMs=90*60000;
const distinct=names=>names.length===11&&names.every(n=>lineupName(n))&&new Set(names.map(lineupName)).size===11;
const pairs=['home','away'];
export function watchProvider(event){
 const id=openingCompetitionId(event);
 if(!event?.providerId||event.openingReplay||!id||!/^(?:(?:fm|eg|bl3|as|stv)-)?[\w.-]+$/.test(event.providerId))return null;
 if(id==='eng.1')return {name:'The Guardian',url:guardian+'premierleague/fixtures'};
 if(Object.hasOwn(european,id))return {name:'UEFA tactical sheet',url:'https://www.uefa.com/'+european[id][2]+'/'};
 return sheetSource(id)??(event.providerFeed==='soccer/'+id?{name:'ESPN',url:'https://www.espn.com/soccer/match/_/gameId/'+event.providerId}:null);
}
function validTimes(event,observed,dates){
 const kick=Date.parse(event.start),seen=Date.parse(observed);
 return seen<kick&&dates.every(t=>kick-t<=windowMs&&t<=seen);
}
const normal=text=>text.replaceAll('&quot;','"').replaceAll('&amp;','&');
const club=(name,team)=>sameClub({name:name.replaceAll('-',' ')},team);
export function guardianFixture(html,event){
 const games=new Set();
 for(const m of normal(html).matchAll(/"tag":"football\/premierleague","name":"Premier League","nation":"English","matches":(\[[^\]]*\])/g)){
  for(const x of JSON.parse(m[1])){
   if(x.kind==='Fixture'&&Date.parse(x.dateTimeISOString)===Date.parse(event.start)&&x.paId&&
     pairs.every(s=>sameClub(x[s+'Team'],event[s])))games.add(x.paId);
  }
 }
 if(games.size!==1)throw Error('Premier League kickoff could not be matched');
}
function teamLine(text,team){
 const pieces=text.replace(/\s*\((?:c|capt|GK)\)/gi,'').split(/\b(?:Subs(?:titutes)?|Bench|Manager):/i)[0].split(/[,;]/);
 if(pieces.length!==11)return null;
 const head=pieces[0].match(/^(.+?)(?:\s*\([0-9– -]+\)\s*:?\s*|\s*[:–]\s*)(.+)$/);
 if(!head||!club(head[1].trim(),team))return null;
 pieces[0]=head[2];
 const names=pieces.map(n=>n.trim().replace(/\.$/,''));
 return distinct(names)&&names.every(n=>/^[\p{L}\p{M} .'’-]{1,32}$/u.test(n))?names:null;
}
export function guardianBlock(html,event,link,observed){
 const found=new Map();
 for(const part of normal(html).split('{"id":"').slice(1)){
  const id=part.match(/^([0-9a-f]{24})","elements":/)?.[1];
  if(!id)continue;
  const first=Number(part.match(/"blockFirstPublished":(\d+)/)?.[1]);
  const edit=Number(part.match(/"blockLastUpdated":(\d+)/)?.[1]);
  if(edit<first||!validTimes(event,observed,[first,edit]))continue;
  const paragraphs=[...part.split('"blockCreatedOn"')[0].matchAll(/"html":"([^"]+)"/g)].map(m=>m[1]
   .replaceAll('&lt;','<').replaceAll('&gt;','>').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim());
  if(/\b(?:predicted|probable|possible|provisional|expected)\s+(?:starting|line|XI|team)/i.test(paragraphs.join(' ')))continue;
  const lines=pairs.map(s=>paragraphs.map(t=>teamLine(t,event[s])).filter(Boolean));
  if(!lines.every(l=>l.length===1))continue;
  const source={name:'The Guardian · team news',url:link+'?page=with:block-'+id+'#block-'+id};
  found.set(id,{source,observedAt:observed,publishedAt:iso(first),sourceUpdatedAt:iso(edit),
    names:lines.map(l=>l[0]),official:false});
 }
 if(found.size>1)throw Error('Multiple lineup entries need review');
 return found.values().next().value??null;
}
async function guardianCheck(event,get,source){
 const date=iso(Date.parse(event.start)).slice(0,10);
 const path=date.slice(0,4)+'/'+['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'][+date.slice(5,7)-1]+'/'+date.slice(-2);
 const [schedule,index]=await Promise.all([get(source.url,ttl,'text'),get(guardian+'premierleague/'+path+'/all',ttl,'text')]);
 guardianFixture(schedule.value,event);
 const links=new Set();
 for(const m of index.value.matchAll(/href="(https:\/\/www\.theguardian\.com\/football\/live\/[a-z0-9/-]+)"/g)){
  const link=m[1],slug=link.split('/').at(-1);
  if(!link.startsWith(guardian+'live/'+path+'/')||!slug.includes('-premier-league'))continue;
  const sides=slug.split('-premier-league')[0].split('-v-');
  if(sides.length===2&&pairs.every((s,i)=>club(sides[i],event[s])))links.add(link);
 }
 if(links.size>1)throw Error('Ambiguous match blog');
 if(!links.size)return null;
 const [link]=links;
 let page=await get(link,ttl,'text');
 const report=guardianBlock(page.value,event,link,page.at);
 if(report)return report;
 const older=normal(page.value).match(/"oldest":"(\?page=with:block-[a-f0-9]{24})"/)?.[1];
 if(!older)return null;
 page=await get(link+older,ttl,'text');
 return guardianBlock(page.value,event,link,page.at);
}

function pdfDate(value){
 const m=value?.match(/^D:(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)([+-]\d\d)'(\d\d)'$/);
 return m?Date.parse(m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5]+':'+m[6]+m[7]+':'+m[8]):NaN;
}
export async function tacticalSheet(file,event,source){
 const {getDocumentProxy}=await import('unpdf');
 const doc=await getDocumentProxy(file.value.slice());
 try{
  const meta=(await doc.getMetadata()).info;
  const page=await doc.getPage(1);
  const bits=(await page.getTextContent()).items.filter(x=>x.str?.trim()).map(x=>({x:x.transform[4],y:x.transform[5],text:x.str.trim()}));
  const footer=bits.filter(b=>b.x>460&&b.y<110).map(b=>b.text).join(' ').match(/(\d\d:\d\d:\d\d)\s*(CEST|CET)\s+(\d\d \w{3} \d{4})/);
  if(!footer)throw Error('Missing print time');
  const printed=Date.parse(footer[3]+' '+footer[1]+(footer[2]==='CET'?' +0100':' +0200'));
  const dates=[printed,pdfDate(meta.CreationDate),Date.parse(file.modified)];
  if(meta.ModDate)dates.push(pdfDate(meta.ModDate));
  if(!validTimes(event,file.at,dates)||Math.abs(dates[1]-printed)>120000)throw Error('Sheet timestamp could not be verified');
  const names=[0,274].map(offset=>{
   const shirts=bits.filter(b=>b.x>60+offset&&b.x<85+offset&&b.y>490&&b.y<655&&/^\d+$/.test(b.text)).sort((a,b)=>b.y-a.y).slice(0,11);
   if(!shirts.every((s,i)=>Math.abs(s.y-(648-i*10.5))<2||Math.abs(s.y-(647-i*15))<2))throw Error('Unknown layout');
   const players=shirts.map(s=>bits.filter(b=>b.x>90+offset&&b.x<305+offset&&Math.abs(b.y-s.y)<3.5).map(b=>b.text).join(' '));
   if(new Set(shirts.map(s=>s.text)).size!==11||!distinct(players))throw Error('Incomplete tactical sheet');
   return players;
  });
  return {source,observedAt:file.at,publishedAt:iso(printed),sourceUpdatedAt:iso(Math.max(...dates)),names,official:true};
 }finally{await doc.cleanup?.()}
}
const watchKey=event=>[event.league,event.providerId,event.home.id,event.away.id,Date.parse(event.start)].join('|');
// Supplemental sources are scoped to the five-minute model. A confirmed league
// sheet always wins, even if a newspaper article was edited later.
export function openingUpdates(event,updates,watch,at){
 const r=watch?.report;
 if(!r||watch.key!==watchKey(event)||!watchProvider(event)||Date.parse(at)>=Date.parse(event.start)||
   !(Date.parse(r.observedAt)<=Date.parse(at))||!validTimes(event,r.observedAt,r.untimed?[Date.parse(r.observedAt)]:[Date.parse(r.publishedAt),Date.parse(r.sourceUpdatedAt)])||
   !Array.isArray(r.names)||r.names.length!==2||!r.names.every(distinct))return updates;
 const extra=pairs.flatMap((side,i)=>{
  const already=updates.some(u=>u.side===side&&u.type==='lineup'&&u.confirmed&&(u.officialSheet||!r.official));
  if(already)return [];
  return [{side,eventId:event.id,type:'lineup',source:r.source,observedAt:r.observedAt,at:r.observedAt,
   sourceUpdatedAt:r.sourceUpdatedAt,officialSheet:r.official,confirmed:r.official||!!r.confirmed,pressXI:!r.official,
   players:r.names[i].map(name=>({name,starter:true}))}];
 });
 return [...updates.filter(u=>u.type!=='lineup'||!extra.some(x=>x.side===u.side)),...extra];
}

export async function checkLineupWatch(event,{get=read,now=Date.now}={}){
 const source=watchProvider(event),attemptedAt=iso(now());
 if(!source||!(Date.parse(event.start)>now()))return null;
 const key=watchKey(event);
 const base={key,source,attemptedAt};
 if(Date.parse(event.start)-now()>windowMs)return {...base,status:'scheduled'};
 try{
  const id=openingCompetitionId(event);
  let report;
  if(id==='eng.1'){
   report=await guardianCheck(event,get,source);
   if(!report?.confirmed){
    try{
     const alt=await readSupplement(event,id,get);
     if(alt?.confirmed){report=alt;base.source=alt.source}
    }catch{}
   }
  }
  else if(source.name==='FotMob'){
   if(spanish[id]){
    try{report=spanishXI(await spanishMatch(event,id,false,get),event.start)}catch{}
   }
   if(!report)report=await readSupplement(event,id,get);
   else base.source=report.source;
  }
  else if(source.name==='ESPN')return {...base,status:'summary',checkedAt:iso(now())};
  else{
   const match=await uefaFixture(event,id,get);
   if(now()>=Date.parse(event.start))return null;
   source.url='https://www.uefa.com/newsfiles/'+european[id][1]+'/'+match.year+'/'+match.id+'_LU.pdf';
   const file=await get(source.url,ttl,'pdf');
   report=await tacticalSheet(file,event,source);
  }
  const checkedAt=iso(now());
  if(Date.parse(checkedAt)>=Date.parse(event.start))return null;
  if(report&&Date.parse(report.observedAt)>Date.parse(checkedAt))throw Error('Future report');
  return {...base,status:report?'published':'pending',checkedAt,lastSuccessAt:checkedAt,report};
 }catch(error){
  const checkedAt=iso(now());
  if(Date.parse(checkedAt)>=Date.parse(event.start))return null;
  const fallback=openingCompetitionId(event);
  if((source.name==='UEFA tactical sheet'||fallback==='eng.1')&&event.providerFeed==='soccer/'+fallback){
   try{
    const report=await readSupplement(event,fallback,get);
    const done=iso(now());
    if(Date.parse(done)>=Date.parse(event.start))return null;
    if(report?.confirmed&&Date.parse(report.observedAt)<=Date.parse(done))
     return {...base,source:report.source,checkedAt:done,lastSuccessAt:done,status:'published',report};
   }catch{}
  }
  if(source.name==='UEFA tactical sheet'&&error.message==='Source HTTP 404'&&source.url.endsWith('.pdf'))
   return {...base,checkedAt,lastSuccessAt:checkedAt,status:'pending'};
  return {...base,checkedAt,status:'failed'};
 }
}
export function mergeWatch(old,next){
 if(!old||old.key!==next?.key)return next;
 const a=old.report,b=next.report;
 if(!a)return {...next,lastSuccessAt:next.lastSuccessAt??old.lastSuccessAt};
 const same=b&&a.names.every((names,i)=>names.map(lineupName).sort().join('|')===b.names[i].map(lineupName).sort().join('|'));
 const stale=b&&(a.official&&!b.official||Date.parse(b.sourceUpdatedAt??b.observedAt)<Date.parse(a.sourceUpdatedAt??a.observedAt)||a.confirmed&&!b.confirmed);
 return {...next,report:!b||stale?a:same&&!!a.official===!!b.official&&!!a.confirmed===!!b.confirmed?{...a,sourceUpdatedAt:b.sourceUpdatedAt,source:b.source}:b,status:stale?'failed':next.status,
  lastSuccessAt:stale?old.lastSuccessAt:next.lastSuccessAt??old.lastSuccessAt};
}
