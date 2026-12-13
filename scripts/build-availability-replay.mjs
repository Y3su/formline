import {writeFile} from 'node:fs/promises';
import {contextFeed,readJson} from '../dist/live/feed.mjs';
const url='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=401910068';
const summary=await readJson(url,0),c=summary.header.competitions[0];
const participant=side=>{
  const t=c.competitors.find(p=>p.homeAway===side).team;
  return {id:String(t.id),name:t.displayName,abbr:t.abbreviation};
};
const event={id:'espn-nba-401910068',providerId:'401910068',league:'NBA',sport:'basketball',start:c.date,
  home:participant('home'),away:participant('away'),source:{name:'ESPN scheduled matchup',url}};
const data=await contextFeed(event);
if(data.stopped) throw Error('Use the saved pregame capture once the game has started.');
await writeFile('dist/data/availability-replay.json',JSON.stringify({...data,
  description:'Pregame source comparison captured by Formline. The source timeline is reconstructed from publication timestamps. These are forecasts using the saved context at capture time.'}));
console.log('Saved pregame source capture',data.checkedAt);
