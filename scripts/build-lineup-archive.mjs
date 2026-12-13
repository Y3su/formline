import fs from 'node:fs';
import {clockData} from '../dist/core/clock-data.mjs';
import {indexHistory} from '../dist/core/early-matchup.mjs';
import {lineupName} from '../dist/core/opening-goal.mjs';
import {sheetTime} from './lineup-replay.mjs';
const fixtures=indexHistory(clockData);
const aliases={
 Lillestrøm:'Lillestrom',Ajax:'Ajax Amsterdam',Atleti:'Atlético Madrid','B. Dortmund':'Borussia Dortmund','Bayern München':'Bayern Munich',
 'Bodø/Glimt':'Bodo/Glimt',Copenhagen:'F.C. København',Feyenoord:'Feyenoord Rotterdam',Frankfurt:'Eintracht Frankfurt',
 Inter:'Internazionale',LASK:'LASK Linz',Leipzig:'RB Leipzig',Leverkusen:'Bayer Leverkusen','Man City':'Manchester City',
 'Man Utd':'Manchester United',Monaco:'AS Monaco',Newcastle:'Newcastle United',PSV:'PSV Eindhoven',Paris:'Paris Saint-Germain',
 Porto:'FC Porto','Qarabağ':'FK Qarabag',Roma:'AS Roma','S. Bratislava':'Slovan Bratislava',Sabah:'Sabah FK',
 Shakhtar:'Shakhtar Donetsk','Slavia Praha':'Slavia Prague',Stuttgart:'VfB Stuttgart',Tottenham:'Tottenham Hotspur',
 'Union SG':'Union St.-Gilloise',Viking:'Viking FK',Basel:'FC Basel',Bournemouth:'AFC Bournemouth',Brann:'SK Brann',Celje:'NK Celje',
 Celta:'Celta Vigo','Crvena Zvezda':'Red Star Belgrade',Freiburg:'SC Freiburg','GNK Dinamo':'Dinamo Zagreb',Genk:'Racing Genk',
 'H. Beer-Sheva':"Hapoel Be'er",Hoffenheim:'TSG Hoffenheim',Jagiellonia:'Jagiellonia Bialystok',Ludogorets:'Ludogorets Razgrad',
 'M. Tel-Aviv':'Maccabi Tel-Aviv',Malmö:'Malmö FF',Midtjylland:'FC Midtjylland',Milan:'AC Milan','N.E.C.':'NEC Nijmegen',
 "Nott'm Forest":'Nottingham Forest',Omonia:'Omonia Nicosia',Rennes:'Stade Rennais',Salzburg:'RB Salzburg',
 'Sparta Praha':'Sparta Prague','Sturm Graz':'SK Sturm Graz',Utrecht:'FC Utrecht',Aarhus:'AGF',Borac:'Borac Banja Luka',
 Brighton:'Brighton & Hove Albion',Gent:'KAA Gent',Hearts:'Heart of Midlothian','Iberia Tbilisi':'Iberia 1999',
 'Inter Escaldes':"Inter D'Escaldes",'L. Red Imps':'Lincoln Red Imps',Lugano:'FC Lugano',Mjällby:'Mjällby AIF',
 Nordsjælland:'FC Nordsjælland',Riga:'Riga FC',Thun:'FC Thun',Twente:'FC Twente','Univ. Craiova':'Universitatea Craiova',
 Spurs:'Tottenham Hotspur',Leeds:'Leeds United',Ipswich:'Ipswich Town',Coventry:'Coventry City',Hull:'Hull City',
 'Man United':'Manchester United',Forest:'Nottingham Forest',Palace:'Crystal Palace',Villa:'Aston Villa'
};
function sameTeam(a,b){return lineupName(aliases[a]??a)===lineupName(clockData.names[b]);}
const archive={sheets:[],excluded:[],reviewed:{}};
const reject=(url,reason)=>archive.excluded.push({url,reason});
function save(doc,event){
 const [key,year,start,home,away]=event;
 const sheet={...doc,key,year,start,home,away};
 if(!sheetTime(sheet))return reject(doc.url,'Timing or XI');
 if(archive.sheets.some(x=>x.key===key&&x.league===sheet.league))throw Error('Duplicate event '+key);
 archive.sheets.push(sheet);
}
const pdfs=JSON.parse(fs.readFileSync('.cache/uefa-extracted.json'));
if(pdfs.length!==162)throw Error('Incomplete UEFA snapshot. Check download and extraction logs.');
archive.reviewed.UEFA=pdfs.length;
for(const s of pdfs){
 const matches=fixtures[s.league].filter(r=>r[1]===s.year&&Date.parse(r[2])===Date.parse(s.start)&&
  r[6]==='league-phase'&&s.teams.every((t,i)=>sameTeam(t.name,r[i+3])));
 if(matches.length!==1){reject(s.url,'Fixture identity or clock unavailable');console.log(s.id,s.teams.map(t=>t.name));continue}
 save(s,matches[0]);
}
function teamLine(text,id){
 const choices=[clockData.names[id],...Object.keys(aliases).filter(a=>sameTeam(a,id))].sort((a,b)=>b.length-a.length);
 const team=choices.find(a=>text.toLowerCase().startsWith(a.toLowerCase())&&/^[ :(-]/.test(text.slice(a.length)));
 if(!team)return null;
 const names=text.slice(team.length).replace(/^[\s:–-]*(?:\([0-9– -]+\))?[\s:–-]*/,'')
   .split(/\b(?:Subs(?:titutes)?|Bench|Manager):/i)[0].split(/[,;]/).map(n=>n.replace(/\s*\((?:c|capt|GK)\)/gi,'').trim().replace(/\.$/,''));
 return names.length===11&&names.every(n=>/^[\p{L}\p{M} .'’-]+$/u.test(n)&&n.length<32)?names:null;
}
const dir='.cache/guardian/';
archive.reviewed.Guardian=0;
for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json')).sort()){
 for(const {link,blocks,checked} of JSON.parse(fs.readFileSync(dir+file))){
  archive.reviewed.Guardian++;
  if(!link.includes('-v-')||link.split('-v-').length!==2){reject(link,'Not a dedicated match report');continue}
  const candidates=new Map();
  for(const b of blocks){
   for(const r of fixtures['eng.1'].filter(x=>x[1]===2026&&x[2].startsWith(file.slice(0,10)))){
    const slug=link.split('/').at(-1).split('-premier-league')[0].split('-v-');
    if(!r.slice(3,5).every((id,i)=>[clockData.names[id],...Object.keys(aliases).filter(a=>sameTeam(a,id))].some(n=>lineupName(n)===lineupName(slug[i]))))continue;
    if(/predicted (line|team)|probable (line|team)|expected XI|possible line/i.test(b.paragraphs.join(' ')))continue;
    const players=r.slice(3,5).map(id=>b.paragraphs.map(t=>teamLine(t,id)).find(Boolean));
    if(!players.every(Boolean))continue;
    const sheet={league:'eng.1',source:'Guardian',url:b.url,published:b.published,modified:b.modified,players,checked,start:r[2]};
    if(sheetTime(sheet))candidates.set(b.url,{sheet,r});
   }
  }
  if(candidates.size!==1){reject(link,'No unique pair of pregame XIs');continue}
  const {sheet,r}=candidates.values().next().value;
  save(sheet,r);
 }
}
if(!archive.reviewed.Guardian)throw Error('Missing Premier League source archive');
archive.sheets.sort((a,b)=>a.start.localeCompare(b.start)||a.key.localeCompare(b.key));
console.log(archive.reviewed,archive.sheets.length,archive.excluded.length);
fs.writeFileSync('dist/data/lineup-archive.json',JSON.stringify(archive)+'\n');
