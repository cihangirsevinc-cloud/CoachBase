// No real account, email, notification permission or push endpoint is used in these tests.
const {test,expect}=require('playwright/test');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const root=resolve(__dirname,'../..');
const read=f=>readFileSync(resolve(root,f),'utf8');
const origin='https://beta-check.invalid/CoachBase/';
const html=read('index.html');
const lib=html.match(/import \{createClient\} from '([^']+)'/)[1];
const engine=process.env.CB_BROWSER||'chrome';
test.use({serviceWorkers:'block',locale:'de-DE',viewport:{width:390,height:800},
  ...(engine==='chrome'?{channel:'chrome'}:{browserName:engine})});
const stub=read('tests/browser/simulation.mjs').replace('export function createClient','function baseClient')+ `
export function createClient(url,key,options){
  const ok=data=>({data,error:null});
  if(options?.auth?.persistSession===false){
    const user={id:'player',email:'beta@example.invalid'};
    return {auth:{
      async verifyOtp(arg){
        window.trace.push('verify');
        if(arg.type!=='invite'||arg.token_hash!=='fictional_invitation_token_for_test_only'||sessionStorage.getItem('used'))return {error:{status:403}};
        sessionStorage.setItem('used','yes');
        return ok({session:{user,access_token:'simulation'}});
      },
      async getUser(){return ok({user})},
      async updateUser(arg){
        if(arg.password){window.trace.push('save');sessionStorage.setItem('saved','yes')}
        return ok({user});
      }
    }};
  }
  const client=baseClient();
  const login=client.auth.signInWithPassword;
  client.auth.signInWithPassword=async arg=>{
    if(!sessionStorage.getItem('saved'))throw Error();
    window.trace.push('login');
    return login(arg);
  };
  client.rpc=async (name,args)=>{
    if(name!=='accept_team_invite'||args.code!=='00000000-0000-4000-8000-000000000123')throw Error();
    window.trace.push('join');
    if(sessionStorage.getItem('joined'))return {error:{message:'Einladung abgelaufen'}};
    sessionStorage.setItem('joined','yes');return ok('b');
  };
  client.functions.invoke=async(name,{body})=>{
    window.trace.push(name);
    if(name==='push-public-key')return ok({publicKey:'AQID'});
    if(name!=='push-test'||body.endpoint!=='https://device.invalid/example'||Object.keys(body).length!==2||!body.requestId)throw Error('Wrong request');
    return ok({accepted:!window.rejectTest,requestId:body.requestId,receipt:"1122CCDD",recorded:true});
  };
  const from=client.from;
  client.from=name=>{
    const q=from(name);
    if(window.testJoin&&!sessionStorage.getItem('joined')){
      if(name==='team_members')q.eq('team_id','a');
      if(name==='teams')q.eq('id','a');
    }
    if(name==='push_subscriptions'){
      const upsert=q.upsert;
      q.upsert=(row,opts)=>{
        if(window.rejectSave)return {error:{code:'offline'}};
        if(row.user_id!=='player'||row.endpoint!=='https://device.invalid/example')throw Error();
        return upsert.call(q,row,opts);
      };
      q.delete=()=>{window.trace.push('detach');return q.update({endpoint:null})};
    }
    return q;
  };
  return client;
}`;
const unexpected=new WeakMap();
test.beforeEach(async({page:p,context})=>{
  test.setTimeout(30000);
  const errors=[];unexpected.set(p,errors);p.on('pageerror',e=>errors.push(e.message));
  await context.routeWebSocket('**/*',s=>s.close());
  await context.route('**/*',r=>{
    const req=r.request(),url=req.url(),u=new URL(url);
    if(url===lib)return r.fulfill({body:stub,contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
    if(u.origin===new URL(origin).origin){
      if(u.pathname==='/CoachBase/')return r.fulfill({body:html,contentType:'text/html; charset=utf-8'});
      for(const file of ['languages.js','team-text.js','version.json'])if(u.pathname==='/CoachBase/'+file)return r.fulfill({path:resolve(root,file)});
    }
    if(url.startsWith('https://api.pwnedpasswords.com/range/'))
      return r.fulfill({contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Add-Padding'},body:Array.from({length:801},(_,i)=>i.toString(16).padStart(35,'0')+':1').join('\n')});
    if(['fetch','xhr'].includes(req.resourceType()))errors.push(u.origin);
    return r.abort();
  });
  await p.addInitScript(()=>{window.trace=[]});
});
test.afterEach(async({page:p})=>expect(unexpected.get(p)).toEqual([]));
const trace=p=>p.evaluate(()=>window.trace);
test('Invitation email, cancel, reopen, confirm, set password, sign in, reject replay',async({page:p})=>{
  const template=read('supabase/templates/invite.html');
  const target=template.match(/href="([^"]+)"/)[1];
  expect(target.split('?')[0]).toBe('https://cihangirsevinc-cloud.github.io/CoachBase/');
  const link=origin+target.slice(target.indexOf('?')).replace('{{ .TokenHash }}','fictional_invitation_token_for_test_only');
  await p.goto(link);
  await p.locator('#cancelPw').click();
  expect(await trace(p)).toEqual([]);
  await p.goto(link);
  await p.locator('#openMail').click();
  await expect(p.locator('#status')).toContainText('nur erfundene Mannschafts- und Spielerdaten');
  expect(await trace(p)).toEqual([]);
  await p.locator('#inviteBeta').check();
  await p.locator('#openMail').click();
  await expect(p.locator('#setupAccount')).toContainText('beta@example.invalid');
  expect(p.url()).not.toContain('token_hash');
  for(const id of ['newPw','repeatPw'])await p.locator('#'+id).fill('Fictional sample for UI');
  await p.locator('#savePw').click();
  await expect(p.locator('#setupError')).toHaveCount(0);
  await expect(p.locator('#email')).toHaveValue('beta@example.invalid');
  await p.locator('#pw').fill('Fictional sample for UI');
  await p.locator('#loginBeta').check();
  await p.locator('#signin').click();
  await expect(p.locator('#teamRole')).toHaveText('Spieler');
  expect(await trace(p)).toEqual(['verify','save','login']);
  await p.goto(link);
  await p.locator('#inviteBeta').check();await p.locator('#openMail').click();
  await expect(p.locator('#status')).toContainText('abgelaufen');
  await expect(p.locator('#setupForm')).toHaveCount(0);
});
test('Team link cancellation, confirmed join and reused link',async({page:p})=>{
  await p.addInitScript(()=>{window.testRole='player';window.testJoin=true});
  const link=origin+'#team_invite=00000000-0000-4000-8000-000000000123';
  await p.goto(link);await p.locator('#joinNo').click();
  await expect(p.locator('#teamTitle')).toContainText('FC Alpha');
  expect(await trace(p)).toEqual([]);
  await p.goto(link);await p.locator('#joinYes').click();
  await expect(p.locator('#teamTitle')).toContainText('SV Beta');
  expect(await trace(p)).toEqual(['join']);
  await p.goto(link);await p.locator('#joinYes').click();
  await expect(p.locator('#joinNote')).toContainText('abgelaufen');
  await expect(p.locator('#joinYes')).toBeDisabled();
});
async function device(p,kind){
  await p.addInitScript(kind=>{
    window.testRole='player';
    let sub=null;
    window.rejectSave=kind==='save';
    const registration={active:{postMessage(){}},update:async()=>{},pushManager:{
      getSubscription:async()=>sub,
      async subscribe(){
        window.trace.push('subscribe');
        const endpoint='https://device.invalid/example';
        sub={endpoint,toJSON:()=>({endpoint,keys:{p256dh:'fixture',auth:'fixture'}}),
          async unsubscribe(){window.trace.push('unsubscribe');sub=null;return true}};
        return sub;
      }
    }};
    Object.defineProperty(window,'Notification',{configurable:true,value:{permission:'default',async requestPermission(){
      window.trace.push('permission');this.permission=kind==='deny'?'denied':'granted';return this.permission;
    }}});
    Object.defineProperty(window,'PushManager',{configurable:true,value:function(){}});
    Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{
      addEventListener(){},ready:Promise.resolve(registration),getRegistration:async()=>registration,register:async()=>registration
    }});
  },kind);
  await p.goto(origin);
  await p.locator('#nav [aria-controls=navdetails]').click();
  await p.getByRole('button',{name:'Push & Erinnerungen',exact:true}).click();
  await expect(p.getByRole('button',{name:'Push aktivieren',exact:true})).toBeVisible();
  expect(await trace(p)).toEqual([]);
  await p.getByRole('button',{name:'Push aktivieren',exact:true}).click();
}
test('Device registration, delivery failure, explicit retry, unsubscribe',async({page:p})=>{
  await device(p,'ok');
  const send=p.getByRole('button',{name:'Push-Testnachricht senden'});
  await expect(send).toBeVisible();
  expect(await trace(p)).toEqual(['permission','push-public-key','subscribe']);
  await p.evaluate(()=>window.rejectTest=true);await send.click();
  await expect(p.locator('.cb-push-card')).toContainText('Testversand nicht bestätigt');
  await p.evaluate(()=>window.rejectTest=false);await send.click();
  await expect(p.locator('.cb-push-card')).toContainText('hat den Test angenommen');
  await expect(p.locator('.cb-push-card')).toContainText('#1122CCDD');
  await p.getByRole('button',{name:'Push ausschalten'}).click();
  await expect(p.locator('.cb-push-card')).not.toContainText('#1122CCDD');
  await expect(send).toBeHidden();
  expect(await trace(p)).toEqual(['permission','push-public-key','subscribe','push-test','push-test','detach','unsubscribe']);
});
test('Denied permission never registers or sends',async({page:p})=>{
  await device(p,'deny');await expect(p.locator('.cb-push-card')).toContainText('blockiert');
  expect(await trace(p)).toEqual(['permission']);
});
test('Failed registration rolls back local subscription',async({page:p})=>{
  await device(p,'save');await expect(p.locator('.cb-push-card')).toContainText('Registrierung wurde nicht bestätigt');
  expect(await trace(p)).toEqual(['permission','push-public-key','subscribe','unsubscribe']);
});
