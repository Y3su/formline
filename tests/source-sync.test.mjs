import test from 'node:test';
import assert from 'node:assert/strict';
import {eligible,exportedPath,scanSecret} from '../scripts/sync-source.mjs';
test('export accepts application code but omits deployment details and local files',()=>{
 for(const path of ['dist/core/soccer.mjs','dist/data/replay.json','scripts/build-worker.mjs','tests/upcoming.test.mjs','README.md','package.json'])assert.ok(eligible(path),path);
 for(const path of ['.env','.env.production','.openai/hosting.json','.cache/status.json','dist/server/index.js','output/user.json','docs/secret.pem','scripts/credentials.json','scripts/secrets.txt','AGENTS.md','node_modules/index.js'])assert.equal(eligible(path),false,path);
 assert.equal(exportedPath('README.md'),'docs/REFERENCE.md');
 assert.equal(exportedPath('dist/app.mjs'),'dist/app.mjs');
});
test('potential access credentials stop the entire export',()=>{
 const examples=['ghp_'+'x'.repeat(30),'github_pat_'+'x'.repeat(40),'sk-proj-'+'x'.repeat(40),'-----BEGIN PRIVATE KEY-----','apiKey = "'+'x'.repeat(30)+'"','https://account:password@example.org'];
 for(const text of examples)assert.ok(scanSecret(Buffer.from(text)));
 for(const text of ['process.env.ODDS_API_KEY','https://github.com/Y3su/formline','PH_RENDER_API_TOKEN=','Formline forecast'])assert.equal(scanSecret(Buffer.from(text)),false);
});

