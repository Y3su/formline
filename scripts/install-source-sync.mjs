import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const flag=process.argv.indexOf('--source');
if(flag<0||!process.argv[flag+1])throw Error('Supply --source with the Formline source checkout');
const source=resolve(process.argv[flag+1]);
const git=args=>execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim();
if(resolve(git(['rev-parse','--show-toplevel']))!==source)throw Error('Use the source repository root');
const hook=resolve(source,git(['rev-parse','--git-path','hooks']),'post-commit');
const script=fileURLToPath(new URL('sync-source.mjs',import.meta.url));
const quote=value=>"'"+value.replaceAll('\\','/').replaceAll("'","'\\''")+"'";
const content='#!/bin/sh\n# Formline GitHub export hook\n'+
 'env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE '+quote(process.execPath)+' '+quote(script)+' --source '+quote(source)+'\n'+
 'result=$?\nif [ "$result" -ne 0 ]; then\n  echo "Formline GitHub sync needs attention. Retry the sync script after resolving the reported issue." >&2\nfi\nexit "$result"\n';
if(existsSync(hook)&&!readFileSync(hook,'utf8').includes('# Formline GitHub export hook'))throw Error('Existing post-commit hook requires manual integration');
mkdirSync(dirname(hook),{recursive:true});
writeFileSync(hook,content,{mode:0o755});
console.log('Installed Formline GitHub post-commit sync.');

