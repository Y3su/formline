import { readFile } from 'node:fs/promises';
import { createEngine, revisionTimes } from '../dist/core/engine.mjs';
import { actualOutcome, compare, marketTitle } from '../dist/core/markets.mjs';
import { ph, pct } from '../dist/views.mjs';

const path = new URL('../dist/data/replay.json', import.meta.url);
const bundle = JSON.parse(await readFile(path, 'utf8'));
const engine = createEngine(bundle);
for (const id of bundle.featured) {
  const event = bundle.events.find(row => row.id === id);
  const updates = engine.changes.get(id) ?? [];
  const quotes = bundle.odds.filter(row => row.eventId === id);
  const times = revisionTimes(event, updates, Date.now(), quotes);
  console.log('\n' + engine.profiles[event.league].label + ' · ' + event.home.name + ' vs ' + event.away.name + ' · ' + ph(event.start) + ' PHT');
  console.log('Imported ' + event.source.name + ' · ' + event.source.url);
  for (const row of times) {
    const prediction = engine.forecast(event, row.at);
    console.log(row.label + ' · ' + ph(row.at) + ' PHT · ' + Object.entries(prediction.probability)
      .map(([outcome, value]) => outcome + ' ' + pct(value, 1)).join(' / ') +
      ' · ' + prediction.expected.home.toFixed(1) + '–' + prediction.expected.away.toFixed(1));
  }
  console.log('Actual ' + event.result.home + '–' + event.result.away +
    (event.result.penalties ? ' (90 min) · penalties ' + event.result.penalties.join('–') : '') +
    ' · ' + event.result.source.name);
  for (const quote of quotes) {
    const match = compare(event, engine.forecast(event, quote.at), quote);
    console.log(quote.bookmaker + ' · ' + marketTitle(event, quote) + ' · ' + ph(quote.at) + ' PHT · ' +
      match.rows.map(row => row.name + ' ' + pct(row.model?.conditional, 1) + ' model / ' + pct(row.noVig, 1) + ' book').join(', ') +
      ' · settled ' + actualOutcome(event, quote));
  }
}
