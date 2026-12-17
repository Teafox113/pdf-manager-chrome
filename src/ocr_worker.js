// Vulpedit offline adapter. Upstream worker/core files are unmodified.
importScripts('vendor/ocr/models.js');
const base=new URL('vendor/ocr/',self.location.href).href;
self.fetch=async input=>{
 const url=typeof input==='string'?input:input.url;
 const key=Object.keys(self.VulpeditOCRModels).find(k=>url===base+k+'.traineddata');
 if(!key)throw Error('OCR_NETWORK_DENIED');
 const binary=atob(self.VulpeditOCRModels[key]),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}});
};
importScripts('vendor/ocr/worker.min.js');
