// Real app module and simulated backend. No traffic goes to an actual site.
const {test,expect}=require('playwright/test');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const read=name=>readFileSync(resolve(__dirname,'../..',name),'utf8');
const html=read('index.html'),version=JSON.parse(read('version.json')).version;
const sdk=html.match(/import \{createClient\} from '([^']+)'/)[1];
const engine=process.env.CB_BROWSER||'chrome';
test.use({serviceWorkers:'block',locale:'de-DE',...(engine==='chrome'?{channel:'chrome'}:{browserName:engine})});
const resume=p=>p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
const button=(p,name)=>p.getByRole('button',{name,exact:true});
async function fixture(p,scope,{stale=false,role='owner',next=version}={}){
  const base='https://beta.invalid'+scope,errors=[];
  const state={next,loads:0,errors,base};
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(value=>{window.testRole=value},role);
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.href===sdk)return r.fulfill({body:read('tests/browser/simulation.mjs'),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
    if(u.origin!=='https://beta.invalid')return r.abort();
    if(u.pathname===scope){
      state.loads++;
      const body=u.searchParams.has('update')&&!stale?html.replaceAll(version,state.next):html;
      return r.fulfill({body,contentType:'text/html; charset=utf-8'});
    }
    if(u.pathname===scope+'version.json')return r.fulfill({json:{version:state.next}});
    for(const file of ['languages.js','team-text.js'])if(u.pathname===scope+file)
      return r.fulfill({body:read(file),contentType:'text/javascript; charset=utf-8'});
    return r.abort();
  });
  await p.goto(base,{waitUntil:'commit'});
  return state;
}
for(const scope of ['/','/CoachBase/']){
 test('Resume on '+scope+' keeps origin, active team and session, only one restart',async({page:p})=>{
  await p.setViewportSize({width:390,height:844});
  const f=await fixture(p,scope);
  await expect(p.locator('.home-day')).toBeVisible();
  await p.locator('#teams').selectOption('b');
  await expect(p.locator('#teamTitle')).toHaveText('SV Beta');
  await expect(p.locator('.home-day')).toBeVisible();
  await p.evaluate(()=>document.activeElement.blur());
  f.next='1.2.3';
  await resume(p);
  await expect(p).toHaveURL(/update=1\.2\.3/);
  await expect(p.locator('#teamTitle')).toHaveText('SV Beta');
  await expect(p.locator('#teamRole')).toHaveText('Spieler');
  expect(p.url().split('?')[0]).toBe(f.base);
  expect(f.loads).toBe(2);
  expect(await p.evaluate(()=>window.testWrites)).toEqual([]);
  expect(f.errors).toEqual([]);
 });
}
test('Stale HTML after a cold start cannot cause a reload loop',async({page:p})=>{
 const f=await fixture(p,'/CoachBase/',{role:null,next:'1.2.3',stale:true});
 await expect(p).toHaveURL(/update=1\.2\.3/);
 await expect(p.locator('#updateNotice')).toBeVisible();
 expect(f.loads).toBe(2);expect(f.errors).toEqual([]);
});
test('Returning with an unsaved match leaves the editor intact, next clean resume applies update',async({page:p})=>{
 const f=await fixture(p,'/');
 await button(p,'Spieltag anlegen').click();
 const opponent=p.locator('#quickDialog [name=opponent]');
 await opponent.fill('SV Probe');
 f.next='1.2.3';
 await resume(p);
 await expect(p.locator('#updateNotice')).toBeAttached();
 await expect(opponent).toHaveValue('SV Probe');
 expect(f.loads).toBe(1);
 await p.locator('#quickDialog').evaluate(d=>d.close());
 await resume(p);
 await expect(p).toHaveURL(/update=1\.2\.3/);
 await expect(p.locator('.home-day')).toBeVisible();
 expect(f.loads).toBe(2);expect(f.errors).toEqual([]);
});
test('Chat text stays protected after navigating to the dashboard',async({page:p})=>{
 const f=await fixture(p,'/');
 await expect(p.locator('.home-day')).toBeVisible();
 await p.locator('#nav [aria-controls=navdetails]').click();
 await button(p.locator('#navdetails'),'Teamchat').click();
 await p.locator('.chat-compose textarea').fill('Entwurf');
 await p.locator('#nav button').first().click();
 await expect(p.locator('.home-day')).toBeVisible();
 f.next='1.2.3';await resume(p);
 await expect(p.locator('#updateNotice')).toBeVisible();
 expect(f.loads).toBe(1);expect(f.errors).toEqual([]);
});
