const calendar = 'https://stadiro.com/leagues/basketball/philippines/mpbl/';
const resultsPage = calendar + 'results/';
const pbaSchedule = 'https://pba.ph/schedule';
const boardUrl = 'https://1xbet-ph-mobi.com/en/line/basketball/1718899-philippines-mpbl';
const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const day = 86400000;
const phOffset = 8 * 3600000;

function decode(value) {
  return value.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').trim();
}
function team(name) {
  return {
    id: name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),
    name, ...(name === 'Abra Weavers' ? {aliases:['Abra Solid North Weavers','Abra Solid North']} : {})
  };
}
function requirePage(html, url) {
  if (!html.includes('<link rel="canonical" href="' + url + '"')) throw Error('Unrecognized schedule page for ' + url);
}
export function mpblCalendar(html, checkedAt) {
  requirePage(html,calendar);
  const rows = [];
  for (const [row] of html.matchAll(/<li data-m="[^"]+"[^>]*>[\s\S]*?<\/li>/g)) {
    const start = row.match(/data-ko="([^"]+)"/)?.[1];
    const path = row.match(/href="(\/matches\/basketball\/philippines\/mpbl\/[^"]+)"/)?.[1];
    const sides = [...row.matchAll(/href="\/teams\/basketball\/philippines\/[^"]+">([^<]+)<\/a>/g)].map(m=>team(decode(m[1])));
    if (!path || sides.length !== 2 || !Number.isFinite(Date.parse(start))) continue;
    const declaredDay=path.match(/\/mpbl\/(\d{4}-\d\d-\d\d)\//)?.[1];
    const localDay=new Date(Date.parse(start)+phOffset).toISOString().slice(0,10);
    if(declaredDay && declaredDay!==localDay)continue;
    const [home,away] = sides;
    rows.push({id:'mpbl-' + start.slice(0,10) + '-' + home.id + '-' + away.id,
      home,away,start:new Date(start).toISOString(),source:new URL(path,calendar).href,checkedAt});
  }
  if (!rows.length) throw Error('No dated MPBL games recognized.');
  return rows;
}
export function mpblResults(html, calendarRows, checkedAt) {
  requirePage(html,resultsPage);
  const indexed = new Map(calendarRows.map(r=>[r.id,r])), rows = new Map();
  for (const [row] of html.matchAll(/<li class="rs-row">[\s\S]*?<\/li>/g)) {
    const homeName = row.match(/class="rs-t rs-th[^"]*"><span>([^<]+)<\/span>/)?.[1];
    const awayName = row.match(/class="rs-t rs-ta[^"]*">[\s\S]*?<span>([^<]+)<\/span><\/span>/)?.[1];
    const score = [...row.matchAll(/<b class="rs-[ha]s[^"]*">(\d+)<\/b>/g)].map(m=>Number(m[1]));
    const date = row.match(/<\/span>(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})<\/span>/);
    if (!date || !homeName || !awayName || score.length !== 2 || score[0] === score[1] || Math.min(...score) === 0) continue;
    const month = monthNames.indexOf(date[2]);
    if (month < 0) continue;
    const dateLabel = [date[3],String(month+1).padStart(2,'0'),date[1].padStart(2,'0')].join('-');
    const home=team(decode(homeName)),away=team(decode(awayName));
    const id = 'mpbl-'+dateLabel+'-'+home.id+'-'+away.id;
    // A date-only result becomes usable at the end of its Philippine calendar day.
    const dayEnd = Date.parse(dateLabel+'T23:59:59+08:00');
    if (dayEnd >= Date.parse(checkedAt)) continue;
    const exact = indexed.get(id);
    const path = row.match(/href="(\/matches\/basketball\/philippines\/mpbl\/[^"]+)"/)?.[1];
    rows.set(id,{id,home,away,start:exact?.start ?? new Date(dayEnd).toISOString(),
      timePrecision:exact?'minute':'date',resultAvailableBy:new Date(dayEnd).toISOString(),
      scores:score,source:path ? new URL(path,calendar).href : resultsPage,checkedAt});
  }
  if (!rows.size) throw Error('No MPBL final scores recognized.');
  return [...rows.values()].sort((a,b)=>a.start.localeCompare(b.start));
}
export function pbaNextScheduled(html, checkedAt) {
  if (!/Philippine Basketball Association/.test(html)) throw Error('Unrecognized PBA schedule.');
  const today = new Date(Date.parse(checkedAt)+phOffset);
  const match = html.match(/class="schedule-day">[\s\S]*?<h2[^>]*>(Sun|Mon|Tue|Wed|Thu|Fri|Sat), ([A-Z][a-z]{2}) (\d+)<\/h2>[\s\S]*?class="schedule-time-venue[^"]*">\s*<p[^>]*>(\d+):(\d+) (AM|PM)<\/p>[\s\S]*?class="schedule-teams[^"]*">[\s\S]*?<p class="ms-3">([^<]+)<\/p>[\s\S]*?<p class="ms-3">([^<]+)<\/p>/);
  if (!match) return null;
  const [,weekday,month,dd,hh,mm,ampm,home,away]=match;
  const year=today.getUTCFullYear(), monthIndex=monthNames.indexOf(month);
  if (monthIndex<0) return null;
  for (const y of [year-1,year,year+1]) {
    const localDate=Date.UTC(y,monthIndex,Number(dd));
    if (['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(localDate).getUTCDay()] !== weekday) continue;
    const start=localDate+((Number(hh)%12+(ampm==='PM'?12:0))*60+Number(mm))*60000-phOffset;
    if(start< Date.parse(checkedAt)-day || start>Date.parse(checkedAt)+183*day) continue;
    return {home,away,start:new Date(start).toISOString(),source:pbaSchedule,checkedAt};
  }
  return null;
}
async function page(url,fetcher) {
  const response=await fetcher(url,{signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error(url+' HTTP '+response.status);
  return {html:await response.text(),checkedAt:new Date().toISOString()};
}
export async function loadDomestic(fetcher=fetch) {
  const [schedule,results,pba]=await Promise.allSettled([calendar,resultsPage,pbaSchedule].map(url=>page(url,fetcher)));
  const data={competitions:[],domesticModelFixtures:{MPBL:[]},domesticModelResults:{MPBL:[]},checks:[]};
  if (schedule.status==='fulfilled') {
    const {html,checkedAt}=schedule.value, now=Date.parse(checkedAt);
    let rows=[];
    try{rows=mpblCalendar(html,checkedAt);}catch(error){data.checks.push({source:calendar,lastAttempt:checkedAt,error:error.message});}
    const end=Math.floor((now+phOffset)/day)*day-phOffset+8*day;
    const active=rows.filter(r=>Date.parse(r.start)>now && Date.parse(r.start)<end);
    data.domesticModelFixtures.MPBL=active;
    data.competitions.push({id:'ph-basketball-1718899',sport:'basketball',country:'Philippines',name:'Philippines. MPBL',url:boardUrl,
      scheduleUrl:calendar, sourceName:'Stadiro · MPBL schedule',checkedAt,fixtures:active.map(r=>({
        id:r.id,home:r.home.name,away:r.away.name,aliases:[...(r.home.aliases??[]),...(r.away.aliases??[])],start:r.start,
        url:r.source,sourceName:'Stadiro · MPBL schedule',checkedAt,sourceUpdatedAt:null,quotes:[]}))});
    data.checks.push({league:'MPBL',kind:'fixtures',source:calendar,checkedAt,fee:'Public schedule, no key',count:active.length});
    if(results.status==='fulfilled'){
      const r=results.value;
      try{data.domesticModelResults.MPBL=mpblResults(r.html,rows,r.checkedAt);}catch(error){data.checks.push({source:resultsPage,lastAttempt:r.checkedAt,error:error.message});}
      data.checks.push({league:'MPBL',kind:'results',source:resultsPage,checkedAt:r.checkedAt,count:data.domesticModelResults.MPBL.length});
    }
  }
  if(pba.status==='fulfilled'){
    const {html,checkedAt}=pba.value;
    data.checks.push({league:'PBA',kind:'fixtures',source:pbaSchedule,checkedAt,fee:'Public league schedule, no key',nextScheduled:pbaNextScheduled(html,checkedAt)});
  }
  for (const [url,result] of [[calendar,schedule],[resultsPage,results],[pbaSchedule,pba]]) {
    if(result.status==='rejected')data.checks.push({source:url,lastAttempt:new Date().toISOString(),error:String(result.reason)});
  }
  return data;
}
