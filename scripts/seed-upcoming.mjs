import {mkdir,writeFile} from 'node:fs/promises';
import {schedule,contextFeed,competitions} from '../dist/live/feed.mjs';
const root=new URL('../dist/data/upcoming/',import.meta.url);
await mkdir(root,{recursive:true});
const save=(name,data)=>writeFile(new URL(name+'.json',root),JSON.stringify(data));
for (const league of Object.keys(competitions)) {
  const board=await schedule(league);
  await save(league,board);
  let n=0;
  for (const event of board.events) {
    try {
      const data=await contextFeed(event,board.history);
      if (!data.stopped) { await save(event.id,data); n++; }
    } catch (error) {console.warn(event.id,error.message);}
  }
  console.log(league,n,'pregame contexts',board.checkedAt);
}
