function ownerRecordSection(d,staff){
 const count=(data.records||[]).filter(r=>r.dog_id===d.id).length;
 const primary=!staff && d.primaryOwnerId===data.user.id;
 return '<section class="profile-updates"><h3>Owner photos &amp; health records</h3>'+
  '<p class="muted smalltext">'+count+' records · Shared with the current kennel while linked.</p>'+
  '<div class="formactions"><button type="button" class="secondary" data-owner-records="'+esc(d.id)+'">View records</button>'+
  (!staff?'<button type="button" class="secondary" data-owner-add-photo="'+esc(d.id)+'">Add photo</button>'+
   '<button type="button" class="secondary" data-owner-add-vaccine="'+esc(d.id)+'">Add vaccination</button>':'')+
  (primary && d.kennelLinked?'<button type="button" class="secondary" data-owner-move="'+esc(d.id)+'">Move kennels</button>'+
   '<button type="button" class="secondary" data-owner-detach="'+esc(d.id)+'">Remove from kennel</button>':'')+
  '</div></section>';
}

function showOwnerRecords(id){
 const dog=dogBy(id);if(!dog)return;
 const records=(data.records||[]).filter(r=>r.dog_id===id);
 const owner=role==='Dog owner';
 modal(dog.name+' · Owner records',
  '<p class="muted">These records are visible to linked owners and the current kennel.</p>'+
  '<div data-record-list="'+esc(id)+'">'+(records.length?records.map(r=>
   '<section class="panel" style="margin-top:12px"><h3>'+esc(r.title)+'</h3>'+
   '<p class="muted smalltext">'+(r.kind==='photo'?'Photo':'Vaccination')+'</p>'+
   (r.given_on?'<p>Given '+esc(fmt(r.given_on,{month:'short',day:'numeric',year:'numeric'}))+'</p>':'')+
   (r.due_on?'<p>Next due '+esc(fmt(r.due_on,{month:'short',day:'numeric',year:'numeric'}))+'</p>':'')+
   (r.veterinarian?'<p>Vet or clinic · '+esc(r.veterinarian)+'</p>':'')+
   (r.notes?'<p>'+esc(r.notes)+'</p>':'')+
   (r.attachment_path?'<div data-record-file="'+esc(r.attachment_path)+'"><p class="muted smalltext">Loading attachment…</p></div>':'')+
   (owner?'<div class="care-actions">'+(r.kind==='vaccination'?'<button type="button" class="link" data-owner-edit="'+esc(r.id)+'">Edit</button>':'')+
    '<button type="button" class="link danger-link" data-owner-delete="'+esc(r.id)+'">Delete</button></div>':'')+
   '</section>').join(''):'<p class="muted">No owner records yet.</p>')+'</div>'+
  '<div class="formactions"><button type="button" class="secondary" data-dog="'+esc(id)+'">Back to dog</button></div>');
 const paths=records.map(r=>r.attachment_path).filter(Boolean);
 if(!paths.length)return;
 api('/api/owner-record-urls',{paths}).then(({urls})=>{
  for(const el of document.querySelectorAll('[data-record-file]')){
   const path=el.dataset.recordFile,url=urls[path];
   if(!url){el.textContent='Attachment unavailable.';continue}
   el.innerHTML=(/\.(jpg|png|webp)$/.test(path)?'<img class="detailphoto" src="'+esc(url)+'" alt="Record attachment">':'')+
    '<a class="link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open attachment</a>';
  }
 }).catch(()=>{
  for(const el of document.querySelectorAll('[data-record-file]'))el.textContent='Attachment unavailable.';
 });
}

function ownerRecordForm(dogId,kind,recordId){
 const dog=dogBy(dogId),r=(data.records||[]).find(x=>x.id===recordId);
 if(!dog || role!=='Dog owner')return;
 const photo=kind==='photo';
 modal((r?'Edit ':photo?'Add photo · ':'Add vaccination · ')+(r?'vaccination':dog.name),
  '<p class="muted smalltext">Visible to linked owners and the current kennel while the dog is attached.</p>'+
  '<form id="owner-record-form" data-dog-id="'+esc(dogId)+'" data-kind="'+esc(kind)+'" data-id="'+esc(recordId||'')+'">'+
  '<div class="formgrid" style="margin-top:16px"><label>'+(photo?'Photo title':'Vaccine name')+
  '<input name="title" required maxlength="120" value="'+esc(r?.title||'')+'"></label>'+
  (!photo?'<label>Date given<input type="date" name="given" required max="'+day()+'" value="'+esc(r?.given_on||'')+'"></label>'+
   '<label>Next due (optional)<input type="date" name="due" value="'+esc(r?.due_on||'')+'"></label>'+
   '<label>Vet or clinic<input name="vet" maxlength="160" value="'+esc(r?.veterinarian||'')+'"></label>'+
   '<label>Notes<textarea name="notes" maxlength="2000">'+esc(r?.notes||'')+'</textarea></label>':'')+
  (!r?(photo?'<label>Take a photo<input type="file" name="camera" accept="image/*" capture="environment"></label>'+
    '<label>Or choose a photo<input type="file" name="file" accept="image/*"></label>':
    '<label>Vet document (optional)<input type="file" name="file" accept="image/*,application/pdf"></label>'):'')+
  '</div><p class="muted smalltext" id="owner-record-status" role="status"></p>'+
  '<div class="formactions"><button type="button" class="secondary" data-owner-records="'+esc(dogId)+'">Cancel</button>'+
  '<button type="submit" class="primary">Save '+(photo?'photo':'vaccination')+'</button></div></form>');
}

async function prepareOwnerFile(file){
 if(!file?.size)return null;
 if(['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type) && file.size<=10485760)return file;
 if(file.type.startsWith('image/')){
  const image=await createImageBitmap(file);
  const scale=Math.min(1,2200/Math.max(image.width,image.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
  if(blob && blob.size<=10485760)return blob;
 }
 throw new Error('Choose a JPG, PNG, WebP or PDF up to 10 MB.');
}

document.addEventListener('click',async e=>{
 const button=e.target.closest('button');if(!button)return;
 const v=button.dataset;
 if(v.ownerRecords){showOwnerRecords(v.ownerRecords);return}
 if(v.ownerAddPhoto){ownerRecordForm(v.ownerAddPhoto,'photo');return}
 if(v.ownerAddVaccine){ownerRecordForm(v.ownerAddVaccine,'vaccination');return}
 if(v.ownerEdit){
  const r=(data.records||[]).find(x=>x.id===v.ownerEdit);
  if(r)ownerRecordForm(r.dog_id,r.kind,r.id);
  return;
 }
 if(v.ownerDetach || v.ownerMove){
  const dog=dogBy(v.ownerDetach||v.ownerMove),moving=!!v.ownerMove;if(!dog)return;
  modal((moving?'Move ':'Remove ')+dog.name+' from kennel','<p>The current kennel will lose access to this dog. Your linked owners and records will stay with the dog. '+
   (moving?'We will generate a code for the new kennel after removal.':'You can generate a new kennel code after removal.')+'</p>'+
   '<form id="owner-detach-form" data-id="'+esc(dog.id)+'" data-moving="'+(moving?'yes':'no')+'"><div class="formactions"><button type="button" class="secondary" data-dog="'+esc(dog.id)+'">Cancel</button>'+
   '<button type="submit" class="danger-button">'+(moving?'Remove and generate code':'Remove from kennel')+'</button></div><p role="status"></p></form>');
  return;
 }
 if(v.ownerDelete){
  const r=(data.records||[]).find(x=>x.id===v.ownerDelete);if(!r)return;
  modal('Delete owner record','<p>Delete '+esc(r.title)+' and its attachment?</p>'+
   '<form id="owner-delete-form" data-id="'+esc(r.id)+'" data-dog-id="'+esc(r.dog_id)+'"><div class="formactions">'+
   '<button type="button" class="secondary" data-owner-records="'+esc(r.dog_id)+'">Cancel</button>'+
   '<button type="submit" class="danger-button">Delete record</button></div><p role="status"></p></form>');
 }
});

document.addEventListener('submit',async e=>{
 const form=e.target;
 if(!['owner-record-form','owner-detach-form','owner-delete-form'].includes(form.id))return;
 e.preventDefault();
 const button=form.querySelector('button[type=submit]'),status=form.querySelector('[role=status]');
 button.disabled=true;
 try{
  if(form.id==='owner-detach-form'){
   await api('/api/detach-dog',{id:form.dataset.id});await refresh();
   if(form.dataset.moving==='yes'){closeModal();await shareDog(form.dataset.id)}
   else{dogDetail(form.dataset.id);toast('Dog removed from kennel.')}
  }else if(form.id==='owner-delete-form'){
   const result=await api('/api/owner-record-delete',{id:form.dataset.id});
   await refresh();showOwnerRecords(form.dataset.dogId);
   toast(result.cleanupPending?'Record deleted. Attachment cleanup needs attention.':'Record deleted.');
  }else{
   const fields=Object.fromEntries(new FormData(form));
   const file=form.elements.camera?.files?.[0]||form.elements.file?.files?.[0];
   if(form.dataset.kind==='photo' && !file)throw new Error('Choose or take a photo first.');
   if(fields.due && fields.given && fields.due<fields.given)throw new Error('Next due must be on or after the date given.');
   status.textContent='Saving record…';
   const prepared=await prepareOwnerFile(file);
   await api('/api/owner-record-save',{id:form.dataset.id||null,dog:form.dataset.dogId,kind:form.dataset.kind,
    title:fields.title,given:fields.given,due:fields.due,vet:fields.vet,notes:fields.notes,file:prepared});
   await refresh();showOwnerRecords(form.dataset.dogId);toast('Record saved.');
  }
 }catch(err){if(status)status.textContent=err.message;else toast(err.message)}
 finally{button.disabled=false}
});
