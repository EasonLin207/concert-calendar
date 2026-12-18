// Vercel serverless API：GET /api/concerts
//
// 更新策略（誠實版）：
// - 演唱會資料來源（商周、TVBS 等）沒有公開 API，頁面結構也常改版，
//   無法可靠地即時解析出完整場次清單；硬解析容易產生錯誤或捏造的資料。
// - 因此這支 API 每次被呼叫時（經 Vercel CDN 快取，約每小時最多一次）
//   會實際去抓來源頁面，確認來源仍可連線、且種子資料中的歌手仍出現在
//   來源頁面上，並把檢查結果（lastCheckedAt / sourcesReachable）附在回應裡；
//   場次清單本身回傳 repo 內的 data.json（種子資料）。
// - 真正的資料刷新由 GitHub Actions 每日 workflow 執行
//   scripts/update-data.mjs：修剪已過期場次、偵測來源頁面是否變更，
//   有變更時 commit 回 repo，Vercel 隨即自動重新部署。
// - 任何抓取失敗都直接回傳種子資料，不會讓網站掛掉。

import seed from "../data.json" with { type: "json" };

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

async function checkSource(url, artists) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "concert-calendar/1.0 (+https://vercel.com)" },
    });
    if (!res.ok) return { url, ok: false, status: res.status, matchedArtists: 0 };
    const html = await res.text();
    const matchedArtists = artists.filter((a) => a && html.includes(a)).length;
    return { url, ok: true, status: res.status, matchedArtists };
  } catch (err) {
    return { url, ok: false, error: String(err?.name || err), matchedArtists: 0 };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const artists = [...new Set(seed.concerts.map((c) => c.artist))];
  const checks = await Promise.all(SOURCES.map((u) => checkSource(u, artists)));
  const reachable = checks.filter((c) => c.ok).length;

  const body = {
    ...seed,
    meta: {
      ...seed.meta,
      lastCheckedAt: new Date().toISOString(),
      sourcesReachable: `${reachable}/${SOURCES.length}`,
      sourceChecks: checks,
    },
  };

  // CDN 快取 1 小時，過期後先回舊資料再背景更新，避免每次開啟都打來源站。
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(200).json(body);
}
