// Shared by the editor and the local DOCX worker. Read dimensions without decoding pixels.
const ImageHeaders=(()=>{
  const invalid=()=>{throw Error('IMAGE_FORMAT');};

  function orientation(v,start,end){
    if(start+8>end)return 1;
    const order=v.getUint16(start),le=order===0x4949;
    if((!le&&order!==0x4d4d)||v.getUint16(start+2,le)!==42)return 1;
    const dir=start+v.getUint32(start+4,le);
    if(dir<start+8||dir+2>end)return 1;
    const count=v.getUint16(dir,le);
    for(let i=0,p=dir+2;i<count&&p+12<=end;i++,p+=12){
      if(v.getUint16(p,le)!==274||v.getUint16(p+2,le)!==3||v.getUint32(p+4,le)!==1)continue;
      const value=v.getUint16(p+8,le);
      return value>=1&&value<=8?value:1;
    }
    return 1;
  }

  function jpeg(a){
    const v=new DataView(a.buffer,a.byteOffset,a.byteLength);
    let width=0,height=0,exif=1;
    for(let p=2;p+3<a.length;){
      if(a[p++]!==255)break;
      while(a[p]===255)p++;
      const marker=a[p++];
      if(marker===217||marker===218)break;
      if(marker===1||(marker>=208&&marker<=215))continue;
      if(p+2>a.length)break;
      const n=v.getUint16(p);
      if(n<2||p+n>a.length)break;
      if(marker===225&&n>=16&&v.getUint32(p+2)===0x45786966&&v.getUint16(p+6)===0){
        exif=orientation(v,p+8,p+n);
      }
      if(marker>=192&&marker<=207&&![196,200,204].includes(marker)&&n>=7){
        width=v.getUint16(p+5);height=v.getUint16(p+3);
      }
      p+=n;
    }
    return {type:'image/jpeg',width,height,exif};
  }

  function read(a){
    const v=new DataView(a.buffer,a.byteOffset,a.byteLength);
    const str=(o,n)=>String.fromCharCode(...a.subarray(o,o+n));
    if(a.length>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&str(12,4)==='IHDR'){
      let animated=false,metadata=false;
      for(let p=8;p+12<=a.length;p+=12+v.getUint32(p)){
        const chunk=str(p+4,4);
        if(chunk==='IDAT')break;
        if(chunk==='acTL')animated=true;
        if(chunk==='eXIf')metadata=true;
      }
      return {type:'image/png',width:v.getUint32(16),height:v.getUint32(20),animated,metadata};
    }
    if(a.length>=10&&['GIF87a','GIF89a'].includes(str(0,6)))
      return {type:'image/gif',width:v.getUint16(6,true),height:v.getUint16(8,true)};
    if(a.length>=26&&str(0,2)==='BM'){
      const core=v.getUint32(14,true)===12;
      return {type:'image/bmp',width:core?v.getUint16(18,true):v.getInt32(18,true),
        height:core?v.getUint16(20,true):Math.abs(v.getInt32(22,true))};
    }
    if(a.length>=30&&str(0,4)==='RIFF'&&str(8,4)==='WEBP'){
      const type='image/webp',kind=str(12,4),u24=o=>a[o]|a[o+1]<<8|a[o+2]<<16;
      if(kind==='VP8X')return {type,width:1+u24(24),height:1+u24(27),animated:!!(a[20]&2)};
      if(kind==='VP8L'&&a[20]===47)return {type,width:1+(v.getUint16(21,true)&16383),height:1+((v.getUint32(21,true)>>>14)&16383)};
      if(kind==='VP8 '&&a[23]===157&&a[24]===1&&a[25]===42)
        return {type,width:v.getUint16(26,true)&16383,height:v.getUint16(28,true)&16383};
    }
    if(a.length>4&&v.getUint16(0)===0xffd8)return jpeg(a);
    invalid();
  }
  return {read,jpeg};
})();
