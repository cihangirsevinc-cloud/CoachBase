const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
const legal=read('rechtliches.html'),html=read('index.html');
test('beta deadline adds 30 calendar days without setting an end date or triggering deletion',()=>{
  const fn=legal.slice(legal.indexOf('function deletionDates'),legal.indexOf('function display(lang)'));
  const dates=vm.runInNewContext(fn+';deletionDates');
  for(const input of ['',null,'2027-02-29','2027-13-03','2027-01-01T00:00Z','test'])assert.equal(dates(input),null);
  for(const [end,limit] of [['2027-03-15','2027-04-14'],['2028-02-01','2028-03-02'],['2026-12-28','2027-01-27']]){
    assert.equal(dates(end)[1].toISOString().slice(0,10),limit);
  }
  assert.doesNotMatch(legal,/\bfetch\(|\.delete\(|localStorage\.setItem|<script[^>]+src=|<iframe|<img/);
});
test('legal page has all 3 versions and no real contact details in the draft',()=>{
  for(const tag of legal.matchAll(/<(p|h[123]|strong|a)\b([^>]*)>(.*?)<\/\1>/g)){
    if(tag[2]===' href="./"'&&tag[3].includes('<span>Base'))continue;
    assert.match(tag[2],/data-en="[^"]+" data-tr="[^"]+"/);
  }
  assert.match(legal,/\[Straße, Hausnummer/);
  assert.match(legal,/\[Kontakt-E-Mail\]/);
  assert.doesNotMatch(legal,/mailto:|tel:|[\w.]+@[\w.]+\.[a-z]+/i);
  for(const id of ['rules','privacy','imprint','services','deletion','rights']){
    assert(legal.includes('id="'+id+'"')&&legal.includes('href="#'+id+'"'));
  }
});
test('age declaration is unticked and does not request a date of birth',()=>{
  for(const id of ['resumeBeta','loginBeta','inviteBeta']){
    const field=html.match(new RegExp('<input id="'+id+'"[^>]*>'))[0];
    assert.match(field,/type="checkbox" required/);
    assert.doesNotMatch(field,/\bchecked\b/);
  }
  assert.equal((html.match(/class="beta-info" href="\.\/rechtliches.html" target="_blank" rel="noopener noreferrer"/g)||[]).length,3);
  assert.doesNotMatch(html,/autocomplete="bday|type="date"[^>]*id=".*(age|birth)/i);
});
