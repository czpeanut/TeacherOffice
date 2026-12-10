# 交接問題清單（課頁 PageOut／講台 Lectern）

> 請前任 agent 逐題回答（可直接在每題下方作答）。回答完後交給接手者對照程式碼確認。

## A. 產品方向與命名

1. 產品名稱是否正式從「講台 Lectern」改成「課頁 PageOut」？套件名 `@lectern/*`、`.lectern` 副檔名、CLI 指令 `lectern` 是否也要跟著改，還是刻意保留？
2. 首頁的定位已經變成「勾選課綱章節，自動排出講義」，跟 `docs/DEV_PLAN.md` 寫的「Word／PowerPoint 替代品」不太一樣。現在的主線是哪一個？DEV_PLAN 還算數嗎？
3. 目前的主力使用者是誰（科目、國中或高中）、用什麼裝置？最近的開發幾乎都集中在數學。

## B. 偏離原本技術選型的原因

4. 白板改用 SVG、沒用 Konva，是刻意的決定嗎？iPad 加 Apple Pencil 的手寫延遲實測過了嗎？
5. 3D 沒用 Three.js，改成自製的投影運算（`packages/solid`）。之後還打算接 Three.js 嗎？GLB／STL 模型載入還要做嗎？
6. 列印預覽沒用 Paged.js，改成自製分頁（`PrintPreviewModal`、`PaginatedTableView`）。這是最後定案嗎？PDF 的正式輸出管道是瀏覽器的列印功能，還是之後要補 Playwright？
7. JSXGraph（動態幾何）、步驟動畫、遮罩揭曉、板書錄製重播，這些是做了一部分還是還沒開始？

## C. 資料與內容來源

8. `apps/web/public/textbook-modules`（218 個章節）和 `packages/packs/src/oleqsIndex.json` 的內容從哪裡來？版權與授權狀態如何，可以公開部署到 GitHub Pages 嗎？
9. `oleqsClient.ts` 連的是哪個外部服務？需要帳號或金鑰嗎？目前能正常連線嗎？
10. `curriculumConcepts.ts`（1300 行）是手寫的，還是由某個腳本或資料產生的？如果有產生腳本，放在哪裡？
11. Schema 一直維持 v1，是否已經有使用者存了真實資料？日後改資料結構時，需要相容舊資料嗎？

## D. 已知問題與進行中的工作

12. 最近十幾個 commit 都在修分頁、KaTeX、Mermaid、表格邊界。目前還有哪些已知但沒修好的 bug？可以重現的步驟是什麼？
13. 舊版的 Mermaid callout（`renderLegacyMermaid`）是什麼來源的資料？還會繼續產生嗎？
14. 有沒有做到一半、還沒 commit 的工作，或是只存在其他分支、沒合併進 main 的改動？
15. 「開啟 Word」、「匯入講義檔」、「開啟本機資料夾」這三個入口，各自的完成度如何？`.docx` 匯入對 MathType 公式的處理做到哪一步？

## E. 建置、部署與流程

16. 剛 clone 下來時，`pnpm typecheck` 和 `pnpm test` 會因為還沒產生 `dist/` 而失敗。CI 實際上能通過嗎？平常是先 build 再檢查嗎？
17. GitHub Pages 和 Windows `.exe` 的自動建置現在正常嗎？正式網址在哪裡？`.exe` 有實際發給使用者用嗎？
18. `apps/web/tsconfig.tsbuildinfo` 進了版控，是不小心的嗎？
19. `packages/math/src/mermaidToSvg.ts` 和 `packages/packs/src/mermaidToSvg.ts` 內容完全相同，哪一份才是正本？
20. 有沒有沒寫進 `CLAUDE.md` 的使用者偏好或約定？例如 UI 一律直角（0px 圓角）、品牌色、圖示風格、commit 訊息格式、是否直接推到 main。

## F. 優先順序

21. 你認為接下來最該做的三件事是什麼？使用者最近提過、但還沒做的需求有哪些？
