const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('app.js','utf8').replace(/\bboot\(\);\s*$/,'');
const records=fs.readFileSync('owner-records.js','utf8');
function setup(){
 const overlay={innerHTML:''};
 const document={addEventListener(){},getElementById:id=>id==='overlay'?overlay:null,querySelector:()=>null};
 const context=vm.createContext({document,Date,setTimeout,clearTimeout});
 vm.runInContext(records,context);
 vm.runInContext(app,context);
 vm.runInContext("data={user:{id:'owner'},dogs:[{id:'dog',name:'Biscuit',primaryOwnerId:'owner',kennelLinked:true}],logs:[],records:[]};role='Dog owner'",context);
 return {context,overlay};
}
test('primary owner can move or remove a linked dog and add records',()=>{
 const {context}=setup();
 const html=vm.runInContext("ownerRecordSection(data.dogs[0],false)",context);
 assert.match(html,/data-owner-move/);
 assert.match(html,/data-owner-detach/);
 assert.match(html,/data-owner-add-photo/);
 assert.match(html,/data-owner-add-vaccine/);
});
test('co-owners can add records but cannot move the dog',()=>{
 const {context}=setup();
 const html=vm.runInContext("data.user.id='co-owner';ownerRecordSection(data.dogs[0],false)",context);
 assert.doesNotMatch(html,/data-owner-move|data-owner-detach/);
 assert.match(html,/data-owner-add-vaccine/);
});
test('kennel staff can view shared records without owner controls',()=>{
 const {context}=setup();
 const html=vm.runInContext("ownerRecordSection(data.dogs[0],true)",context);
 assert.match(html,/data-owner-records/);
 assert.doesNotMatch(html,/data-owner-add|data-owner-move|data-owner-detach/);
});
test('photo form offers camera and vaccination form accepts vet documents',()=>{
 const {context,overlay}=setup();
 vm.runInContext("ownerRecordForm('dog','photo')",context);
 assert.match(overlay.innerHTML,/capture="environment"/);
 vm.runInContext("ownerRecordForm('dog','vaccination')",context);
 assert.match(overlay.innerHTML,/Date given/);
 assert.match(overlay.innerHTML,/Next due/);
 assert.match(overlay.innerHTML,/application\/pdf/);
});
