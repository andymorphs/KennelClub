import { createClient } from '@supabase/supabase-js';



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

function unwrap(result) {

  if (result.error) throw new Error(result.error.message || 'Request failed.');

  return result.data;

}

function dogFromRow(d) {

  return { id:d.id, name:d.name, breed:d.breed, owner:d.owner, ownerEmail:d.owner_email,

    kennelLinked:d.kennel_linked, kennel:d.kennel, start:d.start_date, end:d.end_date, status:d.status, notes:d.notes, photo:d.photo };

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

  if (path==='/api/logout') { unwrap(await supabase.auth.signOut()); return { ok:true }; }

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

    const [dogs,logs,settings]=await Promise.all([

      supabase.from('kc_dogs').select('*').order('name'),

      supabase.from('kc_logs').select('*').order('created_at',{ascending:false}),

      supabase.rpc('kc_kennel_name')

    ]);

    return { user, dogs:unwrap(dogs).map(dogFromRow),

      logs:unwrap(logs).map(l=>({id:l.id,dog:l.dog_id,type:l.type,note:l.note,at:l.created_at})),

      name:unwrap(settings) };

  }

  if (path==='/api/dog') {

    const row=dogToRow(v);

    if (v.id) {

      const rows=unwrap(await supabase.from('kc_dogs').update(row).eq('id',v.id).select('id'));

      if (!rows.length) throw new Error('Dog could not be updated.');

    } else unwrap(await supabase.from('kc_dogs').insert(row));

  } else if (path==='/api/log') {

    unwrap(await supabase.from('kc_logs').insert({dog_id:v.dog,type:v.type,note:v.note}));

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


