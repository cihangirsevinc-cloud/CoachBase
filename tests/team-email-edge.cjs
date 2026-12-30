const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const src=stripTypeScriptTypes(readFileSync(require('node:path').join(__dirname,'../supabase/functions/team-email-invites/index.ts'),'utf8'));
const account='00000000-0000-4000-8000-000000000001',team='00000000-0000-4000-8000-000000000002';
const session='test.'+btoa(JSON.stringify({session_id:account}))+'.fixture';
function run({known=false,reject=false,denied=false}={}){
  let serve;const log=[];
  const ctx={AbortSignal,Response,URL,atob,Deno:{serve:fn=>serve=fn,env:{get:k=>k==='SUPABASE_URL'?'https://project.invalid':'server-only-fixture'}},
    async fetch(raw,params){
      const url=new URL(raw),data=JSON.parse(params.body||'{}');
      assert.equal(url.origin,'https://project.invalid');log.push([url.pathname,data,url.searchParams.get('redirect_to')]);
      if(url.pathname==='/auth/v1/user')return Response.json({id:account});
      if(url.pathname==='/rest/v1/rpc/cb_mail_action'){
        if(denied)return Response.json({error:'denied'});
        if(data.op==='finish')return Response.json({ok:true});
        return Response.json({known,name:'FC Test',email:'player@example.invalid',language:'tr',role:'player',id:team,attempt:account});
      }
      return Response.json({}, {status:reject?429:200});
    }};
  vm.runInNewContext(src,ctx);
  return {log,request:async(overrides={})=>{
    const res=await serve(new Request('https://project.invalid',{method:'POST',headers:{authorization:'Bearer '+session},
      body:JSON.stringify({account,team,action:'send',role:'player',language:'tr',email:'player@example.invalid',profile:{first:'Alex',last:'Sample'},...overrides})}));
    return res.json();
  }};
}
test('mail route rejects forged actions, mismatched sessions, invalid roles and denied ownership before sending',async()=>{
 const {log,request}=run({denied:true});
 for(const x of [{role:'owner'},{profile:null},{profile:{id:'no'}},{profile:{first:'Alex',last:'Sample',number:100}},{account:team},{action:'finish'},{language:'no'},{email:'invalid'},{}])assert((await request(x)).error);
 assert(!log.some(([p])=>p.endsWith('invite')||p.endsWith('otp')));
});
test('send and resend only expose the result, use server-owned recipient and never auto-create existing accounts',async()=>{
 for(const known of [false,true])for(const reject of [false,true]){
   const {log,request}=run({known,reject});
   const out=await request({action:'resend',id:team,email:'spoof@example.invalid'});
   assert.deepEqual(out,reject?{error:'rate'}:{ok:true});
   assert.equal(log.length,4);const [path,params,redirect]=log[2];
   assert.equal(path,known?'/auth/v1/otp':'/auth/v1/invite');
   assert.equal(params.email,'player@example.invalid');assert(redirect.endsWith('?cb_team=tr_player'));
   if(known)assert.equal(params.create_user,false);else assert.equal(params.data.coachbase_team,'FC Test');
   assert.equal(log[3][1].payload.ok,!reject);
 }
});

test('only a new player invitation may specify profile fields',async()=>{
  for(const [params,stored] of [
    [{action:'send',profile:{first:' Alex ',last:' Test ',number:0,position:'Sturm'}},{first:'Alex',last:'Test',number:0,position:'Sturm'}],
    [{action:'send',profile:{id:team,first:'ignored',number:70}},{id:team}],
    [{action:'accept',id:team},undefined],[{action:'resend',id:team},undefined],[{role:'coach'},undefined]
  ]){
    const {request,log}=run({denied:true});await request(params);
    assert.deepEqual(log[1][1].payload.profile,stored);
  }
});
