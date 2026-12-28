// GitHub Ubuntu runners provide Go. Use the same html/template engine as Supabase Auth.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const folder=join(__dirname,'../supabase/templates');
const names=['invite','recovery','confirmation','password_changed_notification'];
for(const name of names)test('Email copy and link boundaries · '+name,()=>{
  const html=readFileSync(join(folder,name+'.html'),'utf8');
  const subject=readFileSync(join(folder,name+'.subject.txt'),'utf8');
  assert(!/[\r\n]/.test(subject));
  assert(html.includes('<title>'+subject.slice(subject.indexOf('{{ if eq'))+'</title>'));
  assert(!/<script|<form|<img/i.test(html));
  for(const copy of [subject,html]){
    assert(copy.includes('.coachbase_language'));
    assert(copy.includes('eq $lang "en"')&&copy.includes('eq $lang "tr"'));
  }
  const links=Array.from(html.matchAll(/href="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(links,name==='password_changed_notification'?[]:[name==='confirmation'?'{{ .ConfirmationURL }}':
    'https://cihangirsevinc-cloud.github.io/CoachBase/?mail='+name+'#token_hash={{ .TokenHash }}']);
});
test('render all subjects and bodies with Go html/template',t=>{
  if(!process.env.CI&&!spawnSync('go',['version'],{encoding:'utf8'}).stdout?.startsWith('go version ')){
    return t.skip('Go unavailable locally. Runs in CI.');
  }
  const result=spawnSync('go',['run',join(__dirname,'render-mail.go')],{cwd:folder,encoding:'utf8',timeout:120000});
  assert.equal(result.status,0,result.stderr||String(result.error));
  assert.equal(result.stdout.trim(),'24 verified');
});
