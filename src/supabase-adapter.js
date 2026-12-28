import { createClient } from '@supabase/supabase-js';
import { Upload } from 'tus-js-client';



// Publishable keys are intended for browser use. RLS protects all application data.

// Capture callback details before the Auth SDK consumes the URL fragment.
const callbackParams=new URLSearchParams(location.hash.slice(1));
const recoveryRequested=callbackParams.get('type')==='recovery';
const callbackExpired=callbackParams.has('error_code') || callbackParams.has('error');
let settleRecovery;
const recoveryReady=new Promise(resolve=>{settleRecovery=resolve});
const supabase = createClient(

  'https://bvzcyirkxgirridoyblr.supabase.co',

  'sb_publishable_Jbs1il6SVDAsne-Ih3DiZg_t3FshnnZ',

  { auth: { flowType:'implicit', persistSession:true, autoRefreshToken:true, detectSessionInUrl:true } }

);

supabase.auth.onAuthStateChange((event,session)=>{
  if(event==='PASSWORD_RECOVERY' && session?.user?.id){
    sessionStorage.setItem('kc_recovery_user',session.user.id);
    settleRecovery();
  } else if(event==='SIGNED_OUT' || event==='SIGNED_IN'){
    sessionStorage.removeItem('kc_recovery_user');
  }
});
if(!recoveryRequested) settleRecovery();
else setTimeout(settleRecovery,5000);
window.kennelRecovery={requested:recoveryRequested,expired:callbackExpired,ready:recoveryReady};

const mediaBucket='kennelclub-media';
const mediaExtensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm'};
const storageEndpoint='https://bvzcyirkxgirridoyblr.storage.supabase.co/storage/v1/upload/resumable';
const publishableKey='sb_publishable_Jbs1il6SVDAsne-Ih3DiZg_t3FshnnZ';
async function listDogMedia(dog,offset=0){
  const bucket=supabase.storage.from(mediaBucket);
  const files=unwrap(await bucket.list(dog,{limit:40,offset,sortBy:{column:'created_at',order:'desc'}}));
  const paths=files.filter(f=>f.id).map(f=>dog+'/'+f.name);
  if(!paths.length) return {items:[],next:null};
  const signed=unwrap(await bucket.createSignedUrls(paths,3600));
  const items=files.filter(f=>f.id).map((f,i)=>({
    name:f.name,created:f.created_at,url:signed[i]?.signedUrl||'',
    video:/[.](mp4|mov|webm)$/.test(f.name)
  })).filter(f=>f.url);
  return {items,next:files.length===40?offset+40:null};
}
async function uploadDogMedia(dog,file,progress){
  const ext=mediaExtensions[file.type];
  if(!ext) throw new Error('Choose a JPEG, PNG, WebP, MP4, MOV or WebM file.');
  if(!file.size || file.size>52428800) throw new Error('Each file must be 50 MB or smaller.');
  const path=dog+'/'+crypto.randomUUID()+'.'+ext;
  if(file.type.startsWith('video/')){
    const {session}=unwrap(await supabase.auth.getSession());
    if(!session) throw new Error('Sign in again to upload.');
    await new Promise((resolve,reject)=>{
      const upload=new Upload(file,{
        endpoint:storageEndpoint,retryDelays:[0,1000,3000,5000],
        headers:{authorization:'Bearer '+session.access_token,apikey:publishableKey},
        metadata:{bucketName:mediaBucket,objectName:path,contentType:file.type,cacheControl:'3600'},
        chunkSize:6*1024*1024,uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,
        onProgress:(sent,total)=>progress?.(Math.round(sent/total*100)),
        onError:reject,onSuccess:resolve
      });
      upload.start();
    });
  }else{
    unwrap(await supabase.storage.from(mediaBucket).upload(path,file,{contentType:file.type,upsert:false}));
    progress?.(100);
  }
  return {path};
}

function unwrap(result) {

  if (result.error) throw new Error(result.error.message || 'Request failed.');

  return result.data;

}

function dogFromRow(d) {

  return { id:d.id, name:d.name, breed:d.breed, owner:d.owner, ownerEmail:d.owner_email,

    kennelLinked:d.kennel_linked, ownerLinked:!!d.owner_user_id, primaryOwnerId:d.owner_user_id, kennel:d.kennel, start:d.start_date, end:d.end_date, status:d.status, notes:d.notes, photo:d.photo };

}

function dogToRow(d) {

  return { name:d.name.trim(), breed:d.breed.trim(), owner:d.owner.trim(), owner_email:d.ownerEmail.trim().toLowerCase(),

    kennel:d.kennel || '', start_date:d.start, end_date:d.end, status:d.status, notes:d.notes || '', photo:d.photo || '' };

}

async function currentUser() {

  const { session } = unwrap(await supabase.auth.getSession());

  if (!session) return null;

  const { user } = unwrap(await supabase.auth.getUser());

  if (!user) return null;

  const role = unwrap(await supabase.rpc('kc_my_role'));

  return { id:user.id, email:user.email, name:user.user_metadata?.display_name || user.email, customerSignup:user.user_metadata?.customer_signup === true, role };

}

window.kennelApi = async function(path, value) {

  const v=value || {};

  if(path==='/api/notifications'){
    const [rows,count]=await Promise.all([
      supabase.from('kc_notifications').select('id,dog_id,log_id,dog_name,kind,created_at,read_at').order('created_at',{ascending:false}).limit(50),
      supabase.from('kc_notifications').select('id',{count:'exact',head:true}).is('read_at',null)
    ]);
    return {items:unwrap(rows),unread:(unwrap(count),count.count||0)};
  }
  if(path==='/api/notification-read'){
    let q=supabase.from('kc_notifications').update({read_at:new Date().toISOString()}).is('read_at',null);
    if(v.id)q=q.eq('id',v.id);
    unwrap(await q);return {ok:true};
  }
  if(path==='/api/push-key'){
    const {data,error}=await supabase.functions.invoke('kc-care-push',{body:{action:'key'}});
    if(error || !data?.publicKey)throw new Error('Push service is unavailable. Try again later.');
    return {key:data.publicKey};
  }
  if(path==='/api/push-register'){
    unwrap(await supabase.rpc('kc_register_push_device',{p_endpoint:v.endpoint,p_p256dh:v.keys?.p256dh,p_auth:v.keys?.auth}));
    return {ok:true};
  }
  if(path==='/api/push-unregister'){
    unwrap(await supabase.rpc('kc_unregister_push_device',{p_endpoint:v.endpoint}));
    return {ok:true};
  }
  if(path==='/api/add-customer'){
    unwrap(await supabase.rpc('kc_add_customer',{p_name:v.name,p_email:v.email}));
    return {ok:true};
  }
  if(path==='/api/detach-dog'){
    unwrap(await supabase.rpc('kc_detach_dog',{p_dog:v.id}));
    return {ok:true};
  }
  if(path==='/api/owner-record-save'){
    const fields={title:v.title,given_on:v.given||null,due_on:v.due||null,
      veterinarian:v.vet||'',notes:v.notes||''};
    if(v.id){
      const rows=unwrap(await supabase.from('kc_owner_records').update(fields).eq('id',v.id).select('id'));
      if(!rows.length)throw new Error('Record could not be updated.');
      return {id:v.id};
    }
    let path=null;
    const file=v.file;
    if(file?.size){
      const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}[file.type];
      if(!ext || (v.kind==='photo' && ext==='pdf') || file.size>10485760)
        throw new Error('Choose a supported image or PDF up to 10 MB.');
      path=v.dog+'/'+crypto.randomUUID()+'.'+ext;
      unwrap(await supabase.storage.from('kennelclub-owner-records').upload(path,file,{contentType:file.type,upsert:false}));
    }
    try{
      const row=unwrap(await supabase.from('kc_owner_records').insert({
        dog_id:v.dog,kind:v.kind,...fields,attachment_path:path
      }).select('id').single());
      return {id:row.id};
    }catch(err){
      if(path)await supabase.storage.from('kennelclub-owner-records').remove([path]);
      throw err;
    }
  }
  if(path==='/api/owner-record-delete'){
    const rows=unwrap(await supabase.from('kc_owner_records').delete().eq('id',v.id).select('id,attachment_path'));
    if(!rows.length)throw new Error('Record could not be deleted.');
    if(rows[0].attachment_path){
      const removed=await supabase.storage.from('kennelclub-owner-records').remove([rows[0].attachment_path]);
      if(removed.error)return {ok:true,cleanupPending:true};
    }
    return {ok:true};
  }
  if(path==='/api/owner-record-urls'){
    const paths=Array.from(new Set(v.paths||[]));
    const urls={};
    for(let i=0;i<paths.length;i+=100){
      const rows=unwrap(await supabase.storage.from('kennelclub-owner-records').createSignedUrls(paths.slice(i,i+100),3600));
      for(const row of rows)if(row.signedUrl)urls[row.path]=row.signedUrl;
    }
    return {urls};
  }
  if(path==='/api/email-owner-code'){
    const {data:sessionData}=await supabase.auth.getSession();
    if(!sessionData.session) throw new Error('Sign in to send a code.');
    const {data,error}=await supabase.functions.invoke('send-owner-code',{
      body:{id:v.id,email:v.email},
      headers:{Authorization:'Bearer '+sessionData.session.access_token}
    });
    if(error){
      const detail=await error.context?.json().catch(()=>null);
      throw new Error(detail?.error || 'Email delivery could not be confirmed.');
    }
    if(!data?.sent) throw new Error('Email delivery could not be confirmed.');
    return {sent:true};
  }
  if(path==='/api/create-owner-code'){
    const code=unwrap(await supabase.rpc('kc_create_owner_code',{p_dog:v.id,p_email:v.email}));
    return {code};
  }
  if(path==='/api/dog-owners'){
    const owners=unwrap(await supabase.rpc('kc_list_dog_owners',{p_dog:v.id}));
    return {owners};
  }
  if(path==='/api/remove-dog-owner'){
    unwrap(await supabase.rpc('kc_remove_dog_owner',{p_dog:v.id,p_user:v.user}));
    return {ok:true};
  }
  if(path==='/api/claim-dog'){
    const id=unwrap(await supabase.rpc('kc_claim_dog',{p_code:v.code}));
    if(!id)throw new Error('Code invalid, expired, already used, or issued for a different email. Please try again later.');
    return {id};
  }
  if(path==='/api/media-sign'){
    const paths=Array.from(new Set(v.paths||[]));
    if(paths.length>100) throw new Error('Too many attachments.');
    if(!paths.length) return {urls:[]};
    const urls=unwrap(await supabase.storage.from(mediaBucket).createSignedUrls(paths,3600));
    return {urls};
  }
  if(path==='/api/log-edit'){
    const rows=unwrap(await supabase.from('kc_logs').update({type:v.type,note:v.note}).eq('id',v.id).select('id'));
    if(!rows.length) throw new Error('Care update could not be edited.');
    return {id:rows[0].id};
  }
  if(path==='/api/log-media-remove'){
    const rows=unwrap(await supabase.from('kc_log_media').select('object_path').eq('log_id',v.id).eq('object_path',v.path));
    if(!rows.length) throw new Error('Attachment could not be found.');
    unwrap(await supabase.storage.from(mediaBucket).remove([v.path]));
    const removed=unwrap(await supabase.from('kc_log_media').delete().eq('log_id',v.id).eq('object_path',v.path).select('object_path'));
    if(!removed.length) throw new Error('Attachment could not be removed.');
    return {ok:true};
  }
  if(path==='/api/log-delete'){
    const media=unwrap(await supabase.from('kc_log_media').select('object_path').eq('log_id',v.id));
    const paths=media.map(m=>m.object_path);
    for(let i=0;i<paths.length;i+=100)
      unwrap(await supabase.storage.from(mediaBucket).remove(paths.slice(i,i+100)));
    const rows=unwrap(await supabase.from('kc_logs').delete().eq('id',v.id).select('id'));
    if(!rows.length) throw new Error('Care update could not be deleted.');
    return {ok:true};
  }
  if(path==='/api/log-media-attach'){
    unwrap(await supabase.from('kc_log_media').insert({log_id:v.id,object_path:v.path}));
    return {ok:true};
  }
  if(path==='/api/media-list') return await listDogMedia(v.dog,v.offset||0);
  if(path==='/api/media-upload') return await uploadDogMedia(v.dog,v.file,v.progress);
  if (path==='/api/session') return { user:await currentUser() };

  if(path==='/api/recovery-session'){
    await recoveryReady;
    const id=sessionStorage.getItem('kc_recovery_user');
    if(!id) return {active:false};
    const {data:sessionData,error}=await supabase.auth.getSession();
    if(error || sessionData.session?.user?.id!==id){
      sessionStorage.removeItem('kc_recovery_user'); return {active:false};
    }
    const {data:userData,error:userError}=await supabase.auth.getUser();
    if(userError || userData.user?.id!==id){
      sessionStorage.removeItem('kc_recovery_user'); return {active:false};
    }
    return {active:true};
  }
  if(path==='/api/reset-request'){
    const url=new URL(location.href); url.hash=''; url.search='';
    unwrap(await supabase.auth.resetPasswordForEmail(v.email,{redirectTo:url.href}));
    return {ok:true};
  }
  if(path==='/api/cancel-recovery'){
    if(sessionStorage.getItem('kc_recovery_user')){
      sessionStorage.removeItem('kc_recovery_user');
      unwrap(await supabase.auth.signOut({scope:'local'}));
    }
    return {ok:true};
  }
  if(path==='/api/reset-password'){
    const active=await window.kennelApi('/api/recovery-session');
    if(!active.active) throw new Error('This reset link is invalid or expired. Request a new one.');
    unwrap(await supabase.auth.updateUser({password:v.password}));
    sessionStorage.removeItem('kc_recovery_user');
    await supabase.auth.signOut({scope:'local'});
    return {ok:true};
  }
  if (path==='/api/login') {

    unwrap(await supabase.auth.signInWithPassword({ email:v.email, password:v.password }));

    return { ok:true };

  }

  if (path==='/api/signup') {

    const url=new URL(location.href); url.hash=''; url.search='';

    const result=unwrap(await supabase.auth.signUp({ email:v.email, password:v.password,

      options:{ emailRedirectTo:url.href, data:{ display_name:v.name, customer_signup:!v.token } } }));

    return { pending:!result.session };

  }

  if (path==='/api/logout') {
    if(typeof navigator!=='undefined' && 'serviceWorker' in navigator){
      try{
        const registration=await navigator.serviceWorker.getRegistration(new URL('./',location.href).href);
        const sub=await registration?.pushManager?.getSubscription();
        if(sub){try{await supabase.rpc('kc_unregister_push_device',{p_endpoint:sub.endpoint})}finally{await sub.unsubscribe()}}
      }catch{}
    }
    if(typeof localStorage!=='undefined')localStorage.removeItem('kc_push_user');
    unwrap(await supabase.auth.signOut());return {ok:true};
  }

  if (path==='/api/accept-invite') { unwrap(await supabase.rpc('kc_accept_invite',{p_token:v.token})); return {ok:true}; }

  if (path==='/api/register-customer') { unwrap(await supabase.rpc('kc_register_customer')); return {ok:true}; }

  if (path==='/api/customer-dog') {

    const id=unwrap(await supabase.rpc('kc_create_customer_dog',{p_name:v.name,p_breed:v.breed,p_notes:v.notes||'',p_photo:v.photo||''}));

    return {id};

  }

  if (path==='/api/share-code') {

    const code=unwrap(await supabase.rpc('kc_create_share_code',{p_dog:v.id})); return {code};

  }

  if (path==='/api/attach-dog') {

    const id=unwrap(await supabase.rpc('kc_attach_dog',{p_code:v.code}));

    if(!id) throw new Error('Code invalid, expired, already used, or too many attempts. Please try again later.');

    return {id};

  }

  if (path==='/api/state') {

    const user=await currentUser();

    if (!user?.role) throw new Error('This account has no kennel access.');

    const [dogs,logs,settings,records,customers]=await Promise.all([

      supabase.from('kc_dogs').select('*').order('name'),

      supabase.from('kc_logs').select('*,kc_log_media(object_path)').order('created_at',{ascending:false}),

      supabase.rpc('kc_kennel_name'),
      supabase.from('kc_owner_records').select('*').order('created_at',{ascending:false}),
      user.role==='staff'?supabase.rpc('kc_list_customers'):Promise.resolve({data:[],error:null})

    ]);

    return { user, dogs:unwrap(dogs).map(dogFromRow),

      logs:unwrap(logs).map(l=>({id:l.id,dog:l.dog_id,type:l.type,note:l.note,at:l.created_at,media:(l.kc_log_media||[]).map(m=>m.object_path)})),

      records:unwrap(records), customers:unwrap(customers), name:unwrap(settings) };

  }

  if (path==='/api/dog') {

    const row=dogToRow(v);

    if (v.id) {

      const rows=unwrap(await supabase.from('kc_dogs').update(row).eq('id',v.id).select('id'));

      if (!rows.length) throw new Error('Dog could not be updated.');

    } else unwrap(await supabase.from('kc_dogs').insert(row));

  } else if (path==='/api/log') {

    const row=unwrap(await supabase.from('kc_logs').insert({dog_id:v.dog,type:v.type,note:v.note}).select('id').single());
    return {id:row.id};

  } else if (path==='/api/status') {

    const d=new Date(), today=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');

    unwrap(await supabase.rpc('kc_change_status',{p_id:v.id,p_today:today}));

  } else if (path==='/api/settings') {

    unwrap(await supabase.rpc('kc_set_kennel_name',{p_name:v.name}));

  } else if (path==='/api/invite') {

    const token=unwrap(await supabase.rpc('kc_create_invite',{p_email:v.email}));

    return {token};

  } else throw new Error('Unknown operation.');

  return {ok:true};

};


