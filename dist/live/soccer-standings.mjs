export const standingsLeagues = {
  'uefa.champions': { name: 'Champions League', espnId: '2', official: 'https://www.uefa.com/uefachampionsleague/standings/' },
  'eng.1': { name: 'Premier League', espnId: '23', official: 'https://www.premierleague.com/en/tables/premier-league' },
  'por.1': { name: 'Primeira Liga', espnId: '14', official: 'https://www.ligaportugal.pt/' },
  'ned.1': { name: 'Eredivisie', espnId: '11', official: 'https://eredivisie.nl/competitie/stand/' },
  'esp.1': { name: 'La Liga', espnId: '15', official: 'https://www.laliga.com/en-US/laliga-easports/standing' },
  'ger.1': { name: 'Bundesliga', espnId: '10', official: 'https://www.bundesliga.com/en/bundesliga/table' },
  'ita.1': { name: 'Serie A', espnId: '12', official: 'https://www.legaseriea.it/en/serie-a/standing' },
  'fra.1': { name: 'Ligue 1', espnId: '9', official: 'https://ligue1.com/standings' },
  'bel.1': { name: 'Belgian Pro League', espnId: '6', official: 'https://www.proleague.be/jpl/classement' },
  'aut.1': { name: 'Austrian Bundesliga', espnId: '5', official: 'https://www.bundesliga.at/de/tabelle' },
  'sco.1': { name: 'Scottish Premiership', espnId: '45', official: 'https://spfl.co.uk/league/premiership/table' },
  'tur.1': { name: 'Süper Lig', espnId: '18', official: 'https://www.tff.org/default.aspx?pageID=198' },
  'gre.1': { name: 'Greek Super League', espnId: '98', official: 'https://www.slgr.gr/en/scoreboard/' },
  'nor.1': { name: 'Eliteserien', espnId: '13', calendarYear: true, official: 'https://www.eliteserien.no/tabell' },
  'den.1': { name: 'Danish Superliga', espnId: '7', official: 'https://superliga.dk/stilling' },
  'swe.1': { name: 'Allsvenskan', espnId: '16', calendarYear: true, official: 'https://allsvenskan.se/tabell/' },
  'svk.1': { name: 'Niké liga', official: 'https://www.nikeliga.sk/tabulka' },
  'ukr.1': { name: 'Ukrainian Premier League', official: 'https://upl.ua/en/' },
  'cze.1': { name: 'Czech Chance Liga', official: 'https://www.chanceliga.cz/tabulka' },
  'aze.1': { name: 'Azerbaijan Premier League', official: 'https://www.pfl.az/' }
};
const aliases = { EPL: 'eng.1', 'ph-soccer-88637': 'eng.1', 'ph-soccer-3007689': 'por.1', 'ph-soccer-118587': 'uefa.champions' };

export function standingsLeague(event) {
  if (event?.sport !== 'soccer') return null;
  const scheduled = /^schedule-([a-z.0-9]+)-\d+$/.exec(event.catalogMatch?.scheduleKey ?? '')?.[1];
  const league = aliases[event.league] ?? event.providerFeed?.replace(/^soccer\//, '') ?? scheduled ?? event.league?.replace(/^feed-soccer-/, '');
  return Object.hasOwn(standingsLeagues, league) ? league : null;
}

export function seasonAt(date, league) {
  const time = new Date(date);
  return time.getUTCFullYear() - Number(!standingsLeagues[league]?.calendarYear && time.getUTCMonth() < 6);
}

export function standingsSource(league, season) {
  return `https://site.api.espn.com/apis/v2/sports/soccer/${league}/standings?season=${season}`;
}

export function normalizeStandings(body, league, season, checkedAt) {
  const spec = standingsLeagues[league];
  if (!spec || String(body?.id) !== spec.espnId || body.season?.year !== season) throw Error('Season or competition mismatch');
  const groups = (body.children ?? []).filter(group => Array.isArray(group.standings?.entries) &&
    (league !== 'uefa.champions' || group.name === 'League Phase'));
  if (groups.length !== 1) throw Error('Standings group unavailable');
  const [group] = groups;
  const rows = group.standings.entries.map(({ team, stats }) => {
    const values = Object.fromEntries((stats ?? []).map(stat => [stat.name, stat.value]));
    const { rank, gamesPlayed: played, points, pointDifferential: goalDifference } = values;
    if (!team?.id || !team.displayName || ![rank, played, points, goalDifference].every(Number.isInteger) ||
        played < 0 || rank < 1 || rank > group.standings.entries.length) throw Error('Incomplete standings row');
    return { id: String(team.id), team: team.displayName, rank, played, points, goalDifference };
  });
  if (!rows.length || new Set(rows.map(row => row.id)).size !== rows.length) throw Error('Empty or duplicate standings rows');
  return { season: body.season.displayName, seasonYear: season, stage: group.name,
    source: standingsSource(league, season), sourceName: 'ESPN table', officialSource: spec.official, checkedAt,
    rows: rows.sort((a, b) => a.rank - b.rank) };
}
