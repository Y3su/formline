import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

import { apiResponse } from './dist/live/api.mjs';
const root = fileURLToPath(new URL('./dist/', import.meta.url));
const port = Number(process.env.PORT ?? process.argv[2] ?? 4173);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.woff2': 'font/woff2'
};
const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)&&!(request.method==='POST'&&request.url.startsWith('/api/picks?'))) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const address = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(address.pathname);
    if (pathname.startsWith('/api/')) {
      const result = await apiResponse(new Request('http://localhost'+pathname+address.search,{method:request.method,headers:request.headers}),process.env);
      response.writeHead(result.status,Object.fromEntries(result.headers)).end(await result.text());
      return;
    }
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (relative(root, file).startsWith('..') || !Object.hasOwn(types, extname(file))) {
      response.writeHead(404).end('Not found');
      return;
    }
    const body = await readFile(file);
    const zipped = body.length >= 2048 && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
    response.writeHead(200, {
      'Content-Type': types[extname(file)], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache',
      Vary: 'Accept-Encoding', ...(zipped ? { 'Content-Encoding': 'gzip' } : {})
    }).end(request.method === 'HEAD' ? undefined : zipped ? gzipSync(body, { level: 4 }) : body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 400).end('File unavailable');
  }
});
server.listen(port, '127.0.0.1', () => console.log('Formline is running at http://127.0.0.1:' + server.address().port));
