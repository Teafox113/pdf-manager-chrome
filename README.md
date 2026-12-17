# Vulpedit PDF Page Editor

**[在 Chrome 線上應用程式商店免費安裝 →](https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf)**　 ·　[隱私政策](https://teafox113.github.io/pdf-manager-chrome-policy/privacy-policy.html)　 ·　[使用條款](LICENSE.txt)

Vulpedit 是 FloofyFox 製作的離線 PDF 頁面編輯器。拖曳縮圖就能整理頁面，把另一份文件中的幾頁插入目前的 PDF，再另存成一份新檔。安裝後第一次開啟就能離線使用，無須登入，文件留在你的裝置。

[Install Vulpedit from the Chrome Web Store](https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf) · Free, offline PDF editing in English and Traditional Chinese. No account or document uploads.

## 開始使用

1. 在電腦版 Chrome 開啟[商店頁面](https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf)，點選「加到 Chrome」並確認安裝。
2. 在 Chrome 工具列點選拼圖圖示，開啟 **Vulpedit PDF Page Editor**。常用時可將它固定在工具列。
3. 拖入 PDF，拖曳縮圖調整順序，或雙擊頁面進入單頁編輯。按「完成」回到工作區，再按「另存新檔」下載副本。

> 請在關閉分頁前另存新檔。編輯器沒有自動儲存或當機復原功能。

## 可以做什麼

- **整理頁面**　插入、刪除、旋轉、排序、裁切、合併或統一頁面尺寸。
- **編輯單頁**　加入文字、圖片、表格、圖形及印章，也能批次蓋章。
- **匯出文件**　另存整份 PDF、指定頁、分頁 ZIP 或 JPEG 圖片。

## 版本與支援

安裝與更新請以 Chrome 商店顯示的版本為準。GitHub 上的功能可能較早提供。

[0.3.19 更新說明](store/release-notes-0.3.19.txt) 包括離線繁中與英文 OCR、相容原文的即時排版預覽，以及部分表格內的文字重排。OCR 結果可供校對及複製，不會自動加入 PDF。原文修改仍在開發中，支援程度依文件而異。

遇到問題請聯絡 [FloofyFox](mailto:floofyfox03@gmail.com)，附上 Chrome 版本、擴充功能版本與重現步驟。請勿在公開討論中上傳私人文件、未遮蔽的截圖或個人資料。

## 隱私與授權

文件、字型及 OCR 在裝置上處理。剪貼簿按鈕會在操作時請求選用權限，也可以使用 Ctrl+V。詳見[公開隱私政策](https://teafox113.github.io/pdf-manager-chrome-policy/privacy-policy.html)。

程式碼可公開閱覽，自有部分採[免費專有使用條款](LICENSE.txt)，未採用開源授權。第三方程式庫、字型和 OCR 模型保留各自的授權，詳見[第三方聲明](src/THIRD_PARTY_NOTICES.txt)。

## 原始碼與建置

這個儲存庫從 0.3.19 版開始提供原始碼。使用者可直接從 [Chrome 線上應用程式商店安裝](https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf)。

如需核對套件，可使用 Python 3.10 以上版本在根目錄執行 `python -B vendor-build/ocr/verify.py` 及 `python -B build_extension.py`。建置過程無須下載相依套件。輸出位於 `dist/`。
