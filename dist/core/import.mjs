import { parseCSV } from './csv.mjs';
import { isNumber, iso, ms, slug } from './math.mjs';
import { outcomes } from './markets.mjs';
import { PROFILES, STATUS } from './profiles.mjs';
import { leagueProfiles } from './engine.mjs';

export const emptyBundle = () => ({ version: 1, events: [], updates: [], odds: [], leagues: [], results: [] });
const list = (value, name) => {
  if (!Array.isArray(value)) throw new Error(name + ' must be an array.');
  return value;
};
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const required = (name, value) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(name + ' is required.');
  return value.trim();
};
const timed = (name, value) => {
  required(name, value);
  if (!/T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
      !Number.isFinite(ms(value))) throw new Error(name + ' needs an ISO timestamp with an offset, e.g. 2026-12-01T19:30:00+08:00.');
  return iso(value);
};

export function validSource(source) {
  if (!plain(source)) throw new Error('A source name is required.');
  const name = required('Source name', source.name);
  if (!source.url) return { name };
  const url = new URL(source.url);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Source link must be a public HTTP(S) address.');
  return { name, url: url.href };
}

const validScore = (row, event) => {
  if (!plain(row) || !Number.isInteger(row.home) || row.home < 0 || !Number.isInteger(row.away) || row.away < 0) {
    throw new Error('Result scores must be nonnegative integers.');
  }
  const availableAt = timed('Result availability', row.availableAt);
  if (ms(availableAt) <= ms(event.start)) throw new Error('Result must become available after the match starts.');
  if (event.sport === 'basketball' && row.home === row.away && !row.void) throw new Error('A completed basketball game cannot end in a tie.');
  if (event.sport === 'tennis' && !row.void) {
    if (Math.max(row.home, row.away) !== ((event.bestOf ?? 3) + 1) / 2 || row.home === row.away ||
        !Number.isInteger(row.totalGames) || row.totalGames < 12) throw new Error('Tennis needs a valid set score and the total games.');
  }
  if (row.qualified && (!event.knockout || !['home', 'away'].includes(row.qualified))) throw new Error('Invalid qualifying side.');
  if (row.officialWinner && !['home', 'away'].includes(row.officialWinner)) throw new Error('Invalid official winner.');
  if (row.teams) {
    for (const side of ['home', 'away']) {
      const team = row.teams[side];
      if (!team) continue;
      if (!plain(team)) throw new Error('Team statistics must be an object.');
      if (team.players) {
        for (const player of list(team.players, 'Team players')) {
          required('Player name', player?.name);
          required('Player ID', player.id);
          for (const field of ['minutes','points','rebounds','assists','passing','rushing','receiving','attempts','carries','targets']) {
            if (player[field] != null && !isNumber(player[field])) throw new Error('Non-numeric player stat ' + field + '.');
          }
        }
      }
    }
  }
  return { ...row, availableAt, source: validSource(row.source) };
};

function validEvent(row, profiles) {
  const id = required('Event ID', row.id);
  const profile = profiles[row.league];
  if (!profile || !Object.hasOwn(profiles, row.league) || profile.sport !== row.sport) throw new Error('Unknown league or mismatched sport for ' + id + '.');
  const start = timed('Kickoff', row.start);
  const knownAt = row.knownAt ? timed('Matchup first known', row.knownAt) : undefined;
  if (knownAt && ms(knownAt) >= ms(start)) throw new Error('The matchup must be known before kickoff.');
  const participant = side => {
    const name = required(side + ' name', row[side]?.name);
    return { ...row[side], id: row[side]?.id ? required(side + ' ID', row[side].id) : slug(name),
      name, abbr: row[side]?.abbr ?? name.slice(0, 3).toUpperCase() };
  };
  const event = { ...row, id, start, knownAt, home: participant('home'), away: participant('away'), source: validSource(row.source) };
  if (!event.home.id || event.home.id === event.away.id) throw new Error('Participants need distinct IDs.');
  if (row.sport === 'tennis') {
    if (!['Hard', 'Clay', 'Grass', 'Carpet'].includes(row.surface)) throw new Error('Specify the tennis court surface.');
    if (![3, 5].includes(row.bestOf ?? profile.bestOf) || ![7, 10].includes(row.decidingBreaker ?? 7)) throw new Error('Specify best of three or five and a 7- or 10-point deciding tiebreak.');
  }
  if (row.result) event.result = validScore(row.result, event);
  return event;
}

function validUpdate(row, event) {
  const at = timed('Update publication time', row.at);
  if (ms(at) >= ms(event.start)) throw new Error('Updates must precede kickoff for ' + event.id + '.');
  if (row.type === 'availability') {
    required('Player', row.player);
    if (!['home', 'away'].includes(row.side) || !Object.hasOwn(STATUS, row.status)) throw new Error('Choose a valid side and availability status.');
    if (row.playChance !== undefined && (!isNumber(row.playChance) || row.playChance < 0 || row.playChance > 1)) throw new Error('Play probability must be between 0 and 1.');
    if (row.replacements !== undefined && (!Array.isArray(row.replacements) || row.replacements.some(name => typeof name !== 'string'))) throw new Error('Replacements must be a list of player names.');
    if (row.impact !== undefined && (!isNumber(row.impact) || row.impact < 0)) throw new Error('Impact must be a nonnegative number.');
    if (row.minutes !== undefined && (!isNumber(row.minutes) || row.minutes < 0)) throw new Error('Minutes must be a nonnegative number.');
  } else if (row.type === 'lineup') {
    if (!['home', 'away'].includes(row.side) || !Array.isArray(row.players) || !row.players.length ||
      row.players.some(player => !player?.name)) throw new Error('Provide a side and lineup player names.');
    if (row.attackAdjustment !== undefined && (!isNumber(row.attackAdjustment) || Math.abs(row.attackAdjustment) > 1)) throw new Error('Lineup xG adjustment must be between −1 and 1.');
  } else if (row.type === 'weather') {
    if (event.sport !== 'nfl' || !['tempF', 'windMph', 'rainChance'].some(key => isNumber(row[key]))) throw new Error('Specify NFL pre-kickoff weather.');
    if (row.rainChance !== undefined && (!isNumber(row.rainChance) || row.rainChance < 0 || row.rainChance > 1)) throw new Error('Rain chance must be between 0 and 1.');
    if (row.windMph !== undefined && (!isNumber(row.windMph) || row.windMph < 0)) throw new Error('Wind speed must be nonnegative.');
    if (row.tempF !== undefined && !isNumber(row.tempF)) throw new Error('Temperature must be numeric.');
  } else {
    throw new Error('Unknown pregame update type.');
  }
  const source = validSource(row.source);
  const id = row.id || [event.id, row.type, row.side ?? '', slug(row.player ?? ''), at, slug(source.name)].join('|');
  return { ...row, id, at, source };
}

export const quoteKey = (row, ignoreTime = false) => [
  row.eventId, slug(row.bookmaker), row.market, row.rule, row.line ?? '', row.stat ?? '',
  slug(row.playerId ?? row.player ?? ''), ignoreTime ? '' : iso(row.at)
].join('|');

export function validQuote(row, event) {
  const at = timed('Quote timestamp', row.at);
  if (ms(at) >= ms(event.start) || (event.knownAt && ms(at) < ms(event.knownAt))) throw new Error('Quote must be recorded while the matchup is known and pregame.');
  const bookmaker = required('Bookmaker', row.bookmaker);
  const names = outcomes(event, row);
  if (['spread', 'total', 'prop'].includes(row.market) && (!isNumber(row.line) || row.line * 2 % 1 !== 0)) throw new Error('Use a whole or half-number line.');
  if (row.market === 'prop') required('Player', row.player);
  if (!plain(row.prices) || Object.keys(row.prices).length !== names.length ||
      names.some(name => !isNumber(row.prices[name]) || row.prices[name] <= 1)) {
    throw new Error('Supply all outcomes from the same sportsbook snapshot: ' + names.join(', ') + '. Decimal odds must be greater than 1.');
  }
  const source = validSource(row.source);
  return { ...row, id: quoteKey({ ...row, at, bookmaker }), at, bookmaker, source };
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!plain(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, stable(value[key])]));
}

function dedupe(rows, next, key) {
  if (!rows.has(key)) rows.set(key, next);
  else if (JSON.stringify(stable(rows.get(key))) !== JSON.stringify(stable(next))) throw new Error('A different record already uses ' + key + '.');
}

export function combine(base, local) {
  const resultMap = new Map((local.results ?? []).map(row => [row.eventId, row.result]));
  return {
    ...base,
    leagues: [...(base.leagues ?? []), ...(local.leagues ?? [])],
    events: [...base.events, ...(local.events ?? [])].map(event => resultMap.has(event.id) ? { ...event, result: resultMap.get(event.id) } : event),
    updates: [...base.updates, ...(local.updates ?? [])],
    odds: [...base.odds, ...(local.odds ?? [])],
    evaluation: { ...base.evaluation, ...local.evaluation }
  };
}

export function addBundle(base, current, incoming) {
  if (!plain(incoming) || (incoming.version && incoming.version !== 1)) throw new Error('Use a version 1 Formline data bundle.');
  const leagues = new Map((current.leagues ?? []).map(row => [row.id, row]));
  for (const row of list(incoming.leagues ?? [], 'Leagues')) {
    if (!/^[A-Z0-9_-]{2,28}$/.test(row.id ?? '') || Object.hasOwn(PROFILES, row.id) || !Object.hasOwn(PROFILES, row.basedOn)) throw new Error('Use a unique league code and an existing basedOn league.');
    required('League label', row.label);
    if (row.sport !== PROFILES[row.basedOn].sport) throw new Error('New league must match its base sport.');
    if (Object.keys(PROFILES[row.basedOn]).some(k => typeof PROFILES[row.basedOn][k] === 'number' &&
          row[k] !== undefined && (!isNumber(row[k]) || row[k] <= 0))) throw new Error('League numerical parameters must be positive.');
    dedupe(leagues, row, row.id);
  }
  const profiles = leagueProfiles({ leagues: [...leagues.values()] });
  const events = new Map((current.events ?? []).map(row => [row.id, row]));
  const bundled = new Map(base.events.map(row => [row.id, row]));
  for (const row of list(incoming.events ?? [], 'Events')) {
    const event = validEvent(row, profiles);
    if (bundled.has(event.id)) throw new Error('Event ID already exists in the bundled replay: ' + event.id + '.');
    dedupe(events, event, event.id);
  }
  const getEvent = id => {
    const event = events.get(id) ?? bundled.get(id);
    if (!event) throw new Error('Unknown event ID ' + id + '. Import the event first.');
    return event;
  };
  const results = new Map((current.results ?? []).map(row => [row.eventId, row]));
  for (const row of list(incoming.results ?? [], 'Results')) {
    const event = getEvent(row.eventId);
    if (event.result) throw new Error('A final result is already attached to ' + row.eventId + '.');
    dedupe(results, { eventId: row.eventId, result: validScore(row.result, event) }, row.eventId);
  }
  const updates = new Map((current.updates ?? []).map(row => [row.id, row]));
  for (const row of list(incoming.updates ?? [], 'Updates')) {
    const update = validUpdate(row, getEvent(row.eventId));
    dedupe(updates, update, update.id);
  }
  const odds = new Map((current.odds ?? []).map(row => [quoteKey(row), row]));
  for (const row of list(incoming.odds ?? [], 'Odds')) {
    const quote = validQuote(row, getEvent(row.eventId));
    const key = quoteKey(quote);
    const releaseQuote = base.odds.find(item => quoteKey(item) === key);
    if (releaseQuote) throw new Error('This snapshot already exists in the bundled replay.');
    dedupe(odds, quote, key);
  }
  return { version: 1, leagues: [...leagues.values()], events: [...events.values()], results: [...results.values()],
    updates: [...updates.values()], odds: [...odds.values()], evaluation: { ...current.evaluation, ...incoming.evaluation } };
}

export function bundleFromCSV(input) {
  const rows = parseCSV(input);
  if (!rows.length) throw new Error('The CSV has no data rows.');
  const bundle = emptyBundle();
  const quotes = new Map();
  for (const [i, row] of rows.entries()) {
    try {
      const data = row.data ? JSON.parse(row.data) : {};
      const source = { name: row.source, url: row.source_url || undefined };
      if (row.kind === 'event') {
        bundle.events.push({ ...data, id: row.id, sport: row.sport, league: row.league, start: row.start,
          knownAt: row.at || data.knownAt, source, home: { ...data.home, id: row.home_id, name: row.home },
          away: { ...data.away, id: row.away_id, name: row.away } });
      } else if (row.kind === 'result') {
        const score = key => row[key] === '' || row[key] === undefined ? NaN : Number(row[key]);
        bundle.results.push({ eventId: row.event_id, result: { ...data, home: score('home_score'), away: score('away_score'),
          availableAt: row.at, source } });
      } else if (['availability', 'lineup', 'weather'].includes(row.kind)) {
        bundle.updates.push({ ...data, id: row.id || undefined, type: row.kind, eventId: row.event_id, at: row.at, source,
          side: row.side || undefined, player: row.player || undefined, status: row.status || undefined });
      } else if (row.kind === 'odds') {
        const quote = { ...data, eventId: row.event_id, at: row.at, bookmaker: row.bookmaker, market: row.market, rule: row.rule,
          line: row.line ? Number(row.line) : undefined, player: row.player || undefined, stat: row.stat || undefined, source };
        const key = quoteKey(quote);
        if (!quotes.has(key)) quotes.set(key, { ...quote, prices: {} });
        const entry = quotes.get(key);
        if (entry.source.name !== source.name || entry.source.url !== source.url ||
          Object.hasOwn(entry.prices, row.option) || !['home','draw','away','over','under','yes','no'].includes(row.option)) {
          throw new Error('Quote rows must share one source and use each valid outcome once.');
        }
        entry.prices[row.option] = Number(row.decimal);
      } else {
        throw new Error('Unknown record kind ' + row.kind + '.');
      }
    } catch (error) {
      throw new Error('CSV row ' + (i + 2) + ' — ' + error.message);
    }
  }
  bundle.odds = [...quotes.values()];
  return bundle;
}
