/* Local page additions. Prepare candidates before one undoable commit. */
(() => {
  const $=id=>document.getElementById(id), L=(zh,en)=>I18N.language==='en'?en:zh;
  const entry=document.createElement('button');entry.id='btn-page-tools';entry.type='button';
  $('layout-rail').insertBefore(entry,$('btn-batch-size'));
  const dialog=document.createElement('dialog');dialog.id='page-tools';dialog.className='feature-dialog';
  dialog.setAttribute('aria-labelledby','pt-title');
  dialog.innerHTML=`<h2 id="pt-title" data-pt="頁面工具|Page tools"></h2>
  <label><span data-pt="功能|Tool"></span><select id="pt-mode"><option value="blank" data-pt="插入空白頁|Insert blank pages"></option><option value="labels" data-pt="批次頁碼／頁首頁尾|Page numbers / headers / footers"></option></select></label>
  <fieldset id="pt-blank"><legend data-pt="空白頁|Blank pages"></legend>
  <label><span data-pt="紙張|Paper"></span><select id="pt-paper"><option value="a4">A4 · 210 × 297 mm</option><option value="a3">A3 · 297 × 420 mm</option><option value="letter">Letter · 215.9 × 279.4 mm</option><option value="match" data-pt="符合第一個選取頁|Match first selected page"></option><option value="custom" data-pt="自訂尺寸|Custom size"></option></select></label>
  <div id="pt-custom" hidden><label><span data-pt="寬度 mm|Width mm"></span><input id="pt-width" type="number" min="10" max="2000" value="210"></label><label><span data-pt="高度 mm|Height mm"></span><input id="pt-height" type="number" min="10" max="2000" value="297"></label></div>
  <label id="pt-orientation"><input id="pt-landscape" type="checkbox"><span data-pt="橫向|Landscape"></span></label>
  <label><span data-pt="頁數（1–100）|Count (1–100)"></span><input id="pt-count" type="number" min="1" max="100" value="1"></label>
  <label><span data-pt="插入位置|Insert at"></span><select id="pt-insert"><option value="after" data-pt="第一個選取頁之後（未選取則置於末尾）|After first selected page (end if none)"></option><option value="before" data-pt="第一個選取頁之前（未選取則置於開頭）|Before first selected page (start if none)"></option><option value="first" data-pt="文件開頭|Document start"></option><option value="last" data-pt="文件末尾|Document end"></option></select></label></fieldset>
  <fieldset id="pt-labels" hidden><legend data-pt="批次文字|Batch text"></legend>
  <label><span data-pt="套用範圍|Pages"></span><select id="pt-scope"><option value="all" data-pt="全部頁面|All pages"></option><option value="selected" data-pt="選取頁面|Selected pages"></option><option value="range" data-pt="指定頁碼|Page range"></option></select></label>
  <label id="pt-range-label" hidden><span data-pt="頁碼（例如 1-3, 5）|Pages (e.g. 1-3, 5)"></span><input id="pt-range" maxlength="1000" placeholder="1-3, 5"></label>
  <label><span data-pt="頁首|Header"></span><input id="pt-header" maxlength="160" placeholder=""></label>
  <label><span data-pt="頁尾|Footer"></span><input id="pt-footer" maxlength="160" value="{n} / {total}"></label>
  <p data-pt="{n}：連續編號；{page}：文件頁碼；{total}：文件總頁數。留空不加入；文字會覆蓋頁面，請留意原內容。|{n}: sequence; {page}: document page; {total}: document page count. Empty fields add nothing; text overlays the page, so check existing content."></p>
  <label><span data-pt="起始編號|Start number"></span><input id="pt-start" type="number" min="0" max="999999" value="1"></label>
  <label><span data-pt="對齊|Alignment"></span><select id="pt-align"><option value="center" data-pt="置中|Center"></option><option value="left" data-pt="靠左|Left"></option><option value="right" data-pt="靠右|Right"></option></select></label>
  <label><span data-pt="字型|Font"></span><select id="pt-font"></select></label>
  <label><span data-pt="字級 pt（8–48）|Font size pt (8–48)"></span><input id="pt-font-size" type="number" min="8" max="48" value="12"></label>
  <label><span data-pt="文字顏色|Text color"></span><input id="pt-color" type="color" value="#333333"></label>
  <label><span data-pt="外框距頁緣 mm（0–100）|Text box margin mm (0–100)"></span><input id="pt-margin" type="number" min="0" max="100" value="8"></label>
  <label><input id="pt-replace" type="checkbox" checked><span data-pt="取代選取範圍內由本工具加入的頁首頁尾|Replace this tool's existing headers and footers in scope"></span></label>
  <p data-pt="保留可編輯文字物件。匯出後為圖片文字；不會自動隨頁面排序重新編號，調整頁序後請重新套用。|Keeps editable text objects in this session; exported text is rasterized. Numbers do not update when pages move; reapply after reordering."></p>
  <output id="pt-sample" aria-live="polite"></output></fieldset>
  <p id="pt-error" role="alert"></p><p id="pt-progress" role="status"></p>
  <div class="pt-actions"><button id="pt-apply" class="primary" data-pt="套用|Apply"></button><button id="pt-cancel" data-pt="取消|Cancel"></button></div>`;
  document.body.append(dialog);
  let base=null,revision=0,selected=[],token=0,running=false;
  function relabel(){entry.textContent=L('頁面工具','Pages');entry.title=L('插入空白頁、批次頁碼與頁首頁尾','Insert blank pages, page numbers, headers and footers');dialog.querySelectorAll('[data-pt]').forEach(el=>el.textContent=L(...el.dataset.pt.split('|')));}
  relabel();new MutationObserver(relabel).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  function number(id,min,max,integer=false){const raw=$(id).value.trim(),n=Number(raw);if(!raw||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(L('請檢查數值範圍與格式。','Check numeric ranges and format.'));return n;}
  function scope(){if(!base?.length)throw Error(L('請先開啟主文件。','Open a main document first.'));if($('pt-scope').value==='all')return base.map((_,i)=>i);if($('pt-scope').value==='selected'){if(!selected.length)throw Error(L('請先選取頁面。','Select pages first.'));return selected;}const result=new Set();for(const part of $('pt-range').value.split(/[,，、]/)){const m=part.trim().match(/^(\d+)(?:\s*[-–~]\s*(\d+))?$/);if(!m)throw Error(L('頁碼格式錯誤。','Invalid page range.'));const a=+m[1],b=+(m[2]||m[1]);if(a<1||b<a||b>base.length)throw Error(L('頁碼超出範圍或順序錯誤。','Page range is out of bounds or reversed.'));for(let i=a-1;i<b;i++)result.add(i);}return [...result].sort((a,b)=>a-b);}
  function expand(text,i,sequence){return text.replace(/\{(n|page|total)\}/g,(_,key)=>String(key==='n'?sequence:key==='page'?i+1:base.length));}
  function refresh(){const blank=$('pt-mode').value==='blank';$('pt-blank').hidden=!blank;$('pt-labels').hidden=blank;$('pt-custom').hidden=$('pt-paper').value!=='custom';$('pt-orientation').hidden=$('pt-paper').value==='match';$('pt-range-label').hidden=$('pt-scope').value!=='range';$('pt-error').textContent='';$('pt-sample').textContent='';if(!blank)try{const indices=scope(),start=number('pt-start',0,999999,true);$('pt-sample').textContent=L('文字範例（第 ','Text sample (page ')+(indices[0]+1)+') · '+[$('pt-header').value,$('pt-footer').value].filter(Boolean).map(v=>expand(v,indices[0],start)).join(' — ');}catch(e){$('pt-sample').textContent=e.message;}}
  entry.onclick=async()=>{if(documentIO.busy||running)return;base=state.mainPages;revision=editRevision;selected=[...state.selectedMain].filter(i=>i>=0&&i<base.length).sort((a,b)=>a-b);++token;relabel();$('pt-progress').textContent='';refresh();dialog.showModal();$('pt-mode').focus();await window.VulpeditFonts?.ready;const value=$('pt-font').value;$('pt-font').replaceChildren(...[...$('pe-font-family').options].map(o=>o.cloneNode(true)));if([...$('pt-font').options].some(o=>o.value===value))$('pt-font').value=value;};
  dialog.addEventListener('input',refresh);
  function cancel(){++token;dialog.close();entry.focus();}
  $('pt-cancel').onclick=cancel;dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});
  document.addEventListener('keydown',e=>{if(!dialog.open)return;e.stopImmediatePropagation();if(e.key==='Escape'){e.preventDefault();cancel();}},true);
  document.addEventListener('paste',e=>{if(dialog.open)e.stopImmediatePropagation();},true);
  async function check(t){await new Promise(r=>setTimeout(r,0));if(token!==t||state.mainPages!==base||revision!==editRevision)throw Error(L('已取消，文件未變更。','Cancelled; document unchanged.'));}
  async function blankPages(t){const count=number('pt-count',1,100,true),paper=$('pt-paper').value;let size;
    if(paper==='match'){if(!selected.length)throw Error(L('請先選取要符合尺寸的頁面。','Select a reference page first.'));size=await getPageNaturalSize(base[selected[0]]);}
    else {let [w,h]=paper==='custom'?[number('pt-width',10,2000),number('pt-height',10,2000)]:({a4:[210,297],a3:[297,420],letter:[215.9,279.4]})[paper];if($('pt-landscape').checked)[w,h]=[h,w];size={width:w*72/25.4,height:h*72/25.4};}
    await check(t);const pdf=await PDFLib.PDFDocument.create();for(let i=0;i<count;i++)pdf.addPage([size.width,size.height]);const bytes=await pdf.save();await check(t);
    const added=Array.from({length:count},(_,i)=>({id:uid(),sourceType:'main_pdf',pdfBytes:bytes,pageIndex:i}));const mode=$('pt-insert').value,at=mode==='first'?0:mode==='last'?base.length:mode==='before'?(selected[0]??0):(selected.length?selected[0]+1:base.length);
    return {pages:[...base.slice(0,at),...added,...base.slice(at)],selection:Array.from({length:count},(_,i)=>at+i)};
  }
  async function labels(t){const indices=scope(),start=number('pt-start',0,999999,true),fontSize=number('pt-font-size',8,48),margin=number('pt-margin',0,100)*72/25.4;
    const header=$('pt-header').value,footer=$('pt-footer').value;if(!header.trim()&&!footer.trim())throw Error(L('請輸入頁首或頁尾。','Enter a header or footer.'));
    if(indices.length>1000)throw Error(L('每次最多處理 1000 頁，請縮小範圍。','Limit each batch to 1000 pages.'));
    await window.VulpeditFonts?.ready;await document.fonts.ready;await check(t);
    const pages=base.slice();let budget=0;
    for(const [order,i] of indices.entries()){await check(t);$('pt-progress').textContent=L('準備第 ','Preparing page ')+(i+1)+' · '+(order+1)+' / '+indices.length;
      const size=await getPageNaturalSize(base[i]),stamps=$('pt-replace').checked?(base[i].stamps||[]).filter(st=>st.batchLabel!=='header'&&st.batchLabel!=='footer'):[...(base[i].stamps||[])];
      for(const [role,template] of [['header',header],['footer',footer]]){if(!template.trim())continue;
        const boxWidth=size.width-2*margin;if(boxWidth<40)throw Error(L('頁面太窄，請縮小邊距。','Page too narrow; reduce margins.'));
        const content={kind:'text',text:expand(template,i,start+order),fontSize,color:$('pt-color').value,fontFamily:$('pt-font').value,align:$('pt-align').value,lineHeight:1.4,boxWidth};
        const rendered=renderPageContent(content);if(rendered.height+margin>size.height/2)throw Error(L('頁首頁尾過大，請減少文字、字級或邊距。','Header/footer too large; reduce text, font size or margins.'));
        budget+=rendered.imageDataUrl.length*2;if(budget>64*1024*1024)throw Error(L('批次文字容量過大，請分批套用。','Batch text exceeds the memory budget; use smaller batches.'));
        stamps.push({id:uid(),type:'image',batchLabel:role,sourceName:L(role==='header'?'頁首':'頁尾',role==='header'?'Header':'Footer'),...rendered,content,x:margin,y:role==='header'?size.height-margin-rendered.height:margin,flipX:false,flipY:false,crop:{l:0,t:0,r:0,b:0}});
      }
      pages[i]={...base[i],stamps};
    }
    return {pages,selection:selected};
  }
  $('pt-apply').onclick=async()=>{if(running||documentIO.busy)return;const t=++token;running=true;$('pt-error').textContent='';dialog.querySelectorAll('input,select').forEach(el=>el.disabled=true);$('pt-apply').disabled=true;setDocumentBusy(true);
    try {await check(t);const result=await ($('pt-mode').value==='blank'?blankPages(t):labels(t));await check(t);snapshotForUndo();state.mainPages=result.pages;state.selectedMain=new Set(result.selection);if(!state.mainFileName)state.mainFileName=L('新文件.pdf','New document.pdf');resetThumbRendering();renderMainThumbs();updateMainHeader();updateToolbar();dialog.close();setStatus(L('已套用頁面工具，可復原。','Page changes applied; undo is available.'));}
    catch(e){if(dialog.open)$('pt-error').textContent=e.pageEditMessage?pt(e.pageEditMessage):e.message;}
    finally {running=false;setDocumentBusy(false);dialog.querySelectorAll('input,select').forEach(el=>el.disabled=false);$('pt-apply').disabled=false;$('pt-progress').textContent='';}
  };
})();
