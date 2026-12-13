import {readFile,writeFile,rename} from 'node:fs/promises';

const registryPath=new URL('../dist/data/club-sources.json',import.meta.url);
const registry=JSON.parse(await readFile(registryPath,'utf8'));
const normal=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const plain=html=>html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&[^;]+;/g,' ').replace(/\s+/g,' ').trim();
const titleOf=html=>plain(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]??'');

async function read(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{Accept:'text/html'}});
  const html=await response.text();
  const final=new URL(response.url),requested=new URL(url);
  const sameSite=final.hostname.replace(/^www\./,'')===requested.hostname.replace(/^www\./,'');
  if(!sameSite)throw Error('Redirect to another domain: '+final.hostname);
  if(!response.ok)throw Error('HTTP '+response.status);
  if(!response.headers.get('content-type')?.includes('text/html'))throw Error('HTML page unavailable');
  if(/captcha|access denied|verify you are human|just a moment/i.test(titleOf(html)))throw Error('Access challenge');
  return {html,url:response.url,title:titleOf(html)};
}

function datedArticles(html,base){
  const articles=[];
  for(const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{
      const visit=value=>{
        if(!value||typeof value!=='object')return;
        if(/Article|NewsArticle|BlogPosting/.test(String(value['@type']))&&value.datePublished){
          const url=value.url??value.mainEntityOfPage?.['@id'];
          if(typeof url==='string')articles.push({url:new URL(url,base).href,publishedAt:value.datePublished,title:plain(value.headline??'')});
        }
        for(const v of Object.values(value))if(v&&typeof v==='object')visit(v);
      };
      visit(JSON.parse(match[1]));
    }catch{}
  }
  return [...new Map(articles.map(a=>[a.url,a])).values()].slice(0,6);
}

async function auditClub(club){
  const checkedAt=new Date().toISOString();
  const check={league:club.league,teamId:club.teamId,name:club.name,url:club.url,newsUrl:club.newsUrl,
    verificationUrl:club.verificationUrl,membershipUrl:club.membershipUrl,checkedAt,identityVerified:false,newsReadable:false,articleDates:[]};
  if(club.verificationMethod.startsWith('Official ')){
    try{
      const verification=await read(club.verificationUrl);
      const hostname=new URL(club.url).hostname.replace(/^www\./,'');
      check.identityVerified=verification.html.includes(hostname);
      check.verificationMethod=club.verificationMethod;
      if(!check.identityVerified)check.identityGap='The league page did not expose the expected official domain';
    }catch(error){check.identityGap='League verification unavailable: '+error.message;}
  }
  try{
    const home=await read(club.url);
    const page=normal(plain(home.html));
    const names=[club.name,...club.aliases].filter(name=>normal(name).length>=5);
    const homeIdentity=names.some(name=>page.includes(normal(name)));
    check.identityVerified=check.identityVerified||homeIdentity;
    check.homeTitle=home.title;
    check.identityGap=check.identityVerified?null:'Club identity could not be established from readable page text';
  }catch(error){if(!check.identityVerified)check.identityGap=error.message;}
  try{
    const news=await read(club.newsUrl);
    const body=plain(news.html);
    check.newsReadable=body.length>400;
    check.newsTitle=news.title;
    check.resolvedNewsUrl=news.url;
    check.articleDates=datedArticles(news.html,news.url);
    const links=[...news.html.matchAll(/href=["']([^"']+)["']/g)].flatMap(m=>{
      try{const u=new URL(m[1],news.url);return u.origin===new URL(news.url).origin&&/news|noticia|futebol|football/i.test(u.pathname)?[u.href]:[];}catch{return [];}
    });
    check.sameSiteNewsLinks=[...new Set(links)].length;
    check.coverage=check.newsReadable&&check.identityVerified?'Readable club page':'Source gap';
    check.gap=check.newsReadable?(check.articleDates.length?'Match-specific status depends on individual article content':'No dated articles in index structured data; article checks required'):'No usable news content';
  }catch(error){check.coverage='Source gap';check.gap=error.message;}
  console.log(club.name,check.identityVerified?'identity verified':'identity gap',check.newsReadable?'news readable':check.gap);
  return check;
}

const memberships=[];
for(const [league,feed]of[['EPL','eng.1'],['ph-soccer-3007689','por.1']]){
  const source='https://site.api.espn.com/apis/site/v2/sports/soccer/'+feed+'/teams?limit=100';
  try{
    const response=await fetch(source,{signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const data=await response.json();
    const actual=new Set(data.sports?.[0]?.leagues?.[0]?.teams?.map(t=>String(t.team.id))??[]);
    const listed=new Set(registry.clubs.filter(c=>c.league===league).map(c=>c.teamId));
    memberships.push({league,source,checkedAt:new Date().toISOString(),providerCount:actual.size,registryCount:listed.size,
      missingIds:[...actual].filter(id=>!listed.has(id)),extraIds:[...listed].filter(id=>!actual.has(id))});
  }catch(error){memberships.push({league,source,checkedAt:new Date().toISOString(),error:error.message});}
}
const checks=[];
for(let index=0;index<registry.clubs.length;index+=4){
  checks.push(...await Promise.all(registry.clubs.slice(index,index+4).map(auditClub)));
}
const audit={version:1,checkedAt:new Date().toISOString(),memberships,checks,
  summary:{clubs:checks.length,identityVerified:checks.filter(c=>c.identityVerified).length,readableNews:checks.filter(c=>c.newsReadable).length,
    readableVerifiedNews:checks.filter(c=>c.newsReadable&&c.identityVerified).length}};
const target=new URL('../dist/data/club-source-audit.json',import.meta.url),temporary=new URL(target.href+'.tmp');
await writeFile(temporary,JSON.stringify(audit,null,2)+'\n');
await rename(temporary,target);
for(const club of registry.clubs){
  const result=checks.find(c=>c.league===club.league&&c.teamId===club.teamId);
  club.verified=result.identityVerified;
  club.verificationCheckedAt=result.checkedAt;
  club.verificationGap=result.identityGap;
}
registry.updatedAt=audit.checkedAt;
await writeFile(registryPath,JSON.stringify(registry,null,2)+'\n');
console.log(JSON.stringify(audit.summary));
