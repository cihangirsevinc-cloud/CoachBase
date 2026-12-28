const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
function setup(lang='tr'){
  const jobs=[];
  class Worker{
    terminate(){this.closed=true}
    postMessage({id,texts,from,to}){
      jobs.push({texts,from,to,answer:translations=>this.onmessage({data:{id,translations}})});
    }
  }
  const ctx=vm.createContext({window:{},Worker,queueMicrotask,setTimeout,clearTimeout,navigator:{},NodeFilter:{},
    localStorage:{getItem:()=>lang},document:{getElementById:()=>null,createTreeWalker:()=>({nextNode:()=>false}),
      querySelectorAll:()=>[],documentElement:{},createElement:()=>({remove(){this.removed=true}})}});
  for(const file of ['languages.js','team-text.js'])vm.runInContext(readFileSync(join(__dirname,'..',file),'utf8'),ctx);
  const api=ctx.window.CoachText;
  const render=source=>{
    const node={isConnected:true,textContent:source,after(button){this.button=button}};
    api.attach(node,source,{chat:true});return node;
  };
  return {jobs,api,render};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('Different languages, short messages, punctuation and team categories',()=>{
  const {api,render,jobs}=setup();
  assert.equal(api.detect('Wir treffen uns heute auf dem Sportplatz.'),'de');
  assert.equal(api.detect('We are playing football tomorrow.'),'en');
  assert.equal(api.detect('Yarın sahada buluşuyoruz.'),'tr');
  assert.equal(render('Hallo zusammen! ⚽').textContent,'Herkese merhaba! ⚽');
  assert.equal(render('Team training U19').textContent,'Takım antrenmanı U19');
  assert.equal(render('Training um 18:30 Uhr').textContent,'Antrenman saati: 18:30');
  assert.equal(render('Yarın görüşürüz!').textContent,'Yarın görüşürüz!');
  assert.equal(jobs.length,0);
});
test('Message links, mentions, original line breaks and times survive translation',async()=>{
  const {render,jobs}=setup();
  const original='Wir treffen uns um 18:30 Uhr.\n@Alex https://example.invalid/a?test=1';
  const node=render(original);
  await tick();
  assert.equal(jobs.length,1);
  assert.deepEqual([...jobs[0].texts],['Wir treffen uns um 18:30 Uhr.']);
  jobs[0].answer(['Saat 18:30’da buluşuyoruz.']);await tick();
  assert.equal(node.textContent,'Saat 18:30’da buluşuyoruz.\n@Alex https://example.invalid/a?test=1');
  node.button.onclick();assert.equal(node.textContent,original);
  node.button.onclick();assert.match(node.textContent,/buluşuyoruz/);
});
test('A changed number keeps the original and offers a retry',async()=>{
  const {render,jobs}=setup();
  const source='Bitte kommt um 18:30 Uhr.';
  const node=render(source);
  await tick();jobs[0].answer(['Saat 19:30’da gelin.']);await tick();
  assert.equal(node.textContent,source);
  assert.equal(node.button.textContent,'Çeviriyi yeniden dene');
  node.button.onclick();await tick();jobs[1].answer(['Lütfen saat 18:30’da gelin.']);await tick();
  assert.match(node.textContent,/Lütfen/);
});
test('No late results after navigating away or changing teams, no cross-team text cache',async()=>{
  const {render,jobs,api}=setup();
  const source='Wir spielen morgen Fußball.';
  const node=render(source);await tick();
  node.isConnected=false;jobs[0].answer(['Yarın futbol oynuyoruz.']);await tick();
  assert.equal(node.textContent,source);
  api.reset();
  const next=render(source);await tick();assert.equal(jobs.length,2);
  api.reset();jobs[1].answer(['Yarın futbol oynuyoruz.']);await tick();
  assert.equal(next.textContent,source);
});
