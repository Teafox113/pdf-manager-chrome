// UI strings only. Never traverse PDF/iframe content or translate filenames.
const I18N = (() => {
  const en = {
  "新增本頁／框選區域 OCR，辨識繁體中文與英文。": "Recognize Traditional Chinese and English on the current page or in a selected area with OCR.",
  "結果可複製，支援取消、重試與資源釋放。": "Copy results, cancel, retry or release OCR resources.",
  "引擎與模型內建，首次啟動即可離線使用；不改寫 PDF。": "The built-in engine and models work offline from the first launch and leave your PDF unchanged.",
  "旋轉失敗，請確認頁面能正常讀取。": "Rotation failed. Check that the page can be opened.",
  "動態圖片僅匯入第一幀。": "Only the first frame of animated images is imported.",
  "圖片格式無法辨識或檔案已損壞。": "Unrecognized or damaged image. Please re-export it and try again.",
  "圖片上限為 4800 萬像素，單邊最多 16384 像素。": "Use an image up to 48 million pixels and 16384 pixels per side.",
  "圖片上限為 2400 萬像素，單邊最多 16384 像素。": "Use an image up to 24 million pixels and 16384 pixels per side.",
  "圖片檔超過 128 MiB，請先縮小檔案。": "Reduce the image file to 128 MiB or less.",
  "原文可直接拖曳反白與複製，支援段落、單行及原始片段選取。": "Drag to highlight and copy original text; select paragraphs, lines or original runs.",
  "擴充部分中文／日文原文替換，保留原字型與文字層。": "Expanded replacement for some Chinese/Japanese text, preserving original fonts and the text layer.",
  "改善文字層診斷與限制提示，維持免費、完全離線使用。": "Clearer text-layer diagnostics and limitations; free and fully offline.",
  "新增原文選取、搜尋與複製，支援部分原文保留文字層替換。": "Select, search and copy original text; replace supported text while preserving the text layer.",
  "整合蓋章入口與套用範圍，新增 PDF 印章批次套用。": "Unified stamping and page scopes, with batch PDF stamps.",
  "改善部分 PDF 消去相容性，維持免費離線使用。": "Improved erasure compatibility for some PDFs; still free and offline.",

  "新增「字／圖／形」側邊耳朵，按需展開屬性面板。": "New Text, Image and Shape edge tabs open properties on demand.",
  "強化圖形編輯與圖片調色，支援透明度、灰階及色相。": "Enhanced shape editing and image adjustments, including opacity, grayscale and hue.",
  "縮圖大小移至主文件旁；保留復原、重做與完全離線使用。": "Thumbnail size beside the main document; undo, redo and fully offline use preserved.",

  "改善對話框操作，避免快捷鍵與貼上誤改背後文件。": "Prevent document shortcuts and paste from changing the document behind a modal dialog.",
  "縮小存檔處理中可按 Esc 取消；空白文件時停用不適用的工具。": "Press Esc to cancel export optimization, even while processing. Unavailable tools are disabled on an empty document.",
  "新增縮圖連選提示，改善字型管理的中英文顯示。": "Added range-selection hints on thumbnails and localized the font manager entry.",

  "Shift＋點選連續頁面；Ctrl／Cmd＋點選個別多選。": "Shift-click to select a range; Ctrl/Cmd-click to select individual pages.",
  "及": "and",
  "其他": "more",
  "政策與授權": "Policies and licenses",
  "隱私政策": "Privacy Policy",
  "使用條款": "Free-use terms",
  "元件與字型授權": "Component & font licenses",
  "Vulpedit 從開發者日常使用的功能出發，是一款容易上手、輕量、以本機處理為核心的 PDF 頁面整理工具。": "Built around the developer’s everyday needs, Vulpedit is an easy-to-use, lightweight PDF page organizer focused on local processing.",
  "專注於在本機整理、旋轉及合併 PDF 頁面，插入圖片與 DOCX、新增文字和印章，並支援批次蓋章；安裝後即可離線使用。": "Organize, rotate and merge PDF pages locally, insert images and DOCX files, add text and stamps, and apply stamps in batches. Works offline after installation.",
  "所有功能免費，無需帳號。歡迎提出功能建議，或回報使用時遇到的問題。": "All features are free, with no account required. Feature suggestions and bug reports are welcome.",
  "更新 NOTE": "UPDATE NOTES",
  "聖誕冬青": "Christmas Pine",
  "JPEG 匯出：解析度、品質與檔名自由選。": "JPEG export with adjustable resolution, quality and filenames.",
  "可匯出全部或指定頁面，多頁打包 ZIP。": "Export all or specified pages, with multi-page ZIP downloads.",
  "裝飾不加入 PDF，所有功能保持免費離線。": "Decorations stay outside PDFs. All features remain free and offline.",
  "強化字型選擇、批次頁面尺寸調整與存檔功能。": "Enhanced font selection, batch page sizing and export options.",
  "新增記憶體用量估計顯示與快取清理；點擊 Vu. 可重置工作階段。": "Added estimated memory usage and cache cleanup. Click Vu. to reset the workspace.",
  "修正部分 PDF 無法使用消去功能的問題。": "Fixed erasure failures affecting some PDFs.",
  "歡迎來信建議！": "Suggestions by email are welcome!",
  "隱私政策 / Privacy Policy": "Privacy Policy",
  "Vulpedit 是一款容易上手、輕量、以本機處理為核心的 PDF 頁面整理工具。": "Vulpedit is an easy-to-use, lightweight PDF page organizer that works locally.",
  "提供快速簡易的 PDF 頁面整理功能：在本機分頁、編輯、旋轉及合併 PDF，插入圖片與 DOCX、新增文字和印章；安裝後首次啟動即可離線使用。": "Quick, simple PDF page tools: split, edit, rotate and merge PDFs locally, insert images and DOCX, and add text or stamps. Works offline from the first launch after installation.",
  "所有功能免費，無需帳號。文件在本機處理，不上傳至伺服器。": "All features are free. No account required. Documents are processed locally and are not uploaded.",

  "PDF 頁面編輯器": "PDF Page Manager",
  "指定頁另存": "Export pages…",
  "指定頁單獨存檔": "Export specified pages separately",
  "輸入頁碼，例如 2 或 1,3-5。單頁存為 PDF；多頁各存一個 PDF，打包為 ZIP。": "Enter pages, e.g. 2 or 1,3-5. One page saves as PDF; multiple pages save as separate PDFs in a ZIP.",
  "頁碼無效，請輸入文件範圍內的頁碼。": "Invalid pages. Enter page numbers within the document.",
  "佈景": "Theme",
  "僅變更介面外觀，不影響 PDF 輸出": "Changes the interface only, not PDF output",
  "鈦金深色": "Titanium",
  "紙感淺色": "Paper",
  "深海藍": "Ocean",
  "森林綠": "Forest",
  "暮紫深色": "Plum (reference dark)",
  "霧白淺色": "Mist (reference light)",
  "⊕ 開啟主 PDF": "⊕ Open main PDF",
  "↩ 復原": "↩ Undo",
  "批次選取工具": "Batch selection tools",
  "✓ 選取 ▾": "✓ Select ▾",
  "全選": "Select all",
  "反選": "Invert selection",
  "奇數頁": "Odd pages",
  "偶數頁": "Even pages",
  "頁碼範圍…": "Page range…",
  "✕ 刪除選取頁": "✕ Delete selected",
  "↑ 上移": "↑ Move up",
  "↓ 下移": "↓ Move down",
  "↟ 最前": "↟ First",
  "↡ 最後": "↡ Last",
  "在目前選取頁加入圖片或 PDF 印章": "Add an image or PDF stamp to the selected page",
  "◇ 蓋章": "◇ Stamp",
  "切換縮圖大小": "Change thumbnail size",
  "⌕ 縮圖：標準": "⌕ Thumbnails: Standard",
  "⤓ 另存新檔": "⤓ Save PDF",
  "將左側每一頁各自存成 PDF，並打包成 ZIP": "Export each main page as a separate PDF in a ZIP",
  "⤓ 個別分頁": "⤓ Split to ZIP",
  "PDF 頁面編輯器 0.1.2 Chrome（原版 2.14.0-F）": "PDF Page Manager 0.1.2 Chrome (upstream 2.14.0-F)",
  "功能摘要": "Features",
  "PDF 頁面刪除、插入、拖曳重排、多選批次操作、縮圖旋轉、DOCX / 圖片來源載入、另存新 PDF、個別分頁 ZIP、圖片 / PDF 蓋章與裁切。": "Delete, insert, reorder, batch-select and rotate pages. Import DOCX or images, save PDFs, split to ZIP, and place or crop image / PDF stamps.",
  "v2.14.0-F 變更內容": "What's new in v2.14.0-F",
  "修正旋轉 PDF 的印章拖曳邊界、預覽與匯出座標。": "Fixed stamp movement bounds, previews, and export coordinates on rotated PDFs.",
  "四套佈景、繁體中文／English 即時切換與偏好記憶。": "Four themes, instant Traditional Chinese / English switching, and saved preferences.",
  "v2.6.2-F 變更內容": "What's new in v2.6.2-F",
  "右側來源拖曳支援多選：拖曳已選來源頁時會依選取順序整組插入左側。": "Drag multiple selected source pages into the main document in selection order.",
  "完整版本紀錄請見 CHANGELOG 檔案。": "See CHANGELOG for the full version history.",
  "使用開源函式庫": "Third-party libraries",
  "工具說明": "About this tool",
  "工具維護：FloofyFox": "Maintained by FloofyFox",
  "使用範圍：本機文件頁面整理": "Purpose: local document page management",
  "所有 PDF / DOCX / 圖片處理均於瀏覽器本機端執行，不上傳任何資料至外部伺服器。": "PDF, DOCX and image processing runs locally in your browser. The application has no document-upload service.",
  "⤓ 拖曳 PDF 至此開啟": "⤓ Drop a PDF here to open",
  "主 PDF（尚未載入）": "Main PDF (not loaded)",
  "請點選「開啟主 PDF」": "Click “Open main PDF”",
  "或拖曳 PDF 至此": "or drop a PDF here",
  "拖曳調整左右比例（雙擊重設）": "Drag to resize panels; double-click to reset",
  "⤓ 拖曳 PDF / 圖片 / DOCX 至此": "⤓ Drop PDF / images / DOCX here",
  "來源檔案（尚未載入）": "Source files (not loaded)",
  "來源（尚未載入）": "Source (not loaded)",
  "開啟 PDF / 圖片 / DOCX": "Open PDF / images / DOCX",
  "拖曳縮圖到左側可插入": "Drag thumbnails left to insert",
  "插入位置（按鈕版）": "Insert position (button action)",
  "插入到選取頁之後": "After selected page",
  "插入到選取頁之前": "Before selected page",
  "插入到最前": "At the beginning",
  "插入到最後": "At the end",
  "⊕ 開啟來源檔案": "⊕ Open source files",
  "✓ 全選來源頁": "✓ Select all source pages",
  "或直接拖曳右側縮圖到左側": "Or drag source thumbnails to the left",
  "＋ 插入到主 PDF": "＋ Insert into main PDF",
  "將右側選取的複數頁合併為左側單一頁面": "Stack the selected source pages into one main page",
  "⧉ 合併選取頁為一頁": "⧉ Combine into one page",
  "主 PDF：": "Main PDF: ",
  "來源：": "Source: ",
  "未載入": "Not loaded",
  "就緒": "Ready",
  "確認": "Confirm",
  "確定": "OK",
  "取消": "Cancel",
  "蓋章編輯": "Stamp editor",
  "⊕ 載入圖片 / PDF 印章": "⊕ Load image / PDF stamp",
  "水平翻轉": "Flip horizontally",
  "垂直翻轉": "Flip vertically",
  "裁切": "Crop",
  "重設裁切": "Reset crop",
  "✕ 刪除印章": "✕ Delete stamp",
  "拖曳移動，拉四角等比例縮放；裁切模式可拖曳橘色框或四角": "Drag to move; resize with corner handles. In crop mode, drag the orange box or its corners.",
  "完成": "Done",
  "處理中...": "Processing...",
  "無法顯示": "Preview unavailable",
  "已復原": "Undone",
  "↩ 已復原上一步": "↩ Last action undone",
  "可復原 {0} 步（Ctrl+Z）": "{0} undo steps (Ctrl+Z)",
  "載入主 PDF 中...": "Loading main PDF...",
  "讀取 PDF...": "Reading PDF...",
  "讀取頁面 {0}/{1}": "Reading page {0}/{1}",
  "已載入：{0}（{1} 頁）": "Loaded: {0} ({1} pages)",
  "無法讀取 PDF：": "Cannot read PDF: ",
  "載入失敗": "Load failed",
  "DOCX 不支援與 PDF / 圖片同時批次載入。\n請單獨選擇 DOCX，或只選 PDF / 圖片。": "DOCX cannot be loaded in the same batch as PDFs or images.\nSelect a DOCX separately, or select only PDFs / images.",
  "{0} 個檔案": "{0} files",
  "載入來源中...": "Loading source files...",
  "讀取檔案...": "Reading files...",
  "來源已載入：{0}（{1} 頁）": "Source loaded: {0} ({1} pages)",
  "載入失敗：": "Load failed: ",
  "{0} 第 {1}/{2} 頁": "{0}: page {1}/{2}",
  "mammoth 函式庫未載入，請確認網路後重新整理。": "Mammoth is not loaded. Check your connection and reload.",
  "解析 DOCX...": "Parsing DOCX...",
  "DOCX 解析失敗（僅支援 .docx）\n": "DOCX parsing failed (only .docx is supported).\n",
  "排版中...": "Laying out document...",
  "DOCX 內容為空": "The DOCX document is empty.",
  "建立預覽...": "Creating preview...",
  "偵測分頁...": "Detecting page breaks...",
  "共 {0} 頁，截圖中...": "Rendering {0} pages...",
  "截圖第 {0}/{1} 頁...": "Rendering page {0}/{1}...",
  "第 {0} 頁截圖失敗": "Failed to render page {0}",
  "截圖失敗，請確認瀏覽器允許 iframe 操作。": "Rendering failed. Check that your browser allows iframe operations.",
  "DOCX 截圖失敗": "DOCX rendering failed",
  "請先在左側選取一頁": "Select one main page first.",
  "蓋章支援 PNG / JPG 圖片或 PDF 檔。": "Stamps support PNG / JPG images or PDF files.",
  "已加入印章：{0}": "Stamp added: {0}",
  "選擇 PDF 印章頁": "Choose a PDF stamp page",
  "此 PDF 共有 {0} 頁，請輸入要作為印章的頁碼": "This PDF has {0} pages. Enter the page to use as a stamp.",
  "例：1": "Example: 1",
  "已加入 PDF 印章：{0}": "PDF stamp added: {0}",
  "完成裁切": "Apply crop",
  "已重設印章裁切": "Stamp crop reset",
  "已刪除印章": "Stamp deleted",
  "渲染中…": "Rendering…",
  "第 {0} 頁": "Page {0}",
  "由右側來源插入": "Inserted from source",
  "本頁有 {0} 個印章": "{0} stamps on this page",
  "逆時針 90°": "Rotate 90° counterclockwise",
  "順時針 90°": "Rotate 90° clockwise",
  "頁面已移至第 {0} 頁": "Moved to page {0}",
  "已移動 {0} 頁": "Moved {0} pages",
  "新文件.pdf": "new-document.pdf",
  "已插入 1 頁到第 {0} 頁": "Inserted 1 page at position {0}",
  "已插入 {0} 頁，自第 {1} 頁開始": "Inserted {0} pages starting at position {1}",
  "＋ 已插入（Ctrl+Z 可復原）": "＋ Inserted (Ctrl+Z to undo)",
  "＋ 已插入 {0} 頁（Ctrl+Z 可復原）": "＋ Inserted {0} pages (Ctrl+Z to undo)",
  "來源已全選 {0} 頁": "Selected all {0} source pages",
  "主 PDF：{0}": "Main PDF: {0}",
  "{0} 頁": "{0} pages",
  "{0} ({1}頁)": "{0} ({1} pages)",
  "來源：{0}": "Source: {0}",
  "已選 {0} 頁": "{0} pages selected",
  "{0}：已選 {1} 頁": "{0}: {1} pages selected",
  "頁碼範圍選取": "Select a page range",
  "輸入頁碼或範圍，以逗號分隔（共 {0} 頁）": "Enter page numbers or ranges, separated by commas ({0} pages total).",
  "例：1-5, 8, 10-12": "Example: 1-5, 8, 10-12",
  "⚠ 格式無法解析或無符合頁碼": "⚠ Invalid format or no matching pages",
  "範圍選取": "Range selection",
  "請先選取要刪除的頁面": "Select pages to delete first.",
  "不能刪除全部頁面，至少保留一頁": "Keep at least one page; you cannot delete them all.",
  "刪除確認": "Confirm deletion",
  "確定要刪除第 {0} 頁嗎？": "Delete page {0}?",
  "確定要刪除選取的 {0} 頁嗎？": "Delete the {0} selected pages?",
  "已刪除 {0} 頁": "Deleted {0} pages",
  "✕ 已刪除 {0} 頁（Ctrl+Z 可復原）": "✕ Deleted {0} pages (Ctrl+Z to undo)",
  "請先在右側選取要插入的頁面": "Select source pages to insert first.",
  "已插入 {0} 頁到第 {1} 頁": "Inserted {0} pages at position {1}",
  "＋ 插入 {0} 頁（Ctrl+Z 可復原）": "＋ Inserted {0} pages (Ctrl+Z to undo)",
  "旋轉中...": "Rotating...",
  "旋轉失敗：無法取得頁面圖像": "Rotation failed: page image unavailable",
  "第 {0} 頁已旋轉": "Page {0} rotated",
  "請選取 2 頁以上才能合併": "Select at least two source pages to combine.",
  "合併中...": "Combining...",
  "取消合併": "Cancel combine",
  "檢查尺寸 {0} / {1}": "Checking dimensions {0} / {1}",
  "已取消合併，文件與選取範圍已保留。": "Combine cancelled. Documents and selections were preserved.",
  "無法讀取來源第 {0} 頁。請確認頁面可以開啟後再合併。": "Cannot read source page {0}. Check that it opens before combining.",
  "無法合併為長頁。請減少選取頁數後重試。": "Could not combine these pages. Select fewer pages and try again.",
  "長頁超出尺寸或記憶體預算。請先合併依點選順序的前 {0} 頁，再分批處理其餘頁面。": "This page exceeds the size or memory limit. Combine the first {0} pages in selection order, then work in smaller groups.",
  "長頁超出尺寸或記憶體預算。請先縮小或裁切來源，或改用「插入到主 PDF」保留分頁。": "This page exceeds the size or memory limit. Resize or crop the source, or use Insert into main PDF to keep separate pages.",
  "渲染來源頁面...": "Rendering source pages...",
  "渲染第 {0} / {1} 頁...": "Rendering page {0} / {1}...",
  "合成畫面...": "Compositing pages...",
  "合併頁面": "Combined page",
  "合併頁面.pdf": "combined-pages.pdf",
  "已合併 {0} 頁為一頁": "Combined {0} pages into one",
  "沒有可儲存的頁面": "There are no pages to save.",
  "準備輸出 PDF...": "Preparing PDF export...",
  "輸出中...": "Exporting...",
  "合成第 {0}/{1} 頁...": "Assembling page {0}/{1}...",
  "寫入檔案...": "Writing file...",
  "已輸出：{0}（{1} 頁）": "Exported: {0} ({1} pages)",
  "⤓ 已儲存 {0}": "⤓ Saved {0}",
  "輸出失敗：": "Export failed: ",
  "輸出失敗": "Export failed",
  "個別分頁存檔": "Export individual pages",
  "輸入檔名前綴，將輸出 {0} 個 PDF 並打包為 ZIP": "Enter a filename prefix to export {0} PDFs in a ZIP archive.",
  "準備個別分頁...": "Preparing individual pages...",
  "個別分頁輸出中...": "Exporting individual pages...",
  "建立第 {0}/{1} 頁 PDF...": "Creating PDF {0}/{1}...",
  "打包 ZIP...": "Creating ZIP archive...",
  "已輸出：{0}（{1} 個 PDF）": "Exported: {0} ({1} PDFs)",
  "個別分頁輸出失敗：": "Individual-page export failed: ",
  "標準": "Standard",
  "1.5 倍": "1.5×",
  "2 倍": "2×",
  "⌕ 縮圖：{0}": "⌕ Thumbnails: {0}",
  "縮圖切換至 {0}，重新渲染中…": "Thumbnail size: {0}; rendering…",
  "已重設左右比例": "Panel widths reset",
  "免費使用條款 / Terms": "Free-use terms",
  "第三方授權": "Third-party licenses",
  "關閉": "Close"
};
  let language = 'zh-TW';
  try { if (localStorage.getItem('pdf-manager.language') === 'en') language = 'en'; } catch (_) {}
  const staticText = [], staticAttrs = [], rendered = new Map();
  function text(key, ...values) {
    const template = language === 'en' ? (en[key] ?? key) : key;
    const result = template.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)] ?? ''));
    rendered.set(result, { key, values });
    if (rendered.size > 500) rendered.delete(rendered.keys().next().value);
    return result;
  }
  function template(parts, ...values) {
    return text(parts.reduce((key, part, i) => key + (i ? '{' + (i - 1) + '}' : '') + part, ''), ...values);
  }
  function rememberStatic(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('script,style,pre,iframe,#docx-iframe-wrap')) continue;
      const key = node.textContent.trim();
      if (Object.hasOwn(en, key)) staticText.push({ node, key });
    }
    root.querySelectorAll('[title],[aria-label]').forEach(el => {
      for (const attr of ['title', 'aria-label']) {
        const key = el.getAttribute(attr);
        if (key && Object.hasOwn(en, key)) staticAttrs.push({ el, attr, key });
      }
    });
  }
  function setLanguage(value, persist = true) {
    // Remember only application-generated transient strings, not input values.
    const messages = [...document.querySelectorAll('#modal-title,#modal-msg,#progress-text,#toast,.thumb-placeholder')]
      .map(el => ({ el, message: rendered.get(el.textContent) }));
    const input = document.getElementById('modal-input');
    const placeholder = rendered.get(input?.placeholder);
    language = value === 'en' ? 'en' : 'zh-TW';
    document.documentElement.lang = language;
    document.title = text('PDF 頁面編輯器') + ' · FloofyFox';
    if (persist) { try { localStorage.setItem('pdf-manager.language', language); } catch (_) {} }
    for (const { node, key } of staticText) if (node.isConnected) node.textContent = text(key);
    for (const { el, attr, key } of staticAttrs) if (el.isConnected) el.setAttribute(attr, text(key));
    for (const { el, message } of messages) if (message) el.textContent = text(message.key, ...message.values);
    if (placeholder) input.placeholder = text(placeholder.key, ...placeholder.values);
    document.getElementById('language-select').value = language;
    refreshInterfaceLanguage();
  }
  document.addEventListener('DOMContentLoaded', () => {
    rememberStatic(document.body);
    setLanguage(language, false);
    document.getElementById('language-select').addEventListener('change', e => setLanguage(e.target.value));
  });
  return { text, template, setLanguage, get language() { return language; } };
})();
const t = I18N.text;
const tr = I18N.template;
