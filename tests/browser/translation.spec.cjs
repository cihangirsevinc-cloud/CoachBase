// Real engine test on a blank origin. Only public, fixed language resources. Never load the app or user data.
const {test,expect}=require('playwright/test');
const {resolve}=require('node:path');
const engine=process.env.CB_BROWSER||'chrome';
test.use({serviceWorkers:'block',...(engine==='chrome'?{channel:'chrome'}:{browserName:engine})});
test('Bergamot translates synthetic messages locally in all six directions',async({page,context})=>{
  test.setTimeout(180000);
  const url='https://translate.invalid/';
  await context.route('**/*',route=>{
    const address=route.request().url();
    if(address.startsWith('blob:'+url))return route.continue();
    if(address===url)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local model check</title>'});
    if(address===url+'translation-worker.js')return route.fulfill({path:resolve(__dirname,'../../translation-worker.js'),contentType:'text/javascript'});
    if(/^https:\/\/(cdn\.jsdelivr\.net|huggingface\.co|firefox-settings-attachments\.cdn\.mozilla\.net|storage\.googleapis\.com)\//.test(address)&&route.request().method()==='GET')return route.continue();
    console.log('Unexpected resource',new URL(address).origin);return route.abort();
  });
  page.on('console',m=>console.log(m.text().slice(0,180)));
  page.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url().split('?')[0].slice(0,180))});
  await page.goto(url);
  const lines={de:'Wir spielen morgen Fußball.',tr:'Yarın futbol oynayacağız.',en:'We will play football tomorrow.'};
  for(const [from,to] of [['de','tr'],['tr','de'],['en','tr'],['tr','en'],['de','en'],['en','de']]){
    const result=await page.evaluate(({from,to,text})=>new Promise((resolve,reject)=>{
      window.translator??=new Worker('translation-worker.js');
      window.translator.onmessage=e=>resolve(e.data);
      window.translator.onerror=e=>reject(Error(e.message));
      window.translator.postMessage({id:1,from,to,texts:[text]});
    }),{from,to,text:lines[from]});
    console.log(from,to,result);
    expect(result.error).toBeFalsy();
    expect(result.translations[0]).toMatch({de:/morgen|fußball/i,tr:/yarın|futbol/i,en:/tomorrow|football|soccer/i}[to]);
  }
});
