// ════════════════════════════════
//  PDF.js
// ════════════════════════════════
// PDF.js ESM initialization is provided by pdf_engine.mjs before window.load.

// ════════════════════════════════
//  全域狀態
// ════════════════════════════════
const state = {
  mainPages:      [],
  selectedMain:   new Set(),
  sourcePages:    [],
  selectedSource: new Map(),   // Map<pageIndex, selectionOrder (1-based)>
  mainFileName:   null,
  sourceFileName: null,
};

const stampEditor = {
  pageIndex: null,
  pageSize: null,
  scale: 1,
  activeStampId: null,
  cropMode: false,
  cropDrag: null,
  cropMove: null,
  cropDraft: null,
  cropDraftStampId: null,
  drag: null,
  resize: null,
};

const undoStack  = [];
const redoStack = [];
const historyRevisions = new WeakMap();
let editRevision=0, revisionSerial=0, exportedRevision=0;
const documentIO={busy:false};
let sessionResetConfirmed=false;
const MAX_UNDO   = 30;
// Rebuildable thumbnail strings only; never evicts document data or undo history.
class ThumbnailCache extends Map {
  constructor(maxEntries=96,maxBytes=16*1024*1024){super();this.maxEntries=maxEntries;this.maxBytes=maxBytes;this.byteSize=0;}
  get(key){if(!super.has(key))return undefined;const value=super.get(key);super.delete(key);super.set(key,value);return value;}
  set(key,value){this.delete(key);const bytes=value.length*2;if(bytes>this.maxBytes)return this;super.set(key,value);this.byteSize+=bytes;while(this.size>this.maxEntries||this.byteSize>this.maxBytes)this.delete(this.keys().next().value);return this;}
  delete(key){if(!super.has(key))return false;this.byteSize-=super.get(key).length*2;return super.delete(key);}
  clear(){super.clear();this.byteSize=0;}
}
const thumbCache = new ThumbnailCache();
const THUMB_RENDER_MAX_ACTIVE = 3;
const thumbRenderQueue = [];
let thumbRenderActive = 0;
const activeThumbJobs = new Set();
let thumbRenderGeneration = 0;
let viewportThumbPriority = true;
try { viewportThumbPriority = localStorage.getItem('vulpedit.viewportThumbnails') !== 'false'; } catch (_) {}
let thumbPumpScheduled = false;
function scheduleThumbPump() {
  if (thumbPumpScheduled) return;
  thumbPumpScheduled = true;
  queueMicrotask(() => { thumbPumpScheduled = false; pumpThumbRenderQueue(); });
}
function setViewportThumbPriority(value) {
  viewportThumbPriority = !!value;
  try { localStorage.setItem('vulpedit.viewportThumbnails', String(viewportThumbPriority)); } catch (_) {}
  scheduleThumbPump();
}
function thumbIsVisible(card) {
  const r = card.getBoundingClientRect();
  const area = card.closest?.('.thumb-area');
  const a = area ? area.getBoundingClientRect() : {top:0,bottom:innerHeight,left:0,right:innerWidth};
  return r.bottom > Math.max(0,a.top) && r.top < Math.min(innerHeight,a.bottom) &&
    r.right > Math.max(0,a.left) && r.left < Math.min(innerWidth,a.right);
}
function captureThumbAnchor(id) {
  const area = document.getElementById(id);
  const card = [...area.querySelectorAll('.thumb-card')].find(thumbIsVisible);
  return card ? {id, index:card.dataset.idx, offset:card.getBoundingClientRect().top-area.getBoundingClientRect().top} : null;
}
function restoreThumbAnchor(anchor) {
  if (!anchor) return;
  const area = document.getElementById(anchor.id);
  const card = area.querySelector(`[data-idx="${anchor.index}"]`);
  if (card) area.scrollTop += card.getBoundingClientRect().top-area.getBoundingClientRect().top-anchor.offset;
}

function thumbCacheKey(pg) {
  return `${pg.id}@${THUMB_RENDER_W}`;
}

function deleteThumbCacheForPage(pg) {
  if (!pg) return;
  const prefix = `${pg.id}@`;
  for (const key of [...thumbCache.keys()]) {
    if (key === pg.id || key.startsWith(prefix)) thumbCache.delete(key);
  }
}

// Browser-maintained visibility avoids forced layout reads after each canvas write.
// Undefined entries still use geometry until their first intersection delivery.
const thumbVisibilityObserver = new IntersectionObserver(entries => {
  for (const entry of entries) entry.target._thumbVisible = entry.isIntersecting;
  scheduleThumbPump();
});

// ── 縮圖懶渲染（P8-B）：卡片進入可視範圍才渲染，大檔不再全量重繪 ──
const lazyObserver = new IntersectionObserver(entries => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    lazyObserver.unobserve(en.target);
    const render = en.target._lazyRender;
    if (render) { en.target._lazyRender = null; render(); }
  }
}, { rootMargin: '300px' });

// Keep card DOM/selection intact; only discard distant decoded pixels.
const thumbRetentionObservers = new Map();
function observeThumbRetention(card) {
  thumbVisibilityObserver.observe(card);
  const id=card.dataset.side==='source'?'right-thumbs':'left-thumbs';
  let observer=thumbRetentionObservers.get(id);
  if(!observer){observer=new IntersectionObserver(entries=>{
    for(const en of entries){en.target._thumbNear=en.isIntersecting;if(!en.isIntersecting)releaseDistantThumb(en.target);}
  },{root:document.getElementById(id),rootMargin:'1200px 0px'});thumbRetentionObservers.set(id,observer);}
  observer.observe(card);
}
function armThumbRender(card, placeholder) {
  card._lazyRender=()=>enqueueThumbRender({card,placeholder,page:card._thumbPage});
  lazyObserver.observe(card);
}
function releaseDistantThumb(card) {
  if(card._thumbNear!==false||!card.isConnected||card.matches('.drag-source,.dragging'))return false;
  const media=card.querySelector(':scope > canvas, :scope > img');
  if(!media)return false;
  const w=media.tagName==='CANVAS'?media.width:media.naturalWidth;
  const h=media.tagName==='CANVAS'?media.height:media.naturalHeight;
  if(!w||!h)return false;
  const ph=document.createElement('div');ph.className='thumb-placeholder';ph.textContent=t('渲染中…');
  ph.style.aspectRatio=w+'/'+h;ph.style.minHeight='60px';
  card.replaceChild(ph,media);
  if(media.tagName==='CANVAS')media.width=media.height=0;else media.removeAttribute('src');
  armThumbRender(card,ph);return true;
}
function disposeThumbCard(card) {
  for (const job of activeThumbJobs) if (job.card === card) job.controller.abort();
  thumbVisibilityObserver.unobserve(card);
  lazyObserver.unobserve(card);for(const observer of thumbRetentionObservers.values())observer.unobserve(card);
  card._lazyRender=null;card._thumbPage=null;
  for(const canvas of card.querySelectorAll('canvas'))canvas.width=canvas.height=0;
  card.remove();
}

function cancelQueuedThumbRenders() {
  thumbRenderGeneration++;
  thumbRenderQueue.length = 0;
  for (const job of activeThumbJobs) job.controller.abort();
}

function resetThumbRendering() {
  cancelQueuedThumbRenders();
  thumbCache.clear();
}

function enqueueThumbRender(job) {
  thumbRenderQueue.push({ ...job, generation: thumbRenderGeneration });
  scheduleThumbPump();
}

function pumpThumbRenderQueue() {
  while (thumbRenderActive < THUMB_RENDER_MAX_ACTIVE && thumbRenderQueue.length) {
    // Select the first visible valid job without repeatedly measuring every
    // card inside a sort comparator. Keep FIFO order within each priority.
    let chosen=-1;
    for(let i=0;i<thumbRenderQueue.length;i++){
      const candidate=thumbRenderQueue[i];
      if(candidate.generation!==thumbRenderGeneration||!candidate.card.isConnected||!candidate.card.contains(candidate.placeholder)){thumbRenderQueue.splice(i--,1);continue;}
      if(chosen<0)chosen=i;
      if(!viewportThumbPriority || (candidate.card._thumbVisible ?? thumbIsVisible(candidate.card))){chosen=i;break;}
    }
    if(chosen<0)return;
    const [job]=thumbRenderQueue.splice(chosen,1);
    thumbRenderActive++;
    runThumbRenderJob(job)
      .catch(() => {
        if (job.generation === thumbRenderGeneration && job.card.isConnected && job.card.contains(job.placeholder)) {
          job.placeholder.textContent = t('無法顯示');
        }
      })
      .finally(() => {
        thumbRenderActive--;
        pumpThumbRenderQueue();
      });
  }
}

async function runThumbRenderJob(job) {
  const { card, placeholder, page, generation } = job;
  if (generation !== thumbRenderGeneration || !card.isConnected || !card.contains(placeholder)) return;
  const canvas = document.createElement('canvas');
  const running = { card, controller: new AbortController() };
  activeThumbJobs.add(running);
  try { await renderPageToCanvas(page, canvas, generation, running.controller.signal); }
  catch(e) { canvas.width=canvas.height=0;throw e; }
  finally { activeThumbJobs.delete(running); }
  if (generation !== thumbRenderGeneration || !card.isConnected || !card.contains(placeholder)){canvas.width=canvas.height=0;return;}
  canvas.style.cssText = 'width:100%;height:auto;display:block;border-radius:4px;background:#fff;';
  card.replaceChild(canvas, placeholder);
  releaseDistantThumb(card);
}

let modalCallback = null;

// 拖曳狀態
let dragMode    = null;   // 'thumb-reorder' | 'src-insert'
let dragSrcIdx  = null;
let dragSrcIdxs = null;   // 右側來源拖曳插入時的來源頁索引（依選取順序）
let dragSelIdxs = null;   // P8-A：多選拖曳時的整組索引（升冪）

// 來源插入：滑鼠當前停在哪張主 PDF 卡片後面
let srcInsertTarget = null;   // { cardIdx, side: 'before'|'after' } | null

function cloneStamp(st) {
  return {
    ...st,
    crop: st.crop ? { ...st.crop } : { l: 0, t: 0, r: 0, b: 0 },
    content: st.content ? { ...st.content, rows: st.content.rows?.map(row => [...row]), points: st.content.points?.map(point => [...point]) } : undefined,
  };
}

function clonePageForUndo(pg) {
  return {
    ...pg,
    stamps: pg.stamps ? pg.stamps.map(cloneStamp) : undefined,
  };
}

// ════════════════════════════════
//  Undo
// ════════════════════════════════
function snapshotForUndo() {
  const snapshot=state.mainPages.map(clonePageForUndo);historyRevisions.set(snapshot,editRevision);
  undoStack.push(snapshot);redoStack.length=0;editRevision=++revisionSerial;
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  updateUndoBtn();
}
function undo() {
  if (!undoStack.length || documentIO.busy) return;
  const current=state.mainPages.map(clonePageForUndo);historyRevisions.set(current,editRevision);redoStack.push(current);
  state.mainPages = undoStack.pop();
  editRevision=historyRevisions.get(state.mainPages)??++revisionSerial;
  state.selectedMain.clear();
  resetThumbRendering();
  renderMainThumbs(); updateMainHeader(); updateToolbar(); updateUndoBtn();
  setStatus(t('已復原')); showToast(t('↩ 已復原上一步'));
}
function redo() {
  if(!redoStack.length || documentIO.busy)return;
  const current=state.mainPages.map(clonePageForUndo);historyRevisions.set(current,editRevision);undoStack.push(current);
  state.mainPages=redoStack.pop();editRevision=historyRevisions.get(state.mainPages)??++revisionSerial;
  state.selectedMain.clear();resetThumbRendering();renderMainThumbs();updateMainHeader();updateToolbar();updateUndoBtn();
  setStatus(pt('已重做'));showToast(pt('已重做'));
}
function hasUnexportedChanges() {
  return editRevision!==exportedRevision || !!(window.pageDraftChanged && pageDraftChanged());
}
function refreshSessionState() {
  const el=document.getElementById('session-state');if(!el || !window.pt)return;
  el.textContent=pt(hasUnexportedChanges()?'有尚未匯出的修改':state.mainPages.length?'本機工作階段':'尚未載入文件');
  el.title=pt('不會自動儲存文件；匯出後請確認下載檔案。');
}
function setDocumentBusy(value) {
  updateBusyResetButton(value);
  if(value)documentIO.previousFocus=document.activeElement;
  documentIO.busy=value;document.body.classList.toggle('document-busy',value);
  document.getElementById('document-busy').hidden=!value;
  for(const id of ['toolbar','main','stamp-overlay','page-content-overlay','modal-overlay','page-geometry-overlay']){const el=document.getElementById(id);if(el)el.inert=value;}
  document.getElementById('main').setAttribute('aria-busy',String(value));
  if(!value){documentIO.exportTask=null;document.getElementById('cancel-export').hidden=true;}
  if(!value){if(documentIO.previousFocus?.isConnected&&!documentIO.previousFocus.disabled)documentIO.previousFocus.focus();documentIO.previousFocus=null;}
  window.VulpeditPageNav?.sync();
  window.VulpeditStamp?.sync();
}
// Cancellation is cooperative: yield between pages and before handing a download
// to the browser. Never mark the revision exported when cancelled or failed.
function beginExport(cancelLabel=pt('取消匯出')) {
  setDocumentBusy(true);
  const task={cancelled:false};documentIO.exportTask=task;
  const button=document.getElementById('cancel-export');
  button.hidden=false;button.disabled=false;button.removeAttribute('aria-disabled');button.textContent=cancelLabel;button.focus();
  return task;
}
function requestExportCancel() {
  if(documentIO.docxTask){documentIO.docxTask.cancelled=true;VulpeditDocx.cancel();const button=document.getElementById('cancel-export');button.setAttribute('aria-disabled','true');button.textContent=document.documentElement.lang==='en'?'Cancelling…':'正在取消…';return;}
  const task=documentIO.exportTask;if(!task || task.cancelled)return;
  task.cancelled=true;
  task.controller?.abort();
  const button=document.getElementById('cancel-export');button.setAttribute('aria-disabled','true');
  button.textContent=pt('正在取消，等待目前步驟完成…');
  document.getElementById('progress-text').textContent=pt('正在取消，等待目前步驟完成…');
}
async function exportCheckpoint(task) {
  await new Promise(resolve=>setTimeout(resolve,0));
  if(task.cancelled){const error=new Error('Export cancelled');error.exportCancelled=true;throw error;}
}
function reportExportCancelled() {
  const message=pt('匯出已取消；編輯內容保留，未產生下載。');setStatus(message);showToast(message,3000);
}
function downloadDocument(bytes,type,name) {
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  const a=Object.assign(document.createElement('a'),{href:url,download:name});document.body.append(a);a.click();a.remove();
  // Allow the browser to consume the blob before releasing it.
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
window.addEventListener('beforeunload',e=>{
  // Drafts are outside PDF history. OCR corrections never enter the PDF.
  const pending=window.VulpeditOriginalText?.pendingChanges||window.VulpeditOCR?.pendingChanges;
  if(!sessionResetConfirmed&&(pending||hasUnexportedChanges()||documentIO.busy)){e.preventDefault();e.returnValue='';}
});
function updateUndoBtn() {
  document.getElementById('btn-undo').disabled = !undoStack.length;
  document.getElementById('btn-redo').disabled = !redoStack.length;
  if(window.refreshPageObjectControls)refreshPageObjectControls();
  refreshSessionState();
  document.getElementById('st-undo-hint').textContent =
    undoStack.length ? tr`可復原 ${undoStack.length} 步（Ctrl+Z）` : '';
}

// ════════════════════════════════
//  工具函式
// ════════════════════════════════
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function setStatus(msg) { document.getElementById('st-msg').textContent = msg; }
function showProgress(text, pct) {
  document.getElementById('progress-wrap').style.display = 'block';
  document.getElementById('progress-text').textContent = documentIO.exportTask?.cancelled ? pt('正在取消，等待目前步驟完成…') : text;
  const value=Math.max(0,Math.min(100,Number(pct)||0));
  document.getElementById('progress-bar-fill').style.width = value + '%';
  document.getElementById('progress-bar-track').setAttribute('aria-valuenow',String(Math.round(value)));
}
function hideProgress() { document.getElementById('progress-wrap').style.display = 'none'; }

let toastTimer;
function showToast(msg, dur = 1800) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.style.display = 'none', dur);
}
let modalPreviousFocus=null;
function showModal(title, msg, onOk) {
  modalPreviousFocus=document.activeElement;
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-msg').textContent = msg;
  document.getElementById('modal-input').style.display = 'none';
  document.getElementById('modal-overlay').classList.add('show');
  document.getElementById('modal-ok').onclick = () => { closeModal(); onOk?.(); };
  document.querySelector('#modal-box .btn-row button:last-child')?.focus();
}
// 帶輸入欄的 Modal（P8-D 頁碼範圍）
function showInputModal(title, msg, placeholder, onOk, defaultValue = '') {
  modalPreviousFocus=document.activeElement;
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-msg').textContent = msg;
  const input = document.getElementById('modal-input');
  input.value = defaultValue; input.placeholder = placeholder; input.style.display = 'block';
  document.getElementById('modal-overlay').classList.add('show');
  const submit = () => { const v = input.value.trim(); closeModal(); if (v) onOk?.(v); };
  document.getElementById('modal-ok').onclick = submit;
  input.onkeydown = e => { if (e.key === 'Enter') submit(); };
  input.focus();
}
function closeModal() {
  document.getElementById('modal-overlay').classList.remove('show');
  if(modalPreviousFocus?.isConnected)modalPreviousFocus.focus();modalPreviousFocus=null;
}

// ════════════════════════════════
//  開啟檔案
// ════════════════════════════════
function openMainPDF()   { document.getElementById('file-main').click(); }
function openSourceFile(){ document.getElementById('file-src').click(); }

async function handleMainFile(e)   { const f = e.target.files[0]; if (!f) return; e.target.value=''; await loadMainFile(f); }
async function handleSourceFile(e) {
  const files = [...e.target.files]; e.target.value='';
  if (!files.length) return;
  await loadSourceFiles(files);
}

// ════════════════════════════════
//  載入主 PDF
// ════════════════════════════════
async function loadMainFile(file, confirmed=false) {
  if(documentIO.busy)return;
  if(!confirmed && hasUnexportedChanges()) {
    showModal(pt('更換主文件？'),pt('目前有尚未匯出的修改。繼續將捨棄本次工作階段；請先匯出需要的內容。'),()=>loadMainFile(file,true));return;
  }
  setDocumentBusy(true);let pdfDoc;
  setStatus(t('載入主 PDF 中...')); showProgress(t('讀取 PDF...'), 10);
  try {
    const pdfBytes = new Uint8Array(await file.arrayBuffer());
    pdfDoc   = await acquireRenderPdf(pdfBytes);
    const n = pdfDoc.numPages;
    const nextPages=[];
    for (let i = 1; i <= n; i++) {
      showProgress(tr`讀取頁面 ${i}/${n}`, 10 + (i/n)*85);
      nextPages.push({ id: uid(), sourceType: 'main_pdf', sourcePath: file.name, pageIndex: i-1, pdfBytes, imageDataUrl: null });
    }
    undoStack.length=0;redoStack.length=0;editRevision=exportedRevision=++revisionSerial;resetThumbRendering();
    state.mainPages=nextPages;state.selectedMain.clear();state.mainFileName=file.name;
    pruneRenderPdfPool(new Set([...state.mainPages,...state.sourcePages].map(p=>p.pdfBytes)));
    hideProgress(); renderMainThumbs(); updateMainHeader(); updateToolbar(); updateUndoBtn();
    setStatus(tr`已載入：${file.name}（${n} 頁）`);
  } catch(err) { hideProgress(); alert(pt('無法載入此 PDF，原工作階段已保留。請確認檔案未損壞且不需密碼。')); setStatus(t('載入失敗')); }
  finally {setDocumentBusy(false);if(pdfDoc)await pdfDoc.loadingTask.destroy();}
}

// ════════════════════════════════
//  載入來源檔案（支援多檔）
// ════════════════════════════════
const IMG_EXTS = ['jpg','jpeg','png','gif','bmp','webp'];

// 統一入口：接受 File 陣列，重置狀態後逐一 append
async function loadSourceFiles(files) {
  if (!files.length || documentIO.busy) return;

  const hasPdfOrImg = files.some(f => {
    const e = f.name.split('.').pop().toLowerCase();
    return e === 'pdf' || IMG_EXTS.includes(e);
  });
  const docxFiles = files.filter(f => /\.(docx|doc)$/i.test(f.name));
  const pdfImgFiles = files.filter(f => {
    const e = f.name.split('.').pop().toLowerCase();
    return e === 'pdf' || IMG_EXTS.includes(e);
  });

  // DOCX 不支援與 PDF/圖片混合批次載入
  if (docxFiles.length && hasPdfOrImg) {
    alert(t('DOCX 不支援與 PDF / 圖片同時批次載入。\n請單獨選擇 DOCX，或只選 PDF / 圖片。'));
    return;
  }

  // Reject ambiguous batches instead of silently ignoring files.
  if(docxFiles.length>1 || docxFiles.some(f=>/\.doc$/i.test(f.name)) || pdfImgFiles.length+docxFiles.length!==files.length) {
    alert(pt('請選擇 PDF／圖片，或單一 DOCX；不支援舊版 DOC 或其他格式。'));return;
  }
  const nextPages=[];
  let failedIndex=0;
  setDocumentBusy(true);

  setStatus(t('載入來源中...')); showProgress(t('讀取檔案...'), 5);

  try {
    if (docxFiles.length) {
      // 僅 DOCX 模式（取第一個）
      await loadSourceDocx(docxFiles[0],nextPages);
    } else {
      // PDF + 圖片批次
      for (let fi = 0; fi < pdfImgFiles.length; fi++) {
        failedIndex=fi;
        const file = pdfImgFiles[fi];
        const ext  = file.name.split('.').pop().toLowerCase();
        const baseP = 5 + (fi / pdfImgFiles.length) * 90;
        if (ext === 'pdf') {
          await appendSourcePDF(file, baseP, 90 / pdfImgFiles.length,nextPages);
        } else if (IMG_EXTS.includes(ext)) {
          await appendSourceImage(file,nextPages);
        }
      }
      hideProgress();
    }
    checkDocxImport();
    if(!nextPages.length)throw new Error('Empty source');
    state.sourcePages=nextPages;state.selectedSource.clear();
    pruneRenderPdfPool(new Set([...state.mainPages,...state.sourcePages].map(p=>p.pdfBytes)));
    state.sourceFileCount=files.length;
    state.sourceFileName=files.length===1?files[0].name:tr`${files.length} 個檔案`;
    renderSourceThumbs(); updateSourceHeader(); updateToolbar();
    setStatus(tr`來源已載入：${state.sourceFileName}（${state.sourcePages.length} 頁）`);
  } catch(err) {
    const en=document.documentElement.lang==='en';
    if(err.message==='DOCX_CANCELLED'){setStatus(en?'Import cancelled; existing documents preserved.':'匯入已取消；既有文件保留。');return;}
    const reasons={DOCX_RESOURCE_LIMIT:en?'DOCX exceeds the safe processing budget. Split this DOCX and retry.':'DOCX 超出安全處理預算，請拆分此 DOCX 後重試。',DOCX_IMAGE_LIMIT:en?'DOCX image dimensions exceed the budget or are invalid.':'DOCX 圖片尺寸超出預算或無法辨識。',DOCX_TIMEOUT:en?'DOCX conversion timed out and was stopped.':'DOCX 轉換逾時，已停止處理。'};
    alert((err.imageImport?err.message+'\n':'')+(reasons[err.message]?reasons[err.message]+'\n':'')+pt('來源載入失敗；舊來源及主文件均已保留。請檢查檔案格式、密碼或損壞情況。')+' ('+(failedIndex+1)+'/'+files.length+')');
    setStatus(t('載入失敗'));
  } finally {
    VulpeditDocx.cancel();documentIO.docxTask=null;
    hideProgress();setDocumentBusy(false);
    const wrap=document.getElementById('docx-iframe-wrap');wrap.replaceChildren();
    wrap.style.cssText='position:fixed;left:-9999px;top:0;width:0;height:0;overflow:hidden;z-index:-1;';
  }
}

// 相容舊呼叫點（拖曳單檔）
async function loadSourceFile(file) { await loadSourceFiles([file]); }

// Append 模式 — 不 reset state
async function appendSourcePDF(file, baseProgress = 10, progressRange = 85, target = state.sourcePages) {
  const pdfBytes = new Uint8Array(await file.arrayBuffer());
  const pdfDoc   = await acquireRenderPdf(pdfBytes);
  try {
  const n = pdfDoc.numPages;
  for (let i = 1; i <= n; i++) {
    showProgress(tr`${file.name} 第 ${i}/${n} 頁`, baseProgress + (i/n)*progressRange);
    target.push({ id: uid(), sourceType: 'source_pdf', sourcePath: file.name, pageIndex: i-1, pdfBytes, imageDataUrl: null });
  }
  } finally {await pdfDoc.loadingTask.destroy();}
}

function encodePng(canvas) {
  const url=canvas.toDataURL('image/png');
  if(!url.startsWith('data:image/png;base64,'))throw Error('PNG encoding failed');
  return url;
}

const IMAGE_LIMITS={fileBytes:128*1024*1024,headerBytes:1024*1024,edge:16384,direct:48000000,convert:24000000};
function imageImportError(key){
  const error=new Error(t(key));
  error.imageImport=true;
  return error;
}
function checkImageSize(width,height,limit){
  if(!(width>0&&height>0))throw imageImportError('圖片格式無法辨識或檔案已損壞。');
  if(width>IMAGE_LIMITS.edge||height>IMAGE_LIMITS.edge||width*height>limit)
    throw imageImportError(limit===IMAGE_LIMITS.direct?'圖片上限為 4800 萬像素，單邊最多 16384 像素。':'圖片上限為 2400 萬像素，單邊最多 16384 像素。');
}

async function importImageData(file,sourcePage=false) {
  if(file.size>IMAGE_LIMITS.fileBytes)throw imageImportError('圖片檔超過 128 MiB，請先縮小檔案。');
  const head=new Uint8Array(await file.slice(0,IMAGE_LIMITS.headerBytes).arrayBuffer());
  let info;
  try{info=ImageHeaders.read(head);}
  catch{throw imageImportError('圖片格式無法辨識或檔案已損壞。');}
  const jpeg=info.type==='image/jpeg';
  const direct=jpeg||(info.type==='image/png'&&!info.animated&&!info.metadata);
  const limit=sourcePage&&direct?IMAGE_LIMITS.direct:IMAGE_LIMITS.convert;
  checkImageSize(info.width,info.height,limit);
  // Use the detected type even when the extension or clipboard type is inaccurate.
  const payload=file.slice(0,file.size,info.type);
  if(direct){
    // Chrome can display partial JPEG/PNG data which the PDF encoder cannot safely reuse.
    const tail=new Uint8Array(await file.slice(-65536).arrayBuffer());
    const end=jpeg?[255,217]:[73,69,78,68,174,66,96,130];
    if(!tail.some((byte,i)=>byte===end[0]&&end.every((b,j)=>tail[i+j]===b)))
      throw imageImportError('圖片格式無法辨識或檔案已損壞。');
    return fileToDataUrl(payload);
  }
  const bitmap=await createImageBitmap(payload,{imageOrientation:'from-image'});
  const canvas=document.createElement('canvas');
  try{
    checkImageSize(bitmap.width,bitmap.height,limit);
    canvas.width=bitmap.width;canvas.height=bitmap.height;
    canvas.getContext('2d').drawImage(bitmap,0,0);
    const data=encodePng(canvas);
    if(info.animated||info.type==='image/gif')showToast(t('動態圖片僅匯入第一幀。'));
    return data;
  }finally{bitmap.close();canvas.width=canvas.height=0;}
}

async function appendSourceImage(file, target = state.sourcePages) {
  const dataUrl = await importImageData(file,true);
  // Decode before commit so a corrupt image cannot replace a working source list.
  const img=await loadImage(dataUrl);
  if(!img.naturalWidth || !img.naturalHeight)throw new Error('Invalid image');
  target.push({ id: uid(), sourceType: 'image', sourcePath: file.name, pageIndex: 0, pdfBytes: null, imageDataUrl: dataUrl,
    sourceImageSize:{width:img.naturalWidth,height:img.naturalHeight} });
}

// ────────────────────────────────
//  DOCX → 多頁圖片
//  流程：mammoth → HTML → iframe（讓瀏覽器做排版）
//        → 偵測分頁元素 → html2canvas 逐頁截圖
// ────────────────────────────────

// A4 at 96dpi: 794 × 1123 px（含邊距）
const A4_W = 794;
const A4_H = 1123;

// DOCX is untrusted. Retain layout semantics and embedded raster images only.
function sanitizeDocxHtml(value) {
  const template = document.createElement('template');
  template.innerHTML = value;
  const allowed = new Set('p h1 h2 h3 h4 h5 h6 ul ol li table thead tbody tfoot tr td th colgroup col br hr span strong b em i u s strike sup sub a blockquote pre code img'.split(' '));
  const dangerous = new Set('script style iframe object embed svg math link meta base form input button textarea select video audio source'.split(' '));
  for (const node of [...template.content.querySelectorAll('*')]) {
    const tag = node.localName;
    if (dangerous.has(tag)) { node.remove(); continue; }
    if (!allowed.has(tag)) { node.replaceWith(...node.childNodes); continue; }
    for (const attr of [...node.attributes]) {
      const name=attr.name.toLowerCase(), value=attr.value;
      const keep = (tag==='img' && name==='src' && /^data:image\/(png|jpeg|gif|bmp|webp);base64,[a-z0-9+/=\s]+$/i.test(value)) ||
        (tag==='img' && name==='alt') ||
        ((tag==='td'||tag==='th') && (name==='colspan'||name==='rowspan') && /^[1-9][0-9]?$/.test(value)) ||
        (tag==='hr' && name==='class' && value==='docx-pb');
      if (!keep) node.removeAttribute(attr.name);
    }
    if (tag==='img' && !node.hasAttribute('src')) node.remove();
  }
  return template.innerHTML;
}

function checkDocxImport(){if(documentIO.docxTask?.cancelled)throw Error('DOCX_CANCELLED');}

async function loadSourceDocx(file, target = state.sourcePages) {
  if (typeof VulpeditDocx === 'undefined') {
    throw new Error('DOCX converter unavailable');
  }

  showProgress(t('解析 DOCX...'), 10);

  // ── Step 1：mammoth 轉 HTML，標記分頁符 ──
  let bodyHtml = '';
  try {
    if(file.size>128*1024*1024)throw Error('DOCX_RESOURCE_LIMIT');
    const task={cancelled:false};documentIO.docxTask=task;
    const button=document.getElementById('cancel-export');button.hidden=false;button.disabled=false;button.removeAttribute('aria-disabled');button.textContent=document.documentElement.lang==='en'?'Cancel import':'取消匯入';button.focus();
    const ab = await file.arrayBuffer();
    checkDocxImport();
    const result = await VulpeditDocx.convert(ab);
    checkDocxImport();
    bodyHtml = sanitizeDocxHtml(result.value);
  } catch(e) { throw e; }


  if (!bodyHtml.trim()) throw new Error('Empty DOCX');

  showProgress(t('建立預覽...'), 30);

  // ── Step 2：建立離屏 iframe，用瀏覽器排版引擎 ──
  const wrap = document.getElementById('docx-iframe-wrap');
  wrap.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;height:1123px;overflow:hidden;z-index:-1;';

  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.style.cssText = `width:${A4_W}px;height:${A4_H * 30}px;border:none;`;
  wrap.innerHTML = '';
  wrap.appendChild(iframe);

  // 寫入帶有 A4 CSS 的 HTML
  const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
  iframeDoc.open();
  iframeDoc.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: ${A4_W}px;
      background: #fff;
      font-family: '新細明體', 'Times New Roman', serif;
      font-size: 12pt;
      line-height: 1.6;
      padding: 72px 80px;
      color: #000;
    }
    p  { margin-bottom: .6em; }
    h1 { font-size: 20pt; font-weight: bold; margin: .8em 0 .4em; }
    h2 { font-size: 16pt; font-weight: bold; margin: .7em 0 .4em; }
    h3 { font-size: 13pt; font-weight: bold; margin: .6em 0 .3em; }
    h4,h5,h6 { font-size: 12pt; font-weight: bold; margin: .5em 0 .3em; }
    ul, ol { padding-left: 1.5em; margin-bottom: .6em; }
    table  { border-collapse: collapse; width: 100%; margin-bottom: 1em; }
    td, th { border: 1px solid #999; padding: 4px 8px; font-size: 10pt; }
    img    { max-width: 100%; height: auto; }
    /* 分頁符 → 用 page-break-after */
    hr.docx-pb {
      visibility: hidden; margin: 0; padding: 0; height: 0; border: none;
      page-break-after: always;
      display: block;
    }
  </style>
  </head><body>${bodyHtml}</body></html>`);
  iframeDoc.close();

  // 等待 iframe 載入完成
  await new Promise(r => { iframe.onload = r; setTimeout(r, 2000); });
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

  checkDocxImport();
  showProgress(t('偵測分頁...'), 50);

  // ── Step 3：依分頁符（hr.docx-pb）切割內容，或用 A4 高度估算 ──
  const body   = iframeDoc.body;
  const pageBreaks = [...body.querySelectorAll('hr.docx-pb')];

  // 收集分頁點的 Y 座標（相對 body 頂端）
  const breakYs = [0];
  for (const hr of pageBreaks) {
    breakYs.push(hr.getBoundingClientRect().top - body.getBoundingClientRect().top);
  }
  const totalH = body.scrollHeight;
  breakYs.push(totalH);

  // 若沒有手動分頁符，改用 A4 高度切割
  let pageRanges = [];
  if (pageBreaks.length === 0) {
    for (let y = 0; y < totalH; y += A4_H) {
      pageRanges.push({ top: y, height: Math.min(A4_H, totalH - y) });
    }
  } else {
    for (let i = 0; i < breakYs.length - 1; i++) {
      const top = breakYs[i];
      const bot = breakYs[i + 1];
      // 大段可能超過一頁，繼續切
      for (let y = top; y < bot; y += A4_H) {
        pageRanges.push({ top: y, height: Math.min(A4_H, bot - y) });
      }
    }
  }

  if (!pageRanges.length) pageRanges = [{ top: 0, height: Math.min(A4_H, totalH) }];

  if(pageRanges.length>300)throw Error('DOCX_RESOURCE_LIMIT');
  let outputBytes=0;
  showProgress(tr`共 ${pageRanges.length} 頁，截圖中...`, 55);

  // Stage every rendered page; loadSourceFiles commits only the complete batch.

  for (let p = 0; p < pageRanges.length; p++) {
    checkDocxImport();
    const { top, height } = pageRanges[p];
    showProgress(tr`截圖第 ${p+1}/${pageRanges.length} 頁...`, 55 + (p/pageRanges.length)*40);

    // 調整 iframe 視窗到對應位置
    iframe.contentWindow.scrollTo(0, top);
    await new Promise(r => requestAnimationFrame(r));

    let canvas;
    try {
      canvas = await html2canvas(body, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        allowTaint: false,
        x: 0,
        y: top,
        width: A4_W,
        height: height,
        windowWidth: A4_W,
        scrollX: 0,
        scrollY: -top,
      });
    } catch(err) {
      throw new Error('DOCX page render failed');
    }

    checkDocxImport();
    // 裁切成固定 A4 比例的 canvas
    const out = document.createElement('canvas');
    out.width  = A4_W * 2;
    out.height = Math.round(height * 2);
    out.getContext('2d').drawImage(canvas, 0, 0);

    const sourceImageSize={width:out.width,height:out.height};
    const imageDataUrl=out.toDataURL('image/jpeg', 0.88);
    outputBytes+=imageDataUrl.length*2;canvas.width=canvas.height=out.width=out.height=0;
    if(outputBytes>128*1024*1024)throw Error('DOCX_RESOURCE_LIMIT');
    target.push({
      id: uid(), sourceType: 'image',
      sourcePath: file.name, pageIndex: p,
      pdfBytes: null,
      imageDataUrl,sourceImageSize,
    });
  }

  // 清理 iframe
  wrap.innerHTML = '';
  wrap.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;overflow:hidden;z-index:-1;';
  hideProgress();

  if (!target.length) throw new Error('Empty DOCX render');
}

function fileToDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = e => res(e.target.result); r.onerror = rej;
    r.readAsDataURL(file);
  });
}

// ════════════════════════════════
//  縮圖渲染（含快取）
// ════════════════════════════════
function checkThumbAbort(signal) {
  if (signal?.aborted) throw new DOMException('Thumbnail superseded', 'AbortError');
}
function loadThumbnailImage(dataUrl, signal) {
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const cleanup=()=>{img.onload=img.onerror=null;signal?.removeEventListener('abort',abort);};
    const abort=()=>{cleanup();img.removeAttribute('src');reject(new DOMException('Thumbnail superseded','AbortError'));};
    if(signal?.aborted){abort();return;}
    signal?.addEventListener('abort',abort,{once:true});
    img.onload=()=>{cleanup();resolve(img);};
    img.onerror=()=>{cleanup();reject(new Error('Thumbnail decode failed'));};
    img.src=dataUrl;
  });
}
async function renderPageToCanvas(pg, canvas, generation = thumbRenderGeneration, signal = null) {
  checkThumbAbort(signal);
  const cacheKey = thumbCacheKey(pg);
  if (thumbCache.has(cacheKey)) {
    let img;
    try { img=await loadThumbnailImage(thumbCache.get(cacheKey),signal); }
    catch(e) { if(!signal?.aborted)thumbCache.delete(cacheKey);throw e; }
    checkThumbAbort(signal);
    canvas.width=img.width;canvas.height=img.height;
    canvas.getContext('2d').drawImage(img,0,0);return;
  }
  if (pg.sourceType === 'image') await renderImageToCanvas(pg.imageDataUrl, canvas, signal, pg);
  else await renderPdfPageToCanvas(pg.pdfBytes, pg.pageIndex, canvas, signal, pg);
  checkThumbAbort(signal);
  await drawStampsOnCanvas(canvas, pg, signal);
  checkThumbAbort(signal);
  if (generation === thumbRenderGeneration) thumbCache.set(cacheKey, canvas.toDataURL('image/jpeg', 0.8));
}

function pageViewport(page, pg, scale) {
  return page.getViewport({scale, rotation: ((page.rotate || 0) + 90 * (pg?.viewTurns || 0)) % 360});
}

async function renderPdfPageToCanvas(pdfBytes, pageIndex, canvas, signal = null, pg = null, targetW = THUMB_RENDER_W, targetH = null) {
  checkThumbAbort(signal);
  const pdf = await acquireRenderPdf(pdfBytes);
  try {
    checkThumbAbort(signal);
    const page = await pdf.getPage(pageIndex + 1);
    checkThumbAbort(signal);
    const scale = targetW / pageViewport(page, pg, 1).width;
    const vp = pageViewport(page, pg, scale);
    canvas.width=targetH===null?vp.width:targetW;canvas.height=targetH??vp.height;
    const task=renderLocalPdfPage(page,{canvasContext:canvas.getContext('2d'),viewport:vp});
    const abort=()=>task.cancel();
    signal?.addEventListener('abort',abort,{once:true});
    try { await task.promise; }
    finally { signal?.removeEventListener('abort',abort); }
  } finally { await pdf.loadingTask.destroy(); }
}

async function renderPdfPageToDataUrl(pdfBytes, pageIndex, targetW = 900) {
  const canvas = document.createElement('canvas');
  await renderPdfPageToCanvasAtWidth(pdfBytes, pageIndex, canvas, targetW);
  return canvas.toDataURL('image/png');
}

async function renderPdfPageToCanvasAtWidth(pdfBytes, pageIndex, canvas, targetW) {
  const pdf  = await acquireRenderPdf(pdfBytes);
  try {
  const page = await pdf.getPage(pageIndex + 1);
  const scale = targetW / page.getViewport({ scale: 1 }).width;
  const vp = page.getViewport({ scale });
  canvas.width = vp.width; canvas.height = vp.height;
  await renderLocalPdfPage(page,{ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  } finally { await pdf.loadingTask.destroy(); }
}

function paintTurnedImage(ctx, img, x, y, width, height, turns = 0) {
  ctx.save();
  ctx.translate(x + width/2, y + height/2);
  ctx.rotate(turns * Math.PI/2);
  const w = turns % 2 ? height : width, h = turns % 2 ? width : height;
  ctx.drawImage(img, -w/2, -h/2, w, h);
  ctx.restore();
}

async function renderImageToCanvas(dataUrl, canvas, signal = null, pg = null) {
  const img = await loadThumbnailImage(dataUrl,signal);
  checkThumbAbort(signal);
  const odd=pg?.viewTurns%2;
  const ratio=pg?.pageSize ? pg.pageSize.height/pg.pageSize.width : odd ? img.width/img.height : img.height/img.width;
  canvas.width=THUMB_RENDER_W;canvas.height=Math.max(1,Math.round(canvas.width*ratio));
  paintTurnedImage(canvas.getContext('2d'),img,0,0,canvas.width,canvas.height,pg?.viewTurns);
}

async function drawStampsOnCanvas(canvas, pg, signal = null) {
  checkThumbAbort(signal);
  if (!pg.stamps?.length) return;
  const size = await getPageNaturalSize(pg);
  checkThumbAbort(signal);
  const scaleX = canvas.width / size.width;
  const scaleY = canvas.height / size.height;
  const ctx = canvas.getContext('2d');
  for (const st of pg.stamps) {
    checkThumbAbort(signal);
    const dataUrl = await renderStampImageDataUrl(rawStamp(st), Math.max(500, Math.round((st.turns%2 ? st.height * scaleY : st.width * scaleX) * 2)));
    checkThumbAbort(signal);
    const img = await loadThumbnailImage(dataUrl,signal);
    checkThumbAbort(signal);
    const x = st.x * scaleX;
    const y = canvas.height - ((st.y + st.height) * scaleY);
    paintTurnedImage(ctx, img, x, y, st.width * scaleX, st.height * scaleY, st.turns);
  }
}

function loadImage(dataUrl) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = dataUrl;
  });
}

async function getPageNaturalSize(pg) {
  if (pg.sourceType === 'image') {
    if (pg.pageSize) return { ...pg.pageSize };
    const img = await loadImage(pg.imageDataUrl);
    return { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
  }
  const { width, height } = await getPdfPageGeometry(pg);
  return { width, height };
}

// Stamps use the visible, rotated CropBox with a bottom-left origin.
// Convert this space back to native PDF coordinates only when exporting.
async function getPdfPageGeometry(pg) {
  const pdf = await acquireRenderPdf(pg.pdfBytes);
  try {
    const page = await pdf.getPage(pg.pageIndex + 1);
    const vp = pageViewport(page, pg, 1);
    const origin = vp.convertToPdfPoint(0, vp.height);
    const x = vp.convertToPdfPoint(1, vp.height);
    const y = vp.convertToPdfPoint(0, vp.height - 1);
    return {
      width: vp.width, height: vp.height,
      // PDF.js 6.x viewport dimensions already include UserUnit, in points.
      toPdf: [x[0] - origin[0], x[1] - origin[1],
        y[0] - origin[0], y[1] - origin[1], ...origin],
    };
  } finally { await pdf.loadingTask.destroy(); }
}

async function renderPagePreviewToCanvas(pg, canvas, targetW = 900) {
  const size = await getPageNaturalSize(pg);
  const scale = targetW / size.width;
  if (pg.sourceType === 'image') {
    const img = await loadImage(pg.imageDataUrl);
    canvas.width = targetW;
    canvas.height = Math.round(size.height * scale);
    paintTurnedImage(canvas.getContext('2d'), img, 0, 0, canvas.width, canvas.height, pg.viewTurns);
  } else {
    const pdf  = await acquireRenderPdf(pg.pdfBytes);
    try {
    const page = await pdf.getPage(pg.pageIndex + 1);
    const vp = pageViewport(page, pg, scale);
    canvas.width = vp.width; canvas.height = vp.height;
    await renderLocalPdfPage(page,{ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    } finally { await pdf.loadingTask.destroy(); }
  }
  return { size, scale };
}

function normalizedCrop(c) {
  return c || { l: 0, t: 0, r: 0, b: 0 };
}

function cropSpanFor(c, axis) {
  c = normalizedCrop(c);
  return axis === 'x' ? Math.max(.05, 1 - c.l - c.r) : Math.max(.05, 1 - c.t - c.b);
}

function cropSpan(st, axis) {
  return cropSpanFor(st.crop, axis);
}

function stampAspect(st) {
  if(st.type==='image'&&!st.content)return st.width/st.height;
  const shape=st.content?.kind==='shape' && st.content.width>0 && st.content.height>0;
  const ratio=shape ? st.content.width/st.content.height : st.naturalW/st.naturalH;
  return (st.turns%2 ? 1/ratio : ratio) * cropSpan(st,'x') / cropSpan(st,'y');
}

function stampImageFilter(st) {
  const v=(k,d,min,max)=>Math.max(min,Math.min(max,Number.isFinite(st[k])?st[k]:d));
  const g=v('fxGray',0,0,100),h=v('fxHue',0,-180,180),b=v('fxBrightness',100,0,200),c=v('fxContrast',100,0,200),s=v('fxSaturation',100,0,200);
  return g===0&&h===0&&b===100&&c===100&&s===100?'none':`grayscale(${g}%) hue-rotate(${h}deg) brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
}
function stampPreviewSrc(st) {
  return st.type === 'pdf_page' ? st.previewDataUrl : st.imageDataUrl;
}

function getActiveStampPage() {
  return stampEditor.pageIndex === null ? null : state.mainPages[stampEditor.pageIndex];
}

function getActiveStamp() {
  const pg = getActiveStampPage();
  return pg?.stamps?.find(s => s.id === stampEditor.activeStampId) || null;
}

function invalidateStampPage(pg = getActiveStampPage()) {
  deleteThumbCacheForPage(pg);
}

async function openStampEditor() {
  if (state.selectedMain.size !== 1) { alert(t('請先在左側選取一頁')); return; }
  stampEditor.pageIndex = [...state.selectedMain][0];
  stampEditor.activeStampId = null;
  stampEditor.cropMode = false;
  stampEditor.cropDraft = null;
  stampEditor.cropDraftStampId = null;
  document.getElementById('stamp-overlay').classList.add('show');
  stampEditor.pageSize = null;stampEditor.viewZoom=1;
  if (window.resetPageEditorTools) resetPageEditorTools();
  await renderStampEditor();
}

function closeStampEditor() {
  if (window.pageEditBusy && pageEditBusy()) return;
  if (window.applyContentEditor && pageEdit.draft?.kind==='text' && !applyContentEditor()) return;
  if (window.resetPageEditorTools) resetPageEditorTools();
  document.getElementById('stamp-overlay').classList.remove('show');
  stampEditor.drag = null; stampEditor.resize = null; stampEditor.cropDrag = null; stampEditor.cropMove = null; stampEditor.cropMode = false;
  stampEditor.cropDraft = null; stampEditor.cropDraftStampId = null;
  refreshMainThumbs([stampEditor.pageIndex]); updateToolbar();
}

function openStampFile() { document.getElementById('file-stamp').click(); }

async function handleStampFile(e) {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    await handleStampPdfFile(file);
    return;
  }
  if (!/^image\/(png|jpeg|jpg)$/i.test(file.type)) {
    alert(t('蓋章支援 PNG / JPG 圖片或 PDF 檔。'));
    return;
  }
  await runPageTask(()=>addImageStamp(file));
}

async function addImageStamp(file) {
  const pg = getActiveStampPage();
  if (!pg || !stampEditor.pageSize) return;
  const dataUrl = await importImageData(file);
  const img = await loadImage(dataUrl);
  const pageW = stampEditor.pageSize.width, pageH = stampEditor.pageSize.height;
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const width = Math.min(pageW*.28,pageH*.8*naturalW/naturalH);
  const height = width / (naturalW / naturalH);
  const stamp = {
    id: uid(),
    type: 'image',
    sourceName: file.name,
    imageDataUrl: dataUrl,
    naturalW,
    naturalH,
    x: pageW * .08,
    y: pageH - height - pageH * .08,
    width,
    height,
    flipX: false,
    flipY: false,
    crop: { l: 0, t: 0, r: 0, b: 0 },
  };
  snapshotForUndo();
  pg.stamps = pg.stamps || [];
  pg.stamps.push(stamp);
  stampEditor.activeStampId = stamp.id;
  invalidateStampPage(pg);
  await renderStampEditor();
  setStatus(tr`已加入印章：${file.name}`);
}

async function handleStampPdfFile(file) {
  const bytes = await file.arrayBuffer();
  const pdf = await loadLocalPdf(bytes.slice(0)).promise;
  const pageCount = pdf.numPages;
  await pdf.loadingTask.destroy();
  const addPage = async pageNo => {
    const pageIndex = Math.max(0, Math.min(pageCount - 1, pageNo - 1));
    await addPdfStamp(file.name, bytes, pageIndex, pageCount);
  };
  if (pageCount === 1) {
    await addPage(1);
    return;
  }
  showInputModal(
    t('選擇 PDF 印章頁'),
    tr`此 PDF 共有 ${pageCount} 頁，請輸入要作為印章的頁碼`,
    t('例：1'),
    val => addPage(Number(val) || 1),
    '1'
  );
}

async function addPdfStamp(fileName, pdfBytes, pageIndex, pageCount) {
  const pg = getActiveStampPage();
  if (!pg || !stampEditor.pageSize) return;
  const pdfDoc = await PDFLib.PDFDocument.load(pdfBytes.slice(0), { updateMetadata: false });
  const size = pdfDoc.getPage(pageIndex).getSize();
  const previewDataUrl = await renderPdfPageToDataUrl(pdfBytes, pageIndex, 900);
  const pageW = stampEditor.pageSize.width, pageH = stampEditor.pageSize.height;
  const width = pageW * .30;
  const height = width / (size.width / size.height);
  const stamp = {
    id: uid(),
    type: 'pdf_page',
    sourceName: `${fileName} #${pageIndex + 1}`,
    pdfBytes,
    pageIndex,
    pageCount,
    previewDataUrl,
    naturalW: size.width,
    naturalH: size.height,
    x: pageW * .08,
    y: pageH - height - pageH * .08,
    width,
    height,
    flipX: false,
    flipY: false,
    crop: { l: 0, t: 0, r: 0, b: 0 },
  };
  snapshotForUndo();
  pg.stamps = pg.stamps || [];
  pg.stamps.push(stamp);
  stampEditor.activeStampId = stamp.id;
  invalidateStampPage(pg);
  await renderStampEditor();
  setStatus(tr`已加入 PDF 印章：${stamp.sourceName}`);
}

async function renderStampEditor() {
  const pg = getActiveStampPage();
  if (!pg) return;
  const canvas = document.getElementById('stamp-page-canvas');
  const wrap = document.getElementById('stamp-page-wrap');
  const sequence=stampEditor.renderSequence=(stampEditor.renderSequence||0)+1;
  const work = document.getElementById('stamp-work');
  const workWidth=work.clientWidth,fitWidth=Math.min(980,Math.max(180,workWidth-40)),ratio=stampEditor.pageSize?stampEditor.pageSize.width/stampEditor.pageSize.height:1,targetW=Math.min(2400,Math.sqrt(12000000*ratio),Math.max(100,fitWidth*(stampEditor.viewZoom||1)));
  const preview=document.createElement('canvas');
  const { size, scale } = await renderPagePreviewToCanvas(pg, preview, targetW);
  if(sequence!==stampEditor.renderSequence || pg!==getActiveStampPage())return;
  canvas.width=preview.width;canvas.height=preview.height;canvas.getContext('2d').drawImage(preview,0,0);
  stampEditor.renderWorkWidth=workWidth;
  stampEditor.pageSize = size; stampEditor.scale = scale;
  canvas.style.width = canvas.width + 'px';
  canvas.style.height = canvas.height + 'px';
  wrap.style.width = canvas.width + 'px';
  wrap.style.height = canvas.height + 'px';

  const drawing=document.getElementById('shape-draw-layer');if(drawing&&!drawing.hidden){drawing.width=canvas.width;drawing.height=canvas.height;}
  renderStampOverlays();
}

function renderStampOverlays() {
  const wrap = document.getElementById('stamp-page-wrap');
  [...wrap.querySelectorAll('.stamp-item')].forEach(el => el.remove());
  const pg = getActiveStampPage();
  for (const st of (pg?.stamps || [])) addStampElement(st);
  updateStampControls();
  if (window.updateInlineText) updateInlineText();
}

function addStampElement(st) {
  const wrap = document.getElementById('stamp-page-wrap');
  const scale = stampEditor.scale;
  const item = document.createElement('div');
  const isActive = st.id === stampEditor.activeStampId;
  const isCropEditing = isActive && stampEditor.cropMode;
  item.className = 'stamp-item' + (isActive ? ' active' : '') + (isCropEditing ? ' crop-editing' : '');
  item.dataset.id = st.id;
  item.style.left = (st.x * scale) + 'px';
  item.style.top = ((stampEditor.pageSize.height - st.y - st.height) * scale) + 'px';
  item.style.width = (st.width * scale) + 'px';
  item.style.height = (st.height * scale) + 'px';

  const img = document.createElement('img');
  img.src = stampPreviewSrc(st);
  img.style.opacity=String(st.opacity??1);
  img.style.filter=stampImageFilter(st);
  const cw = cropSpan(st, 'x'), ch = cropSpan(st, 'y');
  const fullW = (st.width * scale) / cw;
  const fullH = (st.height * scale) / ch;
  const rawW = st.turns%2 ? fullH : fullW, rawH = st.turns%2 ? fullW : fullH;
  img.style.width = rawW + 'px';
  img.style.height = rawH + 'px';
  img.style.left = ((fullW-rawW)/2 - (st.crop?.l || 0) * fullW) + 'px';
  img.style.top = ((fullH-rawH)/2 - (st.crop?.t || 0) * fullH) + 'px';
  img.style.transformOrigin = 'center center';
  img.style.transform = `scale(${st.flipX ? -1 : 1}, ${st.flipY ? -1 : 1}) rotate(${(st.turns || 0)*90}deg)`;
  item.appendChild(img);

  if (isActive) {
    if (stampEditor.cropMode) {
      item.appendChild(buildCropBox(st));
    } else {
      for (const corner of (st.content?.shape==='rect' ? ['nw','ne','sw','se','n','s','e','w'] : ['nw','ne','sw','se'])) {
        const handle = document.createElement('div');
        handle.className = 'stamp-handle ' + corner;
        handle.addEventListener('mousedown', e => startStampResize(e, st.id, corner));
        item.appendChild(handle);
      }
    }
  }

  item.addEventListener('mousedown', e => startStampDrag(e, st.id));
  item.addEventListener('click', e => { e.stopPropagation(); if(!pageEdit.draft)document.activeElement?.blur(); stampEditor.activeStampId = st.id; renderStampOverlays(); });
  wrap.appendChild(item);
}

function buildCropBox(st) {
  const c = stampEditor.cropDraftStampId === st.id
    ? normalizedCrop(stampEditor.cropDraft)
    : { l: 0, t: 0, r: 0, b: 0 };
  const box = document.createElement('div');
  box.className = 'stamp-crop-box';
  box.style.left = (c.l * 100) + '%';
  box.style.top = (c.t * 100) + '%';
  box.style.width = ((1 - c.l - c.r) * 100) + '%';
  box.style.height = ((1 - c.t - c.b) * 100) + '%';
  box.addEventListener('mousedown', e => {
    if (e.target.classList.contains('stamp-crop-handle')) return;
    startCropMove(e, st.id);
  });
  for (const corner of ['nw','ne','sw','se']) {
    const h = document.createElement('div');
    h.className = 'stamp-crop-handle ' + corner;
    h.addEventListener('mousedown', e => startCropResize(e, st.id, corner));
    box.appendChild(h);
  }
  return box;
}

function stampPointer(e) {
  const rect = document.getElementById('stamp-page-canvas').getBoundingClientRect();
  return {
    sx: (e.clientX - rect.left) * stampEditor.pageSize.width / rect.width,
    sy: (e.clientY - rect.top) * stampEditor.pageSize.height / rect.height,
  };
}

function startStampDrag(e, id) {
  if (window.pageEraseActive && pageEraseActive()) return;
  if (e.target.classList.contains('stamp-handle') || e.target.classList.contains('stamp-crop-handle')) return;
  e.preventDefault(); e.stopPropagation();
  stampEditor.activeStampId = id;
  const st = getActiveStamp();
  stampEditor.drag = { id, ...stampPointer(e), x: st.x, y: st.y };
  renderStampOverlays();
}

function startStampResize(e, id, corner = 'se') {
  if (window.pageEraseActive && pageEraseActive()) return;
  e.preventDefault(); e.stopPropagation();
  stampEditor.activeStampId = id;
  const st = getActiveStamp();
  stampEditor.resize = {
    id, corner, ...stampPointer(e),
    x: st.x, y: st.y, width: st.width, height: st.height,
  };
  renderStampOverlays();
}

function startCropResize(e, id, corner) {
  e.preventDefault(); e.stopPropagation();
  stampEditor.activeStampId = id;
  if (stampEditor.cropDraftStampId !== id) {
    stampEditor.cropDraft = { l: 0, t: 0, r: 0, b: 0 };
    stampEditor.cropDraftStampId = id;
  }
  stampEditor.cropDrag = {
    id, corner, ...stampPointer(e),
    crop: { ...normalizedCrop(stampEditor.cropDraft) },
  };
  renderStampOverlays();
}

function startCropMove(e, id) {
  e.preventDefault(); e.stopPropagation();
  stampEditor.activeStampId = id;
  if (stampEditor.cropDraftStampId !== id) {
    stampEditor.cropDraft = { l: 0, t: 0, r: 0, b: 0 };
    stampEditor.cropDraftStampId = id;
  }
  stampEditor.cropMove = {
    id, ...stampPointer(e),
    crop: { ...normalizedCrop(stampEditor.cropDraft) },
  };
  renderStampOverlays();
}

document.addEventListener('mousemove', e => {
  if (stampEditor.drag) {
    const st = getActiveStamp(); if (!st) return;
    const pointer = stampPointer(e);
    const dx = pointer.sx - stampEditor.drag.sx;
    const dy = pointer.sy - stampEditor.drag.sy;
    const x = Math.max(0, Math.min(stampEditor.pageSize.width - st.width, stampEditor.drag.x + dx));
    const y = Math.max(0, Math.min(stampEditor.pageSize.height - st.height, stampEditor.drag.y - dy));
    if(!stampEditor.drag.changed && Math.hypot(x-st.x,y-st.y)*stampEditor.scale<2)return;
    if(!stampEditor.drag.changed){snapshotForUndo();stampEditor.drag.changed=true;}
    st.x=x;st.y=y;
    renderStampOverlays();
  }
  if (stampEditor.resize) {
    const st = getActiveStamp(); if (!st) return;
    const pointer = stampPointer(e);
    const dx = pointer.sx - stampEditor.resize.sx;
    const dy = pointer.sy - stampEditor.resize.sy;
    const corner = stampEditor.resize.corner;
    const right = stampEditor.resize.x + stampEditor.resize.width;
    const top = stampEditor.resize.y + stampEditor.resize.height;
    const wFromX = stampEditor.resize.width + (corner.includes('e') ? dx : -dx);
    const hFromY = stampEditor.resize.height + (corner.includes('s') ? dy : -dy);
    if(corner.length===1 && st.content?.shape==='rect') {
      const r=stampEditor.resize, horizontal=corner==='e'||corner==='w';
      const limit=horizontal?(corner==='e'?stampEditor.pageSize.width-r.x:right):(corner==='n'?stampEditor.pageSize.height-r.y:top);
      const length=Math.max(Math.min(4,limit),Math.min(horizontal?wFromX:hFromY,limit));
      const w=horizontal?length:r.width,h=horizontal?r.height:length;
      if(!r.changed&&Math.hypot(w-st.width,h-st.height)*stampEditor.scale<2)return;
      if(!r.changed){snapshotForUndo();r.changed=true;}
      st.width=w;st.height=h;st.x=corner==='w'?right-w:r.x;st.y=corner==='s'?top-h:r.y;
      renderStampOverlays();return;
    }
    if(st.type==='image'&&!st.content&&st.lockAspect===false){
      const r=stampEditor.resize,w=Math.max(1,Math.min(wFromX,corner.includes('e')?stampEditor.pageSize.width-r.x:right)),h=Math.max(1,Math.min(hFromY,corner.includes('n')?stampEditor.pageSize.height-r.y:top));
      if(!r.changed&&Math.hypot(w-st.width,h-st.height)*stampEditor.scale<2)return;
      if(!r.changed){snapshotForUndo();r.changed=true;}st.width=w;st.height=h;st.x=corner.includes('w')?right-w:r.x;st.y=corner.includes('s')?top-h:r.y;renderStampOverlays();return;
    }
    const proposedW = Math.abs(dx) >= Math.abs(dy) ? wFromX : hFromY * stampAspect(st);
    let newW = Math.max(12, proposedW);
    let newH = newW / stampAspect(st);
    if (corner.includes('e')) newW = Math.min(newW, stampEditor.pageSize.width - stampEditor.resize.x);
    else newW = Math.min(newW, right);
    newH = newW / stampAspect(st);
    if (corner.includes('n')) newH = Math.min(newH, stampEditor.pageSize.height - stampEditor.resize.y);
    else newH = Math.min(newH, top);
    newW = newH * stampAspect(st);
    if(!stampEditor.resize.changed && Math.abs(newW-st.width)*stampEditor.scale<2)return;
    if(!stampEditor.resize.changed){snapshotForUndo();stampEditor.resize.changed=true;}
    st.width = newW; st.height = newH;
    st.x = corner.includes('w') ? right - newW : stampEditor.resize.x;
    st.y = corner.includes('s') ? top - newH : stampEditor.resize.y;
    st.x = Math.max(0, Math.min(stampEditor.pageSize.width - st.width, st.x));
    st.y = Math.max(0, Math.min(stampEditor.pageSize.height - st.height, st.y));
    renderStampOverlays();
  }
  if (stampEditor.cropDrag) {
    const st = getActiveStamp(); if (!st) return;
    const pointer = stampPointer(e);
    let { l, t, r, b } = stampEditor.cropDrag.crop;
    const dx = (pointer.sx - stampEditor.cropDrag.sx) / Math.max(1, st.width);
    const dy = (pointer.sy - stampEditor.cropDrag.sy) / Math.max(1, st.height);
    const corner = stampEditor.cropDrag.corner;
    if (corner.includes('w')) l += dx;
    if (corner.includes('e')) r -= dx;
    if (corner.includes('n')) t += dy;
    if (corner.includes('s')) b -= dy;
    l = Math.max(0, Math.min(.9, l)); r = Math.max(0, Math.min(.9, r));
    t = Math.max(0, Math.min(.9, t)); b = Math.max(0, Math.min(.9, b));
    if (l + r > .92) { const over = l + r - .92; corner.includes('w') ? l -= over : r -= over; }
    if (t + b > .92) { const over = t + b - .92; corner.includes('n') ? t -= over : b -= over; }
    stampEditor.cropDraft = { l, t, r, b };
    stampEditor.cropDraftStampId = st.id;
    renderStampOverlays();
  }
  if (stampEditor.cropMove) {
    const st = getActiveStamp(); if (!st) return;
    const pointer = stampPointer(e);
    const start = normalizedCrop(stampEditor.cropMove.crop);
    const spanX = cropSpanFor(start, 'x');
    const spanY = cropSpanFor(start, 'y');
    const dx = (pointer.sx - stampEditor.cropMove.sx) / Math.max(1, st.width);
    const dy = (pointer.sy - stampEditor.cropMove.sy) / Math.max(1, st.height);
    const l = Math.max(0, Math.min(1 - spanX, start.l + dx));
    const t = Math.max(0, Math.min(1 - spanY, start.t + dy));
    stampEditor.cropDraft = {
      l,
      t,
      r: Math.max(0, 1 - l - spanX),
      b: Math.max(0, 1 - t - spanY),
    };
    stampEditor.cropDraftStampId = st.id;
    renderStampOverlays();
  }
});
document.addEventListener('mouseup', () => {
  if(stampEditor.resize?.changed && getActiveStamp()?.content?.shape==='rect' && window.VulpeditShapes){
    const st=getActiveStamp(),w=st.width,h=st.height;
    const rendered=VulpeditShapes.render(st.content,w/cropSpan(st,'x'),h/cropSpan(st,'y'));
    Object.assign(st,rendered,{width:w,height:h});st.content={...st.content,width:rendered.width,height:rendered.height};
    renderStampOverlays();
  }
  if (stampEditor.drag?.changed || stampEditor.resize?.changed || stampEditor.cropDrag || stampEditor.cropMove) invalidateStampPage();
  stampEditor.drag = null; stampEditor.resize = null; stampEditor.cropDrag = null; stampEditor.cropMove = null;
});

function updateStampControls() {
  window.VulpeditObjects?.sync();
  if (window.refreshPageObjectControls) refreshPageObjectControls();
  const st = getActiveStamp();
  for (const id of ['btn-stamp-flip-x','btn-stamp-flip-y','btn-stamp-del','btn-stamp-crop','btn-stamp-reset-crop']) {
    const el = document.getElementById(id);
    if (el) el.disabled = !st;
  }
  const resetBtn = document.getElementById('btn-stamp-reset-crop');
  if (resetBtn) resetBtn.disabled = !st || !hasCropValue(st.crop);
  const cropBtn = document.getElementById('btn-stamp-crop');
  if (cropBtn) cropBtn.textContent = stampEditor.cropMode ? t('完成裁切') : t('裁切');
  window.VulpeditImageInspector?.sync();
}

function hasCropValue(c) {
  c = normalizedCrop(c);
  return Math.abs(c.l) + Math.abs(c.t) + Math.abs(c.r) + Math.abs(c.b) > .001;
}

function applyCropDraftToStamp(st) {
  const d = normalizedCrop(stampEditor.cropDraft);
  if (!hasCropValue(d)) return false;
  const base = normalizedCrop(st.crop);
  const baseSpanX = cropSpanFor(base, 'x');
  const baseSpanY = cropSpanFor(base, 'y');
  const oldW = st.width;
  const oldH = st.height;

  st.crop = {
    l: base.l + d.l * baseSpanX,
    t: base.t + d.t * baseSpanY,
    r: base.r + d.r * baseSpanX,
    b: base.b + d.b * baseSpanY,
  };
  st.x += d.l * oldW;
  st.y += d.b * oldH;
  st.width = Math.max(12, oldW * cropSpanFor(d, 'x'));
  st.height = Math.max(12, oldH * cropSpanFor(d, 'y'));
  return true;
}

function resetActiveStampCrop() {
  const st = getActiveStamp(); if (!st || !hasCropValue(st.crop)) return;
  const c = normalizedCrop(st.crop);
  const spanX = cropSpanFor(c, 'x');
  const spanY = cropSpanFor(c, 'y');
  const fullW = st.width / spanX;
  const fullH = st.height / spanY;
  snapshotForUndo();
  st.x -= c.l * fullW;
  st.y -= c.b * fullH;
  st.width = fullW;
  st.height = fullH;
  st.crop = { l: 0, t: 0, r: 0, b: 0 };
  st.x = Math.max(0, Math.min(stampEditor.pageSize.width - st.width, st.x));
  st.y = Math.max(0, Math.min(stampEditor.pageSize.height - st.height, st.y));
  stampEditor.cropMode = false;
  stampEditor.cropDrag = null;
  stampEditor.cropMove = null;
  stampEditor.cropDraft = null;
  stampEditor.cropDraftStampId = null;
  invalidateStampPage();
  renderStampOverlays();
  setStatus(t('已重設印章裁切'));
}

function toggleCropMode() {
  const st = getActiveStamp(); if (!st) return;
  if (stampEditor.cropMode) {
    if (stampEditor.cropDraftStampId === st.id && hasCropValue(stampEditor.cropDraft)) {
      snapshotForUndo();
      applyCropDraftToStamp(st);
      invalidateStampPage();
    }
    stampEditor.cropMode = false;
    stampEditor.cropDraft = null;
    stampEditor.cropDraftStampId = null;
    stampEditor.cropDrag = null;
    stampEditor.cropMove = null;
  } else {
    stampEditor.cropMode = true;
    stampEditor.cropDraft = { l: 0, t: 0, r: 0, b: 0 };
    stampEditor.cropDraftStampId = st.id;
  }
  renderStampOverlays();
}

function flipActiveStamp(axis) {
  const st = getActiveStamp(); if (!st) return;
  snapshotForUndo();
  if (axis === 'x') st.flipX = !st.flipX;
  else st.flipY = !st.flipY;
  invalidateStampPage();
  renderStampOverlays();
}

function deleteActiveStamp() {
  const pg = getActiveStampPage(), st = getActiveStamp();
  if (!pg || !st) return;
  snapshotForUndo();
  pg.stamps = (pg.stamps || []).filter(s => s.id !== st.id);
  stampEditor.activeStampId = null;
  invalidateStampPage(pg);
  renderStampEditor();
  setStatus(t('已刪除印章'));
}

// ════════════════════════════════
//  渲染縮圖列表
// ════════════════════════════════
// Use only when page count/order are unchanged; structural edits still rebuild.
function refreshMainThumbs(indices) {
  const container=document.getElementById('left-thumbs');
  const cards=[...container.querySelectorAll('.thumb-card')];
  const changed=[...new Set(indices)].filter(i=>Number.isInteger(i)&&i>=0&&i<state.mainPages.length);
  if(cards.length!==state.mainPages.length||changed.some(i=>Number(cards[i]?.dataset.idx)!==i)){renderMainThumbs();return;}
  const anchor=captureThumbAnchor('left-thumbs');
  for(const i of changed){
    const old=cards[i],buttons=[...old.querySelectorAll('button')],focus=buttons.indexOf(document.activeElement);
    const replacement=buildThumbCard(i,'main');old.before(replacement);disposeThumbCard(old);
    if(focus>=0)replacement.querySelectorAll('button')[focus]?.focus({preventScroll:true});
  }
  restoreThumbAnchor(anchor);
}

function renderMainThumbs() {
  const container = document.getElementById('left-thumbs');
  [...container.querySelectorAll('.thumb-card')].forEach(disposeThumbCard);
  let hint = container.querySelector('.empty-hint');
  if (state.mainPages.length === 0) {
    if (!hint) createEmptyHint(container, 'main');
    return;
  }
  if (hint) hint.remove();
  for (let i = 0; i < state.mainPages.length; i++) container.appendChild(buildThumbCard(i, 'main'));
}

function renderSourceThumbs() {
  const container = document.getElementById('right-thumbs');
  [...container.querySelectorAll('.thumb-card')].forEach(disposeThumbCard);
  let hint = container.querySelector('.empty-hint');
  if (state.sourcePages.length === 0) {
    if (!hint) createEmptyHint(container, 'source');
    return;
  }
  if (hint) hint.remove();
  for (let i = 0; i < state.sourcePages.length; i++) container.appendChild(buildThumbCard(i, 'source'));
}

// ════════════════════════════════
//  建立縮圖卡片
// ════════════════════════════════
function buildThumbCard(i, side) {
  const pg       = side === 'main' ? state.mainPages[i] : state.sourcePages[i];
  const selected = side === 'main' ? state.selectedMain.has(i) : state.selectedSource.has(i);
  const insertedFromSource = side === 'main' && pg.origin === 'source_insert';

  const card = document.createElement('div');
  card.className = 'thumb-card' + (selected ? ' selected' : '') + (side === 'source' ? ' src-card' : '') + (insertedFromSource ? ' source-inserted' : '');
  card.dataset.idx  = i;
  card.dataset.side = side;
  card._thumbPage=pg;
  observeThumbRetention(card);

  // 縮圖（P8-B：未快取者改為進入可視範圍才渲染）
  const cacheKey = thumbCacheKey(pg);
  if (thumbCache.has(cacheKey)) {
    const img = document.createElement('img');
    img.onload=()=>releaseDistantThumb(card);
    img.src = thumbCache.get(cacheKey);
    card.appendChild(img);
  } else {
    const ph = document.createElement('div');
    ph.className = 'thumb-placeholder'; ph.textContent = t('渲染中…');
    card.appendChild(ph);
    armThumbRender(card,ph);
  }

  const label = document.createElement('div');
  label.className = 'thumb-label';
  label.textContent = tr`第 ${i + 1} 頁`;
  card.appendChild(label);

  if (insertedFromSource) {
    const corner = document.createElement('div');
    corner.className = 'source-corner';
    corner.title = t('由右側來源插入');
    card.appendChild(corner);
  }
  if (side === 'main' && pg.stamps?.length) {
    const badge = document.createElement('div');
    badge.className = 'stamp-badge';
    badge.title = tr`本頁有 ${pg.stamps.length} 個印章`;
    badge.textContent = pg.stamps.length > 1 ? `◇${pg.stamps.length}` : '◇';
    card.appendChild(badge);
  }

  // ── 旋轉按鈕（僅左側）──
  if (side === 'main') {
    const bar = document.createElement('div');
    bar.className = 'rotate-bar';
    const btnCCW = document.createElement('button');
    btnCCW.className = 'rot-btn'; btnCCW.title = t('逆時針 90°'); btnCCW.textContent = '↺';
    btnCCW.addEventListener('click', e => { e.stopPropagation(); rotatePage(i, 'ccw'); });
    const btnCW = document.createElement('button');
    btnCW.className = 'rot-btn'; btnCW.title = t('順時針 90°'); btnCW.textContent = '↻';
    btnCW.addEventListener('click', e => { e.stopPropagation(); rotatePage(i, 'cw'); });
    bar.appendChild(btnCCW); bar.appendChild(btnCW);
    card.appendChild(bar);
  }

  card.title=t('Shift＋點選連續頁面；Ctrl／Cmd＋點選個別多選。');
  card.tabIndex = -1;
  card.onclick = e => { card.focus({preventScroll:true}); side === 'main' ? selectMain(i, e) : selectSource(i, e); };
  if(side === 'main') card.title += ' Ctrl+C / Ctrl+V';
  if (side === 'main') card.addEventListener('dblclick', e => {
    if (e.target.closest('button') || e.shiftKey || e.ctrlKey || e.metaKey) return;
    state.selectedMain = new Set([i]); refreshMainSelection(); updateToolbar(); openStampEditor();
  });

  // ── 左側：重排拖曳 ──
  if (side === 'main') {
    card.draggable = true;
    card.addEventListener('dragstart', e => {
      dragMode = 'thumb-reorder'; dragSrcIdx = i;
      // P8-A：拖曳已選取的卡片時，整組選取頁一起移動
      dragSelIdxs = (state.selectedMain.has(i) && state.selectedMain.size > 1)
        ? [...state.selectedMain].sort((a, b) => a - b)
        : [i];
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-thumb-reorder', String(i));
      requestAnimationFrame(() => {
        if (dragMode !== 'thumb-reorder' || !dragSelIdxs) return;
        document.querySelectorAll('#left-thumbs .thumb-card').forEach((c, idx) => {
          if (dragSelIdxs.includes(idx)) c.classList.add('drag-source');
        });
      });
    });
    card.addEventListener('dragover', e => {
      const types = e.dataTransfer.types;
      if (types.includes('application/x-thumb-reorder') || types.includes('application/x-src-insert')) {
        e.preventDefault(); e.stopPropagation();
        e.dataTransfer.dropEffect = types.includes('application/x-thumb-reorder') ? 'move' : 'copy';
        showPageInsertTarget(e, card);
      }
    });
    card.addEventListener('dragleave', e => {
      if (!card.contains(e.relatedTarget)) {
        card.classList.remove('drag-over-card', 'insert-before', 'insert-after');
      }
    });
    card.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation();
      const types = e.dataTransfer.types;
      if (types.includes('application/x-thumb-reorder')) {
        showPageInsertTarget(e, card);
        reorderAtInsertTarget();
        return;
      }
      if (types.includes('application/x-src-insert')) {
        // 插入到指定位置
        showPageInsertTarget(e, card);
        doSrcInsert(srcInsertTarget);
        resetDrag();
      }
    });
    card.addEventListener('dragend', resetDrag);
  }

  // ── 右側：來源拖曳 ──
  if (side === 'source') {
    card.draggable = true;
    card.addEventListener('dragstart', e => {
      dragMode = 'src-insert'; dragSrcIdx = i;
      dragSrcIdxs = (state.selectedSource.has(i) && state.selectedSource.size > 1)
        ? [...state.selectedSource.entries()].sort((a, b) => a[1] - b[1]).map(([idx]) => idx)
        : [i];
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData('application/x-src-insert', dragSrcIdxs.join(','));
      // 自訂拖曳圖示：顯示縮圖
      const img = card.querySelector('img, canvas');
      if (img) {
        try { e.dataTransfer.setDragImage(img, 55, 60); } catch(_) {}
      }
      requestAnimationFrame(() => {
        if (dragMode !== 'src-insert' || !dragSrcIdxs) return;
        document.querySelectorAll('#right-thumbs .thumb-card').forEach((c, idx) => {
          if (dragSrcIdxs.includes(idx)) c.classList.add('drag-source');
        });
      });
    });
    card.addEventListener('dragend', resetDrag);
  }

  return card;
}

// One boundary calculation for both the visible line and the actual drop.
function showPageInsertTarget(event, card = null) {
  if (!card) {
    let best = Infinity;
    for (const candidate of document.querySelectorAll('#left-thumbs .thumb-card')) {
      const r = candidate.getBoundingClientRect();
      const dx = Math.max(r.left-event.clientX, 0, event.clientX-r.right);
      const dy = Math.max(r.top-event.clientY, 0, event.clientY-r.bottom);
      const distance = dx*dx + dy*dy;
      if (distance < best) { best = distance; card = candidate; }
    }
  }
  clearInsertIndicators();
  if (!card) return;
  const r = card.getBoundingClientRect();
  const side = event.clientY > r.bottom ? 'after' : event.clientY < r.top ? 'before'
    : event.clientX < r.left+r.width/2 ? 'before' : 'after';
  card.classList.add('insert-'+side);
  srcInsertTarget = {cardIdx:Number(card.dataset.idx), side};
}
function reorderAtInsertTarget() {
  if (dragSrcIdx === null || !srcInsertTarget) { resetDrag(); return; }
  const moving = dragSelIdxs || [dragSrcIdx], movingSet = new Set(moving);
  const boundary = srcInsertTarget.cardIdx + (srcInsertTarget.side === 'after' ? 1 : 0);
  const target = boundary - moving.filter(k=>k<boundary).length;
  const picked = moving.map(k=>state.mainPages[k]);
  const rest = state.mainPages.filter((_,k)=>!movingSet.has(k));
  rest.splice(target,0,...picked);
  if (rest.every((page,i)=>page===state.mainPages[i])) { resetDrag(); return; }
  snapshotForUndo();state.mainPages=rest;
  state.selectedMain=new Set(picked.map((_,k)=>target+k));
  resetDrag();renderMainThumbs();updateMainHeader();updateToolbar();
  setStatus(moving.length===1 ? tr`頁面已移至第 ${target+1} 頁` : tr`已移動 ${moving.length} 頁`);
}

// ── 清除所有插入指示線 ──
function clearInsertIndicators() {
  document.querySelectorAll('#left-thumbs .insert-before, #left-thumbs .insert-after').forEach(c => {
    c.classList.remove('insert-before', 'insert-after');
  });
  srcInsertTarget = null;
}

function resetDrag() {
  dragMode = null; dragSrcIdx = null; dragSrcIdxs = null; dragSelIdxs = null;
  clearInsertIndicators();
  document.querySelectorAll('.thumb-card').forEach(c =>
    c.classList.remove('drag-source', 'drag-over-card'));
  document.getElementById('left-thumbs').classList.remove('src-drag-active');
}

// ── 執行來源插入 ──
function doSrcInsert(target) {
  const srcIdxs = dragSrcIdxs?.length ? dragSrcIdxs : (dragSrcIdx === null ? [] : [dragSrcIdx]);
  if (!srcIdxs.length) return;

  let insertAt;
  if (!target) {
    // 拖到空白區：插入最後
    insertAt = state.mainPages.length;
  } else {
    insertAt = target.side === 'before' ? target.cardIdx : target.cardIdx + 1;
  }

  snapshotForUndo();
  const newPages = srcIdxs.map(idx => ({ ...state.sourcePages[idx], id: uid(), origin: 'source_insert' }));
  state.mainPages.splice(insertAt, 0, ...newPages);
  if (!state.mainFileName) state.mainFileName = t('新文件.pdf');
  state.selectedMain.clear();
  for (let k = 0; k < newPages.length; k++) state.selectedMain.add(insertAt + k);
  renderMainThumbs(); updateMainHeader(); updateToolbar();
  setStatus(newPages.length === 1
    ? tr`已插入 1 頁到第 ${insertAt+1} 頁`
    : tr`已插入 ${newPages.length} 頁，自第 ${insertAt+1} 頁開始`);
  showToast(newPages.length === 1 ? t('＋ 已插入（Ctrl+Z 可復原）') : tr`＋ 已插入 ${newPages.length} 頁（Ctrl+Z 可復原）`);
}

// ════════════════════════════════
//  左側 thumb-area 背景事件
//  （游標在卡片之間的空白時觸發）
// ════════════════════════════════
document.getElementById('left-thumbs').addEventListener('dragover', e => {
  const types = e.dataTransfer.types;
  // 內部拖曳一律優先判斷（v1.5.1-F 修正）：
  // Chromium 拖曳含 <img> 的縮圖時 types 會自動帶 'Files'，
  // 若先檢查 Files 會把「重排/插入」誤判成外部檔案拖入
  if (dragMode === 'thumb-reorder' || types.includes('application/x-thumb-reorder')) {
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    showPageInsertTarget(e);
    return;
  }
  if (dragMode === 'src-insert' || types.includes('application/x-src-insert')) {
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    document.getElementById('left-thumbs').classList.add('src-drag-active');
    showPageInsertTarget(e);
    return;
  }
  if (types.includes('Files')) {
    e.preventDefault();
    document.getElementById('left-panel').classList.add('file-drag-over');
  }
});

document.getElementById('left-thumbs').addEventListener('dragleave', e => {
  const area = document.getElementById('left-thumbs');
  if (!area.contains(e.relatedTarget)) {
    document.getElementById('left-panel').classList.remove('file-drag-over');
    area.classList.remove('src-drag-active');
    clearInsertIndicators();
  }
});

document.getElementById('left-thumbs').addEventListener('drop', async e => {
  e.preventDefault();
  const types = e.dataTransfer.types;
  document.getElementById('left-panel').classList.remove('file-drag-over');
  document.getElementById('left-thumbs').classList.remove('src-drag-active');

  // 內部拖曳優先：空隙使用與亮線相同的落點，不可誤當檔案載入
  if (dragMode === 'thumb-reorder') { showPageInsertTarget(e); reorderAtInsertTarget(); return; }
  if (dragMode === 'src-insert') {
    showPageInsertTarget(e);
    doSrcInsert(srcInsertTarget);
    resetDrag(); return;
  }
  if (types.includes('Files')) {
    const file = e.dataTransfer.files[0];
    if (file) await loadMainFile(file);
    resetDrag();
  }
});

// ════════════════════════════════
//  右側：外部檔案拖入
// ════════════════════════════════
document.getElementById('right-thumbs').addEventListener('dragover', e => {
  if (dragMode) return;   // 內部拖曳不觸發外部檔案覆蓋層（v1.5.1-F）
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  document.getElementById('right-panel').classList.add('file-drag-over');
});
document.getElementById('right-thumbs').addEventListener('dragleave', e => {
  const area = document.getElementById('right-thumbs');
  if (!area.contains(e.relatedTarget))
    document.getElementById('right-panel').classList.remove('file-drag-over');
});
document.getElementById('right-thumbs').addEventListener('drop', async e => {
  e.preventDefault();
  document.getElementById('right-panel').classList.remove('file-drag-over');
  if (dragMode) { resetDrag(); return; }   // 內部拖曳放開在右側 → 取消（v1.5.1-F）
  if (!e.dataTransfer.types.includes('Files')) return;
  const files = [...e.dataTransfer.files];
  if (files.length) await loadSourceFiles(files);
});

// ════════════════════════════════
//  選取邏輯
// ════════════════════════════════
// Track page identity so a reordered page remains the range anchor; removed/reloaded pages cannot anchor.
const pageSelectionAnchors={main:null,source:null};
function selectPageRange(side,idx,e) {
  const pages=side==='main'?state.mainPages:state.sourcePages;
  const selected=side==='main'?state.selectedMain:state.selectedSource;
  if(documentIO.busy||!pages[idx])return;
  const additive=!!(e?.ctrlKey||e?.metaKey);
  const anchor=selected.size?pages.findIndex(pg=>pg.id===pageSelectionAnchors[side]):-1;
  const add=i=>side==='main'?selected.add(i):selected.has(i)?null:selected.set(i,selected.size+1);
  if(e?.shiftKey&&anchor>=0){
    if(!additive)selected.clear();
    for(let i=Math.min(anchor,idx);i<=Math.max(anchor,idx);i++)add(i);
  }else{
    if(!additive)selected.clear();
    if(additive&&selected.has(idx)){
      if(side==='source'){const order=selected.get(idx);selected.delete(idx);for(const [i,n] of selected)if(n>order)selected.set(i,n-1);}
      else selected.delete(idx);
    }else add(idx);
    pageSelectionAnchors[side]=pages[idx].id;
  }
  if(side==='main')refreshMainSelection();else refreshSourceSelection();
  updateToolbar();
}
function selectMain(idx,e){selectPageRange('main',idx,e);}
function selectSource(idx,e){selectPageRange('source',idx,e);}
function selectAllSourcePages() {
  if (!state.sourcePages.length) return;
  state.selectedSource.clear();
  for (let i = 0; i < state.sourcePages.length; i++) {
    state.selectedSource.set(i, i + 1);
  }
  refreshSourceSelection(); updateToolbar();
  setStatus(tr`來源已全選 ${state.sourcePages.length} 頁`);
}
function refreshMainSelection() {
  document.querySelectorAll('#left-thumbs .thumb-card').forEach(c =>
    c.classList.toggle('selected', state.selectedMain.has(+c.dataset.idx)));
}
function refreshSourceSelection() {
  document.querySelectorAll('#right-thumbs .thumb-card').forEach(c => {
    const idx   = +c.dataset.idx;
    const order = state.selectedSource.get(idx);   // undefined = 未選取
    c.classList.toggle('selected', order !== undefined);
    let badge = c.querySelector('.sel-order-badge');
    if (order !== undefined) {
      if (!badge) { badge = document.createElement('div'); badge.className = 'sel-order-badge'; c.appendChild(badge); }
      badge.textContent = order;
    } else {
      if (badge) badge.remove();
    }
  });
}

// ════════════════════════════════
//  Header / Toolbar
// ════════════════════════════════
function updateMainHeader() {
  const n = state.mainPages.length;
  document.getElementById('left-title').textContent  = state.mainFileName ? tr`主 PDF：${state.mainFileName}` : t('主 PDF（尚未載入）');
  document.getElementById('left-count').textContent  = n ? tr`${n} 頁` : '';
  document.getElementById('st-main').textContent     = state.mainFileName ? tr`${state.mainFileName} (${n}頁)` : t('未載入');
}
function updateSourceHeader() {
  const n = state.sourcePages.length;
  const sourceLabel = state.sourceFileCount > 1 ? tr`${state.sourceFileCount} 個檔案` : state.sourceFileName;
  document.getElementById('right-title').textContent = sourceLabel ? tr`來源：${sourceLabel}` : t('來源（尚未載入）');
  document.getElementById('right-count').textContent = n ? tr`${n} 頁` : '';
  document.getElementById('st-src').textContent      = sourceLabel ? tr`${sourceLabel} (${n}頁)` : t('未載入');
}
function updateToolbar() {
  const hasMain = state.mainPages.length > 0;
  const selMain = state.selectedMain.size > 0;
  const selSrc  = state.selectedSource.size > 0;
  document.getElementById('btn-del').disabled    = !(hasMain && selMain);
  document.getElementById('btn-up').disabled     = !(hasMain && selMain);
  document.getElementById('btn-down').disabled   = !(hasMain && selMain);
  document.getElementById('btn-top').disabled    = !(hasMain && selMain);
  document.getElementById('btn-bot').disabled    = !(hasMain && selMain);
  document.getElementById('btn-stamp').disabled  = !(hasMain && state.selectedMain.size > 0);
  document.getElementById('btn-page-edit').disabled = !(hasMain && state.selectedMain.size === 1);
  document.getElementById('btn-save').disabled   = !hasMain;
  for(const id of ['btn-save-options','btn-batch-size']){const el=document.getElementById(id);if(el)el.disabled=!hasMain;}
  document.getElementById('btn-save-pages').disabled = !hasMain;
  document.getElementById('btn-save-range').disabled = !hasMain;
  document.getElementById('btn-insert').disabled = !selSrc;  // 左側無 PDF 也可插入
  document.getElementById('btn-merge').disabled  = !(state.selectedSource.size >= 2);
  document.getElementById('btn-src-all').disabled = !state.sourcePages.length;
  document.getElementById('btn-selmenu').disabled = !hasMain;
  document.getElementById('st-sel').textContent =
    selMain ? tr`已選 ${state.selectedMain.size} 頁` : '';
  window.VulpeditPageNav?.sync();
  window.VulpeditStamp?.sync();
}

// ════════════════════════════════
//  批次選取（P8-D）
// ════════════════════════════════
function toggleSelMenu(e) {
  e.stopPropagation();
  document.getElementById('sel-menu').classList.toggle('show');
}
function closeSelMenu() { document.getElementById('sel-menu').classList.remove('show'); }

function applySelection(indices, label) {
  state.selectedMain = new Set(indices);
  refreshMainSelection(); updateToolbar(); closeSelMenu();
  setStatus(tr`已選 ${state.selectedMain.size} 頁`);
}
function selectAllPages() {
  if (!state.mainPages.length) return;
  applySelection(state.mainPages.map((_, i) => i), t('全選'));
}
function invertSelection() {
  if (!state.mainPages.length) return;
  applySelection(state.mainPages.map((_, i) => i).filter(i => !state.selectedMain.has(i)), t('反選'));
}
function selectOddPages() {
  if (!state.mainPages.length) return;
  applySelection(state.mainPages.map((_, i) => i).filter(i => i % 2 === 0), t('奇數頁'));
}
function selectEvenPages() {
  if (!state.mainPages.length) return;
  applySelection(state.mainPages.map((_, i) => i).filter(i => i % 2 === 1), t('偶數頁'));
}

// 解析「1-5, 8, 10-12」格式，回傳 0-based index Set；格式錯誤回傳 null
function parseRangeSpec(spec, max) {
  const out = new Set();
  for (const part of spec.split(/[,，、\s]+/)) {
    if (!part) continue;
    const m = part.match(/^(\d+)\s*[-–~]\s*(\d+)$/);
    if (m) {
      let a = +m[1], b = +m[2];
      if (a > b) [a, b] = [b, a];
      for (let p = a; p <= b; p++) if (p >= 1 && p <= max) out.add(p - 1);
    } else if (/^\d+$/.test(part)) {
      const p = +part;
      if (p >= 1 && p <= max) out.add(p - 1);
    } else {
      return null;
    }
  }
  return out;
}
function openRangeSelect() {
  if (!state.mainPages.length) return;
  closeSelMenu();
  showInputModal(
    t('頁碼範圍選取'),
    tr`輸入頁碼或範圍，以逗號分隔（共 ${state.mainPages.length} 頁）`,
    t('例：1-5, 8, 10-12'),
    val => {
      const set = parseRangeSpec(val, state.mainPages.length);
      if (!set || !set.size) { showToast(t('⚠ 格式無法解析或無符合頁碼')); return; }
      applySelection(set, t('範圍選取'));
    });
}
// 點擊選單外部時關閉
document.addEventListener('click', e => {
  if (!document.getElementById('sel-menu-wrap').contains(e.target)) closeSelMenu();
});

// ════════════════════════════════
//  刪除
// ════════════════════════════════
function deleteSelected() {
  if (!state.selectedMain.size) { alert(t('請先選取要刪除的頁面')); return; }
  if (state.mainPages.length <= state.selectedMain.size) { alert(t('不能刪除全部頁面，至少保留一頁')); return; }
  const idxs = [...state.selectedMain].sort((a,b) => b-a);
  showModal(t('刪除確認'),
    state.selectedMain.size === 1 ? tr`確定要刪除第 ${idxs[0]+1} 頁嗎？` : tr`確定要刪除選取的 ${state.selectedMain.size} 頁嗎？`,
    () => {
      snapshotForUndo();
      idxs.forEach(idx => state.mainPages.splice(idx, 1));
      state.selectedMain.clear();
      renderMainThumbs(); updateMainHeader(); updateToolbar();
      setStatus(tr`已刪除 ${idxs.length} 頁`);
      showToast(tr`✕ 已刪除 ${idxs.length} 頁（Ctrl+Z 可復原）`);
    });
}

// ════════════════════════════════
//  排序（按鈕）
// ════════════════════════════════
// 支援多頁移動（P8-A）：選取頁整組上移/下移/移到最前/最後，保持相對順序
function movePage(dir) {
  const n = state.mainPages.length;
  if (!state.selectedMain.size) return;
  const sel = [...state.selectedMain].sort((a, b) => a - b);
  let result, newSel;

  if (dir === 'top' || dir === 'bot') {
    const picked = sel.map(i => state.mainPages[i]);
    const rest   = state.mainPages.filter((_, i) => !state.selectedMain.has(i));
    result = dir === 'top' ? [...picked, ...rest] : [...rest, ...picked];
    newSel = dir === 'top'
      ? picked.map((_, k) => k)
      : picked.map((_, k) => n - picked.length + k);
    if (sel.every((v, k) => v === newSel[k])) return;   // 位置未變
  } else {
    if (dir === -1 && sel[0] === 0)     return;          // 已在最頂
    if (dir === 1 && sel[sel.length - 1] === n - 1) return; // 已在最底
    const arr   = state.mainPages.slice();
    const order = dir === -1 ? sel : sel.slice().reverse();
    for (const i of order) {
      const j = i + dir;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    result = arr;
    newSel = sel.map(i => i + dir);
  }

  snapshotForUndo();
  state.mainPages = result;
  state.selectedMain = new Set(newSel);
  renderMainThumbs(); updateMainHeader(); updateToolbar();
  setStatus(sel.length === 1
    ? tr`頁面已移至第 ${newSel[0] + 1} 頁`
    : tr`已移動 ${sel.length} 頁`);
}

// ════════════════════════════════
//  插入（按鈕）
// ════════════════════════════════
function insertSelected() {
  if (!state.selectedSource.size) { alert(t('請先在右側選取要插入的頁面')); return; }
  const pos = document.getElementById('insert-position').value;
  const srcIdxs = [...state.selectedSource.keys()].sort((a,b) => a-b);
  const newPages = srcIdxs.map(i => ({ ...state.sourcePages[i], id: uid(), origin: 'source_insert' }));
  let insertAt;
  if (pos === 'first') insertAt = 0;
  else if (pos === 'last') insertAt = state.mainPages.length;
  else insertAt = !state.selectedMain.size ? state.mainPages.length
    : (pos === 'before' ? Math.min(...state.selectedMain) : Math.min(...state.selectedMain) + 1);
  snapshotForUndo();
  state.mainPages.splice(insertAt, 0, ...newPages);
  if (!state.mainFileName) state.mainFileName = t('新文件.pdf');
  state.selectedMain.clear();
  for (let i = insertAt; i < insertAt + newPages.length; i++) state.selectedMain.add(i);
  renderMainThumbs(); updateMainHeader(); updateToolbar();
  setStatus(tr`已插入 ${newPages.length} 頁到第 ${insertAt+1} 頁`);
  showToast(tr`＋ 插入 ${newPages.length} 頁（Ctrl+Z 可復原）`);
}

// ════════════════════════════════
//  Data URL → ArrayBuffer（不使用 fetch，相容 CSP connect-src 'none'）
// ════════════════════════════════
function dataUrlToArrayBuffer(dataUrl) {
  const base64 = dataUrl.split(',')[1];
  const binary = atob(base64);
  const bytes  = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function sanitizeFileStem(name) {
  return (name || 'pages')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '') || 'pages';
}

// One copier per source/destination pair preserves shared fonts/images across pages.
// Mutable page containers remain private: stamping one page must not edit siblings.
const exportPdfCopiers = new WeakMap();
async function copyPdfPageForExport(outDoc, srcDoc, index) {
  let sources=exportPdfCopiers.get(outDoc);
  if(!sources){sources=new WeakMap();exportPdfCopiers.set(outDoc,sources);}
  let copier=sources.get(srcDoc);
  if(!copier){await srcDoc.flush();copier=PDFLib.PDFObjectCopier.for(srcDoc.context,outDoc.context);sources.set(srcDoc,copier);}
  const node=copier.copy(srcDoc.getPage(index).node),N=PDFLib.PDFName.of;
  const resources=node.Resources();
  if(resources){
    const own=resources.clone(outDoc.context);
    for(const name of ['Font','XObject','ExtGState','ColorSpace','Pattern','Shading','Properties']){
      const key=N(name),value=resources.get(key),dict=value&&outDoc.context.lookup(value);
      if(dict instanceof PDFLib.PDFDict)own.set(key,dict.clone(outDoc.context));
    }
    node.set(N('Resources'),own);
  }
  for(const name of ['Contents','Annots']){
    const key=N(name),value=node.get(key),array=value&&outDoc.context.lookup(value);
    if(array instanceof PDFLib.PDFArray)node.set(key,array.clone(outDoc.context));
  }
  return PDFLib.PDFPage.of(node,outDoc.context.register(node),outDoc);
}

// EXIF maps the encoded JPEG's unit square to visible PDF axes (bottom left).
// Apply it only when embedding the original JPEG. Canvas edits already have upright pixels.
function photoOrientation(buf) {
  return ImageHeaders.jpeg(new Uint8Array(buf,0,Math.min(buf.byteLength,IMAGE_LIMITS.headerBytes))).exif;
}
function drawPhoto(page,emb,box,orientation){
  const {x,y,width:w,height:h}=box;
  if(orientation===1)return page.drawImage(emb,{x,y,width:w,height:h});
  const matrix=[
    null,null,[-w,0,0,h,x+w,y],[-w,0,0,-h,x+w,y+h],[w,0,0,-h,x,y+h],
    [0,-h,-w,0,x+w,y+h],[0,-h,w,0,x,y+h],[0,h,w,0,x,y],[0,h,-w,0,x+w,y]
  ][orientation];
  page.pushOperators(PDFLib.pushGraphicsState(),PDFLib.concatTransformationMatrix(...matrix));
  try{page.drawImage(emb,{x:0,y:0,width:1,height:1});}
  finally{page.pushOperators(PDFLib.popGraphicsState());}
}

async function appendPageToPdfDocument(outDoc, pg, pdfCache, cleanLinks=false) {
  cleanLinks=cleanLinks||!!pg.requiresResourceCleanup||!!pg.requiresLinkRebuild||state.mainPages.some(p=>p.requiresResourceCleanup||p.requiresLinkRebuild);
  let links=[];
  let page;
  if (pg.sourceType === 'image') {
    const mime = pg.imageDataUrl.split(';')[0].split(':')[1];
    const buf  = dataUrlToArrayBuffer(pg.imageDataUrl);
    const emb  = (mime === 'image/jpeg' || mime === 'image/jpg')
      ? await outDoc.embedJpg(buf) : await outDoc.embedPng(buf);
    const exif = mime==='image/jpeg'||mime==='image/jpg' ? photoOrientation(buf) : 1;
    const size = pg.pageSize || (exif>=5 ? {width:emb.height,height:emb.width} : {width:emb.width,height:emb.height});
    page = outDoc.addPage([size.width, size.height]);
    const box={x:0,y:0,...size,turns:pg.viewTurns};
    await drawTurnedObject(page,box,rect=>drawPhoto(page,emb,rect,exif));
  } else {
    let srcDoc = pdfCache.get(pg.pdfBytes);
    if (!srcDoc) {
      srcDoc = await PDFLib.PDFDocument.load(pg.pdfBytes, { updateMetadata: false });
      pdfCache.set(pg.pdfBytes, srcDoc);
    }
    const node=srcDoc.getPage(pg.pageIndex).node,key=PDFLib.PDFName.of('Annots'),annotations=node.get(key);
    // A copied destination reference can point at a detached clone of the target.
    // Defer ordinary internal links until the output page tree is complete.
    if(cleanLinks){
      links=readOrdinaryLinks(srcDoc,node,state.mainPages.findIndex(p=>p.id===pg.id)+1);
    }else{
      links=null;
      if(annotations){
        try{
          const parsed=readOrdinaryLinks(srcDoc,node,outDoc.getPageCount()+1);
          if(parsed.some(link=>link.targetIndex!==undefined))links=parsed;
        }catch(error){
          // Plain export preserves mixed and unsupported annotations as before.
          // Cleanup above always requires a fully verified set of links.
          if(!error.pdfCleanReason)throw error;
        }
      }
    }
    if(links!==null&&annotations)node.delete(key);
    try{page=outDoc.addPage(await copyPdfPageForExport(outDoc,srcDoc,pg.pageIndex));}
    finally{if(links!==null&&annotations)node.set(key,annotations);}
    if(pg.viewTurns)page.setRotation(PDFLib.degrees((page.getRotation().angle%360 + 360 + pg.viewTurns*90)%360));
  }

  if (pg.stamps?.length) {
    if (pg.sourceType !== 'image') {
      const geometry = await getPdfPageGeometry(pg);
      page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...geometry.toPdf));
      try { await drawStampsOnPdfPage(outDoc, page, pg.stamps); }
      finally { page.pushOperators(PDFLib.popGraphicsState()); }
    } else {
      await drawStampsOnPdfPage(outDoc, page, pg.stamps);
    }
  }
  recordOutputLinks(outDoc,page,pg,links);
  return page;
}

async function makeSinglePagePdf(pg, pdfCache) {
  const outDoc = await PDFLib.PDFDocument.create();
  await appendPageToPdfDocument(outDoc, pg, pdfCache);
  return await saveEditedPdf(outDoc, state.mainPages, [pg]);
}

async function renderStampImageDataUrl(st, targetW = null) {
  if(st.turns){
    const src=await renderStampImageDataUrl(rawStamp(st),targetW);
    const img=await loadImage(src),canvas=document.createElement('canvas');
    try{
      canvas.width=st.turns%2?img.height:img.width;
      canvas.height=st.turns%2?img.width:img.height;
      paintTurnedImage(canvas.getContext('2d'),img,0,0,canvas.width,canvas.height,st.turns);
      return encodePng(canvas);
    }finally{canvas.width=canvas.height=0;}
  }
  const hasCrop = st.crop && (st.crop.l || st.crop.t || st.crop.r || st.crop.b);
  if (st.type === 'image' && stampImageFilter(st)==='none' && (st.opacity??1)===1 && !hasCrop && !st.flipX && !st.flipY) return st.imageDataUrl;
  if (st.type === 'pdf_page' && !hasCrop && !st.flipX && !st.flipY && !targetW) return st.previewDataUrl;

  const src = st.type === 'pdf_page'
    ? await renderPdfPageToDataUrl(st.pdfBytes, st.pageIndex, targetW || Math.max(1200, Math.round(st.naturalW * 2)))
    : st.imageDataUrl;
  const img = await loadImage(src);
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const c = st.crop || { l: 0, t: 0, r: 0, b: 0 };
  const sx = Math.round(c.l * imgW);
  const sy = Math.round(c.t * imgH);
  const sw = Math.max(1, Math.round((1 - c.l - c.r) * imgW));
  const sh = Math.max(1, Math.round((1 - c.t - c.b) * imgH));
  const canvas = document.createElement('canvas');
  canvas.width = sw; canvas.height = sh;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.translate(st.flipX ? sw : 0, st.flipY ? sh : 0);
  ctx.scale(st.flipX ? -1 : 1, st.flipY ? -1 : 1);
  ctx.globalAlpha=st.opacity??1;
  ctx.filter=stampImageFilter(st);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  ctx.restore();
  return canvas.toDataURL('image/png');
}

async function drawRasterStampOnPdfPage(outDoc, page, st) {
  const dataUrl = await renderStampImageDataUrl(st, Math.max(1200, Math.round(st.naturalW * 2)));
  const mime = dataUrl.split(';')[0].split(':')[1];
  const buf = dataUrlToArrayBuffer(dataUrl);
  const emb = (mime === 'image/jpeg' || mime === 'image/jpg')
    ? await outDoc.embedJpg(buf) : await outDoc.embedPng(buf);
  // pdf-lib 1.17.1 is integrity-pinned. PNG transparent RGB defaults to black;
  // some PDF viewers blend that hidden black into a visible hairline at /SMask edges.
  // For a uniform-color shape only, extend its visible color into fully transparent
  // samples. Keep alpha, geometry, opacity, and every visible sample unchanged.
  const png = st.content?.kind === 'shape' ? emb.embedder?.image : null;
  if (png?.rgbChannel && png.alphaChannel) {
    const rgb = png.rgbChannel, alpha = png.alphaChannel;
    let color = null, uniform = rgb.length === alpha.length * 3;
    for (let i = 0; uniform && i < alpha.length; i++) {
      if (!alpha[i]) continue;
      const j = i * 3;
      if (!color) color = [rgb[j], rgb[j+1], rgb[j+2]];
      else if (rgb[j] !== color[0] || rgb[j+1] !== color[1] || rgb[j+2] !== color[2]) uniform = false;
    }
    if (uniform && color) for (let i = 0; i < alpha.length; i++) {
      if (alpha[i]) continue;
      rgb[i*3] = color[0]; rgb[i*3+1] = color[1]; rgb[i*3+2] = color[2];
    }
  }
  drawPhoto(page,emb,st,mime==='image/jpeg'||mime==='image/jpg' ? photoOrientation(buf) : 1);
}

async function drawPdfPageStampOnPdfPage(outDoc, page, st) {
  if (st.flipX || st.flipY) {
    await drawRasterStampOnPdfPage(outDoc, page, st);
    return;
  }
  const srcDoc = await PDFLib.PDFDocument.load(st.pdfBytes.slice(0), { updateMetadata: false });
  const srcPage = srcDoc.getPage(st.pageIndex);
  const c = st.crop || { l: 0, t: 0, r: 0, b: 0 };
  const bbox = {
    left: c.l * st.naturalW,
    bottom: c.b * st.naturalH,
    right: (1 - c.r) * st.naturalW,
    top: (1 - c.t) * st.naturalH,
  };
  const embedded = await outDoc.embedPage(srcPage, bbox);
  page.drawPage(embedded, { x: st.x, y: st.y, width: st.width, height: st.height });
}

// Local PDF axes use the lower left corner of the unturned object as origin.
async function drawTurnedObject(page, st, draw) {
  const {turns,x,y,width:w,height:h}=st;
  if(!turns)return draw(st);
  const matrix = turns===1 ? [0,-1,1,0,x,y+h] : turns===2 ? [-1,0,0,-1,x+w,y+h] : [0,1,-1,0,x+w,y];
  page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...matrix));
  try { await draw(rawStamp(st)); }
  finally { page.pushOperators(PDFLib.popGraphicsState()); }
}

async function drawStampsOnPdfPage(outDoc, page, stamps) {
  for (const st of stamps) {
    const draw = st.type === 'pdf_page' ? drawPdfPageStampOnPdfPage : drawRasterStampOnPdfPage;
    await drawTurnedObject(page,st,raw=>draw(outDoc,page,raw));
  }
}

const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = ZIP_CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function writeU16(bytes, offset, value) {
  bytes[offset] = value & 0xFF;
  bytes[offset + 1] = (value >>> 8) & 0xFF;
}
function writeU32(bytes, offset, value) {
  bytes[offset] = value & 0xFF;
  bytes[offset + 1] = (value >>> 8) & 0xFF;
  bytes[offset + 2] = (value >>> 16) & 0xFF;
  bytes[offset + 3] = (value >>> 24) & 0xFF;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  };
}

function concatBytes(parts) {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}

function createZip(files) {
  const encoder = new TextEncoder();
  const now = dosDateTime();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);

    writeU32(local, 0, 0x04034b50);
    writeU16(local, 4, 20);
    writeU16(local, 6, 0x0800);
    writeU16(local, 8, 0);
    writeU16(local, 10, now.time);
    writeU16(local, 12, now.date);
    writeU32(local, 14, crc);
    writeU32(local, 18, data.length);
    writeU32(local, 22, data.length);
    writeU16(local, 26, nameBytes.length);
    writeU16(local, 28, 0);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    writeU32(central, 0, 0x02014b50);
    writeU16(central, 4, 20);
    writeU16(central, 6, 20);
    writeU16(central, 8, 0x0800);
    writeU16(central, 10, 0);
    writeU16(central, 12, now.time);
    writeU16(central, 14, now.date);
    writeU32(central, 16, crc);
    writeU32(central, 20, data.length);
    writeU32(central, 24, data.length);
    writeU16(central, 28, nameBytes.length);
    writeU16(central, 30, 0);
    writeU16(central, 32, 0);
    writeU16(central, 34, 0);
    writeU16(central, 36, 0);
    writeU32(central, 38, 0);
    writeU32(central, 42, offset);
    central.set(nameBytes, 46);

    localParts.push(local, data);
    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralStart = offset;
  const centralBytes = concatBytes(centralParts);
  const end = new Uint8Array(22);
  writeU32(end, 0, 0x06054b50);
  writeU16(end, 8, files.length);
  writeU16(end, 10, files.length);
  writeU32(end, 12, centralBytes.length);
  writeU32(end, 16, centralStart);
  writeU16(end, 20, 0);

  return concatBytes([...localParts, centralBytes, end]);
}

// ════════════════════════════════
//  頁面旋轉
// ════════════════════════════════

function turnCrop(crop, turns) {
  let c=normalizedCrop(crop);
  for(let n=0;n<turns;n++)c={l:c.b,t:c.l,r:c.t,b:c.r};
  return c;
}

// Crop edges and mirror controls follow the displayed axes. Keep the original asset intact.
function rawStamp(st) {
  if(!st.turns)return st;
  const odd=st.turns%2;
  return {...st,x:0,y:0,turns:0,width:odd?st.height:st.width,height:odd?st.width:st.height,
    flipX:odd?st.flipY:st.flipX,flipY:odd?st.flipX:st.flipY,crop:turnCrop(st.crop,4-st.turns)};
}

function turnStamp(st, size, delta) {
  const cw=delta===1;
  return {...st,turns:((st.turns||0)+delta)%4,
    x:cw?st.y:size.height-st.y-st.height, y:cw?size.width-st.x-st.width:st.x,
    width:st.height,height:st.width,flipX:st.flipY,flipY:st.flipX,crop:turnCrop(st.crop,delta)};
}

// Serialize repeated turns. A failed geometry read leaves the page and history untouched.
let rotationTail=Promise.resolve(), rotationsPending=0;
function rotatePage(i, dir) {
  const pg=state.mainPages[i];
  if(!pg || (documentIO.busy && !rotationsPending) || document.getElementById('stamp-overlay').classList.contains('show'))return Promise.resolve(false);
  if(rotationsPending===0)setDocumentBusy(true);
  rotationsPending++;
  const job=rotationTail.then(async()=>{
    if(state.mainPages[i]!==pg)return false;
    setStatus(t('旋轉中...'));
    const size=await getPageNaturalSize(pg),delta=dir==='cw'?1:3;
    if(![size.width,size.height].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid page dimensions');
    if(state.mainPages[i]!==pg)return false;
    const stamps=pg.stamps?.map(st=>turnStamp(st,size,delta));
    snapshotForUndo();
    pg.viewTurns=((pg.viewTurns||0)+delta)%4;
    if(pg.sourceType==='image')pg.pageSize={width:size.height,height:size.width};
    if(stamps)pg.stamps=stamps;
    invalidateStampPage(pg);
    refreshMainThumbs([i]);
    setStatus(tr`第 ${i + 1} 頁已旋轉`);
    return true;
  }).finally(()=>{rotationsPending--;if(!rotationsPending)setDocumentBusy(false);});
  rotationTail=job.catch(()=>{
    const message=t('旋轉失敗，請確認頁面能正常讀取。');
    setStatus(message);showToast(message);
  });
  return job;
}

// ════════════════════════════════
//  另存新 PDF
// ════════════════════════════════
async function saveAsPDF() {
  if(documentIO.busy)return;
  if(window.pageDraftChanged && pageEdit.draft && !applyContentEditor())return;
  if (!state.mainPages.length) { alert(t('沒有可儲存的頁面')); return; }
  const task=beginExport();
  const pages=state.mainPages.map(clonePageForUndo), outputRevision=editRevision;
  showProgress(t('準備輸出 PDF...'), 5); setStatus(t('輸出中...'));
  try {
    const outDoc   = await PDFLib.PDFDocument.create();
    const total    = pages.length;
    const pdfCache = new Map();

    for (let i = 0; i < total; i++) {
      await exportCheckpoint(task);
      const pg = pages[i];
      showProgress(tr`合成第 ${i+1}/${total} 頁...`, 5 + (i/total)*90);
      await appendPageToPdfDocument(outDoc, pg, pdfCache);
    }
    showProgress(t('寫入檔案...'), 97);
    await exportCheckpoint(task);
    const bytes = await saveEditedPdf(outDoc, pages);
    await exportCheckpoint(task);
    const baseName = sanitizeFileStem((state.mainFileName || 'output').replace(/\.pdf$/i, ''));
    const downloadName=baseName+'_edited.pdf';downloadDocument(bytes,'application/pdf',downloadName);
    exportedRevision=outputRevision;refreshSessionState();
    hideProgress();
    setStatus(tr`已輸出：${downloadName}（${total} 頁）`);
    showToast(pt('已產生下載，請確認檔案已存妥。'), 3000);
  } catch(err) { hideProgress();if(err.exportCancelled)reportExportCancelled();else {alert(t('輸出失敗：') + (err.pageEditMessage||err.message)); setStatus(t('輸出失敗'));} }
  finally {setDocumentBusy(false);}
}

function exportPagesAsZip() {
  if(documentIO.busy)return;
  if(window.pageDraftChanged && pageEdit.draft && !applyContentEditor())return;
  if (!state.mainPages.length) { alert(t('沒有可儲存的頁面')); return; }
  const baseName = sanitizeFileStem((state.mainFileName || 'pages').replace(/\.pdf$/i, ''));
  showInputModal(
    t('個別分頁存檔'),
    tr`輸入檔名前綴，將輸出 ${state.mainPages.length} 個 PDF 並打包為 ZIP`,
    baseName,
    async val => {
      if(documentIO.busy)return;
      const task=beginExport();
      const pages=state.mainPages.map(clonePageForUndo),outputRevision=editRevision;
      const stem = sanitizeFileStem(val);
      const total = pages.length;
      const pad = Math.max(2, String(total).length);
      const pdfCache = new Map();
      const files = [];

      showProgress(t('準備個別分頁...'), 5); setStatus(t('個別分頁輸出中...'));
      try {
        for (let i = 0; i < total; i++) {
          await exportCheckpoint(task);
          showProgress(tr`建立第 ${i + 1}/${total} 頁 PDF...`, 5 + (i / total) * 75);
          const num = String(i + 1).padStart(pad, '0');
          const bytes = await makeSinglePagePdf(pages[i], pdfCache);
          files.push({ name: `${stem}_${num}.pdf`, data: bytes });
        }

        showProgress(t('打包 ZIP...'), 88);
        await exportCheckpoint(task);
        const zipBytes = createZip(files);
        await exportCheckpoint(task);
        const zipName = `${stem}_pages.zip`;
        downloadDocument(zipBytes,'application/zip',zipName);exportedRevision=outputRevision;refreshSessionState();
        hideProgress();
        setStatus(tr`已輸出：${zipName}（${total} 個 PDF）`);
        showToast(pt('已產生下載，請確認檔案已存妥。'), 3000);
      } catch(err) {
        hideProgress();if(err.exportCancelled)reportExportCancelled();else {alert(t('個別分頁輸出失敗：') + (err.pageEditMessage||err.message)); setStatus(t('輸出失敗'));}
      } finally {setDocumentBusy(false);}
    },
    baseName
  );
}

// ════════════════════════════════
//  鍵盤快捷鍵
// ════════════════════════════════
document.addEventListener('keydown', e => {
  // Native modal controls own keyboard input, even while a background task is busy.
  if(document.querySelector('dialog:modal'))return;
  if(documentIO.busy){
    if(documentIO.exportTask||documentIO.docxTask){
      if(e.key==='Escape'){e.preventDefault();requestExportCancel();}
      else if(e.key==='Tab'){e.preventDefault();document.getElementById('cancel-export').focus();}
      else if((e.key==='Enter'||e.key===' ')&&document.activeElement.id==='cancel-export'){e.preventDefault();requestExportCancel();}
      else e.preventDefault();
    }else e.preventDefault();
    return;
  }
  if(document.getElementById('modal-overlay').classList.contains('show')) {
    if(e.key==='Escape'){e.preventDefault();closeModal();}
    if(e.key==='Tab'){
      const fields=[...document.querySelectorAll('#modal-box input,#modal-box button')].filter(el=>!el.disabled&&el.getClientRects().length);
      const first=fields[0],last=fields.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    }
    return;
  }
  if (window.handlePageEditorKey && handlePageEditorKey(e)) return;
  if (document.activeElement.closest('input, textarea, select, [contenteditable="true"]')) return;
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase()==='y'||(e.shiftKey&&e.key.toLowerCase()==='z'))) { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  const tag = document.activeElement.tagName;
  if ((e.ctrlKey || e.metaKey) && e.key === 'a' && !['INPUT','SELECT','TEXTAREA'].includes(tag)) {
    e.preventDefault(); selectAllPages(); return;
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !['INPUT','SELECT','TEXTAREA'].includes(tag))
    if (state.selectedMain.size) deleteSelected();
});

// ════════════════════════════════
//  版本資訊浮層
// ════════════════════════════════
function toggleAbout() {
  document.getElementById('about-panel').classList.toggle('show');
}
// 點擊其他地方關閉
document.addEventListener('click', e => {
  const panel = document.getElementById('about-panel');
  const btn   = document.getElementById('btn-about');
  if (panel.classList.contains('show') && !panel.contains(e.target) && e.target !== btn) {
    panel.classList.remove('show');
  }
});

// ════════════════════════════════
//  縮圖大小切換
// ════════════════════════════════
const THUMB_SIZES = [
  { label: '標準',    w: 110, renderW: 220 },
  { label: '1.5 倍', w: 165, renderW: 330 },
  { label: '2 倍',   w: 220, renderW: 440 },
];
let thumbSizeIdx = 0;
let THUMB_RENDER_W = 220;   // 實際渲染解析度（px），永遠是顯示寬度的 2 倍

// Resolution changes keep page cards, selection, controls and handlers intact.
function refreshThumbResolution() {
  for (const card of document.querySelectorAll('.thumb-area .thumb-card')) {
    lazyObserver.unobserve(card);
    thumbVisibilityObserver.unobserve(card);
    for (const observer of thumbRetentionObservers.values()) observer.unobserve(card);
    card._thumbVisible = undefined;
    card._thumbNear = undefined;
    let placeholder = card.querySelector(':scope > .thumb-placeholder');
    const media = card.querySelector(':scope > canvas, :scope > img');
    if (media) {
      const w = media.tagName === 'CANVAS' ? media.width : media.naturalWidth;
      const h = media.tagName === 'CANVAS' ? media.height : media.naturalHeight;
      placeholder = document.createElement('div');
      placeholder.className = 'thumb-placeholder';
      if (w && h) { placeholder.style.aspectRatio = w + '/' + h; placeholder.style.minHeight = '60px'; }
      card.replaceChild(placeholder, media);
      if (media.tagName === 'CANVAS') media.width = media.height = 0;
      else media.removeAttribute('src');
    }
    if (!placeholder) continue;
    placeholder.textContent = t('渲染中…');
    observeThumbRetention(card);
    armThumbRender(card, placeholder);
  }
}

function cycleThumbSize() {
  const anchors = viewportThumbPriority ? ['left-thumbs','right-thumbs'].map(captureThumbAnchor) : [];
  thumbSizeIdx = (thumbSizeIdx + 1) % THUMB_SIZES.length;
  const { label, w, renderW } = THUMB_SIZES[thumbSizeIdx];
  const needRerender = (renderW !== THUMB_RENDER_W);
  THUMB_RENDER_W = renderW;
  document.documentElement.style.setProperty('--thumb-w', w + 'px');
  document.getElementById('btn-size').textContent = tr`⌕ 縮圖：${t(label)}`;
  if (needRerender) {
    // 清除快取，觸發高解析度重新渲染
    resetThumbRendering();
    refreshThumbResolution();
    anchors.forEach(restoreThumbAnchor);
    setStatus(tr`縮圖切換至 ${t(label)}，重新渲染中…`);
  }
}

// ════════════════════════════════
//  可拖曳分隔線（P9-3，v2.1.0-F）
//  拖曳調整左右比例，雙擊重設 320px，寬度記憶於 localStorage
// ════════════════════════════════
(function () {
  const splitter   = document.getElementById('splitter');
  const rightPanel = document.getElementById('right-panel');
  const DEFAULT_W  = 320;
  const MIN_W      = 220;
  const STORE_KEY  = 'pdfEditorRightW';
  // v2.1.1-F：body zoom 1.1 之後，滑鼠座標（視覺 px）與版面寬度（layout px）差 1.1 倍
  const uiZoom = () => parseFloat(getComputedStyle(document.body).zoom) || 1;

  function clampW(w) {
    const max = Math.round(window.innerWidth * 0.6 / uiZoom());
    return Math.min(Math.max(w, MIN_W), max);
  }
  // 還原上次寬度
  try {
    const saved = parseInt(localStorage.getItem(STORE_KEY), 10);
    if (saved) rightPanel.style.width = clampW(saved) + 'px';
  } catch (_) { /* file:// 或隱私模式下 localStorage 可能不可用，靜默略過 */ }

  let dragging = false;
  splitter.addEventListener('mousedown', e => {
    dragging = true;
    splitter.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    e.preventDefault();
  });
  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    rightPanel.style.width = clampW((window.innerWidth - e.clientX) / uiZoom()) + 'px';
  });
  document.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove('dragging');
    document.body.style.cursor = '';
    try { localStorage.setItem(STORE_KEY, parseInt(rightPanel.style.width, 10) || DEFAULT_W); } catch (_) {}
  });
  // 雙擊重設
  splitter.addEventListener('dblclick', () => {
    rightPanel.style.width = DEFAULT_W + 'px';
    try { localStorage.removeItem(STORE_KEY); } catch (_) {}
    showToast(t('已重設左右比例'));
  });
  // 視窗縮放時防止右側佔比過大
  window.addEventListener('resize', () => {
    const cur = rightPanel.getBoundingClientRect().width / uiZoom();
    const fixed = clampW(cur);
    if (Math.abs(fixed - cur) > 1) rightPanel.style.width = fixed + 'px';
  });
})();

// ════════════════════════════════
//  初始化
// ════════════════════════════════
updateToolbar(); updateUndoBtn(); setStatus(t('就緒'));

// Language refresh updates UI only: do not rebuild canvases, selections or undo.
function createEmptyHint(container, side) {
  const hint = document.createElement('div');
  hint.className = 'empty-hint';
  const first = document.createTextNode(t(side === 'main' ? '請點選「開啟主 PDF」' : '開啟 PDF / 圖片 / DOCX'));
  const last = document.createTextNode(t(side === 'main' ? '或拖曳 PDF 至此' : '拖曳縮圖到左側可插入'));
  hint.append(first, document.createElement('br'), last);
  container.prepend(hint);
}
function refreshInterfaceLanguage() {
  if (window.refreshPageEditorLanguage) refreshPageEditorLanguage();
  updateMainHeader(); updateSourceHeader(); updateToolbar(); updateUndoBtn();
  document.querySelectorAll('.thumb-card').forEach(card => {
    const index = Number(card.dataset.idx);
    const pg = (card.dataset.side === 'main' ? state.mainPages : state.sourcePages)[index];
    card.querySelector('.thumb-label').textContent = tr`第 ${index + 1} 頁`;
    const buttons = card.querySelectorAll('.rot-btn');
    if (buttons[0]) buttons[0].title = t('逆時針 90°');
    if (buttons[1]) buttons[1].title = t('順時針 90°');
    const corner = card.querySelector('.source-corner');
    if (corner) corner.title = t('由右側來源插入');
    const badge = card.querySelector('.stamp-badge');
    if (badge) badge.title = tr`本頁有 ${pg.stamps.length} 個印章`;
  });
  for (const [id, side] of [['left-thumbs', 'main'], ['right-thumbs', 'source']]) {
    const container = document.getElementById(id);
    const hint = container.querySelector('.empty-hint');
    if (hint) { hint.remove(); createEmptyHint(container, side); }
  }
  document.getElementById('btn-size').textContent = tr`⌕ 縮圖：${t(THUMB_SIZES[thumbSizeIdx].label)}`;
  document.getElementById('btn-stamp-crop').textContent = t(stampEditor.cropMode ? '完成裁切' : '裁切');
  setStatus(t('就緒'));
}
// Export a strict subset without marking the entire document as exported.
function exportSpecifiedPages() {
  if(documentIO.busy || !state.mainPages.length)return;
  showInputModal(t('指定頁單獨存檔'),t('輸入頁碼，例如 2 或 1,3-5。單頁存為 PDF；多頁各存一個 PDF，打包為 ZIP。'),'1,3-5',async value=>{
    if(documentIO.busy)return;
    const indices=new Set(),max=state.mainPages.length;
    for(const part of value.split(/[,，、]/)){
      const m=part.trim().match(/^(\d+)(?:\s*[-–~]\s*(\d+))?$/);
      if(!m){showToast(t('頁碼無效，請輸入文件範圍內的頁碼。'));return;}
      const a=Number(m[1]),b=Number(m[2]||m[1]);
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<1||a>max||b>max){showToast(t('頁碼無效，請輸入文件範圍內的頁碼。'));return;}
      for(let n=Math.min(a,b);n<=Math.max(a,b);n++)indices.add(n-1);
    }
    if(window.pageDraftChanged && pageEdit.draft && !applyContentEditor())return;
    const selected=[...indices].sort((a,b)=>a-b).map(i=>({number:i+1,page:clonePageForUndo(state.mainPages[i])}));
    const stem=sanitizeFileStem((state.mainFileName||'pages').replace(/\.pdf$/i,''));
    const task=beginExport(),cache=new Map(),files=[];
    showProgress(t('準備個別分頁...'),5);
    try{
      for(let i=0;i<selected.length;i++){
        await exportCheckpoint(task);
        const {number,page}=selected[i];
        files.push({name:`${stem}_${String(number).padStart(Math.max(2,String(max).length),'0')}.pdf`,data:await makeSinglePagePdf(page,cache)});
        showProgress(tr`建立第 ${i+1}/${selected.length} 頁 PDF...`,5+80*(i+1)/selected.length);
      }
      await exportCheckpoint(task);
      if(files.length===1)downloadDocument(files[0].data,'application/pdf',files[0].name);
      else downloadDocument(createZip(files),'application/zip',`${stem}_selected_pages.zip`);
      showToast(pt('已產生下載，請確認檔案已存妥。'),3000);
    }catch(err){if(err.exportCancelled)reportExportCancelled();else alert(t('輸出失敗：')+(err.pageEditMessage||err.message));}
    finally{hideProgress();setDocumentBusy(false);}
  },[...state.selectedMain].sort((a,b)=>a-b).map(i=>i+1).join(','));
}

// Status-bar memory estimate. Never treat JS heap as total extension memory.
(() => {
  const bar=document.getElementById('statusbar');
  const button=document.createElement('button');button.id='status-memory';button.type='button';bar.append(button);
  const lang=(zh,en)=>I18N.language==='en'?en:zh;
  let cleaning=false;
  const busy=()=>cleaning||documentIO.busy||thumbRenderActive>0||thumbRenderQueue.length>0;
  function refresh(){
    const bytes=thumbCache.byteSize;
    const heap=performance.memory?.usedJSHeapSize;
    const hasHeap=Number.isFinite(heap)&&heap>0;
    const amount=((hasHeap?heap:bytes)/1048576).toFixed(1);
    button.textContent=cleaning?lang('MEM 清理中…','MEM Cleaning…'):`MEM ${hasHeap?'JS':lang('快取','Cache')} ≈${amount} MiB`;
    button.disabled=busy();button.setAttribute('aria-busy',String(cleaning));
    button.title=lang('JS 為頁面 JavaScript 記憶體估算，不是整個插件用量，不含完整 Worker、圖片與 GPU 記憶體。','JS is an estimated page JavaScript heap, not total extension memory; Worker, image and GPU memory are not fully included.')+'\n'+lang('縮圖快取估算：','Estimated thumbnail cache: ')+(bytes/1048576).toFixed(1)+' MiB\n'+lang('點擊清理可重建快取；保留文件、印章與復原紀錄。畫面保留，下一次預覽可能較慢；實際回收時間由瀏覽器決定。','Click to clear rebuildable caches. Documents, stamps and undo history remain. Visible pages stay; the next preview may be slower. The browser controls actual memory reclamation.');
    button.setAttribute('aria-label',button.textContent+' — '+lang('清理快取','Clear caches'));
  }
  button.addEventListener('click',async()=>{
    if(busy()){refresh();showToast(lang('正在處理文件，請完成後再清理。','Document processing is in progress. Try again when it finishes.'));return;}
    cleaning=true;refresh();
    try{
      thumbCache.clear();
      await clearRenderPdfPool();
      showToast(lang('已清理快取；文件與復原紀錄保留。','Caches cleared; documents and undo history preserved.'),3500);
    }catch(error){showToast(lang('快取清理未完成，請稍後再試。','Cache cleanup did not complete. Please try again.'),3500);}
    finally{cleaning=false;refresh();}
  });
  refresh();setInterval(()=>{if(!document.hidden)refresh();},1000);
  document.addEventListener('visibilitychange',refresh);
})();

// Reload the isolated editor to discard every pending task and in-memory draft.
// Persisted appearance/language preferences remain as on a fresh launch.
function resetEditorSession() {
  const active=state.mainPages.length||state.sourcePages.length||undoStack.length||redoStack.length||documentIO.busy;
  const message=I18N.language==='en'
    ?'Reset to the start screen? All loaded files, edits and undo history in this session will be cleared, and current processing will stop. Export anything you need before resetting.'
    :'要回到起始畫面嗎？將清除本次載入的所有文件、編輯與復原紀錄，並停止目前處理中的工作。需要保留的內容請先匯出。';
  if(active&&!window.confirm(message))return;
  sessionResetConfirmed=true;
  if(documentIO.exportTask)documentIO.exportTask.cancelled=true;
  window.location.reload();
}
function updateBusyResetButton(busy) {
  document.getElementById('busy-session-reset')?.remove();
  if(!busy)return;
  const brand=document.querySelector('.vulpedit-brand');if(!brand)return;
  const rect=brand.getBoundingClientRect(),button=document.createElement('button');
  button.id='busy-session-reset';button.type='button';button.textContent='Vu.';
  button.title='回到起始畫面 / Reset session';button.setAttribute('aria-label',button.title);
  button.style.left=rect.left+'px';button.style.top=rect.top+'px';button.style.width=rect.width+'px';button.style.height=rect.height+'px';
  button.addEventListener('click',resetEditorSession);
  document.getElementById('document-busy').append(button);
}
{
  const brand=document.querySelector('.vulpedit-brand');
  brand.tabIndex=0;brand.setAttribute('role','button');
  brand.title='回到起始畫面 / Reset session';brand.setAttribute('aria-label',brand.title);
  brand.addEventListener('click',resetEditorSession);
  brand.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();resetEditorSession();}});
}
