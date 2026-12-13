import {writeFile,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parsePhBoard} from '../dist/live/ph-board.mjs';

const library=process.argv[2];
const {chromium}=await import(library?pathToFileURL(resolve(library)).href:'playwright-core');
const browser=await chromium.launch({channel:'chrome',headless:true});
const competitions={NBA:'basketball/13589-nba',NFL:'american-football/68315-usa-nfl',EPL:'football/88637-england-premier-league'};
const origin='https://1xbet-ph-mobi.com';
const verified=new Set([origin,'https://ph1xbet.ph']);
const captures={};
try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1,hasTouch:true});
  for(const [league,path] of Object.entries(competitions)){
    const page=await context.newPage();
    const sourceUrl=origin+'/en/line/'+path;
    try{
      const response=await page.goto(sourceUrl,{waitUntil:'domcontentloaded',timeout:22000});
      const location=new URL(page.url());
      if(!response.ok() || !verified.has(location.origin) || location.pathname!==new URL(sourceUrl).pathname)throw Error('Unverified regional response');
      await page.waitForFunction(()=>[...document.querySelectorAll('article.ui-game-card footer button')].some(b=>/\d\.\d/.test(b.textContent)),null,{timeout:9000}).catch(()=>{});
      const checkedAt=new Date().toISOString();
      const fixtures=parsePhBoard(await page.content(),league,checkedAt);
      captures[league]={league,checkedAt,sourceUrl,status:'ok',fixtures};
      console.log(league, fixtures.filter(f=>f.quotes.some(q=>q.observedAt===checkedAt)).length,'priced fixtures');
    }catch(error){
      console.log(league,error.message);
      process.exitCode=1;
    }finally{await page.close();}
  }
}finally{await browser.close();}
if(!Object.keys(captures).length)throw Error('No Philippine page verified');
const output=new URL('../dist/data/competition-prices.json',import.meta.url);
const temporary=new URL(output.href+'.'+process.pid+'.tmp');
await writeFile(temporary,JSON.stringify(captures)+'\n');
await rename(temporary,output);
