// MV3 bootstrap: packaged ESM and a real packaged classic Worker, no network.
try {
  globalThis.pdfjsLib = await import('./vendor/pdf.min.mjs');
  globalThis.pdfManagerWorkerSource = new URL('./vendor/pdf.worker.js', import.meta.url).href;
  globalThis.pdfManagerEngineOptions = Object.freeze({
    cMapUrl:'pdf-manager-resource:///cmaps/',
    standardFontDataUrl:'pdf-manager-resource:///standard_fonts/',
    wasmUrl:'pdf-manager-resource:///wasm/', iccUrl:'pdf-manager-resource:///iccs/',
    cMapPacked:true, useWorkerFetch:true, useWasm:true, useSystemFonts:false,
    disableWorkerRendering:true
  });
  globalThis.pdfManagerEngineResolve();
} catch(error) {
  globalThis.pdfManagerEngineReject(error);
  console.error('PDF engine initialization failed', error);
  alert('PDF 引擎無法啟動。請重新載入擴充功能。 PDF engine could not start. Reload the extension.');
}
