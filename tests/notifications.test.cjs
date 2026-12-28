const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('push displays a private message and opens the notification centre',async()=>{
 const handlers={},shown=[],messages=[];
 const self={registration:{scope:'https://example.com/KennelClub/',showNotification:async(...args)=>shown.push(args)},
  navigator:{},addEventListener:(name,fn)=>handlers[name]=fn,
  clients:{matchAll:async()=>[{url:'https://example.com/KennelClub/',postMessage:m=>messages.push(m),focus:async()=>{}}]}};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL});
 let work;
 handlers.push({data:{json:()=>({body:'Your dog has a new care update.'})},waitUntil:p=>work=p});
 await work;
 assert.equal(shown[0][0],'KennelClub');
 assert.match(shown[0][1].body,/care update/);
 handlers.notificationclick({notification:{close(){}},waitUntil:p=>work=p});
 await work;
 assert.equal(messages[0].type,'kc-open-notifications');
});
test('notification centre shows unread updates and push controls',()=>{
 const handlers={},dialogs=[];
 const document={addEventListener:(n,f)=>handlers[n]=f,querySelector:()=>null,getElementById:()=>null};
 const context={URL,Uint8Array,atob,location:{href:'https://example.com/KennelClub/'},document,
  navigator:{userAgent:'iPhone',platform:'iPhone'},window:{addEventListener(){}},
  esc:s=>String(s),modal:(title,html)=>dialogs.push({title,html})};
 vm.runInNewContext(fs.readFileSync('notifications.js','utf8'),context);
 vm.runInNewContext("let data={user:{id:'owner'}},role='Dog owner';kcNotices=[{id:'n',dog_name:'Biscuit',kind:'Walk',created_at:'2026-12-28T10:00:00Z'}];kcUnread=1;openNotifications()",context);
 assert.match(dialogs[0].html,/Biscuit/);
 assert.match(dialogs[0].html,/Mark all as read/);
 assert.match(dialogs[0].html,/Enable push/);
});
