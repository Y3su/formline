import * as publishedBoard from '../live/ph-board.mjs';

const origin='https://1xbet-ph-mobi.com';
const trusted=new Set([origin,'https://ph1xbet.ph']);
const validOrigin=url=>trusted.has(url.origin)&&!url.username&&!url.password;
export const sportSources={
  basketball:{path:'basketball',name:'Basketball',id:3},
  tennis:{path:'tennis',name:'Tennis',id:4},
  nfl:{path:'american-football',name:'American Football',id:13},
  soccer:{path:'football',name:'Football',id:1}
};
const DAY=86400000;
const directoryFreshness=30*60*1000;
const slugKey=v=>String(v??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z\d]+/g,' ').trim();
const urlPath=url=>new URL(url).pathname.replace(/\/$/,'');
const countries={USA:'United States','United States of America':'United States', 'Tournaments':'International'};
const domestic=[
  ['119253-pba-philippine-cup','PBA Philippine Cup'],
  ['1718899-philippines-mpbl','Philippines. MPBL']
];
export function inWindow(start,now){
  const kickoff=typeof start==='number'?start:Date.parse(start);
  return kickoff>now&&kickoff<Math.floor((now+8*3600000)/DAY)*DAY-8*3600000+8*DAY;
}
const virtual=/\b(?:e[- ]?sports?|e[- ]?soccer|e[- ]?basketball|cyber\w*|virtual|simulated|simulation|fantasy|nba\s*2k\d*|srl|fc\s*2[4-9]|efootball|ebasketball|ecomp)\b/i;
const derivative=/\b(?:statistics?|corners?|team vs player|outright|winner|winning margin|shots on target|throw[- ]ins|penalty shootout|bookings?|yellow cards?|quarter [1-4]|player props?|specials|special bets?|duels?)\b/i;
const placeholder=/^(?:home|away|(?:team|player) [12])$/i;
function classification(name,raw){
  if(!name || virtual.test(name) || /^MLS\+$/i.test(name.trim()))return 'Simulation / esports';
  if(/\bdoubles\b/i.test(name))return 'Doubles';
  if(raw?.isAlternative || raw?.isLong || raw?.isDuelChamp || derivative.test(name))return 'Derivative / outright';
  return null;
}
export function participantsValid(home,away,sport){
  if(!home||!away||home===away)return false;
  if([home,away].some(p=>placeholder.test(p.trim())))return false;
  if(sport==='soccer'&&[home,away].every(p=>/\s\+$/.test(p)))return false;
  const invalid=/\b(?:tbd|tba|unknown|winner of|qualifier|bye)\b/i;
  return [home,away].every(p=>!virtual.test(p)&&!invalid.test(p)&&!derivative.test(p) &&
    (sport!=='tennis'||!/[\/&]|\s\+\s/.test(p)) && !/\((?:[a-z\d_]+)\)$/i.test(p.replace(/\((?:w|women|u-?\d\d|reserves?|ii|iii)\)$/i,'')));
}
const pageUrl=(sport,slug='')=>origin+'/en/line/'+sportSources[sport].path+(slug?'/'+slug:'');
function regionCheck(html,url){
  const canonical=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1];
  if(!canonical||!validOrigin(new URL(canonical))||urlPath(canonical)!==urlPath(url)||!/1xbet philippines/i.test(html))throw Error('Philippine page identity unavailable');
}
function meta(raw,sport,stamp){
  const slug=raw.champNameForUrl;
  const name=raw.name.replace(/\s+/g,' ').trim();
  const age=name.match(/\bU[- ]?(\d{2})\b/i);
  return {id:'ph-'+sport+'-'+raw.id,name,sport,country:countries[raw.countryName]??(raw.countryName||'International'),
    url:pageUrl(sport,slug),indexedAt:stamp,format:sport==='tennis'?'Singles':'Team game',
    tour:sport==='tennis'?name.split('.')[0]:undefined,menuSection:[1,2].includes(raw.menuSection)?raw.menuSection:undefined,
    qualifying:/\bqualif(?:ying|ication|iers?)\b/i.test(name),
    gender:/\b(?:women|ladies|wnba|wta|wnbl|frauenliga)\b/i.test(name)?'Women':/\b(?:men|atp|challenger|nba|nfl)\b/i.test(name)?'Men':'Unspecified',
    ageGroup:age?'U'+age[1]:/\b(?:youth|junior|primavera)\b/i.test(name)?'Youth':'Unspecified',
    reserve:/\breserve/i.test(name),listed:true,listedGames:raw.gamesCount??null};
}
// Read the serialized menu on the operator's public page. Never evaluate script content.
export function readIndex(html,sport,stamp,indexUrl=pageUrl(sport)){
  const source=sportSources[sport];
  regionCheck(html,indexUrl);
  const menu=html.replaceAll('\\"','"'), rows=new Map(), excluded=new Map();
  const records=/\{"id":\d+,"key":"[^"]+","name":".*?","countryId":\d+,"sportId":\d+,[\s\S]{1,2400}?"isDuelChamp":(?:true|false)\}/g;
  for(const m of menu.matchAll(records)){
    let raw;
    try{raw=JSON.parse(m[0]);}catch{continue;}
    if(raw.sportId!==source.id||raw.sportNameForUrl!==source.path || !new RegExp('^'+raw.id+'-[a-z0-9-]+$').test(raw.champNameForUrl??''))continue;
    const reason=classification(raw.name,raw);
    if(reason){excluded.set(raw.id,{name:raw.name,reason});continue;}
    const competition=meta(raw,sport,stamp);
    rows.set(competition.id,competition);
  }
  if(!rows.size&&!excluded.size)throw Error('Philippine competition menu unavailable');
  if(sport==='basketball'){
    for(const [slug,name] of domestic){
      if(!html.includes('/en/line/basketball/'+slug+'"'))continue;
      const c=meta({name,countryName:'Philippines',id:slug.split('-')[0],champNameForUrl:slug},sport,stamp);
      if(!rows.has(c.id))rows.set(c.id,c);
    }
  }
  return {rows:[...rows.values()],excluded:[...excluded.values()]};
}
const domCompetition=c=>domestic.some(([slug])=>c.url.endsWith('/'+slug));
const leaguePriority=c=>domCompetition(c)?0:c.country==='Philippines'?1:2;
export const sortCatalog=(a,b)=>leaguePriority(a)-leaguePriority(b)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
export async function getPage(url,fetcher,initial=url,timeout=13000){
  let dst=initial;
  for(let i=0;i<3;i++){
    const response=await fetcher(dst,{redirect:'manual',signal:AbortSignal.timeout(timeout)});
    if(response.ok){
      const html=await response.text();regionCheck(html,url);return html;
    }
    if(![301,302,303,307,308].includes(response.status)){
      const error=Error('Philippine board HTTP '+response.status);
      if(response.status===429){
        const value=response.headers.get('Retry-After');
        error.retryAt=/^\d+$/.test(value??'')?Date.now()+Number(value)*1000:Date.parse(value)||Date.now()+300000;
      }
      throw error;
    }
    const next=new URL(response.headers.get('Location')||'/',dst);
    if(!validOrigin(next)||urlPath(next.href)!==urlPath(url)||next.search!==new URL(url).search)throw Error('Redirect outside verified Philippine listing');
    dst=next.href;
  }
  throw Error('Philippine listing unavailable');
}
const legacy={'ph-basketball-13589':'NBA','ph-soccer-88637':'EPL','ph-nfl-68315':'NFL'};
function extractCards(html,competition,fixtures,stamp){
  const league=legacy[competition.id];
  if(league){
    const quotesByUrl=new Map(publishedBoard.parsePhBoard(html,league,stamp).map(f=>[urlPath(f.sourceUrl),f]));
    for(const f of fixtures.values()){const q=quotesByUrl.get(urlPath(f.url));if(q)Object.assign(f,{quotes:q.quotes,quoteStatus:q.status});}
    return;
  }
  if(!publishedBoard.cardMarkets||competition.sport==='tennis')return;
  const byPath=new Map([...fixtures.values()].map(f=>[urlPath(f.url),f]));
  const processed=new Set();
  for(const [card] of html.matchAll(/<article\b[^>]*class=["'][^"']*ui-game-card[^"']*["'][^>]*>[\s\S]*?<\/article>/gi)){
    const href=card.match(/<a\b[^>]*href=["']([^"']+)["']/i)?.[1];
    if(!href)continue;
    let target;
    try{target=new URL(href,origin);}catch{continue;}
    if(!trusted.has(target.origin))continue;
    const f=byPath.get(target.pathname);
    if(!f)continue;
    const template={league:{basketball:'NBA',soccer:'EPL',nfl:'NFL'}[competition.sport],sourceUrl:f.url};
    const result=publishedBoard.cardMarkets(card,template,stamp);
    if(!result.buttons)continue;
    // Ambiguous duplicate market cards and suspensions have no active price.
    if(processed.has(f.id)||result.closed){f.quotes=[];f.quoteStatus=result.closed?'suspended':'ambiguous';}
    else {f.quotes=result.quotes;f.quoteStatus=f.quotes.length?'observed':'unavailable';}
    processed.add(f.id);
  }
}
function readFixturePage(html,comp,now=Date.now(),checkedAt=new Date(now).toISOString()){
  regionCheck(html,comp.url);
  const fixtures=new Map(),unavailable=new Map(),parent=urlPath(comp.url)+'/';
  for(const block of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    let json;try{json=JSON.parse(block[1]);}catch{continue;}
    for(const r of Array.isArray(json)?json:json?.['@graph']??[json]){
      if(r?.['@type']!=='SportsEvent'||r.organizer?.sport!==sportSources[comp.sport].name ||
        slugKey(r.organizer?.name)!==slugKey(comp.name)||classification(r.organizer?.name)||
        !participantsValid(r.homeTeam?.name,r.awayTeam?.name,comp.sport))continue;
      let u;try{u=new URL(r.url);}catch{continue;}
      const rest=u.pathname.slice(parent.length),match=/^(\d+)-[^/]+\/?$/.exec(rest);
      if(!trusted.has(u.origin)||u.username||u.password||!u.pathname.startsWith(parent)||!match)continue;
      const id='ph-event-'+match[1];
      const home=r.homeTeam.name,away=r.awayTeam.name;
      const status=String(r.eventStatus??'').split(/[\/#]/).at(-1).toLowerCase();
      if(typeof r.startDate!=='string'||!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(r.startDate))continue;
      if(!inWindow(r.startDate,now) || (status && !['eventscheduled','eventrescheduled'].includes(status))){
        if(Number.isFinite(Date.parse(r.startDate)))unavailable.set(id,{id,home,away,start:r.startDate});
        continue;
      }
      fixtures.set(id,{id,home,away,start:new Date(r.startDate).toISOString(),
        url:u.href,checkedAt,quotes:[]});
    }
  }
  for(const id of unavailable.keys())fixtures.delete(id);
  extractCards(html,comp,fixtures,checkedAt);
  return {fixtures:[...fixtures.values()],unavailable:[...unavailable.values()]};
}

export function readFixtures(html,comp,now=Date.now()){
  return readFixturePage(html,comp,now).fixtures.sort((a,b)=>a.start.localeCompare(b.start));
}

function nextBoardPage(html,current){
  for(const [tag] of html.matchAll(/<(?:a|link)\b[^>]*>/gi)){
    if(!/\brel=["'][^"']*\bnext\b[^"']*["']/i.test(tag))continue;
    const href=tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if(!href)continue;
    const next=new URL(href.replaceAll('&amp;','&'),current);
    if(validOrigin(next)&&urlPath(next.href)===urlPath(current)&&next.search&&next.search!==new URL(current).search)
      return next.href;
  }
  return null;
}

// This is the pre-match list the Philippine mobile board requests when a league is opened.
// It supplies UTC seconds and the same stable event IDs as the public match links.
const lineLimit=50;
function leagueFeedUrl(comp){
  const source=sportSources[comp.sport];
  const selector=[comp.menuSection,source.id,comp.id.split('-').at(-1)].join('.');
  const query=new URLSearchParams({cfView:'3',count:String(lineLimit),fcountry:'196',gr:'1015',grMode:'4',lng:'en',ref:'1',selectedMs:selector});
  return new URL('/service-api/main-line-feed/v3/games1x2?'+query,comp.url);
}
async function leagueFeed(comp,fetcher,now){
  const url=leagueFeedUrl(comp);
  const response=await fetcher(url.href,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!response.ok){
    const error=Error('Philippine mobile fixture feed HTTP '+response.status);
    if(response.status===429){
      const value=response.headers.get('Retry-After');
      error.retryAt=/^\d+$/.test(value??'')?Date.now()+Number(value)*1000:Date.parse(value)||Date.now()+300000;
    }
    throw error;
  }
  const rows=await response.json();
  if(!Array.isArray(rows))throw Error('Philippine mobile fixture feed changed format');
  const stamp=new Date(Math.max(now,Date.now())).toISOString(),fixtures=new Map();
  const seen=new Set();
  for(const row of rows){
    if(row.sport?.id!==sportSources[comp.sport].id||String(row.liga?.id)!==comp.id.split('-').at(-1)||
       row.menuSection!==comp.menuSection||slugKey(row.liga?.name)!==slugKey(comp.name))throw Error('Philippine mobile fixture feed returned a different competition');
    const start=row.startTs*1000;
    if(!Number.isSafeInteger(row.constId)||!Number.isFinite(start)||!row.startTs)throw Error('Philippine mobile fixture identity unavailable');
    if(row.mainConstId&&row.mainConstId!==row.constId||row.periodName)continue;
    seen.add(row.constId);
    const home=row.opponent1?.fullName,away=row.opponent2?.fullName;
    if(!inWindow(start,now)||!participantsValid(home,away,comp.sport)||
       (comp.sport==='tennis'&&[row.opponent1,row.opponent2].some(side=>side.opps?.length>1)))continue;
    const fixtureId='ph-event-'+row.constId;
    const slug=slugKey(home+' '+away).replaceAll(' ','-');
    fixtures.set(fixtureId,{id:fixtureId,home,away,start:new Date(start).toISOString(),
      url:comp.url+'/'+row.constId+'-'+slug,checkedAt:stamp,quotes:[],
      aliases:[...row.opponent1.opps??[],...row.opponent2.opps??[]].map(p=>p.name).filter(Boolean)});
  }
  const ordered=rows.every((row,i)=>i===0||row.startTs>=rows[i-1].startTs);
  const beyondWindow=ordered&&rows.some(row=>row.startTs*1000>now&&!inWindow(row.startTs*1000,now));
  const complete=(rows.length<lineLimit&&seen.size>=Number(comp.listedGames??0))||beyondWindow;
  return {fixtures,stamp,complete,observed:seen.size,expected:comp.listedGames??null,sourceUrl:url.href};
}

function boardReader(fetcher,renderPage){
  return async url=>{
    try{return await getPage(url,fetcher);}
    catch(error){
      if(error.retryAt)throw error;
      const alternate=new URL(url);
      alternate.hostname=alternate.hostname==='1xbet-ph-mobi.com'?'ph1xbet.ph':'1xbet-ph-mobi.com';
      try{return await getPage(url,fetcher,alternate.href,4500);}
      catch(fallbackError){if(fallbackError.retryAt)throw fallbackError;}
      if(!renderPage)throw error;
      const html=await renderPage(url);
      regionCheck(html,url);
      return html;
    }
  };
}

export async function discoverCompetition(comp,{fetcher=fetch,renderPage,now=Date.now(),maxPages=5}={}){
  const read=boardReader(fetcher,renderPage),fixtures=new Map(),unavailable=new Map(),visited=new Set();
  let url=comp.url,checkedAt;
  while(url){
    if(visited.has(url)||visited.size>=maxPages)throw Error('Philippine fixture pagination incomplete');
    visited.add(url);
    const html=await read(url);
    checkedAt=new Date(Math.max(now,Date.now())).toISOString();
    const page=readFixturePage(html,comp,now,checkedAt);
    for(const f of page.fixtures)fixtures.set(f.id,f);
    for(const item of page.unavailable)unavailable.set(item.id,item);
    url=nextBoardPage(html,url);
  }
  let feed,error,retryAt;
  if(comp.menuSection){
    try{
      feed=await leagueFeed(comp,fetcher,now);
      for(const [id,f] of feed.fixtures){
        const html=fixtures.get(id);
        if(html&&html.start===f.start&&html.home===f.home&&html.away===f.away)
          fixtures.set(id,{...f,...html,aliases:f.aliases});
        else fixtures.set(id,f);
      }
      if(!feed.complete)error='Philippine mobile fixture list was truncated';
    }catch(err){error=err.message;retryAt=err.retryAt;}
  }
  for(const id of unavailable.keys())fixtures.delete(id);
  if(error){
    for(const old of comp.fixtures??[]){
      if(inWindow(old.start,now)&&!fixtures.has(old.id)&&!unavailable.has(old.id))fixtures.set(old.id,old);
    }
  }
  const withdrawn=[...unavailable.values()];
  for(const old of comp.fixtures??[]){
    const current=fixtures.get(old.id);
    if(current&&Date.parse(current.start)!==Date.parse(old.start))
      withdrawn.push({id:old.id,home:old.home,away:old.away,start:old.start});
  }
  const history=new Map();
  for(const item of [...comp.unavailable??[],...withdrawn]){
    if(!inWindow(item.start,now)||Date.parse(fixtures.get(item.id)?.start)===Date.parse(item.start))continue;
    history.set(item.id+'|'+Date.parse(item.start),item);
  }
  return {...comp,fixtures:[...fixtures.values()].sort((a,b)=>a.start.localeCompare(b.start)),
    unavailable:[...history.values()],listed:true,checkedAt:feed?.stamp??checkedAt,indexedAt:feed?.stamp??checkedAt,lastAttemptAt:feed?.stamp??checkedAt,pagesChecked:visited.size,
    lastSuccessAt:error?(comp.lastSuccessAt??null):(feed?.stamp??checkedAt),fixtureCoverage:error?'unknown':'complete',
    status:error?'partial':'verified',error:error??null,retryAt,
    observedGames:feed?.observed,feedSource:feed?.sourceUrl};
}

export async function discoverSport(sport,{previous=[],maxPages=8,maxDirectoryPages=12,offset=0,concurrency=4,fetcher=fetch,renderPage,now=Date.now()}={}){
  const read=boardReader(fetcher,renderPage);
  if(!Object.hasOwn(sportSources,sport))throw Error('Unsupported sport');
  const checkedAt=new Date(now).toISOString(),indexUrl=pageUrl(sport),old=new Map(previous.filter(c=>c.sport===sport).map(c=>[c.id,c]));
  const trim=c=>({...c,fixtures:(c.fixtures??[]).filter(f=>inWindow(f.start,now))});
  const base={sport,indexUrl,checkedAt,ok:false,nextOffset:0,excluded:[],attempted:0,successful:0};
  const rows=new Map(),excluded=new Map(),visited=new Set();
  let url=indexUrl,directoryError;
  while(url){
    try{
      if(visited.has(url)||visited.size>=maxDirectoryPages)throw Error('Philippine competition directory pagination incomplete');
      const html=await read(url);
      const parsed=readIndex(html,sport,checkedAt,url);
      visited.add(url);
      for(const c of parsed.rows)rows.set(c.id,c);
      for(const x of parsed.excluded)excluded.set(x.name,x);
      url=nextBoardPage(html,url);
    }catch(err){directoryError=err.message;base.retryAt=err.retryAt;break;}
  }
  if(!visited.size)return {...base,checkedAt:null,attemptedAt:checkedAt,directoryCoverage:'unknown',coverage:'unknown',
    error:directoryError,competitions:[...old.values()].map(trim)};
  const current=[...rows.values()].map(meta=>{
    const last=old.get(meta.id);
    return {...trim(last??{status:'indexed',checkedAt:null}),...meta,
      aliases:[...new Set([...(last?.aliases??[]),...(last?.name&&last.name!==meta.name?[last.name]:[])])],
      fixtureCoverage:last?.listed!==false&&last?.listedGames===meta.listedGames?last?.fixtureCoverage??'unknown':'unknown'};
  }).sort(sortCatalog);
  const size=current.length,step=Math.min(size,Math.max(0,Math.trunc(maxPages))),start=size?Math.abs(Math.trunc(offset))%size:0;
  const priorities=current.filter(c=>!c.checkedAt||c.listedGames!==old.get(c.id)?.listedGames);
  const rotation=Array.from({length:size},(_,i)=>current[(start+i)%size]);
  const requests=[...new Set([...priorities,...rotation])].slice(0,step);
  let cursor=0,successful=0,limited=false;
  async function visit(){
    while(cursor<requests.length&&!limited){
      const c=requests[cursor++];
      c.lastAttemptAt=checkedAt;
      try{
        const result=await discoverCompetition(c,{fetcher,renderPage,now});
        Object.assign(c,result);
        if(result.fixtureCoverage==='complete')successful++;
        if(result.retryAt){limited=true;base.retryAt=result.retryAt;}
      }catch(err){
        c.error=String(err.message).slice(0,150);c.status='unavailable';c.fixtureCoverage='unknown';
        if(err.retryAt){limited=true;base.retryAt=err.retryAt;}
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(step,Math.max(1,Math.min(8,concurrency)))},visit));
  const listed=new Set(current.map(c=>c.id));
  const inactive=[...old.values()].filter(c=>!listed.has(c.id)&&!classification(c.name)).map(c=>directoryError?trim(c):({...c,listed:false,status:'dormant',fixtures:[]}));
  const known=new Set([...current,...inactive].map(c=>c.id));
  if(sport==='basketball')for(const [slug,name] of domestic){
    const c=meta({name,countryName:'Philippines',id:slug.split('-')[0],champNameForUrl:slug},sport,checkedAt);
    if(!known.has(c.id))inactive.push({...c,listed:false,status:'dormant',fixtures:[]});
  }
  const completeCount=current.filter(c=>c.fixtureCoverage==='complete'&&now-Date.parse(c.checkedAt)<directoryFreshness).length;
  return {...base,ok:!directoryError,error:directoryError,directoryCoverage:directoryError?'unknown':'complete',
    coverage:!directoryError&&completeCount===size?'complete':'unknown',completeCount,pagesChecked:visited.size,
    checkedAt:directoryError?null:checkedAt,attemptedAt:checkedAt,excluded:[...excluded.values()],attempted:cursor,successful,listedCount:size,
    nextOffset:size?(start+cursor)%size:0,competitions:[...current,...inactive]};
}

