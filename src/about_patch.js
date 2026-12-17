// Local patch notes: no remote navigation, and no document editing side effects.
(() => {
 const dialog=document.getElementById('patch-notes-dialog'),open=document.getElementById('about-patch-open');
 function language(){const en=I18N.language==='en';document.getElementById('patch-notes-zh').hidden=en;document.getElementById('patch-notes-en').hidden=!en;document.getElementById('patch-notes-close').textContent=en?'Close':'關閉';}
 open.addEventListener('click',()=>{language();dialog.showModal();dialog.scrollTop=0;});
 document.getElementById('patch-notes-close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>open.focus());
 new MutationObserver(language).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});language();
 document.addEventListener('keydown',e=>{if(!dialog.open)return;e.stopImmediatePropagation();if(e.key==='Escape'){e.preventDefault();dialog.close();}},true);
 document.addEventListener('paste',e=>{if(dialog.open)e.stopImmediatePropagation();},true);
})();
