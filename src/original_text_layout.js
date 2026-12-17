// Local, bounded text fitting. PDF TJ offsets use thousandths of the font size.
// The final number restores the text cursor independently of the visible width.
(() => {
 const MIN_SCALE=.90;
 const decimal=n=>n.toFixed(8).replace(/\.?0+$/,'');
 const number=n=>Math.abs(n)<1e-7?'0':decimal(n);
 const ascii=s=>new TextEncoder().encode(s);
 const lang=(zh,en)=>I18N.language==='en'?en:zh;
 const overflow=()=>{throw Object.assign(Error(lang('新文字超出原寬度。自動調整後仍放不下，請縮短文字或擴大同一行的反白範圍。','Text exceeds the available width after fitting. Shorten it or select more of the same line.')),{fitOverflow:true});};

 // Reopen only the narrowly defined TJ layout written below. Keep other
 // operators intact for the original parsers, including unsupported arrays.
 function fold(tokens){
  const out=[];
  for(let i=0;i<tokens.length;i++){
   const t=tokens[i],op=tokens[i+1];
   if(t.kind!=='array'||op?.value!=='TJ'||!t.value.length||t.value.length>4000||t.value.length%2){
    out.push(t);continue;
   }
   const seq=t.value;
   if(seq.some((v,k)=>k%2?v.kind!=='number'||Math.abs(v.value)>2000000:v.kind!=='string')){out.push(t);continue;}
   if(seq.length>2&&seq.some((v,k)=>k%2&&k<seq.length-1&&
      (Math.abs(v.value)>35.001||v.value!==seq[1].value))){out.push(t);continue;}
   const scale=out.at(-2),wrapped=out.at(-1)?.value==='Tz'&&scale?.kind==='number'&&
    scale.value>=MIN_SCALE*100&&scale.value<=100&&tokens[i+2]?.value===100&&tokens[i+3]?.value==='Tz';
   const factor=wrapped?scale.value/100:1;
   let inner=0;
   const value=[];
   for(let k=0;k<seq.length;k+=2){
    for(const b of seq[k].value)value.push(b);
    if(k+2<seq.length)inner+=seq[k+1].value;
   }
   if(wrapped)out.length-=2;
   const fit={factor,inner,tail:seq.at(-1).value};
   out.push({kind:'string',value,start:wrapped?scale.start:t.start,end:t.end,fit},
    {...op,value:'Tj',end:wrapped?tokens[i+3].end:op.end});
   i+=wrapped?3:1;
  }
  return out;
 }
 function extent(natural,size,fit){
  if(!fit)return {width:natural,cursor:natural};
  const width=(natural-fit.inner*size/1000)*fit.factor;
  return {width,cursor:width-fit.tail*size*fit.factor/1000};
 }
 // A supplement is never trusted as executable content or used to read
 // arbitrary glyphs. Only reuse unique codes already seen on this page.
 const assist=r=>r?.kind==='cid'&&/^VuTC\d+$/.test(r.fontKey)&&/^[A-P]{6}\+VuTCAssist-Regular$/.test(r.base);
 const same=(a,b)=>a.base===b.base&&a.kind===b.kind&&a.fontKey===b.fontKey;
 function primary(parts){
  const main=parts.find(r=>!assist(r))||parts[0];
  return main&&parts.every(p=>same(main,p)||main.kind==='cid'&&assist(p)&&p.size===main.size&&p.scale===main.scale)?main:null;
 }
 function reuse(data,parts){
  data.reused=new Map();
  for(const key of new Set(parts.filter(assist).map(p=>p.fontKey))){
   const f=data.fonts.get(key);
   for(const [ch,c] of f.reverse){
    if(!data.reused.has(ch)&&f.width(c)===1000&&/^[\u3400-\u9fff\u3001-\u301f\uff01-\uff60]$/u.test(ch))
     data.reused.set(ch,{key,hex:c.toString(16).padStart(4,'0'),width:1});
   }
  }
 }
 // Search only the current page. Never synthesize a CID, choose a
 // similarly named family, or replace a bold face with its regular face.
 function sibling(data,font,ch){
  if(!font.face||data.fonts.size>96||!/^[A-Za-z0-9\u3400-\u9fff\u3001-\u301f\uff01-\uff60]$/u.test(ch))return;
  const cache=font.matches??=new Map();
  if(cache.has(ch))return cache.get(ch);
  let result;
  for(const [key,other] of data.fonts){
   if(other===font||other.face!==font.face)continue;
   const code=other.reverse.get(ch);
   if(code===undefined)continue;
   const width=other.width(code)/1000;
   if(result||!code||!(width>0&&width<=2)){result=null;break;}
   result={key,width,hex:code.toString(16).padStart(4,'0'),matched:true};
  }
  if(cache.size<4096)cache.set(ch,result);
  return result;
 }
 function glyphs(data,run,text){
  if(run.kind==='cid'){
   const font=data.fonts.get(run.fontKey);
   // Only reuse multi-character codes already present in this exact run.
   // A sequence occupies one glyph slot, irrespective of its UTF-16 length.
   const seq=run.sequences?.filter(s=>font.reverse.has(s));
   // For a ligature edit allow other unambiguous ligatures already used
   // by this page's same font if their separate letters are unavailable.
   if(seq){
    for(const s of ['ffi','ffl','ff','fi','fl']){
     if(!seq.includes(s)&&font.reverse.has(s)&&Array.from(s).some(c=>!font.reverse.has(c)))seq.push(s);
    }
    seq.sort((a,b)=>b.length-a.length);
   }
   const tokens=[];
   for(let i=0;i<text.length;){
    const ch=seq?.find(s=>text.startsWith(s,i))||String.fromCodePoint(text.codePointAt(i));
    tokens.push(ch);i+=ch.length;
   }
   return tokens.map(ch=>{
    const code=font.reverse.get(ch),alias=font.aliases?.get(ch);
    if(code===undefined&&alias!=null)return {hex:alias.toString(16).padStart(4,'0'),width:font.width(alias)/1000,actual:ch};
    if(code===undefined){
     const match=sibling(data,font,ch);
     if(match)return match;
    }
    if(code===undefined&&data.reused?.has(ch))return data.reused.get(ch);
    if(code===undefined&&data.extra&&/^[\u3400-\u9fff\u3001-\u301f\uff01-\uff60]$/u.test(ch)){
     return {ch,width:1};
    }
    if(code===undefined)throw Error(lang('替換含本頁原字型未使用或無法唯一對應的字元，請改用已存在的字元。','Use only characters uniquely mapped and used by the original font on this page.'));
    return {hex:code.toString(16).padStart(4,'0'),width:font.width(code)/1000,actual:ch.length>1&&/^[A-Za-z0-9\u3400-\u9fff]+$/.test(ch)?ch:undefined};
   });
  }
  const embed=PDFLib.StandardFontEmbedder.for(run.base);
  return Array.from(text,ch=>({hex:ch.charCodeAt(0).toString(16).padStart(2,'0'),width:embed.widthOfTextAtSize(ch,1)}));
 }
 function canJoin(data,parts){
  // Do not move glyphs across color, clipping, marked accessibility content,
  // unrelated drawing instructions or changes of graphics state.
  for(let i=1;i<parts.length;i++){
   const gap=data.bytes.subarray(parts[i-1].end,parts[i].start);
   if(gap.length>2048)return false;
   let tokens;
   try{tokens=VulpeditCIDText.lex(gap);}catch{return false;}
   if(tokens.some((t,k)=>t.value==='BMC'&&tokens[k-1]?.value!=='Span'))return false;
   // Repeated q BT ... ET Q blocks from independent drawText calls.
   // Accept only an exact block transition with an identical explicit fill.
   const a=parts[i-1],b=parts[i];
   if(a.kind==='cid'&&b.kind==='cid'){
    // A previous mixed edit may leave a cursor-only TJ before the next
    // baseline. Never skip an array containing glyphs or any graphics state.
    const clean=[];
    for(let j=0;j<tokens.length;j++){
     const t=tokens[j];
     if(t.kind==='array'&&tokens[j+1]?.value==='TJ'&&
        (t.value.length===1||t.value.length===2&&t.value[0].kind==='string'&&!t.value[0].value.length)&&
        t.value.at(-1).kind==='number'&&Math.abs(t.value.at(-1).value)<=2000000){j++;continue;}
     clean.push(t);
    }
    tokens=clean;
   }
   if(!a.kind&&a.fill&&a.fill===b.fill){
    const ops=tokens.filter(t=>t.kind==='word').map(t=>t.value).join(' ');
    const color=a.fill.split(' ')[0];
    if(new RegExp('^(T\\* )?ET Q q BT '+color+' Tf (TL )?Tm$').test(ops)&&
       tokens.every(t=>['word','number','name'].includes(t.kind)))continue;
   }
   if(tokens.some(t=>t.kind==='word'?!['Tm','Td','TD','Tf','BT','ET','BMC','EMC'].includes(t.value):
    !['name','number'].includes(t.kind)))return false;
  }
  return true;
 }
 function encode(glyphs,part,factor,gap){
  const cursor=part.kind==='cid'?part.advance/part.size:(part.cursorWidth??part.width)/part.fontSize;
  let slots='',sum=0;
  for(let i=0;i<glyphs.length;i++){
   const glyph=glyphs[i];
   sum+=glyph.width;
   slots+='<'+glyph.hex+'> ';
   if(i+1<glyphs.length){slots+=number(-gap*1000)+' ';sum+=gap;}
  }
  const trailing=(sum-cursor/factor)*1000;
  if(!Number.isFinite(trailing)||Math.abs(trailing)>2000000)overflow();
  const array='['+(slots||'<> ')+number(trailing)+'] TJ';
  return ascii(' '+(factor===1?array:number(factor*100)+' Tz '+array+' 100 Tz')+' ');
 }
 // Keep the original font for every available character. Restore the text
 // cursor separately so even a short first Tj can host a mixed-font line.
 function mixed(data,letters,part,factor,gap,primaryKey){
  const {name,map}=data.extra||{},orig=PDFLib.PDFName.of(part.fontKey).toString();
  const keyOf=g=>g.ch?'/'+name:PDFLib.PDFName.of(g.key||primaryKey).toString();
  const size=number(part.size);
  if(+size<=0||Math.abs(+size-part.size)>1e-8||part.size>100000)overflow();
  let key=orig,stream='',width=0;
  for(let i=0;i<letters.length;){
   const fallback=!!letters[i].ch,next=keyOf(letters[i]);
   if(key!==next){stream+=next+' '+size+' Tf ';key=next;}
   const group=[];
   let span=0;
   while(i<letters.length&&keyOf(letters[i])===next){
    if(group.length&&(letters[i].actual||group[0].actual))break;
    const g=letters[i++];
    if(fallback&&!map.has(g.ch))map.set(g.ch,map.size+1);
    group.push(fallback?{...g,hex:map.get(g.ch).toString(16).padStart(4,'0')}:g);
    span+=g.width+(i<letters.length?gap:0);
   }
   width+=span;
   // Each independently encoded segment stays readable on subsequent edits.
   const reading=group[0].actual;
   if(reading)stream+='/Span <</ActualText <FEFF'+Array.from(reading,c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('')+'>>> BDC ';
   stream+=new TextDecoder().decode(encode(group,{kind:'cid',size:1,advance:span*factor},factor,gap));
   if(reading)stream+=' EMC ';
  }
  if(key!==orig)stream+=orig+' '+size+' Tf ';
  const adjust=(width*factor-part.advance/part.size)*1000;
  if(!Number.isFinite(adjust)||Math.abs(adjust)>2000000)overflow();
  return ascii(' '+stream+'['+number(adjust)+'] TJ ');
 }
 function plan(data,run,text,edits,force=false){
  const parts=run.parts||[run];
  if(!text.trim()||/[\u0000-\u001f\u007f-\u009f]/u.test(text))return null;
  if(parts.length>1&&!canJoin(data,parts))return null;
  if(parts.some(p=>p.kind==='cid'&&(Math.abs(p.scale-run.scale)>.00001||p.size!==run.size)))return null;
  // Equal-width substitutions keep every original anchor. A change in
  // character count can require reflow even if the total width is unchanged.
  const changed=force||run.mixed||run.sequences||edits.some(({value,part})=>{
   const gs=glyphs(data,part,value);
   if(gs.some(g=>g.ch||g.key))return true;
   if(gs.some(g=>g.actual)){
    // A same-width single glyph can keep the exact anchors of its neighbors.
    if(gs.length!==1||part.fitted||part.text.length!==1||Math.abs(gs[0].width*part.fontSize-part.width)>.001)return true;
    return false;
   }
   const width=gs.reduce((s,g)=>s+g.width,0)*part.fontSize;
   return Math.abs(width-part.width)>.001||value.length!==part.text.length||part.fitted&&part.kind!=='cid';
  });
  if(!changed){
   const patches=edits.map(edit=>{
    const {part,value}=edit;
    if(part.kind!=='cid'||part.text.length!==1||part.fitted)return edit;
    const letters=glyphs(data,part,value);
    if(letters.length!==1||!letters[0].actual)return edit;
    return {...edit,encoded:mixed(data,letters,part,1,0,part.fontKey)};
   });
   if(patches.some(p=>p.encoded))return {patches,layout:{scale:1,spacing:0,width:run.width}};
   return null;
  }
  const letters=glyphs(data,run,text);
  const n=letters.length-1,budget=run.width/run.fontSize,natural=letters.reduce((s,g)=>s+g.width,0);
  if(!(natural>0&&budget>0)||letters.some(g=>!(g.width>0)))return null;
  const shortest=Math.min(...letters.map(g=>g.width));
  // Prefer the original font size. Bound tracking by the narrowest glyph.
  const tighten=Math.min(run.kind==='cid' ? .032 : .035,shortest*.09);
  let factor=1,gap=0;
  if(natural>budget+.00001){
   gap=n?Math.max(-tighten,(budget-natural)/n):0;
   factor=Math.min(1,budget/(natural+gap*n));
   if(factor<MIN_SCALE-1e-7)overflow();
   factor=Math.max(MIN_SCALE,factor);
  }else if(n>0){
   const spare=(budget-natural)/n;
   // Leave a short phrase naturally left-aligned instead of stretching it.
   if(spare<=.025)gap=spare;
  }
  if(letters.some(g=>g.ch||g.key||g.actual)||run.fontKey!==parts[0].fontKey){
   const patches=parts.map((part,i)=>({part,encoded:i?encode([],part,1,0):mixed(data,letters,part,factor,gap,run.fontKey)}));
   return {patches,layout:{scale:factor,spacing:gap*factor*run.fontSize,width:(natural+gap*n)*factor*run.fontSize,matched:letters.filter(g=>g.matched).length,missing:letters.filter(g=>g.ch).length}};
  }
  if(!force&&!run.sequences&&parts.length===1&&!run.fitted&&!run.fixedAdvance&&factor===1&&Math.abs(gap)<1e-7)return null;
  const patches=parts.map((part,i)=>({part,encoded:encode(i?[]:letters,part,i?1:factor,i?0:gap)}));
  return {patches,layout:{scale:factor,spacing:gap*factor*run.fontSize,width:(natural+gap*n)*factor*run.fontSize}};
 }
 function description(layout){
  const ratio=(100*layout.scale).toFixed(1).replace(/\.0$/,''),pt=layout.spacing.toFixed(2);
  const detail=[];
  if(layout.matched)detail.push(lang('沿用同頁同款字型 '+layout.matched+' 字','Same-face glyphs on page: '+layout.matched));
  if(layout.missing)detail.push(lang('內建繁中補字 '+layout.missing+' 字','Fallback glyphs: '+layout.missing));
  if(layout.used<layout.rows)detail.push(lang('由 '+layout.rows+' 行縮為 '+layout.used+' 行，後段不移動','Reduced from '+layout.rows+' to '+layout.used+' lines. Following text stays put.'));
  else if(layout.rows)detail.push(lang('沿用原有 '+layout.rows+' 行','Using '+layout.rows+' existing lines'));
  if(layout.neighbors)detail.push(lang('同一行另調整 '+layout.neighbors+' 字的位置','Repositioned '+layout.neighbors+' adjacent characters on this line'));
  if(Math.abs(layout.spacing)>=.005)detail.push(lang('字距 '+pt+' pt','Tracking '+pt+' pt'));
  if(layout.scale<.99999)detail.push(lang('字寬 '+ratio+'%','Width '+ratio+'%'));
  return (layout.cellRows?lang('儲存格內換行','Wrap within cell'):layout.inferred?lang('依相鄰欄位對齊保留間距','Preserve inferred column spacing'):layout.cellWidth?lang('沿用儲存格內空白','Fit within cell'):layout.styles?lang('分別保留各段字型、字級與位置','Original fonts and positions preserved'):layout.rows?lang('段落自動換行','Paragraph reflow'):lang('已在原寬度內重排','Fitted within the original width'))+(detail.length?' · '+detail.join(' · '):'');
 }
 function empty(row){
  return (row.parts||[row]).map(part=>({part,encoded:encode([],part,1,0)}));
 }
 window.VulpeditTextFit={assist,primary,reuse,empty,canJoin,glyphs,fold,extent,plan,description};
})();
