// 演唱會日曆前端：黑白主題、列表/日曆檢視、快閃店分頁。
// 資料先向 /api/concerts 取得（Vercel serverless，含快取與種子資料備援），
// 失敗時改讀靜態 data.json（本機預覽或 API 不可用時）。

export const PLATFORM_HOME = [
  [/拓元|tixcraft/i, "https://tixcraft.com/"],
  [/ticket\s*plus|遠大/i, "https://ticketplus.com.tw/"],
  [/kktix/i, "https://kktix.com/"],
  [/ibon/i, "https://ticket.ibon.com.tw/"],
  [/寬宏/i, "https://kham.com.tw/"],
  [/indievox/i, "https://www.indievox.com/"],
];

// 回傳 { url, label, specific }：有專屬售票頁才標「前往購票」，
// 否則連到售票平台首頁並誠實標示需自行搜尋歌手；平台不明則連資訊來源。
export function ticketLink(concert) {
  if (concert.ticketUrl) {
    return { url: concert.ticketUrl, label: "🎫 前往購票", specific: true };
  }
  const platform = concert.platform || "";
  for (const [pattern, url] of PLATFORM_HOME) {
    if (pattern.test(platform)) {
      return { url, label: `售票官網（搜尋 ${concert.artist}）`, specific: false };
    }
  }
  if (concert.sourceUrl) {
    return { url: concert.sourceUrl, label: "查看演出資訊", specific: false };
  }
  return null;
}

export function filterConcerts(concerts, { query = "", city = "", month = "", date = "" } = {}) {
  const q = query.trim().toLowerCase();
  return concerts.filter((c) => {
    if (city && c.city !== city) return false;
    if (month && !c.date.startsWith(month)) return false;
    if (date && c.date !== date) return false;
    if (q) {
      const hay = `${c.artist} ${c.title || ""} ${c.venue || ""} ${c.city || ""}`.toLowerCase();
      // 純英文關鍵字用詞界比對，避免 IU 誤中 STADIUM 這類字串。
      const hit = /^[a-z0-9 .'-]+$/.test(q)
        ? new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay)
        : hay.includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export function filterPopups(popups, query = "") {
  const q = query.trim().toLowerCase();
  if (!q) return popups;
  return popups.filter((p) =>
    `${p.name} ${p.city || ""} ${p.venue || ""}`.toLowerCase().includes(q));
}

// 某一天的日曆標籤：演出日（實心）與開賣日（虛線 🎫），同歌手同日去重。
export function dayLabels(concerts, dateStr) {
  const shows = [], sales = [];
  for (const c of concerts) {
    if (c.date === dateStr && !shows.includes(c.artist)) shows.push(c.artist);
    if (c.saleAt && c.saleAt.slice(0, 10) === dateStr && !sales.includes(c.artist)) {
      sales.push(c.artist);
    }
  }
  const events = []; for (const c of concerts || []) for (const ev of c.ticketEvents || []) if (ev.date === dateStr && !events.some((e) => e.label === ev.label && e.artist === c.artist)) events.push({ label: ev.label, artist: c.artist }); return { shows, sales, events }; 
}

export function nextSale(concerts, now = new Date()) {
  let best = null;
  for (const c of concerts) {
    if (!c.saleAt) continue;
    const t = new Date(c.saleAt.replace(" ", "T") + "+08:00");
    if (t > now && (!best || t < best.time)) best = { concert: c, time: t };
  }
  return best;
}

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const pad = (n) => String(n).padStart(2, "0");
export const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function relDay(dateStr, todayStr) {
  const diff = Math.round((new Date(dateStr) - new Date(todayStr)) / 86400000);
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  if (diff > 1) return `${diff} 天後`;
  return "";
}

function concertCard(c, todayStr) {
  const link = ticketLink(c);
  const [, m, d] = c.date.split("-");
  const sale = c.saleAt
    ? `<span class="badge">${new Date(c.saleAt.replace(" ", "T") + "+08:00") > new Date()
        ? `🎫 ${c.saleAt.slice(5).replace("-", "/")} 開賣` : "已開賣"}</span>`
    : "";
  const inner = `
    <div class="datebox"><div class="m">${Number(m)} 月</div>
      <div class="d">${Number(d)}</div><div class="rel">${relDay(c.date, todayStr)}</div></div>
    <div class="body">
      <div class="artist">${esc(c.artist)}</div>
      <div class="title">${esc(c.title || "")}</div>
      <div class="meta">📍 ${esc(c.city || "")}・${esc(c.venue || "")}${c.startTime ? `・${esc(c.startTime)} 開演` : ""}</div>
      <div class="badges">${sale}
        ${c.priceText ? `<span class="badge">${esc(c.priceText)}</span>` : ""}
        ${c.platform ? `<span class="badge">${esc(c.platform)}</span>` : ""}${c.saleNote ? `<div class="sale-note">${esc(c.saleNote)}</div>` : ""}
        ${link ? `<span class="badge ticket">${esc(link.label)}</span>` : ""}
      </div>
    </div>`;
  return link
    ? `<a class="card" href="${esc(link.url)}" target="_blank" rel="noopener">${inner}</a>`
    : `<div class="card">${inner}</div>`;
}

function popupCard(p, todayStr) {
  const [, m, d] = p.startDate.split("-");
  const daysLeft = Math.round((new Date(p.endDate) - new Date(todayStr)) / 86400000);
  const status = todayStr < p.startDate ? "即將開始"
    : daysLeft >= 0 ? `進行中・剩 ${daysLeft} 天` : "已結束";
  const inner = `
    <div class="datebox"><div class="m">${Number(m)} 月</div>
      <div class="d">${Number(d)}</div><div class="rel">開始</div></div>
    <div class="body">
      <div class="artist">${esc(p.name)}</div>
      <div class="meta">📍 ${esc(p.city || "")}・${esc(p.venue || "")}</div>
      <div class="meta">${p.startDate.replaceAll("-", "/")} – ${p.endDate.replaceAll("-", "/")}</div>
      ${p.highlight ? `<div class="title">${esc(p.highlight)}</div>` : ""}
      <div class="badges"><span class="badge">${status}</span>
      ${p.sourceUrl ? `<span class="badge ticket">查看詳情</span>` : ""}</div>
    </div>`;
  return p.sourceUrl
    ? `<a class="card" href="${esc(p.sourceUrl)}" target="_blank" rel="noopener">${inner}</a>`
    : `<div class="card">${inner}</div>`;
}

async function loadData() {
  try {
    const r = await fetch("/api/concerts?v=20261222");
    if (r.ok) return { data: await r.json(), via: "api" };
    throw new Error(String(r.status));
  } catch {
    const r = await fetch("./data.json?v=20261222");
    return { data: await r.json(), via: "seed" };
  }
}

function init() {
  const $ = (id) => document.getElementById(id);
  const state = {
    concerts: [], popups: [], city: "", month: "", date: "",
    view: "list", calCursor: null,
  };
  const todayStr = fmtDate(new Date());

  function renderCountdown() {
    const next = nextSale(state.concerts);
    if (!next) { $("countdown").innerHTML = `<div class="artist">演唱會日曆</div>`; return; }
    const ms = next.time - new Date();
    const days = Math.floor(ms / 86400000);
    const hours = Math.floor((ms % 86400000) / 3600000);
    const c = next.concert;
    $("countdown").innerHTML = `
      <div class="artist">${esc(c.artist)}</div>
      <div class="when">${days} 天 ${hours} 小時後開賣</div>
      <div class="detail">${c.saleAt.slice(5).replace("-", "/")} 開賣・演出 ${c.date.slice(5).replace("-", "/")}・${esc(c.venue || "")}・${esc(c.platform || "")}</div>`;
  }

  function renderList() {
    const items = filterConcerts(state.concerts, {
      query: $("search").value,
      date: state.view === "calendar" ? state.date : "",
    });
    $("concertList").innerHTML = items.map((c) => concertCard(c, todayStr)).join("");
    $("concertEmpty").hidden = items.length > 0;
    $("dayTitle").textContent = state.view === "calendar" && state.date
      ? `${state.date.replaceAll("-", "/")}（${WEEK[new Date(state.date + "T00:00:00").getDay()]}）的場次`
      : "";
  }

  function renderCalendar() {
    const cursor = state.calCursor;
    const year = cursor.getFullYear(), month = cursor.getMonth();
    $("calTitle").textContent = `${year} 年 ${month + 1} 月`;
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    let html = "";
    for (let i = 0; i < 42; i++) {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const ds = fmtDate(day);
      const { shows, sales, events } = dayLabels(state.concerts, ds);
      const tags = [
        ...shows.map((a) => `<span class="tag show">${esc(a)}</span>`),
        ...sales.filter((a) => !events.some((e) => e.artist === a && e.label === "開賣")).map((a) => `<span class="tag sale">🎫 ${esc(a)}</span>`),
      ];
      for (const e of events) tags.unshift(`<span class="tag ${e.label === "問卷" ? "questionnaire" : "sale"}">${esc(e.label)} ${esc(e.artist)}</span>`); const shown = tags.slice(0, 2).join("");
      const more = tags.length > 2 ? `<span class="more">＋${tags.length - 2} 場</span>` : "";
      html += `<button class="day${day.getMonth() !== month ? " other" : ""}${ds === todayStr ? " today" : ""}${ds === state.date ? " selected" : ""}" data-date="${ds}">
        <span class="num">${day.getDate()}</span>${shown}${more}</button>`;
    }
    $("calendar").innerHTML = html;
    $("calendar").querySelectorAll(".day").forEach((b) =>
      b.onclick = () => { state.date = b.dataset.date; renderCalendar(); renderList(); });
  }

  function renderPopups() {
    const items = filterPopups(state.popups, $("popupSearch").value)
      .filter((p) => p.endDate >= todayStr)
      .sort((a, b) => a.endDate.localeCompare(b.endDate));
    $("popupList").innerHTML = items.map((p) => popupCard(p, todayStr)).join("");
    $("popupEmpty").hidden = items.length > 0;
  }

  function renderAll() {
    $("calendarWrap").hidden = state.view !== "calendar";
    if (state.view === "calendar") renderCalendar();
    renderList();
  }

  $("search").addEventListener("input", renderList);
  $("popupSearch").addEventListener("input", renderPopups);
  $("viewList").onclick = () => setView("list");
  $("viewCalendar").onclick = () => setView("calendar");
  function setView(v) {
    state.view = v;
    $("viewList").classList.toggle("active", v === "list");
    $("viewCalendar").classList.toggle("active", v === "calendar");
    if (v === "calendar" && !state.date) state.date = todayStr;
    renderAll();
  }
  $("calPrev").onclick = () => { state.calCursor.setMonth(state.calCursor.getMonth() - 1); renderCalendar(); };
  $("calNext").onclick = () => { state.calCursor.setMonth(state.calCursor.getMonth() + 1); renderCalendar(); };

  const tabs = [["tabConcerts", "concertSection"], ["tabPopups", "popupSection"]];
  for (const [tabId, secId] of tabs) {
    $(tabId).onclick = () => {
      for (const [t, s] of tabs) {
        $(t).classList.toggle("active", t === tabId);
        $(t).setAttribute("aria-selected", String(t === tabId));
        $(s).hidden = s !== secId;
      }
    };
  }

  loadData().then(({ data, via }) => {
    state.concerts = (data.concerts || []).filter((c) => c.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date));
    state.popups = data.popups || [];
    state.calCursor = new Date();
    const asOf = data.meta?.asOf || "";
    const checked = data.meta?.lastCheckedAt
      ? `・來源最後檢查 ${String(data.meta.lastCheckedAt).slice(0, 10)}` : "";
    $("dataStatus").textContent =
      `資料日期 ${asOf}${checked}・${state.concerts.length} 場演唱會・${state.popups.length} 間快閃店${via === "seed" ? "（靜態種子資料）" : ""}`;
    $("footerStatus").textContent = data.meta?.note || "";
    renderCountdown();
    renderAll();
    renderPopups();
  }).catch(() => {
    $("dataStatus").textContent = "資料載入失敗，請重新整理頁面。";
  });
}

if (typeof document !== "undefined") init();
/* 點日曆日期：右側滑出當天行程面板（演出／開賣問卷／快閃分區） */
if (typeof document !== "undefined") {
  let panelDate = "";
  let panelData = { concerts: [], popups: [] };
  document.body.insertAdjacentHTML("beforeend", `
    <div id="dayPanelBackdrop" class="day-panel-backdrop" hidden></div>
    <aside id="dayPanel" class="day-panel" aria-hidden="true" aria-label="當天行程">
      <div class="day-panel-head">
        <button type="button" id="dayPanelPrev" class="day-panel-nav" aria-label="前一天">‹</button>
        <div class="day-panel-title"><h2 id="dayPanelTitle"></h2><p id="dayPanelSub"></p></div>
        <button type="button" id="dayPanelNext" class="day-panel-nav" aria-label="後一天">›</button>
        <button type="button" id="dayPanelClose" class="day-panel-nav" aria-label="關閉">✕</button>
      </div>
      <div id="dayPanelBody" class="day-panel-body"></div>
    </aside>`);
  const panelEl = (id) => document.getElementById(id);
  const panelItem = (title, lines, link) => `<div class="day-panel-item"><div class="day-panel-item-title">${esc(title)}</div>${lines.filter(Boolean).map((l) => `<div class="day-panel-line">${esc(l)}</div>`).join("")}${link ? `<a class="day-panel-link" href="${esc(link.url)}" target="_blank" rel="noopener">${esc(link.label)}</a>` : ""}</div>`;
  function renderDayPanel() {
    const ds = panelDate;
    if (!ds) return;
    const d = new Date(ds + "T00:00:00");
    panelEl("dayPanelTitle").textContent = `${ds.replaceAll("-", "/")}（${WEEK[d.getDay()]}）`;
    const shows = panelData.concerts.filter((c) => c.date === ds);
    const seen = new Set();
    const ticket = [];
    for (const c of panelData.concerts) {
      for (const ev of c.ticketEvents || []) {
        if (ev.date !== ds) continue;
        const key = `${c.artist}|${ev.label}|${ev.text}`;
        if (!seen.has(key)) { seen.add(key); ticket.push({ c, label: ev.label, text: ev.text }); }
      }
      if (c.saleAt && c.saleAt.slice(0, 10) === ds && !(c.ticketEvents || []).some((ev) => ev.date === ds)) {
        ticket.push({ c, label: "開賣", text: `${c.saleAt.slice(11, 16)} 開賣` });
      }
    }
    const popups = panelData.popups.filter((p) => p.startDate <= ds && ds <= p.endDate);
    panelEl("dayPanelSub").textContent = `演出 ${shows.length}・開賣／問卷 ${ticket.length}・快閃 ${popups.length}`;
    const section = (name, items) => items.length ? `<section class="day-panel-section"><h3>${name}</h3>${items.join("")}</section>` : "";
    const html =
      section("演出", shows.map((c) => panelItem(`${c.artist}${c.title ? "｜" + c.title : ""}`, [c.startTime ? `時間 ${c.startTime}` : "", [c.venue, c.city].filter(Boolean).join("・"), c.priceText, c.platform, c.saleNote], ticketLink(c)))) +
      section("開賣／問卷", ticket.map(({ c, label, text }) => panelItem(`${label}｜${c.artist}`, [text, `演出 ${c.date.replaceAll("-", "/")}${c.startTime ? " " + c.startTime : ""}`, [c.venue, c.city].filter(Boolean).join("・"), c.platform, c.priceText], ticketLink(c)))) +
      section("快閃店", popups.map((p) => panelItem(p.name, [`${p.startDate.replaceAll("-", "/")} – ${p.endDate.replaceAll("-", "/")}`, [p.venue, p.city].filter(Boolean).join("・"), p.highlight], p.sourceUrl ? { url: p.sourceUrl, label: "查看詳情" } : null)));
    panelEl("dayPanelBody").innerHTML = html || `<div class="day-panel-empty">當天沒有行程</div>`;
  }
  function openDayPanel(ds) {
    panelDate = ds;
    renderDayPanel();
    panelEl("dayPanelBackdrop").hidden = false;
    document.body.classList.add("day-panel-open");
    requestAnimationFrame(() => {
      panelEl("dayPanel").classList.add("open");
      panelEl("dayPanelBackdrop").classList.add("open");
      panelEl("dayPanel").setAttribute("aria-hidden", "false");
    });
  }
  function closeDayPanel() {
    panelEl("dayPanel").classList.remove("open");
    panelEl("dayPanelBackdrop").classList.remove("open");
    panelEl("dayPanel").setAttribute("aria-hidden", "true");
    document.body.classList.remove("day-panel-open");
    setTimeout(() => { if (!panelEl("dayPanel").classList.contains("open")) panelEl("dayPanelBackdrop").hidden = true; }, 280);
  }
  function shiftPanelDay(n) {
    const d = new Date(panelDate + "T00:00:00");
    d.setDate(d.getDate() + n);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const btn = document.querySelector(`#calendar button[data-date="${ds}"]`);
    if (btn) btn.click(); else { panelDate = ds; renderDayPanel(); }
  }
  panelEl("dayPanelClose").onclick = closeDayPanel;
  panelEl("dayPanelBackdrop").onclick = closeDayPanel;
  panelEl("dayPanelPrev").onclick = () => shiftPanelDay(-1);
  panelEl("dayPanelNext").onclick = () => shiftPanelDay(1);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panelEl("dayPanel").classList.contains("open")) closeDayPanel();
  });
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-date]");
    if (btn) openDayPanel(btn.dataset.date); }, true);
  loadData().then(({ data }) => {
    panelData = { concerts: data.concerts || [], popups: data.popups || [] };
    if (panelDate) renderDayPanel();
  }).catch(() => {});
}
