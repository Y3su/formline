import {phWindow} from '../live/feed.mjs';
import {matchPhFixture} from '../live/ph-board.mjs';

export const sportNames={basketball:'Basketball',tennis:'Tennis singles',nfl:'American football',soccer:'Soccer'};
export const normalize=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const dictionary=[
 ['manchester united','man utd','mufc'],['manchester city','man city'],['paris saint germain','psg'],
 ['wolverhampton wanderers','wolves'],['tottenham hotspur','spurs'],['internazionale','inter milan'],
 ['oklahoma city thunder','okc'],['golden state warriors','gsw'],['new york knicks','nyk'],
 ['los angeles lakers','la lakers','lal'],['los angeles clippers','la clippers'],['university of the philippines','up fighting maroons'],
 ['barangay ginebra san miguel','ginebra'],['san miguel beermen','smb'],['tnt tropang','talk n text'],['abra weavers','abra solid north weavers','abra solid north'],
 ['new york knicks','ny knicks'],['philadelphia 76ers','sixers','phi'],['queens park rangers','qpr']
];
export function searchable(...values){
 let text=normalize(values.flat(Infinity).filter(Boolean).join(' '));
 for(const names of dictionary) if(names.some(n=>(' '+text+' ').includes(' '+n+' '))) text+=' '+names.join(' ');
 return text;
}
export function matchesQuery(hay,query){return normalize(query).split(' ').filter(t=>!['vs','v','at'].includes(t)).every(t=>hay.includes(t));}
export function activeFixtures(c,now=Date.now()){
 const end=phWindow(now).end;
 return (c.fixtures??[]).filter(f=>!['cancelled','canceled','postponed','completed','live'].includes(f.status)&&Date.parse(f.start)>now && Date.parse(f.start)<end).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
}
export const filterGroup=c=>c.tour||c.country;
export function coreLeague(c){
 const path=new URL(c.url).pathname;
 if(path.endsWith('/13589-nba'))return 'NBA';
 if(path.endsWith('/68315-usa-nfl'))return 'NFL';
 if(path.endsWith('/88637-england-premier-league'))return 'EPL';
 if(c.sport==='tennis')return /^ATP\. /i.test(c.name)?'ATP':/^WTA\. /i.test(c.name)?'WTA':null;
 return null;
}
function sameSide(a,b){
 const left=normalize(a),right=normalize(b);
 return left===right||dictionary.some(group=>group.includes(left)&&group.includes(right));
}

export function sameFixture(a,b,sport){
 if(!a.home||!a.away||!b.home||!b.away||Math.abs(Date.parse(a.start)-Date.parse(b.start))>60000||
    !Number.isFinite(Date.parse(a.start))||!Number.isFinite(Date.parse(b.start)))return false;
 return sameSide(a.home,b.home)&&sameSide(a.away,b.away)||
    sport==='tennis'&&sameSide(a.home,b.away)&&sameSide(a.away,b.home);
}

export function mergeSchedules(c,independent){
 const fixtures=[...c.fixtures];
 for(const row of independent){
   if((c.unavailable??[]).some(t=>sameFixture(t,row,c.sport)))continue;
   const same=fixtures.find(f=>f.id===row.id||f.scheduleKey&&f.scheduleKey===row.scheduleKey||
     f.legacy&&row.legacy?.id===f.legacy.id||sameFixture(f,row,c.sport));
   if(same){
     if(!same.projection&&row.projection&&sameSide(same.home,row.home)&&sameSide(same.away,row.away))
       fixtures[fixtures.indexOf(same)]={...same,projection:row.projection};
   }else fixtures.push({...row,independent:true,quotes:[]});
 }
 return fixtures;
}

export function mergePriceEvidence(c,observations){
 const league=coreLeague(c);
 const board=observations?.[league];
 if(!board)return c;
 const byEvent=new Map(board.fixtures.map(f=>[new URL(f.sourceUrl).pathname,f]));
 return {...c,fixtures:c.fixtures.map(f=>{
   const source=byEvent.get(new URL(f.url).pathname);
   if(!source||source.start!==f.start||normalize(source.home)!==normalize(f.home)||normalize(source.away)!==normalize(f.away))return f;
   const q=source.quotes??[];
   const known=f.quotes??[];
   const fresh=Math.max(0,...q.map(row=>Date.parse(row.observedAt)||0));
   const previous=Math.max(0,...known.map(row=>Date.parse(row.observedAt)||0));
   if(f.quoteStatus==='suspended'&&Date.parse(f.checkedAt)>=Date.parse(board.checkedAt))return f;
   if(q.length&&fresh>=previous)return {...f,quotes:q,quoteStatus:source.status,priceCheckedAt:board.checkedAt};
   return f;
 })};
}
export function joinCore(c,listings,boards){
 const league=coreLeague(c);
 if(!league)return c;
 const scheduled=listings.get(league)?.events??[],board=boards.get(league);
 const fixtureRows=c.fixtures.map(f=>({...f,competition:c.name,league,sourceUrl:f.url,quotes:f.quotes??[]}));
 const phBoard={league,fixtures:fixtureRows,checkedAt:c.checkedAt};
 const coreMatches=new Map();
 for (const event of scheduled) {
   const match=matchPhFixture(event,phBoard);
   if(match)coreMatches.set(match.sourceUrl,event);
 }
 return {...c,fixtures:c.fixtures.map(f=>{
   const event=coreMatches.get(f.url);if(!event)return f;
   const matched=matchPhFixture(event,board);
   const book=matched && new URL(matched.sourceUrl).pathname===new URL(f.url).pathname &&
     matched.start===f.start && normalize(matched.home)===normalize(f.home) && normalize(matched.away)===normalize(f.away) &&
     normalize(event.home.name)!==normalize(f.away) ? matched : null;
   const newest=Date.parse(book?.checkedAt)>=Date.parse(f.checkedAt);
   const quotes=newest && book.status==='suspended' ? []
     : book?.quotes?.length && (newest||!f.quotes?.length) ? book.quotes : f.quotes;
   return {...f,legacy:event,quotes,quoteStatus:newest&&book.status==='suspended'?book.status:f.quoteStatus??book?.status,priceCheckedAt:[book?.checkedAt,f.priceCheckedAt].filter(Boolean).sort().at(-1),aliases:[...(Array.isArray(f.aliases)?f.aliases:[]),
     event.home.name,event.home.abbr,event.away.name,event.away.abbr]};
 })};
}
export function unionCatalog(previous,next){
 const rows=new Map(previous.map(c=>[c.id,c]));
 for(const c of next){
   const old=rows.get(c.id);
   if(!old){rows.set(c.id,c);continue;}
   const oldTime=Date.parse(old.checkedAt)||0,newTime=Date.parse(c.checkedAt)||0;
   const oldIndex=Date.parse(old.indexedAt)||0,newIndex=Date.parse(c.indexedAt)||0;
   const metadata=newIndex>=oldIndex?c:old;
   const evidence=newTime>=oldTime?c:old;
   const aliases=[...new Set([...(old.aliases??[]),...(c.aliases??[]),...(old.name!==c.name?[old.name,c.name]:[])])];
   rows.set(c.id,{...old,...metadata,aliases,checkedAt:evidence.checkedAt,lastSuccessAt:evidence.lastSuccessAt,
     unavailable:evidence.unavailable,fixtures:metadata.listed===false?[]:evidence.fixtures??[]});
 }
 return [...rows.values()];
}
