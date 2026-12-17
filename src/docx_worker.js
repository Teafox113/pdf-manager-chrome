// Dedicated one-document worker. No network, eval or document persistence.
importScripts('vendor/mammoth.browser.min.js');
importScripts('image_headers.js');
function imageSize(a){
 try{const {width,height}=ImageHeaders.read(a);if(width>0&&height>0)return [width,height];}catch{}
 throw Error('DOCX_IMAGE_LIMIT');
}
self.onmessage=async ({data})=>{
 try{
  if(!(data instanceof ArrayBuffer)||data.byteLength>128*1024*1024)throw Error('DOCX_RESOURCE_LIMIT');
  let pixels=0,imageFailure=null;globalThis.vulpeditDocxBudgetExceeded=false;
  const result=await mammoth.convertToHtml({arrayBuffer:data},{externalFileAccess:false,styleMap:["br[type='page'] => hr.docx-pb:fresh"],convertImage:mammoth.images.imgElement(async image=>{
   // Preserve existing raster-only HTML policy; unsupported formats remain omitted.
   if(!/^image\/(png|jpeg|gif|bmp|webp)$/i.test(image.contentType))return {};
   try{const bytes=new Uint8Array(await image.readAsArrayBuffer()),[w,h]=imageSize(bytes);pixels+=w*h;
    if(!w||!h||w*h>24*1000*1000||pixels>80*1000*1000)throw Error('DOCX_IMAGE_LIMIT');
    let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return {src:'data:'+image.contentType+';base64,'+btoa(binary)};
   }catch(e){imageFailure=e;throw e;}
  })});
  if(globalThis.vulpeditDocxBudgetExceeded)throw Error('DOCX_RESOURCE_LIMIT');
  if(imageFailure)throw imageFailure;
  if(result.value.length>32*1024*1024)throw Error('DOCX_RESOURCE_LIMIT');
  self.postMessage({value:result.value});
 }catch(e){self.postMessage({error:/DOCX_(RESOURCE|IMAGE)_LIMIT/.test(e.message)?e.message:'DOCX_CONVERSION_FAILED'});}
};
