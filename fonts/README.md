# 本機授權字型放置說明

本專案預設的台灣教材字型（如華康中圓體 `DFYuanMedium`、注音字型 `DFYuanChuIn`、微軟正黑體等）因授權限制**不納入版控**。

請將授權字型檔放置於此目錄下，系統於匯出 PDF 時會自動載入：
- `DFYuanMedium.ttf` / `.ttc`（考卷主字型）
- `DFYuanChuIn.ttf`（注音標註）

若本機缺少上述字型，系統將自動以開源字型（思源黑體 / Noto Sans TC）替代並顯示警告。
