const launchNotifications=new URL(location.href).searchParams.get('notifications')==='1';
let kcNotices=[],kcUnread=0,kcNoticeUser=null,kcNoticeTimer=null,kcOpenPending=launchNotifications;
const bellIcon='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 20a2 2 0 0 0 4 0"/></svg>';
function mountNotificationBell(){
 const badge=document.querySelector('.topbar .badge');
 if(!badge || document.querySelector('.notification-bell'))return;
 if(kcNoticeUser && kcNoticeUser!==data?.user?.id)kcUnread=0;
 badge.insertAdjacentHTML('beforebegin','<button type="button" class="iconbtn notification-bell" data-notifications aria-label="Notifications'+
  (kcUnread?', '+kcUnread+' unread':'')+'">'+bellIcon+'<span class="notification-count" '+(kcUnread?'':'hidden')+'>'+
  (kcUnread>99?'99+':kcUnread)+'</span></button>');
}
function updateNoticeBadge(){
 const button=document.querySelector('.notification-bell'),count=button?.querySelector('.notification-count');
 if(button && count){
  button.setAttribute('aria-label','Notifications'+(kcUnread?', '+kcUnread+' unread':''));
  count.hidden=!kcUnread;count.textContent=kcUnread>99?'99+':String(kcUnread);
 }
 if(typeof navigator.setAppBadge==='function' && typeof Notification!=='undefined' && Notification.permission==='granted'){
  const result=kcUnread?navigator.setAppBadge(kcUnread):navigator.clearAppBadge?.();
  result?.catch(()=>{});
 }
}
async function refreshNotifications(){
 const user=data?.user?.id;if(!user || role!=='Dog owner')return;
 try{
  const result=await api('/api/notifications',{});
  if(data?.user?.id!==user)return;
  kcNotices=result.items||[];kcUnread=result.unread||0;updateNoticeBadge();
 }catch{}
}
function initNotifications(){
 const user=data?.user?.id;if(!user)return;
 if(kcNoticeUser!==user){
  kcNoticeUser=user;kcNotices=[];kcUnread=0;
  if(kcNoticeTimer)clearInterval(kcNoticeTimer);
  kcNoticeTimer=setInterval(()=>{if(!document.hidden)refreshNotifications()},30000);
  if(pushSupported())pushRegistration().catch(()=>{});
 }
 refreshNotifications().then(()=>{
  if(kcOpenPending && data?.user?.id===user){kcOpenPending=false;openNotifications()}
 });
}
function pushSupported(){
 return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function pushIsIOS(){
 return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
}
function pushInstalled(){
 return navigator.standalone===true || window.matchMedia?.('(display-mode: standalone)').matches;
}
async function pushRegistration(){
 return navigator.serviceWorker.register(new URL('./sw.js',location.href).href,{scope:new URL('./',location.href).pathname});
}
function vapidBytes(key){
 const base64=(key+'='.repeat((4-key.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');
 return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
}
async function pushStatus(){
 if(pushIsIOS() && !pushInstalled())return 'On iPhone or iPad, add KennelClub to your Home Screen and open it there first.';
 if(!pushSupported())return 'Push notifications are unavailable in this browser.';
 if(Notification.permission==='denied')return 'Notifications are blocked. Allow them in your browser or device settings.';
 const reg=await navigator.serviceWorker.getRegistration(new URL('./',location.href).href);
 const sub=await reg?.pushManager?.getSubscription();
 return sub && localStorage.getItem('kc_push_user')===data?.user?.id?'Push is enabled on this device.':'Push is off on this device.';
}
async function enableCarePush(){
 if(pushIsIOS() && !pushInstalled())throw new Error('Add KennelClub to your Home Screen, then open it there to enable push.');
 if(!pushSupported())throw new Error('Push notifications are unavailable in this browser.');
 const permission=await Notification.requestPermission();
 if(permission!=='granted')throw new Error('Notification permission was not granted.');
 const reg=await pushRegistration();
 if(!reg.active)await navigator.serviceWorker.ready;
 const {key}=await api('/api/push-key',{});
 const sub=await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({
  userVisibleOnly:true,applicationServerKey:vapidBytes(key)
 });
 await api('/api/push-register',sub.toJSON());
 localStorage.setItem('kc_push_user',data.user.id);
}
async function disableCarePush(){
 const reg=await navigator.serviceWorker.getRegistration(new URL('./',location.href).href);
 const sub=await reg?.pushManager?.getSubscription();
 if(sub){await api('/api/push-unregister',{endpoint:sub.endpoint});await sub.unsubscribe()}
 localStorage.removeItem('kc_push_user');
}
function openNotifications(){
 if(!data?.user || role!=='Dog owner')return;
 modal('Notifications','<p class="muted">Care updates for your linked dogs.</p>'+
  '<div class="notice-list">'+(kcNotices.length?kcNotices.map(n=>
   '<button type="button" class="notice-item '+(n.read_at?'':'unread')+'" data-open-notice="'+esc(n.id)+'">'+
   '<strong>'+esc(n.dog_name)+' · '+esc(n.kind)+'</strong><small>'+esc(new Date(n.created_at).toLocaleString())+
   (n.read_at?'':' · Unread')+'</small></button>').join(''):'<p class="muted">No care notifications yet.</p>')+'</div>'+
  (kcUnread?'<button type="button" class="link" data-notices-read>Mark all as read</button>':'')+
  '<section class="profile-updates"><h3>Push notifications</h3><p class="muted smalltext" id="push-status" role="status">Checking this device…</p>'+
  '<div class="formactions"><button type="button" class="secondary" data-install-trigger>Add to Home Screen</button><button type="button" class="secondary" data-push-enable>Enable push</button>'+
  '<button type="button" class="secondary" data-push-disable>Disable push</button></div></section>');
 pushStatus().then(s=>{const el=document.getElementById('push-status');if(el)el.textContent=s}).catch(()=>{
  const el=document.getElementById('push-status');if(el)el.textContent='Could not check push status.';
 });
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('button');if(!button)return;
 const v=button.dataset;
 if('notifications' in v){await refreshNotifications();openNotifications();return}
 if('noticesRead' in v){
  try{await api('/api/notification-read',{});await refreshNotifications();openNotifications()}catch(err){toast(err.message)}
  return;
 }
 if(v.openNotice){
  const n=kcNotices.find(x=>x.id===v.openNotice);if(!n)return;
  try{
   await api('/api/notification-read',{id:n.id});await refreshNotifications();
   careDogFilter=n.dog_id;page='Kennel updates';menuOpen=false;closeModal();render();window.scrollTo(0,0);
  }catch(err){toast(err.message)}
  return;
 }
 if('pushEnable' in v || 'pushDisable' in v){
  const status=document.getElementById('push-status');button.disabled=true;
  try{
   if('pushEnable' in v)await enableCarePush();else await disableCarePush();
   if(status)status.textContent=await pushStatus();
  }catch(err){if(status)status.textContent=err.message}
  finally{button.disabled=false}
 }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNotifications()});
window.addEventListener('focus',()=>refreshNotifications());
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
 if(e.data?.type==='kc-open-notifications'){
  if(data?.user && role==='Dog owner'){refreshNotifications().then(openNotifications)}
  else kcOpenPending=true;
 }
});
