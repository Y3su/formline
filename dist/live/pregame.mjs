import { ms, slug } from '../core/math.mjs';

export function contextInterval(start, now = Date.now()) {
  const remaining = ms(start) - now;
  if (remaining <= 20 * 60000) return 60000;
  if (remaining <= 90 * 60000) return Math.min(120000, remaining - 20 * 60000);
  return Math.min(300000, remaining - 90 * 60000);
}

const publication = row => ms(row.sourceUpdatedAt) || ms(row.observedAt ?? row.at);
const observation = row => ms(row.observedAt ?? row.at);
const key = row => [row.type, row.side, slug(row.player)].join('|');
const state = row => JSON.stringify([row.status, row.confirmed,row.formation, row.players?.map(p => slug(p.name)).sort(),
  row.playChance, row.minutes, row.impact, row.attackAdjustment, row.tempF, row.windMph,
  ...(row.officialSheet?[row.complete,row.players.map(p=>[p.id,p.starter]).sort()]:[])]);
const authority = row => row.gameSpecific && row.confirmed ? 4 : row.authority==='league' ? 3 : row.gameSpecific ? 2 : 1;
const evidence = row => row.evidence ?? [{...row}];

function clubResolution(all){
  const latestBySource=new Map();
  for(const record of all){
    const id=record.source?.url;
    const previous=latestBySource.get(id);
    if(!previous||publication(record)>publication(previous))latestBySource.set(id,record);
  }
  const reports=[...latestBySource.values()].sort((a,b)=>authority(b)-authority(a)||publication(b)-publication(a));
  const selected=reports[0];
  const opposing=reports.find(r=>r!==selected&&r.gameSpecific&&r.confirmed&&selected.gameSpecific&&selected.confirmed&&
    !(selected.resolvesConflict&&publication(selected)>publication(r))&&
    ['in','out'].includes(r.status)&&['in','out'].includes(selected.status)&&r.status!==selected.status&&
    Math.abs(publication(r)-publication(selected))<=24*3600000);
  return {...(opposing?{...selected,status:'questionable',confirmed:false,playChance:0.5,
    note:'Current match-specific reports disagree. Compare plays and sits forecasts.'}:selected),evidence:all};
}

export function currentReports(previous = [], incoming = [], cutoff = Infinity) {
  const reports = new Map();
  for (const row of [...previous, ...incoming]) {
    if (observation(row) > cutoff || publication(row) > cutoff) continue;
    // Older ESPN snapshots inferred confirmation from an expected starter count.
    const entry=row.type==='lineup' && row.source?.name==='ESPN matchup report' && !row.observedAt
      ? {...row,confirmed:false}:row;
    const id = key(entry), old = reports.get(id);
    if(old && entry.type==='availability' && (entry.gameSpecific || old.gameSpecific)) {
      const all=[...evidence(old),...evidence(entry)];
      const unique=[...new Map(all.map(r=>[JSON.stringify([r.source?.url,r.sourceUpdatedAt,r.status]),r])).values()];
      if(all.some(r=>r.clubReport)){
        reports.set(id,clubResolution(unique));
        continue;
      }
      const winner=authority(entry)>authority(old) || (authority(entry)===authority(old) && publication(entry)>publication(old))?entry:old;
      reports.set(id,{...winner,evidence:unique});
      continue;
    }
    if (old?.officialSheet && entry.type==='lineup' && !entry.officialSheet) continue;
    if (old && !(!old.officialSheet&&entry.officialSheet) &&
        (publication(entry) < publication(old) || (entry.type === 'lineup' && old.confirmed && !entry.confirmed))) continue;
    if (old && state(old)===state(entry)) {
      if (ms(entry.sourceUpdatedAt)>publication(old)) reports.set(id,{...old,sourceUpdatedAt:entry.sourceUpdatedAt,source:entry.source});
      continue;
    }
    reports.set(id, entry);
  }
  return [...reports.values()].sort((a, b) => key(a).localeCompare(key(b)));
}

export const reportsSignature = reports => JSON.stringify(reports.map(row => [key(row), state(row),
  row.evidence?.map(r=>[r.source?.url,r.status,r.sourceUpdatedAt])]));
export const favorite = forecast => {
  const choices = Object.entries(forecast.probability).sort((a, b) => b[1] - a[1]);
  return choices[0][1] - (choices[1]?.[1] ?? 0) < 0.0005 ? null : choices[0][0];
};

export function reportChanges(before, after) {
  if (!before || !after) return [];
  const previous = before.liveData.updates, current = after.liveData.updates;
  const favoriteChanged = favorite(before.forecast) !== favorite(after.forecast);
  const largeMove=Object.keys(after.forecast.probability).some(side=>
    Math.abs(after.forecast.probability[side]-(before.forecast.probability[side]??0))>=0.03);
  const changes=current.flatMap(row => {
    if (!['lineup','availability'].includes(row.type)) return [];
    const old = previous.find(item => key(item) === key(row));
    if (old && state(old) === state(row)) return [];
    const player = before.forecast.players?.[row.side]?.find(p => slug(p.name) === slug(row.player));
    const confirmedStarter = previous.some(u => u.type === 'lineup' && u.side === row.side && u.confirmed &&
      u.players.some(p => p.starter && slug(p.name) === slug(row.player)));
    const importantRole = confirmedStarter || player?.starter || row.role === 'QB' ||
      (before.liveData.event.sport === 'basketball' && (player?.minutes ?? 0) >= 25) ||
      (before.liveData.event.sport==='soccer'&&previous.some(u=>u.type==='lineup'&&u.side===row.side&&
        u.players.some(p=>p.starter&&slug(p.name)===slug(row.player))));
    const resolved = ['in', 'starter', 'out', 'suspended'].includes(row.status) && old?.status !== row.status;
    const keyChange = favoriteChanged || largeMove || (row.type === 'lineup' && row.confirmed) ||
      (resolved && (importantRole || (before.liveData.event.sport === 'tennis' && row.status === 'out')));
    return [{ row, old, keyChange }];
  });
  const from=before.forecast.openingGoal?.pressure,to=after.forecast.openingGoal?.pressure;
  if(to&&from&&to.clubs.some((c,i)=>c.source&&(c.source!==from.clubs[i].source||c.names.join('|')!==from.clubs[i].names.join('|')))){
    const club=to.clubs.find(c=>c.source);
    changes.push({row:{type:'opening-lineup',before:1-from.yes,after:1-to.yes,source:{name:'Starting lineup',url:club.source}},keyChange:true});
  }
  if (!changes.length && (favoriteChanged || largeMove)) {
    changes.push({row:{type:'forecast',source:after.liveData.sources?.[1]??after.liveData.event.source},keyChange:true});
  }
  return changes;
}
