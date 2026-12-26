// Read-only collector for the public PH pre-match board. No account session or bet slip.
import {stdin} from 'node:process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {formline,priceSummary,retryAfter} from './refresh-service.mjs';
import {createRequire} from 'node:module';
import {getPage,readFixtures} from '../dist/catalog/discovery.mjs';
import catalog from '../dist/data/competitions.json' with {type:'json'};
import {fixtureMatch,parsePanel} from '../dist/live/top-prices.mjs';
const require=createRequire(new URL('../.cache/local.cjs',import.meta.url));
function sameEvent(url,source){
 const pattern=/\/\d+-([a-z0-9-]+)$/;
 return typeof source==='string'&&pattern.test(url)&&pattern.test(source)&&
  url.replace(pattern,'/$1')===source.replace(pattern,'/$1');
}
const stamp=()=>new Date().toISOString();
export function credential(){
 if(!stdin.isTTY)throw Error('Hidden input required');
 stdin.setRawMode(true);stdin.setEncoding('utf8');
 console.log('Ready for private Site credential');
 return new Promise(resolve=>{
  let buf='';
  stdin.on('data',part=>{
   buf+=part;
   if(!/[\r\n]/.test(buf))return;
   stdin.removeAllListeners('data');stdin.pause();resolve(buf.trim());
  });
 });
}
export async function collectPrices(request,log=()=>{}){
 const {targets}=await request();
 if(!Array.isArray(targets)||targets.length>20)throw Error('Invalid targets');
 if(!targets.length)return {checked:0,verified:0,priced:0,saved:0};
 const {chromium}=require('playwright-core');
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const cache=new Map(),items=[];
 let limited=0;
 async function collect(g){
  if(limited)return {status:'rate limited'};
  const comp=catalog.competitions.find(c=>c.url===g.league&&c.sport==='soccer');
  if(!comp)return {status:'no link'};
  if(!cache.has(g.league)){
   const html=await getPage(g.league,fetch,g.league,8000);
   cache.set(g.league,readFixtures(html,comp));
  }
  const candidates=cache.get(g.league).filter(f=>fixtureMatch(g,f));
  if(candidates.length!==1)return {status:candidates.length?'ambiguous':'unavailable'};
  const {url,home,away,start}=candidates[0],fixture={url,home,away,start};
  const page=await browser.newPage({locale:'en-PH',timezoneId:'Asia/Manila'});
  try{
   const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:15000});
   if(response?.status()===429){limited=retryAfter(response.headers()['retry-after']);return {status:'rate limited'}}
   if(!response?.ok())return {status:'read failed'};
   if(!sameEvent(url,page.url()))return {status:'redirect'};
   const tab=page.getByText('First To Happen',{exact:true});
   await tab.waitFor({state:'visible',timeout:7000});
   if(!/1xbet philippines/i.test(await page.locator('body').innerText()))return {status:'redirect'};
   await tab.click({timeout:4500});
   const heading=page.getByText('To Happen In First 5 Minutes',{exact:true});
   await heading.waitFor({state:'visible',timeout:5200});
   const item=await page.evaluate(()=>{
    const text=document.body.innerText;
    const h=document.querySelector('h1')?.innerText;
    const buttons=[...document.querySelectorAll('button')].filter(b=>/^Goal - (?:Yes|No)\b/.test(b.innerText.trim()));
    return {text,h,source:location.href,disabled:buttons.some(b=>b.disabled||b.getAttribute('aria-disabled')==='true'||/lock|suspend|disabled/i.test(b.className)),count:buttons.length};
   });
   const {source}=item;
   if(!sameEvent(url,source)||!/1xbet philippines/i.test(item.text))return {status:'redirect'};
   const local=new Date(Date.parse(start)+28800000).toISOString().slice(0,16).replaceAll('-','/').replace('T',' ');
   const normalize=t=>t.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
   if(!item.h||!normalize(item.h).includes(normalize(home+' '+away+' '+local)))return {status:'ambiguous'};
   if(item.disabled)return {fixture,source,status:'suspended'};
   const prices=parsePanel(item.text);
   if(!prices||item.count!==2)return {status:'no market'};
   return {fixture,source,...prices,status:'observed'};
  }finally{await page.close()}
 }
 try{
  for(const g of targets){
   if(Date.parse(g.start)<=Date.now())continue;
   let entry;
   try{entry=await collect(g)}catch(e){
    if(e.retryAt)limited=e.retryAt;
    entry={status:limited?'rate limited':/redirect/i.test(e.message)?'redirect':'read failed'};
   }
   const at=stamp();
   items.push({id:g.id,at,...entry});
   log(g.code,g.home,g.away,entry.status,entry.no??'',at);
  }
 }finally{await browser.close()}
 if(!items.length)return {checked:0,verified:0,priced:0,saved:0};
 const result=await request(items);
 const check=await request();
 return priceSummary(items,result,check,limited);
}
async function run(){
 const summary=await collectPrices(formline(await credential()).prices,console.log);
 console.log('Saved',summary.saved,'read back',summary.verified,'priced',summary.priced);
 if(summary.checked&&!summary.priced)throw Error('No current prices confirmed');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run().then(()=>process.exit(0)).catch(e=>{console.error(/^Private site HTTP|^No current|^Hidden input/.test(e.message)?e.message:'Price collection failed. Retain prior observations.');process.exit(1)});
