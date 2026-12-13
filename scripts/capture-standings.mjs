import { writeFile } from 'node:fs/promises';
import { apiResponse } from '../dist/live/api.mjs';
import { standingsLeagues } from '../dist/live/soccer-standings.mjs';

const ids = Object.keys(standingsLeagues);
const tables = {};
for (let i=0;i<ids.length;i+=4) {
  await Promise.all(ids.slice(i,i+4).map(async league=>{
    const response = await apiResponse(new Request('http://localhost/api/soccer-standings/'+league));
    if (!response.ok) throw Error('Cannot record verified standings for '+league);
    const table=await response.json();
    tables[league]=table;
    console.log(league,table.rows.length,table.sourceName,table.checkedAt);
  }));
}
const { ['uefa.champions']: champions, ...domestic } = tables;
const missing=champions.rows.filter(club=>Object.values(domestic).filter(table=>table.rows.some(row=>row.id===club.id)).length!==1);
if (missing.length) throw Error('Missing or ambiguous domestic standings for '+missing.map(club=>club.team).join(', '));
const ordered=Object.fromEntries(ids.map(league=>[league,tables[league]]));
await writeFile(new URL('../dist/data/soccer-standings-snapshot.json',import.meta.url),JSON.stringify(ordered)+'\n');
