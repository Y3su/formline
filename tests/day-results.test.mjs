import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayResults} from '../dist/core/picks.mjs';
test('day details follow Manila midnight, preserve filtered picks and count a fixture once',()=>{
 const pick=(id,start,side,result)=>({g:{id,start,result},m:{market:'h2h',side,p:.6}});
 const final={status:'Final',score:[1,0]};
 const before=pick('before','2026-12-16T15:59Z','home',final);
 const home=pick('a','2026-12-16T16:00Z','home',final);
 const away=pick('a','2026-12-16T16:00Z','away',final);
 const pending=pick('b','2026-12-17T15:59Z','home');
 assert.deepEqual(dayResults([before,home],null).selections,[before,home]);
 const d=dayResults([before,home,away,pending],'2026-12-17');
 assert.deepEqual(d.selections,[home,away,pending]);
 assert.equal(d.count,2);assert.equal(d.stats.n,2);assert.equal(d.stats.w,1);
 assert.equal(dayResults([before,home],'2026-12-17').stats.hit,1);
});
