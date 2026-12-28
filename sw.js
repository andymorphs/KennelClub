// Push notifications never include care notes or account details on the lock screen.
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let payload={};try{payload=event.data?.json()||{}}catch{}
  await self.registration.showNotification('KennelClub',{
   body:typeof payload.body==='string'?payload.body:'Your dog has a new care update.',
   icon:new URL('assets/kennel-icon-192.png',self.registration.scope).href,
   badge:new URL('assets/kennel-icon-192.png',self.registration.scope).href,
   tag:'kennelclub-care',data:{openNotifications:true}
  });
  if(typeof self.navigator.setAppBadge==='function')try{await self.navigator.setAppBadge()}catch{}
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const scope=self.registration.scope;
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clients){
   if(client.url.startsWith(scope)){
    client.postMessage({type:'kc-open-notifications'});await client.focus();return;
   }
  }
  await self.clients.openWindow(new URL('?notifications=1',scope).href);
 })());
});
