// Only public, fixed language resources in this integration check. No CoachBase session or data.
const {test,expect}=require('playwright/test');
const {createHash}=require('node:crypto');
test.skip(process.env.CB_BROWSER!=='chrome','Check public resources once');
test('Translation runtime and model availability',async()=>{
  test.setTimeout(90000);
  const base='https://cdn.jsdelivr.net/npm/@browsermt/bergamot-translator@0.4.9/worker/';
  const models='https://media.githubusercontent.com/media/mozilla/firefox-translations-models/e7957fc407441a5e3e35bbcbf9d60d9b35764618/models/tiny/';
  await Promise.all([base+'translator-worker.js',base+'bergamot-translator-worker.js',base+'bergamot-translator-worker.wasm',
    ...['deen','entr','tren','ende'].map(pair=>models+pair+'/vocab.'+pair+'.spm.gz')].map(async url=>{
      const r=await fetch(url,{headers:{Origin:'https://cihangirsevinc-cloud.github.io'}});
      const bytes=Buffer.from(await r.arrayBuffer());
      console.log(url.split('/').at(-1),r.status,r.headers.get('access-control-allow-origin'),bytes.length,createHash('sha256').update(bytes).digest('hex'));
      expect.soft(r.ok).toBeTruthy();
      expect.soft(r.headers.get('access-control-allow-origin')).toBe('*');
    }));
});
