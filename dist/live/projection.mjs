import { createEngine, MODEL_VERSION } from '../core/engine.mjs';
import { basketball } from '../core/basketball.mjs';
import { tennis } from '../core/tennis-model.mjs';
import { nfl } from '../core/nfl.mjs';
import { soccer } from '../core/soccer.mjs';
import { iso, ms } from '../core/math.mjs';
import { currentReports, reportsSignature } from './pregame.mjs';
import {openingUpdates} from './lineup-watch.mjs';
import { openingForecast } from './opening-goal.mjs';

const models = {basketball,tennis,nfl,soccer};
export function computeProjection(data, imported=[]) {
  const {event}=data;
  const lastImport = Math.max(0,...imported.map(r=>ms(r.at)).filter(t=>t<=Date.now() && t<ms(event.start)));
  const at=iso(Math.max(ms(data.checkedAt),lastImport,...(!imported.length?[ms(data.approved?.at)||0,ms(data.early?.at)||0]:[])));
  if (ms(at)>=ms(event.start) || ms(at)>Date.now()) throw Error('Pregame cutoff unavailable.');
  const updates=currentReports(data.updates,imported,ms(at));
  const engine=createEngine({events:[event,...data.history],updates,leagues:data.leagues});
  const context=engine.context(event,at);
  const forecast=engine.forecast(event,at), model=models[event.sport];
  const opening=openingForecast(event,at,openingUpdates(event,updates,data.lineupWatch,at));
  if(opening) forecast.openingGoal=opening;
  const approved=!imported.length&&data.approved&&ms(data.approved.at)<=ms(at)&&ms(data.approved.at)<ms(event.start)?data.approved:null;
  if(approved)forecast.probability=approved.trial;
  if(opening&&!imported.length&&data.early&&ms(data.early.at)<=ms(at))
    forecast.openingGoal={...opening,yes:1-data.early.p,method:'Verified enhanced model'};
  const [leader,prob]=Object.entries(forecast.probability).sort((a,b)=>b[1]-a[1])[0];
  const flat=(team)=>({...team,rating:1500,surfaceRating:1500});
  const factors=[
    ['Results-based strength ratings',{...context,home:flat(context.home),away:flat(context.away)}],
    [event.sport==='tennis'?'Recent match results, surface form and workload':'Recent scoring, rest and player usage',
      {...context,home:{...context.home,recent:[]},away:{...context.away,recent:[]}}],
    ['Home advantage',{...context,event:{...event,neutral:true}}],
    ['Availability and starting lineups',{...context,availability:[],lineups:{}}]
  ];
  const effects=factors.map(([label,c])=>[label,100*(prob-model(c,'full').probability[leader])]).sort((a,b)=>b[1]-a[1]);
  const pick=event[leader]?.name ?? 'a draw';
  const reason=approved?'Enhanced winner model · '+approved.reason:effects[0][1]>=0.1 ? 'The largest change comes from '+effects[0][0].toLowerCase()+'. Including this factor lifts the probability for '+pick+' by '+effects[0][1].toFixed(1)+' percentage points.':
    Math.abs(forecast.probability.home-forecast.probability.away)<0.001 ? 'The available inputs leave the two participants level.' :
    'The combined inputs produce a small edge; no single tested factor adds 0.1 percentage points.';
  const identity=JSON.stringify([event.start,forecast.expected,forecast.probability,forecast.players,reportsSignature(updates),reason,
    ...(data.lineupEvidence?.confirmed||data.lineupEvidence?.conflict?[[data.lineupEvidence.confirmed?.names,!!data.lineupEvidence.conflict]]:[]),
    ...(opening ? [[opening.seasons ? opening.seasons : opening.asOf,opening.phase,opening.stage,opening.kind,forecast.openingGoal.yes,opening.version,opening.pair,opening.pressure,data.lineupWatch?.report?.names]] : [])]);
  let hash=2166136261;
  for (let i=0;i<identity.length;i++) hash=Math.imul(hash^identity.charCodeAt(i),16777619);
  const signature=(hash>>>0).toString(36);
  return {signature,key:event.id+'|'+at+'|'+MODEL_VERSION+'|'+signature,eventId:event.id,at,capturedAt:iso(Date.now()),
    label:'Pregame',summaries:[],forecast,reason,liveData:{...data,updates},context,engine};
}
