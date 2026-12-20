import {access,isMemoryOnly} from './storage.mjs';
async function restore(){
 if(localStorage.getItem('fl-restored-v1'))return;
 const r=await fetch('/api/device-copy',{cache:'no-store'});
 if(r.status===404)return;
 if(!r.ok)throw Error('Private copy unavailable');
 const {workspace,local}=await r.json();
 await access(prev=>({...workspace,...prev,
  catalog:Object.values(prev.catalog??{}).some(v=>Array.isArray(v)&&v.length)?prev.catalog:workspace.catalog,
  snapshots:{...workspace.snapshots,...prev.snapshots},phRecords:{...workspace.phRecords,...prev.phRecords}}));
 if(isMemoryOnly())throw Error('Storage unavailable');
 for(const key of ['formline.paper.v1','formline-favorite-competitions','formline-competition-history','formline.prefs','fl-theme','fl-density','fl-collapse']){
  if(typeof local[key]!=='string')continue;
  if(key==='formline.paper.v1'){
   localStorage.setItem(key,JSON.stringify({...JSON.parse(local[key]),...JSON.parse(localStorage.getItem(key)||'{}')}));
  }else if(localStorage.getItem(key)===null)localStorage.setItem(key,local[key]);
 }
 localStorage.setItem('fl-restored-v1','1');
}
let failed=false;
try{await restore()}catch{failed=true}
await import('./app.mjs');
if(failed){
 const warning=document.createElement('p');
 warning.textContent='Could not restore the original device copy. Reload to retry.';
 document.querySelector('.main-shell').prepend(warning);
}
