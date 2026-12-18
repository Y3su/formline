import {spanishClock} from './spanish-source.mjs';
import {readStyle} from '../core/opening-style.mjs';
import {clockData as snapshot} from '../core/clock-data.mjs';
import { readJson } from './feed.mjs';
import { DAYS, HOURS, iso, ms } from '../core/math.mjs';
import { openingExpansion, openingFixtures } from '../core/opening-competition.mjs';
import { openingFeed, readOpeningMatch } from '../core/opening-goal.mjs';

const matchLimit=12;

export async function checkOpeningResults(id, previous, now=Date.now(), get=readJson) {
  const saved=snapshot.competitions[id];
  const since=Math.max(ms(saved.through),ms(previous?.through)||0);
  const start=since-2*DAYS, end=Math.min(now,start+31*DAYS);
  const state={through:iso(since),lastSuccess:previous?.lastSuccess??saved.boardCheckedAt,
    attemptedAt:iso(now),names:{...previous?.names},records:{...previous?.records},styles:{...previous?.styles}};
  const known=new Set(saved.rows.filter(row=>row[5]!==null).map(row=>row[0]));
  try {
    const first=new Date(start);
    first.setUTCDate(1);
    first.setUTCHours(0,0,0,0);
    const months=[];
    for(const month=first;month<=end;month.setUTCMonth(month.getUTCMonth()+1)){
      months.push(month.toISOString().slice(0,7).replace('-',''));
    }
    const boards=await Promise.all(months.map(async month=>{
      const board=openingFeed+id+'/scoreboard?dates='+month+'&limit=1000';
      return openingFixtures(await get(board),id);
    }));
    const unique=[...new Map(boards.flat().map(row=>[row.id,row])).values()];
    const fixtures=unique.filter(row=>ms(row.start)+6*HOURS<=end&&
      ms(row.start)>=start&&!known.has(row.id)&&!Array.isArray(state.records[row.id]?.[5]));
    const pending=fixtures.filter(row=>!state.records[row.id]||now-ms(state.records[row.id][8])>=6*HOURS);
    const batch=pending.slice(0,matchLimit);
    const results=await Promise.all(batch.map(async fixture=>{
      let source=openingFeed+id+'/summary?event='+fixture.id;
      let parsed=null,data;
      try {
        try { data=await get(source); }
        catch (error) {
          if (!/HTTP (401|403|404)\b/.test(error.message)) throw error;
          source='https://www.espn.com/core/soccer/match/_/gameId/'+fixture.id+'?xhr=1';
          data=(await get(source)).gamepackageJSON;
        }
        if(fixture.score&&data?.header?.league?.slug===id&&String(data.header.league.id)===openingExpansion[id].espnId&&
          data.header.season?.year===fixture.season)parsed=readOpeningMatch(data,openingExpansion[id].lower?{...fixture,regulationBoard:true}:fixture);
      } catch {}
      if(!parsed&&['esp.1','esp.2'].includes(id)&&batch.indexOf(fixture)<3&&get===readJson){
        try{
          const alt=await spanishClock(fixture,id);
          if(alt){parsed=alt;source=alt.url;data=null}
        }catch{}
      }
      return {fixture,source,parsed,data};
    }));
    const checkedAt=iso(Date.now());
    for(const {fixture,source,parsed,data} of results){
      const {id:match,season,start,home,away,homeName,awayName,phase}=fixture;
      if(home&&homeName)state.names[home]=homeName;
      if(away&&awayName)state.names[away]=awayName;
      state.records[match]=[match,season,start,home,away,parsed?.openingGoals.map(row=>[row.teamId,row.seconds])??null,
        phase,source,checkedAt,checkedAt];
      if(parsed){
        try{
          const style=readStyle(data,id,state.records[match],checkedAt);
          if(style)state.styles[match]={...style,available:checkedAt,url:source};
        }catch{} // Missing commentary must not invalidate a verified goal clock.
      }
    }
    state.lastSuccess=checkedAt;
    if(pending.length<=batch.length)state.through=iso(end);
    state.pending=Math.max(0,pending.length-batch.length);
  } catch {
    state.error='Fixture check failed. Saved goal clocks are still available.';
  }
  return state;
}
