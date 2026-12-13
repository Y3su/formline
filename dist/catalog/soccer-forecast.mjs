import {scoreTable} from '../core/soccer.mjs';
import {outcomes} from '../core/markets.mjs';
import {openingForecast} from '../live/opening-goal.mjs';

const flip = values => ({...values,home:values.away,away:values.home});

export function catalogSoccerEvent(league,fixture){
  const home=fixture.providerOrderReversed?fixture.away:fixture.home;
  const away=fixture.providerOrderReversed?fixture.home:fixture.away;
  const team=(name,i)=>({name,abbr:name.slice(0,3).toUpperCase(),id:fixture.providerTeamIds?.[i]});
  return {
    id:league.id+'|'+(fixture.scheduleKey??fixture.id),league:league.id,leagueLabel:league.name,
    sport:'soccer',start:fixture.providerStart??fixture.start,providerId:fixture.providerId,neutral:fixture.neutral,
    providerFeed:fixture.providerFeed,openingPhase:fixture.openingPhase,openingSeason:fixture.openingSeason,
    home:team(home,0),away:team(away,1),
    source:fixture.projection?.sources[0]??{name:fixture.sourceName??'Fixture source',url:fixture.url},
    modelProfile:{id:league.id,basedOn:'EPL',label:league.name},
    catalogMatch:fixture,catalogLeague:league
  };
}

export function catalogSoccerBaseline(event){
  const projection=event.catalogMatch?.projection;
  if(!projection?.expected || Date.parse(projection.asOf)>=Date.parse(event.start))return null;
  const expected=event.catalogMatch.providerOrderReversed?flip(projection.expected):projection.expected;
  const rates=scoreTable(expected.home,expected.away);
  const {catalogMatch,catalogLeague,...snapshotEvent}=event;
  const forecast={...rates,expected,total:expected.home+expected.away,qualification:null,players:{},
    detail:{},features:projection.inputs,version:'Soccer results baseline'};
  const opening=openingForecast(event,new Date().toISOString());
  if(opening)forecast.openingGoal=opening;
  const signature=JSON.stringify([event.start,expected,projection.inputs,opening?.yes,opening?.sample,opening?.version,opening?.lower,opening?.missing,opening?.pair,opening?.pressure]);
  return {
    key:event.id+'|'+(opening?.at??projection.asOf)+'|baseline',eventId:event.id,signature,at:opening?.at??projection.asOf,
    capturedAt:new Date().toISOString(),label:'Results baseline',forecast,reason:projection.reason,
    summaries:[],baseline:true,
    liveData:{event:snapshotEvent,history:[],updates:[],checkedAt:projection.asOf,leagues:[event.modelProfile],
      sources:projection.sources,gaps:['Results baseline. Match-specific reports and player stats are unavailable in this snapshot.']}
  };
}

export function catalogSoccerPriceEvidence(event,fixture){
  if(!fixture || fixture.independent || !fixture.providerId ||
    String(fixture.providerId)!==event.providerId || Math.abs(Date.parse(fixture.start)-Date.parse(event.start))>60000)return null;
  const quotes=(fixture.quotes??[]).flatMap(quote=>{
    if(quote.rule!=='90_min'||!['h2h','total','btts'].includes(quote.market))return [];
    const required=outcomes(event,quote);
    if(Object.keys(quote.prices??{}).length!==required.length||
      !required.every(outcome=>Number.isFinite(quote.prices[outcome])&&quote.prices[outcome]>1))return [];
    return [{...quote,eventId:event.id,prices:fixture.providerOrderReversed&&quote.market==='h2h'?flip(quote.prices):quote.prices}];
  });
  return {...fixture,quotes,status:fixture.quoteStatus,sourceUrl:fixture.url,
    checkedAt:fixture.priceCheckedAt??fixture.checkedAt};
}
