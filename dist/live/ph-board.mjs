// Read the public, Philippine-facing pre-match board. A fixture listing is
// evidence of a scheduled game. A price requires a complete labelled market.
const origin = 'https://1xbet-ph-mobi.com';
const base = origin + '/en/line/';
const verifiedOrigins = new Set([origin,'https://ph1xbet.ph']);
const listingPath = url => new URL(url).pathname;
const boards = {
  NBA: { path: 'basketball/13589-nba', name: 'NBA', sport: 'Basketball' },
  NFL: { path: 'american-football/68315-usa-nfl', name: 'USA. NFL', sport: 'American Football' },
  EPL: { path: 'football/88637-england-premier-league', name: 'England. Premier League', sport: 'Football' },
  ATP: { path: 'tennis', sport: 'Tennis' },
  WTA: { path: 'tennis', sport: 'Tennis' }
};

const normalized = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tennis = league => league === 'ATP' || league === 'WTA';
const names = new Map([
  ['la clippers', 'los angeles clippers'], ['la lakers', 'los angeles lakers'],
  ['brighton and hove albion', 'brighton hove albion'], ['wolverhampton wanderers', 'wolverhampton'],
  ['brighton hove albion fc', 'brighton hove albion'], ['tottenham hotspur', 'tottenham'],
  ['carlos alcaraz garfia', 'carlos alcaraz'], ['rafael jodar mateos', 'rafael jodar']
]);
const nameKey = value => names.get(normalized(value)) ?? normalized(value);
const strip = html => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g, ' ').trim();
const hiddenCompetition = /esports?|cyber|nba\s*2k|e-?basketball|doubles|virtual|simulated|statistics|winner|qualification for|outright/i;
const invalidTeam = /[()/]|\b(?:tbd|tba|bye|points|player [12]|team [12])\b/i;
const isHttpsPH = value => {
  try {
    const url = new URL(value);
    return verifiedOrigins.has(url.origin) && !url.username && !url.password && url.pathname.startsWith('/en/line/');
  } catch { return false; }
};

// One dated human-visible board observation. Refreshing the HTML listing
// must never update these prices' observedAt time.
const observation = {
  league: 'NBA', competition: 'NBA', home: 'Indiana Pacers', away: 'Houston Rockets',
  start: '2026-11-19T00:00:00.000Z', observedAt: '2026-11-18T13:48:43.920Z',
  sourceUrl: base + 'basketball/13589-nba/395960459-indiana-pacers-houston-rockets',
  quotes: [
    { market: 'h2h', rule: 'incl_ot', prices: { home: 3.385, away: 1.35 } },
    { market: 'total', rule: 'incl_ot', line: 224.5, prices: { over: 1.956, under: 1.905 } },
    { market: 'spread', rule: 'incl_ot', line: 7.5, prices: { home: 1.92, away: 1.94 } }
  ]
};

function stamp(quote, fixture, at, checkedAt, status = 'observed') {
  return {
    ...quote, bookmaker: '1xBet Philippines', at, observedAt: at, checkedAt,
    sourceUpdatedAt: null, lastBookUpdate: null, timeKind: 'observed', status,
    sourceUrl: fixture.sourceUrl,
    source: { name: '1xBet Philippines · observed pre-match board', url: fixture.sourceUrl }
  };
}

function sameCapture(fixture) {
  return isHttpsPH(fixture.sourceUrl) && listingPath(fixture.sourceUrl) === listingPath(observation.sourceUrl) && fixture.start === observation.start &&
    fixture.competition === observation.competition && fixture.home === observation.home && fixture.away === observation.away;
}

function eventFromSchema(row, league, now) {
  const config = boards[league];
  const competition = row.organizer?.name ?? '';
  const home = row.homeTeam?.name;
  const away = row.awayTeam?.name;
  const start = Date.parse(row.startDate);
  if (row['@type'] !== 'SportsEvent' || row.organizer?.sport !== config.sport ||
      hiddenCompetition.test(competition) || !isHttpsPH(row.url) || !listingPath(row.url).startsWith('/en/line/' + config.path + '/') ||
      (tennis(league) ? !competition.startsWith(league + '. ') : config.name !== competition) ||
      !home || !away || invalidTeam.test(home) || invalidTeam.test(away) ||
      !Number.isFinite(start) || start <= now) return null;
  return { league, competition, home, away, start: new Date(start).toISOString(), sourceUrl: row.url,
    rules: null, sourceUpdatedAt: null, quotes: [] };
}

// Names and prices must come from the same card and observation. Market
// totals exclude individual team totals. Tied/no-OT and promotional buttons
// do not match these patterns.
export function cardMarkets(card, fixture, checkedAt) {
  const header = strip(card.split('<footer')[0]);
  const footer = card.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1] ?? '';
  const includesOT = /\bIncluding Overtime\b/i.test(header) &&
    !/\b(?:not including|excluding|without|no)\s+(?:overtime|OT)\b|\b(?:regulation|regular time)\b/i.test(header);
  const regl = ['NBA','NFL'].includes(fixture.league) && includesOT ? 'incl_ot' :
    /\b(?:90 min(?:ute)?s?|regular time)\b/i.test(header) && fixture.league === 'EPL' ? '90_min' : null;
  const rawPrices = Array.from(footer.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi),
    match => ({ text: strip(match[2]), disabled: /(?:\sdisabled(?:\s|=|>)|aria-disabled=["']true|class=["'][^"']*--(?:locked|disabled|suspended)\b)/i.test(match[1]) }));
  const closed = /\b(?:suspended|betting closed|markets closed)\b/i.test(strip(footer)) ||
    (rawPrices.length > 0 && rawPrices.every(button => button.disabled && !/\d+\.\d+/.test(button.text)));
  const buttons = rawPrices.length > 0 || closed;
  const groups = new Map();
  if (!regl || closed) return { quotes: [], rules: regl, buttons, closed };
  function add(key, market, label, value, disabled, line) {
    if (!groups.has(key)) groups.set(key, { market, rule: regl, ...(line !== undefined ? {line} : {}), prices: {}, suspended: false });
    const group = groups.get(key);
    if (Object.hasOwn(group.prices, label) || !(Number(value) > 1)) group.invalid = true;
    group.prices[label] = Number(value);
    group.suspended ||= disabled;
  }
  for (const button of rawPrices) {
    let m = /^(1|2|X)\s+(\d+(?:\.\d+)?)$/.exec(button.text);
    // For a two-way NFL moneyline the treatment of a tie is an additional
    // contract term. The generic game-card header does not specify it.
    if (m && fixture.league !== 'NFL' && (m[1] !== 'X' || regl === '90_min')) {
      add('h2h', 'h2h', {1:'home',2:'away',X:'draw'}[m[1]], m[2], button.disabled);
      continue;
    }
    m = /^TOTAL\s+(\d+(?:\.\d+)?)\s+([OU])\s+(\d+(?:\.\d+)?)$/i.exec(button.text);
    if (m) add('total'+m[1], 'total', m[2].toUpperCase() === 'O' ? 'over' : 'under', m[3], button.disabled, Number(m[1]));
    m = /^HANDICAP\s+([12])\s+\(([+-]?\d+(?:\.\d+)?)\)\s+(\d+(?:\.\d+)?)$/i.exec(button.text);
    if (m && regl === 'incl_ot') {
      const line = Number(m[2]) * (m[1] === '1' ? 1 : -1);
      add('spread'+line, 'spread', m[1] === '1' ? 'home' : 'away', m[3], button.disabled, line);
    }
  }
  const quotes = [];
  for (const {invalid,suspended,...q} of groups.values()) {
    if (invalid || Object.keys(q.prices).length !== (regl === '90_min' && q.market === 'h2h' ? 3 : 2)) continue;
    quotes.push(stamp(q, fixture, checkedAt, checkedAt, suspended ? 'suspended' : 'observed'));
  }
  return { quotes, rules: regl, buttons, closed };
}

export function parsePhBoard(html, league, checkedAt) {
  const config = boards[league];
  const checked = Date.parse(checkedAt);
  if (!config || !Number.isFinite(checked)) throw new Error('Unsupported board or check time.');
  // The operator publishes a Philippine canonical link alongside the
  // same-market public mobile URL. Do not accept a generic regional page.
  if (!/<link\b[^>]*rel=["']canonical["'][^>]*href=["']https:\/\/ph1xbet\.ph\/en\/line\b/i.test(html) ||
      !/1xbet philippines/i.test(html)) throw new Error('Philippine board identity could not be verified.');
  const fixtures = new Map();
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(match[1]); } catch { continue; }
    for (const row of Array.isArray(data) ? data : data['@graph'] ?? [data]) {
      const f = eventFromSchema(row, league, checked);
      if (f) fixtures.set(f.sourceUrl, f);
    }
  }
  const rendered = new Map();
  for (const [card] of html.matchAll(/<article\b[^>]*class=["'][^"']*ui-game-card[^"']*["'][^>]*>[\s\S]*?<\/article>/gi)) {
    const href = card.match(/<a\b[^>]*href=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    let target;
    try { target = new URL(href, origin).href; } catch { continue; }
    const fixture = fixtures.get(target);
    if (!fixture) continue;
    const result = cardMarkets(card, fixture, checkedAt);
    if (result.rules) fixture.rules = result.rules;
    if (result.buttons) {
      // When featured and main cards both exist, use the main card. An
      // explicit whole-board suspension supersedes any price buttons.
      const priority = result.closed ? 3 : /\bdashboard-game-card\b/.test(card.slice(0,card.indexOf('>'))) ? 2 : 1;
      if (priority >= (rendered.get(target) ?? 0)) {
        rendered.set(target,priority);
        fixture.quotes = result.quotes;
        fixture.status = result.closed ? 'suspended' : result.quotes.length ? 'observed' : 'unavailable';
      }
    }
  }
  for (const f of fixtures.values()) {
    if (sameCapture(f) && f.rules === 'incl_ot' && !rendered.has(f.sourceUrl) && checked >= Date.parse(observation.observedAt)) {
      f.status = 'observed';
      f.quotes = observation.quotes.map(q => stamp(q, f, observation.observedAt, checkedAt));
    }
  }
  return [...fixtures.values()];
}

// The default reads the operator's public HTML. A server-side renderPage
// callback may supply the HTML after the same page's market buttons load.
export async function readPhBoard(league, {fetcher = fetch, renderPage, now = Date.now()} = {}) {
  const checkedAt = new Date(now).toISOString();
  const config = boards[league];
  const sourceUrl = config ? base + config.path : origin + '/en/line';
  const baseRow = {league, checkedAt, sourceUrl, sourceUpdatedAt: null};
  if (!config) return {...baseRow, status:'unavailable', fixtures:[], reason:'No verified Philippine competition mapping.'};
  try {
    let html;
    if (renderPage) html = await renderPage(sourceUrl);
    else {
      let destination=sourceUrl;
      for(let hop=0;hop<4;hop++){
        const response=await fetcher(destination,{redirect: 'manual',signal:AbortSignal.timeout(10000)});
        if(response.ok){html=await response.text();break;}
        if(![301,302,303,307,308].includes(response.status) || !response.headers.get('Location'))
          throw Error('Philippine board returned HTTP '+response.status+'.');
        const next=new URL(response.headers.get('Location'),destination);
        if(!isHttpsPH(next.href) || next.pathname.replace(/\/$/,'')!==listingPath(sourceUrl))
          throw Error('The operator redirected this check outside the verified Philippine competition page.');
        destination=next.href;
      }
      if(!html)throw Error('Philippine listing unavailable after redirects.');
    }
    const fixtures = parsePhBoard(html, league, checkedAt);
    return {...baseRow, status:'ok', fixtures, reason: 'The public listing may omit prices. The bookmaker does not publish a per-price update time on its cards.'};
  } catch (err) {
    return {...baseRow, status:'unavailable', fixtures:[], reason: String(err?.message || 'Board could not be reached.').slice(0,160)};
  }
}

const tourAliases = new Map([
  ['nitto atp finals', 'world tour finals turin'], ['lp open by ind', 'colina'],
  ['ieb argentina open', 'buenos aires'], ['australian open', 'australian open'],
  ['roland garros', 'french open']
]);
export function sameTournament(event, fixture) {
  const bookmaker = normalized(fixture.competition.replace(/^(?:ATP|WTA)\.\s*/,''));
  return [event.tournament, event.competition].some(value => {
    const key = normalized(value);
    return key && (key === bookmaker || tourAliases.get(key) === bookmaker);
  });
}

export function matchPhFixture(event, board) {
  if (!board || board.league !== event.league || !boards[event.league] || !Array.isArray(board.fixtures)) return null;
  const start = Date.parse(event.start);
  if (!Number.isFinite(start) || !event.home?.name || !event.away?.name) return null;
  if ([event.tournament, event.competition, event.leagueName, event.home.name, event.away.name]
    .some(value => hiddenCompetition.test(String(value ?? '')))) return null;
  const tour = tennis(event.league);
  const tolerance = tour ? 15 * 60000 : 60000;
  const home = nameKey(event.home?.name);
  const away = nameKey(event.away?.name);
  const possible = board.fixtures.filter(f => {
    if (f.league !== event.league || (tour ? !sameTournament(event,f) : f.competition !== boards[event.league].name)) return false;
    if (!Number.isFinite(Date.parse(f.start)) || Math.abs(Date.parse(f.start) - start) > tolerance) return false;
    return nameKey(f.home) === home && nameKey(f.away) === away ||
      tour && nameKey(f.home) === away && nameKey(f.away) === home;
  });
  if (possible.length !== 1) return null;
  const fixture = possible[0];
  const reversed = tour && nameKey(fixture.home) === away;
  return {...fixture, checkedAt: board.checkedAt, quotes: fixture.quotes.map(q => {
    const oriented = reversed && Object.hasOwn(q.prices,'home') ?
      {...q, prices: {...q.prices, home:q.prices.away, away:q.prices.home}, ...(q.market === 'spread' ? {line:-q.line} : {})} : q;
    return {...oriented, eventId:event.id};
  })};
}
