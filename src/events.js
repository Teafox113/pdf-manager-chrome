// Static DOM event bindings, migrated from the original inline handlers.
document.querySelector('[data-mv3-action="action-0"]').addEventListener("click", function(event) {
  const result = (function(event) { openMainPDF() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-1"]').addEventListener("click", function(event) {
  const result = (function(event) { undo() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-2"]').addEventListener("click", function(event) {
  const result = (function(event) { redo() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-3"]').addEventListener("click", function(event) {
  const result = (function(event) { toggleSelMenu(event) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-4"]').addEventListener("click", function(event) {
  const result = (function(event) { selectAllPages() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-5"]').addEventListener("click", function(event) {
  const result = (function(event) { invertSelection() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-6"]').addEventListener("click", function(event) {
  const result = (function(event) { selectOddPages() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-7"]').addEventListener("click", function(event) {
  const result = (function(event) { selectEvenPages() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-8"]').addEventListener("click", function(event) {
  const result = (function(event) { openRangeSelect() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-9"]').addEventListener("click", function(event) {
  const result = (function(event) { deleteSelected() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-10"]').addEventListener("click", function(event) {
  const result = (function(event) { movePage(-1) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-11"]').addEventListener("click", function(event) {
  const result = (function(event) { movePage(1) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-12"]').addEventListener("click", function(event) {
  const result = (function(event) { movePage('top') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-13"]').addEventListener("click", function(event) {
  const result = (function(event) { movePage('bot') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-14"]').addEventListener("click", function(event) {
  const result = (function(event) { window.VulpeditStamp?.open(false,'selected') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-15"]').addEventListener("click", function(event) {
  const result = (function(event) { openStampEditor() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-16"]').addEventListener("click", function(event) {
  const result = (function(event) { cycleThumbSize() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-17"]').addEventListener("click", function(event) {
  const result = (function(event) { saveAsPDF() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-18"]').addEventListener("click", function(event) {
  const result = (function(event) { exportPagesAsZip() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-19"]').addEventListener("click", function(event) {
  const result = (function(event) { toggleAbout() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-20"]').addEventListener("click", function(event) {
  const result = (function(event) { toggleAbout() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-21"]').addEventListener("click", function(event) {
  const result = (function(event) { document.getElementById('third-party-licenses').showModal();return false; }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-22"]').addEventListener("click", function(event) {
  const result = (function(event) { openSourceFile() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-23"]').addEventListener("click", function(event) {
  const result = (function(event) { selectAllSourcePages() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-24"]').addEventListener("click", function(event) {
  const result = (function(event) { insertSelected() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-25"]').addEventListener("click", function(event) {
  const result = (function(event) { mergeSourceToOnePage() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-26"]').addEventListener("click", function(event) {
  const result = (function(event) { closeModal() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-27"]').addEventListener("click", function(event) {
  const result = (function(event) { openStampFile() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-28"]').addEventListener("click", function(event) {
  const result = (function(event) { flipActiveStamp('x') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-29"]').addEventListener("click", function(event) {
  const result = (function(event) { flipActiveStamp('y') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-30"]').addEventListener("click", function(event) {
  const result = (function(event) { toggleCropMode() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-31"]').addEventListener("click", function(event) {
  const result = (function(event) { resetActiveStampCrop() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-32"]').addEventListener("click", function(event) {
  const result = (function(event) { deleteActiveStamp() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-33"]').addEventListener("click", function(event) {
  const result = (function(event) { closeStampEditor() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-34"]').addEventListener("click", function(event) {
  const result = (function(event) { pastePageClipboard() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-35"]').addEventListener("click", function(event) {
  const result = (function(event) { openContentEditor('text') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-36"]').addEventListener("click", function(event) {
  const result = (function(event) { openContentEditor('table') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-37"]').addEventListener("click", function(event) {
  const result = (function(event) { editPageObject() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-38"]').addEventListener("click", function(event) {
  const result = (function(event) { togglePageErase() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-39"]').addEventListener("click", function(event) {
  const result = (function(event) { openPageGeometry('crop') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-40"]').addEventListener("click", function(event) {
  const result = (function(event) { openPageGeometry('fit') }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-41"]').addEventListener("click", function(event) {
  const result = (function(event) { undoPageEdit() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-42"]').addEventListener("click", function(event) {
  const result = (function(event) { undoPageEdit(true) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-43"]').addEventListener("click", function(event) {
  const result = (function(event) { changeTableShape('row',1) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-44"]').addEventListener("click", function(event) {
  const result = (function(event) { changeTableShape('row',-1) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-45"]').addEventListener("click", function(event) {
  const result = (function(event) { changeTableShape('col',1) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-46"]').addEventListener("click", function(event) {
  const result = (function(event) { changeTableShape('col',-1) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-47"]').addEventListener("click", function(event) {
  const result = (function(event) { applyContentEditor() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-48"]').addEventListener("click", function(event) {
  const result = (function(event) { closeContentEditor() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-49"]').addEventListener("click", function(event) {
  const result = (function(event) { requestExportCancel() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-50"]').addEventListener("change", function(event) {
  const result = (function(event) { handleMainFile(event) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-51"]').addEventListener("change", function(event) {
  const result = (function(event) { handleSourceFile(event) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-52"]').addEventListener("change", function(event) {
  const result = (function(event) { handleStampFile(event) }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.querySelector('[data-mv3-action="action-53"]').addEventListener("click", function(event) {
  const result = (function(event) { this.closest('dialog').close() }).call(this, event);
  if (result === false) { event.preventDefault(); event.stopPropagation(); }
});
document.getElementById('btn-save-range').addEventListener('click',exportSpecifiedPages);
