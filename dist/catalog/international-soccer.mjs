// Independent schedules use their own IDs until an exact Philippine board listing is verified.
export const internationalSoccer = [
  ['uefa.nations', 'UEFA Nations League', 'Europe', ['UNL', 'Nations League']],
  ['fifa.world', 'FIFA World Cup', 'International', ['World Cup']],
  ['uefa.euro', 'UEFA European Championship', 'Europe', ['UEFA EURO', 'Euros']],
  ['conmebol.america', 'Copa América', 'South America', ['Copa America']],
  ['concacaf.gold', 'Concacaf Gold Cup', 'North & Central America', ['Gold Cup']],
  ['afc.asian.cup', 'AFC Asian Cup', 'Asia', ['Asian Cup']],
  ['caf.nations', 'Africa Cup of Nations', 'Africa', ['AFCON']],
  ['fifa.worldq.uefa', 'World Cup Qualifying · UEFA', 'Europe', ['European World Cup qualifiers']],
  ['fifa.worldq.conmebol', 'World Cup Qualifying · CONMEBOL', 'South America', ['South American World Cup qualifiers']]
].map(([profile, name, country, aliases]) => ({
  id: 'feed-soccer-' + profile, providerProfile: profile, name, country, aliases,
  sport: 'soccer', gender: 'Men', ageGroup: 'Senior', reserve: false,
  format: 'Team game', fixtures: [], listed: false, fixtureCoverage: 'unknown',
  url: 'https://www.espn.com/soccer/scoreboard/_/league/' + profile,
  sourceName: 'ESPN ' + name
}));

import {portGroups} from './lower-results.mjs';
import {womensSchedules} from '../core/womens-soccer.mjs';
export const allSchedules=[...internationalSoccer,...portGroups,...womensSchedules];
export const isIndependentSoccer = id => allSchedules.some(league => league.id === id);
