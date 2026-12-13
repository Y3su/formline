import { createWriteStream } from 'node:fs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { backtest } from '../dist/core/backtest.mjs';
import { addBundle, bundleFromCSV, combine, emptyBundle } from '../dist/core/import.mjs';
import { ms, slug } from '../dist/core/math.mjs';

const argv = process.argv.slice(2);
const at = flag => argv.indexOf(flag) >= 0 ? argv[argv.indexOf(flag) + 1] : null;
const dist = new URL('../dist/data/', import.meta.url);
const output = new URL('../output/', import.meta.url);
const base = JSON.parse(await readFile(new URL('replay.json', dist), 'utf8'));
const file = at('--import');
const minutesBefore=at('--minutes')===null?60:Number(at('--minutes'));
if(!Number.isInteger(minutesBefore)||minutesBefore<1||minutesBefore>1440)throw Error('Use --minutes with an integer from 1 through 1440.');
let bundle = base;
if (file) {
  const content = await readFile(file, 'utf8');
  const imported = file.toLowerCase().endsWith('.csv') ? bundleFromCSV(content) : JSON.parse(content);
  bundle = combine(base, addBundle(base, emptyBundle(), imported.catalog ?? imported));
}
if (at('--from')) {
  const [league, day] = at('--from').split('=');
  if (!league || !/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) throw new Error('Use --from LEAGUE=YYYY-MM-DD.');
  bundle.evaluation = { ...bundle.evaluation, [league]: day };
}
if (at('--observations')) {
  const { observations }=JSON.parse(await readFile(at('--observations'),'utf8'));
  if(!Array.isArray(observations))throw Error('Supply a shared pregame observation export.');
  const updates=new Map();
  for(const snapshot of observations){
    const source=snapshot.event;
    const event=bundle.events.find(e=>e.result && e.league===source.league && ms(e.start)===ms(source.start) &&
      (e.providerId===source.providerId || [e.id,'espn-'+e.id].includes(source.id)) &&
      ['home','away'].every(side=>slug(e[side].name)===slug(source[side].name)));
    if(!event)continue;
    for(const row of snapshot.updates??[]){
      const observedAt=row.observedAt??snapshot.checkedAt;
      if(!(ms(observedAt)<ms(event.start)))continue;
      const id=event.id+'|'+row.id+'|'+observedAt;
      if(!updates.has(id))updates.set(id,{...row,id,eventId:event.id,observedAt});
    }
  }
  if(!updates.size)throw Error('Import the matching completed event before using its pregame observations.');
  bundle={...bundle,updates:[...bundle.updates,...updates.values()]};
}
await mkdir(output, { recursive: true });
const predictions = createWriteStream(new URL('predictions.jsonl', output));
const report = backtest(bundle, prediction => predictions.write(JSON.stringify(prediction) + '\n'),{minutesBefore});
predictions.end();
await once(predictions, 'finish');
const reportJSON = JSON.stringify(report, null, 2) + '\n';
await writeFile(new URL('backtest.json', output), reportJSON);
if (argv.includes('--publish-report')) await writeFile(new URL(minutesBefore===60?'backtest.json':'backtest-'+minutesBefore+'.json', dist), reportJSON);
console.table(report.leagues.map(league => {
  const metric = league.markets.find(market => market.key === 'winner');
  return { league: league.label, events: league.n, baseline: metric.baseline.brier, form: metric.form.brier,
    withoutPlayerNews: metric.withoutNews.brier, enhanced: metric.full.brier, pregameNews: league.withNews };
}));
console.log('Model/book comparisons at matching times: ' + report.matched);
console.log('Report: output/backtest.json · saved forecasts: output/predictions.jsonl');
