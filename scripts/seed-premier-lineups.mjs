import {writeFile} from 'node:fs/promises';
import {schedule,contextFeed} from '../dist/live/feed.mjs';
const root=new URL('../dist/data/upcoming/',import.meta.url);
const board=await schedule('EPL');
if(board.failed||!board.events.length)throw Error('Incomplete schedule. Retaining the last good snapshot.');
const contexts={};
for(const event of board.events){
 try{
  const data=await contextFeed(event,board.history);
  if(data.stopped)continue;
  // Never promote a packaged player list to a fresh lineup observation.
  contexts[event.providerId]={event,history:data.history,checkedAt:data.checkedAt,
   sources:data.sources.slice(0,2),gaps:[],updates:[],clubChecks:[]};
 }catch(error){console.warn(event.providerId,error.message)}
}
if(Object.keys(contexts).length!==board.events.length)throw Error('Incomplete pregame contexts');
await writeFile(new URL('EPL.json',root),JSON.stringify(board)+'\n');
await writeFile(new URL('premier-contexts.json',root),JSON.stringify(contexts)+'\n');
console.log(board.checkedAt,board.events.length,'Premier League fixtures and contexts');
