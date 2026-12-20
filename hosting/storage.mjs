// D1 batches are transactional. Chunk writes and cleanup only run if the CAS succeeded.
export function bucket(db){
 const stmt=(sql,...args)=>db.prepare(sql).bind(...args);
 return {
  async get(key){
   const all=await stmt('SELECT etag,0 AS n,value FROM objects WHERE key=? UNION ALL SELECT etag,n,value FROM chunks WHERE key=? ORDER BY n',key,key).all();
   if(!all.results.length)return null;
   const etag=all.results[0].etag;
   const blob=new Blob(all.results.map(r=>Uint8Array.from(r.value)));
   const stream=()=>blob.stream().pipeThrough(new DecompressionStream('gzip'));
   const text=()=>new Response(stream()).text();
   return {key,etag,stream,text,json:async()=>JSON.parse(await text())};
  },
  async put(key,body,{onlyIf:cond}={}){
   const etag=crypto.randomUUID();
   const bytes=await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
   const size=800000,first=bytes.slice(0,size);
   const write=cond?.etagMatches?stmt('UPDATE objects SET etag=?,value=? WHERE key=? AND etag=?',etag,first,key,cond.etagMatches):
    stmt('INSERT INTO objects(key,etag,value) VALUES(?,?,?) ON CONFLICT(key) DO '+(cond?.etagDoesNotMatch==='*'?'NOTHING':'UPDATE SET etag=excluded.etag,value=excluded.value'),key,etag,first);
   const batch=[write,stmt('DELETE FROM chunks WHERE key=? AND EXISTS (SELECT 1 FROM objects WHERE key=? AND etag=?)',key,key,etag)];
   for(let i=size;i<bytes.byteLength;i+=size)batch.push(stmt('INSERT INTO chunks SELECT key,etag,?,? FROM objects WHERE key=? AND etag=?',i/size,bytes.slice(i,i+size),key,etag));
   const [res]=await db.batch(batch);
   return res.meta.changes?{etag}:null;
  },
  async list({prefix='',limit=200,cursor=''}={}){
   const {results}=await stmt('SELECT key FROM objects WHERE key>=? AND key<? AND key>? ORDER BY key LIMIT ?',prefix,prefix+'\u{10ffff}',cursor,limit+1).all();
   const objects=results.slice(0,limit);
   return {objects,truncated:results.length>limit,cursor:objects.at(-1)?.key};
  }
 };
}
