import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync,rmSync,realpathSync,renameSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';

const destination=resolve(fileURLToPath(new URL('../',import.meta.url)));
const source=resolve(process.argv[process.argv.indexOf('--source')+1]??'');
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',env:{...process.env,GIT_DIR:undefined,GIT_WORK_TREE:undefined,GIT_INDEX_FILE:undefined,GCM_INTERACTIVE:'Never',GIT_TERMINAL_PROMPT:'0'},stdio:['ignore','pipe','pipe']});
const manifestPath=resolve(destination,'.github/formline-sync.json');
const statusPath=resolve(destination,'.cache/source-sync-status.json');
const lock=resolve(destination,'.cache/source-sync.lock');
export function eligible(path){
 if(/(?:^|\/)\.|(?:^|\/)(?:auth|sessions?|cookies?|storage[-_]?state|browser[-_]?state|id_rsa|id_ed25519|service[-_]?account|private[-_]?key|api[-_]?keys?|formline-(?:schedule|odds))(?:[.\/_-]|$)/i.test(path))return false;
 if(/^(?:scripts|tests|dist)\//.test(path)&&!(/\.(?:mjs|js|css|html|json|svg|csv|py|md|woff2|png|webp|jpg)$/i.test(path)))return false;
 if(/(^|\/)(?:\.git|\.openai|\.hallmark|\.cache|node_modules|output|outputs|server)(\/|$)/i.test(path))return false;
 if(/(^|\/)(?:\.env(?:\..*)?|credentials?[^/]*|secrets?[^/]*|AGENTS\.md)$/i.test(path)||/\.(?:key|pem|p12|zip|gz|log)$/i.test(path))return false;
 return /^(?:dist\/|scripts\/|tests\/)/.test(path)||/^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|server\.mjs|worker\.mjs|[^/.]+\.md)$/.test(path);
}
export function exportedPath(path){return path==='README.md'?'docs/REFERENCE.md':path}
export function scanSecret(buffer){
 const s=buffer.toString('utf8');
 // Match literals only. References such as process.env and Actions placeholders are public.
 return /\b(?:gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}|sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16}|ASIA[A-Z0-9]{16}|AIza[\w-]{35}|xox[baprs]-[\w-]{16,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,})/.test(s)||
 /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/.test(s)||
 /(?:api[_-]?key|access[_-]?key(?:[_-]?id)?|token|secret|password|passwd|site_access|session[_-]?id|cookie|authorization|private[_-]?key|secret_access_key)["']?[ \t]*[:=][ \t]*["']?(?!process\.env\.|import\.meta\.env\.|env\.)[a-z0-9_./+=~-]{12,}/i.test(s)||
 /\b(?:Bearer|Basic)\s+[a-z0-9_./+=~-]{14,}/i.test(s)||
 /[?&](?:api[_-]?key|token|access_token|password|signature|x-amz-signature|x-goog-signature|sig|auth|secret)=[a-z0-9._%+~/-]{8,}/i.test(s)||
 /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i.test(s);
}
function pathInside(root,path){
 const absolute=resolve(root,path),rel=relative(root,absolute);
 if(isAbsolute(rel)||rel==='..'||rel.startsWith('..\\')||rel.startsWith('../'))throw Error('Invalid export path');
 return absolute;
}
function run(){
 if(realpathSync(git(source,['rev-parse','--show-toplevel']).trim())!==realpathSync(source))throw Error('Source must be its repository root');
 if(source===destination)throw Error('Source must be a separate checkout');
 const remote=git(destination,['remote','get-url','origin']).trim();
 if(!/^https:\/\/(?:Y3su@)?github\.com\/Y3su\/formline(?:\.git)?$/.test(remote))throw Error('Unexpected GitHub destination');
 if(git(destination,['branch','--show-current']).trim()!=='main')throw Error('GitHub checkout must be on main');
 if(git(destination,['status','--porcelain']).trim())throw Error('GitHub checkout has local edits. Commit or resolve them before syncing.');
 // A prior push may have failed. Never replace remote work or reset local commits.
 git(destination,['fetch','origin','main']);
 git(destination,['merge','--ff-only','origin/main']);
 const sha=git(source,['rev-parse','HEAD']).trim();
 const listing=git(source,['ls-tree','-r','-z','--full-tree',sha]).split('\0').filter(Boolean);
 const entries=[];
 for(const item of listing){
  const [meta,path]=item.split('\t');
  if(!eligible(path))continue;
  const [mode,type,blob]=meta.split(' ');
  if(type!=='blob'||!['100644','100755'].includes(mode))throw Error('Unsupported source entry');
  let data=execFileSync('git',['cat-file','blob',blob],{cwd:source,env:{...process.env,GIT_DIR:undefined,GIT_WORK_TREE:undefined,GIT_INDEX_FILE:undefined},maxBuffer:64*1024*1024});
  if(scanSecret(data))throw Error('Potential credential in source export');
  const target=exportedPath(path);
  if(path==='package.json'){
   const existing=JSON.parse(readFileSync(resolve(destination,target),'utf8').replace(/^\uFEFF/,''));
   const input=JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
   data=Buffer.from(JSON.stringify({...existing,...input,scripts:{...input.scripts,build:'node scripts/build-worker.mjs'},
    description:existing.description,repository:existing.repository,homepage:existing.homepage,bugs:existing.bugs,license:existing.license,packageManager:existing.packageManager},null,2)+'\n');
  }else if(path.endsWith('.md')){
   let text=data.toString('utf8').replace(/^\uFEFF/,'').replace(/appgprj_[a-f0-9]+/g,'<private-site-id>');
   if(path==='README.md')text=text.replaceAll('](DIVISIONS.md)','](../DIVISIONS.md)');
   data=Buffer.from(text.replace(/\s+$/,'')+'\n');
  }
  if(scanSecret(data)||scanSecret(path))throw Error('Potential credential in export');
  entries.push({path:target,data});
 }
 const previous=JSON.parse(readFileSync(manifestPath,'utf8').replace(/^\uFEFF/,''));
 // Validate the whole batch and removal list before changing the export.
 const paths=entries.map(e=>e.path);
 for(const path of [...paths,...previous.paths])pathInside(destination,path);
 for(const item of entries){
  const absolute=pathInside(destination,item.path);
  mkdirSync(dirname(absolute),{recursive:true});
  writeFileSync(absolute,item.data);
 }
 for(const old of previous.paths)if(!paths.includes(old))rmSync(pathInside(destination,old),{force:true});
 writeFileSync(manifestPath,JSON.stringify({version:1,sourceCommit:sha,paths:paths.sort()},null,2)+'\n');
 git(destination,['add','--all','--',...new Set([...paths,...previous.paths,'.github/formline-sync.json'])]);
 const diff=spawnSync('git',['diff','--cached','--quiet'],{cwd:destination,env:{...process.env,GIT_DIR:undefined,GIT_WORK_TREE:undefined,GIT_INDEX_FILE:undefined}});
 if(diff.status!==0&&diff.status!==1)throw Error('Could not inspect exported changes');
 if(diff.status===1){
  const next=resolve(destination,'.cache/next-subject.txt');
  const proposed=existsSync(next)?readFileSync(next,'utf8').trim():'';
  const subject=!scanSecret(proposed)&&/^(feat|fix|ci|chore|docs|perf|refactor|test|style|build): [^\r\n]{1,88}$/.test(proposed)?proposed:'chore: sync Formline source '+sha.slice(0,12);
  git(destination,['commit','-m',subject]);
  if(existsSync(next))rmSync(next);
 }
 git(destination,['push','origin','HEAD:main']);
 const local=git(destination,['rev-parse','HEAD']).trim();
 const remoteSha=git(destination,['ls-remote','origin','refs/heads/main']).trim().split(/\s/)[0];
 if(local!==remoteSha)throw Error('Remote readback did not match');
 return {ok:true,at:new Date().toISOString(),sourceCommit:sha,githubCommit:local,files:paths.length};
}
function main(){
 mkdirSync(dirname(statusPath),{recursive:true});
 try{writeFileSync(lock,String(process.pid),{flag:'wx'})}catch{throw Error('Another sync is active. Inspect the local lock if a previous run was interrupted.')}
 try{
  const status=run();
  writeFileSync(statusPath,JSON.stringify(status,null,2)+'\n');
  console.log('Formline GitHub sync verified',status.githubCommit.slice(0,12));
 }catch(e){
  writeFileSync(statusPath,JSON.stringify({ok:false,at:new Date().toISOString(),message:e.message.startsWith('Command failed')?'Git command failed. Inspect sync output and retry.':e.message},null,2)+'\n');
  throw e;
 }finally{rmSync(lock,{force:true})}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{main()}catch(e){console.error('Formline GitHub sync failed.',e.message.startsWith('Command failed')?'Git operation failed. Local commits are retained.':e.message);process.exitCode=1}
}

