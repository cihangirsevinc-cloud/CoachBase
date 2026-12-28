// Synthetic conversation on an isolated origin. Only pinned public model assets can leave this fixture.
const {test,expect}=require('playwright/test');
const {resolve}=require('node:path');
const {readFileSync}=require('node:fs');
const engine=process.env.CB_BROWSER||'chrome';
test.use({serviceWorkers:'block',...(engine==='chrome'?{channel:'chrome'}:{browserName:engine})});
test('Live language packs translate a fictional conversation in all six directions',async({page,context})=>{
  test.setTimeout(180000);
  const url='https://translate.invalid/';
  const root=resolve(__dirname,'../..');
  const html=readFileSync(resolve(root,'index.html'),'utf8');
  const lib=html.match(/import \{createClient\} from '([^']+)'/)[1];
  const mock=readFileSync(resolve(__dirname,'simulation.mjs'),'utf8');
  const unexpected=[];
  await context.route('**/*',route=>{
    const address=route.request().url();
    if(address.startsWith('blob:'+url))return route.continue();
    if(address===url)return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(address===lib)return route.fulfill({body:mock,contentType:'text/javascript; charset=utf-8',headers:{'Access-Control-Allow-Origin':'*'}});
    for(const file of ['translation-worker.js','languages.js','team-text.js','version.json']){
      if(address.startsWith(url+file))return route.fulfill({path:resolve(root,file)});
    }
    if(route.request().method()==='GET'&&(
      address.startsWith('https://cdn.jsdelivr.net/npm/@browsermt/bergamot-translator@0.4.9/worker/')||
      address.startsWith('https://huggingface.co/TiberiuCristianLeon/Bergamot/resolve/9b2061272da4df2639fc5a8f360f5192bc1b9af1/tiny/')
    ))return route.continue();
    if(['fetch','xhr'].includes(route.request().resourceType()))unexpected.push(new URL(address).origin);
    return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>socket.close());
  const lines=['Wir spielen morgen Fußball.','Yarın futbol oynayacağız.','We will play football tomorrow.'];
  await page.addInitScript(texts=>{
    window.testRole='owner';
    window.testMessages=texts.map((body,i)=>({body,id:'m'+i,team_id:'a',author_id:'player',created_at:'2026-04-01T12:00:00Z'}));
  },lines);
  await page.goto(url);
  await expect(page.locator('#panel')).toContainText('Nächste Termine');
  await page.locator('#nav [aria-controls=navdetails]').click();
  await page.locator('#navdetails').getByRole('button',{name:'Teamchat',exact:true}).click();
  const messages=page.locator('.chat-bubble>p');
  for(const [lang,unchanged,expected] of [['de',0,/morgen|fußball/i],['tr',1,/yarın|futbol/i],['en',2,/tomorrow|football|soccer/i]]){
    await page.locator('#cbLanguage').selectOption(lang);
    await expect(messages.nth(unchanged)).toHaveText(lines[unchanged]);
    await expect(messages).toHaveText([expected,expected,expected],{timeout:45000});
    await expect(page.locator('.chat-translation')).toHaveCount(2);
  }
  await page.locator('.chat-translation').first().click();
  await expect(messages.first()).toHaveText(lines[0]);
  expect(await page.evaluate(()=>window.testWrites)).toEqual([]);
  expect(unexpected).toEqual([]);
});
