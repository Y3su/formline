import {clockIds} from '../core/clock-audit.mjs';
import {readOpeningMatch} from '../core/opening-goal.mjs';
import {getPage} from '../catalog/discovery.mjs';
import {readJson} from './feed.mjs';
import {markets} from '../core/picks.mjs';
const plain=x=>x.replace(/<[^>]+>/g,' ').replace(/&nbsp;|\s+/g,' ').trim();
const choices={h2h:{1:'home',X:'draw',2:'away'},double:{'1X':'home','12':'either','X2':'away'},first:{1:'home',2:'away','No Goal':'none'},dnb:{1:'home',2:'away'}};
const names={'Match Winner':'h2h','Double Chance':'double','Draw No Bet':'dnb','Both Teams To Score':'btts','First Team To Score':'first','Total Goals':'total','First Half Goals':'half','Team 1 Total':'home','Team 2 Total':'away','Team 1 Clean Sheet':'cleanHome','Team 2 Clean Sheet':'cleanAway'};
export function detailQuotes(html,url,at){
 const list=[];
 for(const [,fragment] of html.matchAll(/<(?:section|article)\b[^>]*>([\s\S]*?)<\/(?:section|article)>/gi)){
  const heading=plain(fragment.match(/<h[2-5]\b[^>]*>(.*?)<\/h[2-5]>/is)?.[1]??'');
  const match=/^(First To Happen)\s*[-–:]?\s*Goal\s*5\s*(?:min(?:ute)?s?)$/i.test(heading);
  const title=heading.replace(/\s+\d+\.5$/,'');
  const market=match?'five':names[Object.keys(names).find(k=>k.toLowerCase()===title.toLowerCase())];
  if(!market)continue;
  const text=plain(fragment),line=/\s(\d+\.5)$/.exec(heading);
  if(/\b(?:including extra time|qualification|penalties|overtime)\b/i.test(text))continue;
  if(market==='five')continue; // Exact PH goal cutoff is not established by the points rule.
  if(market==='half'?!/first half/i.test(text):!/\b(?:regular time|90 minutes)\b/i.test(text))continue;
  if(['half','total','home','away'].includes(market)!==!!line)continue;
  const sides=choices[market]??(line?{Over:'over',Under:'under'}:{Yes:'yes',No:'no'});
  const buttons=[...fragment.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gis)];
  if(buttons.length!==Object.keys(sides).length)continue;
  const prices={};
  for(const [,,content] of buttons){
   const m=plain(content).match(/^(.+?)\s+(\d+(?:\.\d+)?)$/);
   const id=Object.keys(sides).find(k=>k.toLowerCase()===m?.[1]?.toLowerCase());
   if(id&&Number(m[2])>1)prices[sides[id]]=Number(m[2]);
  }
  if(Object.keys(prices).length!==buttons.length)continue;
  list.push({market,heading,line:line?+line[1]:undefined,rule:market==='half'?'first_half':'90_min',
   bookmaker:'1xBet Philippines',observedAt:at,checkedAt:at,sourceUrl:url,prices,
   status:/disabled|suspended|locked|closed/i.test(fragment)?'suspended':'observed'});
 }
 return list;
}
export async function pricesFor(f,fetcher,render){
 if(!f||f.independent||f.providerOrderReversed||!/^https:\/\/(?:1xbet-ph-mobi\.com|ph1xbet\.ph)\/en\/line\/football\/\d+-[^/]+\/\d+-/.test(f.url))return {};
 let extra=[],detail='unavailable',observedFive;
 try{
  const html=await getPage(f.url,fetcher,f.url,4200).catch(err=>{if(!render||err.retryAt)throw err;return render(f.url)});
  const match=html.replaceAll('\\"','"').match(/(?:["']?id["']?):(\d+),["']?constId["']?:\d+,[^{}]{0,160}?subGameName["']?:"First To Happen"/);
  if(match&&render&&/1xbet philippines/i.test(html)){
   const source=f.url.replace(/\/\d+-([^/]+)$/, '/'+match[1]+'-$1');
   const page=await render(source);
   if(page.includes(new URL(source).pathname))observedFive=renderedFive(page,source,new Date().toISOString());
  }
  if(html.includes(new URL(f.url).pathname)){
   extra=detailQuotes(html,f.url,new Date().toISOString());
   detail=extra.some(q=>q.market==='five')?'verified':'cutoff unverified';
  }
 }catch{}
 const all=[...(f.quotes??[]).map(q=>({...q,heading:q.market==='h2h'?'1 X 2':markets[q.market]+' '+(q.line??'')})),...extra];
 const quotes=all.filter(q=>q.sourceUrl===f.url&&q.bookmaker==='1xBet Philippines'&&all.filter(x=>x.market===q.market&&x.line===q.line).length===1);
 return {board:f.url,detail,quotes,observedFive};
}
export function finalResult(g,data,source,at,board){
 const c=data.header?.competitions?.[0];
 if(!c||String(c.id)!==g.provider||data.header.league?.slug!==g.code||
  Date.parse(c.date)!==Date.parse(g.start))return null;
 const teams=['home','away'].map(side=>c.competitors?.find(t=>t.homeAway===side));
 if(!teams.every((t,i)=>t&&String(t.id)===g.teams[i]))return null;
 const state=c.status?.type?.name;
 if(['STATUS_CANCELED','STATUS_CANCELLED','STATUS_POSTPONED'].includes(state))return {at,source,status:state==='STATUS_POSTPONED'?'Postponed':'Void'};
 if(!c.status?.type?.completed||state!=='STATUS_FULL_TIME'||(c.status.period!=null&&Number(c.status.period)!==2))return null;
 const score=teams.map(t=>/^\d+$/.test(String(t.score))?+t.score:NaN);
 if(score.some(isNaN))return null;
 const fixture={id:g.provider,start:g.start,home:g.teams[0],away:g.teams[1],score};
 // A missing period is common on ESPN. Require a regulation whistle or
 // corroboration by the independently fetched, fixture-matched final score.
 const matching=board?.status==='Final'&&board.source&&!String(board.source).includes('/summary')&&
  score.every((n,i)=>board.score?.[i]===n);
 if(board?.status==='Final'&&!score.every((n,i)=>board.score?.[i]===n))return null;
 const parsed=readOpeningMatch(data,matching?{...fixture,regulationBoard:true,status:state}:fixture);
 if(c.status.period==null&&!parsed)return null;
 const result={status:'Final',score,source,at};
 if(!parsed||data.keyEvents.some(p=>p.scoringPlay&&!([1,2].includes(p.period?.number))||p.scoringPlay&&/disallow|overturn|no goal/i.test(p.text??'')))return result;
 const goals=data.keyEvents.filter(p=>p.scoringPlay===true).sort((a,b)=>a.period.number-b.period.number||a.clock.value-b.clock.value);
 if(clockIds[g.code]&&goals[0]?.clock.value===300)return result;
 if(goals.length>1&&goals[0].clock.value===goals[1].clock.value&&goals[0].team.id!==goals[1].team.id)return result;
 return {...result,...(matching?{scoreSource:board.source}:{}),clock:true,early:!!parsed.openingGoals.length,seconds:goals[0]?.clock.value,
  first:!goals.length?'none':String(goals[0].team.id)===g.teams[0]?'home':'away',half:goals.filter(p=>p.period.number===1).length};
}
export async function resolveGame(g,profile,now){
 const row=profile.input.find(r=>String(r.id)===g.provider&&Date.parse(r.start)===Date.parse(g.start)&&
  String(r.home.id)===g.teams[0]&&String(r.away.id)===g.teams[1]&&r.scores);
 const board=row?{status:'Final',score:row.scores,source:row.source}:g.result;
 const source='https://site.api.espn.com/apis/site/v2/sports/soccer/'+g.code+'/summary?event='+g.provider;
 if(/^\d+$/.test(g.provider)){
  try{
   const data=await readJson(source,300000);
   const result=finalResult(g,data,source,new Date().toISOString(),board);
   if(result)return result;
  }catch{}
 }
 if(row)return {at:new Date(now).toISOString(),status:'Final',score:row.scores,half:row.half,source:row.source,
  ...(row.scores.every(x=>x===0)?{clock:true,early:false,first:'none',half:0}:{})};
 return null;
}
import observed from '../data/observed-ph.json' with {type:'json'};
export function capturedMarket(g,now=Date.now()){
 const match=observed.find(([code,id,h,a,t])=>g.code===code&&g.provider===id&&g.home===h&&g.away===a&&Date.parse(g.start)===Date.parse(t));
 if(!match)return null;
 const [,,,,start,path,sub,at,[home,draw,away],seen,[yes,no]]=match;
 if(!(Date.parse(seen)<Date.parse(start)&&Date.parse(at)<=Date.parse(seen)&&Date.parse(seen)<=now))return null;
 const board='https://1xbet-ph-mobi.com/en/line/football/'+path;
 const bookmaker='1xBet Philippines';
 return {board,observedFive:{at:seen,yes,no,source:board.replace(/\/\d+-([^/]+)$/, '/'+sub+'-$1'),bookmaker,heading:'First To Happen / To Happen In First 5 Minutes',rule:null},
  quotes:[{market:'h2h',rule:'90_min',heading:'Regular time / 1X2',bookmaker,observedAt:at,checkedAt:at,sourceUrl:board,status:'observed',prices:{home,draw,away}}]};
}
// A verified named option is weaker evidence than a verified settlement contract.
export function renderedFive(html,source,at){
 const text=plain(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''));
 if(!/1xbet philippines/i.test(text)||!text.includes('First To Happen'))return;
 const m=text.match(/To Happen In First 5 Minutes\s+Goal - Yes\s+(\d+(?:\.\d+)?)\s+Goal - No\s+(\d+(?:\.\d+)?)(?:\s|$)/i);
 if(!m||!(+m[1]>1&&+m[2]>1))return;
 return {at,source,yes:+m[1],no:+m[2],heading:'First To Happen / To Happen In First 5 Minutes',bookmaker:'1xBet Philippines',rule:null};
}
export function observationHistory(g,now=Date.now()){
 const capture=capturedMarket(g,now);
 if(!capture)return g;
 const at=capture.observedFive.at;
 const history=[];
 for(const v of g.history){
  const prior=history.at(-1);
  if(prior&&Date.parse(prior.at)<Date.parse(at)&&Date.parse(at)<Date.parse(v.at))history.push({...prior,...capture,at});
  if(Date.parse(v.at)<Date.parse(at))history.push(v);
  else history.push({...capture,...v,board:v.board??capture.board,observedFive:v.observedFive??capture.observedFive,quotes:v.quotes?.some(q=>q.market==='h2h')?v.quotes:[...capture.quotes,...(v.quotes??[])]});
 }
 if(history.length&&Date.parse(history.at(-1).at)<Date.parse(at))history.push({...history.at(-1),...capture,at});
 return {...g,history};
}
