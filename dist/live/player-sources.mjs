import {openingCompetitionId} from '../core/opening-competition.mjs';
import { iso, ms, slug } from '../core/math.mjs';
import eplRegistration from '../data/epl-registered-squads.json' with {type:'json'};

export const playerCompetitions = { EPL:'eng.1', 'ph-soccer-88637':'eng.1',
  'ph-soccer-3007689':'por.1', 'ph-soccer-118587':'uefa.champions','ph-soccer-118593':'uefa.europa','ph-soccer-2252762':'uefa.europa.conf' };
const sides = ['home','away'];
const premier = 'https://sdp-prem-prod.premier-league-prod.pulselive.com/api/';
const portugal = 'https://www.ligaportugal.pt';
const uefa = 'https://www.uefa.com/uefachampionsleague/';
const uefaMatch = 'https://match.uefa.com/v5/matches';
const englandRoster = 'https://www.premierleague.com/en/news/4706139';
const espn = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const squadTtl = 3600000, sheetTtl = 45000, directoryTtl = 600000;
const cache = new Map();
const backoff = new Map();

export async function fetchPlayerSource(url,options={},get=fetch){
  const origin=new URL(url).origin;
  let next=new URL(url);
  for(let hop=0;hop<4;hop++){
    if(next.protocol!=='https:'||next.origin!==origin||next.username||next.password)
      throw Error('Redirect outside the verified player source');
    const response=await get(next.href,{...options,redirect:'manual'});
    if(![301,302,303,307,308].includes(response.status))return response;
    const location=response.headers.get('location');
    if(!location)throw Error('Player source redirect has no location');
    await response.body?.cancel();
    next=new URL(location,next);
  }
  throw Error('Player source redirect limit exceeded');
}

export async function read(url, ttl, format='json') {
  const old=cache.get(url), now=Date.now(), host=new URL(url).origin;
  if(old?.until>now)return old.task;
  if(backoff.get(host)>now)throw Error('Source retry window');
  const task=(async()=>{
    const response=await fetchPlayerSource(url,{signal:AbortSignal.timeout(new URL(url).hostname==='www.laliga.com'?12500:6500),
      headers:{Accept:format==='pdf'?'application/pdf':format==='text'?'text/html':'application/json'}});
    if(response.status===429){
      const retry=response.headers.get('retry-after');
      backoff.set(host,(/^\d+$/.test(retry??'')?now+Number(retry)*1000:ms(retry))||now+120000);
    }
    if(!response.ok)throw Error('Source HTTP '+response.status);
    if(format==='pdf'){
      if(response.url&&response.url!==url)throw Error('Unexpected tactical sheet URL');
      if(!response.headers.get('content-type')?.includes('application/pdf')||Number(response.headers.get('content-length'))>2500000)throw Error('Invalid sheet format');
      const value=new Uint8Array(await response.arrayBuffer());
      if(value.length>2500000)throw Error('Oversized sheet');
      return {value,modified:response.headers.get('last-modified'),at:iso(Date.now())};
    }
    const value=await (format==='text'?response.text():response.json());
    return {value,at:iso(Date.now())};
  })();
  if(cache.size>=160)cache.delete(cache.keys().next().value);
  cache.set(url,{task,until:now+ttl});
  try{return await task;}catch(error){
    if(cache.get(url)?.task===task)cache.set(url,{task,until:Date.now()+45000});
    throw error;
  }
}

const plain = text => String(text??'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;|&#160;/g,' ')
  .replace(/&apos;|&#39;|&#x27;/gi,"'").replace(/&quot;/g,'"').replace(/&([a-z]+|#x[\da-f]+|#\d+);/gi,(all,key)=>{
    const entity={aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',atilde:'ã',otilde:'õ',ccedil:'ç',ecirc:'ê'}[key];
    const code=key[0]==='#'?(key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1))):NaN;
    return entity??(Number.isInteger(code)&&code>0&&code<=0x10ffff?String.fromCodePoint(code):all);
  }).replace(/\s+/g,' ').trim();
const aliases = {
  athleticbilbao:'athleticclub',deportivoacoruna:'deportivo',deportivolacoruna:'deportivo',athleticclubdebilbao:'athleticclub',deportivoalaves:'alaves',racingdesantander:'racingsantander',realvalladolid:'valladolid',
  fckobenhavn:'kobenhavn',mtelaviv:'maccabitelaviv',hbeersheva:'hapoelbeer',nec:'necnijmegen',
  interescaldes:'interdescaldes',iberiatbilisi:'iberia1999',
  brighton:'brightonhovealbion',newcastle:'newcastleunited',tottenham:'tottenhamhotspur',spurs:'tottenhamhotspur',
  nottmforest:'nottinghamforest',nottmfor:'nottinghamforest',nottforest:'nottinghamforest',forest:'nottinghamforest',
  leeds:'leedsunited',coventry:'coventrycity',ipswich:'ipswichtown',hull:'hullcity',manunited:'manchesterunited',
  aarhus:'agf',celta:'celtavigo',crvenazvezda:'redstarbelgrade',gnkdinamo:'dinamozagreb',genk:'racinggenk',
  salzburg:'rbsalzburg',lyonnais:'lyon',spartapraha:'spartaprague',ludogorets:'ludogoretsrazgrad',
  rennes:'staderennais',jagiellonia:'jagielloniabialystok',hoffenheim:'tsghoffenheim',omonia:'omonianicosia',
  lredimps:'lincolnredimps',mjallby:'mjallbyaif',univcraiova:'universitateacraiova',gent:'kaagent',
  borac:'boracbanjaluka',hearts:'heartofmidlothian',celje:'nkcelje',malmo:'malmoff',
  unionsg:'unionstgilloise',frankfurt:'eintrachtfrankfurt',leverkusen:'bayerleverkusen',ajax:'ajaxamsterdam',
  academico:'academicodeviseu', estorilpraia:'estoril', estreladaamadora:'estrela', estrelaamadora:'estrela',
  vitoriaguimaraes:'vitoriadeguimaraes', vitoriasc:'vitoriadeguimaraes', vitoria:'vitoriadeguimaraes',
  brightonandhovealbion:'brightonhovealbion', mancity:'manchestercity', manutd:'manchesterunited',
  paris:'parissaintgermain', psg:'parissaintgermain', vikingfk:'viking', feyenoordrotterdam:'feyenoord',
  bayernmunchen:'bayernmunich', slaviapraha:'slaviaprague', dortmund:'borussiadortmund', bdortmund:'borussiadortmund',
  inter:'internazionale', intermilano:'internazionale', atleti:'atleticomadrid', atletico:'atleticomadrid',
  atleticodemadrid:'atleticomadrid',
  leipzig:'rbleipzig', psv:'psveindhoven', sbratislava:'slovanbratislava', shakhtar:'shakhtardonetsk',
  lask:'lasklinz', lilleosc:'lille', sportinglisbon:'sportingcp', lisbonsporting:'sportingcp',
  copenhagen:'kobenhavn', kobenhavn:'kobenhavn', realbetisbalompie:'realbetis', como1907:'como',
  aek:'aekathens', brugge:'clubbrugge', clubbruggekv:'clubbrugge', boslaviapraha:'slaviaprague',
  fenerbahcesk:'fenerbahce', galatasarayas:'galatasaray', vfbstuttgart:'stuttgart',
  maritimom:'maritimo', rioavefutebolclube:'rioave', rioaveviladoconde:'rioave'
};
function clubKey(name){
  const key=slug(plain(name).replace(/ø/gi,'o').replace(/\b(?:afc|fc|cf|cd|fk|sk|sl|sc|as|ssc|ac|ss)\b/gi,''));
  return aliases[key]??key;
}
const names = team => [team?.name,team?.short,team?.shortName,team?.displayName,team?.internationalName,
  team?.translations?.name?.EN,team?.translations?.displayName?.EN,...(team?.aliases??[])].filter(Boolean);
export const sameClub = (a,b) => names(a).some(name=>names(b).some(other=>clubKey(name)===clubKey(other)));
const exactFixture = (event,rows,identify) => {
  const found=rows.map(identify).filter(m=>m&&ms(m.start)===ms(event.start)&&sides.every(side=>sameClub(m[side],event[side])));
  if(found.length!==1)throw Error('Official fixture identity could not be verified');
  return found[0];
};
const seasonYear = start => {
  const date=new Date(start);
  return date.getUTCFullYear() - Number(date.getUTCMonth()<6);
};
const source = (name,url) => ({name,url});
const person = (id,name,more={}) => ({id:String(id??''),name:plain(name),...more});
function roster(check,players,basis,scope,publishedAt){
  const unique=[...new Map(players.filter(p=>p.name).map(p=>[(p.id||slug(p.name)),p])).values()];
  if(!unique.length)throw Error('The published roster was empty');
  return {source:basis,scope,publishedAt:publishedAt??null,observedAt:check.at,players:unique,verified:true};
}
function sheet(check,players,basis,benchPublished){
  if(players.length===0)return null;
  const ids=players.map(p=>p.id);
  if(players.some(p=>!p.name||!p.id)||new Set(ids).size!==players.length)throw Error('Team sheet player identity could not be verified');
  if(players.filter(p=>p.starter).length!==11)throw Error('Starting XI was incomplete');
  return {source:basis,observedAt:check.at,complete:benchPublished,players};
}

export function premierRoster(html,team,year,at){
  const season=year+'/'+String(year+1).slice(-2);
  if(!html.includes(season))throw Error('Premier League squad season mismatch');
  const sections=[...html.matchAll(/<h5\b[^>]*>([\s\S]*?)<\/h5>([\s\S]*?)(?=<h5\b|$)/gi)];
  const match=sections.find(([,name])=>sameClub({name:plain(name)},team));
  if(!match)throw Error('Club not found in Premier League registration list');
  const block=match[2];
  const youth=/<strong\b[^>]*>\s*U21 players[^<]*(?:<br\s*\/?\s*>)?\s*<\/strong>/i.exec(block);
  if(!/Squad players/i.test(block)||!youth)throw Error('A Premier League roster section was missing');
  const lines=(value,category)=>value.split(/<br\s*\/?\s*>|<\/p>/i).map(plain).flatMap(line=>{
    const item=/^([\p{L}.’' -]+),\s*([\p{L}.’' -]+?)(?:\*?\s*\(Loan\))?\*?$/u.exec(line);
    if(!item)return [];
    return [person('',item[2].trim()+' '+item[1].trim(),{aliases:[item[1].trim()+', '+item[2].trim()],
      category,...(/\(Loan\)/i.test(line)?{loan:true}:{})})];
  });
  const players=[...lines(block.slice(0,youth.index),'Senior'),...lines(block.slice(youth.index+youth[0].length),'Under 21')];
  if(!players.some(p=>p.category==='Senior')||!players.some(p=>p.category==='Under 21'))throw Error('A Premier League roster section was empty');
  const date=/<meta\b[^>]*property="article:published_time"[^>]*content="([^"]+)/i.exec(html)?.[1];
  return roster({at},players,source('Premier League registered squads',englandRoster),'Published senior and Under-21 lists',
    date??(year===2026?'2026-09-03':null));
}

function premierSheet(data,match,side){
  const team=data.value[side+'_team'];
  if(String(team?.teamId)!==String(match[side].id))throw Error('Premier League team-sheet identity mismatch');
  if(!Array.isArray(team.players))throw Error('Premier League team sheet unavailable');
  const registeredAliases={
    '138001':['Thomas Lloyd King'], '502697':['Carlos Jonas Alcaraz Duran'], '76357':['Thomas Cairney'],
    '153133':['Alexander Chuka Iwobi'], '577725':['Joshua King']
  };
  const players=team.players.map(p=>person(p.id,[p.firstName,p.lastName].filter(Boolean).join(' '),
    {starter:p.position!=='Substitute',aliases:registeredAliases[p.id]??[]}));
  const basis=source('Premier League official team sheet','https://www.premierleague.com/en/match/'+match.id);
  return sheet(data,players,basis,players.some(p=>!p.starter));
}

export function portugalRoster(data,team){
  if(!Array.isArray(data.value.players))throw Error('Liga Portugal roster unavailable');
  return roster(data,data.value.players.map(p=>person(p.external_id,p.name||p.shirtName,{aliases:[p.fullName,p.shirtName].filter(Boolean)})),
    source('Liga Portugal published club squad',portugal+'/equipa/'+team.external_id+'/'+
      team.name.normalize('NFKD').replace(/\p{Mark}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'/plantel'),
    'Published first-team squad · eligible youth and reserves may be partial');
}

export function portugalSheet(data,match,side,basis){
  const raw=data.value;
  if(String(raw[side+'TeamId'])!==String(match[side].external_id))throw Error('Liga Portugal team-sheet identity mismatch');
  const entries=raw[side+'TeamParticipants'];
  if(entries==null)return null;
  if(!Array.isArray(entries))throw Error('Liga Portugal team sheet unavailable');
  const players=entries.filter(p=>[1,2].includes(p.intervenientTypeId)).map(p=>
    person(p.externalId,p.name,{starter:p.intervenientTypeId===1}));
  return sheet(data,players,basis,players.some(p=>!p.starter));
}

export function uefaRoster(data,team,year){
  const heading=plain(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(data.value)?.[1]);
  const canonical=/<link\s+rel="canonical"\s+href="https:\/\/www\.uefa\.com\/uefachampionsleague\/clubs\/(\d+)(?:--[^"/]+)?\/squad\//i.exec(data.value);
  if(!heading.includes('UEFA Champions League '+year+'/'+String(year+1).slice(-2))||
    canonical?.[1]!==String(team.id))throw Error('UEFA squad identity or season mismatch');
  const positions=[...data.value.matchAll(/<h2\b[^>]*class="squadlist--role"[^>]*>([^<]+)<\/h2>([\s\S]*?)(?=<h2\b|$)/gi)];
  if(!['Goalkeepers','Defenders','Midfielders','Forwards'].every(name=>positions.some(x=>plain(x[1])===name)))
    throw Error('UEFA position sections incomplete');
  const players=positions.filter(([,role])=>plain(role)!=='Coach').flatMap(([,role,html])=>
    [...html.matchAll(/<a href="\/uefachampionsleague\/clubs\/players\/(\d+)[^"]*" title="([^"]+)"[\s\S]*?<\/a>/g)]
      .map(row=>person(row[1],row[2],{category:/list.?b|\s\*\s*</i.test(row[0])?'List B':plain(role)})));
  return roster(data,players,source('UEFA Champions League squad',uefa+'clubs/'+team.id+'/squad/'),
    'Published Champions League squad · includes UEFA’s listed youth players');
}

export function uefaSheet(data,match,side,basis){
  const raw=data.value;
  if(String(raw.matchId)!==String(match.id))throw Error('UEFA match-sheet identity mismatch');
  if(raw.lineupStatus==='NOT_AVAILABLE')return null;
  if(!['TACTICAL_AVAILABLE','AVAILABLE'].includes(raw.lineupStatus))throw Error('UEFA lineup status unverified');
  const team=raw[side+'Team'];
  if(String(team?.team?.id)!==String(match[side].id))throw Error('UEFA lineup team mismatch');
  const list=(rows,starter)=>(rows??[]).map(({player})=>person(player?.id,player?.translations?.name?.EN??player?.internationalName,
    {starter,aliases:[player?.internationalName,player?.translations?.shortName?.EN].filter(Boolean)}));
  return sheet(data,[...list(team.field,true),...list(team.bench,false)],basis,Array.isArray(team.bench));
}

// The editorial article changes each matchday. Use it only for fixtures it
// links explicitly, within this edition's dates and before kickoff.
const uefaPreview={
  from:'2026-12-08', through:'2026-12-09',
  url:uefa+'news/02ac-223fe667cad3-596597a381b6-1000--champions-league-predicted-line-ups-matchday-6-team-news/'
};
export function parseUefaPreview(data,match,url){
  const update=/<meta\s+property="article:modified_time"\s+content="(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})"/i.exec(data.value)?.[1];
  const publishedAt=update&&update+'Z';
  if(!publishedAt||!Number.isFinite(ms(data.at))||ms(publishedAt)>ms(data.at)||ms(publishedAt)>=ms(match.start)||
      ms(publishedAt)<ms(match.start)-4*86400000)return null;
  const block=[...data.value.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h[234]\b|$)/gi)]
    .find(([,heading])=>[...heading.matchAll(/href="([^"]+)"/gi)].some(([,href])=>
      href.startsWith(uefa+'match/'+match.id+'--')));
  if(!block)return null;
  const paragraphs=[...block[2].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(([,body])=>
    body.split(/<br\s*\/?\s*>/i).map(plain));
  return Object.fromEntries(sides.map(side=>{
    const body=paragraphs.find(([heading])=>sameClub({name:heading.split(':')[0]},match[side]));
    if(!body)return [side,null];
    const starters=body[0].slice(body[0].indexOf(':')+1).split(/[,;]/)
      .map(s=>s.replace(/[\u200b\ufeff]/g,'').trim()).filter(Boolean);
    const absence=body.find(s=>/^out\s*:/i.test(s))?.replace(/^out\s*:\s*/i,'')??'';
    const absences=absence.split(/,(?![^()]*\))/).map(s=>s.replace(/\s*\([^)]*\)\s*/g,'').replace(/[\u200b\ufeff]/g,'').trim())
      .filter(s=>s&&!/^none\b/i.test(s));
    return [side,{starters:starters.length===11&&new Set(starters.map(slug)).size===11?starters:[],absences,
      source:source('UEFA lineup preview',url),publishedAt,observedAt:data.at}];
  }));
}

export const european={
 'uefa.champions':['1','UCL','uefachampionsleague'],
 'uefa.europa':['14','uefacup','uefaeuropaleague'],
 'uefa.europa.conf':['2019','uefaeuropaconferenceleague','uefaconferenceleague']
};
export async function uefaFixture(event,id,get=read){
 const year=seasonYear(event.start)+1;
 const competition=european[id][0],day=iso(ms(event.start)).slice(0,10);
 const {value}=await get(uefaMatch+'?competitionId='+competition+'&seasonYear='+year+'&limit=100&offset=0&fromDate='+day+'&toDate='+day,directoryTtl);
 if(!Array.isArray(value)||value.length>=100)throw Error('UEFA fixture directory incomplete');
 return exactFixture(event,value,m=>String(m.competition?.id)===competition&&Number(m.seasonYear)===year&&
   [m.id,m.homeTeam?.id,m.awayTeam?.id].every(id=>/^\d+$/.test(id))?{
     id:m.id,home:m.homeTeam,away:m.awayTeam,start:m.kickOffTime?.dateTime,year}:null);
}

async function leagueSources(event,id,get){
  const year=seasonYear(event.start), day=event.start.slice(0,10);
  const around=days=>iso(ms(day)+days*86400000).slice(0,10);
  if(id==='eng.1'){
    const search=premier+'v2/matches?competition=8&season='+year+'&kickoff%3E'+around(-1)+'&kickoff%3C'+around(1)+'&_limit=40';
    return {
      roster:async side=>{const data=await get(englandRoster,squadTtl,'text');return premierRoster(data.value,event[side],year,data.at);},
      sheets:async()=>{const {value}=await get(search,directoryTtl);if(!Array.isArray(value.data)||value.pagination?._next)throw Error('Premier League fixtures incomplete');
        const match=exactFixture(event,value.data,row=>row.competitionId==='8'&&['GMT','BST'].includes(row.kickoffTimezone) ? {
          id:row.matchId,home:row.homeTeam,away:row.awayTeam,start:row.kickoff.replace(' ','T')+
            (row.kickoffTimezone==='BST'?'+01:00':'Z')} : null);
        if(!/^\d+$/.test(match.id))throw Error('Premier League match identifier unavailable');
        const data=await get(premier+'v3/matches/'+match.id+'/lineups',sheetTtl);
        return sides.map(side=>safeSheet(()=>premierSheet(data,match,side),data.at));}
    };
  }
  if(id==='por.1'){
    const season=String(year)+(year+1), comp='ligaportugalbetclic', base=portugal+'/api/v1/';
    const calendar=()=>get(base+'calendar/matches/month/'+Number(day.slice(5,7))+'?season='+season+'&competition='+comp+'&team=',directoryTtl);
    return {
      roster:async side=>{
        const {value}=await get(base+'competition/teams?season='+season+'&competition='+comp,squadTtl);
        const teams=value.filter(t=>sameClub(t,event[side]));
        if(teams.length!==1||!/^\d+$/.test(teams[0].external_id))throw Error('Liga Portugal roster identity mismatch');
        const data=await get(base+'team/squad?id='+teams[0].external_id+'&season='+season,squadTtl);
        return portugalRoster(data,teams[0]);},
      sheets:async()=>{
        const {value}=await calendar();
        const match=exactFixture(event,value.flatMap(d=>d.fixtures??[]),m=>m.seasonCode===season&&
          /Liga Portugal Betclic/i.test(m.competitionName)&&!m.canceledFixture&&!m.postponedFixture&&
          Number.isInteger(m.round)&&Number.isInteger(m.fixtureNumber)?{
            start:m.matchDate,home:m.homeTeam,away:m.awayTeam,round:m.round,fixture:m.fixtureNumber}:null);
        const data=await get(base+'match/info/static?competition='+comp+'&season='+season+'&round='+match.round+'&fixture='+match.fixture,sheetTtl);
        const basis=source('Liga Portugal official match sheet',portugal+'/match/'+season+'/'+comp+'/'+match.round+'/'+match.fixture);
        return sides.map(side=>safeSheet(()=>portugalSheet(data,match,side,basis),data.at));}
    };
  }
  const resolve=()=>uefaFixture(event,id,get);
  return {
    roster:async side=>{if(id!=="uefa.champions")throw Error("Official roster unavailable");const match=await resolve();return uefaRoster(await get(uefa+'clubs/'+match[side].id+'/squad/',squadTtl,'text'),match[side],year);},
    preview:async()=>{
      if(id!=='uefa.champions'||day<uefaPreview.from||day>uefaPreview.through)return null;
      const match=await resolve();
      const data=await get(uefaPreview.url,directoryTtl,'text');
      return parseUefaPreview(data,match,uefaPreview.url);},
    sheets:async()=>{const match=await resolve();
      const data=await get(uefaMatch+'/'+match.id+'/lineups',sheetTtl);
      const basis=source('UEFA official team sheet','https://www.uefa.com/'+european[id][2]+'/match/'+match.id+'/lineups/');
      return sides.map(side=>safeSheet(()=>uefaSheet(data,match,side,basis),data.at));}
  };
}

function safeSheet(load,at){
  try{const value=load();return {status:value?'published':'pending',value,at};}
  catch(error){return {status:'failed',at,reason:error.message};}
}

export async function checkPlayers(event,{get=read,now=Date.now}={}){
  const id=event.sport?openingCompetitionId(event):playerCompetitions[event.league];
  if(!Object.values(playerCompetitions).includes(id))return null;
  const feeds=await leagueSources(event,id,get), attemptedAt=iso(now());
  const [sheets,preview,...rosters]=await Promise.allSettled([feeds.sheets(),feeds.preview?.(),...sides.map(feeds.roster)]);
  return Object.fromEntries(await Promise.all(sides.map(async(side,i)=>{
    const row=rosters[i];
    const sheetCheck=sheets.status==='fulfilled'?sheets.value[i]:{status:'failed',reason:sheets.reason.message};
    let squad=row.status==='fulfilled'?row.value:null;
    if(!squad&&id==='eng.1'&&seasonYear(event.start)===eplRegistration.season){
      const saved=eplRegistration.records[event[side].id];
      if(saved)squad={...saved,scope:'Saved official registration list · senior and Under-21 players'};
    }
    if(!squad){
      try{
        const url=espn+id+'/teams/'+encodeURIComponent(event[side].id)+'/roster';
        const data=await get(url,squadTtl);
        if(String(data.value.team?.id)!==String(event[side].id)||!Array.isArray(data.value.athletes))throw Error('ESPN roster identity mismatch');
        const players=data.value.athletes.map(p=>person(p.id,p.displayName,{aliases:[p.fullName].filter(Boolean)}));
        squad={...roster(data,players,source('ESPN club roster',url),'Club roster · competition registration unverified'),verified:false};
      }catch{}
    }
    const checkedAt=iso(now());
    return [side,{roster:squad, sheet:sheetCheck.value??null, preview:preview.value?.[side]??null,
      rosterCheck:{status:row.status==='fulfilled'?'published':squad?'partial':'failed',attemptedAt,checkedAt,
        reason:row.status==='rejected'?row.reason.message:undefined,lastSuccessAt:squad?.verified?squad.observedAt:undefined},
      sheetCheck:{status:sheetCheck.status,attemptedAt,checkedAt,reason:sheetCheck.reason,
        lastSuccessAt:sheetCheck.status==='failed'?undefined:sheetCheck.at}}];
  })));
}
