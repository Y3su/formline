import { competitions, phWindow } from './feed.mjs';
import { contextInterval, currentReports } from './pregame.mjs';
import { mergeClubChecks } from './club-news.mjs';
import {mergeWatch} from './lineup-watch.mjs';
import { mergePlayerChecks } from './player-status.mjs';

import {watchProvider} from './lineup-watch.mjs';
export const savedLineups=new Map();
export const lineupKey=e=>[e.league,e.providerId,e.start,e.home.id,e.away.id].join('|');
const leagues = Object.keys(competitions);
export const listings = new Map(), boards = new Map(), details = new Map();
export const errors = new Map(), stopped = new Set();
const next = new Map(), pending = new Set(), lastRequest = new Map();
let change = () => {};
const now = () => Date.now();
async function json(path) {
  const r = await fetch(path,{signal:AbortSignal.timeout(40000),cache:'no-store'});
  if (!r.ok) throw Error('HTTP '+r.status);
  return r.json();
}
const notify = () => { if (!document.hidden) change(); };
function request(key, path, seed, target, id, ttl, recheck=false) {
  if (pending.has(key) || document.hidden ||
      (recheck ? (lastRequest.get(key)??0)+30000>now() : (next.get(key)??0)>now())) return false;
  pending.add(key);
  lastRequest.set(key,now());
  let received = false;
  const apply = data => {
    if (data.stopped) stopped.add(id);
    else {
      if (data.event && Date.parse(data.event.start)<=Date.parse(data.checkedAt)) return;
      const previous=target.get(id);
      if (data.event?.start && previous?.event?.start===data.event.start && !previous.fallback) {
        if (Date.parse(data.checkedAt)<Date.parse(previous.checkedAt)) return;
        data={...data,clubChecks:mergeClubChecks(previous.clubChecks,data.clubChecks??[]),
          lineupWatch:mergeWatch(previous.lineupWatch,data.lineupWatch),
          playerChecks:mergePlayerChecks(previous.playerChecks,data.playerChecks),
          updates:currentReports(previous.updates,data.updates,Date.parse(data.checkedAt))};
      }
      target.set(id,data);
      if (data.event) stopped.delete(id);
    }
    notify();
  };
  if (!target.has(id)&&!seed.includes('|')) json('./data/upcoming/'+seed+'.json').then(data=>{
    const failed=target.get(id);
    if ((!received && !failed) || failed?.status==='unavailable') {
      apply({...data,fallback:true,...(failed?.status==='unavailable'?{failedAt:failed.checkedAt,reason:failed.reason}:{})});
    }
  }).catch(()=>{});
  json('./api/'+path).then(data=>{
    received = true;
    errors.delete(key);
    if (data.status==='unavailable' && target.has(id)) {
      target.set(id,{...target.get(id), fallback:true, failedAt:data.checkedAt,reason:data.reason});
      notify();
    } else apply(data);
    const requested=lastRequest.get(key);
    next.set(key,data.event?Math.max(requested+1000,Math.min(requested+ttl,
      Date.parse(data.checkedAt)+contextInterval(data.event.start,Date.parse(data.checkedAt)))):now()+ttl);
  }).catch(()=>{ errors.set(key,new Date().toISOString()); next.set(key,now()+Math.max(30000,Math.min(ttl,120000))); })
    .finally(()=>{pending.delete(key);notify();});
  return true;
}
export function fetchSchedule() {
  for(const l of leagues) request('list/'+l,'schedule/'+l,l,listings,l,900000);
}
export function fetchMatch(event,recheck=false) {
  if(event?.sport==='soccer'&&event.home?.id&&event.away?.id&&watchProvider(event)){
    const id=lineupKey(event);
    const params=new URLSearchParams({league:event.league,providerId:event.providerId,start:event.start,home:event.home.id,away:event.away.id});
    request('background/'+id,'lineup-monitor?'+params,id,savedLineups,id,120000,recheck);
  }
  if (!event?.providerId || /^(eg|bl3|as|stv|fm)-/.test(event.providerId) || Date.parse(event.start)<=now() || stopped.has(event.id)) return false;
  if(Object.hasOwn(competitions,event.league))request('book/'+event.league,'philippines/'+event.league,'ph-'+event.league,boards,event.league,120000);
  return request('detail/'+event.id,'context/'+event.league+'/'+event.providerId+(recheck?'?recheck=1':''),event.id,details,event.id,
    contextInterval(event.start,now()),recheck);
}
export function startLive(changed) {
  change=changed;
  fetchSchedule();
  const tick=()=>{ if(!document.hidden){fetchSchedule();notify();} };
  setInterval(tick,30000);
  document.addEventListener('visibilitychange',tick);
}
export function listedEvents() { return [...listings.values()].flatMap(b=>b.events); }
export function withinWindow(event, at=now()) {
  return Date.parse(event.start)>at && Date.parse(event.start)<phWindow(at).end && !stopped.has(event.id);
}
