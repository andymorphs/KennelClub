const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/supabase-adapter.js'),'utf8').replace(/^import .*;[ \t]*$/gm,'');
function setup(hash=''){
  const storage=new Map(), calls=[];
  let listener, user={id:'test-user'};
  const auth={
    onAuthStateChange(fn){listener=fn;return {data:{subscription:{unsubscribe(){}}}}},
    async getSession(){return {data:{session:user?{user}:null},error:null}},
    async getUser(){return {data:{user},error:null}},
    async resetPasswordForEmail(email,options){calls.push(['request',email,options]);return {data:{},error:null}},
    async updateUser(attrs){calls.push(['update',attrs]);return {data:{user},error:null}},
    async signOut(options){calls.push(['signout',options]);user=null;return {error:null}}
  };
  const location={href:'https://andymorphs.github.io/KennelClub/?example=1'+hash,hash};
  const context={createClient:()=>({auth}),window:{},location,URL,URLSearchParams,
    sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    setTimeout:()=>0};
  vm.runInNewContext(source,context);
  return {api:context.window.kennelApi,emit:(e,s)=>listener(e,s),storage,calls};
}
test('reset request uses the approved site callback without query or fragment',async()=>{
  const t=setup();
  await t.api('/api/reset-request',{email:'owner@example.com'});
  assert.equal(t.calls[0][2].redirectTo,'https://andymorphs.github.io/KennelClub/');
});
test('password changes require a validated recovery event',async()=>{
  const t=setup();
  await assert.rejects(t.api('/api/reset-password',{password:'long-password-123'}),/invalid or expired/);
  assert.equal(t.calls.length,0);
});
test('recovery event permits password update and signs out locally',async()=>{
  const t=setup('#type=recovery');
  t.emit('PASSWORD_RECOVERY',{user:{id:'test-user'}});
  assert.equal((await t.api('/api/recovery-session')).active,true);
  await t.api('/api/reset-password',{password:'long-password-123'});
  assert.equal(t.calls[0][0],'update');
  assert.equal(t.calls[1][0],'signout');
  assert.equal(t.storage.has('kc_recovery_user'),false);
});
test('a recovery marker for a different user is rejected',async()=>{
  const t=setup();
  t.emit('PASSWORD_RECOVERY',{user:{id:'other-user'}});
  assert.equal((await t.api('/api/recovery-session')).active,false);
  assert.equal(t.storage.has('kc_recovery_user'),false);
});

