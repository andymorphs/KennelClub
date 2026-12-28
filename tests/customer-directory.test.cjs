const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8').replace(/\bboot\(\);\s*$/,'');
function setup(){
 const overlay={innerHTML:''};
 const document={addEventListener(){},getElementById:id=>id==='overlay'?overlay:null,querySelector:()=>null};
 const context=vm.createContext({document,Date,setTimeout,clearTimeout});
 vm.runInContext(source,context);
 vm.runInContext("data={dogs:[],customers:[{name:'Primary',email:'a@example.com',dogs:['Biscuit']},{name:'Co-owner',email:'b@example.com',dogs:['Biscuit']},{name:'New contact',email:'c@example.com',dogs:[]}]}",context);
 return {context,overlay};
}
test('directory lists co-owners and contacts without dogs',()=>{
 const {context}=setup(),html=vm.runInContext('customersPage()',context);
 assert.match(html,/Co-owner/);
 assert.match(html,/New contact/);
 assert.match(html,/Add customer/);
});
test('add customer asks for name and email',()=>{
 const {context,overlay}=setup();
 vm.runInContext('addCustomerForm()',context);
 assert.match(overlay.innerHTML,/name="name"/);
 assert.match(overlay.innerHTML,/type="email"/);
});
