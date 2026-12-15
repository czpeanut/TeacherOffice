# 交接文件與問題回覆（課頁 PageOut／講台 Lectern）

> 本文件供接手協同開發的 Agent 對照程式碼與專案現況使用。  
> 最後更新：2026-12-10（commit `74773fc`）

---

## A. 產品方向與命名

### 1. 產品名稱是否正式從「講台 Lectern」改成「課頁 PageOut」？套件名 `@lectern/*`、`.lectern` 副檔名、CLI 指令 `lectern` 是否也要跟著改，還是刻意保留？
- **對外品牌／UI 名稱**：已正式從「講台 Lectern」改為 **「課頁 PageOut」**（見 `apps/web/src/components/DashboardView.tsx` 與 `WorkspaceView.tsx` 頁首），並搭配使用者提供的青綠色系 Logo（`apps/web/public/logo.jpg`）。
- **內部套件與副檔名**：`@lectern/*` workspace 套件名、`.lectern` 專案資料夾格式、CLI 指令 `lectern` **刻意保留不動**，避免無謂的 monorepo 大規模重構與既有 `.lectern` 相容性破壞。除非未來要對外公開 npm 套件或桌面版註冊新副檔名，否則維持「對外叫課頁 PageOut、內部代號 `@lectern/*`」即可。

### 2. 首頁的定位已經變成「勾選課綱章節，自動排出講義」，跟 `docs/DEV_PLAN.md` 寫的「Word／PowerPoint 替代品」不太一樣。現在的主線是哪一個？DEV_PLAN 還算數嗎？
- **目前主線**：以台灣國高中教師實際備課流程為核心——**「勾選課綱章節 → 挑選 5 種美編版型 → 自動鋪排模組化觀念／圖表／例題 → 編修與題庫抽題補題 → 輸出學生版／教師版 PDF 與一鍵轉教學白板簡報」**。
- **`docs/DEV_PLAN.md` 的定位**：僅作為最初的技術架構藍圖（monorepo 分層、雙版本輸出、Tauri 離線打包等基礎方向仍有效），但**功能優先序與產品 UX 一律以使用者最新對話需求與本交接文件為準**。

### 3. 目前的主力使用者是誰（科目、國中或高中）、用什麼裝置？最近的開發幾乎都集中在數學。
- **主力使用者**：台灣國中、高中補習班與學校教師（涵蓋國七～高三全科：國文、英文、數學、自然理化生、歷史、地理、公民）。
- **使用裝置**：
  - 主要為 **Windows 桌機／筆電**（準備講義、Word 式編輯、PDF 列印、Tauri `.exe`）與 **教室大屏／平板**（白板簡報講課）。
  - **手機版響應式佈局**也已設計完成（`WorkspaceView` 抽屜式目錄、縮放自適應、無水平溢位），確保手機瀏覽與簡單操作可用。
- 近期測試多以數學／理化示範，是因為數學／理化含有最多 KaTeX 公式、SVG 幾何圖表與表格，最容易暴露排版與分頁 edge case；所有功能與 218 單元資料庫皆支援全科。

---

## B. 偏離原本技術選型的原因

### 4. 白板改用 SVG、沒用 Konva，是刻意的決定嗎？iPad 加 Apple Pencil 的手寫延遲實測過了嗎？
- **刻意決定**：`packages/board/src/BoardWorkspace.tsx` 採用純 React + Pointer Events + SVG 渲染，原因是無須額外綁定 Canvas 狀態機，即可直接內嵌 KaTeX DOM、HTML 簡報元件、向量筆跡與幾何工具（直尺／圓規／簡易圖形辨識），且與 16:9 簡報畫布縮放對齊最單純。
- **iPad + Apple Pencil 實測狀態**：**尚未在實機 iPad 上測過手寫延遲**（目前都在 headless Chromium 桌面／手機視口驗證座標與 Ink 繪製）。若後續有高頻率快速書寫延遲，可保留 SVG 匯出結構、將即時筆畫層改為 `<canvas>` overlay 再轉存 SVG。

### 5. 3D 沒用 Three.js，改成自製的投影運算（`packages/solid`）。之後還打算接 Three.js 嗎？GLB／STL 模型載入還要做嗎？
- **原因**：`packages/solid/src/solidMath.ts` + `SolidStudio.tsx` 以輕量 3D 旋轉矩陣與透視投影搭配 SVG 實作，零 bundle 膨脹、支援即時展開圖（net）、截面切割與教學標註，離線與 GitHub Pages 載入速度極快。
- **後續規劃**：目前教學常用多面體（柱體、錐體、正多面體）已足夠；**短期不急著接 Three.js 或 GLB/STL**，除非使用者明確提出「匯入外部 3D 模型（如生物器官／化學分子 GLB）」需求。

### 6. 列印預覽沒用 Paged.js，改成自製分頁（`PrintPreviewModal`、`PaginatedTableView`）。這是最後定案嗎？PDF 的正式輸出管道是瀏覽器的列印功能，還是之後要補 Playwright？
- **這是目前定案**：
  - 編輯器內使用 `HandoutEditor.tsx` 的實時 A4/B4/A5 離散頁面推擠（搭配 `PaginatedTableView` 防止 ProseMirror `TableView` 覆寫 `marginTop`）。
  - 預覽列印（`apps/web/src/components/PrintPreviewModal.tsx`）採用獨立 `iframe` 依實際紙張尺寸與字體量測進行區塊分頁，支援單頁／雙頁並排、縮放與快速跳頁，無 Paged.js 與 Tailwind/KaTeX CSS 衝突風險。
- **PDF 正式輸出管道**：目前 Web 版透過 `window.print()`（瀏覽器「另存為 PDF」）輸出；GitHub Pages 純前端環境無法跑後端 Playwright。未來若需一鍵靜默產出 PDF 檔案，可在 `apps/desktop`（Tauri）或本機 CLI 端接 headless print。

### 7. JSXGraph（動態幾何）、步驟動畫、遮罩揭曉、板書錄製重播，這些是做了一部分還是還沒開始？
- **目前皆尚未實作**（屬於早期藍圖中的進階教學互動功能）。
- 近期已優先完成「講義一鍵轉簡報（自動依觀念／例題拆頁、可勾選是否含觀念內容或練習題）」、「精準 16:9 簡報白板」與「手寫註記」。

---

## C. 資料與內容來源

### 8. `apps/web/public/textbook-modules`（218 個章節）和 `packages/packs/src/oleqsIndex.json` 的內容從哪裡來？版權與授權狀態如何，可以公開部署到 GitHub Pages 嗎？
- `apps/web/public/textbook-modules`（218 個 JSON 模組）：為先前對話依台灣 108 課綱目錄整理並經專案建置／匯入之結構化教學講義模組（概念講解、比較表、SVG/Mermaid 圖示與原創／通用範例題）。
- `packages/packs/src/oleqsIndex.json`：為對應外部題庫 repo `czpeanut/OLE-QS` 的檔案索引清單（只存檔案路徑字串，題目內容於選題時即時抓取）。
- **公開部署注意**：此 repo（`czpeanut/TeacherOffice`）與 `czpeanut/OLE-QS` 目前皆為使用者自己的 GitHub 帳號專案，已直接公開部署於 GitHub Pages。接手者**請勿自行刪除或覆寫 218 個模組 JSON**，若需調整內容格式請保留向下相容。

### 9. `oleqsClient.ts` 連的是哪個外部服務？需要帳號或金鑰嗎？目前能正常連線嗎？
- 連線目標為 GitHub 公開／使用者倉庫 **`czpeanut/OLE-QS`**（`packages/packs/src/oleqsClient.ts`）：
  - 目錄索引優先讀取內建 `oleqsIndex.json`（避免打 GitHub API rate limit）。
  - 讀取單題庫檔案時請求 `https://raw.githubusercontent.com/${repo}/HEAD/${encodedPath}`（YAML 格式）。
- **不需要帳號或 API 金鑰**（只要 `czpeanut/OLE-QS` 為公開可讀取狀態即可正常連線）。

### 10. `curriculumConcepts.ts`（1300 行）是手寫的，還是由某個腳本或資料產生的？如果有產生腳本，放在哪裡？
- 是早期版本人工＋生成式整理寫死的靜態範本陣列（沒有額外外部產生腳本）。
- 目前系統主力已轉向 `apps/web/public/textbook-modules`（透過 `packages/packs/src/modularTextbook.ts` 讀取 218 個 JSON 模組），`curriculumConcepts.ts` 保留作為舊範本／快速插入相容來源。

### 11. Schema 一直維持 v1，是否已經有使用者存了真實資料？日後改資料結構時，需要相容舊資料嗎？
- 目前已在 GitHub Pages 上線供使用者操作測試，資料儲存在瀏覽器 IndexedDB 與本機 `.lectern` 資料夾（`schemaVersion: 1`）。
- **需要維持向下相容**：未來若升級至 v2，請務必保留 v1 讀取與自動遷移（migration）邏輯，避免既有老師存在 IndexedDB 中的講義打不開。

---

## D. 已知問題與進行中的工作

### 12. 最近十幾個 commit 都在修分頁、KaTeX、Mermaid、表格邊界。目前還有哪些已知但沒修好的 bug？可以重現的步驟是什麼？
- 截至 `74773fc`，使用者回報的「`$` / `$$` 殘留」、「舊版 Mermaid 原始碼外露」、「左側欄直式斷字」、「Word 式預覽列印」、「表格跨過編輯器分頁線」皆已修復並以 Playwright 驗證通過。
- **仍需留意／潛在待改善項目**：
  1. **雙欄考卷模式（`twoColumns === true`）**：`HandoutEditor.tsx` 在雙欄模式下目前只做總頁數估算，未對單一題目做跨欄／跨頁推擠。
  2. **超長單一區塊（高度 > 單頁可用高度 `usableH`）**：若單一 `callout` 或超長 `table` 本身超過一整頁高度，編輯器與預覽列印不會自動拆成兩半，僅會順延頁碼（`answer-sheet-table` 在 `PrintPreviewModal` 中有做拆列，一般編輯器內長表格尚無跨頁重複表頭）。
  3. **iPad Apple Pencil 實機手寫延遲**尚未實測。

### 13. 舊版的 Mermaid callout（`renderLegacyMermaid`）是什麼來源的資料？還會繼續產生嗎？
- 來源是早期還沒導入 `Figure`（SVG）節點前，少數將 `flowchart TD ...` 純文字直接塞進 `callout` 段落內的舊範本／舊講義。
- 新的 218 個模組已將圖表統一放在 `visual` / `figure` 節點，不會再新產生這種結構；但為了相容舊資料，`CalloutView`（`TeacherNodes.tsx`）與 `@lectern/print` 皆已內建 `looksLikeMermaidFlowchart` + `mermaidToSvg` 自動轉 SVG，可安全保留。

### 14. 有沒有做到一半、還沒 commit 的工作，或是只存在其他分支、沒合併進 main 的改動？
- **沒有**。`git status` 乾淨，倉庫只有 `main` 分支，所有改動均已 commit 並推送至 `origin/main`（最新為 `74773fc`）。

### 15. 「開啟 Word」、「匯入講義檔」、「開啟本機資料夾」這三個入口，各自的完成度如何？`.docx` 匯入對 MathType 公式的處理做到哪一步？
- **「開啟 Word」（`.docx` / `.doc`）**（`packages/packs/src/docxImport.ts`）：
  - `.docx` 使用 `mammoth.convertToHtml` 保留標題、粗斜底線、清單、表格、圖片並轉為 TipTap 節點。
  - 舊版 `.doc` 使用 `cfb` 讀取 WordDocument stream 擷取純文字（支援 UTF-16LE / Big5）。
  - **MathType / OMML 公式現況**：**尚未支援解析**（`mammoth` 預設會略過 Word OMML `<m:oMath>` 與 OLE MathType 物件；若為圖片形式公式可匯入為 `<img>`）。此為後續高價值待補功能。
- **「匯入講義檔」**：可匯入標準 `.json` / `.lectern` 講義檔案並寫入專案章節。
- **「開啟本機資料夾」**（`apps/web/src/App.tsx`）：使用瀏覽器 File System Access API（`showDirectoryPicker`）搭配 `BrowserFsAdapter` 讀寫本機 `.lectern` 專案資料夾；需 Chrome / Edge 支援，Safari / Firefox 則退回 IndexedDB 模式。

---

## E. 建置、部署與流程

### 16. 剛 clone 下來時，`pnpm typecheck` 和 `pnpm test` 會因為還沒產生 `dist/` 而失敗。CI 實際上能通過嗎？平常是先 build 再檢查嗎？
- **CI 現況**：`.github/workflows/ci.yml` 目前直接先跑 `pnpm typecheck` 再跑 `pnpm build`，因此**在 clean checkout 上會失敗**（最近兩次 `CI` workflow 皆因此 fail，反觀 `pages.yml` 與 `desktop.yml` 因先執行 `pnpm --filter "./packages/*" build` 而全數通過）。
- **日常與建議流程**：
  - 平常開發驗證指令一律先建置套件：
    ```bash
    pnpm --filter "./packages/*" build && pnpm --filter @lectern/web build && pnpm lint && pnpm test
    ```
  - **建議接手者優先修正**：在 `ci.yml` 的 `pnpm typecheck` 前加上 `pnpm --filter "./packages/*" build`（或在根目錄 `package.json` 調整 script）。

### 17. GitHub Pages 和 Windows `.exe` 的自動建置現在正常嗎？正式網址在哪裡？`.exe` 有實際發給使用者用嗎？
- **GitHub Pages（`pages.yml`）**：**正常綠燈**。正式網址為 `https://czpeanut.github.io/TeacherOffice/`（依 repo `czpeanut/TeacherOffice` 與 `vite.config.ts` base 設定）。
- **Windows `.exe`（`desktop.yml`）**：**正常綠燈**（每次 push `main` 皆會成功編譯 Tauri NSIS 安裝檔上傳為 workflow artifact），但目前使用者主要透過網頁版（GitHub Pages）測試與回報操作截圖，尚未全面正式發布桌面版安裝包。

### 18. `apps/web/tsconfig.tsbuildinfo` 進了版控，是不小心的嗎？
- 是不小心被 commit 進去的（`.gitignore` 尚未忽略 `*.tsbuildinfo`）。建議接手者可順手 `git rm --cached apps/web/tsconfig.tsbuildinfo` 並在 `.gitignore` 補上 `*.tsbuildinfo`。

### 19. `packages/math/src/mermaidToSvg.ts` 和 `packages/packs/src/mermaidToSvg.ts` 內容完全相同，哪一份才是正本？
- **`packages/math/src/mermaidToSvg.ts` 是正本**（透過 `@lectern/math` 對外匯出 `looksLikeMermaidFlowchart` 與 `mermaidToSvg`）。
- `packages/packs/src/mermaidToSvg.ts` 是先前為了避免跨套件編譯時序問題留下的重複檔，建議後續統一改為從 `@lectern/math` 匯入並移除重複份。

### 20. 有沒有沒寫進 `CLAUDE.md` 的使用者偏好或約定？例如 UI 一律直角（0px 圓角）、品牌色、圖示風格、commit 訊息格式、是否直接推到 main。
以下是使用者在多次迭代中明確要求的規範，接手務必遵守：
1. **UI 幾何風格**：**全域一律直角（`border-radius: 0px`）**，不喜歡圓角；搭配細微漸變動畫／轉場動畫，載入時使用「滾動三角形」loader（`RollingTriangleLoader`）。
2. **品牌配色與圖示**：依使用者提供的 Logo 配色（深青綠 `teal/emerald-900` 為主色、高對比黑白印刷風格），**禁止使用 Emoji**，所有圖示一律使用搭配配色的**單色扁平 SVG / Lucide icon**。
3. **版型與排版原則**：
   - 5 種講義美編版型（補習班經典、雜誌編輯、筆記便利貼、現代教科書、極簡學術）必須呈現真正的排版結構差異，不能只是換色。
   - **絕對不能跨頁切斷同一元件**（標題、題目、表格、圖表），編輯器與預覽列印都必須一頁一頁清楚分開（類似 Word 預覽列印）。
   - 所有數學公式（含標題、選項、圖表 caption、詳解簡答）必須正確渲染 KaTeX，不可外露 `$` / `$$`。
4. **開發與交付流程**：
   - 使用 **繁體中文（台灣教育用語）** 回覆，名詞需準確（如「教材」而非誤字、「講義編排」等）。
   - 目前直接 commit 並推送至 `main`（Conventional Commits 格式，如 `feat:` / `fix:`），每次推送後須確認 `Deploy Web App to GitHub Pages` 綠燈通過，重要 UI 改動建議用 Playwright 實際截圖檢查。

---

## F. 優先順序

### 21. 你認為接下來最該做的三件事是什麼？使用者最近提過、但還沒做的需求有哪些？
**建議最優先的三件事**：
1. **修正 `.github/workflows/ci.yml` 與清理技術債**：在 `ci.yml` 補上 `pnpm --filter "./packages/*" build` 讓 CI 恢復綠燈、移除重複的 `packages/packs/src/mermaidToSvg.ts`、將 `*.tsbuildinfo` 加入 `.gitignore`。
2. **強化 `.docx` Word 匯入的公式解析（OMML / MathType）**：許多台灣老師手邊都有大量含 Word 方程式或 MathType 的舊講義，目前 `mammoth` 會跳過 `<m:oMath>`，若能直接解析 `.docx` XML 中的 OMML 轉為 LaTeX `$...$`，實用價值極高。
3. **雙欄考卷分頁與一般長表格跨頁拆列**：目前單欄講義與「獨立簡答表」已有完整分頁，但若老師切換成「雙欄考卷（`exam-a4` / `exam-b4`）」或插入超過一頁的長表格，仍需補齊跨欄／拆列並重複表頭的支援。

**使用者過去提過但尚未實作的需求**：
- iPad + Apple Pencil 實機手寫延遲壓測與調校。
- 動態幾何（JSXGraph）、步驟動畫、遮罩揭曉、板書錄製重播。

---

## LOG

> 格式與代碼定義見 `CLAUDE.md`「Agent 交接協定」。最新在最前，一筆一行。代號：A1 前任 Agent、A2 現任 Agent。

```json
[
{"t":"2026-12-15T10:00:00+08:00","a":"A2","c":"3982281","i":[["D","apps/web/public/textbook-modules/modules","高中模組v10匯入:SVG 177→385,沿用584題answer_md"],["D","packages/math/src/svgIds.ts","scopeSvgIds:內嵌SVG id加前綴,修clip_n撞名空白"],["D","apps/web/public/textbook-modules/modules","修2張SVG未轉義<"],["X","docs/v7-missing-figures.md","v10已補齊v7缺圖,清單僅供歷史參考"],["T","-","3概念仍無附圖:Σ、首數尾數、餘式定理"]]},
{"t":"2026-12-13T15:49:00+08:00","a":"A1","c":"pending","i":[["D","deploy/pageout/functions/ai-plan/index.ts","新增 Supabase Edge Function ai-plan（Gemini Flash-Lite 結構化輸出組卷規格）"],["D","apps/web/src/cloud/aiPlanner.ts","自然語言規劃器：優先呼叫 ai-plan Edge Function，離線／未部署時切換本機關鍵字備援"],["D","apps/web/src/components/AiPromptPlannerBar.tsx","首頁一句話 AI 規劃列＋可編輯規格確認卡（類型/標題/對象/版型/章節/題數/難度/避重）"],["D","apps/web/src/App.tsx","掛載 AiPromptPlannerBar 並支援 avoidPracticed 排除已練習題目"],["T","deploy/pageout/functions/ai-plan","待於 Supabase 設定 GEMINI_API_KEY 並執行 supabase functions deploy ai-plan"]]},
{"t":"2026-12-13T15:07:00+08:00","a":"A1","c":"07cce2c","i":[["D","apps/web/src/App.tsx","首頁新增講義／考卷上方加入施測對象選單（可選不指定、快速新增、管理）"],["D","apps/web/src/components/AudienceManagerModal.tsx","施測對象管理視窗：新增、選用、重新命名（同步既有專案）、刪除、不選擇對象"],["D","apps/web/src/practice/usePracticeHistory.ts","localStorage 儲存施測對象清單並合併專案紀錄；renameAudienceEverywhere／deleteAudienceEverywhere"],["D","apps/web/src/components/CreateProjectModal.tsx","出卷精靈預帶首頁選定的施測對象，並支援一鍵清除為不選擇對象"]]},
{"t":"2026-12-13T12:00:00+08:00","a":"A2","c":"3a92034","i":[["D","apps/web/public/textbook-modules","高中觀念模組v7：125更新＋26節＋13延伸"],["D","apps/web/public/textbook-modules/curriculum/index.json","索引274節，舊6延伸保留"],["D","packages/packs/src/textbookAnswers.test.ts","範例answer_md 951題，426題新寫"],["T","-","老師抽查v7新寫答案"],["X","-","v7部分模組標準化為3觀念3範例5練習"]]},
{"t":"2026-12-13T10:20:00+08:00","a":"A2","c":"6b88d8a","i":[["D","apps/web/public/textbook-modules","高中模組v3.1：新增36節＋3課外補充，共257模組"],["D","apps/web/public/textbook-modules","全庫遷移：prerequisite_notes、course_type、子項ID、alt_text"],["D","packages/packs/src/textbookAnswers.test.ts","新增167題answer_md，全庫827題"],["D","apps/web/src/components/CreateProjectModal.tsx","顯示選修類型；各節下可勾課外補充"],["X","-","上傳遷移腳本缺prerequisites時會KeyError，已以修正版執行"],["X","apps/web/public/textbook-modules","JSON維持CRLF；子項ID已重編"]]},
{"t":"2026-12-12T23:55:00+08:00","a":"A2","c":"98a5c42","i":[["D","apps/web/src/components/ScopedQuestionPickerDrawer.tsx","抽屜依課本章節標題自動對應段考章節、記憶出版社"],["D","apps/web/src/components/WorkspaceView.tsx","上方題庫抽題改開雲端抽屜；GitHub面板移除→個人題庫"],["D","packages/editor/src/extensions/TeacherNodes.tsx","figure圖片拖曳／預設寬度調整imageWidth"],["D","packages/model/src/schema/project.ts","schema v6：audience、bankUnitIds、題目sourceRef/qtype"],["D","packages/packs/src/practiceHistory.ts","班級練習紀錄彙整；精靈與抽屜提示、未練習/重複練習篩選"],["D","pageout.beta_allow","richardchen10345@gmail.com 加入白名單"],["X","-","練習紀錄只記班級，不記學生；個別學生需另議"],["T","-","已練習篩選僅作用於已載入頁；舊考卷無sourceRef不計入"]]},
{"t":"2026-12-12T16:40+08:00","a":"A2","c":"df31544","i":[["D","scripts/oleqs/upload-bank.mjs","Supabase 題庫上傳完成 2462 章節／151178 題／24995 圖"],["T","-","使用者登入實測組卷與自選題附圖 #1"],["T","-","撤銷上傳用 Secret key，改用 GitHub Secrets 同步 #2"]]},
{"t":"2026-12-12T15:10+08:00","a":"A2","c":"58ee594","i":[["D","deploy/pageout/migrations/003_beta.sql","內測白名單 beta_allow，既有老師自動列入"],["D","deploy/pageout/policies.sql","beta_allowed 納入 current_teacher_id、teacher、bank 函式"],["D","apps/web/src/cloud/CloudPanel.tsx","名單外帳號顯示開發中暫未開放"],["X","deploy/pageout","套用順序：003_beta.sql 再 policies.sql"],["X","-","名單維護：SQL Editor insert/delete pageout.beta_allow"],["T","deploy/pageout","使用者套用 003_beta.sql 與 policies.sql #1"],["W","scripts/oleqs/upload-bank.mjs","段考題庫上傳 Supabase 進行中"]]},
{"t":"2026-12-12T13:40+08:00","a":"A2","c":"c1311d2","i":[["D","deploy/pageout/migrations/002_bank.sql","段考題庫表 bank_unit/question/usage/grant/meta"],["D","deploy/pageout/policies.sql","bank_index/pick/browse 函式、每日上限、附圖授權 48h"],["D","scripts/oleqs/upload-bank.mjs","service role 上傳題庫與附圖，批次替換"],["D",".github/workflows/oleqs-sync.yml","手動同步：快照→附圖→Supabase"],["D","apps/web/src/cloud/bankSource.ts","前端經 RPC 取題，精靈與抽屜需登入"],["D","packages/model/src/schema/version.ts","schema v5：figure imageWidth"],["X","apps/web/public/oleqs","已刪除；git 歷史仍含舊檔，未改寫歷史"],["T","deploy/pageout","使用者套用 002_bank.sql 與 policies.sql #1"],["T",".github/workflows/oleqs-sync.yml","使用者設 Secrets 後執行同步 #2"],["X","-","答案來源 v 只存資料表，函式不回傳"]]},
{"t":"2026-12-12T10:50+08:00","a":"A2","c":"c7bedae","i":[["D","packages/packs/src/oleqsBank.ts","移除使用端答案來源標註（AI 判讀／原卷）"],["X","-","答案來源屬製作端資訊，不得顯示於 UI、標籤、詳解"]]},
{"t":"2026-12-12T10:20+08:00","a":"A2","c":"1fadcd7","i":[["D","scripts/oleqs/build-bank.mjs","OLE-QS 快照→章節題庫 126806 題／2425 章節（J 2026-11-08 匯出）"],["D","apps/web/public/oleqs","manifest＋index/{J7..S12}＋units/<id>.json，約 63MB 未 precache"],["D","apps/web/src/components/CreateProjectModal.tsx","考卷精靈歷屆段考題來源：科目／版本／章節、預設題數"],["D","apps/web/src/components/ScopedQuestionPickerDrawer.tsx","自選題抽屜改章節題庫，分科 chip、分批顯示 40 題"],["D","packages/packs/src/modularTextbook.ts","題幹 u/b/i/br 行內標記與 markdown 表格轉節點"],["X","scripts/oleqs/build-bank.mjs","更新：pnpm oleqs:build <ole-qs 路徑> 後提交"],["X","-","排除附圖題、題組、未採信答案、提及附圖題幹"],["T","-","附圖題需 OLEQS_SITE_CODE 圖片授權 #1"],["T","-","題組（group_id）閱讀題支援 #2"],["T","apps/web/src/components/QuestionBankPanel.tsx","舊 YAML 題庫面板待改用章節題庫 #3"],["X","-","EXE 與 repo 體積增加約 63MB"]]},
{"t":"2026-12-12T08:10+08:00","a":"A2","c":"9b792f6","i":[["D","apps/web/public/textbook-modules/modules","660 題例題新增人工簡答 answer_md（選填欄位）"],["D","packages/packs/src/modularTextbook.ts","shortAnswer 優先 answer_md，缺則 deriveShortAnswer"],["D","packages/packs/src/textbookAnswers.test.ts","測試：例題簡答齊全、$ 成對、answer_md 優先"],["X","apps/web/public/textbook-modules/modules","新增例題須附 answer_md，否則測試失敗"],["X","-","既有文件簡答不回填，需重新建立講義"]]},
{"t":"2026-12-12T01:30+08:00","a":"A2","c":"9058ae9","i":[["D","packages/packs/src/modularTextbook.ts","deriveShortAnswer：例題簡答自動推導，支援 (1)／1. 小題"],["D","packages/packs/src/modularTextbook.ts","講義例題／練習詳解預設 showDetail false；includeExerciseDetail 才展開"],["D","packages/editor/src/extensions/TeacherNodes.tsx","學生版以 invisible 保留詳解／作答空間／填充版面，教學版頁數題位一致"],["X","-","edition_check：講義 11/11 頁、考卷 1/1 頁，差異區塊 0"],["X","-","簡答推導約 65% 例題成功，其餘留空待教師填寫"]]},
{"t":"2026-12-12T00:40+08:00","a":"A2","c":"4e171a1","i":[["D","packages/editor/src/extensions/examViews.tsx","考卷版面：CSS counter 題號、（　）作答括號、浮動工具列不佔版面"],["D","packages/editor/src/themePresets.ts","EXAM_STYLE_THEMES：考卷版面下 5 個 styleTheme 對應 5 款考卷"],["D","packages/model/src/schema/project.ts","schema v4：exam-single；isExamLayout／isTwoColumnLayout"],["D","packages/model/src/schema/chapter.ts","solution.showDetail、figure.mermaidCode"],["D","packages/packs/src/modularTextbook.ts","pickExamExercises：題型題數、章節排除題型、選項欄數自動"],["D","packages/math/src/mermaidToSvg.ts","流程圖預設由左到右 SOP 折線；邊標籤去引號；依寬度斷行"],["D","packages/print/src/layout.ts","pageStart：titleBar 一律從新頁開始"],["X","packages/editor/src/extensions/TeacherNodes.tsx","舊資料 solution 無 showDetail 時仍顯示詳解"],["X","apps/web/public/style-previews","exam-*.jpg 取自國八數學 1-1／1-2／2-1、A4 單欄"],["T","apps/web/src/components/PrintPreviewModal.tsx","iframe 舊路徑（獨立簡答表）未支援 pageStart"]]},
{"t":"2026-12-12T00:10+08:00","a":"A2","c":"2258a10","i":[["D","apps/web/src/components/CreateProjectModal.tsx","新增講義／考卷步驟式精靈：手工／自動輔助"],["D","packages/packs/src/modularTextbook.ts","buildAssistedHandoutContent、buildAssistedExamContent（依題型分大題）"],["D","apps/web/public/style-previews","5 款講義樣式與 A4／B4 考卷預覽圖"],["D","apps/web/src/App.tsx","首頁移除副標小字；新增講義／考卷兩大按鈕"],["X","apps/web/public/style-previews","預覽圖取自國八數學 1-1 列印預覽第 1 頁；改樣式需重拍"],["T","-","Google 登入顯示名稱改為網域：使用者註冊完成後再做"]]},
{"t":"2026-12-11T23:40+08:00","a":"A2","c":"4256fa3","i":[["D","packages/cloud","P1：CloudBackend 介面、PageoutSync、Supabase 實作、記憶體後端測試"],["D","apps/web/src/cloud/CloudPanel.tsx","雲端備份面板：Google 登入、同意條款、上傳／下載／刪除"],["D","apps/web/public/legal","使用條款與隱私權政策 2026-12-v1"],["D","deploy/pageout","已由使用者套用至 Supabase；9 表 RLS 全開；pageout 已開放"],["X","apps/web/src/cloud/useCloud.ts","公開金鑰寫在程式內；@lectern/cloud 延遲載入"],["X","packages/cloud/src/sync.ts","圖片 ≥1KB 抽出存 Storage；板書錄音不上傳"],["T","-","使用者實機 Google 登入與上傳驗證"],["T","packages/cloud","P2 背景自動同步；P3 考卷紀錄 exam／exam_question"]]},
{"t":"2026-12-11T15:10+08:00","a":"A2","c":"2f24417","i":[["D","deploy/pageout/migrations/001_init.sql","pageout 結構：teacher/project/chapter/board/exam/exam_question/bank_item/asset"],["D","deploy/pageout/policies.sql","RLS 本人限定；防塞入他人專案／考卷；bucket 依資料夾隔離"],["D","deploy/pageout/export.sh","搬出：純資料＋帳號對照＋圖片＋筆數"],["D","deploy/pageout/test/run-local.sh","本機 PG 驗證 RLS 與搬出演練；CI job pageout-db"],["A","docs/CLOUD_PLAN.md","#13 考卷紀錄預設開；含高中；無學校管理者"],["B","-","待使用者於 Supabase 套用 SQL、開 Google 登入、給 anon key"],["T","packages/cloud","P1 登入與手動上傳／下載"]]},
{"t":"2026-12-11T10:30+08:00","a":"A2","c":"7851aa3","i":[["D","docs/CLOUD_PLAN.md","雲端方案草案：共用 OLE-QS Supabase、pageout 結構"],["X","docs/CLOUD_PLAN.md","#3 可搬出規則：不跨結構外鍵、UUID、SQL 進版控"],["X","-","前端僅用 anon key；service role 不得出現於課頁"],["T","deploy/pageout","P0 migrations、policies、搬出腳本"],["B","-","待使用者開 Supabase Google 登入、提供 anon key"],["Q","docs/CLOUD_PLAN.md","#13 考卷紀錄預設開或關、是否含高中、學校管理者"]]},
{"t":"2026-12-11T01:10+08:00","a":"A2","c":"27fea13","i":[["D","packages/board/src/lessonRecording.ts","方案 C 板書錄音：頁面差異事件＋麥克風，App 內同步重播"],["D","packages/board/src/LessonControls.tsx","錄板書按鈕、錄音清單、重播列（拖曳／變速）"],["D","apps/web/src/components/WorkspaceView.tsx","錄音存專案資產 lesson-<id>.json／音訊"],["X","packages/model/src/schema/project.ts","CURRENT_SCHEMA_VERSION=3，新增 recordings；遷移 2→3"],["X","packages/model/src/storage/adapter.ts","StorageAdapter 新增 deleteAsset"],["T","packages/board/src/lessonRecording.ts","幾何拖曳過程未逐格記錄"],["T","docs/RECORDING.md","方案 D 事件轉影片匯出"]]},
{"t":"2026-12-11T00:45+08:00","a":"A2","c":"fe34c54","i":[["D","packages/board/src/WhiteboardDock.tsx","電子白板模式：全螢幕、48px 觸控工具列、滿版 16:9"],["D","packages/board/src/fullscreen.ts","上課簡報改用 Fullscreen API；離開全螢幕即結束模式"],["D","packages/board/src/history.ts","白板復原／重做 Ctrl+Z／Ctrl+Y，連續編輯合併"],["D","packages/board/src/recording.ts","分頁擷取＋麥克風錄影，MP4 優先，CropTarget 裁白板"],["D","docs/RECORDING.md","錄影方案 A–D 可行性與平台支援表"],["T","docs/RECORDING.md","方案 C 事件錄製＋語音重播（iPad 可用）"],["T","apps/desktop","WebView2 getDisplayMedia 實機驗證"],["X","-","容器 LANG 未設，Playwright 下載中文檔名需 LANG=C.UTF-8"]]},
{"t":"2026-12-10T22:20+08:00","a":"A2","c":"c1039f1","i":[["D","packages/geometry","#B 新套件：幾何 JSON 格式＋安全算式＋JSXGraph 延遲載入"],["D","packages/geometry/src/templates.ts","範本：二次函數滑桿／三角形四心／圓周角／旋轉鏡射"],["D","packages/editor/src/extensions/GeoGraphNode.tsx","講義節點 geoGraph；預覽列印用 SVG 快照，版面同編輯器"],["D","packages/board/src/BoardWorkspace.tsx","白板 geo 物件：選取工具操作點／滑桿，畫筆可疊寫"],["D","packages/model/src/schema/chapter.ts","GeoGraphNodeSchema 加入頂層／題目／觀念框／詳解"],["X","packages/model/src/schema/chapter.ts","新增節點型別屬純加法，未遞增 schemaVersion"],["X","packages/geometry/src/build.ts","覆寫 updateCSSTransforms 修正 viewBox 縮放座標"],["T","packages/board/src/steps.ts","animateParam 步驟驅動滑桿動畫尚未實作"]]},
{"t":"2026-12-10T22:00+08:00","a":"A2","c":"87e2342","i":[["D","packages/packs/src/interop.ts","#C 詳解逐行 appear 步驟；aligned 多列拆行；上限 8 步"],["D","apps/web/src/components/WorkspaceView.tsx","一鍵轉簡報新增「詳解逐行揭示」選項"],["D","packages/board/src/BoardWorkspace.tsx","修正圖形雙重位移；拖曳改存 data.dx/dy"]]},
{"t":"2026-12-10T21:55+08:00","a":"A2","c":"92b419f","i":[["D","packages/board/src/steps.ts","#A 步驟引擎 computeStepView／筆跡時間軸"],["D","packages/board/src/BoardWorkspace.tsx","步驟面板、翻頁筆鍵盤、遮罩揭曉、重播暫停／倍速／拖曳"],["D","packages/editor/src/extensions/TeacherNodes.tsx","教師版預覽顯示簡答 chip"]]},
{"t":"2026-12-10T21:40+08:00","a":"A2","c":"fdf3f37","i":[["D","packages/packs/src/mtefToLatex.ts","MathType／Equation 3.0（MTEF v3/v5）→LaTeX 解碼器"],["D","packages/packs/src/docxImport.ts","匯入時 MathType 轉公式節點；解碼失敗才保留圖片＋黃底標記"],["X","packages/packs/test-fixtures/mathtype","測試樣本為 MIT 授權（Jure Triglav），保留 LICENSE.txt"],["A","-","#13 題庫來源：各校考古題＋使用者自編題"],["X","packages/board/src/BoardWorkspace.tsx","遮罩揭曉／步驟／筆跡重播／倒數已部分實作；HANDOVER #7 回答過時"],["T","-","#4 iPad + Apple Pencil 實機手寫延遲測試"],["T","packages/editor/src/extensions/TeacherNodes.tsx","教師版 [解] 答案標籤被 print:hidden 隱藏"]]},
{"t":"2026-12-10T20:54+08:00","a":"A2","c":"ef50899","i":[["D","packages/editor/src/PagedDocument.tsx","共用分頁引擎 usePagedLayout／PageStack／printPagedStacks"],["D","packages/editor/src/PagedChapterView.tsx","預覽列印改用唯讀編輯器渲染，與編輯器逐區塊一致"],["D","packages/print/src/layout.ts","長表格依列切分並重複表頭；放得下的表格整塊移動"],["D","packages/model/src/schema/project.ts","schema v2 pageSetup；exam-b4 預設 B4 橫向"],["X","packages/editor/src/extensions/TeacherNodes.tsx","編輯用 UI 加 data-lp-chrome；內容型 button 加 data-lp-content"],["X","apps/web/src/components/PrintPreviewModal.tsx","獨立簡答表仍走 iframe 舊路徑"],["T","-","多章節：編輯器頁碼按章、預覽頁碼全域，每章另起新頁"]]},
{"t":"2026-12-10T18:30+08:00","a":"A2","c":"37b05c3","i":[["D","packages/print/src/layout.ts","layoutBlocks 共用排版：頁→左欄→右欄；examHeader/titleBar 跨欄 band"],["D","apps/web/src/components/PrintPreviewModal.tsx","#2 雙欄逐頁分欄；#3 長表格按列拆頁並重複 thead；長容器按子區塊拆"],["D","apps/web/src/components/PrintPreviewModal.tsx","列印按鈕改印預覽分頁（WYSIWYG），PDF 頁數＝預覽頁數"],["D","packages/editor/src/HandoutEditor.tsx","#2 編輯器雙欄依頁／欄定位；雙欄開關與 project.layout 連動"],["D","packages/editor/src/HandoutEditor.tsx","既有 bug：單欄 marginTop 被 ProseMirror 還原→改 scoped stylesheet"],["D","packages/packs/src/docxImport.ts","既有 bug：表格儲存格外露 p>；<sup> 誤判刪除線"],["X","packages/editor/src/HandoutEditor.tsx","禁止對 ProseMirror 管理節點寫 inline style；排版一律用 data-layout-scope 樣式表 + :nth-child"],["X","packages/print/src/layout.ts","layoutBlocks 須保持自包含（iframe 以 toString 注入）"],["T","packages/editor/src/HandoutEditor.tsx","編輯器內長表格無法拆頁（僅預覽／列印拆）"],["T","packages/editor/src/HandoutEditor.tsx","編輯器與預覽字級／邊界不同→頁數不一致（例：4 vs 3）"],["T","packages/editor/src/HandoutEditor.tsx","exam-b4 未對應編輯器 B4 橫向紙張"],["T","packages/packs/src/docxImport.ts","MathType OLE（MTEF）解析→LaTeX"],["T","-","#4 iPad + Apple Pencil 實機手寫延遲測試"]]},
{"t":"2026-12-10T15:30+08:00","a":"A2","c":"c69df13","i":[["D","packages/packs/src/ommlToLatex.ts","#1 OMML→LaTeX 轉換器（\\dfrac、\\parallel、cases、nary、func、acc、matrix）"],["D","packages/packs/src/docxImport.ts","#1 匯入前抽出 OMML→mathInline／mathBlock；段落內圖片拆為 image 區塊"],["D","packages/packs/src/docxImport.ts","#1 MathType OLE 保留圖片＋黃底待處理標記；importWordFileWithReport 回報數量"],["D","apps/cli/src/index.ts","CLI import 於 Node 失敗修復（mammoth 需 buffer）"],["D","packages/math/src/index.ts","\\arc／\\overparen KaTeX 錯誤修復→\\overgroup"],["X","packages/packs/src/docxImport.ts","佔位符使用 U+E000/U+E001，勿用於其他用途"],["T","packages/packs/src/docxImport.ts","MathType OLE 二進位（MTEF）解析→LaTeX"],["T","packages/editor/src/HandoutEditor.tsx","#2 雙欄考卷跨欄／跨頁推擠"],["T","packages/editor/src/HandoutEditor.tsx","#3 超長表格拆頁並重複表頭"],["T","-","#4 iPad + Apple Pencil 實機手寫延遲測試"]]},
{"t":"2026-12-10T13:00+08:00","a":"A2","c":"680acbc","i":[["D",".github/workflows/ci.yml","typecheck 前先 build packages"],["D","package.json","新增 pnpm verify 完整驗收"],["D","packages/packs/src/mermaidToSvg.ts","刪除重複檔，改由 @lectern/math 匯入"],["D",".gitignore","忽略 *.tsbuildinfo；移出版控"],["D","CLAUDE.md","命名、使用者規範、JSON 交接協定"],["D","docs/HANDOVER.md","LOG 改 JSON 格式"],["T","packages/packs/src/docxImport.ts","#1 OMML 公式轉 LaTeX；MathType 保留圖片並標記"],["T","packages/editor/src/HandoutEditor.tsx","#2 雙欄考卷跨欄／跨頁推擠"],["T","packages/editor/src/HandoutEditor.tsx","#3 超長表格拆頁並重複表頭"],["T","-","#4 iPad + Apple Pencil 實機手寫延遲測試"],["X","-","驗證一律 pnpm verify"],["X","CLAUDE.md","交接僅用 JSON 陣列，禁自然語言寒暄／解釋"]]},
{"t":"2026-12-10T12:05+08:00","a":"A1","c":"fbcbc8c","i":[["D","packages/packs/src/oleqsClient.ts","$／$$ 外露與 hint_md 截斷修復"],["D","apps/web/src/components/WorkspaceView.tsx","左側欄篩選按鈕直式斷字修復"],["D","apps/web/src/components/PrintPreviewModal.tsx","Word 式逐頁預覽列印"],["D","packages/editor/src/HandoutEditor.tsx","PaginatedTableView 修表格跨分頁線"],["D","docs/HANDOVER.md","21 項交接問題回覆"],["X","packages/editor/src/HandoutEditor.tsx","NodeView style 變更須經 ignoreMutation 放行"]]}
]
```
