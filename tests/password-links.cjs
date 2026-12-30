// Run offline with Node 22+ via node --test tests/password-links.cjs
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const html=readFileSync(join(__dirname,'../index.html'),'utf8');
const version=JSON.parse(readFileSync(join(__dirname,'../version.json'),'utf8')).version;
assert(html.includes('V'+version+' · B3.26')&&html.includes("const version='"+version+"'"));
const mock=`
function createClient(url,key,opts){
  const isolated=opts?.auth?.persistSession===false && opts.auth.detectSessionInUrl===false;
  const user={id:'new',email:'test@example.org'},old={id:'old',email:'other@example.org'};
  const ok=data=>({data,error:null});
  let reads=0;
  return {
    auth:{
      async verifyOtp({type,token_hash}){
        calls.push(['verify',type,isolated]);
        if(!isolated||token_hash!=='example_hash_only_for_offline_tests_12345'||window.expired)return {error:{code:'otp_expired'}};
        return ok({session:window.missing?null:{user,access_token:'one-use'}});
      },
      async setSession({access_token,refresh_token}){
        calls.push(['session',isolated]);
        if(!isolated||access_token!=='fresh'||refresh_token!=='test')return {error:{status:401}};
        return ok({session:{user,access_token}});
      },
      async getSession(){calls.push(['stored']);return ok({session:window.signed?{user:old}:null})},
      async getUser(){if(isolated&&reads&&window.changedEmail)return ok({user:{...user,email:'changed@example.org'}});return ok({user:isolated?(++reads>1&&window.changed?old:user):(window.signed!==!!window.changed?old:user)})},
      async updateUser(payload){
        if(payload.data){
          calls.push(['language',isolated,payload.data.coachbase_language,Object.keys(payload).join()]);
          if(window.languageFail)return {error:{status:503}};
          user.user_metadata=payload.data;
          return ok({user});
        }
        calls.push(['update',isolated?'new':'old']);
        if(window.denied)return {error:{status:403}};
        return ok({user});
      },
      async signInWithPassword(){calls.push(['login']);if(window.fail)return {error:window.fail};return ok({session:{user}})},
      async resetPasswordForEmail(email,{redirectTo}){calls.push(['reset',redirectTo]);if(window.fail)return {error:window.fail};return ok({})}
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
async function open(suffix='',accepted=true){
  const elements={};
  for(const [,id,attrs] of html.matchAll(/ id="(\w+)"([^>]*)>/g)){
    elements[id]={type:'password',validity:{valid:true},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},value:'',hidden:attrs.includes('hidden'),showModal(){this.open=true},close(){this.open=false},focus(){},reset(){},remove(){this.hidden=true},append(){}};
  }
  elements.loginBeta.checked=accepted;
  const context={
    sessionStorage:{getItem:()=>accepted?'old':null},
    calls:[],location:new URL('https://coachbase.test/'+suffix),
    navigator:{onLine:true},window:{addEventListener(k,f){this[k]=f},signed:suffix.includes('old=1')},
    document:{addEventListener(k,f){this[k]=f},getElementById:id=>elements[id],createElement:()=>({})},
    history:{replaceState(a,b,path){context.location=new URL(path,context.location)}},
    URL,URLSearchParams,crypto,TextEncoder,AbortSignal,
    async fetch(url,options){
      context.options=options;
      assert.match(url,/^https:\/\/api\.pwnedpasswords\.com\/range\/[A-F0-9]{5}$/);
      if(context.offline)throw Error();
      const suffix=require('node:crypto').createHash('sha1').update('Testpasswort123').digest('hex').slice(5).toUpperCase();
      const lines=Array.from({length:799},(_,i)=>i.toString(16).toUpperCase().padStart(35,'0')+':'+(i===0?2:0));
      lines.push(suffix+':'+(context.known?1:0));
      return {ok:true,status:context.status??200,text:async()=>(context.adjust?context.adjust(lines):lines).join('\r\n')+'\r\n'};
    }
  };
  script.runInNewContext(context);
  await new Promise(resolve=>setImmediate(resolve));
  elements.inviteBeta.checked=accepted;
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
  login.e.forgotPw.onclick();
  assert.deepEqual(login.calls(),[['stored']]);
  await login.e.loginForm.onsubmit({preventDefault(){}});
  assert.deepEqual(login.calls().at(-1),['reset','https://coachbase.test/?recovery=1']);
});
const code='00000000-0000-4000-8000-000000000123';
test('legacy team link requires explicit confirmation after sign-in, one RPC on double tap',async()=>{
  const {e,calls,ctx}=await open('?invite='+code);
  assert(!e.login.hidden&&e.passwordSetup.hidden&&!e.signup);
  assert(!ctx.location.searchParams.has('invite'));
  assert.match(e.status.textContent,/Mannschaftseinladung/);
  e.email.value='test@example.org';e.pw.value='test';await e.loginForm.onsubmit({preventDefault(){}});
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
test('Localised invite and recovery templates use a single CoachBase confirmation link',()=>{
  for(const name of ['invite','recovery']){
    const body=readFileSync(join(__dirname,'../supabase/templates',name+'.html'),'utf8');
    assert.match(body,/<html lang=/);
    assert.equal(body.match(/href="/g).length,1);
    assert.equal(body.match(/{{ \.TokenHash }}/g).length,1);
    assert(body.includes('{{ .TokenHash }}'));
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

const exampleHash='example_hash_only_for_offline_tests_12345';
function mailUrl(kind){
  const body=readFileSync(join(__dirname,'../supabase/templates',kind+'.html'),'utf8');
  const url=new URL(body.match(/href="([^"]+)"/)[1].replace('{{ .TokenHash }}',exampleHash));
  assert.equal(url.origin+url.pathname,'https://cihangirsevinc-cloud.github.io/CoachBase/');
  assert.equal(url.search,'?mail='+kind);assert.equal(url.hash,'#token_hash='+exampleHash);
  return url.search+url.hash;
}
test('a preview of either localised template never verifies, logs in or uses an existing account',async()=>{
  for(const kind of ['invite','recovery']){
    const a=await open(mailUrl(kind).replace('?','?old=1&'));
    assert.equal(a.ctx.location.href,'https://coachbase.test/');
    assert(a.e.login.hidden&&a.e.app.hidden&&!a.e.passwordSetup.hidden&&!a.e.openMail.hidden&&a.e.setupForm.hidden);
    assert.deepEqual(a.calls(),[]);
    const stale=a.e.openMail.onclick;
    a.e.cancelPw.onclick();await stale();
    assert(!a.e.login.hidden);assert.deepEqual(a.calls(),[]);
  }
});
test('a tap verifies only once, in isolation, then allows the verified user to save',async()=>{
  for(const kind of ['invite','recovery']){
    const a=await open(mailUrl(kind).replace('?','?old=1&'));
    const tap=a.e.openMail.onclick;
    await Promise.all([tap(),tap()]);await tap();
    assert.deepEqual(a.calls(),[['verify',kind,true]]);
    assert(a.e.openMail.hidden&&!a.e.setupForm.hidden);
    assert.match(a.e.setupAccount.textContent,/test@example.org/);
    await a.submit();
    assert.deepEqual(a.calls(),[['verify',kind,true],['update','new']]);
    assert(!a.e.login.hidden&&a.e.passwordSetup.hidden);
    if(kind==='invite')assert.match(a.e.status.textContent,/Mannschaftslink/);
  }
});
test('offline verification waits for a second tap and an expired code never falls back to saved credentials',async()=>{
  const a=await open(mailUrl('invite'));a.ctx.navigator.onLine=false;
  await a.e.openMail.onclick();assert.deepEqual(a.calls(),[]);assert.match(a.e.status.textContent,/offline/);
  a.ctx.navigator.onLine=true;a.ctx.window.expired=true;await a.e.openMail.onclick();
  assert.match(a.e.status.textContent,/abgelaufen/);assert(!a.e.login.hidden&&a.e.setupForm.hidden);
  assert(!a.e.status.textContent.includes(exampleHash));assert.deepEqual(a.calls(),[['verify','invite',true]]);
});
test('duplicated or mixed password and team links are discarded without authentication',async()=>{
  const mail=mailUrl('invite');
  for(const link of [mail+'&team_invite='+code,mail+'&token_hash='+exampleHash,mail.replace('?','?invite='+code+'&'),
    mail.replace('?','?mail=recovery&'),mail.replace('#','&'),mail.replace('invite','signup'),'?mail=invite',
    mail+'&access_token=x',invite+'&team_invite='+code,invite+'&type=recovery',invite+'&refresh_token=test',
    '?recovery=1'+invite,'?invite='+code+invite,'#access_token=partial','#token_hash='+exampleHash]){
    const a=await open(link);
    assert.deepEqual(a.calls(),[]);assert.equal(a.ctx.location.href,'https://coachbase.test/');
    assert.match(a.e.status.textContent,/ungültig/);assert(a.e.passwordSetup.hidden&&!a.e.joinDialog.open);
  }
});
test('a second callback in the same tab cannot replace a pending password link',async()=>{
  const a=await open(mailUrl('invite'));a.ctx.location.hash=invite.replace('invite','recovery');
  a.ctx.window.hashchange();assert.equal(a.ctx.location.hash,'');assert.deepEqual(a.calls(),[]);
  await a.e.openMail.onclick();assert.deepEqual(a.calls(),[['verify','invite',true]]);
});
test('a changed email or missing session prevents password updates',async()=>{
  for(const flag of ['missing','changedEmail']){
    const a=await open(mailUrl('recovery'));a.ctx.window[flag]=true;
    await a.e.openMail.onclick();
    if(flag==='changedEmail')await a.submit();
    assert.deepEqual(a.calls(),[['verify','recovery',true]]);
    assert(!a.e.login.hidden&&a.e.passwordSetup.hidden);assert.match(a.e.status.textContent,/ungültig/);
  }
});

function sendLogin(a){
  let prevented=false;
  const pending=a.e.loginForm.onsubmit({preventDefault(){prevented=true}});
  assert(prevented);
  return pending;
}
test('login form labels both fields and the guide distinguishes account and team invitations',()=>{
  const markup=html.slice(html.indexOf('<section id="login"'),html.indexOf('<main id="app"'));
  assert.match(markup,/for="email".*E-Mail-Adresse/);
  assert.match(markup,/for="pw".*Passwort/);
  assert.match(markup,/id="signin" type="submit"/);
  assert.match(markup,/id="startGuide"[\s\S]*Einladung öffnen[\s\S]*Mannschaftslink einfügen/);
  assert.match(markup,/Keine Daten von Minderjährigen/);
  assert.doesNotMatch(markup,/id="signup"/);
});
test('missing email, invalid email, missing password and offline state do not send credentials',async()=>{
  const a=await open(),{e,ctx}=a;
  await sendLogin(a);assert.equal(e.email['aria-invalid'],'true');
  e.email.value='broken';e.email.validity.valid=false;e.email.oninput();
  await sendLogin(a);assert.match(e.loginError.textContent,/Schreibweise/);
  e.email.value='test@example.org';e.email.validity.valid=true;e.email.oninput();
  await sendLogin(a);assert.equal(e.pw['aria-invalid'],'true');
  e.pw.value='dummy';e.pw.oninput();assert.equal(e.loginError.textContent,'');
  ctx.navigator.onLine=false;await sendLogin(a);assert.match(e.loginError.textContent,/offline/);
  assert.deepEqual(a.calls(),[['stored']]);
});
test('password reveal resets on backgrounding, page hide and form submission',async()=>{
  const a=await open(),{e,ctx}=a;e.email.value='test@example.org';e.pw.value='dummy';
  e.showPw.onclick();assert.equal(e.pw.type,'text');assert.equal(e.showPw['aria-label'],'Passwort ausblenden');
  ctx.document.hidden=true;ctx.document.visibilitychange();assert.equal(e.pw.type,'password');
  ctx.document.hidden=false;e.showPw.onclick();ctx.window.pagehide();assert.equal(e.pw.type,'password');
  e.showPw.onclick();await Promise.all([sendLogin(a),sendLogin(a)]);
  assert.equal(e.pw.type,'password');assert.equal(e.pw.value,'');
  assert.deepEqual(a.calls(),[['stored'],['login'],['teams']]);
});
test('reset asks for explicit submission, preserves the address and ignores repeated sends',async()=>{
  const a=await open(),{e}=a;
  e.email.value='test@example.org';e.pw.value='dummy';e.showPw.onclick();e.forgotPw.onclick();
  assert.equal(e.pw.value,'');assert.equal(e.pw.type,'password');assert(e.passwordRow.hidden&&e.pw.disabled);
  assert.equal(e.signin.textContent,'Link anfordern');assert.deepEqual(a.calls(),[['stored']]);
  e.forgotPw.onclick();assert(!e.passwordRow.hidden&&!e.pw.disabled);
  assert.deepEqual(a.calls(),[['stored']]);
  e.forgotPw.onclick();await Promise.all([sendLogin(a),sendLogin(a)]);await sendLogin(a);
  assert.match(e.resetResult.textContent,/Spamordner/);assert(e.signin.disabled);
  assert.deepEqual(a.calls(),[['stored'],['reset','https://coachbase.test/?recovery=1']]);
  e.forgotPw.onclick();assert.equal(e.email.value,'test@example.org');assert(!e.signin.disabled);
  assert.equal(e.resetResult.textContent,'');assert.equal(e.signin.textContent,'Anmelden');
});
test('login and reset use German messages without internal details and allow retry',async()=>{
  for(const [failure,expected] of [[{code:'invalid_credentials'},/E-Mail-Adresse oder Passwort/],[{code:'email_not_confirmed'},/Einladung/],[{status:429},/Zu viele/],[{name:'AuthRetryableFetchError'},/Verbindung/],[{status:500},/momentan/]]){
    const a=await open(),{e,ctx}=a;e.email.value='test@example.org';e.pw.value='dummy';
    ctx.window.fail={...failure,message:'internal_details'};await sendLogin(a);
    assert.match(e.loginError.textContent,expected);assert(!e.signin.disabled&&!e.forgotPw.disabled);
    assert.doesNotMatch(e.loginError.textContent,/internal_details/);
    e.forgotPw.onclick();await sendLogin(a);assert.doesNotMatch(e.loginError.textContent,/internal_details/);
    assert(!e.signin.disabled);ctx.window.fail=null;await sendLogin(a);assert.match(e.resetResult.textContent,/Link/);
  }
});
test('cancelled reset keeps pending team invitation without putting its code in a recovery request',async()=>{
  const a=await open('#team_invite='+code),{e}=a;e.email.value='test@example.org';
  e.forgotPw.onclick();await sendLogin(a);
  assert.deepEqual(a.calls().at(-1),['reset','https://coachbase.test/?recovery=1']);
  e.forgotPw.onclick();e.pw.value='dummy';await sendLogin(a);
  assert(e.joinDialog.open);assert.equal(e.joinEmail.textContent,'test@example.org');
  assert(!a.calls().some(row=>row[0]==='accept_team_invite'));
});

test('blocked email and mail limits show specific guidance without exposing addresses or backend output',async()=>{
  for(const [failure,expected] of [
    [{code:'email_address_not_authorized'},/Versand.*gesperrt.*Testleitung/],
    [{message:'Email address not authorized'},/Versand.*gesperrt/],
    [{status:429,code:'over_email_send_rate_limit'},/E-Mail-Limit/]
  ]){
    const a=await open();a.e.forgotPw.onclick();a.e.email.value='test@example.org';
    a.ctx.window.fail={message:'internal test@example.org',...failure};
    await sendLogin(a);assert.match(a.e.loginError.textContent,expected);
    assert.doesNotMatch(a.e.loginError.textContent,/internal|@|not authorized/);
    assert.equal(a.e.resetResult.textContent,'');assert.equal(a.calls().length,2);
  }
});
test('a reset from index.html uses the app root and carries no additional parameters',async()=>{
  const a=await open('CoachBase/index.html?refresh=1&invite='+code);
  a.e.forgotPw.onclick();a.e.email.value='test@example.org';await sendLogin(a);
  assert.deepEqual(a.calls().at(-1),['reset','https://coachbase.test/CoachBase/?recovery=1']);
  assert.match(a.e.resetResult.textContent,/Anfrage angenommen/);
});
test('fragment removed by a mail client gives the correct next step without contacting auth',async()=>{
  for(const kind of ['invite','recovery']){
    const a=await open('?mail='+kind);
    assert.match(a.e.status.textContent,kind==='invite'?/Originalmail.*Testleitung/:/Passwort vergessen/);
    assert.deepEqual(a.calls(),[]);assert(!a.e.login.hidden);
  }
});
test('both prepared emails can lead from the first tap to login without a team being joined',async()=>{
  for(const kind of ['invite','recovery']){
    const a=await open(mailUrl(kind));await a.e.openMail.onclick();await a.submit();
    assert.equal(a.e.email.value,'test@example.org');assert.equal(a.e.pw.value,'');
    a.e.pw.value='dummy';await sendLogin(a);
    assert.deepEqual(a.calls(),[['verify',kind,true],['update','new'],['login'],['teams']]);
    assert(!a.e.app.hidden&&!a.e.joinDialog.open);
  }
});

test('password check uses padded requests without cookies, redirects, referrer or caching',async()=>{
  const a=await open(invite);await a.submit();const opts=a.ctx.options;
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
  assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.cache,'no-store');
  assert.equal(opts.headers['Add-Padding'],'true');assert.equal(opts.body,undefined);
  assert.deepEqual(a.calls().at(-1),['update','new']);
});
test('partial, malformed, duplicate and padding-only replies never authorize a new password',async()=>{
  for(const adjust of [
    rows=>rows.slice(0,799),rows=>[...rows,'bad row'],rows=>[...rows,rows[0]],
    rows=>rows.map(row=>row.replace(/:\d+$/,':0')),rows=>[...rows,'0'.repeat(35)+':-1']
  ]){
    const a=await open(invite);a.ctx.adjust=adjust;await a.submit();
    assert.deepEqual(a.calls(),[['session',true]]);assert.match(a.e.setupError.textContent,/nicht verfügbar/);
    assert(!a.e.savePw.disabled);a.ctx.adjust=undefined;await a.submit();assert.equal(a.calls().at(-1)[0],'update');
  }
});
test('a partial HTTP response is rejected and lowercase matches are recognized',async()=>{
  const a=await open(invite);a.ctx.status=206;await a.submit();
  assert.match(a.e.setupError.textContent,/erreichbar/);a.ctx.status=200;a.ctx.known=true;
  a.ctx.adjust=rows=>rows.map(row=>row.toLowerCase());await a.submit();
  assert.match(a.e.setupError.textContent,/Datenleck/);assert.deepEqual(a.calls(),[['session',true]]);
});

test('save the mail language on the isolated account before its password notification',async()=>{
  for(const kind of ['invite','recovery']){
    const a=await open(mailUrl(kind));
    a.ctx.window.CoachLocale={code:'tr',passwordAccount(){},text:key=>key};
    await a.e.openMail.onclick();
    await a.submit();
    assert.deepEqual(a.calls(),[['verify',kind,true],['language',true,'tr','data'],['update','new']]);
  }
});
test('the password can still be recovered when the language service fails',async()=>{
  const a=await open(invite);
  a.ctx.window.CoachLocale={code:'en',text:key=>key};
  a.ctx.window.languageFail=true;
  await a.submit();
  assert.deepEqual(a.calls().slice(-2),[['language',true,'en','data'],['update','new']]);
  assert.match(a.e.status.textContent,/Passwort gespeichert.*Sprache für E-Mails/);
});
test('beta access is by invitation with a fictional-data pledge and no adult-only declaration',()=>{
  for(const file of ['index.html','languages.js','rechtliches.html','supabase/templates/invite.html']){
    const source=readFileSync(join(__dirname,'..',file),'utf8');
    assert.doesNotMatch(source,/18 (?:Jahre|yaş|or over)|mindestens 18|at least 18|eingeladene Erwachsene|eingeladene Volljährige|invited adults|davetli yetişkin/i,file);
  }
  for(const id of ['loginBeta','inviteBeta','resumeBeta']){
    const label=html.split('for="'+id+'"')[1].split('</label>')[0];
    assert.match(label,/Ich verwende nur erfundene Mannschafts- und Spielerdaten\./);
  }
  assert.match(html,/Die Beta ist nur für eingeladene Personen\./);
});
test('beta declaration precedes login and invites, no birthday, independent reset',async()=>{
  const a=await open('',false);
  a.e.email.value='beta@example.invalid';a.e.pw.value='test';
  await sendLogin(a);
  assert.match(a.e.loginError.textContent,/nur erfundene Mannschafts- und Spielerdaten/);
  assert.deepEqual(a.calls(),[['stored']]);
  a.e.forgotPw.onclick();await sendLogin(a);
  assert.equal(a.calls().at(-1)[0],'reset');
  const b=await open(mailUrl('invite'),false);
  await b.e.openMail.onclick();
  assert.match(b.e.status.textContent,/nur erfundene Mannschafts- und Spielerdaten/);assert.deepEqual(b.calls(),[]);
  b.e.inviteBeta.checked=true;await b.e.openMail.onclick();
  assert.deepEqual(b.calls(),[['verify','invite',true]]);
  assert(b.e.inviteBeta.disabled);
  const c=await open(invite,false);await c.submit();
  assert.match(c.e.setupError.textContent,/nur erfundene Mannschafts- und Spielerdaten/);assert.deepEqual(c.calls(),[['session',true]]);
  const d=await open(mailUrl('recovery'),false);await d.e.openMail.onclick();await d.submit();
  assert.deepEqual(d.calls(),[['verify','recovery',true],['update','new']]);
});
test('returning tester reviews rules before team join, including with blocked tab storage',async()=>{
  const a=await open('?old=1#team_invite='+code,false);
  assert(!a.e.betaReview.hidden&&a.e.app.hidden&&!a.e.joinDialog.open);
  await a.e.resumeGo.onclick();
  assert.match(a.e.resumeError.textContent,/nur erfundene Mannschafts- und Spielerdaten/);assert.deepEqual(a.calls(),[['stored']]);
  a.e.resumeBeta.checked=true;
  await Promise.all([a.e.resumeGo.onclick(),a.e.resumeGo.onclick()]);
  assert.deepEqual(a.calls(),[['stored'],['stored'],['teams']]);
  assert(a.e.betaReview.hidden&&a.e.joinDialog.open);
});
test('expired session cannot resume the beta or load team data',async()=>{
  const a=await open('?old=1',false);
  a.ctx.window.signed=false;a.e.resumeBeta.checked=true;
  await a.e.resumeGo.onclick();
  assert(!a.e.login.hidden&&a.e.app.hidden&&a.e.betaReview.hidden);
  assert.deepEqual(a.calls(),[['stored'],['stored']]);
});
