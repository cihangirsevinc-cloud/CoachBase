// Service credentials stay in the Edge runtime. No email addresses or tokens in logs.
const site='https://cihangirsevinc-cloud.github.io/CoachBase/';
const uuid=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
Deno.serve(async (req:Request)=>{
  const origin=req.headers.get('Origin');
  const cors={'Access-Control-Allow-Origin':origin==='https://squad2turf.app'?origin:new URL(site).origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{headers:cors,status});
  if(origin&&origin!==cors['Access-Control-Allow-Origin'])return reply({error:'denied'},403);
  if(req.method==='OPTIONS')return new Response(null,{headers:cors,status:204});
  if(req.method!=='POST')return reply({error:'invalid'},405);
  const authorization=req.headers.get('authorization')||'';
  if(!/^Bearer [^ ]+$/i.test(authorization))return reply({error:'auth'},401);
  const base=Deno.env.get('SUPABASE_URL')!, key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const headers={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'};
  try{
    const body=await req.json().catch(()=>null);
    const action=body?.action;
    if(!['send','resend','revoke','accept','list','inbox'].includes(action)||
      (!['accept','inbox'].includes(action)&&!uuid(body.team))||
      (['resend','revoke','accept'].includes(action)&&!uuid(body.id)))return reply({error:'invalid'});
    if(action==='send'&&(typeof body.email!=='string'||body.email.length>254||
       !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(body.email.trim())||
       !['coach','player'].includes(body.role)||!['de','en','tr'].includes(body.language)))return reply({error:'invalid'});
    // Only the sender chooses roster details. Acceptance and resends use the saved invitation.
    let profile;
    if(action==='send'&&body.role==='player'){
      const p=body.profile;
      if(p?.id!==undefined){
        if(!uuid(p.id))return reply({error:'profileUnavailable'});
        profile={id:p.id};
      }else{
        const name=(v:unknown)=>typeof v==='string'&&v.trim()!==''&&v.length<=60;
        if(!name(p?.first)||!name(p?.last)||
          (p.position!=null&&(typeof p.position!=='string'||p.position.length>48))||
          (p.number!=null&&(!Number.isInteger(p.number)||p.number<0||p.number>99)))return reply({error:'profileMissing'});
        profile={first:p.first.trim(),last:p.last.trim(),position:p.position?.trim()||null,number:p.number??null};
      }
    }
    const auth=await fetch(base+'/auth/v1/user',{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7000)});
    if(!auth.ok)return reply({error:'auth'});
    const actor=(await auth.json()).id;
    // Read session_id only after Auth has verified this exact bearer.
    const part=authorization.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    const sid=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,'='))).session_id;
    if(!uuid(sid)||!uuid(actor)||actor!==body.account)return reply({error:'auth'});
    async function rpc(op:string,payload:object){
      const res=await fetch(base+'/rest/v1/rpc/cb_mail_action',{method:'POST',headers,
        body:JSON.stringify({actor,sid,op,payload}),signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error('db');
      return await res.json();
    }
    const data=await rpc(action,{team:body.team,id:body.id,email:body.email,role:body.role,language:body.language,profile});
    if(data.error||!['send','resend'].includes(action))return reply(data);
    let ok=false, reason='delivery';
    try{
      const lang=data.language;
      const redirect=site+'?cb_team='+lang+'_'+data.role;
      const path=data.known?'otp':'invite';
      const team=String(data.name).replace(/[^\p{L}\p{M}\p{N} ()'-]/gu,' ').trim().slice(0,64);
      const mail=data.known?{email:data.email,create_user:false}:
        {email:data.email,data:{coachbase_language:lang,coachbase_team:team}};
      const res=await fetch(base+'/auth/v1/'+path+'?redirect_to='+encodeURIComponent(redirect),
        {method:'POST',headers,body:JSON.stringify(mail),signal:AbortSignal.timeout(18000)});
      ok=res.ok;
      if(res.status===429)reason='rate';
      await res.body?.cancel();
    }catch{reason='uncertain'}
    const finish=await rpc('finish',{team:body.team,id:data.id,attempt:data.attempt,ok});
    if(finish.error)return reply({error:finish.error});
    return reply(ok?{ok:true}:{error:reason});
  }catch{return reply({error:'uncertain'})}
});
