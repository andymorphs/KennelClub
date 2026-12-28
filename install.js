// The browser supplies the native prompt only when installation is available.
let kennelInstallPrompt=null;
function kennelAppInstalled(){
 return navigator.standalone===true || window.matchMedia?.('(display-mode: standalone)').matches===true;
}
function updateInstallButtons(){
 document.documentElement.classList.toggle('app-installed',kennelAppInstalled());
}
function mountInstallButton(){
 const badge=document.querySelector('.topbar .badge');
 if(!badge || document.querySelector('.header-install') || kennelAppInstalled())return;
 const anchor=document.querySelector('.topbar .notification-bell')||badge;
 anchor.insertAdjacentHTML('beforebegin','<button type="button" class="header-install" data-install-trigger aria-label="Add to Home Screen">'+
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M12 7v8m-4-4 4 4 4-4"/></svg><span>Add to Home Screen</span></button>');
}
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();
 kennelInstallPrompt=event;
 updateInstallButtons();
});
window.addEventListener('appinstalled',()=>{
 kennelInstallPrompt=null;
 document.documentElement.classList.add('app-installed');
});
function showInstallInstructions(){
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
 const android=/Android/i.test(navigator.userAgent);
 const steps=ios
  ? ['Open KennelClub in Safari.','Tap Share (the square with an upward arrow).','Choose Add to Home Screen, then tap Add.','Open KennelClub from your Home Screen to enable push notifications.']
  : android
   ? ['Open KennelClub in Chrome or your preferred browser.','Open the browser menu (usually three dots).','Choose Install app or Add to Home screen, then confirm.']
   : ['Open your browser menu or look for the install icon in the address bar.','If available, choose Install KennelClub or Install app and confirm.'];
 modal('Add to Home Screen','<p class="muted">Follow these steps to install KennelClub on this device.</p>'+
  '<ol class="install-steps">'+steps.map(step=>'<li>'+step+'</li>').join('')+'</ol>'+
  (!ios && !android?'<p class="muted smalltext">If your browser does not offer installation, try Chrome or Edge.</p>':'')+
  '<div class="formactions"><button type="button" class="primary" data-action="close">Done</button></div>');
}
async function requestKennelInstall(){
 if(kennelAppInstalled()){updateInstallButtons();return}
 if(!kennelInstallPrompt){showInstallInstructions();return}
 const prompt=kennelInstallPrompt;
 kennelInstallPrompt=null;
 try{
  await prompt.prompt();
  await prompt.userChoice;
 }catch{showInstallInstructions()}
}
document.addEventListener('click',event=>{
 if(event.target.closest('[data-install-trigger]'))requestKennelInstall();
});
updateInstallButtons();
