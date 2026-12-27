// تحديث تلقائي من متجر كروم: أول ما تنزل نسخة جديدة نطبّقها (إذا ما فيه رفع إجازة شغّال في صحة)،
// وبعد التحديث نشغّل السكربتات الجديدة في التبويبات المفتوحة بدون ما الموظف يحدّث الصفحة
async function safeToReload() {
  const { sabaReq } = await chrome.storage.local.get("sabaReq");
  return !(sabaReq && Date.now() - (sabaReq.sentAt || 0) < 30 * 60000);
}
let pending = false;
chrome.runtime.onUpdateAvailable.addListener(async () => { pending = true; if (await safeToReload()) chrome.runtime.reload(); });

async function reinject() {
  const groups = chrome.runtime.getManifest().content_scripts || [];
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !/^https?:/.test(tab.url || "")) continue;
    for (const g of groups) {
      const hit = (g.matches || []).some(p => p === "<all_urls>" || new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(tab.url));
      if (!hit) continue;
      try { await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: !!g.all_frames }, files: g.js }); } catch { /* صفحة ما تسمح */ }
    }
  }
}
chrome.runtime.onInstalled.addListener(d => { if (d.reason === "update") reinject(); });

// نسأل المتجر كل ساعة (بدل ما ننتظر كروم ساعات)، ولو فيه تحديث معلّق نطبّقه أول ما يصير آمن
chrome.alarms.create("saba-update", { periodInMinutes: 60 });
chrome.alarms.onAlarm.addListener(async a => {
  if (a.name !== "saba-update") return;
  if (pending && await safeToReload()) return chrome.runtime.reload();
  try { chrome.runtime.requestUpdateCheck(() => {}); } catch { /* نسخة محمّلة يدوي */ }
});

// صورة التقرير في تبويب خاص بالإضافة (صفحة صحة ممكن تمنع عرض الصور داخلها)
chrome.runtime.onMessage.addListener((m, sender, sendResponse) => {
  if (m?.type === "SABA_OPEN_IMG") chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") });
  // (1.9.2) تبويب لوحة الموظفين: كروم ما يطفيه لتوفير الذاكرة (كان يطفيه والقائمة تقدم)
  if (m?.type === "SABA_BOARD_HERE" && sender?.tab?.id) chrome.tabs.update(sender.tab.id, { autoDiscardable: false }).catch(() => {});
  if (m?.type === "SABA_NEED_BOARD") ensureBoard();
  if (m?.type === "SABA_OPEN_BOARD") openBoard();                                    // (1.20.0) زر «افتح لوحة الإجازات» في الأداة
  if (m?.type === "SABA_WAKE_BOARD") { wakeBoard().then(sendResponse, () => sendResponse({ tabs: 0 })); return true; }   // (1.15.1)
  if (m?.type === "SABA_OPEN_REQ" && m.id) openReqOnBoard(m.id);
  // (1.11.0) «افتح في صحة»: تبويب صحة اللي استلم الطلب يطلع قدام — ولو ما فيه تبويب صحة نفتح واحد (الدخول محفوظ في نفس المتصفح)
  if (m?.type === "SABA_FOCUS_ME" && sender?.tab?.id) { chrome.tabs.update(sender.tab.id, { active: true }).catch(() => {}); if (sender.tab.windowId != null) chrome.windows.update(sender.tab.windowId, { focused: true }).catch(() => {}); }
  if (m?.type === "SABA_OPEN_SEHA") chrome.tabs.create({ url: "https://www.seha.sa/#/Dashboard", active: true }).catch(() => {});
});
// (1.20.0) ما عاد نفتح اللوحة مثبّتة بالخلفية لحالنا. السبب: الموظف ينقل التبويب المثبّت لصفحة ثانية (الأطباء/الأسعار) من القائمة،
// فما تبقى لوحة، فنفتح وحدة جديدة مثبّتة… وتتكرر (٣ و٤ تبويبات للموقع). الحين: لو فيه لوحة نايمة نصحّيها بس.
// ولو ما فيه لوحة والاتصال المباشر مو شغّال: الأداة تعرض تنبيه واضح وزر «افتح لوحة الإجازات» (الموظف هو اللي يفتحها).
const BOARD_URL = "https://anasabdullahme-sudo.github.io/saba-leave/staff.html";
const BOARD_Q = "https://anasabdullahme-sudo.github.io/saba-leave/staff*";
async function ensureBoard() {
  try { for (const t of await chrome.tabs.query({ url: BOARD_Q })) if (t.discarded) chrome.tabs.reload(t.id).catch(() => {}); } catch { /* */ }
}
// الزر: ما فيه لوحة → نفتحها بالخلفية (تبويب عادي مو مثبّت؛ الموظف يبقى في صحة والقائمة توصل خلال ثواني).
// فيه لوحة والقائمة ما وصلت (نايمة / تبغى تسجيل دخول) → نصحّيها ونوديه لها يشوف وش فيها.
async function openBoard() {
  try {
    const tabs = await chrome.tabs.query({ url: BOARD_Q });
    if (!tabs.length) return void (await chrome.tabs.create({ url: BOARD_URL, active: false }));
    const t = tabs.find(x => x.active) || tabs.sort((x, y) => (y.lastAccessed || 0) - (x.lastAccessed || 0))[0];
    if (t.discarded) await chrome.tabs.reload(t.id).catch(() => {});
    await chrome.tabs.update(t.id, { active: true });
    try { await chrome.windows.update(t.windowId, { focused: true }); } catch { /* */ }
  } catch { /* */ }
}

// (1.15.1) طلب تعديل من صحة واللوحة ما ردّت: تبويبها نايم (نعيد تحميله) أو جسرها انقطع بعد تحديث الأداة (نعيد تشغيله)
async function wakeBoard() {
  const tabs = await chrome.tabs.query({ url: "https://anasabdullahme-sudo.github.io/saba-leave/staff*" });
  let reloaded = false;
  for (const t of tabs) {
    if (t.discarded || t.status === "unloaded") { await chrome.tabs.reload(t.id).catch(() => {}); reloaded = true; continue; }
    await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["bridge.js"] }).catch(() => {});
  }
  return { tabs: tabs.length, reloaded };
}
// (1.9.8) «افتح الطلب للتأكيد» من الأداة: نروح لتبويب اللوحة ونفتح الطلب فيه (أو نفتح اللوحة على الطلب)
async function openReqOnBoard(id) {
  try {
    const tabs = (await chrome.tabs.query({ url: "https://anasabdullahme-sudo.github.io/saba-leave/staff*" })).filter(t => !t.discarded);
    if (!tabs.length) return void chrome.tabs.create({ url: BOARD_URL + "#open=" + encodeURIComponent(id) });
    const t = tabs.find(x => x.active) || tabs[0];
    await chrome.tabs.update(t.id, { active: true });
    try { await chrome.windows.update(t.windowId, { focused: true }); } catch {}
    await chrome.storage.local.set({ sabaOpenReq: { id, at: Date.now() } });
  } catch { /* */ }
}
/* ---------- تنبيهات الأطباء بدون ما تكون صفحة الموظفين مفتوحة ----------
   كل 30 ثانية (وقت الدوام بس) نشيك حالات اليوم؛ أي حدث جديد يطلع تنبيه صغير في التبويب اللي قدامك،
   ولو كروم مو قدامك (برنامج ثاني فاتح) يطلع إشعار ويندوز */
const TODAY_URL = "https://firestore.googleapis.com/v1/projects/saba-leave-backup/databases/(default)/documents/board/bawadi_today";
const dec = v => v == null ? null : "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "doubleValue" in v ? v.doubleValue
  : "booleanValue" in v ? v.booleanValue : "nullValue" in v ? null : "arrayValue" in v ? (v.arrayValue.values || []).map(dec)
  : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : null;
const riyadhHour = () => +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hourCycle: "h23" }).format(new Date());
chrome.alarms.create("saba-alerts", { periodInMinutes: 0.5 });
let polling = false, lastPoll = 0;
async function pollAlerts() {
  if (polling) return; polling = true;
  try {
    const h = riyadhHour(); if (h >= 1 && h < 7) return;                          // آخر الليل ما فيه دوام
    const st = await chrome.storage.local.get(["sabaDoctorMe", "sabaDocSeen", "sabaBoardCache", "sabaAlertsInit", "sabaLinkKey"]);
    if (st.sabaDoctorMe) return;                                                   // جهاز طبيب
    if (st.sabaLinkKey) return;                                                    // (1.14.0) كمبيوتر البيت (خط صحة): ما يحتاج تنبيهات الأطباء = صفر قراءات
    const { sabaActiveAt: act } = await chrome.storage.local.get("sabaActiveAt");
    if (act && Date.now() - act > 10 * 60e3) return;                              // (1.14.0) محد استخدم الكمبيوتر 10 دقايق → ما نقرأ (يرجع أول ما أحد يلمسه)
    // (1.9.5) توفير قراءات: لو صفحة الموظفين مفتوحة هي اللي توصل التنبيهات (تقرأ بس لما يتغير شي) → نقرأ بنفسنا كل 5 دقايق بس
    // (بدل كل 30 ثانية = 120 قراءة بالساعة لكل جهاز)
    const pages = await chrome.tabs.query({ url: "https://anasabdullahme-sudo.github.io/saba-leave/*" }).catch(() => []);
    if (pages.some(t => !t.discarded && /\/(staff|home|doctors)\.html/.test(t.url || "")) && Date.now() - lastPoll < 5 * 60000) return;
    lastPoll = Date.now();
    const r = await fetch(TODAY_URL); if (!r.ok) return;
    const today = dec({ mapValue: { fields: (await r.json()).fields || {} } });
    const c = st.sabaBoardCache || {};
    // الجدول تعدّل (يدوي من صفحة الأطباء أو من البوت)؟ نحدّثه على طول بدل ما ننتظر 10 دقايق
    let board = c.board, bAt = c.at;
    if (today?.boardAt && today.boardAt !== (c.board?.updatedAt || 0)) {
      try { const rb = await fetch(TODAY_URL.replace(/bawadi_today$/, "bawadi")); if (rb.ok) { const b = dec({ mapValue: { fields: (await rb.json()).fields || {} } }); if (b?.departments) { board = b; bAt = Date.now(); } } } catch {}
    }
    await chrome.storage.local.set({ sabaBoardCache: { ...c, board, at: bAt, today, tAt: Date.now() } });   // بطاقة أثير تستفيد من نفس القراءة
    let seen = st.sabaDocSeen || [];
    const fresh = (today?.events || []).filter(e => e?.id && !seen.includes(e.id) && Date.now() - (e.at || 0) < (st.sabaAlertsInit ? 10 : 2) * 60000);
    if (!st.sabaAlertsInit) await chrome.storage.local.set({ sabaAlertsInit: Date.now() });
    for (const ev of fresh.slice(-3)) {
      seen = [...seen, ev.id].slice(-150);
      await chrome.storage.local.set({ sabaDocAlert: { ...ev, shownAt: Date.now(), via: "bg" }, sabaDocSeen: seen });
      await showOutside(ev);
      await new Promise(x => setTimeout(x, 400));
    }
    if (fresh.length > 3) await chrome.storage.local.set({ sabaDocSeen: [...seen, ...fresh.map(e => e.id)].slice(-150) });
  } catch { /* بدون نت */ } finally { polling = false; }
}
// كروم مو قدام الموظف (أو التبويب صفحة ما نقدر نطلع فيها شي) → إشعار ويندوز
async function showOutside(ev) {
  try {
    const w = await chrome.windows.getLastFocused({ populate: true });
    const tab = w?.tabs?.find(t => t.active);
    if (w?.focused && tab && /^https?:/.test(tab.url || "")) return;              // التنبيه الصغير بيطلع في الصفحة
    if (!chrome.notifications || !(await chrome.permissions.contains({ permissions: ["notifications"] }))) return;   // إشعارات ويندوز اختيارية (ما نطلب صلاحية جديدة في التحديث)
    const meta = [ev.info, ev.dep, ev.room ? "غرفة " + ev.room : "", ev.ext ? "تحويلة " + ev.ext : ""].filter(Boolean).join(" · ");
    chrome.notifications.create("saba-" + ev.id, { type: "basic", iconUrl: "icon128.png", title: `${ev.title || "تحديث"} — د. ${ev.name || ""}`, message: meta || " ", priority: 1 });
  } catch { /* بدون صلاحية الإشعارات */ }
}
chrome.alarms.onAlarm.addListener(a => { if (a.name === "saba-alerts") pollAlerts(); });
chrome.runtime.onStartup.addListener(pollAlerts);

/* ---------- (1.13.2) تبويب واحد بس من كل نوع في نفس الكروم (كل النوافذ): لوحة الموظفين، أثير، صحة ----------
   كل لوحة زيادة مفتوحة = اتصال مباشر زيادة بقاعدة البيانات = قراءات زيادة (من أسباب خلوص الحد).
   يبقى التبويب اللي الموظف عليه الحين (أو آخر واحد استخدمه)، والباقي ينقفل — بس لو مو ظاهر قدام أحد في نافذته،
   واللوحة الزيادة ما انلمست دقيقة، وأثير/صحة الزيادة ما انلمسوا ١٠ دقايق (عشان ما يضيع نموذج نصّه معبّى).
   صحة ما نقفل منها شي وقت رفع إجازة أو بحث شغّال. جهاز الطبيب ما نلمسه. */
const SITE_PAGE = /^\/saba-leave\/(home|doctors|prices)(\.html)?$/;        // صفحات القراءة بس — صفحة المراجع وشاشة الطبيب ما نلمسها
const dupKind = u => {
  try {
    const x = new URL(u);
    if (x.hostname === "anasabdullahme-sudo.github.io" && /^\/saba-leave\/staff(\.html)?$/.test(x.pathname)) return "board";
    if (x.hostname === "anasabdullahme-sudo.github.io") { const m = SITE_PAGE.exec(x.pathname); if (m) return "site:" + m[1]; }   // (1.20.0)
    if (/(^|\.)athir\.net$/.test(x.hostname)) return "athir";
    if (/(^|\.)seha\.sa$/.test(x.hostname)) return "seha";
  } catch { /* */ }
  return "";
};
const DUP_IDLE = { board: 60e3, athir: 10 * 60e3, seha: 10 * 60e3 };
// نوع كل تبويب: الصفحة نفسها (alert.js) تبلّغ عن نفسها، ويتخزّن لين ينقفل التبويب أو يروح لصفحة ثانية
const kindsGet = async () => { try { return (await chrome.storage.session.get("sabaTabKinds")).sabaTabKinds || {}; } catch { return {}; } };
let kindsChain = Promise.resolve();
const kindsSet = (id, k) => { kindsChain = kindsChain.then(async () => { const m = await kindsGet(); if (k) m[id] = k; else delete m[id]; await chrome.storage.session.set({ sabaTabKinds: m }).catch(() => {}); }); return kindsChain; };
chrome.runtime.onMessage.addListener((m, sender) => { if (m?.type === "SABA_TAB_KIND" && sender?.tab?.id != null && !sender.frameId) { kindsSet(sender.tab.id, dupKind(m.url || "")).then(dedupSoon); } });
chrome.tabs.onRemoved.addListener(id => { createdAt.delete(id); kindsSet(id, ""); });
let dupBusy = false, dupT = 0;
const dedupSoon = () => { clearTimeout(dupT); dupT = setTimeout(dedupTabs, 5000); };
async function dedupTabs() {
  if (dupBusy) return; dupBusy = true;
  try {
    const st = await chrome.storage.local.get(["sabaDoctorMe", "sabaReq", "sabaSearch"]);
    if (st.sabaDoctorMe) return;
    const sehaBusy = (st.sabaReq && Date.now() - (st.sabaReq.sentAt || 0) < 10 * 60000) || (st.sabaSearch && Date.now() - (st.sabaSearch.at || 0) < 5 * 60000);
    const focused = await chrome.windows.getLastFocused().catch(() => null);
    const groups = {};
    const kinds = await kindsGet();
    for (const t of await chrome.tabs.query({})) {
      const k = t.id != null && !t.incognito && (t.url ? dupKind(t.url) : kinds[t.id]);
      if (k) (groups[k.startsWith("site:") ? k + "|" + t.windowId : k] ||= []).push(t);   // صفحات الموقع: كل نافذة لحالها
    }
    const score = t => (t.active && focused && t.windowId === focused.id ? 4e13 : 0) + (t.active ? 2e13 : 0) + (t.lastAccessed || 0) + t.id / 1e9;
    for (const [k, list] of Object.entries(groups)) {
      if (list.length < 2 || (k === "seha" && sehaBusy)) continue;
      if (k.startsWith("site:")) { await dedupSite(list); continue; }
      const keep = list.reduce((a, t) => score(t) > score(a) ? t : a);
      for (const t of list) {
        if (t.id === keep.id || t.active || t.audible) continue;                     // الظاهر في نافذته ما نقفله
        if (Date.now() - (t.lastAccessed || 0) < DUP_IDLE[k]) continue;
        await chrome.tabs.remove(t.id).catch(() => {});
      }
    }
  } catch { /* */ } finally { dupBusy = false; }
}
/* (1.20.0) صفحات الموقع (الأطباء / الأسعار / الرئيسية): في نفس نافذة كروم نفس الرابط ما يبقى مفتوح مرتين.
   يبقى التبويب الأقدم (والمثبّت أولى). تبويب جديد توّه انفتح على نفس الرابط → ينقفل ونحوّل الموظف للموجود (زي أثير).
   والمكرر القديم ينقفل لو مو ظاهر قدام أحد وما انلمس دقيقة. التنقل داخل نفس التبويب ما يقفله. */
const createdAt = new Map();
chrome.tabs.onCreated.addListener(t => { if (t.id != null) { createdAt.set(t.id, Date.now()); if (createdAt.size > 200) createdAt.delete(createdAt.keys().next().value); } });
async function dedupSite(list) {
  const keep = list.reduce((a, t) => (!!t.pinned !== !!a.pinned ? (t.pinned ? t : a) : (t.id < a.id ? t : a)));
  for (const t of list) {
    if (t.id === keep.id) continue;
    if (Date.now() - (createdAt.get(t.id) || 0) < 60e3) {
      if (t.active) await chrome.tabs.update(keep.id, { active: true }).catch(() => {});
      await chrome.tabs.remove(t.id).catch(() => {});
      continue;
    }
    if (t.active || t.audible || Date.now() - (t.lastAccessed || 0) < 60e3) continue;
    await chrome.tabs.remove(t.id).catch(() => {});
  }
}
chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.status === "complete" || ch.url) dedupSoon(); });
chrome.tabs.onActivated.addListener(dedupSoon);
chrome.alarms.create("saba-dedup", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(a => { if (a.name === "saba-dedup") dedupTabs(); });

/* ---------- (1.14.0) خط صحة المباشر مع البوت (كمبيوتر البيت بس) ----------
   لو حاطين كلمة السر في إعدادات الأداة: نتصل على البوت مباشرة (بدون Firebase)، والبوت يرسل «ابحث عن هالهوية في حساب الفرع الفلاني»
   ← تبويب صحة المفتوح يبحث (نفس «فحص صحة» القديم) ← نرجّع النتيجة للبوت. ما فيه مراقبة لصحة — بس لما يجي طلب. */
const LINK_URL = "wss://saba-leave-production.up.railway.app/seha-link";
const LINK_ACC = {
  bawadi:   { group: "سابا الطبية",                  role: "مدخل الإجازات المرضية", key: "البوادي" },
  tala:     { group: "مجمع عيادات تالة الجبل الطبية", role: "مدخل الإجازات المرضية", key: "تالة" },
  watanak:  { group: "مجمع عيادات وطنك",             role: "مدخل الإجازات المرضية", key: "وطنك" },
  haramain: { group: "شركة سابا المتطورة المحدودة",  role: "مدخل الإجازات المرضية", key: "الحرمين" },
  sulaimaniyah: { group: "سابا الطبية",                role: "مدخل الإجازات المرضية", key: "السليمانية" },
};
let lws = null, lBackoff = 5000, lTimer = 0, lJobs = [], lBusy = false;
const linkSt = (st, extra = {}) => chrome.storage.local.set({ sabaLinkSt: { st, at: Date.now(), ...extra } });
const lSend = o => { try { if (lws && lws.readyState === 1) lws.send(JSON.stringify(o)); } catch { /* */ } };
async function linkConnect() {
  const { sabaLinkKey: k, sabaLinkUrl: u } = await chrome.storage.local.get(["sabaLinkKey", "sabaLinkUrl"]);
  if (!k) { if (lws) { try { lws.close(); } catch {} } lws = null; return linkSt("off"); }
  if (lws && (lws.readyState === 0 || lws.readyState === 1)) return;
  clearTimeout(lTimer);
  let ws;
  try { ws = new WebSocket(u || LINK_URL); } catch { return; }
  lws = ws;
  ws.onopen = () => { ws.send(JSON.stringify({ t: "auth", k, v: chrome.runtime.getManifest().version })); };
  ws.onmessage = e => {
    let m = null; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === "ok") { lBackoff = 5000; linkSt("on"); return; }
    if (m.t === "ping") return lSend({ t: "pong" });
    if (m.t === "job" && m.id) { lJobs.push(m); runLinkJobs(); }
  };
  ws.onclose = e => {
    if (lws !== ws) return;                                              // خط قديم قفلناه بأنفسنا (تغيّرت الكلمة)
    lws = null;
    linkSt(e.code === 4001 ? "badkey" : "down");
    if (e.code === 4000) return;                                         // جهاز ثاني اتصل بنفس الكلمة
    clearTimeout(lTimer); lTimer = setTimeout(linkConnect, lBackoff); lBackoff = Math.min(lBackoff * 2, 120000);
  };
  ws.onerror = () => {};
}
// ننتظر مفتاح في التخزين يتغير لقيمة معيّنة (أو تكون موجودة أصلاً)
function waitStore(key, ok, ms) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (done) return; done = true; chrome.storage.onChanged.removeListener(on); clearTimeout(t); res(v); };
    const on = (ch, area) => { if (area === "local" && ch[key] && ok(ch[key].newValue)) fin(ch[key].newValue); };
    const t = setTimeout(() => fin(null), ms);
    chrome.storage.onChanged.addListener(on);
    chrome.storage.local.get(key, d => { if (ok(d?.[key])) fin(d[key]); });
  });
}
// بحث واحد في تبويب صحة (نفس طريقة «فحص صحة» في seha.js: sabaSearch ← sabaSearchAck ← sabaSearchRes)
async function linkSearch(j, acc) {
  const c = { id: String(j.idNumber), account: acc, ref: j.ref || "", name: j.name || "", at: Date.now(), mode: "status", detail: !j.pdf && !!j.detail, psl: String(j.psl || "").slice(0, 30),
    ...(j.pdf ? { pdf: true, cid: String(j.companionId || "").slice(0, 12) } : {}) };          // (1.15.0) ملف الإجازة PDF من صحة (المكتملة بس)
  await chrome.storage.local.set({ sabaSearch: c, sabaSearchGo: null });
  const ack = await waitStore("sabaSearchAck", v => v?.at === c.at, 8000);
  if (!ack) return { error: "no-seha" };                                 // ما فيه تبويب صحة مفتوح
  lSend({ t: "ack", id: j.id });
  const r = await waitStore("sabaSearchRes", v => v?.at === c.at, (c.detail ? 250 : 130) * 1000);
  return r || { error: "timeout" };
}
async function runLinkJobs() {
  if (lBusy) return; lBusy = true;
  try {
    while (lJobs.length) {
      const j = lJobs.shift(), tried = [], hits = []; let error = "";
      for (const b of j.accounts || []) {
        const acc = LINK_ACC[b]; if (!acc) continue;
        tried.push(b);
        const r = await linkSearch(j, acc);
        if (r.error) { error = String(r.error); if (/^(login|form-open|no-seha)/.test(error)) break; continue; }
        error = "";
        if (r.rows?.length) {
          hits.push({ account: b, headers: (r.headers || []).map(String).slice(0, 20), rows: r.rows.slice(0, 10).map(cl => ({ cells: (cl || []).map(v => String(v).slice(0, 200)).slice(0, 20) })),
            details: (r.details || []).slice(0, 3).map(d => ({ text: String(d?.text || "").slice(0, 3500), how: String(d?.how || d?.err || "") })), ...(Number.isInteger(r.pslRow) ? { pslRow: r.pslRow } : {}),
            ...(j.pdf ? { pdf: r.pdf || null, pdfErr: r.pdfErr || "", pdfSt: r.pdfSt || "" } : {}) });
          if (j.pdf) chrome.storage.local.remove("sabaSearchRes");                                 // الملف ما يظل في التخزين
          break;
        }
      }
      lSend({ t: "res", id: j.id, status: hits.length || !error ? "done" : "error", result: { tried, hits, ...(error ? { error } : {}) }, ...(!hits.length && error ? { error } : {}) });
    }
  } finally { lBusy = false; }
}
chrome.alarms.create("saba-link", { periodInMinutes: 1 });                // لو الخط انقطع (أو كروم نوّم الخلفية) نرجع نتصل
chrome.alarms.onAlarm.addListener(a => { if (a.name === "saba-link") linkConnect(); });
chrome.runtime.onStartup.addListener(linkConnect);
chrome.runtime.onInstalled.addListener(() => linkConnect());
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch.sabaLinkKey || ch.sabaLinkUrl)) { try { lws?.close(); } catch {} lws = null; lBackoff = 5000; linkConnect(); } });
linkConnect();

/* ---------- (1.16.0) الاتصال المباشر: صفحة مخفية (direct.html) تتصل بقاعدة البيانات بدون لوحة الموظفين ----------
   تنفتح بس لو الجهاز أخذ دخول من اللوحة (sabaDirectTok / sabaDirectAuthed) — غير كذا ما يتغيّر شي عن 1.15.
   الصفحة المخفية ما فيها chrome.storage: تطلبه من هنا (رسائل sd)، ونوصّل لها تغييرات المفاتيح اللي تهمها (sdCh). */
const DIRECT_KEYS = new Set(["sabaMe", "sabaReq", "sabaDirectTok", "sabaDirectOut", "sabaBoardQ", "sabaCheck", "sabaAct", "sabaUnlock", "sabaWantQueue", "sabaFixReq"]);
let directBusy = null;
async function wantDirect() { try { const d = await chrome.storage.local.get(["sabaDirectTok", "sabaDirectAuthed"]); return !!(d.sabaDirectTok || d.sabaDirectAuthed); } catch { return false; } }
async function ensureDirect() {
  if (!chrome.offscreen?.createDocument || !(await wantDirect())) return false;
  try { if ((await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] })).length) return true; } catch { try { if (await chrome.offscreen.hasDocument()) return true; } catch { /* كروم قديم */ } }
  directBusy ||= chrome.offscreen.createDocument({ url: "direct.html", reasons: ["WORKERS"], justification: "اتصال دائم بقاعدة بيانات العيادة لتحديث قائمة الإجازات وحفظ «تم الرفع» بدون فتح لوحة الموظفين" })
    .catch(() => {}).finally(() => { directBusy = null; });
  await directBusy; return true;
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m?.sd || sender?.tab) return;                                        // من صفحات الأداة نفسها بس (مو من صفحات النت)
  (async () => {
    try {
      if (m.sd === "get") reply(await chrome.storage.local.get(m.k));
      else if (m.sd === "set") { await chrome.storage.local.set(m.v || {}); reply(true); }
      else if (m.sd === "remove") { await chrome.storage.local.remove(m.k); reply(true); }
      else if (m.sd === "dones") { const all = await chrome.storage.local.get(null); reply(Object.entries(all).filter(([k]) => k.startsWith("sabaDone_"))); }
      else if (m.sd === "ver") reply(chrome.runtime.getManifest().version);
      else if (m.sd === "imgId") { const { sabaReqImg } = await chrome.storage.local.get("sabaReqImg"); reply(sabaReqImg?.id || ""); }
      else reply(null);
    } catch { reply(undefined); }
  })();
  return true;
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.sabaReq && !ch.sabaReq.newValue) chrome.storage.local.remove("sabaReqImg");   // (1.16.1) انقفل الطلب → صورة تقريره تنمسح من الجهاز حتى لو اللوحة مقفولة (كان الجسر في صفحة اللوحة هو اللي يمسحها)
  const out = {}; for (const k of Object.keys(ch)) if (DIRECT_KEYS.has(k) || k.startsWith("sabaDone_")) out[k] = ch[k];
  if (!Object.keys(out).length) return;
  ensureDirect().then(on => { if (on) chrome.runtime.sendMessage({ sdCh: out }).catch(() => {}); });
});
chrome.runtime.onStartup.addListener(() => { ensureDirect(); });
chrome.runtime.onInstalled.addListener(() => { ensureDirect(); });
chrome.alarms.create("saba-direct", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(a => { if (a.name === "saba-direct") ensureDirect(); });
