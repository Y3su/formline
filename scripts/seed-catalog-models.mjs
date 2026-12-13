import {writeFile,rename} from 'node:fs/promises';
import catalog from '../dist/data/competitions.json' with {type:'json'};
import savedModels from '../dist/data/competition-models.json' with {type:'json'};
import {resultFeeds} from '../dist/catalog/lower-results.mjs';
import {loadDomestic} from '../dist/catalog/ph-domestic.mjs';
import {buildCompetitionProfile,competitionProfiles,majorSoccerAliases} from '../dist/catalog/models.mjs';
import {allSchedules as internationalSoccer} from '../dist/catalog/international-soccer.mjs';

async function save(name,data){
  const target=new URL('../dist/data/'+name+'.json',import.meta.url);
  const temp=new URL('../dist/data/'+name+'.'+process.pid+'.tmp',import.meta.url);
  await writeFile(temp,JSON.stringify(data)+'\n');
  await rename(temp,target);
}
const lowerOnly=process.argv.includes('--minute-divisions');
const majorOnly=lowerOnly||process.argv.includes('--major-soccer');
const internationalOnly=process.argv.includes('--international-soccer');
const domesticData=majorOnly||internationalOnly?null:await loadDomestic();
if(domesticData&&(domesticData.competitions.length||domesticData.checks.some(c=>c.checkedAt)))await save('ph-domestic',domesticData);
const keys=new Set(catalog.competitions.filter(c=>majorOnly?majorSoccerAliases.has(c.id):c.listed).map(c=>new URL(c.url).pathname));
const internationalIds=new Set(['uefa.champions','uefa.europa','uefa.europa.conf','afc.champions','conmebol.libertadores',
  ...internationalSoccer.map(league=>league.providerProfile)]);
const pending=competitionProfiles.filter(p=>lowerOnly?Object.hasOwn(resultFeeds,p.id):internationalOnly?internationalIds.has(p.id):
  p.competitionId||keys.has('/en/line/'+p.path));
const profiles=majorOnly||internationalOnly?{...savedModels.profiles}:{};
const checkedAt=new Date().toISOString();
for(let i=0;i<pending.length;i+=3){
  const batch=pending.slice(i,i+3);
  const results=await Promise.allSettled(batch.map(p=>buildCompetitionProfile(p,{domesticData})));
  for(const [j,r] of results.entries()){
    const id=batch[j].id;
    if(r.status==='fulfilled'&&r.value){
      profiles[id]=r.value;
      console.log(id,r.value.fixtures.length+' forecasts',r.value.tested+' games tested');
    }else console.log(id,r.reason?.message??'No eligible results');
  }
}
await save('competition-models',{checkedAt:lowerOnly?savedModels.checkedAt:checkedAt,profiles});
