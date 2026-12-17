/* Tool rail is the only supported layout; existing node listeners are retained. */
(() => {
  const $ = s => document.querySelector(s);
  const make = (tag,id,parent) => {const el=document.createElement(tag);el.id=id;parent.append(el);return el;};
  const rail=make('nav','layout-rail',document.body);
  rail.setAttribute('aria-label','Document tools');
  const settings=make('div','layout-settings',document.body);settings.hidden=true;
  const dock=make('div','layout-dock',document.body);
  const editRail=make('nav','layout-edit-rail',$('#stamp-overlay'));
  const editObjects=make('div','layout-objects',$('#stamp-overlay'));
  const records=[];
  function move(selector,parent){const el=$(selector);records.push({el,parent});}
  move('.vulpedit-brand',rail);move('[data-mv3-action="action-0"]',rail);
  const source=make('button','layout-source',rail);source.type='button';source.setAttribute('aria-controls','right-panel');
  move('#sel-menu-wrap',rail);move('#btn-size',$('#toolbar'));move('#btn-batch-size',rail);
  const spacer=make('div','layout-spacer',rail);
  const settingsButton=make('button','layout-settings-button',rail);settingsButton.type='button';settingsButton.setAttribute('aria-controls','layout-settings');
  move('#btn-about',rail);
  const thumbPreference=make('label','thumbnail-priority-setting',$('#toolbar'));
  thumbPreference.className='theme-control';
  const thumbToggle=make('input','thumbnail-priority-toggle',thumbPreference);thumbToggle.type='checkbox';thumbToggle.checked=viewportThumbPriority;
  const thumbLabel=make('span','thumbnail-priority-label',thumbPreference);
  thumbToggle.addEventListener('change',()=>setViewportThumbPriority(thumbToggle.checked));
  document.querySelectorAll('#toolbar .theme-control').forEach((el,i)=>{el.id ||= 'layout-setting-'+i;move('#'+el.id,settings);});
  move('#left-title',$('#toolbar'));move('#left-count',$('#toolbar'));
  ['#st-sel','#btn-top','#btn-up','#btn-down','#btn-bot','#btn-page-edit','#btn-stamp','#btn-del'].forEach(s=>move(s,dock));
  const editorBrand=make('span','layout-editor-brand',editRail);editorBrand.textContent='Vu.';
  ['#pe-text','#pe-table','#pe-shapes','[data-mv3-action="action-27"]','#pe-paste','#pe-erase','#pe-page-crop','#pe-page-fit'].forEach(s=>move(s,editRail));
  ['#pe-object-copy','#pe-object-back','#pe-object-front','#pe-edit','#btn-stamp-flip-x','#btn-stamp-flip-y','#btn-stamp-crop','#btn-stamp-reset-crop','#btn-stamp-del'].forEach(s=>move(s,editObjects));
  move('#pe-undo',$('#stamp-toolbar'));move('#pe-redo',$('#stamp-toolbar'));move('[data-mv3-action="action-33"]',$('#stamp-toolbar'));
  new ResizeObserver(()=>{document.body.style.setProperty('--layout-source-width',$('#right-panel').getBoundingClientRect().width+'px');}).observe($('#right-panel'));
  let drawer=false;
  try{localStorage.removeItem('vulpedit.layout');}catch(_){}
  const railNames=[['#btn-batch-size','統一尺寸','Page size'],['[data-mv3-action="action-0"]','開啟','Open'],['#layout-source','來源','Sources'],['#btn-selmenu','選取','Select'],['#layout-settings-button','設定','Settings'],['#btn-about','About','About'],['#pe-text','文字','Text'],['#pe-table','表格','Table'],['[data-mv3-action="action-27"]','圖片印章','Image'],['#pe-paste','貼上','Paste'],['#pe-erase','消去','Erase'],['#pe-page-crop','裁切','Crop'],['#pe-page-fit','符合尺寸','Fit page']];
  function labels(){const en=document.documentElement.lang==='en';thumbLabel.textContent=en?'Visible thumbnails first':'優先載入畫面中的縮圖';thumbPreference.title=en?'Keep the current page when resizing; prioritize visible queued pages as you scroll. Turn off for original queue order.':'切換縮圖大小時保留目前頁面，並隨捲動優先處理可見頁面；關閉則恢復原本佇列順序。';railNames.forEach(([s,zh,enText])=>$(s).dataset.railLabel=en?enText:zh);source.textContent=en?'Sources':'來源';settingsButton.textContent=en?'Settings':'設定';}
  function setDrawer(value){drawer=value;document.body.classList.toggle('layout-source-open',drawer);source.setAttribute('aria-expanded',String(drawer));}
  source.addEventListener('click',()=>setDrawer(!drawer));
  settingsButton.addEventListener('click',()=>{settings.hidden=!settings.hidden;settingsButton.setAttribute('aria-expanded',String(!settings.hidden));});
  settingsButton.setAttribute('aria-expanded','false');
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){settings.hidden=true;settingsButton.setAttribute('aria-expanded','false');}});
  document.addEventListener('pointerdown',e=>{if(!settings.contains(e.target)&&!settingsButton.contains(e.target)){settings.hidden=true;settingsButton.setAttribute('aria-expanded','false');}});
  window.syncLayoutInspector = () => {
    const controls=$('#pe-format-controls'),toolbar=$('#pe-text-toolbar');
    const idle=!pageEdit.draft;
    const inRail=pageEdit.draft?.kind==='text' || idle;
    const target=inRail?toolbar:$('#page-content-dialog');
    if(controls.parentElement!==target){if(inRail)target.prepend(controls);else target.insertBefore(controls,$('#pe-table-controls'));}
    controls.querySelectorAll('input,select').forEach(el=>el.disabled=idle);
    $('#pe-text-extras').hidden=!(inRail||pageEdit.draft?.kind==='text');
  };
  function apply(){
    for(const {el,parent} of records)parent.append(el);
    rail.insertBefore(source,$('#sel-menu-wrap'));rail.insertBefore(spacer,$('#btn-about'));rail.insertBefore(settingsButton,$('#btn-about'));$('#toolbar').prepend($('#left-title'),$('#left-count'));$('#left-count').after($('#btn-size'));$('#stamp-toolbar').append($('[data-mv3-action="action-33"]'));
    document.body.classList.add('layout-modern');
    window.syncLayoutInspector();settings.hidden=true;
    window.dispatchEvent(new Event('resize'));
  }
  const selectionObserver=new MutationObserver(()=>{dock.hidden=$('#btn-del').disabled;});
  selectionObserver.observe($('#btn-del'),{attributes:true,attributeFilter:['disabled']});dock.hidden=true;
  new MutationObserver(()=>{if($('#right-count').textContent.trim())setDrawer(true);}).observe($('#right-count'),{childList:true,subtree:true,characterData:true});
  new MutationObserver(labels).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  labels();setDrawer(true);apply();
})();
