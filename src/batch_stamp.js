/* Local batch stamping. Rotations are baked into only the transparent stamp image,
   so existing display/export/crop paths share exactly the same geometry. */
(() => {
 const D=document, mm=72/25.4;
 const dialog=D.createElement('dialog');dialog.id='batch-stamp-dialog';
 dialog.innerHTML=`<header><h2 data-bt="蓋章|Stamp"></h2><button id="bt-help" data-bt="使用教學|Guide"></button><button id="bt-close" data-bt="關閉|Close"></button></header>
 <section id="bt-guide" hidden><h3 data-bt="使用教學|Guide"></h3><ol><li data-bt="選擇圖片或 PDF 印章與套用範圍。|Choose an image or PDF stamp and target pages."></li><li data-bt="拖曳印章右下角調整大小；隨機模式可直接框選範圍。|Drag the stamp’s bottom-right handle to resize; draw an area in random mode."></li><li data-bt="產生預覽，切換頁面檢查，再套用；不滿意可一次復原整批。|Generate a preview, inspect pages, then apply. Undo removes the entire batch."></li></ol><p data-bt="隨機位置不會在套用時改變。邊界檢查不會避開文件中的文字。|Applying preserves the preview. Boundary checks do not avoid document text."></p><button id="bt-guide-done" data-bt="了解／略過教學|Got it / Skip"></button></section>
 <div class="bt-body"><section class="bt-preview"><label data-bt="預覽頁面|Preview page"></label><select id="bt-page" aria-label="Preview page"></select><canvas id="bt-canvas"></canvas><p id="bt-status" role="status" aria-live="polite"></p></section>
 <section class="bt-settings"><label><span data-bt="印章來源|Stamp source"></span><input id="bt-file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"></label><span id="bt-source"></span>
 <label id="bt-pdf-choice" hidden><span data-bt="PDF 印章頁|PDF stamp page"></span><select id="bt-pdf-page"></select></label><p id="bt-pdf-note" class="bt-tip" hidden data-bt="PDF 印章保留向量；此版不提供額外旋轉，可使用固定或隨機位置。|PDF stamps retain vectors; additional rotation is unavailable in this version. Fixed and random positions are supported."></p>
 <label><span data-bt="套用範圍|Apply to"></span><select id="bt-scope"><option value="choose" data-bt="請選擇範圍|Choose pages"></option><option value="current" data-bt="目前編輯頁|Current editing page"></option><option value="selected" data-bt="已選頁面|Selected pages"></option><option value="others" data-bt="其他頁面（不改原頁）|Other pages (keep original)"></option><option value="all" data-bt="全部頁面|All pages"></option><option value="range" data-bt="指定頁碼|Page range"></option></select></label>
 <label id="bt-range-row" hidden><span data-bt="指定頁碼|Page range"></span><input id="bt-pages" placeholder="1,3-5"></label><p id="bt-scope-summary" aria-live="polite"></p>
 <p><span data-bt="印章縮放|Stamp scale"></span> <output id="bt-scale">100%</output></p><input id="bt-scale-slider" type="range" min="0.1" max="300" step="0.1" value="100" aria-label="印章縮放 / Stamp scale" disabled><p class="bt-tip" data-bt="拖曳印章本體定位（固定位置），右下角或拉桿調整大小；100% 為初始大小。|Drag the stamp to set a fixed position; use the corner or slider to resize. 100% is the initial size."></p>
 <label><span data-bt="位置|Position"></span><select id="bt-mode"><option value="fixed" data-bt="固定位置|Fixed position"></option><option value="random" data-bt="範圍內隨機|Random within area"></option></select></label>
 <div id="bt-fixed"><label><span data-bt="定位角落|Anchor corner"></span><select id="bt-anchor"><option value="br" data-bt="右下|Bottom right"></option><option value="bl" data-bt="左下|Bottom left"></option><option value="tr" data-bt="右上|Top right"></option><option value="tl" data-bt="左上|Top left"></option></select></label>
 <label><span data-bt="距左右邊 mm|Horizontal margin (mm)"></span><input id="bt-x" type="number" min="0" value="15"></label><label><span data-bt="距上下邊 mm|Vertical margin (mm)"></span><input id="bt-y" type="number" min="0" value="15"></label></div>
 <div id="bt-area" hidden><button id="bt-draw-area" type="button" aria-pressed="false" data-bt="框選隨機範圍|Draw random area"></button><p class="bt-tip" data-bt="按下框選後，在頁面上拖曳矩形。各頁依相同比例套用範圍。|Click Draw, then drag a rectangle on the page. The area scales proportionally on each page."></p></div>
 <label><span data-bt="擺動角度|Rotation"></span><select id="bt-angle-mode"><option value="none" data-bt="不擺動|None"></option><option value="fixed" data-bt="固定角度|Fixed angle"></option><option value="random" data-bt="微幅隨機|Random angle"></option></select></label>
 <div id="bt-angles" hidden><label><span data-bt="角度／最小角度 °|Angle / minimum °"></span><input id="bt-min" type="number" min="-180" max="180" value="-5"></label><label id="bt-max-label"><span data-bt="最大角度 °|Maximum °"></span><input id="bt-max" type="number" min="-180" max="180" value="5"></label></div>
 <button id="bt-preview" data-bt="產生預覽／重新隨機|Preview / Randomize"></button><button id="bt-apply" class="primary" disabled data-bt="套用至文件|Apply to document"></button>
 </section></div>`;
 D.body.append(dialog);
 const $=id=>D.getElementById('bt-'+id),lang=(zh,en)=>I18N.language==='en'?en:zh;
 let source=null,original=null,plan=null,revision=0,token=0,busy=false,previewToken=0;
 let sourceImage=null,baseWidth=0,stampWidth=0,view=null,box=null,gesture=null,drawing=false,sampleOrigin=null;
 let selectedPages=[],currentIndex=null,openedPages=null,sourcePdf=null,pdfFile=null,sourceOwner=null;
 let range={left:.05,right:.95,top:.65,bottom:.95};
 function scaleLabel(){const percent=baseWidth?Math.round(stampWidth/baseWidth*1000)/10:100;$('scale').value=percent+'%';const slider=$('scale-slider');slider.disabled=!view||!sourceImage||!baseWidth||busy;let max=300;try{if(view&&sourceImage&&baseWidth)max=Math.max(.1,Math.floor(fitWidth(view.size)/baseWidth*1000)/10);}catch(_){}slider.max=Math.max(max,percent);slider.value=percent;slider.setAttribute('aria-valuetext',percent+'%');}
 $('scale-slider').addEventListener('input',()=>{if(!view||!sourceImage||busy)return;const percent=Number($('scale-slider').value);invalidate();stampWidth=baseWidth*percent/100;limitWidth();paint();});
 function areaFor(size,random){if(random)return {x:size.width*range.left,y:size.height*(1-range.bottom),w:size.width*(range.right-range.left),h:size.height*(range.bottom-range.top)};const dx=number('x',0,1000)*mm,dy=number('y',0,1000)*mm,a=$('anchor').value;return {x:a.endsWith('r')?0:dx,y:a.startsWith('t')?0:dy,w:size.width-dx,h:size.height-dy};}
 // Worst rotated envelope across the entire angle interval, not just one sample.
 function factors(ratio,low,high){const angles=[low,high];for(let k=-4;k<=4;k++){for(const a of [Math.atan(ratio)*180/Math.PI,Math.atan(1/ratio)*180/Math.PI])for(const sign of [-1,1]){const t=k*90+sign*a;if(t>=low&&t<=high)angles.push(t);}}return angles.reduce((v,a)=>{const r=a*Math.PI/180,c=Math.abs(Math.cos(r)),s=Math.abs(Math.sin(r));return {w:Math.max(v.w,c+ratio*s),h:Math.max(v.h,s+ratio*c)};},{w:0,h:0});}
 function angles(){const mode=$('angle-mode').value,low=mode==='none'?0:number('min',-180,180),high=mode==='random'?number('max',-180,180):low;if(low>high)throw Error(lang('最小角度不可大於最大角度。','Minimum angle exceeds maximum.'));return {low,high};}
 function fitWidth(size){const area=areaFor(size,$('mode').value==='random'),{low,high}=angles(),f=factors(sourceImage.height/sourceImage.width,low,high);return Math.max(0,Math.min((area.w-1)/f.w,(area.h-1)/f.h));}
 function limitWidth(){if(!view||!sourceImage)return;try{const max=fitWidth(view.size);if(max>=1)stampWidth=Math.min(stampWidth,max);scaleLabel();}catch(_){} }

 const labels=()=>dialog.querySelectorAll('[data-bt]').forEach(e=>{const [zh,en]=e.dataset.bt.split('|');e.textContent=lang(zh,en);});
 function message(zh,en){$('status').textContent=lang(zh,en);}
 function controls(){ $('range-row').hidden=$('scope').value!=='range';$('angle-mode').disabled=!!sourcePdf;if(sourcePdf)$('angle-mode').value='none';$('pdf-note').hidden=!sourcePdf;try{const n=pages().length;$('scope-summary').textContent=lang(`將套用至 ${n} 頁`,`Will apply to ${n} pages`);$('apply').textContent=lang(`套用至 ${n} 頁`,`Apply to ${n} pages`);}catch(e){$('scope-summary').textContent=e.message;$('apply').textContent=lang('套用','Apply');}  $('fixed').hidden=$('mode').value!=='fixed';$('area').hidden=$('mode').value!=='random';$('angles').hidden=$('angle-mode').value==='none';$('max-label').hidden=$('angle-mode').value!=='random'; }
 function invalidate(){token++;plan=null;$('apply').disabled=true;message('設定已變更，請重新產生預覽。','Settings changed. Generate a new preview.');controls();paint();}
 function close(){token++;previewToken++;gesture=null;drawing=false;$('draw-area').setAttribute('aria-pressed','false');$('canvas').style.cursor='default';dialog.close();}
 function guideDone(){ $('guide').hidden=true;try{localStorage.setItem('vulpedit.batch-guide.v1','seen');}catch(_){} }
 $('guide-done').onclick=guideDone;$('help').onclick=()=>{$('guide').hidden=false;};$('close').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 // Keep existing global editor shortcuts/paste handlers outside this modal.
 dialog.addEventListener('keydown',e=>e.stopPropagation());dialog.addEventListener('paste',e=>e.stopPropagation());
 dialog.querySelectorAll('input:not([type=file]):not([type=range]),.bt-settings select').forEach(el=>el.addEventListener('input',()=>{invalidate();limitWidth();paint();}));
 function number(id,min,max){const raw=$(id).value,n=Number(raw);if(!raw.trim()||!Number.isFinite(n)||n<min||n>max)throw Error(lang('請檢查數值：','Check value: ')+id);return n;}
 function pages(){const mode=$('scope').value;let indices;if(mode==='all')indices=state.mainPages.map((_,i)=>i);else if(mode==='selected')indices=selectedPages;else if(mode==='current')indices=currentIndex===null?[]:[currentIndex];else if(mode==='others')indices=currentIndex===null?[]:state.mainPages.map((_,i)=>i).filter(i=>i!==currentIndex);else if(mode==='range'){const raw=$('pages').value.trim();if(!raw)throw Error(lang('請輸入指定頁碼；留空不會套用全部。','Enter a page range; blank does not mean all.'));const set=new Set();for(const p of raw.split(/[,，、]/)){const m=p.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw Error(lang('頁碼格式無效。','Invalid page range.'));const a=+m[1],b=+(m[2]||m[1]);if(a<1||b<a||b>state.mainPages.length)throw Error(lang('頁碼超出範圍或順序錯誤。','Out-of-range or reversed pages.'));for(let i=a;i<=b;i++)set.add(i-1);}indices=[...set].sort((a,b)=>a-b);}else throw Error(lang('請明確選擇套用範圍。','Choose which pages to stamp.'));if(!indices.length)throw Error(lang('此範圍沒有可套用的頁面。','No pages in this scope.'));return indices;}
 async function open(useCurrent=false,scope=null){
  if(documentIO.busy||pageEdit.busy||!state.mainPages.length){showToast(lang('請先開啟主 PDF。','Open a main PDF first.'));return;}
  const selected=useCurrent?getActiveStamp():null;
  if(useCurrent&&(!selected||!['image','pdf_page'].includes(selected.type)||selected.content)){showToast(lang('請先選取一個圖片或 PDF 印章。','Select an image or PDF stamp first.'));return;}
  openedPages=state.mainPages;revision=editRevision;selectedPages=[...state.selectedMain].sort((a,b)=>a-b);currentIndex=D.getElementById('stamp-overlay').classList.contains('show')?stampEditor.pageIndex:null;
  const owner=state.mainPages[0]?.pdfBytes||state.mainPages[0]?.imageDataUrl;if(sourceOwner!==owner){source=null;sourceImage=null;sourcePdf=null;pdfFile=null;$('source').textContent='';$('pdf-choice').hidden=true;}sourceOwner=owner;
  $('scope').value=scope||(useCurrent?'others':selectedPages.length?'selected':'choose');$('pages').value='';
  for(const value of ['current','others'])$('scope').querySelector(`[value="${value}"]`).disabled=currentIndex===null;
  $('scope').querySelector('[value="selected"]').disabled=!selectedPages.length;
  view=null;box=null;sampleOrigin=null;$('canvas').setAttribute('aria-busy','true');$('canvas').getContext('2d').clearRect(0,0,$('canvas').width,$('canvas').height);labels();invalidate();dialog.showModal();$('guide').hidden=false;try{$('guide').hidden=localStorage.getItem('vulpedit.batch-guide.v1')==='seen';}catch(_){}
  if(selected){sourcePdf=selected.type==='pdf_page'?cloneStamp(selected):null;pdfFile=null;$('pdf-choice').hidden=true;const ticket=token;const data=await renderStampImageDataUrl(selected);if(ticket!==token||!dialog.open)return;source=data;$('mode').value='fixed';$('angle-mode').value='none';const size=stampEditor.pageSize,right=size.width-selected.x-selected.width,top=size.height-selected.y-selected.height;const useRight=right<selected.x,useTop=top<selected.y;$('anchor').value=(useTop?'t':'b')+(useRight?'r':'l');$('x').value=(Math.max(0,useRight?right:selected.x)/mm).toFixed(4);$('y').value=(Math.max(0,useTop?top:selected.y)/mm).toFixed(4);controls();original={pageId:getActiveStampPage().id,stampId:selected.id};sourceImage=await loadImage(source);baseWidth=stampWidth=selected.width;scaleLabel();$('source').textContent=selected.sourceName||lang('目前圖片印章','Current image stamp');}
  else original=null;
  $('page').replaceChildren(...state.mainPages.map((_,i)=>{const o=D.createElement('option');o.value=i;o.textContent=lang(`第 ${i+1} 頁`,`Page ${i+1}`);return o;}));
  await preview();
 }
 $('file').onchange=async()=>{invalidate();const file=$('file').files[0];if(!file)return;source=null;sourceImage=null;sourcePdf=null;pdfFile=null;original=null;sampleOrigin=null;$('source').textContent='';$('pdf-choice').hidden=true;controls();paint();const ticket=token;try{if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){if(file.size>40000000)throw Error(lang('PDF 印章超過 40 MB。','PDF stamp exceeds 40 MB.'));const bytes=new Uint8Array(await file.arrayBuffer()),pdf=await loadLocalPdf(bytes.slice()).promise;let count;try{count=pdf.numPages;}finally{await pdf.loadingTask.destroy();}if(ticket!==token||!dialog.open)return;pdfFile={bytes,name:file.name,count};$('pdf-page').replaceChildren(...Array.from({length:count},(_,i)=>{const o=D.createElement('option');o.value=i;o.textContent=String(i+1);return o;}));$('pdf-choice').hidden=false;await loadPdfStamp(ticket);return;}sourcePdf=null;pdfFile=null;$('pdf-choice').hidden=true;controls();if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error(lang('請選 PNG、JPEG 或 WebP。','Choose PNG, JPEG or WebP.'));const data=await importImageData(file),im=await loadImage(data);if(im.width*im.height>24000000)throw Error(lang('圖片超過 2400 萬像素。','Image exceeds 24 megapixels.'));if(ticket!==token)return;source=data;sourceImage=im;original=null;sampleOrigin=null;const size=view?.size||await getPageNaturalSize(state.mainPages[0]);baseWidth=stampWidth=Math.min(size.width*.22,size.height*.22*im.width/im.height);limitWidth();scaleLabel();$('source').textContent=file.name;await preview();}catch(e){if(ticket!==token||!dialog.open)return;source=null;sourceImage=null;sourcePdf=null;pdfFile=null;$('pdf-choice').hidden=true;controls();$('status').textContent=e.message;}};
 async function assertPdfSource(st){
  if(st.flipX||st.flipY)throw Error(lang('翻轉的 PDF 印章暫不支援批次套用；請使用未翻轉的 PDF 或圖片。','Batch stamping does not yet support flipped PDF stamps. Use an unflipped PDF or image.'));
  const pdf=await loadLocalPdf(st.pdfBytes.slice()).promise;
  try{const p=await pdf.getPage(st.pageIndex+1);if(p.rotate%360!==0||p.userUnit!==1||p.view[0]!==0||p.view[1]!==0)throw Error(lang('此 PDF 印章含旋轉、特殊原點或比例，暫不支援批次套用；請改用圖片印章。','This PDF stamp has rotation, a special origin or scale. Use an image stamp for this layout.'));if((await p.getAnnotations()).length)throw Error(lang('此 PDF 印章含註解或表單，暫不支援批次套用；請改用圖片印章。','This PDF stamp contains annotations or forms. Use an image stamp instead.'));}finally{await pdf.loadingTask.destroy();}
 }
 async function loadPdfStamp(ticket){const file=pdfFile,index=Number($('pdf-page').value),pg={sourceType:'main_pdf',pdfBytes:file.bytes,pageIndex:index};source=null;sourceImage=null;sourcePdf=null;original=null;await assertPdfSource({pdfBytes:file.bytes,pageIndex:index});const size=await getPageNaturalSize(pg),data=await renderPdfPageToDataUrl(file.bytes,index,900),im=await loadImage(data);if(ticket!==token||!dialog.open)return;source=data;sourceImage=im;sourcePdf={type:'pdf_page',pdfBytes:file.bytes,pageIndex:index,pageCount:file.count,previewDataUrl:data,naturalW:size.width,naturalH:size.height,sourceName:file.name+' #'+(index+1),flipX:false,flipY:false,crop:{l:0,t:0,r:0,b:0}};const target=view?.size||await getPageNaturalSize(state.mainPages[0]);if(ticket!==token)return;baseWidth=stampWidth=Math.min(target.width*.22,target.height*.22*size.width/size.height);$('angle-mode').value='none';$('source').textContent=sourcePdf.sourceName;controls();limitWidth();await preview();}
 $('pdf-page').onchange=async()=>{invalidate();const ticket=token;try{await loadPdfStamp(ticket);}catch(e){if(ticket!==token||!dialog.open)return;source=null;sourceImage=null;sourcePdf=null;controls();paint();$('status').textContent=e.message;}};
 function rotatedImage(im,width,angle){
  const height=width*im.height/im.width,rad=angle*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
  const w=width*c+height*s,h=width*s+height*c;
  const scale=Math.min(3,1600/Math.max(w,h));const canvas=D.createElement('canvas');canvas.width=Math.max(1,Math.ceil(w*scale));canvas.height=Math.max(1,Math.ceil(h*scale));
  const x=canvas.getContext('2d');x.translate(canvas.width/2,canvas.height/2);x.rotate(rad);x.drawImage(im,-width*scale/2,-height*scale/2,width*scale,height*scale);
  return {data:canvas.toDataURL('image/png'),width:canvas.width/scale,height:canvas.height/scale,pixelW:canvas.width,pixelH:canvas.height};
 }
 $('preview').onclick=async()=>{
  if(busy)return;invalidate();const ticket=token;busy=true;$('preview').disabled=true;
  try{
   if(!source)throw Error(lang('請先選擇圖片或 PDF 印章。','Choose an image or PDF stamp first.'));
   if(state.mainPages!==openedPages||editRevision!==revision)throw Error(lang('文件已變更，請重新開啟蓋章。','Document changed; reopen Stamp.'));const indices=pages(),im=await loadImage(source),random=$('mode').value==='random',am=$('angle-mode').value;
   const low=am==='none'?0:number('min',-180,180),high=am==='random'?number('max',-180,180):low;if(low>high)throw Error(lang('最小角度不可大於最大角度。','Minimum angle exceeds maximum.'));
   if(!stampWidth)throw Error(lang('請重新載入印章。','Reload the stamp image.'));
   const dx=random?0:number('x',0,1000)*mm,dy=random?0:number('y',0,1000)*mm,anchor=$('anchor').value;
   const requestedWidth=stampWidth;const result=[],cache=new Map(),sizes=new Map();let pixels=0;revision=editRevision;
   for(const i of indices){if(ticket!==token||!dialog.open)return;const size=await getPageNaturalSize(state.mainPages[i]);sizes.set(i,size);stampWidth=Math.min(stampWidth,fitWidth(size));}
   if(stampWidth<1){stampWidth=requestedWidth;scaleLabel();throw Error(lang('範圍太小，請重新框選較大的範圍。','Area too small. Draw a larger area.'));}
   const width=stampWidth;scaleLabel();paint();
   for(const i of indices){
    if(ticket!==token||!dialog.open)return;
    message(`正在準備第 ${i+1} 頁…`,`Preparing page ${i+1}…`);
    const pg=state.mainPages[i],size=sizes.get(i),angle=am==='random'?Math.round((low+Math.random()*(high-low))*100)/100:low;
    if(!cache.has(angle)){const image=sourcePdf?{data:source,width,height:width*im.height/im.width,pixelW:im.width,pixelH:im.height}:rotatedImage(im,width,angle);pixels+=image.pixelW*image.pixelH;if(pixels>48000000)throw Error(lang('本批次圖片過大，請減少頁數、印章大小或使用固定角度。','Batch image budget exceeded. Reduce pages or stamp size, or use a fixed angle.'));cache.set(angle,image);}const image=cache.get(angle);
    const area=areaFor(size,random);
    if(image.width>area.w||image.height>area.h)throw Error(lang(`第 ${i+1} 頁放不下印章，請縮小圖片或擴大範圍。`,`Stamp does not fit page ${i+1}. Reduce size or expand the area.`));
    const x=random?area.x+Math.random()*(area.w-image.width):anchor.endsWith('r')?size.width-dx-image.width:dx;
    const y=random?area.y+Math.random()*(area.h-image.height):anchor.startsWith('t')?size.height-dy-image.height:dy;
    result.push({index:i,pageId:pg.id,area,stamp:{id:uid(),type:'image',sourceName:lang('批次印章','Batch stamp'),imageDataUrl:image.data,naturalW:image.pixelW,naturalH:image.pixelH,width:image.width,height:image.height,x,y,flipX:false,flipY:false,crop:{l:0,t:0,r:0,b:0},batchAngle:angle}});
   }
   if(sourcePdf){await assertPdfSource(sourcePdf);for(const r of result)r.stamp={...cloneStamp(sourcePdf),id:r.stamp.id,width:r.stamp.width,height:r.stamp.height,x:r.stamp.x,y:r.stamp.y,batchAngle:0};const candidates=state.mainPages.map((p,i)=>{const r=result.find(r=>r.index===i);return r?{...p,stamps:[...(p.stamps||[]).filter(s=>!(original?.pageId===p.id&&s.id===original.stampId)),r.stamp]}:p;});const out=await PDFLib.PDFDocument.create(),cache=new Map();for(const p of candidates)await appendPageToPdfDocument(out,p,cache);await saveEditedPdf(out,candidates);}
   if(ticket!==token||!dialog.open)return;plan=result;$('page').replaceChildren(...result.map((r)=>{const o=D.createElement('option');o.value=r.index;o.textContent=lang(`第 ${r.index+1} 頁`,`Page ${r.index+1}`);return o;}));await preview();if(ticket===token)$('apply').disabled=false;
  }catch(e){plan=null;$('status').textContent=e.message;}finally{busy=false;$('preview').disabled=false;scaleLabel();}
 };
 async function preview(){const ticket=++previewToken,index=Number($('page').value||0),pg=clonePageForUndo(state.mainPages[index]);if(!pg)return;pg.stamps=(pg.stamps||[]).filter(s=>!(original?.pageId===pg.id&&s.id===original.stampId));const canvas=D.createElement('canvas');const {size}=await renderPagePreviewToCanvas(pg,canvas,650);await drawStampsOnCanvas(canvas,pg);if(ticket!==previewToken||!dialog.open)return;view={canvas,size,index};limitWidth();paint();$('canvas').setAttribute('aria-busy','false');if(plan)message(`預覽完成：${plan.length} 頁。框線與縮放控制僅供預覽。`,`Preview ready: ${plan.length} pages. Guides and resize handle are not exported.`);}
 function paint(){
  if(!view)return;const out=$('canvas');out.width=view.canvas.width;out.height=view.canvas.height;const ctx=out.getContext('2d');ctx.drawImage(view.canvas,0,0);box=null;if(!sourceImage)return;
  try{const size=view.size,scale=out.width/size.width,random=$('mode').value==='random',area=areaFor(size,random);const r=plan?.find(p=>p.index===view.index);const angle=r?r.stamp.batchAngle:angles().low;const f=factors(sourceImage.height/sourceImage.width,angle,angle),w=r?r.stamp.width:stampWidth*f.w,h=r?r.stamp.height:stampWidth*f.h;
   const anchor=$('anchor').value,dx=number('x',0,1000)*mm,dy=number('y',0,1000)*mm;
   const sample=sampleOrigin?.index===view.index?sampleOrigin:null;
   const x=r?r.stamp.x:random&&sample?Math.max(area.x,Math.min(area.x+area.w-w,sample.x)):random?area.x+(area.w-w)/2:anchor.endsWith('r')?size.width-dx-w:dx;
   const y=r?r.stamp.y:random&&sample?Math.max(area.y,Math.min(area.y+area.h-h,size.height-sample.top-h)):random?area.y+(area.h-h)/2:anchor.startsWith('t')?size.height-dy-h:dy;
   ctx.save();ctx.translate((x+w/2)*scale,(size.height-y-h/2)*scale);ctx.rotate(angle*Math.PI/180);ctx.drawImage(sourceImage,-stampWidth*scale/2,-stampWidth*sourceImage.height/sourceImage.width*scale/2,stampWidth*scale,stampWidth*sourceImage.height/sourceImage.width*scale);ctx.restore();
   ctx.strokeStyle='#f48b32';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.strokeRect(area.x*scale,(size.height-area.y-area.h)*scale,area.w*scale,area.h*scale);ctx.setLineDash([]);
   box={x,y:size.height-y-h,w,h};ctx.strokeStyle='#168bb2';ctx.strokeRect(x*scale,box.y*scale,w*scale,h*scale);ctx.fillStyle='#168bb2';ctx.fillRect((x+w)*scale-6,(box.y+h)*scale-6,12,12);
  }catch(e){$('status').textContent=e.message;}
 }
 $('draw-area').onclick=()=>{drawing=!drawing;$('draw-area').setAttribute('aria-pressed',String(drawing));$('canvas').style.cursor=drawing?'crosshair':'default';};
 function point(e){const rect=$('canvas').getBoundingClientRect();return {x:Math.max(0,Math.min(view.size.width,(e.clientX-rect.left)*view.size.width/rect.width)),y:Math.max(0,Math.min(view.size.height,(e.clientY-rect.top)*view.size.height/rect.height))};}
 $('canvas').addEventListener('pointerdown',e=>{
  if(!view||!sourceImage||busy||e.button!==0)return;const p=point(e),rect=$('canvas').getBoundingClientRect(),hit=16*view.size.width/rect.width;
  if(drawing&&$('mode').value==='random')gesture={kind:'area',start:p,range:{...range},width:stampWidth};
  else if(box&&Math.abs(p.x-box.x-box.w)<Math.min(hit,box.w*.3)&&Math.abs(p.y-box.y-box.h)<Math.min(hit,box.h*.3))gesture={kind:'size',start:p,box:{...box},width:stampWidth};
  else if(box&&p.x>=box.x&&p.x<=box.x+box.w&&p.y>=box.y&&p.y<=box.y+box.h)gesture={kind:'move',start:p,box:{...box},width:stampWidth};else return;
  gesture.saved={mode:$('mode').value,anchor:$('anchor').value,x:$('x').value,y:$('y').value,sample:sampleOrigin};
  if(gesture.kind==='move'){$('mode').value='fixed';$('anchor').value='tl';$('x').value=(box.x/mm).toFixed(6);$('y').value=(box.y/mm).toFixed(6);}
  sampleOrigin=gesture.kind==='size'?{index:view.index,x:gesture.box.x,top:gesture.box.y}:null;invalidate();$('canvas').setPointerCapture(e.pointerId);e.preventDefault();
 });
 $('canvas').addEventListener('pointermove',e=>{
  if(!gesture){if(view&&box&&!drawing){const p=point(e),hit=16*view.size.width/$('canvas').getBoundingClientRect().width;$('canvas').style.cursor=Math.abs(p.x-box.x-box.w)<Math.min(hit,box.w*.3)&&Math.abs(p.y-box.y-box.h)<Math.min(hit,box.h*.3)?'nwse-resize':p.x>=box.x&&p.x<=box.x+box.w&&p.y>=box.y&&p.y<=box.y+box.h?'grab':'default';}return;}const p=point(e),g=gesture;
  if(g.kind==='area'){range={left:Math.min(g.start.x,p.x)/view.size.width,right:Math.max(g.start.x,p.x)/view.size.width,top:Math.min(g.start.y,p.y)/view.size.height,bottom:Math.max(g.start.y,p.y)/view.size.height};}
  else if(g.kind==='move'){const {low,high}=angles(),f=factors(sourceImage.height/sourceImage.width,low,high);const x=Math.max(0,Math.min(view.size.width-stampWidth*f.w-1,g.box.x+p.x-g.start.x)),y=Math.max(0,Math.min(view.size.height-stampWidth*f.h-1,g.box.y+p.y-g.start.y));$('x').value=(x/mm).toFixed(6);$('y').value=(y/mm).toFixed(6);$('canvas').style.cursor='grabbing';}
  else {const factor=Math.max(.02,Math.max((p.x-g.box.x)/g.box.w,(p.y-g.box.y)/g.box.h));if($('mode').value==='fixed'){$('anchor').value='tl';$('x').value=(g.box.x/mm).toFixed(4);$('y').value=(g.box.y/mm).toFixed(4);}stampWidth=g.width*factor;limitWidth();scaleLabel();}
  paint();
 });
 function finishGesture(e){if(!gesture)return;const g=gesture;if(e.type==='pointercancel'||(g.kind==='area'&&(range.right-range.left<.01||range.bottom-range.top<.01))){range=g.range||range;stampWidth=g.width;$('mode').value=g.saved.mode;$('anchor').value=g.saved.anchor;$('x').value=g.saved.x;$('y').value=g.saved.y;sampleOrigin=g.saved.sample;controls();}gesture=null;drawing=false;$('draw-area').setAttribute('aria-pressed','false');$('canvas').style.cursor='default';if($('canvas').hasPointerCapture(e.pointerId))$('canvas').releasePointerCapture(e.pointerId);limitWidth();scaleLabel();paint();if(g.kind==='move'&&e.type!=='pointercancel')message('已定位為固定位置，請重新產生預覽後套用。','Fixed position set. Generate a new preview to apply.');}
 $('canvas').addEventListener('pointerup',finishGesture);$('canvas').addEventListener('pointercancel',finishGesture);
 $('page').onchange=()=>preview().catch(e=>{$('status').textContent=e.message;});
 $('apply').onclick=()=>{
  if(!plan||busy||documentIO.busy)return;
  if(state.mainPages!==openedPages||editRevision!==revision||plan.some(r=>state.mainPages[r.index]?.id!==r.pageId)){invalidate();return;}
  snapshotForUndo();for(const r of plan){const pg=state.mainPages[r.index];pg.stamps=(pg.stamps||[]).filter(s=>!(original?.pageId===pg.id&&s.id===original.stampId));pg.stamps.push(cloneStamp(r.stamp));invalidateStampPage(pg);}
  const count=plan.length,changed=plan.map(r=>r.index);close();plan=null;original=null;refreshMainThumbs(changed);updateToolbar();updateUndoBtn();refreshSessionState();if(D.getElementById('stamp-overlay').classList.contains('show'))renderStampEditor();showToast(lang(`已套用至 ${count} 頁，可一次復原整批。`,`Applied to ${count} pages. Undo removes this batch.`));
 };
 const entry=D.createElement('button');entry.id='btn-batch-stamp';entry.type='button';entry.onclick=()=>open();D.getElementById('layout-rail').insertBefore(entry,D.getElementById('layout-spacer'));
 const shortcut=D.createElement('button');shortcut.id='btn-batch-current';shortcut.onclick=()=>open(true);D.getElementById('layout-objects').append(shortcut);
 const positionEntry=()=>{const modern=D.body.classList.contains('layout-modern');const parent=modern?D.getElementById('layout-rail'):D.getElementById('toolbar');if(entry.parentElement!==parent){if(modern)parent.insertBefore(entry,D.getElementById('layout-spacer'));else parent.insertBefore(entry,D.getElementById('btn-save').parentElement);}entry.textContent=lang('蓋章','Stamp');entry.dataset.railLabel=entry.textContent;shortcut.textContent=lang('套用至其他頁…','Apply to other pages…');};
 function sync(){if(!state.mainPages.length){token++;previewToken++;source=null;sourceImage=null;sourcePdf=null;pdfFile=null;original=null;plan=null;sourceOwner=null;openedPages=null;view=null;box=null;$('source').textContent='';$('file').value='';$('pdf-choice').hidden=true;if(dialog.open)dialog.close();}const st=getActiveStamp(),eligible=!!st&&!st.content&&['image','pdf_page'].includes(st.type);shortcut.hidden=!eligible;shortcut.disabled=!eligible||documentIO.busy||pageEdit.busy;const parent=st?.type==='image'?D.getElementById('ip-actions'):D.getElementById('layout-objects');if(parent&&shortcut.parentElement!==parent)parent.append(shortcut);const n=state.selectedMain.size,b=D.getElementById('btn-stamp');b.textContent=lang(`蓋章到選取的 ${n} 頁`,`Stamp ${n} selected pages`);b.title=lang('使用相同蓋章工具並帶入選取範圍','Open Stamp with the selected pages');entry.disabled=!state.mainPages.length;}
 window.VulpeditStamp={open,sync};new MutationObserver(sync).observe(D.getElementById('stamp-page-wrap'),{childList:true});
 new MutationObserver(positionEntry).observe(D.body,{attributes:true,attributeFilter:['class']});new MutationObserver(()=>{positionEntry();labels();controls();sync();}).observe(D.documentElement,{attributes:true,attributeFilter:['lang']});positionEntry();labels();controls();sync();
})();
