// Reuse existing baselines only. Never invent a new row or traverse a column.
window.VulpeditTextFlow=(()=>{
 const stopBefore=/^[，。；：、！？）》」』】〕〉…,.!?:;)\]]/u;
 const stopAfter=/[（《「『【〔〈(\[]$/u;
 const word=/[a-zA-Z0-9_'’-]/u;
 const endSentence=/[。！？.!?]$/u;
 const lang=(zh,en)=>I18N.language==='en'?en:zh;
 const shortage=()=>{throw Error(lang('段落超出原有行數或單字過長，請縮短文字。已保留其他段落的位置。','Not enough room in the existing lines. Shorten the text or a long word.'))};
 function split(data,rows,text,allowShort){
  const fit=VulpeditTextFit;
  const chars=Array.from(text),letters=fit.glyphs(data,rows[0],text);
  const result=[];
  let start=0;
  for(const [i,row] of rows.entries()){
   const budget=row.width/row.fontSize;
   let end=start,w=0,cut=-1;
   while(end<chars.length&&w+letters[end].width<=budget+.00001){
    w+=letters[end].width;end++;
    if(end===chars.length||(!stopBefore.test(chars[end])&&!stopAfter.test(chars[end-1])&&
       !(word.test(chars[end-1])&&word.test(chars[end]))))cut=end;
   }
   if(i===rows.length-1)cut=chars.length; // bounded tracking on final line
   if(cut<=start)shortage();
   const line=chars.slice(start,cut).join('').trim();
   if(!line||stopBefore.test(line)||stopAfter.test(line))shortage();
   result.push(line);start=cut;
   while(chars[start]===' ')start++;
   if(start===chars.length)break;
  }
  if(start!==chars.length||(!allowShort&&result.length!==rows.length))shortage();
  while(result.length<rows.length)result.push('');
  return result;
 }
 function plan(data,match,text,model,join,confirm){
  if(!model||model.truncated||!text.trim()||text.trim()!==text||/[\u0000-\u001f\u007f-\u009f]| {2}/u.test(text))return;
  const items=model.rawItems;
  const first=items.findIndex(i=>i.run?.start===match.start);
  if(first<0)return;
  const group=model.items.find(i=>i.members.includes(first));
  if(!group||group.splitRow||group.rects.length<2||group.rects.length>12||group.members.length>256)return;
  // Each row must map in order to one contiguous range of original operators.
  const rows=[],members=group.members.map(k=>items[k]);
  let prefix='',suffix='',lastOrder;
  for(const rect of group.rects){
   const line=members.filter(it=>Math.abs(it.y-rect.y)<it.height*.3);
   if(!line.length||line.some(it=>!it.run))return;
   const parts=line.flatMap(it=>it.run.parts||[it.run]);
   const original=join(parts,line.map(it=>it.text).join(''));
   if(!original||original.base!==match.base||original.fontKey!==match.fontKey||
      Math.abs(original.fontSize-match.fontSize)>.001||original.kind!==match.kind||
      original.text.trim()!==original.text||original.text.includes('  '))return;
   if(lastOrder!==undefined&&parts[0].order!==lastOrder+1)return;
   lastOrder=parts.at(-1).order;
   if(!rows.length){
    const from=parts.findIndex(p=>p.start===match.start);
    if(from<0)continue;
    const offset=original.offsets?.[from]??0;
    if(!original.text.startsWith(match.text,offset))return;
    prefix=original.text.slice(0,offset);suffix=original.text.slice(offset+match.text.length);
   }
   const row=confirm(data,original);
   if(row.kind==='cid'&&(row.size!==match.size||row.scale!==match.scale))return;
   rows.push(row);
  }
  if(rows.length<2)return;
  const base=rows[0],size=base.fontSize,right=base.x+base.width,leading=base.y-rows[1].y;
  if(base.width<size*5||leading<size*1.12||leading>size*1.8)return;
  if(!VulpeditTextFit.canJoin(data,rows.flatMap(r=>r.parts||[r])))return;
  const body=rows[1].x;
  if(base.x<body-.1*size||base.x-body>size*2.1)return;
  for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i];
   if(Math.abs(b.x-body)>.12*size||Math.abs(a.y-b.y-leading)>.12*size||
      Math.abs(a.x+a.width-right)>size*.65||b.x+b.width>right+.1||
      endSentence.test(a.text)||/^(?:[•●▪■◆]|\d+[.)、]|[（(][一二三四五六七八九十]+[)）])/.test(b.text))return;
  }
  // Only use spare space to the right of a shorter last line. Output validation
  // checks that the newly occupied area is blank, including rules and graphics.
  const last=rows.at(-1);
  if(right-last.x-last.width<size*.8)return;
  if(rows.reduce((sum,r)=>sum+(r.parts?.length||1),0)>256)return;
  const source=rows.map(r=>r.text);
  if(source.some(t=>/[\t\r\n]| {2}/u.test(t)))return;
  source[0]=prefix+text+suffix;
  const paragraph=source.reduce((s,t)=>s+(word.test(s.at(-1))&&word.test(t[0])?' ':'')+t);
  if(paragraph.length>2000||source.some(t=>/ {2}/.test(t)))return;
  return arrange(data,rows,paragraph,prefix.length);
 }
 // Cell lines are allowed to use only the interior of their own box.
 // Try the smallest affected range before redistributing text within it.
 function cellRows(rows){
  const first=rows[0],cell=first.cell;
  if(!cell||cell.inferred||rows.some(r=>r.cell?.key!==cell.key||r.styled))return false;
  return rows.every(r=>r.x>=cell.left+2&&r.x+r.width<=cell.right-2&&
   r.y+r.fontSize<=cell.top&&r.y-r.fontSize*.28>=cell.bottom);
 }
 function capacity(row){
  const cell=row.cell,s=row.fontSize;
  const pad=Math.max(3,Math.min(row.x-cell.left,s*.35));
  if(row.clip===false||row.clip&&(row.clip.top<row.y+s||row.clip.bottom>row.y-.28*s))return row.width;
  return Math.max(row.width,Math.min(cell.right-pad,(row.clip?.right??Infinity)-1)-row.x);
 }
 // When replacing several lines at once, seek breaks close to their
 // original proportions before falling back to filling available space.
 const terms=new Intl.Segmenter('zh-Hant',{granularity:'word'});
 function balanceCell(data,rows,slots,text){
  const chars=Array.from(text),letters=VulpeditTextFit.glyphs(data,slots[0],text);
  const fallback=()=>split(data,slots,text,true);
  if(chars.length<rows.length||chars.length!==letters.length)return fallback();
  const boundaries=new Set(Array.from(terms.segment(text),v=>v.index));
  const width=[0],offset=[0],size=slots[0].fontSize;
  for(let i=0;i<chars.length;i++){
   width.push(width[i]+letters[i].width*size);
   offset.push(offset[i]+chars[i].length);
  }
  const result=[];
  let start=0,weight=rows.reduce((n,r)=>n+r.width,0);
  let room=slots.reduce((n,r)=>n+r.width,0);
  for(let i=0;i<rows.length-1;i++){
   room-=slots[i].width;
   const target=(width.at(-1)-width[start])*rows[i].width/weight;
   weight-=rows[i].width;
   const oldStart=Array.from(rows[i+1].text).slice(0,2).join('');
   let cut=-1,best=Infinity;
   for(let j=start+1;j<=chars.length-(rows.length-i-1);j++){
    const w=width[j]-width[start];
    if(w>slots[i].width+.01)break;
    const next=chars[j]===' '?j+1:j;
    if(chars.length-next<rows.length-i-1||width.at(-1)-width[next]>room+.01)continue;
    const a=chars[j-1],b=chars[next];
    if(a===' '||stopAfter.test(a)||stopBefore.test(b))continue;
    // A space between Latin words is restored at the same logical boundary.
    if((word.test(a)&&word.test(b))!==(next>j))continue;
    const keepStart=text.startsWith(oldStart,offset[next])&&oldStart.length>1;
    const score=Math.abs(w-target)+(boundaries.has(offset[j])?0:size*1.6)-(keepStart?size*.75:0);
    if(score<=best){best=score;cut=j;}
   }
   if(cut<0)return fallback();
   result.push(text.slice(offset[start],offset[cut]));
   start=chars[cut]===' '?cut+1:cut;
  }
  if(width.at(-1)-width[start]>slots.at(-1).width+.01)return fallback();
  result.push(text.slice(offset[start]));
  return result;
 }
 function cellValues(data,rows,slots,text){
  const value=rows.map(r=>r.text),starts=[];
  let source='';
  for(const row of rows){
   if(word.test(source.at(-1))&&word.test(row.text[0]))source+=' ';
   starts.push(source.length);source+=row.text;
  }
  let a=0,b=rows.length-1;
  while(a<b&&text.startsWith(source.slice(0,starts[a+1])))a++;
  while(b>a&&text.endsWith(source.slice(starts[b-1]+value[b-1].length)))b--;
  const end=text.length-(source.length-starts[b]-value[b].length);
  if(end<=starts[a])return balanceCell(data,rows,slots,text);
  const part=text.slice(starts[a],end);
  if(part.trim()!==part)return balanceCell(data,rows,slots,text);
  const natural=(i,v)=>VulpeditTextFit.glyphs(data,slots[i],v).reduce((w,g)=>w+g.width*slots[i].fontSize,0);
  if(a===b&&natural(a,part)<=slots[a].width+.01)value[a]=part;
  else if(text.length===source.length&&rows.every((r,i)=>i===0||text.slice(starts[i-1]+rows[i-1].text.length,starts[i])===source.slice(starts[i-1]+rows[i-1].text.length,starts[i]))){
   const kept=rows.map((r,i)=>text.slice(starts[i],starts[i]+r.text.length));
   if(kept.every((v,i)=>v.trim()===v&&natural(i,v)<=slots[i].width+.01&&
     !/[\ud800-\udbff]$/.test(v)&&!(i&&word.test(kept[i-1].at(-1))&&word.test(v[0])&&starts[i]===starts[i-1]+kept[i-1].length)))return kept;
   return balanceCell(data,rows,slots,text);
  }else return balanceCell(data,rows,slots,text);
  return value;
 }
 function arrange(data,rows,paragraph,skip,across=false){
  const base=rows[0],right=base.x+base.width,size=base.fontSize;
  const parts=rows.flatMap(r=>r.parts||[r]);
  const cell=cellRows(rows);
  if(parts.some(p=>p.sequences||(p.cell&&!cell)||Math.abs(p.fontSize-size)>.001))return;
  const primary=VulpeditTextFit.primary(parts);
  if(!primary)return;
  VulpeditTextFit.reuse(data,parts);
  const slots=rows.map(r=>({...r,base:primary.base,fontKey:primary.fontKey,
   width:cell?capacity(r):Math.max(r.width,right-r.x),parts:r.parts||[r]}));
  const values=cell?cellValues(data,rows,slots,paragraph):split(data,slots,paragraph,across);
  if(cell){
   // A cell boundary is a ceiling, not a target width. Avoid stretching.
   slots.forEach((slot,i)=>{
    const natural=VulpeditTextFit.glyphs(data,slot,values[i]).reduce((w,g)=>w+g.width*size,0);
    slot.width=Math.min(slot.width,Math.max(rows[i].width,natural));
   });
  }
  const patches=[],lines=[];
  let missing=0,matched=0,scale=1,spacing=0,offset=0;
  for(const [i,row] of slots.entries()){
   if(!values[i]){
    patches.push(...VulpeditTextFit.empty(row));
    lines.push({run:rows[i],text:'',width:0,stops:[]});
    continue;
   }
   let fit;
   try{fit=VulpeditTextFit.plan(data,row,values[i],[],true);}
   catch(e){if(e.fitOverflow)shortage();throw e;}
   if(!fit)return;
   // Do not round-trip identical rows through fresh TJ spacing.
   if(values[i]===rows[i].text){
    fit.layout={scale:1,spacing:0,width:rows[i].width};
   }else patches.push(...fit.patches);
   missing+=fit.layout.missing||0;matched+=fit.layout.matched||0;
   scale=Math.min(scale,fit.layout.scale);spacing=Math.min(spacing,fit.layout.spacing);
   // Track UTF-16 caret boundaries using exactly the advances written to PDF.
   while(paragraph[offset]===' ')offset++;
   const letters=VulpeditTextFit.glyphs(data,row,values[i]);
   let x=0;
   const stops=[{at:offset-skip,x}];
   for(const [j,ch] of Array.from(values[i]).entries()){
    x+=letters[j].width*size*fit.layout.scale+(j+1<letters.length?fit.layout.spacing:0);
    offset+=ch.length;
    stops.push({at:offset-skip,x});
   }
   lines.push({run:rows[i],text:values[i],width:fit.layout.width,stops});
  }
  if(!patches.length)return;
  return {target:base,expanded:values[0],fit:{patches,lines,
    layout:{width:lines[0].width,spacing,scale,missing,matched,cellRows:cell,rows:rows.length,used:values.filter(Boolean).length}}};
 }
 // A dragged selection may cover only parts of the first and last rows.
 // Rebuild all affected physical rows and keep a logical UTF-16 offset for
 // every PDF.js item, including a word boundary inferred across a line break.
 function combine(data,rows){
  if(rows.length<2||rows.length>12)return null;
  const parts=rows.flatMap(r=>r.parts||[r]);
  const primary=VulpeditTextFit.primary(parts);
  const cell=cellRows(rows);
  if(parts.some(p=>p.sequences||(p.cell&&!cell)||Math.abs(p.fontSize-rows[0].fontSize)>.001)||!primary||parts.length>256||!VulpeditTextFit.canJoin(data,parts))return null;
  const first=rows[0],size=first.fontSize,right=first.x+first.width;
  const body=rows[1].x,leading=first.y-rows[1].y;
  if((!cell&&first.width<size*4)||leading<size*1.12||leading>size*(cell?2.1:1.8)||
     first.x<body-.1*size||first.x-body>2.1*size)return null;
  let text='';
  const starts=[];
  for(const [i,row] of rows.entries()){
   if(Math.abs(row.fontSize-size)>.001||row.text.trim()!==row.text||/ {2}|[\r\n\t]/.test(row.text))return null;
   if(i){
    const prev=rows[i-1];
    if(prev.end>row.start||Math.abs(prev.y-row.y-leading)>.12*size||
       Math.abs(row.x-body)>.12*size||!cell&&(Math.abs(prev.x+prev.width-right)>.65*size||
       row.x+row.width>right+.12*size)||/^(?:[•●▪■◆]|\d+[.)、]|[（(][一二三四五六七八九十]+[)）])/.test(row.text))return null;
    if(word.test(prev.text.at(-1))&&word.test(row.text[0]))text+=' ';
   }
   starts.push(text.length);text+=row.text;
  }
  if(text.length>2000)return null;
  return {...first,parts:undefined,offsets:undefined,base:primary.base,fontKey:primary.fontKey,
   rows,starts,text,end:rows.at(-1).end};
 }
 function select(model,join,first,last,start,end){
  if(!model.metrics||model.truncated)return null;
  const group=model.items.find(g=>g.members.includes(first)&&g.members.includes(last));
  if(!group||group.splitRow||group.rects.length<2||group.rects.length>12||group.members.length>256)return null;
  const items=model.rawItems,rows=[],offsets=new Map();
  let begin=-1,finish=-1;
  for(const rect of group.rects){
   const keys=group.members.filter(k=>Math.abs(items[k].y-rect.y)<items[k].height*.3);
   if(begin<0&&!keys.includes(first))continue;
   if(!keys.length||keys.some((k,i)=>!items[k].run||(i&&k!==keys[i-1]+1)))return null;
   if(begin<0)begin=keys[0];
   else if(keys[0]!==finish+1)return null;
   finish=keys.at(-1);
   let text='';
   for(const k of keys){offsets.set(k,{row:rows.length,at:text.length});text+=items[k].text;}
   const parts=keys.flatMap(k=>items[k].run.parts||[items[k].run]);
   const row=join(parts,text);
   if(!row)return null;
   rows.push(row);
   if(keys.includes(last))break;
  }
  const run=combine(model.metrics,rows);
  if(!run||!offsets.has(first)||!offsets.has(last))return null;
  const pos=k=>run.starts[offsets.get(k).row]+offsets.get(k).at;
  const a=pos(first)+start,b=pos(last)+end;
  if(a>=b)return null;
  return {first:begin,last:finish,start:a,end:b,run,text:run.text.slice(a,b)};
 }
 function replace(data,match,text){
  if(!text.trim()||text.trim()!==text||/[\u0000-\u001f\u007f-\u009f]| {2}/u.test(text))
   throw Error(lang('請輸入連續文字，避免首尾或連續空格。','Enter text without repeated, leading or trailing spaces.'));
  return arrange(data,match.rows,text,0,true);
 }
 return {plan,combine,select,replace};
})();
