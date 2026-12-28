// (3.1.0) خط مباشر بين البوت وأداة صحة في كمبيوتر البيت — بدون Firebase (صفر قراءات)
// الأداة (1.14.0+) تتصل على wss://<البوت>/seha-link وأول رسالة منها كلمة السر (SEHA_LINK_KEY في Railway، ونفسها في إعدادات الأداة)
// البوت يرسل «job» (هوية + حساب الفرع) ← الأداة تبحث في تبويب صحة المفتوح ← ترجع «res». نبضة ping/pong كل 20 ثانية بس عشان الخط ما ينقطع.
import crypto from "node:crypto";
import fs from "node:fs";
import nodePath from "node:path";
import { WebSocketServer } from "ws";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = nodePath.join(STORE, "seha-link.json");
const QUEUE_KEEP = 24 * 3600e3;                               // استفسار ينتظر أكثر من يوم → ينشال
let C = { log: console, dmAdmin: async () => {} };
let KEY = "", wss = null, client = null, seq = 0;
const jobs = new Map();
// remind: { reqId: "YYYY-MM-DD" } آخر يوم انرسل فيه تذكير للطبيب · queue: استفسارات تنتظر صحة · alerted: انرسل «غير متصل»
// (3.2.0) drq: تذكيرات الأطباء تنتظر الساعة 10:30م · dsent: آخر يوم انرسل فيه لكل طبيب · res: نتائج البحث (رقم رسالة البوت ← وش نسوي لو قال «ارسل»/«صورة»)
let S = { remind: {}, queue: [], alerted: false, drq: [], dsent: {}, res: {} };

const riyadhDay = (t = Date.now()) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
const safeEq = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

export function initLink(ctx = {}) {
  C = { ...C, ...ctx };
  KEY = String(process.env.SEHA_LINK_KEY || ctx.key || "").trim();
  try { S = { remind: {}, queue: [], alerted: false, drq: [], dsent: {}, res: {}, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; } catch { /* أول مرة */ }
  prune();
}
let saveT = 0;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(S)); fs.renameSync(FILE + ".tmp", FILE); }
    catch (e) { C.log.warn({ err: String(e?.message || e) }, "خط صحة: الحفظ"); }
  }, 200);
}
function prune() {
  const today = riyadhDay();
  for (const [k, d] of Object.entries(S.remind)) if (d !== today) delete S.remind[k];
  S.queue = S.queue.filter(q => Date.now() - (q.at || 0) < QUEUE_KEEP);
  if (!S.queue.length) S.alerted = false;
  S.drq = (S.drq || []).filter(q => q.day >= riyadhDay(Date.now() - 2 * 864e5));   // ما ينرسل تذكير عمره أكثر من يومين
  for (const [k, d] of Object.entries(S.dsent || {})) if (d < riyadhDay(Date.now() - 2 * 864e5)) delete S.dsent[k];
  for (const [k, v] of Object.entries(S.res || {})) if (Date.now() - (v.at || 0) > RES_KEEP) delete S.res[k];
}
const RES_KEEP = 3 * 864e5;

/* ---------- (3.2.0) تذكير الطبيب الساعة 10:30م — مرة وحدة لكل طبيب باليوم، برسالة فيها كل مراجعينه ---------- */
export const REMIND_AT = 22 * 60 + 30;
const riyadhMin = (t = Date.now()) => { const d = new Date(t + 3 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** اليوم اللي ينرسل فيه التذكير: اليوم لو قبل 10:30م، وإلا بكرة */
export const remindDay = (t = Date.now()) => riyadhMin(t) < REMIND_AT ? riyadhDay(t) : riyadhDay(t + 864e5);
/** يحط إجازة في تذكير الطبيب. يرجع { day, dup } */
export function queueReminder(item) {
  prune();
  const day = remindDay();
  const ex = S.drq.find(q => q.reqId === item.reqId && q.day === day);
  if (ex) { Object.assign(ex, item, { day }); save(); return { day, dup: true }; }
  S.drq.push({ ...item, day, at: Date.now() }); save();
  return { day, dup: false };
}
/** اللي جا وقته (الساعة 10:30م أو بعدها، أو يوم فات) — مجمّعة لكل طبيب */
export function dueReminders(t = Date.now()) {
  prune();
  const today = riyadhDay(t), late = riyadhMin(t) >= REMIND_AT;
  const due = S.drq.filter(q => q.day < today || (q.day === today && late));
  const by = new Map();
  for (const q of due) { const k = q.docKey || "?"; if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
  return [...by.entries()].map(([docKey, items]) => ({ docKey, items }));
}
export function doneReminders(reqIds, docKey) {
  const ids = new Set(reqIds); S.drq = S.drq.filter(q => !ids.has(q.reqId)); if (docKey) S.dsent[docKey] = riyadhDay(); save();
}
export const pendingReminders = () => (prune(), S.drq.slice());

/* ---------- نتيجة بحث صحة: رسالة البوت ← وش نسوي لو رد عليها أنس ---------- */
export function saveResult(msgId, ctx) { if (!msgId) return; S.res[msgId] = { ...ctx, at: Date.now() }; save(); }
export const getResult = msgId => (prune(), msgId ? S.res[msgId] || null : null);
export function updResult(msgId, patch) { if (S.res[msgId]) { Object.assign(S.res[msgId], patch); save(); } }

/** الميزة شغّالة؟ (فيه كلمة سر في Railway) */
export const linkOn = () => !!KEY;
/** نسخة الأداة المتصلة (1.15.0 …) */
export const linkVer = () => String(client?.info?.v || "");
export const verAtLeast = (v, min) => { const a = String(v || "0").split(".").map(Number), b = String(min).split(".").map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); } return true; };
/** الأداة متصلة الحين؟ */
export const linkUp = () => !!(client && client.readyState === 1 && client.authed);

/** يربط الخط على سيرفر http الموجود (نفس منفذ البانوراما) */
export function attachLink(server) {
  if (!KEY) return false;
  if (!wss) wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  server.on("upgrade", (req, sock, head) => {
    let path = "";
    try { path = new URL(req.url || "/", "http://x").pathname; } catch { /* */ }
    if (path === "/seha-check") return;                                             // (3.9.0) خط أجهزة «فحص صحة» — يمسكه sehacheck.js
    if (path !== "/seha-link") return sock.destroy();
    wss.handleUpgrade(req, sock, head, ws => onConn(ws));
  });
  return true;
}
function onConn(ws) {
  ws.authed = false; ws.lastPong = Date.now();
  const authT = setTimeout(() => { if (!ws.authed) ws.terminate(); }, 8000);
  ws.on("message", buf => {
    let m = null;
    try { m = JSON.parse(String(buf)); } catch { return; }
    if (!ws.authed) {
      if (m?.t === "auth" && safeEq(m.k, KEY)) {
        clearTimeout(authT); ws.authed = true; ws.info = { v: String(m.v || ""), at: Date.now() };
        if (client && client !== ws) { try { client.close(4000, "replaced"); } catch { /* */ } }
        client = ws;
        ws.send(JSON.stringify({ t: "ok" }));
        C.log.info({ v: ws.info.v }, "خط صحة: الأداة اتصلت");
        C.onUp?.();
      } else { ws.close(4001, "auth"); }
      return;
    }
    if (m?.t === "pong") { ws.lastPong = Date.now(); return; }
    const j = m?.id && jobs.get(m.id);
    if (!j) return;
    if (m.t === "ack") { j.acked = true; clearTimeout(j.ackT); return; }
    if (m.t === "res") finish(m.id, { status: m.status || "done", result: m.result || {}, error: m.error || "" });
  });
  const ping = setInterval(() => {
    if (ws.readyState !== 1) return;
    if (Date.now() - ws.lastPong > 70e3) { ws.terminate(); return; }
    try { ws.send(JSON.stringify({ t: "ping" })); } catch { /* */ }
  }, 20e3);
  ws.on("close", () => {
    clearInterval(ping); clearTimeout(authT);
    if (client === ws) {
      client = null;
      C.log.info("خط صحة: الأداة انقطعت");
      for (const [id, j] of jobs) if (j.ws === ws) finish(id, { offline: true, error: "closed" });
    }
  });
  ws.on("error", () => {});
}
function finish(id, out) {
  const j = jobs.get(id); if (!j) return;
  jobs.delete(id); clearTimeout(j.ackT); clearTimeout(j.allT);
  j.res(out);
}
// أخطاء معناها «صحة مو جاهزة في كمبيوتر البيت» (مو «ما لقيت الإجازة»)
const OFFLINE_ERR = /^(no-seha|login|closed|no-ack)/;
export const isOffline = x => !x || !!x.offline || (x.status === "error" && OFFLINE_ERR.test(String(x.error || x.result?.error || "")));

/** يرسل بحث للأداة ← { status, result } أو { offline:true } لو ما فيه اتصال / ما استلمت خلال ackMs */
export function linkJob(p, { ackMs = 60e3, totalMs = 330e3 } = {}) {
  if (!linkUp()) return Promise.resolve({ offline: true, error: "no-link" });
  const id = "j" + Date.now().toString(36) + (++seq);
  const ws = client;
  return new Promise(res => {
    const j = { res, ws, acked: false };
    j.ackT = setTimeout(() => { if (!j.acked) finish(id, { offline: true, error: "no-ack" }); }, ackMs);
    j.allT = setTimeout(() => finish(id, { status: "error", error: "timeout", result: { error: "timeout" } }), totalMs);
    jobs.set(id, j);
    try { ws.send(JSON.stringify({ t: "job", id, ...p })); } catch { finish(id, { offline: true, error: "send" }); }
  });
}

/* ---------- تذكير الطبيب: مرة وحدة باليوم لكل إجازة (أول استفسار) — محفوظ هنا مو في Firebase ---------- */
export const remindedToday = reqId => (prune(), S.remind[reqId] === riyadhDay());
export function markReminded(reqId) { S.remind[reqId] = riyadhDay(); save(); }

/* ---------- صحة غير متصل: الاستفسار ينتظر، وأنس ياخذ رسالة وحدة بس ---------- */
export function queueSize() { prune(); return S.queue.length; }
/** يحط الاستفسار في الانتظار. يرجّع true لو هذي أول مرة (لازم نرسل لأنس «غير متصل») */
export function enqueue(item) {
  prune();
  const i = S.queue.findIndex(q => q.reqId === item.reqId);
  if (i >= 0) S.queue[i] = { ...S.queue[i], ...item, at: S.queue[i].at };
  else S.queue.push({ ...item, at: Date.now() });
  const first = !S.alerted;
  S.alerted = true;
  save();
  return first;
}
/** ياخذ كل اللي ينتظر (ويفضي القائمة) */
export function takeQueue() {
  prune();
  const q = S.queue; S.queue = []; S.alerted = false; save();
  return q;
}
export const waitingAlert = () => (prune(), S.alerted && S.queue.length > 0);
/** «تم» / «فتحت» من أنس بعد تنبيه «غير متصل» */
export const OPENED_RE = /^\s*(تم|تم\s*(الفتح|فتحت(ه|ها)?)|فتحت(ه|ها)?|فتحته|شغلت(ه|ها)?|اشتغل|جاهز|خلاص\s*فتحت(ه|ها)?)\s*[.!✅👍]*\s*$/;

/** للاختبار */
export function _reset() { S = { remind: {}, queue: [], alerted: false, drq: [], dsent: {}, res: {} }; for (const id of [...jobs.keys()]) finish(id, { offline: true }); client = null; }
export const _state = () => S;
