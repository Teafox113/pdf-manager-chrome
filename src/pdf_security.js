/* Project-owned PDF.js entry point. Keep document parsing local and non-evaluating. */
'use strict';
// Native module evaluation may finish after window.load; gate early file drops.
globalThis.pdfManagerEngineReady = new Promise((resolve, reject) => {
  globalThis.pdfManagerEngineResolve = resolve;
  globalThis.pdfManagerEngineReject = reject;
});
globalThis.pdfManagerEngineReady.catch(() => {});

// Engine 6.x is actually upgraded; retain defense-in-depth (no PDF scripting,
// XFA or caller-supplied options). Resource options come only from our bootstrap.
function loadLocalPdf(data) {
  if (!(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) {
    throw new TypeError('PDF input must be local bytes.');
  }
  // Reject encrypted inputs before they can enter a working document.
  // pdf-lib does not support encrypted editing; never bypass its check.
  return { promise: PDFLib.PDFDocument.load(data, { updateMetadata: false })
    .then(() => loadValidatedLocalPdf(data).promise) };
}
function loadValidatedLocalPdf(data) {
  if (!(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) {
    throw new TypeError('PDF input must be local bytes.');
  }
  if (!globalThis.pdfjsLib) {
    return { promise: globalThis.pdfManagerEngineReady.then(() => loadValidatedLocalPdf(data).promise) };
  }
  const port = globalThis.pdfManagerWorkerSource ? new Worker(globalThis.pdfManagerWorkerSource) : null;
  if (port) {
    // Wait for the worker's real ready handshake. Fail promptly on CSP/syntax
    // errors instead of hanging or falling back to parsing on the UI thread.
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('PDF worker startup timed out.')), 15000);
      const fail = error => { clearTimeout(timer); port.terminate(); reject(error); };
      port.addEventListener('error', () => fail(new Error('PDF worker could not start. Please use current Chrome/Edge.')), {once:true});
      port.addEventListener('message', event => {
        if (event.data?.action === 'ready') { clearTimeout(timer); resolve(); }
      }, {once:true});
    });
    return {promise: ready.then(() => startLocalPdf(data, port).promise)};
  }
  return startLocalPdf(data, null);
}

function startLocalPdf(data, port) {
  const worker = port ? new pdfjsLib.PDFWorker({port}) : undefined;
  const task = pdfjsLib.getDocument({
    ...globalThis.pdfManagerEngineOptions,
    data,
    worker,
    isEvalSupported: false,
    enableXfa: false,
  });
  if (worker) {
    // getDocument does not own explicitly supplied workers. Release both sides
    // on success, rejected input and cancellation instead of leaking threads.
    const destroy = task.destroy.bind(task);
    task.pdfManagerWorker = worker;
    task.destroy = async () => {
      try { await destroy(); } finally { worker.destroy(); port.terminate(); }
    };
    port.addEventListener('error', () => { task.destroy().catch(() => {}); }, {once:true});
    task.promise.catch(() => task.destroy().catch(() => {}));
  }
  return task;
}

// PDF.js 6.5.438 can paint inconsistent partial operator lists during streaming.
// Gate only this page's first drawing pass; parsing stays in the real Worker.
// The private RenderTask shape is pinned and covered by the chunked-render test.
function renderLocalPdfPage(page, options) {
  const task = page.render(options);
  const internal = task._internalRenderTask;
  if (!internal?.operatorList || typeof internal.operatorList.lastChunk !== 'boolean') {
    task.cancel();
    task.promise.catch(() => {});
    throw new Error('PDF render adapter requires review for this engine version.');
  }
  let timer = null, settled = false;
  const cleanup = () => { settled = true; clearTimeout(timer); timer = null; };
  task.promise.then(cleanup, cleanup);
  task.onContinue = resume => {
    const ready = () => {
      timer = null;
      if (settled) return;
      if (internal.operatorList.lastChunk) resume();
      else timer = setTimeout(ready, 8);
    };
    ready();
  };
  return task;
}

// Rendering-only leases. The editing/security loader above remains fail-closed.
// Keys are immutable source byte arrays; no bytes are transferred from app state.
const renderPdfPool = new Map();
const RENDER_PDF_MAX_DOCUMENTS = 3;
const RENDER_PDF_MAX_SOURCE_BYTES = 64 * 1024 * 1024;
const RENDER_PDF_IDLE_MS = 15000;
function retireRenderPdf(entry) {
  entry.retired = true;
  clearTimeout(entry.timer);
  if (renderPdfPool.get(entry.bytes) === entry) renderPdfPool.delete(entry.bytes);
  if (!entry.users && !entry.destroying) {
    entry.destroying = entry.promise.then(pdf => pdf.loadingTask.destroy(), () => {}).catch(() => {});
  }
  return entry.destroying;
}
function trimRenderPdfPool() {
  let bytes = [...renderPdfPool.keys()].reduce((sum, b) => sum + b.byteLength, 0);
  for (const entry of renderPdfPool.values()) {
    if (renderPdfPool.size <= RENDER_PDF_MAX_DOCUMENTS && bytes <= RENDER_PDF_MAX_SOURCE_BYTES) break;
    if (!entry.users) { bytes -= entry.bytes.byteLength; retireRenderPdf(entry); }
  }
}
function pruneRenderPdfPool(keep) {
  for (const entry of renderPdfPool.values()) if (!keep.has(entry.bytes)) retireRenderPdf(entry);
}
async function clearRenderPdfPool() {
  await Promise.all([...renderPdfPool.values()].map(retireRenderPdf));
}
async function acquireRenderPdf(bytes) {
  let entry = renderPdfPool.get(bytes);
  if (!entry) {
    entry = { bytes, users: 0, retired: false, timer: null };
    entry.promise = loadLocalPdf(bytes.slice()).promise;
    renderPdfPool.set(bytes, entry);
  }
  clearTimeout(entry.timer);
  entry.users++;
  // Refresh insertion order for least-recently-used idle eviction.
  renderPdfPool.delete(bytes); renderPdfPool.set(bytes, entry);
  const release = () => {
    if (!entry.users) return;
    entry.users--;
    if (!entry.users) {
      if (entry.retired) retireRenderPdf(entry);
      else { entry.timer = setTimeout(() => retireRenderPdf(entry), RENDER_PDF_IDLE_MS); trimRenderPdfPool(); }
    }
  };
  try {
    const pdf = await entry.promise;
    let released = false;
    trimRenderPdfPool();
    return { numPages: pdf.numPages, getPage: pdf.getPage.bind(pdf),
      loadingTask: { destroy: async () => { if (!released) { released = true; release(); } } } };
  } catch (error) { retireRenderPdf(entry); release(); throw error; }
}
