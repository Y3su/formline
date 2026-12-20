if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
const footer=document.createElement('footer');
footer.style.cssText='display:flex;justify-content:center;gap:12px;padding:22px 8px 100px;flex-wrap:wrap';
footer.innerHTML='<button class="button" id="saveOffline">Save offline forecasts</button><button class="button" id="signOut">Sign out</button><output role="status"></output><dialog><form method="dialog"><h2>Offline forecasts</h2><p>Save this device’s five-minute estimates with a separate passphrase. Signing out removes this copy.</p><input type="password" minlength="12" required autocomplete="new-password" aria-label="Offline passphrase" placeholder="At least 12 characters"><button class="button" value="save">Save</button><button class="button" value="cancel" formnovalidate>Cancel</button></form></dialog>';
document.querySelector('.main-shell').append(footer);
const dialog=footer.querySelector('dialog'),status=footer.querySelector('output');
footer.querySelector('#saveOffline').onclick=()=>{dialog.returnValue='';dialog.showModal()};
dialog.onclose=async()=>{
 const input=dialog.querySelector('input'),pass=input.value;input.value='';
 if(dialog.returnValue!=='save'||pass.length<12)return;
 try{
  await navigator.serviceWorker.ready;
  const r=await fetch('/api/picks',{cache:'no-store'});
  if(!r.ok)throw Error();
  const rows=(await r.json()).games.filter(g=>!g.result&&!g.missing&&Date.parse(g.start)>Date.now()&&g.history.at(-1)?.early).map(g=>{
   const v=g.history.at(-1);return [g.home,g.away,g.start,v.at,1-v.early.yes];
  });
  if(!rows.length)throw Error();
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),enc=new TextEncoder();
  const raw=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},raw,{name:'AES-GCM',length:256},false,['encrypt']);
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify({at:Date.now(),rows})));
  localStorage.setItem('fl-offline-v1',JSON.stringify([[...salt],[...iv],[...new Uint8Array(bytes)]]));
  status.textContent=rows.length+' forecasts saved offline';
 }catch{status.textContent='Unable to refresh offline copy. Check your connection.'}
};
footer.querySelector('#signOut').onclick=()=>{
 localStorage.removeItem('fl-offline-v1');
 const form=document.createElement('form');form.action='/auth/logout';form.method='post';document.body.append(form);form.submit();
};
