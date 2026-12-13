import { build } from 'esbuild';
import { readdir,readFile,mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname } from 'node:path';
const dir=new URL('../dist/',import.meta.url);
const assets={};
async function collect(prefix='') {
  for (const item of await readdir(new URL(prefix,dir),{withFileTypes:true})) {
    if (item.name.startsWith('.') || item.name==='server') continue;
    const path=prefix+item.name;
    if (item.isDirectory()) await collect(path+'/');
    else {
      const type={'.mjs':'text/javascript','.css':'text/css','.json':'application/json','.csv':'text/csv','.html':'text/html'}[extname(path)];
      if(type) assets['/'+path]=[type,gzipSync(await readFile(new URL(path,dir)),{level:9}).toString('base64')];
    }
  }
}
await collect();
await mkdir(new URL('server/',dir),{recursive:true});
await build({entryPoints:['worker.mjs'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',
  plugins:[{name:'packed-assets',setup(b){b.onResolve({filter:/^formline-assets$/},()=>({path:'assets',namespace:'generated'}));
    b.onLoad({filter:/.*/,namespace:'generated'},()=>({contents:JSON.stringify(assets),loader:'json'}));}}]});
console.log('Built Worker with',Object.keys(assets).length,'assets');
