// Run offline with Node 22+ via node --test tests/password-links.cjs
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const html=readFileSync(join(__dirname,'../index.html'),'utf8');
const version=JSON.parse(readFileSync(join(__dirname,'../version.json'),'utf8')).version;
assert(html.includes('V'+version+' · B3.15')&&html.includes("const version='"+version+"'"));
const mock=`
function createClient(url,key,opts){
  const isolated=opts?.auth?.persistSession===false && opts.auth.detectSessionInUrl===false;
  const user={id:'new',email:'test@example.org'},old={id:'old',email:'other@example.org'};
  const ok=data=>({data,error:null});
  let reads=0;
  return {
    auth:{
      async setSession({access_token,refresh_token}){
        calls.push(['session',isolated]);
        if(!isolated||access_token!=='fresh'||refresh_token!=='test')return {error:{status:401}};
        return ok({session:{user,access_token}});
      },
      async getSession(){calls.push(['stored']);return ok({session:window.signed?{user:old}:null})},
      async getUser(){return ok({user:isolated?(++reads>1&&window.changed?old:user):(window.signed!==!!window.changed?old:user)})},
      async updateUser(){
        calls.push(['update',isolated?'new':'old']);
        if(window.denied)return {error:{status:403}};
        return ok({user});
      },
      async signInWithPassword(){calls.push(['login']);return ok({session:{user}})},
      async resetPasswordForEmail(email,{redirectTo}){calls.push(['reset',redirectTo]);return ok({})}
    },
    async rpc(name,{code}){calls.push([name,code]);return window.expired?{error:Error('Einladung ungültig oder abgelaufen')}:ok('joined-id')},
    from(table){calls.push(['read',table]);return {select(){return this},order(){return this},abortSignal(){return ok([])}}}
  }
}`;
const {test}=require('node:test');
const vm=require('node:vm');
const source=html.split('<script id="coachbaseModule" type="module">')[1].split('</script>')[0];
const part=(from,to)=>{
  const start=source.indexOf(from), end=source.indexOf(to,start);
  assert(start>=0&&end>start);
  return source.slice(start,end);
};
// Use the app's real link, password, sign-in, team invite and startup code with simulated dependencies.
const script=new vm.Script([
  mock,part('function readPasswordLink','async function loadTeams'),
  "const roleNames=new Map([['player','Spieler']]);let role='player';async function loadTeams(id){calls.push(['teams']);window.selected=id;team={id,name:'Testelf'}}",
  part('const forgot=', 'const inbox='),
  source.slice(source.lastIndexOf('if(passwordLink){'))
].join('\n'));
const invite='#access_token=fresh&refresh_token=test&type=invite';
async function open(suffix=''){
  const elements={};
  for(const [,id,attrs] of html.matchAll(/ id="(\w+)"([^>]*)>/g)){
    elements[id]={value:'',hidden:attrs.includes('hidden'),showModal(){this.open=true},close(){this.open=false},focus(){},reset(){},remove(){this.hidden=true},append(){}};
  }
  const context={
    calls:[],location:new URL('https://coachbase.test/'+suffix),
    navigator:{onLine:true},window:{addEventListener(k,f){this[k]=f},signed:suffix.includes('old=1')},
    document:{getElementById:id=>elements[id],createElement:()=>({})},
    history:{replaceState(a,b,path){context.location=new URL(path,context.location)}},
    URL,URLSearchParams,crypto,TextEncoder,AbortSignal,
    async fetch(url){
      assert.match(url,/^https:\/\/api\.pwnedpasswords\.com\/range\/[A-F0-9]{5}$/);
      if(context.offline)throw Error();
      const suffix=require('node:crypto').createHash('sha1').update('Testpasswort123').digest('hex').slice(5).toUpperCase();
      return {ok:true,text:async()=>suffix+':'+(context.known?1:0)};
    }
  };
  script.runInNewContext(context);
  await new Promise(resolve=>setImmediate(resolve));
  const submit=async(p='Testpasswort123',q=p)=>{
    elements.newPw.value=p;elements.repeatPw.value=q;
    await elements.setupForm.onsubmit({preventDefault(){}});
  };
  return {e:elements,ctx:context,submit,calls:()=>JSON.parse(JSON.stringify(context.calls))};
}
test('invite stays isolated from an existing account, guards against double submission',async()=>{
  const {e,ctx,calls,submit}=await open('?old=1'+invite);
  assert.equal(ctx.location.hash,'');
  assert(e.login.hidden&&e.app.hidden&&!e.passwordSetup.hidden&&!e.setupForm.hidden);
  assert.match(e.setupAccount.textContent,/test@example.org/);
  await submit('kurz');assert.match(e.setupError.textContent,/12/);
  await submit('Testpasswort123','Testpasswort124');assert.match(e.setupError.textContent,/nicht überein/);
  ctx.known=true;await submit();ctx.known=false;assert.match(e.setupError.textContent,/Datenleck/);
  ctx.offline=true;await submit();ctx.offline=false;assert.match(e.setupError.textContent,/erreichbar/);
  assert.deepEqual(calls(),[['session',true]]);
  await Promise.all([submit(),submit()]);
  assert.equal(e.email.value,'test@example.org');assert(!e.login.hidden&&e.passwordSetup.hidden);
  assert.deepEqual(calls(),[['session',true],['update','new']]);
});
test('invalid links never fall back to a saved account',async()=>{
  for(const suffix of ['?old=1&recovery=1','?old=1#type=invite','#type=invite&error=access_denied&error_code=otp_expired','?old=1'+invite.replace('fresh','bad')]){
    const {e,ctx,calls}=await open(suffix);
    assert(!e.login.hidden&&e.passwordSetup.hidden);assert.match(e.status.textContent,/ungültig/);
    assert(!calls().some(c=>['stored','update','teams'].includes(c[0])));
    assert(!/access_token|error_code|recovery/.test(ctx.location.href));
  }
});
test('changed identity, expired session, cancellation',async()=>{
  const a=await open(invite);a.ctx.window.changed=true;await a.submit();
  assert.deepEqual(a.calls(),[['session',true]]);
  const b=await open(invite);b.ctx.window.denied=true;await b.submit();
  assert.match(b.e.status.textContent,/ungültig/);
  const c=await open(invite);c.e.cancelPw.onclick();assert.deepEqual(c.calls(),[['session',true]]);
});
test('password recovery and reset request',async()=>{
  const {e,submit}=await open('?recovery=1'+invite.replace('invite','recovery'));
  assert.match(e.setupTitle.textContent,/zurücksetzen/);await submit();
  assert.match(e.status.textContent,/gespeichert/);
  const login=await open();login.e.email.value='test@example.org';
  await vm.runInContext('forgot.onclick()',login.ctx);
  assert.deepEqual(login.calls().at(-1),['reset','https://coachbase.test/?recovery=1']);
});
const code='00000000-0000-4000-8000-000000000123';
test('legacy team link requires explicit confirmation after sign-in, one RPC on double tap',async()=>{
  const {e,calls,ctx}=await open('?invite='+code);
  assert(!e.login.hidden&&e.passwordSetup.hidden&&!e.signup);
  assert(!ctx.location.searchParams.has('invite'));
  assert.match(e.status.textContent,/Mannschaftseinladung/);
  e.email.value='test@example.org';e.pw.value='test';await e.signin.onclick();
  assert(!e.app.hidden&&e.joinDialog.open);
  assert.equal(e.joinEmail.textContent,'test@example.org');
  assert.deepEqual(calls(),[['stored'],['login'],['teams']]);
  await Promise.all([e.joinYes.onclick(),e.joinYes.onclick()]);
  assert.deepEqual(calls().slice(3),[['accept_team_invite',code],['teams']]);
  assert.equal(ctx.window.selected,'joined-id');assert(!e.joinDialog.open);
});
test('fragment is cleared, cancellation and account change preserve invitation',async()=>{
  const a=await open('?old=1#team_invite='+code);
  assert.equal(a.ctx.location.hash,'');assert.equal(a.ctx.location.search,'?old=1');
  assert.equal(a.e.joinEmail.textContent,'other@example.org');
  a.e.joinNo.onclick();await a.e.joinYes.onclick();assert(!a.e.joinDialog.open);
  assert.deepEqual(a.calls(),[['stored'],['teams']]);
  const b=await open('?old=1#team_invite='+code);
  b.ctx.window.changed=true;await b.e.joinYes.onclick();
  assert.match(b.e.joinNote.textContent,/geändert/);
  assert.deepEqual(b.calls(),[['stored'],['teams']]);
});
test('invalid and expired links do not select a team or allow repeated submission',async()=>{
  const a=await open('?old=1&invite=bad');assert(!a.e.joinDialog.open);
  assert.match(a.e.status.textContent,/unvollständig/);
  const b=await open('?old=1#team_invite='+code);
  b.ctx.window.expired=true;await b.e.joinYes.onclick();await b.e.joinYes.onclick();
  assert.match(b.e.joinNote.textContent,/abgelaufen/);
  assert.deepEqual(b.calls(),[['stored'],['teams'],['accept_team_invite',code]]);
  const signed=await open('?old=1');assert(!signed.e.app.hidden&&!signed.e.joinDialog.open);
});
test('German templates use a single Supabase confirmation link',()=>{
  for(const name of ['invite','recovery']){
    const body=readFileSync(join(__dirname,'../supabase/templates',name+'.html'),'utf8');
    assert.match(body,/<html lang="de">/);
    assert.deepEqual(body.match(/href="[^"]*"/g),['href="{{ .ConfirmationURL }}"']);
    assert(!/<script|<form|<img/i.test(body));
  }
});
test('same-tab link is handled and cannot silently replace an active invitation',async()=>{
  const a=await open('?old=1');
  a.ctx.location.hash='team_invite='+code;
  a.ctx.window.hashchange();assert(a.e.joinDialog.open);
  a.ctx.location.hash='team_invite='+code.slice(0,-1)+'4';
  a.ctx.window.hashchange();assert.equal(a.ctx.location.hash,'');
  await a.e.joinYes.onclick();
  assert.deepEqual(a.calls().slice(-2),[['accept_team_invite',code],['teams']]);
});

test('multiple conflicting invite parameters are removed without a join',async()=>{
  for(const suffix of ['&invite='+code+'#team_invite='+code,'#team_invite='+code+'&team_invite='+code,'&invite='+code+'&invite='+code]){
    const a=await open('?old=1'+suffix);
    assert(!a.e.joinDialog.open);assert.match(a.e.status.textContent,/unvollständig/);
    assert(!a.ctx.location.href.includes(code));assert.deepEqual(a.calls(),[['stored'],['teams']]);
  }
});
test('offline join is not submitted and a retry shows the confirmed role after team reload',async()=>{
  const a=await open('?old=1#team_invite='+code);
  a.ctx.navigator.onLine=false;await a.e.joinYes.onclick();
  assert.match(a.e.joinNote.textContent,/Offline/);assert.deepEqual(a.calls(),[['stored'],['teams']]);
  a.ctx.navigator.onLine=true;await a.e.joinYes.onclick();
  assert.match(a.e.status.textContent,/Testelf · Spieler/);assert.equal(a.calls().filter(c=>c[0]==='accept_team_invite').length,1);
});

function enterLink(a,value){
  vm.runInContext('openLinkEntry()',a.ctx);assert(a.e.linkEntry.open);
  a.e.teamLinkText.value=value;
  a.e.teamLinkForm.onsubmit({preventDefault(){}});
}
test('manual paste of a team link never opens the URL and requires separate confirmation',async()=>{
  for(const url of ['https://coachbase.test/#team_invite='+code,'https://coachbase.test/index.html?invite='+code]){
    const a=await open('?old=1'),original=a.ctx.location.href;
    enterLink(a,'  '+url+'  ');
    assert(!a.e.linkEntry.open);assert.equal(a.e.teamLinkText.value,'');
    assert(a.e.joinDialog.open);assert.equal(a.e.joinEmail.textContent,'other@example.org');
    assert.deepEqual(a.calls(),[['stored'],['teams']]);assert.equal(a.ctx.location.href,original);
    await Promise.all([a.e.joinYes.onclick(),a.e.joinYes.onclick()]);
    assert.deepEqual(a.calls().slice(2),[['accept_team_invite',code],['teams']]);
  }
});
test('paste rejects password, off-site, mixed, duplicated and malformed links without leaking their contents',async()=>{
  const a=await open('?old=1');
  for(const value of ['https://other.invalid/#team_invite='+code,'https://coachbase.test/wrong/#team_invite='+code,
    'https://coachbase.test/'+invite,'https://coachbase.test/?invite='+code+'#team_invite='+code,
    'https://coachbase.test/#team_invite='+code+'&access_token=private','http://coachbase.test/?invite='+code,
    'https://name@coachbase.test/#team_invite='+code,'https://coachbase.test/#team_invite=invalid',code,'']){
    enterLink(a,value);
    assert.match(a.e.teamLinkError.textContent,/passt nicht/);assert.equal(a.e.teamLinkText.value,'');
    assert(!a.e.joinDialog.open);assert(!a.e.teamLinkError.textContent.includes(code));a.e.teamLinkCancel.onclick();
  }
  assert.deepEqual(a.calls(),[['stored'],['teams']]);
});
test('cancel, account change and a second link cannot replace the invitation being reviewed',async()=>{
  const a=await open('?old=1'),link='https://coachbase.test/#team_invite='+code;
  vm.runInContext('openLinkEntry()',a.ctx);a.e.teamLinkText.value=link;
  a.ctx.location.hash='team_invite='+code.slice(0,-1)+'4';a.ctx.window.hashchange();
  assert(!a.e.joinDialog.open);assert.equal(a.ctx.location.hash,'');
  a.e.teamLinkCancel.onclick();assert.equal(a.e.teamLinkText.value,'');
  enterLink(a,link);a.e.joinNo.onclick();await a.e.joinYes.onclick();assert(!a.e.joinDialog.open);
  vm.runInContext("openLinkEntry();user={id:'different'}",a.ctx);a.e.teamLinkText.value=link;
  a.e.teamLinkForm.onsubmit({preventDefault(){}});assert(!a.e.joinDialog.open);
  assert.equal(a.e.teamLinkText.value,'');assert.deepEqual(a.calls(),[['stored'],['teams']]);
});
