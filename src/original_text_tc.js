// Only the pinned, offline bank produced by prepare_cjk.py is read here.
// A document gets the requested glyphs and .notdef, never the whole bank.
window.VulpeditTC=(()=>{
 const lang=(zh,en)=>I18N.language==='en'?en:zh;
 const invalid=msg=>{throw Object.assign(Error(msg),{fontFailure:true});};
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 let pending;
 async function load(){
  const bytes=await (await fetch(chrome.runtime.getURL('fonts/vu-tc.bin'))).arrayBuffer();
  if(await digest(bytes)!=='6bc2b62b76a5bfc3ddc2e48a8ba4f471f1000e70f712899c8707d9b886a022b9')throw Error('TC bank');
  const view=new DataView(bytes),count=view.getUint32(4),base={};
  let pos=8;
  for(let i=0;i<6;i++){
   const tag=String.fromCharCode(...new Uint8Array(bytes,pos,4)),len=view.getUint32(pos+4);
   base[tag]=new Uint8Array(bytes,pos+8,len);pos+=8+len;
  }
  const glyphStart=pos+8*(count+1);
  return {base,get(cp){
   let lo=0,hi=count;
   while(lo<hi){
    const mid=(lo+hi)>>1,at=pos+mid*8,code=view.getUint16(at);
    if(code===cp)return {left:view.getInt16(at+2),data:new Uint8Array(bytes,glyphStart+view.getUint32(at+4),view.getUint32(at+12)-view.getUint32(at+4))};
    if(code<cp)lo=mid+1;else hi=mid;
   }
   invalid(lang('本頁原字型未使用「'+String.fromCodePoint(cp)+'」，內建繁中字型也沒有這個字。','This character is unavailable in both fonts: '+String.fromCodePoint(cp)));
  }};
 }
 const alloc=n=>new DataView(new ArrayBuffer(n)),asBytes=v=>new Uint8Array(v.buffer);
 function sum(bytes){
  let n=0;for(let i=0;i<bytes.length;i++)n=(n+(bytes[i]<<(24-8*(i%4))))>>>0;return n;
 }
 // Format 4, one delta segment per requested BMP character plus the sentinel.
 function cmap(codes){
  const n=codes.length+1,k=Math.floor(Math.log2(n)),v=alloc(28+8*n);
  [0,1,3,1,0,12,4,16+8*n,0,2*n,2<<k,k,2*n-(2<<k)].forEach((a,i)=>v.setUint16(i*2,a));
  [...codes.map((cp,i)=>[cp,i+1]).sort((a,b)=>a[0]-b[0]),[65535,0]].forEach(([cp,gid],i)=>{
   v.setUint16(26+2*i,cp);v.setUint16(28+2*n+2*i,cp);v.setUint16(28+4*n+2*i,gid-cp);
  });
  return asBytes(v);
 }
 function subset(bank,codes){
  const t={};
  for(const [name,value] of Object.entries(bank.base))t[name]=value.slice();
  const glyphs=[0,...codes].map(bank.get),n=glyphs.length;
  const hmtx=alloc(n*4),loca=alloc(n*4+4);
  t.glyf=new Uint8Array(glyphs.reduce((a,g)=>a+g.data.length,0));
  let p=0;
  glyphs.forEach((g,i)=>{
   hmtx.setUint16(i*4,1000);hmtx.setInt16(i*4+2,g.left);loca.setUint32(i*4,p);
   t.glyf.set(g.data,p);p+=g.data.length;
  });
  loca.setUint32(n*4,p);t.hmtx=asBytes(hmtx);t.loca=asBytes(loca);t.cmap=cmap(codes);
  new DataView(t.head.buffer).setUint32(8,0);
  new DataView(t.hhea.buffer).setUint16(34,n);new DataView(t.maxp.buffer).setUint16(4,n);
  const os=new DataView(t['OS/2'].buffer);
  os.setUint16(64,Math.min(...codes));os.setUint16(66,Math.max(...codes));
  const tags=Object.keys(t).sort(),out=alloc(172+tags.reduce((a,k)=>a+((t[k].length+3)&~3),0));
  const bytes=asBytes(out);
  [1,0,10,128,3,32].forEach((a,i)=>out.setUint16(2*i,a));
  let off=172,adjust;
  for(const [i,tag] of tags.entries()){
   const row=12+i*16,data=t[tag];
   bytes.set(new TextEncoder().encode(tag),row);
   out.setUint32(row+4,sum(data));out.setUint32(row+8,off);out.setUint32(row+12,data.length);
   if(tag==='head')adjust=off+8;
   bytes.set(data,off);off+=(data.length+3)&~3;
  }
  out.setUint32(adjust,0xb1b0afba-sum(bytes));return bytes;
 }
 const hex=n=>n.toString(16).padStart(4,'0');
 async function attach(doc,leaf,extra){
  if(!extra?.map.size)return;
  let bank;
  try{bank=await(pending??=load());}catch{pending=null;invalid(lang('內建繁中字型無法載入，已保留原文。','The local Chinese font could not be loaded.'));}
  const codes=Array.from(extra.map.keys(),ch=>ch.codePointAt(0)),bytes=subset(bank,codes);
  const prefix=(await digest(bytes)).slice(0,6).split('').map(x=>String.fromCharCode(65+parseInt(x,16))).join('');
  const name=prefix+'+VuTCAssist-Regular',ctx=doc.context,N=PDFLib.PDFName.of;
  const ref=obj=>ctx.register(ctx.obj(obj)),stream=(b,attrs)=>ctx.register(ctx.flateStream(b,attrs));
  const descriptor=ref({Type:'FontDescriptor',FontName:name,Flags:4,FontBBox:[-1000,-400,2000,1200],
   ItalicAngle:0,Ascent:880,Descent:-120,CapHeight:733,StemV:80,FontFile2:stream(bytes,{Length1:bytes.length})});
  const info={Registry:PDFLib.PDFString.of('Adobe'),Ordering:PDFLib.PDFString.of('Identity'),Supplement:0};
  const cid=ref({Type:'Font',Subtype:'CIDFontType2',BaseFont:name,CIDSystemInfo:info,
   FontDescriptor:descriptor,DW:1000,CIDToGIDMap:'Identity'});
  const lines=['/CIDInit /ProcSet findresource begin','12 dict begin','begincmap',
   '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def','/CMapName /VuTC-UCS def',
   '/CMapType 2 def','1 begincodespacerange','<0000> <FFFF>','endcodespacerange'];
  for(let i=0;i<codes.length;i+=100){
   const part=codes.slice(i,i+100);lines.push(part.length+' beginbfchar');
   part.forEach((cp,k)=>lines.push('<'+hex(i+k+1)+'> <'+hex(cp)+'>'));lines.push('endbfchar');
  }
  lines.push('endcmap','CMapName currentdict /CMap defineresource pop','end','end');
  const font=ref({Type:'Font',Subtype:'Type0',BaseFont:name,Encoding:'Identity-H',DescendantFonts:[cid],ToUnicode:stream(new TextEncoder().encode(lines.join('\n')))});
  const res=leaf.Resources().clone(ctx),fonts=res.lookup(N('Font'),PDFLib.PDFDict).clone(ctx);
  if(fonts.has(N(extra.name)))invalid('Font resource conflict');
  fonts.set(N(extra.name),font);res.set(N('Font'),fonts);leaf.set(N('Resources'),res);
 }
 return {attach};
})();
