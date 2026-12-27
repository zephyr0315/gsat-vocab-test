# 🍎 學測英文喵喵 — iOS（iPhone／iPad）離線 App 部署與學生安裝指南

本套件（`學測英文喵喵_iOS離線PWA與核心網頁包.zip`）已內建完整的 **PWA 離線引擎（`manifest.json` + `sw.js` + Apple 180×180 不透明桌面圖示）**，無需蘋果開發者帳號（省下每年 NT$3,400 年費），只要免費上傳到靜態網頁空間，學生用 iPhone／iPad 的 Safari 點「加入主畫面」，就能當成真正的離線 App 永久使用！

---

## 一、老師如何 3 分鐘免費部署上線（推薦 Cloudflare Pages，完全免寫程式）

### 方案 A：Cloudflare Pages 直接拖曳 ZIP（最快 3 分鐘）
1. 前往 [https://dash.cloudflare.com](https://dash.cloudflare.com) 註冊／登入免費帳號。
2. 左側選單點選 **Workers & Pages** → 點右上角 **建立（Create）** → 切到 **Pages** 分頁 → 選 **上傳資產（Direct Upload）**。
3. 幫專案取一個英文網址名稱（例如 `gsat-vocab-meow`），點 **建立專案**。
4. 直接把 **`學測英文喵喵_iOS離線PWA與核心網頁包.zip`** 整包拖曳進上傳框，等進度條跑完點 **部署網站（Deploy site）**。
5. 完成！立刻取得永久免費的 HTTPS 專屬網址（例如 `https://gsat-vocab-meow.pages.dev`），直接把網址傳到學生 LINE 群組即可！

### 方案 B：GitHub Pages 免費託管（同樣永久免費）
1. 登入 GitHub 建立一個新的公開 Repository（例如 `gsat-vocab-meow`）。
2. 將 `學測英文喵喵_iOS離線PWA與核心網頁包.zip` 解壓縮，把裡面的所有檔案與資料夾（`index.html`、`manifest.json`、`sw.js`、`icons/`、`core/`、`data/`、`styles/`、`tabs/` 等）直接拖曳上傳到倉庫根目錄並 Commit。
3. 到倉庫 **Settings → Pages → Build and deployment**，Branch 選 `main`、資料夾選 `/ (root)` 後按 Save，等約 1 分鐘即可取得 `https://<帳號>.github.io/gsat-vocab-meow/` 網址。

---

## 二、未來如何替換資料庫並自動推播更新給學生

未來新增 116 學測單字題、修正詳解或微調 Level 1–6 詞庫時，**學生完全不用重新安裝**，老師只需做 3 步：
1. **替換資料檔**：將新版 `vocab-level1-6.js` 或 `exam-vocab.js` 覆蓋至 `data/` 資料夾（可用 `tools/` 腳本或交給 Gemini姐姐轉換）。
2. **遞增版本號**：用記事本打開根目錄的 `sw.js`，把第 7 行的版本號加一：
   ```javascript
   // 例如從 v1.0.0 改為 v1.1.0
   const CACHE_VERSION = 'hs-english-vocab-v1.1.0';
   ```
3. **重新上傳部署**：把更新後的資料夾重新壓成 ZIP 上傳至 Cloudflare Pages（建立新部署）或推回 GitHub。
   - 學生下次在有網路時打開「學測英文喵喵」App，背景就會自動下載新題庫，並在頂部跳出 **「🆕 題庫已更新，點擊重新整理套用最新版本」**，點一下立即升級完成！

---

## 三、給學生的 iPhone／iPad 加入主畫面 3 步驟教學（可直接複製貼到 LINE 群組）

> 🐾 **【學測英文喵喵｜iPhone／iPad 免費離線單字 App 安裝教學】**
> 1️⃣ 請務必用蘋果內建的 **Safari 瀏覽器** 打開老師傳的網址（若在 LINE 裡點開，請先點右下角「在預設瀏覽器中開啟」切到 Safari）。
> 2️⃣ 點畫面下方（iPad 在右上角）的 **分享按鈕**（方框＋向上箭頭 ⬆️），往下滑點選 **「加入主畫面」**。
> 3️⃣ 確認名稱顯示「學測英文喵喵」，點右上角 **「新增」** 就完成了！
>
> ✨ **小提醒**：
> - 第一次打開時會在背景把 6,854 個單字與歷屆詞彙題全部存進手機，之後**搭捷運、開飛航模式也能 100% 離線練習**！
> - 匯出練習卷圖片時，點「📤 儲存到照片」選「儲存影像」，或直接**長按預覽圖片**就能存進相簿喔！
