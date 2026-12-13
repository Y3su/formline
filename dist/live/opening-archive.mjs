import {indexHistory} from '../core/early-matchup.mjs';
import {clockData as expansion} from '../core/clock-data.mjs';
import {openingExpansion} from '../core/opening-competition.mjs';
export const openingArchive={names:{...expansion.names},competitions:{...expansion.competitions}};
export const historyIndex=indexHistory(openingArchive);
export const expansionReport=expansion;

export const archiveChecks = new Map();

export function refreshOpeningArchive(ids, changed) {
  for(const id of new Set(ids)){
    if(!Object.hasOwn(openingExpansion,id))continue;
    const old=archiveChecks.get(id);
    if(old?.pending||(old&&Date.now()-old.requestedAt<30*60000))continue;
    const check={...old,requestedAt:Date.now(),pending:true};
    archiveChecks.set(id,check);
    fetch('./api/soccer-opening/'+id,{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw Error('Live goal-clock check unavailable.');
      const update=await response.json();
      Object.assign(check,update,{error:update.error??null});
      const seed=expansion.competitions[id];
      const rows=new Map((openingArchive.competitions[id]?.rows??seed.rows).map(row=>[row[0],row]));
      for(const row of Object.values(update.records??{})){
        if(!Array.isArray(rows.get(row[0])?.[5]))rows.set(row[0],row);
      }
      Object.assign(openingArchive.names,update.names);
      openingArchive.competitions[id]={...seed,rows:[...rows.values()],
        through:[openingArchive.competitions[id].through,update.through].filter(Boolean).sort().at(-1)};
      historyIndex[id]=indexHistory({competitions:{[id]:openingArchive.competitions[id]}})[id];
    }).catch(error=>{check.error=error.message;check.attemptedAt=new Date().toISOString();})
      .finally(()=>{check.pending=false;changed();});
  }
}
