import {winnerResponse,captureWinner,liveWinners,findWinner} from './winner-trial.mjs';
import {lineupEvidence} from './xi-evidence.mjs';
import {historyResponse} from './history-backfill.mjs';
import {extraClock} from './extra-clocks.mjs';
import {womenResponse} from './women-study.mjs';
import {ledgerResponse,pickJob,applyLineup} from "./pick-service.mjs";
import {monitorResponse,savedGame} from './lineup-service.mjs';
import savedPremier from '../data/upcoming/EPL.json' with {type:'json'};
import premierContexts from '../data/upcoming/premier-contexts.json' with {type:'json'};
import { competitions, schedule, contextFeed, phWindow, readJson } from './feed.mjs';
import { readPhBoard } from './ph-board.mjs';
import { contextInterval, currentReports, reportsSignature } from './pregame.mjs';
import { mergeClubChecks } from './club-news.mjs';
import {mergeWatch} from './lineup-watch.mjs';
import { mergePlayerChecks, sheetRoles } from './player-status.mjs';
import { normalizeStandings, seasonAt, standingsLeagues, standingsSource } from './soccer-standings.mjs';
import { directTableSource, hasDirectTable, readDirectTable } from './domestic-table-sources.mjs';
import { openingExpansion } from '../core/opening-competition.mjs';
import {covered,updateClocks} from './verified-clocks.mjs';
import {checkMinuteResults} from './minute-updates.mjs';
import {resultFeeds} from '../catalog/lower-results.mjs';
import { checkOpeningResults } from './opening-updates.mjs';

import {catalogResponse,competitionModelResponse,soccerContextEvent} from '../catalog/api.mjs';
const local = new Map();
async function cached(key, ttl, read, recheck=false) {
  const now = Date.now(), old = local.get(key);
  if (old?.expires > now && (!recheck||now-old.requestedAt<45000)) return old.value;
  const value = read().catch(error => {
    if (local.get(key)?.value === value) local.delete(key);
    throw error;
  });
  if (local.size > 180) local.delete(local.keys().next().value);
  local.set(key,{expires:now+ttl,value,requestedAt:now});
  return value;
}
const archivePrefix = (league,id) => 'pregame/v1/'+league+'/'+id+'/';
const openingLocal=new Map();

async function refreshOpeningResults(league,bucket) {
  const key='opening-goals/v1/'+league;
  try {
    const object=await bucket?.get(key);
    const previous=await object?.json()??openingLocal.get(league);
    if(previous&&Date.now()-Date.parse(previous.attemptedAt)<30*60000)return previous;
    const update=covered(league)?await updateClocks(league,previous,Date.now(),readJson):await (Object.hasOwn(resultFeeds,league)?checkMinuteResults:checkOpeningResults)(league,previous);
    openingLocal.set(league,update);
    await bucket?.put(key,JSON.stringify(update),{onlyIf:object?{etagMatches:object.etag}:{etagDoesNotMatch:'*'}});
    return update;
  } catch {
    return {...openingLocal.get(league),attemptedAt:new Date().toISOString(),error:'Live goal-clock check unavailable. Saved goal clocks remain visible.'};
  }
}

async function observe(event, history, bucket, research=false) {
  const prefix=archivePrefix(event.league,event.providerId);
  const data=await contextFeed(event,history,undefined,Date.now(),async()=>{
    const snapshot=event.league==='EPL'?premierContexts[event.providerId]:null;
    const previous=await (await bucket?.get(prefix+'latest'))?.json();
    return previous?.event?.start===event.start?previous:snapshot;
  });
  if (data.stopped || !bucket) return data;
  try {
    if(event.sport==='soccer'){
      const background=await savedGame(event,bucket);
      if(background&&Date.parse(background.checkedAt)<=Date.parse(data.checkedAt)){
        data.lineupWatch=mergeWatch(background.lineupWatch,data.lineupWatch);
        data.updates=currentReports(background.updates,data.updates,Date.parse(data.checkedAt));
      }
    }
    const latest=await bucket.get(prefix+'latest');
    const previous=await latest?.json();
    if (previous?.event.start===event.start) {
      data.clubChecks=mergeClubChecks(previous.clubChecks,data.clubChecks??[]);
      data.lineupWatch=mergeWatch(previous.lineupWatch,data.lineupWatch);
      data.playerChecks=mergePlayerChecks(previous.playerChecks,data.playerChecks);
      data.updates=currentReports(previous.updates,data.updates,Date.parse(data.checkedAt));
      const signature=row=>JSON.stringify([reportsSignature(row.updates),row.updates.map(u=>u.sourceUpdatedAt),
        row.history.map(g=>[g.id,g.result?.home,g.result?.away,g.result?.teams]),row.gaps,row.clubChecks,row.lineupWatch?.status,row.lineupWatch?.report,
        Object.values(row.playerChecks??{}).map(team=>[team.roster?.players,team.rosterCheck.status,
          sheetRoles(team.sheet),team.sheetCheck.status,team.preview?.publishedAt,team.preview?.starters,team.preview?.absences])]);
      if(signature(previous)===signature(data))return data;
    }
    const body=JSON.stringify(data);
    await bucket.put(prefix+data.checkedAt+'.json',body,{onlyIf:{etagDoesNotMatch:'*'}});
    await bucket.put(prefix+'latest',body,{onlyIf:latest?{etagMatches:latest.etag}:{etagDoesNotMatch:'*'}});
    if(!research&&event.sport==='soccer')await applyLineup(data,bucket).catch(()=>data.gaps.push('Dashboard update delayed.'));
  } catch {
    data.gaps.push('This check could not be saved to the shared pregame archive.');
  }
  return data;
}

async function exportObservations(bucket,league,id) {
  if (!bucket) return Response.json({error:'Pregame archive unavailable'},{status:503});
  const prefix=archivePrefix(league,id);
  const observations=[];
  let cursor;
  do {
    const page=await bucket.list({prefix,cursor,limit:200});
    for(const object of page.objects){
      if(!object.key.endsWith('.json'))continue;
      const record=await bucket.get(object.key);
      if(record)observations.push(await record.json());
    }
    cursor=page.truncated?page.cursor:undefined;
  } while(cursor);
  return Response.json({league,providerId:id,observations},{headers:{'Cache-Control':'no-store'}});
}
function board(league) {
  const day = phWindow().start;
  return cached('schedule/'+league+'/'+day,900000,async()=>{
    try{return await schedule(league)}
    catch(error){
      if(league!=='EPL')throw error;
      const now=Date.now(),end=phWindow(now).end;
      const events=savedPremier.events.filter(e=>Date.parse(e.start)>now&&Date.parse(e.start)<end);
      if(!events.length)throw error;
      return {...savedPremier,events,failedAt:new Date(now).toISOString(),fallback:true,
        reason:'Schedule refresh unavailable. Using saved Premier League fixtures.'};
    }
  });
}
// Only the fixed competition URLs passed by readPhBoard can reach the renderer.
function renderer(env) {
  if (!env?.PH_RENDER_ACCOUNT_ID || !env?.PH_RENDER_API_TOKEN) return undefined;
  return async url => {
    const endpoint='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(env.PH_RENDER_ACCOUNT_ID)+'/browser-run/content';
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.PH_RENDER_API_TOKEN},
      body:JSON.stringify({url,gotoOptions:{waitUntil:'networkidle2',timeout:15000}}),signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('Rendered board unavailable (HTTP '+response.status+').');
    const body=await response.text();
    if (!response.headers.get('content-type')?.includes('json')) return body;
    const html=JSON.parse(body).result;
    if (typeof html !== 'string') throw Error('Rendered board unavailable.');
    return html;
  };
}
export async function apiResponse(request,env={}) {
  const url = new URL(request.url);
  if(url.pathname==='/api/picks'&&url.searchParams.has('winnerTrial'))return winnerResponse(request,env.BUCKET,url.searchParams.get('winnerTrial'));
  if(url.pathname==='/api/picks'&&url.searchParams.has('teamHistory')){
    const id=url.searchParams.get('teamHistory');
    if(!covered(id)&&!extraClock(id)&&!Object.hasOwn(openingExpansion,id)&&!Object.hasOwn(resultFeeds,id))return new Response(null,{status:404});
    return historyResponse(request,env.BUCKET,id);
  }
  if(url.pathname==='/api/picks'&&url.searchParams.has('women'))return womenResponse(request,env.BUCKET);
  if(url.pathname==='/api/lineup-monitor')return monitorResponse(request,env.BUCKET,state=>pickJob(state,env.BUCKET,refreshOpeningResults,renderer(env)));
  if(['/api/picks','/api/top-prices'].includes(url.pathname))return ledgerResponse(request,env,refreshOpeningResults,renderer(env));
  if(url.pathname.startsWith('/api/catalog/'))return catalogResponse(request,env,renderer(env));
  if(url.pathname.startsWith('/api/competition-model/'))return competitionModelResponse(request,env);
  const opening=/^\/api\/soccer-opening\/([a-z.0-9]+)$/.exec(url.pathname);
  if(opening&&request.method==='GET'&&(covered(opening[1])||Object.hasOwn(openingExpansion,opening[1])||Object.hasOwn(resultFeeds,opening[1]))){
    const data=await cached('opening/'+opening[1],30*60000,()=>refreshOpeningResults(opening[1],env.BUCKET));
    return Response.json(data,{headers:{'Cache-Control':'no-store'}});
  }
  const table = /^\/api\/soccer-standings\/([a-z.0-9]+)$/.exec(url.pathname);
  if (table && request.method === 'GET') {
    const league = table[1];
    if (!Object.hasOwn(standingsLeagues, league)) return new Response('Unknown competition', { status: 404 });
    const season = seasonAt(Date.now(),league);
    try {
      const data = await cached('standings/'+league+'/'+season,600000,async()=>{
        if (hasDirectTable(league)) {
          const source=directTableSource(league,season);
          if (!source) throw Error('Season has no configured table source');
          const response=await fetch(source,{signal:AbortSignal.timeout(12000)});
          if (!response.ok || new URL(response.url).origin!==new URL(source).origin) throw Error('Standings source unavailable');
          return readDirectTable(await response.text(),league,season,new Date().toISOString());
        }
        const body = await readJson(standingsSource(league,season),0);
        return normalizeStandings(body,league,season,new Date().toISOString());
      });
      return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return Response.json({ error: 'Standings source unavailable', checkedAt: new Date().toISOString() }, { status: 503 });
    }
  }
  const archive=/^\/api\/pregame-archive\/(NBA|NFL|EPL|ATP|WTA|ph-soccer-\d+|feed-soccer-[a-z.]+)\/(\d{1,12})$/.exec(url.pathname);
  if (archive && request.method==='GET') {
    try { return await exportObservations(env.BUCKET,archive[1],archive[2]); }
    catch { return Response.json({error:'Pregame archive unavailable'},{status:503}); }
  }
  const match = /^\/api\/(schedule|context|philippines)\/(NBA|NFL|EPL|ATP|WTA|ph-soccer-\d+|feed-soccer-[a-z.]+)(?:\/(\d{1,12}))?$/.exec(url.pathname);
  if (!match || request.method !== 'GET') return new Response('Unknown resource',{status:404});
  const [,route,league,id] = match;
  const catalogLeague=league.startsWith('ph-soccer-')||league.startsWith('feed-soccer-');
  if ((route==='context') !== Boolean(id) || (catalogLeague?route!=='context':!Object.hasOwn(competitions,league))) {
    return new Response('Unknown resource',{status:404});
  }
  const ttl = route === 'schedule' ? 900 : route === 'philippines' ? 120 : 300;
  const key = new Request(url.origin + url.pathname + '?feed=4&phday=' + phWindow().start);
  const cache = route==='context'?null:globalThis.caches?.default;
  try {
    const hit = await cache?.match(key);
    if (hit) return hit;
  } catch {}
  try {
    let result;
    if (route === 'schedule') result=await board(league);
    else if (route === 'philippines') result=await cached('ph/'+league,ttl*1000,()=>readPhBoard(league,{renderPage:renderer(env)}));
    else {
      const listing=catalogLeague?null:await board(league);
      const event=catalogLeague?await soccerContextEvent(league,id,env):listing.events.find(e=>e.providerId===id);
      if (!event) throw Error('Fixture unavailable from schedule source');
      if (Date.parse(event.start)<=Date.now()) result={stopped:true,checkedAt:new Date().toISOString()};
      else if(request.headers.get('X-Formline-Job')==='news-archive'){
        result=await observe(event,listing?.history,env.BUCKET,true);
        result.winnerSaved=await captureWinner(env.BUCKET,result).catch(()=>false);
      }
      else result=await cached('context/'+league+'/'+id+'/'+event.start,contextInterval(event.start),
        ()=>observe(event,listing?.history,env.BUCKET),url.searchParams.get('recheck')==='1');
    }
    if(route==='context'&&result?.event?.sport==='soccer')result={...result,lineupEvidence:await lineupEvidence(result.event,env.BUCKET)};
    if(route==='context'&&result?.event&&!result.stopped&&!request.headers.has('X-Formline-Job')){
      const g=result.event,code=g.providerFeed?.replace(/^soccer\//,'')??league;
      const approved=findWinner(await liveWinners(env.BUCKET,code),g);
      let early;
      if(g.sport==='soccer'&&env.BUCKET){
        const lab=await env.BUCKET.get('soccer-picks/v1/shadow-v1').then(o=>o?.json()).catch(()=>null);
        const id=[league==='EPL'?'eng.1':code,g.providerId,g.home.id,g.away.id,Date.parse(g.start)].join(':');
        const last=lab?.published?.[id]?.at(-1);
        if(lab?.release?.stage==='active'&&last?.at>=lab.release.at&&lab.report?.current?.some(r=>r.id===id&&!r.conflict&&r.versionAt===last.versionAt))early=last;
      }
      result={...result,approved,early};
    }
    const response=Response.json(result,{headers:{'Cache-Control':route==='context'?'no-store':'public, max-age='+ttl,'X-Content-Type-Options':'nosniff'}});
    try { await cache?.put(key,response.clone()); } catch {}
    return response;
  } catch {
    return Response.json({error:'Provider unavailable',checkedAt:new Date().toISOString()},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
