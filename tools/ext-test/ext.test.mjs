// اختبار نسخة الأداة 1.20.0 (بدون متصفح): خلفية الأداة (bg.js) والجسر (bridge.js) بـ chrome وهمي.
// التشغيل: node tools/ext-test/ext.test.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const ext = f => readFileSync(fileURLToPath(new URL("../../seha-extension/" + f, import.meta.url)), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗"} ${name}${cond ? "" : "  ← " + extra}`); };
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const SITE = "https://anasabdullahme-sudo.github.io/saba-leave/";

/* ---------------- chrome وهمي ---------------- */
function fakeChrome({ tabs = [], local = {} } = {}) {
  const ev = () => { const L = []; return { addListener: f => L.push(f), fire: (...a) => L.map(f => f(...a)), L }; };
  const log = { created: [], removed: [], activated: [], reloaded: [], focused: [] };
  let nextId = 1000;
  const T = tabs.map(t => ({ windowId: 1, active: false, pinned: false, discarded: false, lastAccessed: 0, incognito: false, ...t }));
  const glob = p => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
  const store = area => ({ get: async (k, cb) => { const o = k == null ? { ...area } : Object.fromEntries([].concat(k).filter(x => x in area).map(x => [x, area[x]])); cb?.(o); return o; },
    set: async o => { Object.assign(area, o); }, remove: async k => { for (const x of [].concat(k)) delete area[x]; } });
  const session = {};
  const chrome = {
    runtime: { id: "x", onUpdateAvailable: ev(), onInstalled: ev(), onStartup: ev(), onMessage: ev(), onConnect: ev(), getManifest: () => ({ version: "1.20.0", content_scripts: [] }), getURL: u => "chrome-extension://x/" + u,
      reload() {}, requestUpdateCheck() {}, sendMessage: async () => {}, getContexts: async () => [], lastError: null },
    alarms: { create() {}, clear: async () => {}, onAlarm: ev() },
    storage: { local: store(local), session: store(session), onChanged: ev() },
    scripting: { executeScript: async () => [] }, offscreen: { createDocument: async () => {}, closeDocument: async () => {}, hasDocument: async () => true },
    notifications: { create() {}, onClicked: ev() }, action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {}, onClicked: ev() },
    windows: { getLastFocused: async () => ({ id: 1 }), update: async (id, o) => { log.focused.push(id); }, onFocusChanged: ev() },
    tabs: { onUpdated: ev(), onActivated: ev(), onRemoved: ev(), onCreated: ev(), onReplaced: ev(),
      query: async q => T.filter(t => !q?.url || [].concat(q.url).some(p => glob(p).test(t.url || ""))).map(t => ({ ...t })),
      create: async o => { const t = { id: nextId++, windowId: 1, active: o.active !== false, pinned: !!o.pinned, discarded: false, lastAccessed: Date.now(), incognito: false, url: o.url }; T.push(t); log.created.push({ ...o }); return t; },
      update: async (id, o) => { const t = T.find(x => x.id === id); if (!t) throw new Error("no tab"); if (o.active) { for (const x of T) if (x.windowId === t.windowId) x.active = false; t.active = true; log.activated.push(id); } return t; },
      remove: async id => { const i = T.findIndex(x => x.id === id); if (i >= 0) T.splice(i, 1); log.removed.push(id); },
      reload: async id => { log.reloaded.push(id); }, sendMessage: async () => {}, get: async id => T.find(x => x.id === id) },
  };
  return { chrome, log, T, local };
}
function loadBg(opts) {
  const f = fakeChrome(opts);
  const ctx = { chrome: f.chrome, console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, URL, Date, Promise, fetch: async () => ({ ok: false, json: async () => ({}) }), navigator: { onLine: true }, self: {}, globalThis: null };
  ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(ext("bg.js") + "\n;globalThis.__t = { ensureBoard, openBoard, dedupTabs };", ctx);
  return { ...f, t: ctx.__t, msg: m => f.chrome.runtime.onMessage.fire(m, { tab: { id: 1, windowId: 1 } }, () => {}) };
}
const old = Date.now() - 10 * 60e3;

/* ---------------- ١) ما عاد يفتح لوحة مثبّتة لحاله ---------------- */
{
  const b = loadBg({ tabs: [{ id: 1, url: "https://www.seha.sa/#/Dashboard", active: true }] });
  b.msg({ type: "SABA_NEED_BOARD" }); await tick(20);
  ok("الأداة ما وصلتها قائمة وما فيه لوحة: ما ينفتح تبويب لحاله", b.log.created.length === 0, JSON.stringify(b.log.created));
}
{
  const b = loadBg({ tabs: [{ id: 1, url: "https://www.seha.sa/", active: true }, { id: 2, url: SITE + "staff.html", discarded: true }] });
  b.msg({ type: "SABA_NEED_BOARD" }); await tick(20);
  ok("فيه لوحة نايمة: يصحّيها (بدون تبويب جديد)", b.log.reloaded.includes(2) && b.log.created.length === 0);
}
/* ---------------- ٢) زر «افتح لوحة الإجازات» ---------------- */
{
  const b = loadBg({ tabs: [{ id: 1, url: "https://www.seha.sa/", active: true }] });
  b.msg({ type: "SABA_OPEN_BOARD" }); await tick(20);
  const c = b.log.created[0] || {};
  ok("الزر وما فيه لوحة: تنفتح بالخلفية، عادية مو مثبّتة", b.log.created.length === 1 && c.url === SITE + "staff.html" && c.active === false && !c.pinned, JSON.stringify(b.log.created));
}
{
  const b = loadBg({ tabs: [{ id: 1, url: "https://www.seha.sa/", active: true }, { id: 2, url: SITE + "staff.html" }] });
  b.msg({ type: "SABA_OPEN_BOARD" }); await tick(20);
  ok("الزر وفيه لوحة: يوديه لها (بدون تبويب جديد)", b.log.created.length === 0 && b.log.activated.includes(2) && b.log.focused.length === 1);
}
/* ---------------- ٣) نفس الرابط مرتين في نفس النافذة ---------------- */
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "doctors.html", lastAccessed: old }, { id: 9, url: SITE + "doctors.html", active: true, lastAccessed: Date.now() }] });
  b.chrome.tabs.onCreated.fire({ id: 9 });
  await b.t.dedupTabs();
  ok("تبويب جديد على «الأطباء» وهي مفتوحة: الجديد ينقفل ويتحوّل للموجود", b.log.removed.join() === "9" && b.log.activated.includes(5), JSON.stringify(b.log));
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "prices.html", active: true, lastAccessed: Date.now() }, { id: 9, url: SITE + "prices.html", lastAccessed: old }] });
  await b.t.dedupTabs();
  ok("مكرر قديم مو قدام أحد: ينقفل والأقدم يبقى", b.log.removed.join() === "9", JSON.stringify(b.log.removed));
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "prices.html", lastAccessed: old }, { id: 9, url: SITE + "prices.html", active: true, lastAccessed: Date.now() }] });
  await b.t.dedupTabs();
  ok("مكرر قديم والموظف عليه الحين: ما ينقفل", b.log.removed.length === 0, JSON.stringify(b.log.removed));
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "doctors.html", lastAccessed: old }, { id: 9, url: SITE + "doctors.html", pinned: true, lastAccessed: old }, { id: 12, url: SITE + "doctors.html", lastAccessed: old, active: true }] });
  b.chrome.tabs.onCreated.fire({ id: 12 });
  await b.t.dedupTabs();
  ok("٣ تبويبات «الأطباء» (واحد مثبّت): يبقى المثبّت بس", b.log.removed.sort().join() === "12,5" && b.T.length === 1 && b.T[0].id === 9, JSON.stringify(b.log.removed));
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "doctors.html", lastAccessed: old, windowId: 1 }, { id: 9, url: SITE + "doctors.html", lastAccessed: old, windowId: 2 }] });
  await b.t.dedupTabs();
  ok("نفس الرابط في نافذتين مختلفتين: ما ينقفل شي", b.log.removed.length === 0);
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "doctors.html", lastAccessed: old }, { id: 6, url: SITE + "prices.html", lastAccessed: old }, { id: 7, url: SITE + "home.html", lastAccessed: old }, { id: 8, url: SITE + "staff.html", lastAccessed: old }] });
  await b.t.dedupTabs();
  ok("صفحات مختلفة من الموقع: ما ينقفل شي", b.log.removed.length === 0);
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "index.html", lastAccessed: old }, { id: 9, url: SITE + "index.html", lastAccessed: old }, { id: 10, url: SITE + "doctor-pc.html", lastAccessed: old }, { id: 11, url: SITE + "doctor-pc.html", lastAccessed: old }] });
  await b.t.dedupTabs();
  ok("صفحة المراجع وشاشة الطبيب: ما نلمسها", b.log.removed.length === 0);
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "doctors.html", lastAccessed: old }, { id: 9, url: SITE + "doctors.html", lastAccessed: old }], local: { sabaDoctorMe: { id: "d" } } });
  await b.t.dedupTabs();
  ok("جهاز الطبيب: ما نقفل شي", b.log.removed.length === 0);
}
{
  const b = loadBg({ tabs: [{ id: 5, url: SITE + "staff.html", active: true, lastAccessed: Date.now() }, { id: 9, url: SITE + "staff.html", lastAccessed: old, windowId: 2 }] });
  await b.t.dedupTabs();
  ok("لوحتين (القاعدة القديمة): الزايدة تنقفل", b.log.removed.join() === "9");
}

/* ---------------- ٤) الجسر: قائمة اللوحة النايمة ما تنحسب تحديث ---------------- */
function loadBridge(local = {}) {
  const f = fakeChrome({ local });
  const sets = []; const origSet = f.chrome.storage.local.set; f.chrome.storage.local.set = (o, cb) => { sets.push(o); origSet(o); cb?.(); };
  const origGet = f.chrome.storage.local.get; f.chrome.storage.local.get = (k, cb) => { origGet(k).then(o => cb?.(o)); };
  f.chrome.storage.local.remove = () => {};
  const listeners = [];
  const win = { postMessage() {}, addEventListener: (t, fn) => { if (t === "message") listeners.push(fn); }, removeEventListener() {} };
  const ctx = { chrome: f.chrome, window: win, addEventListener: win.addEventListener, removeEventListener() {}, location: { origin: "o", href: SITE + "staff.html", reload() {} },
    document: { title: "لوحة الإجازات", readyState: "complete", querySelector: () => null, addEventListener() {}, documentElement: { dataset: {} }, hidden: false, visibilityState: "visible" },
    navigator: { wakeLock: null }, console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, AbortController, Date, Promise, URL, globalThis: null };
  ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(ext("bridge.js"), ctx);
  return { sets, send: data => listeners.forEach(fn => fn({ source: win, data, origin: "o" })) };
}
{
  const br = loadBridge();
  br.send({ type: "SABA_QUEUE", paused: true, items: [{ id: "a" }] }); await tick(5);
  ok("اللوحة نايمة: قائمتها ما تتخزن كتحديث", !br.sets.some(o => o.sabaQueue), JSON.stringify(br.sets));
  br.send({ type: "SABA_QUEUE", paused: false, items: [{ id: "a" }, { id: "b" }] }); await tick(5);
  const q = br.sets.find(o => o.sabaQueue)?.sabaQueue;
  ok("اللوحة صاحية: القائمة تتخزن", q?.items?.length === 2 && Date.now() - q.at < 2000);
}
console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
