// Stack the selected source pages vertically. Only the final composite is encoded.
// The source panel contains immutable imported pages, without editor overlays.
const MERGE_LIMITS=Object.freeze({
  width:1588, gap:8, maxHeight:30000, maxWorkingPixels:72000000
});

function mergeImageSize(pg) {
  if(pg.sourceImageSize)return pg.sourceImageSize;
  // Compatibility for existing in-memory pages without dimensions. Avoid full decoding.
  const url=pg.imageDataUrl, comma=url.indexOf(',');
  if(comma<0)throw Error('Invalid image');
  const prefix=url.slice(comma+1,comma+1+4*Math.ceil(IMAGE_LIMITS.headerBytes/3));
  const {width,height,exif}=ImageHeaders.read(Uint8Array.from(atob(prefix),c=>c.charCodeAt(0)));
  return exif>=5?{width:height,height:width}:{width,height};
}

async function planSourceMerge(entries,task) {
  const {width,gap,maxHeight,maxWorkingPixels}=MERGE_LIMITS;
  let height=0,peakSourcePixels=0;
  const rows=[];
  for(const [i,{pg,index}] of entries.entries()){
    task.sourceIndex=index;
    showProgress(tr`檢查尺寸 ${i+1} / ${entries.length}`,10*i/entries.length);
    if(i%8===0)await exportCheckpoint(task);
    const size=pg.imageDataUrl?mergeImageSize(pg):await getPageNaturalSize(pg);
    if(![size.width,size.height].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid page size');
    const scaled=size.height*width/size.width;
    const h=Math.max(1,pg.imageDataUrl?Math.round(scaled):Math.floor(scaled));
    const top=height+(i?gap:0);
    height=top+h;
    peakSourcePixels=Math.max(peakSourcePixels,pg.imageDataUrl?size.width*size.height:width*h);
    // Estimate the destination and largest simultaneously needed source, not browser RSS.
    if(!Number.isSafeInteger(height)||height>maxHeight||width*height+peakSourcePixels>maxWorkingPixels){
      const err=Error('Merge size limit');
      err.mergeMessage=i>=2
        ?tr`長頁超出尺寸或記憶體預算。請先合併依點選順序的前 ${i} 頁，再分批處理其餘頁面。`
        :t('長頁超出尺寸或記憶體預算。請先縮小或裁切來源，或改用「插入到主 PDF」保留分頁。');
      throw err;
    }
    rows.push({pg,index,top,height:h,size});
  }
  return {width,height,rows};
}

async function paintMergeRow(ctx,row,signal){
  const {pg,top,height,size}=row,width=ctx.canvas.width;
  if(pg.imageDataUrl){
    const image=await loadThumbnailImage(pg.imageDataUrl,signal);
    try{
      checkThumbAbort(signal);
      if(image.naturalWidth!==size.width||image.naturalHeight!==size.height)throw Error('Source size changed');
      ctx.drawImage(image,0,top,width,height);
    }finally{image.removeAttribute('src');}
    return;
  }
  const tile=document.createElement('canvas');
  try{
    await renderPdfPageToCanvas(pg.pdfBytes,pg.pageIndex,tile,signal,pg,width,height);
    checkThumbAbort(signal);
    ctx.drawImage(tile,0,top);
  }finally{tile.width=tile.height=0;}
}

async function composeSourceMerge(plan,task){
  const master=document.createElement('canvas');
  try{
    master.width=plan.width;master.height=plan.height;
    const ctx=master.getContext('2d',{alpha:false});
    if(!ctx)throw Error('Canvas unavailable');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,master.width,master.height);
    for(const [i,row] of plan.rows.entries()){
      task.sourceIndex=row.index;
      showProgress(tr`渲染第 ${i+1} / ${plan.rows.length} 頁...`,10+80*i/plan.rows.length);
      await exportCheckpoint(task);
      await paintMergeRow(ctx,row,task.controller.signal);
    }
    task.sourceIndex=null;
    showProgress(t('合成畫面...'),92);
    await exportCheckpoint(task);
    const blob=await new Promise(resolve=>master.toBlob(resolve,'image/jpeg',.92));
    if(!blob?.size||blob.type!=='image/jpeg')throw Error('JPEG encoding failed');
    master.width=master.height=0;
    await exportCheckpoint(task);
    const data=await fileToDataUrl(blob);
    if(!data.startsWith('data:image/jpeg;base64,'))throw Error('Invalid merged image');
    return data;
  }finally{master.width=master.height=0;}
}

async function mergeSourceToOnePage(){
  if(documentIO.busy)return false;
  const entries=[...state.selectedSource.entries()].sort((a,b)=>a[1]-b[1])
    .map(([index])=>({index,pg:state.sourcePages[index]}));
  if(entries.length<2){alert(t('請選取 2 頁以上才能合併'));return false;}
  const pages=state.mainPages,revision=editRevision;
  const insertAt=state.selectedMain.size?Math.max(...state.selectedMain)+1:pages.length;
  setStatus(t('合併中...'));showProgress(t('渲染來源頁面...'),0);
  const task=beginExport(t('取消合併'));
  task.controller=new AbortController();
  let merged;
  try{
    const plan=await planSourceMerge(entries,task);
    task.sourceIndex=null;
    await exportCheckpoint(task);
    const imageDataUrl=await composeSourceMerge(plan,task);
    showProgress(t('合成畫面...'),99);
    await exportCheckpoint(task);
    if(state.mainPages!==pages||editRevision!==revision||entries.some(({index,pg})=>state.sourcePages[index]!==pg))
      throw Error('Document changed');
    merged={id:uid(),sourceType:'image',sourcePath:t('合併頁面'),pageIndex:0,
      pdfBytes:null,imageDataUrl,origin:'source_insert'};
  }catch(error){
    const message=task.cancelled?t('已取消合併，文件與選取範圍已保留。')
      :error.mergeMessage??(task.sourceIndex!=null
        ?tr`無法讀取來源第 ${task.sourceIndex+1} 頁。請確認頁面可以開啟後再合併。`
        :t('無法合併為長頁。請減少選取頁數後重試。'));
    setStatus(message);
    if(task.cancelled)showToast(message);else alert(message);
    return false;
  }finally{hideProgress();setDocumentBusy(false);}
  // One atomic history entry. Let the normal thumbnail queue create a small preview.
  snapshotForUndo();
  if(!pages.length)state.mainFileName=t('合併頁面.pdf');
  pages.splice(insertAt,0,merged);
  renderMainThumbs();updateMainHeader();updateToolbar();updateUndoBtn();
  setStatus(tr`已合併 ${entries.length} 頁為一頁`);
  return true;
}
