import {jwtVerify,createRemoteJWKSet,SignJWT} from 'jose';
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const cookie=(req,key)=>(req.headers.get('cookie')||'').split(/; */).find(s=>s.startsWith('__Host-'+key+'='))?.split('=')[1];
const set=(key,v,age)=>'__Host-'+key+'='+v+'; Secure; SameSite=Lax; HttpOnly; Path=/; Max-Age='+age;
const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-frame-options':'DENY'};
const error=status=>new Response('Access restricted',{status,headers});
const secret=env=>new TextEncoder().encode(env.SESSION_KEY);
export async function authorize(req,env,resolve=keys){
 const u=new URL(req.url),path=u.pathname;
 if(!env.OWNER_EMAIL||!env.GOOGLE_CLIENT_ID||env.SESSION_KEY?.length<40||!env.SESSION_KEY||u.origin!==env.APP_ORIGIN)return error(503);
 const origin=req.headers.get('Origin'),job=req.headers.get('X-Formline-Job');
 if(job&&job!=='dashboard'){
  if(origin||!env.JOB_KEY||env.JOB_KEY.length<40||req.headers.get('Authorization')!=='Bearer '+env.JOB_KEY)return error(403);
  const routes={results:'/api/picks',training:'/api/picks','ph-prices':'/api/top-prices','women-study':'/api/picks','shot-relay':'/api/picks',pregame:'/api/lineup-monitor'};
  return routes[job]===path?null:error(403);
 }
 if(req.method!=='GET'&&req.method!=='HEAD'&&origin!==u.origin)return error(403);
 if(path==='/auth/logout'&&req.method==='POST')return new Response(null,{status:303,headers:{...headers,Location:'/','Set-Cookie':set('session','',0),'Clear-Site-Data':'"cache"'}});
 if(path==='/auth/google'&&req.method==='POST'){
  try{
   const nonce=cookie(req,'nonce');
   if(!nonce||req.headers.get('content-type')!=='application/json')return error(403);
   const {credential}=await req.json();
   const {payload:p}=await jwtVerify(credential,resolve,{algorithms:['RS256'],issuer:['accounts.google.com','https://accounts.google.com'],audience:env.GOOGLE_CLIENT_ID,requiredClaims:['exp','iat','sub'],maxTokenAge:'5m'});
   if(p.nonce!==nonce||p.email_verified!==true||p.email?.toLowerCase()!==env.OWNER_EMAIL.toLowerCase())return error(403);
   const token=await new SignJWT({owner:env.OWNER_EMAIL}).setProtectedHeader({alg:'HS256'}).setSubject(p.sub).setAudience(u.origin).setIssuedAt().setExpirationTime('12h').sign(secret(env));
   const h=new Headers(headers);h.append('Set-Cookie',set('session',token,43200));h.append('Set-Cookie',set('nonce','',0));
   return new Response(null,{status:204,headers:h});
  }catch{return error(403)}
 }
 try{
  const {payload}=await jwtVerify(cookie(req,'session')||'',secret(env),{audience:u.origin,algorithms:['HS256'],requiredClaims:['exp','sub']});
  if(payload.owner===env.OWNER_EMAIL)return null;
 }catch{}
 if(path!=='/'||req.method!=='GET')return error(401);
 const nonce=crypto.randomUUID();
 if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID))return error(503);
 return new Response(`<!doctype html><html lang="en"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Sign in · Formline</title>
<style>body{margin:0;display:grid;place-items:center;min-height:100dvh;background:#082b20;color:#f5faf4;font:16px system-ui}main{max-width:310px;padding:32px}small{color:#bffc74;letter-spacing:.2em}h1{font-size:52px;letter-spacing:-.055em;margin:12px 0}p{line-height:1.6;color:#c3d9cd;margin:0 0 26px}#msg{font-size:14px;margin-top:14px}</style>
<main><small>PRIVATE WORKSPACE</small><h1>Formline</h1><p>Sign in with your approved Google account to see your forecasts and results.</p><div id="signin"></div><p id="msg" role="status"></p></main>
<script nonce="${nonce}">function ready(){google.accounts.id.initialize({client_id:'${env.GOOGLE_CLIENT_ID}',nonce:'${nonce}',callback:async({credential})=>{try{const res=await fetch('/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential})});if(res.ok)return location.reload()}catch{}document.querySelector('#msg').textContent='Could not sign in. Check your account and reload.'}});google.accounts.id.renderButton(document.querySelector('#signin'),{theme:'outline',size:'large',shape:'pill'})}</script>
<script async src="https://accounts.google.com/gsi/client" onload="ready()"></script></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Set-Cookie':set('nonce',nonce,600),'Cross-Origin-Opener-Policy':'same-origin-allow-popups'}});
}
