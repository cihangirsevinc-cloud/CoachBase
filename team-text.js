// Translation changes the presentation only. Original messages, drafts and edits always stay intact.
(()=>{
  'use strict';
  const locale=window.CoachLocale;
  if(!locale)return;
  const codes=['de','en','tr'];
  const phrases=[
    ['Willkommen im Teamchat','Welcome to the team chat','Takım sohbetine hoş geldiniz'],
    ['Willkommen bei Squad2Turf','Welcome to Squad2Turf','Squad2Turf’e hoş geldiniz'],
    ['Wie geht es euch','How are you all','Nasılsınız'],['Hallo Welt','Hello world','Merhaba dünya'],
    ['Guten Tag','Good afternoon','İyi günler'],['Gute Besserung','Get well soon','Geçmiş olsun'],
    ['Hallo','Hello','Merhaba'],['Alle da','Is everyone here','Herkes burada mı'],['Hallo zusammen','Hello everyone','Herkese merhaba'],
    ['Hallo Mannschaft','Hello team','Merhaba takım'],['Hallo Team','Hi team','Selam takım'],
    ['Guten Morgen','Good morning','Günaydın'],['Guten Abend','Good evening','İyi akşamlar'],
    ['Gute Nacht','Good night','İyi geceler'],['Bis morgen','See you tomorrow','Yarın görüşürüz'],
    ['Bis später','See you later','Sonra görüşürüz'],['Vielen Dank','Thank you','Teşekkür ederim'],
    ['Danke','Thanks','Teşekkürler'],['Ja','Yes','Evet'],['Nein','No','Hayır'],
    ['Ich bin dabei','I’m in','Ben varım'],['Ich komme','I am coming','Geliyorum'],
    ['Ich komme später','I will be late','Geç geleceğim'],['Ich kann heute nicht kommen','I can’t come today','Bugün gelemem'],
    ['Das Training fällt heute aus','Training is cancelled today','Bugünkü antrenman iptal edildi'],
    ['Training fällt aus','Training is cancelled','Antrenman iptal edildi'],
    ['Bitte pünktlich sein','Please be on time','Lütfen zamanında gelin'],
    ['Bitte bringt eure Trinkflaschen mit','Please bring your water bottles','Lütfen su şişelerinizi getirin'],
    ['Treffpunkt','Meeting point','Buluşma noktası'],['Umkleidekabine','Changing room','Soyunma odası'],
    ['Aufwärmen','Warm-up','Isınma'],['Passspiel','Passing','Pas çalışması'],
    ['Torabschluss','Finishing','Şut çalışması'],['Lauftraining','Running practice','Koşu antrenmanı'],
    ['Abschlussspiel','Practice match','Antrenman maçı'],['Torschuss','Shooting','Şut'],
    ['Training','Training','Antrenman'],['Spiel','Match','Maç'],['Freundschaftsspiel','Friendly match','Dostluk maçı'],
    ['Mannschaftstraining','Team training','Takım antrenmanı'],['Passspiel und Torabschluss','Passing and finishing','Pas ve şut çalışması'],
    ['Zu spät','Late','Geç kaldı'],['Verspätung','Late arrival','Gecikme'],['Unentschuldigt gefehlt','Unexcused absence','Mazeretsiz devamsızlık']
  ];
  const lower=s=>s.toLowerCase().replace(/i\u0307/g,'i');
  const exact=new Map();
  for(const entry of phrases)for(const phrase of entry)exact.set(lower(phrase),entry);
  function known(text,target){
    const match=text.match(/^(\s*)(.*?)([\s.!?,:;…\p{Extended_Pictographic}\uFE0F]*)$/u);
    if(!match)return;
    const entry=exact.get(lower(match[2]));
    if(entry){
      const value=entry[codes.indexOf(target)];
      return lower(value)===lower(match[2])?text:match[1]+value+match[3];
    }
    const youth=match[2].match(/^(.+?)(\s+U[- ]?\d{1,2})$/i);
    if(youth&&exact.has(lower(youth[1])))return match[1]+exact.get(lower(youth[1]))[codes.indexOf(target)]+youth[2]+match[3];
    const time=match[2].match(/^(?:Training (?:um|at) |Antrenman saati: )(\d{1,2}[:.]\d{2})(?: Uhr)?$/i);
    if(time)return match[1]+['Training um '+time[1]+' Uhr','Training at '+time[1],'Antrenman saati: '+time[1]][codes.indexOf(target)]+match[3];
  }
  // Short football messages need vocabulary beyond generic UI text.
  const hints=[
    'hallo servus moin guten morgen heute übermorgen gestern bitte pünktlich kommt kommen komme später kann krank nicht schon alle euer eure wir unser unsere möchte mitbringen mitbringt vergessen treffen uns müsst findet statt fällt aus wegen wetter regen fußball platz rasen sportplatz mannschaft spieler spiel training trikot trikots schuhe wasser ball flaschen getränke mitbringen uhr kabine danke bis grüße liebe schön herzlich willkommen testnachricht nachricht hallo zusammen warmmachen übung übungen üben laufen minuten machen bescheid gebt meldet dabei',
    'hello hi hey everyone today tomorrow please bring time your are will come coming later late unable cannot sick meet match football shirts shoes water bottle bottles ball field pitch tonight practice cancelled remember team thanks welcome test message see you good morning evening players training starts minutes let know rain weather game team meeting warm up exercises',
    'merhaba selam günaydın arkadaşlar takım takımım yarın bugün akşam lütfen saat gelin geliyorum gelemem gelemeyeceğim geç kaldım saha sahada toplanıyoruz buluşuyoruz su şişelerinizi getirin unutmayın antrenman maç iptal edildi mesajı deneme hoş geldiniz herkese görüşürüz oyuncular futbol forma malzemelerinizi yanınızda önce yağmur teşekkürler'
  ];
  const words=s=>lower(s).match(/\p{L}+/gu)||[];
  let profiles;
  function detect(text){
    if(!profiles)profiles=locale.samples().map((sample,i)=>{
      const counts=new Map();
      for(const word of words(sample+' '+hints[i])){
        counts.set(word,(counts.get(word)||0)+1);
        const framed=' '+word+' ';
        for(let j=0;j<=framed.length-3;j++){
          const gram='#'+framed.slice(j,j+3);
          counts.set(gram,(counts.get(gram)||0)+1);
        }
      }
      return counts;
    });
    const scores=[0,0,0];
    const weigh=(item,weight)=>{
      const freq=profiles.map(p=>p.get(item)||0),total=freq.reduce((a,b)=>a+b,0);
      if(!total)return;
      freq.forEach((count,i)=>scores[i]+=weight*count/total);
    };
    for(const word of words(text)){
      if(/[ışğç]/.test(word))scores[2]+=3;
      if(/[äß]/.test(word))scores[0]+=3;
      weigh(word,4);
      const framed=' '+word+' ';
      for(let j=0;j<=framed.length-3;j++)weigh('#'+framed.slice(j,j+3),1/word.length);
    }
    return codes[scores.indexOf(Math.max(...scores))];
  }
  let worker,serial=0,session=0;
  const pending=new Map(),cache=new Map();
  function reset(){
    ++session;
    worker?.terminate();worker=null;
    for(const job of pending.values()){clearTimeout(job.timer);job.reject(Error('stopped'))}
    pending.clear();cache.clear();
  }
  function request(from,to,texts){
    if(!worker){
      worker=new Worker('./translation-worker.js?v=0.9.43');
      const active=worker;
      worker.onerror=()=>{if(worker===active)reset()};
      worker.onmessage=({data:{id,error,translations}})=>{
        const job=pending.get(id);if(!job)return;
        pending.delete(id);clearTimeout(job.timer);
        if(error||!Array.isArray(translations))job.reject(Error('unavailable'));
        else job.resolve(translations);
      };
    }
    return new Promise((resolve,reject)=>{
      const id=++serial;
      pending.set(id,{resolve,reject,timer:setTimeout(reset,150000)});
      worker.postMessage({id,from,to,texts});
    });
  }
  // Keep links, mentions, line breaks and addresses out of machine translation.
  async function translate(text,from,to){
    const key=JSON.stringify([from,to,text]);
    if(cache.has(key))return cache.get(key);
    const parts=text.split(/(https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+|[@#][\p{L}\d_]+|\r?\n+)/gu);
    const indexes=[];
    parts.forEach((part,i)=>{if(i%2===0&&/\p{L}/u.test(part))indexes.push(i)});
    if(!indexes.length)return text;
    const result=request(from,to,indexes.map(i=>parts[i].trim())).then(lines=>{
      if(lines.length!==indexes.length)throw Error();
      indexes.forEach((i,n)=>{
        const value=lines[n]?.trim();
        if(!value)throw Error();
        const numberKeys=s=>(s.match(/\d+/g)||[]).join('|');
        if(numberKeys(parts[i])!==numberKeys(value))throw Error('numbers changed');
        parts[i]=parts[i].replace(/\S[\s\S]*\S|\S/,()=>value);
      });
      return parts.join('');
    });
    cache.set(key,result);
    if(cache.size>250)cache.delete(cache.keys().next().value);
    try{return await result}catch(e){if(cache.get(key)===result)cache.delete(key);throw e}
  }
  function attach(node,source,{chat=false,prefix='',suffix=''}={}){
    if(typeof source!=='string'||!source)return;
    const target=locale.code,original=prefix+source+suffix;
    const plain=source.replace(/https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+|[@#][\p{L}\d_]+/gu,'');
    const fixed=known(source,target);
    if(!words(plain).length||fixed===source)return;
    const from=detect(plain);
    const current=()=>node.isConnected&&locale.code===target;
    let control;
    function show(value){
      if(value===source)return;
      const translated=prefix+value+suffix;
      node.textContent=translated;
      node.lang=target;
      if(!chat){node.title=source;return}
      control.disabled=false;
      control.textContent=locale.text('Original anzeigen');
      let raw=false;
      control.onclick=()=>{
        raw=!raw;node.textContent=raw?original:translated;node.lang=raw?from:target;
        control.textContent=locale.text(raw?'Übersetzung anzeigen':'Original anzeigen');
      };
    }
    if(fixed==null&&from===target)return;
    if(chat){
      control=document.createElement('button');control.type='button';control.className='chat-translation';
      node.after(control);
    }
    if(fixed!=null){show(fixed);return}
    async function run(){
      if(!current())return;
      const token=session;
      if(control){control.disabled=true;control.textContent=locale.text('Wird übersetzt …')}
      try{
        const translated=await translate(source,from,target);
        if(!current()||token!==session)return;
        if(translated===source)control?.remove();
        else show(translated);
      }catch{
        if(!current()||!control)return;
        control.disabled=false;
        control.textContent=locale.text('Übersetzung erneut versuchen');
        control.onclick=()=>{if(!pending.size)reset();run()};
      }
    }
    queueMicrotask(run);
  }
  window.CoachText={attach,reset,detect,known};
})();
