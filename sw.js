// Store just the display language for offline visits and generic push notifications.
const copy={
  de:['Keine Verbindung','Prüfe WLAN oder mobile Daten und lade die App erneut.','Erneut versuchen','Du hast eine neue Mannschaftsnachricht.','Dein Training beginnt bald.','Dein Fußballspiel beginnt bald.','Du hast eine neue Squad2Turf-Benachrichtigung.'],
  en:['No connection','Check Wi-Fi or mobile data and reload the app.','Try again','You have a new team message.','Training starts soon.','Your match starts soon.','You have a new Squad2Turf notification.'],
  tr:['Bağlantı yok','Wi-Fi veya mobil veriyi kontrol edip uygulamayı yenile.','Tekrar dene','Yeni bir takım mesajın var.','Antrenmanın yakında başlıyor.','Maçın yakında başlıyor.','Yeni bir Squad2Turf bildirimin var.']
};
let activeLanguage;
function preference(value){
  if(typeof indexedDB==='undefined')return Promise.resolve();
  return new Promise(resolve=>{
    const op=indexedDB.open('coachbase-ui',1);
    op.onupgradeneeded=()=>op.result.createObjectStore('settings');
    op.onblocked=op.onerror=()=>resolve();
    op.onsuccess=()=>{
      const db=op.result;
      try{
        const tx=db.transaction('settings',value?'readwrite':'readonly'),store=tx.objectStore('settings');
        const request=value?store.put(value,'language'):store.get('language');
        tx.oncomplete=()=>resolve(request.result);
        tx.onabort=tx.onerror=()=>resolve();
      }catch{resolve()}finally{db.close()}
    };
  }).catch(()=>undefined);
}
async function language(){
  if(activeLanguage)return activeLanguage;
  const saved=await preference();
  return activeLanguage||(Object.hasOwn(copy,saved)?saved:'de');
}
self.addEventListener('message',event=>{
  const value=event.data?.language;
  if(!['squad2turf-language','coachbase-language'].includes(event.data?.type)||typeof value!=='string'||!Object.hasOwn(copy,value))return;
  activeLanguage=value;
  event.waitUntil(preference(value));
});
self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));// Do not keep personal data or authentication responses in an offline cache.
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
  event.respondWith(fetch(event.request,{cache:'no-store'}).catch(async()=>{
    const code=await language(),[title,hint,retry]=copy[code];
    return new Response(
    `<!doctype html><html lang="${code}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Squad2Turf · Offline</title><style>body{background:#101c30;color:#f1f5f9;font:17px/1.55 system-ui;max-width:32rem;margin:10vh auto;padding:20px}span{color:#0bc5f4}button{padding:14px 20px;border:0;border-radius:12px;background:#235bd3;color:white;font:inherit}</style>
    <h1>Squad<span>2</span>Turf</h1><h2>${title}</h2><p>${hint}</p>
    <button onclick="location.reload()">${retry}</button></html>`,
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )}));
});
self.addEventListener('push',e=>{
  let p={};try{p=e.data?.json()||{}}catch{}
  e.waitUntil(language().then(code=>{
    const receipt=p?.kind==='test'&&typeof p.receipt==='string'&&/^[A-F0-9]{8}$/.test(p.receipt)?p.receipt:'';
    const body=copy[code][p.kind==='message'?3:p.kind==='training'?4:p.kind==='match'?5:6]+(receipt?' #'+receipt:'');
    return self.registration.showNotification('Squad2Turf',{body,icon:new URL('icon-192.png?v=s2t1',self.registration.scope).href,
      tag:receipt?'test-'+receipt:typeof p.tag==='string'?p.tag:'squad2turf',
      data:{kind:p.kind,id:typeof p.tag==='string'?p.tag.replace(/^(message|training|match|event)-/,''):''}});
  }));
});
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
      if(valid)target.postMessage({type:'squad2turf-push-open',kind,id});
      return target.focus();
    }
    if(valid){url.searchParams.set('push',kind);url.searchParams.set('target',id)}
    return self.clients.openWindow(url.href);
  })());
});
