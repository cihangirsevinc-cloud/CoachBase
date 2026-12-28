// Public model metadata only. No app sessions.
const {test}=require('playwright/test');
test.skip(process.env.CB_BROWSER!=='chrome','Resource discovery');
test('Locate publicly distributed Firefox language pairs',async()=>{
  test.setTimeout(90000);
  for(const url of [
    'https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models/records',
    'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json',
    'https://media.githubusercontent.com/media/mozilla/firefox-translations-models/main/models/tiny/entr/vocab.entr.spm.gz',
    'https://github.com/mozilla/firefox-translations-models/raw/main/models/tiny/entr/vocab.entr.spm.gz'
  ]){
    try{
      const r=await fetch(url,{headers:{Origin:'https://cihangirsevinc-cloud.github.io'},signal:AbortSignal.timeout(15000)});
      const bytes=Buffer.from(await r.arrayBuffer());
      console.log(url,r.status,r.headers.get('access-control-allow-origin'),bytes.length);
      if(!r.ok||url.endsWith('.gz'))continue;
      const data=JSON.parse(bytes.toString('utf8'));
      console.log('sample',JSON.stringify(data).slice(0,850));
      if(Array.isArray(data.data))for(const row of data.data){
        if(!['deen','ende','tren','entr'].includes(row.fromLang+row.toLang))continue;
        console.log('MODEL',JSON.stringify([row.fromLang+row.toLang,row.version,row.fileType,row.attachment.location,row.attachment.hash,row.attachment.size]));
      }
    }catch(e){console.log(e.message)}
  }
});
