/* Project-authored object operations; no external dependencies. */
(() => {
 const specs=[['copy','⧉','複製','Duplicate'],['back','⇤','移到最底層','Send to back'],['front','⇥','移到最上層','Bring to front']];
 const buttons=specs.map(([action,icon,zh,en])=>{const b=document.createElement('button');b.id='pe-object-'+action;b.type='button';b.onclick=()=>act(action);document.getElementById('btn-stamp-del').before(b);return {b,action,icon,zh,en};});
 function sync(){const pg=getActiveStampPage(),st=getActiveStamp(),list=pg?.stamps||[],i=list.indexOf(st);for(const {b,action,icon,zh,en} of buttons){b.textContent=icon+' '+(I18N.language==='en'?en:zh);b.disabled=!st||documentIO.busy||pageEdit.busy||!!pageEdit.draft||stampEditor.cropMode||(action==='back'&&i===0)||(action==='front'&&i===list.length-1);}}
 function act(action){const pg=getActiveStampPage(),st=getActiveStamp();if(!pg||!st||documentIO.busy||pageEdit.busy||pageEdit.draft||stampEditor.cropMode)return;const i=pg.stamps.indexOf(st);if((action==='back'&&i===0)||(action==='front'&&i===pg.stamps.length-1))return;snapshotForUndo();if(action==='copy'){const copy=cloneStamp(st),size=stampEditor.pageSize;copy.id=uid();copy.x=Math.max(0,Math.min(size.width-copy.width,copy.x+12));copy.y=Math.max(0,Math.min(size.height-copy.height,copy.y-12));pg.stamps.push(copy);stampEditor.activeStampId=copy.id;}else{pg.stamps.splice(i,1);if(action==='back')pg.stamps.unshift(st);else pg.stamps.push(st);}invalidateStampPage(pg);renderStampOverlays();}
 // Keep one object snapshot in this editor session; the OS clipboard holds a token.
 const objectMime='application/x-vulpedit-object';let copied=null;
 function canUseObjectClipboard(e){
  return document.getElementById('stamp-overlay').classList.contains('show')&&!document.querySelector('dialog:modal')&&
   !e.target.closest?.('input,textarea,select,[contenteditable="true"]')&&!documentIO.busy&&!pageEdit.busy&&!pageEdit.draft&&!stampEditor.cropMode;
 }
 document.addEventListener('copy',e=>{
  if(!canUseObjectClipboard(e)||!e.clipboardData)return;
  const st=getActiveStamp();if(!st)return;
  const token=crypto.randomUUID();
  e.clipboardData.setData(objectMime,token);
  e.clipboardData.setData('text/plain',st.content?.kind==='text'?st.content.text||'':(I18N.language==='en'?'Vulpedit object':'Vulpedit 物件'));
  copied={token,stamp:cloneStamp(st),count:0};e.preventDefault();e.stopImmediatePropagation();
  showToast(I18N.language==='en'?'Object copied. Press Ctrl+V to paste.':'已複製物件，按 Ctrl+V 貼上。');
 },true);
 document.addEventListener('paste',e=>{
  if(!canUseObjectClipboard(e)||!copied||e.clipboardData?.getData(objectMime)!==copied.token)return;
  const pg=getActiveStampPage(),size=stampEditor.pageSize;if(!pg||!size)return;
  e.preventDefault();e.stopImmediatePropagation();
  const copy=cloneStamp(copied.stamp);copy.id=uid();
  const fit=Math.min(1,size.width/copy.width,size.height/copy.height);copy.width*=fit;copy.height*=fit;
  const offset=12*(copied.count+1);
  copy.x=Math.max(0,Math.min(size.width-copy.width,copy.x+offset));
  copy.y=Math.max(0,Math.min(size.height-copy.height,copy.y-offset));
  snapshotForUndo();(pg.stamps ||= []).push(copy);copied.count++;
  stampEditor.activeStampId=copy.id;invalidateStampPage(pg);renderStampOverlays();
 },true);
 window.VulpeditObjects={sync};new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});sync();
})();
