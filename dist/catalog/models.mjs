import { schedule, contextFeed, readJson, phWindow } from '../live/feed.mjs';
import { computeProjection } from '../live/projection.mjs';
import { allSchedules as internationalSoccer } from './international-soccer.mjs';
import { openingPhase } from '../core/opening-competition.mjs';

const DAY = 86400000;
const soccerRule = '90 minutes plus stoppage time. Three-way winner and score. Extra time, penalties and qualification are separate markets.';
const collegeRule = 'Four 15-minute quarters and NCAA alternating-possession overtime. Final score and winner including overtime.';
const basketballRule = 'Four 10-minute quarters and five-minute overtime periods. Final score and winner including overtime.';
import {lowerSpecs} from '../core/divisions.mjs';
import {resultFeeds,lowerResults} from './lower-results.mjs';
import {regions} from './regional-results.mjs';
import {women,womenPhase} from '../core/womens-soccer.mjs';
const soccerLeagues = [
  ...Object.entries(women).filter(([,v])=>v[1]).map(([id,v])=>[v[1],id]),
  ...Object.entries(regions).map(([id,[,path]])=>[path,id]),
  ['2018747-netherlands-eerste-divisie','ned.2'], ['2579233-germany-3-liga','ger.3'], ['17555-portugal-segunda-liga','por.2'],
  ['88637-england-premier-league','eng.1'], ['105759-england-championship','eng.2'], ['13709-england-league-one','eng.3'],
  ['24637-england-league-two','eng.4'], ['12821-france-ligue-1','fra.1'], ['12829-france-ligue-2','fra.2'],
  ['127733-spain-la-liga','esp.1'], ['27687-spain-segunda-division','esp.2'], ['96463-germany-bundesliga','ger.1'],
  ['109313-germany-2-bundesliga','ger.2'], ['110163-italy-serie-a','ita.1'], ['7067-italy-serie-b','ita.2'],
  ['2018750-netherlands-eredivisie','ned.1'], ['13521-scotland-premier-league','sco.1'],
  ['3007689-portugal-primeira-liga','por.1'], ['11113-turkey-superliga','tur.1'],
  ['28787-belgium-jupiler-league','bel.1'], ['26031-austria-bundesliga','aut.1'],
  ['2306111-mexico-liga-mx','mex.1'], ['828065-usa-mls','usa.1'],
  ['1268397-brazil-campeonato-brasileiro-serie-a','bra.1'], ['119599-argentina-primera-division','arg.1'],
  ['16819-saudi-arabia-saudi-professional-league','ksa.1'], ['118737-japan-j-league','jpn.1'],
  ['2905446-australia-a-league','aus.1'],
  ['118587-uefa-champions-league','uefa.champions'], ['118593-uefa-europa-league','uefa.europa'],
  ['2740174-afc-champions-league-elite','afc.champions'], ['142091-copa-libertadores','conmebol.libertadores'],
  ['2252762-uefa-conference-league','uefa.europa.conf'], ['119237-england-league-cup','eng.league_cup'], ['108319-england-fa-cup','eng.fa'],
  ['119243-spain-copa-del-rey','esp.copa_del_rey'],['1987921-netherlands-knvb-beker','ned.cup'],['127759-coppa-italia','ita.coppa_italia']
];
const majorSoccer = new Map([
  ...Object.entries(women).map(([id,v])=>[id,[v[2],v[3]]]),
  ['esp.copa_del_rey',['Copa del Rey','Spanish Cup']],['ned.cup',['KNVB Beker','Dutch Cup']],['ita.coppa_italia',['Coppa Italia','Italian Cup']],
  ...Object.entries({...lowerSpecs,...resultFeeds}).map(([id,s])=>[id,[s.name]]),
  ['eng.4',['League Two']],['eng.fa',['FA Cup']],['eng.league_cup',['League Cup']],['esp.1', ['LaLiga', 'La Liga']], ['ita.1', ['Serie A']], ['ger.1', ['Bundesliga']],
  ['fra.1', ['Ligue 1']], ['ned.1', ['Eredivisie']], ['por.1', ['Primeira Liga', 'Liga Portugal']],
  ['sco.1', ['Scottish Premiership', 'SPFL']], ['tur.1', ['Süper Lig', 'Super Lig', 'Türkiye']],
  ['bel.1', ['Belgian Pro League', 'Jupiler Pro League']], ['aut.1', ['Austrian Bundesliga']],
  ['bra.1', ['Brasileirão', 'Brazilian Série A']], ['arg.1', ['Liga Profesional', 'Argentine Primera División']],
  ['mex.1', ['Liga MX']], ['usa.1', ['MLS', 'Major League Soccer']],
  ['ksa.1', ['Saudi Pro League', 'Roshn Saudi League']], ['jpn.1', ['J1 League', 'J.League']],
  ['aus.1', ['A-League Men', 'A League Men']],
  ['uefa.champions', ['UEFA Champions League', 'UCL', 'Champions League']],
  ['uefa.europa', ['UEFA Europa League', 'UEL', 'Europa League']],
  ['uefa.europa.conf', ['UEFA Conference League', 'UECL', 'Conference League']],
  ['afc.champions', ['AFC Champions League Elite', 'ACL Elite']],
  ['conmebol.libertadores', ['CONMEBOL Libertadores', 'Copa Libertadores']]
]);
export const majorSoccerAliases = new Map(soccerLeagues.flatMap(([slug, id]) =>
  majorSoccer.has(id) ? [['ph-soccer-'+slug.split('-')[0], majorSoccer.get(id)]] : []));
for (const league of internationalSoccer) majorSoccerAliases.set(league.id, [league.name, ...league.aliases]);
export const competitionProfiles = [
  ...internationalSoccer.map(league => ({
    id: league.providerProfile, competitionId: league.id, sport: 'soccer',
    feed: 'soccer/' + league.providerProfile, rule: soccerRule
  })),
  ...soccerLeagues.map(([slug,id])=>({id, path:'football/'+slug,sport:'soccer', feed:'soccer/'+id, rule:soccerRule})),
  {id:'euroleague',path:'basketball/139460-euroleague',sport:'basketball', rule:basketballRule},
  {id:'nbl',path:'basketball/220263-australia-nbl',sport:'basketball',feed:'basketball/nbl',rule:basketballRule},
  {id:'ncaa-basketball',path:'basketball/124789-national-collegiate-athletic-association-ncaa',sport:'basketball',feed:'basketball/mens-college-basketball',group:50,rule:'Two 20-minute halves and five-minute overtime periods. NCAA men’s final score and winner including overtime.'},
  ...[80,81].map(group=>({id:'ncaa-'+(group===80?'fbs':'fcs'),path:'american-football/93369-ncaa',sport:'nfl',feed:'football/college-football',group,rule:collegeRule})),
  {id:'mpbl',path:'basketball/1718899-philippines-mpbl',sport:'basketball',rule:basketballRule},
  {id:'wta-colina',path:'tennis/2475015-wta-colina',sport:'tennis',tour:'WTA',event:/^LP Open by IND/i,rule:'WTA 125 women’s singles on clay. Best of three tiebreak sets, completed match.'},
  {id:'atp-turin',path:'tennis/2319918-atp-world-tour-finals-turin',sport:'tennis',tour:'ATP',event:/^Nitto ATP Finals$/i,rule:'ATP Finals men’s singles on indoor hard court. Best of three tiebreak sets, completed match.'}
];
const aliasMap = new Map(Object.entries({
  nichollsstate:'nicholls', southeasternlouisianalions:'selouisianalions', sfabasket:'sfa',
  troyesac:'troyes', rclens:'lens', intermilano:'internazionale', internazionale:'internazionale',
  parisstgermain:'parissaintgermain', psg:'parissaintgermain', manchesterutd:'manchesterunited',
  redstarbelgrade:'crvenazvezda', asmonacobasket:'asmonaco', ea7emporioarmanomilano:'olimpiamilano',
  viking:'vikingfk', feyenoord:'feyenoordrotterdam', sabahbaku:'sabahfk', roma:'asroma', sportingclubedeportugal:'sportingcp',
  rasenballsportleipzig:'rbleipzig', internazionalemilano:'internazionale', lilleosc:'lille', porto:'fcporto',
  anadoluefessk:'anadoluefes', fenerbahceistanbul:'fenerbahce', bayernmuenchen:'bayernmunich'
}));
const soccerAliases={
  'uefa.wchampions':{hbkoge:'hbkge',oudheverleeleuven:'ohleuven',arsenallfc:'arsenal',lyon:'ollyonnes',hacken:'bkhacken',austriawien:'austriavienna',servettechenois:'servette',paris:'parisfc'},
  'eng.w.1':{arsenallfc:'arsenal'},
  'esp.w.1':{costaadejetenerife:'tenerife',deportivoalaves:'alaves'},
  'aus.w.1':{sydney:'sydneyfc',westernsydneywanderers:'westernsydney'},
  'esp.copa_del_rey':{deportivoalaves:'alaves',albacetebalompie:'albacete',reusfcreddis:'reusreddis',deportivodeacoruna:'deportivo',zamoracf:'zamora',antequeracf:'antequera',fccartagena:'cartagena'},
  'eng.league_cup':{afcbournemouth:'bournemouth'},
  'ned.cup':{gvvvveenendaal:'gvvv',hoeksesportvereniginghoek:'hsvhoek'},
  'ksa.1':{alfatehalahsa:'alfateh',alshababriyadh:'alshabab',alfeiha:'alfayha',alriyadhsc:'alriyadh',alittihadjeddah:'alittihad'},

  'ita.1':{milan:'acmilan'},
  'aus.1':{brisbaneroarfc:'brisbaneroar',perthgloryfc:'perthglory',adelaideunitedfc:'adelaideunited',centralcoastmarinersfc:'centralcoastmariners',melbournecityfc:'melbournecity',aucklandfc:'auckland'},
  'bel.1':{kaagent:'gent',royalantwerp:'antwerp',skbeveren:'waaslandbeveren',racinggenk:'genk'},
  'ita.2':{beneventocalcio:'benevento',cittadipalermo:'palermo',asdatleticoarezzo:'arezzo',carraresecalcio:'carrarese',catanzaro1929:'catanzaro'},
  'fra.1':{olympiquedemarseille:'marseille'},
  'eng.1':{afcbournemouth:'bournemouth'},
  'ger.1':{'1fsvmainz05':'mainz',scfreiburg:'freiburg',bayer04leverkusen:'bayerleverkusen'},
  'ned.1':{fcgroningen:'groningen',necnijmegen:'nec'},
  'uefa.europa':{
    tsg1899hoffenheim:'tsghoffenheim', olympiquedemarseille:'marseille', celta:'celtavigo',
    acomonia:'omonianicosia', hapoelbeersheva:'hapoelbeer',
    celje:'nkcelje', olympiacospiraeus:'olympiacos', bayer04leverkusen:'bayerleverkusen',
    ferencvarosi:'ferencvaros', royaleunionsaintgilloise:'unionstgilloise',
    scutorreense:'torreense', fcsalzburg:'rbsalzburg', acspartaprague:'spartaprague'
  },
  'uefa.europa.conf':{
    kairat:'kairatalmaty', csuniversitateacraiova:'universitateacraiova', brann:'skbrann',
    copenhagen:'fckbenhavn', kuopionpalloseura:'kupskuopio', lugano:'fclugano',
    interclubdescaldes:'interdescaldes', agfaarhus:'agf', twente:'fctwente',
    nordsjaelland:'fcnordsjlland', zalgiriskaunas:'kaunozalgiris'
  },
  'por.1':{
    sportingclubedeportugal:'sportingcp', nacionaldamadeira:'cdnacional',
    porto:'fcporto', estreladaamadora:'estrela',
    vitoriaguimaraes:'vitoriadeguimaraes', famalicao:'fcfamalicao'
  },
  'esp.1':{
    deportivoalaves:'alaves', racingdesantander:'racingsantander', deportivodeacoruna:'deportivo',
    levanteud:'levante', celta:'celtavigo', athleticbilbao:'athleticclub'
  }
};
export function teamKey(value,profile){
  const key=normalize(women[profile]?String(value).replace(/\s*\((women|w)\)\s*$/i,''):value);
  return soccerAliases[profile]?.[key]??key;
}
const normalize = value => {
  const key=String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  return aliasMap.get(key)??key;
};
function getPath(comp) {
  try {
    const u=new URL(comp.url);
    return u.hostname==='1xbet-ph-mobi.com' && u.protocol==='https:' ? u.pathname.replace(/^\/en\/line\//,'').replace(/\/$/,'') : '';
  } catch {return '';}
}
function specsFor(comp) {
  if (/esports|simulat|virtual|nba\s*2k|e-?soccer|doubles|reserve|team totals|statistics/i.test(comp.name??'')) return [];
  const independent = internationalSoccer.find(league => league.id === comp.id);
  if (independent) return competitionProfiles.filter(profile => profile.competitionId === independent.id);
  const path=getPath(comp);
  const boardId=path.match(/^[a-z-]+\/(\d+)-/);
  return competitionProfiles.filter(p=>p.sport===comp.sport && (p.path===path ||
    comp.sport==='soccer' && boardId && p.path?.startsWith('football/'+boardId[1]+'-')));
}
const displayNames = t => [...new Set([t.name,t.short,...(t.aliases??[])].filter(Boolean))];
const exact = (name,team,profile) => displayNames(team).some(a=>teamKey(a,profile)===teamKey(name,profile));
const round = n=>Math.round(n*10000)/10000;
function reversed(p) {
  return {...p,home:p.away,away:p.home,
    ...(p.expected?{expected:{home:p.expected.away,away:p.expected.home}}:{}),
    probability:{...p.probability,home:p.probability.away,away:p.probability.home}};
}
export function fallbackModelFixtures(comp,data){
  return specsFor(comp).flatMap(spec=>(data?.profiles?.[spec.id]?.fixtures??[]).map(f=>({
    id:'schedule-'+spec.id+'-'+f.id,scheduleKey:f.id?'schedule-'+spec.id+'-'+f.id:undefined,home:f.home.name,away:f.away.name,start:f.start,
    aliases:[...displayNames(f.home),...displayNames(f.away)],checkedAt:f.projection?.asOf??f.checkedAt,
    url:f.projection?.sources[0]?.url??f.source,sourceName:f.projection?.sources[0]?.name??f.sourceName,
    projection:f.projection,independent:true,neutral:f.neutral, ...(comp.sport==='soccer'?{
      providerId:f.id,providerFeed:spec.feed,openingPhase:f.openingPhase,openingSeason:f.openingSeason,
      providerTeamIds:[f.home.id,f.away.id]}: {})
  })));
}
export function enrichCompetition(comp, data) {
  const profiles=specsFor(comp).map(p=>data?.profiles?.[p.id]).filter(Boolean);
  if(!profiles.length) return comp;
  return {...comp,fixtures:(comp.fixtures??[]).map(f=>{
    if(/virtual|esport|\(\w+\).*2k|to be determined|\btbd\b/i.test(f.home+' '+f.away))return f;
    const found=[];
    for (const profile of profiles) for (const g of profile.fixtures) {
      if(!Number.isFinite(Date.parse(f.start)) || Math.abs(Date.parse(f.start)-Date.parse(g.start))>60000)continue;
      const normal=exact(f.home,g.home,profile.id)&&exact(f.away,g.away,profile.id);
      const flip=exact(f.home,g.away,profile.id)&&exact(f.away,g.home,profile.id);
      if(normal||flip)found.push({g,profileId:profile.id,flip:!normal,p:normal||!g.projection?g.projection:reversed(g.projection)});
    }
    if(found.length!==1)return f;
    const {g,p,profileId,flip}=found[0];
    return {...f,scheduleKey:g.id?'schedule-'+profileId+'-'+g.id:undefined,
      ...(comp.sport==='soccer'?{providerId:g.id,providerOrderReversed:flip,providerStart:g.start,providerFeed:'soccer/'+profileId,
        openingPhase:g.openingPhase,openingSeason:g.openingSeason,providerTeamIds:[g.home.id,g.away.id]}:{}),
      aliases:[...new Set([...(Array.isArray(f.aliases)?f.aliases:Object.values(f.aliases??{}).flat()),...displayNames(g.home),...displayNames(g.away)])],projection:p};
  })};
}
function team(p) {
  const t=p?.team;
  if(!t?.id || !t.displayName)return null;
  return {id:String(t.id),name:t.displayName,abbr:t.abbreviation,aliases:[...new Set([t.shortDisplayName,t.location,t.abbreviation].filter(Boolean))]};
}
export function parseEspn(spec,data,url){
  const meta=data.leagues?.find(l=>l.slug===spec.feed.split('/')[1]);
  if(!meta||women[spec.id]&&String(meta.id)!==women[spec.id][0]||lowerSpecs[spec.id]&&String(meta.id)!==lowerSpecs[spec.id].espnId)throw Error('League identity mismatch for '+spec.id);
  const rows=[];
  for(const e of data.events??[]) for(const c of e.competitions??[]) {
    if(!String(c.uid).includes('~l:'+meta.id+'~') || !c.date || c.timeValid===false)continue;
    if(women[spec.id]&&!womenPhase(spec.id,e.season?.slug))continue;
    if(lowerSpecs[spec.id]&&!openingPhase(spec.id,e.season?.slug))continue;
    const hp=c.competitors?.find(p=>p.homeAway==='home'), ap=c.competitors?.find(p=>p.homeAway==='away');
    const home=team(hp),away=team(ap),s=c.status;
    if(!home || !away || /to be determined|\btbd\b|^winner of/i.test(home.name) ||
      /to be determined|\btbd\b|^winner of/i.test(away.name))continue;
    const final=spec.sport==='soccer'?s?.type?.name==='STATUS_FULL_TIME' && Number(s.period)===2:s?.type?.name==='STATUS_FINAL';
    if(!final && s?.type?.name!=='STATUS_SCHEDULED')continue;
    const scores=final?[hp.score,ap.score].map(n=>n==null||n===''?NaN:Number(n)):undefined;
    if(scores && (scores.some(n=>!Number.isInteger(n)||n<0)||(spec.sport!=='soccer'&&scores[0]===scores[1])))continue;
    const half=[hp,ap].map(p=>p.linescores?.[0]?.value);
    rows.push({...(final&&half.every(x=>Number.isInteger(x)&&x>=0)?{half:half[0]+half[1]}:{}),id:String(c.id),start:c.date,home,away,scores,neutral:Boolean(c.neutralSite),source:url,
      openingPhase:openingPhase(spec.id,e.season?.slug),openingSeason:e.season?.year,
      feedLeagueId:String(meta.id),feedLeagueName:meta.name});
  }
  return rows;
}
const latestMonth = (now,offset)=>{const d=new Date(now);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+offset);return d.toISOString().slice(0,7).replace('-','');};
async function scoreboards(spec,now,get) {
  const dates=new Set([-2,-1,0].map(i=>latestMonth(now,i)));
  dates.add(latestMonth(phWindow(now).end,0));
  const ymd=n=>new Date(n).toISOString().slice(0,10).replaceAll('-','');
  if(spec.group){
    const start=phWindow(now).start;
    for(let i=-1;i<=8;i++)dates.add(ymd(start+i*DAY));
    if(spec.sport==='nfl') for(let i=1;i<=65;i++)if(new Date(now-i*DAY).getUTCDay()===6)dates.add(ymd(now-i*DAY));
  }
  const rows=new Map(),arr=[...dates];
  let success=0;
  for(let i=0;i<arr.length;i+=4){
    const results=await Promise.allSettled(arr.slice(i,i+4).map(async date=>{
      const url='https://site.api.espn.com/apis/site/v2/sports/'+spec.feed+'/scoreboard?dates='+date+'&limit=1000'+(spec.group?'&groups='+spec.group:'');
      return parseEspn(spec,await get(url),url);
    }));
    for(const r of results)if(r.status==='fulfilled'){success++;for(const g of r.value)rows.set(g.id,g);}
  }
  if(!success)throw Error('Scoreboard unavailable: '+spec.id);
  return [...rows.values()];
}
async function euroleague(now,get){
  const year=new Date(now).getUTCFullYear()-(new Date(now).getUTCMonth()<7?1:0);
  const url='https://api-live.euroleague.net/v2/competitions/E/seasons/E'+year+'/games';
  const data=await get(url),rows=[];
  for(const g of data.data??[]){
    if(g.season?.competitionCode!=='E'||!g.utcDate||!g.confirmedDate||!g.confirmedHour)continue;
    const teams=[g.local,g.road].map(({club:c})=>c?.code&&!c.isVirtual?{id:c.code,name:c.name,aliases:[c.abbreviatedName,c.editorialName,c.tvCode].filter(Boolean)}:null);
    if(teams.includes(null))continue;
    rows.push({id:String(g.identifier),start:g.utcDate,home:teams[0],away:teams[1],neutral:!!g.isNeutralVenue,scores:g.played?[g.local.score,g.road.score]:undefined,source:url});
  }
  return rows;
}
function poisson(rate) {
  const pmf=[Math.exp(-rate)];
  for(let n=1;n<=16;n++)pmf.push(pmf[n-1]*rate/n);
  return pmf;
}
function estimate(spec, history, match) {
  if(history.length<24)return null;
  let hsum=0,asum=0,sq=0;
  const form=[[],[]],ids=[match.home.id,match.away.id];
  for(const g of history) {
    const [h,a]=g.scores;
    hsum+=h;asum+=a;sq+=(h-a)**2;
    for(const [i,id] of ids.entries()) {
      if(g.home.id===id)form[i].push([h,a]);
      if(g.away.id===id)form[i].push([a,h]);
    }
  }
  if(form.some(rows=>rows.length<2))return null;
  const n=history.length,mean=(hsum+asum)/(2*n),delta=(hsum-asum)/n;
  const means=form.map(rows=>{
    const last=rows.slice(-8);
    return [0,1].map(index=>(3*mean+last.reduce((s,p)=>s+p[index],0))/(3+last.length));
  });
  const advantage=match.neutral||spec.id==='mpbl'?0:delta/2;
  const h=Math.max(0.1,(means[0][0]+means[1][1])/2+advantage);
  const a=Math.max(0.1,(means[1][0]+means[0][1])/2-advantage);
  let probability;
  if(spec.sport==='soccer'){
    const hp=poisson(h),ap=poisson(a),probs={home:0,draw:0,away:0};
    for(let i=0;i<hp.length;i++)for(let j=0;j<ap.length;j++)probs[i>j?'home':i===j?'draw':'away']+=hp[i]*ap[j];
    const sum=probs.home+probs.away+probs.draw;
    probability={home:probs.home/sum,away:probs.away/sum,draw:probs.draw/sum};
  }else{
    // The logistic margin distribution has variance s² π² / 3.
    const sigma=Math.sqrt(Math.max(1,sq/n-delta**2)),win=1/(1+Math.exp(-(h-a)*Math.PI/(sigma*Math.sqrt(3))));
    probability={home:win,away:1-win};
  }
  return {home:spec.sport==='soccer'?Math.floor(h):Math.round(h),away:spec.sport==='soccer'?Math.floor(a):Math.round(a),probability,
    counts:form.map(rows=>Math.min(8,rows.length)),ratings:[round(h),round(a)]};
}
function scored(spec,rows,now) {
  const past=rows.filter(r=>Array.isArray(r.scores)&&r.scores.length===2&&r.scores.every(n=>Number.isInteger(n)&&n>=0)&&Date.parse(r.start)<now)
    .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const validBy=r=>Math.max(Date.parse(r.resultAvailableBy)||0,Date.parse(r.start)+DAY);
  let tested=0,brierSum=0,errorSum=0,baselineBrier=0;
  for(const g of past){
    const prev=past.filter(p=>validBy(p)<Date.parse(g.start));
    const e=estimate(spec,prev,g);
    if(!e)continue;
    const actual=(a,b)=>a===b?'draw':a>b?'home':'away';
    const winner=actual(...g.scores);
    const counters={home:0,draw:0,away:0};
    for(const p of prev)counters[actual(...p.scores)]++;
    tested++;
    for(const [k,v] of Object.entries(e.probability)){
      brierSum+=(v-Number(k===winner))**2;
      baselineBrier+=(counters[k]/prev.length-Number(k===winner))**2;
    }
    errorSum+=(Math.abs(e.home-g.scores[0])+Math.abs(e.away-g.scores[1]))/2;
  }
  const metrics={tested,brier:tested?round(brierSum/tested):null,baselineBrier:tested?round(baselineBrier/tested):null,mae:tested?round(errorSum/tested):null};
  const history=past.filter(p=>validBy(p)<now),{end}=phWindow(now);
  const future=rows.filter(r=>!r.scores&&Date.parse(r.start)>now&&Date.parse(r.start)<end);
  const fixtures=[];
  const goalPrior=history.length?history.reduce((sum,g)=>sum+g.scores[0]+g.scores[1],0)/(2*history.length):null;
  for(const g of future){
    const provider=g.sourceName??resultFeeds[spec.id]?.provider??(spec.id==='mpbl'?'Stadiro MPBL':spec.id==='euroleague'?'EuroLeague official':'ESPN '+spec.id);
    const fixture={id:g.id,start:g.start,home:g.home,away:g.away,source:g.source,sourceName:provider,
      checkedAt:new Date(now).toISOString(),neutral:g.neutral,feedLeagueId:g.feedLeagueId,feedLeagueName:g.feedLeagueName,
      openingPhase:g.openingPhase,openingSeason:g.openingSeason};
    const est=estimate(spec,history,g);
    if(!est){
      fixtures.push(fixture);
      continue;
    }
    const {home,away,probability,counts,ratings}=est;
    const refs=[...new Set([g.source,...history.map(r=>r.source).filter(Boolean)])];
    const sources=refs.map((url,i)=>({name:provider+(i===0?' fixture':' results '+i),url}));
    const inputs=[history.length+' completed '+spec.id.toUpperCase()+' games',g.home.name+' last '+counts[0]+' results',g.away.name+' last '+counts[1]+' results',
      'Opponent scoring and conceding averages',g.neutral||spec.id==='mpbl'?'Neutral scoring baseline':'League home scoring advantage'];
    fixtures.push({...fixture,projection:{home,away,probability,rule:spec.rule,profile:spec.id,inputs,sources,
      ...(spec.sport==='soccer'?{expected:{home:ratings[0],away:ratings[1]}}:{}),
      asOf:new Date(now).toISOString(),...metrics,reason:'Recent scoring and opponent defense project '+g.home.name+' at '+ratings[0].toFixed(1)+' and '+g.away.name+' at '+ratings[1].toFixed(1)+'.',
      markets:spec.sport==='soccer'?['90-minute 1X2','90-minute scoreline']:['Winner including overtime','Final score including overtime']}});
  }
  return {id:spec.id,checkedAt:new Date(now).toISOString(),historyCount:history.length,
    ...(spec.sport==='soccer'?{goalPrior}:{}),...metrics,fixtures};
}
async function tennis(spec,now,get) {
  const s=await schedule(spec.tour,get,now),fixtures=[];
  for(const g of s.events.filter(e=>spec.event.test(e.tournament)&&e.bestOf===3)){
    if(g.surface==='Unreported')continue;
    const data=await contextFeed(g,s.history,get,now);
    if(data.stopped||!data.history.length)continue;
    const covered=[g.home.id,g.away.id].map(id=>data.history.some(r=>r.home.id===id||r.away.id===id));
    if(!covered.every(Boolean))continue;
    const rev=computeProjection(data),f=rev.forecast;
    fixtures.push({id:g.id,start:g.start,home:g.home,away:g.away,projection:{...f.expected,probability:f.probability,rule:spec.rule,
      inputs:[g.surface+' surface',data.history.length+' recent singles results',...f.features],sources:data.sources,asOf:data.checkedAt,tested:0,
      markets:['Completed match winner','Completed match set score'],profile:spec.id,reason:rev.reason}});
  }
  return {id:spec.id,checkedAt:new Date(now).toISOString(),fixtures,historyCount:s.history.length,tested:0};
}
export async function dailyProfile(spec,now,get=readJson){
 const input=resultFeeds[spec.id]?await lowerResults(spec.id,now,get):await scoreboards(spec,now,get);
 const past=input.filter(g=>g.scores&&Number.isInteger(g.half)&&Date.parse(g.start)+DAY<now);
 const total=past.reduce((n,g)=>n+g.scores[0]+g.scores[1],0);
 return {...scored(spec,input,now),input,halfShare:past.length>=24&&total?past.reduce((n,g)=>n+g.half,0)/total:null,halfN:past.length};
}
export async function buildCompetitionProfile(spec,{now=Date.now(),get=readJson,domesticData=null}={}){
  if(resultFeeds[spec.id])return scored(spec,await lowerResults(spec.id,now,get),now);
  if(spec.tour)return tennis(spec,now,get);
  if(spec.id==='mpbl'){
    if(!domesticData?.domesticModelResults?.MPBL) return null;
    const rows=[...domesticData.domesticModelResults.MPBL,...domesticData.domesticModelFixtures.MPBL];
    const cutoff=Math.max(...rows.map(r=>Date.parse(r.checkedAt)).filter(Number.isFinite));
    if(!Number.isFinite(cutoff))return null;
    return scored(spec,rows,Math.min(now,cutoff));
  }
  const rows=spec.id==='euroleague'?await euroleague(now,get):await scoreboards(spec,now,get);
  return scored(spec,rows,now);
}
export async function refreshCompetitionModels(comp,options={}) {
  const specs=specsFor(comp);
  if(!specs.length)return null;
  const results=await Promise.allSettled(specs.map(p=>buildCompetitionProfile(p,options)));
  const profiles=Object.fromEntries(results.flatMap(r=>r.value?[[r.value.id,r.value]]:[]));
  if(!Object.keys(profiles).length){
    const message=results[0]?.reason?.message??'';
    if(specs.length===1&&resultFeeds[specs[0].id]){
      const http=message.match(/HTTP (\d{3})/);
      options.onGap?.(http?'Provider returned HTTP '+http[1]:/verified|identity/.test(message)?'Competition or schedule could not be verified':'Provider did not return a usable schedule');
    }
    return null;
  }
  return {checkedAt:new Date(options.now??Date.now()).toISOString(),profiles};
}
