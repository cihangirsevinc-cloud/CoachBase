self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));// Do not keep personal data or authentication responses in an offline cache.
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
  event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>new Response(
    `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>CoachBase · Offline</title><style>body{background:#101c30;color:#f1f5f9;font:17px/1.55 system-ui;max-width:32rem;margin:10vh auto;padding:20px}span{color:#a6c5ff}button{padding:14px 20px;border:0;border-radius:12px;background:#235bd3;color:white;font:inherit}</style>
    <h1>Coach<span>Base</span></h1><h2>Keine Verbindung</h2><p>Prüfe WLAN oder mobile Daten und lade die App erneut.</p>
    <button onclick="location.reload()">Erneut versuchen</button></html>`,
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
self.addEventListener('push',e=>{let p={};try{p=e.data?.json()||{}}catch{}const body=p.kind==='message'?'Du hast eine neue Mannschaftsnachricht.':p.kind==='training'?'Dein Training beginnt bald.':p.kind==='match'?'Dein Fußballspiel beginnt bald.':'Du hast eine neue CoachBase-Benachrichtigung.';e.waitUntil(self.registration.showNotification('CoachBase',{body,icon:new URL('icon-192.png?v=cb1',self.registration.scope).href,tag:typeof p.tag==='string'?p.tag:'coachbase',data:{kind:p.kind,id:typeof p.tag==='string'?p.tag.replace(/^(message|training|match|event)-/,''):''}}))});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const {kind,id}=event.notification.data||{},url=new URL(self.registration.scope);
    const valid=['message','training','match'].includes(kind)&&/^[0-9a-f-]{36}$/i.test(id||'');
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const target=windows.find(w=>{
      const page=new URL(w.url);
      return page.origin===url.origin&&(page.pathname===url.pathname||page.pathname===url.pathname+'index.html');
    });
    if(target){
      // The open app handles the target. A second navigation would reload it and drop unsaved input.
      if(valid)target.postMessage({type:'coachbase-push-open',kind,id});
      return target.focus();
    }
    if(valid){url.searchParams.set('push',kind);url.searchParams.set('target',id)}
    return self.clients.openWindow(url.href);
  })());
});
