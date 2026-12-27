// Offline: node --test tests/*.cjs. The app runs with a minimal DOM and a fake Supabase client.
const {test}=require('node:test');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const html=readFileSync(join(__dirname,'../index.html'),'utf8');
const source=html.split('<script id="coachbaseModule" type="module">')[1].split('</script>')[0].replace(/^import .*$/m,'');
class Element {
  children=[];attributes={};value='';textContent='';hidden=false;style={};
  classList={toggle:(key,v)=>this[key]=v};
  append(...items){this.children.push(...items)}
  prepend(...items){this.children=this.children.filter(c=>!items.includes(c));this.children.unshift(...items)}
  replaceChildren(...items){this.children=items}
  contains(node){return node===this||this.children.some(c=>c.contains?.(node))}
  setAttribute(k,v){this.attributes[k]=v}
  removeAttribute(k){delete this.attributes[k]}
  querySelectorAll(){return []} select(){this.selected=true} after(){} focus(){} addEventListener(){}
  showModal(){this.open=true}
  close(){this.open=false}
  get text(){return [this.textContent,...this.children.map(c=>c.text)].join(' ')}
}
const tomorrow=new Date(Date.now()+86400000).toISOString();
const later=new Date(Date.now()+172800000).toISOString();
const fixtures=()=>({
  teams:[{id:'a',name:'FC Test',owner_id:'u',crest:'data:image/png;base64,AA=='},{id:'b',name:'SV Test',owner_id:'u'}],
  events:[{team_id:'a',title:'Lauftraining',starts_at:tomorrow,kind:'training',location:'Platz 2'},
    {team_id:'a',title:'Altes Spiel',starts_at:'2001-01-01T00:00:00Z',kind:'match'}],
  matches:[{team_id:'a',opponent:'TSV Test',starts_at:later}],
  players:[{team_id:'a',archived:false},{team_id:'a',archived:true}]
});
async function app(rows=fixtures()){
  const e={},writes=[],saved=[];
  for(const [,id,attrs] of html.matchAll(/ id="(\w+)"([^>]*)>/g)){
    e[id]=new Element();e[id].hidden=attrs.includes('hidden');
  }
  const document={
    body:new Element(),createElement:()=>new Element(),createElementNS:()=>new Element(),
    getElementById:id=>e[id],querySelector:()=>new Element(),addEventListener(){}
  };
  function from(table){
    const filters={};
    const results=()=>rows[table]?.filter(r=>Object.entries(filters).every(([k,v])=>r[k]===v));
    return {
      eq(k,v){filters[k]=v;return this},gte(){return this},order(){return this},select(){return this},abortSignal(){return this},limit(){return this},
      maybeSingle(){return {data:results()?.[0]??null}},
      insert(row){if(rows.reject)return {error:{code:'42501'}};saved.push([table,JSON.parse(JSON.stringify(row))]);writes.push([table,row.name,row.owner_id]);if(table==="team_invites")return {select:()=>({single:()=>({data:{token:"test-link",expires_at:tomorrow}})})};return {data:null}},
      then(resolve){
        const data=rows[table];
        resolve(data?{data:results()}:{error:Error('unavailable')});
      }
    };
  }
  const ctx=vm.createContext({document,window:{addEventListener(){},scrollTo(){},matchMedia:()=>({matches:false})},
    navigator:{},URL,URLSearchParams,AbortController,setTimeout,clearTimeout,setInterval(){},location:new URL('https://test.invalid/'),
    fetch:async()=>({ok:false}),createClient:()=>({auth:{getUser:async()=>({data:{user:{id:rows.account||'u'}}}),getSession:async()=>({data:{session:{user:{id:'u'}}}})},from})});
  const run=code=>vm.runInContext(code,ctx);
  run(source);
  await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(e.status.textContent,/Startfehler/);
  return {e,run,writes,saved};
}
test('home shows next training, match, details and active roster only',async()=>{
  const {e,writes}=await app();
  assert.equal(e.teamTitle.textContent,'FC Test');
  assert.equal(e.teamPhoto.children.length,1);
  assert.match(e.panel.text,/Nächstes Training.*Lauftraining.*Morgen.*Platz 2.*Nächstes Spiel.*TSV Test.*1 Spieler im Kader.*2 Kommende Termine/);
  assert.doesNotMatch(e.panel.text,/Altes Spiel/);
  e.panel.children[1].onclick();
  assert(e.eventDialog.open);assert.match(e.eventDialog.text,/Platz 2/);
  e.eventDialog.children.at(-1).onclick();assert(!e.eventDialog.open);
  assert.deepEqual(writes,[]);
});
test('calendar and fixtures merge only matching games, without changing the input',async()=>{
  const data=fixtures();
  data.events.push({team_id:'a',title:'FC Test gegen TSV Test',starts_at:later,kind:'match',location:'Nordplatz'});
  data.matches.push({team_id:'a',opponent:'FSV West',starts_at:later});
  const before=JSON.stringify(data);
  const {e}=await app(data);
  assert.match(e.panel.text,/Nordplatz.*FSV West.*3 Kommende Termine/);
  assert.equal((e.panel.text.match(/TSV Test/g)||[]).length,1);
  assert.equal(JSON.stringify(data),before);
});
test('team switch clears old picture and appointments',async()=>{
  const {e}=await app();
  e.teams.value='b';await e.teams.onchange();
  assert.equal(e.teamTitle.textContent,'SV Test');
  assert.equal(e.teamPhoto.children.length,0);
  assert.match(e.panel.text,/Noch keine kommenden Termine/);
  assert.doesNotMatch(e.panel.text,/Lauftraining|TSV Test/);
});
test('partial read failure still shows training and offers retry',async()=>{
  const data=fixtures();delete data.matches;
  const {e}=await app(data);
  assert.match(e.panel.text,/Spieltage.*Erneut versuchen.*Lauftraining/);
  data.matches=fixtures().matches;
  await e.panel.children[1].children[0].onclick();
  assert.match(e.panel.text,/TSV Test/);
});
test('selected tab, More menu and team dialog',async()=>{
  const {e,run,writes}=await app();
  const active=()=>e.nav.children.map(b=>b.attributes['aria-current']==='page'?b.attributes['aria-label']:null).filter(Boolean);
  assert.deepEqual(active(),['Start']);
  await e.nav.children[1].onclick();
  assert.deepEqual(active(),['Kader']);
  e.nav.children[4].onclick();assert.deepEqual(active(),['Mehr']);
  run('addTeam.onclick()');assert(e.teamDialog.open);
  assert.deepEqual(active(),['Kader']);
  e.cancelTeam.onclick();assert(!e.teamDialog.open);assert.deepEqual(writes,[]);
});
test('no team: creation remains accessible and blank names are rejected',async()=>{
  const {e,writes}=await app({teams:[]});
  assert(e.teamBar.hidden);
  e.panel.children.find(c=>c.textContent==='Mannschaft erstellen').onclick();
  assert(e.teamDialog.open);
  await e.createTeamForm.onsubmit({preventDefault(){}});
  assert.deepEqual(writes,[]);
  e.teamname.value=' Neue Elf ';
  await e.createTeamForm.onsubmit({preventDefault(){}});
  assert.deepEqual(writes,[['teams','Neue Elf','u']]);
  assert(!e.teamDialog.open);
});
function shortcut(s,key){
  const grid=s.e.panel.children.find(c=>c.className==='cb-shortcuts');
  const b=grid.children.find(c=>c.className===key);b.onclick();
  const d=s.e.quickDialog;assert(d.open);
  const form=d.children.at(-1);
  const fields=Object.fromEntries(form.children.filter(x=>x.children[0]?.name).map(x=>[x.children[0].name,x.children[0]]));
  return {fields,form,submit:()=>form.onsubmit({preventDefault(){}}),cancel:()=>form.children.at(-1).children[0].onclick()};
}
test('four actions are available to owners and coaches only, scoped to the current team',async()=>{
  const rows=fixtures();rows.teams.forEach(t=>t.owner_id='other');
  rows.team_members=[{team_id:'a',role:'coach',user_id:'u'},{team_id:'b',role:'player',user_id:'u'}];
  const s=await app(rows);
  assert.match(s.e.panel.text,/Training erstellen.*Spiel anlegen.*Spieler hinzufügen.*Mannschaft informieren/);
  const {fields,submit}=shortcut(s,'message');
  fields.body.value='Gemeinsames Training';
  assert.deepEqual(s.writes,[]);
  await submit();
  assert.deepEqual(s.saved,[['messages',{team_id:'a',author_id:'u',body:'Gemeinsames Training'}]]);
  s.e.teams.value='b';await s.e.teams.onchange();
  assert.doesNotMatch(s.e.panel.text,/Schnellzugriff/);
  s.run("openQuick('training','b','u')");assert(!s.e.quickDialog.open);
});
test('training validates time and saves exactly once after repeated submit',async()=>{
  const s=await app();
  const {fields,submit}=shortcut(s,'training');
  fields.starts_at.value='2000-01-01T12:30';await submit();assert.deepEqual(s.writes,[]);
  assert.match(s.e.quickDialog.text,/Zukunft/);
  fields.starts_at.value=tomorrow;fields.location.value=' Platz 1 ';
  await Promise.all([submit(),submit()]);
  assert.deepEqual(s.saved,[['events',{team_id:'a',title:'Training',kind:'training',location:'Platz 1',notes:null,starts_at:tomorrow}]]);
  assert(!s.e.quickDialog.open);
});
test('game destination chooses exactly one table and preserves venue in calendar',async()=>{
  const s=await app();
  let view=shortcut(s,'match');
  view.fields.opponent.value='FC Nord';view.fields.starts_at.value=tomorrow;view.fields.location.value='Arena';
  await view.submit();
  assert.deepEqual(s.saved,[['events',{team_id:'a',kind:'match',title:'Spiel gegen FC Nord',starts_at:tomorrow,location:'Arena',notes:null}]]);
  view=shortcut(s,'match');view.fields.target.value='matches';view.fields.target.onchange();
  view.fields.opponent.value='SV Süd';view.fields.starts_at.value=later;await view.submit();
  assert.deepEqual(s.saved[1],['matches',{team_id:'a',opponent:'SV Süd',starts_at:later}]);assert.equal(s.saved.length,2);
});
test('roster shortcut handles invalid numbers, cancellation and number zero',async()=>{
  const s=await app();const v=shortcut(s,'player');
  v.fields.name.value=' Testspieler ';v.fields.shirt_number.value='-1';await v.submit();
  assert.deepEqual(s.saved,[]);v.cancel();assert(!s.e.quickDialog.open);
  const fresh=shortcut(s,'player');assert.equal(fresh.fields.name.value,'');
  fresh.fields.name.value=' Testspieler ';fresh.fields.shirt_number.value='0';await fresh.submit();
  assert.deepEqual(s.saved,[['players',{team_id:'a',name:'Testspieler',position:null,shirt_number:0}]]);
});
test('stale identity, revoked role, offline, blank content and server denial preserve draft without a successful write',async()=>{
  const rows=fixtures(),s=await app(rows),v=shortcut(s,'message');
  v.fields.body.value='   ';await v.submit();assert.match(s.e.quickDialog.text,/4.000/);
  v.fields.body.value='Entwurf';
  s.run('navigator.onLine=false');await v.submit();assert.match(s.e.quickDialog.text,/offline/);
  s.run('navigator.onLine=true');rows.account='other';await v.submit();
  assert.match(s.e.quickDialog.text,/Berechtigung/);
  rows.account='u';rows.reject=true;await v.submit();rows.reject=false;
  rows.teams[0]={...rows.teams[0],owner_id:'other'};await v.submit();
  assert(s.e.quickDialog.open);assert.equal(v.fields.body.value,'Entwurf');assert.deepEqual(s.saved,[]);
});
test('switching team with a draft open cannot post to the next team',async()=>{
  const s=await app(),v=shortcut(s,'message');
  v.fields.body.value='Entwurf';
  s.e.teams.value='b';await s.e.teams.onchange();await v.submit();
  assert(!s.e.quickDialog.open);assert.deepEqual(s.writes,[]);
});
test('role label, management visibility and team switch match the active membership',async()=>{
  const rows=fixtures();
  rows.teams[1].owner_id='other';
  rows.team_members=[{team_id:'b',user_id:'u',role:'player'}];
  const {e,run,writes}=await app(rows);
  assert.equal(e.teamRole.textContent,'Haupttrainer');
  assert.equal(run('menu.children[2].hidden'),false);
  e.teams.value='b';await e.teams.onchange();
  assert.equal(e.teamRole.textContent,'Spieler');
  assert.equal(run('menu.children[2].hidden'),true);
  assert(run("allNav.find(b=>b.cbMode==='members').hidden"));
  assert(run("allNav.find(b=>b.cbMode==='dragpitch').hidden"));
  await run("allNav.find(b=>b.cbMode==='members').onclick()");
  assert.doesNotMatch(e.panel.text,/Einmaligen Link/);
  rows.team_members[0].role='coach';await run('render()');
  assert.equal(e.teamRole.textContent,'Co-Trainer');
  assert(run("allNav.find(b=>b.cbMode==='members').hidden"));
  assert(!run("allNav.find(b=>b.cbMode==='dragpitch').hidden"));
  assert.deepEqual(writes,[]);
});
test('owner creates one team link explicitly, with role, expiry and separate clipboard gesture',async()=>{
  const {e,run,saved}=await app();
  run("navigator.clipboard={writeText:async text=>window.clip=text}");
  await run("allNav.find(b=>b.cbMode==='members').onclick()");
  const box=e.panel.children.at(-1),choice=box.children[0].children[0];
  choice.value='coach';choice.onchange();
  assert.deepEqual(saved,[]);
  await Promise.all([box.children[2].onclick(),box.children[2].onclick()]);
  assert.deepEqual(saved,[['team_invites',{team_id:'a',role:'coach'}]]);
  assert.match(box.text,/FC Test · Co-Trainer.*verwendbar bis/);
  assert.equal(run('window.clip'),undefined);
  const output=box.children.at(-1);
  await output.children[3].onclick();assert.equal(run('window.clip'),'https://test.invalid/?invite=test-link');
  run('navigator.clipboard=undefined');await output.children[3].onclick();
  assert(output.children[2].selected);
  choice.value='player';choice.onchange();assert.equal(output.children.length,0);
});
test('iPhone in Safari gets installation guidance without requesting permission',async()=>{
  const {e,run,writes}=await app();run("navigator.userAgent='iPhone'");
  await run('prefsButton.onclick()');
  assert.match(e.panel.text,/Zum Home-Bildschirm/);
  assert.doesNotMatch(e.panel.text,/Automatischer Versand aktiv/);
  assert.deepEqual(writes,[]);
});
test('push requires permission, a local subscription and registration for the signed-in user',async()=>{
  const rows=fixtures(),s=await app(rows);
  s.run("window.PushManager={};window.Notification={permission:'denied'};navigator.serviceWorker={getRegistration:async()=>({active:true,pushManager:{getSubscription:async()=>window.sub}})}");
  const state=()=>s.run("localPushState('u')");
  assert.match((await state()).hint,/blockiert/);
  s.run("window.Notification.permission='granted'");
  assert((await state()).enable);
  s.run("window.sub={endpoint:'local'}");
  rows.push_subscriptions=[{user_id:'other',endpoint:'local',id:1}];
  assert(!(await state()).test);
  rows.push_subscriptions.push({user_id:'u',endpoint:'local',id:2});
  assert((await state()).test);
  await s.run("prefsButton.onclick()");
  assert.match(s.e.panel.text,/für dein Konto registriert/);
  assert.deepEqual(s.saved,[]);
});
test('test push is requested only by a deliberate tap for the active device',async()=>{
  const rows=fixtures();
  rows.push_subscriptions=[{user_id:'u',endpoint:'device',id:1}];
  const {e,run}=await app(rows);
  run("window.PushManager={};window.Notification={permission:'granted'};navigator.serviceWorker={getRegistration:async()=>({active:true,pushManager:{getSubscription:async()=>({endpoint:'device'})}})};window.invokes=[];db.functions={invoke:async(name,data)=>{window.invokes.push([name,data.body.endpoint]);return {data:{accepted:true}}}}");
  await run('prefsButton.onclick()');
  assert.equal(run('window.invokes.length'),0);
  const testButton=e.panel.children[1].children.find(b=>b.textContent==='Push-Testnachricht senden');
  assert(!testButton.hidden&&!testButton.disabled);
  await Promise.all([testButton.onclick(),testButton.onclick()]);
  assert.equal(run('JSON.stringify(window.invokes)'),JSON.stringify([['push-test','device']]));
  assert.match(e.panel.text,/angenommen/);
});
