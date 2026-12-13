import { createEngine, evaluationCutoff, MODEL_VERSION, revisionTimes } from './engine.mjs';
import { compare, actualOutcome, mainMarket, marketModel } from './markets.mjs';
import { avg, iso, ms, pairOutcome, round, sum } from './math.mjs';
import { quoteKey } from './import.mjs';

const variants = ['baseline', 'form', 'withoutNews', 'full'];
const minSample = 30;
const binaryMarkets = {
  basketball: [{ key: 'spread', title: 'Home −4.5 spread', market: 'spread', rule: 'incl_ot', line: -4.5 },
    { key: 'total', title: 'Total points · 225.5', market: 'total', rule: 'incl_ot', line: 225.5 }],
  nfl: [{ key: 'spread', title: 'Home −3.5 spread', market: 'spread', rule: 'incl_ot', line: -3.5 },
    { key: 'total', title: 'Total points · 44.5', market: 'total', rule: 'incl_ot', line: 44.5 }],
  tennis: [{ key: 'total', title: 'Total games · format-specific line', market: 'total', rule: 'tennis_completed',
    line: event => event.bestOf === 5 ? 36.5 : 21.5 }],
  soccer: [{ key: 'total', title: 'Total goals · 2.5', market: 'total', rule: '90_min', line: 2.5 },
    { key: 'btts', title: 'Both teams to score', market: 'btts', rule: '90_min' },
    { key: 'qualify', title: 'To qualify', market: 'qualify', rule: 'qualify' }]
};

const brier = (probability, actual) => sum(Object.entries(probability).map(([name, p]) => (p - Number(name === actual)) ** 2));
const getTop = probability => Object.entries(probability).sort((a, b) => b[1] - a[1])[0];
const metrics = () => ({ n: 0, correct: 0, brierSum: 0, bins: new Map() });

function record(bucket, probability, actual) {
  const [pick, chance] = getTop(probability);
  const won = Number(pick === actual);
  const bin = Math.min(9, Math.floor(chance * 10));
  if (!bucket.bins.has(bin)) bucket.bins.set(bin, { n: 0, p: 0, won: 0 });
  const entry = bucket.bins.get(bin);
  entry.n++;
  entry.p += chance;
  entry.won += won;
  bucket.n++;
  bucket.correct += won;
  bucket.brierSum += brier(probability, actual);
}

function summarize(metric) {
  return {
    n: metric.n, brier: round(metric.brierSum / metric.n, 5), accuracy: round(metric.correct / metric.n, 5),
    small: metric.n < minSample,
    bins: [...metric.bins].sort((a, b) => a[0] - b[0]).map(([bucket, entry]) => ({
      from: bucket / 10, to: (bucket + 1) / 10, n: entry.n,
      forecast: round(entry.p / entry.n, 4), observed: round(entry.won / entry.n, 4), small: entry.n < minSample
    }))
  };
}

function bucket(map, key, defaults) {
  if (!map.has(key)) map.set(key, defaults());
  return map.get(key);
}

function categorical(group, key, label, predictions, outcome) {
  if (!predictions.full || !Object.hasOwn(predictions.full, outcome)) return;
  const row = bucket(group.markets, key, () => ({ key, label, byVariant: Object.fromEntries(variants.map(name => [name, metrics()])) }));
  for (const name of variants) record(row.byVariant[name], predictions[name], outcome);
}

function errors(group, key, label, eventId, values, actual) {
  if (!Number.isFinite(actual) || variants.some(name => !Number.isFinite(values[name]))) return;
  const row = bucket(group.errors, key, () => ({ key, label, n: 0, events: new Set(), total: Object.fromEntries(variants.map(name => [name, 0])) }));
  row.n++;
  row.events.add(eventId);
  for (const name of variants) row.total[name] += Math.abs(values[name] - actual);
}

const transform = (predictions, get) => Object.fromEntries(variants.map(name => [name, get(predictions[name])]));
const prices = model => Object.fromEntries(model?.prices.map(entry => [entry.name, entry.conditional]) ?? []);
const marketGroup = () => ({ n: 0, markets: new Map(), errors: new Map(), withNews: 0, history: 0, matched: new Map(),
  news: null, latestNews: null });

export function backtest(bundle, save = null, {minutesBefore=60}={}) {
  const engine = createEngine(bundle);
  const groups = new Map();
  const testEvents = new Map();
  const dateOrder = [...bundle.events].sort((a, b) => ms(a.start) - ms(b.start) || a.id.localeCompare(b.id));
  for (const event of dateOrder) {
    const threshold = bundle.evaluation?.[event.league];
    if (!event.result || event.result.void || !threshold || ms(event.start) < ms(threshold) ||
      event.startPrecision === 'tournament') continue;
    const at = evaluationCutoff(event,minutesBefore/60);
    if (ms(at)!==ms(event.start)-minutesBefore*60000) continue;
    const group = bucket(groups, event.league, marketGroup);
    const forecasts = Object.fromEntries(variants.map(name => [name, engine.forecast(event, at, name)]));
    const ctx = engine.context(event, at);
    group.n++;
    if (ctx.home.recent.length && ctx.away.recent.length) group.history++;
    const withNews=ctx.updates.some(u=>u.type==='availability' || (u.type==='lineup' && u.confirmed));
    if (withNews) group.withNews++;
    const actual = pairOutcome(event.result.home, event.result.away);
    categorical(group, 'winner', event.sport === 'soccer' ? '90-minute result' : 'Match winner',
      transform(forecasts, forecast => forecast.probability), actual);
    if (withNews) {
      group.news ??= marketGroup();
      categorical(group.news, 'winner', 'Match winner · archived news available',
        transform(forecasts, forecast => forecast.probability), actual);
    }
    const lastUpdate = engine.changes.get(event.id)?.at(-1);
    const lastKnown = lastUpdate && Math.max(ms(lastUpdate.at),ms(lastUpdate.observedAt)||0);
    if (lastKnown && lastKnown < ms(event.start) && (!event.knownAt || lastKnown >= ms(event.knownAt))) {
      group.latestNews ??= marketGroup();
      categorical(group.latestNews, 'winner', 'Winner at latest sourced update',
        Object.fromEntries(variants.map(name => [name, engine.forecast(event, iso(lastKnown),name).probability])), actual);
    }
    for (const spec of binaryMarkets[event.sport]) {
      if (spec.market === 'qualify' && !event.knockout) continue;
      const market = { ...spec, line: typeof spec.line === 'function' ? spec.line(event) : spec.line };
      categorical(group, spec.key, spec.title, transform(forecasts, forecast => prices(marketModel(event, forecast, market))),
        actualOutcome(event, market));
    }
    for (const side of ['home', 'away']) {
      const unit = event.sport === 'soccer' ? 'goals' : event.sport === 'tennis' ? 'sets' : 'points';
      errors(group, 'score', 'Score per side · ' + unit, event.id,
        transform(forecasts, forecast => forecast.expected[side]), event.result[side]);
    }
    const realizedTotal = event.sport === 'tennis' ? event.result.totalGames : event.result.home + event.result.away;
    errors(group, 'total', event.sport === 'tennis' ? 'Total games' : event.sport === 'soccer' ? 'Total goals' : 'Total points',
      event.id, transform(forecasts, forecast => forecast.total), realizedTotal);
    if (['basketball', 'nfl'].includes(event.sport)) {
      errors(group, 'spread', 'Point margin', event.id, transform(forecasts, forecast => forecast.margin), event.result.home - event.result.away);
    }
    for (const side of ['home', 'away']) {
      const available = event.result.teams?.[side]?.players ?? [];
      const candidates = forecasts.baseline.players[side]?.slice(0, event.sport === 'nfl' ? 9 : 7) ?? [];
      for (const player of candidates) {
        const truth = available.find(row => row.id === player.id && row.played !== false);
        if (!truth) continue;
        for (const stat of Object.keys(player.stats)) {
          errors(group, stat, stat, event.id, transform(forecasts, forecast => {
            const projected = forecast.players[side]?.find(row => row.id === player.id);
            return projected?.action > 0 ? projected.stats[stat]?.activeMean : undefined;
          }), truth[stat]);
        }
      }
    }
    testEvents.set(event.id, { event, group });
    if (save) {
      const detail = { ...event.result };
      save({ eventId: event.id, league: event.league, at, kind: 'evaluation', forecasts, result: detail });
      const changes = engine.changes.get(event.id) ?? [];
      const timeline = revisionTimes(event, changes, ms(event.start));
      if (changes.length) for (const time of timeline) {
        save({ eventId: event.id, league: event.league, kind: time.label, at: time.at,
          forecast: engine.forecast(event, time.at), result: detail });
      }
    }
  }

  // Use the last complete quote per event/book/market/line. Each model uses the identical cutoff.
  const qualifiedQuotes = new Map();
  const allQuotes = [...bundle.odds].sort((a, b) => ms(a.at) - ms(b.at));
  for (const quote of allQuotes) {
    const event = testEvents.get(quote.eventId)?.event;
    if (event && ms(quote.at) < ms(event.start) && (!event.knownAt || ms(quote.at) >= ms(event.knownAt))) {
      qualifiedQuotes.set(quoteKey(quote, true), quote);
    }
  }
  for (const quote of qualifiedQuotes.values()) {
    const { event, group } = testEvents.get(quote.eventId);
    const actual = actualOutcome(event, quote);
    if (['push', 'void', 'pending'].includes(actual)) continue;
    const forecast = engine.forecast(event, quote.at);
    const compared = compare(event, forecast, quote);
    if (!compared.model || compared.rows.some(row => row.model?.conditional === null)) continue;
    const id = [quote.bookmaker, quote.market, quote.rule, quote.stat ?? ''].join('|');
    const row = bucket(group.matched, id, () => ({ bookmaker: quote.bookmaker, market: quote.market, rule: quote.rule,
      stat: quote.stat, events: new Set(), model: metrics(), book: metrics() }));
    row.events.add(event.id);
    record(row.model, prices(compared.model), actual);
    record(row.book, Object.fromEntries(compared.rows.map(entry => [entry.name, entry.noVig])), actual);
    save?.({ eventId: event.id, league: event.league, kind: 'book comparison', at: quote.at, forecast, quote, actual });
  }
  const leagueData = [...groups].map(([id, group]) => {
    const { sport, label } = engine.profiles[id];
    const markets = [...group.markets.values()].map(row => ({
      key: row.key, label: row.label, ...Object.fromEntries(variants.map(name => [name, summarize(row.byVariant[name])]))
    }));
    const averages = [...group.errors.values()].map(row => ({
      key: row.key, label: row.label, n: row.n, events: row.events.size, small: row.events.size < minSample,
      ...Object.fromEntries(variants.map(name => [name, round(row.total[name] / row.n, 4)]))
    }));
    const hasNews = group.news?.markets.get('winner')?.byVariant;
    const latestNews = group.latestNews?.markets.get('winner')?.byVariant;
    return {
      id, sport, label, n: group.n, from: bundle.evaluation[id], history: group.history, withNews: group.withNews,
      markets, errors: averages, news: hasNews && Object.fromEntries(variants.map(name => [name, summarize(hasNews[name])])),
      latestNews: latestNews && Object.fromEntries(variants.map(name => [name, summarize(latestNews[name])])),
      matched: [...group.matched.values()].map(row => ({
        bookmaker: row.bookmaker, market: row.market, stat: row.stat, rule: row.rule, events: row.events.size,
        model: summarize(row.model), book: summarize(row.book)
      }))
    };
  });
  return { modelVersion: MODEL_VERSION, predictHoursBefore: minutesBefore/60, minutesBefore, minSample, leagues: leagueData,
    events: testEvents.size, matched: sum(leagueData.flatMap(league => league.matched).map(row => row.model.n)) };
}
