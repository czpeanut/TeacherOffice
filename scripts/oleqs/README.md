# OLE-QS 段考題庫

課頁的「歷屆段考題」來自 OLE-QS 的匯出快照，依版本章節切分後放在 `apps/web/public/oleqs/`（進 git），題幹附圖放在 `apps/web/public/oleqs-img/`（不進 git）。

## 更新步驟

```bash
# 1. 由快照產生章節題庫與附圖清單（needed.json）
pnpm oleqs:build <OLE-QS repo 路徑>

# 2. 下載附圖並轉灰階 WebP（需 Pillow；通行碼放 repo 根目錄 .env.local 的 OLEQS_SITE_CODE，勿提交）
python3 scripts/oleqs/fetch-images.py

# 3. 重跑，讓已有圖檔的附圖題併入題庫
pnpm oleqs:build <OLE-QS repo 路徑>

# 4. 打包附圖上傳到 GitHub Release「oleqs-img」（資產名 oleqs-img.tar）
tar -cf oleqs-img.tar -C apps/web/public/oleqs-img .
```

Pages 部署（`.github/workflows/pages.yml`）會下載 `oleqs-img.tar` 解到 `dist/oleqs-img/`。
桌面版不打包附圖，執行時改讀 GitHub Pages 上的圖；建立考卷或插入題目時，附圖會轉成 data URL 存進專案，離線也能顯示與列印。

## 收錄規則

- 排除：題組、選項附圖題、缺圖題、品管剔除、爭議答案、非「答案卷／雙模型一致」答案、題幹提到附圖卻沒有圖的題目。
- 答案來源只留在資料（`v`），不在使用端顯示。
