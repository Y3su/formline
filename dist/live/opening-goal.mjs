import {covered,clockForecast} from './verified-clocks.mjs';
import {extraClock,extraForecast} from './extra-clocks.mjs';
import {openingPressure} from '../core/pressure.mjs';
import styles from '../data/early-style.json' with {type:'json'};
import {firstGoalPair,firstGoalVersion} from '../core/first-goal.mjs';
import {minuteForecast,minuteLeague} from './minute-goals.mjs';
import release from '../data/opening-goals.json' with { type: 'json' };
import { openingInputs, openingLineups, openingProbability } from '../core/opening-goal.mjs';
import { openingCompetitionId, openingExpansion, openingMinimum, openingPhase, openingSample, openingSeason } from '../core/opening-competition.mjs';
import {estimateEarly,indexHistory,releasedEstimate} from '../core/early-matchup.mjs';
import validation from '../data/early-validation.json' with {type:'json'};
import {openingArchive,historyIndex,archiveChecks} from './opening-archive.mjs';

export function expansionForecast(event, at, updates = [], archive = openingArchive) {
  const id=openingCompetitionId(event), source=archive.competitions[id];
  const spec=openingExpansion[id];
  if (!spec || !source || !event.providerId || !Number.isFinite(Date.parse(at)) || !(Date.parse(at)<Date.parse(event.start))) return null;
  const phase=openingPhase(id,event.openingPhase);
  const season=event.openingSeason??openingSeason(event.start);
  const index=archive===openingArchive?historyIndex:indexHistory(archive);
  const {rows,seasons}=openingSample(index[id],season,phase,at);
  const sheets=openingLineups(updates,at);
  const scope={id,at,phase,seasons,stage:sheets.every(Boolean)?'confirmed':'provisional',sheets,
    sample:rows.length,asOf:new Date(Math.min(Date.parse(source.through),Date.parse(at))).toISOString()};
  if(rows.length<openingMinimum)return {...scope,kind:'unavailable',minimum:openingMinimum};
  const support=id==='uefa.europa.conf'&&phase==='league-phase'?
    (event.qualifiers??[]).filter(r=>r[1]===season&&Date.parse(r[9])<=Date.parse(at)&&Date.parse(r[2])+21600000<=Date.parse(at)):[];
  const pair=firstGoalPair(index[id],{season,phase,home:event.home.id,away:event.away.id,start:event.start,neutral:event.neutral},at,support);
  const reports=[...new Map([...(styles[id]??[]),...Object.values(archiveChecks.get(id)?.styles??{})]
    .filter(r=>Date.parse(r.seen)<=Date.parse(at)).map(r=>[r.id,r])).values()];
  const pressure=pair&&archive===openingArchive?openingPressure(reports,{season,phase,start:event.start,
    home:event.home.id,away:event.away.id,eventId:event.id},at,pair,updates):null;
  if(pair)return {...scope,support:support.length?support:undefined,pressure,pressureChecked:true,kind:'matchup',method:support.length?'UEFA league phase + qualifying · Experimental':'Team matchup · Experimental',yes:pair.yes,average:pair.average,
    noGoals:rows.filter(r=>!r[5].length).length,inputs:'team-history',version:firstGoalVersion,pair};
  const result=estimateEarly(index,id,{season,phase,home:event.home.id,away:event.away.id,start:event.start},at);
  const test=validation.leagues[id];
  const release=test?.phase===phase&&Date.parse(at)>=Date.parse(test.through)?test:null;
  const {yes,method}=releasedEstimate(result,release);
  const matchup=method!=='Competition average';
  return {...scope,kind:matchup?'matchup':'average',yes,method,average:result.average,noGoals:result.noGoals,
    limited:!matchup,inputs:matchup?'team-history':null,tested:release?.team.n??0,version:validation.version};
}

export function openingForecast(event, at, updates = [], profiles = release.profiles) {
  const id = openingCompetitionId(event);
  if(covered(id))return clockForecast(event,id,at,updates);
  if(extraClock(id))return extraForecast(event,id,at,updates);
  if(minuteLeague(event,id))return minuteForecast(event,id,at);
  if (Object.hasOwn(openingExpansion,id)&&(!openingExpansion[id].original||
    (event.providerId&&!event.openingReplay&&Date.parse(at)>=Date.parse(validation.leagues[id].through)))) return expansionForecast(event,at,updates);
  const profile = id && profiles[id];
  if (!profile || event.sport !== 'soccer' || !Number.isFinite(Date.parse(at)) ||
      Date.parse(at) < Date.parse(profile.asOf) || !(Date.parse(at) < Date.parse(event.start))) return null;
  const { state, prior, selected } = profile;
  if (!state.matches) return null;
  const sheets = openingLineups(updates, at);
  const confirmed = sheets.every(Boolean);
  const fixture = { home: String(event.home.id), away: String(event.away.id), neutral: event.neutral };
  const stage = confirmed ? 'confirmed' : 'provisional';
  const coefficients = confirmed && profile.confirmedCoefficients ? profile.confirmedCoefficients : profile.coefficients;
  const names = confirmed && profile.confirmedCoefficients ? sheets.map(sheet => sheet.names) : undefined;
  const inputs = coefficients ? openingInputs(state, fixture, at, names) : null;
  const matchup = Boolean(inputs && coefficients);
  const yes = matchup ? openingProbability(state, prior, inputs, coefficients) : state.early / state.matches;
  return { id, at, stage, kind: matchup ? 'matchup' : 'average', yes, sample: state.matches, noGoals: state.matches - state.early,
    asOf: profile.asOf, sheets, inputs: matchup ? selected : null, confirmedInputs: Boolean(matchup && names) };
}
