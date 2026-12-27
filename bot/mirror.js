// (3.5.0) القائمة الحيّة في Realtime Database — قراءتها ما تنحسب من حد Firestore (٥٠ ألف/يوم)
//  • /q/{id}      نسخة من طلبات «الانتظار + المعلّق» (البوت يسمع Firestore مرة وحدة وينسخ؛ اللوحات والأداة تقرا من هنا)
//  • /meta        نبض البوت كل ٣٠ ثانية + حالة الواتساب (بدل مستند bot/status اللي كان يكلّف قراءة لكل لوحة كل ٥ دقايق)
//  • /staff/{uid} قائمة الموظفين (للقواعد: ما يقرا القائمة إلا موظف)
//  • /cfg         queue = "fs" | "rtdb" — من وين تقرا اللوحات. يتحوّل تلقائي بعد ما تتأكد اللوحات إن النسختين متطابقتين (/diag)
//  • /tokreq → /tok  دخول أداة صحة: اللوحة تطلب، البوت يطلّع توكن لنفس الموظف، الأداة تدخل فيه مرة وحدة
// كل الكتابات (تم الرفع، القفل، التعليق) باقية في Firestore بمعاملاتها — هذي نسخة للقراءة بس، ولو وقفت اللوحات ترجع لـ Firestore لحالها.
import { getDatabaseWithUrl, ServerValue } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";

const STAFF = "auth != null && auth.provider !== 'anonymous' && root.child('staff').child(auth.uid).val() === true";
export const RTDB_RULES = { rules: {
  ".read": false, ".write": false,
  q: { ".read": STAFF },
  meta: { ".read": STAFF },
  cfg: { ".read": STAFF },
  tokreq: { $uid: { $dev: {
    ".write": `auth != null && auth.uid === $uid && ${STAFF}`,
    ".validate": "$dev.matches(/^[A-Za-z0-9_-]{6,40}$/) && newData.hasChildren(['at']) && newData.child('at').val() === now && (!newData.hasChild('v') || (newData.child('v').isString() && newData.child('v').val().length <= 20))",
    at: { ".validate": true }, v: { ".validate": true }, $other: { ".validate": false },
  } } },
  tok: { $uid: { ".read": "auth != null && auth.uid === $uid" } },
  diag: { $dev: {
    ".write": STAFF,
    ".validate": "$dev.matches(/^[A-Za-z0-9_-]{6,40}$/) && newData.hasChildren(['at']) && newData.child('at').val() === now",
    at: { ".validate": true }, ok: { ".validate": "newData.isNumber()" }, bad: { ".validate": "newData.isNumber()" }, fail: { ".validate": "newData.isNumber()" },
    mode: { ".validate": "newData.isString() && newData.val().length <= 10" }, v: { ".validate": "newData.isString() && newData.val().length <= 20" },
    last: { ".validate": "newData.isString() && newData.val().length <= 300" }, $other: { ".validate": false },
  } },
} };

const BAD_KEY = /[.$#\[\]\/]/;
/** مستند Firestore → قيمة تنحفظ في RTDB: التواريخ بالملّي ثانية، بدون undefined/null، بدون مفاتيح ممنوعة */
export function pack(v, depth = 0) {
  if (v == null) return null;
  if (typeof v?.toMillis === "function") return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (Array.isArray(v)) return depth > 4 ? null : v.map(x => pack(x, depth + 1) ?? "");
  if (typeof v === "object") {
    if (depth > 4) return null;
    const o = {}; let n = 0;
    for (const [k, x] of Object.entries(v)) { if (!k || BAD_KEY.test(k)) continue; const y = pack(x, depth + 1); if (y != null) { o[k] = y; n++; } }
    return n ? o : null;
  }
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return v.length > 4000 ? v.slice(0, 4000) : v;
  return typeof v === "boolean" ? v : null;
}
export const urlCandidates = (project, env = "") => [...new Set([String(env || "").trim().replace(/\/+$/, ""),
  `https://${project}-default-rtdb.europe-west1.firebasedatabase.app`, `https://${project}-default-rtdb.firebaseio.com`, `https://${project}-default-rtdb.asia-southeast1.firebasedatabase.app`, `https://${project}.firebaseio.com`].filter(Boolean))];
const riyadhHour = (t = Date.now()) => new Date(t + 3 * 3600e3).getUTCHours();

/** قرار التحويل التلقائي — دالة صافية (للاختبار). cfg = /cfg الحالي، diag = /diag، now = الوقت */
export function decideMode({ env = "auto", cfg = {}, diag = {}, now = Date.now() }) {
  if (env === "fs" || env === "rtdb") return { queue: env, why: "من الإعدادات (QUEUE_MODE)" };
  if (cfg.manual === "fs" || cfg.manual === "rtdb") return { queue: cfg.manual, why: "بأمر أنس" };
  if (cfg.queue === "rtdb") return { queue: "rtdb", why: "شغّال" };
  const since = +cfg.since || now, devs = Object.values(diag || {}).filter(d => d && now - (+d.at || 0) < 24 * 3600e3 && d.mode === "fs");
  const good = devs.filter(d => (+d.ok || 0) >= 20 && !(+d.bad || 0) && !(+d.fail || 0)), bad = devs.filter(d => (+d.bad || 0) > 0 || (+d.fail || 0) > 0);
  if (bad.length) return { queue: "fs", why: `${bad.length} جهاز لقى فرق بين النسختين — ما حوّلت` };
  if (now - since < 2 * 3600e3) return { queue: "fs", why: "النسخة توها اشتغلت (أقل من ساعتين)" };
  if (good.length < 2) return { queue: "fs", why: `ناطر تأكيد اللوحات (${good.length}/2 جهاز تأكد)` };
  const h = riyadhHour(now);
  if (h < 3 || h >= 6) return { queue: "fs", why: "جاهز — يتحوّل بين ٣ و٦ الفجر" };
  return { queue: "rtdb", why: `تأكدت ${good.length} لوحات إن النسختين متطابقتين` };
}

export function startMirror({ db, log, project, version, envUrl = process.env.RTDB_URL || "", envMode = String(process.env.QUEUE_MODE || "auto").toLowerCase(), botStatus = () => ({}), onState = () => {}, deps = {} }) {
  const getDb = deps.getDb || (url => getDatabaseWithUrl(url)), mint = deps.mint || ((uid, claims) => getAuth().createCustomToken(uid, claims));
  const S = { ok: false, url: "", n: 0, bytes: 0, at: 0, err: "", staff: new Set(), cfg: {}, diag: {}, mode: "fs", why: "", minted: 0, unsub: [] };
  let rdb = null, timers = [], first = true, stopped = false;
  const warn = (e, what) => { S.err = `${what}: ${String(e?.message || e).slice(0, 160)}`; log.warn({ err: String(e?.message || e) }, "النسخة الحيّة — " + what); };

  async function connect() {
    for (const url of urlCandidates(project, envUrl)) {
      try { const d = getDb(url); await d.setRules(JSON.stringify(RTDB_RULES)); rdb = d; S.url = url; return true; }
      catch (e) { S.err = String(e?.message || e).slice(0, 200); }
    }
    return false;
  }
  // (3.7.4) النبض يمشي بس والقائمة منسوخة وسليمة (S.ok). لو مستمع Firestore طاح (مثلاً خلصت القراءات) والبوت نفسه شغال، كان النبض يستمر
  // والأداة/اللوحات تحسب النسخة حيّة وهي واقفة. الحين: النبض يوقف → بعد دقيقتين ونص يرجعون للطريقة القديمة لحالهم. باقي /meta (الإعدادات وحالة الواتساب) يتحدث عادي.
  const hb = () => rdb?.ref("meta").update({ ...(S.ok ? { hb: ServerValue.TIMESTAMP } : {}), ok: !!S.ok, v: version, n: S.n, bytes: S.bytes, bot: pack(botStatus()) || {},
    cfg: { tool: S.cfg.tool === "on" ? "on" : "off", queue: S.cfg.queue || "fs", ...(S.cfg.toolMin ? { toolMin: String(S.cfg.toolMin) } : {}), ...(S.cfg.toolDev ? { toolDev: S.cfg.toolDev } : {}) } }).catch(e => warn(e, "النبض"));   // إعدادات الأداة هنا بعد (الأداة تسمع /meta و /q بس)
  async function applyMode() {
    const d = decideMode({ env: envMode, cfg: S.cfg, diag: S.diag });
    S.why = d.why;
    if (d.queue !== S.cfg.queue) { await rdb.ref("cfg").update({ queue: d.queue, ...(d.queue === "rtdb" ? { flipAt: ServerValue.TIMESTAMP } : {}) }).catch(e => warn(e, "التحويل")); log.info({ queue: d.queue, why: d.why }, "النسخة الحيّة — مصدر القائمة"); }
    S.mode = d.queue; onState(state());
  }
  function listenQueue() {
    first = true;
    const un = db.collection("requests").where("status", "in", ["pending", "held"]).onSnapshot(s => {
      if (first) {
        first = false;
        const all = {}; s.forEach(d => { const v = pack(d.data()); if (v) all[d.id] = v; });
        S.n = s.size; S.bytes = JSON.stringify(all).length; S.at = Date.now();
        rdb.ref("q").set(all).then(() => { S.ok = true; S.err = ""; hb(); log.info({ n: S.n, kb: Math.round(S.bytes / 1024) }, "النسخة الحيّة — القائمة انسخت"); }).catch(e => { S.ok = false; warn(e, "نسخ القائمة"); });
        return;
      }
      const upd = {};
      for (const ch of s.docChanges()) upd[ch.doc.id] = ch.type === "removed" ? null : pack(ch.doc.data());
      S.n = s.size; S.at = Date.now();
      if (Object.keys(upd).length) rdb.ref("q").update(upd).catch(e => { S.ok = false; warn(e, "تحديث القائمة"); relisten(); });
    }, e => { S.ok = false; warn(e, "مستمع القائمة"); relisten(); });
    S.unsub.push(un);
  }
  let relT = null;
  const relisten = () => { if (stopped || relT) return; relT = setTimeout(() => { relT = null; try { S.unsub.splice(0).forEach(u => u()); } catch {} listenQueue(); listenStaff(); }, 60000); };
  function listenStaff() {
    const un = db.collection("staff").onSnapshot(s => {
      const next = {}; s.forEach(d => { next[d.id] = true; });
      S.staff = new Set(Object.keys(next));
      rdb.ref("staff").set(next).catch(e => warn(e, "قائمة الموظفين"));
    }, e => warn(e, "مستمع الموظفين"));
    S.unsub.push(un);
  }
  function listenTokens() {
    const busy = new Set();
    rdb.ref("tokreq").on("value", snap => {
      snap.forEach(u => { u.forEach(d => {
        const uid = u.key, dev = d.key, k = uid + "/" + dev; if (busy.has(k)) return; busy.add(k);
        (async () => {
          try {
            if (!S.staff.has(uid) || !/^[A-Za-z0-9_-]{6,40}$/.test(dev)) throw new Error("مو موظف");
            const t = await mint(uid, { tool: true, dev });
            await rdb.ref(`tok/${uid}/${dev}`).set({ t, at: ServerValue.TIMESTAMP });
            S.minted++; log.info({ dev }, "النسخة الحيّة — دخول أداة صحة");
            timers.push(setTimeout(() => rdb?.ref(`tok/${uid}/${dev}`).remove().catch(() => {}), 5 * 60000));   // التوكن بيانات دخول — ما يبقى
          } catch (e) { warn(e, "توكن الأداة"); }
          await rdb.ref(`tokreq/${uid}/${dev}`).remove().catch(() => {});
          busy.delete(k);
        })();
      }); });
    }, e => warn(e, "طلبات الدخول"));
  }
  function listenCfg() {
    rdb.ref("cfg").on("value", s => { const was = JSON.stringify([S.cfg.tool, S.cfg.toolMin, S.cfg.toolDev]); S.cfg = s.val() || {}; if (JSON.stringify([S.cfg.tool, S.cfg.toolMin, S.cfg.toolDev]) !== was) hb(); }, e => warn(e, "cfg"));
    rdb.ref("diag").on("value", s => { S.diag = s.val() || {}; }, e => warn(e, "diag"));
  }
  const state = () => ({ tool: S.cfg.tool === "on" ? "on" : "off", ok: S.ok, url: S.url, n: S.n, kb: Math.round(S.bytes / 1024), at: S.at, mode: S.mode, why: S.why, err: S.err, staff: S.staff.size, minted: S.minted,
    devs: Object.fromEntries(Object.entries(S.diag || {}).slice(0, 30).map(([k, d]) => [k.slice(0, 6), `${d?.mode || "?"} ${d?.v ? "v" + String(d.v).slice(0, 10) + " " : ""}ok${+d?.ok || 0} bad${+d?.bad || 0} fail${+d?.fail || 0}${d?.last ? " · " + String(d.last).slice(0, 80) : ""}`])) });

  async function boot() {
    if (stopped) return;
    if (!(await connect())) {                                             // ما انفتحت قاعدة Realtime Database في المشروع للحين → نجرّب كل ربع ساعة (اللوحات تكمل على Firestore عادي)
      log.warn({ err: S.err }, "النسخة الحيّة — Realtime Database مو مفعّلة في المشروع (تنفتح من Firebase Console مرة وحدة)");
      onState(state()); timers.push(setTimeout(boot, 15 * 60000)); return;
    }
    log.info({ url: S.url }, "النسخة الحيّة — اتصلت");
    db.doc("public/rt").set({ url: S.url, at: Date.now() }).catch(e => warn(e, "public/rt"));      // اللوحات تعرف العنوان من هنا (قراءة وحدة عند فتح اللوحة)
    const c = (await rdb.ref("cfg").get().catch(() => null))?.val() || {};
    S.cfg = c;
    if (!c.since || !c.queue) await rdb.ref("cfg").update({ ...(c.queue ? {} : { queue: "fs" }), ...(c.since ? {} : { since: ServerValue.TIMESTAMP }) }).catch(e => warn(e, "cfg"));
    listenCfg(); listenStaff(); listenQueue(); listenTokens();
    timers.push(setInterval(hb, 30000), setInterval(() => applyMode().catch(() => {}), 5 * 60000));
    timers.push(setTimeout(() => applyMode().catch(() => {}), 20000));
    // كل ٦ ساعات: نمسح تقارير اللوحات القديمة (أكثر من يومين)
    timers.push(setInterval(() => { for (const [k, d] of Object.entries(S.diag || {})) if (Date.now() - (+d?.at || 0) > 2 * 864e5) rdb.ref("diag/" + k).remove().catch(() => {}); }, 6 * 3600e3));
  }
  boot().catch(e => warn(e, "التشغيل"));

  return {
    state,
    /** «وقف/شغل القائمة السريعة» من أنس */
    async setManual(mode) { if (!rdb) return false; await rdb.ref("cfg").update({ manual: mode || null }); S.cfg = { ...S.cfg, manual: mode || null }; await applyMode(); return true; },
    /** «شغل/وقف الاتصال المباشر» — أداة صحة تشتغل بدون اللوحة */
    async setTool(on) { if (!rdb) return false; await rdb.ref("cfg").update({ tool: on ? "on" : "off" }); S.cfg = { ...S.cfg, tool: on ? "on" : "off" }; await hb(); onState(state()); return true; },
    /** قبل الإطفاء: اللوحات تعرف إنه تحديث (تصبر ٥ دقايق قبل ما ترجع لـ Firestore) */
    async bye() { stopped = true; timers.forEach(t => { clearTimeout(t); clearInterval(t); }); try { S.unsub.forEach(u => u()); } catch {} if (rdb) await rdb.ref("meta").update({ restart: ServerValue.TIMESTAMP }).catch(() => {}); },
  };
}

const ON = /^(شغل|شغّل|فعل|فعّل|رجع|رجّع)\s+(ال)?قا[ئي]م[ةه]\s+(ال)?سريع[ةه]\s*$/, OFF = /^(وقف|وقّف|اوقف|طفي|طف|سكر)\s+(ال)?قا[ئي]م[ةه]\s+(ال)?سريع[ةه]\s*$/, AUTO = /^(ال)?قا[ئي]م[ةه]\s+(ال)?سريع[ةه]\s+تلقا[ئي]ي\s*$/, Q = /^(حال[ةه]|وضع|وش وضع|ايش وضع)\s+(ال)?قا[ئي]م[ةه]\s+(ال)?سريع[ةه]\s*[؟?]?\s*$/;
/** أوامر أنس في الخاص — ترجع نص الرد أو null */
export async function queueCmd(M, text) {
  const t = String(text || "").trim(); if (!M || t.length > 40) return null;
  const st = () => { const s = M.state(); return !s.url ? "القائمة السريعة مو مفعّلة للحين (Realtime Database ما انفتحت في المشروع)." : `القائمة السريعة: ${s.mode === "rtdb" ? "شغّالة ✅ (اللوحات تقرا بدون ما تنحسب قراءات)" : "واقفة — اللوحات على Firestore"}\n${s.why}\nالنسخة: ${s.ok ? `سليمة، ${s.n} طلب (${s.kb}KB)` : "فيها مشكلة: " + s.err}`; };
  const TON = /^(شغل|شغّل|فعل|فعّل)\s+(ال)?اتصال\s+(ال)?مباشر\s*$/, TOFF = /^(وقف|وقّف|اوقف|طفي|طف|سكر)\s+(ال)?اتصال\s+(ال)?مباشر\s*$/, TQ = /^(حال[ةه]|وضع)\s+(ال)?اتصال\s+(ال)?مباشر\s*[؟?]?\s*$/;
  const tools = () => { const s = M.state(), d = Object.values(s.devs || {}).filter(x => /^tool /.test(x)); return `الاتصال المباشر (أداة صحة بدون اللوحة): ${s.tool === "on" ? "شغّال ✅" : "واقف"}\nأجهزة فيها الأداة الجديدة: ${d.length}${d.length ? "\n" + d.map(x => "• " + x.replace(/^tool /, "")).join("\n") : ""}`; };
  if (TQ.test(t)) return tools();
  if (TON.test(t)) return (await M.setTool(true)) ? "تمام، شغّلت الاتصال المباشر — الأداة تشتغل بدون اللوحة (خلال نص دقيقة).\n" + tools() : st();
  if (TOFF.test(t)) return (await M.setTool(false)) ? "تمام، وقفته — الأداة رجعت تشتغل عن طريق اللوحة زي أول." : st();
  if (Q.test(t)) return st();
  if (ON.test(t)) return (await M.setManual("rtdb")) ? "تمام، شغّلت القائمة السريعة.\n" + st() : st();
  if (OFF.test(t)) return (await M.setManual("fs")) ? "تمام، وقفتها — اللوحات رجعت تقرا من Firestore على طول.\n(ترجع تلقائي: «القائمة السريعة تلقائي»)" : st();
  if (AUTO.test(t)) return (await M.setManual(null)) ? "تمام، رجعتها تلقائي.\n" + st() : st();
  return null;
}
