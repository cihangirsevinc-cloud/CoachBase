// Isolated PostgreSQL on the Linux runner. No database credentials or network connections.
const {test}=require('node:test');
const {readdirSync,existsSync,mkdtempSync,rmSync,readFileSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {execFileSync}=require('node:child_process');
const base='/usr/lib/postgresql';
const major=existsSync(base)&&readdirSync(base).filter(d=>/^\d+$/.test(d)).sort((a,b)=>b-a)[0];
test('PostgreSQL | team roles, live session, feedback isolation, validation, erasure and player account links',t=>{
  if(!major||process.getuid?.()===0){
    if(process.env.GITHUB_ACTIONS==='true')throw Error('PostgreSQL required on test runner');
    return t.skip('Requires a local PostgreSQL installation and unprivileged user');
  }
  const root=mkdtempSync(join(tmpdir(),'cb-pg-'));
  const run=(prog,args,input)=>execFileSync(join(base,major,'bin',prog),args,{
    input,encoding:'utf8',timeout:30000,env:{PATH:'/usr/bin:/bin',LC_ALL:'C',HOME:root}
  });
  const data=join(root,'data');
  let up=false;
  try{
    run('initdb',['-D',data,'-U','fixture','-E','UTF8','--no-locale','-A','trust']);
    run('pg_ctl',['-D',data,'-l',join(root,'pg.log'),'-o',"-k "+root+" -c listen_addresses='' -F",'-w','start']);
    up=true;
    const review=readFileSync(join(__dirname,'rls-comparison.sql'),'utf8').replace('-- REVIEW CANDIDATE',()=>
      readFileSync(join(__dirname,'rls-candidate.sql'),'utf8'));
    run('psql',['-X','-v','ON_ERROR_STOP=1','-h',root,'-U','fixture','-d','postgres','-f','-'],review);
    console.log('RLS comparison passed: 1,040 synthetic before/after checks');
    const sql=readFileSync(join(__dirname,'roles.sql'),'utf8').replace('-- FEEDBACK MIGRATION',()=>
      readFileSync(join(__dirname,'../supabase/migrations/20261228203500_beta_feedback.sql'),'utf8'));
    const playerLinks=readFileSync(join(__dirname,'player-links.sql'),'utf8').replace('-- PLAYER LINK MIGRATION',()=>
      readFileSync(join(__dirname,'../supabase/migrations/20261229065842_coachbase_protect_player_account_links.sql'),'utf8'));
    const chat=readFileSync(join(__dirname,'chat.sql'),'utf8').replace('-- CHAT INDEX MIGRATION',()=>
      readFileSync(join(__dirname,'../supabase/migrations/20261229085627_coachbase_messages_team_created_id.sql'),'utf8'));
    const receipts=readFileSync(join(__dirname,'push-receipts.sql'),'utf8').replace('-- RECEIPT MIGRATION',()=>
      readFileSync(join(__dirname,'../supabase/migrations/20261229094134_coachbase_push_test_receipt.sql'),'utf8'));
    run('psql',['-X','-v','ON_ERROR_STOP=1','-h',root,'-U','fixture','-d','postgres','-f','-'],sql+'\n'+playerLinks+'\n'+chat+'\n'+receipts);
  }finally{
    if(up)run('pg_ctl',['-D',data,'-m','fast','-w','stop']);
    rmSync(root,{recursive:true,force:true});
  }
});
