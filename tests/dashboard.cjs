// Offline: node --test tests/*.cjs. The app runs with a minimal DOM and a fake Supabase client.
const {test}=require('node:test');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const html=readFileSync(join(__dirname,'../index.html'),'utf8');
const source=html.split('<script type="module">')[1].split('</script>')[0].replace(/^import .*$/m,'');
class Element {
  children=[];attributes={};value='';textContent='';hidden=false;style={};
  classList={toggle:(key,v)=>this[key]=v};
  append(...items){this.children.push(...items)}
  prepend(...items){this.children=this.children.filter(c=>!items.includes(c));this.children.unshift(...items)}
  replaceChildren(...items){this.children=items}
  contains(node){return node===this||this.children.some(c=>c.contains?.(node))}
  setAttribute(k,v){this.attributes[k]=v}
  removeAttribute(k){delete this.attributes[k]}
  after(){} focus(){} addEventListener(){}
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
  const e={},writes=[];
  for(const [,id,attrs] of html.matchAll(/ id="(\w+)"([^>]*)>/g)){
    e[id]=new Element();e[id].hidden=attrs.includes('hidden');
  }
  const document={
    body:new Element(),createElement:()=>new Element(),createElementNS:()=>new Element(),
    getElementById:id=>e[id],querySelector:()=>new Element(),addEventListener(){}
  };
  function from(table){
    let team;
    return {
      eq(k,v){if(k==='team_id')team=v;return this},gte(){return this},order(){return this},select(){return this},abortSignal(){return this},limit(){return this},
      insert(row){writes.push([table,row.name,row.owner_id]);return {data:null}},
      then(resolve){
        const data=rows[table];
        resolve(data?{data:data.filter(r=>!team||r.team_id===team)}:{error:Error('unavailable')});
      }
    };
  }
  const ctx=vm.createContext({document,window:{addEventListener(){},scrollTo(){},matchMedia:()=>({matches:false})},
    navigator:{},URL,URLSearchParams,AbortController,setTimeout,clearTimeout,setInterval(){},location:new URL('https://test.invalid/'),
    fetch:async()=>({ok:false}),createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u'}}}})},from})});
  const run=code=>vm.runInContext(code,ctx);
  run(source);
  await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(e.status.textContent,/Startfehler/);
  return {e,run,writes};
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
  run('menu.children[0].onclick()');assert(e.teamDialog.open);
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
