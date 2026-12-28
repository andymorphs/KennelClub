const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/supabase-adapter.js'),'utf8').replace(/^import .*;[ \t]*$/gm,'');
function setup(){
  const calls=[];
  const bucket={
    async list(dog,options){calls.push(['list',dog,options]);return {data:[{id:'a',name:'photo.jpg',created_at:'2026-01-01'}],error:null}},
    async createSignedUrls(paths){calls.push(['sign',paths]);return {data:[{signedUrl:'https://example.test/signed'}],error:null}},
    async upload(p,f,opts){calls.push(['upload',p,opts]);return {data:{},error:null}}
  };
  const auth={onAuthStateChange(){},async getSession(){return {data:{session:{access_token:'test-token'}},error:null}}};
  class Upload{
    constructor(file,options){this.options=options;calls.push(['tus',file,options])}
    start(){this.options.onProgress(10,10);this.options.onSuccess()}
  }
  const context={createClient:()=>({auth,storage:{from:()=>bucket}}),Upload,window:{},
    location:{hash:'',href:'https://andymorphs.github.io/KennelClub/'},URL,URLSearchParams,
    crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'},setTimeout:()=>0,
    sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}}};
  vm.runInNewContext(source,context);
  return {api:context.window.kennelApi,calls};
}
test('gallery signs only files returned for the requested dog',async()=>{
  const t=setup(), result=await t.api('/api/media-list',{dog:'dog-id'});
  assert.equal(t.calls[1][1][0],'dog-id/photo.jpg');
  assert.equal(result.items[0].url,'https://example.test/signed');
  assert.equal(result.items[0].video,false);
});
test('rejects unsupported or oversized files before upload',async()=>{
  const t=setup();
  await assert.rejects(t.api('/api/media-upload',{dog:'dog',file:{type:'text/html',size:1}}),/Choose/);
  await assert.rejects(t.api('/api/media-upload',{dog:'dog',file:{type:'video/mp4',size:52428801}}),/50 MB/);
  assert.equal(t.calls.length,0);
});
test('video uses resumable upload with the user token',async()=>{
  const t=setup();let progress=0;
  await t.api('/api/media-upload',{dog:'dog',file:{type:'video/mp4',size:10},progress:p=>progress=p});
  assert.equal(t.calls[0][0],'tus');
  assert.equal(t.calls[0][2].headers.authorization,'Bearer test-token');
  assert.equal(progress,100);
});

