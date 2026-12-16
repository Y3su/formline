import {formline} from './refresh-service.mjs';
import {women} from '../dist/core/womens-soccer.mjs';

export async function runStudy(token,send=fetch){
 if(!token)throw Error('Missing Site credential');
 const api=formline(token,send);
 const codes=[...Object.keys(women),'wsl2','dfb2'];
 const pending=codes.slice(),failed=[],delayed=[];
 await Promise.all([1,2].map(async()=>{
  while(pending.length){
   const id=pending.shift();
   try{
    const r=await api.women(id);
    if(!r.verified||!Number.isFinite(Date.parse(r.at)))failed.push(id);
    else if(r.failed)delayed.push(id);
   }catch{failed.push(id)}
  }
 }));
 if(delayed.length)console.log('::warning::Retained previous data for '+delayed.join(', '));
 if(failed.length)throw Error('Unverified women’s study groups: '+failed.join(', '));
 console.log('Read back '+codes.length+' independent study groups, '+delayed.length+' with coverage gaps.');
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/scripts/women-study.mjs')){
 const token=process.env.SITE_ACCESS;
 delete process.env.SITE_ACCESS;
 runStudy(token).catch(e=>{console.error(e.message);process.exitCode=1});
}
