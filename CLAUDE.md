# CLAUDE.md — 講台（Lectern）開發指南

## 專案定位
面向各科目教師（國、英、數、自、社）的「教材編輯器（Word 替代）＋ 教學白板與簡報（PowerPoint 替代）」，以「通用核心＋可插拔學科積木包」架構開發。完整規劃見 `docs/DEV_PLAN.md`。

## Monorepo 結構
- `apps/web` (`@lectern/web`): React 18 + Vite + Tailwind + PWA 主程式
- `apps/cli` (`@lectern/cli`): Node CLI（P2 實作 PDF 匯出、P6 實作匯入）
- `packages/model` (`@lectern/model`): Zod schema（專案、章節、白板）、版本遷移、`StorageAdapter`（IndexedDB + `.lectern` zip + File System Access API）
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
```

## 開發慣例
1. **React 版本鎖定 18**：`packages/ui` 與 `apps/web` 鎖定 React 18（`^18.3.1`），確保與 `react-konva`、`@react-three/fiber` 相容。
2. **儲存抽象**：UI 與編輯器一律透過 `StorageAdapter` 讀寫資料，不直接耦合 IndexedDB 或 File System Access API。
3. **Schema 變更**：修改 `packages/model` 資料結構時，須遞增 `CURRENT_SCHEMA_VERSION` 並於 `packages/model/src/schema/version.ts` 補上對應 migration 與測試。
4. **台灣教材慣例**：遵守 `docs/DEV_PLAN.md` 第 7 節（平行 `//`、`\dfrac`、黑白列印優先、授權字型不入庫）。
5. **階段推進**：每完成一個階段需通過該階段驗收條件並跑通 `pnpm typecheck && pnpm lint && pnpm test && pnpm build`。
