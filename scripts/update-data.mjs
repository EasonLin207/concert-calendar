#!/usr/bin/env node
// 每日資料更新腳本（由 GitHub Actions 執行，也可本機手動跑）。
//
// 它做三件可靠的事，不捏造資料：
// 1. 修剪已過期的演唱會（演出日 < 今天）與快閃店（結束日 < 今天）。
// 2. 抓取公開來源頁面（商周、TVBS），計算內容雜湊；與上次不同代表
//    來源已更新，記錄 lastCheckedAt 與 sourceHash，提醒需要人工/AI
//    重新整理場次清單（來源沒有 API，自動解析不可靠，見 README）。
// 3. 只有 data.json 內容真的改變時才寫檔，讓 workflow 決定是否 commit。
//
// 用法：node scripts/update-data.mjs [--dry-run]

import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dryRun = process.argv.includes("--dry-run");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = join(root, "data.json");
const data = JSON.parse(readFileSync(dataPath, "utf8"));

// 擴大後的公開來源（2026-12-18 實測可抓取、免登入）：
// 新聞整理頁、售票平台、主辦單位、場館、快閃店彙整頁。
const SOURCES = [
  // 新聞／彙整
  "https://www.businessweekly.com.tw/style/blog/3019879",
  "https://www.businessweekly.com.tw/style/blog/3023592",
  "https://news.tvbs.com.tw/entertainment/music/4043515",
  "https://taiwanplays.com/guides/taiwan-concerts",
  "https://www.wekengo.tw/",
  // 售票平台（可抓取者）
  "https://ticketplus.com.tw/",
  "https://kham.com.tw/",
  "https://ticket.com.tw/",
  "https://www.indievox.com/",
  // 主辦單位／場館／快閃店
  "https://www.livenation.com.tw/",
  "https://www.huashan1914.com/",
  "https://asiapopups.com/taipei/",
];
// 以下來源需登入或擋機器人（2026-12-18 實測 tixCraft 401、KKTIX 403、
// ibon 403；Instagram/Facebook/Threads 需登入），無法由 serverless 或
// GitHub Actions 直接抓取，改由定期 AI 重新整理（社群搜尋＋新聞搜尋）
// 補入 data.json，見 README「資料來源」。
const BLOCKED_SOURCES = [
  "https://tixcraft.com/",
  "https://kktix.com/",
  "https://ticket.ibon.com.tw/",
  "https://www.instagram.com/",
  "https://www.facebook.com/",
  "https://www.threads.com/",
];

// 以 Asia/Taipei 的今天為準修剪過期資料。
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" })
  .format(new Date());

const before = { concerts: data.concerts.length, popups: data.popups.length };
data.concerts = data.concerts.filter((c) => c.date >= today);
data.popups = data.popups.filter((p) => p.endDate >= today);
const pruned = {
  concerts: before.concerts - data.concerts.length,
  popups: before.popups - data.popups.length,
};

async function fetchSource(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "concert-calendar-update/1.0" },
    });
    if (!res.ok) return { url, ok: false, status: res.status };
    const html = await res.text();
    // 只取可見文字再雜湊：原始 HTML 含廣告/時間戳等動態片段，
    // 直接雜湊每次都不同，會天天誤報「來源已變更」（已實測）。
    const normalized = html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .slice(0, 200000);
    return { url, ok: true, hash: createHash("sha256").update(normalized).digest("hex") };
  } catch (err) {
    return { url, ok: false, error: String(err?.name || err) };
  } finally {
    clearTimeout(timer);
  }
}

const checks = await Promise.all(SOURCES.map(fetchSource));
const reachable = checks.filter((c) => c.ok);
const combinedHash = reachable.length
  ? createHash("sha256").update(reachable.map((c) => c.hash).join(":")).digest("hex")
  : null;
const sourceChanged = combinedHash !== null && combinedHash !== data.meta.sourceHash;

console.log(`今天（Asia/Taipei）：${today}`);
console.log(`演唱會 ${before.concerts} → ${data.concerts.length}（修剪 ${pruned.concerts}）`);
console.log(`快閃店 ${before.popups} → ${data.popups.length}（修剪 ${pruned.popups}）`);
for (const c of checks) {
  console.log(`來源 ${c.url}：${c.ok ? "可連線" : `失敗（${c.status || c.error}）`}`);
}
console.log(`來源內容${sourceChanged ? "已變更，需要重新整理場次清單" : "未變更或無法確認"}`);

const changed = pruned.concerts > 0 || pruned.popups > 0 || sourceChanged;
if (!changed) {
  console.log("data.json 無需更新。");
  process.exit(0);
}

data.meta.lastCheckedAt = new Date().toISOString();
if (combinedHash) data.meta.sourceHash = combinedHash;
if (sourceChanged) {
  data.meta.note =
    "來源頁面已變更，場次清單可能不是最新，請重新整理 data.json（見 README）。";
}

if (dryRun) {
  console.log("[dry-run] 會更新 data.json，但未寫入。");
} else {
  writeFileSync(dataPath, JSON.stringify(data, null, 2) + "\n");
  console.log("data.json 已更新。");
}
