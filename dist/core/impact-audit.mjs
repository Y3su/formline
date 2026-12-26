import {byProb,dayKey} from './picks.mjs';
import {lineupName} from './opening-goal.mjs';
const ms=Date.parse;
const same=(a,b)=>a.map(lineupName).sort().join('|')===b.map(lineupName).sort().join('|');
export function captureImpact(state,index,games,ranking,now){
 const fields=new Map(),at=new Date(now).toISOString();
 for(const g of new Map(games.map(g=>[g.id,g])).values()){
  const v=g.history.at(-1);
  if(g.missing||g.result||!(ms(g.start)>now&&ms(v?.at)<=now&&v.early?.yes>0&&v.early.yes<1))continue;
  const day=dayKey(g.start);
  if(!fields.has(day))fields.set(day,[]);
  fields.get(day).push({g,id:g.id,m:{p:1-v.early.yes}});
 }
 const ranks=new Map();
 for(const list of fields.values())list.sort(byProb).forEach(({id},i)=>ranks.set(id,i+1));
 const cache=state.impactCache??={};
 for(const id of Object.keys(cache))if(!index.has(id)||ms(index.get(id).start)<=now)delete cache[id];
 for(const [id,g] of index){
  if(!(ms(g.start)>now&&ms(g.start)<=now+72*3600000)||g.missing||g.result)continue;
  const r=state.records[id],c=r?.confirmed,v=g.history.at(-1);
  const p=ms(v?.at)<=now&&v.early?.yes>0&&v.early.yes<1?1-v.early.yes:null;
  const rank=ranks.get(id)??null,slots=ranking._daily?.[dayKey(g.start)];
  const lock=slots?.length&&!slots.some(s=>s.reconstructed||!(ms(s.at)<=now))?slots.find(s=>s.id===id)?.rank??0:null;
  const observation={at,p,rank,lock,revision:v?.at};
  if(r?.conflict)continue;
  if(!c){
   if(p!==null&&!v.confirmed){
    const history=cache[id]??=[];
    history.push(observation);
    if(history.length>24)history.splice(1,history.length-24);
   }
   continue;
  }
  if(!(ms(c.at)<=ms(c.saved)&&ms(c.saved)<=now))continue;
  const applied=p!==null&&!!v?.confirmed&&ms(v.at)<=now&&['home','away'].every((s,i)=>{
   const players=v.xi?.find(t=>t.side===s)?.players;
   return players?.length===11&&same(players,c.names[i]);
  });
  const audits=r.audits??=[];
  if(audits.at(-1)?.saved!==c.saved){
   const cutoff=Math.min(ms(c.at),ms(c.updated)||Infinity);
   const before=cache[id]?.findLast(x=>ms(x.at)<cutoff)??null;
   audits.push({saved:c.saved,confirmation:c.at,before,source:c.source});
   if(audits.length>5)audits.shift();
  }
  const a=audits.at(-1);
  if(applied)a.applied??=observation;
  a.currentMatch=applied;
  a.latest=observation;
 }
}
export function impactRows(a){
 const x=a.before,y=a.latest;
 const fmt=(s,fn)=>s==null?'Unavailable':fn(s);
 const make=(label,k,fn)=>{
  const left=fmt(x?.[k],fn),right=fmt(y?.[k],fn);
  return [label,left,right,left==='Unavailable'||right==='Unavailable'?'Incomplete':left===right?'Unchanged':'Changed'];
 };
 return [make('No goal before 05:00','p',p=>(100*p).toFixed(2)+'%'),
  make('Fair decimal odds','p',p=>(1/p).toFixed(2)),
  make('Live daily rank','rank',n=>'#'+n),
  make('Live Top 10','rank',n=>n<=10?'In':'Out'),
  make('Locked Top 10','lock',n=>n?'#'+n:'Out')];
}
