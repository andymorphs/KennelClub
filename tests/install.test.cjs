const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function setup(userAgent='Mozilla Android',standalone=false){
 const events={},clicks={},classes=new Set(),dialogs=[];
 const classList={toggle:(n,on)=>on?classes.add(n):classes.delete(n),add:n=>classes.add(n)};
 const context={navigator:{userAgent,platform:'',standalone},window:{addEventListener:(n,f)=>events[n]=f},
  document:{documentElement:{classList},addEventListener:(n,f)=>clicks[n]=f},
  modal:(title,html)=>dialogs.push({title,html})};
 vm.runInNewContext(fs.readFileSync('install.js','utf8'),context);
 return {events,clicks,classes,dialogs,context};
}
test('native install prompt is used only after a request and appinstalled hides controls',async()=>{
 const s=setup();let prevented=0,prompted=0;
 s.events.beforeinstallprompt({preventDefault:()=>prevented++,prompt:async()=>prompted++,userChoice:Promise.resolve({outcome:'accepted'})});
 assert.equal(prevented,1);assert.equal(prompted,0);
 await vm.runInNewContext('requestKennelInstall()',s.context);
 assert.equal(prompted,1);
 s.events.appinstalled();assert.ok(s.classes.has('app-installed'));
});
test('iPhone shows Safari instructions and installed apps hide the button',async()=>{
 const s=setup('iPhone');
 await vm.runInNewContext('requestKennelInstall()',s.context);
 assert.match(s.dialogs[0].html,/Safari/);
 assert.match(s.dialogs[0].html,/Add to Home Screen/);
 assert.ok(setup('iPhone',true).classes.has('app-installed'));
});
test('Android without a native prompt gets browser menu instructions',async()=>{
 const s=setup();
 await vm.runInNewContext('requestKennelInstall()',s.context);
 assert.match(s.dialogs[0].html,/browser menu/);
});
