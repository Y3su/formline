import { DAYS, HOURS } from './math.mjs';

export const TEAM_HISTORY_WINDOW = 30;
const priorWeight = 12;
const minClubMatches = 4;
const recentDays = 540;
const time = value=>Date.parse(value);

function validBefore(rows, at) {
  return rows.filter(row=>Array.isArray(row[5])&&time(row[2])+6*HOURS<=at);
}

export function competitionOpeningRate(history,league,at) {
  const rows=validBefore(history.competitions[league]?.rows??[],time(at));
  const early=rows.filter(row=>row[5].length).length;
  return { n:rows.length, early, rate:rows.length?early/rows.length:null };
}

function priorRates(rows) {
  if (!rows.length) return null;
  const counts=[0,0];
  for (const row of rows) {
    counts[0]+=Number(row[5].some(([team])=>team===row[3]));
    counts[1]+=Number(row[5].some(([team])=>team===row[4]));
  }
  return counts.map(n=>(n+0.7)/(rows.length+10));
}

function clubRates(rows, id, venue, at, base) {
  const matches=rows.filter(row=>(row[3]===id||row[4]===id)&&at-time(row[2])<=recentDays*DAYS)
    .toSorted((a,b)=>time(b[2])-time(a[2])).slice(0,TEAM_HISTORY_WINDOW);
  if(matches.length<minClubMatches)return null;
  let played=0, scored=0, conceded=0;
  for (const row of matches) {
    const home=row[3]===id;
    const w=(home===venue?1:0.55)*2**(-(at-time(row[2]))/(240*DAYS));
    played+=w;
    scored+=w*Number(row[5].some(([team])=>team===id));
    conceded+=w*Number(row[5].some(([team])=>team!==id));
  }
  return { n:matches.length, score:(scored+priorWeight*base[venue?0:1])/(played+priorWeight),
    concede:(conceded+priorWeight*base[venue?1:0])/(played+priorWeight),observedTo:matches[0][2] };
}

export function teamOpeningInputs(history,league,event,at) {
  const cutoff=time(at);
  if (!Number.isFinite(cutoff) || !(cutoff<time(event.start))) return null;
  const rows=validBefore(history.competitions[league]?.rows??[],cutoff);
  const rates=priorRates(rows);
  if (!rates) return null;
  const IDs=[String(event.home),String(event.away)];
  const teams=IDs.map((id,i)=>clubRates(rows,id,i===0,cutoff,rates));
  if (teams.some(team=>team===null)) return null;
  const features=[(teams[0].score+teams[1].score)/(rates[0]+rates[1])-1,
    (teams[0].concede+teams[1].concede)/(rates[0]+rates[1])-1];
  const domestic={ features:[0,0],teams:[null,null] };
  if(league==='uefa.champions') for (const [i,id] of IDs.entries()) {
    const possibilities=Object.entries(history.competitions).filter(([key])=>key!==league).flatMap(([key,competition])=>{
      if (competition.teams&&!competition.teams.includes(id)) return [];
      const prior=validBefore(competition.rows,cutoff);
      if (!prior.some(row=>row[3]===id||row[4]===id))return [];
      const rate=priorRates(prior);
      const values=rate&&clubRates(prior,id,i===0,cutoff,rate);
      return values?[{key,rate,values}]:[];
    });
    if(possibilities.length!==1)continue;
    const [{key,rate,values}]=possibilities;
    domestic.teams[i]={league:key,...values};
    domestic.features[0]+=0.5*(values.score/rate[i]-1);
    domestic.features[1]+=0.5*(values.concede/rate[1-i]-1);
  }
  return { teams, features, domestic };
}

export function teamOpeningProbability(average,features,weights) {
  const adjustment=weights.reduce((sum,weight,i)=>sum+weight*features[i],0);
  if(adjustment===0)return average;
  const p=Math.max(0.001,Math.min(0.999,average));
  return 1/(1+Math.exp(-(Math.log(p/(1-p))+adjustment)));
}
