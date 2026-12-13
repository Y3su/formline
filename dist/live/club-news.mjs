import registry from '../data/club-sources.json' with {type:'json'};
import championsClubs from '../data/ucl-club-news.json' with {type:'json'};
import {slug,ms,iso} from '../core/math.mjs';

const cached=new Map();
const entities={eacute:'é',aacute:'á',iacute:'í',oacute:'ó',uacute:'ú',atilde:'ã',otilde:'õ',
  acirc:'â',ecirc:'ê',ocirc:'ô',ccedil:'ç',Eacute:'É',Aacute:'Á',Oacute:'Ó'};
const clean=value=>String(value??'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ')
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')
  .replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'")
  .replace(/&quot;/g,'"').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n)))
  .replace(/&([a-z]+);/gi,(all,name)=>entities[name]??all).replace(/\s+/g,' ').trim();
const sameHost=(a,b)=>new URL(a).hostname.replace(/^www\./,'')===new URL(b).hostname.replace(/^www\./,'');
const clubs=()=>Array.isArray(registry)?registry:registry.clubs;
const ucl=event=>event.league==='ph-soccer-118587';
const domesticLeague=event=>event.league==='ph-soccer-88637'?'EPL':event.league;
export function clubFor(event,side){
  const team=event[side];
  const known=clubs().find(c=>(c.league===domesticLeague(event)||ucl(event))&&
    (String(c.teamId)===String(team.id)||[c.name,...(c.aliases??[])].some(n=>slug(n)===slug(team.name))));
  if(known)return known;
  const newsUrl=ucl(event)&&championsClubs[team.id];
  return newsUrl?{name:team.name,url:new URL(newsUrl).origin,newsUrl,verified:true}:undefined;
}

async function readPage(url,site){
  const old=cached.get(url);
  if(old?.until>Date.now())return old.task;
  const task=(async()=>{
    let current=url;
    for(let attempt=0;attempt<3;attempt++){
      if(!sameHost(current,site)||new URL(current).protocol!=='https:')throw Error('Redirect outside verified club site');
      const response=await fetch(current,{redirect:'manual',signal:AbortSignal.timeout(7000),headers:{Accept:'text/html,application/rss+xml'}});
      if(response.status===429)throw Error('Club source rate limited');
      if(response.status>=300&&response.status<400){
        current=new URL(response.headers.get('location'),current).href;
        continue;
      }
      if(!response.ok)throw Error('Club source HTTP '+response.status);
      const html=await response.text();
      if(/captcha|access denied|just a moment|enable javascript and cookies/i.test(html.slice(0,1500)))throw Error('Club source requires browser access');
      return {url:current,html,checkedAt:iso(Date.now())};
    }
    throw Error('Club redirect limit');
  })();
  if(cached.size>200)cached.delete(cached.keys().next().value);
  cached.set(url,{until:Date.now()+120000,task});
  try{return await task;}catch(error){cached.set(url,{until:Date.now()+120000,task});throw error;}
}

export function parseClubArticle(html,url){
  const entities=[];
  function visit(value){
    if(!value||typeof value!=='object')return;
    if(/Article|NewsArticle|BlogPosting/.test(String(value['@type'])))entities.push(value);
    for(const child of Object.values(value))if(typeof child==='object') {
      if(Array.isArray(child))child.forEach(visit);else visit(child);
    }
  }
  for(const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{visit(JSON.parse(match[1]));}catch{}
  }
  const article=entities.find(a=>a.datePublished)||entities[0]||{};
  const meta=name=>{
    for(const m of html.matchAll(/<meta\b[^>]*>/gi)){
      if(m[0].includes(name))return /content=["']([^"']+)/i.exec(m[0])?.[1];
    }
  };
  const body=article.articleBody??/<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1]??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1]??
    html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi)?.join(' ')??'';
  let publishedAt=article.datePublished??meta('article:published_time')??/<time[^>]+datetime=["']([^"']+)/i.exec(html)?.[1];
  if(!publishedAt){
    const stamp=clean(/<p[^>]+class=["']date["'][^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1]);
    const p=/^(\d{1,2}) (\S+) (\d{4}), (\d{1,2})h(\d{2})/.exec(stamp);
    const month=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'].indexOf(p?.[2]);
    if(p&&month>=0){
      const noon=new Date(Date.UTC(+p[3],month,+p[1],12));
      const zone=new Intl.DateTimeFormat('en',{timeZone:'Europe/Lisbon',timeZoneName:'shortOffset'}).formatToParts(noon).find(t=>t.type==='timeZoneName').value;
      const offset=Number(/GMT([+-]\d+)/.exec(zone)?.[1]??0);
      publishedAt=iso(Date.UTC(+p[3],month,+p[1],+p[4]-offset,+p[5]));
    }
  }
  return {url,title:clean(article.headline??/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]),
    body:clean(body),publishedAt,updatedAt:article.dateModified??meta('article:modified_time')};
}

function exactMatch(article,event,side){
  const at=ms(article.updatedAt??article.publishedAt),start=ms(event.start);
  if(!Number.isFinite(at)||at>start||at<start-4*86400000)return false;
  const all=slug(article.title+' '+article.body);
  const rival=event[side==='home'?'away':'home'];
  const rivalClub=clubFor(event,side==='home'?'away':'home');
  if(![rival.name,rival.short,...(rival.aliases??[]),...(rivalClub?.aliases??[])].filter(n=>n?.length>=4).some(n=>all.includes(slug(n))))return false;
  const content=article.title+' '+article.body;
  if(ucl(event)&&!/champions league|liga dos campeões|liga de campeones|ligue des champions|şampiyonlar ligi/i.test(content))return false;
  const timezone=(clubFor(event,side)?.league??domesticLeague(event))==='EPL'?'Europe/London':'Europe/Lisbon';
  const parts=new Intl.DateTimeFormat('en',{timeZone:timezone,day:'numeric',month:'long',year:'numeric',weekday:'long'}).formatToParts(new Date(start));
  const get=type=>parts.find(p=>p.type===type).value;
  const day=get('day'),month=get('month'),weekday=get('weekday');
  const portuguese=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'][new Date(start).getUTCMonth()];
  const explicit=new RegExp('\\b'+day+'(?:st|nd|rd|th)?(?:\\s+de)?\\s+(?:'+month+'|'+month.slice(0,3)+'|'+portuguese+')\\b','i').test(content)||
    content.includes(iso(start).slice(0,10));
  // Weekday matching is limited to the same pregame week and a named opponent.
  const localDay=n=>new Intl.DateTimeFormat('en-CA',{timeZone:timezone}).format(new Date(n));
  const days=new Map([['Monday','segunda-feira'],['Tuesday','terça-feira'],['Wednesday','quarta-feira'],
    ['Thursday','quinta-feira'],['Friday','sexta-feira'],['Saturday','sábado'],['Sunday','domingo']]);
  const dayWord=content.toLowerCase().includes(weekday.toLowerCase())||content.toLowerCase().includes(days.get(weekday));
  const relative=(/tomorrow|amanhã/i.test(content)&&localDay(at+86400000)===localDay(start))||
    (/\btoday\b|\bhoje\b/i.test(content)&&localDay(at)===localDay(start));
  return explicit||dayWord||relative;
}

export function clubArticleUpdates(event,side,article,players,observedAt){
  if(!article.publishedAt||ms(article.publishedAt)>ms(observedAt)||
    ms(article.updatedAt??article.publishedAt)>ms(observedAt)||!exactMatch(article,event,side))return [];
  const sentences=article.body.split(/(?<=[.!?])\s+/);
  const updates=[];
  for(const player of players){
    const names=[player.name,...(player.aliases??[])].filter(n=>n&&n.length>4);
    const relevant=sentences.filter(s=>names.some(n=>slug(s).includes(slug(n))));
    for(const sentence of relevant){
      const clause=sentence.split(/;|\b(?:but|whereas|however|mas|porém|enquanto)\b/i)
        .find(part=>names.some(n=>slug(part).includes(slug(n))));
      if(!clause)continue;
      const subject=names.find(n=>slug(clause).includes(slug(n)));
      const index=clause.toLowerCase().indexOf(subject.toLowerCase());
      const trailing=index>=0?clause.slice(index+subject.length):clause;
      const preceding=index>=0?clause.slice(Math.max(0,index-90),index):'';
      const follow=sentences.slice(sentences.indexOf(sentence)+1,sentences.indexOf(sentence)+3).join(' ');
      const groupConfirmedOut=/já são opção para este jogo/i.test(follow)&&/infelizmente,? não/i.test(follow);
      const statusText=groupConfirmedOut?'is out':/definitely without|ruled out|unavailable|will be without/i.test(preceding)?preceding+' '+trailing:trailing;
      if(!statusText||statusText.length>340)continue;
      let status;
      if(/definitely without|ruled out|will (?:not|miss)|won[’']t|is out|not (?:available|fit)|unavailable|suspended|suspenso|fora das opções|não (?:está|estará) (?:disponível|apto)|não estará ainda para este jogo|não vai jogar/i.test(statusText))status='out';
      else if(/available|fit to (?:play|start)|will (?:play|start)|disponível|apto para|vai jogar|vai ser opção/i.test(statusText))status='in';
      else if(/doubt|fitness test|assess|questionable|dúvida|avaliação|em avaliação/i.test(statusText))status='questionable';
      if(!status)continue;
      if(/could|may |might|hope|espera|poderá|talvez|if |se estiver|not ruled out|not sure/i.test(statusText))status='questionable';
      const absenceReason=/suspend|suspens/i.test(statusText)?'Suspended':
        /(?:hamstring|ankle|knee|illness|injur|lesão|doença)/i.test(statusText)?'Ruled out · fitness report':'Ruled out';
      updates.push({id:event.id+':club:'+side+':'+slug(player.name),eventId:event.id,type:'availability',
        side,player:player.name,role:player.role,status,at:observedAt,observedAt,
        sourceUpdatedAt:article.updatedAt??article.publishedAt,publishedAt:article.publishedAt,
        source:{name:event[side].name+' official club report',url:article.url},
        authority:'team',gameSpecific:true,confirmed:status!=='questionable',clubReport:true,
        resolvesConflict:/now available|now ruled out|cleared to play|after (?:a |the )?fitness test|agora disponível|após reavaliação/i.test(statusText),
        conflictWindowHours:24,note:status==='questionable'?'Club assessment pending':
          status==='out'?absenceReason:'Cleared to play by the club'});
      break;
    }
  }
  if(!/predict|expect|poss[ií]|probabl|previst/i.test(article.title)&&
    /starting (?:xi|line.?up)|confirmed (?:xi|line.?up)|onze inicial|equipa inicial/i.test(article.title)){
    const starters=players.filter(p=>slug(article.body).includes(slug(p.name)));
    if(starters.length===11)updates.push({id:event.id+':club-lineup:'+side,eventId:event.id,type:'lineup',side,
      // Name mentions in an article do not establish the roles on a team sheet.
      confirmed:false,players:starters.map(p=>({name:p.name,starter:true})),
      at:observedAt,observedAt,sourceUpdatedAt:article.updatedAt??article.publishedAt,
      source:{name:event[side].name+' reported starting XI',url:article.url}});
  }
  return updates;
}

function articleLinks(html,url){
  const links=[];
  for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    try{
      const link=new URL(m[1],url);
      const label=clean(m[2]);
      if(!sameHost(link.href,url)||link.protocol!=='https:'||link.href===url||/\.(pdf|jpg|png)$/i.test(link.pathname))continue;
      if(!/news|noticia|futebol|football|team|equipa|actu|haber|nyheter|clanek/i.test(link.pathname))continue;
      links.push({url:link.href.split('#')[0],label});
    }catch{}
  }
  return [...new Map(links.map(l=>[l.url,l])).values()];
}

export function squadPlayers(summary,event,side){
  const roster=summary.rosters?.find(r=>String(r.team?.id)===String(event[side].id))?.roster??[];
  const injuries=summary.injuries?.find(r=>String(r.team?.id)===String(event[side].id))?.injuries??[];
  return [...new Map([...roster.map(p=>p.athlete),...injuries.map(p=>p.athlete)].filter(p=>p?.displayName)
    .map(p=>[slug(p.displayName),{name:p.displayName,role:p.position?.abbreviation,aliases:[p.fullName].filter(Boolean)}])).values()];
}

const rosters=new Map();
async function seasonPlayers(event,side){
  const feed=event.providerFeed??'soccer/eng.1';
  const url='https://site.api.espn.com/apis/site/v2/sports/'+feed+'/teams/'+encodeURIComponent(event[side].id)+'/roster';
  const old=rosters.get(url);
  if(old?.until>Date.now())return old.task;
  const task=(async()=>{
    const r=await fetch(url,{signal:AbortSignal.timeout(7000)});
    if(!r.ok)throw Error('Roster unavailable');
    const d=await r.json();
    if(String(d.team?.id)!==String(event[side].id))throw Error('Roster identity mismatch');
    return (d.athletes??[]).filter(p=>p.displayName).map(p=>({name:p.displayName,aliases:[p.fullName].filter(Boolean),
      role:({G:'GK',D:'DEF',M:'MID',F:'FWD'})[p.position?.abbreviation]??p.position?.abbreviation}));
  })();
  rosters.set(url,{until:Date.now()+3600000,task});
  try{return await task;}catch(error){rosters.delete(url);throw error;}
}

export async function clubChecks(event,summary,{read=readPage,now=Date.now()}={}){
  if(!['EPL','ph-soccer-3007689'].includes(domesticLeague(event))&&!ucl(event))return {updates:[],checks:[]};
  const results=await Promise.all(['home','away'].map(async side=>{
    const club=clubFor(event,side),at=iso(now);
    const check={side,name:event[side].name,attemptedAt:at,checkedAt:at,reports:0,pagesRead:0};
    if(!club?.verified||!club.url||!club.newsUrl)return {updates:[],check:{...check,url:club?.url,ok:false,status:'unverified',reason:club?.verificationGap??'Official source coverage unverified'}};
    check.url=club.newsUrl;check.verificationUrl=club.verificationUrl;
    try{
      const listing=await read(club.newsUrl,club.url);
      check.pagesRead++;
      const rival=event[side==='home'?'away':'home'];
      const rivalClub=clubFor(event,side==='home'?'away':'home');
      const aliases=[rival.name,rival.short,...(rival.aliases??[]),...(rivalClub?.aliases??[])].filter(n=>n?.length>=4);
      const links=articleLinks(listing.html,club.newsUrl).filter(l=>aliases.some(n=>slug(l.label+' '+l.url).includes(slug(n)))||
        /injur|team.news|medical|boletim|antevis|press.conference|convocad|clinical|clínic/i.test(l.label+' '+l.url)).slice(0,3);
      let players=squadPlayers(summary,event,side);
      if(!players.length){
        try{players=await seasonPlayers(event,side);check.rosterSource='ESPN team roster';}catch{}
      }
      const articles=await Promise.allSettled(links.map(async l=>{
        const page=await read(l.url,club.url);check.pagesRead++;
        return parseClubArticle(page.html,page.url);
      }));
      const updates=articles.flatMap(result=>result.status==='fulfilled'?
        clubArticleUpdates(event,side,result.value,players,iso(Math.max(now,Date.now()))):[]);
      const partial=articles.some(r=>r.status==='rejected');
      check.ok=!partial;check.status=partial?'partial':!players.length?'roster-gap':updates.length?'reports':'no-update';
      check.reports=updates.length;
      check.checkedAt=listing.checkedAt??iso(Math.max(now,Date.now()));
      if(!partial)check.lastSuccessAt=check.checkedAt;
      if(!players.length)check.reason='No player roster available for matching club reports';
      if(partial)check.reason='Some club articles could not be read';
      return {updates,check};
    }catch(error){return {updates:[],check:{...check,ok:false,status:'failed',reason:error.message}};}
  }));
  return {updates:results.flatMap(r=>r.updates),checks:results.map(r=>r.check)};
}

export function mergeClubChecks(previous=[],next=[]){
  return next.map(check=>{
    const old=previous.find(p=>p.side===check.side&&p.url===check.url);
    return {...check,lastSuccessAt:check.lastSuccessAt??old?.lastSuccessAt};
  });
}
