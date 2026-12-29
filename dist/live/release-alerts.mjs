const key='research/release-notices/v1';
export function switches(model,release){
 const events=release?.events??[];
 return events.flatMap((x,i)=>{
  const from=x.from??events[i-1]?.stage;
  if(x.stage!=='active'&&!(x.stage==='reverted'&&from==='active'))return [];
  return [{id:[model,x.stage,x.at].join('/'),model,stage:x.stage,at:x.at,reason:x.reason}];
 });
}
export async function alerts(bucket){
 return await (await bucket.get(key))?.json()??[];
}
// Only index confirmed writes. Retry a missing notification on the next sweep.
export async function remember(bucket,model,name,release){
 const list=switches(model,release);
 if(!list.length)return;
 for(let i=0;i<4;i++){
  const old=await bucket.get(key),items=await old?.json()??[];
  const fresh=list.filter(x=>!items.some(y=>y.id===x.id)).map(x=>({...x,name}));
  if(!fresh.length)return;
  const sorted=items.concat(fresh).sort((a,b)=>b.at.localeCompare(a.at));
  if(await bucket.put(key,JSON.stringify(sorted),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}}))return;
 }
 throw Error('Concurrent model notifications');
}
