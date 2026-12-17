/* Project-owned bounded Identity-H text replacement. PDF 32000-1 §§9.4,9.7,9.10.
 * Reuses existing codes/fonts only. No OCR, font substitution, or page rasterization.
 * Unknown syntax/state, ambiguous mappings, complex ActualText and vertical text fail closed.
 */
(() => {
 const MAX=2000000, LIMIT=100000;
 const bad=()=>{throw Error('Unsupported CID text structure');};
 const ascii=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return s;};
 function lex(bytes){
  if(bytes.length>MAX)bad();const s=ascii(bytes);let i=0,count=0;
  const space=c=>c!==undefined&&/[\x00\t\n\f\r ]/.test(c),delim=c=>c===undefined||space(c)||'()<>[]{}/%'.includes(c);
  function skip(){while(i<s.length){if(space(s[i]))i++;else if(s[i]==='%'){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;}else break;}}
  function token(depth=0){if(++count>LIMIT||depth>16)bad();skip();if(i>=s.length)return null;const start=i,c=s[i++];let kind,value;
   if(c==='('){kind='string';let nest=1,arr=[];while(i<s.length&&nest){let x=s[i++];if(x==='\\'){if(i>=s.length)bad();x=s[i++];if(x==='\r'){if(s[i]==='\n')i++;continue;}if(x==='\n')continue;if(/[0-7]/.test(x)){let v=x;for(let k=0;k<2&&/[0-7]/.test(s[i]||'x');k++)v+=s[i++];arr.push(parseInt(v,8)&255);}else arr.push(({n:10,r:13,t:9,b:8,f:12})[x]??x.charCodeAt(0));}else if(x==='('){nest++;arr.push(40);}else if(x===')'){if(--nest)arr.push(41);}else{if(x==='\r'){if(s[i]==='\n')i++;arr.push(10);}else arr.push(x.charCodeAt(0));}}if(nest)bad();value=arr;
   }else if(c==='<'&&s[i]!=='<'){kind='string';let hex='';while(i<s.length&&s[i]!=='>'){const x=s[i++];if(space(x))continue;if(!/[a-fA-F0-9]/.test(x))bad();hex+=x;}if(s[i++]!=='>')bad();if(hex.length%2)hex+='0';value=Array.from({length:hex.length/2},(_,n)=>parseInt(hex.slice(n*2,n*2+2),16));
   }else if(c==='['||(c==='<'&&s[i]==='<')){kind=c==='['?'array':'dict';if(kind==='dict')i++;value=[];while(true){skip();if(i>=s.length)bad();if(kind==='array'&&s[i]===']'){i++;break;}if(kind==='dict'&&s.slice(i,i+2)==='>>'){i+=2;break;}value.push(token(depth+1));}if(kind==='dict'&&(value.length%2||value.some((v,n)=>n%2===0&&v.kind!=='name')))bad();
   }else if(c==='/'){kind='name';const a=i;while(!delim(s[i]))i++;value=s.slice(a,i);if(/#(?![\da-fA-F]{2})/.test(value))bad();value=value.replace(/#([\da-fA-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16)));
   }else{if(delim(c))bad();while(!delim(s[i]))i++;const raw=s.slice(start,i);if(/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)){kind='number';value=Number(raw);if(!Number.isFinite(value))bad();}else{kind='word';value=raw;}}
   return {kind,value,start,end:i};
  }
  const out=[];while(true){const t=token();if(!t)break;out.push(t);}return out;
 }
 function cmap(bytes){
  const ts=lex(bytes),map=new Map();if(ts.some(t=>t.kind==='word'&&['usecmap','begincidchar','begincidrange','beginnotdefchar','beginnotdefrange'].includes(t.value)))bad();
  const code=t=>{if(t?.kind!=='string'||t.value.length!==2)bad();return t.value[0]*256+t.value[1];};
  const unicode=t=>{if(t?.kind!=='string'||!t.value.length||t.value.length%2||t.value.length>64)bad();
   const a=t.value,u=a[0]*256+a[1];let text;
   // A ToUnicode entry can represent one ligature or a short sequence.
   // Keep unknown mappings out of the reverse index, not the rest of the font.
   if(a.length>4||a.length===4&&(u<0xd800||u>0xdbff)){
    const chars=String.fromCharCode(...Array.from({length:a.length/2},(_,i)=>a[2*i]*256+a[2*i+1]));
    return /^[A-Za-z0-9\u3400-\u9fff]{2,8}$/u.test(chars)?chars:null;
   }
   if(a.length===2){if(u>=0xd800&&u<=0xdfff)bad();text=String.fromCharCode(u);}else{const v=a[2]*256+a[3];if(u<0xd800||u>0xdbff||v<0xdc00||v>0xdfff)bad();text=String.fromCharCode(u,v);}if(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(text))return null;return /^[\ufb00-\ufb06]$/u.test(text)?text.normalize('NFKC'):text;};
  let spaces=0,blocks=0;
  const add=(c,t)=>{if(c<0||c>65535||map.has(c)||map.size>=65536)bad();map.set(c,t);};
  for(let i=0;i<ts.length;i++){const t=ts[i];if(t.kind!=='word')continue;const kind=t.value;if(!['begincodespacerange','beginbfchar','beginbfrange'].includes(kind))continue;const n=ts[i-1];if(n?.kind!=='number'||!Number.isInteger(n.value)||n.value<1||n.value>65536)bad();let j=i+1;
   for(let k=0;k<n.value;k++){
    if(kind==='begincodespacerange'){if(code(ts[j++])!==0||code(ts[j++])!==65535||++spaces!==1)bad();}
    else if(kind==='beginbfchar')add(code(ts[j++]),unicode(ts[j++]));
    else{const lo=code(ts[j++]),hi=code(ts[j++]),dst=ts[j++];if(hi<lo||hi-lo>65535)bad();if(dst?.kind==='array'){if(dst.value.length!==hi-lo+1)bad();for(let c=lo;c<=hi;c++)add(c,unicode(dst.value[c-lo]));}else{if(dst?.kind!=='string'||dst.value.length!==2)bad();const start=dst.value[0]*256+dst.value[1];if(start+hi-lo>65535)bad();for(let c=lo;c<=hi;c++){const u=start+c-lo;add(c,unicode({kind:'string',value:[u>>8,u&255]}));}}}
   }
   if(ts[j]?.value!==kind.replace('begin','end'))bad();if(kind!=='begincodespacerange')blocks++;i=j;
  }if(spaces!==1||!blocks)bad();return map;
 }
 function font(doc,f){
  const L=PDFLib,N=L.PDFName.of,lookup=o=>doc.context.lookup(o),num=o=>{o=lookup(o);if(!(o instanceof L.PDFNumber)||!Number.isFinite(o.asNumber()))bad();return o.asNumber();};
  if(!(f instanceof L.PDFDict)||f.get(N('Subtype'))?.toString()!=='/Type0'||f.get(N('Encoding'))?.toString()!=='/Identity-H')bad();
  const ds=f.lookup(N('DescendantFonts'));if(!(ds instanceof L.PDFArray)||ds.size()!==1)bad();const d=ds.lookup(0);if(d.get(N('Subtype'))?.toString()!=='/CIDFontType2')bad();
  const fd=d.lookup(N('FontDescriptor'));if(!(fd instanceof L.PDFDict)||!fd.has(N('FontFile2')))bad();
  const stream=f.lookup(N('ToUnicode'));if(!(stream instanceof L.PDFRawStream)||stream.dict.has(N('UseCMap')))bad();const map=cmap(L.decodePDFRawStream(stream).decode());
  const width=new Map(),dw=d.has(N('DW'))?num(d.get(N('DW'))):1000,w=d.lookupMaybe(N('W'),L.PDFArray);if(dw<0||dw>10000)bad();
  const set=(cid,v)=>{if(!Number.isInteger(cid)||cid<0||cid>65535||v<0||v>10000||width.has(cid))bad();width.set(cid,v);};
  if(w){for(let i=0;i<w.size();){const first=num(w.get(i++)),v=w.lookup(i++);if(v instanceof L.PDFArray){if(v.size()>65536)bad();for(let j=0;j<v.size();j++)set(first+j,num(v.get(j)));}else{const last=num(v),value=num(w.get(i++));if(!Number.isInteger(last)||last<first||last>65535)bad();for(let c=first;c<=last;c++)set(c,value);}}}
  // Subset tags are document-specific. Match the actual face and its
  // descriptor, retaining weight, slant and width differences.
  const base=f.get(N('BaseFont'))?.decodeText()||'Original CID font';
  let face;
  try{
   const name=base.replace(/^[A-Z]{6}\+/,'');
   const declared=fd.get(N('FontName'))?.decodeText().replace(/^[A-Z]{6}\+/,'');
   if(name===declared&&name!=='Original CID font'&&name.length<=160&&/^[A-Z]{6}\+/.test(base)){
    const metrics=['Flags','Ascent','Descent','ItalicAngle','StemV','CapHeight'].map(k=>num(fd.get(N(k))));
    const weight=fd.has(N('FontWeight'))?num(fd.get(N('FontWeight'))):null;
    face=JSON.stringify([name,metrics,weight,fd.get(N('FontStretch'))?.toString()]);
   }
  }catch{} // An incomplete descriptor may still be used in its own run.
  return {map,width:c=>width.get(c)??dw,base,face,used:new Set(),reverse:new Map()};
 }
 // Standard Type1 fonts can share a content stream with embedded CID fonts
 // and transformed drawing paths. Never assume widths for a custom encoding.
 function standardFont(f){
  const L=PDFLib,N=L.PDFName.of;
  if(!(f instanceof L.PDFDict)||f.get(N('Subtype'))?.toString()!=='/Type1'||
     ['ToUnicode','FontDescriptor','Widths','FirstChar','LastChar'].some(k=>f.has(N(k)))||
     f.has(N('Encoding'))&&f.get(N('Encoding')).toString()!=='/WinAnsiEncoding')return;
  const base=f.get(N('BaseFont'))?.decodeText();
  if(!Object.values(L.StandardFonts).includes(base)||['Symbol','ZapfDingbats'].includes(base))return;
  const embed=L.StandardFontEmbedder.for(base),widths=new Map();
  return {base,standard:true,width:c=>{
   if(!widths.has(c))widths.set(c,embed.widthOfTextAtSize(String.fromCharCode(c),1000));
   return widths.get(c);
  }};
 }
 // Only closed, axis-aligned cells can lend blank space to a longer value.
 // Record painted rules, not clipping rectangles or arbitrary path bounds.
 function grid(){
  const vertical=[],horizontal=[];
  let edges=[],start,last,rect,disabled=false;
  function add(a,b,thick){
   if(vertical.length+horizontal.length>=4096){disabled=true;return;}
   const [x,y]=a,[u,v]=b;
   if(x===u&&Math.abs(y-v)>=5)vertical.push({p:x,min:Math.min(y,v),max:Math.max(y,v),thick});
   if(y===v&&Math.abs(x-u)>=5)horizontal.push({p:y,min:Math.min(x,u),max:Math.max(x,u),thick});
  }
  function observe(op,a,state){
   if(disabled)return;
   const [sx,b,c,sy,x,y]=state.ctm;
   if(op==='W'||op==='W*'){
    // A clip can hide new glyphs even when the underlying pixels are blank.
    if(!rect||edges.length!==4)state.clip=false;
    else if(state.clip!==false){
     const [[x0,y0],[x1,y1]]=rect,prev=state.clip;
     state.clip={left:Math.max(prev?.left??-Infinity,Math.min(x0,x1)),
      right:Math.min(prev?.right??Infinity,Math.max(x0,x1)),
      top:Math.min(prev?.top??Infinity,Math.max(y0,y1)),
      bottom:Math.max(prev?.bottom??-Infinity,Math.min(y0,y1))};
    }
   }
   const point=(u,v)=>[sx*u+c*v+x,b*u+sy*v+y];
   const line=p=>{if(last)edges.push([last,p]);last=p;};
   if(op==='m')start=last=point(...a);
   else if(op==='l')line(point(...a));
   else if(op==='h'&&start)line(start);
   else if(['c','v','y'].includes(op)){start=last=rect=null;}
   else if(op==='re'){
    const [u,v,w,h]=a;
    start=last=point(u,v);
    line(point(u+w,v));line(point(u+w,v+h));line(point(u,v+h));line(start);
    rect=edges.length===4&&!b&&!c?[start,point(u+w,v+h)]:null;
   }else if(['S','s','B','B*','b','b*','f','F','f*','n'].includes(op)){
    if(['s','b','b*'].includes(op)&&start)line(start);
    if(['S','s','B','B*','b','b*'].includes(op)){
     const thick=Math.max(.5,Math.abs(state.pen)*Math.max(Math.abs(sx),Math.abs(sy)));
     if(thick<=5)for(const [a,b] of edges)add(a,b,thick);
    }else if(op!=='n'&&rect&&edges.length===4){
     const [[l,t],[r,d]]=rect;
     if(Math.abs(l-r)<=4)add([(l+r)/2,t],[(l+r)/2,d],Math.abs(l-r));
     if(Math.abs(t-d)<=4)add([l,(t+d)/2],[r,(t+d)/2],Math.abs(t-d));
    }
    start=last=rect=null;edges=[];
   }
  }
  function assign(runs){
   if(disabled||vertical.length<2||horizontal.length<2||runs.length*(vertical.length+horizontal.length)>4000000)return;
   for(const r of runs){
    const size=r.fontSize,y=r.y+size*.35,x=r.x+r.width/2;
    let l,h,t,b;
    for(const v of vertical){
     if(v.min>y||v.max<y)continue;
     if(v.p<=x&&(!l||v.p>l.p))l=v;
     if(v.p>x&&(!h||v.p<h.p))h=v;
    }
    if(!l||!h||l.p>=r.x||h.p<=r.x+r.width)continue;
    for(const v of horizontal){
     if(v.min>l.p+2||v.max<h.p-2)continue;
     if(v.p>y&&(!t||v.p<t.p))t=v;
     if(v.p<=y&&(!b||v.p>b.p))b=v;
    }
    if(!t||!b||l.min>b.p+2||h.min>b.p+2||l.max<t.p-2||h.max<t.p-2||
       t.p-r.y<size*.95||r.y-b.p<size*.22||t.p-b.p>size*20)continue;
    r.cell={key:[l.p,h.p,t.p,b.p].join('/'),right:h.p-h.thick/2,top:t.p-t.thick/2,bottom:b.p+b.thick/2,left:l.p+l.thick/2};
   }
  }
  return {observe,assign};
 }
 const mult=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 const I=()=>[1,0,0,1,0,0];
 // Chrome print can map a Han glyph to its compatibility radical. Accept
 // only one self-contained show operator with a bounded UTF-16BE reading.
 // The complete wrapper becomes the edit range so old readings cannot linger.
 function foldReadings(ts){
  const out=[];
  for(let i=0;i<ts.length;i++){
   const tag=ts[i];
   if(tag.kind==='name'&&tag.value==='Span'&&ts[i+1]?.kind==='dict'){
    const props=ts[i+1].value;
    const word=(obj,name)=>obj?.kind==='word'&&obj.value===name;
    // At the start of BT, Chrome can include the font and line origin in
    // the wrapper. Interpret and retain that exact setup on every rewrite.
    let j=i+3,setup;
    if(word(ts[i-1],'BT')&&ts[j]?.kind==='name'&&ts[j+1]?.kind==='number'&&word(ts[j+2],'Tf')&&
       word(ts[j+9],'Tm')&&ts.slice(j+3,j+9).every(v=>v.kind==='number')){
     setup={start:ts[j].start,end:ts[j+9].end};j+=10;
    }
    const t=ts[j],op=ts[j+1],end=ts[j+2];
    if(props.length===2&&props[0].value==='ActualText'&&props[1].kind==='string'&&
       word(ts[i+2],'BDC')&&t?.kind==='string'&&t.value.length>=2&&t.value.length<=128&&!(t.value.length%2)&&word(op,'Tj')&&word(end,'EMC')){
     const u=props[1].value;
     const actual=u.length<=130&&u.length%2===0&&u[0]===254&&u[1]===255?
      String.fromCharCode(...Array.from({length:u.length/2-1},(_,i)=>u[2*i+2]*256+u[2*i+3])):
      u.length<=64&&u.every(c=>c<128)?String.fromCharCode(...u):'';
     if(/^[A-Za-z0-9\u3400-\u9fff]{1,64}$/u.test(actual)){
      if(setup)out.push(...ts.slice(i+3,j));
      out.push({...t,start:tag.start,actual,setup},{...op,end:end.end});i=j+2;continue;
     }
    }
   }
   out.push(tag);
  }
  return out;
 }
 function inspect(doc,page){
  const L=PDFLib,N=L.PDFName.of,resources=page.node.Resources(),fontMap=resources?.lookupMaybe(N('Font'),L.PDFDict),fonts=new Map();
  if(!fontMap)return {runs:[]};for(const[k,v]of fontMap.entries())try{fonts.set(k.decodeText(),font(doc,doc.context.lookup(v)));}catch{}const hasCID=fonts.size>0;
  const raw=page.node.get(N('Contents')),r=raw?doc.context.lookup(raw):null,streams=r instanceof L.PDFArray?r.asArray().map(v=>doc.context.lookup(v)):r?[r]:[];let length=0;const parts=streams.map(s=>{if(!(s instanceof L.PDFRawStream))bad();const b=L.decodePDFRawStream(s).decode();length+=b.length+1;if(length>MAX)bad();return b;});
  const bytes=new Uint8Array(length);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;bytes[pos++]=10;}
  const ts=foldReadings(VulpeditTextFit.fold(lex(bytes))),runs=[],stack=[],marked=[];let state={ctm:I(),pen:1,font:null,size:0,tc:0,tw:0,tz:100,ts:0,tr:0,leading:0},tm=null,lm=null,inText=false,args=[];
  if(!hasCID&&!ts.some(t=>t.kind==='word'&&['re','S','s','B','b','B*','b*','cm','d'].includes(t.value)))return {runs:[]};
  const rules=grid();
  for(const [k,v] of fontMap.entries()){
   const f=standardFont(doc.context.lookup(v));
   if(f)fonts.set(k.decodeText(),f);
  }
  const nums=(a,n)=>{if(a.length!==n||a.some(t=>t.kind!=='number'))bad();return a.map(t=>t.value);};
  const setPos=m=>{tm=m;lm=m.slice();};
  const move=(x,y)=>{if(!lm)bad();setPos(mult(lm,[1,0,0,1,x,y]));};
  const passive={w:1,J:1,j:1,M:1,i:1,m:2,l:2,c:6,v:4,y:4,h:0,re:4,S:0,s:0,f:0,F:0,'f*':0,B:0,'B*':0,b:0,'b*':0,n:0,W:0,'W*':0,G:1,g:1,RG:3,rg:3,K:4,k:4};
  function show(t,op){
   const f=fonts.get(state.font),seq=t.kind==='array'?t.value:[t];if(seq.some(t=>!['string','number'].includes(t.kind)))bad();if(!f||!tm){tm=null;return;}
   let text='',advance=0,valid=true,codes=[];for(const a of seq){if(a.kind==='number'){advance-=a.value/1000*state.size;continue;}if(f.standard){
    for(const c of a.value){
     if(c<32||c>126){tm=null;return;}
     text+=String.fromCharCode(c);advance+=f.width(c)/1000*state.size+state.tc+(c===32?state.tw:0);
    }
    continue;
   }
   if(a.value.length%2){tm=null;return;}for(let k=0;k<a.value.length;k+=2){const cid=a.value[k]*256+a.value[k+1],ch=f.map.get(cid);codes.push(cid);if(!ch)valid=false;else text+=ch;advance+=f.width(cid)/1000*state.size+state.tc;}}
   const reading=ch=>/^[\u2e80-\u2fdf\uf900-\ufaff\ufb00-\ufb06]$/u.test(ch)?ch.normalize('NFKC'):ch;
   if(t.actual&&Array.from(text,reading).join('')!==t.actual)valid=false;
   const sequences=codes.map(c=>f.map.get(c)).filter(ch=>ch&&Array.from(ch).length>1);
   if(t.fit&&state.tz!==100)bad();
   const extent=VulpeditTextFit.extent(advance,state.size,t.fit);
   advance=extent.cursor*state.tz/100;const matrix=mult(state.ctm,tm),sx=matrix[0],sy=matrix[3];
   const eligible=valid&&text.trim()&&text.length<=2000&&!marked.some(Boolean)&&state.tc===0&&state.tw===0&&state.tz===100&&state.ts===0&&state.tr===0&&Math.abs(matrix[1])<1e-7&&Math.abs(matrix[2])<1e-7&&sx>0&&sy>0&&Math.abs(sx-sy)<1e-5&&advance>0&&state.size>0&&state.size*sy<=200;
   const clip=state.clip;
   if(state.tr>=4)state.clip=false;
   if(eligible&&f.standard){
    if(!t.actual&&t.kind==='string')runs.push({clip,base:f.base,fill:state.fill,text,x:matrix[4],y:matrix[5],
     width:extent.width*sx,cursorWidth:advance*sx,fixedAdvance:true,fontSize:state.size*sy,
     fitted:!!t.fit,start:t.start,end:op.end});
   }else if(eligible){codes.forEach(c=>f.used.add(c));runs.push({clip,kind:'cid',fontKey:state.font,fontSize:state.size*sy,base:f.base,text:t.actual||text,actual:t.actual,sequences:sequences.length?[...new Set(sequences)]:undefined,setup:t.setup,extracted:text,x:matrix[4],y:matrix[5],width:extent.width*sx,fitted:!!t.fit,start:t.start,end:op.end,advance,size:state.size,scale:sx});}
   tm=mult(tm,[1,0,0,1,advance,0]);
  }
  for(const t of ts){if(t.kind!=='word'){args.push(t);continue;}const op=t.value,a=args;args=[];
   if(op==='BT'){nums(a,0);if(inText)bad();inText=true;setPos(I());}
   else if(op==='ET'){nums(a,0);if(!inText)bad();inText=false;tm=lm=null;}
   else if(op==='q'){nums(a,0);if(inText||stack.length>=64)bad();stack.push({...state,ctm:state.ctm.slice()});}
   else if(op==='Q'){nums(a,0);if(inText||!stack.length)bad();state=stack.pop();}
   else if(op==='cm'){if(inText)bad();state.ctm=mult(state.ctm,nums(a,6));}
   else if(op==='Tf'){if(a.length!==2||a[0].kind!=='name'||a[1].kind!=='number')bad();state.font=a[0].value;state.size=a[1].value;}
   else if(['Tc','Tw','Tz','Ts','Tr','TL'].includes(op)){state[({Tc:'tc',Tw:'tw',Tz:'tz',Ts:'ts',Tr:'tr',TL:'leading'})[op]]=nums(a,1)[0];}
   else if(op==='Tm'){if(!inText)bad();setPos(nums(a,6));}
   else if(op==='Td'||op==='TD'){if(!inText)bad();const[x,y]=nums(a,2);if(op==='TD')state.leading=-y;move(x,y);}
   else if(op==='T*'){nums(a,0);if(!inText)bad();move(0,-state.leading);}
   else if(op==='Tj'||op==='TJ'){if(!inText||a.length!==1||a[0].kind!==(op==='Tj'?'string':'array'))bad();show(a[0],t);}
   else if(op==='BDC'||op==='BMC'){if(a.length!==(op==='BDC'?2:1)||a[0].kind!=='name'||marked.length>=64)bad();const prop=a[1];marked.push(op==='BDC'&&(prop.kind!=='dict'||prop.value.some(x=>x.kind==='name'&&['ActualText','Alt','E'].includes(x.value)))||a[0].value==='OC');}
   else if(op==='EMC'){nums(a,0);if(!marked.length)bad();marked.pop();}
   else if(op==='gs'){if(a.length!==1||a[0].kind!=='name')bad();const g=resources.lookupMaybe(N('ExtGState'),L.PDFDict)?.lookupMaybe(N(a[0].value),L.PDFDict);if(!g||g.keys().some(k=>!['Type','CA','ca','BM','LW','LC','LJ','ML','RI','SA','OP','op','OPM','AIS','TK'].includes(k.decodeText())))bad();}
   else if(op==='Do'){if(a.length!==1||a[0].kind!=='name')bad();}
   else if(op==='d'){if(a.length!==2||a[0].kind!=='array'||a[0].value.some(x=>x.kind!=='number')||a[1].kind!=='number')bad();}
   else if(op==='ri'){if(a.length!==1||a[0].kind!=='name')bad();}
   else if(Object.hasOwn(passive,op)){
    const values=nums(a,passive[op]);
    if(op==='w')state.pen=values[0];
    if(['g','rg','k'].includes(op))state.fill=[op,...values].join(' ');
    rules.observe(op,values,state);
   }else bad();
  }if(args.length||inText||stack.length||marked.length)bad();
  rules.assign(runs);
  for(const f of fonts.values()){if(f.standard)continue;const dup=new Set();for(const[c,ch]of f.map){if(!ch)continue;if(f.reverse.has(ch))dup.add(ch);else f.reverse.set(ch,c);}for(const ch of dup)f.reverse.delete(ch);for(const[ch,c]of f.reverse)if(!f.used.has(c))f.reverse.delete(ch);}
  // Reuse the original glyph only if its code and reading are unique.
  for(const r of runs){
   if(!r.actual||r.extracted===r.actual)continue;
   const f=fonts.get(r.fontKey);
   for(const ch of r.extracted){
    if(!/^[\u2e80-\u2fdf\uf900-\ufaff]$/u.test(ch))continue;
    const code=f.reverse.get(ch),actual=ch.normalize('NFKC');
    if(code===undefined||f.reverse.has(actual))continue;
    const aliases=f.aliases??=new Map();
    aliases.set(actual,aliases.has(actual)&&aliases.get(actual)!==code?null:code);
   }
  }
  let key=0;
  while(fontMap.has(N('VuTC'+key)))key++;
  return {bytes,runs,fonts,extraName:'VuTC'+key};
 }
 function encode(data,run,text){
  if(typeof text!=='string'||text.length>2000||/[\u0000-\u001f\u007f-\u009f]/u.test(text))throw Error('CID_INPUT');const f=data.fonts.get(run.fontKey);if(!f)bad();let hex='',width=0;
  for(const ch of text){const c=f.reverse.get(ch);if(c===undefined)throw Error('CID_MISSING');hex+=c.toString(16).padStart(4,'0');width+=f.width(c)/1000*run.size;}
  if(width>run.advance+1e-6)throw Error('CID_WIDTH');
  // Preserve the text cursor for following Tj/TJ operators, including empty text.
  const adjust=(width-run.advance)*1000/run.size;if(!Number.isFinite(adjust))bad();return new TextEncoder().encode(`[<${hex}> ${adjust.toFixed(8)}] TJ`);
 }
 window.VulpeditCIDText={inspect,encode,lex,cmap};
})();
