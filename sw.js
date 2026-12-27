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
self.addEventListener('push',e=>{let p={};try{p=e.data?.json()||{}}catch{}const body=p.kind==='message'?'Du hast eine neue Mannschaftsnachricht.':p.kind==='training'?'Dein Training beginnt bald.':p.kind==='match'?'Dein Fußballspiel beginnt bald.':'Du hast eine neue CoachBase-Benachrichtigung.';e.waitUntil(self.registration.showNotification('CoachBase',{body,tag:typeof p.tag==='string'?p.tag:'coachbase',data:{kind:p.kind,id:typeof p.tag==='string'?p.tag.replace(/^(message|training|match|event)-/,''):''}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const d=e.notification.data||{},url=new URL(self.registration.scope);if(['message','training','match'].includes(d.kind)&&/^[0-9a-f-]{36}$/i.test(d.id||'')){url.searchParams.set('push',d.kind);url.searchParams.set('target',d.id)}const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const target=windows.find(w=>w.url.startsWith(self.registration.scope));if(target){if(url.search){target.postMessage({type:'coachbase-push-open',kind:d.kind,id:d.id});try{const navigated=await target.navigate(url.href);if(navigated)return navigated.focus()}catch{} }return target.focus()}return self.clients.openWindow(url.href)})())});