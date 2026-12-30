// بيئة وهمية للاختبار: Firestore في الذاكرة + واتساب وهمي. ما تتصل بأي شي حقيقي.
import { linkDb } from "../teldb.js";
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const isT = (v, n) => v && typeof v === "object" && v.constructor && v.constructor.name === n;
function merge(cur, data) {
  const out = { ...(cur || {}) };
  for (const [k, v] of Object.entries(data || {})) {
    if (isT(v, "ArrayUnionTransform")) { const a = Array.isArray(out[k]) ? [...out[k]] : []; for (const e of v.elements || []) if (!a.some(x => JSON.stringify(x) === JSON.stringify(e))) a.push(clone(e)); out[k] = a; }
    else if (isT(v, "DeleteTransform")) delete out[k];
    else if (isT(v, "ServerTimestampTransform")) out[k] = Date.now();
    else if (v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur[k] === "object" && !Array.isArray(cur[k])) out[k] = merge(cur[k], v);
    else out[k] = clone(v);
  }
  return out;
}
export function fakeDb() {
  const data = new Map(), subs = new Map(), stats = { reads: 0, writes: 0 };
  const snap = p => { const v = data.get(p); return { exists: v !== undefined, id: p.split("/").pop(), data: () => clone(v), get: f => clone(v?.[f]), ref: doc(p) }; };
  const fire = p => { for (const cb of subs.get(p) || []) setImmediate(() => cb(snap(p))); };
  const write = (p, d, o) => { stats.writes++; data.set(p, o?.merge ? merge(data.get(p), d) : merge({}, d)); fire(p); };
  function doc(p) {
    return { path: p, id: p.split("/").pop(),
      get: async () => { stats.reads++; return snap(p); },
      set: async (d, o) => write(p, d, o),
      update: async d => write(p, d, { merge: true }),
      delete: async () => { data.delete(p); fire(p); },
      onSnapshot: (cb) => { if (!subs.has(p)) subs.set(p, []); subs.get(p).push(cb); setImmediate(() => cb(snap(p))); return () => {}; } };
  }
  const coll = name => { const q = { onSnapshot: cb => { setImmediate(() => cb({ docs: [], docChanges: () => [], size: 0 })); return () => {}; }, where: () => q, orderBy: () => q, select: () => q, limit: () => q, get: async () => ({ docs: [], size: 0, empty: true }), doc: id => doc(name + "/" + (id || Math.random().toString(36).slice(2))) }; return q; };
  const db = { doc, collection: coll, batch: () => ({ set() {}, delete() {}, update() {}, commit: async () => {} }), stats, _data: data,
    runTransaction: async fn => fn({ get: async ref => { stats.reads++; return snap(ref.path); }, set: (ref, d, o) => write(ref.path, d, o), update: (ref, d) => write(ref.path, d, { merge: true }), delete: ref => { data.delete(ref.path); fire(ref.path); } }),
    peek: p => clone(data.get(p)) };
  return linkDb(db);                                                                // (3.9.4) نفس اللي في bot.js: تلفون العيادة ينربط مع كل حفظ للجدول
}
export function fakeSock() {
  const sent = [];
  return { sent, user: undefined,
    sendMessage: async (jid, content, opt) => { const key = { remoteJid: jid, id: "M" + Math.random().toString(36).slice(2, 10), fromMe: true }; sent.push({ jid, content, opt, key, at: Date.now() }); return { key }; },
    onWhatsApp: async n => [{ exists: true, jid: String(n) + "@s.whatsapp.net" }],
    sendPresenceUpdate: async () => {} };
}
export const quietLog = { info() {}, warn() {}, error() {}, debug() {}, child() { return quietLog; } };
export const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
/** يثبّت ساعة الاختبار على وقت محدد (الساعة تمشي عادي من عنده) — نتيجة الاختبار ما تتغيّر حسب وقت تشغيله */
export function fixClock(isoTime) {
  const Real = globalThis.Date, off = Real.parse(isoTime) - Real.now();
  globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } };
}
