/* Local page clipboard: native events carry only a session token. */
(() => {
 const mime='application/x-vulpedit-page';let copied=null;
 const area=document.getElementById('left-thumbs');area.tabIndex=0;
 area.addEventListener('pointerdown',e=>{if(e.target===area)area.focus({preventScroll:true});});
 const L=(zh,en)=>I18N.language==='en'?en:zh;
 function available(e){return !documentIO.busy&&!pageEdit.busy&&!document.getElementById('stamp-overlay').classList.contains('show')&&!document.getElementById('modal-overlay').classList.contains('show')&&!document.querySelector('dialog:modal')&&!pageGeometry&&area.contains(document.activeElement)&&!e.target.closest?.('input,textarea,select,[contenteditable]');}
 function snapshot(page){const result=clonePageForUndo(page);if(page.pageSize)result.pageSize={...page.pageSize};return result;}
 document.addEventListener('copy',e=>{
  if(!available(e)||!e.clipboardData||state.selectedMain.size!==1||!window.getSelection().isCollapsed)return;
  const index=[...state.selectedMain][0],page=state.mainPages[index];if(!page)return;
  const token=crypto.randomUUID();e.clipboardData.setData(mime,token);e.clipboardData.setData('text/plain',L('Vulpedit 頁面','Vulpedit page'));
  copied={token,page:snapshot(page)};e.preventDefault();e.stopImmediatePropagation();showToast(L('已複製頁面，按 Ctrl+V 貼到選取頁之後。','Page copied. Press Ctrl+V to paste after the selected page.'));
 },true);
 document.addEventListener('paste',e=>{
  if(!available(e)||!copied||e.clipboardData?.getData(mime)!==copied.token)return;
  const selected=[...state.selectedMain].filter(i=>state.mainPages[i]);const at=selected.length?Math.max(...selected)+1:state.mainPages.length;
  const page=snapshot(copied.page);page.id=uid();page.stamps?.forEach(st=>st.id=uid());
  e.preventDefault();e.stopImmediatePropagation();snapshotForUndo();state.mainPages.splice(at,0,page);state.selectedMain=new Set([at]);pageSelectionAnchors.main=page.id;
  if(!state.mainFileName)state.mainFileName=L('新文件.pdf','New document.pdf');
  renderMainThumbs();updateMainHeader();updateToolbar();
  const card=area.querySelectorAll('.thumb-card')[at];card?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest',inline:'nearest'});
  showToast(L('已貼上頁面，可用 Ctrl+Z 復原。','Page pasted. Press Ctrl+Z to undo.'));
 },true);
})();
