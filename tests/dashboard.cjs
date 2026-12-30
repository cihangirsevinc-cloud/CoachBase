// Offline: node --test tests/*.cjs. The app runs with a minimal DOM and a fake Supabase client.
const {test}=require('node:test');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const html=readFileSync(join(__dirname,'../index.html'),'utf8');
const source=html.split('<script id="squad2turfModule" type="module">')[1].split('</script>')[0].replace(/^import .*$/m,'');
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
  scrollIntoView(){} showModal(){this.open=true}
  close(){this.open=false}
  get text(){return [this.textContent,...this.children.map(c=>c.text)].join(' ')}
}
const tomorrow=new Date(Date.now()+86400000).toISOString();
const later=new Date(Date.now()+172800000).toISOString();
const fixtures=()=>({
  teams:[{id:'a',name:'FC Test',owner_id:'u',crest:'data:image/png;base64,AA=='},{id:'b',name:'SV Test',owner_id:'u'}],
  messages:[],event_responses:[],events:[{id:'training-id',team_id:'a',title:'Lauftraining',starts_at:tomorrow,kind:'training',location:'Platz 2'},
    {id:'past-id',team_id:'a',title:'Altes Spiel',starts_at:'2001-01-01T00:00:00Z',kind:'match'}],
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
    const filters={};let since=null,until=null,patch=null,inserted=null,lo=0,hi=Infinity;
    const results=()=>rows[table]?.filter(r=>(!since||Date.parse(r[since[0]])>=Date.parse(since[1]))&&
      (!until||Date.parse(r[until[0]])<=Date.parse(until[1]))&&Object.entries(filters).every(([k,v])=>Array.isArray(v)?v.includes(r[k]):k==='starts_at'?Date.parse(r[k])===Date.parse(v):r[k]===v));
    return {
      range(l,h){lo=l;hi=h+1;return this},in(k,v){filters[k]=v;return this},
      upsert(row,options){
        if(table==='attendance'){
          assert.equal(options.onConflict,'event_id,player_id');
          if(Array.isArray(row)){
            if(rows.reject)return {error:Error('rejected')};
            saved.push([table,JSON.parse(JSON.stringify(row))]);return {data:null};
          }
          return {select:()=>({single:async()=>{
            if(rows.beforeAttendanceSave)await rows.beforeAttendanceSave(row);
            if(rows.reject)return {error:Error('rejected')};
            saved.push([table,JSON.parse(JSON.stringify(row))]);
            const old=rows.attendance.find(r=>r.player_id===row.player_id&&r.event_id===row.event_id);
            if(old)Object.assign(old,row);else rows.attendance.push({...row});
            return {data:rows.attendanceResult||row};
          }})};
        }
        assert.equal(table,'event_responses');assert.equal(options.onConflict,'event_id,user_id');
        return {select:()=>({single:()=>{
          if(rows.reject)return {error:Error('rejected')};
          saved.push([table,JSON.parse(JSON.stringify(row))]);
          const old=rows[table].find(r=>r.user_id===row.user_id&&r.event_id===row.event_id);
          if(old)Object.assign(old,row);else rows[table].push({...row});
          return {data:row};
        }})};
      },
      update(value){patch=value;return this},
      is(k,v){filters[k]=v;return this},
      eq(k,v){filters[k]=v;return this},gte(k,v){since=[k,v];return this},lte(k,v){until=[k,v];return this},order(){return this},select(){return this},abortSignal(){return this},limit(){return this},
      maybeSingle(){return {data:results()?.[0]??null}},
      insert(row){
        if(table==='match_player_stats'){inserted=row;return this}
        if(table==='messages'&&!rows.reject){
          assert.match(row.id,/^[0-9a-f-]{36}$/);
          if(rows.messages.some(m=>m.id===row.id))return {error:{code:'23505'}};
          rows.messages.push({...row,created_at:new Date().toISOString()});
          if(rows.loseConfirmation){rows.loseConfirmation=false;return {error:{code:'504'}}}
        }
        if(table==='lineups'&&!rows.reject)rows.lineups.push({id:'new',...row});
        if(rows.reject)return {error:{code:'42501'}};saved.push([table,JSON.parse(JSON.stringify(row))]);writes.push([table,row.name,row.owner_id]);if(table==="team_invites"){
          const invite={...row,token:"00000000-0000-4000-8000-000000000123",expires_at:tomorrow,used_at:null,...rows.inviteResult};
          (rows.team_invites??=[]).push(invite);
          return {select:()=>({single:()=>({data:{...invite}})})};
        }return {data:null}},
      then(resolve){
        if(inserted){
          if(rows.reject)return resolve({error:Error()});
          saved.push([table,JSON.parse(JSON.stringify(inserted))]);rows[table].push(inserted);
          return resolve({data:[inserted]});
        }
        if(patch){
          if(rows.reject)return resolve({error:{code:'42501'}});
          const found=results();
          for(const item of found){
            saved.push([table,JSON.parse(JSON.stringify(patch))]);Object.assign(item,patch);
          }
          return resolve({data:found});
        }
        const data=rows[table];
        const found=results();
        if(table==='messages'&&found)found.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
        resolve(data?{data:found.slice(lo,hi).map(row=>({...row}))}:{error:Error('unavailable')});
      }
    };
  }
  const storage=rows.storage||new Map();
  const localStorage={getItem:k=>storage.get(k)??null,setItem(k,v){if(rows.blockStorage)throw Error();storage.set(k,v)}};
  const ctx=vm.createContext({document,crypto:require("node:crypto").webcrypto,localStorage,sessionStorage:{getItem:()=>null},window:{listeners:{},addEventListener(name,fn){(this.listeners[name]??=[]).push(fn)},scrollTo(){},matchMedia:()=>({matches:false})},
    navigator:{},URL,URLSearchParams,AbortController,setTimeout,clearTimeout,setInterval(){},location:new URL('https://test.invalid/'),
    fetch:async()=>({ok:false}),createClient:()=>({auth:{onAuthStateChange:fn=>{ctx.window.authChange=fn},getUser:async()=>({data:{user:{id:rows.account||'u'}}}),getSession:async()=>({data:{session:{user:{id:'u'}}}})},from})});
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
  await e.panel.children[1].onclick();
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
  assert.deepEqual(s.saved,[['messages',{id:rows.messages[0].id,team_id:'a',author_id:'u',body:'Gemeinsames Training'}]]);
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
  await output.children[3].onclick();assert.equal(run('window.clip'),'https://squad2turf.app/#team_invite=00000000-0000-4000-8000-000000000123');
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
  run("window.PushManager={};window.Notification={permission:'granted'};navigator.serviceWorker={getRegistration:async()=>({active:true,pushManager:{getSubscription:async()=>({endpoint:'device'})}})};window.invokes=[];db.functions={invoke:async(name,data)=>{window.invokes.push([name,data.body.endpoint]);return {data:{accepted:true,requestId:data.body.requestId,receipt:'12AB34CD',recorded:true}}}}");
  await run('prefsButton.onclick()');
  assert.equal(run('window.invokes.length'),0);
  const testButton=e.panel.children[1].children.find(b=>b.textContent==='Push-Testnachricht senden');
  assert(!testButton.hidden&&!testButton.disabled);
  await Promise.all([testButton.onclick(),testButton.onclick()]);
  assert.equal(run('JSON.stringify(window.invokes)'),JSON.stringify([['push-test','device']]));
  assert.match(e.panel.text,/angenommen.*#12AB34CD/);
  run("db.functions.invoke=async()=>({data:{accepted:true,requestId:'previous',receipt:'CAFEBABE',recorded:true}})");
  await testButton.onclick();
  assert.match(e.panel.text,/nicht bestätigt/);
  assert.doesNotMatch(e.panel.text,/angenommen|12AB34CD|CAFEBABE/);
  run("db.functions.invoke=async()=>({error:{context:{status:429}}})");
  await testButton.onclick();
  assert.match(e.panel.text,/eine Minute/);
  run("db.functions.invoke=async(_,d)=>({data:{accepted:true,requestId:d.body.requestId,receipt:'DEADCAFE',recorded:false}})");
  await testButton.onclick();
  assert.match(e.panel.text,/#DEADCAFE/);
  assert.match(e.panel.text,/Speicherung der Testnummer nicht bestätigt/);
});
function member(role='player'){
  const rows=fixtures();rows.teams[0].owner_id='other';
  rows.team_members=[{team_id:'a',user_id:'u',role}];
  rows.event_responses.push({user_id:'other',event_id:'training-id',status:'no'});
  return rows;
}
const replyBlock=card=>card.children.find(c=>c.className==='reply-block');
test('player can change a reply across home, calendar and More without duplicate writes',async()=>{
  const rows=member(),{e,run,saved}=await app(rows);
  assert.match(e.panel.text,/Meine Rückmeldung: Offen/);
  await e.panel.children[1].onclick();
  const block=replyBlock(e.eventDialog),[yes]=block.children[1].children;
  assert.doesNotMatch(block.text,/Kader|1 Absage/);
  await Promise.all([yes.onclick(),yes.onclick()]);
  assert.equal(yes.attributes['aria-pressed'],'true');
  assert.deepEqual(saved,[['event_responses',{event_id:'training-id',user_id:'u',status:'yes'}]]);
  assert.match(e.panel.text,/Meine Rückmeldung: Zusage/);
  e.eventDialog.close();await e.nav.children[2].onclick();
  const card=e.panel.children.find(c=>c.cbEventId==='training-id');
  const buttons=replyBlock(card).children[1].children;
  assert.equal(buttons[0].attributes['aria-pressed'],'true');
  await buttons[1].onclick();assert.equal(buttons[1].attributes['aria-pressed'],'true');
  await run('rb.onclick()');
  assert.doesNotMatch(e.panel.text,/Altes Spiel/);
  const controls=replyBlock(e.panel.children[1]).children[1].children;
  assert.equal(controls[1].attributes['aria-pressed'],'true');
  await controls[2].onclick();assert.equal(controls[2].attributes['aria-pressed'],'true');
  const history=e.panel.children.at(-1);history.open=true;await history.ontoggle();
  assert.match(e.panel.text,/Altes Spiel/);
  assert.equal(rows.event_responses.length,2);assert.equal(rows.event_responses[0].status,'no');
  assert.deepEqual(saved.map(r=>r[1].status),['yes','no','unknown']);
});
test('coach sees own response and keeps it on failure, offline and account change',async()=>{
  const rows=member('coach');rows.event_responses.push({event_id:'training-id',user_id:'u',status:'yes'});
  const {e,run,saved}=await app(rows);await e.panel.children[1].onclick();
  const block=replyBlock(e.eventDialog),[yes,no]=block.children[1].children;
  run('navigator.onLine=false');await no.onclick();assert.match(block.text,/Offline/);
  run('navigator.onLine=true');rows.account='changed';await no.onclick();assert.match(block.text,/geändert/);
  rows.account='u';rows.reject=true;await no.onclick();assert.match(block.text,/nicht bestätigt/);
  assert.equal(yes.attributes['aria-pressed'],'true');
  assert.match(e.panel.text,/Meine Rückmeldung: Zusage/);
  rows.reject=false;await run("loadTeams('b')");assert(!e.eventDialog.open);
  assert.equal(e.teamTitle.textContent,'SV Test');
  await no.onclick();assert.deepEqual(saved,[]);
});
test('owner sees totals and only linked non-archived roster names, no responses on stats fixtures',async()=>{
  const rows=fixtures();
  rows.players=['Anna','Ben','Carlo','Dora','Eva'].map((name,i)=>({team_id:'a',name,account_id:i===3?null:'id'+i,archived:i===4}));
  rows.event_responses=['yes','no','unknown','yes'].map((status,i)=>({event_id:'training-id',user_id:'id'+i,status}));
  const {e,saved}=await app(rows);
  assert.match(e.panel.text,/2 Zusagen · 1 Absage/);
  await e.panel.children[1].onclick();
  const block=replyBlock(e.eventDialog);assert.doesNotMatch(block.text,/Meine Rückmeldung|Anna/);
  const detail=block.children[1];detail.open=true;await detail.ontoggle();
  assert.match(block.text,/Anna · Zusage.*Ben · Absage.*Carlo · Offen/);
  assert.doesNotMatch(block.text,/Dora|Eva|id0/);
  e.eventDialog.close();await e.panel.children[2].onclick();
  assert(!replyBlock(e.eventDialog));assert.deepEqual(saved,[]);
});
test('missing response data offers a retry instead of showing a false zero',async()=>{
  const rows=member();delete rows.event_responses;
  const {e,saved}=await app(rows);assert.match(e.panel.text,/nicht verfügbar/);
  await e.panel.children[1].onclick();const block=replyBlock(e.eventDialog);
  assert.match(block.text,/Erneut versuchen/);rows.event_responses=[];
  await block.children[1].onclick();assert.match(block.text,/Meine Rückmeldung/);
  assert.deepEqual(saved,[]);
});
test('large sets of replies are counted across pages',async()=>{
  const rows=fixtures();
  rows.event_responses=Array.from({length:505},(_,i)=>({event_id:'training-id',user_id:'id'+i,status:'yes'}));
  const {e}=await app(rows);assert.match(e.panel.text,/505 Zusagen · 0 Absagen/);
});
test('opening an event from a push reuses the calendar card and saves nothing',async()=>{
  const rows=member(),id='00000000-0000-4000-8000-000000000555';
  rows.events[0].id=id;
  const {e,run,saved}=await app(rows);
  await run("history={replaceState(){}};location.search='?push=training&target="+id+"';openPushTarget()");
  assert.equal(e.panel.children[0].cbEventId,id);
  assert.equal(e.panel.text.split('Lauftraining').length,2);
  assert.match(e.panel.text,/Termin aus Benachrichtigung.*Meine Rückmeldung/);
  assert.deepEqual(saved,[]);
});

const descendants=node=>[node,...node.children.flatMap(descendants)];
const findClass=(node,cl)=>descendants(node).filter(n=>n.className===cl);
const textButton=(node,label)=>descendants(node).find(n=>n.textContent===label);
const playerRows=node=>findClass(node,'player-row');
const rosterData=(level='owner')=>{
  const data=level==='owner'?fixtures():member(level);
  data.players=[
    {id:'p1',team_id:'a',name:'Lina Weiß',shirt_number:12,position:'Sturm',account_id:'hidden-account',archived:false},
    {id:'p2',team_id:'a',name:'Änne',shirt_number:0,position:'Torwart',archived:false},
    {id:'p3',team_id:'a',name:'Bela',shirt_number:null,position:null,archived:false},
    {id:'p4',team_id:'a',name:'Archivtest',shirt_number:7,position:'Abwehr',archived:true},
    {id:'p5',team_id:'b',name:'Fremdteam',shirt_number:1,position:'Sturm',archived:false}
  ];
  data.match_player_stats=[
    {team_id:'a',match_id:'m1',player_id:'p1',goals:1,assists:0,minutes:33},
    {team_id:'a',match_id:'m2',player_id:'p1',goals:3,assists:1,minutes:60},
    {team_id:'b',match_id:'m3',player_id:'p1',goals:10,assists:2,minutes:90},
    {team_id:'a',match_id:'m1',player_id:'p2',goals:0,assists:1,minutes:45}
  ];
  return data;
};
async function rosterApp(rows=rosterData()){
  const s=await app(rows);await s.e.nav.children[1].onclick();
  const panel=s.e.panel,profile=s.e.playerDialog;
  const open=name=>playerRows(panel).find(c=>c.text.includes(name)).onclick();
  function editor(){
    const dialog=s.e.quickDialog;assert(dialog.open);
    const form=dialog.children.at(-1);
    const fields=Object.fromEntries(descendants(form).filter(n=>n.name).map(n=>[n.name,n]));
    return {fields,submit:()=>form.onsubmit({preventDefault(){}})};
  }
  return {...s,panel,open,profile,editor};
}
test('roster combines search, position and numeric order, keeps 0 and missing numbers distinct',async()=>{
  const {panel,saved}=await rosterApp();
  assert.match(panel.text,/3 im Kader/);assert.doesNotMatch(panel.text,/Archivtest|Fremdteam|hidden-account/);
  const search=descendants(panel).find(n=>n.type==='search');
  const [filter,sort]=findClass(panel,'squad-filters')[0].children;
  const names=()=>playerRows(panel).map(r=>r.children[1].children[0].textContent);
  assert.deepEqual(names(),['Änne','Bela','Lina Weiß']);
  sort.value='number';sort.onchange();assert.deepEqual(names(),['Änne','Lina Weiß','Bela']);
  search.value='0';search.oninput();assert.deepEqual(names(),['Änne']);
  search.value='weiss';search.oninput();assert.deepEqual(names(),['Lina Weiß']);
  filter.value=textButton(filter,'Torwart').value;filter.onchange();
  assert.equal(names().length,0);textButton(panel,'Keine Treffer · Filter zurücksetzen').onclick();
  assert.equal(names().length,3);filter.value=textButton(filter,'Position offen').value;filter.onchange();
  assert.deepEqual(names(),['Bela']);assert.deepEqual(saved,[]);
});
test('profile totals are restricted to the selected team and player, with a real empty state',async()=>{
  const {profile,open,saved}=await rosterApp();
  await open('Lina');
  assert.match(profile.text,/Spielerkonto verknüpft.*4 Tore.*1 Vorlage.*93 Minuten.*2 erfasste Spieltage/);
  assert.doesNotMatch(profile.text,/hidden-account/);
  profile.close();await open('Bela');assert.match(profile.text,/noch keine Spielwerte/);
  assert.deepEqual(saved,[]);
});
test('player sees read-only roster without linking, editing or archive controls',async()=>{
  const {panel,profile,open,saved}=await rosterApp(rosterData('player'));
  await open('Lina');assert.match(profile.text,/4 Tore/);
  assert.doesNotMatch(panel.text+profile.text,/Spielerkonto|hidden-account|bearbeiten|Archiv|archiv|\+ Spieler/);
  assert.deepEqual(saved,[]);
});
test('coach can edit only profile fields, validates and saves once, keeping the account link',async()=>{
  const data=rosterData('coach');const {panel,open,profile,editor,saved,e}=await rosterApp(data);
  await open('Lina');textButton(profile,'Profil bearbeiten').onclick();
  const {fields,submit}=editor();assert.equal(fields.name.value,'Lina Weiß');
  fields.name.value='  ';await submit();assert.match(e.quickDialog.text,/Spielernamen/);
  fields.name.value=' Lina ';fields.shirt_number.value='100';await submit();
  assert.match(e.quickDialog.text,/0 und 99/);assert.deepEqual(saved,[]);
  fields.shirt_number.value='';fields.position.value=' Rechtsaußen ';
  await Promise.all([submit(),submit()]);
  assert.deepEqual(saved,[['players',{name:'Lina',shirt_number:null,position:'Rechtsaußen'}]]);
  assert.equal(data.players[0].account_id,'hidden-account');assert.match(panel.text,/Rechtsaußen/);
  assert(!e.quickDialog.open);
});
test('adding via Kader opens a clean form, cancelling writes nothing',async()=>{
  const {panel,editor,saved,e}=await rosterApp();
  textButton(panel,'+ Spieler').onclick();editor().fields.name.value='Entwurf';
  textButton(e.quickDialog,'Abbrechen').onclick();assert.deepEqual(saved,[]);
  textButton(panel,'+ Spieler').onclick();const v=editor();assert.equal(v.fields.name.value,'');
  v.fields.name.value='Test';v.fields.shirt_number.value='0';await v.submit();
  assert.deepEqual(saved,[['players',{name:'Test',team_id:'a',shirt_number:0,position:null}]]);
});
test('concurrent edit, lost role, offline, denied write and team switch protect profile',async()=>{
  const data=rosterData('coach');const {open,profile,editor,e,saved,run}=await rosterApp(data);
  await open('Änne');textButton(profile,'Profil bearbeiten').onclick();const v=editor();
  assert.equal(v.fields.shirt_number.value,'0');v.fields.name.value='Neuer Name';
  run('navigator.onLine=false');await v.submit();assert.match(e.quickDialog.text,/offline/);
  run('navigator.onLine=true');data.team_members[0].role='player';await v.submit();assert.match(e.quickDialog.text,/Berechtigung/);
  data.team_members[0].role='coach';data.reject=true;await v.submit();assert.match(e.quickDialog.text,/nicht bestätigt/);
  data.reject=false;data.players[1].name='Zwischenzeitlich geändert';await v.submit();
  assert.match(e.quickDialog.text,/Profil geändert/);assert.equal(v.fields.name.value,'Neuer Name');
  e.teams.value='b';await e.teams.onchange();await v.submit();assert(!e.quickDialog.open);
  assert.deepEqual(saved,[]);assert.match(e.panel.text,/Fremdteam/);assert.doesNotMatch(e.panel.text,/Lina/);
});
test('archive and restore are explicit, reversible and retain linked statistics',async()=>{
  const data=rosterData(),{profile,panel,open,saved}=await rosterApp(data);
  await open('Lina');textButton(profile,'Ins Archiv verschieben').onclick();textButton(profile,'Abbrechen').onclick();
  assert.deepEqual(saved,[]);
  await open('Lina');textButton(profile,'Ins Archiv verschieben').onclick();
  const confirm=textButton(profile,'Archivieren');await Promise.all([confirm.onclick(),confirm.onclick()]);
  assert.doesNotMatch(panel.text,/Lina/);
  const archive=findClass(panel,'squad-archive')[0];archive.open=true;await archive.ontoggle();
  assert.match(archive.text,/Lina/);await open('Lina');
  assert.match(profile.text,/4 Tore/);assert.doesNotMatch(profile.text,/Profil bearbeiten/);
  textButton(profile,'Wieder aufnehmen').onclick();await textButton(profile,'Wieder aufnehmen').onclick();
  assert.deepEqual(saved,[['players',{archived:true}],['players',{archived:false}]]);
  assert.equal(data.players[0].account_id,'hidden-account');assert.match(panel.text,/Lina/);
});
test('failed stats query can be retried and old dialogs close on team switch',async()=>{
  const data=rosterData();delete data.match_player_stats;
  const {open,profile,e}=await rosterApp(data);await open('Lina');
  assert.match(profile.text,/konnten nicht geladen/);
  data.match_player_stats=rosterData().match_player_stats;
  await textButton(profile,'Erneut versuchen').onclick();assert.match(profile.text,/93 Minuten/);
  e.teams.value='b';await e.teams.onchange();assert(!profile.open);
});
test('more than 250 active profiles are loaded and searchable',async()=>{
  const data=rosterData();data.players=Array.from({length:253},(_,i)=>({team_id:'a',archived:false,id:String(i),name:'Test '+i}));
  const {panel}=await rosterApp(data);
  assert.equal(playerRows(panel).length,253);assert.match(panel.text,/Test 252/);
});

function plannerData(level='owner'){
  const rows=level==='owner'?fixtures():member(level);
  rows.training_plans=[
    {id:'p',team_id:'a',title:'Passspiel',exercises:['10 Min. · Einlaufen','Doppelpass']},
    {id:'p2',team_id:'b',title:'Andere Mannschaft',exercises:['Torschuss']}
  ];
  rows.exercise_library=[
    {id:'a1',team_id:'a',title:'Rondo',duration:12,description:'Vier gegen zwei'},
    {id:'b2',team_id:'b',title:'Fremde Übung',duration:30,description:'Nur B'}
  ];
  return rows;
}
function plannerForm(e){
  const d=e.quickDialog;assert(d.open);
  const form=d.children.at(-1);
  const fields=Object.fromEntries(descendants(form).filter(n=>n.name).map(n=>[n.name,n]));
  const submit=()=>form.onsubmit({preventDefault(){}});
  return {d,form,fields,submit,click:t=>textButton(d,t).onclick()};
}
const eventCards=panel=>panel.children.filter(c=>c.cbEventId);
test('agenda loads beyond the old 100 row cut-off, filters, paginates and keeps old events accessible',async()=>{
  const rows=plannerData();
  const older=Array.from({length:259},(_,i)=>({...rows.events[1],id:'past'+i}));
  rows.events.unshift(...older);
  rows.events.push({id:'x',team_id:'a',starts_at:later,title:'Testspiel',kind:'match'});
  const {e,saved}=await app(rows);
  await e.nav.children[2].onclick();
  assert.deepEqual(eventCards(e.panel).map(r=>r.cbEventId),['training-id','x']);
  const filter=findClass(e.panel,'agenda-options')[0].children[1];
  filter.value='match';await filter.onchange();
  assert.deepEqual(eventCards(e.panel).map(r=>r.cbEventId),['x']);
  await textButton(e.panel,'Vergangen').onclick();assert.equal(eventCards(e.panel).length,15);
  await textButton(e.panel,'Weitere Termine anzeigen').onclick();assert.equal(eventCards(e.panel).length,30);
  filter.value='training';await filter.onchange();assert.match(e.panel.text,/Keine vergangenen/);
  await textButton(e.panel,'Kommend').onclick();assert.match(e.panel.text,/Lauftraining/);
  assert.deepEqual(saved,[]);
});
test('player reads plan, notes and replies, without edit, delete, copy or schedule actions',async()=>{
  const rows=plannerData('player');rows.events[0].notes='Bitte mit Ball';
  const {e,saved}=await app(rows);
  await e.nav.children[2].onclick();assert.match(e.panel.text,/Bitte mit Ball.*Meine Rückmeldung/);
  assert.doesNotMatch(e.panel.text,/\+ Termin|verwalten|Kopieren|Löschen/);
  await e.nav.children[3].onclick();assert.match(e.panel.text,/Passspiel.*10 Min.*offene Zeiten.*Doppelpass/);
  assert.doesNotMatch(e.panel.text,/\+ Plan|verwalten|Kopieren|Löschen|ansetzen|Andere Mannschaft/);
  assert.deepEqual(saved,[]);
});
test('training builder imports a team exercise, reorders and removes steps, sums minutes, saves once',async()=>{
  const {e,saved}=await app(plannerData('coach'));
  await e.nav.children[3].onclick();textButton(e.panel,'+ Plan').onclick();
  const v=plannerForm(e);v.fields.title.value='Plan A';await v.submit();
  assert.match(v.d.text,/mindestens eine/);
  await v.click('Aus Übungsbibliothek');assert.doesNotMatch(v.d.text,/Fremde Übung/);
  v.click('Übung übernehmen');v.click('+ Eigene Übung');
  const steps=()=>findClass(v.d,'plan-step');
  assert.equal(steps().length,2);
  const last=steps()[1];
  last.children[0].children[1].value='Anlaufen';
  const min=last.children[1].children[0];min.value='-1';await v.submit();assert.match(v.d.text,/ganze Minuten/);
  min.value='8';min.oninput();assert.match(v.d.text,/2 Übungen · 20 Min\./);
  textButton(last,'↑').onclick();v.click('+ Eigene Übung');
  textButton(steps()[2],'Entfernen').onclick();assert.equal(steps().length,2);
  await Promise.all([v.submit(),v.submit()]);
  assert.deepEqual(saved,[['training_plans',{team_id:'a',title:'Plan A',exercises:['8 Min. · Anlaufen','12 Min. · Rondo\nVier gegen zwei']}]]);
  assert(!v.d.open);
});
test('plan scheduling is explicit and copies the steps without modifying the plan',async()=>{
  const rows=plannerData(),original=JSON.stringify(rows.training_plans);
  const {e,saved,run}=await app(rows);await e.nav.children[3].onclick();
  const schedule=()=>textButton(e.panel,'Training ansetzen').onclick();
  schedule();plannerForm(e).click('Abbrechen');assert.deepEqual(saved,[]);
  schedule();const v=plannerForm(e);
  assert.equal(v.fields.title.value,'Passspiel');assert(v.fields.kind.disabled);
  assert.equal(v.fields.notes.value,'1. 10 Min. · Einlaufen\n2. Doppelpass');
  v.fields.starts_at.value='2000-01-01T15:30';await v.submit();assert.match(v.d.text,/zukünftigen/);
  const local=run("localMinute(new Date('"+later+"'))");
  v.fields.starts_at.value=local;v.fields.location.value=' Halle ';
  await Promise.all([v.submit(),v.submit()]);
  assert.deepEqual(saved,[['events',{team_id:'a',title:'Passspiel',kind:'training',starts_at:new Date(local).toISOString(),location:'Halle',notes:v.fields.notes.value}]]);
  assert.equal(run('mode'),'events');assert.equal(JSON.stringify(rows.training_plans),original);
});
test('calendar copies at the same local time without copying attendance or changing the original',async()=>{
  const rows=plannerData();rows.events[0].notes='Hütchen';
  const {e,saved}=await app(rows);await e.nav.children[2].onclick();
  textButton(e.panel,'Kopieren').onclick();const v=plannerForm(e);
  const next=new Date(tomorrow);next.setDate(next.getDate()+7);next.setSeconds(0,0);
  assert.equal(new Date(v.fields.starts_at.value).toISOString(),next.toISOString());
  await v.submit();
  assert.deepEqual(saved,[['events',{title:'Lauftraining',kind:'training',location:'Platz 2',notes:'Hütchen',starts_at:next.toISOString(),team_id:'a'}]]);
  assert.equal(rows.events[0].starts_at,tomorrow);
});
test('event editor keeps original seconds and linked responses when adjusting a venue',async()=>{
  const data=plannerData('coach');const replies=JSON.stringify(data.event_responses);
  const {e,saved}=await app(data);await e.nav.children[2].onclick();
  textButton(e.panel,'Bearbeiten').onclick();const v=plannerForm(e);
  v.fields.location.value='Nordplatz';await v.submit();
  assert.equal(saved.length,1);assert.equal(data.events[0].location,'Nordplatz');assert.equal(data.events[0].starts_at,tomorrow);
  assert.equal(data.events[0].id,'training-id');assert.equal(JSON.stringify(data.event_responses),replies);
});
test('duplicate calendar entry, offline, revoked access and stale team cause no writes',async()=>{
  const data=plannerData('coach'),date=new Date(tomorrow);date.setSeconds(0,0);data.events[0].starts_at=date.toISOString();
  const {e,saved,run}=await app(data);await e.nav.children[2].onclick();
  textButton(e.panel,'+ Termin').onclick();const v=plannerForm(e);
  v.fields.starts_at.value=run("localMinute(new Date('"+date.toISOString()+"'))");v.fields.title.value='lauftraining';
  await v.submit();assert.match(v.d.text,/gibt es bereits/);
  run('navigator.onLine=false');await v.submit();assert.match(v.d.text,/offline/);
  run('navigator.onLine=true');data.team_members[0].role='player';await v.submit();assert.match(v.d.text,/Berechtigung/);
  e.teams.value='b';await e.teams.onchange();await v.submit();assert(!e.quickDialog.open);
  assert.deepEqual(saved,[]);
});
test('older free-text steps survive edits, concurrent edits are detected and copies are independent',async()=>{
  const data=plannerData();const {e,saved}=await app(data);
  await e.nav.children[3].onclick();
  textButton(e.panel,'Bearbeiten').onclick();let v=plannerForm(e);
  data.training_plans[0].title='Geändert';await v.submit();assert.match(v.d.text,/inzwischen/);
  v.click('Abbrechen');assert.deepEqual(saved,[]);
  await e.nav.children[3].onclick();textButton(e.panel,'Bearbeiten').onclick();v=plannerForm(e);
  v.fields.title.value='Plan B';await v.submit();assert.equal(data.training_plans[0].title,'Plan B');
  assert.deepEqual(saved[0][1].exercises,['10 Min. · Einlaufen','Doppelpass']);
  textButton(e.panel,'Kopieren').onclick();v=plannerForm(e);await v.submit();
  assert.equal(saved[1][1].title,'Plan B (Kopie)');assert.equal(saved[1][1].id,undefined);
});
test('missing library permits manual planning, server rejection preserves draft',async()=>{
  const rows=plannerData();delete rows.exercise_library;
  const {e,saved}=await app(rows);await e.nav.children[3].onclick();textButton(e.panel,'+ Plan').onclick();
  const v=plannerForm(e);await v.click('Aus Übungsbibliothek');assert.match(v.d.text,/nicht verfügbar/);
  v.fields.title.value='Manuell';findClass(v.d,'plan-step')[0].children[0].children[1].value='Laufen';
  rows.reject=true;await v.submit();assert(v.d.open);assert.match(v.d.text,/nicht bestätigt/);
  rows.reject=false;await v.submit();assert.deepEqual(saved[0][1].exercises,['Laufen']);
});
test('weekly copy preserves local evening time across both 2027 clock changes in Berlin',async()=>{
  const prev=process.env.TZ;
  try{
    process.env.TZ='Europe/Berlin';
    const {run}=await app(plannerData());
    assert.equal(run("repeatDate('2027-03-21T18:45',0)"),'2027-03-28T18:45');
    assert.equal(run("repeatDate('2027-10-24T18:45',0)"),'2027-10-31T18:45');
    assert.equal(run("repeatDate('2027-03-21T02:30',Date.parse('2027-04-01T12:00'))"),'2027-04-04T02:30');
  }finally{if(prev===undefined)delete process.env.TZ;else process.env.TZ=prev}
});
test('calendar rejects a nonexistent local time during the clock change',async()=>{
  const prev=process.env.TZ;
  try{
    process.env.TZ='Europe/Berlin';
    const {e,saved}=await app(plannerData());
    await e.nav.children[2].onclick();textButton(e.panel,'+ Termin').onclick();
    const v=plannerForm(e);v.fields.title.value='Zeittest';v.fields.starts_at.value='2027-03-28T02:30';
    await v.submit();assert.match(v.d.text,/Ortszeit/);assert.deepEqual(saved,[]);
  }finally{if(prev===undefined)delete process.env.TZ;else process.env.TZ=prev}
});

function sportData(role='owner'){
  const rows=rosterData(role);
  rows.lineups=[];
  rows.matches=[
    {id:'m1',team_id:'a',opponent:'SV Nord',starts_at:'2021-01-02T12:00:00Z',goals_for:2,goals_against:1},
    {id:'m2',team_id:'a',opponent:'SV West',starts_at:'2021-01-03T12:00:00Z',goals_for:0,goals_against:0},
    {id:'m3',team_id:'a',opponent:'SV Ost',starts_at:later,goals_for:null,goals_against:null},
    {id:'other',team_id:'b',opponent:'Fremder Gegner',starts_at:later,goals_for:1,goals_against:4}
  ];
  for(let n=6;n<=19;n++)rows.players.push({id:'p'+n,team_id:'a',name:'Test '+n,position:'Abwehr',shirt_number:n,archived:false});
  return rows;
}
async function sportApp(page,rows=sportData()){
  const s=await app(rows),panel=s.e.panel;
  const visit=k=>s.run("allNav.find(b=>b.cbMode==='"+k+"').onclick()");
  await visit(page);
  const pins=()=>descendants(panel).filter(x=>x.className?.startsWith('field-pin'));
  const pick=(index,name)=>{
    pins()[index].onclick();
    assert(s.e.quickDialog.open);
    const b=findClass(s.e.quickDialog,'pick-player').find(b=>b.text.includes(name));
    assert(b&&!b.disabled);b.onclick();assert(!s.e.quickDialog.open);
  };
  const click=t=>textButton(panel,t).onclick();
  return {...s,panel,rows,visit,pins,pick,click};
}
test('match list distinguishes unplayed and goalless games, validates both scores with a single write',async()=>{
  const {panel,e,saved,rows}=await sportApp('matches');
  assert.match(panel.text,/1 Sieg.*1 Remis.*0 Niederlagen.*SV Ost.*Offen.*SV West.*0 : 0.*SV Nord/);
  assert.doesNotMatch(panel.text,/Fremder Gegner/);
  textButton(panel,'Ergebnis & Anstoß').onclick();
  const v=plannerForm(e);v.fields.goals_for.value='0';await v.submit();
  assert.match(v.d.text,/beide Torzahlen/);
  v.fields.goals_against.value='-1';await v.submit();assert.deepEqual(saved,[]);
  v.fields.goals_against.value='2';await Promise.all([v.submit(),v.submit()]);
  assert.equal(saved.length,1);assert.equal(rows.matches[2].goals_for,0);
  assert.match(panel.text,/1 Niederlage/);
});
test('match creation permits past dates, rejects duplicates and does not create a calendar event',async()=>{
  const {click,e,saved,run}=await sportApp('matches');
  click('+ Spieltag');const v=plannerForm(e);
  v.fields.opponent.value='SV Ost';
  v.fields.starts_at.value=run("localMinute(new Date('2021-01-02T12:00:00Z'))");
  v.fields.opponent.value='SV Nord';
  await v.submit();assert.match(v.d.text,/gibt es bereits/);
  v.fields.opponent.value='SV Süd';await v.submit();
  assert.deepEqual(saved,[['matches',{team_id:'a',opponent:'SV Süd',starts_at:'2021-01-02T12:00:00.000Z',goals_for:null,goals_against:null}]]);
});
test('per-match stats keep selected game, guard 150-minute limit and avoid doubling updates',async()=>{
  const {panel,e,rows,saved}=await sportApp('matches',sportData('coach'));
  await textButton(findClass(panel,'fixture').at(-1),'Spielwerte').onclick();
  assert.equal(panel.children[2].value,'m1');
  const lines=()=>findClass(panel,'stat-line');
  assert.match(lines()[0].text,/Lina Weiß.*1 0 33/);
  lines()[0].onclick();const v=plannerForm(e);
  v.fields.minutes.value='151';await v.submit();assert.match(v.d.text,/150/);assert.deepEqual(saved,[]);
  v.fields.minutes.value='45';v.fields.goals.value='2';await Promise.all([v.submit(),v.submit()]);
  assert.equal(saved.length,1);assert.equal(rows.match_player_stats[0].minutes,45);
  assert.equal(panel.children[2].value,'m1');assert.match(lines()[0].text,/2 0 45/);
  const blank=lines().find(r=>r.text.includes('Bela'));assert.match(blank.text,/– – –/);blank.onclick();
  const newStat=plannerForm(e);await newStat.submit();assert.equal(saved.length,2);
  assert.deepEqual(saved[1],['match_player_stats',{team_id:'a',match_id:'m1',player_id:'p3',goals:0,assists:0,minutes:0}]);
});
test('aggregate player stats sort by goals, assists and minutes, and never load other teams',async()=>{
  const data=sportData();data.match_player_stats[3].assists=2;
  const {panel}=await sportApp('matchstats',data);
  const first=()=>findClass(panel,'stat-line')[0].text;
  assert.match(first(),/Lina Weiß.*4 1 93/);assert.doesNotMatch(panel.text,/Fremdteam|Fremder Gegner/);
  const order=findClass(panel,'stat-sort')[0].children[0];
  order.value='assists';order.onchange();assert.match(first(),/Änne.*0 2 45/);
  order.value='minutes';order.onchange();assert.match(first(),/Lina Weiß/);
});
test('stats reject stale records, changed account and lost coaching rights',async()=>{
  const {panel,e,rows,saved}=await sportApp('matchstats',sportData('coach'));
  const game=panel.children[2];game.value='m1';game.onchange();findClass(panel,'stat-line')[0].onclick();
  const v=plannerForm(e);
  rows.account='changed';await v.submit();assert.match(v.d.text,/Berechtigung/);
  rows.account='u';rows.team_members[0].role='player';await v.submit();assert.match(v.d.text,/Berechtigung/);
  rows.team_members[0].role='coach';rows.match_player_stats[0].minutes=99;await v.submit();
  assert.match(v.d.text,/nicht bestätigt/);assert.equal(rows.match_player_stats[0].minutes,99);
  assert.deepEqual(saved,[]);
});
test('lineup editor offers the full active squad, swaps instead of duplicating, keeps keeper and number zero',async()=>{
  const s=await sportApp('matches');await s.click('Aufstellen');
  const {e,panel,pins,pick,click,saved}=s;
  assert.equal(pins().length,11);pins()[0].onclick();
  assert.doesNotMatch(e.quickDialog.text,/Archivtest|Fremdteam/);
  assert.match(e.quickDialog.text,/Test 19/);
  textButton(e.quickDialog,'Schließen').onclick();
  pick(0,'Lina');pick(1,'Test 19');pick(10,'Änne');
  assert.match(pins()[10].text,/0 Änne/);
  pick(1,'Lina');assert.match(pins()[0].text,/Test 19/);assert.match(pins()[1].text,/Lina/);
  const shape=findClass(panel,'board-controls')[0].children[0];
  shape.value='4-2-3-1';shape.onchange();
  assert.match(pins()[10].text,/0 Änne/);assert.match(panel.text,/3 \/ 11/);
  await Promise.all([click('Als neue Aufstellung speichern'),click('Als neue Aufstellung speichern')]);
  assert.equal(saved.length,1);assert.equal(saved[0][0],'lineups');
  const item=saved[0][1];assert.match(item.title,/SV Ost/);
  assert.equal(item.formation,'4-2-3-1');assert.equal(item.positions.p19.slot,0);
  assert.equal(item.positions.p2.slot,10);assert.equal(Object.keys(item.positions).length,3);
});
test('free tactics move by touch, respect boundaries, release positions and restore saved coordinates',async()=>{
  const s=await sportApp('dragpitch'),{pins,pick,panel,click,e,saved,visit}=s;
  pick(0,'Lina');pick(1,'Änne');pins()[1].onclick();textButton(e.quickDialog,'Position freigeben').onclick();
  const pin=pins()[0];pin.setPointerCapture=()=>{};
  findClass(panel,'soccer-board')[0].getBoundingClientRect=()=>({width:300,height:500});
  pin.onpointerdown({button:0,pointerId:2,clientX:30,clientY:20});
  pin.onpointermove({pointerId:2,clientX:500,clientY:-100});pin.onpointerup();
  pin.onclick({detail:1});assert(!e.quickDialog.open);
  assert.equal(pin.style.left,'90%');assert.equal(pin.style.top,'7%');
  pin.onkeydown({key:'ArrowLeft',preventDefault(){}});assert.equal(pin.style.left,'88%');
  descendants(panel).find(x=>x.placeholder==='Name der Aufstellung').value='Freie Elf';
  await click('Als neue Aufstellung speichern');
  assert.deepEqual(saved[0][1].positions,{p1:{name:'Lina Weiß',slot:0,x:88,y:7}});
  await visit('lineups');await click('Aufstellung öffnen');
  assert.equal(pins()[0].style.left,'88%');assert.equal(pins()[0].style.top,'7%');
});
test('old coordinate maps and indexed names open only when every player can be assigned',async()=>{
  const data=sportData();data.lineups=[
    {team_id:'a',id:'old1',title:'Alt',formation:'4-4-2',positions:{p19:{name:'Test 19',x:45,y:60}}},
    {team_id:'a',id:'old2',title:'Rauten',formation:'3-5-2',positions:{0:'–',1:'Bela',10:'Änne'}},
    {team_id:'a',id:'old3',title:'Archiv',formation:'4-4-2',positions:{0:'Archivtest'}}
  ];
  const {panel,pins,click,saved}=await sportApp('lineups',data);
  assert.match(panel.text,/Archivtest.*bleibt lesbar/);
  assert.equal(descendants(panel).filter(b=>b.textContent==='Aufstellung öffnen').length,2);
  await click('Aufstellung öffnen');assert.match(pins()[0].text,/Test 19/);assert.equal(pins()[0].style.left,'45%');
  assert.deepEqual(saved,[]);
});
test('board cannot post after a player was archived, a failed connection, or switching teams',async()=>{
  const {panel,e,click,rows,saved,pick,run}=await sportApp('pitch');
  pick(0,'Lina');descendants(panel).find(x=>x.placeholder==='Name der Aufstellung').value='Elf';
  run('navigator.onLine=false');await click('Als neue Aufstellung speichern');assert.match(panel.text,/offline/);
  run('navigator.onLine=true');rows.players[0].archived=true;await click('Als neue Aufstellung speichern');assert.match(panel.text,/Kader hat sich geändert/);
  const stale=textButton(panel,'Als neue Aufstellung speichern');rows.players[0].archived=false;
  e.teams.value='b';await e.teams.onchange();await stale.onclick();assert.deepEqual(saved,[]);
});
test('members see read-only scores, stats and saved lineups without privileged editor controls',async()=>{
  const data=sportData('player');
  data.lineups=[{id:'l1',team_id:'a',title:'Elf',formation:'4-4-2',positions:{0:'Bela'}}];
  const {panel,visit,saved}=await sportApp('matches',data);
  assert.match(panel.text,/SV West/);assert.doesNotMatch(panel.text,/Aufstellen|Anstoß|Löschen|Spieltag verwalten/);
  await visit('matchstats');assert.match(panel.text,/Lina Weiß/);assert(!findClass(panel,'stat-line')[0].onclick);
  await visit('lineups');assert.match(panel.text,/Bela/);assert.doesNotMatch(panel.text,/öffnen|verwalten|Löschen/);
  await visit('dragpitch');assert.doesNotMatch(panel.text,/Ausrichten|Aufstellung speichern/);assert.deepEqual(saved,[]);
});
test('manually typed lineups stay accessible without guessing player identities',async()=>{
  const {e,click,panel,saved}=await sportApp('lineups');
  click('Als Textliste anlegen');const draft=plannerForm(e);
  draft.fields.title.value='Startelf';draft.fields.positions.value='Keeper: Test 2\n\nLinks: Test 5';
  await draft.submit();
  assert.deepEqual(saved[0][1].positions,['Keeper: Test 2','Links: Test 5']);
  assert.match(panel.text,/Keeper: Test 2.*Links: Test 5/);
  assert.doesNotMatch(panel.text,/Aufstellung öffnen/);
});
test('overwriting a board requires confirmation and does not replace concurrent changes',async()=>{
  const rows=sportData();rows.lineups=[{team_id:'a',id:'board',title:'Start',formation:'4-4-2',positions:{p1:{x:20,y:60,name:'Lina Weiß'}}}];
  const {click,run,saved,pins,panel}=await sportApp('lineups',rows);
  await click('Aufstellung öffnen');pins()[0].onkeydown({key:'ArrowRight',preventDefault(){}});
  run('confirm=()=>false');await click('Änderungen speichern');assert.deepEqual(saved,[]);
  run('confirm=()=>true');rows.lineups[0].title='Neue Aufstellung';
  await click('Änderungen speichern');assert.deepEqual(saved,[]);assert.match(panel.text,/inzwischen geändert/);
  rows.lineups[0].title='Start';await click('Änderungen speichern');
  assert.equal(saved.length,1);assert.equal(rows.lineups[0].positions.p1.x,22);
});

function chatRow(n,author='mate',tid='a'){
  return {id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),team_id:tid,author_id:author,
    body:'Beitrag '+n+'!',created_at:new Date(Date.UTC(2024,0,1,12,n)).toISOString()};
}
function chatData(){
  const rows=member();rows.storage=new Map();rows.messages=[chatRow(1)];
  rows.players=[{team_id:'a',name:'Alex',archived:false,account_id:'mate'}];
  return rows;
}
const chatOpen=s=>s.run('chatMenu.onclick()');
const unread=s=>s.run('signals.count');
function compose(s,text){
  const form=findClass(s.e.panel,'chat-compose')[0],input=form.children[0];
  if(text!==undefined){input.value=text;input.oninput()}
  return {form,input,submit:()=>form.onsubmit({preventDefault(){}})};
}
test('first load starts at the current message, counts others only, persists a separate local marker',async()=>{
  const data=chatData(),s=await app(data);assert.equal(unread(s),0);
  data.messages.push(chatRow(2),chatRow(3,'u'),chatRow(4,'mate','b'));
  await s.run('foregroundMessages()');assert.equal(unread(s),1);
  assert.equal(s.run('chatMenu.textContent'),'Teamchat · 1');assert.equal(s.run('moreBadge.textContent'),'1');
  assert.match(s.e.panel.text,/1 ungelesen/);
  const second=await app(data);assert.equal(unread(second),1);
  await chatOpen(second);assert.equal(unread(second),1);
  assert.equal(findClass(second.e.panel,'unread-tag').filter(t=>!t.hidden).length,1);
  await textButton(second.e.panel,'Alle als gelesen markieren').onclick();
  assert.equal(unread(second),0);assert.equal(unread(await app(data)),0);
  assert.doesNotMatch(JSON.stringify([...data.storage]),/Beitrag|Alex/);assert.deepEqual(second.saved,[]);
});
test('incoming changes keep the draft intact, marking only acknowledges the loaded snapshot',async()=>{
  const data=chatData(),s=await app(data);data.messages.push(chatRow(2));
  await chatOpen(s);const v=compose(s,'Entwurf');
  data.messages.push(chatRow(3));
  await textButton(s.e.panel,'Alle als gelesen markieren').onclick();
  assert.equal(unread(s),1);
  const refresh=textButton(s.e.panel,'Neue Nachrichten laden');assert(!refresh.hidden);
  assert.equal(v.input.value,'Entwurf');await refresh.onclick();
  assert.match(s.e.panel.text,/Beitrag 3!/);assert.equal(v.input.value,'Entwurf');
  assert(!textButton(s.e.panel,'Alle als gelesen markieren').hidden);
  assert.deepEqual(s.saved,[]);
});
test('switching teams isolates drafts, labels and read positions and prevents stale sends',async()=>{
  const data=chatData(),s=await app(data);await chatOpen(s);
  assert.match(s.e.panel.text,/Alex.*Beitrag 1!/);
  const previous=compose(s,'Privater Entwurf');
  data.messages.push(chatRow(2),chatRow(3,'mate','b'));
  s.e.teams.value='b';await s.e.teams.onchange();await previous.submit();
  assert.equal(compose(s).input.value,'');assert.equal(unread(s),0);
  assert.doesNotMatch(s.e.panel.text,/Alex|Beitrag 1!/);
  compose(s,'Entwurf in B');s.e.teams.value='a';await s.e.teams.onchange();
  assert.equal(compose(s).input.value,'Privater Entwurf');assert.equal(unread(s),1);
  assert.deepEqual(s.saved,[]);assert.equal(data.storage.size,2);
});
test('chat refuses empty, offline, stale account and rejected sends, double tap writes only once',async()=>{
  const rows=chatData(),s=await app(rows);await chatOpen(s);const v=compose(s,'  ');
  await v.submit();assert.match(v.form.text,/4.000/);
  compose(s,'  Testnachricht  ');s.run('navigator.onLine=false');await v.submit();assert.match(v.form.text,/offline/);
  s.run('navigator.onLine=true');rows.account='wrong';await v.submit();assert.match(v.form.text,/Konto/);
  rows.account='u';rows.reject=true;await v.submit();assert.match(v.form.text,/nicht bestätigt/);
  assert.equal(v.input.value,'  Testnachricht  ');assert.deepEqual(s.saved,[]);
  rows.reject=false;await Promise.all([v.submit(),v.submit()]);
  assert.deepEqual(s.saved,[['messages',{id:rows.messages.at(-1).id,team_id:'a',author_id:'u',body:'Testnachricht'}]]);
  assert.equal(v.input.value,'');assert.equal(unread(s),0);assert.match(s.e.panel.text,/Du.*Testnachricht/);
});
test('chat retry after a lost response survives a team round trip, a new identical send stays distinct',async()=>{
  const rows=chatData(),s=await app(rows);await chatOpen(s);
  rows.loseConfirmation=true;
  const first=compose(s,'Gleich');await first.submit();
  assert.match(first.form.text,/nicht bestätigt/);
  for(const team of ['b','a']){s.e.teams.value=team;await s.e.teams.onchange()}
  const retry=compose(s);assert.equal(retry.input.value,'Gleich');
  await retry.submit();assert.equal(retry.input.value,'');assert.equal(rows.messages.length,2);
  await compose(s,'Gleich').submit();
  assert.equal(rows.messages.length,3);assert.notEqual(rows.messages[1].id,rows.messages[2].id);
});
test('chat keeps draft if the existing message is different or inaccessible',async()=>{
  for(const change of [{body:'Anders'},{team_id:'b'},{author_id:'mate'}]){
    const rows=chatData(),s=await app(rows);await chatOpen(s);
    rows.loseConfirmation=true;
    const f=compose(s,'Text');await f.submit();Object.assign(rows.messages.at(-1),change);
    await f.submit();assert.equal(f.input.value,'Text');assert.match(f.form.text,/nicht bestätigt/);
    assert.equal(rows.messages.length,2);
    await compose(s,'Neuer Text').submit();assert.equal(rows.messages.length,3);
    assert.equal(f.input.value,'');
  }
});
test('quick team message retries the same send after a lost response',async()=>{
  const rows=fixtures(),s=await app(rows),q=shortcut(s,'message');
  q.fields.body.value='Anpfiff';rows.loseConfirmation=true;
  await q.submit();assert(s.e.quickDialog.open);assert.equal(rows.messages.length,1);
  await q.submit();assert(!s.e.quickDialog.open);assert.equal(rows.messages.length,1);
  const again=shortcut(s,'message');again.fields.body.value='Anpfiff';await again.submit();
  assert.equal(rows.messages.length,2);
});
test('authors may edit only their messages, missing authors are labelled without identifiers',async()=>{
  const rows=chatData();rows.messages.push(chatRow(2,null),chatRow(3,'u'));
  const s=await app(rows);await chatOpen(s);
  const p=s.e.panel;assert.match(p.text,/Gelöschtes Mitglied/);
  assert.equal(descendants(p).filter(n=>n.textContent==='Bearbeiten').length,1);
  assert.equal(descendants(p).filter(n=>n.textContent==='Löschen').length,1);
  assert.doesNotMatch(p.text,/00000000|mate/);
  textButton(p,'Bearbeiten').onclick();const editor=plannerForm(s.e);
  editor.fields.body.value='Änderung';await editor.submit();
  assert.deepEqual(s.saved,[['messages',{body:'Änderung'}]]);assert.equal(rows.messages[2].body,'Änderung');
  assert.equal(rows.messages[0].body,'Beitrag 1!');
});
test('same timestamp, unavailable local storage, silent preferences and batched counts',async()=>{
  const rows=chatData();rows.blockStorage=true;
  const s=await app(rows);rows.messages.push({...chatRow(2),created_at:rows.messages[0].created_at});
  await s.run('foregroundMessages()');assert.equal(unread(s),1);
  rows.messages.push(...Array.from({length:105},(_,i)=>chatRow(i+3)));await s.run('foregroundMessages()');
  assert.equal(s.run('moreBadge.textContent'),'99+');await chatOpen(s);
  assert.match(s.e.panel.text,/nur für diese Sitzung/);
  assert.equal(findClass(s.e.panel,'chat-bubble').length,25);
  await textButton(s.e.panel,'Ältere Nachrichten').onclick();assert.equal(findClass(s.e.panel,'chat-bubble').length,50);
  await textButton(s.e.panel,'Alle als gelesen markieren').onclick();assert.equal(unread(s),0);
  assert.equal(rows.storage.size,0);
});
test('message push targets an older item once, no send and no lost draft',async()=>{
  const rows=chatData();rows.messages.push(...Array.from({length:30},(_,i)=>chatRow(i+2)));
  const s=await app(rows);await chatOpen(s);compose(s,'Entwurf');
  await s.run("history={replaceState(){}};location.search='?push=message&target="+rows.messages[0].id+"';openPushTarget()");
  assert.match(s.e.panel.text,/Aus Benachrichtigung.*Beitrag 1!/);assert.equal(compose(s).input.value,'Entwurf');
  await textButton(s.e.panel,'Ältere Nachrichten').onclick();
  assert.equal(s.e.panel.text.split('Beitrag 1!').length,2);assert.deepEqual(s.saved,[]);
});
test('reminders honor time and kind, can be dismissed and open the relevant event',async()=>{
  const rows=chatData();
  const soon=n=>new Date(Date.now()+n*60000).toISOString();
  rows.events.push({team_id:'a',id:'near',kind:'training',starts_at:soon(6),title:'Bald'},
    {team_id:'a',id:'near2',kind:'match',starts_at:soon(12),title:'Spiel A'});
  const s=await app(rows);assert.match(s.e.dueNotice.text,/Bald/);
  await s.e.dueNotice.children[1].onclick();assert.match(s.e.dueNotice.text,/Spiel A/);
  await s.e.dueNotice.children[0].onclick();assert.equal(eventCards(s.e.panel)[0].cbEventId,'near2');
  rows.storage.set('coachbase-notices-u',JSON.stringify({match:false,messages:false}));await s.run('reminders()');
  assert(s.e.dueNotice.hidden);rows.messages.push(chatRow(2));await s.run('foregroundMessages()');
  assert(s.e.chatNotice.hidden);assert.equal(unread(s),1);
  assert.deepEqual(s.saved,[]);
});
test('inbox shows team previews and upcoming events, with shortcuts to individual messages',async()=>{
  const rows=chatData(),s=await app(rows);
  await s.run('inbox.onclick()');assert.match(s.e.panel.text,/Beitrag 1!.*Lauftraining/);
  assert.doesNotMatch(s.e.panel.text,/Altes Spiel/);
  await findClass(s.e.panel,'inbox-event preview')[0].onclick();
  assert.match(s.e.panel.text,/Teamchat.*Beitrag 1!/);assert.deepEqual(s.saved,[]);
});
test('signing out removes all drafts and disables previous chat actions',async()=>{
  const data=chatData(),s=await app(data);await chatOpen(s);
  const old=compose(s,'Nur für die Sitzung');
  s.run(`db.auth.stopAutoRefresh=async()=>{};db.auth.signOut=async()=>({});
    localStorage.removeItem=()=>{};sessionStorage=localStorage;location.replace=()=>{}`);
  await s.e.logout.onclick();
  assert(s.e.app.hidden);assert.equal(s.run('signals'),null);assert.equal(s.run('draftByTeam.size'),0);
  await old.submit();assert.deepEqual(s.saved,[]);
  assert.doesNotMatch(JSON.stringify([...data.storage]),/Nur für die Sitzung/);
});
test('offline status replaces stale chat feedback and reconnect keeps input and checks unread',async()=>{
  const data=chatData(),s=await app(data);await chatOpen(s);const v=compose(s,'Bleibt hier');
  s.run('navigator.onLine=false;refreshSignals()');
  assert.match(s.e.panel.text,/Offline/);
  data.messages.push(chatRow(2));await s.run('navigator.onLine=true;foregroundMessages()');
  assert.match(s.e.panel.text,/1 ungelesen/);assert.equal(v.input.value,'Bleibt hier');assert.deepEqual(s.saved,[]);
});

const visit=(s,page)=>s.run('mode='+JSON.stringify(page)+';render()');
const switchTeam=async(s,id)=>{s.e.teams.value=id;await s.e.teams.onchange()};
function pauseRead(s,table,skip=0){
  s.run(`{
    const from=db.from;
    let skip=${skip};
    db.from=function(name){
      const query=from(name);
      if(name===${JSON.stringify(table)}&&skip--===0){
        db.from=from;
        const then=query.then.bind(query);
        query.then=resolve=>then(data=>{window.resumeQuery=()=>resolve(data)});
      }
      return query;
    };
  }`);
  return async()=>{
    await new Promise(resolve=>setImmediate(resolve));
    assert(s.run('typeof window.resumeQuery==="function"'));
    return ()=>s.run('window.resumeQuery()');
  };
}
test('failed startup does not look like an empty account and double retry recovers without a write',async()=>{
  const rows=fixtures();delete rows.teams;
  const s=await app(rows);
  assert(s.e.nav.hidden);assert.match(s.e.panel.text,/Mannschaften konnten nicht geladen werden/);
  assert.doesNotMatch(s.e.panel.text,/Mannschaft erstellen/);
  rows.teams=fixtures().teams;const retry=textButton(s.e.panel,'Erneut versuchen');
  await Promise.all([retry.onclick(),retry.onclick()]);
  assert.equal(s.run('teamRequest'),2);assert(!s.e.nav.hidden);
  assert.match(s.e.panel.text,/Lauftraining/);assert.deepEqual(s.saved,[]);
});
test('latest team list wins when loads finish in reverse order',async()=>{
  const s=await app(),pending=pauseRead(s,'teams');
  const first=s.run("loadTeams('a')"),resume=await pending();
  await s.run("loadTeams('b')");resume();await first;
  assert.equal(s.e.teams.value,'b');assert.equal(s.e.teamTitle.textContent,'SV Test');
  assert(!s.e.teams.disabled);assert.doesNotMatch(s.e.panel.text,/Lauftraining/);
  await switchTeam(s,'a');assert.match(s.e.panel.text,/Lauftraining/);
});
test('refresh failure preserves current team and offers a fresh team list',async()=>{
  const rows=fixtures(),s=await app(rows),teams=rows.teams;
  delete rows.teams;await assert.rejects(s.run("loadTeams('b')"));
  assert(!s.e.teamReload.hidden);assert(!s.e.teams.disabled);assert.match(s.e.panel.text,/Lauftraining/);
  rows.teams=teams;await s.e.teamReload.onclick();assert(s.e.teamReload.hidden);
  assert.equal(s.e.teams.value,'b');assert.doesNotMatch(s.e.panel.text,/Lauftraining/);
});
test('lost role offers retry, hides management tools and recovers only after membership returns',async()=>{
  const rows=member('coach'),s=await app(rows);
  rows.team_members=[];await visit(s,'players');
  assert.equal(s.e.teamRole.textContent,'');assert(s.run("allNav.find(b=>b.cbMode==='dragpitch').hidden"));
  assert.doesNotMatch(s.e.panel.text,/Spieler hinzufügen|Archiv/);
  rows.team_members=member().team_members;
  await textButton(s.e.panel,'Erneut versuchen').onclick();assert.equal(s.e.teamRole.textContent,'Spieler');
  assert.match(s.e.panel.text,/Kader/);assert.deepEqual(s.saved,[]);
});
test('slow attendance, statistics, team settings and cash data never appear after switching teams',async()=>{
  for(const [page,table,skip] of [['attendance','attendance',0],['stats','attendance',0],['teamsettings','team_members',0],['cash_entries','cash_entries',0]]){
    const rows=rosterData();rows.attendance=[];rows.team_members=[];
    rows.cash_entries=[{team_id:'a',title:'Testbeitrag',kind:'income',amount:7,paid:false}];
    const s=await app(rows),waiting=pauseRead(s,table,skip),first=visit(s,page),resume=await waiting();
    await switchTeam(s,'b');const before=s.e.panel.text;resume();await first;
    assert.equal(s.e.panel.text,before,page);assert.doesNotMatch(before,/Testbeitrag|Lina Weiß/);
    assert.deepEqual(s.saved,[]);
  }
});
test('returning to the same page does not duplicate statistics or account controls',async()=>{
  for(const dest of ['stats','accountprivacy']){
    const rows=rosterData();rows.attendance=[];
    const s=await app(rows),waiting=pauseRead(s,'attendance'),old=visit(s,'stats'),resume=await waiting();
    await visit(s,'dashboard');await visit(s,dest);
    const before=s.e.panel.text;
    assert.match(before,dest==='stats'?/Lina Weiß/:/Kontodaten/);
    resume();await old;assert.equal(s.e.panel.text,before);
  }
});
test('attendance shows nearest appointment, rolls back offline and rejected changes, saves once',async()=>{
  const rows=rosterData();rows.attendance=[{team_id:'a',player_id:'p1',event_id:'training-id',status:'yes'}];
  rows.events.reverse();const s=await app(rows);await visit(s,'attendance');
  const event=findClass(s.e.panel,'attendance-event')[0],choice=findClass(s.e.panel,'attendance-answer')[0];
  assert.equal(event.value,'training-id');assert.equal(choice.value,'yes');
  s.run('navigator.onLine=false');choice.value='no';await choice.onchange();
  assert.equal(choice.value,'yes');assert.match(s.e.panel.text,/Offline/);
  s.run('navigator.onLine=true');rows.reject=true;choice.value='no';await choice.onchange();
  assert.equal(choice.value,'yes');assert.match(s.e.panel.text,/nicht bestätigt/);assert.deepEqual(s.saved,[]);
  rows.reject=false;choice.value='no';await Promise.all([choice.onchange(),choice.onchange()]);
  assert(!event.disabled);assert.equal(choice.value,'no');assert.match(s.e.panel.text,/Gespeichert/);
  assert.deepEqual(s.saved,[['attendance',{team_id:'a',event_id:'training-id',player_id:'p1',status:'no'}]]);
  await switchTeam(s,'b');choice.value='yes';await choice.onchange();assert.equal(s.saved.length,1);
});
test('attendance distinguishes missing events from an empty active roster',async()=>{
  const rows=fixtures();rows.players=[];rows.attendance=[];const s=await app(rows);
  await visit(s,'attendance');assert.match(s.e.panel.text,/Kader ist leer.*Kader öffnen/);
  rows.events=[];await visit(s,'attendance');assert.match(s.e.panel.text,/Termin an.*Kalender öffnen/);
});
test('payment actions require confirmation and are inert after a team change',async()=>{
  const rows=fixtures();rows.cash_entries=[{id:'entry',team_id:'a',title:'Beitrag',paid:false,amount:7,kind:'income'}];
  const s=await app(rows);await visit(s,'cash_entries');
  const b=textButton(s.e.panel,'Beitrag – als bezahlt markieren');s.run('confirm=()=>false');await b.onclick();
  assert.deepEqual(s.saved,[]);await switchTeam(s,'b');s.run('confirm=()=>true');await b.onclick();
  assert.deepEqual(s.saved,[]);await switchTeam(s,'a');await textButton(s.e.panel,'Beitrag – als bezahlt markieren').onclick();
  assert.deepEqual(s.saved,[['cash_entries',{paid:true}]]);
});
test('blocked old screens can be retried, exposing no raw backend error text',async()=>{
  const rows=fixtures(),s=await app(rows);await visit(s,'attendance');
  assert.match(s.e.panel.text,/Ansicht konnte nicht geladen werden/);assert.doesNotMatch(s.e.panel.text,/unavailable/);
  rows.attendance=[];await textButton(s.e.panel,'Erneut versuchen').onclick();
  assert.match(s.e.panel.text,/Anwesenheit.*Lauftraining/);assert.deepEqual(s.saved,[]);
});
test('attendance import does not write on cancellation or if the team changes before the review',async()=>{
  const rows=rosterData();rows.attendance=[];rows.event_responses=[{event_id:'training-id',user_id:'hidden-account',status:'yes'}];
  const s=await app(rows);await visit(s,'syncattendance');
  const pick=s.e.panel.children[1].children[0],button=s.e.panel.children.at(-1);
  pick.value='training-id';s.run('confirm=()=>false');await button.onclick();
  assert.match(s.e.status.textContent,/Abgebrochen/);assert.deepEqual(s.saved,[]);
  s.run('confirm=()=>true');
  const wait=pauseRead(s,'event_responses'),attempt=button.onclick(),resume=await wait();
  await switchTeam(s,'b');resume();await attempt;
  assert.deepEqual(s.saved,[]);assert.equal(s.e.teamTitle.textContent,'SV Test');
});
test('lost membership clears unread counters and reminders without erasing a draft for the original account',async()=>{
  const data=chatData(),s=await app(data);await chatOpen(s);compose(s,'Nur im Team A');
  data.messages.push(chatRow(2));await s.run('foregroundMessages()');assert.equal(unread(s),1);
  data.team_members=[];await visit(s,'events');assert(s.run('moreBadge.hidden && !signals'));
  assert(s.e.chatNotice.hidden&&s.e.dueNotice.hidden);assert.match(s.e.panel.text,/Mannschaftszugriff/);
  await switchTeam(s,'b');await chatOpen(s);assert.equal(compose(s).input.value,'');
  data.team_members=member().team_members;await switchTeam(s,'a');
  assert.equal(compose(s).input.value,'Nur im Team A');assert.deepEqual(s.saved,[]);
});
test('switching while selecting an account or an image does not let old controls save data',async()=>{
  const rows=rosterData();rows.team_members=[{team_id:'a',id:'membership-id',role:'player',user_id:'account-id'}];
  const s=await app(rows);await visit(s,'teamsettings');
  const link=textButton(s.e.panel,'Konto verknüpfen'),labels=descendants(s.e.panel).filter(n=>n.textContent==='Kaderspieler'||n.textContent==='Spielerkonto (Benutzer-ID)');
  const [player,member]=labels.map(label=>label.children[0]);
  assert.equal(member.children[0].value,'account-id');
  player.value='p1';member.value='account-id';const file=s.e.panel.children.find(n=>n.type==='file');
  await switchTeam(s,'b');await link.onclick();await file.onchange();
  assert.deepEqual(s.saved,[]);assert.equal(rows.players[0].account_id,'hidden-account');
});

function inviteControls(s){
  const box=s.e.panel.children.at(-1);
  return {choice:box.children[0].children[0],create:box.children[2],output:box.children.at(-1),box};
}
test('role card and management menu reflect all three roles, switching teams and rechecking promotions',async()=>{
  const rows=member('player'),s=await app(rows);
  await s.run("myRole.onclick()");
  assert.match(s.e.panel.text,/Meine Rolle.*FC Test.*Spieler.*Teamchat/);
  assert(!textButton(s.e.panel,'Mitglieder einladen'));
  rows.team_members[0].role='coach';
  await textButton(s.e.panel,'Rolle erneut prüfen').onclick();
  assert.match(s.e.panel.text,/Co-Trainer.*Aufstellungen/);
  assert.equal(s.e.teamRole.textContent,'Co-Trainer');
  await switchTeam(s,'b');assert.match(s.e.panel.text,/SV Test.*Haupttrainer/);
  await textButton(s.e.panel,'Mitglieder einladen').onclick();
  assert.match(s.e.panel.text,/Einmaligen Link erstellen/);assert.deepEqual(s.saved,[]);
});
test('ownership transfer and unknown memberships fail closed on an already selected team',async()=>{
  const rows=fixtures(),s=await app(rows);
  rows.teams[0]={...rows.teams[0],owner_id:'other'};rows.team_members=member().team_members;
  await visit(s,'members');
  assert.equal(s.run('mode'),'dashboard');assert.equal(s.e.teamRole.textContent,'Spieler');
  assert(s.run('menu.children[2].hidden'));assert.doesNotMatch(s.e.panel.text,/Schnellzugriff|Einmaligen Link/);
  rows.team_members[0].role='unexpected';await visit(s,'myrole');
  assert.match(s.e.panel.text,/Mannschaftszugriff/);
  assert.equal(s.e.teamRole.textContent,'');assert.deepEqual(s.saved,[]);
});
test('restricted screens cannot be opened by players or coaches through a stale selection',async()=>{
  for(const level of ['coach','player']){
    const s=await app(member(level));
    for(const page of s.run('Array.from(ownerOnly)')){
      await visit(s,page);
      assert.equal(s.run('mode'),'dashboard',level+' '+page);
      assert(s.run("allNav.find(b=>b.cbMode==="+JSON.stringify(page)+").hidden"));
    }
    assert.deepEqual(s.saved,[]);
  }
});
test('offline, changed account, unsupported role and transferred ownership prevent invitation inserts',async()=>{
  const rows=fixtures(),s=await app(rows);await visit(s,'members');
  const {choice,create,box}=inviteControls(s);
  s.run('navigator.onLine=false');await create.onclick();assert.match(box.text,/Offline/);
  s.run('navigator.onLine=true');choice.value='owner';await create.onclick();assert.match(box.text,/gültige Rolle/);
  choice.value='player';rows.account='other';await create.onclick();assert.match(box.text,/nicht bestätigt/);
  rows.account='u';rows.teams[0]={...rows.teams[0],owner_id:'other'};
  await create.onclick();assert.match(box.text,/nicht bestätigt/);assert.deepEqual(s.saved,[]);
});
test('team change during invitation permission check discards the original action',async()=>{
  const s=await app();await visit(s,'members');const {create}=inviteControls(s);
  s.run('db.auth.getUser=()=>new Promise(resolve=>window.release=()=>resolve({data:{user:{id:"u"}}}))');
  const first=create.onclick();
  s.run('db.auth.getUser=async()=>({data:{user:{id:"u"}}})');
  await switchTeam(s,'b');s.run('window.release()');await first;
  assert.deepEqual(s.saved,[]);assert.match(s.e.panel.text,/SV Test/);assert.doesNotMatch(s.e.panel.text,/Link kopieren/);
});
test('server confirmation must match team, role, expiry, token and unused status',async()=>{
  for(const inviteResult of [{team_id:'b'},{role:'coach'},{expires_at:'2001-01-01T00:00:00Z'},{token:'invalid'},{used_at:tomorrow}]){
    const rows=fixtures();rows.inviteResult=inviteResult;
    const s=await app(rows);await visit(s,'members');const {create,box,output}=inviteControls(s);
    await create.onclick();assert.equal(output.children.length,0);
    assert.match(box.text,/nicht bestätigt/);assert(!create.disabled);
  }
});
test('only a confirmed action expires the exact new link and does not change existing members or other invitations',async()=>{
  const rows=fixtures();rows.team_members=[{user_id:'other',team_id:'a',role:'player'}];
  rows.team_invites=[{team_id:'a',role:'player',used_at:null,token:'other',expires_at:tomorrow}];
  const s=await app(rows);await visit(s,'members');const {create,output,box}=inviteControls(s);
  await create.onclick();const stop=textButton(output,'Diesen Link deaktivieren'),field=output.children[2];
  s.run('confirm=()=>false');await stop.onclick();assert.equal(s.saved.length,1);
  s.run('confirm=()=>true;navigator.onLine=false');await stop.onclick();assert.equal(s.saved.length,1);
  s.run('navigator.onLine=true');await Promise.all([stop.onclick(),stop.onclick()]);
  assert.equal(s.saved.length,2);assert.equal(output.children.length,0);assert.equal(field.value,'');
  assert.match(box.text,/Link ist deaktiviert/);
  assert.equal(rows.team_invites[0].expires_at,tomorrow);assert(Date.parse(rows.team_invites[1].expires_at)<Date.now());
  assert.deepEqual(rows.team_members,[{user_id:'other',team_id:'a',role:'player'}]);
});
test('an already redeemed, superseded or foreign team link cannot be deactivated from a stale view',async()=>{
  for(const reason of ['used','changed','switch','identity']){
    const rows=fixtures(),s=await app(rows);await visit(s,'members');
    const {create,output,box}=inviteControls(s);await create.onclick();
    const stop=textButton(output,'Diesen Link deaktivieren');s.run('confirm=()=>true');
    if(reason==='used')rows.team_invites[0].used_at=new Date().toISOString();
    if(reason==='changed')rows.team_invites[0].expires_at=later;
    if(reason==='switch')await switchTeam(s,'b');
    if(reason==='identity')rows.account='other';
    await stop.onclick();assert.equal(s.saved.length,1);
    if(reason!=='switch')assert.match(box.text,/nicht bestätigt/);
  }
});
test('a stale owner no longer sees the team deletion form in account settings',async()=>{
  const rows=fixtures(),s=await app(rows);rows.teams[0]={...rows.teams[0],owner_id:'other'};
  await visit(s,'accountprivacy');
  assert.equal(s.e.teamRole.textContent,'');assert.match(s.e.panel.text,/Nur der Mannschaftsinhaber/);
  assert.equal(descendants(s.e.panel).filter(n=>n.placeholder==='Exakter Mannschaftsname').length,0);
  assert.deepEqual(s.saved,[]);
});
test('cancelling a second invitation retains the previous field without a second write',async()=>{
  const s=await app();await visit(s,'members');
  const {create,output}=inviteControls(s);await create.onclick();
  const field=output.children[2];s.run('confirm=()=>false');await create.onclick();
  assert.equal(s.saved.length,1);assert.equal(output.children[2],field);
  assert(field.value.includes('#team_invite='));
});

function fireDevice(s,event,details='{}'){
  s.run('for(const fn of window.listeners['+JSON.stringify(event)+']||[])fn('+details+')');
}
test('Safari installation on iPhone and iPad offers clear steps without requesting notifications',async()=>{
  for(const ua of ["navigator.userAgent='iPhone'","navigator.platform='MacIntel';navigator.maxTouchPoints=5"]){
    const s=await app();s.run(ua+";window.Notification={requestPermission(){throw Error('unexpected')}}");
    s.run('installInMenu.onclick()');const d=s.e.deviceDialog;
    assert(d.open);assert.match(d.text,/Safari.*Teilen.*Zum Home-Bildschirm.*Als Web-App öffnen.*Hinzufügen/);
    assert(textButton(d,'Installation starten').hidden);
    textButton(d,'Schließen').onclick();assert(!d.open);assert.deepEqual(s.saved,[]);
  }
});
test('Android shows a native install prompt only on an explicit tap and consumes it once',async()=>{
  const s=await app();s.run("navigator.userAgent='Android';window.prompts=0");
  fireDevice(s,'beforeinstallprompt',"{preventDefault(){window.deferred=true},prompt:async()=>{window.prompts++;return {outcome:'dismissed'}}}");
  s.run('install.onclick()');const d=s.e.deviceDialog,button=textButton(d,'Installation starten');
  assert(s.run('window.deferred'));assert.equal(s.run('window.prompts'),0);
  assert.match(d.text,/Android.*Chrome.*Startbildschirm/);assert(!button.hidden);
  await Promise.all([button.onclick(),button.onclick()]);assert.equal(s.run('window.prompts'),1);
  assert.match(d.text,/abgebrochen/);s.run('install.onclick()');assert(textButton(d,'Installation starten').hidden);
  assert.deepEqual(s.saved,[]);
});
test('a failed install prompt retains manual steps and installation hides redundant actions',async()=>{
  const s=await app();fireDevice(s,'beforeinstallprompt',"{preventDefault(){},prompt(){throw Error()}}");
  s.run('install.onclick()');await textButton(s.e.deviceDialog,'Installation starten').onclick();
  assert.match(s.e.deviceDialog.text,/Browsermenü/);fireDevice(s,'appinstalled');
  assert(s.run('install.hidden && installInMenu.hidden'));
  const other=await app();other.run('navigator.standalone=true;updateInstall()');
  assert(other.run('install.hidden && installInMenu.hidden'));
});
test('device summary reports only allowed fields and never sends or copies automatically',async()=>{
  const s=await app();s.run(`navigator.userAgent='iPhone';navigator.standalone=true;
    user.email='do-not-copy@example.invalid';location.hash='team_invite=private';location.search='?access_token=fake';
    navigator.clipboard={writeText:async t=>window.clip=t};
    navigator.serviceWorker={controller:{scriptURL:'https://test.invalid/sw.js'},getRegistration:async()=>({scope:'https://test.invalid/',active:{}})};
    window.Notification={permission:'granted',requestPermission(){throw Error('must not prompt')}};
    window.PushManager={};fetch=async(path,opts)=>{window.lastRead=[path,opts.cache];return {ok:true,json:async()=>({version})}};`);
  await s.run('deviceCheck.onclick()');const d=s.e.deviceDialog;
  assert.match(d.text,/Aktuell.*iPhone.*App-Fenster.*Erreichbar.*Aktiv.*Erlaubnis erteilt/);
  assert(!textButton(d,'App installieren'));assert.equal(s.run('window.clip'),undefined);
  await textButton(d,'Prüfbericht kopieren').onclick();
  assert.match(s.run('window.clip'),/Squad2Turf.*Beta-Check/);
  assert.doesNotMatch(s.run('window.clip'),/do-not-copy|@|FC Test|test.invalid|invite|private|token|fake|Haupttrainer/);
  assert.equal(s.run('window.lastRead[1]'),'no-store');assert.match(s.run('window.lastRead[0]'),/^\.\/version.json\?check=\d+$/);
  assert.deepEqual(s.saved,[]);
});
test('device check remains readable offline with manual report selection when clipboard is unavailable',async()=>{
  const s=await app();s.run("navigator.onLine=false;fetch=()=>{window.fetched=true;throw Error()}");
  await s.run('deviceCheck.onclick()');const d=s.e.deviceDialog;
  assert.match(d.text,/Nicht geprüft.*Offline/);assert(!s.run('window.fetched'));
  await textButton(d,'Prüfbericht kopieren').onclick();
  const manual=descendants(d).find(n=>n.attributes['aria-label']==='Prüfbericht zum Kopieren');
  assert(manual.readOnly&&manual.selected);assert.match(manual.value,/Offline/);
  assert(!textButton(d,'App aktualisieren'));assert.deepEqual(s.saved,[]);
});
test('slow check cannot overwrite the new dialog or treat wrong scope as ready',async()=>{
  const s=await app();
  s.run("fetch=url=>url.endsWith('/auth/v1/settings')?Promise.resolve({ok:false}):new Promise(resolve=>window.releaseVersion=()=>resolve({ok:true,json:async()=>({version})}))");
  const pending=s.run('deviceCheck.onclick()');s.run('showInstallation();window.releaseVersion()');await pending;
  assert.match(s.e.deviceDialog.text,/App installieren/);assert.doesNotMatch(s.e.deviceDialog.text,/Prüfbericht/);
  s.run("fetch=async()=>({ok:false});navigator.serviceWorker={getRegistration:async()=>({active:{},scope:'https://test.invalid/other/'})}");
  await s.run('deviceCheck.onclick()');assert.match(s.e.deviceDialog.text,/Anderer Geltungsbereich/);
});
test('version comparison, safe update, sensitive link protection and cancellation',async()=>{
  const s=await app();
  assert(s.run("newerVersion('0.10.0')"));assert(!s.run("newerVersion('0.9.9')"));assert(!s.run('newerVersion(version)'));
  s.run("fetch=async()=>({ok:true,json:async()=>({version:'1.2.3?token=oops'})})");assert.equal(await s.run('publishedVersion()'),null);
  s.run("location.replace=u=>window.dest=u;confirm=()=>false;refresh.onclick()");
  assert(!s.run('window.dest'));
  s.run("confirm=()=>true;navigator.onLine=false;refresh.onclick()");assert(!s.run('window.dest'));
  s.run("navigator.onLine=true;pendingTeam='00000000-0000-4000-8000-000000000123';refresh.onclick()");assert(!s.run('window.dest'));
  s.run("pendingTeam=null;$('passwordSetup').hidden=false;refresh.onclick()");assert(!s.run('window.dest'));
  s.run("$('passwordSetup').hidden=true;location.search='?invite=ignore';location.hash='secret';refresh.onclick()");
  assert.match(s.run('window.dest'),/^https:\/\/test.invalid\/\?refresh=\d+$/);assert.deepEqual(s.saved,[]);
});
test('new members can reload joined teams without creating one or accepting any invitation',async()=>{
  const rows=fixtures();rows.teams=[];const s=await app(rows);
  assert.match(s.e.panel.text,/eingeladen.*separaten Mannschaftslink.*Haupttrainer/);
  const reload=textButton(s.e.panel,'Mannschaften neu laden');
  s.run('navigator.onLine=false');await reload.onclick();assert.match(s.e.status.textContent,/offline/);
  rows.teams=fixtures().teams;s.run('navigator.onLine=true');
  await Promise.all([reload.onclick(),reload.onclick()]);assert.equal(s.e.teamTitle.textContent,'FC Test');
  assert.match(s.e.panel.text,/Lauftraining/);assert.equal(s.run('teamRequest'),2);
  assert.deepEqual(s.saved,[]);
});
test('a delayed prompt updates an open guide, acceptance alone never claims successful installation',async()=>{
  const s=await app();s.run('showInstallation()');
  fireDevice(s,'beforeinstallprompt',"{preventDefault(){},prompt:async()=>{},userChoice:Promise.resolve({outcome:'accepted'})}");
  const d=s.e.deviceDialog,start=textButton(d,'Installation starten');assert(!start.hidden);await start.onclick();
  assert.match(d.text,/Anfrage angenommen/);assert(!s.run('installInMenu.hidden'));
  fireDevice(s,'appinstalled');assert.match(d.text,/wurde installiert/);assert(s.run('installInMenu.hidden'));
});

test('iPhone and iPad users can view Android steps, switch back and reopen with Safari selected',async()=>{
  for(const device of ["navigator.userAgent='iPhone'","navigator.platform='MacIntel';navigator.maxTouchPoints=5"]){
    const s=await app();s.run(device+';install.onclick()');
    const d=s.e.deviceDialog,apple=textButton(d,'iPhone & iPad'),android=textButton(d,'Android');
    assert.equal(apple.attributes['aria-pressed'],'true');assert.equal(android.attributes['aria-pressed'],'false');
    android.onclick();assert.match(d.text,/In Chrome öffnen.*drei Punkte.*Zum Startbildschirm hinzufügen/);
    assert.doesNotMatch(d.text,/Safari/);assert.equal(android.attributes['aria-pressed'],'true');
    apple.onclick();assert.match(d.text,/Safari.*Teilen.*Zum Home-Bildschirm/);assert.doesNotMatch(d.text,/Chrome/);
    android.onclick();textButton(d,'Schließen').onclick();s.run('installInMenu.onclick()');
    assert.equal(textButton(d,'iPhone & iPad').attributes['aria-pressed'],'true');
    assert.deepEqual(s.saved,[]);
  }
});
test('Android can display Apple guidance without launching or losing a deferred install prompt',async()=>{
  const s=await app();s.run("navigator.userAgent='Android';window.starts=0;install.onclick()");
  const d=s.e.deviceDialog,apple=textButton(d,'iPhone & iPad'),android=textButton(d,'Android');
  assert.equal(android.attributes['aria-pressed'],'true');
  apple.onclick();fireDevice(s,'beforeinstallprompt',"{preventDefault(){},prompt:async()=>{window.starts++;return {outcome:'dismissed'}}}");
  const start=textButton(d,'Installation starten');assert(start.hidden);assert.match(d.text,/Safari/);
  await start.onclick();assert.equal(s.run('window.starts'),0);
  android.onclick();assert(!start.hidden);assert.equal(s.run('window.starts'),0);
  await start.onclick();assert.equal(s.run('window.starts'),1);
  apple.onclick();android.onclick();assert(start.hidden);assert.deepEqual(s.saved,[]);
});
test('installed app retains both mobile guides under More without offering another installation',async()=>{
  const s=await app();s.run("navigator.standalone=true;navigator.userAgent='iPhone';updateInstall();installHelp.onclick()");
  assert(s.run('installInMenu.hidden && !installHelp.hidden && menu.contains(installHelp)'));
  const d=s.e.deviceDialog;assert.match(d.text,/Installationshilfe.*Safari/);
  textButton(d,'Android').onclick();assert.match(d.text,/Chrome/);
  assert(textButton(d,'Installation starten').hidden);assert.deepEqual(s.saved,[]);
});
test('desktop keeps browser steps and both mobile choices with one button selected',async()=>{
  const s=await app();s.run('install.onclick()');const d=s.e.deviceDialog;
  for(const [label,match] of [['Computer',/Browsermenü öffnen/],['Android',/In Chrome öffnen/],['iPhone & iPad',/In Safari öffnen/],['Computer',/Browsermenü öffnen/]]){
    textButton(d,label).onclick();assert.match(d.text,match);
    assert.deepEqual(descendants(d).filter(n=>n.attributes['aria-pressed']==='true').map(n=>n.textContent),[label]);
  }
});

test('installed app offers manual team entry with and without a selected team',async()=>{
  for(const rows of [fixtures(),{teams:[]}]){
    rows.storage=new Map();const s=await app(rows);
    s.run("navigator.standalone=true;location=new URL('https://test.invalid/CoachBase/?refresh=8');user.email='test@example.org'");
    const link='https://squad2turf.app/#team_invite=00000000-0000-4000-8000-000000000123';
    if(!rows.teams.length)textButton(s.e.panel,'Mannschaftslink einfügen').onclick();
    else s.run('joinTeam.onclick()');
    assert(s.e.linkEntry.open);s.e.teamLinkText.value=link;
    s.e.teamLinkForm.onsubmit({preventDefault(){}});
    assert(s.e.joinDialog.open);assert.equal(s.e.joinEmail.textContent,'test@example.org');
    s.e.joinNo.onclick();assert.equal(s.run('pendingTeam'),null);
    assert.deepEqual(s.saved,[]);assert(!JSON.stringify([...rows.storage]).includes(link.split('=')[1]));
  }
});
test('signup status uses only a read-only public settings request and never attempts signup',async()=>{
  const s=await app();
  s.run(`window.reads=[];fetch=async(url,opts)=>{
    if(url.includes('version.json'))return {ok:true,json:async()=>({version})};
    window.reads.push([url,opts.method,opts.credentials,opts.redirect,opts.referrerPolicy,Object.keys(opts.headers).join(','),opts.body===undefined]);
    return {ok:true,json:async()=>({disable_signup:true})};
  }`);
  await textButton(s.e.login,'Beta-Check öffnen').onclick();
  assert.match(s.e.deviceDialog.text,/Einladungsmodus Aktiv/);
  assert.equal(s.run('window.reads.length'),1);
  assert(s.run("window.reads[0][0]===connection[0]+'/auth/v1/settings'"));
  assert.deepEqual(Array.from(s.run('window.reads[0].slice(1)')),['GET','omit','error','no-referrer','apikey',true]);
  assert.deepEqual(s.saved,[]);
});
test('open signup differs from missing or failed settings, report carries no keys',async()=>{
  const s=await app();s.run("navigator.clipboard={writeText:async t=>window.clip=t}");
  for(const [body,expected] of [["({disable_signup:false})","Nicht aktiv"],["({disable_signup:'true'})","Nicht geprüft"],['({})','Nicht geprüft']]){
    s.run("fetch=async()=>({ok:true,json:async()=>"+body+"})");
    await s.run('deviceCheck.onclick()');const d=s.e.deviceDialog;
    assert(d.text.includes('Einladungsmodus '+expected));
    assert.equal(d.text.includes('offene Registrierung'),expected==='Nicht aktiv');
    await textButton(d,'Prüfbericht kopieren').onclick();assert(s.run("!window.clip.includes(connection[1])&&!window.clip.includes(connection[0])"));
  }
  s.run("fetch=async()=>{throw Error('unavailable')}");await s.run('deviceCheck.onclick()');
  assert.match(s.e.deviceDialog.text,/Einladungsmodus Nicht geprüft/);assert.deepEqual(s.saved,[]);
});

async function cashReview(paid=true){
  const rows=fixtures();rows.cash_entries=[{id:'item',team_id:'a',title:'Trikots',paid,amount:27,kind:'expense'}];
  const s=await app(rows);await visit(s,'cash_entries');
  s.run(`window.requests=[];prompt=()=>'  Korrektur  ';confirm=()=>true;
    db.rpc=async(name,body)=>{window.requests.push([name,body]);return {data:'00000000-0000-4000-8000-000000000007'}}`);
  const btn=textButton(s.e.panel,paid?'Trikots – stornieren':'Trikots – als bezahlt markieren');
  return {s,rows,btn,requests:()=>JSON.parse(s.run('JSON.stringify(window.requests)'))};
}
test('cash payment and reversal recheck account and ownership after opening the page',async()=>{
  for(const paid of [true,false])for(const change of ['owner','account','offline']){
    const {s,rows,btn,requests}=await cashReview(paid);
    if(change==='owner')rows.teams[0].owner_id='someone';
    if(change==='account')rows.account='other';
    if(change==='offline')s.run('navigator.onLine=false');
    await btn.onclick();assert.deepEqual(requests(),[]);assert.deepEqual(s.saved,[]);
    assert.match(s.e.status.textContent,/Berechtigung|Offline/);
  }
});
test('cash payment does not approve a changed entry',async()=>{
  for(const data of [{amount:33},{title:'Anderer Beitrag'},{kind:'income'},{paid:true}]){
    const {s,rows,btn}=await cashReview(false);Object.assign(rows.cash_entries[0],data);
    await btn.onclick();assert.deepEqual(s.saved,[]);assert.match(s.e.status.textContent,/nicht bestätigt/);
  }
});
test('reversal requires a reason, confirmation and a valid response, duplicate taps execute once',async()=>{
  const {s,btn,requests}=await cashReview();
  s.run('prompt=()=>null');await btn.onclick();s.run("prompt=()=>'  '");await btn.onclick();
  s.run("prompt=()=>' Korrektur ';confirm=()=>false");await btn.onclick();assert.deepEqual(requests(),[]);
  s.run('confirm=()=>true');await Promise.all([btn.onclick(),btn.onclick()]);
  assert.deepEqual(requests(),[['coachbase_reverse_cash',{target:'item',reason:'Korrektur'}]]);
  assert.match(s.e.status.textContent,/storniert/);
  const b=await cashReview();b.s.run('db.rpc=async()=>({data:null})');await b.btn.onclick();
  assert.match(b.s.e.status.textContent,/nicht bestätigt/);
});
test('leaving during cash authorization cancels the pending write',async()=>{
  for(const paid of [true,false]){
    const {s,btn,requests}=await cashReview(paid);
    s.run('db.auth.getUser=()=>new Promise(resolve=>window.resume=()=>resolve({data:{user:{id:"u"}}}))');
    const pending=btn.onclick();await visit(s,'dashboard');s.run('window.resume()');await pending;
    assert.deepEqual(requests(),[]);assert.deepEqual(s.saved,[]);
  }
});

test('beta help opens topic by topic with the current team role and performs no writes',async()=>{
  const rows=fixtures();rows.teams[1].owner_id='other';rows.team_members=[{team_id:'b',role:'player',user_id:'u'}];
  const s=await app(rows),d=s.e.deviceDialog;
  s.run('setMenu(true);help.onclick()');
  assert(s.run('menu.hidden'));assert(d.open);assert.match(d.text,/Erste Schritte.*Haupttrainer · Du verwaltest/);
  assert.equal(descendants(d).filter(n=>n.className==='help-topic').length,12);
  textButton(d,'Schließen').onclick();await switchTeam(s,'b');s.run('help.onclick()');
  assert.match(d.text,/Erste Schritte.*Spieler · Du kannst/);
  assert.doesNotMatch(d.text,/Du verwaltest/);assert.deepEqual(s.saved,[]);
});
test('beta help without a team explains how to reload a browser membership',async()=>{
  const s=await app({teams:[]});s.run('help.onclick()');
  assert.match(s.e.deviceDialog.text,/Mannschaften neu laden/);assert.deepEqual(s.writes,[]);
});

test('plain German text can be previewed and explicitly copied, without an additional invite or mail',async()=>{
  for(const assigned of ['player','coach']){
    const s=await app();await visit(s,'members');
    s.run("navigator.clipboard={writeText:async value=>window.clip=value};user.email='private@example.org'");
    const {create,choice,output}=inviteControls(s);
    choice.value=assigned;choice.onchange();await create.onclick();
    const note=output.children[4],preview=note.children[1],button=textButton(note,'Einladungstext kopieren');
    note.open=true;note.ontoggle();assert(preview.readOnly);assert.equal(s.run('window.clip'),undefined);
    assert.match(preview.value,assigned==='coach'?/Co-Trainer/:/Spieler/);
    assert.match(preview.value,/Testkonto.*Mannschaft beitreten.*einmal bis/s);
    assert.doesNotMatch(preview.value,/@|token_hash|access_token|refresh_token/);
    assert.equal(preview.value.split(output.children[2].value).length,2);
    await button.onclick();assert.equal(s.run('window.clip'),preview.value);
    assert.deepEqual(s.saved,[['team_invites',{team_id:'a',role:assigned}]]);
  }
});
test('manual selection works and replaced, deactivated and stale links cannot be copied by old controls',async()=>{
  for(const scenario of ['changed','disabled','team']){
    const s=await app();await visit(s,'members');const {create,choice,output}=inviteControls(s);await create.onclick();
    const note=output.children[4],preview=note.children[1],button=textButton(note,'Einladungstext kopieren');
    await button.onclick();assert(preview.selected);
    if(scenario==='changed'){choice.value='coach';choice.onchange()}
    if(scenario==='team')await switchTeam(s,'b');
    if(scenario==='disabled'){
      s.run('confirm=()=>true');await textButton(output,'Diesen Link deaktivieren').onclick();
      assert.equal(preview.value,'');
    }
    s.run('navigator.clipboard={writeText:async value=>window.clip=value}');
    await button.onclick();assert.equal(s.run('window.clip'),undefined);
  }
});
test('expired invitation clears the text before copying',async()=>{
  const s=await app();await visit(s,'members');const {create,output}=inviteControls(s);
  await create.onclick();const note=output.children[4],preview=note.children[1];
  s.run('Date.now=()=>Number.MAX_SAFE_INTEGER;navigator.clipboard={writeText:async value=>window.clip=value}');
  await textButton(note,'Einladungstext kopieren').onclick();assert.equal(preview.value,'');
  assert.equal(s.run('window.clip'),undefined);assert.equal(output.children.length,0);
});

test('logout elsewhere closes dialogs and clears team data and drafts without signing out another account',async()=>{
  for(const event of ['SIGNED_OUT','SIGNED_IN']){
    const s=await app(chatData());await chatOpen(s);const old=compose(s,'nur lokal');
    s.run(`db.auth.signOut=()=>{throw Error('never sign out another user')};
      location.replace=href=>window.dest=href;location.search='?invite=old';location.hash='private';
      $('deviceDialog').showModal();$('teamLinkText').value='private';$('joinEmail').textContent='previous';
      window.authChange('${event}',${event==='SIGNED_IN'?'{user:{id:"other"}}':'null'})`);
    assert(s.e.app.hidden&&s.e.login.hidden&&!s.e.sessionNotice.hidden);
    assert.equal(s.e.sessionTitle.textContent,event==='SIGNED_IN'?'Konto gewechselt':'Sitzung beendet');
    assert.equal(s.e.teamTitle.textContent,'');assert.equal(s.e.joinEmail.textContent,'');
    assert.equal(s.e.teams.children.length,0);assert.equal(s.e.panel.children.length,0);
    assert.equal(s.e.teamLinkText.value,'');assert(!s.e.deviceDialog.open);
    assert(s.run('!user&&!team&&!role&&!signals&&!draftByTeam.size&&menu.hidden'));
    await old.submit();assert.deepEqual(s.saved,[]);
    assert.equal(s.run('window.dest'),undefined);s.e.sessionReload.onclick();
    assert.match(s.run('window.dest'),/^https:\/\/test.invalid\/\?refresh=\d+$/);
  }
});
test('token refresh and repeated sign-in of the same account leave a draft untouched',async()=>{
  const s=await app(chatData());await chatOpen(s);const old=compose(s,'Testentwurf');
  for(const event of ['INITIAL_SESSION','TOKEN_REFRESHED','SIGNED_IN','USER_UPDATED']){
    s.run("window.authChange('"+event+"',{user:{id:'u'}})");
    assert(!s.e.app.hidden&&s.e.sessionNotice.hidden);
    assert(s.e.panel.contains(old.input));assert.equal(old.input.value,'Testentwurf');
    assert.equal(s.run('draftByTeam.size'),1);
  }
});
test('a delayed team response cannot repopulate a signed-out view',async()=>{
  const s=await app(),paused=pauseRead(s,'teams'),loading=s.run('loadTeams()');
  const resume=await paused();s.run("window.authChange('SIGNED_OUT',null)");resume();await loading;
  assert(s.e.app.hidden&&!s.e.sessionNotice.hidden);
  assert.equal(s.e.teams.children.length,0);assert.equal(s.e.panel.children.length,0);
});
test('a suspended tab checks its account on restoration and a network error alone keeps its view',async()=>{
  const s=await app();
  s.run("db.auth.getSession=async()=>({error:Error('offline')})");await s.run('reconcileAccount()');
  assert(!s.e.app.hidden);
  s.run("db.auth.getSession=async()=>({data:{session:{user:{id:'elsewhere'}}}})");
  fireDevice(s,'pageshow','{persisted:true}');await new Promise(resolve=>setImmediate(resolve));
  assert(s.e.app.hidden&&!s.e.sessionNotice.hidden);assert.match(s.e.sessionTitle.textContent,/gewechselt/);
});
test('a storage notification rechecks the session and ignores unrelated keys',async()=>{
  const s=await app();s.run('db.auth.getSession=async()=>({data:{session:null}})');
  fireDevice(s,'storage',"{key:'irrelevant'}");await new Promise(resolve=>setImmediate(resolve));
  assert(!s.e.app.hidden);
  fireDevice(s,'storage',"{key:'sb-etwpjpshhfrbkxvcyzky-auth-token'}");
  await new Promise(resolve=>setImmediate(resolve));
  assert(!s.e.sessionNotice.hidden);assert.equal(s.e.sessionTitle.textContent,'Sitzung beendet');
});
test('changing accounts during a cash check prevents the reversal call',async()=>{
  const {s,btn,requests}=await cashReview();
  s.run('db.auth.getUser=()=>new Promise(resolve=>window.resume=()=>resolve({data:{user:{id:"u"}}}))');
  const pending=btn.onclick();s.run("window.authChange('SIGNED_IN',{user:{id:'other'}});window.resume()");await pending;
  assert.deepEqual(requests(),[]);assert(s.e.app.hidden);
});
test('a changed or missing payment cannot be cancelled based on stale details',async()=>{
  for(const patch of [{amount:12},{kind:'income'},{title:'Andere Buchung'},{paid:false},{reversal_of:'old'},{team_id:'b'},null]){
    const {s,btn,rows,requests}=await cashReview();
    if(patch)Object.assign(rows.cash_entries[0],patch);else rows.cash_entries.length=0;
    await btn.onclick();assert.deepEqual(requests(),[]);assert.match(s.e.status.textContent,/geändert/);
  }
});
test('an already switched account is not signed out by a queued logout',async()=>{
  const s=await app();
  s.run('pushPrefsQueue=new Promise(resolve=>window.release=resolve);db.auth.signOut=()=>window.signout=true');
  const pending=s.e.logout.onclick();s.run("window.authChange('SIGNED_IN',{user:{id:'new'}});window.release()");await pending;
  assert(!s.run('window.signout'));assert.equal(s.e.sessionTitle.textContent,'Konto gewechselt');
});

for(const role of ['player','coach'])test(role+' sees read-only replies for past training and matches in both lists',async()=>{
  const rows=member(role);
  rows.events[0].starts_at=rows.events[1].starts_at;
  rows.event_responses.push({event_id:'training-id',user_id:'u',status:'yes'});
  const s=await app(rows),panel=s.e.panel;
  await s.e.nav.children[2].onclick();await textButton(panel,'Vergangen').onclick();
  const check=()=>{
    assert.equal(findClass(panel,'reply-choice').length,0);
    assert.match(panel.text,/Meine Rückmeldung: Zusage/);
    assert.match(panel.text,/Meine Rückmeldung: Offen/);
    assert.equal(panel.text.match(/Rückmeldefrist ist abgelaufen/g).length,2);
  };
  check();await s.run('rb.onclick()');
  const history=panel.children.at(-1);history.open=true;await history.ontoggle();check();
  assert.deepEqual(s.saved,[]);
});
test('a home dialog expires at kickoff even if a click was already queued',async()=>{
  const s=await app(member());
  s.run('setTimeout=fn=>{window.expireTest=fn}');
  await s.e.panel.children[1].onclick();
  const block=replyBlock(s.e.eventDialog),yes=block.children[1].children[0];
  s.run('Date.now=()=>Date.parse("'+tomorrow+'");window.expireTest()');
  await yes.onclick();
  assert.equal(findClass(block,'reply-choice').length,0);
  assert.match(block.text,/Rückmeldefrist/);assert.deepEqual(s.saved,[]);
});
test('other calendar events keep the previous reply options',async()=>{
  const rows=member();rows.events[1].kind='other';
  const s=await app(rows);await s.e.nav.children[2].onclick();
  await textButton(s.e.panel,'Vergangen').onclick();
  await textButton(s.e.panel,'Zusage').onclick();assert.equal(s.saved[0][1].status,'yes');
});
test('head coach can correct linked replies after kickoff without touching attendance',async()=>{
  const rows=fixtures();rows.players=[{name:'Max',team_id:'a',archived:false,account_id:'p'}];
  const s=await app(rows);await s.e.nav.children[2].onclick();
  await textButton(s.e.panel,'Vergangen').onclick();
  const block=replyBlock(eventCards(s.e.panel)[0]),details=block.children[1];
  details.open=true;await details.ontoggle();
  const select=findClass(block,'reply-correction')[0].children[1];
  s.run('globalThis.confirm=()=>false');select.value='yes';await select.onchange();
  assert.equal(select.value,'unknown');assert.deepEqual(s.saved,[]);
  s.run('globalThis.confirm=()=>true');select.value='yes';await select.onchange();
  assert.match(block.text,/1 Zusage.*Max · Zusage/);
  rows.reject=true;select.value='no';await select.onchange();
  assert.equal(select.value,'yes');assert.match(block.text,/nicht bestätigt/);
  rows.reject=false;rows.teams[0].owner_id='someone';select.value='no';await select.onchange();
  assert.deepEqual(s.saved,[['event_responses',{event_id:'past-id',user_id:'p',status:'yes'}]]);
});

test('all six attendance marks are independent of the linked calendar reply',async()=>{
  const rows=rosterData();rows.attendance=[];
  rows.events[1].kind='training';
  rows.event_responses=[{event_id:'past-id',user_id:'hidden-account',status:'no'},
    {event_id:'training-id',user_id:'hidden-account',status:'yes'}];
  const s=await app(rows);await visit(s,'attendance');
  const panel=s.e.panel,select=findClass(panel,'attendance-event')[0];
  assert.match(findClass(panel,'attendance-reply')[0].text,/Zusage/);
  select.value='past-id';await select.onchange();
  const choice=findClass(panel,'attendance-answer')[0];
  assert.equal(choice.value,'unknown');
  assert.match(findClass(panel,'attendance-reply')[1].text,/Kein Konto verknüpft/);
  assert.deepEqual(choice.children.map(o=>o.textContent),['⚪ Noch nicht erfasst','🟢 Anwesend','🔴 Abwesend','🟡 Entschuldigt','🟠 Verletzt','🟣 Verspätet']);
  for(const status of ['yes','no','excused','injured','late','unknown']){
    choice.value=status;await choice.onchange();
    assert.deepEqual(s.saved.at(-1),['attendance',{team_id:'a',event_id:'past-id',player_id:'p1',status}]);
    assert.match(findClass(panel,'attendance-reply')[0].text,/Absage/);
  }
  assert.equal(s.saved.length,6);assert.equal(rows.event_responses[0].status,'no');
  select.value='training-id';await select.onchange();
  assert.equal(findClass(panel,'attendance-answer')[0].value,'unknown');
});
test('attendance ignores late replies for a previous selection and handles failed reads',async()=>{
  const rows=rosterData();rows.attendance=[];
  rows.event_responses=[{event_id:'past-id',user_id:'hidden-account',status:'no'}];
  const s=await app(rows);await visit(s,'attendance');
  const select=findClass(s.e.panel,'attendance-event')[0];
  const wait=pauseRead(s,'event_responses');select.value='past-id';const prior=select.onchange(),resume=await wait();
  select.value='training-id';await select.onchange();resume();await prior;
  assert.match(findClass(s.e.panel,'attendance-reply')[0].text,/Offen/);
  delete rows.event_responses;select.value='past-id';await select.onchange();
  assert.match(findClass(s.e.panel,'attendance-reply')[0].text,/Nicht verfügbar/);
  assert.equal(findClass(s.e.panel,'attendance-answer')[0].value,'unknown');assert.deepEqual(s.saved,[]);
});
test('participation includes late arrivals, excludes unknown marks, future training and matches',async()=>{
  const rows=rosterData(),marks=['yes','no','excused','injured','late','unknown'];
  rows.attendance=marks.map((status,i)=>{
    rows.events.push({...rows.events[1],id:'old'+i,kind:'training'});
    return {team_id:'a',event_id:'old'+i,player_id:'p1',status};
  });
  for(const event_id of ['training-id','past-id'])rows.attendance.push({team_id:'a',event_id,player_id:'p1',status:'yes'});
  rows.attendance.push({team_id:'a',event_id:'old0',player_id:'p2',status:'no'});
  const s=await app(rows);await visit(s,'stats');
  const cards=findClass(s.e.panel,'attendance-stats');
  assert.equal(cards.length,3);
  assert.match(cards[0].text,/40 % Teilnahme · 2 von 5.*Anwesend 1.*Abwesend 1.*Entschuldigt 1.*Verletzt 1.*Verspätet 1.*Noch nicht erfasst 1/);
  assert.match(cards[1].text,/0 % Teilnahme · 0 von 1.*Noch nicht erfasst 5/);
  assert.match(cards[2].text,/Noch keine Anwesenheit erfasst.*Noch nicht erfasst 6/);
  assert.doesNotMatch(cards[2].text,/NaN|% Teilnahme/);
  assert.doesNotMatch(s.e.panel.text,/Archivtest|Fremdteam|Zusagen/);
});
test('attendance import fills only missing or unknown marks after confirmation',async()=>{
  const rows=rosterData();
  rows.players[1].account_id='two';rows.players[2].account_id='three';
  rows.attendance=['injured','unknown'].map((status,i)=>({team_id:'a',player_id:'p'+(i+1),event_id:'training-id',status}));
  rows.event_responses=['hidden-account','two','three'].map((user_id,i)=>({event_id:'training-id',user_id,status:i===1?'no':'yes'}));
  const s=await app(rows);await visit(s,'syncattendance');
  const pick=s.e.panel.children[1].children[0];pick.value='training-id';
  s.run('confirm=()=>true');await s.e.panel.children.at(-1).onclick();
  assert.deepEqual(s.saved,[['attendance',[{team_id:'a',event_id:'training-id',player_id:'p3',status:'yes'}]],['attendance',{status:'no'}]]);
  assert.deepEqual(rows.attendance.map(r=>r.status),['injured','no']);
});
test('recorded attendance remains private to the head coach',async()=>{
  for(const role of ['player','coach']){
    const rows=rosterData(role);rows.attendance=[{team_id:'a',event_id:'training-id',player_id:'p1',status:'injured'}];
    const s=await app(rows);
    for(const mode of ['attendance','stats','syncattendance']){
      await visit(s,mode);assert.doesNotMatch(s.e.panel.text,/Lina Weiß|Verletzt/);
      assert.deepEqual(s.saved,[]);
    }
  }
});

function attendanceScenario(){
  const rows=rosterData();
  Object.assign(rows.events[1],{kind:'training',title:'Testtraining Statistik'});
  rows.storage=new Map();
  rows.attendance=[{team_id:'a',event_id:'past-id',player_id:'p1',status:'injured'}];
  return rows;
}
async function selectPast(s){
  await visit(s,'attendance');
  const pick=findClass(s.e.panel,'attendance-event')[0];
  pick.value='past-id';await pick.onchange();
  return findClass(s.e.panel,'attendance-answer');
}
test('attendance remembers the selected event on navigation and reload, ignoring deleted events',async()=>{
  const rows=attendanceScenario(),s=await app(rows);
  await selectPast(s);await visit(s,'stats');await visit(s,'attendance');
  assert.equal(findClass(s.e.panel,'attendance-event')[0].value,'past-id');
  const second=await app(rows);await visit(second,'attendance');
  assert.equal(findClass(second.e.panel,'attendance-event')[0].value,'past-id');
  assert.equal(findClass(second.e.panel,'attendance-answer')[0].value,'injured');
  assert.equal(rows.storage.get(s.run("attendanceKey('a')")),'past-id');
  rows.events=rows.events.filter(r=>r.id!=='past-id');await visit(second,'attendance');
  assert.equal(findClass(second.e.panel,'attendance-event')[0].value,'training-id');
  assert.deepEqual(s.saved,[]);assert.deepEqual(second.saved,[]);
});
test('attendance choice is scoped to the account and team and works without persistent storage',async()=>{
  const rows=attendanceScenario();rows.blockStorage=true;
  const s=await app(rows);await selectPast(s);await visit(s,'attendance');
  assert.equal(findClass(s.e.panel,'attendance-event')[0].value,'past-id');
  assert.equal(rows.storage.size,0);
  assert.equal(s.run("lastAttendanceEvent(attendanceKey('b'))"),null);
  assert.equal(s.run("(()=>{const old=user;user={id:'other'};const v=lastAttendanceEvent(attendanceKey('a'));user=old;return v})()"),null);
});
test('confirmation identifies the saved event and mark and disappears on an unsuccessful change',async()=>{
  const rows=attendanceScenario(),s=await app(rows),[pick]=await selectPast(s);
  pick.value='no';await pick.onchange();
  assert.match(findClass(s.e.panel,'attendance-saved')[0].text,/✓ Gespeichert · Abwesend.*Uhr · Testtraining Statistik/);
  rows.attendanceResult={team_id:'a',event_id:'training-id',player_id:'p1',status:'yes'};
  pick.value='yes';await pick.onchange();
  assert.equal(pick.value,'no');assert.equal(findClass(s.e.panel,'attendance-saved').length,0);
  assert.match(s.e.panel.text,/nicht bestätigt/);
});
test('statistics waits for every in-flight attendance save and shows the newly committed marks',async()=>{
  const rows=attendanceScenario(),s=await app(rows),[a,b]=await selectPast(s);
  const resume={};rows.beforeAttendanceSave=row=>new Promise(done=>{resume[row.player_id]=done});
  a.value='no';b.value='late';const writeA=a.onchange(),writeB=b.onchange();
  const next=visit(s,'stats');await new Promise(done=>setImmediate(done));
  assert.match(s.e.panel.text,/Anwesenheit wird gespeichert/);
  resume.p2();await writeB;assert.equal(findClass(s.e.panel,'attendance-stats').length,0);
  resume.p1();await writeA;await next;
  assert.doesNotMatch(s.e.panel.text,/wird gespeichert|werden geladen/);
  const cards=findClass(s.e.panel,'attendance-stats');
  assert.match(cards[0].text,/Abwesend 1.*Verletzt 0/);
  assert.match(cards[1].text,/100 % Teilnahme.*Verspätet 1/);
  assert.equal(s.run('attendanceWrites.size'),0);
  await visit(s,'attendance');assert.equal(findClass(s.e.panel,'attendance-answer')[0].value,'no');
});
test('failed save during a switch leaves confirmed stats visible with a warning',async()=>{
  const rows=attendanceScenario(),s=await app(rows),[a]=await selectPast(s);
  let resume;rows.beforeAttendanceSave=()=>new Promise(done=>{resume=done});
  rows.reject=true;a.value='no';const write=a.onchange();
  const next=visit(s,'stats');await new Promise(done=>setImmediate(done));
  resume();await write;await next;
  assert.match(s.e.status.text,/Speichern nicht bestätigt/);
  assert.match(findClass(s.e.panel,'attendance-stats')[0].text,/Abwesend 0.*Verletzt 1/);
  assert.equal(s.run('attendanceWrites.size'),0);
});
test('a delayed attendance write cannot paint statistics over a new team',async()=>{
  const rows=attendanceScenario(),s=await app(rows),[a]=await selectPast(s);
  let resume;rows.beforeAttendanceSave=()=>new Promise(done=>{resume=done});
  a.value='no';const write=a.onchange(),next=visit(s,'stats');
  await new Promise(done=>setImmediate(done));
  await switchTeam(s,'b');const before=s.e.panel.text;resume();await write;await next;
  assert.equal(s.e.panel.text,before);assert.doesNotMatch(before,/Lina Weiß/);
});
test('restoring a signed-in session goes directly to the dashboard and keeps push active',async()=>{
  const s=await app(fixtures());
  assert(!s.e.app.hidden);
  s.run("navigator.serviceWorker={getRegistration:async()=>{window.unexpected=true}}");
  await s.run('init()');
  assert(!s.run('window.unexpected'));
  assert(!s.e.app.hidden);
  assert.match(s.e.panel.text,/Nächste Termine/);
  assert.deepEqual(s.writes,[]);
});
test('the normal logout button still closes a restored session',async()=>{
  const s=await app(fixtures());
  s.run("db.auth.stopAutoRefresh=async()=>{};db.auth.signOut=async()=>{window.didSignOut=true;return {}};location.replace=()=>{}");
  await s.e.logout.onclick();
  assert(s.run('window.didSignOut'));assert(s.e.app.hidden);
  assert.deepEqual(s.writes,[]);
});

test('Ledger reads through page 2 once, includes only this team and filters without mutating totals',async()=>{
 const rows=fixtures();
 rows.cash_entries=Array.from({length:251},(_,i)=>({team_id:'a',id:'c'+i,title:'Posten '+i,kind:'income',amount:'0.10',paid:true,created_at:'2026-12-20T10:00:00Z'}));
 rows.cash_entries.push({team_id:'a',id:'f',title:'Noch offen',kind:'fine',amount:4,paid:false,created_at:'2027-01-09T10:00:00Z'},
 {team_id:'b',id:'z',title:'Fremde Kasse',kind:'income',amount:1000,paid:true});
 const s=await app(rows);await visit(s,'cash_entries');
 assert.match(s.e.panel.text,/Kontostand: 25.10 € · Offen: 4.00 €/);
 assert.match(s.e.panel.text,/Posten 250/);assert.doesNotMatch(s.e.panel.text,/Fremde Kasse/);
 const tools=s.e.panel.children.find(n=>n.className==='cash-tools');
 const [search,period,unpaid]=tools.children.map(n=>n.children[0]);
 period.value='2027';period.onchange();assert.match(tools.text,/ 1 \/ 252/);
 period.value='';unpaid.checked=true;unpaid.onchange();assert.match(tools.text,/ 1 \/ 252/);
 search.value='POSTEN';search.oninput();assert.match(tools.text,/ 0 \/ 252/);
 assert.equal(textButton(tools,'Excel (CSV)').disabled,true);assert.deepEqual(s.saved,[]);
});
test('Ledger CSV quotes embedded delimiters and neutralizes formula text',async()=>{
 const s=await app();
 const csv=s.run('cashCSV([["=1+2","a;b","A\\"B"]])');
 assert.equal(csv,"\uFEFF\"'=1+2\";\"a;b\";\"A\"\"B\"\r\n");
});
test('Calendar export includes future trainings beyond other events and page 1',async()=>{
 const rows=fixtures();
 rows.events=Array.from({length:355},(_,i)=>({id:'e'+i,team_id:'a',kind:i<101?'other':'training',title:'Einheit '+i,starts_at:tomorrow}));
 rows.events.push({id:'foreign',team_id:'b',kind:'match',title:'Fremd',starts_at:tomorrow});
 const s=await app(rows);await visit(s,'calendarExport');
 assert.match(s.e.panel.text,/Einheit 354/);assert.doesNotMatch(s.e.panel.text,/Fremd|Einheit 100\b/);
 assert.deepEqual(s.saved,[]);
});
test('All advertised hostnames accept explicit team codes and still reject mixed links',async()=>{
 const s=await app(),code='00000000-0000-4000-8000-000000000123';
 for(const domain of ['squad2turf.app','squad2turf.de','squad2turf.com'])for(const prefix of ['','www.']){
  const base='https://'+prefix+domain+'/';
  const parse=url=>s.run('pastedTeamCode('+JSON.stringify(url)+')');
  for(const value of ['?invite='+code,'index.html#team_invite='+code])assert.equal(parse(base+value),code);
  assert.equal(parse(base+'?invite='+code+'#team_invite='+code),null);
  assert.equal(parse(base+'other/?invite='+code),null);
 }
});

test('Only a clean, visible foreground check can replace the app, never a timer or delayed input',async()=>{
 const s=await app();
 s.run(`document.querySelector=q=>q==='.cb-brand'?document.body:null;
  const makeUpdateButton=document.createElement;document.createElement=()=>Object.assign(makeUpdateButton(),{dataset:{}});
  fetch=async()=>({ok:true,json:async()=>({version:'1.2.3'})});
  location.replace=u=>window.dest=u;`);
 await s.run('checkUpdate()');
 assert.equal(s.run('window.dest'),undefined);
 for(const [guard,clear] of [
  ['document.hidden=true','document.hidden=false'],['navigator.onLine=false','navigator.onLine=true'],
  ["pendingTeam='00000000-0000-4000-8000-000000000123'",'pendingTeam=null'],
  ["$('passwordSetup').hidden=false","$('passwordSetup').hidden=true"],
  ["mode='dragpitch'","mode='dashboard'"],
  ["location.hash='#team_invite=private'","location.hash=''"],
  ["location.search='?push=message'","location.search=''"],
  ["draftByTeam.set('x',{})","draftByTeam.clear()"]]){
   await s.run(guard+';checkOnOpen()');assert.equal(s.run('window.dest'),undefined,guard);s.run(clear);
 }
 await s.run("const pending=checkOnOpen();window.listeners.input.at(-1)();pending");
 assert.equal(s.run('window.dest'),undefined);
 s.run('sessionStorage.setItem=()=>{}');
 await s.run("Promise.all([checkOnOpen(),checkOnOpen()])");
 assert.match(s.run('window.dest'),/^https:\/\/test.invalid\/\?refresh=\d+&update=1\.2\.3$/);
 assert.deepEqual(s.saved,[]);
});
