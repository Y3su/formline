const html=document.documentElement;
const paths={
 home:'M3 10 12 3l9 7v10H15v-7H9v7H3z',
 competitions:'M7 4h10v6a5 5 0 0 1-10 0zM7 6H3v2q0 5 5 5m9-7h4v2q0 5-5 5M12 15v5m-5 1h10',
 forecasts:'M3 19h18M5 15l5-6 4 3 6-8m-5 0h5v5',
 picks:'M6 3h12v18l-6-4-6 4z',
 results:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l4 2',
 accuracy:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m4 0a5 5 0 1 0 10 0 5 5 0 1 0-10 0m5 0h.01',
 data:'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
 search:'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0m12 5 6 6',
 sun:'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M19 5l-1.5 1.5M5 19l1.5-1.5M19 19l-1.5-1.5',
 moon:'M21 14a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',
 collapse:'M3 4h18v16H3zM9 4v16m7-11-3 3 3 3',
 density:'M4 5h16M4 12h16M4 19h16',more:'M4 12h1m6 0h1m6 0h1',
 close:'M6 6l12 12M18 6 6 18',clock:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2',
 refresh:'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5m-4 5a8 8 0 0 0 14 4l3-3m-5 0h5v5',
 import:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6'
};
export const icon=name=>'<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[name]+'"/></svg>';
const store=(key,val)=>{try{localStorage.setItem('fl-'+key,val)}catch{}};
const get=key=>{try{return localStorage.getItem('fl-'+key)}catch{}};
const links=[...document.querySelectorAll('.side-nav a')];
const nav=links.map(a=>({page:a.dataset.page,title:a.textContent,href:a.getAttribute('href')}));
const action=(id,label,pic)=>'<button class="ui-action" type="button" id="'+id+'" aria-label="'+label+'" title="'+label+'">'+icon(pic)+'</button>';
for(const [i,a] of links.entries()){
 const {page,title}=nav[i];a.innerHTML=icon(page)+'<span>'+title+'</span>';a.title=title;a.setAttribute('aria-label',title);
}
const rail=document.querySelector('.sidebar');
rail.insertAdjacentHTML('beforeend',action('collapse','Collapse sidebar','collapse'));
document.querySelector('.import-action').insertAdjacentHTML('afterbegin',icon('import'));
document.querySelector('.main-shell').insertAdjacentHTML('afterbegin',
 '<header class="workspace-top"><a class="mobile-logo" href="#home" aria-label="Formline home">'+rail.querySelector('.brand').innerHTML+'</a><button id="find" aria-label="Search Formline">'+icon('search')+'<span>Search teams, leagues or pages</span><kbd>Ctrl K</kbd></button><time id="ph-now"></time>'+action('density','Compact list','density')+action('theme','Change theme','moon')+'</header>');
rail.querySelector('nav').insertAdjacentHTML('beforeend','<button id="extras">'+icon('more')+'More</button>');
const palette=document.createElement('dialog');
palette.id='quick-find';palette.setAttribute('aria-label','Search Formline');
palette.innerHTML='<div class="find-head">'+icon('search')+'<input autofocus type="search" aria-label="Search teams, leagues or pages" placeholder="Team, league or page">'+action('dismiss-find','Close','close')+'</div><div class="find-links"></div>';
document.body.append(palette);
const by=id=>document.getElementById(id);
const media=matchMedia('(prefers-color-scheme: dark)');
function scheme(){
 const dark=(get('theme')??(media.matches?'dark':'light'))==='dark';
 html.dataset.theme=dark?'dark':'light';
 document.querySelector('meta[name="color-scheme"]').content=html.dataset.theme;
 by('theme').innerHTML=icon(dark?'sun':'moon');
 by('theme').title=dark?'Use light theme':'Use dark theme';by('theme').setAttribute('aria-label',by('theme').title);
}
by('theme').onclick=()=>{store('theme',html.dataset.theme==='dark'?'light':'dark');scheme()};
scheme();media.addEventListener('change',scheme);
for(const [key,cls] of [['density','compact'],['collapse','narrow']]){
 const button=by(key);
 function apply(on){html.classList.toggle(cls,on);button.setAttribute('aria-pressed',String(on));
 if(key==='collapse'){button.title=on?'Expand sidebar':'Collapse sidebar';button.setAttribute('aria-label',button.title)}}
 apply(get(key)==='1');button.onclick=()=>{const on=!html.classList.contains(cls);apply(on);store(key,on?'1':'0')};
}
const phTime=new Intl.DateTimeFormat('en-PH',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'});
function tick(){
 by('ph-now').innerHTML=icon('clock')+phTime.format(new Date())+' PHT';
 for(const el of document.querySelectorAll('[data-start-in]')){
 const m=Math.ceil((Date.parse(el.dataset.startIn)-Date.now())/60000);
 el.textContent=m>0?'In '+(m>=60?Math.floor(m/60)+'h ':'')+(m%60)+'m':'Pregame';
 }}
tick();setInterval(tick,15000);
document.addEventListener('fl-draw',tick);
let games=[];
export function searchGames(list){games=list}
const input=palette.querySelector('input'),results=palette.querySelector('.find-links');
const norm=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function fill(){
 const q=norm(input.value);results.replaceChildren();
 const row=(title,url,pic,detail)=>{
 const a=document.createElement('a');a.href=url;a.innerHTML=icon(pic);
 const t=document.createElement('span');t.textContent=title;a.append(t);
 if(detail){const small=document.createElement('small');small.textContent=detail;t.append(small)}
 results.append(a)};
 for(const a of nav)if(norm(a.title).includes(q))row(a.title,a.href,a.page);
 if(norm('Import data').includes(q)){row('Import data','#import','import');results.lastChild.dataset.import='true'}
 if(q){
 for(const g of games.filter(x=>Date.parse(x.start)>Date.now()&&norm(x.name).includes(q)).slice(0,12))row(g.title,g.url,'forecasts',g.detail);
 row('Search Competitions for “'+input.value+'”','#competitions','search');
 results.lastChild.dataset.catalog='true';
 }
}
function show(){if(document.querySelector('dialog[open]'))return;input.value='';fill();palette.showModal();input.focus()}
by('extras').onclick=by('find').onclick=show;
by('dismiss-find').onclick=()=>palette.close();
input.oninput=fill;
palette.addEventListener('click',event=>{
 const a=event.target.closest('a');
 if(a){palette.close();if(a.dataset.import){event.preventDefault();document.querySelector('.import-action').click();return}if(a.dataset.catalog){
  const term=input.value;
  setTimeout(()=>{const field=by('cat-query');if(field){field.value=term;field.dispatchEvent(new Event('input',{bubbles:true}));field.focus()}},100)
 }}
 if(event.target===palette){const b=palette.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)palette.close()}
});
document.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();if(palette.open)palette.close();else show()}
 if(!palette.open)return;
 if(event.key==='Escape'){event.preventDefault();palette.close();return}
 const controls=[input,...results.querySelectorAll('a')],i=controls.indexOf(document.activeElement);
 if(event.key==='Enter'&&i===0){event.preventDefault();controls[1]?.click()}
 if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();controls[(i+(event.key==='ArrowDown'?1:-1)+controls.length)%controls.length].focus()}
});
document.addEventListener('error',ev=>{if(ev.target.matches?.('img.team-art'))ev.target.remove()},true);
const main=by('content');
window.addEventListener('hashchange',()=>{
 if(palette.open)palette.close();
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)main.animate([{opacity:.65,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:170,easing:'ease-out'});
});
function network(){html.classList.toggle('offline',!navigator.onLine)}
network();window.addEventListener('online',network);window.addEventListener('offline',network);
document.addEventListener('click',ev=>{
 const head=ev.target.closest('th[data-sort]');
 if(!head)return;
 const table=head.closest('table'),body=table.tBodies[0],idx=head.cellIndex,asc=head.getAttribute('aria-sort')!=='ascending';
 for(const h of table.querySelectorAll('th[aria-sort]'))h.removeAttribute('aria-sort');
 head.setAttribute('aria-sort',asc?'ascending':'descending');
 const value=r=>r.cells[idx].textContent.trim().replace(/[%*]/g,'');
 const compare=(a,b)=>Number.isFinite(+a)&&Number.isFinite(+b)?+a-+b:a.localeCompare(b);
 body.append(...[...body.rows].sort((a,b)=>(asc?1:-1)*compare(value(a),value(b))));
});


const small=matchMedia('(max-width:760px)');
function closeFilters(ev){
 const sheet=document.querySelector('.pk-filter[open]');
 if(!sheet||!small.matches)return;
 if(ev.type==='click'&&!sheet.contains(ev.target)){
  ev.stopImmediatePropagation();ev.preventDefault();sheet.open=false;
 }else if(ev.key==='Escape'){sheet.open=false;sheet.querySelector('summary').focus()}
 else if(ev.key==='Tab'){
  const list=[...sheet.querySelectorAll('summary,select,button')];
  const i=list.indexOf(document.activeElement);
  if(i<0||i===(ev.shiftKey?0:list.length-1)){ev.preventDefault();list[ev.shiftKey?list.length-1:0].focus()}
 }
}
document.addEventListener('click',closeFilters,true);
document.addEventListener('keydown',closeFilters,true);
const sizeTables=new ResizeObserver(entries=>{
 for(const {target} of entries){
  const wide=target.scrollWidth>target.clientWidth+2;
  target.toggleAttribute('data-wide',wide);
  if(wide){target.tabIndex=0;target.setAttribute('role','region');target.setAttribute('aria-label',target.querySelector('caption')?.textContent||'Scrollable data table')}
 }
});
const scanTables=()=>{
 sizeTables.disconnect();
 for(const table of main.querySelectorAll('.table-scroll'))sizeTables.observe(table);
};
new MutationObserver(scanTables).observe(main,{childList:true,subtree:true});
scanTables();
