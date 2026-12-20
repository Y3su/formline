import {cp,mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateSync} from 'node:zlib';
import {crc32} from 'node:zlib';
const dir=fileURLToPath(new URL('../.cache/free/',import.meta.url)),assets=resolve(dir,'assets');
await mkdir(assets,{recursive:true});
const src=fileURLToPath(new URL('../dist/',import.meta.url));
await cp(src,assets,{recursive:true,filter:path=>path!==resolve(src,'server')});
const save=(name,data)=>writeFile(resolve(assets,name),data);
const html=await readFile(resolve(src,'index.html'),'utf8');
await save('index.html',html.replace('./app.mjs','./start.mjs').replace('</head>','<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon192.png"><script type="module" src="/device.mjs"></script></head>'));
const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(name,bytes){
 const data=Buffer.concat([Buffer.from(name),bytes]);return Buffer.concat([uint(bytes.length),data,uint(crc32(data))]);
}
for(const size of [192,512]){
 const pixels=Buffer.alloc(size*(size*3+1));
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=Math.floor((x/size-.22)/.2),mark=i>=0&&i<=2&&(x/size-.22)% .2<.15&&y/size>.56-i*.16&&y/size<.76;
  pixels.set(mark?[185,249,101]:[9,44,32],y*(size*3+1)+1+x*3);
 }
 await save('icon'+size+'.png',Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(size),uint(size),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]));
}
await save('manifest.webmanifest',JSON.stringify({id:'/',start_url:'/',name:'Formline',short_name:'Formline',display:'standalone',theme_color:'#092c20',background_color:'#092c20',icons:[192,512].map(n=>({src:'/icon'+n+'.png',sizes:n+'x'+n,type:'image/png'}))}));
for(const name of ['start.mjs','device.mjs','offline.html','sw.js'])await cp(new URL(name,import.meta.url),resolve(assets,name));
const id=process.env.DATABASE_ID;
if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Set DATABASE_ID');
await writeFile(resolve(dir,'wrangler.json'),JSON.stringify({name:'formline',main:'../../hosting/worker.mjs',compatibility_date:'2026-06-01',minify:true,workers_dev:true,preview_urls:false,assets:{directory:'./assets',binding:'ASSETS',run_worker_first:true},d1_databases:[{binding:'DB',database_name:'formline-private',database_id:id}]}));
