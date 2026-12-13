import {writeFile} from 'node:fs/promises';
import {lowerSpecs} from '../dist/core/divisions.mjs';
import {resultFeeds} from '../dist/catalog/lower-results.mjs';
import minutes from '../dist/data/minute-validation.json' with {type:'json'};
import {scheduleURL} from '../dist/catalog/fotmob.mjs';
import {regions,regionURL} from '../dist/catalog/regional-results.mjs';
import models from '../dist/data/competition-models.json' with {type:'json'};
import validation from '../dist/data/early-validation.json' with {type:'json'};
import {ph,number} from '../dist/views.mjs';

const rows=[],year=Number(models.checkedAt.slice(0,4))-Number(Number(models.checkedAt.slice(5,7))<7);
const countries={eng:'England',ger:'Germany',esp:'Spain',ita:'Italy',fra:'France',ned:'Netherlands',por:'Portugal'};
const groups=Object.entries({...lowerSpecs,...resultFeeds}).sort(([a],[b])=>a.localeCompare(b));
let total=0;
for(const [id,s] of groups){
  const profile=models.profiles[id],m=minutes.leagues[id],test=validation.leagues[id]??{...m,...m.reported};
  const league=s.catalog?'ph-soccer-'+s.catalog:'feed-soccer-'+id;
  const fm=s.provider==='ScoresTV';
  const url=fm?scheduleURL(id):regions[id]?regionURL(id,year):profile.fixtures[0]?.source??(s.espnId?
    'https://www.espn.com/soccer/scoreboard/_/league/'+id:id==='ger.3'?'https://api.openligadb.de/getmatchdata/bl3/'+year:
    'https://egolo.pt/jogos/'+year+'-'+String(year+1).slice(-2)+'/'+(id==='por.2'?'liga-portugal-2':'liga-3')+'/');
  const forecasts=profile.fixtures.filter(f=>f.projection).length;
  total+=forecasts;
  rows.push('| '+countries[id.slice(0,3)]+' | ['+s.name+'](https://formline-match-lab.yukiiithegreat.chatgpt.site/?competition='+league+'#forecasts) | ['+
    (fm?'FotMob':s.provider??'ESPN')+']('+url+') | '+ph(profile.checkedAt)+' | '+forecasts+' / '+profile.fixtures.length+' | '+profile.tested+
    ' | '+(m?'min ':'sec ')+(test?test.verified+' / '+test.total+' | '+test.team.n+' | '+number(test.average.brier,5)+' | '+number(test.team.brier,5):'Unavailable | — | — | —')+' |');
}
const summary=['# Formline lower divisions','',
  'This snapshot contains '+total+' winner and score forecasts in the eight Philippine calendar dates starting '+ph(models.checkedAt)+
  '. Fixture totals can change as matches start. The live schedules refresh independently. A source link verifies the schedule feed only. Philippine listings and prices need separate verification.',
  '','| Country | Forecasts | Source | Checked PHT | Forecasts / scheduled | Result tests | Timed / archived | Paired tests | Average Brier | Matchup Brier |',
  '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',...rows,'',
  'The 14 divisions have 18 entries because Spain, Italy and Portugal have separate groups. Portugal’s Liga 3 coverage is limited to the [2026/27 first phase](https://progressodeparedes.com.pt/ja-e-conhecido-o-calendario-da-primeira-fase-da-liga-3-placard-2026-27/). The listed feeds are public and need no API key. Page structure, seasonal group membership and provider restrictions can change. FotMob supplies the Italian, French and Dutch third divisions with ScoresTV as a backup.',
  '',
  'Seven divisions use elapsed seconds. Seven more use reported minutes 1–5 from FotMob. Minute estimates include a separate sensitivity check excluding 5′. The table shows reported-minute tests for those leagues. No team adjustment passed release. A zero in scheduled fixtures means no upcoming game was found during that check. Rebuild using node scripts/collect-minutes.mjs, node scripts/validate-minutes.mjs and node scripts/division-coverage.mjs.',''];
await writeFile('DIVISIONS.md',summary.join('\n'));
console.log(total,'forecasts across',groups.length,'routes');
