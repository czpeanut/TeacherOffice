# CLAUDE.md — 講台（Lectern）開發指南

## 專案定位
對外品牌名「課頁 PageOut」；內部代號 `@lectern/*`、`.lectern` 副檔名、`lectern` CLI 刻意保留不改。產品主線與優先序以 `docs/HANDOVER.md` 為準，`docs/DEV_PLAN.md` 僅作架構藍圖。

面向各科目教師（國、英、數、自、社）的「教材編輯器（Word 替代）＋ 教學白板與簡報（PowerPoint 替代）」，以「通用核心＋可插拔學科積木包」架構開發。完整規劃見 `docs/DEV_PLAN.md`。

## Monorepo 結構
- `apps/web` (`@lectern/web`): React 18 + Vite + Tailwind + PWA 主程式
- `apps/cli` (`@lectern/cli`): Node CLI（`lectern export` 列印 HTML 與 `lectern import` `.docx` 匯入）
- `packages/model` (`@lectern/model`): Zod schema（專案、章節、白板）、版本遷移、`StorageAdapter`（IndexedDB + `.lectern` zip + File System Access API）
- `packages/math` (`@lectern/math`): KaTeX（含 `mhchem` 化學式）、台灣記號巨集與快捷轉換
- `packages/editor` (`@lectern/editor`): TipTap 編輯器、斜線指令 `/`、公式節點、考卷標頭／題組／填空／選擇題／詳解／作答空間／注音積木、學生／教師版切換
- `packages/print` (`@lectern/print`): 講義／考卷雙欄／小冊子列印 CSS、學生版／教師版／獨立簡答表輸出
- `packages/board` (`@lectern/board`): 向量白板與簡報（`perfect-freehand` 壓力筆、圖形辨識、直尺、遮罩揭曉、簡報版面、備忘錄、倒數計時、隨機抽籤、筆跡重播）
- `packages/geometry` (`@lectern/geometry`): 動態幾何（JSXGraph 延遲載入）、課頁幾何 JSON 建構格式、安全算式編譯、範本（二次函數滑桿／三角形四心／圓周角／圖形變換）、SVG 快照列印
- `packages/solid` (`@lectern/solid`): 3D 數學立體、三視圖、隱藏線、截面與 SVG 線稿匯出
- `packages/packs` (`@lectern/packs`): 講義一鍵轉簡報、`.docx` 匯入、各科學科積木範本、個人本機題庫
- `packages/cloud` (`@lectern/cloud`): 雲端帳號與備份（Supabase，與 OLE-QS 共用專案、`pageout` 結構）；同步邏輯只依賴 `CloudBackend` 介面，Supabase 呼叫集中在 `supabaseBackend.ts`；結構與權限在 `deploy/pageout/`，設計見 `docs/CLOUD_PLAN.md`
- `packages/ui` (`@lectern/ui`): 共用 React 18 UI 元件
- `fonts/`: 本機授權字型放置處（不進版控，見 `fonts/README.md`）

## 常用指令
```bash
pnpm install        # 安裝依賴
pnpm dev            # 啟動 @lectern/web 開發伺服器
pnpm typecheck      # 全 workspace TypeScript 型別檢查
pnpm lint           # ESLint 檢查
pnpm test           # 執行全 workspace Vitest 測試
pnpm build          # 建置所有 packages 與 apps（含 PWA service worker）
pnpm oleqs:build <OLE-QS 路徑>  # 整理 OLE-QS 段考題庫到 .oleqs-build（上傳 Supabase 見 scripts/oleqs/README.md）
pnpm verify         # 完整驗收：先建置 packages（型別解析依賴 dist/）再 typecheck、lint、test、build
```

> 全新 clone 必須先建置 packages，`pnpm typecheck`／`pnpm test` 才找得到 `@lectern/*` 型別；請一律用 `pnpm verify`。

## 開發慣例
1. **React 版本鎖定 18**：`packages/ui` 與 `apps/web` 鎖定 React 18（`^18.3.1`），確保與 `react-konva`、`@react-three/fiber` 相容。
2. **儲存抽象**：UI 與編輯器一律透過 `StorageAdapter` 讀寫資料，不直接耦合 IndexedDB 或 File System Access API。
3. **Schema 變更**：修改 `packages/model` 資料結構時，須遞增 `CURRENT_SCHEMA_VERSION` 並於 `packages/model/src/schema/version.ts` 補上對應 migration 與測試。
4. **台灣教材慣例**：遵守 `docs/DEV_PLAN.md` 第 7 節（平行 `//`、`\dfrac`、黑白列印優先、授權字型不入庫）。
5. **階段推進**：每完成一個階段需通過該階段驗收條件並跑通 `pnpm verify`。
6. **向下相容**：網站已上線（https://czpeanut.github.io/TeacherOffice/），老師資料存於 IndexedDB／`.lectern`；不得破壞 v1 資料讀取，`apps/web/public/textbook-modules` 的 218 個模組 JSON 不得刪除或改成不相容格式。
7. **共用程式不重複**：Mermaid 轉 SVG 等共用工具一律從 `@lectern/math` 匯入，不在其他 package 複製一份。

## 使用者規範（必遵守）
- UI 全域直角（`border-radius: 0`），載入用 `RollingTriangleLoader`；禁止 Emoji，圖示一律單色 Lucide／扁平 SVG；主色深青綠（`#12766e`）、黑白列印優先。
- 5 種講義版型須有真正的排版結構差異，不只換色。
- 標題、題目、表格、圖表不得跨頁切斷；編輯器與預覽列印須逐頁分開（Word 式）。
- 所有公式（含標題、選項、caption、詳解）必須 KaTeX 渲染，不得外露 `$`／`$$`。
- 回覆使用繁體中文（台灣教育用語）；commit 用 Conventional Commits（`feat:`／`fix:`／`docs:`／`chore:`）。
- 直接推送 `main`；推送後確認 `CI` 與 `Deploy Web App to GitHub Pages` 綠燈；重要 UI 改動以 Playwright 截圖檢查。

## Agent 交接協定（強制）
Agent 之間交接時禁止任何自然語言寒暄、解釋或過渡句。所有狀態、問題清單與指令一律以下列緊湊 JSON 陣列記錄於 `docs/HANDOVER.md` 的 `## LOG` 區塊（最新在最前，一筆一行）：

```
{"t":"<ISO-8601 時間>","a":"<agent 代號>","c":"<commit 短 hash>","i":[[<k>,"<f>","<m>"],...]}
```
- `k` 項目代碼：`D` 完成、`W` 進行中、`T` 待辦、`B` 受阻、`Q` 提問、`A` 回答（`m` 開頭為被答 `Q` 的 `#n`）、`X` 指令／注意事項。
- `f` 相關路徑（無則 `-`）；`m` 名詞片語，≤40 字，可帶 `#n` 編號供引用。
