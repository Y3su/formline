import { writeFile } from 'node:fs/promises';
import { PROFILES } from '../dist/core/profiles.mjs';
import { iso, ms } from '../dist/core/math.mjs';
import { emptyBundle, validQuote } from '../dist/core/import.mjs';
import { mainMarket } from '../dist/core/markets.mjs';

const args = process.argv.slice(2);
const arg = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const apiKey = process.env.ODDS_API_KEY;
const api = 'https://api.the-odds-api.com/v4';
const docs = 'https://the-odds-api.com/liveapi/guides/v4/';
const defaultKeys = { NBA: 'basketball_nba', NFL: 'americanfootball_nfl', EPL: 'soccer_epl', WC: 'soccer_fifa_world_cup' };
if (!apiKey) throw new Error('Set ODDS_API_KEY in this shell. An API key is needed only for this optional importer.');

async function request(path, parameters) {
  const url = new URL(api + path);
  url.search = new URLSearchParams({ ...parameters, apiKey });
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => {
    throw new Error('Could not reach The Odds API.');
  });
  if (!response.ok) {
    throw new Error('The Odds API returned HTTP ' + response.status + '. Check the sport key, your plan, or your remaining credits.');
  }
  const left = response.headers.get('x-requests-remaining');
  if (left !== null) console.log('Odds API credits remaining: ' + left);
  return response.json();
}

if (args.includes('--list')) {
  const rows = await request('/sports', {});
  console.table(rows.filter(row => /^(basketball|americanfootball|tennis|soccer)_/.test(row.key))
    .map(row => ({ key: row.key, title: row.title })));
  process.exit(0);
}

const league = arg('--league');
const profile = Object.hasOwn(PROFILES, league) ? PROFILES[league] : null;
const key = arg('--key') ?? defaultKeys[league];
if (!profile || !key) throw new Error('Specify --league NBA, NFL, EPL, WC, ATP or WTA. Tennis also requires --key from --list.');
if (profile.sport === 'tennis' && (!['Hard','Grass','Clay','Carpet'].includes(arg('--surface')) || !['3','5'].includes(arg('--best-of')))) {
  throw new Error('Add --surface Hard|Clay|Grass|Carpet and --best-of 3|5 for the tournament.');
}
const id = arg('--event');
const attach = arg('--attach');
const history = arg('--as-of');
const markets = arg('--markets') ?? 'h2h';
if (attach && !id) throw new Error('Use --attach with a single provider --event ID.');
const needsEvent = markets.split(',').some(key => !['h2h','spreads','totals'].includes(key));
if (!id && needsEvent) throw new Error('Additional markets use --event and are available only from some books and events.');
const path = (history ? '/historical' : '') + '/sports/' + encodeURIComponent(key) +
  (id ? '/events/' + encodeURIComponent(id) : '') + '/odds';
const payload = await request(path, {
  bookmakers: arg('--books') ?? 'onexbet', markets, oddsFormat: 'decimal', dateFormat: 'iso',
  ...(history ? { date: history } : {})
});
const body = history ? payload.data : payload;
const rows = Array.isArray(body) ? body : [body];
const statKeys = {
  player_points: 'points', player_rebounds: 'rebounds', player_assists: 'assists',
  player_pass_yds: 'passing', player_rush_yds: 'rushing', player_reception_yds: 'receiving'
};
const catalog = emptyBundle();
let skipped = 0;
for (const row of rows) {
  const start = iso(row.commence_time);
  if (!history && ms(start) <= Date.now()) continue;
  const event = {
    id: attach ?? 'odds-' + row.id, league, sport: profile.sport, start,
    home: { name: row.home_team }, away: { name: row.away_team }, source: { name: 'The Odds API', url: docs },
    ...(profile.sport === 'tennis' ? { surface: arg('--surface'), bestOf: Number(arg('--best-of')), neutral: true,
      decidingBreaker: Number(arg('--deciding-tiebreak') ?? '7') } : {})
  };
  const regular = mainMarket(event).rule;
  for (const book of row.bookmakers ?? []) {
    for (const entry of book.markets) {
      const stat = statKeys[entry.key];
      const market = stat ? 'prop' : ({ h2h: 'h2h', h2h_3_way: 'h2h', spreads: 'spread', totals: 'total', btts: 'btts' })[entry.key];
      if (!market) continue;
      if ((market === 'prop' && !args.includes('--player-action')) ||
          (profile.sport === 'tennis' && !arg(market === 'h2h' ? '--tennis-winner-rule' : '--tennis-total-rule'))) {
        skipped++;
        continue;
      }
      const rule = market === 'prop' ? 'player_action' : profile.sport === 'tennis' ?
        arg(market === 'h2h' ? '--tennis-winner-rule' : '--tennis-total-rule') :
        profile.sport === 'nfl' && entry.key === 'h2h_3_way' ? 'incl_ot_3way' : regular;
      const groups = new Map();
      for (const item of entry.outcomes) {
        const side = item.name === row.home_team ? 'home' : item.name === row.away_team ? 'away' : item.name.toLowerCase();
        const line = market === 'spread' && side === 'away' ? -item.point : item.point;
        const group = String(line ?? '') + '|' + (stat ? item.description : '');
        if (!groups.has(group)) groups.set(group, { line, player: stat ? item.description : undefined, prices: {} });
        groups.get(group).prices[side] = item.price;
      }
      for (const group of groups.values()) {
        try {
          const quote = validQuote({
            ...group, eventId: event.id, bookmaker: book.key==='onexbet' ? '1xBet EU' : book.title, at: history ? payload.timestamp : entry.last_update ?? book.last_update,
            lastBookUpdate: entry.last_update ?? book.last_update,
            market, rule, stat, timeKind: history ? 'archive' : 'feed', source: { name: 'The Odds API · ' + book.title, url: docs }
          }, event);
          catalog.odds.push(quote);
        } catch { skipped++; }
      }
    }
  }
  if (!attach && !args.includes('--odds-only')) {
    const evidence = catalog.odds.filter(quote => quote.eventId === event.id).map(quote => ms(quote.at));
    event.knownAt = iso(Math.min(Date.now(), ms(start) - 1, ...evidence));
    catalog.events.push(event);
  }
}
const destination = arg('--out') ?? 'formline-odds.json';
await writeFile(destination, JSON.stringify(catalog, null, 2) + '\n');
console.log('Wrote ' + catalog.events.length + ' events and ' + catalog.odds.length + ' complete snapshots to ' + destination +
  '. Skipped ' + skipped + ' incomplete, ineligible or unspecified markets.');
