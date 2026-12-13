import { slug, ms, iso } from '../core/math.mjs';

const cache = new Map();
export async function readSource(url, binary = false) {
  const old = cache.get(url);
  if (old?.until > Date.now()) return old.task;
  const task = (async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error('Source HTTP ' + response.status);
    return binary ? new Uint8Array(await response.arrayBuffer()) : response.text();
  })();
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  cache.set(url, { until: Date.now() + 120000, task });
  try { return await task; } catch (error) { cache.delete(url); throw error; }
}

const easternDate = stamp => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(stamp));
const text = value => String(value ?? '').replace(/<[^>]+>/g, ' ').replace(/&[^;]+;/g, ' ').replace(/\s+/g, ' ').trim();
export const nextData = html => JSON.parse(html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? '{}').props?.pageProps ?? {};
function posts(value, found = new Map()) {
  if (!value || typeof value !== 'object') return [...found.values()];
  if (value.permalink && value.date) found.set(value.permalink, value);
  for (const [key, child] of Object.entries(value)) if (key !== 'layout' && child && typeof child === 'object') posts(child, found);
  return [...found.values()];
}
const report = (event, side, player, status, at, published, source, extra = {}) => ({
  id: event.id + ':' + side + ':' + slug(player), eventId: event.id, type: 'availability',
  side, player, status, at, observedAt: at, sourceUpdatedAt: published, source, ...extra
});

export function officialReports(event, content, url, at) {
  // A date, matchup and team boundary are required before any player can enter the model.
  const rows = content.replace(/Injury Report:[^\n]*\nPage \d+ of \d+\n/g, '').split('\n');
  let gameDate, matchup, side;
  const updates = [];
  const stamp = /Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})_(\d{2})(AM|PM)/.exec(url);
  if (!stamp) throw Error('Unknown injury report date');
  const hour = Number(stamp[2]) % 12 + (stamp[4] === 'PM' ? 12 : 0);
  // Resolve the Eastern offset for the report date, including daylight saving time.
  const noon = new Date(stamp[1] + 'T12:00:00Z');
  const zone = new Intl.DateTimeFormat('en', { timeZone:'America/New_York', timeZoneName:'shortOffset' }).formatToParts(noon).find(p=>p.type==='timeZoneName').value;
  const offset = Number(/GMT([+-]\d+)/.exec(zone)?.[1] ?? -5);
  const published = iso(Date.parse(stamp[1] + 'T00:00:00Z') + (hour-offset)*3600000 + Number(stamp[3])*60000);
  if (ms(published) > ms(at)) return [];
  for (let line of rows) {
    const date = /^(\d{2}\/\d{2}\/\d{4})/.exec(line);
    if (date) gameDate = date[1];
    const match = /\b([A-Z]{2,3})@([A-Z]{2,3})\b/.exec(line);
    if (match) { matchup = match[0]; side = undefined; }
    if (gameDate !== easternDate(event.start) || matchup !== event.away.abbr + '@' + event.home.abbr) continue;
    for (const s of ['home','away']) {
      if (line.includes(event[s].name)) { side = s; line = line.split(event[s].name)[1]; }
    }
    if (!side) continue;
    const player = /^\s*(.+?),\s+(.+?)\s+(Out|Doubtful|Questionable|Probable|Available)\b/.exec(line);
    if (!player) continue;
    updates.push(report(event, side, player[2]+' '+player[1], player[3]==='Available'?'in':player[3].toLowerCase(), at, published,
      {name:'Official NBA injury report',url}, { authority:'league', confirmed:['Out','Available'].includes(player[3]), gameSpecific:true }));
  }
  return updates;
}

export function articleReports(event, article, at, publisher = 'NBA team news') {
  const published = article.modified ?? article.date ?? article.published;
  if (!published || ms(published)>ms(at) || ms(published)<ms(event.start)-3*86400000) return [];
  const body = (article.contentStructured ?? []).map(p=>text(p.text ?? p.html)).join('\n') || text(article.contentFiltered ?? article.contentText ?? article.story ?? article.description);
  const title = article.title ?? article.headline ?? '';
  const full = title+' '+body;
  const date = easternDate(event.start), [month,day,year]=date.split('/');
  const taxonomy = Object.values(article.taxonomy?.games ?? {}).join(' ');
  const weekday = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'long'}).format(new Date(event.start));
  const opponentMention = ['home','away'].every(s=>full.toLowerCase().includes(event[s].name.split(' ').at(-1).toLowerCase()));
  const sameGame = taxonomy.includes(date) || (opponentMention && full.includes(weekday) &&
    easternDate(ms(article.date??article.published)+(/tomorrow/i.test(full)?86400000:0))===date);
  if (!sameGame) return [];
  const source = {name:publisher,url:article.permalink ?? article.links?.web?.href};
  if (!source.url?.startsWith('https://')) return [];
  const updates=[];
  // Only explicit named availability statements enter the model. General hopes and historical absences stay as articles.
  const pattern=/([A-Z][a-zA-Z.’'-]+(?:\s+[A-Z][a-zA-Z.’'-]+){1,3})\s*(?:\([^)]*\))?\s*(?:[-–—]\s*)?(?:(will (?:be )?(?:available|play)|will (?:not play|be out)|is (?:available|out)|probable|questionable|doubtful|out)\b)/g;
  for(const match of body.matchAll(pattern)) {
    const player=match[1].trim(), statement=match[2].toLowerCase();
    const namedPlayers=Object.values(article.taxonomy?.players??{});
    if(namedPlayers.length && !namedPlayers.some(name=>slug(name)===slug(player))) continue;
    const side = ['home','away'].find(s=>Object.values(article.taxonomy?.teams??{}).includes(event[s].name) &&
      (body.includes(event[s].name.split(' ').at(-1)+': '+player) || full.includes(event[s].name+' guard '+player))) ??
      (Object.values(article.taxonomy?.teams??{}).length===1 ? ['home','away'].find(s=>Object.values(article.taxonomy.teams).includes(event[s].name)):undefined);
    if(!side) continue;
    const attribution=body.slice(Math.max(0,match.index-160),match.index+match[0].length+180);
    const explicit=/will |is /.test(statement), confirmed=explicit && /coach|team announced|team said|per coach/i.test(attribution);
    const status=/not play|be out|is out|^out$/.test(statement)?'out':/available|play/.test(statement)?(confirmed?'in':'probable'):statement;
    updates.push(report(event,side,player,status,at,published,source,{authority:confirmed?'team':'reporter',confirmed,gameSpecific:true,
      note:confirmed?(status==='in'?'Available per team or coach':'Out per team or coach'):'Reported status; confirmation pending',
      statementId:slug(player+' '+date+' '+status)}));
  }
  return updates;
}

export async function nbaAvailability(event, at, read = readSource) {
  const checks=[], updates=[];
  const run=async(name,url,task)=>{
    try {const rows=await task();updates.push(...rows);checks.push({name,url,checkedAt:at,ok:true,reports:rows.length});}
    catch {checks.push({name,url,checkedAt:at,ok:false});}
  };
  const season = Number(easternDate(event.start).slice(-4)) - (new Date(event.start).getUTCMonth()<8?1:0);
  const index='https://official.nba.com/nba-injury-report-'+season+'-'+String(season+1).slice(-2)+'-season/';
  await Promise.all([
    run('Official NBA injury report',index,async()=>{
      const html=await read(index);
      const links=[...html.matchAll(/href="(https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_[^"]+\.pdf)"/g)].map(x=>x[1]);
      const link=links.at(-1);if(!link)throw Error('Report directory unavailable');
      const {extractText}=await import('unpdf');
      const {text:content}=await extractText(await read(link,true),{mergePages:true});
      return officialReports(event,content,link,at);
    }),
    ...['home','away'].map(side=>{
      const team=event[side].name.split(' ').at(-1).toLowerCase();
      const url='https://www.nba.com/'+team+'/news';
      return run(event[side].name+' news',url,async()=>{
        const relevant=posts(nextData(await read(url))).filter(p=>Object.values(p.taxonomy?.games??{}).some(g=>g.includes(easternDate(event.start)))).slice(0,3);
        const articles=await Promise.all(relevant.map(async p=>nextData(await read(p.permalink)).pageObject??p));
        return articles.flatMap(p=>articleReports(event,p,at));
      });
    }),
    run('ESPN NBA newsroom','https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=50',async()=>{
      const data=JSON.parse(await read('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=50'));
      return (data.articles??[]).flatMap(p=>articleReports(event,p,at,'ESPN NBA news'));
    }),
    run('NBA.com news','https://www.nba.com/news',async()=>{
      const html=await read('https://www.nba.com/news');
      const links=[...new Set([...html.matchAll(/href="(\/news\/[^"?#]+)"/g)].map(x=>'https://www.nba.com'+x[1]))];
      const relevant=links.filter(url=>/return|injur|available|ruled-out|status/i.test(url)).slice(0,8);
      const results=await Promise.allSettled(relevant.map(async url=>articleReports(event,nextData(await read(url)).article??{},at,'NBA.com news')));
      return results.flatMap(r=>r.value??[]);
    })
  ]);
  return {updates,checks};
}
