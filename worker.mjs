import {transfer} from './scripts/owner-transfer.mjs';
import assets from 'formline-assets';
import { apiResponse } from './dist/live/api.mjs';
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if (path==='/api/owner-device'||path==='/api/owner-archive')return transfer(request,env.BUCKET);
    if (path.startsWith('/api/')) return apiResponse(request,env);
    const asset=assets[path==='/'?'/index.html':path];
    if (!asset || !['HEAD','GET'].includes(request.method)) return new Response('Not found',{status:404});
    const [type,compressed]=asset;
    const stream=request.method==='HEAD'?null:new Blob([Uint8Array.from(atob(compressed),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
  }
};
