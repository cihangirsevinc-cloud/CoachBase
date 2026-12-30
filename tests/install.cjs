// PWA assets and offline behaviour. No network, accounts or device permissions required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const read=file=>readFileSync(join(__dirname,'..',file));
test('install manifest and iPhone icon reference the expected local images',()=>{
  const html=read('index.html').toString();
  const manifest=JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name,'Squad2Turf');
  assert.equal(manifest.short_name,manifest.name);
  assert.equal(manifest.id,'./');
  assert(html.includes('<title>Squad2Turf</title>'));
  assert(html.includes('name="apple-mobile-web-app-title" content="Squad2Turf"'));
  assert.equal(manifest.start_url,'./');
  assert.equal(manifest.display,'standalone');
  assert(html.includes("rel='apple-touch-icon' sizes='180x180' href='./icon-180.png?v=s2t1'"));
  assert(html.includes("rel='icon' type='image/png' sizes='32x32' href='icon-32.png?v=s2t1'"));
  assert(html.includes("rel='icon' type='image/svg+xml' sizes='any' href='icon.svg?v=s2t1'"));
  assert(manifest.icons.some(i=>i.src==='icon.svg?v=s2t1'&&i.sizes==='any'&&i.type==='image/svg+xml'));
  for(const name of ['32','180','192','512','maskable-512']){
    const size=Number(name.split('-').pop());
    const src='icon-'+name+'.png',icon=read(src);
    assert.equal(icon.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(icon.readUInt32BE(16),size);assert.equal(icon.readUInt32BE(20),size);
    if(size>=192){
      const purpose=name.startsWith('maskable')?'maskable':'any';
      assert(manifest.icons.some(i=>i.src===src+'?v=s2t1'&&i.sizes===size+'x'+size&&i.type==='image/png'&&(i.purpose||'any')===purpose));
    }
  }
});
function serviceWorker(fetch){
  const handlers={};
  vm.runInNewContext(read('sw.js').toString(),{Response,fetch,self:{addEventListener:(name,fn)=>handlers[name]=fn}});
  assert(handlers.push&&handlers.notificationclick);
  return function request(mode='navigate',method='GET'){
    let response;
    handlers.fetch({request:{mode,method},respondWith:value=>response=value});
    return response;
  };
}
test('offline page avoids caching and does not handle data requests',async()=>{
  const request=serviceWorker(async()=>{throw Error('offline')});
  const response=await request();
  assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');
  assert.match(await response.text(),/Keine Verbindung.*Erneut versuchen/s);
  assert.equal(request('cors'),undefined);assert.equal(request('navigate','POST'),undefined);
});
test('online navigation requests a fresh copy and returns the server response',async()=>{
  const response=new Response('online');
  const request=serviceWorker(async(_,options)=>{assert.equal(options.cache,'no-store');return response});
  assert.equal(await request(),response);
});
test('notifications use the current Squad2Turf icon in the app scope',async()=>{
  const handlers={},scope='https://test.invalid/CoachBase/';
  const registration={scope,showNotification:async(_,options)=>options.icon};
  vm.runInNewContext(read('sw.js').toString(),{URL,self:{registration,addEventListener:(name,fn)=>handlers[name]=fn}});
  let result;
  handlers.push({waitUntil:p=>result=p});
  assert.equal(await result,scope+'icon-192.png?v=s2t1');
});
test('push opens an event once and does not reload a running Squad2Turf tab',async()=>{
  const handlers={},calls=[],scope='https://test.invalid/CoachBase/';
  const tabs=[{url:scope+'rechtliches.html'},{url:scope+'?refresh=3',focus:()=>calls.push('focus'),postMessage:d=>calls.push(d.kind)}];
  const self={registration:{scope},clients:{matchAll:async()=>tabs,openWindow:url=>calls.push(url)},addEventListener:(name,fn)=>handlers[name]=fn};
  vm.runInNewContext(read('sw.js').toString(),{URL,self});
  const id='00000000-0000-4000-8000-000000000123';
  const click=()=>{
    let finished;
    handlers.notificationclick({notification:{data:{kind:'training',id},close(){}},waitUntil:p=>finished=p});
    return finished;
  };
  await click();assert.deepEqual(calls,['training','focus']);
  tabs.pop();await click();assert.equal(calls[2],scope+'?push=training&target='+id);
});
test('installed app launches at the project root without query strings, invite or recovery fragments',()=>{
  const manifest=JSON.parse(read('manifest.webmanifest'));
  const html=read('index.html').toString();
  const href=html.match(/<link rel=['"]manifest['"] href=['"]([^'"]+)['"]/)[1];
  for(const path of ['/','/CoachBase/']){
    const home='https://test.invalid'+path;
    const file=new URL(href,home+'?refresh=123#team_invite=private');
    assert.equal(file.href,home+'manifest.webmanifest?v=s2t1');
    for(const key of ['start_url','id','scope'])assert.equal(new URL(manifest[key],file).href,home);
    for(const entry of manifest.icons){
      const icon=new URL(entry.src,file);assert(icon.href.startsWith(home));assert(read(entry.src.split('?')[0]).length>0);
    }
  }
});

const scope='https://test.invalid/CoachBase/';
const targetId='00000000-0000-4000-8000-000000000123';
function notificationFixture(){
  const events={},windows=[],calls=[];
  let shown;
  const self={
    registration:{scope,showNotification:async(title,opts)=>{shown={title,...opts}}},
    clients:{matchAll:async()=>windows,openWindow:async url=>calls.push(url)},
    addEventListener:(name,fn)=>events[name]=fn
  };
  vm.runInNewContext(read('sw.js').toString(),{URL,self});
  async function dispatch(name,event){
    let result;
    events[name]({...event,waitUntil:p=>{result=p}});
    assert(result);await result;
  }
  return {windows,calls,
    async push(data){await dispatch('push',{data});return shown},
    click(){return dispatch('notificationclick',{notification:{data:shown.data,close(){calls.push('close')}}})}
  };
}
for(const [kind,body] of Object.entries({
  message:'Du hast eine neue Mannschaftsnachricht.',
  training:'Dein Training beginnt bald.',
  match:'Dein Fußballspiel beginnt bald.'
})){
  test('Push '+kind+' zeigt neutralen Text und öffnet bei Kaltstart genau das Ziel',async()=>{
    const f=notificationFixture();
    const tag=kind+'-'+targetId;
    const shown=await f.push({json:()=>({kind,tag,title:'Testverein',body:'Privater Inhalt'})});
    assert.equal(shown.title,'Squad2Turf');assert.equal(shown.body,body);
    assert.equal(shown.tag,tag);assert.equal(shown.data.id,targetId);assert.equal(shown.data.kind,kind);
    f.windows.push({url:scope+'rechtliches.html'},{url:'https://other.invalid/CoachBase/'});
    await f.click();
    assert.deepEqual(f.calls,['close',scope+'?push='+kind+'&target='+targetId]);
  });
  test('Push '+kind+' gibt das Ziel an das offene App-Fenster weiter',async()=>{
    const f=notificationFixture();
    await f.push({json:()=>({kind,tag:kind+'-'+targetId})});
    f.windows.push({url:scope+'index.html?refresh=1',postMessage:msg=>f.calls.push([msg.type,msg.kind,msg.id]),focus:()=>f.calls.push('focus')});
    await f.click();
    assert.deepEqual(f.calls,['close',['squad2turf-push-open',kind,targetId],'focus']);
  });
}
test('Leere und unlesbare Push-Nachrichten öffnen nur die Startadresse',async()=>{
  for(const data of [null,{json(){throw new Error('invalid')}},{json:()=>({kind:'unknown',tag:'event-'+targetId})}]){
    const f=notificationFixture();
    const shown=await f.push(data);
    assert.equal(shown.body,'Du hast eine neue Squad2Turf-Benachrichtigung.');
    await f.click();
    assert.deepEqual(f.calls,['close',scope]);
  }
});
for(const [language,label,offline] of [['tr','Maçın yakında başlıyor.','Bağlantı yok'],['en','Your match starts soon.','No connection']]){
  test('Push und Offline-Hilfe · '+language,async()=>{
    let work,shown,reply;
    const handlers={},self={registration:{scope,showNotification:async(_,opts)=>shown=opts},
      addEventListener:(name,fn)=>handlers[name]=fn};
    vm.runInNewContext(read('sw.js').toString(),{URL,Response,self,fetch:async()=>{throw Error('offline')}});
    const waitUntil=value=>work=value;
    handlers.message({data:{type:'coachbase-language',language},waitUntil});
    await work;
    handlers.message({data:{type:'squad2turf-language',language:'__proto__'},waitUntil});
    handlers.push({data:{json:()=>({kind:'match',tag:'match-'+targetId,body:'private'})},waitUntil});
    await work;
    assert.equal(shown.body,label);
    assert.equal(shown.data.id,targetId);
    handlers.fetch({request:{mode:'navigate',method:'GET'},respondWith:p=>reply=p});
    const body=await (await reply).text();
    assert(body.includes(offline)&&body.includes('lang="'+language+'"'));
  });
}

test('A test receipt has its own notification tag, never a team destination',async()=>{
  const f=notificationFixture();
  for(const receipt of ['12AB34CD','44332211']){
    const shown=await f.push({json:()=>({kind:'test',receipt,body:'untrusted'})});
    assert.equal(shown.body,'Du hast eine neue Squad2Turf-Benachrichtigung. #'+receipt);
    assert.equal(shown.tag,'test-'+receipt);
  }
  await f.click();
  assert.deepEqual(f.calls,['close',scope]);
  for(const receipt of ['text','0123XYZ0','DEADBEEF0',null]){
    const shown=await f.push({json:()=>({kind:'test',receipt})});
    assert.equal(shown.body,'Du hast eine neue Squad2Turf-Benachrichtigung.');
  }
});
