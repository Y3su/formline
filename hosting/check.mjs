import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {authorize} from './auth.mjs';
import {bucket} from './storage.mjs';
const origin='https://formline.example.com',env={APP_ORIGIN:origin,OWNER_EMAIL:'owner@example.com',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',SESSION_KEY:crypto.randomUUID()+crypto.randomUUID(),JOB_KEY:crypto.randomUUID()+crypto.randomUUID()};
const req=(path,headers={},options={})=>new Request(origin+path,{headers,...options});
test('default-deny assets, origin, jobs and API',async()=>{
 for(const path of ['/api/picks','/index.html','/data/replay.json','/app.mjs'])assert.equal((await authorize(req(path),env)).status,401);
 assert.equal((await authorize(req('/'),{})).status,503);
 const headers={'X-Formline-Job':'results',Authorization:'Bearer '+env.JOB_KEY};
 const preview={...headers,'X-Formline-Job':'previews'};
 assert.equal(await authorize(req('/api/picks',preview),env),null);
 for(const path of ['/api/device-copy','/api/picks?batch=0','/index.html'])
  assert.equal((await authorize(req(path,preview),env)).status,403);
 assert.equal((await authorize(req('/api/picks',preview,{method:'POST'}),env)).status,403);
 assert.equal((await authorize(req('/api/picks',{'X-Formline-Job':'previews'}),env)).status,403);
 assert.equal(await authorize(req('/api/picks',headers),env),null);
 assert.equal((await authorize(req('/api/picks',{...headers,Origin:origin}),env)).status,403);
 assert.equal((await authorize(req('/',headers),env)).status,403);
 assert.equal((await authorize(req('/api/picks',{'X-Formline-Job':'results'}),env)).status,403);
});
test('only a verified Google owner with correct audience and nonce can start a session',async()=>{
 const {publicKey,privateKey}=await generateKeyPair('RS256');
 const start=await authorize(req('/'),env);
 const first=start.headers.get('set-cookie').split(';')[0];
 const second=(await authorize(req('/'),env)).headers.get('set-cookie').split(';')[0];
 assert.notEqual(first.split('=')[0],second.split('=')[0]);
 const cookie=first+'; '+second;
 const nonce=first.split('=')[1];
 async function login(opts={}){
  const credential=await new SignJWT({nonce,email:env.OWNER_EMAIL,email_verified:true,sub:'123',iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,...opts}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('2m').sign(privateKey);
  return authorize(req('/auth/google',{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},{method:'POST',body:JSON.stringify({credential})}),env,publicKey);
 }
 for(const opts of [{email:'other@example.com'},{email_verified:false},{nonce:'wrong'},{aud:'wrong'},{iss:'wrong'}])assert.equal((await login(opts)).status,403);
 const response=await login();assert.equal(response.status,204);
 const Cookie=response.headers.get('set-cookie').split(';')[0];
 assert.equal(await authorize(req('/api/picks',{Cookie}),env),null);
 assert.equal((await authorize(req('/api/picks',{Cookie,Origin:'https://example.org'},{method:'POST'}),env)).status,403);
 assert.equal((await authorize(req('/api/picks',{Cookie:Cookie+'a'}),env)).status,401);
});
test('storage handles stale writers, pagination and compressed chunks',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'));
 const store=bucket({prepare:q=>({bind:(...a)=>({all:()=>({results:db.prepare(q).all(...a)}),run:()=>({meta:db.prepare(q).run(...a)})})}),batch:b=>b.map(x=>x.run())});
 const body=JSON.stringify({label:'São Paulo',value:(await import('node:crypto')).randomBytes(850000).toString('base64')});
 const r=await store.put('a/1',body);
 assert.equal((await store.get('a/1')).etag,r.etag);
 assert.equal(await store.put('a/1','{}',{onlyIf:{etagDoesNotMatch:'*'}}),null);
 assert.equal(await store.put('a/1','{}',{onlyIf:{etagMatches:'old'}}),null);
 assert.equal(await (await store.get('a/1')).text(),body);
 await store.put('a/1','{}',{onlyIf:{etagMatches:r.etag}});await store.put('a/2','[]');
 assert.deepEqual(await (await store.get('a/1')).json(),{});
 assert.equal((await store.list({prefix:'a/',limit:1})).truncated,true);
 assert.equal((await store.list({prefix:'a/',cursor:'a/1'})).objects[0].key,'a/2');
});
