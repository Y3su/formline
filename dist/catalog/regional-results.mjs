export const regions={
  'esp.3a':['Primera Federación · Grupo I','2282697-spain-primera-division-rfef-group-1','i'],
  'esp.3b':['Primera Federación · Grupo II','2282698-spain-primera-division-rfef-group-2','ii'],
  'ita.3a':['Serie C · A','2616356-italy-serie-c-group-a','Group A',109,'italian-serie-c'],
  'ita.3b':['Serie C · B','2616244-italy-serie-c-group-b','Group B',109,'italian-serie-c'],
  'ita.3c':['Serie C · C','2616243-italy-serie-c-group-c','Group C',109,'italian-serie-c'],
  'fra.3':['Ligue 3','3063164-france-ligue-3','League',142,'french-ligue-3'],
  'ned.3':['Tweede Divisie','2019807-netherlands-tweede-divisie','League',988,'netherlands-tweede-divisie']
};
export function regionURL(id,year){
  const [,,group,code,slug]=regions[id];
  if(!code)return 'https://as.com/resultados/futbol/primera_rfef/'+year+'_'+(year+1)+'/jornada/grupos_'+group+'/';
  if(code===142)return 'https://www.scorestv.com/fr/championnat/french-ligue-3-142/calendrier';
  return 'https://www.scorestv.com/en/league/'+slug+'-'+code+'/fixtures';
}
export function regionRows(html,id,year){
  const [,,group,code,slug]=regions[id];
  const source=regionURL(id,year),rows=new Map();
  const add=row=>{
    const date=Date.parse(row.start);
    if(date>=Date.UTC(year,6)&&date<Date.UTC(year+1,6)&&row.home.id!==row.away.id&&row.home.name&&row.away.name)
      rows.set(row.id,{...row,source});
  };
  if(!code){
    for(const part of html.split('<li class="a_sc_l_it"').slice(1)){
      const block=part.split('</li>')[0];
      const fields=Object.fromEntries([...block.matchAll(/data-([a-z-]+)="([^"]+)"/g)].map(m=>m.slice(1)));
      if(fields.competition!=='primera_rfef'||fields['country-name']!=='Spain'||fields.sport!=='football'||
        block.match(/class="a_sc_gp">Grupo ([iI]+)</)?.[1].toLowerCase()!==group||!fields.id||!fields.datetime?.endsWith('Z'))continue;
      const score=block.match(/class="a_sc_gl">.*?(\d+) - (\d+)\s*</);
      if(score?!block.includes('>Finalizado<'):!block.includes('class="a_sc_hr"')||block.includes('class="a_sc_st"'))continue;
      const team=side=>({id:'as-'+fields['team-'+side+'-id'],name:fields['team-'+side+'-name']});
      if(!fields['team-home-id']||!fields['team-away-id'])continue;
      add({id:'as-'+fields.id,home:team('home'),away:team('away'),start:fields.datetime,scores:score?[+score[1],+score[2]]:undefined});
    }
  }else{
    for(const [json] of html.matchAll(/\{"id":\d+,"competition":\{[^{}]*\},"homeTeam":\{[^{}]*\},"awayTeam":\{[^{}]*\},"roundNum":[^{}]*\}/g)){
      const m=JSON.parse(json);
      if(m.competition.id!==code||m.competition.slug!==slug||m.competition.spor!=='FOOTBALL'||m.stageName!==group||
        !m.kickoffAt?.endsWith('Z')||!m.homeTeam.id||!m.awayTeam.id||m.homeTeam.virtual||m.awayTeam.virtual)continue;
      const final=m.status==='FINISHED'&&m.finishedConfirmed&&[m.homeScore,m.awayScore].every(Number.isInteger);
      if(!final&&(m.status!=='SCHEDULED'||m.phase!=='NOT_STARTED'))continue;
      const team=t=>({id:'stv-'+t.id,name:t.name});
      add({id:'stv-'+m.id,home:team(m.homeTeam),away:team(m.awayTeam),start:m.kickoffAt,
        scores:final?[m.homeScore,m.awayScore]:undefined});
    }
  }
  if(!rows.size)throw Error('Unverified competition or group');
  return [...rows.values()];
}
