import {liveWinners,findWinner} from '../live/winner-trial.mjs';
import seed from '../data/competitions.json' with {type:'json'};
import domesticSeed from '../data/ph-domestic.json' with {type:'json'};
import {discoverCompetition,discoverSport,sportSources} from './discovery.mjs';
import {loadDomestic} from './ph-domestic.mjs';
import {competitionProfiles,majorSoccerAliases,refreshCompetitionModels} from './models.mjs';
import {unionCatalog} from './library.mjs';
import { allSchedules as internationalSoccer,isIndependentSoccer} from './international-soccer.mjs';

const pending=new Map(),memory=new Map(),models=new Map();
const discoveryTTL=10*60*1000, failureTTL=2*60*1000, modelTTL=60*60*1000;
const keyFor=sport=>'competitions/v3/'+sport+'.json';
const detailsKey=id=>'competitions/detail-v3/'+id+'.json';
const recent=(stamp,ttl)=>Date.now()-Date.parse(stamp)<ttl;
const json=(result,ttl=0)=>Response.json(result,{headers:{'Cache-Control':ttl?'private, max-age='+ttl:'no-store'}});
const baseFor=sport=>[...seed.competitions,...internationalSoccer].filter(c=>c.sport===sport);
let providerRetryAt=0;

async function saved(env,key){
  const record=await env.BUCKET?.get(key);
  return {record,data:record?await record.json():memory.get(key)};
}

function remember(key,data){
  memory.delete(key);
  memory.set(key,data);
  if(memory.size>550)memory.delete(memory.keys().next().value);
  return data;
}

async function persist(env,key,record,data){
  if(env.BUCKET){
    const success=await env.BUCKET.put(key,JSON.stringify(data),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}});
    if(!success){
      const winner=await env.BUCKET.get(key);
      if(winner)return remember(key,await winner.json());
    }
  }
  return remember(key,data);
}

function timing(result){
  const attemptedAt=result.attemptedAt??new Date().toISOString();
  const retryAt=Math.max(Date.parse(attemptedAt)+(result.ok&&result.coverage!=='unknown'?discoveryTTL:failureTTL),result.retryAt??0);
  return {...result,attemptedAt,nextCheckAt:new Date(retryAt).toISOString()};
}

function response(result){
  return Response.json(result,{status:result.ok?200:503,headers:{'Cache-Control':'no-store',
    ...(result.ok?{}:{'Retry-After':String(Math.max(1,Math.ceil((Date.parse(result.nextCheckAt)-Date.now())/1000)))})}});
}

async function refreshIndex(sport,env,options){
  const key=keyFor(sport),{record,data:stored}=await saved(env,key);
  const previous=unionCatalog(baseFor(sport),stored?.competitions??[]);
  if(Date.now()<Date.parse(stored?.nextCheckAt))return stored;
  const lastSuccessAt=[stored?.lastSuccessAt,seed.sports[sport]?.lastSuccessAt].filter(Boolean).sort().at(-1)??null;
  if(Date.now()<providerRetryAt)return timing({sport,ok:false,coverage:'unknown',lastSuccessAt,error:'Philippine board rate limited',retryAt:providerRetryAt,competitions:previous});
  const result=await discoverSport(sport,{...options,previous,maxPages:4,concurrency:3,offset:stored?.nextOffset??0});
  providerRetryAt=Math.max(providerRetryAt,result.retryAt??0);
  return persist(env,key,record,timing({...result,lastSuccessAt:result.ok?result.checkedAt:lastSuccessAt}));
}

async function findCompetition(sport,id,env){
  const key=keyFor(sport),index=memory.get(key)??(await saved(env,key)).data;
  return unionCatalog(baseFor(sport),index?.competitions??[]).find(c=>c.id===id);
}

async function refreshLeague(sport,id,env,options){
  const key=detailsKey(id),{record,data:stored}=await saved(env,key);
  if(Date.now()<Date.parse(stored?.nextCheckAt))return stored;
  const base=await findCompetition(sport,id,env);
  if(!base)return null;
  const [previous]=unionCatalog([base],stored?.competition?[stored.competition]:[]);
  const attemptedAt=new Date().toISOString();
  const lastSuccessAt=previous.lastSuccessAt??(previous.fixtureCoverage==='unknown'?null:previous.checkedAt);
  if(Date.now()<providerRetryAt)return timing({ok:false,coverage:'unknown',attemptedAt,lastSuccessAt,competition:previous,error:'Philippine board rate limited',retryAt:providerRetryAt});
  let result;
  try{
    const competition=await discoverCompetition(previous,options);
    providerRetryAt=Math.max(providerRetryAt,competition.retryAt??0);
    result={ok:true,competition,attemptedAt,coverage:competition.fixtureCoverage,lastSuccessAt:competition.lastSuccessAt,
      error:competition.error,retryAt:competition.retryAt};
  }catch(error){
    providerRetryAt=Math.max(providerRetryAt,error.retryAt??0);
    result={ok:false,coverage:'unknown',competition:previous,attemptedAt,lastSuccessAt,error:error.message,retryAt:error.retryAt};
  }
  return persist(env,key,record,timing(result));
}

export async function catalogResponse(request,env={},renderPage,fetcher=fetch){
  const match=/^\/api\/catalog\/([a-z]+)(?:\/(ph-[a-z]+-\d+))?$/.exec(new URL(request.url).pathname);
  if(request.method!=='GET'||!match||!Object.hasOwn(sportSources,match[1])||match[2]&&!match[2].startsWith('ph-'+match[1]+'-'))
    return new Response('Unknown catalog',{status:404});
  const [,sport,id]=match,key=id?detailsKey(id):keyFor(sport),cached=memory.get(key);
  if(Date.now()<Date.parse(cached?.nextCheckAt))return response(cached);
  if(!pending.has(key)){
    const options={renderPage,fetcher};
    const task=id?refreshLeague(sport,id,env,options):refreshIndex(sport,env,options);
    pending.set(key,task.finally(()=>pending.delete(key)));
  }
  try{
    const data=await pending.get(key);
    return data?response(data):new Response('Unknown competition',{status:404});
  }catch{
    return response(timing({ok:false,coverage:'unknown',error:'Catalog refresh unavailable',sport}));
  }
}

let domestic;
async function currentDomestic(){
  if(!domestic || !recent(domestic.at,modelTTL)){
    const at=new Date().toISOString();
    const data=loadDomestic().then(fresh=>{
      const mpbl=fresh.domesticModelResults?.MPBL?.length>0;
      if(!mpbl)return domesticSeed;
      return fresh;
    }).catch(()=>domesticSeed);
    domestic={at,data};
  }
  return domestic.data;
}

async function currentModel(competition){
    const {id}=competition;
    const cached=models.get(id);
    if(!cached||!recent(cached.at,cached.failed?failureTTL:modelTTL)){
      const at=new Date().toISOString();
      const entry={at};
      const result=(async()=>{
        const domesticData=id==='ph-basketball-1718899'?await currentDomestic():null;
        let gap;
        const modelData=await refreshCompetitionModels(competition,{domesticData,onGap:message=>{gap=message;}});
        return {at,modelData,gap,domesticData:domesticData&&{competitions:domesticData.competitions,checks:domesticData.checks}};
      })().catch(()=>({at,modelData:null})).then(update=>{
        entry.failed=!update.modelData;
        return update;
      });
      entry.result=result;
      models.set(id,entry);
    }
    return models.get(id).result;
}

export async function soccerContextEvent(league,providerId,env){
  if(!majorSoccerAliases.has(league))return null;
  const competition=await findCompetition('soccer',league,env);
  if(!competition)return null;
  const {modelData}=await currentModel(competition);
  const profile=Object.values(modelData?.profiles??{})[0];
  const fixture=profile?.fixtures.find(f=>f.id===providerId);
  const spec=competitionProfiles.find(p=>p.id===profile?.id);
  if(!fixture||!spec||!fixture.feedLeagueId)return null;
  const participant=team=>({...team,abbr:team.abbr??team.name.slice(0,3).toUpperCase()});
  return {
    id:league+'|schedule-'+profile.id+'-'+providerId, league, leagueLabel:competition.name, providerId,
    providerFeed:spec.feed, feedLeagueId:fixture.feedLeagueId, feedLeagueName:fixture.feedLeagueName,
    openingPhase:fixture.openingPhase, openingSeason:fixture.openingSeason,
    sport:'soccer',start:fixture.start,neutral:fixture.neutral,
    home:participant(fixture.home),away:participant(fixture.away),source:{name:fixture.sourceName+' fixture',url:fixture.source},
    modelProfile:{id:league,basedOn:'EPL',label:competition.name,
      ...(profile.goalPrior>0?{base:profile.goalPrior}:{})}
  };
}

export async function competitionModelResponse(request,env={}){
  const id=new URL(request.url).pathname.split('/').at(-1);
  const match=/^ph-(basketball|nfl|soccer|tennis)-\d+$/.exec(id);
  if((!match&&!isIndependentSoccer(id))||request.method!=='GET')return new Response('Unknown competition',{status:404});
  const sport=match?.[1]??'soccer';
  try{
    const competition=await findCompetition(sport,id,env);
    if(!competition)return new Response('Unknown competition',{status:404});
    const result=await currentModel(competition);
    if(sport==='soccer'&&result.modelData){
      const modelData=structuredClone(result.modelData);
      for(const profile of Object.values(modelData.profiles??{})){
        const winners=await liveWinners(env.BUCKET,profile.id);
        for(const g of profile.fixtures){
          const approved=findWinner(winners,g);
          if(approved&&g.projection)g.projection={...g.projection,probability:approved.trial,reason:approved.reason};
        }
      }
      return json({...result,modelData});
    }
    return json(result,result.modelData?300:0);
  }catch{return Response.json({error:'Model source unavailable'},{status:503});}
}
