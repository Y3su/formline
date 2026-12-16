export const women = {
 'uefa.wchampions': ['19483','34275-uefa-champions-league-women','UEFA Women’s Champions League','UWCL',/^(league-phase|knockout-round-playoffs|quarterfinals|semifinals|final)$/],
 'eng.w.1': ['8097','316897-england-superleague-women','Women’s Super League','WSL',/^\d{4}-\d{2}-english-womens-super-league$/],
 'esp.w.1': ['20956','124885-spain-primera-division-women','Liga F','Liga F',/^\d{4}-\d{2}-spanish-liga-f$/],
 'aus.w.1': ['18992','2979441-australia-a-league-women','A-League Women','ALW'],
 'fra.w.1': ['20955','60859-france-ligue-1-women','Première Ligue','D1 Arkema'],
 'usa.nwsl': ['8301','190409-usa-nwsl-women','National Women’s Soccer League','NWSL'],
 'mex.w.1': ['23541','2306113-mexico-liga-mx-women','Liga MX Femenil','Liga MX Women',/^torneo-(apertura|clausura)$/],
 'ned.w.1': ['19945',null,'Vrouwen Eredivisie','Eredivisie Women',/^\d{4}-\d{2}-vrouwen-eredivisie$/,'Netherlands'],
 'can.w.nsl': ['23286',null,'Northern Super League','NSL',undefined,'Canada']
};
export const womenPhase=(id,slug)=>(women[id]?.[4]??/^regular-season$/).test(slug);
export const womensSchedules=Object.entries(women).filter(([,v])=>!v[1]).map(([profile,[,,name,alias,,country]])=>({
 id:'feed-soccer-'+profile,providerProfile:profile,name,country,aliases:[alias],sport:'soccer',gender:'Women',
 ageGroup:'Senior',reserve:false,format:'Team game',fixtures:[],listed:false,fixtureCoverage:'unknown',
 url:'https://www.espn.com/soccer/scoreboard/_/league/'+profile,sourceName:'ESPN '+name
}));
