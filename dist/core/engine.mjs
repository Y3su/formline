import { basketball } from './basketball.mjs';
import { nfl } from './nfl.mjs';
import { soccer } from './soccer.mjs';
import { tennis } from './tennis-model.mjs';
import { DAYS, HOURS, eloChance, iso, ms, opposite, sides, slug } from './math.mjs';
import { PROFILES } from './profiles.mjs';
import { currentReports } from '../live/pregame.mjs';

const models = { basketball, tennis, nfl, soccer };
export const MODEL_VERSION = '1.0.1';
const knownAt = row => Math.max(ms(row.at), ms(row.observedAt) || 0);
const orders = (a, b) => knownAt(a) - knownAt(b) || a.id.localeCompare(b.id);
const unit = (league, id, surface = '*') => [league, id, surface].join('|');
const getList = (map, key) => {
  if (!map.has(key)) map.set(key, []);
  return map.get(key);
};

function appendRatings(event, profile, at, ratings, surface) {
  const homes = getList(ratings, unit(event.league, event.home.id, surface));
  const aways = getList(ratings, unit(event.league, event.away.id, surface));
  const h = homes.at(-1)?.value ?? 1500;
  const a = aways.at(-1)?.value ?? 1500;
  const homeBonus = event.neutral || event.sport === 'tennis' ? 0 : event.sport === 'soccer' ? 48 : 39;
  const settle = event.result.home === event.result.away ? 0.5 : Number(event.result.home > event.result.away);
  const difference = profile.k * (settle - eloChance(h + homeBonus, a));
  homes.push({ at, value: h + difference });
  aways.push({ at, value: a - difference });
}

export function leagueProfiles(bundle) {
  return { ...PROFILES, ...Object.fromEntries((bundle.leagues ?? []).map(profile => [profile.id, {
    ...PROFILES[profile.basedOn], ...profile
  }])) };
}

export function createEngine(bundle) {
  const profiles = leagueProfiles(bundle);
  const index = new Map();
  const ratings = new Map();
  const changes = new Map();
  for (const update of bundle.updates ?? []) getList(changes, update.eventId).push(update);
  for (const group of changes.values()) group.sort(orders);
  const finished = bundle.events.filter(event => event.result && !event.result.void)
    .sort((a, b) => ms(a.result.availableAt) - ms(b.result.availableAt) || ms(a.start) - ms(b.start) || a.id.localeCompare(b.id));
  for (const event of finished) {
    const at = ms(event.result.availableAt);
    if (at < ms(event.start)) continue;
    const profile = profiles[event.league];
    appendRatings(event, profile, at, ratings);
    if (event.surface) appendRatings(event, profile, at, ratings, event.surface);
    for (const side of sides) {
      const rival = opposite(side);
      getList(index, unit(event.league, event[side].id)).push({
        at, event, side, own: event.result[side], against: event.result[rival], opponent: event[rival]
      });
    }
  }

  function context(event, time) {
    const at = ms(time);
    const boundary = ms(event.start);
    if (!Number.isFinite(at) || at >= boundary) throw new Error('Forecast cutoff must be before kickoff.');
    if (event.knownAt && at < ms(event.knownAt)) throw new Error('The matchup was not yet known at that time.');
    const state = { event, at: iso(at), profile: profiles[event.league], availability: [], lineups: {}, weather: null };
    const updates = currentReports([], (changes.get(event.id) ?? []).filter(update => knownAt(update) <= at), at);
    const availability = new Map();
    for (const update of updates) {
      if (update.type === 'availability') availability.set(update.side + ':' + slug(update.player), update);
      if (update.type === 'lineup') state.lineups[update.side] = update;
      if (update.type === 'weather') state.weather = update;
    }
    state.availability = [...availability.values()].map(update => {
      const lineup = state.lineups[update.side];
      const player = lineup?.players.find(row => slug(row.name) === slug(update.player));
      return lineup?.confirmed && player?.starter && ms(lineup.at) >= ms(update.at) ?
        { ...update, status: 'starter', playChance: 1, at: lineup.at, source: lineup.source,
          note: update.note ? update.note + ' · confirmed in the starting lineup' : 'Confirmed in the starting lineup' } : update;
    });
    state.updates = updates;
    for (const side of sides) {
      const participant = event[side];
      const key = unit(event.league, participant.id);
      const recent = (index.get(key) ?? []).filter(item => item.at <= at && item.event.id !== event.id && ms(item.event.start) < boundary)
        .sort((a, b) => ms(b.event.start) - ms(a.event.start)).slice(0, 150);
      state[side] = {
        at,
        recent,
        rating: (ratings.get(key) ?? []).findLast(item => item.at <= at)?.value ?? 1500,
        surfaceRating: (ratings.get(unit(event.league, participant.id, event.surface)) ?? [])
          .findLast(item => item.at <= at)?.value ?? 1500
      };
    }
    return state;
  }

  function forecast(event, at, variant = 'full') {
    const c = context(event, at);
    const model = models[event.sport];
    if (variant==='withoutNews') {
      return { ...model({...c,availability:[],lineups:{}}, 'full'), version:MODEL_VERSION, at:c.at, variant };
    }
    return { ...model(c, variant), version: MODEL_VERSION, at: c.at, variant };
  }

  function scenarios(event, at) {
    if (!['basketball','soccer'].includes(event.sport)) return [];
    const c = context(event, at);
    return c.availability.filter(status => ['questionable', 'doubtful', 'probable', 'limited'].includes(status.status))
      .map(status => {
        const forced = forcedStatus => c.availability.map(update =>
          update === status ? { ...update, status: forcedStatus, playChance: forcedStatus === 'in' ? 1 : 0 } : update);
        const model = models[event.sport];
        const project = availability => model({...c,availability},'full');
        const plays = project(forced('in'));
        const sits = project(forced('out'));
        const gain = (sits.players[status.side]??[]).map(player => ({
          name: player.name,
          minutes: player.minutes - (plays.players[status.side].find(row => row.id === player.id)?.minutes ?? 0)
        })).filter(player => player.minutes > 0.2).sort((a, b) => b.minutes - a.minutes).slice(0, 4);
        return { status, plays, sits, gain };
      });
  }

  return { forecast, context, scenarios, changes, profiles };
}

export function evaluationCutoff(event, hours = 1) {
  return iso(Math.max(ms(event.knownAt ?? event.start) - (event.knownAt ? 0 : DAYS), ms(event.start) - hours * HOURS));
}

export function revisionTimes(event, updates, now = Date.now(), quotes = []) {
  const end = Math.min(now, ms(event.start) - 1);
  const start = ms(event.start);
  const firstQuote = Math.min(start, ...quotes.map(row => ms(row.at)));
  const known = event.knownAt ? ms(event.knownAt) : Math.min(start - DAYS, firstQuote);
  const firstUpdate = updates.length ? Math.min(...updates.map(knownAt)) : start;
  const initial = Math.max(known, Math.min(start - 6 * HOURS, firstUpdate - 0.5 * HOURS, firstQuote - 0.5 * HOURS));
  const times = new Map();
  if (end >= known && start > known) times.set(iso(Math.min(initial, end)), 'Original forecast');
  for (const update of updates) {
    if (knownAt(update) >= known && knownAt(update) <= end) times.set(iso(knownAt(update)), 'Pregame update');
  }
  for (const quote of quotes) {
    if (ms(quote.at) >= known && ms(quote.at) <= end && !times.has(iso(quote.at))) times.set(iso(quote.at), 'Odds comparison');
  }
  if (!event.result && end === now && now >= known && now < start && !times.size) times.set(iso(now), 'Original forecast');
  return [...times.entries()].map(([at, label]) => ({ at, label })).sort(ordersTime);
}

const ordersTime = (a, b) => ms(a.at) - ms(b.at);
