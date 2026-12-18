// (1.16.0) «الاتصال المباشر» — صفحة مخفية داخل الأداة (offscreen) تتصل بـ Firebase بنفسها:
// قائمة الانتظار، قفل المراجع، «تم الرفع»، طلب التعديل، وحالة الطلب — بدون ما تكون لوحة الموظفين مفتوحة.
//  • القائمة من النسخة الحيّة (Realtime Database /q — قراءتها ما تنحسب) ببثّ REST عادي (بدون مكتبة، وبدون أي كود يتحمّل من النت). الكتابات معاملات Firestore (نفس اللوحة بالضبط).
//  • الدخول: اللوحة تعطي الأداة توكن من البوت مرة وحدة ويتحفظ هنا.
//  • البوت يتحكم: /cfg/tool = "on" يشغّلها. غير كذا (أو النسخة واقفة، أو ما فيه دخول) → الأداة تكمل بالطريقة القديمة عن طريق اللوحة.
//  • وهي واقفة: تقارن قائمتها بقائمة اللوحة بهدوء وتكتب النتيجة في /diag (نتأكد قبل ما نشغّلها).
// صفحات offscreen ما فيها chrome.storage → التخزين عن طريق bg.js (رسائل sd).  البناء: tools/direct/build.mjs → seha-extension/direct.js
import { initializeApp } from "firebase/app";
import { getAuth, signInWithCustomToken, onAuthStateChanged, signOut } from "firebase/auth/web-extension";
import { getFirestore, collection, doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore/lite";
import { firebaseConfig, chooseDoctor, SEHA_ACCOUNTS, fixFieldsFor, fixMessage, applyDocBranches } from "../../shared.js";

let VER = "0";                                     // الصفحة المخفية ما فيها getManifest → ناخذ رقم النسخة من bg
const SITE = "https://anasabdullahme-sudo.github.io/saba-leave/";
const LOCK_MS = 7 * 60000, IDLE_MS = 5 * 60000, RENEW_MS = LOCK_MS - IDLE_MS;   // نفس اللوحة
const BEAT = 15000;
const now = () => Date.now();

/* ---------------- التخزين (عن طريق bg) ---------------- */
const chHandlers = [];
const rpc = (sd, extra = {}) => new Promise(res => { try { chrome.runtime.sendMessage({ sd, ...extra }, v => { void chrome.runtime.lastError; res(v); }); } catch { res(undefined); } });
const st = { get: k => rpc("get", { k }).then(v => v || {}), set: v => rpc("set", { v }), remove: k => rpc("remove", { k }) };
const onChanged = fn => chHandlers.push(fn);
rpc("ver").then(v => { if (v) VER = String(v); });
try { chrome.runtime.onMessage.addListener(m => { if (m?.sdCh) for (const h of chHandlers) { try { h(m.sdCh); } catch (e) { console.warn("ch", e); } } }); } catch { /* اختبار */ }

/* ---------------- Firebase ---------------- */
const app = initializeApp(firebaseConfig, "saba-direct");
const auth = getAuth(app);
const db = getFirestore(app);
const col = collection(db, "requests");
const tsMs = v => v && typeof v.toMillis === "function" ? v.toMillis() : v;
// نفس شكل اللوحة (toObj) — النسخة الحيّة فيها التواريخ أرقام جاهزة
function toObj(id, x) {
  const o = { id, ...x };
  o.createdAt = o.createdAt ?? now();
  for (const k of ["doneAt", "heldAt", "openedAt", "inquiryAt", "doctorRemindedAt"]) o[k] = o[k] ?? null;
  return o;
}
const fromDoc = d => { const x = d.data(), o = {}; for (const [k, v] of Object.entries(x)) o[k] = tsMs(v); return toObj(d.id, o); };

/* ---------------- الحالة ---------------- */
const S = {
  user: null, me: null, cfg: {}, cfgSeen: false, hb: 0, restart: 0, bot: null,
  docs: new Map(), live: false, err: "", doneLocal: new Map(), skew: 0, devId: "",
  ok: 0, bad: 0, fail: 0, last: "", diagAt: 0,
};
const myLocks = new Map();     // id → { act, renew, sent }
const srvNow = () => now() + S.skew;
const tag = () => S.me?.tag || "";
const label = () => S.me?.label || "";
const whoOf = s => String(s || "").split("~")[0];
const verLt = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
const fresh = () => !!S.hb && srvNow() - S.hb < (S.restart && srvNow() - S.restart < 300000 ? 300000 : 150000);
const toolOn = () => (S.cfg.tool === "on" || S.cfg.toolDev?.[S.devId] === true) && !(S.cfg.toolMin && verLt(VER, S.cfg.toolMin));
const authed = () => !!(S.user && S.me?.tag && rdb);
const ready = () => authed() && toolOn();
const liveNow = () => S.live && fresh() && !S.err;
const mode = () => !S.user ? "noauth" : !S.me?.tag ? "nome" : !rdb ? "nort" : !toolOn() ? "off" : !liveNow() ? "stale" : "live";

/* ---------------- النسخة الحيّة (Realtime Database) — بثّ REST (Server-Sent Events) ---------------- */
let rdb = false, rtUrl = "", rtUn = [];
const RT_OK = /^https:\/\/[a-z0-9-]+\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/;
// يطبّق حدث put/patch على نسخة محلية من الفرع (نفس دلالة Firebase: null = حذف)
export function applyEvent(cache, ev, path, data) {
  const put = (root, ks, v) => {
    if (!ks.length) return v;
    const o = root && typeof root === "object" && !Array.isArray(root) ? root : {};
    const [k, ...rest] = ks, nv = put(o[k], rest, v);
    if (nv === null || nv === undefined) delete o[k]; else o[k] = nv;
    return Object.keys(o).length ? o : null;
  };
  const ks = String(path || "/").split("/").filter(Boolean);
  if (ev === "put") return put(cache, ks, data);
  let c = cache;
  for (const [k, v] of Object.entries(data || {})) c = put(c, [...ks, ...String(k).split("/").filter(Boolean)], v);
  return c;
}
function stream(path, onData, onErr) {
  let ac = null, dead = false, cache = null, wait = 1000, lastByte = 0;
  const dog = setInterval(() => { if (ac && lastByte && now() - lastByte > 75000) { try { ac.abort(); } catch {} } }, 15000);   // Firebase يرسل keep-alive كل ٣٠ث — سكت؟ نعيد الاتصال
  (async () => {
    while (!dead) {
      try {
        const tok = await auth.currentUser?.getIdToken();
        if (!tok) throw Object.assign(new Error("noauth"), { code: "unauthenticated" });
        ac = new AbortController(); lastByte = now();
        const r = await fetch(`${rtUrl}/${path}.json?auth=${encodeURIComponent(tok)}`, { headers: { Accept: "text/event-stream" }, signal: ac.signal, cache: "no-store" });
        if (r.status === 401 || r.status === 403) throw Object.assign(new Error("denied"), { code: "permission-denied" });
        if (!r.ok || !r.body) throw new Error("http " + r.status);
        wait = 1000;
        const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          lastByte = now(); buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const blk = buf.slice(0, i); buf = buf.slice(i + 2);
            const ev = (/^event:\s*(\S+)/m.exec(blk) || [])[1], dt = (/^data:\s*(.*)$/m.exec(blk) || [])[1];
            if (ev === "put" || ev === "patch") { const j = JSON.parse(dt); cache = applyEvent(cache, ev, j.path, j.data); onData(cache, ev === "put" && j.path === "/"); }
            else if (ev === "auth_revoked" || ev === "cancel") { try { ac.abort(); } catch {} }      // التوكن انتهى (كل ساعة) → نتصل بتوكن جديد
          }
        }
      } catch (e) {
        if (dead) break;
        if (e?.code === "permission-denied" || e?.code === "unauthenticated") { onErr(e); wait = 60000; }
      }
      if (dead) break;
      await new Promise(r => setTimeout(r, wait)); wait = Math.min(wait * 2, 30000);
    }
  })();
  return () => { dead = true; clearInterval(dog); try { ac?.abort(); } catch {} };
}
const rtPut = async (path, val) => { const tok = await auth.currentUser?.getIdToken(); if (!tok || !rtUrl) return; await fetch(`${rtUrl}/${path}.json?auth=${encodeURIComponent(tok)}`, { method: "PUT", body: JSON.stringify(val) }); };
function closeRt() { for (const u of rtUn.splice(0)) { try { u(); } catch {} } S.live = false; }
const skews = [];
function openRt(url) {
  if (!RT_OK.test(url || "")) return;
  if (url !== rtUrl) { closeRt(); rtUrl = url; }
  rdb = true;
  if (rtUn.length || !S.user) return;
  const err = what => e => { S.err = what + ":" + String(e?.code || e?.message || e).slice(0, 50); S.live = false; sync(); };
  // /meta: نبض البوت + حالة الواتساب + إعدادات الأداة (البوت ينسخها هنا عشان اتصال واحد بدل اثنين)
  rtUn.push(stream("meta", (v, first) => {
    v = v || {}; S.hb = +v.hb || 0; S.restart = +v.restart || 0; S.bot = v.bot || null; S.cfg = v.cfg || {}; S.cfgSeen = true;
    if (S.hb && !first) { skews.push(S.hb - now()); while (skews.length > 20) skews.shift(); S.skew = Math.max(...skews); }   // فرق ساعة الجهاز عن السيرفر (من النبض الحي)
    if (ready() !== wasReady) tick();
  }, err("meta")));
  rtUn.push(stream("q", v => { S.err = ""; applyList(Object.entries(v || {}).filter(([, x]) => x && typeof x === "object" && (x.status === "pending" || x.status === "held")).map(([id, x]) => toObj(id, x))); }, err("q")));
}

/* ---------------- الأطباء (فروع التراخيص) ---------------- */
let branchesAt = 0;
async function loadBranches() {
  if (now() - branchesAt < 6 * 3600e3) return; branchesAt = now();
  try { const d = await getDoc(doc(db, "public", "docBranches")); if (d.exists()) applyDocBranches(d.data().items || []); } catch (e) { branchesAt = 0; console.warn("docBranches", e); }
}

/* ---------------- قائمة الانتظار ---------------- */
// نفس sehaPayload في staff.html
const docInfo = x => chooseDoctor(x.doctorName || "", x.stampDoctor || "", { printed: x.doctorId, stamp: x.doctorId });
const t12 = v => { const m = /^(\d{2}):(\d{2})$/.exec(v || ""); if (!m) return ""; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h < 12 ? "ص" : "م"}`; };
const isFix = x => !!x && x.status !== "held" && x.status !== "done" && !!x.dateFix && !x.dateChecked;
function fixTxt(x) { const [d1, d2, t] = String(x.dateFix || "").split("|"); return x.type === "attendance" ? d1 + (t ? " " + t12(t) : "") : d1 === d2 || !d2 ? d1 : `${d1} ← ${d2}`; }
export function payload(x) {
  const pick = k => x[k] || "";
  const info = docInfo(x), d = info.doc || null, br = (!x.branchManual && d?.branch) || x.branch;
  return {
    v: 1, id: x.id, ref: x.ref, type: x.type, branch: br, account: SEHA_ACCOUNTS[br] || null, reopenN: x.reopenN || 0,
    fileNo: pick("fileNo"), doctorAr: d?.ar || "", doctorEn: d?.en || "", doctorSeha: d?.seha || "",
    patientName: pick("patientName"), patientNameEn: pick("patientNameEn"), idNumber: pick("idNumber"), dob: pick("dob"), phone: pick("phone"),
    leaveStart: pick("leaveStart"), leaveEnd: pick("leaveEnd"), leaveDays: pick("leaveDays"), visitDate: pick("visitDate"),
    companionName: pick("companionName"), companionId: pick("companionId"), companionDob: pick("companionDob"), relationship: pick("relationship"),
    doctorName: (info.byStamp ? x.stampDoctor : x.doctorName) || "", stampDoctor: pick("stampDoctor"),
    submitDate: x.createdAt ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(x.createdAt)) : "",
    dateFlag: x.dateFlag && !x.dateChecked ? String(x.dateFlag).slice(0, 220) : "",
    dateLock: isFix(x), dateFix: isFix(x) ? fixTxt(x) : "",
    entryTime: pick("entryTime"), exitTime: pick("exitTime"),
    sentAt: now(),
  };
}
function openByOther(x) {
  const o = x.openedBy;
  if (!o || !x.openedAt || srvNow() - x.openedAt >= LOCK_MS || o === tag()) return "";
  const w = whoOf(o) || "جهاز ثاني";
  return w === label() ? `${w} (جهاز ثاني)` : w;
}
const pendingList = () => [...S.docs.values()].filter(x => x.status !== "held" && !S.doneLocal.has(x.id)).sort((a, b) => a.createdAt - b.createdAt);
const queueItems = () => pendingList().map(x => ({ ...payload(x), sentAt: 0, lockedBy: openByOther(x) }));
let lastQ = "", lastQAt = 0;
async function publishQueue(force) {
  if (!ready() || !liveNow()) return;
  const items = queueItems(), sig = JSON.stringify(items);
  if (!force && sig === lastQ && now() - lastQAt < BEAT - 2000) return;        // الأداة تعتبر القائمة قديمة بعد ٤٥ث → نجددها كل ١٥ث حتى لو ما تغيّرت
  lastQ = sig; lastQAt = now();
  await st.set({ sabaQueue: { at: now(), items: items.slice(0, 200), src: "direct" } });
}
function applyList(list) {
  const ids = new Set(list.map(x => x.id));
  for (const [id, t] of S.doneLocal) if (!ids.has(id) || now() - t > 60000) S.doneLocal.delete(id);
  S.docs = new Map(list.map(x => [x.id, x]));
  S.live = true;
  if (ready()) { syncLocks(list); syncReq(); publishQueue(); }
  sync();
}

/* ---------------- القفل (نفس اللوحة) ---------------- */
async function lockTx(id) {
  return runTransaction(db, async tx => {
    const r = doc(col, id), cur = await tx.get(r);
    if (!cur.exists()) throw Object.assign(new Error("gone"), { code: "gone" });
    const x = cur.data();
    if (x.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy, doneAt: tsMs(x.doneAt) || 0 });
    const at = tsMs(x.openedAt) || 0;
    if (x.openedBy && x.openedBy !== tag() && at && srvNow() - at < LOCK_MS) throw Object.assign(new Error("locked"), { code: "locked", by: x.openedBy, at });
    tx.update(r, { openedBy: tag(), openedAt: serverTimestamp() });
  });
}
async function lockReq(id, why = "") {
  const L = myLocks.get(id) || { act: now(), renew: 0 };
  if (L.busy) return L.busy;
  const run = (async () => {
    try {
      await lockTx(id);
      myLocks.set(id, { act: L.act, renew: now() });
      lockMsg(id, { ok: true });
      return { ok: true };
    } catch (e) {
      if (e?.code === "locked") { myLocks.delete(id); lockMsg(id, { ok: false, reason: "taken", by: whoOf(e.by) }); return { ok: false, by: whoOf(e.by) || "جهاز ثاني", at: e.at }; }
      if (e?.code === "already_done") { myLocks.delete(id); return { ok: false, done: true, doneBy: e.by, doneAt: e.doneAt }; }
      if (e?.code === "gone") { myLocks.delete(id); return { ok: false, gone: true }; }
      authErr(e); console.warn("lock", why, e); return { ok: false, err: e?.code || "net" };
    } finally { const c = myLocks.get(id); if (c) delete c.busy; }
  })();
  myLocks.set(id, { ...L, busy: run });
  return run;
}
async function unlock(id) {
  myLocks.delete(id);
  try { await runTransaction(db, async tx => { const r = doc(col, id), cur = await tx.get(r); if (cur.exists() && cur.data().openedBy === tag()) tx.update(r, { openedBy: "", openedAt: null }); }); }
  catch (e) { console.warn("unlock", e); }
}
const lostSent = new Set();
function lockMsg(id, extra) {
  if (extra.ok) { if (!lostSent.delete(id)) return; } else lostSent.add(id);
  st.set({ sabaLock: { id, ok: !!extra.ok, reason: extra.reason || "", by: extra.by || "", at: now() } });
}
function syncLocks(list) {
  const me = tag();
  for (const x of list) {
    const L = myLocks.get(x.id); if (!L) continue;
    if (x.openedBy && x.openedBy !== me && srvNow() - (x.openedAt || 0) < LOCK_MS) { myLocks.delete(x.id); lockMsg(x.id, { ok: false, reason: "taken", by: whoOf(x.openedBy) }); continue; }
    // القفل انفك (مثلاً اللوحة فكّته) والموظف للحين شغّال عليه في صحة → نرجّعه على طول
    if (!x.openedBy && now() - L.act < IDLE_MS && !L.busy && now() - L.renew > 3000) lockReq(x.id, "relock");
  }
}
setInterval(() => {
  if (!ready()) return;
  for (const [id, L] of [...myLocks]) {
    if (S.live && !S.docs.has(id)) { myLocks.delete(id); continue; }
    if (now() - L.act > IDLE_MS) { unlock(id); lockMsg(id, { ok: false, reason: "idle" }); continue; }
    if (now() - L.renew > RENEW_MS * 1.25 && !L.busy) lockReq(id, "keep");
  }
}, 15000);

/* ---------------- أوامر الأداة في صحة (نفس رسائل اللوحة) ---------------- */
async function onCheck(c) {
  if (!c?.id || !c.at || now() - c.at > 15000 || !ready()) return;
  const L = await lockReq(c.id, "tool");
  let res;
  if (L.err) res = { status: "pending", unverified: true };
  else res = L.ok ? { status: "pending" } : L.by ? { status: "locked", by: L.by, at: L.at } : L.done ? { status: "done", by: L.doneBy, doneAt: L.doneAt } : { status: "gone" };
  if (L.ok) { const k = myLocks.get(c.id); if (k) k.act = now(); }
  await st.set({ sabaCheckRes: { at: c.at, id: c.id, status: res.status, by: res.by || "", doneAt: res.doneAt || 0, unverified: !!res.unverified, via: "direct" } });
  if (res.status === "done" && S.docs.has(c.id)) { S.doneLocal.set(c.id, now()); publishQueue(true); }
}
function onAct(a) {
  if (!a?.id || !ready()) return;
  const L = myLocks.get(a.id);
  if (!L) { if (S.docs.get(a.id)?.status === "pending") lockReq(a.id, "touch"); return; }
  L.act = Math.max(L.act, a.at || now());
  if (now() - L.renew > RENEW_MS) lockReq(a.id, "renew");
}
const releaseT = new Map();
function onReqChange(o, n) {
  // (1.16.1) صورة التقرير: لو اللوحة ما أرسلتها (تبويبها نايم/مقفول) نجيبها بنفسنا — حتى والاتصال المباشر واقف (قراءة وحدة لكل طلب، ما تغيّر شي)
  if (o?.id !== n?.id) imgAt = { id: "", at: 0 };                    // طلب جديد/انفتح من جديد → نجيب صورته (كان لو قفلته وفتحته خلال ٥ دقايق ما تطلع صورته)
  if (n?.id && o?.id !== n.id && authed()) imgFor(n.id);
  if (!ready()) return;
  if (o?.id && o.id !== n?.id) {
    clearTimeout(releaseT.get(o.id));
    releaseT.set(o.id, setTimeout(async () => {
      releaseT.delete(o.id);
      const dones = (await rpc("dones")) || [], cur = await st.get(["sabaReq"]);
      if (dones.some(([, v]) => v?.id === o.id) || S.doneLocal.has(o.id)) return;   // «تم الرفع» في الطريق
      if (cur.sabaReq?.id === o.id) return;
      if (myLocks.has(o.id) || S.docs.get(o.id)?.openedBy === tag()) unlock(o.id);
    }, 3000));
  }
  if (n?.id && o?.id !== n.id) {
    clearTimeout(releaseT.get(n.id));
    if (!myLocks.has(n.id) && now() - (n.sentAt || 0) < 60 * 60000) { myLocks.set(n.id, { act: now(), renew: 0 }); lockReq(n.id, "active"); }
  }
}
// بيانات الطلب المفتوح تعدّلت (من اللوحة أو المريض) → نحدّثها في الأداة
let curReq = null;
async function syncReq() {
  if (!curReq?.id) return;
  const x = S.docs.get(curReq.id); if (!x) return;
  const { sentAt: _s, ...p } = payload(x), { sentAt, ...old } = curReq;
  if (JSON.stringify(old) === JSON.stringify(p)) return;
  curReq = { ...p, sentAt }; await st.set({ sabaReq: curReq });
}
// صورة التقرير للطلب المفتوح (لو اللوحة ما أرسلتها)
let imgAt = { id: "", at: 0 };
async function imgFor(id) {
  if (imgAt.id === id && now() - imgAt.at < 5 * 60000) return;
  imgAt = { id, at: now() };
  await new Promise(r => setTimeout(r, 2500));
  const cur = await st.get(["sabaReq"]);
  if (cur.sabaReq?.id !== id || (await rpc("imgId")) === id) return;
  const x = S.docs.get(id) || (await getDoc(doc(col, id)).then(d => (d.exists() ? fromDoc(d) : null)).catch(() => null));
  if (!x?.imagePath || !String(x.imagePath).startsWith("fs:")) return;
  try {
    const d = await getDoc(doc(db, "imageData", x.imagePath.slice(3)));
    if (!d.exists()) return;
    const url = d.data().data || "";
    if (url.length > 6e6) return;
    const again = await st.get(["sabaReq"]);
    if (again.sabaReq?.id !== id || (await rpc("imgId")) === id) return;
    await st.set({ sabaReqImg: { id, url, pdf: /^data:application\/pdf/i.test(url), at: now() } });
  } catch (e) { imgAt = { id: "", at: 0 }; console.warn("img", e); if (!imgRetry.has(id)) { imgRetry.add(id); setTimeout(() => imgFor(id), 8000); } }
}
const imgRetry = new Set();

/* ---------------- «تم الرفع» (صندوق صادر: يتكرر لين ينحفظ — وما ينحفظ مرتين) ---------------- */
let doneBusy = false;
async function processDone() {
  if (doneBusy || !ready()) return; doneBusy = true;
  try {
    const all = (await rpc("dones")) || [];
    const items = all.filter(([, v]) => v?.at).map(([k, v]) => ({ k, ...v })).sort((a, b) => a.at - b.at);
    for (const d of items) {
      if (now() - d.at > 3 * 864e5 || !d.id) { await st.remove([d.k]); continue; }
      const r = await doneOne(d);
      if (r === "auth") break;
    }
  } finally { doneBusy = false; }
}
async function doneOne(d) {
  const drop = async () => { const keys = [d.k]; const cur = await st.get("sabaDone"); if (cur.sabaDone?.at === d.at) keys.push("sabaDone"); await st.remove(keys); };
  const by = label();
  try {
    await runTransaction(db, async tx => {
      const r = doc(col, d.id), cur = await tx.get(r);
      if (!cur.exists()) throw Object.assign(new Error("gone"), { code: "gone" });
      const x = cur.data();
      if (x.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy, doneAt: tsMs(x.doneAt) || 0 });
      tx.update(r, { ...(d.psl ? { sehaRef: d.psl } : {}), status: "done", doneAt: serverTimestamp(), doneBy: by, openedBy: "", openedAt: null });
    });
    S.doneLocal.set(d.id, now()); myLocks.delete(d.id);
    await st.set({ sabaDoneLog: await doneLog(d.id, S.docs.get(d.id)?.reopenN || 0) });
    await drop(); publishQueue(true);
    return "ok";
  } catch (e) {
    if (e?.code === "already_done") {
      await drop();
      const mine = e.by === by && Math.abs((e.doneAt || now()) - d.at) < 10 * 60000;        // نفس الضغطة انحفظت قبل (الرد ضاع بالنت) → مو تكرار
      if (!mine) { const x = S.docs.get(d.id); await st.set({ sabaDup: { id: d.id, ref: d.ref || x?.ref || "", by: e.by || "", doneAt: e.doneAt || 0, name: x?.patientName || "", at: now() } }); }
      return "dup";
    }
    if (e?.code === "gone") { await drop(); return "gone"; }
    if (authErr(e)) return "auth";
    console.warn("done", e); return "retry";                                                 // النت مقطوع → يبقى في الصندوق ونعيد كل ٣٠ث
  }
}
// نفس سجل اللوحة (SABA_DONE_MARK): الأداة ما تعرض الطلب مرة ثانية إلا لو رجع للانتظار فعلاً
async function doneLog(id, n) {
  const { sabaDoneLog: L = {} } = await st.get("sabaDoneLog");
  const next = Object.fromEntries(Object.entries(L).filter(([, v]) => now() - (v?.at || 0) < 3 * 864e5));
  if (!(next[id] && next[id].n >= (n || 0))) next[id] = { at: now(), n: n || 0 };
  return next;
}

/* ---------------- طلب التعديل من صحة ---------------- */
const waPhone = p => { const d = String(p || "").replace(/\D/g, "").replace(/^966/, "").replace(/^0/, ""); return d.length === 9 ? "966" + d : ""; };
const fixCtx = x => Object.fromEntries(["patientName", "idNumber", "dob", "leaveStart", "leaveEnd", "visitDate"].filter(k => x[k]).map(k => [k, String(x[k]).slice(0, 120)]));
const fixBusy = new Set();
async function onFix(m) {
  if (!m?.at || !m.id || !ready() || fixBusy.has(m.at) || now() - m.at > 20000) return;
  fixBusy.add(m.at);
  const reply = async r => { await st.set({ sabaFixRes: { at: m.at, via: "direct", ...r } }); await st.remove(["sabaFixReq"]); };
  try {
    let x = S.docs.get(m.id);
    if (!x) { const d = await getDoc(doc(col, m.id)); x = d.exists() ? fromDoc(d) : null; if (x && !["pending", "held"].includes(x.status)) x = null; }
    if (!x) return reply({ ok: false, msg: "الطلب مو موجود بالانتظار (يمكن انرفع أو انحذف)" });
    if (x.status === "held" && x.fixToken) return reply({ ok: false, msg: `انرسل له طلب تعديل من قبل${x.heldBy ? ` (${x.heldBy})` : ""} — ما نرسل مرتين` });
    if (!waPhone(x.phone)) return reply({ ok: false, msg: "رقم جوال المريض غير صحيح — صحّحه من اللوحة" });
    const newType = ["sick", "companion", "attendance"].includes(m.newType) && m.newType !== x.type ? m.newType : null;
    const fields = (Array.isArray(m.fields) ? m.fields : []).filter(k => fixFieldsFor(newType || x.type).some(f => f.k === k));
    if (!fields.length) return reply({ ok: false, msg: "اختر الخانة الغلط" });
    const note = String(m.note || "").slice(0, 200), by = label();
    const values = {}; fields.forEach(k => { if (k !== "photo" && x[k]) values[k] = x[k]; });
    const auto = S.bot?.state === "connected" && fresh();                                   // البوت متصل (من النسخة الحيّة — بدون قراءة)
    const fr = doc(collection(db, "fixes")), id = fr.id;
    const message = fixMessage({ name: x.patientName, ref: x.ref, type: x.type, newType, fields, note, link: `${SITE}?fix=${id}` });
    const data = { fields, values, note, by, message, sendStatus: auto ? "queued" : "manual", ...(newType ? { newType, ctx: fixCtx(x) } : {}) };
    await runTransaction(db, async tx => {
      const rr = doc(col, x.id), cur = (await tx.get(rr)).data() || {};
      if (cur.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.doneBy });
      if (cur.status === "held" && cur.fixToken) throw Object.assign(new Error("already_fixing"), { code: "already_fixing", by: cur.heldBy, at: tsMs(cur.heldAt) || null });
      tx.set(fr, { ...data, reqId: x.id, ref: x.ref || "", name: x.patientName || "", phone: x.phone || "", type: x.type, status: "open", createdAt: serverTimestamp() });
      tx.update(rr, { status: "held", holdReason: "data", holdNote: data.note || "بانتظار تعديل المريض", heldAt: serverTimestamp(), heldBy: data.by || "", fixToken: id, fixAt: serverTimestamp() });
    });
    myLocks.delete(x.id);
    await reply({ ok: true, auto, wa: auto ? "" : `https://wa.me/${waPhone(x.phone)}?text=${encodeURIComponent(message)}` });
  } catch (e) {
    if (e?.code === "already_done") return reply({ ok: false, msg: `هذا الطلب رفعه ${e.by || "موظف ثاني"} — ما انرسل تعديل` });
    if (e?.code === "already_fixing") return reply({ ok: false, msg: `${e.by || "موظف ثاني"} أرسل له طلب تعديل — ما نرسل مرتين` });
    authErr(e); console.warn("fix", e);
    return reply({ ok: false, msg: "ما قدرت أنشئ طلب التعديل — تأكد من الاتصال" });
  } finally { setTimeout(() => fixBusy.delete(m.at), 60000); }
}

/* ---------------- مقارنة هادية مع قائمة اللوحة (والاتصال المباشر واقف) ---------------- */
// (1.16.1) ترتيب المفاتيح ما يهم: قائمة اللوحة تمر على تخزين كروم وهو يرتّب مفاتيح الكائنات أبجدياً (كان يطلّع «فرق» وهمي في account)
const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(i => [i, x[i]])) : x));
export function diffQueues(mine, board) {
  const strip = ({ sentAt, lockedBy, ...r }) => r;
  const a = new Map(mine.map(x => [x.id, strip(x)])), b = new Map(board.map(x => [x.id, strip(x)]));
  const miss = [...b.keys()].filter(k => !a.has(k)).length, extra = [...a.keys()].filter(k => !b.has(k)).length, f = new Set();
  for (const [k, x] of a) { const y = b.get(k); if (!y) continue; for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) if (stable(x[key] ?? "") !== stable(y[key] ?? "")) f.add(key); }
  return { same: !miss && !extra && !f.size, text: `ناقص ${miss} · زايد ${extra} · خانات ${[...f].slice(0, 6).join(",") || "0"} · من ${b.size}` };
}
let cmpT = null;
function onBoardQueue(bq) {
  if (!bq?.items || !authed() || !S.live || !fresh() || ready()) return;
  clearTimeout(cmpT);
  cmpT = setTimeout(() => {
    if (now() - bq.at > 20000 || !S.live || !fresh()) return;
    const r = diffQueues(queueItems(), bq.items);
    if (r.same) S.ok++; else { S.bad++; S.last = r.text; }
    report(!r.same);
  }, 6000);
}
function report(force) {
  if (!rdb || !S.user || !S.devId || (!force && now() - S.diagAt < 10 * 60000)) return;
  S.diagAt = now();
  rtPut("diag/t" + S.devId.slice(0, 30), { at: { ".sv": "timestamp" }, ok: S.ok, bad: S.bad, fail: S.fail, mode: "tool", v: VER.slice(0, 20), last: `${mode()}${S.last ? " · " + S.last : ""}`.slice(0, 300) }).catch(() => {});   // بدون أسماء (public/health مفتوح للقراءة)
}

/* ---------------- الحالة للجسر والأداة ---------------- */
async function sync() {
  await st.set({ sabaDirect: { ver: VER, mode: mode(), ready: ready(), live: liveNow(), at: now(), err: S.err, uid: S.user?.uid || "", n: S.docs.size } });
}
function authErr(e) {
  if (e?.code !== "permission-denied" && e?.code !== "unauthenticated") return false;
  S.err = e.code; S.fail++; sync(); return true;
}

/* ---------------- الدورة ---------------- */
let doneTry = 0, wasReady = false;
function tick() {
  if (S.user && rtUrl && !rtUn.length && !S.err) openRt(rtUrl);
  const r = ready();
  if (r && !wasReady) { resync(); publishQueue(true); }
  wasReady = r;
  if (r) { publishQueue(); if (now() - doneTry > 30000) { doneTry = now(); processDone(); } }
  sync(); report(false);
}
setInterval(tick, BEAT);

// الدخول: مرة وحدة من اللوحة (توكن من البوت) ويتحفظ في الأداة
let tokBusy = false, needAt = 0;
async function useToken(t) {
  if (!t?.token || tokBusy) return; tokBusy = true;
  try { if (RT_OK.test(t.url || "")) { await st.set({ sabaRtUrl: t.url }); openRt(t.url); } await signInWithCustomToken(auth, t.token); await st.set({ sabaDirectAuthed: now() }); }
  catch (e) { console.warn("token", e); S.err = "token:" + String(e?.code || "").slice(0, 40); }
  finally { tokBusy = false; await st.remove(["sabaDirectTok"]); }
}
async function needAuth() { if ((S.user && rtUrl) || now() - needAt < 120000) return; needAt = now(); await st.set({ sabaDirectNeedAuth: now() }); }

async function resync() {
  const v = await st.get(["sabaMe", "sabaReq", "sabaDirectTok", "sabaRtUrl", "sabaDevId", "sabaCheck", "sabaFixReq"]);
  if (v.sabaMe?.tag) S.me = v.sabaMe;
  S.devId = v.sabaDevId || S.devId;
  if (!S.devId) { S.devId = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => (b % 36).toString(36)).join(""); await st.set({ sabaDevId: S.devId }); }
  if (v.sabaRtUrl && !rtUrl) openRt(v.sabaRtUrl);
  if (curReq?.id !== v.sabaReq?.id) onReqChange(curReq, v.sabaReq);
  curReq = v.sabaReq || null;
  if (v.sabaDirectTok) useToken(v.sabaDirectTok);
  if (v.sabaCheck && now() - v.sabaCheck.at < 8000) onCheck(v.sabaCheck);
  if (v.sabaFixReq) onFix(v.sabaFixReq);
  processDone();
}
onChanged(ch => {
  const nv = k => ch[k]?.newValue;
  if (ch.sabaMe && nv("sabaMe")?.tag) { S.me = nv("sabaMe"); tick(); }
  if (nv("sabaDirectTok")) useToken(nv("sabaDirectTok"));
  if (nv("sabaDirectOut")) { signOut(auth).catch(() => {}); st.remove(["sabaDirectAuthed"]); }
  if (nv("sabaBoardQ")) onBoardQueue(nv("sabaBoardQ"));
  if (nv("sabaCheck")) onCheck(nv("sabaCheck"));
  if (nv("sabaAct")) onAct(nv("sabaAct"));
  if (nv("sabaUnlock")?.id && ready()) { const u = nv("sabaUnlock"); if (myLocks.has(u.id) || S.docs.get(u.id)?.openedBy === tag()) unlock(u.id); }
  if ("sabaReq" in ch) { const o = curReq; curReq = nv("sabaReq") || null; if (o?.id !== curReq?.id) onReqChange(o, curReq); }
  if (nv("sabaWantQueue")) publishQueue(true);
  if (nv("sabaFixReq")) onFix(nv("sabaFixReq"));
  if (Object.keys(ch).some(k => k.startsWith("sabaDone_") && ch[k].newValue)) processDone();
});

onAuthStateChanged(auth, u => {
  S.user = u || null; S.err = "";
  if (!u) { closeRt(); S.docs = new Map(); needAuth(); sync(); return; }
  if (rtUrl) openRt(rtUrl);
  loadBranches(); tick();
  if (curReq?.id) setTimeout(() => { if (curReq?.id && authed()) imgFor(curReq.id); }, 3000);
});
setInterval(() => { if (!S.user || !rtUrl) needAuth(); else loadBranches(); }, 60000);
resync();
