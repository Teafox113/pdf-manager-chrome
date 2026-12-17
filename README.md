<h1 align="center">
  <img src="extension/icons/icon128.png" width="40" height="40" align="absmiddle" alt=""> Vulpedit PDF Page Editor
</h1>

<p align="center">
  在 Chrome 裡拖曳、合併、分割 PDF。文件留在你的電腦，安裝後即可離線使用。<br>
  <sub>Organize PDF pages offline in Chrome. No account, no uploads.</sub>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf"><img src="docs/install.svg" width="200" height="44" alt="Add Vulpedit to Chrome"></a><br>
  <a href="https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf"><strong>前往 Chrome 線上應用程式商店免費安裝</strong></a>
</p>

![從右側的《燈塔手記》拖曳一頁到左側《海岸散策》的第 2、3 頁之間，金色直線標示插入位置](docs/insert-page.png)

<p align="center"><sub>從右邊拖入《燈塔手記》，在金線處放開，就能插到第 2 頁之後。</sub></p>

## 從另一份 PDF 插入幾頁

1. 從 Chrome 工具列開啟 **Vulpedit**，把主文件拖到左邊，另一份 PDF 拖到右邊的「來源」。
2. 把想要的頁面拖到左邊。等金線出現在要插入的位置，再放開滑鼠。
3. 要補字或貼圖，雙擊縮圖就能編輯。按「完成」回到工作區，再按 **「另存新檔」** 下載副本。

關閉分頁前記得存檔。Vulpedit 不會自動儲存，也不會把你的文件傳到伺服器。

## 常用操作

| 想做的事 | 怎麼做 |
| --- | --- |
| 只匯出第 2、5、6、7 頁 | 按「指定頁另存」，輸入 `2,5-7`。每頁會各存成一份 PDF，打包為 ZIP。 |
| 把每頁拆成一個 PDF | 按「個別分頁」，輸入檔名前綴，再下載 ZIP。 |
| 在頁面上貼截圖 | 雙擊該頁，按 <kbd>Ctrl</kbd> + <kbd>V</kbd>，再拖到要放的位置。 |
| 每一頁都蓋章 | 開啟「批次蓋章」，固定在同一位置，或框出範圍讓印章在裡面隨機落下。 |
| 把 PDF 轉成圖片 | 在另存選單選 JPEG，指定頁面和解析度。 |

## 掃描頁也能複製文字嗎？

[0.3.19 版](store/release-notes-0.3.19.txt) 加入了繁體中文與英文的離線 OCR。可以辨識整頁，也可以只框一段，逐行校對後再複製。辨識結果不會寫回 PDF。

如果原本就能選字，可在單頁編輯中試試「原文」。相容的文字可以直接反白修改、預覽排版。這項功能仍在開發中，部分字型和表格只能選取或複製。

GitHub 版本可能比商店版早。安裝前可先看[商店頁面](https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf)上的版本號。

<details>
<summary><strong>English · Quick start</strong></summary>

[Install Vulpedit from the Chrome Web Store](https://chromewebstore.google.com/detail/vulpedit-pdf-page-editor/mhobfedjlchnlmacklgifdpdfodelppf) and open it from the extensions menu. Drop your main PDF on the left and another document on the right. Drag a page across and release it at the gold line.

Double-click a page to add text, paste an image or place a stamp. Choose **Done**, then **Save As** before closing the tab. You can also split a PDF into individual pages or export selected pages as JPEG images.

Version 0.3.19 includes offline OCR for Traditional Chinese and English. You can review and copy recognized text. OCR leaves the PDF unchanged. Editing existing PDF text is experimental. The store version may differ from this repository.

</details>

<details>
<summary><strong>從原始碼建置</strong></summary>

本庫從 0.3.19 起提供原始碼。用 Python 3.10 以上版本，在儲存庫根目錄依序執行以下指令。建置不需連網，輸出位於 `dist/`。

```sh
python -B vendor-build/ocr/verify.py
python -B build_extension.py
```

</details>

## 隱私與授權

文件、字型與 OCR 都在本機處理。使用剪貼簿按鈕時，Chrome 可能會詢問讀取權限。也可以直接用鍵盤貼上。

Vulpedit 由 [FloofyFox](mailto:floofyfox03@gmail.com) 維護。自有程式碼可公開閱覽，採[免費專有使用條款](LICENSE.txt)。第三方程式庫、字型與模型各自適用[原授權](src/THIRD_PARTY_NOTICES.txt)。

[隱私政策](https://teafox113.github.io/pdf-manager-chrome-policy/privacy-policy.html) · [聯絡開發者](mailto:floofyfox03@gmail.com)　回報問題請提供版本和操作步驟，請勿附上私人文件或含個資的截圖。

---

[#pdf-editor](https://github.com/topics/pdf-editor) · [#chrome-extension](https://github.com/topics/chrome-extension) · [#pdf-merger](https://github.com/topics/pdf-merger) · [#pdf-splitter](https://github.com/topics/pdf-splitter) · [#offline](https://github.com/topics/offline) · [#pdf-ocr](https://github.com/topics/pdf-ocr)
