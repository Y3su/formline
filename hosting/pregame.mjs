import {getPage,readFixtures} from '../dist/catalog/discovery.mjs';
import {fixtureMatch,parsePanel} from '../dist/live/top-prices.mjs';
import catalog from '../dist/data/competitions.json' with {type:'json'};

const minute=60000;
export function endpoint(service,env,prices=false){
 const route=prices?'/api/top-prices':'/api/lineup-monitor';
 return async payload=>{
  const send=()=>service.fetch(new Request(env.APP_ORIGIN+route,{
   method:payload?'POST':'GET',redirect:'manual',
   headers:{Authorization:'Bearer '+env.JOB_KEY,'X-Formline-Job':prices?'ph-prices':'pregame','Content-Type':'application/json'},
   body:prices&&payload?JSON.stringify(payload):undefined
  }));
  let res=await send();
  if(!prices||!payload){
   for(let i=0;i<2&&[502,503,504].includes(res.status);i++){
    await res.body?.cancel();
    await new Promise(resolve=>setTimeout(resolve,1000*(i+1)));
    res=await send();
   }
  }
  if(!res.ok)throw Error('Pregame HTTP '+res.status);
  return res.json();
 };
}

export async function recoverLineups(call,now=Date.now()){
 const state=await call();
 if(state.more?now-Date.parse(state.startedAt)<6*minute:
    now-Date.parse(state.completedAt)<(state.fixtures?7:17)*minute)return 'recent';
 for(let i=0;i<38;i++){
  const next=await call(true);
  if(next.more===true)continue;
  if(next.more!==false||!Number.isFinite(Date.parse(next.completedAt)))throw Error('Invalid lineup sweep');
  const saved=await call();
  if(saved.more||saved.completedAt!==next.completedAt||!saved.verified)throw Error('Unverified lineup sweep');
  return {completed:saved.completedAt,verified:saved.verified,confirmed:saved.results?.confirmed??0};
 }
 return 'continuing next tick';
}

const normalize=t=>t.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function sameEvent(url,source){
 const pattern=/\/\d+-([a-z0-9-]+)$/;
 return typeof source==='string'&&pattern.test(url)&&pattern.test(source)&&
  url.replace(pattern,'/$1')===source.replace(pattern,'/$1');
}
export function inspect(fixture,item){
 const local=new Date(Date.parse(fixture.start)+480*minute).toISOString().slice(0,16).replaceAll('-','/').replace('T',' ');
 if(!sameEvent(fixture.url,item.source)||!/1xbet philippines/i.test(item.text))return {status:'redirect'};
 if(!item.h||!normalize(item.h).includes(normalize(fixture.home+' '+fixture.away+' '+local)))return {status:'ambiguous'};
 const ref={fixture,source:item.source};
 if(item.disabled)return {...ref,status:'suspended'};
 const prices=parsePanel(item.text);
 return prices&&item.count===2?{...ref,...prices,status:'observed'}:{status:'no market'};
}

async function market(browser,fixture){
 const page=await browser.newPage({locale:'en-PH',timezoneId:'Asia/Manila'});
 try{
  const r=await page.goto(fixture.url,{waitUntil:'domcontentloaded',timeout:12000});
  if(r?.status()===429)return {status:'rate limited'};
  if(!r?.ok())return {status:'read failed'};
  if(!sameEvent(fixture.url,page.url()))return {status:'redirect'};
  const tab=page.getByText('First To Happen',{exact:true});
  await tab.waitFor({timeout:6500});
  if(!/1xbet philippines/i.test(await page.locator('body').innerText()))return {status:'unavailable'};
  await tab.click({timeout:3500});
  await page.getByText('To Happen In First 5 Minutes',{exact:true}).waitFor({timeout:5000});
  return inspect(fixture,await page.evaluate(()=>{
   const buttons=[...document.querySelectorAll('button')].filter(b=>/^Goal - (?:Yes|No)\b/.test(b.innerText.trim()));
   return {text:document.body.innerText,h:document.querySelector('h1')?.innerText,source:location.href,
    disabled:buttons.some(b=>b.disabled||b.getAttribute('aria-disabled')==='true'||/lock|suspend|disabled/i.test(b.className)),count:buttons.length};
  }));
 }finally{await page.close()}
}

export async function recoverPrices(call,store,launch,fetcher=fetch,now=Date.now()){
 const key='monitor/ph-budget',state=await (await store.get(key))?.json()??{};
 if(now<state.until)return 'backoff';
 const {targets}=await call();
 if(!Array.isArray(targets)||targets.length>20)throw Error('Invalid targets');
 const due=targets.filter(({last,start})=>Date.parse(start)>now&&(!last||
  now-Date.parse(last.at)>=minute*({'rate limited':15,redirect:30}[last.status]??7)))
  .sort((a,b)=>(a.last?.at??'').localeCompare(b.last?.at??''));
 const cache=new Map(),items=[];
 let browser,stop=false;
 try{
  for(const g of due){
   const comp=catalog.competitions.find(c=>c.url===g.league&&c.sport==='soccer');
   if(!comp)continue;
   let entry;
   try{
    if(!cache.has(g.league))cache.set(g.league,readFixtures(await getPage(g.league,fetcher,g.league,8000),comp));
    const matches=cache.get(g.league).filter(f=>fixtureMatch(g,f));
    if(matches.length!==1)entry={status:matches.length?'ambiguous':'unavailable'};
    else{
     if(!browser){
      const today=new Date(now).toISOString().slice(0,10);
      if(state.day!==today){state.day=today;state.sessions=0}
      if(state.sessions>=10)break;
      state.sessions++;
      await store.put(key,JSON.stringify(state));
      browser=await launch();
     }
     const {home,away,url,start}=matches[0];
     entry=await market(browser,{home,away,url,start});
     stop=true;
    }
   }catch(err){
    entry={status:err.retryAt?'rate limited':/redirect/i.test(err.message)?'redirect':'read failed'};
    if(err.retryAt)state.until=err.retryAt;
    stop=true;
   }
   if(entry.status==='rate limited'||entry.status==='redirect'){
    state.until=Math.max(state.until||0,now+minute*(entry.status==='redirect'?30:15));
    await store.put(key,JSON.stringify(state));
    stop=true;
   }
   items.push({id:g.id,...entry,at:new Date().toISOString()});
   if(stop)break;
  }
 }finally{await browser?.close()}
 if(!items.length)return 'no eligible checks';
 // Never blindly repeat a write after an uncertain response.
 let saved;
 try{({saved}=await call(items))}catch(error){
  const current=await call();
  const missing=items.filter(item=>current.targets.some(t=>t.id===item.id&&(!t.last||t.last.at<item.at)));
  if(!missing.length)return 'already recorded';
  if(!/HTTP (409|502|503|504)/.test(error.message))throw error;
  const retry=await call(missing);
  saved=items.filter(item=>!missing.includes(item)||retry.saved.includes(item.id)).map(item=>item.id);
 }
 const check=await call();
 for(const item of items){
  const current=check.targets.find(t=>t.id===item.id);
  if(current&&(!current.last||current.last.at<item.at||
    (current.last.at===item.at&&(!saved.includes(item.id)||current.last.status!==item.status))))
    throw Error('Unverified price check');
 }
 return {saved:saved.length,statuses:items.map(i=>i.status)};
}
