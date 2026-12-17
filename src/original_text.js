/* Project-owned, offline original-text reader and conservative text replacement.
 * No OCR, no whole-page raster fallback, no third-party editor implementation.
 */
(() => {
 const L=()=>PDFLib,N=s=>PDFLib.PDFName.of(s),$=id=>document.getElementById(id),lang=(a,b)=>I18N.language==='en'?b:a;
 const fail=message=>{throw Error(message);};
 const unsupported=()=>lang('此段尚未通過直接替換相容性檢查。目前支援部分標準字型及 Identity-H 複合字型的水平文字段；其他結構保持只讀。','This run is not compatible with direct replacement yet. Some standard-font and Identity-H horizontal text runs are supported; other structures remain read-only.');
 // Token spans preserve the original byte stream. Nested strings are handled;
 // unsupported inline images and operators are rejected before interpreting.
 function tokens(bytes){
  if(bytes.includes(91)){
   try{
    const s=new TextDecoder('latin1').decode(bytes);
    if(bytes.some(b=>b>127))return null;
    const out=VulpeditTextFit.fold(VulpeditCIDText.lex(bytes)).map(t=>{
     if(t.kind==='array'||t.kind==='dict')throw Error('Unsupported array');
     const raw=t.kind==='word'?t.value:s.slice(t.start,t.end);
     return {...t,raw,kind:t.kind==='string'?'decoded':t.kind};
    });
    return {s,out};
   }catch{return null;}
  }
  const s=new TextDecoder('latin1').decode(bytes);if(bytes.some(b=>b>127))return null;let i=0,out=[];while(i<s.length){if(/\s/.test(s[i])){i++;continue;}if(s[i]==='%'){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue;}const start=i,c=s[i++];let kind='word';if(c==='('){kind='string';let depth=1;while(i<s.length&&depth){const x=s[i++];if(x==='\\'){if(i<s.length)i++;}else if(x==='(')depth++;else if(x===')')depth--;}if(depth)return null;}else if(c==='<'){if(s[i]==='<')return null;kind='hex';while(i<s.length&&s[i]!=='>')i++;if(i===s.length)return null;i++;}else if('[]>{}'.includes(c))return null;else{while(i<s.length&&!/[\s()[\]<>{}/%]/.test(s[i]))i++;if(c==='/')kind='name';else if(/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s.slice(start,i)))kind='number';}out.push({kind,raw:s.slice(start,i),start,end:i});if(out.length>100000)return null;}return {s,out};}
 // Infer space only from repeated column starts on consecutive baselines.
 // Never supply a fictitious page margin to the last column.
 function inferColumns(runs){
  if(runs.length<6||runs.length>10000)return;
  const lines=[];
  for(const r of [...runs].sort((a,b)=>b.y-a.y||a.x-b.x)){
   let row=lines.at(-1);
   if(!row||Math.abs(row.y-r.y)>.05){
    row={y:r.y,size:r.fontSize,cols:[],valid:true};lines.push(row);
   }
   if(r.cell||Math.abs(r.fontSize-row.size)>.01||!(r.width>0))row.valid=false;
   const prev=row.cols.at(-1);
   if(prev&&r.x-prev.right<row.size*1.25){
    if(r.x<prev.right-.1)row.valid=false;
    prev.right=r.x+r.width;prev.parts.push(r);
   }else row.cols.push({x:r.x,right:r.x+r.width,parts:[r]});
  }
  const aligns=(a,b)=>b&&a.valid&&b.valid&&a.cols.length>=2&&a.cols.length<=12&&
   a.cols.length===b.cols.length&&Math.abs(a.size-b.size)<.01&&
   a.y-b.y>=a.size*1.32&&a.y-b.y<=a.size*4&&
   a.cols.every((c,i)=>Math.abs(c.x-b.cols[i].x)<=a.size*.12);
  for(let i=0;i+2<lines.length;i++){
   const first=lines[i],second=lines[i+1];
   if(!aligns(first,second))continue;
   const pitch=first.y-second.y;
   let end=i+2;
   while(end<lines.length&&aligns(lines[end-1],lines[end])&&
     Math.abs(lines[end-1].y-lines[end].y-pitch)<first.size*.15)end++;
   if(end-i<3)continue;
   const block=lines.slice(i,end),s=first.size;
   const lastRight=Math.max(...block.map(row=>row.cols.at(-1).right));
   for(const row of block){
    for(const [k,col] of row.cols.entries()){
     const next=row.cols[k+1];
     const right=next?next.x-s*1.27:lastRight+3;
     for(const part of col.parts)part.cell={inferred:true,key:'columns/'+i+'/'+row.y+'/'+k,
      left:col.x-3,right,top:row.y+s*1.05,bottom:row.y-s*.37};
    }
   }
   i=end-1;
  }
 }
 async function inspect(pg){
  const data=await inspectStreams(pg);
  inferColumns(data.runs);
  return data;
 }
 async function inspectStreams(pg){
  if(pg.viewTurns)return {runs:[],reason:lang('旋轉後仍可選取與複製。請先轉回原方向再嘗試替換，或使用消去後新增文字。','You can select and copy text. Rotate back to try replacing it, or erase and add text.')};
  if(pg.pdfBytes.byteLength>PDF_CLEAN_LIMITS.bytes)return {runs:[]};
  const doc=await L().PDFDocument.load(pg.pdfBytes,{updateMetadata:false}),page=doc.getPage(pg.pageIndex),crop=page.getCropBox(),media=page.getMediaBox();
  if(page.getRotation().angle!==0||crop.x!==0||crop.y!==0||media.x!==0||media.y!==0||crop.width!==media.width||crop.height!==media.height||page.node.has(N('UserUnit')))return {runs:[]};
  try{const cid=window.VulpeditCIDText?.inspect(doc,page);if(cid?.runs.length)return {doc,page,...cid};}catch{}
  // Composite fonts not accepted by the bounded CID parser remain readable.
  // Explain replacement incompatibility separately from extraction failure.
  const fontMap=page.node.Resources()?.lookupMaybe(N('Font'),L().PDFDict),fontEntries=fontMap?.entries()||[];
  if(fontEntries.length&&fontEntries.every(([,ref])=>{const f=doc.context.lookup(ref);return f instanceof L().PDFDict&&(f.get(N('Subtype'))?.toString()==='/Type0'||f.has(N('FontDescriptor'))||f.has(N('ToUnicode')));}))return {runs:[],reason:lang('本頁使用複合字型或嵌入字型：文字層已讀取，可選取與複製；本段未通過字碼、位置或結構檢查，暫不能直接替換。','This page uses composite or embedded fonts. Its text layer is readable and can be selected and copied, but this run did not pass the code, position or structure checks for direct replacement.')};
  const raw=page.node.get(N('Contents')),resolved=raw?doc.context.lookup(raw):null,streams=resolved instanceof L().PDFArray?resolved.asArray().map(v=>doc.context.lookup(v)):resolved?[resolved]:[];
  let size=0;const chunks=[];for(const stream of streams){if(!(stream instanceof L().PDFRawStream))return {runs:[]};const chunk=L().decodePDFRawStream(stream).decode();size+=chunk.length+1;if(size>2000000)return {runs:[]};chunks.push(chunk);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;bytes[offset++]=10;}
  const scan=tokens(bytes);if(!scan)return {runs:[]};
  const outside=new Set('q Q rg RG g G k K w J j M m l c v y h re S s f F f* B B* b b* n'.split(' '));let args=[],block=null,stack=0,runs=[];
  for(const t of scan.out){if(t.kind!=='word'){args.push(t);continue;}if(t.raw==='BT'){if(block||args.length)return {runs:[]};block=[];}else if(t.raw==='ET'){if(!block||args.length)return {runs:[]};runs.push(...parseTextBlock(block,page));block=null;}else if(block)block.push({op:t.raw,args,end:t.end});else {if(!outside.has(t.raw))return {runs:[]};if(t.raw==='q')stack++;if(t.raw==='Q'&&--stack<0)return {runs:[]};}args=[];}
  if(block||args.length||stack)return {runs:[]};return {doc,page,bytes,runs};
 }
 // A simple Tj advances by glyph widths. Pair kerning is not implicit in PDF.
 // Keep the same metric for matching and for the replacement width limit.
 function standardRunWidth(embed,text,fontSize){
  const widths=new Map();
  let width=0;
  for(const ch of text){
   if(!widths.has(ch))widths.set(ch,embed.widthOfTextAtSize(ch,fontSize));
   width+=widths.get(ch);
  }
  return width;
 }
 // Resolve relative line origins for the standard-font parser. Use the
 // previous line matrix, never the cursor at the end of the preceding text.
 // All synthetic positions are for matching only. Keep source bytes intact.
 function resolveLines(ops){
  let x=0,y=0,leading=null;
  const positioned=[];
  for(const o of ops){
   const v=o.args.map(t=>t.kind==='number'?Number(t.raw):NaN);
   const valid=n=>v.length===n&&v.every(Number.isFinite);
   if(o.op==='Tm'){
    if(!valid(6)||v.slice(0,4).some((n,k)=>n!==[1,0,0,1][k]))return [];
    x=v[4];y=v[5];
   }else if(o.op==='TL'){
    if(!valid(1))return [];
    leading=v[0];
   }else if(['Td','TD','T*'].includes(o.op)){
    if(o.op==='T*'){
     if(!valid(0)||leading===null)return [];
     y-=leading;
    }else{
     if(!valid(2))return [];
     x+=v[0];y+=v[1];if(o.op==='TD')leading=-v[1];
    }
    if(!Number.isFinite(x)||!Number.isFinite(y))return [];
    positioned.push({op:'Tm',args:[1,0,0,1,x,y].map(n=>({kind:'number',raw:String(n)}))});
    continue;
   }
   positioned.push(o);
  }
  return positioned;
 }
 function parseTextBlock(ops,page){
  const last=ops.findLastIndex(o=>o.op==='Tj');
  const relative=ops.some((o,i)=>i<last&&['Td','TD','T*'].includes(o.op));
  if(relative)ops=resolveLines(ops.filter((o,i)=>i<=last||o.op!=='T*'));
  if(!relative&&ops.filter(o=>o.op==="Tj").length===1){const run=parseBlock(ops,page);return run?.text?[run]:[];}
  // Each new Tm resets the cursor. Consecutive Tj operators depend on the
  // previous advance, so those earlier operators must retain their exact width.
  const runs=[];
  let tf,tm,x=null;
  for(const op of ops){
   if(op.op==='Tf')tf=op;
   else if(op.op==='Tm'){tm=op;x=null;}
   else if(op.op==='T*'){tm=null;x=null;}
   else if(op.op==='Tj'){
    if(!tf||!tm)return [];
    const run=parseBlock([tf,tm,op],page);
    if(!run)return [];
    if(x!==null){if(runs.length)runs.at(-1).fixedAdvance=true;run.x=x;}
    if(run.text)runs.push(run);
    x=run.x+run.cursorWidth;
   }else if(!['TL','rg','RG','g','G','k','K'].includes(op.op))return [];
  }
  return runs;
 }
 function parseBlock(ops,page){try{
  if(ops.some(o=>!['Tf','TL','Tm','Tj','T*','rg','RG','g','G','k','K'].includes(o.op)))return null;
  const one=op=>{const found=ops.filter(o=>o.op===op);return found.length===1?found[0]:null;},tf=one('Tf'),tm=one('Tm'),tj=one('Tj');if(!tf||!tm||!tj||ops.indexOf(tf)>ops.indexOf(tj)||ops.indexOf(tm)>ops.indexOf(tj)||ops.some((o,i)=>o.op==='T*'&&i<ops.indexOf(tj)))return null;
  if(tf.args.length!==2||tf.args[0].kind!=='name'||tf.args[1].kind!=='number'||tm.args.length!==6||tm.args.some(t=>t.kind!=='number')||tj.args.length!==1)return null;
  const matrix=tm.args.map(t=>Number(t.raw));if(matrix.slice(0,4).some((n,i)=>n!==[1,0,0,1][i]))return null;
  const fontSize=Number(tf.args[1].raw);if(!Number.isFinite(fontSize)||fontSize<1||fontSize>200)return null;
  const resourceName=L().PDFName.of(tf.args[0].raw.slice(1)).decodeText(),fonts=page.node.Resources()?.lookupMaybe(N('Font'),L().PDFDict),font=fonts?.lookupMaybe(N(resourceName),L().PDFDict);if(!font||font.get(N('Subtype'))?.toString()!=='/Type1')return null;
  if(['ToUnicode','FontDescriptor','Widths','FirstChar','LastChar'].some(k=>font.has(N(k))))return null;
  const base=font.get(N('BaseFont'))?.decodeText();if(!Object.values(L().StandardFonts).filter(x=>!['Symbol','ZapfDingbats'].includes(x)).includes(base))return null;
  const encoding=font.get(N('Encoding'));if(encoding&&encoding.toString()!=='/WinAnsiEncoding')return null;
  const token=tj.args[0];let encoded;if(token.kind==='decoded')encoded=Uint8Array.from(token.value);else if(token.kind==='hex'){const hex=token.raw.slice(1,-1).replace(/\s/g,'');if(!/^(?:[0-9a-fA-F]{2})*$/.test(hex))return null;encoded=Uint8Array.from(hex.match(/../g)||[],x=>parseInt(x,16));}else if(token.kind==='string')encoded=L().PDFString.of(token.raw.slice(1,-1)).asBytes();else return null;
  if((!encoded.length&&!token.fit)||encoded.some(b=>b<32||b>126))return null;const text=String.fromCharCode(...encoded),embed=L().StandardFontEmbedder.for(base);
  const color=ops.slice(0,ops.indexOf(tj)).findLast(o=>['g','rg','k'].includes(o.op));
  const fill=color?[color.op,...color.args.map(t=>t.raw)].join(' '):null;
  const extent=VulpeditTextFit.extent(standardRunWidth(embed,text,fontSize),fontSize,token.fit);
  if(!(extent.cursor>0)||extent.width<0)return null;
  return {text,fontSize,base,fill,x:matrix[4],y:matrix[5],width:extent.width,cursorWidth:extent.cursor,fitted:!!token.fit,start:token.start,end:tj.end};
 }catch{return null;}}
 // One PDF.js item may cover several show-text operators, and a native
 // selection may span several items. Keep exact byte spans for both cases.
 const MAX_PARTS=256;
 function adjacent(a,b){
  const gap=b.x-a.x-a.width;
  const supplement=VulpeditTextFit.assist(a)||VulpeditTextFit.assist(b);
  const same=a.kind===b.kind&&a.base===b.base&&a.fontKey===b.fontKey;
  const sameSize=Math.abs(a.fontSize-b.fontSize)<.001;
  const small=Math.min(a.fontSize,b.fontSize),large=Math.max(a.fontSize,b.fontSize);
  const styled=(!same||!sameSize)&&!supplement&&large<=small*2.5&&Math.abs(gap)<=small*.06;
  return b.order===a.order+1&&b.start>=a.end&&a.cell?.key===b.cell?.key&&
   (same||styled||supplement&&a.kind==='cid'&&b.kind==='cid'&&a.size===b.size&&a.scale===b.scale)&&
   (sameSize||styled)&&Math.abs(a.y-b.y)<.05&&
   b.x>a.x&&gap>=(supplement||a.actual||b.actual?-a.fontSize*.036:-.05)&&gap<=a.fontSize*(supplement ? .1 : .45);
 }
 function joinedRun(parts,text){
  if(!parts.length||parts.length>MAX_PARTS||text.length>2000)return null;
  if(parts.length===1)return parts[0].text===text?parts[0]:null;
  const first=parts[0],last=parts.at(-1),offsets=[];
  let pos=0;
  for(const [i,part] of parts.entries()){
   if(i&&(!adjacent(parts[i-1],part)||Math.abs(first.y-part.y)>=.05))return null;
   // PDF.js may infer one space from physical separation. Never encode
   // this inferred character twice or allow a replacement to erase a gap.
   if(i&&text[pos]===' '&&!part.text.startsWith(' ')&&part.x-parts[i-1].x-parts[i-1].width>.05)pos++;
   if(!text.startsWith(part.text,pos))return null;
   offsets.push(pos);pos+=part.text.length;
  }
  if(pos!==text.length)return null;
  const uniform=VulpeditTextFit.primary(parts);
  const styled=!uniform||parts.some(p=>Math.abs(p.fontSize-first.fontSize)>=.001);
  if(styled&&parts.some(VulpeditTextFit.assist))return null;
  const primary=uniform||first;
  const mixed=styled||parts.some(p=>p.fontKey!==primary.fontKey);
  const sequences=parts.flatMap(p=>p.sequences||[]);
  return {...first,base:primary.base,fontKey:primary.fontKey,mixed,styled,sequences:sequences.length?[...new Set(sequences)]:undefined,text,parts,offsets,width:last.x+last.width-first.x,end:last.end};
 }
 function indexRuns(runs){
  const buckets=new Map();
  for(const [order,r] of runs.entries()){
   r.order=order;
   const key=Math.floor(r.y)+':'+Math.floor(r.x);
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push(r);
  }
  return (x,y)=>{
   let match=null;
   for(let j=Math.floor(y-.05);j<=Math.floor(y+.05);j++)
    for(let k=Math.floor(x-.05);k<=Math.floor(x+.05);k++){
     const bucket=buckets.get(j+':'+k);
     if(!bucket)continue;
     if(bucket.length>64)return null;
     for(const r of bucket)if(Math.abs(r.x-x)<.05&&Math.abs(r.y-y)<.05){
      if(match)return null;
      match=r;
     }
    }
   return match;
  };
 }
 // Never normalize unrelated PDF text. Require a verified reading
 // mapping and a unique matching origin and width from the renderer.
 function useReadings(items,runs){
  if(!runs.some(r=>r.actual))return items;
  const locate=indexRuns(runs);
  return items.map(item=>{
   if(!item.str||item.str.length>64)return item;
   const r=locate(item.transform[4],item.transform[5]);
   return r?.actual&&item.str===r.extracted&&Math.abs(item.width-r.width)<1?{...item,str:r.actual}:item;
  });
 }
 function bindRuns(items,runs){
  if(!runs.length)return;
  const locate=indexRuns(runs);
  const origins=indexRuns(items.map(i=>({x:i.sourceX,y:i.sourceY})));
  for(const item of items){
   if(item.vertical||item.direction==='rtl'||Math.abs(item.angle)>.001||!origins(item.sourceX,item.sourceY))continue;
   const first=locate(item.sourceX,item.sourceY);
   if(!first||!item.text.startsWith(first.text))continue;
   const parts=[first];
   let pos=first.text.length;
   while(pos<item.text.length&&parts.length<MAX_PARTS){
    const next=runs[first.order+parts.length];
    if(!next||!adjacent(parts.at(-1),next)||locate(next.x,next.y)!==next)break;
    if(item.text[pos]===' '&&!next.text.startsWith(' '))pos++;
    if(!item.text.startsWith(next.text,pos))break;
    parts.push(next);pos+=next.text.length;
   }
   const run=joinedRun(parts,item.text);
   if(run&&Math.abs(run.width-item.width)<1)item.run=run;
  }
 }
 // A PDF word space can be returned as its own item (e.g. Courier).
 // Only recombine on exact text, font, baseline, origin and total width.
 function matchWordSpaces(items,runs){
  if(!runs.length)return items;
  const locate=indexRuns(runs),out=[];
  for(let i=0;i<items.length;i++){
   const item=items[i],m=item.transform;
   out.push(item);
   if(!m||!item.str?.trim()||item.dir!=='ltr'||Math.abs(m[1])>.001||Math.abs(m[2])>.001)continue;
   const run=locate(m[4],m[5]);
   if(!run||run.text===item.str||!run.text.includes(' ')||!run.text.startsWith(item.str))continue;
   let text=item.str,right=m[4]+item.width;
   for(let j=i+1;j<Math.min(items.length,i+MAX_PARTS);j++){
    const next=items[j],t=next.transform;
    if(!next.str||!t||next.fontName!==item.fontName||next.dir!=='ltr'||
       Math.abs(t[4]-right)>.05||m.some((v,k)=>k!==4&&Math.abs(t[k]-v)>.05))break;
    text+=next.str;right=t[4]+next.width;
    if(!run.text.startsWith(text))break;
    if(text===run.text&&Math.abs(right-m[4]-run.width)<.1){
     out[out.length-1]={...item,str:text,width:right-m[4]};i=j;break;
    }
   }
  }
  return out;
 }
 async function read(pg,withMetrics=false){if(!pg?.pdfBytes||pg.sourceType==='image')return {items:[],reason:lang('本頁沒有可讀取的原文字層；可改用左側「OCR」辨識並複製。','No readable original text layer; use OCR in the left toolbar to recognize and copy text.')};
  const pdf=await acquireRenderPdf(pg.pdfBytes);try{const page=await pdf.getPage(pg.pageIndex+1),vp=pageViewport(page,pg,1),content=await page.getTextContent(),scale=Math.hypot(vp.transform[0],vp.transform[1]);let count=0,truncated=false;const items=[];
   let editable={runs:[]};
   if(content.items.some(i=>i.str?.trim()))try{editable=await inspect(pg);}catch{}
   for(const item of matchWordSpaces(useReadings(content.items,editable.runs),editable.runs)){if(!item.str?.trim())continue;if(count+item.str.length>150000||items.length>=5000){truncated=true;break;}count+=item.str.length;const tx=pdfjsLib.Util.transform(vp.transform,item.transform),style=content.styles[item.fontName]||{},height=Math.hypot(tx[2],tx[3]);let angle=Math.atan2(tx[1],tx[0]);if(style.vertical)angle+=Math.PI/2;// Standard fonts such as Courier may report NaN for both metrics.
   const ascent=(Number.isFinite(style.ascent)?style.ascent:
    Number.isFinite(style.descent)?1+style.descent:.8)*height;
   items.push({text:item.str,x:tx[4]+ascent*Math.sin(angle),y:tx[5]-ascent*Math.cos(angle),width:Math.max(1,(style.vertical?item.height:item.width)*scale),height:Math.max(1,height),angle,sourceX:item.transform[4],sourceY:item.transform[5],vertical:!!style.vertical,direction:item.dir,fontKey:item.fontName,fontFamily:style.fontFamily});}
   bindRuns(items,editable.runs);
   let reason='';if(!items.length){const ops=await page.getOperatorList(),imageOps=['paintImageXObject','paintInlineImageXObject','paintImageMaskXObject','paintImageXObjectRepeat','paintImageMaskXObjectRepeat'].map(k=>pdfjsLib.OPS[k]).filter(Number.isInteger),hasImage=ops.fnArray.some(op=>imageOps.includes(op)),hasText=ops.fnArray.some(op=>['showText','showSpacedText','nextLineShowText','nextLineSetSpacingShowText'].some(k=>Number.isInteger(pdfjsLib.OPS[k])&&op===pdfjsLib.OPS[k])),hasPaths=ops.fnArray.includes(pdfjsLib.OPS.constructPath);reason=!hasText&&!hasImage&&hasPaths?lang('本頁只有向量圖形，沒有可選取的文字層。畫面上的字可能已轉成輪廓，無法直接選字或替換。請從來源重新匯出保留文字層的 PDF，或先以 OCR 辨識；可使用左側「OCR」辨識並複製，結果不會自動寫回 PDF。','This page contains vector graphics but no selectable text layer. Visible letters may have been converted to outlines and cannot be selected or replaced as text. Re-export a PDF with a text layer from the source, or use OCR first; use OCR in the left toolbar to recognize and copy text.'):hasImage?lang('本頁含圖片，但沒有讀到可選取文字；圖片中的字需要 OCR，可使用左側「OCR」辨識並複製，結果不會自動寫回 PDF。','This page contains images but no readable selectable text. Text in images needs OCR, available in the left toolbar for recognition and copying.'):lang('本頁沒有讀到可選取文字，可能是輪廓圖形、空白頁或無法解碼的字碼；不代表畫面上一定沒有文字。可使用左側「OCR」嘗試辨識並複製。','No selectable text was extracted. The page may contain outlines, be blank, or use undecodable character codes. Visible text may still exist; try OCR in the left toolbar to recognize and copy it.');}
   return {items,truncated,metrics:withMetrics&&editable.bytes?{bytes:editable.bytes,fonts:editable.fonts,runs:editable.runs,extraName:editable.extraName}:null,width:vp.width,height:vp.height,replacementReason:editable.reason||'',reason};
  }finally{await pdf.loadingTask.destroy();}
 }
 async function verifyReplacementOutput(pg,run,text,bytes,index,lines,data,cellWidth){
  const original=await acquireRenderPdf(pg.pdfBytes);let output;
  try{output=await loadLocalPdf(bytes.slice()).promise;const a=await original.getPage(pg.pageIndex+1),b=await output.getPage(index+1),av=a.getViewport({scale:1}),bv=b.getViewport({scale:1});if(Math.abs(av.width-bv.width)>.001||Math.abs(av.height-bv.height)>.001)fail(unsupported());
   // Keep extracted spaces *within* the edited text. PDF.js can also
   // synthesize a separate whitespace item in the gap left by a shorter
   // replacement before a stationary neighbor. That gap isn't part of the run.
   let outRuns=[];
   if(data.runs.some(r=>r.actual)){
    const check=await L().PDFDocument.load(bytes,{updateMetadata:false});
    outRuns=VulpeditCIDText.inspect(check,check.getPage(index)).runs;
   }
   const before=useReadings((await a.getTextContent()).items,data.runs).filter(i=>i.str);
   const after=useReadings((await b.getTextContent()).items,outRuns).filter(i=>i.str);
   function locate(items,expected,run){
    let found=null;
    for(const [n,item] of items.entries()){
     if(Math.abs(item.transform[4]-run.x)>=.05||Math.abs(item.transform[5]-run.y)>=.05)continue;
     let str='';
     for(let j=n;j<Math.min(items.length,n+MAX_PARTS);j++){
      str+=items[j].str;
      if(str===expected){
       if(found)fail(unsupported());
       found=[n,j];break;
      }
      if(!expected.startsWith(str))break;
     }
    }
    return found;
   }
   const regions=lines||[{run,text,width:cellWidth||run.width}];
   const visible=items=>items.filter(i=>i.str.trim()).map(i=>i.str).join('');
   let oldAt=0,newAt=0;
   const mismatch=()=>fail(lang('輸出文字無法精確核對，已停止替換；原文件未變更。','Output text could not be verified exactly. Replacement stopped; the document is unchanged.'));
   if(run.styled){
    // PDF.js can combine operators. Check each individually visible style
    // boundary still has the same origin, baseline and point size.
    for(const p of run.parts){
     const at=i=>Math.abs(i.transform[4]-p.x)<.05&&Math.abs(i.transform[5]-p.y)<.05&&
      Math.abs(Math.hypot(i.transform[2],i.transform[3])-p.fontSize)<.05&&i.str.trim();
     if(before.some(at)&&!after.some(at))mismatch();
    }
   }
   for(const row of regions){
    const at=locate(before,row.run.text,row.run);
    if(!at||at[0]<oldAt)mismatch();
    if(!row.text){
     // An explicit multi-line edit may shorten the paragraph. A cleared
     // trailing row must disappear without changing any surrounding text.
     if(lines){
      if(visible(before.slice(oldAt,at[0]))||after.some(i=>i.str.trim()&&
       Math.abs(i.transform[4]-row.run.x)<.05&&Math.abs(i.transform[5]-row.run.y)<.05))mismatch();
      oldAt=at[1]+1;continue;
     }
     if(visible(after)!==visible(before.slice(0,at[0]))+visible(before.slice(at[1]+1)))mismatch();
     oldAt=before.length;newAt=after.length;break;
    }
    const changed=locate(after,row.text,row.run);
    if(!changed||changed[0]<newAt||visible(after.slice(newAt,changed[0]))!==visible(before.slice(oldAt,at[0])))mismatch();
    if(lines||cellWidth){
     const end=after[changed[1]];
     if(Math.abs(end.transform[4]+end.width-row.run.x-row.width)>1||
        after.slice(changed[0],changed[1]+1).some(i=>Math.abs(i.transform[5]-row.run.y)>.05))mismatch();
    }
    oldAt=at[1]+1;newAt=changed[1]+1;
   }
   if(visible(after.slice(newAt))!==visible(before.slice(oldAt)))mismatch();
   const scale=Math.min(1.5,1000/Math.max(av.width,av.height)),vp=a.getViewport({scale}),cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);if(cv.width*cv.height>2000000)fail(unsupported());
   try{const ctx=cv.getContext('2d',{willReadFrequently:true});await renderLocalPdfPage(a,{canvasContext:ctx,viewport:vp}).promise;const left=ctx.getImageData(0,0,cv.width,cv.height).data;ctx.clearRect(0,0,cv.width,cv.height);await renderLocalPdfPage(b,{canvasContext:ctx,viewport:b.getViewport({scale})}).promise;const right=ctx.getImageData(0,0,cv.width,cv.height).data;
    const areas=regions.map(({run:r,width})=>({
     x0:(r.x-2)*scale,x1:(r.x+Math.max(r.width,width)+2)*scale,
     y0:(av.height-r.y-(r.styled?Math.max(...r.parts.map(p=>p.fontSize)):r.fontSize)*(lines?1:1.5))*scale,
     y1:(av.height-r.y+(r.styled?Math.max(...r.parts.map(p=>p.fontSize)):r.fontSize)*(lines ? .28 : .6))*scale
    }));
    if(lines||cellWidth){
     if(scale<.9)fail(unsupported());
     for(const {run:r,width} of regions){
      if(width<=r.width+.1)continue;
      const x0=Math.ceil((r.x+r.width)*scale),x1=Math.ceil((r.x+width+1)*scale);
      const y0=Math.floor((av.height-r.y-r.fontSize)*scale),y1=Math.ceil((av.height-r.y+r.fontSize*.26)*scale);
      if(x0<0||x1>cv.width||y0<0||y1>cv.height)fail(unsupported());
      let ink=false;
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
       const k=(y*cv.width+x)*4;
       if(right[k]<252||right[k+1]<252||right[k+2]<252)ink=true;
       if(left[k]<252||left[k+1]<252||left[k+2]<252)fail(lang('換行空間有格線、圖片或底色，已停止修改。','Reflow area contains a rule, graphic or shading. Edit stopped.'));
      }
      if((cellWidth||r.cell)&&!ink)fail(unsupported());
     }
    }
    if(run.cell){
     const cell=run.cell;
     for(const area of areas){
      area.x0=Math.max(area.x0,cell.left*scale+1);
      area.x1=Math.min(area.x1,cell.right*scale-1);
      area.y0=Math.max(area.y0,(av.height-cell.top)*scale+1);
      area.y1=Math.min(area.y1,(av.height-cell.bottom)*scale-1);
     }
    }
    for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){if(areas.some(a=>x>=a.x0&&x<=a.x1&&y>=a.y0&&y<=a.y1))continue;const k=(y*cv.width+x)*4;if(left[k]!==right[k]||left[k+1]!==right[k+1]||left[k+2]!==right[k+2]||left[k+3]!==right[k+3])fail(lang('修改區域外的畫面比對不一致，已停止替換；原文件未變更。','Pixels outside the edited region changed. Replacement stopped; the document is unchanged.'));}
   }finally{cv.width=cv.height=0;}
  }finally{await original.loadingTask.destroy();if(output)await output.loadingTask.destroy();}
 }
 function confirmRun(data,run){
  if(run.rows){
   const checked=VulpeditTextFlow.combine(data,run.rows.map(row=>confirmRun(data,row)));
   if(!checked||checked.text!==run.text||checked.start!==run.start||checked.end!==run.end)fail(unsupported());
   return checked;
  }
  if(run.parts){
   const first=data.runs.findIndex(r=>r.start===run.start);
   if(first<0||run.parts.length>MAX_PARTS)fail(unsupported());
   const parts=data.runs.slice(first,first+run.parts.length);
   if(parts.length!==run.parts.length)fail(unsupported());
   for(const [i,p] of parts.entries()){
    p.order=first+i;
    const saved=run.parts[i];
    if(p.start!==saved.start||p.end!==saved.end||p.x!==saved.x||p.y!==saved.y||p.text!==saved.text||
       p.fontKey!==saved.fontKey||p.base!==saved.base||p.fontSize!==saved.fontSize)fail(unsupported());
   }
   const checked=joinedRun(parts,run.text);
   if(!checked)fail(unsupported());
   return checked;
  }
  const match=data.runs.find(r=>r.start===run.start&&r.end===run.end&&r.text===run.text&&r.x===run.x&&r.y===run.y);
  if(!match)fail(unsupported());
  return match;
 }
 function splitEdits(run,text,selection){
  if(!run.parts)return [{part:run,value:text}];
  let start=selection?.start??0,end=selection?.end??run.text.length;
  // Preserve an unchanged suffix in its own font when typing inside the
  // first span. Keep one adjoining character for a pure insertion.
  if(run.styled&&text.length!==run.text.length){
   while(end>start+1&&text.length-(run.text.length-end)>start&&
         run.text[end-1]===text[text.length-(run.text.length-end)-1])end--;
   while(start+1<end&&run.text[start]===text[start])start++;
   const segments=graphemes.segment(run.text);
   if(!boundary(segments,run.text,start)||!boundary(segments,run.text,end))fail(unsupported());
  }
  const prefix=run.text.slice(0,start),suffix=run.text.slice(end);
  if(!text.startsWith(prefix)||!text.endsWith(suffix)||text.length<prefix.length+suffix.length)fail(unsupported());
  const selected=Array.from(text.slice(start,text.length-suffix.length));
  const edits=[];
  let taken=0;
  for(const [i,part] of run.parts.entries()){
   const offset=run.offsets[i],limit=offset+part.text.length;
   if(limit<=start||offset>=end)continue;
   const a=Math.max(0,start-offset),b=Math.min(part.text.length,end-offset);
   const count=Array.from(part.text.slice(a,b)).length;
   const stop=end<=limit?selected.length:Math.min(taken+count,selected.length);
   const value=part.text.slice(0,a)+selected.slice(taken,stop).join('')+part.text.slice(b);
   if(value!==part.text)edits.push({part,value});
   taken=stop;
   if(end>limit&&run.offsets[i+1]>limit){
    if(selected[taken]!==' '){
     // If words moved, keep intentional word boundaries while fitting the line.
     // Synthetic spaces are not allowed to disappear silently.
     if(run.kind!=='cid'&&text.split(' ').length===run.text.split(' ').length){
      return [{part:run.parts[0],value:text,needsLayout:true}];
     }
     fail(lang('請保留原有片段間的空格，或縮小反白範圍。','Keep spaces between positioned runs, or select a smaller range.'));
    }
    taken++;
   }
  }
  if(taken!==selected.length||!edits.length)fail(unsupported());
  return edits;
 }
 function encodePart(data,part,value){
  if(part.kind==='cid'){
   try{return VulpeditCIDText.encode(data,part,value);}
   catch(e){
    const reasons={
     CID_MISSING:lang('替換含本頁原字型未使用或無法唯一對應的字元，請改用已存在的字元。','Replacement contains characters not used by this font on this page, or with ambiguous mappings.'),
     CID_WIDTH:lang('新文字超出原文字段寬度，請縮短文字。','Replacement exceeds the original width; shorten the text.'),
     CID_INPUT:lang('請輸入單行文字，最多 2000 字元。','Enter a single line, up to 2000 characters.')
    };
    fail(reasons[e.message]||unsupported());
   }
  }
  const embed=L().StandardFontEmbedder.for(part.base),width=standardRunWidth(embed,value,part.fontSize);
  if(width>part.width+.1)fail(lang('新文字超出原文字段寬度，請縮短文字。','Replacement exceeds the original width; shorten the text.'));
  if(part.fixedAdvance&&Math.abs(width-part.width)>.0001)fail(lang('下一段沿用此段的位置，請改用等寬文字。','The next run depends on this one. Use text of equal width.'));
  return new TextEncoder().encode(embed.encodeText(value).toString()+' Tj');
 }
 function patchRuns(data,edits){
  const patches=edits.map(({part,value,encoded})=>{
   const body=encoded??encodePart(data,part,value);
   const {start,end,setup}=part;
   if(!setup)return {start,end,bytes:body};
   const prefix=data.bytes.subarray(setup.start,setup.end);
   const bytes=new Uint8Array(prefix.length+1+body.length);
   bytes.set(prefix);bytes[prefix.length]=32;bytes.set(body,prefix.length+1);
   return {start,end,bytes};
  });
  const size=patches.reduce((n,p)=>n+p.bytes.length-(p.end-p.start),data.bytes.length);
  if(size>2000000)fail(unsupported());
  const bytes=new Uint8Array(size);
  let source=0,dest=0;
  for(const patch of patches){
   if(patch.start<source||patch.end>data.bytes.length)fail(unsupported());
   bytes.set(data.bytes.subarray(source,patch.start),dest);
   dest+=patch.start-source;
   bytes.set(patch.bytes,dest);dest+=patch.bytes.length;source=patch.end;
  }
  bytes.set(data.bytes.subarray(source),dest);
  return bytes;
 }
 // Some CJK generators position every character separately. On overflow
 // borrow only adjacent, verified single-glyph runs from the same baseline.
 // Try the smallest surrounding range first. No page-wide search or wrapping.
 function fitNearby(data,match,text,selection,error){
  const single=p=>p?.kind==='cid'&&!p.parts&&Array.from(p.text).length===1;
  if(!error.fitOverflow||!selection||!model||!Number.isInteger(selection.first)||
     !(match.parts||[match]).every(single))throw error;
  const parts=[...(match.parts||[match])];
  let left=selection.first,right=selection.last,expanded=text;
  const close=(a,b)=>a.fontKey===b.fontKey&&Math.abs(a.fontSize-b.fontSize)<.001&&adjacent(a,b)&&b.x-a.x-a.width<=a.fontSize*.10;
  for(let n=1;n<=12;n++){
   const a=model.rawItems[left-1]?.run,b=model.rawItems[right+1]?.run;
   const canLeft=single(a)&&close(a,parts[0]),canRight=single(b)&&close(parts.at(-1),b);
   if(canRight&&(!canLeft||n%2)){parts.push(b);right++;expanded+=b.text;}
   else if(canLeft){parts.unshift(a);left--;expanded=a.text+expanded;}
   else break;
   const group=joinedRun(parts,parts.map(p=>p.text).join(''));
   if(!group)break;
   const target=confirmRun(data,group);
   try{
    const fit=VulpeditTextFit.plan(data,target,expanded,splitEdits(target,expanded,null));
    if(!fit)break;
    fit.layout.neighbors=n;
    return {fit,target,expanded};
   }catch(e){if(!e.fitOverflow)throw e;}
  }
  throw error;
 }
 // Different original fonts stay in separate operators. Never move a glyph
 // across a style boundary to fit an edit, including changes in a table cell.
 function styleFit(data,match,text,edits){
  if(!VulpeditTextFit.canJoin(data,match.parts)||edits.some(e=>e.needsLayout))fail(unsupported());
  const patches=[],spans=[],layout={styles:true,width:match.width,scale:1,spacing:0,missing:0,matched:0};
  for(const edit of edits){
   const {part,value}=edit;
   if(!value.trim()||part.kind!=='cid'&&/[^\x20-\x7e]/.test(value))
    fail(lang('請保留各字型區段的內容，或分別選取修改。','Keep content in each font span or edit the spans separately.'));
   const fit=(part===match.parts.at(-1)&&part.cell&&cellFit(data,part,value,[edit]))||
    VulpeditTextFit.plan(data,part,value,[edit],true);
   if(fit?.layout.cellWidth){
    layout.width=part.x-match.x+fit.layout.cellWidth;
    layout.cellWidth=layout.width;
   }
   if(!fit)fail(unsupported());
   patches.push(...fit.patches);
   layout.scale=Math.min(layout.scale,fit.layout.scale);
   layout.spacing=Math.min(layout.spacing,fit.layout.spacing);
   layout.missing+=fit.layout.missing||0;
   layout.matched+=fit.layout.matched||0;
   spans.push({run:part,text:value,width:fit.layout.width});
  }
  return {patches,layout,spans};
 }
 // Only the last text in an enclosed cell may grow. Validate the extra
 // space against the original render before committing the candidate.
 function cellFit(data,run,text,edits){
  const cell=run.cell;
  if(!cell||!text.trim()||run.x-cell.left<2||cell.top-run.y<run.fontSize||
     run.y-cell.bottom<run.fontSize*.28)return;
  const limit=cell.right-Math.max(3,Math.min(run.x-cell.left,run.fontSize*.35));
  const clip=run.clip;
  if(clip===false||clip&&(clip.top<run.y+run.fontSize||clip.bottom>run.y-.28*run.fontSize))return;
  const available=Math.min(limit,(clip?.right??Infinity)-1)-run.x;
  if(available<run.width+1||data.runs.some(r=>
    (r.start<run.start||r.start>=run.end)&&r.y>cell.bottom&&r.y<cell.top&&
    r.x<cell.right&&r.x+r.width>run.x+run.width-.05))return;
  const natural=VulpeditTextFit.glyphs(data,run,text).reduce((w,g)=>w+g.width*run.fontSize,0);
  if(natural<=run.width+.1)return;
  const slot={...run,width:Math.min(available,natural),parts:run.parts||[run]};
  const fit=VulpeditTextFit.plan(data,slot,text,edits,true);
  if(fit&&fit.layout.width<=available+.01){
   fit.layout.cellWidth=fit.layout.width;
   fit.layout.inferred=!!cell.inferred;
   return fit;
  }
 }
 function layoutEdit(data,match,text,selection,page){
  if(!match.styled&&match.kind!=='cid'&&/[^\x20-\x7e]/.test(text))fail(lang('第一版僅支援單行英文、數字及 ASCII 標點。','This version supports a single line of ASCII letters, numbers and punctuation.'));
  if(text===match.text)fail(lang('文字尚未變更。','Text has not changed.'));
  data.extra=(match.kind==='cid'||match.styled&&match.parts.some(p=>p.kind==='cid'))&&$('ot-supply').checked?{map:new Map(),name:data.extraName}:null;
  if(match.rows){
   if(selectionMode!=='paragraph'||!$('ot-wrap').checked)fail(lang('請開啟段落自動換行，再反白跨行文字。','Enable paragraph wrapping before selecting across lines.'));
   const flow=VulpeditTextFlow.replace(data,match,text);
   if(!flow)fail(unsupported());
   return flow;
  }
  VulpeditTextFit.reuse(data,match.parts||[match]);
  const edits=splitEdits(match,text,selection);
  let fit,target=match,expanded=text;
  if(match.styled)return {fit:styleFit(data,match,text,edits),edits,target,expanded};
  if(match.cell){
   fit=cellFit(data,match,text,edits)||VulpeditTextFit.plan(data,match,text,edits);
   return {fit,edits,target,expanded};
  }
  try{fit=VulpeditTextFit.plan(data,match,text,edits);}
  catch(error){
   try{({fit,target,expanded}=fitNearby(data,match,text,selection,error));}
   catch(e){
    if(e.fitOverflow&&selectionMode==='paragraph'&&$('ot-wrap').checked&&model&&source===page&&source===getActiveStampPage()&&
       model.metrics?.bytes.length===data.bytes.length){
     const flow=VulpeditTextFlow.plan(data,match,text,model,joinedRun,confirmRun);
     if(flow)return flow;
    }
    throw e;
   }
  }
  if(!fit&&(match.mixed||edits.some(e=>e.needsLayout)))fail(unsupported());
  return {fit,edits,target,expanded};
 }
 async function prepare(pg,run,text,verifyRegion=false,selection=null){
  if(typeof text!=='string'||text.length>2000)fail(lang('整段限 2000 字元。','The complete run is limited to 2000 characters.'));
  const original=state.mainPages,revision=editRevision;if(!original.includes(pg))fail('Page changed');
  const data=await inspect(pg),match=confirmRun(data,run);
  const {fit,edits,target,expanded}=layoutEdit(data,match,text,selection,pg);
  const bytes=patchRuns(data,fit?.patches??edits);
  await assertErasureSources(original);
  // A new leaf shares original resources without mutating duplicate-page copies.
  const node=data.page.node.clone(data.doc.context);node.set(N('Resources'),data.page.node.Resources());
  await VulpeditTC.attach(data.doc,node,data.extra);
  node.set(N('MediaBox'),data.doc.context.obj([0,0,data.page.getWidth(),data.page.getHeight()]));node.set(N('Contents'),data.doc.context.register(data.doc.context.flateStream(bytes)));const copy=L().PDFPage.of(node,data.doc.context.register(node),data.doc);data.doc.addPage(copy);const index=data.doc.getPageCount()-1,updated=await data.doc.save();
  const candidate=original.map(p=>p.pdfBytes===pg.pdfBytes?{...p,pdfBytes:updated,pageIndex:p===pg?index:p.pageIndex,linkSourceIdentity:pdfLinkIdentity(p),requiresLinkRebuild:true,requiresResourceCleanup:p===pg||p.requiresResourceCleanup}:p);
  const out=await L().PDFDocument.create(),cache=new Map();for(const p of candidate)await appendPageToPdfDocument(out,p,cache,true);const verifiedBytes=await saveEditedPdf(out,candidate);if(fit||verifyRegion||match.parts||match.cell||match.kind==='cid')await verifyReplacementOutput(pg,target,expanded,verifiedBytes,original.indexOf(pg),fit?.lines,data,fit?.layout?.cellWidth);
  if(state.mainPages!==original||editRevision!==revision)fail(lang('文件已變更，請重新選取原文。','The document changed; select the text again.'));
  return {original,revision,candidate,target:candidate[original.indexOf(pg)],text,layout:fit?.layout};
 }

 // Group only the selection view; byte-level replacement always uses original runs.
 function groupItems(items,mode='paragraph'){
  const raw=items.map((item,index)=>({...item,members:[index],rects:[item]}));
  if(mode==='raw')return raw;
  const cjk=c=>/[\u2e80-\u9fff\uf900-\ufaff\u3040-\u30ff]/u.test(c||'');
  function textJoin(a,b,gap=0){if(/\s$/.test(a)||/^\s/.test(b))return a+b;if(cjk(a.slice(-1))&&cjk(b[0])&&gap<.5)return a+b;return a+(gap>.12?' ':'')+b;}
  function merge(a,b,paragraph=false){const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),right=Math.max(a.x+a.width,b.x+b.width),bottom=Math.max(a.y+a.height,b.y+b.height);return {...a,x,y,width:right-x,height:bottom-y,text:paragraph?textJoin(a.text,b.text, cjk(a.text.slice(-1))&&cjk(b.text[0])?0:1):textJoin(a.text,b.text,(b.x-a.x-a.width)/Math.max(a.height,b.height)),fontKey:a.fontKey===b.fontKey?a.fontKey:null,members:[...a.members,...b.members],rects:paragraph?[...a.rects,...b.rects]:[{x,y,width:right-x,height:bottom-y,angle:0}],run:undefined};}
  // Glyph tops differ across point sizes even when baselines coincide.
  // Give only contiguous verified spans a shared sorting coordinate.
  for(let i=0;i<raw.length;){
   let end=i+1,top=raw[i].y;
   while(end<raw.length&&end-i<MAX_PARTS){
    const a=raw[end-1].run,b=raw[end].run;
    if(!a||!b||!adjacent(a.parts?.at(-1)||a,b.parts?.[0]||b))break;
    top=Math.min(top,raw[end++].y);
   }
   for(let j=i;j<end;j++){raw[j].sortY=top;raw[j].chain=i;}
   i=end;
  }
  const horizontal=raw.filter(i=>!i.vertical&&Math.abs(i.angle)<.01&&i.direction!=='rtl').sort((a,b)=>a.sortY-b.sortY||a.x-b.x),rows=[];
  for(const item of horizontal){let row=rows.at(-1);if(!row||Math.abs(item.sortY-row.y)>.35*Math.min(item.height,row.height)){row={y:item.sortY,height:item.height,items:[]};rows.push(row);}row.items.push(item);}
  const lines=[];
  for(const row of rows){row.items.sort((a,b)=>a.x-b.x);const parts=[];for(const item of row.items){const prev=parts.at(-1),gap=prev?item.x-prev.x-prev.width:Infinity,ratio=prev?item.height/prev.height:0;if(prev&&raw[prev.members.at(-1)].run?.cell?.key===item.run?.cell?.key&&gap>=-.1*item.height&&gap<=.9*item.height&&(ratio>.8&&ratio<1.25||prev.chain===item.chain))parts[parts.length-1]=merge(prev,item);else parts.push(item);}for(const part of parts)lines.push({...part,splitRow:parts.length>1,lineHeight:part.height});}
  const groups=[],byCell=new Map();
  for(const line of lines){
   const cell=raw[line.members[0]].run?.cell;
   if(cell){
    const old=byCell.get(cell.key);
    if(mode==='paragraph'&&!cell.inferred&&old&&old.members.at(-1)+1===line.members[0]&&
       old.rects.length<12&&line.y>old.rects.at(-1).y+line.height*.65){
     const combined=merge(old,line,true);
     combined.splitRow=false;combined.lineHeight=line.height;
     groups[old.groupIndex]=combined;byCell.set(cell.key,combined);
    }else{
     line.groupIndex=groups.length;line.cellKey=cell.key;
     groups.push(line);byCell.set(cell.key,line);
    }
    continue;
   }
   const prev=groups.at(-1),last=prev?.rects.at(-1),h=line.lineHeight,gap=last?line.y-last.y:Infinity,bullet=/^(?:[•●▪■◆]|\(?\d+[.)、]|[（(][一二三四五六七八九十]+[)）])/.test(line.text.trim());if(mode==='paragraph'&&prev&&!prev.cellKey&&!prev.splitRow&&!line.splitRow&&!bullet&&(Math.abs(line.x-prev.x)<h*.8||(prev.rects.length===1&&prev.x-line.x>0&&prev.x-line.x<h*2.2))&&(!prev.fontKey||!line.fontKey||prev.fontKey===line.fontKey)&&gap>h*.65&&gap<h*1.85&&h/prev.lineHeight>.85&&h/prev.lineHeight<1.18&&last.width>=line.width*.7){const result=merge(prev,line,true);result.lineHeight=h;groups[groups.length-1]=result;}else groups.push(line);}
  return [...groups,...raw.filter(i=>i.vertical||Math.abs(i.angle)>=.01||i.direction==='rtl')].sort((a,b)=>a.y-b.y||a.x-b.x);
 }
 const host=$('stamp-overlay'),wrap=$('stamp-page-wrap'),button=document.createElement('button');button.id='pe-original-text';button.type='button';$('layout-edit-rail').append(button);
 const panel=document.createElement('section');panel.id='original-text-panel';panel.hidden=true;panel.setAttribute('aria-label','Original PDF text');panel.innerHTML=`<header><h3 id="ot-title"></h3><button id="ot-close" type="button">×</button></header><p id="ot-hint"></p><div id="ot-options"><label><input id="ot-supply" type="checkbox" checked><span id="ot-supply-label"></span></label><label><input id="ot-wrap" type="checkbox" checked><span id="ot-wrap-label"></span></label></div><p id="ot-summary" role="status"></p><button id="ot-ocr" type="button" hidden></button><label><span id="ot-mode-label"></span><select id="ot-mode"><option value="paragraph">段落</option><option value="line">單行</option><option value="raw">原始片段</option></select></label><label><span id="ot-search-label"></span><input id="ot-search" type="search" maxlength="200"></label><div id="ot-list" role="listbox" aria-label="Original text"></div><label><span id="ot-original-label"></span><textarea id="ot-original" readonly rows="3"></textarea></label><button id="ot-copy" type="button"></button><p id="ot-reason" role="status"></p><p id="ot-workaround"></p><label><span id="ot-edit-label"></span><textarea id="ot-edit" rows="3" maxlength="2000" disabled></textarea></label><p id="ot-context" hidden dir="auto"></p><p id="ot-format"></p><div class="ot-actions"><button id="ot-preview" type="button" disabled></button><button id="ot-apply" type="button" disabled></button></div><canvas id="ot-preview-canvas" hidden></canvas><p id="ot-status" role="status"></p>`;host.append(panel);
 const layer=document.createElement('div');layer.id='original-text-layer';layer.hidden=true;wrap.append(layer);
 const measureContext=document.createElement('canvas').getContext('2d');
 let highlight=null;
 let selectionMode='paragraph';
 let opened=false,source=null,revision=0,model=null,selected=-1,generation=0,preview=null,working=false;

 const liveInfo=document.createElement('div');
 liveInfo.id='ot-live-info';panel.append(liveInfo);
 function detailLine(title,value){
  const heading=document.createElement('strong'),content=document.createElement('span');
  heading.textContent=title;content.textContent=value;
  return [heading,content];
 }
 function stopInline(){
  const previous=inline.current;
  inline.end();liveInfo.replaceChildren();
  if(previous)generation++;
 }
 function cancelInline(){
  const origin=inline.current?.origin;
  stopInline();
  origin?.focus({preventScroll:true});
 }
 function measureInline(draft,text){
  liveInfo.replaceChildren(...detailLine(lang('原文','Original'),draft.run.text),
   ...detailLine(lang('修改後','Edited'),text));
  if(!text.trim())fail(lang('請輸入文字，或按 Esc 取消。','Enter text or press Esc to cancel.'));
  const data=model.metrics,match=draft.run;
  const {edits,fit,target}=layoutEdit(data,match,text,draft.selection,draft.page);
  // Prepare only glyph data while typing. Stream assembly waits for a pause.
  const patches=fit?.patches??edits.map(({part,value})=>({part,encoded:encodePart(data,part,value)}));
  let width=fit?.layout.width;
  if(!width&&match.kind!=='cid'&&!match.parts)width=standardRunWidth(L().StandardFontEmbedder.for(match.base),text,match.fontSize);
  if(!width&&match.kind==='cid'&&!match.parts){
   const font=data.fonts.get(match.fontKey);
   width=Array.from(text).reduce((w,ch)=>w+font.width(font.reverse.get(ch))*match.fontSize/1000,0);
  }
  return {bytes:()=>patchRuns(data,patches),extra:data.extra,lines:fit?.lines,spans:fit?.spans,layout:fit?.layout,width:width??match.width,
   shift:match.x-target.x,regionWidth:Math.max(target.width,width||0)};
 }
 async function applyInline(draft,text){
  if(working||documentIO.busy||draft.page!==getActiveStampPage()||revision!==editRevision)fail(unsupported());
  const token=++generation;
  working=true;setDocumentBusy(true);
  let plan;
  try{plan=await prepare(source,draft.run,text,true,draft.selection);}
  finally{working=false;setDocumentBusy(false);}
  if(token!==generation||inline.current!==draft||draft.page!==getActiveStampPage())return;
  if(plan.original!==state.mainPages||plan.revision!==editRevision||text!==inline.field.value)fail(unsupported());
  await commitPlan(plan);
 }
 const inline=VulpeditInlineEditor({wrap,host,panel,lang,measure:measureInline,apply:applyInline,cancel:cancelInline});
 function startInline(e,box){
  if(working||documentIO.busy||!model?.metrics)return;
  const span=e.target.closest('.ot-selectable')||box.querySelector('.ot-selectable');
  if(!span)return;
  const index=Number(span.dataset.raw),raw=model.rawItems[index];
  if(!raw?.run||raw.text.length>2000)return;
  let caret=0;
  if(e.type!=='keydown'){
   const pos=document.caretPositionFromPoint?.(e.clientX,e.clientY);
   caret=pos?.offsetNode===span.firstChild?pos.offset:raw.text.length;
  }
  let first=index,last=index,run=raw.run;
  // Include the contiguous supplement and its original neighbors when the
  // PDF splits a single word into several font runs.
  const local=model.rawItems;
  if(selectionMode!=='raw'){
   const near=(a,b)=>a?.run&&b?.run&&adjacent(a.run.parts?.at(-1)||a.run,b.run.parts?.[0]||b.run)&&
    b.x-a.x-a.width<=a.height*.10;
   let l=index,r=index;
   while(index-l<128&&near(local[l-1],local[l]))l--;
   while(r-l<255&&near(local[r],local[r+1]))r++;
   const line=local.slice(l,r+1),parts=line.flatMap(i=>i.run.parts||[i.run]);
   if(parts.length<=MAX_PARTS&&parts.some(p=>p.actual||VulpeditTextFit.assist(p)||p.base!==parts[0].base||p.fontKey!==parts[0].fontKey||Math.abs(p.fontSize-parts[0].fontSize)>=.001)){
    const group=joinedRun(parts,line.map(i=>i.text).join(''));
    if(group&&VulpeditTextFit.canJoin(model.metrics,parts)){
     run=group;first=l;last=r;
     caret+=local.slice(l,index).reduce((n,i)=>n+i.text.length,0);
    }
   }
  }
  // A line of individually placed CJK characters should behave as one input.
  const glyph=i=>i?.run?.kind==='cid'&&!i.run.parts&&Array.from(i.text).length===1;
  if(first===last&&glyph(raw)){
   const items=model.rawItems;
   const contiguous=(a,b)=>glyph(a)&&glyph(b)&&adjacent(a.run,b.run)&&b.x-a.x-a.width<=a.height*.10;
   while(index-first<64&&contiguous(items[first-1],items[first]))first--;
   while(last-first<127&&contiguous(items[last],items[last+1]))last++;
   const slice=items.slice(first,last+1),full=slice.map(i=>i.text).join('');
   const group=joinedRun(slice.map(i=>i.run),full);
   if(group){run=group;caret+=items.slice(first,index).reduce((n,i)=>n+i.text.length,0);}
   else first=last=index;
  }
  if(raw.run.cell&&!raw.run.cell.inferred&&selectionMode==='paragraph'&&$('ot-wrap').checked){
   const group=model.items[Number(box.dataset.index)];
   if(group?.rects.length>1){
    const begin=group.members[0],finish=group.members.at(-1);
    const full=VulpeditTextFlow.select(model,joinedRun,begin,finish,0,local[finish].text.length);
    if(full){
     const offset=full.run.rows.findIndex(row=>row.start<=run.start&&row.end>=run.end);
     if(offset>=0){
      const row=full.run.rows[offset];
      const part=row.parts?.findIndex(p=>p.start===run.start)??0;
      caret+=full.run.starts[offset]+(row.offsets?.[part]||0);
      run=full.run;first=begin;last=finish;
     }
    }
   }
  }
  const selection={first,last,start:0,end:run.text.length};
  inline.start({run,items:model.rawItems,raw:model.rawItems[first],origin:box,page:source,selection,caret,
   family:span.style.fontFamily||raw.fontFamily||'sans-serif'});
 }
 // Native dragging remains selectable and copyable until the first typed
 // character. Map by the original range, never by a word search.
 function typeOverHighlight(value){
  if(working||documentIO.busy||!highlight?.run||!nativeSelection()||inline.current)return false;
  const {run,first,last,start,end}=highlight;
  const raw=model.rawItems[first];
  const span=layer.querySelector('.ot-selectable[data-raw="'+first+'"]');
  if(!span||(value?.length||0)+run.text.length-(end-start)>2000)return false;
  clearPageSelection();
  inline.start({run,items:model.rawItems,raw,origin:span.parentElement,page:source,caret:start,
   selection:{first,last,start:0,end:run.text.length},family:span.style.fontFamily});
  if(value===null)inline.field.setSelectionRange(start,end);
  else inline.field.setRangeText(value,start,end,'end');
  inline.update();
  return true;
 }
 // Do not let a click on another tool silently discard an uncommitted edit.
 function guardInline(e){
  const draft=inline.current;
  if(!draft||inline.owns(e.target))return;
  if(!inline.dirty()&&!draft.composing){stopInline();return;}
  if(e.target===$('stamp-work')&&e.type==='pointerdown')return;
  if(e.type==='click'&&e.detail>0){e.preventDefault();e.stopImmediatePropagation();return;}
  e.preventDefault();e.stopImmediatePropagation();
  inline.field.focus({preventScroll:true});
  showToast(lang('請先按 Enter 套用，或按 Esc 取消修改。','Press Enter to apply or Esc to cancel this edit first.'));
 }
 host.addEventListener('pointerdown',guardInline,true);
 host.addEventListener('click',guardInline,true);

 for(const option of [$('ot-supply'),$('ot-wrap')])option.onchange=()=>{invalidate();$('ot-status').textContent='';};
 function labels(){
  $('ot-supply-label').textContent=lang('缺字時用內建繁中補字','Fill missing Chinese glyphs');
  $('ot-wrap-label').textContent=lang('段落太長時自動換行','Wrap overflowing paragraphs');
  inline.labels();$('ot-ocr').textContent=lang('改用離線 OCR','Use offline OCR');$('ot-mode-label').textContent=lang('選取方式','Selection mode');for(const [value,zh,en] of [['paragraph','段落','Paragraph'],['line','單行','Line'],['raw','原始片段','Original runs']])$('ot-mode').querySelector('[value="'+value+'"]').textContent=lang(zh,en);button.textContent=lang('原文','Original');button.dataset.development=lang('開發中','DEV');button.title=lang('原文工具（開發中）：可讀取文字不一定能直接替換','Original text (in development): readable text may not support replacement');button.setAttribute('aria-label',button.title);$('ot-title').textContent=lang('原文','Original text');$('ot-close').setAttribute('aria-label',lang('關閉原文面板','Close original text'));$('ot-hint').textContent=lang('點文字直接輸入，Enter 套用，Esc 取消。拖曳反白後可直接打字、按 Ctrl+C 複製，或用 F2 修改。僅適用於相容文字。段落模式可跨行反白，保留原行距。','Click supported text to type in place. Enter applies, Esc cancels. Type over a selection, Ctrl+C to copy, or F2 to edit. Select across lines of a compatible paragraph.');$('ot-search-label').textContent=lang('搜尋本頁','Search this page');$('ot-original-label').textContent=lang('選取的原文（可用 Ctrl+C 複製）','Selected text (Ctrl+C to copy)');$('ot-copy').textContent=lang('複製原文','Copy original');$('ot-edit-label').textContent=lang('替換內容','Replacement');$('ot-preview').textContent=lang('預覽替換','Preview');$('ot-apply').textContent=lang('套用替換','Apply');if(highlight)describeHighlight();else if(model?.items[selected])$('ot-reason').textContent=model.items[selected].run?lang('優先沿用原字型並保留文字層，預覽時會顯示補字與排版調整。','Prefers original glyphs and keeps searchable text. Preview shows fallback glyphs and layout changes.'):selectionReason(model.items[selected]);$('ot-workaround').textContent=lang('尚未支援時，可嘗試「框選消去」後用「加入文字」作為暫時替代。注意：消去會使本頁圖片化、失去原文字搜尋能力；部分文件仍可能因安全限制無法消去。','For unsupported text, try Erase area then Add text as a temporary alternative. Erasure rasterizes this page and removes its text searchability; safety restrictions may still prevent erasure.');}
 function selectionReason(item){return item?.members?.length>1?lang('這是合併選取，可整段複製。要修改字詞，請在頁面反白同一段落內相容的文字，或切換「原始片段」。','This group can be copied together. Highlight compatible text in one paragraph, or switch to Original runs.'):(model.replacementReason||unsupported());}
 function summary(){if(!model)return;$('ot-ocr').hidden=!!model.rawItems.length||!window.VulpeditOCR;const n=model.rawItems.length,k=model.rawItems.filter(i=>i.run).length;$('ot-summary').textContent=n?lang(`已讀取 ${n} 段，可替換 ${k} 段，其餘僅供選取與複製。`,`Read ${n} runs; ${k} support replacement. Others can be selected and copied.`):model.reason;if(n)$('ot-summary').textContent+=lang(` 目前顯示 ${model.items.length} 個選取區塊。`,` Showing ${model.items.length} selection groups.`);if(n&&!k&&model.replacementReason)$('ot-summary').textContent+=' '+model.replacementReason;if(model.truncated)$('ot-summary').textContent+=lang(' 本頁超過處理上限，僅顯示前段文字；搜尋僅涵蓋已載入部分。',' Page limit reached: only the first portion is shown; search covers loaded text only.');}
 function invalidate(){preview=null;$('ot-apply').disabled=true;$('ot-preview-canvas').hidden=true;const c=$('ot-preview-canvas');c.width=c.height=0;}
 function clearPageSelection(){const s=window.getSelection();if(s&&(layer.contains(s.anchorNode)||layer.contains(s.focusNode)))s.removeAllRanges();}
 function nativeSelection(){const s=window.getSelection();return s&&!s.isCollapsed&&layer.contains(s.anchorNode)&&layer.contains(s.focusNode)?s.toString():'';}
 // Keep native selection for copy. Persist offsets when focus moves into the editor.
 // Never locate a repeated word by searching its value.
 const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});
 function boundary(segments,text,offset){
  return offset===text.length||segments.containing(offset)?.index===offset;
 }
 function readHighlight(text){
  const selection=window.getSelection();
  if(selection?.rangeCount!==1)return null;
  // At a glyph edge Chrome sometimes returns the enclosing span (or
  // a box boundary) instead of a text node. Normalize without searching text.
  const range=selection.getRangeAt(0);
  function endpoint(node,offset){
   if(!layer.contains(node))return null;
   while(node.nodeType===Node.ELEMENT_NODE){
    if(!node.childNodes.length||offset>node.childNodes.length)return null;
    const atEnd=offset===node.childNodes.length;
    node=atEnd?node.lastChild:node.childNodes[offset];
    offset=atEnd?(node.nodeType===Node.TEXT_NODE?node.length:node.childNodes.length):0;
   }
   if(node.nodeType!==Node.TEXT_NODE||!node.parentElement.matches('.ot-selectable[data-raw]'))return null;
   const index=Number(node.parentElement.dataset.raw);
   return model.rawItems[index]?.text===node.data?{index,offset}:null;
  }
  const left=endpoint(range.startContainer,range.startOffset),right=endpoint(range.endContainer,range.endOffset);
  if(!left||!right)return null;
  let first=left.index,last=right.index,start=left.offset,end=right.offset;
  if(first!==last&&start===model.rawItems[first].text.length){first++;start=0;}
  if(first!==last&&end===0){last--;end=model.rawItems[last]?.text.length;}
  if(last<first||last-first>=MAX_PARTS)return null;
  const items=model.rawItems.slice(first,last+1);
  if(!items.length||items.some(i=>!i.run))return {text,run:null,single:true};
  const full=items.map(i=>i.text).join('');
  const lastOffset=end;
  end+=full.length-items.at(-1).text.length;
  if(full.length>2000||start>=end||full.slice(start,end)!==range.toString())return null;
  if(Math.abs(items[0].sourceY-items.at(-1).sourceY)>.05){
   if(selectionMode!=='paragraph'||!$('ot-wrap').checked)return null;
   const joined=VulpeditTextFlow.select(model,joinedRun,first,last,start,lastOffset);
   if(!joined)return null;
   const value=joined.run.text,segments=graphemes.segment(value);
   return boundary(segments,value,joined.start)&&boundary(segments,value,joined.end)?joined:null;
  }
  const parts=items.flatMap(i=>i.run.parts||[i.run]);
  const run=items.length===1?items[0].run:joinedRun(parts,full);
  if(!run||run.text!==full||run.mixed&&!VulpeditTextFit.canJoin(model.metrics,run.parts))return null;
  const segments=graphemes.segment(full);
  if(!boundary(segments,full,start)||!boundary(segments,full,end))return null;
  if(run.parts&&run.parts.some((p,i)=>!boundary(segments,full,run.offsets[i])||
     !boundary(segments,full,run.offsets[i]+p.text.length)))return null;
  return {text:full.slice(start,end),run,start,end,first,last};
 }
 function editRun(){return highlight?highlight.run:model?.items[selected]?.run;}
 function pendingChanges(){
  if(!opened)return false;
  if(inline.dirty()||inline.current?.composing)return true;
  const run=editRun();
  return !!run&&$('ot-edit').value!==(highlight?highlight.text:run.text);
 }
 function requestClose(){
  if(pendingChanges()&&!confirm(lang('尚未套用的原文修改會遺失。確定放棄修改？','Discard the unapplied text changes?'))){
   (inline.current?inline.field:$('ot-edit')).focus({preventScroll:true});
   return false;
  }
  close();
  return true;
 }
 function replacementText(){
  const value=$('ot-edit').value;
  if(!highlight?.run)return value;
  const {run,start,end}=highlight;
  return run.text.slice(0,start)+value+run.text.slice(end);
 }
 function resetHighlight(){
  highlight=null;
  $('ot-context').hidden=true;
  $('ot-context').replaceChildren();
  $('ot-edit-label').textContent=lang('替換內容','Replacement');
 }
 function describeHighlight(){
  const change=!!highlight.run;
  $('ot-edit-label').textContent=change?lang('只替換反白文字','Replace highlighted text only'):lang('替換內容','Replacement');
  const count=highlight.run?.parts?.length;
  $('ot-reason').textContent=highlight.run?.rows
   ?lang('已選取同一段落的 '+highlight.run.rows.length+' 行。可直接輸入或按 F2。僅重新排列這些行。','Selected '+highlight.run.rows.length+' lines. Type or press F2 to edit only these lines.')
   :count
   ?lang(`同一行共 ${count} 個片段。按 F2 修改。預覽時會在原範圍內自動重排，請確認間距。`,`One line, ${count} runs. Press F2 to edit. Preview will fit the text within its original bounds.`)
   :change
   ?lang('按 F2 或在下方輸入新文字。前後文保留，預覽時會自動調整字距及字寬。','Press F2 or edit below. Surrounding text is kept. Preview adjusts spacing and width automatically.')
   :highlight.single?(model.replacementReason||unsupported())
   :lang('跨行修改需開啟段落自動換行，且位於同一段落、字型和位置相容。可按 Ctrl+C 複製或縮小反白範圍。','Enable paragraph wrapping and select compatible text in one paragraph, or press Ctrl+C to copy.');
  $('ot-workaround').hidden=change||!highlight.single;
  if(change)showContext();
 }
 function showContext(){
  const {run,start,end}=highlight,context=$('ot-context');
  const mark=document.createElement('strong');
  mark.textContent=$('ot-edit').value;
  context.hidden=false;
  context.replaceChildren(lang('修改後　','Result  ')+run.text.slice(0,start),mark,run.text.slice(end));
  $('ot-preview').disabled=working||replacementText()===run.text;
 }
 function close(){stopInline();resetHighlight();$('ot-ocr').hidden=true;clearPageSelection();generation++;opened=false;source=null;model=null;selected=-1;invalidate();panel.hidden=layer.hidden=true;layer.replaceChildren();$('ot-list').replaceChildren();$('ot-original').value=$('ot-edit').value='';host.classList.remove('original-text-open');button.setAttribute('aria-pressed','false');}
 function syncBoxes(){if(!opened||!model)return;inline.sync();const scale=stampEditor.scale;for(const el of layer.children){const item=model.items[Number(el.dataset.index)].rects[Number(el.dataset.rect)];Object.assign(el.style,{left:item.x*scale+'px',top:item.y*scale+'px',width:item.width*scale+'px',height:item.height*scale+'px',transform:`rotate(${item.angle}rad)`});for(const span of el.children){const raw=model.rawItems[Number(span.dataset.raw)],fontSize=raw.height*scale,family='\"'+raw.fontKey+'\", '+(raw.fontFamily||'sans-serif');const ctx=measureContext;ctx.font=fontSize+'px '+family;const width=Math.max(.1,ctx.measureText(raw.text).width);Object.assign(span.style,{left:(raw.x-item.x)*scale+'px',top:(raw.y-item.y)*scale+'px',fontSize:fontSize+'px',fontFamily:family,height:fontSize+'px',lineHeight:fontSize+'px',transform:'scaleX('+(raw.width*scale/width)+')'});}}}
 function select(index){if(working)return;stopInline();resetHighlight();clearPageSelection();selected=index;invalidate();const item=model.items[index];$('ot-original').value=item.text;$('ot-edit').value=item.text;$('ot-edit').disabled=!item.run;$('ot-preview').disabled=!item.run;$('ot-copy').disabled=false;$('ot-reason').textContent=item.run?lang('優先沿用原字型並保留文字層，預覽時會顯示補字與排版調整。','Prefers original glyphs and keeps searchable text. Preview shows fallback glyphs and layout changes.'):selectionReason(model.items[selected]);$('ot-workaround').hidden=!!item.run||item.members.length>1;$('ot-format').textContent=item.run?item.run.base+' · '+Number(item.run.fontSize.toFixed(2))+' pt'+(item.run.kind==='cid'?lang(' · 優先使用原字型',' · Prefer original glyphs'):''):'';for(const el of layer.children)el.classList.toggle('selected',+el.dataset.index===index);for(const el of $('ot-list').children)el.setAttribute('aria-selected',String(+el.dataset.index===index));$('ot-status').textContent='';}
 function filter(){clearPageSelection();const q=$('ot-search').value.toLocaleLowerCase();for(const el of layer.children)el.hidden=!model.items[+el.dataset.index].text.toLocaleLowerCase().includes(q);$('ot-list').replaceChildren();let shown=0;for(const [i,item] of model.items.entries()){if(!item.text.toLocaleLowerCase().includes(q))continue;if(shown++>=200)continue;const el=document.createElement('button');el.type='button';el.setAttribute('role','option');el.dataset.index=i;el.textContent=item.text;el.setAttribute('aria-selected',String(selected===i));el.onclick=()=>{select(i);layer.querySelector('[data-index="'+i+'"]')?.scrollIntoView({block:'center',inline:'nearest'});};$('ot-list').append(el);}$('ot-status').textContent=shown>200?lang('符合超過 200 段，請縮小搜尋範圍。','More than 200 matches; refine the search.'):lang('符合 ','Matches: ')+shown;}
 async function open(){if(documentIO.busy||pageEdit.busy||working||!getActiveStampPage())return;if(pageEdit.draft){showToast(lang('請先完成或取消目前文字編輯。','Finish or cancel the current edit first.'));return;}close();opened=true;source=getActiveStampPage();revision=editRevision;const token=++generation;labels();resetPageEditorTools();window.VulpeditShapes?.cancel();host.classList.add('original-text-open');panel.hidden=layer.hidden=false;button.setAttribute('aria-pressed','true');$('ot-search').value='';$('ot-summary').textContent='';$('ot-reason').textContent='';$('ot-workaround').hidden=true;$('ot-format').textContent='';$('ot-copy').disabled=$('ot-edit').disabled=$('ot-preview').disabled=true;$('ot-status').textContent=lang('讀取原文…','Reading original text…');try{await renderStampEditor();if(token!==generation)return;const result=await read(source,true);if(token!==generation||source!==getActiveStampPage())return;model={...result,rawItems:result.items};rebuildSelection();$('ot-search').focus();}catch(e){if(token===generation)$('ot-status').textContent=lang('原文讀取失敗（不代表沒有文字層）：','Text reading failed (this does not mean no text layer): ')+e.message;}}
 function rebuildSelection(){if(!model)return;
  $('ot-wrap').disabled=selectionMode!=='paragraph';
  $('ot-supply').disabled=!model.metrics?.fonts;
  stopInline();resetHighlight();clearPageSelection();selected=-1;invalidate();model.items=groupItems(model.rawItems,selectionMode);layer.replaceChildren();$('ot-original').value=$('ot-edit').value='';$('ot-copy').disabled=$('ot-edit').disabled=$('ot-preview').disabled=true;$('ot-reason').textContent=$('ot-format').textContent='';$('ot-workaround').hidden=true;for(const [i,item] of model.items.entries())for(const [r,rect] of item.rects.entries()){const el=document.createElement('div');el.tabIndex=0;el.setAttribute('role','button');el.className='original-text-box';el.dataset.index=i;el.dataset.rect=r;el.setAttribute('aria-label',item.text);el.title=item.text;for(const rawIndex of item.members){const raw=model.rawItems[rawIndex];if(item.rects.length>1&&(Math.abs(raw.y-rect.y)>raw.height*.5||raw.x<rect.x-1||raw.x>rect.x+rect.width+1))continue;const span=document.createElement('span');span.className='ot-selectable';span.dataset.raw=rawIndex;span.textContent=raw.text;el.append(span);}el.onclick=e=>{e.stopPropagation();if(!nativeSelection()){select(i);startInline(e,el);}};el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(i);}};layer.append(el);}syncBoxes();summary();filter();if(!model.items.length)$('ot-status').textContent=model.reason;}
 layer.addEventListener('pointerdown',e=>{
  if(working){e.preventDefault();return;}
  // Start a new selection even inside the previous highlight, instead of dragging text.
  if(e.button===0&&!e.shiftKey&&nativeSelection())clearPageSelection();
  e.stopPropagation();
 });
 layer.addEventListener('mousedown',e=>e.stopPropagation());
 document.addEventListener('selectionchange',()=>{
  if(!opened||!model||working||inline.current)return;
  const text=nativeSelection();
  if(!text)return;
  const next=readHighlight(text)||{text,run:null};
  if(highlight?.run&&next.run?.start===highlight.run.start&&next.run?.end===highlight.run.end&&next.start===highlight.start&&next.end===highlight.end)return;
  selected=-1;invalidate();resetHighlight();highlight=next;
  $('ot-original').value=text;
  $('ot-edit').value=highlight.run?highlight.text:'';
  $('ot-edit').disabled=!highlight.run;
  $('ot-preview').disabled=true;
  $('ot-copy').disabled=false;
  $('ot-format').textContent=highlight.run?highlight.run.base+' · '+Number(highlight.run.fontSize.toFixed(2))+' pt':'';
  $('ot-status').textContent='';
  describeHighlight();
  for(const el of layer.children)el.classList.remove('selected');
  for(const el of $('ot-list').children)el.setAttribute('aria-selected','false');
 });
 $('ot-mode').onchange=()=>{if(working)return;selectionMode=$('ot-mode').value;rebuildSelection();};
 $('ot-ocr').onclick=()=>{if(!working&&!documentIO.busy)window.VulpeditOCR?.open();};button.onclick=()=>opened?requestClose():open();$('ot-close').onclick=()=>{if(requestClose())button.focus();};$('ot-search').oninput=()=>{
  if(!model)return;
  stopInline();
  if(highlight){
   resetHighlight();invalidate();
   $('ot-edit').value=$('ot-original').value=$('ot-reason').textContent=$('ot-format').textContent='';
   $('ot-copy').disabled=$('ot-edit').disabled=$('ot-preview').disabled=$('ot-workaround').hidden=true;
  }
  filter();
 };$('ot-edit').oninput=()=>{stopInline();invalidate();if(highlight?.run)showContext();$('ot-status').textContent=pendingChanges()?lang('請先預覽並套用，再完成編輯、另存新檔。','Preview and apply, then choose Done and Save As.'):'';};
 $('ot-copy').onclick=async()=>{const text=nativeSelection()||$('ot-original').value;try{await navigator.clipboard.writeText(text);$('ot-status').textContent=lang('已複製原文。','Original text copied.');}catch{$('ot-original').focus();$('ot-original').select();$('ot-status').textContent=lang('請按 Ctrl+C 複製已選文字。','Press Ctrl+C to copy the selected text.');}};
 $('ot-preview').onclick=async()=>{const run=editRun();if(working||!run)return;const token=++generation;working=true;invalidate();$('ot-status').textContent=lang('驗證並產生預覽…','Validating and preparing preview…');const text=replacementText();panel.querySelectorAll('input,textarea,button,select').forEach(e=>e.disabled=true);$('ot-close').disabled=false;setDocumentBusy(true);try{const plan=await prepare(source,run,text,!!highlight,highlight);if(token!==generation)return;const canvas=$('ot-preview-canvas');await renderPagePreviewToCanvas(plan.target,canvas,Math.min(800,plan.target.pageSize?.width||800));await drawStampsOnCanvas(canvas,plan.target);if(token!==generation){canvas.width=canvas.height=0;return;}preview=plan;canvas.hidden=false;$('ot-status').textContent=lang('預覽已通過輸出檢查，確認後再套用。','Preview passed export validation. Review before applying.');if(plan.layout)$('ot-status').textContent+=' '+VulpeditTextFit.description(plan.layout);}catch(e){if(token===generation)$('ot-status').textContent=e.pageEditMessage||e.message;}finally{working=false;setDocumentBusy(false);panel.querySelectorAll('input,textarea,button,select').forEach(e=>e.disabled=false);$('ot-wrap').disabled=selectionMode!=='paragraph';$('ot-supply').disabled=!model?.metrics?.fonts;$('ot-original').readOnly=true;$('ot-edit').disabled=$('ot-preview').disabled=!opened||!editRun();$('ot-apply').disabled=!preview;}};
 $('ot-apply').onclick=async()=>{if(!preview||working||documentIO.busy)return;const plan=preview;if(plan.original!==state.mainPages||plan.revision!==editRevision||!editRun()||plan.text!==replacementText()){invalidate();$('ot-status').textContent=lang('預覽已失效，請重新預覽。','Preview is stale; preview again.');return;}await commitPlan(plan);};
 async function commitPlan(plan){snapshotForUndo();state.mainPages=plan.candidate;resetThumbRendering();renderMainThumbs();updateMainHeader();updateToolbar();close();await renderStampEditor();await open();setStatus(lang('已替換原文，文字層保留；可復原。','Original text replaced with its text layer preserved; undo is available.'));};
 document.addEventListener('keydown',e=>{if(!opened)return;
  if(inline.key(e))return;
  if(!panel.contains(e.target)&&(e.key==='Process'||e.keyCode===229)&&typeOverHighlight(null)){
   e.stopImmediatePropagation();return;
  }
  if(!panel.contains(e.target)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing&&
     (e.key.length===1||e.key==='Delete'||e.key==='Backspace')&&
     typeOverHighlight(e.key.length===1?e.key:'')){
   e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(inline.current&&inline.owns(e.target)){e.stopImmediatePropagation();return;}
  if(e.key==='Enter'&&e.target.classList?.contains('original-text-box')&&!nativeSelection()){
   e.preventDefault();e.stopImmediatePropagation();select(+e.target.dataset.index);startInline(e,e.target);return;
  }
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(requestClose())button.focus();return;}if(e.key==='F2'&&!working&&editRun()){
   e.preventDefault();e.stopImmediatePropagation();$('ot-edit').focus();$('ot-edit').select();return;
  }
  if(panel.contains(e.target)){e.stopImmediatePropagation();return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&nativeSelection()){e.stopImmediatePropagation();return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&selected>=0){e.preventDefault();e.stopImmediatePropagation();$('ot-copy').click();return;}e.stopImmediatePropagation();if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();undoPageEdit(e.key.toLowerCase()==='y'||e.shiftKey);}else if(['Delete','Backspace'].includes(e.key)){e.preventDefault();}},true);
 document.addEventListener('paste',e=>{if(opened){e.stopImmediatePropagation();if(!panel.contains(e.target)&&!inline.owns(e.target)){
   e.preventDefault();
   const value=e.clipboardData?.getData('text/plain');
   if(value&&!/[\n\r]/.test(value))typeOverHighlight(value);
  }}},true);
 host.addEventListener('pointerdown',e=>{if(!opened)return;if(panel.contains(e.target)||layer.contains(e.target)||e.target===button)return;if(e.target.closest('#layout-edit-rail,#object-property-tabs,#layout-objects,#stamp-toolbar')&&!pendingChanges())close();},true);
 // A cancelled pointerdown can still produce a click. Intercept the actual
 // action, including keyboard activation of Done and tool buttons.
 host.addEventListener('click',e=>{
  if(!opened||panel.contains(e.target)||button.contains(e.target)||!pendingChanges())return;
  if(e.target.closest('#layout-edit-rail button,#object-property-tabs button,#layout-objects button,#stamp-toolbar button')&&!requestClose()){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
 new ResizeObserver(syncBoxes).observe(wrap);new MutationObserver(()=>{if(opened&&!host.classList.contains('show'))close();}).observe(host,{attributes:true,attributeFilter:['class']});new MutationObserver(()=>{labels();summary();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 // Editor rendering is the boundary for undo, page switch and external edits.
 const render=renderStampOverlays;renderStampOverlays=function(){render();if(opened&&(getActiveStampPage()!==source||editRevision!==revision))close();else syncBoxes();};
 labels();window.VulpeditOriginalText={read,prepare,open,close,groupItems,get pendingChanges(){return pendingChanges();}};
})();
