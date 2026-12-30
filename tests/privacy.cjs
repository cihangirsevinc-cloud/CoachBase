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
test('legal page translates all three versions, including the text around contact links',()=>{
  for(const tag of legal.matchAll(/<(p|h[123]|strong|a|span)\b([^>]*)>(.*?)<\/\1>/g)){
    if(tag[2]===' href="./"'&&tag[3]==='← Squad<span>2</span>Turf')continue;
    if(tag[2]===' class="contact"'){
      assert.match(tag[3],/^<span data-en="[^"]+" data-tr="[^"]+">[^<]+<\/span> <a href="mailto:/);
      continue;
    }
    assert.match(tag[2],/data-en="[^"]+" data-tr="[^"]+"/);
  }
  for(const id of ['rules','privacy','imprint','services','deletion','rights']){
    assert(legal.includes('id="'+id+'"')&&legal.includes('href="#'+id+'"'));
  }
});
test('only the Squad2Turf contacts are public and the owner details remain placeholders',()=>{
  let remaining=legal;
  for(const [id,count] of [['privacy',1],['rights',2],['imprint',1]]){
    const email=(id==='imprint'?'support':'datenschutz')+'@squad2turf.app';
    const link='<a href="mailto:'+email+'">'+email+'</a>';
    remaining=remaining.replaceAll(link,'');
    const section=legal.split('<section id="'+id+'">')[1].split('</section>')[0];
    assert.equal(section.split(link).length-1,count);
  }
  assert.doesNotMatch(remaining,/mailto:|tel:|[\w.+-]+@[\w.-]+\.[a-z]+/i);
  assert.doesNotMatch(legal,/\[(Kontakt-E-Mail|Datenschutz-E-Mail|E-Mail-Adresse|contact email|privacy email|email address|iletişim e-postası|gizlilik e-postası|e-posta adresi)\]/i);
  for(const field of ['[vollständiger Name oder Firma','[Straße, Hausnummer','[full name or business name','[street, number','[ad soyad veya şirket','[sokak, bina numarası']){
    assert(legal.includes(field),field);
  }
});
test('login and invitation retain privacy links without a checkbox or birth date',()=>{
  for(const id of ['login','passwordSetup']){
    const section=html.split('<section id="'+id+'"')[1].split('</section>')[0];
    assert.doesNotMatch(section,/type="checkbox"/);
    assert.match(section,/class="beta-info" href="\.\/rechtliches.html" target="_blank" rel="noopener noreferrer"/);
  }
  assert.doesNotMatch(html,/betaReview|coachbase-beta-rules|autocomplete="bday|type="date"[^>]*id=".*(age|birth)/i);
  assert.doesNotMatch(legal,/Beta-Bestätigung|tab remembers beta confirmation|Beta onayı/i);
});
