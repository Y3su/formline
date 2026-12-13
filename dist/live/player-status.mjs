import { ms, slug } from '../core/math.mjs';

const sides=['home','away'];
const at = row => row.sourceUpdatedAt??row.publishedAt??row.observedAt??row.at;
const names = player => [player.name,...(player.aliases??[])].map(slug).filter(Boolean);
export const sheetRoles = sheet => JSON.stringify([sheet?.complete,sheet?.players.map(p=>[p.id,slug(p.name),p.starter]).sort()]);

export function mergePlayerChecks(previous, next){
  if(!next)return previous??null;
  return Object.fromEntries(sides.map(side=>{
    const entry=next[side], old=previous?.[side];
    if(!old||!entry)return [side,entry??old];
    const roster=old.roster?.verified&&(!entry.roster?.verified||ms(old.roster.observedAt)>ms(entry.roster.observedAt))?
      old.roster:entry.roster??old.roster;
    const sheet=entry.sheet && (!old.sheet || ms(entry.sheet.observedAt)>=ms(old.sheet.observedAt)) ?
      (sheetRoles(entry.sheet)===sheetRoles(old.sheet)?old.sheet:entry.sheet) : old.sheet;
    return [side,{...entry,roster,sheet,preview:entry.preview??old.preview,
      previousSheet:sheet!==old.sheet?old.sheet??null:old.previousSheet,
      rosterCheck:{...entry.rosterCheck,
        lastSuccessAt:roster?.verified?roster.observedAt:entry.rosterCheck.lastSuccessAt??old.rosterCheck?.lastSuccessAt},
      sheetCheck:{...entry.sheetCheck,lastSuccessAt:entry.sheetCheck.lastSuccessAt??old.sheetCheck?.lastSuccessAt}}];
  }));
}

function tokens(value){
  return String(value??'').normalize('NFKD').replace(/\p{Mark}/gu,'').toLowerCase()
    .replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(Boolean);
}

export function findPlayer(players,select){
  const id=select.id&&players.find(p=>p.id&&p.id===select.id);
  if(id)return id;
  const keys=names(select);
  const exact=players.filter(p=>names(p).some(n=>keys.includes(n)));
  if(exact.length)return exact.length===1?exact[0]:null;
  const words=[select.name,...(select.aliases??[])].map(tokens).filter(w=>w.length>=2 || w[0]?.length>=4);
  const similar=players.filter(p=>[p.name,...(p.aliases??[])].some(name=>{
    const other=tokens(name);
    return other.length>0&&words.some(list=>list.every(word=>other.includes(word))||
      (other.length>=2||other[0].length>=4)&&other.every(word=>list.includes(word)));
  }));
  return similar.length===1?similar[0]:null;
}

export function officialLineups(event, players, updates=[]){
  return sides.flatMap(side=>{
    const sheet=players?.[side]?.sheet;
    if(!sheet)return [];
    const reported=updates.filter(r=>r.type==='availability'&&r.side===side).map(r=>({name:r.player}));
    return [{id:event.id+':official-lineup:'+side,eventId:event.id,type:'lineup',side,confirmed:true,
      gameSpecific:true,authority:'league',officialSheet:true,complete:sheet.complete,at:sheet.observedAt,observedAt:sheet.observedAt,
      source:sheet.source,players:sheet.players.map(p=>({...p,name:findPlayer(reported,p)?.name??p.name}))}];
  });
}

const evidence = row => row.evidence?.length ? row.evidence : [row];
const confirmed = row => row.gameSpecific===true&&row.confirmed===true;
const isOut = row => ['out','suspended'].includes(row.status);
const asEvidence = (value,note) => value?.source ? {
  source:value.source,reportedAt:value.sourceUpdatedAt??value.publishedAt??null,observedAt:value.observedAt??value.at,note
} : null;
const rowEvidence = (reports,note) => reports.map(row=>asEvidence(row,row.note??note)).filter(Boolean);

export function playerGroups(team,updates=[],previousSheet=null){
  const sheet=team?.sheet, roster=team?.roster;
  let projections=updates.filter(row=>row.type==='lineup'&&!row.officialSheet).flatMap(row=>
    row.players.filter(p=>p.starter).map(p=>({...p,report:row})));
  const reports=updates.filter(row=>row.type==='availability');
  if(team?.preview){
    const preview=team.preview;
    for(const name of preview.absences)reports.push({...preview,player:name,status:'out',note:'Reported out in UEFA preview'});
    if(!sheet&&preview.starters.length){
      projections=preview.starters.map(name=>({name,report:preview}));
    }
  }
  const players=(roster?.players??[]).map(p=>({...p,registered:true,news:[]}));
  const add=(select,values)=>{
    const player=findPlayer(players,select);
    if(player){Object.assign(player,values(player));return player;}
    const created={...select,news:[],...values({news:[]})};
    players.push(created);
    return created;
  };
  let unmatched=0;
  for(const p of sheet?.players??[]){
    if(!findPlayer(players,p)?.registered)unmatched++;
    add(p,()=>({selection:p}));
  }
  for(const p of previousSheet?.players??[])add(p,()=>({previousSelection:p}));
  for(const row of reports)add({name:row.player},p=>({news:[...p.news,row]}));
  for(const p of projections){
    // IDs in ESPN and official competition feeds belong to different namespaces.
    add({name:p.name},()=>({projection:p.report}));
  }
  const idsVerified=roster?.players.every(p=>p.id);
  const omitted=sheet?.complete&&roster?.verified&&(idsVerified||unmatched===0);
  return players.map(player=>{
    const all=player.news.flatMap(evidence);
    const latestBySource=[...new Map(all.toSorted((a,b)=>ms(at(a))-ms(at(b))).map(r=>[r.source?.url??r.id,r])).values()];
    const official=latestBySource.filter(confirmed).sort((a,b)=>ms(at(b))-ms(at(a)));
    const positive=official.find(row=>!isOut(row)&&['in','starter'].includes(row.status));
    const out=official.find(isOut);
    const conflict=positive&&out&&Math.abs(ms(at(positive))-ms(at(out)))<=86400000&&
      !official[0].resolvesConflict;
    const absences=conflict?[]:out&&(!positive||ms(at(out))>ms(at(positive)))?[out]:[];
    const selected=player.selection;
    const selectionConflict=selected&&out&&ms(at(out))>=ms(sheet.observedAt)&&
      (!positive||ms(at(out))>=ms(at(positive)));
    let group='unknown', reason, sources=[];
    if(selectionConflict || (!selected && conflict)){
      group='unconfirmed';reason='Current reports disagree';
      sources=rowEvidence([positive,out].filter(Boolean),'Match-specific availability');
      if(selected)sources.unshift(asEvidence(sheet,selected.starter?'Starting XI':'Named substitute'));
    }else if(selected){
      group=selected.starter?'starter':'bench';sources=[asEvidence(sheet,selected.starter?'Starting XI':'Named substitute')];
    }else if(absences.length){
      group='out';reason=absences[0].note??(absences[0].status==='suspended'?'Suspended':'Ruled out');
      sources=rowEvidence(absences);
      if(omitted&&player.registered)sources.push(asEvidence(sheet,'Absent from complete official team sheet'));
    }else if((omitted&&player.registered&&!player.loan)||(sheet?.complete&&player.previousSelection)){
      group='omitted';reason='Reason unreported';sources=[asEvidence(sheet,'Absent from complete official team sheet')];
      if(isOut(latestBySource[0]??{})){
        reason='Reported out';
        sources.push(...rowEvidence([latestBySource[0]]));
      }
    }else if(positive){
      group='available';sources=rowEvidence([positive],'Cleared to play');
    }else if(player.news.length||player.projection){
      group='unconfirmed';
      reason=player.projection?'Reported in a provisional lineup':latestBySource[0]?.status==='out'?
        'Reported out · confirmation pending':'Match report awaiting confirmation';
      sources=rowEvidence(latestBySource);
      if(player.projection)sources.push(asEvidence(player.projection,'Reported lineup'));
    }else if(player.registered){
      sources=[asEvidence(roster,roster.verified?'Published roster':'Reported club roster')];
    }
    let change;
    if(previousSheet&&sheet&&sheetRoles(previousSheet)!==sheetRoles(sheet)){
      const before=findPlayer(previousSheet.players,selected??player);
      const previousRole=before?(before.starter?'Starter':'Named substitute'):previousSheet.complete?'Omitted':null;
      const role=selected?(selected.starter?'Starter':'Named substitute'):sheet.complete?'Omitted':null;
      if(previousRole&&role&&previousRole!==role)change={from:previousRole,to:role,at:sheet.observedAt};
    }
    return {name:selected?.name??player.name,aliases:[player.name,...(player.aliases??[]),...(selected?.aliases??[])],
      group,reason,sources:sources.filter(Boolean),change,projected:Boolean(player.projection),
      reportedOut:['unconfirmed','omitted'].includes(group)&&!conflict&&!selectionConflict&&isOut(latestBySource[0]??{})};
  }).sort((a,b)=>a.name.localeCompare(b.name));
}
