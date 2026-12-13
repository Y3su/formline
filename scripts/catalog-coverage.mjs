import {readFile,writeFile} from 'node:fs/promises';
import seed from '../dist/data/competitions.json' with {type:'json'};
import models from '../dist/data/competition-models.json' with {type:'json'};
import domestic from '../dist/data/ph-domestic.json' with {type:'json'};
import {activeFixtures,coreLeague,joinCore,mergePriceEvidence} from '../dist/catalog/library.mjs';
import {enrichCompetition,competitionProfiles} from '../dist/catalog/models.mjs';
import {encodeCSV} from '../dist/core/csv.mjs';
import {quoteState} from '../dist/live/panel.mjs';

const byLeague=new Map(),now=Date.now(),capturedAt=new Date(now).toISOString();
const evidence=await readFile(new URL('../dist/data/competition-prices.json',import.meta.url),'utf8').then(JSON.parse).catch(()=>null);
for(const league of ['NBA','NFL','EPL','ATP','WTA']){
  const url=new URL('../dist/data/upcoming/'+league+'.json',import.meta.url);
  byLeague.set(league,JSON.parse(await readFile(url,'utf8')));
}
const rows=seed.competitions.map(c=>{
  const extra=domestic.competitions.find(d=>d.id===c.id);
  const pba=c.id==='ph-basketball-119253'?domestic.checks.find(r=>r.league==='PBA'):null;
  const fixtures=activeFixtures({...c,fixtures:[...c.fixtures,...(extra?.fixtures??[])]},now);
  const model=joinCore(mergePriceEvidence(enrichCompetition({...c,fixtures},models),evidence),byLeague,new Map());
  const fixtureSources=[...new Set(model.fixtures.map(f=>f.sourceName?extra?.scheduleUrl:c.url))].filter(Boolean);
  const profiles=competitionProfiles.filter(p=>c.url.endsWith('/'+p.path)).map(p=>models.profiles[p.id]).filter(Boolean);
  const forecasts=model.fixtures.filter(f=>f.legacy||f.projection);
  return {sport:c.sport,country_or_tour:c.tour??c.country,competition:c.name,status:c.status,
    fixtures:model.fixtures.length,forecasts:forecasts.length,
    fresh_ph_prices:model.fixtures.filter(f=>f.quotes.some(q=>quoteState(q,now)==='Observed')).length,
    tested:profiles.map(p=>p.id+' '+p.tested).join(' | '),
    fixture_sources:fixtureSources.join(' | ')||pba?.source||c.url,board_source:c.url,board_last_success:c.checkedAt,
    fixture_last_success:extra?.checkedAt??pba?.checkedAt??c.checkedAt,
    price_last_check:evidence?.[coreLeague(c)]?.checkedAt,
    model_last_success:profiles.map(p=>p.id+' '+p.checkedAt).join(' | '),
    model_sources:[...new Set(forecasts.flatMap(f=>f.projection?.sources.slice(0,2).map(s=>s.url)??[]))].slice(0,4).join(' | ')||
      (forecasts.length&&coreLeague(c)?'ESPN '+coreLeague(c)+' match feed':''),
    access_gap:(!forecasts.length&&model.fixtures.length?'verified results or participant join needed; ':'')+
      'Public board and available results need no key; complete regional prices require verified market data',
    captured_at:capturedAt};
});
for(const c of seed.candidates.filter(c=>!c.competitionIds.length))rows.push({
  sport:c.sport,competition:c.name,status:'Not listed at check',fixtures:0,forecasts:0,fresh_ph_prices:0,
  board_source:c.sourceUrl,board_last_success:c.checkedAt,access_gap:'Await a new fixture listing',captured_at:capturedAt});
await writeFile(new URL('../dist/data/competition-coverage.csv',import.meta.url),encodeCSV(Object.keys(rows[0]),rows));
console.log(rows.length+' coverage rows');

