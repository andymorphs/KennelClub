async function api(path,payload) { return window.kennelApi(path,payload); }

function invitationToken() {

 return new URL(location.href).searchParams.get('invite') || localStorage.getItem('kc_pending_invite');

}

function cleanInvitation() {

 localStorage.removeItem('kc_pending_invite');

 const url=new URL(location.href);url.searchParams.delete('invite');url.searchParams.delete('code');

 history.replaceState(null,'',url.pathname+url.search+url.hash);

}

function authScreen(mode='login',message='') {

 const invite=invitationToken(), signup=mode==='signup';

 document.getElementById('app').innerHTML='<div class="authpage"><div class="authvisual"><div class="brand"><div class="brandmark">'+icon('paw')+'</div><div class="brandname">Kennel<span>Club</span></div></div><div class="authcaption"><div class="eyebrow">KENNEL WORKSPACE</div><h1>Every stay, in one place.</h1><p>Keep care teams and dog owners connected throughout each stay.</p></div></div><div class="authform"><div class="authinner"><div class="eyebrow">KENNELCLUB</div><h1>'+(signup?'Create your account':'Welcome back')+'</h1><p class="subtitle">'+(signup?(invite?'Use the email address your kennel invited.':'Create a private customer account to add your dogs.'):invite?'Sign in to accept your kennel invitation.':'Sign in to your kennel or customer account.')+'</p><form id="auth-form" class="formgrid" data-mode="'+(signup?'signup':'login')+'" style="margin-top:24px">'+

 (signup?'<label>Your name<input name="name" autocomplete="name" required maxlength="80"></label>':'')+

 '<label>Email address<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="'+(signup?'new-password':'current-password')+'" '+(signup?'minlength="12"':'')+' maxlength="128" required></label>'+

 (signup?'<p class="muted smalltext">Use at least 12 characters.</p>':'')+

 '<div id="auth-error" class="autherror" role="alert">'+esc(message)+'</div><button class="primary" type="submit">'+(signup?'Create customer account':'Sign in')+'</button></form>'+

 ('<button class="link" data-auth="'+(signup?'login':'signup')+'" style="margin-top:16px">'+(signup?'Already have an account? Sign in':(invite?'Create an invited account':'Create a customer account'))+' '+icon('arrow')+'</button>'+(invite?'<button class="link" data-cancel-invite style="margin-top:10px">Cancel invitation</button>':''))+(mode==='login'?'<button class="link" data-recovery="request" style="margin-top:12px">Forgot login details?</button>':'')+'</div></div></div>';

}

function recoveryScreen(mode='request',message=''){
 const reset=mode==='password';
 document.getElementById('app').innerHTML='<div class="authpage"><div class="authvisual"><div class="brand"><div class="brandmark">'+icon('paw')+'</div><div class="brandname">Kennel<span>Club</span></div></div><div class="authcaption"><div class="eyebrow">KENNEL WORKSPACE</div><h1>Account recovery.</h1><p>Recover access to your KennelClub account.</p></div></div><div class="authform"><div class="authinner"><div class="eyebrow">KENNELCLUB</div><h1>'+(reset?'Set a new password':'Forgot login details?')+'</h1><p class="subtitle">'+(reset?'Enter and confirm your new password.':'Enter your account email and we will send a password reset link if an account exists.')+'</p><form id="recovery-form" class="formgrid" data-mode="'+mode+'" style="margin-top:24px">'+
 (reset?'<label>New password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><label>Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><p class="muted smalltext">Use at least 12 characters.</p>':'<label>Email address<input name="email" type="email" autocomplete="email" required></label>')+
 '<div id="recovery-message" class="autherror" role="status">'+esc(message)+'</div><button class="primary" type="submit">'+(reset?'Save new password':'Send reset link')+'</button></form>'+
 (!reset?'<p class="muted smalltext" style="margin-top:16px">Forgot your email address? Contact your kennel administrator for help identifying your account.</p>':'')+
 '<button class="link" data-recovery-back style="margin-top:16px">Back to sign in</button></div></div></div>';
}

document.addEventListener('click',e=>{

 const r=e.target.closest('[data-recovery]');if(r)recoveryScreen(r.dataset.recovery);
 if(e.target.closest('[data-recovery-back]')){
  api('/api/cancel-recovery').then(()=>authScreen('login')).catch(err=>{
   const el=document.getElementById('recovery-message');if(el)el.textContent=err.message;
  });
 }
 const b=e.target.closest('[data-auth]');if(b)authScreen(b.dataset.auth);

 if(e.target.closest('[data-cancel-invite]')){cleanInvitation();authScreen('login')}

});

document.addEventListener('submit',async e=>{
 const f=e.target;if(f.id!=='recovery-form')return;
 e.preventDefault();
 const v=Object.fromEntries(new FormData(f)), mode=f.dataset.mode;
 const msg=document.getElementById('recovery-message'), button=f.querySelector('button[type=submit]');
 if(mode==='password' && v.password!==v.confirm){msg.textContent='Passwords do not match.';return}
 button.disabled=true;msg.textContent='';
 try{
  if(mode==='password'){
   await api('/api/reset-password',v);
   authScreen('login','Password updated. Sign in with your new password.');
  }else{
   await api('/api/reset-request',v);
   msg.textContent='If an account exists for that email, a reset link has been sent. Check your inbox and spam folder.';
  }
 }catch(err){msg.textContent=err.message}
 finally{button.disabled=false}
});
document.addEventListener('submit',async e=>{

 const f=e.target;if(f.id!=='auth-form')return;

 e.preventDefault();const v=Object.fromEntries(new FormData(f)), mode=f.dataset.mode;

 const submit=f.querySelector('button[type=submit]');submit.disabled=true;

 try{

  if(mode==='signup'){

   v.token=invitationToken();

   if(v.token) localStorage.setItem('kc_pending_invite',v.token);

   const result=await api('/api/signup',v);

   if(result.pending){authScreen('login','Check your email to confirm your account, then return to KennelClub.');return}

  }else await api('/api/login',v);

  await finishLogin();

 }catch(err){const el=document.getElementById('auth-error');if(el)el.textContent=err.message}

 finally{submit.disabled=false}

});

async function finishLogin() {

 const token=invitationToken();

 if(token){await api('/api/accept-invite',{token});cleanInvitation()}

 let s=await api('/api/session');

 if(s.user && !s.user.role && s.user.customerSignup){await api('/api/register-customer');s=await api('/api/session')}

 if(!s.user?.role){

  authScreen('login','This account has no kennel access. Ask your kennel administrator for an invitation or staff access.');

  return;

 }

 await refresh();

}

async function boot(){

 try{

  const recovery=await api('/api/recovery-session');
  if(recovery.active){recoveryScreen('password');return}
  if(window.kennelRecovery.requested || window.kennelRecovery.expired){
   history.replaceState(null,'',location.pathname);
   recoveryScreen('request','This link is invalid or expired. Request a new one.');return;
  }
  const s=await api('/api/session');

  if(s.user && (s.user.role || s.user.customerSignup || invitationToken())){

   try{await finishLogin()}catch(e){authScreen('login',e.message)}

  }else authScreen(invitationToken()?'signup':'login',s.user?'This account has no kennel access.':'');

 }catch(e){authScreen('login',e.message)}

}

