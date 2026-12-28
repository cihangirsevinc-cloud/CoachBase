// Test the shipped HTML in Chrome. Never connect to production, even on a failed mock.
const {test,expect}=require('playwright/test');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const root=resolve(__dirname,'../..');
const url='https://coachbase.invalid/CoachBase/';
const html=readFileSync(resolve(root,'index.html'),'utf8');
const moduleURL=html.match(/import \{createClient\} from '([^']+)'/)[1];
const simulation=readFileSync(resolve(__dirname,'simulation.mjs'),'utf8');
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const more=async(p,name)=>{
  await p.locator('#nav [aria-controls=navdetails]').click();
  await button(p.locator('#navdetails'),name).click();
};
const writes=p=>p.evaluate(()=>window.testWrites);
const errors=new WeakMap();
test.use({serviceWorkers:'block',locale:'de-DE',channel:'chrome'});
test.beforeEach(async({page,context})=>{
  const problems=[];errors.set(page,problems);
  page.on('pageerror',e=>problems.push(e.message));
  await context.route('**/*',route=>{
    const u=route.request().url();
    if(u===url)return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(u===moduleURL)return route.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:simulation});
    if(u.startsWith(url+'version.json'))return route.fulfill({path:resolve(root,'version.json'),contentType:'application/json'});
    if(route.request().resourceType()==='fetch'||route.request().resourceType()==='xhr')problems.push('Unexpected API request');
    return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>socket.close());
});
test.afterEach(async({page})=>expect(errors.get(page)).toEqual([]));
async function open(p,role='owner'){
  await p.addInitScript(value=>{window.testRole=value},role);
  await p.goto(url);
  await expect(p.locator('#teamRole')).toHaveText({owner:'Haupttrainer',coach:'Co-Trainer',player:'Spieler'}[role]);
  await expect(p.locator('#panel')).toContainText('Nächste Termine');
}

for(const mobile of [true,false]){
 test.describe(mobile?'Handyformat':'Desktop',()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1280,height:800},hasTouch:mobile,isMobile:mobile});
  test('Spieltag mit 0 zu 0 zählt als Remis',async({page:p})=>{
    await open(p);await more(p,'Spieltage');
    await expect(p.locator('.fixture-score')).toContainText('Offen');
    await button(p,'Ergebnis & Anstoß').click();
    for(const field of ['goals_for','goals_against'])await p.locator('#quickDialog [name='+field+']').fill('0');
    await button(p.locator('#quickDialog'),'Speichern').click();
    await expect(p.locator('.fixture-score')).toContainText('0 : 0');
    await expect(p.locator('.fixture-score')).toContainText('Remis');
    await expect(p.locator('.match-totals strong')).toHaveText(['0','1','0']);
    expect(await writes(p)).toEqual([['matches','update']]);
  });
  test('Co-Trainer erfasst Spielwerte, Profil und Übersicht stimmen überein',async({page:p})=>{
    await open(p,'coach');await more(p,'Spielwerte');
    await p.locator('select[aria-label="Spieltag"]').selectOption('m');
    await p.locator('button.stat-line').filter({hasText:'Max Test'}).click();
    for(const [key,value] of Object.entries({goals:'2',assists:'1',minutes:'74'}))
      await p.locator('#quickDialog [name='+key+']').fill(value);
    await button(p.locator('#quickDialog'),'Speichern').click();
    await expect(p.locator('#quickDialog')).toBeHidden();
    await expect(p.locator('.stat-line').filter({hasText:'Max Test'}).locator('span')).toHaveText(['2','1','74']);
    await p.locator('#nav [aria-label=Kader]').click();
    await p.locator('.player-row').filter({hasText:'Max Test'}).click();
    await expect(p.locator('#playerDialog .player-stats strong')).toHaveText(['2','1','74']);
    expect(await writes(p)).toEqual([['match_player_stats','insert']]);
  });
  test('Formation ändern, Spieler tauschen und neu öffnen',async({page:p})=>{
    await open(p);await more(p,'Spieltage');await button(p,'Aufstellen').click();
    const pins=p.locator('button.field-pin');
    await expect(pins).toHaveCount(11);
    for(const [index,name] of [[0,'Max Test'],[1,'Mia Test'],[1,'Max Test']]){
      await pins.nth(index).click();
      await p.locator('.pick-player').filter({hasText:name}).click();
    }
    const formation=p.locator('select[aria-label=Formation]');
    await formation.selectOption('4-2-3-1');
    await button(p,'Als neue Aufstellung speichern').click();
    await button(p,'Aufstellung öffnen').click();
    await expect(formation).toHaveValue('4-2-3-1');
    await expect(pins.nth(0)).toContainText('Mia Test');
    await expect(pins.nth(1).locator('strong')).toHaveText('0');
    expect(await writes(p)).toEqual([['lineups','insert']]);
  });
  test('Rückmeldung bleibt unabhängig, Abgleich ist wiederholbar',async({page:p})=>{
    await open(p);await more(p,'Anwesenheit');
    await p.locator('.attendance-event').selectOption('training');
    const max=p.locator('.attendance-card').filter({hasText:'Max Test'});
    await expect(max.locator('.attendance-reply')).toContainText('Absage');
    await max.locator('select').selectOption('yes');
    await expect(max.locator('.attendance-saved')).toContainText('Anwesend');
    await more(p,'Abgleich');
    await p.locator('#panel select').selectOption('match');
    const sync=button(p.locator('#panel'),'Rückmeldungen übernehmen');
    p.once('dialog',d=>d.accept());await sync.click();
    await expect(p.locator('#status')).toContainText('Abgleich abgeschlossen');
    await sync.click();
    await expect(p.locator('#status')).toContainText('Keine neuen Rückmeldungen');
    await more(p,'Trainingsstatistik');
    await expect(p.locator('.attendance-stats').filter({hasText:'Max Test'})).toContainText('100 % Teilnahme · 1 von 1');
    expect(await writes(p)).toEqual([['attendance','upsert'],['attendance','upsert']]);
  });
  test('Kasse abbrechen, buchen, stornieren und Saldo prüfen',async({page:p})=>{
    await open(p);await more(p,'Kasse');
    const pay=button(p,'Testbeitrag – als bezahlt markieren');
    p.once('dialog',d=>d.dismiss());await pay.click();
    expect(await writes(p)).toEqual([]);
    p.once('dialog',d=>d.accept());await pay.click();
    await expect(p.locator('#panel')).toContainText('Kontostand: 15.00 €');
    p.on('dialog',d=>d.type()==='prompt'?d.accept('Testkorrektur'):d.accept());
    await button(p,'Testbeitrag – stornieren').click();
    await expect(p.locator('#panel')).toContainText('Testbeitrag – storniert');
    await expect(p.locator('#panel')).toContainText('Kontostand: 0.00 €');
    expect(await writes(p)).toEqual([['cash_entries','update'],['coachbase_reverse_cash','Testkorrektur']]);
  });
  for(const role of ['owner','coach','player']){
    test('Menü und Mannschaftswechsel – '+role,async({page:p})=>{
      await open(p,role);
      const menu=p.locator('#navdetails');
      await p.locator('#nav [aria-controls=navdetails]').click();
      for(const name of ['Kasse','Einladen','Anwesenheit'])
        expect(await button(menu,name).count()).toBe(role==='owner'?1:0);
      await button(menu,'Spieltage').click();
      await expect(p.locator('.fixture')).toContainText('SV West');
      await expect(button(p,'Aufstellen')).toHaveCount(role==='player'?0:1);
      await p.locator('#nav [aria-label=Kader]').click();
      await expect(p.locator('#panel')).toContainText('Max Test');
      await p.locator('#teams').selectOption('b');
      await expect(p.locator('#panel')).toContainText('Bea Beta');
      await expect(p.locator('#panel')).not.toContainText('Max Test');
      await expect(p.locator('#teamRole')).toHaveText('Spieler');
      await p.locator('#nav [aria-controls=navdetails]').click();
      await expect(menu).toBeVisible();
      await expect(button(menu,'Kasse')).toHaveCount(0);
      expect(await writes(p)).toEqual([]);
    });
  }
 });
}
