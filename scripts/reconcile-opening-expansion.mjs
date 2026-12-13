import { readFile, writeFile } from 'node:fs/promises';
import { parseCSV } from '../dist/core/csv.mjs';
import { HOURS, ms, slug } from '../dist/core/math.mjs';
import { expansionCompetitions } from './audit-opening-expansion.mjs';

const out=new URL('../output/',import.meta.url);
const report=JSON.parse(await readFile(new URL('opening-expansion-audit.json',out),'utf8'));
const uefaSources = {
  'uefa.europa': ['https://www.uefa.com/uefaeuropaleague/news/029c-1e9ad67620f2-05c31d01f0f4-1000/',
    'https://www.uefa.com/uefaeuropaleague/news/02a8-2174cafa5bb6-82bbc20c9b92-1000--2026-27-europa-league-all-the-league-phase-fixtures-and-results/'],
  'uefa.europa.conf':['https://www.uefa.com/uefaconferenceleague/news/029c-1e9ad66c8169-aaecb38941a7-1000/',
    'https://www.uefa.com/uefaconferenceleague/news/02a8-2174cb200f25-b94693ddff4e-1000--2026-27-conference-league-all-the-league-phase-fixtures/']
};
const uefaStages={final:'final',semifinal:'semifinals',semifinals:'semifinals',quarterfinal:'quarterfinals',quarterfinals:'quarterfinals',roundof16:'round-of-16',
  knockoutphaseplayoffs:'knockout-round-playoffs',leaguephase:'league-phase'};
const domesticAliases={
  'esp.1': { athbilbao:'athleticclub',athmadrid:'atleticomadrid',betis:'realbetis',celta:'celtavigo',
    espanol:'espanyol',lacoruna:'deportivo',deportivolacoruna:'deportivo',deportivodelacoruna:'deportivo',oviedo:'realoviedo',
    sociedad:'realsociedad',santander:'racingsantander',vallecano:'rayovallecano' },
  'ned.1': { ajax:'ajaxamsterdam',cambuur:'sccambuur',denhaag:'adodenhaag',feyenoord:'feyenoordrotterdam',forsittard:'fortunasittard',
    groningen:'fcgroningen',heracles:'heraclesalmelo',nijmegen:'necnijmegen',twente:'fctwente',utrecht:'fcutrecht',volendam:'fcvolendam',zwolle:'peczwolle' },
  'ger.1': { dortmund:'borussiadortmund',einfrankfurt:'eintrachtfrankfurt',fckoln:'fccologne',freiburg:'scfreiburg',hamburg:'hamburgsv',
    leverkusen:'bayerleverkusen',mgladbach:'borussiamonchengladbach',mainz05:'mainz',paderborn:'scpaderborn07',schalke04:'schalke04',stuttgart:'vfbstuttgart',
    unionberlin:'fcunionberlin',wolfsburg:'vflwolfsburg',stpauli:'fcstpauli',
    '1fcheidenheim1846':'heidenheim','1fcunionberlin':'fcunionberlin',tsghoffenheim:'hoffenheim',fcaugsburg:'augsburg',svelversberg:'elversberg' },
  'ita.1': { inter:'internazionale',milan:'acmilan',roma:'asroma',verona:'hellasverona' },
  'fra.1': { auxerre:'ajauxerre',parissg:'parissaintgermain',rennes:'staderennais',psg:'parissaintgermain',monaco:'asmonaco',lehavre:'lehavreac' }
};
const cupAliases={
  az:'azalkmaar',aek:'aekathens',aarhus:'agf',athletic:'athleticclub',
  betis:'realbetis',bodoglimt:'bodoglimt',brann:'skbrann',bratislava:'slovanbratislava',brighton:'brightonhovealbion',
  bruges:'clubbrugge',celtic:'celtic',celje:'nkcelje',celta:'celtavigo',copenhagen:'fccopenhagen',
  crvenazvezda:'redstarbelgrade',crvenazvezdabeograd:'redstarbelgrade',dinamokyiv:'dynamokyiv',
  egnatia:'egnatia',fcbraga:'braga',fcsalzburg:'rbsalzburg',ferencvaros:'ferencvaros',
  freiburg:'scfreiburg',genk:'racinggenk',gnkdinamo:'dinamozagreb',goaheadeagles:'goaheadeagles',
  hearts:'heartofmidlothian',hoffenheim:'tsghoffenheim',iberiatbilisi:'iberia1999',interescaldes:'interdescaldes',
  jagiellonia:'jagielloniabialystok',kups:'kupskuopio',lask:'lasklinz',leverkusen:'bayerleverkusen',
  lasklinz:'lasklinz',lincolnredimps:'lincolnredimps',lugano:'fclugano',milan:'acmilan',
  nec:'necnijmegen',nice:'nice',noah:'fcnoah',nottmforest:'nottinghamforest',ob:'odense',
  olomouc:'sigmaolomouc',omonia:'omonianicosia',pafos:'pafos',porto:'fcporto',
  rakow:'rakowczestochowa',rapidwien:'rapidvienna',rennes:'staderennais',riga:'rigafc',roma:'asroma',
  salzburg:'rbsalzburg',shakhtar:'shakhtardonetsk',shkendija:'shkendija',slavia:'slaviaprague',slovanbratislava:'slovanbratislava',
  spartapraha:'spartaprague',sportingbraga:'braga',sturm:'sksturmgraz',sturmgraz:'sksturmgraz',stuttgart:'vfbstuttgart',
  thun:'fcthun',twente:'fctwente',unionsg:'unionstgilloise',unionsaintgilloise:'unionstgilloise',
  viktoriaplzen:'viktoriaplzen',viking:'vikingfk',youngboys:'youngboys',zrinjski:'zrinjskimostar',
  bournemouth:'afcbournemouth',hapoelbeersheva:'hapoelbeer',lillestrm:'lillestrom',
  ajax:'ajaxamsterdam',gent:'kaagent',midtjylland:'fcmidtjylland',mjallby:'mjallbyaif',borac:'boracbanjaluka',monaco:'asmonaco',
  nordsjlland:'fcnordsjlland',drita:'dritagjilan',omonoia:'omonianicosia',kfshkendija:'shkendija',
  lausannesport:'lausannesports',legia:'legiawarsaw',legiawarszawa:'legiawarsaw',jagielloniabiaystok:'jagielloniabialystok',
  skrapid:'rapidvienna',hacken:'bkhacken',fckbenhavn:'copenhagen',utrecht:'fcutrecht',basel:'fcbasel',
  malmo:'malmoff',ludogorets:'ludogoretsrazgrad',feyenoord:'feyenoordrotterdam'
};

const resultExceptions = {
  'ned.1|NAC Breda|Heerenveen|2026-05-10': { providerStart:'2026-05-11T12:30:00Z',
    source:'https://www.nac.nl/nieuws/winst-in-twee-delen-voor-gedegradeerd-nac', reason:'Match resumed the following day at a different venue' },
  'fra.1|Marseille|Paris SG|2025-09-22': { providerStart:'2025-09-22T18:00:00Z',
    source:'https://ligue1.com/fr/articles/l1_article_3290-om-psg-reporte-l1-2526', reason:'Officially rescheduled kickoff differs from the reference archive' },
  'fra.1|Nantes|Toulouse|2026-05-17': { abandoned:true,
    source:'https://ligue1.com/fr/articles/l1_article_5189-discipline-toutes-les-decisions-l1-270526', reason:'Abandoned match, with the score at interruption recorded as final' }
};

const exceptionFor=(league,row)=>resultExceptions[[league,row.home,row.away,row.start?.slice(0,10)].join('|')];

function name(value,league){
  const key=slug(value.replace(/(^|\s)&(?=\s|$)/g,' '));
  if(!uefaSources[league])return domesticAliases[league]?.[key]??key;
  const alias=cupAliases[key]??key;
  return alias.replace(/^fc(?=copenhagen|noah|lugano|thun)/,'');
}

async function source(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(18000)});
  if(!response.ok)throw Error(url+' returned '+response.status);
  return {url,checkedAt:new Date().toISOString(),text:await response.text()};
}

const zone = new Intl.DateTimeFormat('en',{timeZone:'Europe/London',timeZoneName:'longOffset'});
function csvFixtures(text,code,cutoff){
  return parseCSV(text).filter(row=>row.Div===code&&/^\d+$/.test(row.FTHG)&&/^\d+$/.test(row.FTAG)).flatMap(row=>{
    const date=row.Date.split('/').reverse().join('-');
    const local=ms(date+'T'+row.Time+':00Z');
    if(!Number.isFinite(local))throw Error('Missing reference kickoff time for '+row.HomeTeam+' vs '+row.AwayTeam);
    const offset=zone.formatToParts(local).find(x=>x.type==='timeZoneName')?.value;
    const hours=Number(offset?.match(/GMT([+-]\d+):00/)?.[1]??0);
    return local-hours*HOURS+6*HOURS<=cutoff?[{home:row.HomeTeam,away:row.AwayTeam,score:[+row.FTHG,+row.FTAG],start:new Date(local-hours*HOURS).toISOString(),phase:'league'}]:[];
  });
}

function plain(value){return value.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').trim();}
function uefaFixtures(html,url,season){
  const body=html.slice(html.indexOf('</h1>')+5);
  const pattern=/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>|<a\b[^>]*href="([^"]+\/match\/\d+[^"\s]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let phase=season===2026?'league-phase':null;
  const rows=new Map();
  for(const match of body.matchAll(pattern)){
    if(match[1]){
      const stage=slug(plain(match[1])).replace(/results?$/,'').replace(/playoff$/,'playoffs');
      phase=uefaStages[stage]??phase;
      continue;
    }
    const label=plain(match[3]);
    const parts=label.match(/^(.+?)\s+(\d+)\s*[-–]\s*(\d+)(?:\s*aet)?\s+([^()]+?)(?:\s+\(.*\))?$/i);
    if(!phase||!parts)continue;
    const [,home,h,a,away]=parts;
    const row={home,away,score:[+h,+a],phase,url:new URL(match[2],url).href};
    // The 2025/26 roundup points this result at a different game on the same matchday.
    if(row.url.includes('/match/2046317--')&&home==='Crystal Palace'&&away==='AEK Larnaca'){
      row.url='https://www.uefa.com/uefaconferenceleague/match/2046320--crystal-palace-vs-aek-larnaca/';
    }
    rows.set(new URL(row.url).pathname.match(/\/match\/(\d+)/)?.[1]??row.url,row);
  }
  return [...rows.values()];
}

function reconcile(ref,espn,league){
  const visited=new Set();
  const matchPairs=[];
  const missing=[];
  const exceptions=[];
  for(const other of ref){
    const exception=exceptionFor(league,other);
    if(exception?.abandoned){exceptions.push({...other,...exception});continue;}
    const h=name(other.home,league),a=name(other.away,league);
    const candidates=espn.filter(row=>{
      if(visited.has(row.id)||row.phase!==other.phase||!row.score)return false;
      if(other.start&&Math.abs(ms(row.start)-ms(other.start))>2*HOURS&&ms(row.start)!==ms(exception?.providerStart))return false;
      const same=name(row.homeName,league)===h&&name(row.awayName,league)===a;
      const reversed=row.neutral&&name(row.homeName,league)===a&&name(row.awayName,league)===h;
      return (same&&row.score.every((goal,i)=>goal===other.score[i]))||(reversed&&row.score.every((goal,i)=>goal===other.score[1-i]));
    });
    if(candidates.length!==1){missing.push(other);continue;}
    const [matched]=candidates;
    visited.add(matched.id);
    matchPairs.push({ fixtureId:matched.id,reference:{home:other.home,away:other.away,start:other.start,url:other.url},
      ...(exception?{exception}:{} ) });
  }
  return { matched:matchPairs.length,matchPairs,missing,exceptions,providerOnly:espn.filter(row=>!visited.has(row.id)).map(({id,start,phase,homeName,awayName,score,source})=>
    ({id,start,phase,homeName,awayName,score,source})) };
}

const summaries={};
for(const [league,group] of Object.entries(report.competitions)){
  const spec=expansionCompetitions[league];
  summaries[league]={name:group.name,boardGaps:group.boards.filter(row=>row.error),seasons:{}};
  for(const season of [2025,2026]){
    const suffix=String(season).slice(-2)+String(season+1).slice(-2);
    const url=spec.csvCode?'https://www.football-data.co.uk/mmz4281/'+suffix+'/'+spec.csvCode+'.csv':uefaSources[league][season-2025];
    const snapshot=await source(url);
    const ref=spec.csvCode?csvFixtures(snapshot.text,spec.csvCode,ms(report.through)):uefaFixtures(snapshot.text,url,season);
    const records=group.matches.filter(row=>row.season===season);
    const matched=reconcile(ref,records,league);
    const phases=Object.fromEntries([...Map.groupBy(records,row=>row.phase)].map(([phase,rows])=>{
      const eligible=rows.filter(row=>row.openingGoals!==null);
      return [phase,{ listed:rows.length,reference:ref.filter(row=>row.phase===phase).length,verified:eligible.length,early:eligible.filter(row=>row.openingGoals.length).length,
        earlyGoals:eligible.reduce((n,row)=>n+row.openingGoals.length,0),clockGaps:rows.filter(row=>row.openingGoals===null).map(({id,homeName,awayName,gap,source})=>({id,homeName,awayName,gap,source})) }];
    }));
    summaries[league].seasons[season]={reference:ref.length,source:url,sourceCheckedAt:snapshot.checkedAt,listed:records.length,phases,...matched};
    console.log(league,season,'reference',ref.length,'matched',matched.matched,'provider',records.length,'clock verified',records.filter(row=>row.openingGoals!==null).length);
  }
}
const result={through:report.through,checkedAt:new Date().toISOString(),comparison:'Football-Data domestic results and UEFA proper competition results. Qualifying rounds are outside the UEFA reference articles.',competitions:summaries};
await writeFile(new URL('opening-expansion-coverage.json',out),JSON.stringify(result,null,2)+'\n');
