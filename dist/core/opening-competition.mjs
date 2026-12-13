import { HOURS } from './math.mjs';

import {lowerSpecs} from './divisions.mjs';
export const openingExpansion = {
  ...lowerSpecs,
  'eng.1': {name:'Premier League',espnId:'700',catalog:'88637',csvCode:'E0',original:true},
  'por.1': {name:'Primeira Liga',espnId:'715',catalog:'3007689',csvCode:'P1',original:true},
  'uefa.champions': {name:'Champions League',espnId:'775',catalog:'118587',original:true},
  'esp.1': { name: 'La Liga', espnId: '740', csvCode: 'SP1', catalog: '127733' },
  'ned.1': { name: 'Eredivisie', espnId: '725', csvCode: 'N1', catalog: '2018750' },
  'ger.1': { name: 'Bundesliga', espnId: '720', csvCode: 'D1', catalog: '96463' },
  'ita.1': { name: 'Serie A', espnId: '730', csvCode: 'I1', catalog: '110163' },
  'fra.1': { name: 'Ligue 1', espnId: '710', csvCode: 'F1', catalog: '12821' },
  'uefa.europa': { name: 'UEFA Europa League', espnId: '776', catalog: '118593' },
  'uefa.europa.conf': { name: 'UEFA Conference League', espnId: '20296', catalog: '2252762' }
};

const legacy = { EPL: 'eng.1', 'ph-soccer-88637': 'eng.1', 'ph-soccer-3007689': 'por.1', 'ph-soccer-118587': 'uefa.champions' };
const mapped = Object.fromEntries(Object.entries(openingExpansion).map(([slug, league])=>['ph-soccer-'+league.catalog, slug]));
const cupPhases = new Set(['league-phase','knockout-round-playoffs','round-of-16','quarterfinals','semifinals','final']);

export function openingCompetitionId(event) {
  if (event?.sport !== 'soccer') return null;
  const provider = event.providerFeed?.replace(/^soccer\//, '');
  const scheduled = /^schedule-([a-z.0-9]+)-\d+$/.exec(event.catalogMatch?.scheduleKey ?? '')?.[1];
  const mappedId = legacy[event.league] ?? mapped[event.league];
  if (mappedId && ((provider && provider !== mappedId) || (scheduled && scheduled !== mappedId))) return null;
  return mappedId ?? provider ?? scheduled ?? event.league?.replace(/^feed-soccer-/, '') ?? null;
}

export function openingPhase(id, phase) {
  const spec=openingExpansion[id];
  if (!spec) return null;
  if(spec.lower&&/play.?off|relegation|promotion/i.test(phase??''))return null;
  return spec.csvCode ? (phase === 'domestic-playoff' ? phase : 'league') : cupPhases.has(phase) ? phase : null;
}

export function openingFixtures(body, id) {
  const spec=openingExpansion[id];
  if (!spec || !body.leagues?.some(row=>row.slug===id&&String(row.id)===spec.espnId) ||
      !Array.isArray(body.events) || body.events.length>=1000) throw Error('Incomplete or mismatched scoreboard');
  return body.events.flatMap(event=>(event.competitions??[]).flatMap(competition=>{
    if (!competition.status?.type?.completed) return [];
    const matchId=String(competition.id);
    const dutchPlayoff=id==='ned.1'&&['401873225','401873226','401873227'].includes(matchId);
    if(spec.lower && (/play.?off|relegation|promotion/i.test(event.season?.slug??'')||competition.status.type.name!=='STATUS_FULL_TIME'||Number(competition.status.period)!==2))return [];
    const phase=openingPhase(id,dutchPlayoff?'domestic-playoff':event.season?.slug);
    if (!String(competition.uid).includes('~l:'+spec.espnId+'~') || !/^\d+$/.test(matchId) ||
        !Number.isFinite(Date.parse(competition.date)) || !Number.isInteger(event.season?.year) || !phase) {
      throw Error('Completed fixture has an unverified competition, season or phase: '+matchId);
    }
    const [home,away]=['home','away'].map(side=>competition.competitors?.find(row=>row.homeAway===side));
    const teamsValid=[home,away].every(team=>team?.id&&team.team?.displayName&&/^\d+$/.test(String(team.score)));
    return [{id:matchId,start:competition.date,season:event.season.year,phase,
      home:String(home?.id??''),away:String(away?.id??''),homeName:home?.team?.displayName,awayName:away?.team?.displayName,
      score:teamsValid?[Number(home.score),Number(away.score)]:null,neutral:Boolean(competition.neutralSite),status:competition.status.type.name}];
  }));
}

export function openingSeason(date) {
  const stamp = new Date(date);
  return stamp.getUTCFullYear() - Number(stamp.getUTCMonth() < 6);
}

export const seasonLabel = season=>season+'/'+String(season+1).slice(-2);
export const openingMinimum = 100;

export function openingSample(rows, season, phase, at) {
  if (!phase) return { rows: [], seasons: [] };
  const cutoff=Date.parse(at);
  const eligible=rows.filter(row=>row[6]===phase&&Array.isArray(row[5])&&Date.parse(row[2])+6*HOURS<=cutoff&&
    (!row[9]||Date.parse(row[9])<=cutoff));
  const current=eligible.filter(row=>row[1]===season);
  const previous=current.length<openingMinimum ? eligible.filter(row=>row[1]===season-1) : [];
  return { rows: [...previous,...current], seasons: [{season,n:current.length},...(previous.length?[{season:season-1,n:previous.length}]:[])] };
}
