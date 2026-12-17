// Local-only OCR: bounded page image, dedicated cancellable worker, no PDF mutation.
(()=>{
 const $=id=>document.getElementById(id),tr=(zh,en)=>I18N.language==='en'?en:zh;
 const entry=document.createElement('button');entry.id='pe-ocr';entry.type='button';entry.textContent='OCR';entry.dataset.railLabel='OCR';entry.setAttribute('aria-label','OCR');entry.title='OCR';$('layout-edit-rail').insertBefore(entry,$('pe-original-text'));
 const dialog=document.createElement('dialog');dialog.id='ocr-dialog';dialog.className='feature-dialog';dialog.setAttribute('aria-label','OCR');dialog.innerHTML='<h2>OCR</h2><p id="ocr-note"></p><div class="ocr-work"><div id="ocr-view"><canvas id="ocr-canvas"></canvas><div id="ocr-region" hidden></div><div id="ocr-line-mark" hidden></div></div><div class="ocr-controls"><label id="ocr-lang-label" for="ocr-lang"></label><select id="ocr-lang"><option value="chi_tra+eng">繁體中文 + English</option><option value="eng">English</option></select><label id="ocr-layout-label" for="ocr-layout"></label><select id="ocr-layout"><option value="3"></option><option value="6" selected></option><option value="11"></option></select><div class="ocr-preview-tools"><button id="ocr-rotate" type="button"></button><span id="ocr-angle"></span></div><p id="ocr-scope"></p><button id="ocr-all" type="button"></button><button id="ocr-run" type="button"></button><button id="ocr-cancel" type="button" disabled></button><p id="ocr-status" role="status"></p><label id="ocr-result-label" for="ocr-result"></label><textarea id="ocr-result" readonly rows="8" maxlength="100000"></textarea><details id="ocr-review" hidden><summary id="ocr-review-title"></summary><p id="ocr-review-note"></p><div id="ocr-lines"></div></details><button id="ocr-copy" type="button" disabled></button><button id="ocr-close" type="button"></button></div></div>';document.body.append(dialog);
 const canvas=$('ocr-canvas');let source=null,region=null,start=null,worker=null,pending=null,serial=0,busy=false,generation=0,ready=false,timeout=null,angle=0,hasResult=false,originalResult='';
 function labels(){$('ocr-review-title').textContent=tr('逐行核對','Review by line');$('ocr-layout-label').textContent=tr('文字排列','Text layout');[...$('ocr-layout').options].forEach((o,i)=>o.textContent=[tr('自動分區（整頁）','Automatic (page)'),tr('單一文字區塊','Single text block'),tr('零散文字','Scattered text')][i]);$('ocr-rotate').textContent=tr('↻ 旋轉預覽','↻ Rotate preview');rotationLabel();$('ocr-note').textContent=tr('可辨識整頁或拖曳框選。變更設定會保留文字，辨識成功後才更新結果。校對僅供複製，關閉即清除，不寫入 PDF。','Recognize a whole page or drag to select a region. Text stays until recognition succeeds. Copy corrections before closing. They are not written to the PDF.');$('ocr-lang-label').textContent=tr('辨識語言','Language');$('ocr-all').textContent=tr('改為整頁','Use whole page');$('ocr-run').textContent=tr('開始辨識','Recognize');$('ocr-cancel').textContent=tr('取消辨識','Cancel OCR');$('ocr-result-label').textContent=tr('辨識結果（可直接校對）','Recognized text (editable)');$('ocr-copy').textContent=tr('複製結果','Copy text');$('ocr-close').textContent=tr('關閉','Close');scope();}
 function scope(){$('ocr-scope').textContent=region?tr('範圍：框選區域','Scope: selected region'):tr('範圍：本頁','Scope: whole page');}
 function invalidate(){clearReview();hasResult=false;originalResult='';$('ocr-result').readOnly=true;$('ocr-result').value='';$('ocr-copy').disabled=true;}
 function corrected(){return hasResult&&$('ocr-result').value!==originalResult;}
 function requestClose(){
  if(corrected()&&!confirm(tr('關閉將清除校對文字。確定關閉？','Closing discards your corrections. Close OCR?')))return;
  dialog.close();
 }
 function retainText(){
  clearReview();
  if(hasResult)$('ocr-result-label').textContent=tr('上次辨識結果（已保留，可校對）','Previous result (retained and editable)');
 }
 function controls(){for(const id of ['ocr-run','ocr-all','ocr-lang','ocr-layout','ocr-rotate'])$(id).disabled=busy||!ready;$('ocr-run').disabled=busy||!ready||!!start||smallRegion();$('ocr-result').readOnly=busy||!hasResult;$('ocr-copy').disabled=busy||!$('ocr-result').value.trim();$('ocr-cancel').disabled=!busy;}
 function terminate(){clearTimeout(timeout);timeout=null;if(worker)worker.terminate();worker=null;if(pending){pending.reject(Error('OCR_CANCELLED'));pending=null;}}
 function cancel(){generation++;terminate();busy=false;controls();$('ocr-status').textContent=tr('已取消，資源已釋放。','Cancelled; resources released.');}
 function cleanup(){generation++;terminate();busy=false;ready=false;source=null;region=start=null;angle=0;canvas.width=canvas.height=0;invalidate();controls();$('ocr-region').hidden=true;}
 function request(action,payload){return new Promise((resolve,reject)=>{if(!worker)return reject(Error('OCR_CANCELLED'));const jobId=String(++serial);pending={jobId,action,resolve,reject};$('ocr-status').textContent=stage(action)+'…';worker.postMessage({workerId:'vulpedit',jobId,action,payload});});}
 function makeWorker(){worker=new Worker('ocr_worker.js');worker.onerror=e=>{e.preventDefault();pending?.reject(Error(e.message||'OCR_WORKER_FAILED'));pending=null;};worker.onmessage=({data})=>{if(!pending||data.jobId!==pending.jobId)return;if(data.status==='progress'){$('ocr-status').textContent=stage(pending.action)+' '+Math.round(Math.max(0,Math.min(1,data.data.progress||0))*100)+'%';return;}const job=pending;pending=null;if(data.status==='resolve')job.resolve(data.data);else job.reject(Error(String(data.data)));};}
 async function run(){if(busy||!ready||!source||start||smallRegion())return;const token=++generation;busy=true;controls();const cut=document.createElement('canvas');let png;try{const box=region||{x:0,y:0,width:1,height:1};cut.width=Math.max(1,Math.round(box.width*canvas.width));cut.height=Math.max(1,Math.round(box.height*canvas.height));if(cut.width<12||cut.height<12)throw Error('OCR_REGION_SMALL');cut.getContext('2d').drawImage(canvas,box.x*canvas.width,box.y*canvas.height,box.width*canvas.width,box.height*canvas.height,0,0,cut.width,cut.height);png=await new Promise(resolve=>cut.toBlob(resolve,'image/png'));if(token!==generation)return;if(!png)throw Error('OCR_IMAGE_FAILED');const bytes=new Uint8Array(await png.arrayBuffer());if(token!==generation)return;makeWorker();timeout=setTimeout(()=>{pending?.reject(Error('OCR_TIMEOUT'));pending=null;worker?.terminate();worker=null;},120000);const base=new URL('vendor/ocr/',location.href).href;await request('load',{options:{lstmOnly:true,corePath:base+'tesseract-core-lstm.wasm.js',logging:false}});await request('loadLanguage',{langs:$('ocr-lang').value,options:{langPath:base,gzip:false,cacheMethod:'none',lstmOnly:true}});await request('initialize',{langs:$('ocr-lang').value,oem:1,config:{}});await request('setParameters',{params:{preserve_interword_spaces:'1',user_defined_dpi:'200',tessedit_pageseg_mode:$('ocr-layout').value}});const data=await request('recognize',{image:bytes,options:{rotateAuto:false},output:{text:true,blocks:true}});if(token!==generation)return;const raw=String(data.text||'');
  if(!raw.trim()){
    $('ocr-status').textContent=tr('沒有辨識到文字。請調整範圍或語言。','No text recognized. Adjust the region or language.');
    return;
  }
  if(corrected()&&!confirm(tr('辨識完成。要用新結果取代校對文字嗎？取消可保留原內容。','Replace your corrections with the new result? Cancel to keep them.'))){
    $('ocr-status').textContent=tr('已保留校對文字。','Your corrections were kept.');
    return;
  }
  const text=raw.slice(0,100000).replace(/[\uD800-\uDBFF]$/,'');
  renderReview(data.blocks,box,cut.width,cut.height);
  hasResult=true;
  $('ocr-result').value=text;
  originalResult=$('ocr-result').value;
  $('ocr-result-label').textContent=tr('辨識結果（可直接校對）','Recognized text (editable)');
  $('ocr-status').textContent=raw.length>text.length
    ?tr('結果超過 10 萬字元，僅保留前段。請縮小範圍分次辨識。','Only the first 100,000 characters are shown. Recognize smaller regions separately.')
    :tr('辨識完成。請核對誤字後再複製。','Recognition complete. Review for errors before copying.');
 }catch(e){if(token===generation)$('ocr-status').textContent=e.message==='OCR_REGION_SMALL'?tr('框選範圍太小，請重新框選。','Selected region is too small.'):e.message==='OCR_TIMEOUT'?tr('辨識超時，請縮小範圍後重試。','OCR timed out. Try a smaller region.'):tr('辨識失敗，原文件未變更。','OCR failed; the document is unchanged.');}finally{cut.width=cut.height=0;png=null;if(token===generation){terminate();busy=false;controls();}}}
 async function open(){if(documentIO.busy||pageEdit.busy)return;if(pageEdit.draft){showToast(tr('請先完成或取消目前文字編輯。','Finish or cancel the current text edit first.'));return;}const pg=getActiveStampPage();if(!pg)return;window.VulpeditOriginalText?.close();cleanup();labels();source=pg;dialog.showModal();const token=++generation,preview=document.createElement('canvas');$('ocr-status').textContent=tr('準備本頁預覽…','Preparing page preview…');try{const size=await getPageNaturalSize(pg),scale=Math.min(200/72,Math.sqrt(6000000/(size.width*size.height)),6000/Math.max(size.width,size.height));await renderPagePreviewToCanvas(pg,preview,Math.max(1,Math.round(size.width*scale)));if(token!==generation)return;await drawStampsOnCanvas(preview,pg);if(token!==generation)return;canvas.width=preview.width;canvas.height=preview.height;canvas.getContext('2d').drawImage(preview,0,0);ready=true;controls();$('ocr-status').textContent=tr('可辨識本頁，或在預覽上拖曳框選。','Recognize the page or drag over the preview to select a region.');}catch{if(token===generation)$('ocr-status').textContent=tr('無法準備預覽，請重新開啟。','Unable to prepare preview. Reopen OCR.');}finally{preview.width=preview.height=0;}}
 function point(e){const b=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))};}
 function paintRegion(){const r=$('ocr-region');r.hidden=!region;if(region)Object.assign(r.style,{left:region.x*100+'%',top:region.y*100+'%',width:region.width*100+'%',height:region.height*100+'%'});scope();}
 // Line boxes refer to the recognized preview, not corrected text or PDF coordinates.
 function clearReview(){
  $('ocr-review').hidden=true;$('ocr-review').open=false;
  $('ocr-lines').replaceChildren();$('ocr-line-mark').hidden=true;
 }
 function renderReview(blocks,box,width,height){
  clearReview();if(!Array.isArray(blocks))return;
  const fragment=document.createDocumentFragment();let count=0,visited=0,limited=false;
  outer:for(const block of blocks){
   if(++visited>5000){limited=true;break;}
   if(!Array.isArray(block?.paragraphs))continue;
   for(const paragraph of block.paragraphs){
    if(++visited>5000){limited=true;break outer;}
    if(!Array.isArray(paragraph?.lines))continue;
    for(const line of paragraph.lines){
     if(++visited>5000||count>=500){limited=true;break outer;}
     const b=line?.bbox,text=typeof line?.text==='string'?line.text.trim().slice(0,2000):'';
     if(!text||!b||![b.x0,b.y0,b.x1,b.y1].every(Number.isFinite))continue;
     const x0=Math.max(0,b.x0),y0=Math.max(0,b.y0),x1=Math.min(width,b.x1),y1=Math.min(height,b.y1);
     if(x1<=x0||y1<=y0)continue;
     const rect={x:box.x+x0/width*box.width,y:box.y+y0/height*box.height,width:(x1-x0)/width*box.width,height:(y1-y0)/height*box.height};
     const button=document.createElement('button');button.type='button';button.textContent=(++count)+'. '+text;button.setAttribute('aria-pressed','false');
     button.onclick=()=>{
      if(busy||!hasResult)return;
      for(const item of $('ocr-lines').children)item.setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');const mark=$('ocr-line-mark');
      Object.assign(mark.style,{left:rect.x*100+'%',top:rect.y*100+'%',width:rect.width*100+'%',height:rect.height*100+'%'});
      mark.hidden=false;mark.scrollIntoView({block:'nearest',inline:'nearest'});
     };
     fragment.append(button);
    }
   }
  }
  $('ocr-lines').append(fragment);$('ocr-review').hidden=!count;
  $('ocr-review-note').textContent=tr('點選一行，在預覽標出位置。清單保留原始辨識內容；上方校對不會改動此清單或 PDF。','Select a line to locate it in the preview. This list keeps the original OCR output; corrections above do not change the list or PDF.')+(limited?tr(' 行數過多，僅顯示部分結果；請縮小範圍分次核對。',' Only part of the line list is shown. Review smaller regions separately.'):'');
 }
 $('ocr-review').addEventListener('toggle',()=>{if(!$('ocr-review').open){$('ocr-line-mark').hidden=true;for(const item of $('ocr-lines').children)item.setAttribute('aria-pressed','false');}});
 function smallRegion(){return !!region&&(region.width*canvas.width<12||region.height*canvas.height<12);}
 function rotationLabel(){$('ocr-angle').textContent=angle+'°';$('ocr-angle').title=tr('只旋轉辨識預覽，原頁不變','Only the OCR preview rotates; the PDF stays unchanged');}
 function stage(action){return ({load:tr('載入本機引擎','Loading local engine'),loadLanguage:tr('載入內建語言','Loading bundled languages'),initialize:tr('初始化辨識','Initializing OCR'),setParameters:tr('設定文字排列','Setting text layout'),recognize:tr('辨識文字','Recognizing text')})[action]||tr('處理中','Processing');}
 function rotate(){
  if(!ready||busy||start)return;
  const rotated=document.createElement('canvas');
  try{rotated.width=canvas.height;rotated.height=canvas.width;const ctx=rotated.getContext('2d');ctx.translate(rotated.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(canvas,0,0);canvas.width=rotated.width;canvas.height=rotated.height;canvas.getContext('2d').drawImage(rotated,0,0);angle=(angle+90)%360;region=null;retainText();paintRegion();rotationLabel();controls();$('ocr-status').textContent=tr('已旋轉辨識預覽，請重新框選或辨識。原頁未變更。','OCR preview rotated. Select a region or recognize again; the PDF is unchanged.');}
  finally{rotated.width=rotated.height=0;}
 }
 canvas.onpointerdown=e=>{if(!ready||busy||e.button!==0)return;e.preventDefault();start=point(e);region={...start,width:0,height:0};retainText();paintRegion();controls();canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{if(!start)return;const b=point(e);region={x:Math.min(start.x,b.x),y:Math.min(start.y,b.y),width:Math.abs(start.x-b.x),height:Math.abs(start.y-b.y)};paintRegion();};
 canvas.onpointerup=e=>{if(!start)return;canvas.onpointermove(e);start=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);paintRegion();controls();$('ocr-status').textContent=smallRegion()?tr('範圍太小，請重新框選或明確選擇「改為整頁」。','Region too small. Draw again or choose Use whole page.'):tr('已框選範圍，可開始辨識。','Region selected. Ready to recognize.');};
 canvas.onpointercancel=()=>{start=null;region={x:0,y:0,width:0,height:0};paintRegion();controls();$('ocr-status').textContent=tr('框選已中斷，請重新框選或選擇整頁。','Selection interrupted. Select a region again or choose the whole page.');};
 $('ocr-all').onclick=()=>{region=null;retainText();paintRegion();controls();$('ocr-status').textContent=tr('將辨識整頁預覽。','Ready to recognize the whole preview.');};for(const id of ['ocr-lang','ocr-layout'])$(id).onchange=()=>{retainText();controls();$('ocr-status').textContent=tr('設定已變更，請重新辨識。','Settings changed. Recognize again.');};$('ocr-rotate').onclick=rotate;$('ocr-result').oninput=()=>{controls();$('ocr-status').textContent=tr('校對內容僅用於複製，不會改寫 PDF。','Corrections are for copying only; the PDF is unchanged.');};$('ocr-run').onclick=run;$('ocr-cancel').onclick=cancel;$('ocr-close').onclick=requestClose;dialog.addEventListener('cancel',e=>{e.preventDefault();if(busy)cancel();else requestClose();});dialog.addEventListener('close',cleanup);
 $('ocr-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('ocr-result').value);$('ocr-status').textContent=tr('已複製辨識結果。','OCR text copied.');}catch{$('ocr-result').focus();$('ocr-result').select();$('ocr-status').textContent=tr('請按 Ctrl+C 複製。','Press Ctrl+C to copy.');}};
 document.addEventListener('keydown',e=>{if(!dialog.open)return;e.stopImmediatePropagation();if(e.key==='Escape'){e.preventDefault();if(busy)cancel();else requestClose();}},true);
 document.addEventListener('paste',e=>{if(dialog.open){e.stopImmediatePropagation();if(e.target!==$('ocr-result'))e.preventDefault();}},true);
 new MutationObserver(()=>{if(dialog.open&&!$('stamp-overlay').classList.contains('show'))dialog.close();}).observe($('stamp-overlay'),{attributes:true,attributeFilter:['class']});
 entry.onclick=open;labels();window.VulpeditOCR={open,cancel,get pendingChanges(){return dialog.open&&corrected();},get busy(){return busy;},get workerActive(){return !!worker;}};
})();
