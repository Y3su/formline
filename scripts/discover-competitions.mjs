import {readFile,rename,writeFile} from 'node:fs/promises';
import {discoverSport,sportSources} from '../dist/catalog/discovery.mjs';

const output=new URL('../dist/data/competitions.json',import.meta.url);
let catalog={version:1,source:'1xBet Philippines public pre-match board',sourceUrl:'https://1xbet-ph-mobi.com/en/line',
  timeZone:'Asia/Manila',sports:{},competitions:[],candidates:[]};
try{catalog=JSON.parse(await readFile(output,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}

const candidates=[
  ['PBA','basketball',/\bPBA\b/i],['MPBL','basketball',/\bMPBL\b/i],
  ['WNBA','basketball',/\bWNBA\b/i],['EuroLeague','basketball',/^Euroleague$/i],
  ['US college basketball','basketball',/NCAA/i],['ATP Challenger','tennis',/^Challenger\./i],
  ['WTA 125','tennis',/^WTA\. Colina$/i,'https://www.wtatennis.com/tournaments/2076/colina-125'],
  ['ITF singles (board label: World Tennis)','tennis',/^(?:World Tennis|ITF)\./i],
  ['US college football','nfl',/^NCAA$/i],['Domestic soccer cups','soccer',/Cup|Copa|Coupe|Coppa/i],
  ['Domestic soccer divisions','soccer',/Division|League One|League Two|Segunda|Ligue 2/i]
];
function updateCandidates(){
  catalog.candidates=candidates.map(([name,sport,regex,reference])=>{
    const info=catalog.sports[sport]??{},rows=catalog.competitions.filter(c=>c.sport===sport&&c.listed&&regex.test(c.name));
    return {name,sport,sourceUrl:info.indexUrl,checkedAt:info.lastSuccessAt??null,reference,
      status:rows.some(c=>c.fixtures.length)?'fixtures':rows.length?'listed':'unverified',
      competitionIds:rows.map(c=>c.id)};
  });
}
const requested=process.argv.slice(2),sports=requested.length?requested:['basketball','nfl','tennis','soccer'];
if(sports.some(s=>!Object.hasOwn(sportSources,s)))throw Error('Expected basketball, nfl, tennis, or soccer');
for(const sport of sports){
  const {competitions,...report}=await discoverSport(sport,{previous:catalog.competitions,maxPages:Infinity,concurrency:5});
  report.lastSuccessAt=report.ok?report.checkedAt:catalog.sports[sport]?.lastSuccessAt??null;
  catalog.sports[sport]=report;
  catalog.competitions=[...catalog.competitions.filter(c=>c.sport!==sport),...competitions];
  catalog.checkedAt=new Date().toISOString();
  updateCandidates();
  const temp=new URL('./competitions.'+process.pid+'.tmp',output);
  await writeFile(temp,JSON.stringify(catalog)+'\n');await rename(temp,output);
  const count=competitions.reduce((sum,c)=>sum+c.fixtures.length,0);
  console.log(sport,report.successful+'/'+report.listedCount,'competition checks complete,',count,'future fixtures.',report.error??'');
  if(report.coverage!=='complete')process.exitCode=1;
}
