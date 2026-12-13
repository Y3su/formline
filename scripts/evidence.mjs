export const featured = [
  'nba-401705070', 'nba-401705069', 'nba-401705071',
  'tennis-140585', 'ao-wta-final',
  'nfl-2024_10_CIN_BAL', 'wc-3869685'
];

const source = (name, url) => ({ name, url });
const nba = hour => source('Official NBA injury report', 'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2025-01-07_' + hour + '.pdf');
const bengals = source('Cincinnati Bengals injury report', 'https://www.bengals.com/news/week-10-injury-report-bengals-at-ravens');
const ravens = source('Baltimore Ravens inactives', 'https://www.baltimoreravens.com/news/ravens-bengals-inactives-tee-higgins-orlando-brown-2024');
const fff = source('French Football Federation', 'https://www.fff.fr/article/9089-argentine-france-les-compositions.html');
const dk = source('DraftKings Network · pregame article revision', 'https://dknetwork.draftkings.com/2024/11/07/ravens-vs-bengals-predictions-week-10-tnf-nfl-picks/');
const american = n => n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
const players = names => names.split('|').map(name => ({ name, starter: true }));

export function replayEvidence(events) {
  const tennis = events.find(event => event.sport === 'tennis' && event.league === 'ATP' && /Australian Open/i.test(event.venue) &&
    event.stage === 'Final' && event.home.id === 'daniilmedvedev' && event.away.id === 'janniksinner');
  const wta = events.find(event => event.sport === 'tennis' && event.league === 'WTA' && /Australian Open/i.test(event.venue) &&
    event.stage === 'Final' && event.home.id === 'arynasabalenka');
  if (!tennis || !wta) throw new Error('Could not resolve the ATP and WTA Australian Open finals.');
  featured[3] = tennis.id;
  featured[4] = wta.id;
  const updates = [];
  const odds = [];
  const add = (eventId, at, evidence, rows) => {
    for (const [side, player, status, role, note, modelOptions] of rows) {
      updates.push({ id: 'archive-update-' + (updates.length + 1), eventId, type: 'availability', at, source: evidence,
        side, player, status, role, note, ...modelOptions });
    }
  };
  const lal = 'nba-401705070', hou = 'nba-401705069', nop = 'nba-401705071';
  const matchOdds = (eventId, bookmaker, at, reference, spec, prices) => odds.push({
    eventId, bookmaker, at, source: reference, timeKind: 'publication', ...spec,
    prices: Object.fromEntries(Object.entries(prices).map(([outcome, value]) => [outcome, american(value)]))
  });
  add(lal, '2025-01-07T14:30:00Z', nba('09AM'), [
    ['away', 'Anthony Davis', 'probable', 'F', 'Plantar fasciitis'],
    ['away', 'LeBron James', 'probable', 'F', 'Left foot injury management'],
    ['away', 'Cam Reddish', 'questionable', 'F', 'Low back soreness'],
    ['home', 'Luka Doncic', 'out', 'G', 'Left calf strain', { impact: 6.4 }],
    ['home', 'Kyrie Irving', 'out', 'G', 'Lumbar back sprain', { impact: 4.5 }]
  ]);
  add(lal, '2025-01-07T22:30:00Z', nba('05PM'), [
    ['away', 'Cam Reddish', 'out', 'F', 'Low back soreness'],
    ['home', 'Daniel Gafford', 'out', 'C', 'Left ankle sprain', { replacements: ['Dereck Lively II', 'Maxi Kleber'] }]
  ]);
  add(hou, '2025-01-07T14:30:00Z', nba('09AM'), [
    ['away', 'Jalen Green', 'questionable', 'G', 'Right knee contusion', { impact: 4.8, replacements: ['Amen Thompson', 'Cam Whitmore', 'Aaron Holiday'] }],
    ['away', 'Jabari Smith Jr.', 'out', 'F', 'Left hand fracture'],
    ['home', 'Jordan Poole', 'questionable', 'G', 'Left hip contusion', { replacements: ['Carlton Carrington', 'Jared Butler'] }],
    ['home', 'Bilal Coulibaly', 'questionable', 'G', 'Illness'],
    ['home', 'Carlton Carrington', 'questionable', 'G', 'Right ankle soreness']
  ]);
  add(nop, '2025-01-07T22:30:00Z', nba('05PM'), [
    ['home', 'Dejounte Murray', 'questionable', 'G', 'Right elbow soreness'],
    ['home', 'Brandon Ingram', 'out', 'F', 'Left ankle sprain'],
    ['home', 'Trey Murphy III', 'out', 'F', 'Left ankle sprain'],
    ['home', 'Zion Williamson', 'in', 'F', 'Listed as available']
  ]);
  const si = source('Sports Illustrated · DraftKings odds', 'https://www.si.com/betting/lakers-vs-mavericks-prediction-odds-and-best-nba-prop-bets-for-tuesday-jan-7');
  matchOdds(lal, 'DraftKings', '2025-01-07T16:03:44Z', si, { market: 'h2h', rule: 'incl_ot' }, { home: 225, away: -278 });
  matchOdds(lal, 'DraftKings', '2025-01-07T16:03:44Z', si, { market: 'spread', rule: 'incl_ot', line: 7 }, { home: -112, away: -108 });
  matchOdds(lal, 'DraftKings', '2025-01-07T16:03:44Z', si, { market: 'total', rule: 'incl_ot', line: 219 }, { over: -108, under: -112 });
  const an = source('Action Network · DraftKings odds', 'https://www.actionnetwork.com/tennis/jannik-sinner-vs-daniil-medvedev-odds-picks-predictions-australian-open-final-preview');
  matchOdds(tennis.id, 'DraftKings', '2024-01-27T21:40:00Z', an, { market: 'h2h', rule: 'tennis_retire_refund' }, { home: 230, away: -300 });
  matchOdds(tennis.id, 'DraftKings', '2024-01-27T21:40:00Z', an, { market: 'total', rule: 'tennis_determined', line: 37.5 }, { over: -130, under: -102 });
  const nfl = 'nfl-2024_10_CIN_BAL';
  add(nfl, '2024-11-06T21:27:00Z', bengals, [
    ['away', 'Tee Higgins', 'doubtful', 'WR', 'Quad injury'],
    ['away', 'Orlando Brown Jr.', 'questionable', 'LT', 'Knee and fibula injury', { replacements: ['Cody Ford'] }],
    ['away', 'B.J. Hill', 'questionable', 'DT', 'Rib injury'],
    ['home', 'Isaiah Likely', 'out', 'TE', 'Hamstring injury']
  ]);
  updates.push({
    id: 'archive-weather-bal', eventId: nfl, type: 'weather', at: '2024-11-07T22:00:00Z',
    source: source('Kevin Roth · published pregame forecast', 'https://rotogrinders.com/articles/bengals-ravens-weather-report-forecast-thursday-night-football-nfl-week-10-4080344'),
    tempF: 63, windMph: 5, rainChance: 0.10,
    note: 'Published forecast for kickoff. Cutoff uses 22:00 UTC as a conservative bound for the article time.'
  });
  add(nfl, '2024-11-08T01:04:00Z', ravens, [
    ['away', 'Tee Higgins', 'out', 'WR', 'Confirmed inactive'],
    ['away', 'Orlando Brown Jr.', 'out', 'LT', 'Confirmed inactive', { replacements: ['Cody Ford'] }],
    ['away', 'B.J. Hill', 'in', 'DT', 'Confirmed active']
  ]);
  matchOdds(nfl, 'DraftKings', '2024-11-07T22:07:29Z', dk, { market: 'h2h', rule: 'incl_ot' }, { home: -258, away: 210 });

  const wc = 'wc-3869685';
  const final = events.find(event => event.id === wc);
  const isArgentinaHome = final?.home.name === 'Argentina';
  const argentina = isArgentinaHome ? 'home' : 'away', france = isArgentinaHome ? 'away' : 'home';
  const boardroom = source('Boardroom · FanDuel odds', 'https://boardroom.tv/argentina-vs-france-prediction-odds-2022-world-cup-final/');
  const boardroomTime = '2022-12-18T07:30:31Z';
  matchOdds(wc, 'FanDuel', boardroomTime, boardroom, { market: 'h2h', rule: '90_min' }, { [argentina]: 175, draw: 200, [france]: 180 });
  matchOdds(wc, 'FanDuel', boardroomTime, boardroom, { market: 'qualify', rule: 'qualify' }, { [argentina]: -110, [france]: -106 });
  matchOdds(wc, 'FanDuel', boardroomTime, boardroom, { market: 'total', rule: '90_min', line: 2.5 }, { over: 140, under: -172 });
  matchOdds(wc, 'FanDuel', boardroomTime, boardroom, { market: 'btts', rule: '90_min' }, { yes: -102, no: -126 });
  updates.push({
    id: 'archive-arg-xi', eventId: wc, type: 'lineup', at: '2022-12-18T14:06:00Z', source: fff, side: argentina,
    confirmed: true, attackAdjustment: 0.10, note: 'Ángel Di María is in the starting XI. The lineup adjustment is a model assumption.',
    players: players('Emiliano Martínez|Nahuel Molina|Nicolás Otamendi|Cristian Romero|Nicolás Tagliafico|Rodrigo De Paul|Alexis Mac Allister|Enzo Fernández|Ángel Di María|Lionel Messi|Julián Álvarez')
  }, {
    id: 'archive-fra-xi', eventId: wc, type: 'lineup', at: '2022-12-18T14:06:00Z', source: fff, side: france,
    confirmed: true, note: 'Raphaël Varane, Dayot Upamecano and Adrien Rabiot all start.',
    players: players('Hugo Lloris|Jules Koundé|Raphaël Varane|Dayot Upamecano|Theo Hernández|Aurélien Tchouaméni|Adrien Rabiot|Antoine Griezmann|Ousmane Dembélé|Olivier Giroud|Kylian Mbappé')
  });
  return { updates, odds };
}
