// Test the shipped HTML in Chrome, Firefox and WebKit. Never connect to production, even on a failed mock.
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
const engine=process.env.CB_BROWSER||'chrome';
test.use({serviceWorkers:'block',locale:'de-DE',...(engine==='chrome'?{channel:'chrome'}:{browserName:engine})});
test.beforeEach(async({page,context})=>{
  const problems=[];errors.set(page,problems);
  page.on('pageerror',e=>problems.push(e.message));
  await context.route('**/*',route=>{
    const u=route.request().url();
    if(u===url)return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(u.startsWith(url+'translation-worker.js?'))return route.fulfill({
      contentType:'text/javascript',body:'onmessage=({data:{id,texts}})=>postMessage({id,translations:texts})'
    });
    if(u.startsWith(url+'team-text.js?'))return route.fulfill({path:resolve(root,'team-text.js'),contentType:'text/javascript; charset=utf-8'});
    if(u.startsWith(url+'languages.js?'))return route.fulfill({path:resolve(root,'languages.js'),contentType:'text/javascript; charset=utf-8'});
    if(u===url+'rechtliches.html')return route.fulfill({path:resolve(root,'rechtliches.html'),contentType:'text/html; charset=utf-8'});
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

async function checkLanguageTarget(p){
  const target=await p.locator('#cbPicker').evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)?.id;
  });
  expect(target).toBe('cbLanguage');
  await expect(p.locator('#cbLanguage')).toBeEnabled();
  expect((await p.locator('#cbLanguage').boundingBox()).height).toBeGreaterThanOrEqual(40);
}

for(const mobile of [true,false]){
 test.describe(mobile?'Handyformat':'Desktop',()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1280,height:800},hasTouch:mobile,isMobile:mobile&&engine!=='firefox'});
  test('Sprachen vor Anmeldung, Eingaben und Neuladen',async({page:p})=>{
    if(mobile)await p.setViewportSize({width:320,height:680});
    await p.goto(url);
    const picker=p.locator('#cbLanguage');
    await expect(picker).toHaveValue('de');
    await expect(picker.locator('option')).toHaveText(['🇩🇪 Deutsch (DE)','🇬🇧 English (EN)','🇹🇷 Türkçe (TR)']);
    await p.locator('#email').fill('test@example.invalid');
    for(const [lang,sign,forgot,show] of [['en','Sign in','Forgot password?','Show password'],['tr','Giriş yap','Şifreni mi unuttun?','Şifreyi göster']]){
      await picker.selectOption(lang);
      await expect(p.locator('html')).toHaveAttribute('lang',lang);
      await expect(p.locator('#email')).toHaveValue('test@example.invalid');
      await expect(p.locator('#signin')).toHaveText(sign);
      await expect(p.locator('#showPw')).toHaveAccessibleName(show);
      await expect(p.locator('#forgotPw')).toHaveText(forgot);
      const box=await picker.boundingBox();
      expect(box.x+box.width).toBeLessThanOrEqual(p.viewportSize().width+1);
      expect(box.y).toBeLessThan(95);
      await checkLanguageTarget(p);
      expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(p.viewportSize().width+1);
    }
    await p.locator('#forgotPw').click();
    await picker.selectOption('en');
    await expect(p.locator('#signin')).toHaveText('Request link');
    await p.reload();
    await expect(picker).toHaveValue('en');
    await expect(p.locator('#loginTitle')).toHaveText('Sign in');
    await picker.selectOption('de');
    await expect(p.locator('#signin')).toHaveText('Anmelden');
    expect(await writes(p)).toEqual([]);
  });
  test('Flaggen, Standardtitel und E-Mail-Sprache ohne Änderungen an Terminen',async({page:p})=>{
    await p.addInitScript(()=>{window.testEvents=[
      {title:'Mannschaftstraining',kind:'training',id:'t1',team_id:'a',starts_at:'2038-04-21T16:00:00Z'},
      {title:'Spiel gegen FC Musterstadt',kind:'match',id:'m1',team_id:'a',starts_at:'2038-04-22T16:00:00Z'},
      {title:'Passspiel und Torabschluss',kind:'training',id:'t2',team_id:'a',starts_at:'2038-04-23T16:00:00Z'},
      {title:'Mannschaftstraining U19',kind:'training',id:'t3',team_id:'a',starts_at:'2038-04-24T16:00:00Z'}
    ]});
    await open(p);
    if(mobile)await p.setViewportSize({width:320,height:680});
    for(const [code,training,match,passing] of [
      ['de','Mannschaftstraining','Spiel gegen FC Musterstadt','Passspiel und Torabschluss'],
      ['en','Team training','Match against FC Musterstadt','Passing and finishing'],
      ['tr','Takım antrenmanı','Maç · Rakip: FC Musterstadt','Pas ve şut çalışması']
    ]){
      await p.locator('#cbLanguage').selectOption(code);
      await expect(p.locator('#cbCode')).toHaveText(code.toUpperCase());
      await expect(p.locator('#cbFlag g:visible')).toHaveAttribute('lang',code);
      await expect(p.locator('.cb-event-info strong')).toHaveText([training,match,passing,training+' U19']);
      await p.locator('.cb-event').first().click();
      await expect(p.locator('#eventDialog h2')).toHaveText(training);
      await p.keyboard.press('Escape');
    }
    expect(await p.evaluate(()=>window.mailLanguages)).toEqual([['owner','en'],['owner','tr']]);
    expect(await writes(p)).toEqual([]);
    await p.evaluate(()=>localStorage.clear());
    await p.reload();
    await expect(p.locator('#cbLanguage')).toHaveValue('tr');
    await expect(p.locator('.cb-event-info strong').first()).toHaveText('Takım antrenmanı');
    expect(await p.evaluate(()=>window.mailLanguages)).toEqual([]);
    await p.locator('#nav [aria-label=Etkinlikler]').click();
    await expect(p.locator('#panel')).toContainText('Takım antrenmanı');
    await p.locator('#cbLanguage').selectOption('de');
    await expect(p.locator('#panel')).toContainText('Spiel gegen FC Musterstadt');
    expect(await writes(p)).toEqual([]);
  });
  test('Speicherfehler und fremde Sitzung ändern keine Kontosprache',async({page:p})=>{
    await open(p);
    await p.evaluate(()=>{window.rejectLanguage=true});
    await p.locator('#cbLanguage').selectOption('en');
    await expect(p.locator('#status')).toContainText('Your email language could not be saved');
    await p.evaluate(()=>{window.rejectLanguage=false;window.testSession('other')});
    await p.locator('#cbLanguage').selectOption('tr');
    await expect(p.locator('#panel')).toContainText('Yaklaşan etkinlikler');
    expect(await p.evaluate(()=>window.mailLanguages)).toEqual([]);
  });
  test('Sprache pro Konto, Kalendertexte und Rollen ohne Änderungen an Teamdaten',async({page:p})=>{
    await p.addInitScript(()=>{window.testEvents=[{title:'Anmelden',location:'Kader',kind:'training',id:'example',team_id:'a',starts_at:'2038-04-21T16:00:00Z'}]});
    await open(p);
    const picker=p.locator('#cbLanguage');
    await picker.selectOption('en');
    await expect(p.locator('#teamRole')).toHaveText('Head coach');
    await expect(p.locator('#panel')).toContainText('Upcoming events');
    await expect(p.locator('#panel')).toContainText('Anmelden');
    await expect(p.locator('#panel')).toContainText('Kader');
    await expect(p.locator('#panel')).not.toContainText(' Uhr');
    await more(p,'Attendance');
    await p.locator('.attendance-event').selectOption('training');
    await expect(p.locator('.attendance-card').first()).toContainText('Not going');
    await picker.selectOption('tr');
    await expect(p.locator('.attendance-card').first()).toContainText('Katılmayacağım');
    await expect(p.locator('.attendance-card').first()).toContainText('Henüz kaydedilmedi');
    await expect(p.locator('#teamRole')).toHaveText('Başantrenör');
    await expect(p.locator('#logout')).toHaveText('Çıkış yap');
    expect(await writes(p)).toEqual([]);
    await p.evaluate(()=>localStorage.setItem('coachbase-language','en'));
    await p.reload();
    await expect(p.locator('#teamRole')).toHaveText('Başantrenör');
    await expect(picker).toHaveValue('tr');
    await expect(p.locator('#panel')).toContainText('Yaklaşan etkinlikler');
    await expect(p.locator('#panel')).toContainText('Nis');
    await more(p,'Rolüm');
    await expect(p.locator('#panel')).toContainText('Takımı yönetir');
    await picker.selectOption('de');
    await expect(p.locator('#teamRole')).toHaveText('Haupttrainer');
    expect(await writes(p)).toEqual([]);
  });
  test('Gespeicherte Nachrichten, Vorschau, Original und Entwurf wechseln sicher',async({page:p})=>{
    await p.addInitScript(()=>{
      window.testMessages=[
        {id:'chat1',team_id:'a',author_id:'owner',body:'Hallo zusammen!',created_at:'2026-02-01T15:00:00Z'},
        {id:'chat2',team_id:'a',author_id:'player',body:'Bis morgen!',created_at:'2026-02-01T14:00:00Z'},
        {id:'chat3',team_id:'a',author_id:'coach',body:'Günaydın!',created_at:'2026-02-01T13:00:00Z'}
      ];
    });
    await open(p);
    await more(p,'Teamchat');
    const messages=p.locator('.chat-bubble p:not([role])');
    await expect(messages).toHaveText(['Hallo zusammen!','Bis morgen!','Guten Morgen!']);
    await p.locator('.chat-compose textarea').fill('Entwurf 123');
    await p.locator('#cbLanguage').selectOption('tr');
    await expect(messages).toHaveText(['Herkese merhaba!','Yarın görüşürüz!','Günaydın!']);
    await expect(p.locator('.chat-compose textarea')).toHaveValue('Entwurf 123');
    await expect(p.locator('.chat-by strong')).toHaveText(['Sen','Max Test','Takım üyesi']);
    await expect(p.locator('.chat-log')).not.toContainText(' Uhr');
    const mine=p.locator('.chat-bubble.mine');
    await button(mine,'Orijinali göster').click();
    await expect(messages.first()).toHaveText('Hallo zusammen!');
    await button(mine,'Çeviriyi göster').click();
    await expect(messages.first()).toHaveText('Herkese merhaba!');
    await p.locator('#cbLanguage').selectOption('en');
    await expect(messages).toHaveText(['Hello everyone!','See you tomorrow!','Good morning!']);
    await more(p,'Notifications');
    await expect(p.locator('.preview span').first()).toHaveText('Hello everyone!');
    await p.locator('.preview').first().click();
    await expect(messages.first()).toHaveText('Hello everyone!');
    await mine.locator('summary').click();
    await button(mine,'Edit').click();
    await expect(p.locator('#quickDialog textarea')).toHaveValue('Hallo zusammen!');
    expect(await writes(p)).toEqual([]);
  });
  test('Spielerpositionen folgen der Sprache im Kader und in der Suche',async({page:p})=>{
    await open(p);await p.locator('#nav [aria-label=Kader]').click();
    await expect(p.locator('.player-name').filter({hasText:'Max Test'})).toContainText('Torwart');
    await p.locator('#cbLanguage').selectOption('tr');
    await expect(p.locator('.player-name').filter({hasText:'Max Test'})).toContainText('Kaleci');
    await p.locator('#panel input[type=search]').fill('kaleci');
    await expect(p.locator('.squad-list .player-name')).toHaveCount(1);
    await p.locator('#cbLanguage').selectOption('en');
    await expect(p.locator('.player-name').filter({hasText:'Max Test'})).toContainText('Goalkeeper');
    expect(await writes(p)).toEqual([]);
  });
  async function playerCalendar(p){
    await p.addInitScript(()=>{
      window.testEvents=[
        {id:'a1',team_id:'a',title:'Alpha Cup',kind:'match',starts_at:'2099-07-02T16:30:00Z'},
        {id:'a2',team_id:'a',title:'Alpha Lauf',kind:'training',starts_at:'2099-07-03T16:30:00Z'},
        {id:'b1',team_id:'b',title:'Beta Cup',kind:'match',starts_at:'2099-07-02T16:30:00Z'}
      ];
    });
    await open(p,'player');
    await p.locator('#nav [aria-label=Termine]').click();
    await expect(p.locator('.agenda-card .reply-choice')).toHaveCount(2);
    return p.locator('.agenda-card.match');
  }
  test('Spieler | Zu- und Absage, Offen, kein doppeltes Speichern und Mannschaftswechsel',async({page:p})=>{
    const card=await playerCalendar(p);
    await expect(card).toContainText('Alpha Cup');
    const active=async status=>expect(card.locator('.reply-choice .'+status)).toHaveAttribute('aria-pressed','true');
    await active('unknown');
    for(const value of ['yes','yes','unknown','no']){
      await card.locator('.reply-choice .'+value).click();
      await active(value);
    }
    await expect(p.locator('.agenda-card.training .reply-choice .unknown')).toHaveAttribute('aria-pressed','true');
    await p.locator('#teams').selectOption('b');
    await expect(card).toContainText('Beta Cup');await active('unknown');
    await expect(p.locator('#panel')).not.toContainText('Alpha Cup');
    await card.locator('.reply-choice .yes').click();await active('yes');
    await p.locator('#teams').selectOption('a');
    await expect(card).toContainText('Alpha Cup');await active('no');
    await p.locator('#nav [aria-label=Kader]').click();
    await p.locator('#nav [aria-label=Termine]').click();await active('no');
    expect(await writes(p)).toEqual(Array.from({length:4},()=>['event_responses','upsert']));
  });
  test('Spieler | Offline bleibt die bestätigte Antwort erhalten',async({page:p,context})=>{
    const card=await playerCalendar(p);
    await button(card,'Zusage').click();
    await expect(card.locator('.reply-note')).toContainText('Gespeichert');
    await context.setOffline(true);
    await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(false);
    await button(card,'Absage').click();
    await expect(card.locator('.reply-note')).toContainText('Offline');
    await context.setOffline(false);
    await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(true);
    await expect(button(card,'Zusage')).toHaveAttribute('aria-pressed','true');
    expect(await writes(p)).toEqual([['event_responses','upsert']]);
  });
  test('Spieler | Kontowechsel verhindert falsche Rückmeldung',async({page:p})=>{
    const card=await playerCalendar(p);
    await p.evaluate(()=>window.testSession('other'));
    await button(card,'Absage').click();
    await expect(card.locator('.reply-note')).toContainText('Konto hat sich geändert');
    expect(await writes(p)).toEqual([]);
  });
  test('Spieler | Beim Anpfiff schließt die Antwortfrist im offenen Kalender',async({page:p})=>{
    await p.clock.setFixedTime(new Date('2099-07-02T16:29:00Z'));
    const card=await playerCalendar(p);
    await button(card,'Zusage').click();
    await expect(button(card,'Zusage')).toHaveAttribute('aria-pressed','true');
    await p.clock.setFixedTime(new Date('2099-07-02T16:30:00Z'));
    await button(card,'Absage').click();
    await expect(card.locator('.reply-closed')).toContainText('Zusage');
    await expect(card.locator('.reply-choice')).toHaveCount(0);
    await expect(p.locator('.agenda-card.training .reply-choice')).toHaveCount(1);
    expect(await writes(p)).toEqual([['event_responses','upsert']]);
  });
  test('Spieler | Vergangene Termine und Profile bleiben schreibgeschützt',async({page:p})=>{
    await playerCalendar(p);
    await button(p,'Vergangen').click();
    await expect(p.locator('.agenda-card .reply-closed')).toHaveCount(2);
    await expect(p.locator('.agenda-card .reply-choice,.agenda-card .cb-content-actions')).toHaveCount(0);
    await p.locator('#nav [aria-label=Kader]').click();
    await expect(button(p,'Spieler hinzufügen')).toHaveCount(0);
    await p.locator('.player-row').filter({hasText:'Max Test'}).click();
    const profile=p.locator('#playerDialog');
    await expect(profile).toContainText('Spielwerte');
    await expect(profile).not.toContainText('verknüpft');
    await expect(profile.getByRole('button')).toHaveCount(1);
    await button(profile,'Schließen').click();
    expect(await writes(p)).toEqual([]);
  });
  test('Spieler | Chat und private Entwürfe bleiben pro Mannschaft getrennt',async({page:p})=>{
    await p.addInitScript(()=>{window.testMessages=[
      {id:'c1',team_id:'a',author_id:'owner',body:'Team Alpha',created_at:'2026-06-02T12:00:00Z'},
      {id:'c2',team_id:'b',author_id:'other',body:'Team Beta',created_at:'2026-06-02T12:00:00Z'}]});
    await open(p,'player');await more(p,'Teamchat');
    const log=p.locator('.chat-log'),input=p.locator('.chat-compose textarea');
    await expect(log).toContainText('Team Alpha');
    await expect(log).not.toContainText('Team Beta');
    await expect(log.locator('.cb-content-actions')).toHaveCount(0);
    await input.fill('Alpha Entwurf');
    await p.locator('#teams').selectOption('b');
    await expect(log).toContainText('Team Beta');
    await expect(log).not.toContainText('Team Alpha');
    await expect(input).toHaveValue('');
    await input.fill('Beta Entwurf');
    await p.locator('#teams').selectOption('a');
    await expect(log).toContainText('Team Alpha');
    await expect(input).not.toHaveValue('Beta Entwurf');
    expect(await writes(p)).toEqual([]);
  });
  test('Spielerkonto behält Chatentwurf und erhält keine Trainerrechte',async({page:p})=>{
    await open(p,'player');
    await more(p,'Teamchat');
    const input=p.locator('.chat-compose textarea');
    await input.fill('Spieler');
    await p.locator('#cbLanguage').selectOption('tr');
    await expect(p.locator('#panel')).toContainText('Takım sohbeti');
    await expect(input).toHaveValue('Spieler');
    await p.locator('#nav [aria-controls=navdetails]').click();
    await expect(button(p.locator('#navdetails'),'Yoklama')).toBeHidden();
    await expect(button(p.locator('#navdetails'),'Kasa')).toBeHidden();
    await expect(button(p.locator('#navdetails'),'Takım sohbeti')).toBeVisible();
    expect(await writes(p)).toEqual([]);
  });
  test('Spielbilanz bleibt nach Sprachwechsel korrekt',async({page:p})=>{
    await open(p,'coach');
    await p.locator('#cbLanguage').selectOption('en');
    await more(p,'Matchdays');
    await button(p,'Score & kick-off').click();
    await p.locator('#quickDialog [name=goals_for]').fill('3');
    await p.locator('#quickDialog [name=goals_against]').fill('1');
    await button(p.locator('#quickDialog'),'Save').click();
    await expect(p.locator('.fixture-score.Sieg')).toContainText('Win');
    for(const [code,win] of [['tr','Galibiyet'],['de','Sieg'],['en','Win']]){
      await p.locator('#cbLanguage').selectOption(code);
      await expect(p.locator('.fixture-score.Sieg')).toContainText(win);
      await expect(p.locator('.match-totals strong')).toHaveText(['1','0','0']);
    }
    expect(await writes(p)).toEqual([['matches','update']]);
  });
  test('Türkische Zusage bleibt nach Wechsel erhalten, schmaler Bildschirm',async({page:p})=>{
    if(mobile)await p.setViewportSize({width:320,height:680});
    await p.addInitScript(()=>{window.testEvents=[{id:'future',team_id:'a',title:'Spiel',kind:'match',starts_at:'2099-07-02T16:30:00Z'}]});
    await open(p,'player');
    for(const code of ['de','en','tr']){
      await p.locator('#cbLanguage').selectOption(code);
      const bounds=await p.locator('#cbPicker').boundingBox(),heading=await p.locator('h1').boundingBox();
      expect(bounds.y).toBeLessThan(heading.y+heading.height);
      expect(bounds.x).toBeGreaterThan(heading.x+heading.width);
      await checkLanguageTarget(p);
      const layout=await p.evaluate(()=>({
        width:document.documentElement.scrollWidth,
        overflow:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1||el.scrollWidth>el.clientWidth+1&&el.clientWidth>0).map(el=>[el.id||el.className||el.nodeName,el.getBoundingClientRect().right,el.scrollWidth]).slice(0,20)
      }));
      expect(layout.width,code+' '+JSON.stringify(layout.overflow)).toBeLessThanOrEqual(p.viewportSize().width+1);
    }
    await p.locator('#nav [aria-label=Etkinlikler]').click();
    await button(p,'Katılacağım').click();
    await expect(p.locator('.reply-choice .yes')).toHaveAttribute('aria-pressed','true');
    await p.locator('#cbLanguage').selectOption('en');
    await expect(button(p,'Going')).toHaveAttribute('aria-pressed','true');
    await expect(p.locator('#panel h3').filter({hasText:/^Match$/})).toHaveCount(1);
    expect(await writes(p)).toEqual([['event_responses','upsert']]);
  });
  test('Wechsel im Login, Hilfeseite und ohne lokalen Speicher',async({page:p})=>{
    await p.goto(url);
    await p.locator('#cbLanguage').selectOption('tr');
    await button(p,'Giriş yap').click();
    await expect(p.locator('#loginError')).toContainText('E-posta adresini gir');
    await p.goto(url+'rechtliches.html');
    await expect(p.locator('h1')).toHaveText('Gizlilik ve yasal bilgiler');
    await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage blocked')}}));
    await p.goto(url);
    await p.locator('#cbLanguage').selectOption('en');
    await expect(p.locator('#loginTitle')).toHaveText('Sign in');
    await expect(p.locator('.login-check')).toHaveText('Open beta check');
  });
  test('E-Mail-Einladung mit Sprache, Bestätigung, erneutem Versand und Widerruf',async({page:p})=>{
    await p.addInitScript(()=>{
      const rows=[];window.sent=[];
      window.mockMail=body=>{
        if(body.action==='inbox')return {rows:[]};
        if(body.action==='list')return {rows};
        window.sent.push(body);
        if(body.action==='send')rows.push({...body,id:'one',status:'pending',expires:'2030-01-01T12:00:00Z'});
        if(body.action==='revoke')rows[0].status='revoked';
        return {ok:true};
      };
    });
    await open(p);await more(p,'Einladen');
    const email=p.locator('#mailInviteAddress'),fields=p.locator('.mailChoices select');
    await expect(email).toBeVisible();
    await email.fill('Coach@Example.invalid');
    await fields.nth(0).selectOption('coach');await fields.nth(1).selectOption('tr');
    p.once('dialog',d=>d.dismiss());
    await button(p,'Einladung senden').click();
    expect(await p.evaluate(()=>window.sent)).toEqual([]);
    p.on('dialog',d=>d.accept());
    await button(p,'Einladung senden').click();
    const row=p.locator('.mailRecord');
    await expect(row).toContainText('Ausstehend');
    await expect(row).toContainText('coach@example.invalid');
    await expect(row).toContainText('Co-Trainer · TR');
    await expect(email).toHaveValue('');
    expect(await p.evaluate(()=>window.sent[0])).toEqual({action:'send',team:'a',account:'owner',role:'coach',language:'tr',email:'coach@example.invalid'});
    await button(p,'Erneut senden').click();
    await expect.poll(()=>p.evaluate(()=>window.sent.length)).toBe(2);
    await button(p,'Zurückziehen').click();
    await expect(row).toContainText('Zurückgezogen');
    await expect(row.locator('button')).toHaveCount(0);
    expect(await p.evaluate(()=>window.sent.map(x=>x.action))).toEqual(['send','resend','revoke']);
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
  test('Neue und vorhandene Spieler mit der Einladung verknüpfen',async({page:p})=>{
    await p.addInitScript(()=>{
      const rows=[];window.sent=[];
      const players=[{id:'p1',name:'Max Beispiel',position:'Abwehr',number:4}];
      window.mockMail=body=>{
        if(body.action==='inbox')return {rows:[]};
        if(body.action==='list')return {rows,players};
        if(body.action!=='send')throw Error('unexpected');
        window.sent.push(body);
        if(body.profile.id)players.pop();
        rows.push({...body,id:body.email,status:'pending',player:body.profile.id?'Max Beispiel':'Mia Test',expires:'2030-01-01T00:00:00Z'});
        return {ok:true};
      };
    });
    await open(p);await more(p,'Einladen');
    const pick=p.locator('#invitePlayer'),email=p.locator('#mailInviteAddress');
    await expect(pick).toBeEnabled();
    await expect(pick).toContainText('Max Beispiel');
    await email.fill('mia@example.invalid');
    await button(p,'Einladung senden').click();
    expect(await p.evaluate(()=>window.sent)).toEqual([]);
    await p.locator('#inviteFirst').fill('Mia');
    await p.locator('#inviteLast').fill('Test');
    await p.locator('#inviteNumber').fill('0');
    await p.locator('#invitePosition').fill('Sturm');
    p.on('dialog',d=>d.accept());
    await button(p,'Einladung senden').click();
    await expect(p.locator('.mailRecord')).toContainText('Mia Test');
    await expect(p.locator('#inviteFirst')).toHaveValue('');
    await pick.selectOption('p1');
    await expect(p.locator('#inviteFirst')).toBeHidden();
    await email.fill('max@example.invalid');
    await button(p,'Einladung senden').click();
    await expect(p.locator('.mailRecord')).toHaveCount(2);
    await expect(pick).not.toContainText('Max Beispiel');
    expect(await p.evaluate(()=>window.sent.map(s=>s.profile))).toEqual([{first:'Mia',last:'Test',position:'Sturm',number:0},{id:'p1'}]);
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
  test('Nur bewusste Annahme einer E-Mail-Einladung wechselt die Mannschaft',async({page:p})=>{
    await p.addInitScript(()=>{
      window.joins=0;window.mockMail=body=>{
        if(body.action==='inbox')return {rows:window.joins?[]:[{team:'SV Beta',role:'player',id:'invite-1'}]};
        if(body.action==='accept'&&body.id==='invite-1'){window.joins++;return {team_id:'b'}}
        return {error:'invalid'};
      };
    });
    await open(p,'player');
    const card=p.locator('#mailInbox');
    await expect(card).toContainText('SV Beta');
    p.once('dialog',d=>d.dismiss());
    await button(card,'Einladung annehmen').click();
    expect(await p.evaluate(()=>window.joins)).toBe(0);
    p.once('dialog',d=>d.accept());
    await button(card,'Einladung annehmen').click();
    await expect(card).toBeHidden();
    await expect(p.locator('#teams')).toHaveValue('b');
    expect(await p.evaluate(()=>window.joins)).toBe(1);
  });
  test('Beta-Regeln, Passwortlink und dreisprachige Hinweise',async({page:p})=>{
    test.setTimeout(30000);
    if(mobile)await p.setViewportSize({width:320,height:660});
    await p.goto(url);
    for(const lang of ['de','en','tr']){
      await p.locator('#cbLanguage').selectOption(lang);
      await expect(p.locator('#login input[type=checkbox]')).toHaveCount(0);
      await expect(p.locator('#login a.beta-info')).toBeVisible();
    }
    await p.locator('#forgotPw').click();
    await expect(p.locator('#passwordRow')).toBeHidden();
    await expect(p.locator('#login a.beta-info')).toBeVisible();
    await p.goto(url+'rechtliches.html');
    await expect(p.locator('html')).toHaveAttribute('lang','tr');
    for(const [lang,title,privacy,notice] of [['de','Datenschutz und Impressum','Datenschutzhinweise','Impressum'],['en','Privacy and legal notice','Privacy notice','Legal notice'],['tr','Gizlilik ve yasal bilgiler','Gizlilik bildirimi','Yasal bilgiler']]){
      await p.locator('#legalLanguage').selectOption(lang);
      await expect(p.locator('h1')).toHaveText(title);
      await expect(p.locator('#privacy h2')).toHaveText(privacy);
      await expect(p.locator('#imprint h2')).toHaveText(notice);
      for(const [email,count] of [['datenschutz@squad2turf.app',3],['support@squad2turf.app',1]]){
        const contacts=p.getByRole('link',{name:email,exact:true});
        await expect(contacts).toHaveCount(count);
        for(const link of await contacts.all()){
          await expect(link).toBeVisible();
          await expect(link).toHaveAttribute('href','mailto:'+email);
        }
      }
      await expect(p.locator('#imprint .contact')).toContainText({
        de:'Support und Datenschutz',en:'Support and privacy',tr:'Destek ve gizlilik'
      }[lang]);
      await expect(p.locator('#imprint')).toContainText({
        de:'[Straße, Hausnummer',en:'[street, number',tr:'[sokak, bina numarası'
      }[lang]);
      await expect(p.locator('#deletion')).toContainText('30');
      await expect(p.locator('#rules')).toContainText({
        de:'Für die geschlossene Beta brauchst du eine Einladung.',
        en:'You need an invitation to join the closed beta.',
        tr:'Kapalı betaya katılmak için davet gerekir.'
      }[lang]);
      await expect(p.locator('#rules')).not.toContainText('18');
      await expect(p.locator('#services')).toContainText('eu-west-1');
      expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
      expect(await p.evaluate(code=>[...document.querySelectorAll('[data-en]')].every(n=>n.textContent.trim()&&(code==='de'||n.textContent===n.dataset[code])),lang)).toBe(true);
    }
    await p.locator('nav a[href="#imprint"]').click();
    await expect(p.locator('#imprint')).toBeInViewport();
    expect(await p.evaluate(()=>localStorage.getItem('squad2turf-language'))).toBe('tr');
  });
  test('Anmeldung ohne Häkchen lädt direkt die Mannschaft',async({page:p})=>{
    await p.goto(url);
    await p.locator('#email').fill('beta@example.invalid');
    await p.locator('#pw').fill('fixture');
    await p.locator('#signin').click();
    await expect(p.locator('#panel')).toContainText('Nächste Termine');
    await expect(p.locator('#betaReview')).toHaveCount(0);
    expect(await writes(p)).toEqual([]);
  });
  test('Bestehende Sitzung öffnet die Mannschaft auch ohne frühere Beta-Bestätigung',async({page:p})=>{
    await p.addInitScript(()=>{window.testRole='player'});
    await p.goto(url);
    await expect(p.locator('#betaReview')).toHaveCount(0);
    await expect(p.locator('#panel')).toContainText('Nächste Termine');
    await p.reload();
    await expect(p.locator('#teamRole')).toHaveText('Spieler');
    await p.evaluate(()=>sessionStorage.setItem('coachbase-beta-rules-v2','other'));
    await p.reload();
    await expect(p.locator('#teamRole')).toHaveText('Spieler');
    await expect(p.locator('#betaReview')).toHaveCount(0);
    expect(await writes(p)).toEqual([]);
  });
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
  async function newCoachPlan(p){
    await open(p,'coach');
    await p.locator('#nav [aria-label=Training]').click();
    await button(p,'+ Plan').click();
    const dlg=p.locator('#quickDialog');
    await expect(dlg.locator('.context')).toHaveText('FC Alpha');
    await dlg.locator('[name=title]').fill('Co-Test');
    await dlg.locator('.plan-step textarea').fill('Passspiel');
    await dlg.locator('.plan-step input').fill('10');
    await expect(dlg.locator('.plan-total')).toHaveText('1 Übung · 10 Min.');
    return dlg;
  }
  test('Co-Trainer | Plan, Übungen, Übernahme in einen einzelnen Termin',async({page:p})=>{
    const dlg=await newCoachPlan(p);
    await button(dlg,'+ Eigene Übung').click();
    await dlg.locator('.plan-step textarea').last().fill('Testlauf');
    await dlg.locator('.plan-step input').last().fill('15');
    await button(dlg,'Übung 2 nach oben').click();
    await expect(dlg.locator('.plan-total')).toHaveText('2 Übungen · 25 Min.');
    await button(dlg,'Speichern').click();
    await expect(p.locator('.plan-meta')).toContainText('25 Min.');
    await button(p,'Training ansetzen').click();
    await expect(dlg.locator('[name=notes]')).toHaveValue('1. 15 Min. · Testlauf\n2. 10 Min. · Passspiel');
    await expect(dlg.locator('[name=kind]')).toBeDisabled();
    await dlg.locator('[name=starts_at]').fill('2099-08-16T17:45');
    await dlg.locator('[name=location]').fill('Testplatz');
    await button(dlg,'Speichern').click();
    await expect(p.locator('.agenda-card.training')).toContainText('Testplatz');
    await expect(p.locator('.agenda-card.training')).toContainText('Co-Test');
    expect(await writes(p)).toEqual([['training_plans','insert'],['events','insert']]);
  });
  test('Co-Trainer | Mannschaftswechsel trennt Plan und Berechtigungen',async({page:p})=>{
    const dlg=await newCoachPlan(p);
    await button(dlg,'Speichern').click();
    await expect(p.locator('.plan-meta')).toHaveText('1 Übung · 10 Min.');
    await p.locator('#teams').selectOption('b');
    await expect(p.locator('#teamRole')).toHaveText('Spieler');
    await expect(p.locator('#panel')).toContainText('Noch keine Trainingspläne');
    await expect(p.locator('#panel')).not.toContainText('Co-Test');
    await expect(button(p,'+ Plan')).toHaveCount(0);
    await p.locator('#teams').selectOption('a');
    await expect(p.locator('#teamRole')).toHaveText('Co-Trainer');
    await expect(button(p,'+ Plan')).toBeVisible();
    await expect(p.locator('#panel')).toContainText('Co-Test');
    expect(await writes(p)).toEqual([['training_plans','insert']]);
  });
  test('Co-Trainer | Rollenentzug vor dem Speichern schützt den offenen Entwurf',async({page:p})=>{
    const dlg=await newCoachPlan(p);
    await p.evaluate(()=>window.changeCoachRole('player'));
    await button(dlg,'Speichern').click();
    await expect(dlg.getByRole('alert')).toContainText('Berechtigung');
    await expect(dlg.locator('[name=title]')).toHaveValue('Co-Test');
    await button(dlg,'Abbrechen').click();
    await more(p,'Meine Rolle');
    await expect(p.locator('#teamRole')).toHaveText('Spieler');
    await p.locator('#nav [aria-label=Training]').click();
    await expect(button(p,'+ Plan')).toHaveCount(0);
    expect(await writes(p)).toEqual([]);
  });
  test('Co-Trainer | Offline-Plan bleibt editierbar, keine stille Übermittlung',async({page:p,context})=>{
    const dlg=await newCoachPlan(p);
    await context.setOffline(true);
    await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(false);
    await button(dlg,'Speichern').click();
    await expect(dlg.getByRole('alert')).toContainText('offline');
    await context.setOffline(false);
    await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(true);
    await expect(dlg.locator('.plan-step textarea')).toHaveValue('Passspiel');
    expect(await writes(p)).toEqual([]);
    await button(dlg,'Speichern').click();
    await expect(dlg).toBeHidden();
    expect(await writes(p)).toEqual([['training_plans','insert']]);
  });
  test('Co-Trainer | Rollenkarte und Verwaltung bleiben getrennt',async({page:p})=>{
    await open(p,'coach');
    await more(p,'Meine Rolle');
    await expect(p.locator('.role-card')).toContainText('Co-Trainer');
    await expect(button(p,'Mitglieder einladen')).toHaveCount(0);
    await p.locator('#nav [aria-controls=navdetails]').click();
    const menu=p.locator('#navdetails');
    for(const name of ['Einladen','Team verwalten','Anwesenheit','Abgleich','Trainingsstatistik','Kasse','Strafenkatalog','Strafen zuordnen'])
      await expect(button(menu,name)).toHaveCount(0);
    for(const name of ['Teamchat','Spieltage','Spielwerte','Aufstellungen','Übungen','Taktiktafel'])
      await expect(button(menu,name)).toBeVisible();
    await button(menu,'Konto & Daten').click();
    await expect(button(p,'Mannschaft endgültig löschen')).toHaveCount(0);
    await button(p,'Mannschaftsdaten prüfen').click();
    await expect(p.locator('#panel')).toContainText('Keine eigenen Mannschaften.');
    await expect(p.locator('#panel')).toContainText('Nur der Mannschaftsinhaber kann diese Mannschaft löschen.');
    await expect(p.locator('#panel')).not.toContainText('Kasseneinträge:');
    await expect(p.locator('#panel')).not.toContainText('Anwesenheiten:');
    expect(await writes(p)).toEqual([]);
  });
  test('Co-Trainer | Kaderprofil ändern und Konto unverändert lassen',async({page:p})=>{
    await open(p,'coach');await p.locator('#nav [aria-label=Kader]').click();
    await p.locator('.player-row').filter({hasText:'Max Test'}).click();
    await button(p.locator('#playerDialog'),'Profil bearbeiten').click();
    const dlg=p.locator('#quickDialog');
    await expect(dlg.locator('[name=account_id]')).toHaveCount(0);
    await dlg.locator('[name=position]').fill('Abwehr');
    await button(dlg,'Speichern').click();
    await expect(p.locator('.player-row').filter({hasText:'Max Test'})).toContainText('Abwehr');
    expect(await p.evaluate(()=>window.fixturePlayerLink())).toBe('player');
    expect(await writes(p)).toEqual([['players','update']]);
    await p.locator('#teams').selectOption('b');
    await expect(p.locator('#teamRole')).toHaveText('Spieler');
    await expect(button(p,'Spieler hinzufügen')).toHaveCount(0);
  });
  test('Start · Spiel planen, Aufstellung speichern, veröffentlichen und Spielwerte bearbeiten',async({page:p})=>{
    await open(p);
    const day=p.locator('.home-day'),dlg=p.locator('#quickDialog');
    await expect(day).toContainText('Kommendes Spiel');
    await button(day,'Spieltag anlegen').click();
    await dlg.locator('[name=opponent]').fill('SV Start');
    await dlg.locator('[name=starts_at]').fill('2038-06-12T14:00');
    await dlg.locator('[name=meeting_place]').fill('Treff am Bus');
    await button(dlg,'Speichern').click();
    await expect(day).toContainText('Treff am Bus');
    await button(day,'Spieltag bearbeiten').click();
    await dlg.locator('[name=meeting_place]').fill('Park Süd');
    await button(dlg,'Speichern').click();
    await expect(day).toContainText('Park Süd');
    await button(day,'Kader & Taktik').click();
    await button(day,'Zusagen übernehmen').click();
    await day.locator('button.field-pin').first().click();
    await dlg.locator('.pick-player').filter({hasText:'Max Test'}).click();
    await day.locator('.md-list input').nth(1).check();
    await day.getByLabel('Taktische Anweisungen').fill('Aufbau links');
    await button(day,'Entwurf speichern').click();
    await expect(day.locator('.board-issue')).toContainText('Entwurf gespeichert');
    await button(day,'Zurück').click();
    await expect(day).toContainText('Entwurf · Nur Trainerteam');
    await expect(day).toContainText('Aufbau links');
    await button(day,'Teamansicht').click();
    await expect(day).not.toContainText('Aufbau links');
    await expect(day).toContainText('Noch keine Aufstellung veröffentlicht.');
    await button(day,'Entwurf ansehen').click();
    await button(day,'Kader & Taktik').click();
    p.once('dialog',d=>d.accept());
    await button(day,'Aufstellung veröffentlichen').click();
    await expect(day).toContainText('Veröffentlicht');
    await expect(day.locator('.field-pin.filled')).toHaveCount(1);
    await expect(day).toContainText('Ersatzbank · 1');
    await expect(day).toContainText('Mia Test');
    await expect(day).toContainText('Aufbau links');
    await button(day,'Spielwerte').click();
    await day.locator('button.stat-line').filter({hasText:'Max Test'}).click();
    await dlg.locator('[name=goals]').fill('1');
    await button(dlg,'Speichern').click();
    await expect(day.locator('.stat-line').filter({hasText:'Max Test'}).locator('span')).toHaveText(['1','0','0']);
    await button(day,'Zurück').click();
    await expect(day).toContainText('Veröffentlicht');
    expect(await writes(p)).toEqual([['s2t_schedule','newgame'],['s2t_schedule','newgame'],['s2t_save_sheet',false,false],['s2t_save_sheet',true,false],['match_player_stats','insert']]);
  });
  test('Start · Spieler sieht nur Veröffentlichung und antwortet im Spiel',async({page:p})=>{
    await p.addInitScript(()=>{window.futureGame=true;window.privateDraft=true;window.linkedMatch='bench'});
    if(mobile)await p.setViewportSize({width:320,height:680});
    await open(p,'player');
    const day=p.locator('.home-day');
    await expect(day).toContainText('Kabine 3');
    await expect(day).toContainText('Druck');
    await expect(day).toContainText('Du bist auf der Ersatzbank.');
    await expect(day).not.toContainText('Nur Trainingsteam');
    await expect(button(day,'Kader & Taktik')).toHaveCount(0);
    await expect(button(day,'Spieltag bearbeiten')).toHaveCount(0);
    expect(await day.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await button(day,'Absage').click();
    await expect(button(day,'Absage')).toHaveAttribute('aria-pressed','true');
    await p.locator('#teams').selectOption('b');
    await expect(p.locator('#panel')).not.toContainText('Kabine 3');
    await expect(p.locator('#panel')).not.toContainText('Druck');
    expect(await writes(p)).toEqual([['event_responses','upsert']]);
  });
  test('Start · Co-Trainer wechselt zwischen Entwurf und Teamansicht ohne Schreiben',async({page:p})=>{
    await p.addInitScript(()=>{window.futureGame=true;window.privateDraft=true;window.linkedMatch='start'});
    await open(p,'coach');
    const day=p.locator('.home-day');
    await expect(day).toContainText('Nur Trainingsteam');
    await expect(day).toContainText('1 Zusage');
    await button(day,'Teamansicht').click();
    await expect(day).toContainText('Druck');
    await expect(day).not.toContainText('Nur Trainingsteam');
    await button(day,'Kader & Taktik').click();
    await expect(day.getByLabel('Taktische Anweisungen')).toHaveValue('Nur Trainingsteam');
    await expect(button(day,'Änderungen veröffentlichen')).toBeVisible();
    expect(await writes(p)).toEqual([]);
  });
  test('Start · Einzelnen Kalendertermin verbinden und Rückmeldungen behalten',async({page:p})=>{
    await p.addInitScript(()=>{window.futureGame='calendar'});
    await open(p);
    const day=p.locator('.home-day');
    await button(day,'Spieltag verbinden').click();
    await button(p.locator('#quickDialog'),'Speichern').click();
    await expect(button(day,'Kader & Taktik')).toBeVisible();
    await expect(day).toContainText('1 Zusage');
    const data=await p.evaluate(()=>window.matchData());
    expect(data.events.length).toBe(2);
    expect(data.s2t_matchdays[0].event_id).toBe('match');
    expect(await writes(p)).toEqual([['s2t_schedule','newgame']]);
  });
  test('Coach links a calendar match, imports a template and keeps the original',async({page:p})=>{
    await p.addInitScript(()=>{window.matchTemplate=true});
    await open(p,'coach');await more(p,'Spieltage');
    await button(p,'Aufstellen').click();
    const dlg=p.locator('#quickDialog');
    await dlg.locator('[name=calendar]').selectOption('match');
    await button(dlg,'Speichern').click();
    await p.getByLabel('Aufstellung laden').selectOption('library');
    await expect(p.locator('button.field-pin.filled')).toHaveCount(1);
    await expect(p.locator('.md-list input').nth(0)).toBeChecked();
    await button(p,'Entwurf speichern').click();
    await expect(p.locator('.board-issue')).toContainText('Entwurf gespeichert');
    const records=await p.evaluate(()=>window.matchData());
    expect(records.events).toHaveLength(2);
    expect(records.lineups).toHaveLength(1);
    expect(records.s2t_sheets[0].published).toBe(false);
    expect(records.event_responses[1].status).toBe('yes');
    expect(await writes(p)).toEqual([['s2t_schedule','m'],['s2t_save_sheet',false,false]]);
  });
  test('Dashboard creates one game and calendar entry, rejects late meeting',async({page:p})=>{
    await open(p);
    await button(p,'Spiel anlegen').click();
    const dlg=p.locator('#quickDialog');
    await dlg.locator('[name=opponent]').fill('SV Blau');
    await dlg.locator('[name=starts_at]').fill('2038-03-01T11:00');
    await dlg.locator('[name=meeting_at]').fill('2038-03-01T15:00');
    await button(dlg,'Speichern').click();
    await expect(dlg.getByRole('alert')).toContainText('Treffzeit');
    expect(await writes(p)).toEqual([]);
    await dlg.locator('[name=meeting_at]').fill('2038-03-01T10:00');
    await button(dlg,'Speichern').click();
    await expect(p.locator('.home-day')).toContainText('SV Blau');
    await button(p.locator('.home-day'),'Spieltag bearbeiten').click();
    await dlg.locator('[name=starts_at]').fill('2038-03-01T12:00');
    await button(dlg,'Speichern').click();
    await expect(dlg).toBeHidden();
    const records=await p.evaluate(()=>window.matchData());
    expect(records.events).toHaveLength(3);expect(records.matches).toHaveLength(2);
    expect(records.events.at(-1).starts_at).toEqual(records.matches.at(-1).starts_at);
  });
  test('Matchday calendar, squad, draft, publication and updates',async({page:p})=>{
    await open(p);await more(p,'Spieltage');await button(p,'+ Spieltag').click();
    const dlg=p.locator('#quickDialog');
    await dlg.locator('[name=opponent]').fill('FC Grün');
    await dlg.locator('[name=starts_at]').fill('2038-01-01T11:00');
    await dlg.locator('[name=meeting_at]').fill('2038-01-01T10:00');
    await dlg.locator('[name=meeting_place]').fill('Parkplatz');
    await button(dlg,'Speichern').click();
    await expect(p.locator('.md-hero')).toContainText('Parkplatz');
    await button(p,'Kader & Taktik').click();
    await button(p,'Zusagen übernehmen').click();
    await p.locator('button.field-pin').first().click();
    await p.locator('.pick-player').filter({hasText:'Max Test'}).click();
    await p.locator('.md-list input').nth(1).check();
    await expect(p.locator('.md-bench')).toContainText('Mia Test');
    await p.getByLabel('Taktische Anweisungen').fill('Flach spielen');
    await button(p,'Entwurf speichern').click();
    await expect(p.locator('.board-issue')).toContainText('Entwurf gespeichert');
    await button(p,'Zurück').click();
    await expect(p.locator('#panel')).toContainText('Noch keine Aufstellung');
    await button(p,'Kader & Taktik').click();
    await expect(p.getByLabel('Taktische Anweisungen')).toHaveValue('Flach spielen');
    await p.locator('.md-notify input').check();p.once('dialog',d=>d.accept());
    await button(p,'Aufstellung veröffentlichen').click();
    await expect(p.locator('.md-group').last()).toContainText('Flach spielen');
    await p.locator('#nav [aria-label=Termine]').click();
    await button(p,'Spieltag ansehen').click();
    await expect(p.locator('.md-hero')).toContainText('FC Grün');
    expect(await writes(p)).toEqual([['s2t_schedule','newgame'],['s2t_save_sheet',false,false],['s2t_save_sheet',true,true]]);
  });
  for(const [choice,status] of [['start','Du stehst in der Startelf.'],['bench','Du bist auf der Ersatzbank.'],['out','Du bist für dieses Spiel nicht nominiert.']]){
    test('Player published matchday '+choice,async({page:p})=>{
      await p.addInitScript(c=>{window.linkedMatch=c},choice);await open(p,'player');
      await more(p,'Spieltage');await button(p,'Spieltag ansehen').click();
      await expect(p.locator('.md-mine')).toHaveText(new RegExp(status));
      await expect(button(p,'Kader & Taktik')).toHaveCount(0);
      await expect(p.locator('.field-pin.filled')).toHaveCount(1);
      expect(await writes(p)).toEqual([]);
    });
  }
  test('Co-Trainer | Ergebnis und Aufstellung speichern und wieder öffnen',async({page:p})=>{
    await open(p,'coach');await more(p,'Spieltage');
    await button(p,'Ergebnis & Anstoß').click();
    const dlg=p.locator('#quickDialog');
    await dlg.locator('[name=goals_for]').fill('2');
    await dlg.locator('[name=goals_against]').fill('1');
    await button(dlg,'Speichern').click();
    await expect(p.locator('.fixture-score')).toContainText('2 : 1');
    await more(p,'Aufstellungen');await button(p,'+ Aufstellung').click();await p.getByLabel('Name der Aufstellung').fill('SV West');
    await p.locator('button.field-pin').first().click();
    await p.locator('.pick-player').filter({hasText:'Max Test'}).click();
    await p.locator('select[aria-label=Formation]').selectOption('4-2-3-1');
    await button(p,'Als neue Aufstellung speichern').click();
    await button(p,'Aufstellung öffnen').click();
    await expect(p.locator('select[aria-label=Formation]')).toHaveValue('4-2-3-1');
    await expect(p.locator('button.field-pin').first()).toContainText('Max Test');
    expect(await writes(p)).toEqual([['matches','update'],['lineups','insert']]);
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
    await open(p);await more(p,'Spieltage');await more(p,'Aufstellungen');await button(p,'+ Aufstellung').click();await p.getByLabel('Name der Aufstellung').fill('SV West');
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
  test('Kassenfilter und Tabellenexport ändern keine Buchungen',async({page:p})=>{
    await open(p);await more(p,'Kasse');
    const tools=p.locator('.cash-tools'), search=tools.getByRole('searchbox');
    await expect(tools).toContainText('1 / 1');
    await search.fill('ohne Treffer');
    await expect(tools).toContainText('0 / 1');
    await expect(button(p,'Testbeitrag – als bezahlt markieren')).toBeHidden();
    await expect(button(p,'Excel (CSV)')).toBeDisabled();
    await search.fill('Testbeitrag');
    await tools.getByRole('checkbox').check();
    const rows=await download(p,'Excel (CSV)','Squad2Turf-Kasse.csv');
    expect(rows).toContain('Testbeitrag');expect(rows).toContain('15,00');
    expect(await writes(p)).toEqual([]);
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
  test('Einstieg ohne Konto, Eingabefehler und Wechsel zu Passwort vergessen',async({page:p})=>{
    await p.goto(url);
    const email=p.locator('#email'),pw=p.locator('#pw');
    await email.press('Enter');
    await expect(p.locator('#loginError')).toContainText('E-Mail-Adresse');
    await expect(email).toBeFocused();
    await email.fill('probe@example.invalid');
    await email.press('Enter');
    await expect(pw).toBeFocused();
    await pw.fill('nur-testtext');
    await p.locator('#showPw').click();
    await expect(pw).toHaveAttribute('type','text');
    await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await expect(pw).toHaveAttribute('type','password');
    await p.locator('#forgotPw').click();
    await expect(pw).toBeHidden();
    await p.locator('#forgotPw').click();
    await expect(email).toHaveValue('probe@example.invalid');
    await expect(pw).toHaveValue('');
    await p.locator('#startGuide summary').click();
    await expect(p.locator('#startGuide ol')).toBeVisible();
    expect(await writes(p)).toEqual([]);
  });
  test('Privates Feedback in allen Sprachen und Rollen mit eigenem Export',async({page:p})=>{
    test.setTimeout(40000);
    for(const [role,lang,title,send,done] of [
      ['owner','de','Feedback geben','Feedback senden','Danke!'],
      ['coach','tr','Geri bildirim ver','Geri bildirim gönder','Teşekkürler!'],
      ['player','en','Give feedback','Send feedback','Thank you!']
    ]){
      await p.addInitScript(role=>{window.testRole=role;window.testLanguage='de';
        window.testReports=[{user_id:'someone',body:'Other private report'}]},role);
      await p.goto(url);
      await expect(p.locator('#teamRole')).toHaveText({owner:'Haupttrainer',coach:'Co-Trainer',player:'Spieler'}[role]);
      await p.locator('#cbLanguage').selectOption(lang);
      if(mobile)await p.setViewportSize({width:320,height:640});
      await more(p,title);
      const d=p.locator('#deviceDialog');
      await expect(d.locator('h2')).toHaveText(title);
      await expect(d.locator('select option')).toHaveCount(3);
      expect(await d.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
      await d.locator('select').selectOption('idea');
      await d.locator('textarea').fill('  Kalender bitte in Wochenansicht  ');
      await button(d,send).click();
      await expect(d).toContainText(done);
      await expect(d.locator('textarea')).toHaveCount(0);
      const rows=await p.evaluate(()=>window.testReports);
      expect(rows).toHaveLength(2);
      expect(rows[1]).toEqual({user_id:role,category:'idea',language:lang,request_id:expect.stringMatching(/^[0-9a-f-]{36}$/),
        app_version:JSON.parse(readFileSync(resolve(root,'version.json'))).version,body:'Kalender bitte in Wochenansicht'});
      expect(await writes(p)).toEqual([['beta_feedback','insert']]);
      await p.keyboard.press('Escape');
      if(role==='owner'){
        await more(p,'Konto & Daten');
        const data=JSON.parse(await download(p,'Meine Daten exportieren','Squad2Turf-meine-Daten.json'));
        expect(data.feedback.map(row=>row.body)).toEqual(['Kalender bitte in Wochenansicht']);
      }
    }
  });
  test('Feedback blockiert sensible Eingaben, kurze Texte, Offline-Versand und Kontowechsel',async({page:p,context})=>{
    await open(p,'player');await more(p,'Feedback geben');
    const d=p.locator('#deviceDialog'),box=d.locator('textarea'),submit=button(d,'Feedback senden');
    await expect(box).toHaveAttribute('maxlength','1500');
    for(const text of ['     a b','test@example.invalid','https://example.invalid','Passwort: test','team_invite=example']){
      await box.fill(text);await submit.click();await expect(d.locator('#reportStatus')).not.toBeEmpty();
    }
    await box.fill('Fiktive Beschreibung');
    await context.setOffline(true);
    await submit.click();await expect(d).toContainText('offline');
    await context.setOffline(false);
    await p.evaluate(()=>window.testSession('other'));
    await submit.click();
    await expect(p.locator('#sessionNotice')).toBeVisible();
    await expect(d.locator('textarea')).toHaveCount(0);
    expect(await writes(p)).toEqual([]);
  });
  test('Feedback nach Antwortverlust bleibt einmalig, Rate-Limit und Fehler sind verständlich',async({page:p})=>{
    await open(p,'coach');await more(p,'Feedback geben');
    const d=p.locator('#deviceDialog'),box=d.locator('textarea'),submit=button(d,'Feedback senden');
    await d.locator('select').selectOption('other');
    await box.fill('Fiktives Feedback');
    await p.evaluate(()=>window.feedbackFailure='limit');
    await submit.click();await expect(d).toContainText('Pro Minute');
    await p.evaluate(()=>window.feedbackFailure='lost');
    await p.evaluate(()=>{const form=document.querySelector('.cb-feedback');form.requestSubmit();form.requestSubmit()});
    await expect(d).toContainText('Übermittlung nicht bestätigt');
    await expect(d).not.toContainText('private diagnostic');
    await expect(box).toHaveValue('Fiktives Feedback');
    await submit.click();await expect(d).toContainText('Danke!');
    expect(await p.evaluate(()=>[window.testReports.length,window.feedbackRequests])).toEqual([1,3]);
  });
  test('Spielerexport enthält nur eigene Antworten und Mitgliedschaften',async({page:p})=>{
    await p.addInitScript(()=>{window.testReports=Array.from({length:251},(_,i)=>({user_id:'player',body:'Text '+i}))});
    await open(p,'player');await more(p,'Konto & Daten');
    await expect(button(p,'Mannschaft endgültig löschen')).toHaveCount(0);
    const file=await download(p,'Meine Daten exportieren','Squad2Turf-meine-Daten.json');
    const data=JSON.parse(file);
    expect(data.account.id).toBe('player');
    expect(data.feedback).toHaveLength(251);
    expect(data.feedback.at(-1).body).toBe('Text 250');
    expect(data.memberships.map(m=>m.user_id)).toEqual(['player','player']);
    expect(data.responses.map(r=>[r.user_id,r.status])).toEqual([['player','no'],['player','yes']]);
    expect(data.owned_teams).toEqual([]);
    expect(file).not.toMatch(/FC Alpha|SV Beta|Mia Test|Testbeitrag|Max Test/);
    expect(await writes(p)).toEqual([]);
  });
  test('Löschvorschauen unterscheiden Konto und Team und verändern nichts',async({page:p})=>{
    await open(p);await more(p,'Konto & Daten');
    const panel=p.locator('#panel');
    await button(p,'Kontolöschung vorbereiten').click();
    await expect(panel).toContainText('Du besitzt 1 Mannschaft');
    await button(p,'Kontolöschvoraussetzungen anzeigen').click();
    await expect(panel).toContainText('Eigene Mannschaften: 1');
    await expect(panel).toContainText('Terminrückmeldungen: 0');
    await button(p,'Mannschaftsdaten prüfen').click();
    for(const text of ['Spieler: 2','Termine: 2','Terminrückmeldungen: 2','Kasseneinträge: 1','Es wurden keine Daten verändert'])
      await expect(panel).toContainText(text);
    expect(await writes(p)).toEqual([]);
  });
  test('Team- und Kontolöschung erfordern exakte Bestätigung, Abbrechen bleibt folgenlos',async({page:p})=>{
    await open(p);await more(p,'Konto & Daten');
    for(const noun of ['Mannschaft','Konto']){
      const action=button(p,noun+' endgültig löschen');
      const form=p.locator('article').filter({has:action});
      await expect(action).toBeDisabled();
      await form.locator('input[type=password]').fill('nur-testtext');
      const fields=form.locator('input:not([type=password])');
      await fields.last().fill(noun.toUpperCase()+' LÖSCHEN');
      if(noun==='Mannschaft'){
        await fields.first().fill('SV Beta');
        await expect(action).toBeDisabled();
        await fields.first().fill('FC Alpha');
      }
      await expect(action).toBeEnabled();
      await dismiss(p,action,'unwiderruflich');
    }
    expect(await writes(p)).toEqual([]);
  });
  test('Übergabe bietet nur den Co-Trainer an und lässt sich abbrechen',async({page:p})=>{
    await open(p);await more(p,'Konto & Daten');
    await button(p,'Übernahmeanfragen verwalten').click();
    const action=button(p,'Übernahmeanfrage erstellen');
    await expect(action).toBeVisible();
    const section=p.locator('#panel article').filter({has:p.getByRole('heading',{name:/Mannschaft übertragen/})});
    await expect(section.locator('option')).toHaveCount(1);
    await expect(section.locator('select')).toHaveValue('coach');
    await section.locator('input[type=password]').fill('nur-testtext');
    await dismiss(p,action,'FC Alpha');
    expect(await writes(p)).toEqual([]);
  });
  test('Kalenderexport erhält Uhrzeit, Umlaute, Ortsangabe und Erinnerung',async({page:p})=>{
    const title='Fußball, Übung; Rückpass '+('⚽'.repeat(32));
    await p.addInitScript(title=>{
      window.testEvents=[{id:'future',kind:'training',team_id:'a',title,location:'Platz 1, Süd',starts_at:'2099-07-02T16:30:00.000Z'}];
    },title);
    await open(p);await more(p,'Kalender-Export');
    await expect(button(p,'Kalenderdatei öffnen / speichern')).toHaveCount(1);
    const raw=await download(p,'Kalenderdatei öffnen / speichern','Squad2Turf-Termin.ics');
    for(const line of raw.split('\r\n'))expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    const lines=raw.replace(/\r\n /g,'').split('\r\n');
    expect(lines).toEqual(expect.arrayContaining(['BEGIN:VCALENDAR','DTSTART:20990702T163000Z',
      'SUMMARY:'+title.replace(',','\\,').replace(';','\\;'),'LOCATION:Platz 1\\, Süd','TRIGGER:-PT60M','END:VCALENDAR']));
    expect(await writes(p)).toEqual([]);
  });
  test('Offline-Anwesenheit fällt auf den bestätigten Wert zurück und sendet später nichts',async({page:p,context})=>{
    await open(p);await more(p,'Anwesenheit');
    await p.locator('.attendance-event').selectOption('training');
    const choice=p.getByLabel('Anwesenheit von Max Test');
    await choice.selectOption('late');
    await expect(p.locator('.attendance-saved')).toContainText('Verspätet');
    await context.setOffline(true);
    await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(false);
    await choice.selectOption('no');
    await expect(p.locator('.attendance-error')).toContainText('Offline');
    await expect(choice).toHaveValue('late');
    await context.setOffline(false);
    await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(true);
    await more(p,'Trainingsstatistik');
    await expect(p.locator('.attendance-stats').filter({hasText:'Max Test'})).toContainText('100 % Teilnahme');
    expect(await writes(p)).toEqual([['attendance','upsert']]);
  });
  for(const next of [null,'player']){
    test('Zweiter Tab, Chatentwurf und '+(next?'Kontowechsel':'Abmeldung'),async({page:p,context})=>{
      await open(p);await more(p,'Teamchat');
      const draft=p.locator('.chat-compose textarea');
      await draft.fill('Entwurf Alpha');
      const second=await context.newPage();
      await open(second);
      await second.bringToFront();await p.bringToFront();
      await expect(draft).toHaveValue('Entwurf Alpha');
      // Only the simulated login changes. The browser dispatches the storage event across tabs.
      await p.evaluate(id=>window.testSession(id),next);
      await second.evaluate(()=>{localStorage.setItem('test-tab','1');localStorage.clear()});
      await expect(p.locator('#sessionTitle')).toHaveText(next?'Konto gewechselt':'Sitzung beendet');
      await expect(p.locator('#panel')).toBeEmpty();
      await expect(p.locator('#teams')).toBeEmpty();
      expect(await writes(p)).toEqual([]);
    });
  }
 });
}

async function dismiss(page,action,part){
  const pending=page.waitForEvent('dialog');
  const click=action.click();
  const dialog=await pending;
  const message=dialog.message();
  await dialog.dismiss();await click;
  expect(message).toContain(part);
}
async function download(page,action,name){
  const pending=page.waitForEvent('download');
  await button(page,action).click();
  const file=await pending;
  expect(file.suggestedFilename()).toBe(name);
  return readFileSync(await file.path(),'utf8');
}
