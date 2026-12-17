// In-page editing of original horizontal PDF text. All preview data is
// session-local. Rendering the proof never changes the page or undo history.
window.VulpeditInlineEditor=function({wrap,host,panel,lang,measure,apply,cancel}){
 const box=document.createElement('div'),field=document.createElement('input');
 const proof=document.createElement('canvas'),bar=document.createElement('div');
 const note=document.createElement('span'),ok=document.createElement('button'),back=document.createElement('button');
 box.id='ot-live';box.hidden=true;field.id='ot-live-input';field.type='text';
 field.spellcheck=false;field.autocomplete='off';field.maxLength=2000;
 field.setAttribute('autocorrect','off');field.setAttribute('autocapitalize','off');
 field.setAttribute('aria-describedby','ot-live-status');
 note.id='ot-live-status';note.setAttribute('role','status');
 proof.id='ot-live-proof';proof.hidden=true;proof.setAttribute('aria-hidden','true');
 bar.id='ot-live-actions';bar.hidden=true;
 ok.type=back.type='button';ok.id='ot-live-apply';back.id='ot-live-cancel';
 bar.append(note,ok,back);box.append(proof,field);wrap.append(box,bar);
 // Keep native keyboard/IME handling. On a wrapped proof the browser's
 // single-line caret cannot follow the PDF baselines, so mirror it on them.
 const flow=document.createElement('div');
 flow.id='ot-flow';flow.hidden=true;flow.setAttribute('aria-hidden','true');box.append(flow);
 let flowRows=[],anchor=null;
 function hideFlow(){
  flow.hidden=true;flow.replaceChildren();flowRows=[];anchor=null;box.classList.remove('wrapped');
  box.style.removeProperty('background-color');
 }
 function markFlow(){
  if(flow.hidden)return;
  const a=field.selectionStart,b=field.selectionEnd;
  let caretPlaced=false;
  for(const {node,stops} of flowRows){
   const first=stops.find(p=>p.at>=a),last=stops.findLast(p=>p.at<=b);
   const on=first&&last&&((a===b&&!caretPlaced&&a===first.at&&document.activeElement===field)||first.x<last.x);
   node.firstChild.hidden=!on;
   if(!on)continue;
   caretPlaced=true;
   Object.assign(node.firstChild.style,{left:first.x+'px',width:Math.max(1.5,last.x-first.x)+'px',
    background:a===b?'#1363bb':'#438cef55'});
  }
 }
 function showFlow(lines,crop){
  hideFlow();
  if(!lines)return;
  box.classList.add('wrapped');flow.hidden=false;
  // Leave the original canvas visible until there is something to preview.
  box.style.backgroundColor='transparent';
  for(const row of lines){
   const {run}=row,top=(stampEditor.pageSize.height-run.y-run.fontSize*.93)*crop.s-crop.y;
   // Show all rows on the same input event. The exact PDF render can
   // replace this estimate without destroying a selection being dragged.
   const h=run.fontSize*crop.s;
   const bg=document.createElement('span');
   bg.className='ot-flow-estimate';
   Object.assign(bg.style,{left:(run.x*crop.s-crop.x-1)+'px',top:top+'px',
    width:(Math.max(run.width,row.width)*crop.s+3)+'px',height:(h*1.20)+'px'});
   if(dirty())flow.append(bg);
   if(!row.text)continue;
   const label=document.createElement('span');
   label.textContent=row.text;
   ctx.font=h+'px '+(row.family||draft.family);
   const natural=Math.max(.1,ctx.measureText(row.text).width);
   Object.assign(label.style,{font:ctx.font,lineHeight:(h*1.2)+'px',
    transform:'scaleX('+(row.width*crop.s/natural)+')'});
   bg.append(label);
   const node=document.createElement('div');
   node.append(document.createElement('i'));
   Object.assign(node.style,{left:(run.x*crop.s-crop.x)+'px',top:top+'px',
    width:(row.width*crop.s+2)+'px',height:(run.fontSize*crop.s*1.18)+'px'});
   flow.append(node);
   const stops=row.stops.filter(p=>p.at>=0&&p.at<=field.value.length).map(p=>({at:p.at,x:p.x*crop.s}));
   if(stops.length)flowRows.push({node,stops});
  }
  markFlow();
 }
 function pointSelection(e){
  let best=Infinity,to=null;
  for(const {node,stops} of flowRows){
   const r=node.getBoundingClientRect(),dy=Math.max(0,e.clientY-r.bottom,r.top-e.clientY);
   for(const p of stops){
    const distance=dy*10000+Math.abs(e.clientX-r.left-p.x);
    if(distance<best){best=distance;to=p.at;}
   }
  }
  if(to===null)return;
  if(anchor===null)anchor=e.shiftKey?field.selectionStart:to;
  field.focus({preventScroll:true});
  field.setSelectionRange(Math.min(anchor,to),Math.max(anchor,to),to<anchor?'backward':'forward');
  markFlow();
 }
 flow.onpointerdown=e=>{
  if(e.button!==0)return;
  e.preventDefault();flow.setPointerCapture(e.pointerId);pointSelection(e);
 };
 flow.onpointermove=e=>{if(anchor!==null&&flow.hasPointerCapture(e.pointerId))pointSelection(e);};
 flow.onlostpointercapture=()=>{anchor=null;};
 for(const event of ['focus','blur','selectionchange'])field.addEventListener(event,markFlow);
 const ctx=document.createElement('canvas').getContext('2d');
 let draft=null,serial=0,timer=0,renderTask=null,running=false,queued=null;
 function dirty(){return !!draft&&field.value!==draft.run.text;}
 function stopProof(){
  hideFlow();++serial;clearTimeout(timer);queued=null;
  renderTask?.cancel();proof.hidden=true;box.classList.remove('proof');
 }
 function end(){
  if(!draft)return;
  stopProof();draft=null;field.value='';field.readOnly=false;note.textContent='';
  box.hidden=bar.hidden=true;proof.width=proof.height=0;
  panel.classList.remove('ot-writing');panel.querySelector('header').inert=false;host.classList.remove('ot-typing');
  field.removeAttribute('aria-invalid');
 }
 function message(text,invalid=false){
  note.textContent=text;
  field.setAttribute('aria-invalid',String(invalid));
  bar.classList.toggle('invalid',invalid);
  ok.disabled=invalid||!dirty()||draft.composing||draft.busy;
 }
 function labels(){
  field.setAttribute('aria-label',lang('原位修改 PDF 原文','Edit original PDF text in place'));
  ok.textContent=lang('套用 ↵','Apply ↵');back.textContent=lang('取消','Cancel');
  back.title=lang('取消修改 (Esc)','Cancel edit (Esc)');
 }
 function start(options){
  end();labels();
  draft={...options,composing:false,busy:false,scale:0};
  field.value=options.run.text;box.hidden=bar.hidden=false;
  host.classList.add('ot-typing');update();
  field.focus({preventScroll:true});
  field.setSelectionRange(options.caret,options.caret);
 }
 // Use an actual input for IME, caret movement, selection, clipboard and undo.
 // Scale the caret surface to the same measured width as the planned glyphs.
 function position(plan){
  const {raw,run}=draft,s=stampEditor.scale;
  draft.scale=s;
  const h=raw.height*s,base=(stampEditor.pageSize.height-raw.sourceY)*s;
  const x=raw.x*s,top=raw.y*s,available=Math.max(1,wrap.clientWidth-x);
  const width=Math.min(available,Math.max(run.width*s,2));
  const family=draft.family;
  ctx.font=h+'px '+family;
  ctx.fontKerning='none';
  const text=field.value||' ',spacing=(plan?.layout?.spacing||0)*s;
  const natural=Math.max(1,ctx.measureText(text).width);
  const planned=(plan?.width??run.width)*s;
  const shift=plan?.shift||0;
  const ratio=Math.max(.1,Math.min(4,(planned-spacing*Math.max(0,Array.from(text).length-1))/natural));
  const factor=draft.invalid||draft.composing?1:ratio;
  const tallest=run.styled?Math.max(...run.parts.map(p=>p.fontSize))*s:h;
  const y=Math.max(0,Math.min(top-h*.15,base-tallest*1.08)),height=Math.ceil(Math.max(h*1.34,base-y+tallest*.34));
  Object.assign(box.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
  const ascent=ctx.measureText('Hg').fontBoundingBoxAscent||h*.8;
  const descent=ctx.measureText('Hg').fontBoundingBoxDescent||h*.2;
  const lineHeight=Math.ceil(h*1.25);
  Object.assign(field.style,{fontSize:h+'px',fontFamily:family,lineHeight:lineHeight+'px',height:lineHeight+'px',
   top:(base-y-(lineHeight+ascent-descent)/2)+'px',width:((width+2)/factor)+'px',
   letterSpacing:(spacing/factor)+'px',transform:'scaleX('+factor+')'});
  // The preview can cover adjacent CJK glyphs used for fitting.
  const rows=plan?.lines;
  const l=Math.max(0,Math.floor(rows?Math.min(...rows.map(v=>v.run.x))*s:x-shift*s)-2);
  const r=Math.min(wrap.clientWidth,Math.ceil(rows?Math.max(...rows.map(v=>v.run.x+Math.max(v.run.width,v.width)))*s+3:l+(plan?.regionWidth??run.width)*s+5));
  const t=Math.max(0,Math.floor(y)),bottom=Math.min(wrap.clientHeight,Math.ceil(y+height+(rows?(rows[0].run.y-rows.at(-1).run.y)*s:0)));
  // Keep the next line readable. Dock beside the text only if its
  // rectangle is clear and fully inside the visible portion of the document.
  const viewport=wrap.parentElement.getBoundingClientRect(),page=wrap.getBoundingClientRect();
  const limit=Math.min(wrap.clientWidth,viewport.right-page.left-14);
  const left=r+10,free=Math.floor(limit-left);
  const barWidth=Math.min(410,free);
  const side=!plan?.lines&&barWidth>=330&&y+90<viewport.bottom-page.top&&left>=viewport.left-page.left&&
   !draft.items.some(i=>i.x*s<left+barWidth+4&&(i.x+i.width)*s>left-4&&
    i.y*s<y+90&&(i.y+i.height)*s>y-4);
  if(side){
   if(bar.parentNode!==wrap)wrap.append(bar);
   Object.assign(bar.style,{width:barWidth+'px',left:left+'px',top:y+'px'});
  }else if(bar.parentNode!==panel){
   panel.querySelector('#ot-hint').after(bar);
   bar.removeAttribute('style');panel.scrollTop=0;
  }
  return {l,t,width:r-l,height:bottom-t,s,x,y};
 }
 function styleRows(plan){
  const {run,items,selection}=draft;
  const changes=new Map(plan?.spans?.map(row=>[row.run.start,row]));
  const spans=items.slice(selection.first,selection.last+1);
  let delta=0;
  return run.parts.map((part,index)=>{
   const row=changes.get(part.start)||{run:part,text:part.text,width:part.width};
   const item=spans.find(s=>s.run?.start<=part.start&&s.run.end>=part.end);
   const family=item?'"'+item.fontKey+'", '+(item.fontFamily||'sans-serif'):draft.family;
   ctx.font=part.fontSize+'px '+family;
   const chars=Array.from(row.text),stops=[{at:run.offsets[index]+delta,x:0}];
   let x=0,at=stops[0].at;
   for(const ch of chars){
    x+=ctx.measureText(ch).width;at+=ch.length;stops.push({at,x});
   }
   if(x>0)for(const stop of stops)stop.x*=row.width/x;
   delta+=row.text.length-part.text.length;
   return {...row,stops,family};
  });
 }
 function update(){
  if(!draft||draft.busy)return;
  stopProof();
  panel.classList.toggle('ot-writing',dirty());panel.querySelector('header').inert=dirty();
  let plan=null,error='';
  if(dirty()&&!draft.composing){
   try{plan=measure(draft,field.value);}catch(e){error=e.message;}
  }
  if(!dirty()&&draft.run.rows&&draft.run.cell&&!draft.composing){
   const lines=draft.run.rows.map((run,i)=>{
    const stops=[{at:draft.run.starts[i],x:0}];
    let at=stops[0].at;
    const chars=Array.from(run.text);
    chars.forEach((c,j)=>{at+=c.length;stops.push({at,x:(j+1)*run.width/chars.length});});
    return {run,stops,text:run.text,width:run.width};
   });
   plan={lines,width:lines[0].width};
  }
  draft.invalid=!!error;
  const layout=plan?.layout;
  draft.hint=layout?VulpeditTextFit.description(layout):lang('原字型 · 原字高','Original font and size');
  message(error|| (draft.composing?lang('組字中…','Composing…'):
   !dirty()?lang('直接輸入 · Esc 取消','Type to edit · Esc to cancel'):draft.hint),!!error);
  if(plan?.lines){
   const original=panel.querySelector('#ot-live-info span');
   if(original)original.textContent=plan.lines.map(row=>row.run.text).join('\n');
   const result=panel.querySelector('#ot-live-info span:last-child');
   if(result)result.textContent=plan.lines.map(row=>row.text).join('\n');
  }
  draft.plan=plan;
  const crop=position(plan);
  if(error||draft.composing)return;
  if(draft.run.styled)showFlow(styleRows(plan),crop);
  if(!plan)return;
  if(plan.lines)showFlow(plan.lines,crop);
  if(!dirty())return;
  // Limit the temporary document. Larger inputs keep the synchronous layout
  // preview and still go through full export verification on Apply.
  if(draft.page.pdfBytes.byteLength>16*1024*1024||crop.width<=0||crop.height<=0||
     crop.width*crop.height>1500000){
   message(draft.hint+lang(' · 排版示意',' · Layout estimate'));return;
  }
  const job={draft,crop,serial,plan};
  timer=setTimeout(()=>{queued=job;paint();},300);
 }
 async function template(page){
  const L=PDFLib,src=await L.PDFDocument.load(page.pdfBytes,{updateMetadata:false});
  const doc=await L.PDFDocument.create(),[leaf]=await doc.copyPages(src,[page.pageIndex]);
  doc.addPage(leaf);
  const ref=doc.context.nextRef();leaf.node.set(L.PDFName.of('Contents'),ref);
  return {doc,ref,leaf};
 }
 async function paint(){
  if(running||!queued)return;
  const job=queued;queued=null;running=true;
  const valid=()=>job.serial===serial&&draft===job.draft;
  let pdf;
  try{
   const {crop,plan}=job;
   // Never accumulate trial font resources in the cached original template.
   const supplement=plan.extra?.map.size;
   const {doc,ref,leaf}=await(supplement?template(job.draft.page):(job.draft.base??=template(job.draft.page)));
   if(!valid())return;
   if(supplement)await VulpeditTC.attach(doc,leaf.node,plan.extra);
   if(!valid())return;
   doc.context.assign(ref,doc.context.flateStream(plan.bytes()));
   const bytes=await doc.save();
   if(!valid())return;
   pdf=await loadLocalPdf(bytes).promise;
   if(!valid())return;
   const pg=await pdf.getPage(1);
   if(!valid())return;
   const cv=document.createElement('canvas');cv.width=crop.width;cv.height=crop.height;
   renderTask=renderLocalPdfPage(pg,{canvasContext:cv.getContext('2d'),viewport:pg.getViewport({scale:crop.s}),transform:[1,0,0,1,-crop.l,-crop.t]});
   await renderTask.promise;
   if(!valid())return;
   proof.width=cv.width;proof.height=cv.height;
   proof.getContext('2d').drawImage(cv,0,0);
   Object.assign(proof.style,{left:(crop.l-crop.x)+'px',top:(crop.t-crop.y)+'px'});
   proof.hidden=false;box.classList.add('proof');
  }catch(e){
   if(valid()&&e.fontFailure){draft.invalid=true;message(e.message,true);return;}
   if(valid())message(lang('排版示意 · 套用前會驗證 PDF','Layout estimate · PDF checked before applying'));
  }finally{
   renderTask=null;
   if(pdf)await pdf.loadingTask.destroy().catch(()=>{});
   running=false;if(queued)paint();
  }
 }
 async function submit(){
  if(!draft||draft.composing||draft.busy||draft.invalid)return;
  if(!dirty()){cancel();return;}
  const current=draft;
  stopProof();draft.busy=true;field.readOnly=true;
  message(lang('核對輸出文字與版面…','Checking exported text and layout…'));
  try{await apply(current,field.value);}
  catch(e){
   if(current!==draft)return;
   draft.busy=false;field.readOnly=false;
   draft.invalid=true;message(e.pageEditMessage||e.message,true);position(null);field.focus({preventScroll:true});
  }
 }
 function key(e){
  if(!draft)return false;
  if(draft.composing||e.isComposing||e.keyCode===229){e.stopImmediatePropagation();return true;}
  if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();cancel();return true;}
  if(e.target===field){
   e.stopImmediatePropagation();
   if(!draft.run.styled&&flowRows.length>1&&(e.key==='ArrowUp'||e.key==='ArrowDown')&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    const backward=field.selectionDirection==='backward';
    const pos=backward?field.selectionStart:field.selectionEnd;
    const origin=backward?field.selectionEnd:field.selectionStart;
    const idx=flowRows.findIndex(row=>row.stops.some(stop=>stop.at===pos));
    const next=flowRows[idx+(e.key==='ArrowDown'?1:-1)];
    if(idx>=0&&next){
     e.preventDefault();
     const row=flowRows[idx];
     const x=row.node.getBoundingClientRect().left+row.stops.find(stop=>stop.at===pos).x-next.node.getBoundingClientRect().left;
     const target=next.stops.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a).at;
     const fixed=e.shiftKey?origin:target;
     field.setSelectionRange(Math.min(fixed,target),Math.max(fixed,target),target<fixed?'backward':'forward');
     markFlow();return true;
    }
   }
   if(e.key==='Enter'){e.preventDefault();submit();}
   return true;
  }
  return false;
 }
 field.addEventListener('compositionstart',()=>{if(draft){draft.composing=true;update();}});
 field.addEventListener('compositionend',()=>{if(draft){draft.composing=false;update();}});
 field.addEventListener('input',update);
 for(const node of [bar,box])for(const type of ['mousedown','pointerdown','dblclick','click'])
  node.addEventListener(type,e=>e.stopPropagation());
 ok.onclick=submit;back.onclick=cancel;
 wrap.parentElement.addEventListener('scroll',()=>{
  if(draft&&!draft.busy)position(draft.plan);
 },{passive:true});
 return {start,end,key,dirty,labels,update,field,submit,
  owns:el=>box.contains(el)||bar.contains(el),
  get current(){return draft;},
  sync(){if(draft&&draft.scale!==stampEditor.scale)update();}};
};
