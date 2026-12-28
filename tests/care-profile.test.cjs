const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8').replace(/\bboot\(\);\s*$/,'');
function setup(){
 const overlay={innerHTML:''};
 const document={addEventListener(){},getElementById:id=>id==='overlay'?overlay:null,querySelector:()=>null,querySelectorAll:()=>[]};
 const context=vm.createContext({document,console,Date,setTimeout,clearTimeout});
 vm.runInContext(source,context);
 vm.runInContext("data={user:{id:'user-a'},dogs:[{primaryOwnerId:'user-a',id:'dog-1',name:'Biscuit',breed:'Labrador',owner:'Owner',kennel:'1',start:'2026-12-28',end:'2026-12-31',status:'In care',notes:''}],logs:[{id:'log-1',dog:'dog-1',type:'Walk',note:'Enjoyed a walk',at:'2026-12-28T10:00:00Z',media:['dog-1/photo.jpg']}]};",context);
 return {context,overlay};
}
test('staff profile offers media capture and shows recent care',()=>{
 const {context,overlay}=setup();
 vm.runInContext("dogDetail('dog-1')",context);
 assert.match(overlay.innerHTML,/Add photos or videos/);
 assert.match(overlay.innerHTML,/Enjoyed a walk/);
 assert.match(overlay.innerHTML,/data-care-log/);
 vm.runInContext("logForm('dog-1')",context);
 assert.match(overlay.innerHTML,/type="file" name="media"/);
});
test('customer profile has no upload action',()=>{
 const {context,overlay}=setup();
 vm.runInContext("role='Dog owner';dogDetail('dog-1')",context);
 assert.doesNotMatch(overlay.innerHTML,/data-add-media/);
 assert.match(overlay.innerHTML,/Kennel updates/);
});


test('staff can edit or delete care updates and manage attachments',()=>{
 const {context,overlay}=setup();
 const html=vm.runInContext("activity(data.logs[0])",context);
 assert.match(html,/data-edit-log/);
 assert.match(html,/data-delete-log/);
 vm.runInContext("logForm(null,'log-1')",context);
 assert.match(overlay.innerHTML,/Edit care update/);
 assert.match(overlay.innerHTML,/Enjoyed a walk/);
 assert.match(overlay.innerHTML,/Remove existing attachments/);
 vm.runInContext("deleteCareUpdate('log-1')",context);
 assert.match(overlay.innerHTML,/cannot be undone/);
});
test('customers cannot see edit or delete controls',()=>{
 const {context}=setup();
 const html=vm.runInContext("role='Dog owner';activity(data.logs[0])",context);
 assert.doesNotMatch(html,/data-edit-log|data-delete-log/);
});


test('primary owners can manage co-owners while secondary owners cannot',()=>{
 const {context,overlay}=setup();
 vm.runInContext("role='Dog owner';dogDetail('dog-1')",context);
 assert.match(overlay.innerHTML,/Manage owners/);
 vm.runInContext("data.user.id='user-b';dogDetail('dog-1')",context);
 assert.doesNotMatch(overlay.innerHTML,/Manage owners/);
});

test('owner email draft includes the recipient and code',()=>{
 const {context}=setup();
 const draft=vm.runInContext("ownerEmailDraft('owner@example.com','ABCDE-12345','https://example.test/KennelClub/')",context);
 assert.match(draft,/^mailto:owner@example.com\?/);
 const url=new URL(draft);
 assert.match(url.searchParams.get('body'),/ABCDE-12345/);
 assert.match(url.searchParams.get('body'),/Enter sharing code/);
});
