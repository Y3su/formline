import {lineupState} from './lineup-impact.mjs';
import {e,ph,sourceLink} from '../views.mjs';
import {slug} from '../core/math.mjs';
import {playerCompetitions} from './player-sources.mjs';
import {playerGroups,sheetRoles} from './player-status.mjs';

const groups = {
  starter:'Confirmed starters', bench:'Named substitutes', available:'Available · role pending',
  out:'Confirmed out', omitted:'Not in matchday squad', unconfirmed:'Unconfirmed', unknown:'No match-specific update'
};
const when = time => time ? e(ph(time))+' PHT' : '';
const report = ({source,reportedAt,observedAt,note}) =>
  '<li>'+sourceLink(source)+(note?' · '+e(note):'')+
    (reportedAt?' · Reported '+when(reportedAt):'')+
    (observedAt?' · Observed '+when(observedAt):'')+'</li>';

// An official PDF can establish starters when the structured sheet is delayed.
// It never establishes absences, because this reader does not parse the bench.
function displayTeam(data,side){
  const team=data?.playerChecks?.[side],watch=data?.lineupWatch,r=watch?.report;
  const state=lineupState(data);
  if(state.conflict)return team?{...team,sheet:undefined}:team;
  if(!team||team.sheet||!state.confirmed)return team;
  if(!r?.official){
   const x=state.confirmed;
   return {...team,sheet:{source:x.source,observedAt:x.at,publishedAt:x.at,complete:false,
     players:x.names[side==='home'?0:1].map(name=>({id:'xi-'+slug(name),name,starter:true}))},
     sheetCheck:{...team.sheetCheck,status:'published',checkedAt:x.at,lastSuccessAt:x.at}};
  }
  return {...team,sheet:{source:r.source,observedAt:r.observedAt,publishedAt:r.sourceUpdatedAt,complete:false,
    players:r.names[side==='home'?0:1].map(name=>({id:'pdf-'+slug(name),name,starter:true}))},
    sheetCheck:{...team.sheetCheck,status:watch.status,attemptedAt:watch.attemptedAt,
      checkedAt:watch.checkedAt,lastSuccessAt:watch.lastSuccessAt}};
}

export function forecastLineups(event,data){
  if(!playerCompetitions[event.league])return '';
  const list=rows=>rows.map(row=>e(row.name)).join(', ');
  const teams=['home','away'].map(side=>{
    const team=displayTeam(data,side);
    const rows=playerGroups(team,(data?.updates??[]).filter(row=>row.side===side));
    const confirmed=rows.filter(row=>row.group==='starter');
    const projected=team?.sheet?[]:rows.filter(row=>row.projected&&!row.reportedOut&&row.group!=='out');
    const out=rows.filter(row=>row.group==='out');
    const reported=rows.filter(row=>row.reportedOut);
    const listed=confirmed.length?confirmed:projected;
    const source=confirmed.length ? team.sheet.source : listed[0]?.sources.find(item=>item.note==='Reported lineup')?.source;
    return '<section><h3>'+e(event[side].name)+'</h3>'+
      '<p class="forecast-lineup-state">'+(confirmed.length?'Confirmed starters':projected.length?'Projected · unconfirmed':'Lineup pending')+'</p>'+
      (listed.length?'<p class="forecast-lineup-names">'+list(listed)+'</p>':'')+
      (source?'<p class="forecast-lineup-source">'+sourceLink(source)+'</p>':'')+
      (out.length?'<p class="forecast-lineup-out"><strong>Confirmed out</strong> · '+list(out)+'</p>':'')+
      (reported.length?'<p class="forecast-lineup-out"><strong>Reported out</strong> · '+list(reported)+'</p>':'')+'</section>';
  }).join('');
  return '<section class="forecast-lineups" aria-labelledby="forecast-lineups-title"><div class="forecast-lineup-heading">'+
    '<h2 id="forecast-lineups-title">Starting lineups</h2><button type="button" class="button small" data-action="jump-player-status">'+
    'Full player status</button></div><div class="forecast-lineup-teams">'+teams+'</div></section>';
}

function checkInfo(team,club,failure){
  if(!team)return '<p class="source-line">'+(failure?'Player sources could not be checked.':'Waiting for player sources.')+'</p>';
  const {roster,sheet,rosterCheck,sheetCheck}=team;
  const lineup=sheetCheck.status==='failed' ? 'Team-sheet check failed'+(sheet?' · showing last verified sheet':'') :
    sheetCheck.status==='pending'&&sheet ? 'Latest check returned no team sheet · showing last verified sheet' :
    sheet ? (sheet.complete?'Official starters and substitutes published':'Official starting XI published · bench coverage partial') :
    'Official team sheet pending';
  const rosterStatus=rosterCheck.status!=='published'?' · official roster check incomplete':'';
  return '<p class="source-line">'+(roster?sourceLink(roster.source)+' · '+e(roster.scope)+rosterStatus:'Roster coverage unavailable')+'</p>'+
    '<p class="source-line">'+e(lineup)+(sheet?' · '+sourceLink(sheet.source):'')+'</p>'+
    '<details class="match-disclosure" data-player-group="sources"><summary>Source checks</summary>'+
    [ ['Roster',rosterCheck],['Team sheet',sheetCheck],['Club news',club] ].map(([label,check])=>
      '<p class="source-line"><strong>'+label+'</strong> · '+(check?
        (check.attemptedAt?'Attempted '+when(check.attemptedAt):'')+
        (check.lastSuccessAt?' · Last successful '+when(check.lastSuccessAt):' · Successful check pending')+
        (check.reason?' · '+e(check.reason):''):'Coverage unavailable')+
        (label==='Roster'&&roster?.publishedAt?' · Published '+e(roster.publishedAt.slice(0,10)):'')+'</p>').join('')+
    '</details>';
}

export function playerStatusPanel(event,data,revisions=[],failure=null,id='player-status'){
  if(!playerCompetitions[event.league])return '';
  const markup=['home','away'].map(side=>{
    const team=displayTeam(data,side),updates=(data?.updates??[]).filter(row=>row.side===side);
    const previous=team?.previousSheet??revisions.filter(row=>Date.parse(row.at)<=Date.parse(data?.checkedAt))
      .map(row=>row.liveData?.playerChecks?.[side]?.sheet)
      .findLast(sheet=>sheet&&team?.sheet&&Date.parse(sheet.observedAt)<Date.parse(team.sheet.observedAt)&&
        sheetRoles(sheet)!==sheetRoles(team.sheet));
    const rows=playerGroups(team,updates,previous);
    const sections=Object.entries(groups).map(([key,label])=>{
      const group=rows.filter(row=>row.group===key);
      if(!group.length)return '';
      return '<details data-player-results data-player-group="'+side+'-'+key+'"'+(key==='starter'?' open':'')+
        '><summary>'+label+' <span data-player-count>'+group.length+'</span></summary><ul class="player-rows">'+
        group.map(row=>'<li data-player-name="'+e([row.name,...row.aliases].map(slug).join(' '))+'">'+
          '<strong>'+e(row.name)+'</strong>'+(row.reason?'<p>'+e(row.reason)+'</p>':'')+
          (row.change?'<p class="player-change">'+e(row.change.from)+' → '+e(row.change.to)+' · '+when(row.change.at)+'</p>':'')+
          (row.sources.length&&key!=='unknown'?'<ul class="source-line player-evidence">'+row.sources.map(report).join('')+'</ul>':'')+
          '</li>').join('')+'</ul></details>';
    }).join('');
    const club=data?.clubChecks?.find(c=>c.side===side);
    return '<section class="player-team" aria-labelledby="'+id+'-'+side+'"><h3 id="'+id+'-'+side+'">'+e(event[side].name)+'</h3>'+
      checkInfo(team,club,failure)+sections+'</section>';
  }).join('');
  return '<section class="card card-pad player-status" id="'+id+'" data-player-event="'+e(event.id+'|'+event.start)+'" aria-labelledby="'+id+'-heading">'+
    '<h2 id="'+id+'-heading" tabindex="-1">Player status</h2>'+
    (failure?'<p class="source-line">Refresh failed '+when(failure)+' · last verified reports shown where available.</p>':'')+
    '<search><label for="'+id+'-filter">Find a player</label><input class="text-input" type="search" id="'+id+
    '-filter" name="player" autocomplete="off" spellcheck="false" data-player-filter></search>'+
    '<p class="source-line" data-player-search-status role="status"></p><div class="player-teams">'+markup+'</div></section>';
}

function filter(section,input){
  const term=slug(input.value);
  let found=0;
  for(const group of section.querySelectorAll('[data-player-results]')){
    if(term&&!('beforeSearch' in group.dataset))group.dataset.beforeSearch=String(group.open);
    const result=[...group.querySelectorAll('[data-player-name]')].filter(row=>{
      row.hidden=Boolean(term&&!row.dataset.playerName.includes(term));
      return !row.hidden;
    });
    found+=result.length;
    group.hidden=Boolean(term&&!result.length);
    group.querySelector('[data-player-count]').textContent=result.length;
    if(term&&!group.hidden)group.open=true;
    else if(!term&&'beforeSearch' in group.dataset){
      group.open=group.dataset.beforeSearch==='true';
      delete group.dataset.beforeSearch;
    }
  }
  section.querySelector('[data-player-search-status]').textContent=term ?
    (found ? found+(found===1?' player found':' players found') : 'No players found') : '';
}

export function rememberPlayerStatus(root){
  const el=root?.querySelector('[data-player-event]');
  if(!el)return null;
  const input=el.querySelector('[data-player-filter]');
  const open=[...el.querySelectorAll('[data-player-group]')].map(d=>[d.dataset.playerGroup,
    'beforeSearch' in d.dataset?d.dataset.beforeSearch==='true':d.open]);
  return {id:el.dataset.playerEvent,query:input.value,open,focused:input===document.activeElement,
    selection:[input.selectionStart,input.selectionEnd]};
}

export function connectPlayerStatus(root,saved){
  const el=root?.querySelector('[data-player-event]');
  if(!el)return;
  const input=el.querySelector('[data-player-filter]');
  input.addEventListener('input',()=>filter(el,input));
  if(saved?.id!==el.dataset.playerEvent)return;
  const open=new Map(saved.open);
  for(const group of el.querySelectorAll('[data-player-group]'))if(open.has(group.dataset.playerGroup))group.open=open.get(group.dataset.playerGroup);
  input.value=saved.query;
  if(input.value)filter(el,input);
  if(saved.focused){input.focus({preventScroll:true});input.setSelectionRange(...saved.selection);}
}
