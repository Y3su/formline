import test from 'node:test';
import assert from 'node:assert/strict';
import {stats,mole,serieB,alternatives,secondary} from '../scripts/xi-sources.mjs';
import {validXI} from '../dist/core/xi-trial.mjs';
const at='2026-12-25T12:00:00Z',start='2026-12-26T12:30:00Z';
const g={code:'eng.2',home:'Bolton Wanderers',away:'Burnley',start};
const url='https://www.thestatszone.com/bolton-vs-burnley-preview-team-news-prediction-12345';
const names='One; Two, Three, Four, Five; Six, Seven, Eight; Nine, Ten, Eleven';
const h='<meta name="description" content="English Championship preview"><time datetime="'+at+'"></time>Kick-off date/time:<time datetime="'+start+'"></time>'+
 ['Bolton','Burnley'].map(t=>'<h2>'+t+' team news</h2><strong>Predicted XI (4-3-3): </strong>'+names+'</p>').join('');
test('Stats Zone requires an exact fixture, fresh article and two complete lineups',async()=>{
 const r=stats(g,h,url,at);
 assert.equal(r.kind,'predicted');assert.equal(r.roles[1][0],'keeper');
 assert.ok(validXI(r,start,Date.parse(at),g.code));
 assert.ok(!validXI({...r,kind:'confirmed'},start,Date.parse(at),g.code));
 for(const bad of [h.replace('English Championship','English League One'),h.replace(start,at),h.replace(at,'2026-10-01'),h.replace('Burnley','Other'),h.replace('Ten, Eleven','Ten, Ten')])assert.ok(!stats(g,bad,url,at));
 const d=await secondary(g,async u=>({value:u===url?h:'<a href="'+url+'">link</a>',at}));
 assert.equal(d.url,url);
});
test('Sports Mole rejects rescheduled stale previews and uses London kickoff',()=>{
 const html='<a href="/football/championship/a_game_5.html"></a><div class="date">Dec 26, 2026 12.30pm</div>"datePublished": "'+at+'"'+
 ['Bolton','Burnley'].map(t=>'<strong>'+t+' possible starting lineup:</strong></p><p>'+names+'</p>').join('');
 assert.ok(mole(g,html,url,at));assert.ok(!mole(g,html.replace(at,'2026-10-24'),url,at));
 assert.ok(!mole(g,html.replace('12.30pm','1.30pm'),url,at));
});
test('Serie B matches Italian time and excludes substitute links',()=>{
 const game={...g,code:'ita.2',home:'US Avellino',away:'Juve Stabia'};
 const html='Probabili formazioni Serie B<section class="card prob-partita" id="p"><small>26/12 13:30</small>'+
 ['Avellino','Juve Stabia'].map(t=>'<h3>'+t+'</h3><ol class="prob-undici">'+Array.from({length:11},(_,i)=>'<li><span class="ruolo rD">D</span> <a href="/a">Player '+i+'</a><a href="/b">Alternative</a></li>').join('')+'</ol>').join('')+'</section>';
 assert.equal(serieB(game,html,at).names[0].length,11);
 assert.ok(!serieB(game,html.replace('13:30','12:30'),at));
 assert.ok(!serieB(game,html+html,at));
});
test('aliases never transfer across gender or competition',()=>{
 const club={code:'aus.w.1',home:'Western Sydney '};
 assert.deepEqual(alternatives(club,'home'),['Western Sydney Wanderers FC (W)']);
 assert.deepEqual(alternatives({...club,code:'aus.1'},'home'),[]);
});
