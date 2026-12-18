# 演唱會日曆（GitHub + Vercel 版）

台灣近期演唱會日曆，黑白主題，可產生公開連結分享給朋友。

- **近期演唱會**：列表／日曆兩種檢視，可搜尋、依城市與月份篩選，頂部顯示下一場開賣倒數。
- **日曆標註歌手**：每個日期直接寫歌手名字，實心標籤是演出日、虛線 🎫 標籤是開賣日，點日期列出當天場次。
- **點場次前往購票**：有專屬售票頁的場次標「🎫 前往購票」直達該場；找不到專屬頁的，連到售票平台首頁並標示「售票官網（搜尋 歌手）」，不會連到別人的場次。
- **快閃店消息**：進行中與即將開始的快閃店，含檔期、地點、剩餘天數，點卡片看詳情。
- **沒有個人資料**：沒有「我的日曆」、不保存任何使用者資料，純公開資訊站。

## 部署步驟

### 1. 推上 GitHub

在 GitHub 建一個新的 repo（例如 `concert-calendar`），然後在本機專案資料夾執行：

```bash
git init
git add .
git commit -m "演唱會日曆初版"
git branch -M main
git remote add origin https://github.com/<你的帳號>/concert-calendar.git
git push -u origin main
```

### 2. 匯入 Vercel

1. 登入 [vercel.com](https://vercel.com)，按 **Add New → Project**。
2. 選剛才的 GitHub repo，按 **Import**。
3. Framework Preset 選 **Other**，其他設定都不用改（無 build step），按 **Deploy**。
4. 部署完成會拿到公開網址，例如 `https://concert-calendar.vercel.app`，把這個連結分享給朋友即可。

之後只要 push 新的 commit 到 `main`，Vercel 就會自動重新部署，網址不變。

### 3. 開啟每日自動更新（可選，建議）

專案已附 GitHub Actions workflow（`.github/workflows/update-data.yml`），
每天台灣時間早上 9:37 自動執行更新腳本。推上 GitHub 後它就會自己跑；
若 repo 的 Actions 權限被關閉，到 repo 的 **Settings → Actions → General**
把 Workflow permissions 設為 **Read and write permissions**。

## 資料更新方式與限制（重要）

### 資料來源（2026-12-18 擴大）

- **新聞／彙整頁**：商周演唱會時間表、TVBS、Taiwan Plays、WeKenGo。
- **售票平台**：拓元 tixCraft、KKTIX、Ticket Plus 遠大、ibon、寬宏、年代、iNDIEVOX。
- **主辦單位／場館**：Live Nation Taiwan、華山1914 等公開頁面。
- **快閃店彙整**：AsiaPopups 台北地圖、華山活動頁、udn 女子漾、TVBS 食尚玩家等。
- **社群媒體**：Instagram、Facebook、Threads 上主辦單位與藝人的公開貼文
  （例如 milet 小巨蛋、J.Y. Park、吳申梅場次即由社群貼文查證補入）。

其中拓元（401）、KKTIX（403）、ibon（403）與社群媒體需登入或擋機器人，
**無法由網站後端或 GitHub Actions 直接抓取**，改由定期 AI 重新整理
（社群搜尋＋新聞／售票平台搜尋）查證後補入 `data.json`；
其餘公開頁面由 `/api/concerts` 與每日 workflow 實際抓取檢查變更。

演唱會資料來源**沒有官方 API**，頁面結構也常改版，
無法可靠地即時解析出完整場次清單；硬解析很容易產生錯誤場次或連到錯誤的購票頁。
因此本專案用「種子資料 + 偵測變更」的方式，盡量接近即時、但不捏造資料：

| 機制 | 做什麼 | 頻率 |
| --- | --- | --- |
| `data.json` 種子資料 | 2026-12-18 擴大來源整理好的 136 場演唱會、22 間快閃店，部署後立刻可用 | 手動更新 |
| `/api/concerts`（Vercel serverless） | 實際抓取來源頁面確認可連線、歌手仍在來源上，回傳種子資料＋檢查結果；CDN 快取約 1 小時 | 有人開啟網站時（快取後） |
| GitHub Actions 每日 workflow | 修剪已過期場次、偵測來源頁面是否變更；有變更就 commit，Vercel 自動重新部署 | 每天 09:37（台灣時間） |

限制要講清楚：

- **新場次不會自動出現**。來源頁面更新時，workflow 只會偵測到「來源已變更」
  並在 `data.json` 的 `meta.note` 標記，場次清單本身需要人工（或請 AI）
  重新整理後 commit。過期場次則會自動修剪掉。
- **購票連結**：只有查證到專屬售票頁的場次才直達；其餘連到售票平台首頁，
  需要自己搜尋歌手。售票平台改版或場次下架時，連結可能失效。
- 場次、票價、開賣時間都以售票平台公告為準，本站僅供參考。

### 手動更新場次清單

編輯 `data.json` 裡的 `concerts` / `popups` 陣列（欄位格式照現有資料），
同時更新 `meta.asOf` 日期，commit + push 後 Vercel 會自動部署。

也可以本機先跑更新腳本看狀態：

```bash
node scripts/update-data.mjs --dry-run   # 只檢查，不寫檔
node scripts/update-data.mjs             # 修剪過期場次並寫回 data.json
```

## 本機預覽

```bash
npx serve .
# 或
python3 -m http.server 8000
```

本機沒有 serverless API 時，前端會自動改讀靜態 `data.json`，功能照常。

## 專案結構

```
index.html                  頁面
styles.css                  黑白主題樣式（支援深/淺色模式）
app.js                      前端邏輯（列表/日曆/篩選/快閃店）
data.json                   種子資料（演唱會＋快閃店）
api/concerts.js             Vercel serverless API（來源檢查＋快取）
scripts/update-data.mjs     每日更新腳本（修剪過期、偵測來源變更）
.github/workflows/          GitHub Actions 每日更新 workflow
vercel.json                 Vercel 設定（cleanUrls、快取標頭）
```
