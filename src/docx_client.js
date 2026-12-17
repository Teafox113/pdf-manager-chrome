// Only the current document job is retained. Termination releases parser state.
const VulpeditDocx = (() => {
 let pending=null;
 function convert(buffer, timeoutMs=45000) {
  if(pending)return Promise.reject(new Error('DOCX_BUSY'));
  return new Promise((resolve,reject)=>{
   const worker=new Worker('docx_worker.js');let settled=false;
   const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);worker.terminate();pending=null;error?reject(error):resolve(result);};
   const timer=setTimeout(()=>finish(new Error('DOCX_TIMEOUT')),timeoutMs);
   pending=()=>finish(new Error('DOCX_CANCELLED'));
   worker.onmessage=e=>e.data.error?finish(new Error(e.data.error)):finish(null,e.data);
   worker.onerror=()=>finish(new Error('DOCX_CONVERSION_FAILED'));
   worker.onmessageerror=()=>finish(new Error('DOCX_CONVERSION_FAILED'));
   try{worker.postMessage(buffer,[buffer]);}catch(e){finish(e);}
  });
 }
 return {convert,cancel(){pending?.();},get active(){return !!pending;}};
})();
