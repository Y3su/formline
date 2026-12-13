import { e, sourceLink, small } from './views.mjs';

const sources = [
  { name:'Upcoming games · ESPN',mode:'Keyless',text:'NBA, NFL, Premier League and ATP/WTA singles refresh on open. Match summaries provide recent results, box scores, available injury reports and published starters. Tennis uses recent completed singles and available court information. Missing inputs are shown on the matchup.',url:'https://www.espn.com/' },
  { name:'1xBet Philippines',mode:'Direct board',text:'Formline checks the Philippine pre-match listing for the same competition, participants and scheduled start. The public HTML often omits price buttons. Dated rendered observations retain their capture time. A missing source-update time appears as unpublished. Other sportsbook sources and manual entries are labelled separately.',url:'https://1xbet-ph-mobi.com/en/line' },
  { name: 'Basketball · NBA', mode: 'Dated replay', text: 'Free ESPN results and selected PTS/REB/AST box scores plus dated official NBA injury reports. BALLDONTLIE lists NBA schedules on Free, player injuries from $9.99/month, and lineup and player-prop access on GOAT at $39.99/month. API key required for BALLDONTLIE.',
    url: 'https://docs.balldontlie.io/' },
  { name: 'Tennis · ATP & WTA singles', mode: 'Dated replay', text: 'Tour results and serve/return statistics from the noncommercial Sackmann archive, joined to ESPN match schedules. Sportradar offers keyed tennis coverage tiers by tournament and a trial. Request production terms. Continuous injuries and pregame availability are imported separately.',
    url: 'https://developer.sportradar.com/tennis/docs/tennis-ig-data-coverage-tiers' },
  { name: 'American football · NFL', mode: 'Dated replay', text: 'nflverse results and weekly passing, rushing and receiving data are free. Timestamped team reports and a kickoff forecast are available in the featured replay. BALLDONTLIE has a keyed free schedule tier and paid injury, stats and prop tiers. Weather and historical news are imported separately.',
    url: 'https://nfl.balldontlie.io/' },
  { name: 'Football · Premier League & FIFA World Cup', mode: 'Dated replay', text: 'Free Football-Data results for the Premier League and shot xG from StatsBomb Open Data for the 2018 and 2022 World Cups. Confirmed XIs are attached to the 2022 final. API-Football lists a keyed Free tier and Pro at $16/month. Check xG, lineup and injury coverage for the exact competition.',
    url: 'https://www.api-football.com/pricing' },
  { name: 'Basketball · PBA extension', mode: 'Import ready', text: 'API-Sports lists PBA Philippine Cup, Governors’ Cup and Commissioner’s Cup. It offers a 100-request/day keyed free tier and paid tiers. Player box scores and timely lineups need league-by-league sampling before activation.',
    url: 'https://api-sports.io/sports/basketball' },
  { name: '1xBet · The Odds API', mode: 'Optional keyed feed', text: 'Listed as onexbet in the EU region. Standard market access varies by sport and event. The free plan lists 500 credits/month. Paid historical access starts at US$30/month for 20,000 credits. Verify player props, settlement and timestamp coverage for the exact event.',
    url: 'https://the-odds-api.com/sports-odds-data/bookmaker-apis.html' },
  { name: 'Winver', mode: 'CSV or manual', text: 'Feed coverage, pricing and access could not be verified for this exact name. Use a sourced quote with an explicit timestamp and settlement rule.',
    url: null },
  { name: 'Archived sportsbook prices', mode: 'Limited sample', text: 'Replays include eligible pregame prices where every outcome and a pregame source timestamp are documented. Untimed closing lines do not appear in comparisons.',
    url: 'https://the-odds-api.com/historical-odds-data/' }
];

export function dataView(workspace) {
  const catalog = workspace.catalog;
  return '<div class="page-head"><div><h1>Data &amp; feeds</h1><p>Import fixtures, results, pregame updates and sportsbook snapshots.</p></div></div>' +
    '<div class="page-stack"><section class="card card-pad"><h2>Official soccer club checks</h2><p>Premier League and Primeira Liga clubs are checked when you open a pregame matchup. Match-specific confirmations, uncertain reports and source failures retain their evidence and times.</p><p><a href="./club-coverage.html">Club coverage audit and dated replays</a></p></section><section class="card card-pad"><div class="block-title"><h2>Your workspace</h2><p>' +
    e(catalog.events.length) + ' imported events · ' + e(catalog.updates.length) + ' updates · ' + e(catalog.odds.length) +
    ' odds snapshots · ' + e(Object.keys(workspace.snapshots).length) + ' saved forecasts</p></div>' +
    '<div class="toolbar"><button class="button primary" data-action="import">↑ Import CSV or JSON</button>' +
    '<button class="button" data-action="new-event">+ Add event</button>' +
    '<button class="button" data-action="export">↓ Export workspace</button>' +
    '<button class="button" data-action="template">↓ CSV template</button></div>' +
    '<p class="source-line">Imports and forecasts are saved to this browser. Export to keep a portable copy.</p></section>' +
    '<section class="card card-pad"><div class="block-title"><h2>Verified coverage</h2><p>Availability and listed prices checked 18 November 2026. The replay runs without any API keys.</p></div>' +
    '<div class="data-list">' + sources.map(row => '<article><div class="card-heading"><h3>' + e(row.name) +
      '</h3>' + small(row.mode) + '</div><p>' + e(row.text) + '</p>' +
      (row.url ? '<p>' + sourceLink({ name: 'Provider documentation', url: row.url }) + '</p>' : '') + '</article>').join('') +
    '</div></section><p class="source-line">Tennis match data by Jeff Sackmann / Tennis Abstract, reshaped under CC BY-NC-SA 4.0. ' +
    'World Cup xG from StatsBomb Open Data.</p></div>';
}
