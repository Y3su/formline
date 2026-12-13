import { slug } from '../core/math.mjs';
import { standingsLeagues } from './soccer-standings.mjs';

const aliases = {
  'svk.1': { '6': '521' }, 'ukr.1': { '28': '493' },
  'cze.1': { skslaviapraha: '494' }, 'aze.1': { sabah: '21922' }
};
const adapters = {
  'svk.1': { url: year=>`https://www.nikeliga.sk/tabulka/${year}`, name: 'Official Niké liga table', count: 12,
    columns: ['#','','Klub','Z','V','R','P','G+','G-','RG','B'], indices: [0,2,3,9,10],
    club: cell=>[cell.match(/href="\/tim\/\d+\/(\d+)-/i)?.[1],cell.match(/\balt="([^"]+)"/i)?.[1]] },
  'ukr.1': { url: year=>year===2026?'https://upl.ua/en/tournaments/championship/432?id=432':null,
    name: 'Official Ukrainian Premier League table', count: 16,
    columns: ['Pos.','Team','M','W','D','L','GF','GA','GD','P'], indices: [0,1,2,8,9],
    club: cell=>cell.match(/href="\/en\/clubs\/view\/(\d+)"[^>]*>([\s\S]*?)<\/a>/i)?.slice(1) ?? [] },
  'cze.1': { url: year=>`https://www.slavia.cz/cze/standings/1?season=${year+1}`,
    name: 'SK Slavia Praha standings', count: 16, columns: ['P','Tým','Z','V','R','P','Skóre','RG','B'], indices: [0,1,2,7,8],
    club: cell=>{const name=cell.match(/\balt="Logo ([^"]+)"/i)?.[1];return [slug(name??''),name];} },
  'aze.1': { url: ()=> 'https://operativmm.az/en/premyer-liqa', name: 'Operativ Məlumat Mərkəzi table', count: 12,
    columns: ['#','Club','P','W','D','L','Goals','GD','Pts','Last 5'], indices: [0,1,2,7,8],
    club: cell=>cell.match(/href="https:\/\/operativmm\.az\/en\/premyer-liqa\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/i)?.slice(1) ?? [] }
};

const entities = { amp:'&', quot:'"', apos:"'", nbsp:' ', laquo:'', raquo:'', minus:'−', ndash:'–' };
function text(html='') {
  return html.replace(/<[^>]+>/g,'').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(match,key)=>{
    if (key[0]!=='#') return entities[key]??match;
    const value=key[1]?.toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return value>0&&value<=0x10ffff?String.fromCodePoint(value):match;
  }).replace(/\s+/g,' ').trim();
}
const cells = row=>[...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(match=>match[1]);
const integer = cell=>{
  const value=text(cell).replace('−','-').replace(/\.$/,'');
  return /^[+-]?\d+$/.test(value)?Number(value):NaN;
};

export const hasDirectTable = league=>Object.hasOwn(adapters,league);
export const directTableSource = (league,season)=>adapters[league]?.url(season)??null;

export function readDirectTable(html,league,season,checkedAt) {
  const adapter=adapters[league];
  const source=directTableSource(league,season);
  const short=String(season+1).slice(-2);
  const seasonLabel=new RegExp(`${season}\\s*[\\/–-]\\s*(?:${season+1}|${short})(?!\\d)`);
  const labeled=['svk.1','cze.1'].includes(league)?[...html.matchAll(/<option\b[^>]*\bselected\b[^>]*>([\s\S]*?)<\/option>/gi)]
    .some(option=>seasonLabel.test(text(option[1]))):seasonLabel.test(text(html));
  if (!source || !labeled) throw Error('The source did not identify the requested season');
  const matches=[...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].flatMap(table=>{
    const rows=[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row=>cells(row[1]));
    return rows.length===adapter.count+1&&JSON.stringify(rows[0]?.map(text))===JSON.stringify(adapter.columns)?[rows.slice(1)]:[];
  });
  if (matches.length!==1) throw Error('Unexpected, partial or ambiguous standings table');
  const [rankIndex,clubIndex,playedIndex,gdIndex,pointsIndex]=adapter.indices;
  const rows=matches[0].map(cells=>{
    const [nativeId,name]=adapter.club(cells[clubIndex]??'');
    const team=text(name), rank=integer(cells[rankIndex]), played=integer(cells[playedIndex]);
    const goalDifference=integer(cells[gdIndex]), points=integer(cells[pointsIndex]);
    if (!nativeId || !team || ![rank,played,goalDifference,points].every(Number.isInteger) ||
        rank<1 || rank>adapter.count || played<0) throw Error('Invalid standings row');
    const id=Object.hasOwn(aliases[league],nativeId)?aliases[league][nativeId]:league+':'+nativeId;
    return { id,team,rank,played,points,goalDifference };
  });
  if (new Set(rows.map(row=>row.id)).size!==rows.length || new Set(rows.map(row=>row.rank)).size!==rows.length) {
    throw Error('Duplicate standings row');
  }
  return { season:`${season}/${short}`,seasonYear:season,stage:'Domestic league',source,sourceName:adapter.name,
    officialSource:standingsLeagues[league].official,checkedAt,rows:rows.sort((a,b)=>a.rank-b.rank) };
}
