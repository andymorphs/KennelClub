const paths = {

 paw:'<path d="M8 14c-2 1-4 3-3 5 1 2 4 1 7 0 3 1 6 2 7 0 1-2-1-4-3-5-2-1-2-4-4-4s-2 3-4 4Z"/><ellipse cx="5" cy="9" rx="2" ry="3" transform="rotate(-25 5 9)"/><ellipse cx="10" cy="5" rx="2" ry="3"/><ellipse cx="15" cy="5" rx="2" ry="3"/><ellipse cx="20" cy="9" rx="2" ry="3" transform="rotate(25 20 9)"/>',

 grid:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',

 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',

 log:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/>',

 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',

 settings:'<path d="M12 3l2 2 3-.1 1 2.8 2.5 1.7-.8 2.6.8 2.6-2.5 1.7-1 2.8-3-.1-2 2-2-2-3 .1-1-2.8-2.5-1.7.8-2.6-.8-2.6L6 7.7l1-2.8 3 .1Z"/><circle cx="12" cy="12" r="3"/>',

 plus:'<path d="M12 5v14M5 12h14"/>',

 arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',

 chevron:'<path d="m9 6 6 6-6 6"/>',

 in:'<path d="M14 4h5v16h-5M3 12h12m-5-5 5 5-5 5"/>',

 out:'<path d="M10 4H5v16h5m0-8h11m-5-5 5 5-5 5"/>',

 heart:'<path d="M20 5c-3-3-6-1-8 2-2-3-5-5-8-2-5 5 3 11 8 15 5-4 13-10 8-15Z"/>',

 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',

 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',

 meal:'<path d="M3 13h18l-2 6H5l-2-6Zm4-3 2-4m3 4 2-5m3 5 2-3"/>',

 walk:'<circle cx="14" cy="4" r="2"/><path d="m8 12 3-4 4 1 3 4h3m-9-5-2 7-4 5m5-7 5 3 1 4"/>',

 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',

 close:'<path d="m6 6 12 12M18 6 6 18"/>',

 edit:'<path d="m4 16 12-12 4 4L8 20H4v-4Zm10-10 4 4"/>',

 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'

};

function icon(name){return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.paw)+'</svg>'}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const day=(offset=0)=>{let d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};

const fmt=(s,opts={month:'short',day:'numeric'})=>s?new Date(s+'T12:00:00').toLocaleDateString('en-US',opts):'—';

const timeFmt=t=>new Date(t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});

const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

const pics=['buddy','luna','maple','charlie'];

let data=null, page='Overview', role='Kennel staff', ownerId='', query='', filter='All', menuOpen=false, careDogFilter='';

async function refresh(){

 const result=await api('/api/state',{});

 data=result;

 role=result.user.role==='staff'?'Kennel staff':'Dog owner';

 history.replaceState(null,'',location.pathname+(result.user.role==='staff'?'#/kennel':'#/customer'));

 ownerId=result.dogs[0]?.id||'';

 render();
 if(role==='Dog owner' && typeof initNotifications==='function')initNotifications();

}

function toast(s){let el=document.getElementById('toast');el.textContent=s;el.style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.style.display='none',3000)}

const dogBy=id=>data.dogs.find(d=>d.id===id);

const visibleDogs=()=>data.dogs;

const visibleLogs=()=>data.logs.filter(l=>visibleDogs().some(d=>d.id===l.dog)).sort((a,b)=>b.at.localeCompare(a.at));

const navItems=[['Overview','grid'],['Dogs','paw'],['Stays','calendar'],['Care log','log'],['Customers','users']];

const photo=d=>/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(d.photo||'')?d.photo:pics.includes(d.photo)?'assets/'+d.photo+'.webp':'';

function badge(s){return '<span class="badge '+(s==='Checked out'?'out':'')+'">'+esc(s)+'</span>'}

function btn(label,ic,action,cls='primary'){return '<button class="'+cls+'" data-action="'+action+'">'+icon(ic)+esc(label)+'</button>'}

function render(){

 const staff=role==='Kennel staff';

 const items=staff?navItems:[['Overview','grid'],['My dogs','paw'],['My stays','calendar'],['Kennel updates','log']];

 const title=staff?'Kennel workspace':'Customer portal';

 document.getElementById('app').innerHTML='<div class="shell"><aside class="sidebar '+(menuOpen?'open':'')+'"><div class="brand"><div class="brandmark">'+icon('paw')+'</div><div class="brandname">Kennel<span>Club</span></div><button class="menuclose" data-action="menu">'+icon('close')+'</button></div><div class="navlabel">'+(staff?'KENNEL STAFF':'CUSTOMER PORTAL')+'</div><nav class="nav">'+items.map(([n,i])=>'<button data-page="'+n+'" class="'+(page===n?'active':'')+'">'+icon(i)+n+'</button>').join('')+'</nav><div class="sidebottom">'+(staff?'<button data-page="Settings">'+icon('settings')+'Settings</button>':'')+'<button data-action="logout">'+icon('out')+'Sign out</button><div class="workspace"><div class="avatar">'+esc(data.user.name.slice(0,2).toUpperCase())+'</div><div><strong>'+esc(data.user.name)+'</strong><small>'+title+'</small></div></div></div></aside><main class="main"><header class="topbar"><div class="crumb"><button class="iconbtn mobilemenu" data-action="menu" aria-label="Open menu">'+icon('menu')+'</button><span class="crumbroot">'+title+'</span><span class="chev">'+icon('chevron')+'</span><b>'+esc(page)+'</b></div><span class="badge">'+(staff?'Staff account':'Customer account')+'</span></header><div class="content">'+(page==='Overview'?overview():['Dogs','My dogs'].includes(page)?dogsPage():['Stays','My stays'].includes(page)?staysPage():['Care log','Kennel updates'].includes(page)?logPage():page==='Customers'?customersPage():settingsPage())+'</div></main></div>';

 if(!staff && typeof mountNotificationBell==='function')mountNotificationBell();
 if(typeof mountInstallButton==='function')mountInstallButton();
 hydrateCareMedia();
}

function heading(title,sub,actions='',ey=''){return '<div class="heading"><div>'+(ey?'<div class="eyebrow">'+esc(ey)+'</div>':'')+'<h1>'+esc(title)+'</h1><p class="subtitle">'+esc(sub)+'</p></div>'+actions+'</div>'}

function stat(ic,n,label,note){return '<div class="stat"><div class="stat-top"><div class="stat-icon">'+icon(ic)+'</div><div class="stat-number">'+n+'</div></div><div class="stat-name">'+label+'</div><div class="stat-note">'+note+'</div></div>'}

function dogCard(d){return '<button class="dogcard" data-dog="'+esc(d.id)+'"><div class="photo">'+(d.photo?'<img src="'+photo(d)+'" alt="Portrait of '+esc(d.name)+'">':'<div style="height:100%;display:grid;place-items:center;color:#52745c">'+icon('paw')+'</div>')+badge(d.kennelLinked===false?'Private':d.status)+'</div><div class="doginfo"><div class="dogname">'+esc(d.name)+'</div><div class="breed">'+esc(d.breed)+'</div><div class="cardfoot">'+icon('pin')+' '+(d.kennelLinked===false?'Private profile':d.kennel?'Kennel '+esc(d.kennel):'No kennel assigned')+'</div></div></button>'}

function activity(l){
 const d=dogBy(l.dog), staff=role==='Kennel staff';
 return '<div class="activity"><div class="activity-icon">'+icon(({Meal:'meal',Walk:'walk','Check-in':'in','Check-out':'out','Care note':'heart'})[l.type]||'log')+'</div>'+
 '<div><strong>'+esc(l.type)+' · '+esc(d?.name||'Dog')+'</strong><p>'+esc(l.note)+'</p>'+
 (l.media?.length?'<div class="care-attachments" data-care-log="'+esc(l.id)+'"></div>':'')+
 (staff?'<div class="care-actions"><button class="link" data-edit-log="'+esc(l.id)+'">Edit</button><button class="link danger-link" data-delete-log="'+esc(l.id)+'">Delete</button></div>':'')+
 '</div><span class="time">'+(l.at.slice(0,10)===day()?timeFmt(l.at):fmt(l.at.slice(0,10)))+'</span></div>';
}
async function hydrateCareMedia(){
 const nodes=Array.from(document.querySelectorAll('[data-care-log]'));
 const paths=[...new Set(nodes.flatMap(el=>data.logs.find(l=>l.id===el.dataset.careLog)?.media||[]))];
 if(!paths.length)return;
 const urls=new Map();
 try{
  for(let i=0;i<paths.length;i+=100){
   const result=await api('/api/media-sign',{paths:paths.slice(i,i+100)});
   for(const item of result.urls)if(item.signedUrl)urls.set(item.path,item.signedUrl);
  }
  for(const el of nodes){
   if(!el.isConnected)continue;
   const log=data.logs.find(l=>l.id===el.dataset.careLog);
   el.innerHTML=(log?.media||[]).map(path=>{
    const url=urls.get(path);if(!url)return '';
    return /[.](mp4|mov|webm)$/.test(path)
      ?'<video controls playsinline preload="metadata" src="'+esc(url)+'"></video>'
      :'<img loading="lazy" src="'+esc(url)+'" alt="Care update photo">';
   }).join('');
  }
 }catch{for(const el of nodes)if(el.isConnected)el.textContent='Attachments could not be loaded.'}
}
function overview(){

 const dogs=visibleDogs(),inc=dogs.filter(d=>d.status==='In care'),logs=visibleLogs(),arr=dogs.filter(d=>d.status!=='Checked out'&&d.start===day()),dep=inc.filter(d=>d.end===day());

 const upcoming=dogs.filter(d=>d.kennelLinked!==false&&d.status==='Booked'&&d.start>=day()).sort((a,b)=>a.start.localeCompare(b.start));

 const todayLogs=logs.filter(l=>new Date(l.at).toDateString()===new Date().toDateString());

 return heading(role==='Kennel staff'?'Kennel overview':'My dog dashboard',role==='Kennel staff'?'A live look at your dogs, stays, and daily care.':'Follow your dog’s stay and latest care updates.',role==='Kennel staff'?btn('Add dog','plus','add-dog'):'<div class="formactions">'+btn('Enter sharing code','log','claim-dog','secondary')+btn('Add my dog','plus','add-customer-dog')+'</div>',new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}))+

 (role==='Dog owner'?ownerPicker():'')+

 '<div class="stats">'+stat('paw',inc.length,'Dogs in care','Currently checked in')+stat('in',arr.length,'Arrivals today','Scheduled check-ins')+stat('out',dep.length,'Departures today','Scheduled check-outs')+stat('heart',todayLogs.length,'Care updates','Logged today')+'</div>'+

 '<div class="sectionhead"><h2>Dogs in care</h2><button class="link" data-page="' +(role==='Kennel staff'?'Dogs':'My dogs')+'">View all dogs '+icon('arrow')+'</button></div><div class="doggrid">'+(inc.length?inc.slice(0,4).map(dogCard).join(''):'<div class="empty">No dogs currently checked in.</div>')+'</div>'+

 '<div class="lower"><section class="panel"><div class="sectionhead"><h2>Recent care activity</h2><button class="link smalltext" data-page="' +(role==='Kennel staff'?'Care log':'Kennel updates')+'">View log '+icon('arrow')+'</button></div>'+(logs.slice(0,4).map(activity).join('')||'<p class="muted">No care updates yet.</p>')+'</section><section class="panel"><div class="sectionhead"><h2>Upcoming arrivals</h2></div>'+(upcoming.slice(0,3).map(d=>'<div class="schedule"><div class="datebox"><b>'+fmt(d.start,{day:'numeric'})+'</b><small>'+fmt(d.start,{month:'short'})+'</small></div><div><strong>'+esc(d.name)+'</strong><p>'+esc(d.breed)+' · '+esc(d.owner)+'</p></div></div>').join('')||'<p class="muted">No upcoming arrivals.</p>')+'<button class="link smalltext" data-page="' +(role==='Kennel staff'?'Stays':'My stays')+'">View stays '+icon('arrow')+'</button></section></div>';

}

function ownerPicker(){return ''}

function dogsPage(){return heading('Dogs','Manage profiles and see each dog’s care details.',role==='Kennel staff'?btn('Add dog','plus','add-dog'):'<div class="formactions">'+btn('Enter sharing code','log','claim-dog','secondary')+btn('Add my dog','plus','add-customer-dog')+'</div>')+(role==='Dog owner'?ownerPicker():'')+'<div class="toolbar"><input class="search" id="dog-search" placeholder="Search dogs, breeds or owners" value="'+esc(query)+'"><select class="field" id="dog-filter">'+['All','In care','Booked','Checked out'].map(s=>'<option '+(filter===s?'selected':'')+'>'+s+'</option>').join('')+'</select></div><div id="dog-results" class="doggrid">'+dogResults()+'</div>'}

function dogResults(){let list=visibleDogs().filter(d=>(filter==='All'||d.status===filter)&&[d.name,d.breed,d.owner].join(' ').toLowerCase().includes(query.toLowerCase()));return list.map(dogCard).join('')||'<div class="empty">No matching dogs.</div>'}

function staysPage(){let dogs=visibleDogs().filter(d=>d.kennelLinked!==false).slice().sort((a,b)=>a.start.localeCompare(b.start));return heading('Stays','Track check-ins, check-outs, and scheduled stays.',role==='Kennel staff'?btn('Add dog','plus','add-dog'):'')+(role==='Dog owner'?ownerPicker():'')+'<div class="tablewrap"><table><thead><tr><th>Dog</th><th>Check-in</th><th>Check-out</th><th>Kennel</th><th>Status</th><th></th></tr></thead><tbody>'+dogs.map(d=>'<tr><td><strong>'+esc(d.name)+'</strong></td><td>'+fmt(d.start)+'</td><td>'+fmt(d.end)+'</td><td>'+esc(d.kennel||'—')+'</td><td>'+badge(d.status)+'</td><td><button class="link" data-dog="'+d.id+'">Details '+icon('arrow')+'</button></td></tr>').join('')+'</tbody></table></div>'}

function logPage(){
 const staff=role==='Kennel staff', dog=careDogFilter?dogBy(careDogFilter):null;
 const logs=visibleLogs().filter(l=>!dog||l.dog===dog.id);
 return heading(staff?'Care log':'Kennel updates',dog?'Updates for '+dog.name:'A chronological record of care updates.',staff?btn('Add update','plus','add-log'):'')+
 (dog?'<button class="link" data-action="clear-care-filter">View all updates</button>':'')+
 '<section class="panel">'+(logs.map(activity).join('')||'<p class="muted">No updates yet.</p>')+'</section>';
}

function customersPage(){
 const customers=data.customers||[];
 return heading('Customers','Manage your kennel’s customers and linked dogs.',
  '<div class="formactions">'+btn('Attach with code','log','attach-dog','secondary')+btn('Add customer','plus','add-customer')+'</div>')+
  (customers.length?'<div class="tablewrap"><table><thead><tr><th>Customer</th><th>Email</th><th>Dogs</th><th></th></tr></thead><tbody>'+
   customers.map(c=>'<tr><td><strong>'+esc(c.name)+'</strong></td><td>'+esc(c.email)+'</td><td>'+((c.dogs||[]).map(esc).join(', ')||'—')+
    '</td><td><button class="link" data-invite="'+esc(c.email)+'">Create invitation '+icon('arrow')+'</button></td></tr>').join('')+
   '</tbody></table></div>':'<div class="empty">No customers yet. Add a customer or attach a dog to get started.</div>');
}

function addCustomerForm(){
 modal('Add customer','<p class="muted">Add a contact to this kennel’s directory. You can invite them or attach their dog later.</p>'+
  '<form id="add-customer-form"><div class="formgrid" style="margin-top:16px"><label>Customer name<input name="name" required maxlength="80"></label>'+
  '<label>Email address<input name="email" type="email" required maxlength="254"></label></div>'+
  '<div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button>'+
  '<button type="submit" class="primary">Save customer</button></div></form>');
}
function settingsPage(){return heading('Settings','Manage your kennel workspace.')+'<section class="panel"><h2>Workspace details</h2><form id="settings-form" class="formgrid" style="margin-top:16px"><label>Kennel name<input name="name" required value="'+esc(data.name)+'" '+(role!=='Kennel staff'?'disabled':'')+'></label>'+(role==='Kennel staff'?'<div><button class="primary" type="submit">Save settings</button></div>':'')+'</form><p class="muted smalltext" style="margin-top:16px">Changes are saved to the kennel database.</p></section>'}

let careSaveInProgress=false;
function closeModal(){if(careSaveInProgress)return;document.getElementById('overlay').innerHTML=''}

function modal(title,body){

 document.getElementById('overlay').innerHTML='<div class="modalshade"><section class="modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="modalhead"><h2>'+esc(title)+'</h2><button class="iconbtn" data-action="close" aria-label="Close">'+icon('close')+'</button></div>'+body+'</section></div>';

 let form=document.getElementById('dog-form');

 if(form){

  let d=dogBy(form.dataset.id);

  let ownerField=form.elements.owner;

  ownerField.closest('label').insertAdjacentHTML('afterend','<label>Owner email<input name="ownerEmail" type="email" required maxlength="254" value="'+esc(d?.ownerEmail||'')+'"></label>');

  if(d?.photo?.startsWith('data:image/')){

   let option=document.createElement('option');option.value='current';option.textContent='Current photo';option.selected=true;form.elements.photo.append(option);

  }

  form.querySelector('.formgrid').insertAdjacentHTML('beforeend','<label>Upload a photo (optional)<input type="file" name="upload" accept="image/*"></label>');

 }

 document.querySelector('.modal input,.modal select,.modal button')?.focus();

}

function dogForm(id){

 let d=dogBy(id)||{name:'',breed:'',owner:'',kennel:'',start:day(),end:day(1),status:'Booked',notes:'',photo:''};

 modal(id?'Edit dog':'Add a dog','<form id="dog-form" data-id="'+esc(id||'')+'"><div class="formgrid"><label>Dog name<input name="name" required maxlength="60" value="'+esc(d.name)+'"></label><label>Breed<input name="breed" required maxlength="80" value="'+esc(d.breed)+'"></label><label>Owner name<input name="owner" required maxlength="80" value="'+esc(d.owner)+'"></label><label>Kennel number<input name="kennel" maxlength="20" value="'+esc(d.kennel)+'"></label><label>Check-in date<input type="date" name="start" required value="'+esc(d.start)+'"></label><label>Check-out date<input type="date" name="end" required value="'+esc(d.end)+'"></label><label>Status<select name="status">'+['Booked','In care','Checked out'].map(s=>'<option '+(s===d.status?'selected':'')+'>'+s+'</option>').join('')+'</select></label><label>Care instructions<textarea name="notes" maxlength="1000">'+esc(d.notes)+'</textarea></label><label>Profile portrait<select name="photo"><option value="">Default paw</option>'+pics.map(p=>'<option value="'+p+'" '+(p===d.photo?'selected':'')+'>'+p[0].toUpperCase()+p.slice(1)+'</option>').join('')+'</select></label></div><div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="primary" type="submit">Save dog</button></div></form>');

}

function dogDetail(id){

 let d=dogBy(id);if(!d)return;

 let staff=role==='Kennel staff';
 const recent=data.logs.filter(l=>l.dog===id).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,3);
 const updates='<section class="profile-updates"><h3>Recent care updates</h3>'+
   (recent.map(activity).join('')||'<p class="muted smalltext">No care updates yet.</p>')+
   (recent.length?'<button class="link" data-care-dog="'+esc(id)+'">View all updates</button>':'')+'</section>';

 modal(d.name,(d.photo?'<img class="detailphoto" src="'+photo(d)+'" alt="Portrait of '+esc(d.name)+'">':'')+badge(d.kennelLinked===false?'Private':d.status)+'<p class="subtitle">'+esc(d.breed)+'</p><div style="margin:12px 0">'+(d.kennelLinked===false?[['Owner',d.owner],['Sharing','Private until shared']]:[['Owner',d.owner],['Kennel',d.kennel||'Unassigned'],['Check-in',fmt(d.start,{month:'short',day:'numeric',year:'numeric'})],['Check-out',fmt(d.end,{month:'short',day:'numeric',year:'numeric'})]]).map(([k,v])=>'<div class="detailrow"><span>'+k+'</span><strong>'+esc(v)+'</strong></div>').join('')+'</div><h3>Care instructions</h3><p class="muted" style="margin-top:6px">'+esc(d.notes||'No instructions added.')+'</p>'+updates+'<div class="formactions"><button class="secondary" '+(staff?'data-gallery="'+d.id+'">Photos &amp; videos':'data-care-dog="'+d.id+'">Kennel updates')+'</button>'+((staff||d.primaryOwnerId===data.user.id)?'<button class="secondary" data-share-owner="'+d.id+'">Manage owners</button>':'')+(staff?'<button class="secondary" data-add-media="'+d.id+'">Add photos or videos</button><button class="secondary" data-edit="'+d.id+'">'+icon('edit')+' Edit</button><button class="primary" data-log="'+d.id+'">'+icon('plus')+' Care update</button>'+(d.status!=='Checked out'?'<button class="secondary" data-status="'+d.id+'">'+(d.status==='Booked'?'Check in':'Check out')+'</button>':''):(d.kennelLinked===false?(d.primaryOwnerId===data.user.id?'<button class="primary" data-share="'+d.id+'">Generate kennel code</button>':'<span class="muted">Private shared profile</span>'):'<span class="muted">Attached to kennel</span>'))+'</div>');
 document.querySelector('.modal')?.insertAdjacentHTML('beforeend',ownerRecordSection(d,staff));
 hydrateCareMedia();
}

let galleryState=null;
async function openDogGallery(id,append=false){
 const dog=dogBy(id);if(!dog)return;
 if(!append){
  galleryState={id,items:[],next:0};
  modal(dog.name+' · Photos & videos','<div class="media-gallery" data-media-dog="'+esc(id)+'"><p class="muted">Loading gallery…</p></div>');
  document.querySelector('.modal')?.classList.add('media-modal');
 }
 const state=galleryState;
 try{
  const result=await api('/api/media-list',{dog:id,offset:append?state.next:0});
  if(galleryState!==state || !document.querySelector('[data-media-dog="'+id+'"]'))return;
  state.items=append?state.items.concat(result.items):result.items;state.next=result.next;
  renderDogGallery(dog,state);
 }catch(err){
  const el=document.querySelector('[data-media-dog="'+id+'"]');
  if(el)el.innerHTML='<p class="autherror">'+esc(err.message)+'</p><button class="secondary" data-gallery="'+esc(id)+'">Try again</button>';
 }
}
function renderDogGallery(dog,state){
 const el=document.querySelector('[data-media-dog="'+dog.id+'"]');if(!el)return;
 el.innerHTML='<p class="muted">Photos and videos shared in care updates.</p>'+

 (state.items.length?'<div class="media-grid">'+state.items.map((item,i)=>'<figure class="media-item">'+(item.video?'<video controls playsinline preload="metadata" src="'+esc(item.url)+'"></video>':'<img loading="lazy" src="'+esc(item.url)+'" alt="Dog photo">')+'<figcaption>'+esc(item.video?'Video':'Photo')+(item.created?' · '+esc(new Date(item.created).toLocaleDateString()):'')+'</figcaption></figure>').join('')+'</div>':'<p class="muted">No photos or videos yet.</p>')+
 (state.next!==null?'<button class="secondary" data-media-more="'+esc(dog.id)+'">Load more</button>':'')+
 '<div class="formactions"><button class="secondary" data-dog="'+esc(dog.id)+'">Back to dog</button></div>';
}
async function shareWithOwner(id){
 const dog=dogBy(id);if(!dog)return;
 try{
  const {owners}=await api('/api/dog-owners',{id});
  modal('Manage owners · '+dog.name,
   '<p class="muted">Each linked owner can view this dog and its care updates.</p>'+
   '<div class="owner-list">'+(owners.length?owners.map(o=>'<div class="detailrow"><strong>'+esc(o.email)+'</strong>'+(role==='Dog owner' && o.user_id===data.user.id?'':'<button class="link danger-link" data-remove-owner="'+esc(o.user_id)+'" data-owner-dog="'+esc(id)+'">Remove</button>')+'</div>').join(''):'<p class="muted">No owners linked yet.</p>')+'</div>'+
   '<form id="owner-code-form" data-id="'+esc(id)+'"><div class="formgrid" style="margin-top:18px"><label>Invite another owner by email<input name="email" type="email" required maxlength="254" value="'+esc(owners.length?'':dog.ownerEmail||'')+'"></label></div>'+
   '<div id="owner-code-result" role="status"></div><div class="formactions"><button class="secondary" type="submit" name="delivery" value="copy">Generate code to copy</button><button class="primary" type="submit" name="delivery" value="email">Email code</button></div></form>'+
   '<p class="muted smalltext">Codes expire after 7 days and require the matching verified email.</p>');
 }catch(err){toast(err.message)}
}
function ownerEmailDraft(email,code,siteUrl=location.origin+location.pathname){
 const subject='KennelClub dog access code';
 const body='Hello,\n\nYour KennelClub sharing code is '+code+'.\n\nSign in at '+siteUrl+' with this email address, then select Enter sharing code. The code expires in 7 days.\n';
 return 'mailto:'+encodeURIComponent(email).replace(/%40/g,'@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
}
document.addEventListener('submit',async e=>{
 const form=e.target;if(form.id!=='owner-code-form')return;
 e.preventDefault();
 const buttons=[...form.querySelectorAll('button[type=submit]')],result=document.getElementById('owner-code-result');
 const delivery=e.submitter?.value || 'email';
 buttons.forEach(button=>button.disabled=true);
 result.textContent='';
 try{
  const email=form.elements.email.value.trim();
  if(delivery==='email'){
   await api('/api/email-owner-code',{id:form.dataset.id,email});
   result.textContent='Code sent to '+email+'. Ask the owner to check their inbox and spam folder.';
   return;
  }
  const {code}=await api('/api/create-owner-code',{id:form.dataset.id,email});
  result.innerHTML='<div class="formgrid" style="margin-top:12px"><label>Owner code<input id="share-code" readonly value="'+esc(code)+'"></label></div>'+
   '<div class="care-actions"><button type="button" class="link" data-action="copy-share">Copy code</button>'+
   '<a class="link" href="'+esc(ownerEmailDraft(email,code))+'">Email code</a></div>'+
   '<p class="muted smalltext">Email code opens a draft in your email app. Send the draft to deliver the code.</p>';
 }catch(err){result.textContent=err.message}
 finally{buttons.forEach(button=>button.disabled=false)}
});
function confirmRemoveOwner(dog,user){
 modal('Remove owner access','<p>Remove this owner’s access to the dog and its care updates?</p>'+
  '<form id="remove-owner-form" data-dog="'+esc(dog)+'" data-user="'+esc(user)+'"><div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="danger-button" type="submit">Remove access</button></div></form>');
}
document.addEventListener('submit',async e=>{
 const form=e.target;if(form.id!=='remove-owner-form')return;
 e.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;
 try{
  await api('/api/remove-dog-owner',{id:form.dataset.dog,user:form.dataset.user});
  toast('Owner access removed.');await shareWithOwner(form.dataset.dog);
 }catch(err){toast(err.message);button.disabled=false}
});
function claimDogForm(){
 modal('Enter sharing code','<p class="muted">Enter the code your kennel or the primary owner gave you. Use the email address the code was issued to.</p>'+
  '<form id="claim-dog-form"><div class="formgrid" style="margin-top:16px"><label>Sharing code<input name="code" required maxlength="30" autocomplete="off" placeholder="XXXXX-XXXXX-XXXXX-XXXXX"></label></div>'+
  '<div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="primary" type="submit">Add shared dog</button></div></form>');
}
function customerDogForm(){

 modal('Add my dog','<p class="muted">Your profile stays private until you share a code with a kennel.</p><form id="customer-dog-form"><div class="formgrid" style="margin-top:16px"><label>Dog name<input name="name" required maxlength="60"></label><label>Breed<input name="breed" required maxlength="80"></label><label>Care instructions<textarea name="notes" maxlength="1000"></textarea></label><label>Photo (optional)<input type="file" name="upload" accept="image/*"></label></div><div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="primary" type="submit">Save private dog</button></div></form>');

}

function attachDogForm(){

 modal('Attach a customer’s dog','<p class="muted">Enter the one-time code provided by the dog’s owner.</p><form id="attach-form"><div class="formgrid" style="margin-top:16px"><label>Share code<input name="code" required maxlength="30" autocomplete="off" placeholder="XXXXX-XXXXX-XXXXX-XXXXX"></label></div><div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="primary" type="submit">Attach dog</button></div></form>');

}

async function shareDog(id){

 try{

  const result=await api('/api/share-code',{id});

  modal('Share dog with kennel','<p class="muted">Give this code to your kennel. It expires in 7 days and can be used once. Generating another code replaces this one.</p><div class="formgrid" style="margin-top:16px"><label>Share code<input id="share-code" readonly value="'+esc(result.code)+'"></label></div><div class="formactions"><button class="primary" data-action="copy-share">Copy code</button></div>');

 }catch(err){toast(err.message)}

}

function logForm(id,logId){
 const existing=logId?data.logs.find(l=>l.id===logId):null;
 if(logId && !existing)return;
 if(existing)id=existing.dog;
 const dogs=data.dogs.filter(d=>d.status==='In care'||d.id===id);
 if(!dogs.length){toast('Check in a dog before adding a care update.');return}
 const types=['Meal','Walk','Care note','Medication','Playtime','Check-in','Check-out'];
 modal(existing?'Edit care update':'Add care update','<form id="log-form" data-edit-log-id="'+esc(logId||'')+'"><div class="formgrid">'+
 '<label>Dog<select name="dog" required '+(existing?'disabled':'')+'>'+dogs.map(d=>'<option value="'+esc(d.id)+'" '+(d.id===id?'selected':'')+'>'+esc(d.name)+'</option>').join('')+'</select></label>'+
 '<label>Update type<select name="type">'+types.map(t=>'<option '+(t===existing?.type?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
 '<label>Details<textarea name="note" required maxlength="1000" placeholder="Describe the care provided">'+esc(existing?.note||'')+'</textarea></label>'+
 (existing?.media?.length?'<fieldset class="attachment-options"><legend>Remove existing attachments</legend>'+existing.media.map((path,i)=>'<label><input type="checkbox" name="removeMedia" value="'+esc(path)+'"> Attachment '+(i+1)+'</label>').join('')+'</fieldset>':'')+
 '<label>Add photos or videos (optional)<input type="file" name="media" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" multiple></label><p class="muted smalltext">Up to 50 MB per file.</p><div id="care-save-status" role="status"></div></div>'+
 '<div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="primary" type="submit">'+(existing?'Save changes':'Save update')+'</button></div></form>');
}
function deleteCareUpdate(id){
 const log=data.logs.find(l=>l.id===id);if(!log)return;
 modal('Delete care update','<p>Delete this '+esc(log.type)+' update for '+esc(dogBy(log.dog)?.name||'the dog')+'?</p><p class="muted">Its attached photos and videos will also be deleted. This cannot be undone.</p>'+
 '<form id="delete-care-form" data-id="'+esc(id)+'"><p id="delete-care-status" role="status"></p><div class="formactions"><button type="button" class="secondary" data-action="close">Cancel</button><button class="danger-button" type="submit">Delete update</button></div></form>');
}
document.addEventListener('submit',async e=>{
 const form=e.target;if(form.id!=='delete-care-form')return;
 e.preventDefault();if(careSaveInProgress)return;
 const button=form.querySelector('button[type=submit]'),status=form.querySelector('#delete-care-status');
 button.disabled=true;careSaveInProgress=true;status.textContent='Deleting update…';
 try{
  await api('/api/log-delete',{id:form.dataset.id});await refresh();
  careSaveInProgress=false;closeModal();toast('Care update deleted.');
 }catch(err){status.textContent=err.message}
 finally{careSaveInProgress=false;button.disabled=false}
});

async function saveCareUpdate(form,v){
 const status=form.querySelector('#care-save-status');
 if(careSaveInProgress)return;
 if(!form._mediaQueue){
  const files=Array.from(form.elements.media.files);
  const allowed=['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm'];
  if(files.some(f=>!allowed.includes(f.type)||!f.size||f.size>52428800)){
   status.textContent='Choose supported photos or videos up to 50 MB each.';return;
  }
  form._mediaQueue=files;
  form._removeMedia=Array.from(form.querySelectorAll('input[name=removeMedia]:checked')).map(el=>el.value);
 }
 careSaveInProgress=true;
 try{
  if(!form.dataset.logId){
   const editId=form.dataset.editLogId;
   const result=editId
    ?await api('/api/log-edit',{id:editId,type:v.type,note:v.note})
    :await api('/api/log',{dog:v.dog,type:v.type,note:v.note});
   form.dataset.logId=result.id;
   for(const field of form.querySelectorAll('input,select,textarea'))field.disabled=true;
  }
  while(form._removeMedia.length){
   await api('/api/log-media-remove',{id:form.dataset.logId,path:form._removeMedia[0]});
   form._removeMedia.shift();
  }
  const total=form._mediaQueue.length;let done=0;
  while(form._mediaQueue.length){
   const file=form._mediaQueue[0];
   if(!form._pendingMedia){
    const result=await api('/api/media-upload',{dog:form.elements.dog.value,file,
      progress:p=>{status.textContent='Uploading attachment '+(done+1)+' of '+total+' · '+p+'%'}});
    form._pendingMedia=result.path;
   }
   await api('/api/log-media-attach',{id:form.dataset.logId,path:form._pendingMedia});
   form._pendingMedia=null;form._mediaQueue.shift();done++;
  }
  await refresh();careSaveInProgress=false;closeModal();toast(form.dataset.editLogId?'Care update edited.':'Care update saved.');
 }catch(err){
  status.textContent=(form.dataset.logId?'Update saved. Retry remaining changes. ':'')+err.message;
  if(form.dataset.logId){
   form.querySelector('button[type=submit]').textContent='Retry remaining changes';
   try{await refresh()}catch{}
  }else form._mediaQueue=null;
 }finally{careSaveInProgress=false}
}
async function change(path, value, message){

 try{await api(path,value);await refresh();closeModal();if(message)toast(message);return true}

 catch(err){toast(err.message);return false}

}

async function invite(email){

 try{

  const result=await api('/api/invite',{email});

  const url=location.origin+location.pathname+'?invite='+encodeURIComponent(result.token);

  modal('Customer invitation','<p class="muted">Share this private link with '+esc(email)+'. It expires in 48 hours.</p><div class="formgrid" style="margin-top:15px"><label>Invitation link<input id="invite-link" readonly value="'+esc(url)+'"></label></div><div class="formactions"><button class="primary" data-action="copy-invite">Copy link</button></div>');

 }catch(err){toast(err.message)}

}

document.addEventListener('click',async e=>{

 let el=e.target.closest('button');if(!el){if(e.target.classList.contains('modalshade'))closeModal();return}

 if(el.dataset.page){

  const allowed=role==='Kennel staff'?['Overview','Dogs','Stays','Care log','Customers','Settings']:['Overview','My dogs','My stays','Kennel updates'];

  if(!allowed.includes(el.dataset.page))return;

  page=el.dataset.page;careDogFilter='';query='';filter='All';menuOpen=false;render();window.scrollTo(0,0);return;

 }

 if(el.dataset.removeOwner){confirmRemoveOwner(el.dataset.ownerDog,el.dataset.removeOwner);return}
 if(el.dataset.shareOwner){await shareWithOwner(el.dataset.shareOwner);return}
 if(el.dataset.addMedia && role==='Kennel staff'){
  logForm(el.dataset.addMedia);
  document.querySelector('#log-form input[name=media]')?.click();return;
 }
 if(el.dataset.editLog && role==='Kennel staff'){logForm(null,el.dataset.editLog);return}
 if(el.dataset.deleteLog && role==='Kennel staff'){deleteCareUpdate(el.dataset.deleteLog);return}
 if(el.dataset.careDog){
  careDogFilter=el.dataset.careDog;page=role==='Kennel staff'?'Care log':'Kennel updates';menuOpen=false;closeModal();render();window.scrollTo(0,0);return;
 }
 if(el.dataset.gallery){await openDogGallery(el.dataset.gallery);return}
 if(el.dataset.mediaMore){await openDogGallery(el.dataset.mediaMore,true);return}
 if(el.dataset.dog){dogDetail(el.dataset.dog);return}

 if(el.dataset.share && role==='Dog owner'){await shareDog(el.dataset.share);return}

 if(el.dataset.edit && role==='Kennel staff'){dogForm(el.dataset.edit);return}

 if(el.dataset.log && role==='Kennel staff'){logForm(el.dataset.log);return}

 if(el.dataset.invite && role==='Kennel staff'){await invite(el.dataset.invite);return}

 if(el.dataset.status && role==='Kennel staff'){

  await change('/api/status',{id:el.dataset.status},'Stay status updated.');return;

 }

 switch(el.dataset.action){

  case 'close':closeModal();break;
  case 'clear-care-filter':careDogFilter='';render();break;

  case 'add-dog':if(role==='Kennel staff')dogForm();break;
  case 'add-customer':if(role==='Kennel staff')addCustomerForm();break;

  case 'add-customer-dog':if(role==='Dog owner')customerDogForm();break;
  case 'claim-dog':if(role==='Dog owner')claimDogForm();break;

  case 'attach-dog':if(role==='Kennel staff')attachDogForm();break;

  case 'copy-share':{

   const field=document.getElementById('share-code');field.select();

   try{await navigator.clipboard.writeText(field.value);toast('Code copied.')}catch{toast('Code selected. Copy it to share.')}break;

  }

  case 'add-log':if(role==='Kennel staff')logForm();break;

  case 'menu':menuOpen=!menuOpen;render();break;

  case 'copy-invite':{

   const field=document.getElementById('invite-link');field.select();

   try{await navigator.clipboard.writeText(field.value);toast('Invitation link copied.')}catch{toast('Link selected. Copy it to share.')}break;

  }

  case 'logout':

   try{await api('/api/logout',{});data=null;page='Overview';history.replaceState(null,'',location.pathname);await boot()}catch(err){toast(err.message)}break;

 }

});

document.addEventListener('input',e=>{if(e.target.id==='dog-search'){query=e.target.value;document.getElementById('dog-results').innerHTML=dogResults()}});

document.addEventListener('change',e=>{

 if(e.target.id==='dog-filter'){filter=e.target.value;document.getElementById('dog-results').innerHTML=dogResults()}

 if(e.target.id==='owner-select'){ownerId=e.target.value;render()}

});

async function resizePhoto(file){

 if(!file.type.startsWith('image/'))throw new Error('Choose an image file.');

 const bitmap=await createImageBitmap(file);

 const scale=Math.min(1,600/Math.max(bitmap.width,bitmap.height));

 const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);

 canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();

 return canvas.toDataURL('image/jpeg',0.78);

}

document.addEventListener('submit',async e=>{

 let f=e.target;if(!['dog-form','log-form','settings-form','customer-dog-form','attach-form','claim-dog-form','add-customer-form'].includes(f.id))return;

 e.preventDefault();let v=Object.fromEntries(new FormData(f));

 const submit=f.querySelector('button[type=submit]');if(submit)submit.disabled=true;

 try{

  if(f.id==='add-customer-form'){
   await change('/api/add-customer',v,'Customer added to your kennel.');
  }else if(f.id==='claim-dog-form'){
   if(await change('/api/claim-dog',v,'Dog added to your account.')){page='My dogs';render()}
  }else if(f.id==='customer-dog-form'){

   if(v.upload?.size){try{v.photo=await resizePhoto(v.upload)}catch{toast('Unable to read that image. Try a JPG or PNG.');return}}

   delete v.upload;await change('/api/customer-dog',v,'Private dog profile saved.');

  }else if(f.id==='attach-form'){

   await change('/api/attach-dog',v,'Dog attached to kennel.');

  }else if(f.id==='dog-form'){

   if(v.end<v.start){toast('Check-out must be on or after check-in.');return}

   if(v.upload?.size) {

    try{v.photo=await resizePhoto(v.upload)}catch{toast('Unable to read that image. Try a JPG or PNG.');return}

   }else if(v.photo==='current'){v.photo=dogBy(f.dataset.id)?.photo||''}

   delete v.upload;v.id=f.dataset.id||'';

   await change('/api/dog',v,v.id?'Dog profile updated.':'Dog added.');

  }else if(f.id==='log-form')await saveCareUpdate(f,v);

  else await change('/api/settings',v,'Settings saved.');

 }finally{if(submit)submit.disabled=false}

});

document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();if(menuOpen){menuOpen=false;render()}}});

boot();

