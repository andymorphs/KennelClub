const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {transformSync}=require('esbuild');

const source=fs.readFileSync('supabase/functions/send-owner-code/index.ts','utf8');
const js=transformSync(source,{loader:'ts',format:'cjs'}).code;
const dog='12345678-1234-1234-1234-123456789abc';
function setup({configured=true,valid=true,allowed=true}={}){
 const calls=[];
 const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'anon',
  KENNELCLUB_RESEND_API_KEY:configured?'test-key':undefined,
  KENNELCLUB_FROM_EMAIL:'KennelClub <codes@example.com>'};
 let handler;
 const fetch=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user'))return Response.json({}, {status:valid?200:401});
  if(url.endsWith('/rpc/kc_create_emailed_owner_code'))
   return Response.json(allowed?'ABCDE-12345-ABCDE-12345':{message:'Dog unavailable'},{status:allowed?200:403});
  if(url==='https://api.resend.com/emails')return Response.json({id:'test'});
  throw Error('Unexpected request');
 };
 vm.runInNewContext(js,{Deno:{serve:fn=>handler=fn,env:{get:key=>env[key]}},Response,fetch});
 const request=()=>handler(new Request('https://example.supabase.co/functions/v1/send-owner-code',{
  method:'POST',headers:{Authorization:'Bearer test',Origin:'https://andymorphs.github.io','Content-Type':'application/json'},
  body:JSON.stringify({id:dog,email:'owner@example.com'})
 }));
 return {handler,request,calls};
}
test('sends only a database-issued code to the specified owner',async()=>{
 const {request,calls}=setup();
 assert.equal((await request()).status,200);
 assert.equal(calls.length,3);
 const message=JSON.parse(calls[2].options.body);
 assert.deepEqual(message.to,['owner@example.com']);
 assert.match(message.text,/ABCDE-12345-ABCDE-12345/);
});
test('missing configuration, invalid users and denied dogs never send email',async()=>{
 for(const [options,status] of [[{configured:false},503],[{valid:false},401],[{allowed:false},403]]){
  const {request,calls}=setup(options);
  assert.equal((await request()).status,status);
  assert.equal(calls.some(c=>c.url==='https://api.resend.com/emails'),false);
 }
});
