// Only served by Playwright on a reserved .invalid origin. All data lives in this tab.
export function createClient() {
  const user=window.testRole ? {id:window.testRole,email:window.testRole+'@example.invalid'} : null;
  const ok=data=>({data:structuredClone(data),error:null});
  const db={
    teams:[{id:'a',name:'FC Alpha',owner_id:'owner'},{id:'b',name:'SV Beta',owner_id:'other'}],
    team_members:[{team_id:'a',user_id:'coach',role:'coach'},{team_id:'a',user_id:'player',role:'player'},
      {team_id:'b',user_id:user?.id,role:'player'}],
    players:[{id:'p',name:'Max Test',position:'Torwart',shirt_number:0,team_id:'a',account_id:'player',archived:false},
      {id:'q',name:'Mia Test',shirt_number:7,team_id:'a',archived:false},
      {id:'r',name:'Bea Beta',shirt_number:9,team_id:'b',archived:false}],
    events:[{team_id:'a',id:'training',kind:'training',title:'Passspiel',starts_at:'2021-01-02T12:00:00.000Z'},
      {team_id:'a',id:'match',kind:'match',title:'Testspiel',starts_at:'2021-01-03T12:00:00.000Z'}],
    event_responses:[{event_id:'training',user_id:'player',status:'no'},{event_id:'match',user_id:'player',status:'yes'}],
    matches:[{team_id:'a',id:'m',opponent:'SV West',starts_at:'2021-01-03T12:00:00.000Z',goals_for:null,goals_against:null}],
    cash_entries:[{id:'fine',team_id:'a',title:'Testbeitrag',paid:false,amount:15,kind:'fine',reversal_of:null}],
    beta_feedback:(window.testReports??=[]),team_transfer_requests:[],push_subscriptions:[],team_invites:[],fine_catalog:[],
    match_player_stats:[],lineups:[],attendance:[],messages:window.testMessages||[],training_plans:[],exercise_library:[]
  };
  db.s2t_matchdays=[];db.s2t_sheets=[];
  if(window.matchTemplate)db.lineups.push({team_id:'a',id:'library',title:'Saison',formation:'4-3-3',positions:{p:{x:25,y:20,name:'Max Test',slot:0}}});
  if(window.linkedMatch){
    db.s2t_matchdays.push({team_id:'a',match_id:'m',event_id:'match',revision:'rev',venue:'home'});
    const plan={formation:'4-4-2',instructions:'Druck',report:'',squad:['p','q'],positions:{p:{name:'Max Test',slot:0,x:20,y:20}}};
    if(window.linkedMatch==='bench')plan.positions={q:{name:'Mia Test',slot:0,x:20,y:20}};
    if(window.linkedMatch==='out')plan.squad=['q'],plan.positions={q:{name:'Mia Test',slot:0,x:20,y:20}};
    db.s2t_sheets.push({team_id:'a',match_id:'m',published:true,saved_at:'2021-01-01T12:00Z',plan});
  }
  if(window.futureGame){
    const start='2038-01-06T09:00:00Z';
    if(window.futureGame!=='calendar')db.matches[0].starts_at=start;
    db.events[1].starts_at=start;
    db.events[1].location='Stadion';
    if(db.s2t_matchdays.length)db.s2t_matchdays[0].meeting_place='Kabine 3';
    if(window.privateDraft)db.s2t_sheets.push({...db.s2t_sheets[0],published:false,saved_at:'2031-01-01T00:00:00Z',
      plan:{...db.s2t_sheets[0].plan,instructions:'Nur Trainingsteam'}});
  }
  window.matchData=()=>structuredClone(db);
  db.events.push(...(window.testEvents||[]));
  window.changeCoachRole=role=>{db.team_members.find(m=>m.team_id==='a'&&m.user_id==='coach').role=role};
  window.fixturePlayerLink=()=>db.players.find(p=>p.id==='p').account_id;
  window.testWrites=[];
  window.mailLanguages=[];
  if(user)user.user_metadata={coachbase_language:window.testLanguage||sessionStorage.getItem('testLang:'+user.id)};
  let active=user;
  window.testSession=id=>{active=id?{id}:null};
  function from(table) {
    const filters=[];
    let countOnly=false,write,low=0,high=Infinity;
    function query() {
      if(!Object.hasOwn(db,table))throw Error('Missing fixture: '+table);
      const all=db[table],found=all.filter(r=>filters.every(fn=>fn(r)));
      if(!write)return found.slice(low,high);
      const {kind,value,options}=write;
      window.testWrites.push([table,kind]);
      if(kind==='update')return found.map(r=>Object.assign(r,value));
      return [value].flat().map(row=>{
        if(kind==='upsert'){
          const prev=all.find(r=>options.onConflict.split(',').every(k=>r[k]===row[k]));
          if(prev)return options.ignoreDuplicates?prev:Object.assign(prev,row);
        }
        const next=table==='beta_feedback'?{...row}:{id:'added-'+all.length,...row};all.push(next);return next;
      });
    }
    return {
      select(fields,opts){countOnly=opts?.head && opts?.count==='exact';return this},order(){return this},abortSignal(){return this},
      eq(k,v){filters.push(r=>r[k]===v);return this},is(k,v){return this.eq(k,v)},
      in(k,v){filters.push(r=>v.includes(r[k]));return this},
      gte(k,v){filters.push(r=>r[k]>=v);return this},lte(k,v){filters.push(r=>r[k]<=v);return this},
      range(l,h){low=l;high=h+1;return this},limit(n){high=n;return this},
      insert(value){write={kind:'insert',value};return this},
      update(value){write={kind:'update',value};return this},
      upsert(value,options){write={kind:'upsert',value,options};return this},
      single(){const rows=query();if(rows.length!==1)throw Error('Expected one row');return ok(rows[0])},
      maybeSingle(){const rows=query();if(rows.length>1)throw Error('Ambiguous result');return ok(rows[0]??null)},
      then(resolve,reject){
        if(table==='beta_feedback'&&write){
          window.feedbackRequests=(window.feedbackRequests||0)+1;
          const {value}=write;
          if(value.user_id!==active?.id)return resolve({error:{code:'42501'}});
          if(window.feedbackFailure==='limit'||db.beta_feedback.some(r=>r.request_id===value.request_id))
            return resolve({error:{code:'23505'}});
          query();
          if(window.feedbackFailure==='lost')return resolve({error:{message:'private diagnostic'}});
          return resolve(ok(null));
        }
        return Promise.resolve().then(()=>countOnly?{...ok(null),count:query().length}:ok(query())).then(resolve,reject)}
    };
  }
  return {from,auth:{
      onAuthStateChange(){},
      async signInWithPassword({email}){
        if(email!=='beta@example.invalid')throw Error('Unknown fixture');
        active={id:'player',email};
        return ok({session:{user:active}});
      },
      async updateUser({data}){
        if(!active||window.rejectLanguage||Object.keys(data).join()!=='coachbase_language')return {error:Error('Not saved')};
        window.mailLanguages.push([active.id,data.coachbase_language]);
        sessionStorage.setItem('testLang:'+active.id,data.coachbase_language);
        active.user_metadata=data;
        return ok({user:active});
      },
      getUser:async()=>ok({user:active}),
      getSession:async()=>ok({session:active?{user:active}:null})
    },
    functions:{async invoke(name,{body}={}){
      if(name==='team-email-invites'){
        if(window.mockMail)return ok(await window.mockMail(body));
        return ok({rows:[]});
      }
      window.testWrites.push(['function',name]);throw Error('Unexpected function call')}},
    async rpc(name,args){
      if(name==='s2t_availability')return ok([{player_id:'p',answer:'yes'},{player_id:'q',answer:'unlinked'}]);
      if(name==='s2t_schedule'){
        const {p_game,p_team,p_event,p_data}=args,g=p_game||'newgame',e=p_event||'newmatch';
        if(!p_game)db.matches.push({team_id:p_team,id:g});
        if(!p_event)db.events.push({team_id:p_team,id:e,kind:'match'});
        Object.assign(db.matches.find(m=>m.id===g),p_data);
        Object.assign(db.events.find(r=>r.id===e),p_data);
        const saved=db.s2t_matchdays.find(d=>d.match_id===g);
        const day={team_id:p_team,match_id:g,event_id:e,revision:'r',meeting_at:p_data.meeting_at,meeting_place:p_data.meeting_place,venue:p_data.venue};
        if(saved)Object.assign(saved,day);else db.s2t_matchdays.push(day);
        window.testWrites.push([name,g]);return ok(g);
      }
      if(name==='s2t_save_sheet'){
        const {p_team,p_game,p_plan,p_publish,p_notify}=args;
        const changedAt=new Date().toISOString();
        for(const published of p_publish?[false,true]:[false]){
          db.s2t_sheets=db.s2t_sheets.filter(r=>r.match_id!==p_game||r.published!==published);
          db.s2t_sheets.push({team_id:p_team,match_id:p_game,published,plan:p_plan,saved_at:changedAt});
        }
        window.testWrites.push([name,p_publish,p_notify]);return ok('rev2');
      }
      if(name!=='coachbase_reverse_cash'||args.target!=='fine'||!args.reason)throw Error('Unexpected procedure');
      const id='00000000-0000-4000-8000-000000000007';
      window.testWrites.push([name,args.reason]);
      db.cash_entries.push({id,team_id:'a',reversal_of:'fine',title:'Gegenbuchung',amount:15,paid:true,kind:'expense'});
      return ok(id);
    }};
}
