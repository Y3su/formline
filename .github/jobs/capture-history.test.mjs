import test from 'node:test';
import assert from 'node:assert/strict';
import {needsLock} from './capture-history.mjs';

test('capture follows the Manila date and retries until the daily lock exists',()=>{
 const locked={today:'2026-12-23',phase:'Locked before kickoff'};
 const before=Date.parse('2026-12-23T15:59:59Z');
 assert.equal(needsLock(locked,before),false);
 assert.equal(needsLock(locked,before+1000),true);
 assert.equal(needsLock({},before),true);
 assert.equal(needsLock({...locked,phase:'Waiting for daily picks'},before),true);
});
