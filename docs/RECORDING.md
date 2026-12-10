# 課堂錄影可行性評估（電子白板）

> 狀態：方案 A（分頁錄影）與方案 C（板書錄音重播）皆已實作。

## 目標
老師在電子白板／上課簡報時一鍵錄下「板書＋講解聲音」，課後提供學生複習或補課，不需另裝錄影軟體。

## 方案比較

| 方案 | 做法 | 優點 | 限制 |
|---|---|---|---|
| A. 分頁擷取（已實作） | `getDisplayMedia({ preferCurrentTab })` 擷取本分頁＋`getUserMedia` 麥克風，`MediaRecorder` 編碼；Chrome／Edge 以 Region Capture（`CropTarget`）只錄白板區域 | 所見即所錄（KaTeX、動態幾何、雷射筆、遮罩全都錄得到）；零依賴；檔案為一般影片 | 需電腦版瀏覽器；每次需按一次瀏覽器分享確認；檔案較大（約 1080p 2.5 Mbps，約 19 MB／分） |
| B. 畫布重繪 | 每格把 SVG 序列化畫到 `<canvas>`，`canvas.captureStream()` 錄影 | 不需分享確認 | `foreignObject`（KaTeX、文字、幾何）會汙染 canvas 導致無法錄影；效能差，不建議 |
| C. 事件錄製（已實作） | 錄「筆跡座標＋時間、換頁、步驟、遮罩揭曉」事件與麥克風音訊，App 內同步重播；需要時再用 WebCodecs 離線算成影片 | 檔案極小（約 0.5 MB／分，主要是語音）；iPad 也能錄（只需麥克風）；可跳轉、可改速、可再編輯；已有筆跡時間戳記與重播引擎 | 需開發重播器與匯出；幾何拖曳等互動需另記事件 |
| D. 桌面版原生 | Tauri 外掛呼叫 Windows Graphics Capture／macOS ScreenCaptureKit | 不受瀏覽器限制、可錄整個螢幕 | 需撰寫 Rust 外掛與各平台簽章；維護成本高 |

## 平台支援（方案 A）

| 平台 | 可用性 | 輸出格式 | 只錄白板區域 |
|---|---|---|---|
| Windows／macOS Chrome、Edge（含多數觸控大螢幕） | 可 | MP4（Chrome 126+），否則 WebM | 可（選「此分頁」時） |
| Firefox 桌面版 | 可（需在對話框選視窗／螢幕） | WebM | 否，錄整個畫面 |
| macOS Safari | 可（選視窗／螢幕） | MP4 | 否 |
| iPad／iPhone、Android 瀏覽器 | 不支援畫面擷取，錄影鈕停用並顯示原因 | — | — |
| 桌面版（Tauri／WebView2） | 待實機驗證 WebView2 的 `getDisplayMedia` 權限流程 | — | — |

## 已實作行為（方案 A）
- 白板工具列與電子白板底部工具列皆有「錄影」：麥克風開關（預設開）→ 錄影 → 錄影中計時、暫停／繼續、停止。
- 停止後自動下載 `課堂錄影-YYYYMMDD-HHMM.mp4`（或 `.webm`），並顯示長度與檔案大小。
- 老師從瀏覽器提示列按「停止分享」也會自動存檔；離開白板頁面時若仍在錄影會先存檔。
- 拒絕麥克風權限時仍可錄無聲影片；分頁聲音與麥克風會混成一軌。
- 瀏覽器分享對話框若讓畫面離開全螢幕，不會結束白板模式；可用工具列全螢幕鈕回到全螢幕。

## 已知限制與驗證
- 自動測試（Playwright／Chromium）已驗證：開始、計時、停止、下載、檔案為 H.264 1920×1080＋Opus 的有效 MP4。
- Region Capture 只在真實 Chrome 選擇「此分頁」時生效；CI 的假擷取來源是「螢幕」，無法驗證裁切，程式會自動退回錄整個分頁。
- WebM（Chrome 舊版）缺少總長度資訊，部分播放器拖曳進度不順；Chrome 126+ 會優先輸出 MP4。

## 已實作行為（方案 C：板書錄音重播）
- 入口：白板工具列與電子白板底部工具列的「錄板書」；工具列「板書錄音（n）」可播放或刪除。
- 記錄內容：白板內容差異（新增／刪除／修改物件、新增頁）、翻頁、簡報步驟、模式切換、遮罩揭曉、雷射筆（每 40 ms 取樣）。筆跡依原書寫速度逐點重畫。
- 聲音：麥克風 64 kbps，MP4（AAC）優先，其次 WebM／Ogg Opus；拒絕麥克風時只錄板書。
- 儲存：`lesson-<id>.json`（事件）＋`lesson-<id>.m4a|webm|ogg`（聲音）存為專案資產，清單記於 `ProjectMeta.recordings`（schema v3）。匯出 `.lectern` 一併打包，可在其他裝置匯入重播。
- 重播：全螢幕、唯讀；以音訊時間為主時鐘；可拖曳進度、0.75×–2× 變速、空白鍵播放／暫停、←／→ 跳 5 秒、Esc 結束。
- 程式：`packages/board/src/lessonRecording.ts`（差異、錄製、時間軸、錄音）、`useLessonRecording.ts`、`useLessonPlayback.ts`、`LessonControls.tsx`；儲存接線在 `apps/web/src/components/WorkspaceView.tsx`。
- 限制：幾何物件重播顯示最終快照狀態變化，不重現拖曳過程的中間影格；聲音在 Safari 需使用者點擊後才開始播放（按播放鍵即可）。

## 建議
1. 電腦＋觸控大螢幕教室：方案 A 產出一般影片檔，可直接上傳 Classroom／YouTube。
2. iPad 或需要小檔案：方案 C，一節 45 分鐘課約 20 MB（幾乎都是聲音，板書事件通常不到 1 MB），可在 App 內重播。
3. 長期：視需求再評估方案 D（方案 C 事件轉成影片檔匯出）。
