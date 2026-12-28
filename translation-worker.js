// On-device translation. Only static files whose URLs and digests are fixed here may be downloaded.
// Mozilla Firefox Translations (tiny, CC BY 4.0) and Bergamot (MPL 2.0). See TRANSLATION.md.
const RUNTIME='https://cdn.jsdelivr.net/npm/@browsermt/bergamot-translator@0.4.9/worker/';
const ENGINE={
  'translator-worker.js':'90257af9ee0758983501bdce77ca7ec168cd7360d4689298c20a81b0251d6b62',
  'bergamot-translator-worker.js':'748b2418418a2ffc6e70721aeb10098d8e6fb589ea156b91f4ae8bc3490d8f7a',
  'bergamot-translator-worker.wasm':'95a2b58dd6773bf1b3f345d71f9149928b9f75f4ec9c9064c0b3e42c298671b2'
};
const MODEL_URL='https://huggingface.co/TiberiuCristianLeon/Bergamot/resolve/9b2061272da4df2639fc5a8f360f5192bc1b9af1/tiny/';
const DIGESTS={
  "entr": {
    "vocab.entr.spm.gz": "01e55973e65a34c5efbdce3968857d4e53998b4bef131c5125a19f8e44d8f87c",
    "lex.50.50.entr.s2t.bin.gz": "cf74d4edec0b51affd30a43e6bd2c2274bf4ce7fd54c24fd293db2c5c4bf043d",
    "model.entr.intgemm.alphas.bin.gz": "52d10136b1a4804879989aa9ee146e83ced75aa0ce2d371b4e582473ed6b9020"
  },
  "tren": {
    "model.tren.intgemm.alphas.bin.gz": "0939c2d12325a2f80a92d3c3ddaf718510837d03ee59303aa963b179368ec68a",
    "lex.50.50.tren.s2t.bin.gz": "e06304247fc4dfd55fcab21bfc9656a28f81fcf8efb2ccb0a5796b296bfeac1b",
    "vocab.tren.spm.gz": "dfa22c3d15a6bdfb7765edc9e42c77daff8597a9ebe088fe886094ff0baeaef1"
  },
  "deen": {
    "vocab.deen.spm.gz": "ad7d4180eb98cae576875518721254e9fa9887cf1702e385c63f76445a5024fa",
    "model.deen.intgemm.alphas.bin.gz": "0c2798a6a42885877b00f3379416e40e7c748975b9e4b8a7765bab9cb6d2b6f6",
    "lex.50.50.deen.s2t.bin.gz": "a6225f83acca69994aace7f4b295b31e98c579bb0ce92e41486dec9881c90647"
  },
  "ende": {
    "vocab.ende.spm.gz": "817cd1881b6157ab084048b5d2541b5327b6b1d93652c9805e46c91391b9404f",
    "model.ende.intgemm.alphas.bin.gz": "da21fcd90a6caa40a0b246d233c8e5f5ad7aa9a1aa98eece09682820d35bb2a6",
    "lex.50.50.ende.s2t.bin.gz": "d6606aecd47624e86721ed4762ba47be07aeb0b2dc004fccd121f2eb1f98bddc"
  }
};
const download=self.fetch.bind(self);
const cacheName='coachbase-translation-v1';
async function asset(url,expected){
  const cache=await self.caches?.open(cacheName).catch(()=>null);
  let stored=await cache?.match(url).catch(()=>null);
  const response=stored||await download(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000)});
  if(!response.ok)throw Error('download');
  const bytes=await response.arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==expected){
    await cache?.delete(url).catch(()=>{});
    throw Error('integrity');
  }
  if(!stored)await cache?.put(url,new Response(bytes)).catch(()=>{});
  return bytes;
}
function runScript(bytes){
  const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
  try{importScriptsLocal(url)}finally{URL.revokeObjectURL(url)}
}
const importScriptsLocal=self.importScripts.bind(self);
async function boot(){
  const [wrapper,glue,wasm]=await Promise.all(Object.entries(ENGINE).map(([name,hash])=>asset(RUNTIME+name,hash)));
  // The pinned worker requests its two companion assets by relative URL.
  self.fetch=async url=>{
    if(!String(url).endsWith('/bergamot-translator-worker.wasm'))throw Error('runtime');
    return new Response(wasm,{headers:{'Content-Type':'application/wasm'}});
  };
  self.importScripts=name=>{
    if(name!=='bergamot-translator-worker.js')throw Error('script');
    runScript(glue);
  };
  runScript(wrapper);
  const engine=new BergamotTranslatorWorker();
  await engine.initialize({useNativeIntGemm:false,cacheSize:0});
  return engine;
}
async function load(engine,pair){
  const {from,to}=pair,key=from+to;
  if(engine.hasTranslationModel(pair))return;
  const buffers={vocabs:[]};
  await Promise.all(Object.entries(DIGESTS[key]).map(async([file,hash])=>{
    const compressed=await asset(MODEL_URL+key+'/'+file,hash);
    const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes=await new Response(stream).arrayBuffer();
    if(file.startsWith('vocab'))buffers.vocabs.push(bytes);
    else buffers[file.startsWith('lex')?'shortlist':'model']=bytes;
  }));
  engine.loadTranslationModel(pair,buffers);
}
let ready,queue=Promise.resolve();
async function translate({from,to,texts}){
  if(!['de','tr','en'].includes(from)||!['de','tr','en'].includes(to)||from===to)throw Error('pair');
  const models=from==='en'||to==='en'?[{from,to}]:[{from,to:'en'},{from:'en',to}];
  const engine=await (ready??=boot());
  for(const pair of models)await load(engine,pair);
  const results=engine.translate({models,texts:texts.map(text=>({text,html:false,qualityScores:false}))});
  return results.map(r=>r.target.text);
}
self.addEventListener('message',event=>{
  // Keep the runtime's general RPC listener inaccessible. Only translate plain strings.
  event.stopImmediatePropagation();
  const {id,from,to,texts}=event.data;
  queue=queue.then(async()=>{
    try{self.postMessage({id,translations:await translate({from,to,texts})})}
    catch(error){self.postMessage({id,error:error.message?.slice(0,70)||'translation'})}
  });
});
