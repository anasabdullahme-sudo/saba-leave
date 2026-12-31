// قروب «For information saba 1»: البوت يقرأ رسايل الاستقبال عن الأطباء (وقف، فاضي، غائب، متأخر…)
// ويحدّث صفحة أطباء البوادي + يطلع تنبيه في كروم. ما يكتب أي رد في القروب — بس ✅ على الرسالة اللي فهمها.
import { FieldValue } from "firebase-admin/firestore";
import { initChangelog, onBoard, onToday, onPlan, note as clNote, planWhat } from "./changelog.js";
import { initBrain, handle as brainHandle, noteOut, noteIn, lastBotText, bootFixes, setAssist, weekDur } from "./brain.js";
import { telOf, normRoom, normTel, setTel } from "./phones.js";                       // (3.9.4) تلفون العيادة ثابت مع رقمها
import { initTel, telCmd, telUndo, telAt, telExt, healTels } from "./clinictel.js";
import { initShifts } from "./shifts.js";
import { initPrep, prepApplied, prepList, scanHours } from "./prep.js";
import { can } from "./perms.js";
import { altsOf, shiftsFor as shFor, setAlts, putDays, planOf, weekSch, startOf, weekTxt, weekMap, shTxt, sameShifts, tableIn, isWeekRow, hasTitle, permSaid, permTextOf, endDateIn, groupsOf } from "./week.js";
import { ai, aiReady, aiStats } from "./ai.js";
import { initMenu, sendMenu, MENU_RE } from "./menu.js";
import { readStats } from "./store.js";
import { nowMs } from "./clock.js";
import { isOpenEnded, isPermanentLeave, branchIn, isGP, nameCandidates, minutesInText, timeSaid, deniesVacation, saidYesRemove, saidKeep, fitPair, coverPairs, coverSaid, coverRest, lastDayIn, afterLastDay, lastDayPlan, saidQuit, untilDayIn, bawadiHours, bawadiFit, endWritten } from "./rules.js";
import { sendPoll, onPoll, setPollCc } from "./polls.js";
import { lessonsBlock, addFix, initLessons } from "./lessons.js";
import { aiStrong, strongReady } from "./ai.js";
import { noteRemoveQ, closeRemoveQ, initGuard, guardOn, gstat, gateEvents, review, isRisky, snapshot, snapshotFresh, saveUndo, undo as guardUndo, undoCodeIn, lastUndo, lastUndoAt, readSaved, askAuthor, onGuardVote, arbiter, choose, pollPre, pollCc, logMsg, guardCmd, reviewMode, shadowReview, dayWordHit, pickAnswer, closePend, setAskWriter } from "./guard.js";   // (3.7.0) الحارس · (3.7.1) المراجع «مراقب بس»

import { initUmode, uMode, uCmd, readNew, noteShadow, judge as judgeNew, askWriter } from "./umode.js";       // (3.8.0) القارئ الجديد
import { sigOf, world } from "./understand.js";
import { resolve as whoIs, mentioned as namedIn } from "./who.js";
import { announce, startIn, depFor, cleanName, specOfName, extrasIn, fullName, nameLike, missing, dayAr } from "./newdoc.js";   // (3.8.4) إعلان طبيب جديد

const GROUP_NAME = process.env.GROUP_NAME || "For information saba 1";
// (3.7.0) الحارس شغال لهالتطبيق؟ (مو لزر الطبيب، ولا قائمة أنس، ولا خطة محفوظة ينطبق يومها — هذي مؤكدة أصلاً)
const GUARD = ctx => guardOn() && !ctx?.noGuard && !ctx?.admin && !ctx?.planned;
const TZ = "Asia/Riyadh";
const DAY = 864e5;

let db, log, getSock, gemini, models, admins = [], majed = "";
let groupJid = "";                       // نعرفه من اسم القروب أول مرة
const subjects = new Map();             // jid → اسم القروب (كاش)
let board = null, today = null, planCur = null, lastBoardAt = 0;         // نسخ محلية (onSnapshot)

// (3.4.1) تصحيح لمرة وحدة من صورة الموارد البشرية (أنس 17/12): د. سحر محمد إجازتها 05/12 → 31/12 (كانت مسجّلة لين 02/01)
// ما يغيّر شي إلا لو الإجازة نفسها للحين على التاريخ الغلط
async function fixOnce() {
  try {
    await db.runTransaction(async tx => {
      const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
      const v = (cur.vacations || []).find(x => x.id === "wsac7u2" && x.doctorId === "nsvukis" && x.start === "2026-12-05" && x.end === "2027-01-02");
      if (!v) return;
      const next = structuredClone(cur);
      next.vacations.find(x => x.id === "wsac7u2").end = "2026-12-31";
      next.log = [{ at: Date.now(), by: "البوت (أنس — تصحيح من صورة الموارد البشرية)", what: "إجازة د. سحر محمد: النهاية 31/12 (بدل 02/01)" }, ...(cur.log || [])].slice(0, 60);
      next.updatedAt = Date.now(); next.updatedBy = "البوت";
      tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "تصحيح إجازة" }); tx.set(ref, next);
      log.info("صححت نهاية إجازة د. سحر محمد → 2026-12-31");
    });
  } catch (e) { log.warn({ err: String(e?.message || e) }, "تصحيح إجازة سحر"); }
}
export function initGroup(opts) {
  ({ db, log, getSock, gemini, models } = opts);
  setTimeout(fixOnce, 45000);
  initMenu({ log, docs, getBoard: () => board, getToday: () => today, nowR, isoPlus, shortName, hm, shiftsFor: shFor, restorePrev: () => restorePrev(true),   // (3.0.0) القائمة
    applyStatus: async (d, kind) => {
      const ev = { doctor_id: d.id, name: shortName(d.name), kind }, cx = { text: "", by: "أنس (القائمة)", rep: [], admin: true, confirmed: true };
      const done = await apply([ev], cx).catch(err => { cx.err = String(err?.message || err); return []; });
      if (!done.length) return { ok: false, why: cx.err || cx.rep.join(" ") || "ما انطبق" };
      const bad = await verifyApplied([ev], cx).catch(err => [String(err?.message || err)]);
      return { ok: !bad.length, why: bad.join("، ") };
    },
    stats: () => { const a = aiStats(), r = readStats(); return [`📊 الذكاء: ${a.claudeOn ? "Claude (" + a.model + ")" : "Gemini " + a.model}`, `صرف الشهر: ${a.monthUsd}$ من ${a.capUsd}$ (≈ ${(a.monthUsd * 3.75).toFixed(1)} من ${(a.capUsd * 3.75).toFixed(0)} ريال)`, `طلبات: Claude ${a.claude} · Gemini ${a.gemini} · فشل ${a.fail}`, `توكنز: دخل ${a.inTok} · خرج ${a.outTok} · كاش ${a.cacheTok}`, `قراءات Firebase من البوت (من آخر تشغيل): مستمع ${r.listener} · ملفات البوت ${r.owned} · مباشرة ${r.passthrough}`].join("\n"); } });
  onPoll("opt", async (opt, c, { say }) => {                 // (3.0.0) ضغطة على خيار = نفس الرد برقمه
    const items = ((await db.doc("bot/pending_clarify").get()).data()?.items || []);
    const it = items.find(i => i.code === c.code);
    if (!it) return say("هذا السؤال انتهى أو انحل قبل.");
    const idx = (it.opts || []).findIndex(o => String(o.label).slice(0, 100) === opt);
    if (idx < 0) return say("تمام — اكتب لي الصح واسحب رسالتي اللي فيها #" + c.code);
    await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) });
    const o = it.opts[idx];
    let r = await applyOption(it, o).catch(err => ({ ok: false, why: String(err?.message || err).slice(0, 120) }));
    if (r.none) return say("تمام، تجاهلتها.");
    if (r.asked) return;                                                           // (3.9.5) سؤال ثاني انرسل (لين متى؟ / ثابت ولا لتاريخ؟)
    if (!r.ok) { const r2 = await applyOption(it, o).catch(() => r); if (r2.ok) r = r2; }
    await say(r.ok ? `✅ انحفظ في الجدول وتأكدت منه: ${r.msg || (it.name ? `د. ${it.name} — ${o.label}` : o.label)}` : `❌ ما انحفظ: ${r.msg || (it.name ? `د. ${it.name} — ${o.label}` : o.label)}${r.why ? "\n" + r.why : ""}`);
    if (r.ok && it.key?.id) { try { await getSock()?.sendMessage(it.key.remoteJid, { react: { text: "✅", key: { ...it.key, participant: it.key.participant || undefined } } }); } catch {} }
  });
  onPoll("who", async (opt, c, { say }) => {                 // (3.0.0) جواب «مين تقصد»
    if (/^❌/.test(opt)) return say("تمام، تجاهلتها.");
    if (/^🆕/.test(opt)) { const cx = { text: c.text, by: c.by, rep: [], m: c.key ? { key: c.key, __guardReply: true } : null }; await apply([{ ...c.ev, kind: "new_doctor", doctor_id: "", __new: true }], cx); return say(cx.rep.join("\n") || "أرسلت لك سؤال الإضافة."); }
    const id = c.map?.[opt]; if (!id) return say("ما عرفت الاختيار — اكتب لي الصح.");
    let ev = { ...c.ev, doctor_id: id, kind: c.ev.kind === "new_doctor" ? "schedule_change" : c.ev.kind };
    const cx = { text: c.text, by: c.by + " (اختيار أنس)", rep: [], confirmed: true, m: c.key ? { key: c.key, __guardReply: true } : null };
    // (3.9.5) الرسالة فيها جدول أسبوع («د محمد دوامه الجديد ⏎ السبت والأحد ٤-١١ ⏎ …») → الجدول كامل للطبيب المختار (كان ينحفظ أول سطر كيوم واحد)
    { const t = nowR(), dd = docs().find(x => x.id === id), tb = dd && WEEK_K.has(ev.kind) && !rosterLike(c.text) && namedIn(c.text, docs()).filter(x => x.id !== id).length === 0 ? tableIn(c.text, t.iso, t.wd) : null;
      if (tb) ev = weekFix1([ev], c.text, null, { tmp: null, week: tb, off: [] }, dd).find(e => e.__week) || ev; }
    const done = await apply([ev], cx);
    if (done.length && done.every(x => x === "asked")) return say(cx.rep.join("\n") || "سألتك تحت.");
    const bad = done.length ? await verifyApplied([ev], cx).catch(err => [String(err?.message || err)]) : ["ما انطبق"];
    await say(bad.length ? `❌ ما انحفظ${bad[0] ? ": " + bad[0] : ""}` : `✅ انحفظ وتأكدت منه:\n${cx.rep.join("\n")}`);
    if (!bad.length && c.key?.id) { try { await getSock()?.sendMessage(c.key.remoteJid, { react: { text: "✅", key: { ...c.key, participant: c.key.participant || undefined } } }); } catch {} }
  });
  onPoll("rm_doctor", async (opt, c, { say }) => {          // (3.0.0)
    if (!/^✅/.test(opt)) return say("تمام، خليته في الجدول.");
    const nm = await removeDoctor(c.id, "البوت (موافقة أنس)");
    return say(nm ? `✅ شلت د. ${nm} من الجدول. (تقدر ترجعه: «رجّع د. ${nm}»)` : "ما لقيته في الجدول.");
  });
  admins = String(opts.admin || "").split(/[,\s]+/).map(p => latin(p).replace(/\D/g, "").replace(/^(00)?966/, "").replace(/^0/, "")).filter(p => /^5\d{8}$/.test(p));
  majed = latin(String(opts.majed || "")).replace(/\D/g, "").replace(/^(00)?966/, "").replace(/^0/, "");   // ماجد: نسأله بس عن رسايله اللي ما فهمناها
  try { initLessons({ log }); } catch (e) { log.warn({ err: String(e?.message || e) }, "الدروس"); }                 // (3.5.0) قواعد أنس وتصحيحاته
  initUmode({ log, models, nowR, norm, dm: t => dmAdmin(t) });                    // (3.8.0) القارئ الجديد: مراقب / شغال / موقّف
  setAskWriter(askWriter);
  initChangelog({ log, docs: () => docs(), shortName });                       // (3.4.0) سجل التغييرات (أسبوعين)
  // (3.7.0) الحارس: فحصين قبل أي حفظ + السؤال لكاتب الرسالة + تقرير مقري من الجدول + تراجع
  initGuard({ log, db, docs, shortName, norm, hm, nowR, isoPlus, getBoard: () => board, getToday: () => today, getPlan: () => planCur, matchDoctor, dmAdmin, askPollAdmin: askPoll,
    sendText: (jid, text) => getSock().sendMessage(jid, { text }).then(() => true), sendPollTo: (jid, q, o, kind, c) => sendPoll(jid, q, o, kind, c), authorOf, applyConfirmed, reprocess, extraNight: day => judgeNew(day), reaskRemove });
  onPoll("gq", onGuardVote); setPollCc(pollCc, pollPre);
  db.doc("board/bawadi").onSnapshot(d => {
    const prevB = board;
    board = d.exists ? d.data() : null;
    onBoard(prevB, board);
    healTels(prevB, board, log).catch(e => log.warn({ err: String(e?.message || e) }, "تلفونات العيادات"));                       // (3.9.4)
    // الأداة تقرا «حالات اليوم» كل 30 ثانية: نحط فيها وقت آخر تعديل للجدول عشان تعرف تحدّث الجدول على طول
    const at = board?.updatedAt || 0;
    if (at && at !== lastBoardAt) { lastBoardAt = at; db.doc("board/bawadi_today").set({ boardAt: at }, { merge: true }).catch(() => {}); }
  }, e => log.warn({ e: String(e) }, "board"));
  db.doc("bot/prefs").get().then(d => { if (d.exists && d.get("reports") === false) reportsOn = false; }).catch(() => {});
  db.doc("board/bawadi_today").onSnapshot(d => { const prevT = today; today = d.exists ? d.data() : null; onToday(prevT, today); }, e => log.warn({ e: String(e) }, "today"));
  { let prevP = null; db.doc("board/bawadi_plan").onSnapshot(d => { const cur = d.exists ? d.data() : { items: [] }; onPlan(prevP, cur); prevP = cur; planCur = cur; }, e => log.warn({ e: String(e) }, "plan")); }   // (3.4.0)
  db.doc("bot/status").get().then(d => { groupJid = d.get("group")?.jid || ""; }).catch(() => {});
  setInterval(runScheduled, 30000);
  setInterval(resetExpired, 60000);
  listenSignals();
  db.doc("bot/group_log").get().then(d => { gLog.unshift(...(d.data()?.items || []).filter(g => Date.now() - g.at < 48 * 3600e3)); }).catch(() => {});
  initBrain({ understandGroup: (...x) => understandGroup(...x), db, log, getSock, gemini, models, FieldValue, docs, getBoard: () => board, getToday: () => today, groupLog: () => gLog, shortName, norm, hm, hhmm, nowR, isoPlus, uid, findDep,
    apply, updateSchedules, endVacations, cancelVacations, removeDoctor, restorePrev, applyOption, addDoctor, approveNew, plannedAdds, cancelAdd, freshItem, askAdmin, aiParse, dmAdmin, fuzzyPick, weekParts, looseTable, tableStray, closeWeekQs, askTableDm: (tb, text) => askTable(tb, { text, by: "أنس", dm: true }), setReports: on => { reportsOn = on; db.doc("bot/prefs").set({ reports: on }, { merge: true }).catch(() => {}); } });
  // (2.19.0) المؤقت يرجع لحاله، سؤال الرجوع من الإجازة، وجدول الجمعة كل خميس
  initTel({ db, docs, getBoard: () => board, shortName }); setAssist(telExt);
  setAssist(initPrep({ docs, dm: dmAdmin, log }).ext);          // (2.20.0) دفتر التحضير (من قروب الشكاوي)
  setAssist(initShifts({ db, log, FieldValue, docs, getBoard: () => board, nowR, isoPlus, hm, hhmm, shortName, norm, uid, dmAdmin, updateSchedules, ready: () => !!board && !!getSock()?.user && admins.length > 0 }).ext);
  // تصحيحات 7/11: بعد ما يتصل واتساب ويوصل الجدول (عشان التقرير يوصل لأنس)
  let tries = 0; const go = setInterval(() => { if (++tries > 120) return clearInterval(go); if (!board || !getSock()?.user || !admins.length) return; clearInterval(go); bootFixes().catch(e => log.warn({ err: String(e?.message || e) }, "تصحيحات 7/11")); }, 5000);
}

/* ---------- (2.10.0) آخر رسايل القروب ووش سوى البوت فيها — سياق للذكاء في الخاص ---------- */
const gLog = []; let gLogT = null;
function noteGroup(by, text, res) {
  gLog.push({ at: Date.now(), by: String(by || "").slice(0, 40), text: String(text || "").slice(0, 400), res: String(res || "").slice(0, 300) });
  while (gLog.length > 30) gLog.shift();
  clearTimeout(gLogT); gLogT = setTimeout(() => db.doc("bot/group_log").set({ items: gLog.slice(-30), at: Date.now() }).catch(() => {}), 5000);
}

/* ---------- زر الطبيب في أثير → signals/{id} → نفس مسار رسائل القروب ---------- */
const SIG = { stop: ["stop", "⛔ أوقف استقبال الحالات"], free: ["free", "✅ رجع يستقبل حالات"], busy: ["busy", "⏳ عنده انتظار — بلّغوا اللي ما عندهم موعد"], appt: ["appointments_only", "📅 مواعيد فقط — لا تدخّلون حالات بدون موعد"] };
const lastSig = new Map();
function listenSignals() {
  db.collection("signals").onSnapshot(snap => {
    for (const ch of snap.docChanges()) if (ch.type === "added") handleSignal(ch.doc.ref).catch(e => log.warn({ e: String(e) }, "signal"));
  }, e => log.warn({ e: String(e) }, "signals"));
  // (3.1.0) مؤقت: أجهزة عليها نسخة أداة قديمة ترسل الزر للمشروع الرئيسي — نسمعه لين 1/2/2027 (3.7.1: تمدّد من 29/12 + عدّاد عشان نعرف هل باقي جهاز قديم)
  const M = db.__main;
  if (M && M !== db.__board && Date.now() < Date.parse("2027-02-01T00:00:00+03:00")) M.collection("signals").onSnapshot(snap => {
    for (const ch of snap.docChanges()) if (ch.type === "added") { oldSig.n++; oldSig.at = Date.now(); handleSignal(ch.doc.ref, M).catch(e => log.warn({ e: String(e) }, "signal (قديم)")); }
  }, e => log.warn({ e: String(e) }, "signals (قديم)"));
}
const oldSig = { n: 0, at: 0, since: Date.now() };
/** كم ضغطة زر وصلت من أداة قديمة من آخر تشغيل (أرقام بس) — لو صفر لأسابيع نقدر نشيل الدعم المؤقت */
export const oldToolStats = () => ({ n: oldSig.n, at: oldSig.at, since: oldSig.since });
async function handleSignal(ref, D = db) {
  const s = await D.runTransaction(async tx => { const d = await tx.get(ref); if (!d.exists) return null; tx.delete(ref); return d.data(); });   // نسخة وحدة بس تطبّقه
  if (!s || !SIG[s.kind] || !board) return;
  if (Math.abs(Date.now() - (s.at || 0)) > 15 * 60000) return;                     // قديم (البوت كان طافي)
  const d = docs().find(x => x.id === s.doctorId); if (!d) return;
  const k = d.id + s.kind; if (Date.now() - (lastSig.get(k) || 0) < 20000) return; lastSig.set(k, Date.now());
  const [kind, txt] = SIG[s.kind];
  await apply([{ kind, doctor_id: d.id, name: shortName(d.name) }], { text: "", by: "د. " + shortName(d.name) + " (زر)" });
  log.info({ doctor: d.name, kind }, "زر الطبيب");
  // نكتب في القروب بعد كذا عشان اللي ما عندهم الأداة يدرون
  try { const jid = groupJid || await findGroup(); if (jid) await getSock()?.sendMessage(jid, { text: `د. ${shortName(d.name)} — ${txt}` }); } catch {}
}

/* ---------- أدوات ---------- */
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const norm = s => latin(s).toLowerCase()
  .replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/[^\p{L}\p{N}\s:]/gu, " ").replace(/\s+/g, " ").trim();
const subjKey = s => norm(s).replace(/[^a-z0-9؀-ۿ]/g, "");
function nowR() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(nowMs())).map(x => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute, wd: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday] };
}
const hm = m => { const h = Math.floor(m / 60) % 24, mi = m % 60; return `${h % 12 || 12}${mi ? ":" + String(mi).padStart(2, "0") : ""}${h < 12 ? "ص" : "م"}`; };
const toMin = s => { const x = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return x ? (+x[1] % 24) * 60 + +x[2] : null; };
const uid = () => Math.random().toString(36).slice(2, 10);
const docs = () => (board?.departments || []).flatMap(p => p.doctors.map(d => ({ ...d, dep: p.name, fl: d.floor || p.floor })));
const shortName = n => String(n || "").split(/\s*[–-]\s*/)[0].trim();
const allNames = d => [shortName(d.name), d.fullName, ...(d.aliases || [])].filter(Boolean);   // أسماء أثير/الواتس الثانية (aliases)
const deAl = t => t.length > 4 && t.startsWith("ال") ? t.slice(2) : t;
const STOP = new Set(["د", "دكتور", "دكتوره", "الدكتور", "الدكتوره", "دكتورة", "د.", "dr"]);

// مطابقة اسم مكتوب في الرسالة مع طبيب في الجدول
function matchDoctor(name, dept) {
  const toks = norm(name).split(" ").filter(t => t && !STOP.has(t)).map(deAl);
  const L = docs();
  if (toks.length) {
    const score1 = nm => { const dn = norm(nm).split(" ").map(deAl); let s = 0; toks.forEach((t, i) => { if (dn.includes(t)) s += i === 0 ? 3 : 2; else if (dn.some(x => x.startsWith(t) && t.length >= 3)) s += 1; }); return s; };
    const score = d => Math.max(score1(shortName(d.name)), ...(d.aliases || []).map(score1));
    const ranked = L.map(d => [d, score(d)]).filter(x => x[1] >= 2).sort((a, b) => b[1] - a[1]);
    if (ranked.length === 1 || (ranked.length > 1 && ranked[0][1] > ranked[1][1])) return ranked[0][0];
    if (ranked.length > 1 && dept) { const nd = norm(dept); const f = ranked.filter(x => norm(x[0].dep).includes(nd) || nd.includes(norm(x[0].dep))); if (f.length === 1) return f[0][0]; }
  }
  if (dept && !toks.length) { const nd = norm(dept); const f = L.filter(d => norm(d.dep).includes(nd) || nd.includes(norm(d.dep))); if (f.length === 1) return f[0]; }
  return null;
}

/* ---------- الفهم بالذكاء (Gemini) ---------- */
const ONE_DAY = /(^|\s)(اليوم|الليله|غدا|بكره|بكرا|باكر|كل)(\s|$)|(^|\s)يوم\s+(ال)?(سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس)/;   // (3.0.1) يوم في فرع ثاني
const KINDS = ["stop", "resume", "free", "appointments_only", "busy", "absent_today", "late", "leaves_at", "starts_at", "present", "vacation", "returns", "info_change", "leaves_branch", "new_doctor", "moved", "schedule_change", "none"];
const PROMPT = `أنت تقرأ رسالة من قروب واتساب لموظفين استقبال عيادات سابا (فرع البوادي، جدة). الرسايل باللهجة السعودية/المصرية عن حالة الأطباء.
استخرج الأحداث عن الأطباء فقط. لكل حدث:
- doctor_id: من قائمة الأطباء تحت (لو متأكد)، وإلا "".
- name: اسم الطبيب كما كتب في الرسالة (بدون "د./دكتور").
- dept: التخصص إذا ذكر (مثل "أسنان أطفال"، "العيون").
- kind واحد من:
  stop = وقف استقبال تماماً/لا أحد يدخل له/خلاص (لا انتظار ولا مواعيد) (ولو فيه وقت مستقبلي "الساعة 9:45 وقف له" حط at_time)
  resume = رجع يستقبل/كمل
  free = فاضي/دخلوا له/حولوا له
  appointments_only = مواعيد فقط / انتظار فقط مواعيد. ولو فيه وقت: «يستقبل انتظار لين الساعة 5» أو «بعد 5 مواعيد فقط» = appointments_only مع at_time 17:00 (من ذاك الوقت مواعيد بس) — هذا مو stop
  busy = زحمة/عنده انتظار (waiting = العدد إذا ذكر)
  absent_today = غير متواجد اليوم / يعتذر عن الحضور اليوم (لا تكتب السبب الصحي أبداً)
  late = متأخر/بيتأخر (delay_minutes تقديرياً: ساعة=60، شوي=20) أو at_time وقت الوصول
  leaves_at = يمشي/يخلص دوامه الساعة X (at_time)
  starts_at = دوامه اليوم يبدأ/يجي من الساعة X (at_time)، ولو ذكر النهاية حط until_time
  present = موجود/متواجد (until_time لو "موجود إلى/لين X")
  vacation = إجازة بتواريخ (start_date, end_date بصيغة YYYY-MM-DD؛ "المباشرة السبت 31" يعني end_date = يوم 30)
  new_doctor = طبيب جديد بيباشر أو طبيب مو في القائمة ومعه دوامه (start_date، room لو ذكرت)
  moved = انتقل لفرع ثاني (branch)
  returns = يرجع من إجازته/يباشر (طبيب موجود بالجدول) — start_date = يوم المباشرة
  info_change = تغيير كشفية/غرفة/تحويلة لطبيب موجود (fee / room / ext)
  leaves_branch = آخر دوام له عندنا / ما راح يكون متواجد في الفرع بعد كذا / بيروح من عندنا (start_date = أول يوم ما يكون موجود لو انذكر)
- «اليوم/غداً آخر دوام له وبعدها إجازة» أو «آخر دوام قبل الإجازة» = vacation (start_date = اليوم اللي بعد آخر دوام). leaves_branch بس لو بيترك الفرع نهائياً/استقال/انتقل.
- التواريخ (١٣/٩، يوم 30، السبت 31) مكانها start_date/end_date/date — لا تحط تاريخ في at_time/until_time/from_time/to_time أبداً.
- «وقف انتظار» = appointments_only (يكمّل مواعيده)، مو stop.
- «غير متواجد يوم الخميس» = absent_today مع date = تاريخ الخميس الجاي. «اليوم وبكرة» = حدثين: اليوم + بكرة.
- «دوامه اليوم الساعة 5» / «حتكون من 5 الى 10» / «يباشر بكرة من 9 ونص» = starts_at: البداية في at_time والنهاية في until_time.
- لو الرسالة بصيغة المتكلم («هداوم اليوم الساعه ٥»، «أنا عندي…») فالطبيب هو كاتب الرسالة (اسمه فوق).
- ملاحظات رفع السكليف/الإجازات المرضية («سكاليف د. مجدي ارفعوها على د. سارة») → events فاضية.
- «سارة الين ٨» = present مع until_time 20:00.
- لا تخترع أوقات أبداً: from_time/to_time/at_time/until_time لازم تكون مكتوبة في الرسالة نفسها. لو قال «بنفس الدوام» بدون أوقات، خلّها فاضية.
  schedule_change = تغيير دوام ثابت لأكثر من يوم (أو «دوامه فقط الأربعاء والخميس من 5 إلى 9»)
  لـ new_doctor و schedule_change: days = أيام الدوام أرقام (الأحد=0، الإثنين=1، الثلاثاء=2، الأربعاء=3، الخميس=4، السبت=6) لو ذكرت، from_time/to_time = بداية ونهاية الدوام، room/ext/fee لو ذكرت. يوم المباشرة (يباشر السبت) مو من أيام الدوام — لا تحطه في days
- «كل خميس» / «كل يوم أحد» / «كل الثلاثاء والخميس» = دوام ثابت يتكرر كل أسبوع لهذيك الأيام: kind = schedule_change و days = هذيك الأيام بس، و date = "" (مو بكرة ولا حدث ليوم واحد).
- date: لو الحدث ليوم غير اليوم (بكرة/غداً، «الخميس» الجاي، تاريخ) حط تاريخ ذاك اليوم YYYY-MM-DD، وإلا "". مثال «غدا الخميس فقط عيادة د. رائد من ٢-٧» = starts_at مع date = تاريخ بكرة و at_time 14:00 و until_time 19:00 (دوام ذاك اليوم بس، مو تغيير دائم).
- الأوقات بصيغة 24 ساعة HH:MM. في العيادة الأرقام 1-11 بدون ص/م غالباً مساءً إلا لو واضح الصباح (مثل 8 صباحاً، 9 الصبح). "١٠" بالليل = 22:00.
- رسالة وحدة ممكن فيها أكثر من حدث لنفس الطبيب، مثل «متواجد اليوم من 2 إلى 7 ويستقبل انتظار لين 5» = starts_at (14:00→19:00) + appointments_only (at_time 17:00).
- لو الرسالة رد (فيه رسالة مقتبسة) استخدم المقتبسة لتعرف الطبيب المقصود.
- رسالة بدون طبيب معيّن، أو تحية، أو نقطة "." → events فاضية.
- unclear = true في حالتين بس: (1) الاسم ينطبق على أكثر من طبيب في القائمة وما فيه قسم ولا رسالة مقتبسة تفرّق، (2) الرسالة تغيّر حالة طبيب بس ما تقدر تحدد وش التغيير أبداً. غير كذا unclear = false وطبّق أقرب معنى حسب «قواعد أنس» تحت — لا تسأل عن اليوم، ولا ص/م، ولا بداية الإجازة، ولا «هل تقصد…». question (لو لزم) سطر واحد قصير بكلام عادي بدون أسماء الحقول.{LESSONS}
اليوم: {TODAY} والساعة الآن {NOW} بتوقيت السعودية.
قائمة أطباء البوادي (id | الاسم | القسم):
{LIST}`;

async function aiParse(text, quoted, by, opt = {}) {
  if (opt.strong ? !strongReady() : !aiReady()) return null;
  const t = nowR();
  const list = docs().map(d => { const o = allNames(d).slice(1); return `${d.id} | ${shortName(d.name)}${o.length ? " (" + o.join(" / ") + ")" : ""} | ${d.dep}`; }).join("\n");
  const body = {
    systemInstruction: { parts: [{ text: PROMPT.replace("{TODAY}", `${t.iso} (${["الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"][t.wd]})`).replace("{NOW}", hm(t.m)).replace("{LESSONS}", lessonsBlock()).replace("{LIST}", list) }] },
    contents: [{ role: "user", parts: [{ text: (quoted ? `رسالة مقتبسة (اللي ردّ عليها): «${quoted}»\n` : "") + (by && by !== "القروب" ? `كاتب الرسالة (اسمه في واتساب): ${by}\n` : "") + `الرسالة: «${text}»` + (prepList() ? `\n\n(للمعلومة — تغييرات محضّرة انقالت قبل في قروب الشكاوي؛ لو الرسالة عن نفس الطبيب وناقصها وقت أو تاريخ، كمّل منها. لا تطلع منها أحداث لحالها):\n${prepList()}` : "") }] }],
    generationConfig: {
      temperature: 0, maxOutputTokens: 800, responseMimeType: "application/json",
      responseSchema: { type: "OBJECT", properties: { events: { type: "ARRAY", items: { type: "OBJECT", properties: {
        doctor_id: { type: "STRING" }, name: { type: "STRING" }, dept: { type: "STRING" }, kind: { type: "STRING", enum: KINDS },
        at_time: { type: "STRING" }, until_time: { type: "STRING" }, delay_minutes: { type: "INTEGER" }, waiting: { type: "INTEGER" },
        start_date: { type: "STRING" }, end_date: { type: "STRING" }, room: { type: "STRING" }, ext: { type: "STRING" }, fee: { type: "STRING" },
        date: { type: "STRING" }, days: { type: "ARRAY", items: { type: "INTEGER" } }, from_time: { type: "STRING" }, to_time: { type: "STRING" }, branch: { type: "STRING" }, note: { type: "STRING" } },
        required: ["name", "kind"] } }, unclear: { type: "BOOLEAN" }, question: { type: "STRING" } }, required: ["events"] },
    },
  };
  // (3.0.0) Claude ثم Gemini عبر ai.js
  // (3.0.0) Claude ثم Gemini عبر ai.js — (3.7.0) opt.strong: نفس القراءة بالموديل الأقوى (قراءة ثانية قبل أي سؤال)
  const out = opt.strong ? await aiStrong({ system: body.systemInstruction.parts[0].text, contents: body.contents, schema: body.generationConfig.responseSchema, maxTokens: 1500, timeout: 30000, label: "القروب (قراءة ثانية)", check: o => Array.isArray(o?.events) })
    : await ai({ system: body.systemInstruction.parts[0].text, contents: body.contents, schema: body.generationConfig.responseSchema, temp: 0, maxTokens: 1500, timeout: 25000, label: "القروب", models, check: o => Array.isArray(o?.events) });
  if (!out) return null;
  return Object.assign((out.events || []).filter(e => KINDS.includes(e.kind) && e.kind !== "none"), { unclear: !!out.unclear, question: String(out.question || "").slice(0, 200) });
}

// احتياط بدون Gemini: الأنواع الواضحة، سطر سطر (الاسم من السطر اللي قبله أو من الرسالة المقتبسة)
const lev1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return e + (a.length - i) + (b.length - j) <= 1; };
function fuzzyPick(s) {
  const L = docs();
  const w = norm(s).split(" ").filter(t => t.length >= 2 && !STOP.has(t)).flatMap(t => t.length > 3 && t.startsWith("ل") ? [t, t.slice(1)] : [t]);   // «لسحر» → سحر
  for (let i = 0; i < w.length - 1; i++) { const d = matchDoctor(w[i] + " " + w[i + 1]); if (d) return d; }
  for (const t of w) { if (t.length < 3) continue; const d = matchDoctor(t); if (d) return d; }
  for (const t of w) { if (t.length < 4) continue; const f = L.filter(d => deAl(norm(d.dep)) === deAl(t)); if (f.length === 1) return f[0]; }   // «دكتور العيون»
  for (const t of w) { if (t.length < 5) continue; const f = L.filter(d => allNames(d).flatMap(nm => norm(nm).split(" ")).map(deAl).some(x => x.length >= 5 && lev1(x, deAl(t)))); if (f.length === 1) return f[0]; }   // «السجيدي» ≈ السنجيدي
  return null;
}
// إجازة بتواريخ (بدون Gemini): «اجازة من الان الى يوم 30»، «المباشرة السبت 31»، «من يوم السبت … اجازة لمدة اسبوع»
const WDN = { "الاحد": 0, "الاثنين": 1, "الثلاثاء": 2, "الاربعاء": 3, "الخميس": 4, "الجمعه": 5, "السبت": 6 };
const isoAdd = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function dayToIso(day, fromIso) {                       // «يوم 30» → أقرب 30 جاي (هالشهر أو اللي بعده)
  const [y, m, d] = fromIso.split("-").map(Number);
  const dt = day >= d ? new Date(Date.UTC(y, m - 1, day)) : new Date(Date.UTC(y, m, day));
  return dt.toISOString().slice(0, 10);
}
// (3/12) تواريخ الإجازة من النص: «من ١٣/٩ إلى ١٩/٩»، «الى يوم 30»، «المباشرة السبت 31»، «اليوم آخر دوام … من السبت ولمدة أسبوعين»، «ويرجع السبت القادم»
const wdOf = iso => new Date(iso + "T12:00:00Z").getUTCDay();
const nextWd = (iso, w, strict) => { const k = (w - wdOf(iso) + 7) % 7; return isoAdd(iso, k === 0 && strict ? 7 : k); };
function dmIso(d, m, ref) {                                  // ١٣/٩ → أقرب سنة لتاريخ الرسالة
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12)) return "";
  const y = +ref.slice(0, 4), r = Date.parse(ref + "T12:00:00Z");
  return [y - 1, y, y + 1].map(Y => new Date(Date.UTC(Y, m - 1, d, 12))).sort((A, B) => Math.abs(A - r) - Math.abs(B - r))[0].toISOString().slice(0, 10);
}
function vacRange(text) {
  const t = nowR(), n = norm(latin(String(text || "")).replace(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*\d{2,4})?/g, " $1x$2 "));
  if (!/اجاز/.test(n) || /كل يوم|كل اسبوع/.test(n)) return null;
  const WD = "(?:ال)?(احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه|سبت)", wd = w => DAYW.find(([k]) => k === w)?.[1];
  const dm = s => { const m = /(\d{1,2})x(\d{1,2})/.exec(s); return m ? dmIso(+m[1], +m[2], t.iso) : ""; };
  let start = t.iso, sx = false, end = "", ex = false, m, dur = null;
  // (3.0.1) البداية = أول عبارة بداية في كلام الطبيب نفسه (كانت «من يوم السبت» حق سطر ثاني تغلب «من اليوم» / «غدا آخر دوام»)
  const next = iso => { const x = isoAdd(iso, 1); return wdOf(x) === 5 ? isoAdd(x, 1) : x; };   // اليوم اللي بعد آخر دوام (الجمعة مو يوم دوام)
  const C = [];
  const at = (re, f) => { const r = re.exec(n); if (r) C.push({ i: r.index, f: () => f(r) }); };
  at(new RegExp(`(?:^|\\s)(?:من|ابتداء من|اعتبارا من|بدايه من)\\s+(?:يوم\\s+)?(?:غدا\\s+|بكره\\s+)?${WD}(?:\\s+القادم|\\s+الجاي)?(?:\\s+(\\d{1,2}x\\d{1,2}))?`), r => r[2] ? dm(r[2]) : nextWd(t.iso, wd(r[1])));
  at(/(?:^|\s)من\s+(?:يوم\s+)?(\d{1,2}x\d{1,2})/, r => dm(r[1]));
  at(/من الان|من الحين|الان في اجاز|ابتداء من (الان|اليوم)|من اليوم/, () => t.iso);
  at(/(غدا|بكره|بكرا)\s+(هو\s+)?اخر\s+(دوام|يوم)|اخر\s+(دوام|يوم)\s+(\S+\s+){0,4}(غدا|بكره|بكرا)/, () => next(isoAdd(t.iso, 1)));
  at(/(اليوم|اليوم هو)\s+اخر\s+(دوام|يوم)|اخر\s+(دوام|يوم)\s+(\S+\s+){0,4}اليوم/, () => next(t.iso));
  at(new RegExp(`(?:يوم\\s+)?${WD}(?:\\s+القادم|\\s+الجاي)?\\s+(?:هو\\s+)?اخر\\s+(?:دوام|يوم)`), r => next(nextWd(t.iso, wd(r[1]))));   // «يوم السبت القادم آخر دوام لها»
  at(/(من|ابتداء من)\s+(بكره|بكرا|الغد|غدا)/, () => isoAdd(t.iso, 1));
  if (C.length) { C.sort((x, y) => x.i - y.i); const v = C[0].f(); if (v) { start = v; sx = true; } }
  if (!start) return null;
  if (isOpenEnded(text)) return { start_date: start, end_date: "", sx, ex: false };   // (3.0.1) «سيتم ابلاغكم حين عودتها» = مفتوحة — ما ندوّر نهاية
  const back = "(?:المباشره|مباشرته|مباشرتها|يباشر|تباشر|سيباشر|ستباشر|يرجع|ترجع|ويرجع|وترجع|العوده|عودته|عودتها|الرجوع)";
  if ((m = new RegExp(`(?:الى|الي|لين|حتى|لغايه)\\s+(?:يوم\\s+)?(?:${WD}\\s+)?(\\d{1,2}x\\d{1,2})`).exec(n))) { end = dm(m[2]); ex = true; }
  else if ((m = new RegExp(`(?:الى|الي|لين|حتى|لغايه)\\s+(?:يوم\\s+)?(?:${WD}\\s+)?(\\d{1,2})(?![\\dx:])`).exec(n))) { end = dayToIso(+m[2], start); ex = true; }
  else if ((m = new RegExp(`${back}\\s+(?:\\S+\\s+){0,3}?(?:يوم\\s+)?(?:${WD}\\s+)?(\\d{1,2}x\\d{1,2}|\\d{1,2})(?![\\d:])`).exec(n))) { const v = m[2]; end = isoAdd(/x/.test(v) ? dm(v) : dayToIso(+v, start), -1); ex = true; }
  else if ((m = new RegExp(`${back}\\s+(?:\\S+\\s+){0,3}?(?:يوم\\s+)?${WD}`).exec(n))) { end = isoAdd(nextWd(start, wd(m[1]), true), -1); ex = true; }
  else if (/اسبوعين/.test(n)) { dur = 13; end = isoAdd(start, 13); ex = true; }
  else if ((m = /(\d+)\s*(?:اسابيع|اسبوع)/.exec(n))) { dur = 7 * +m[1] - 1; end = isoAdd(start, dur); ex = true; }
  else if (/اسبوع/.test(n)) { dur = 6; end = isoAdd(start, 6); ex = true; }
  else if ((m = /لمده\s+(\d+)\s+(?:يوم|ايام)/.exec(n))) { dur = +m[1] - 1; end = isoAdd(start, dur); ex = true; }
  else if (/لمده شهر|شهر كامل/.test(n)) { dur = 29; end = isoAdd(start, 29); ex = true; }
  if (end && end < start) end = "";
  return { start_date: start, end_date: end, sx, ex: ex && !!end, dur };
}
function vacationRule(text) {
  const r = vacRange(text);
  return r && r.end_date ? { start_date: r.start_date, end_date: r.end_date } : null;
}
// «دوامه الاربعاء والخميس من 5 م - 9 م» → { days:[3,4], from:1020, to:1260 }
const DAYW = [["احد", 0], ["اثنين", 1], ["ثلاثاء", 2], ["ثلاثا", 2], ["اربعاء", 3], ["اربعا", 3], ["خميس", 4], ["جمعه", 5], ["سبت", 6]];
// «كل خميس» / «كل يوم أحد» / «كل الثلاثاء» = دوام ثابت لهذاك اليوم كل أسبوع (مو بكرة بس)
const EVERY = /(^|\s)كل\s+(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس)/;
const everyDays = text => {                                                    // «كل الثلاثاء والخميس» → [2, 4]
  const n = norm(text), out = [];
  for (const m of n.matchAll(/(^|\s)كل\s+/g)) {
    const seg = n.slice(m.index + m[0].length).split(/\s+(من|الساعه|دوام|دوامه|دوامها|يداوم|تداوم|\d)/)[0].slice(0, 40);
    for (const w of seg.split(/\s+|،|,/).map(x => x.replace(/^و/, "").replace(/^(يوم)$/, "").replace(/^ال/, ""))) { const d = DAYW.find(([k]) => k === w); if (d && d[1] !== 5 && !out.includes(d[1])) out.push(d[1]); }
  }
  return out;
};
const PERMANENT = /دائم|دايم|ثابت|بشكل دائم|من الحين وطالع|من اليوم وطالع|كل (يوم|اسبوع)|كل (يوم )?(ال)?(سبت|احد|اثنين|ثلاثاء|اربعاء|خميس)|(^|\s)(من|ابتداء من|اعتبارا من|بدايه من) (يوم )?(ال)?(سبت|احد|اثنين|ثلاثاء|اربعاء|خميس)|يباشر|سيباشر|مباشره|المعتاد/;
function schedOf(text) {
  const tx = latin(text), n = norm(tx);
  const days = [...new Set(DAYW.filter(([w]) => n.includes(w)).map(([, i]) => i))].sort();
  const m = /(\d{1,2})(?::(\d{2}))?\s*(ص|م|صباحا?|مساء|مساءا|العصر|الظهر|الصبح|بالليل)?\s*(?:-|–|الى|إلى|لين|حتى|ل)\s*(\d{1,2})(?::(\d{2}))?\s*(ص|م|صباحا?|مساء|مساءا|العصر|الظهر|الصبح|بالليل)?/.exec(tx);
  let from = null, to = null;
  if (m) {
    const h24 = (h, a, other) => { const ap = a || other || ""; h = +h % 12; return /م|مساء|العصر|الظهر|بالليل/.test(ap) ? h + 12 : /ص|صباح|الصبح/.test(ap) ? h : (h < 8 ? h + 12 : h); };
    from = h24(m[1], m[3], m[6]) * 60 + (+m[2] || 0); to = h24(m[4], m[6], m[3]) * 60 + (+m[5] || 0);
    if (!m[6] && to <= from) to += 720; to %= 1440;
  }
  return { days, from, to };
}
const DAYN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
// تعديل دائم (دوام/طبيب جديد) يحتاج تطابق كامل: كل كلمة من الاسم المكتوب لازم تكون في اسم الطبيب (سارة النمر ≠ سارة الجارحي)
const nameToks = x => norm(shortName(x)).split(" ").filter(t => t && !STOP.has(t)).map(deAl);
function sameName(given, d) {
  const g = nameToks(given), dn = allNames(d).flatMap(nameToks); if (!g.length) return false;
  return g.every(t => dn.some(x => x === t || (t.length >= 4 && x.length >= 4 && lev1(t, x))));
}
function strictFind(given) { const L = docs().filter(d => sameName(given, d)); return L.length === 1 ? L[0] : null; }
function schedRule(text) {
  const n = norm(text);
  if (!/دوام|يداوم|بيداوم/.test(n)) return null;
  if (/(^|\s)(غدا|بكره|بكرا|اليوم|الليله|هالاسبوع|هذا الاسبوع)(\s|$)/.test(n)) return null;   // ليوم معيّن، مو تغيير دائم
  const sc = schedOf(text); if (!sc.days.length && sc.from == null) return null;
  if ((n.match(/(^|\s)(د|دكتور|دكتوره)(\s|$)/g) || []).length > 1) return null;       // جدول لأكثر من طبيب (مثل دوام الجمعة) → مو تعديل دائم
  if (sc.days.includes(5) && !PERMANENT.test(n)) return null;                         // الجمعة = دوام استثنائي ليوم واحد
  const raw = latin(text).replace(/[ً-ْـ]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ");   // الاسم مثل ما انكتب
  const nm = /(?:^|\s)(?:د|دكتور|دكتورة|دكتوره|الدكتور|الدكتورة|الدكتوره)\s+(\S+(?:\s+\S+)?)(.*?)\s(?:دوام|يداوم|بيداوم)/.exec(raw);
  if (nm) { const d = strictFind(nm[1]); return d ? { doctor_id: d.id, name: nm[1], kind: "schedule_change" } : { name: nm[1], dept: nm[2].trim(), kind: "new_doctor" }; }
  const d = fuzzyPick(text);
  return d && nameToks(d.name).every(t => n.includes(t)) ? { doctor_id: d.id, name: shortName(d.name), kind: "schedule_change" } : null;
}

// يوم معيّن غير اليوم: «غدا/بكرة» أو اسم يوم («الخميس») → تاريخه
const isoPlus = (iso, n) => { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function dayOf(text) {
  const n = norm(text), t = nowR();
  if (/(^|\s)(غدا|بكره|بكرا|باكر)(\s|$)/.test(n)) return isoPlus(t.iso, 1);
  if (/بعد بكره|بعد غد/.test(n)) return isoPlus(t.iso, 2);
  const w = DAYW.find(([k]) => new RegExp("(^|\\s)(يوم\\s+)?(ال)?" + k + "(\\s|$)").test(n));
  if (w) { const diff = (w[1] - t.wd + 7) % 7; return diff ? isoPlus(t.iso, diff) : null; }
  return null;
}
// يوم الحدث من الكلام: «مو اليوم / مب اليوم» تنشال، ولو فيه «اليوم» و«بكرة» مع بعض ما نخمّن
function textDay(text) {
  const n = norm(text).replace(/(^|\s)(مو|مب|موب|مش|ليس|لا|مهب)\s+(اليوم|الليله)(?=\s|$)/g, " ");
  const d = dayOf(n);
  if (!d) return null;
  if (/(^|\s)(اليوم|الليله)(\s|$)/.test(n)) return null;
  return d;
}
// جواب التصحيح: «الخميس» (لو هو اليوم) أو «اليوم» = اليوم، غير كذا نفس textDay
function fixDay(text) {
  const n = norm(text).replace(/(^|\s)(مو|مب|موب|مش|ليس|لا|مهب)\s+(اليوم|الليله)(?=\s|$)/g, " "), t = nowR();
  const w = DAYW.find(([k]) => new RegExp("(^|\\s)(يوم\\s+)?(ال)?" + k + "(\\s|$)").test(n));
  if (w && w[1] === t.wd) return "TODAY";
  if (!/(غدا|بكره|بكرا|باكر)/.test(n) && /(^|\s)(اليوم|الليله|الحين)(\s|$)/.test(n)) return "TODAY";
  return textDay(text);
}
// «غدا الخميس فقط عيادة د رائد من ٢-٧» → دوام ذاك اليوم بس
function dayRule(text) {
  const n = norm(text), today = /(^|\s)(اليوم|الليله)(\s|$)/.test(n);
  const date = dayOf(text) || (today ? nowR().iso : null); if (!date) return null;
  // جدول لأكثر من طبيب (سطر لكل طبيب: «د. إكرامي من ٩ص - ٩م») → دوام كل واحد ذاك اليوم
  const lines = String(text).split(/\n+/).map(l => ({ l, d: fuzzyPick(l), sc: schedOf(l) })).filter(x => x.d && x.sc.from != null);
  if (lines.length > 1 && PERMANENT.test(n)) return lines.map(x => ({ doctor_id: x.d.id, name: shortName(x.d.name), kind: "schedule_change", start_date: date, from_time: hhmm(x.sc.from), to_time: x.sc.to != null ? hhmm(x.sc.to) : "", days: x.sc.days || [] }));   // «من يوم الأحد كالآتي» = جدول ثابت من ذاك اليوم
  if (lines.length > 1) return lines.map(x => ({ doctor_id: x.d.id, name: shortName(x.d.name), kind: "starts_at", date, at_time: hhmm(x.sc.from), until_time: x.sc.to != null ? hhmm(x.sc.to) : "" }));
  const d = fuzzyPick(text); if (!d) return null;
  const sc = schedOf(text);
  if (sc.from != null) {
    const out = [{ doctor_id: d.id, name: shortName(d.name), kind: "starts_at", date, at_time: hhmm(sc.from), until_time: sc.to != null ? hhmm(sc.to) : "" }];
    const w = /انتظار\s*(?:الى|الي|إلى|لين|لحد|حتى|ل)\s*(?:الساعه\s*)?(\d{1,2})(?::(\d{2}))?/.exec(norm(latin(text)));
    if (w) { let h = +w[1] % 12; if (h < 8) h += 12; out.push({ doctor_id: d.id, name: shortName(d.name), kind: "appointments_only", date, at_time: hhmm(h * 60 + (+w[2] || 0)) }); }
    return out;
  }
  if (today) return null;                                                          // «اليوم» بدون وقت → القواعد العادية تحت
  if (/غير متواجد|ما بيجي|مابيجي|ما يجي|مايجي|معتذر|يعتذر|اجازه|غايب|غائب/.test(n)) return { doctor_id: d.id, name: shortName(d.name), kind: "absent_today", date };
  return null;
}
// الوقت لازم يكون مكتوب فعلاً في الكلام (يمنع الذكاء يخترع «من 9»)
function timeInText(hm24, text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm24 || ""); if (!m) return false;
  const h = +m[1], h12 = h % 12 || 12, digits = latin(text);
  return [h, h12].some(x => new RegExp("(^|[^\\d])0?" + x + "([^\\d]|$)").test(digits));
}
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function ruleParse(text, quoted) {
  const dr = dayRule(text); if (dr) return Array.isArray(dr) ? dr : [dr];
  const sr = schedRule(text); if (sr) return [sr];
  const vac = vacationRule(text);
  if (vac) { const d = fuzzyPick(text) || (quoted ? fuzzyPick(quoted) : null); return d ? [{ doctor_id: d.id, name: shortName(d.name), kind: "vacation", ...vac }] : Object.assign([], { unknown: true }); }
  const timeIn = n0 => { const n = String(n0).replace(/\d+\s*(انتظار|حاله|حالات|حالتين|مريض|مرضي|مراجع|مراجعين|دقيقه|دقايق)/g, " "); const m = /(\d{1,2})(?::(\d{2}))?/.exec(n); return m ? `${String(+m[1]).padStart(2, "0")}:${m[2] || "00"}` : ""; };
  const kindOf = n => /تاخر/.test(n) && /انتظار\s*(الى|الي|لين|لحد|حتى)/.test(n) ? "late_wait"
    : /مواعيد فقط|فقط مواعيد/.test(n) ? "appointments_only"
    : /وقف|لحد يطلع|لا احد يدخل|محد يدخل|خلاص/.test(n) ? "stop"
    : /غير متواجد|ما بيجي|يعتذر عن الحضور|مو موجود اليوم/.test(n) ? "absent_today"
    : /انتظار/.test(n) ? "busy"
    : /رجع|كمل استقبال/.test(n) ? "resume"
    : /تاخر/.test(n) ? "late"
    : /يمشي|يخلص دوامه|يطلع الساعه/.test(n) ? "leaves_at"
    : /يجي من|يبدا من|دوامه من|دوام اليوم من/.test(n) ? "starts_at"
    : /فاضي|دخلوا|حولوا ل/.test(n) ? "free"
    : /موجود|متواجد|الين|لين/.test(n) ? "present" : "";
  const evs = []; let last = quoted ? fuzzyPick(quoted) : null, unknown = false;
  for (const line of String(text).split(/\n+/)) {
    const n = norm(line); if (!n || /^سابا ?1$/.test(n)) continue;
    const d = fuzzyPick(line) || null, kind = kindOf(n);
    if (d) last = d;
    const RG = /(?:^|\s)(?:من\s*)?(\d{1,2})(?::(\d{2}))?\s*(?:ص|م)?\s*(?:[-–]|\s(?:الى|الي|إلى|لين|الين|لحد|حتى|ل)\s*)\s*(\d{1,2})(?::(\d{2}))?/, fr = /(^|\s)من\s*\d/.test(latin(n)) ? RG.exec(latin(n)) : null;
    if (!kind && d && fr) { evs.push({ doctor_id: d.id, name: shortName(d.name), kind: "starts_at", at_time: `${String(+fr[1]).padStart(2, "0")}:${fr[2] || "00"}`, until_time: `${String(+fr[3]).padStart(2, "0")}:${fr[4] || "00"}` }); continue; }   // «د رائد كل خميس من 2 الى 7»
    if (!kind) { if (d) unknown = true; continue; }                                 // طبيب بدون شي مفهوم → نسأل المسؤول (مو نسكت)
    const who = d || last;
    if (!who) { unknown = true; continue; }
    const tm = timeIn(n), e = { doctor_id: who.id, name: shortName(who.name), kind };
    const rg = /(\d{1,2})(?::(\d{2}))?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?/.exec(latin(line)) || fr;          // «من ٤-١٠» / «من 2 لين 7» = دوام اليوم من 4 إلى 10
    if (rg && (kind === "present" || kind === "starts_at")) { e.kind = "starts_at"; e.at_time = `${String(+rg[1]).padStart(2, "0")}:${rg[2] || "00"}`; e.until_time = `${String(+rg[3]).padStart(2, "0")}:${rg[4] || "00"}`; evs.push(e); continue; }
    if (kind === "late_wait") {                                                                   // «بيتأخر يجي 3:30 ويستقبل انتظار الى ٥ والباقي مواعيد»
      const ts = [...latin(n).matchAll(/(\d{1,2})(?::(\d{2}))?/g)].map(m => `${String(+m[1]).padStart(2, "0")}:${m[2] || "00"}`);
      evs.push({ ...e, kind: "late", ...(ts[0] ? { at_time: ts[0] } : { delay_minutes: 30 }) });
      if (ts[1]) evs.push({ ...e, kind: "appointments_only", at_time: ts[1] });
      continue;
    }
    if (kind === "present" && tm && /(^|\s)(الين|لين|الى|إلى|لحد|حتى)\s/.test(n)) { e.kind = "leaves_at"; e.at_time = tm; evs.push(e); continue; }   // «مداوم الين ٦:٣٠» = يطلع ٦:٣٠
    if (kind === "late") e.delay_minutes = /نص ساعه|نصف ساعه/.test(n) ? 30 : /ربع/.test(n) ? 15 : /ساعتين/.test(n) ? 120 : /ساعه/.test(n) ? 60 : 20;
    if (kind === "busy") e.waiting = +((/(\d+)\s*انتظار/.exec(n) || [])[1] || 0);
    if (["stop", "leaves_at", "starts_at"].includes(kind) && tm) e.at_time = tm;
    if (kind === "present" && tm) e.until_time = tm;
    evs.push(e);
  }
  return Object.assign(evs, { unknown });
}

/* ---------- تطبيق الأحداث ---------- */
const TITLES = {
  stop: ["⛔ وقف استقبال الحالات", "red"], resume: ["✅ رجع يستقبل الحالات", "green"], free: ["🟢 فاضي — دخّلوا له", "green"],
  appointments_only: ["📅 مواعيد فقط", "orange"], busy: ["⏳ زحمة", "orange"], absent_today: ["⛔ غير متواجد اليوم", "red"],
  late: ["🕐 متأخر", "orange"], leaves_at: ["🕐 يطلع بدري", "orange"], starts_at: ["🕐 دوام اليوم", "blue"], present: ["🟢 موجود", "green"],
  vacation: ["🏖 إجازة", "orange"],
};
// يوم جديد: نبدأ من الصفر، إلا حالة طبيب دوامه لسا ما خلص (مثل دوام 1 بالليل لين 9 الصبح)
function fresh(cur, iso) {
  if (cur && cur.date === iso) return rebase(structuredClone(cur));
  const st = Object.fromEntries(Object.entries(cur?.st || {}).filter(([, v]) => v.exp && v.exp > Date.now()));
  return rebase({ date: iso, st, extra: [], events: [], scheduled: [], ...(cur?.boardAt ? { boardAt: cur.boardAt } : {}) });
}
// حالة انحطت أمس ووقتها «بكرة» (دقايق ≥ 1440) → نرجّعها لساعات اليوم، ونجدول «خلص دوامه اليوم» بعد نهايتها
const stale = (cur, v) => v && v.at && v.at < riyadhMid(cur.date) && (v.until >= 1440 || v.from >= 1440);
const fixable = (cur, v) => stale(cur, v) || (v?.kind === "starts" && v.from == null && v.until != null) || (v?.at && v.at < riyadhMid(cur.date) && v.until != null && ["present", "leaves"].includes(v.kind));
function rebase(cur) {
  for (const [k, v] of Object.entries(cur.st || {})) {
    const old = v?.at && v.at < riyadhMid(cur.date);
    // انحطت أمس لليوم («بكرة لين 7») بدون وقت بداية → تبدأ وقت دوامه العادي اليوم (مو «متواجد الحين» من نص الليل)
    if (old && v.until != null && (["present", "leaves"].includes(v.kind) || (v.kind === "starts" && v.from == null))) {
      const d = docs().find(x => x.id === k), s0 = d ? shiftsOn(d, rAt(riyadhMid(cur.date) + 36e5).wd)[0]?.s : null;
      if (s0 != null) { v.kind = "starts"; v.from = k === "fahoql2" && cur.date === "2026-11-05" && v.until === 1140 ? 840 : s0; delete v.exp; }   // د رائد الخميس 5/11: من 2م (زي ما قال أنس)
    }
    if (v?.kind === "starts" && v.from == null && v.until != null) v.kind = "present";   // نفس اليوم «لين 7» بدون بداية = موجود الحين لين 7
    if (!stale(cur, v)) { if (!v.exp) stampExp(cur); continue; }
    const mid = riyadhMid(cur.date), night = v.until >= 1440 && (v.from == null || v.from < 1440);   // دوام أمس يعدّي نص الليل
    if (v.until >= 1440) v.until -= 1440;
    if (v.from >= 1440) v.from -= 1440; else if (night && v.from != null) v.from = 0;            // بدأ أمس → متواجد من 12 لين النهاية
    let endX = null;
    if (night) {                                                                              // بعد النهاية «خلص دوامه» لين نهاية دوامه العادي بس (مو طول اليوم — عنده دوام الليلة)
      const d = docs().find(x => x.id === k), pw = (rAt(mid + 36e5).wd + 6) % 7, wrap = d ? shiftsOn(d, pw).filter(x => x.e <= x.s).map(x => x.e) : [];
      endX = mid + Math.max(v.until, ...wrap) * 60000;
    }
    if (["starts", "present", "leaves"].includes(v.kind) && v.until != null && v.until < 1440 && !(cur.scheduled ||= []).some(x => x.key === k && x.kind === "off")) cur.scheduled.push({ id: uid(), min: v.until, key: k, kind: "off", name: "", dep: "", by: v.by || "", ...(endX ? { exp: endX } : {}) });
    delete v.exp; if (endX) v.exp = endX;
  }
  stampExp(cur);
  return cur;
}

/* ---------- كل حالة تنتهي مع نهاية دوام الطبيب (أو نهاية اليوم) وترجع طبيعي ---------- */
const riyadhMid = iso => Date.parse(iso + "T00:00:00+03:00");
function rAt(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute, wd: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday] };
}
const shiftsOn = (d, wd) => !(d.workdays || []).includes(wd) ? [] : shFor(d, wd);
function expFor(d, atMs) {
  const t = rAt(atMs), mid = riyadhMid(t.iso), endDay = mid + DAY;
  if (!d) return endDay;
  const ends = [];
  for (const s of shiftsOn(d, (t.wd + 6) % 7)) if (s.e <= s.s && t.m < s.e) ends.push(s.e);              // دوام أمس اللي يعدّي نص الليل
  for (const s of shiftsOn(d, t.wd)) {
    const e = s.e > s.s ? s.e : s.e + 1440;
    if (t.m < e) ends.push(e);                                                                            // الدوام الحالي، أو اللي بعده اليوم
  }
  if (!ends.length) return endDay;
  return mid + Math.min(...ends) * 60000;
}
function stampExp(cur) {
  for (const [k, v] of Object.entries(cur.st || {})) {
    if (!v || v.exp) continue;
    if (v.until != null && ["starts", "appt", "present", "leaves", "free"].includes(v.kind)) {   // لها وقت نهاية → بعده «خلص دوامه اليوم»، وترجع طبيعي نهاية اليوم بس
      const mid = riyadhMid(cur.date || nowR().iso), over = v.from != null && v.until <= v.from;
      v.exp = v.until >= 1440 ? mid + v.until * 60000 : over ? mid + (v.until + 1440) * 60000 : mid + DAY; continue;
    }
    if (v.kind === "absent") { v.exp = riyadhMid(cur.date || nowR().iso) + DAY; continue; }                       // غير متواجد اليوم = لين نهاية اليوم
    v.exp = expFor(docs().find(x => x.id === k), v.at || Date.now());
  }
}
// وقت بدون ص/م ليوم ثاني: نختار (الساعة / +12 / بعد نص الليل) الأقرب لدوام الطبيب ذاك اليوم — التعادل للأمتأخر
function fitMin(m, d, wd) {
  if (m == null) return m;
  const on = d ? shiftsOn(d, wd) : [];   // (26/11) يوم مو من أيامه (مثل الجمعة): نقيس على دوامه العادي — «أشرف ١ص-٩ص» يوم الجمعة كانت تنقرا ١ الظهر
  const sh = (on.length ? on : (d?.shifts || [])).map(x => [x.s, x.e > x.s ? x.e : x.e + 1440]);
  if (m >= 720 || !sh.length) return m < 480 ? m + 720 : m;                    // 13:00+ واضح، وبدون دوام معروف: 1–7 = مساءً
  const c = [m, m + 720, m + 1440].filter(x => x < 1440 + 360), dist = x => Math.min(...sh.map(([a, b]) => x < a ? a - x : x > b ? x - b : 0));
  return c.reduce((a, b) => dist(b) <= dist(a) ? b : a);
}
const PLAN_KINDS = ["starts_at", "absent_today", "late", "leaves_at", "appointments_only", "stop", "present"];
// الأحداث المجدولة ليومها (اليوم أو اللي فات) → تتطبّق على حالات اليوم وتنشال من الخطة
async function applyPlans() {
  const t = nowR(), ref = db.doc("board/bawadi_plan"); let pending = [];
  try {
    const due = await db.runTransaction(async tx => {
      const items = (await tx.get(ref)).data()?.items || [];
      const now = items.filter(i => i.date <= t.iso), keep = items.filter(i => i.date > t.iso);
      if (!now.length) return [];
      tx.set(ref, { items: keep, at: Date.now() });
      return now.filter(i => i.date === t.iso || i.kind === "add_doctor" || (i.kind === "set_schedule" && !(i.sch?.tmp?.until && i.sch.tmp.until < t.iso)));   // اللي فات يومه ينشال بس · (3.8.0) الدوام الجديد/المؤقت يتطبّق ولو البوت كان طافي يومها
    });
    // (3.0.0) الشيل المجدول ما ينفذ لحاله أبداً — يسأل أنس باستطلاع وقتها (أمينة الحلواني انشالت بالغلط)
    for (const i of due.filter(i => i.kind === "remove_doctor")) { const d = docs().find(x => x.id === i.doctorId); if (d) await askPoll(`👋 اليوم موعد شيل د. ${shortName(d.name)} من الجدول نهائياً (اتفقنا عليه قبل). أشيله الحين؟`, ["✅ نعم، شيله نهائياً", "❌ لا، خله في الجدول"], "rm_doctor", { id: d.id }); }
    pending = due;
    for (const i of due.filter(i => i.kind === "add_doctor")) {                    // (3.8.4) طبيب جديد: ينزل في الجدول يوم مباشرته
      i.__res = await addDoctor({ ...i.doc, id: i.doctorId }, i.by || "البوت (مجدول)"); if (!i.__res) throw new Error(`ما انضاف د. ${i.doc?.name || ""}`); pending = pending.filter(x => x !== i);
      if (i.__res && i.key?.id) await reactKey(i.key);
    }
    const sets = due.filter(i => i.kind === "set_schedule").map(i => ({ d: docs().find(x => x.id === i.doctorId), sch: i.sch })).filter(x => x.d && x.sch);
    if (sets.length) await updateSchedules(sets, { by: "القروب (مجدول)" });
    pending = pending.filter(i => i.kind !== "set_schedule" && i.kind !== "remove_doctor");
    for (const i of due.filter(i => !["remove_doctor", "set_schedule", "add_doctor"].includes(i.kind))) {
      const ex = i.at_min != null || i.until_min != null;          // (2.10.0) أوقات محسوبة جاهزة من الخاص (مع الدوام اللي يعدّي نص الليل)
      await apply([{ kind: i.kind, doctor_id: i.doctorId, name: "", ...(ex ? { at_min: i.at_min ?? null, until_min: i.until_min ?? null } : { at_time: i.at_time, until_time: i.until_time }), delay_minutes: i.delay_minutes }], { text: "", by: (i.by || "القروب") + " (مجدول)", planned: true, exact: ex, confirmed: true });
      pending = pending.filter(x => x !== i);
    }
    if (due.length) log.info({ n: due.length }, "طبّقنا أحداث اليوم المجدولة");
    await midnightReport(t, due).catch(e => log.warn({ err: String(e?.message || e) }, "رسالة الساعة 12"));
  } catch (e) { log.warn({ err: String(e?.message || e) }, "الأحداث المجدولة");
    // (3.8.0) كانت تنحذف من الخطة قبل ما تتطبّق، ولو صار خطأ تضيع → نرجّع اللي ما تطبّق ونحاول بعد دقيقة (3 مرات)
    if (pending.length) await ref.set({ items: FieldValue.arrayUnion(...pending), at: Date.now() }, { merge: true }).catch(() => {});
    if (++planTries < 3) { plansDay = ""; return; }
    await dmAdmin(`⚠️ الساعة 12: ما قدرت أطبّق المحفوظ لليوم بعد 3 محاولات — ${String(e?.message || e).slice(0, 120)}`).catch(() => {}); }
}
// (3.4.0) الساعة 12 بالليل: وش تطبّق اليوم (المحفوظ من القروب/الخاص) + اللي يبدأ أو يخلص اليوم لحاله — رسالة وحدة لأنس
async function midnightReport(t, due) {
  const nm = id => { const d = docs().find(x => x.id === id); return d ? shortName(d.name) : ""; };
  const L = [], bad = [];
  for (const i of due || []) {
    if (i.kind === "add_doctor") {                                                  // (3.8.4) نقراه من القاعدة نفسها (نسختنا ممكن تتأخر لحظة)
      const b1 = (await db.doc("board/bawadi").get()).data() || {}, x = (b1.departments || []).flatMap(p => (p.doctors || []).map(d => ({ ...d, dep: p.name }))).find(d => norm(shortName(d.name)) === norm(i.doc?.name));
      if (!x) { bad.push(`• د. ${i.doc?.name || "؟"}: كان لازم ينضاف اليوم وما لقيته في الجدول — ضيفه من صفحة الأطباء`); continue; }
      const ms = missing(x, b1); L.push(`• 🆕 د. ${shortName(x.name)}: ${i.__res === "exists" ? "كان موجود في الجدول من قبل" : `نزل في الجدول — ${x.dep}، ${shTxt(x.shifts) || "بدون دوام"}`}${ms ? `\n   ناقص: ${ms} — اكتبها لي: «د. ${shortName(x.name)} غرفة …»` : ""}`);
      clNote({ day: t.iso, id: x.id, name: shortName(x.name), what: "طبيب جديد نزل في الجدول", by: i.by || "" }); continue;
    }
    const n = nm(i.doctorId);
    if (!n) { bad.push(`• طبيب مو موجود في الجدول (${i.doctorId}) — ما تطبّق: ${planWhat(i)}`); continue; }
    if (i.kind === "remove_doctor") { L.push(`• د. ${n}: موعد شيله من الجدول — أرسلت لك تصويت تأكد`); continue; }
    L.push(`• د. ${n}: ${planWhat(i)}`);
    clNote({ day: t.iso, id: i.doctorId, name: n, what: `تطبّق الساعة 12: ${planWhat(i)}`, by: i.by || "" });
  }
  // (تحقق) الحالات المحفوظة لليوم فعلاً انحطت في حالات اليوم؟
  try {
    const td = (await db.doc("board/bawadi_today").get()).data() || {};
    for (const i of (due || []).filter(i => !["set_schedule", "remove_doctor", "add_doctor"].includes(i.kind) && nm(i.doctorId))) {
      const v = td.date === t.iso && (td.st || {})[i.doctorId], sch = (td.scheduled || []).some(s => s.key === i.doctorId);
      if (!v && !sch) bad.push(`• د. ${nm(i.doctorId)}: ما لقيت «${planWhat(i)}» في حالات اليوم — شيّك عليها`);
    }
  } catch { /* */ }
  const b = board || {}, mid = t.m <= 20;                                    // «يبدأ/يخلص اليوم» بس وقت الساعة 12 — مو كل ما البوت يعيد التشغيل
  const auto = [];
  if (mid) {
  for (const v of b.vacations || []) {
    if (v.start === t.iso) auto.push(`• د. ${shortName(v.name)}: تبدأ إجازته اليوم${v.end ? ` لين ${v.end.slice(8, 10)}/${v.end.slice(5, 7)}` : " (حتى إشعار آخر)"}`);
    if (v.end && isoPlus(v.end, 1) === t.iso) auto.push(`• د. ${shortName(v.name)}: رجع من الإجازة اليوم`);
  }
  for (const d of docs()) if (d.tmp?.until && isoPlus(d.tmp.until, 1) === t.iso) auto.push(`• د. ${shortName(d.name)}: خلص الدوام المؤقت ورجع لدوامه`);
  for (const x of b.awayDays || []) if (x.date === t.iso) auto.push(`• د. ${nm(x.doctorId) || x.doctorId}: اليوم في فرع ${x.branch}`);
  }
  if (!L.length && !bad.length && !auto.length) return;
  const DN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"][t.wd];
  const parts = [`🕛 ${DN} ${t.iso.slice(8, 10)}/${t.iso.slice(5, 7)}`];
  if (L.length) parts.push(`✅ طبّقت الحين:\n${L.join("\n")}`);
  if (auto.length) parts.push(`📅 يبدأ/يخلص اليوم لحاله:\n${auto.join("\n")}`);
  if (bad.length) parts.push(`⚠️ ما زبط:\n${bad.join("\n")}`);
  await dmAdmin(parts.join("\n\n"));
}
let plansDay = "", planTries = 0, planTryDay = "";
async function resetExpired() {
  const tt = nowR(); if (planTryDay !== tt.iso) { planTryDay = tt.iso; planTries = 0; }
  if (plansDay !== tt.iso) { plansDay = tt.iso; await applyPlans(); }
  if (!today) return;
  const t = nowR(), now = Date.now();
  if (today.date === t.iso && !Object.values(today.st || {}).some(v => (v.exp && v.exp <= now) || fixable(today, v))) return;
  try {
    await db.runTransaction(async tx => {
      const ref = db.doc("board/bawadi_today"), raw = (await tx.get(ref)).data(); if (!raw) return;
      const cur = fresh(raw, t.iso); let changed = raw.date !== t.iso || Object.values(raw.st || {}).some(v => fixable(raw, v));
      for (const [k, v] of Object.entries(cur.st)) if (v.exp && v.exp <= now) { delete cur.st[k]; changed = true; }
      if (changed) tx.set(ref, cur);
    });
  } catch (e) { log.warn({ err: String(e?.message || e) }, "تصفير الحالات"); }
}

const srcOf = ctx => String(ctx?.src || ctx?.text || "");                        // الرسالة الأصلية (القارئ الجديد يطبّق بدون ما يرجع يقرا النص)
/** (3.9.4) رسالة قروب فيها تحويلة لطبيب له عيادة: الثابت رقم العيادة. رقم غير المسجّل ما ينحفظ، ونقول لأنس (يمكن تغيّر فعلاً) */
function telKeep(d, e, ctx) {
  const room = normRoom(e.room || d?.room), known = telOf(board, room), ext = normTel(e.ext);
  if (!ext || !known || ctx.admin) return { ext, known };
  if (ext !== known) (ctx.__tel ||= new Map()).set(room, { room, known, ext, name: shortName(d?.name || e.name || "") });
  return { ext: "", known };
}
const telClash = x => `مكتوب تحويلة ${x.ext}، وتلفون عيادة ${x.room} المسجّل ${x.known} — خليته ${x.known}.\nلو تغيّر فعلاً اكتب لي: «تلفون عيادة ${x.room} ${x.ext}»`;
async function apply(evs, ctx) {
  const t = nowR(), applied = [];
  const inbox = [], vacs = [], upd = [], newDocs = [], plans = [], backs = [], leavers = [], heres = [], aways = [], unvacs = [], asks = [], hourAsks = [], durAsks = [], whoAsks = [], weekAsks = [], tblCands = new Map(), wkSaved = new Set();
  // (3.9.5) الرسالة فيها جدول أسبوع وما انربط بولا طبيب → ما ننبني خيارات من أول وقت فيه
  const ISOX = /^\d{4}-\d{2}-\d{2}$/, ask0 = !ctx.confirmed && !ctx.fix && !ctx.planned && admins.length > 0;
  // «ثابت ولا لتاريخ معين؟» يشمل القارئ الجديد لو تشغّل (exact): نصه في ctx.src
  //   + بعد تأكيد الحارس / «مين تقصد؟» (confirmed): الطبيب تأكد، المدة لسى. اللي جاي من جواب السؤال نفسه عليه __perm أو __tmp
  const askW = !ctx.fix && !ctx.planned && admins.length > 0, wText = ctx.text || ctx.src || "";
  //   بداية الجدول ما تنقرا من سطر طبيب عن حالة ثانية («د. فلان إجازة بكرة» → «بكرة» مو بداية الجدول)
  const looseTxt = String(ctx.text || "").split("\n").filter(l => { const n = norm(l); return !((hasTitle(l) || namedIn(l, docs()).length) && OTHERW.test(n) && !SCHEDW.test(n) && !NEWCL.test(n) && !isWeekRow(l)); }).join("\n");
  const loose = ask0 && ctx.text && !evs.some(e => e.__week || e.__tmp) && !rosterLike(ctx.text) ? tableIn(looseTxt, t.iso, t.wd) || tableIn(ctx.text, t.iso, t.wd) : null;
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi_today");
    const cur = fresh((await tx.get(ref)).data(), t.iso);
    for (const e of evs) {
      let d = (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
      if ((e.kind === "new_doctor" || e.kind === "schedule_change") && d && e.name && !sameName(e.name, d)) d = strictFind(e.name);  // ما نعدّل دوام طبيب ثاني بالغلط
      // (3.0.0) اسم ما تطابق مع طبيب واحد بالضبط، بس فيه أطباء بنفس الاسم الأول (اشرف السنجيدي / اشرف الامير) → استطلاع مين، مو «طبيب جديد»
      if (!d && e.kind === "new_doctor" && !e.__new && cleanName(e.name).name.split(/\s+/).length >= 2 && announce(srcOf(ctx), { today: t.iso })?.strong) e.__new = true;   // (3.8.4) إعلان واضح باسمين: نسأل «أضيفه؟» على طول (وفي السؤال تنبيه بنفس الاسم الأول)
      if (!d && e.name && !e.__new) { const c = nameCandidates(e.name, docs(), norm); if (c.length) { if (!whoAsks.some(w => w.e === e)) whoAsks.push({ e, cands: c.slice(0, 10) }); continue; } }
      // (2.9.13) «دوام اليوم» بدون ولا وقت → ما نطبقه (كان يمسح «موجود» ويحط حالة فاضية)
      if (d && e.kind === "starts_at" && e.at_min == null && !String(e.at_time || "").trim() && !String(e.until_time || "").trim()) { (ctx.rep ||= []).push(`🤔 د. ${shortName(d.name)} — «دوام اليوم» بدون وقت: ما طبّقته`); continue; }
      // (3.9.5) جدول أسبوع: «لين 15/1» مكتوبة → مؤقت لين ذاك اليوم ويرجع لحاله · ما انكتب «ثابت» ولا تاريخ → ينسأل أنس (كان ينحفظ ثابت من عندنا)
      if (e.__week && d && !e.__tmp && !e.__perm && askW && (!ctx.exact || e.__week.week === true)) {   // القارئ الجديد: جدول أسبوع كامل بس («كل خميس ٩-٥» مو جدول)
        const own = docSeg(wText, d), st = ISOX.test(e.start_date || "") && e.start_date > t.iso ? e.start_date : ""; let du = own ? weekDur(own, st) : null;
        if (!own) {                                                                 // «د. فلانة لين يرجع د. فلان دوامها: …» — اسمين في مقطعها: ناخذ منه «لين يرجع» للثاني بس
          const sg = nameSegments(wText).filter(x => x.names.some(n => n.id === d.id));
          if (sg.length === 1 && sg[0].names.length === 2) { const r = weekDur(sg[0].text, st); if (r?.back && r.back === sg[0].names.find(n => n.id !== d.id).id) du = r; }
        }
        if (du?.until || (du?.back && du.back !== d.id)) { e.__tmp = { days: e.__week.days, shifts: e.__week.shifts, alts: e.__week.alts || [], from: st || t.iso, until: du.until || "", back: du.until ? "" : du.back }; delete e.__week; }
        else if (!own || !permSaid(permTextOf(own, t.iso, t.wd))) {
          e.__asked = true; if (!weekAsks.some(w => w.d.id === d.id)) weekAsks.push({ d, week: { groups: groupsOf(e.__week), start: st } });
          applied.push("asked"); (ctx.rep ||= []).push(`🤔 د. ${shortName(d.name)} — جدول أسبوع: الرسالة ما كتبت «ثابت» ولا تاريخ نهاية — سألت أنس قبل ما أحفظ`); continue;
        }
      }
      if (e.__tmp && d) {                                                          // (2.21.1) دوام مؤقت لفترة (من… لين…) ويرجع لحاله بعدها
        const x = e.__tmp, sch = { days: x.days || [], shifts: x.shifts, ...(x.alts?.length ? { alts: x.alts } : {}), tmp: { from: x.from, until: x.until || "", back: x.back || "" } };
        const dd = iso => `${DAYN[new Date(iso + "T12:00:00Z").getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
        if (x.from > t.iso) { plans.push({ id: uid(), date: x.from, doctorId: d.id, kind: "set_schedule", sch, by: ctx.by }); applied.push("planned"); }
        else { upd.push({ d, sch }); applied.push("schedule_change"); }
        if (x.alts?.length) wkSaved.add(d.id);
        const ab = e.__cover && docs().find(y => y.id === e.__cover);              // (3.8.0) بديل طبيب غايب: ياخذ دوامه لين يرجع
        (ctx.rep ||= []).push(`${x.from > t.iso ? "🗓" : "✏️"} د. ${shortName(d.name)} — ${ab ? `بديل د. ${shortName(ab.name)}` : "دوام مؤقت"} ${x.alts?.length ? "(جدول أسبوع) " + weekTxt({ days: x.days || [], shifts: x.shifts, alts: x.alts }) : shTxt(x.shifts)} من ${dd(x.from)} ${x.until ? "لين " + dd(x.until) : `لين يرجع د. ${shortName(ab?.name || docs().find(y => y.id === x.back)?.name || "")}`}، وبعدها يرجع لدوامه\n   الموقع: ${x.from > t.iso ? "يتعدّل يومها ويرجع لحاله" : "انعدّل ويرجع لحاله"}`);
        continue;
      }
      if (e.__week && d) {                                                         // (2.21.0) أسبوع كامل بأوقات مختلفة — واضح، ما يحتاج خيارات
        const sch = { ...e.__week }, st = /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : ""; wkSaved.add(d.id);
        if (st && st > t.iso) {
          plans.push({ id: uid(), date: st, doctorId: d.id, kind: "set_schedule", sch, by: ctx.by }); applied.push("planned");
          (ctx.rep ||= []).push(`🗓 د. ${shortName(d.name)} — دوام ثابت من ${DAYN[new Date(st + "T12:00:00Z").getUTCDay()]} ${st.slice(8, 10)}/${st.slice(5, 7)}:\n   ${weekTxt(sch)}\n   الموقع: يتعدّل يومها (لين ذاك اليوم يبقى الدوام الحالي)`);
        } else { upd.push({ d, sch }); applied.push("schedule_change"); (ctx.rep ||= []).push(`✏️ د. ${shortName(d.name)} — دوام ثابت:\n   ${weekTxt(sch)}\n   الموقع: انعدّل في الجدول`); }
        continue;
      }
      if (e.__branch && d) {                                                       // (3.8.0) يوم في فرع ثاني → «في فرع X» بالجدول (كان ينحط ✅ وما ينحفظ شي)
        const on = /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : t.iso; if (on < t.iso) continue;
        aways.push({ d, date: on, branch: e.__branch }); applied.push("away");
        (ctx.rep ||= []).push(`📍 د. ${shortName(d.name)} — ${on === t.iso ? "اليوم" : DAYN[new Date(on + "T12:00:00Z").getUTCDay()] + " " + on.slice(8, 10) + "/" + on.slice(5, 7)} في فرع ${e.__branch}\n   الموقع: يطلع «في فرع ${e.__branch}» ذاك اليوم`); continue;
      }
      if (e.__unvac && d) { unvacs.push({ d, start: e.__vac || "" }); applied.push("vacation_end"); (ctx.rep ||= []).push(`🔙 د. ${shortName(d.name)} — مو في إجازة: ألغيت إجازته\n   الموقع: يطلع على دوامه العادي`); continue; }
      // تغيير دوام (ثابت، أو ليوم ثاني) → ما نطبّق لحالنا: نرسل للمسؤول خيارات ويختار
      // (3.9.5) «دوام يوم» وقته من جدول أسبوع ما انربط بطبيب (الذكاء قرا أول سطر كحالة يوم) → نفس سؤال «الجدول حق مين؟»
      if (loose && d && ["starts_at", "hours"].includes(e.kind) && (() => { const f = e.at_min ?? toMin(e.at_time), u = e.until_min ?? toMin(e.until_time); return f != null && u != null && loose.groups.some(g => g.shifts.some(x => x.s % 720 === f % 720 && x.e % 720 === u % 720)); })()) {
        e.__asked = true; applied.push("asked");
        if (!tblCands.size) (ctx.rep ||= []).push("🤔 في الرسالة جدول أسبوع وما عرفت حق مين — سألت أنس قبل ما أحفظ");
        tblCands.set(d.id, d); continue;
      }
      // (3.9.5) وقت هالتغيير جاي من جدول أسبوع ما انربط بطبيب → سؤال واحد لأنس «الجدول حق مين؟» والجدول كامل، بدل خيارات من أول سطر
      //   (قبل needsConfirm: أيام الجدول نفسها كانت تخليه «دوام يوم» وينحفظ أول سطر بدون سؤال)
      if (loose && d && e.kind === "schedule_change" && fromTable(d, e, ctx.text, t, loose)) {
        e.__asked = true; applied.push("asked");
        if (!tblCands.size) (ctx.rep ||= []).push("🤔 في الرسالة جدول أسبوع وما عرفت حق مين — سألت أنس قبل ما أحفظ");
        tblCands.set(d.id, d); continue;
      }
      if (d && !ctx.confirmed && !ctx.fix && !ctx.planned && admins.length && needsConfirm(e, ctx.text, t)) {
        e.__asked = true; if (!asks.some(a => a.d.id === d.id)) asks.push({ d, e: { ...e } });
        applied.push("asked"); (ctx.rep ||= []).push(GUARD(ctx) ? `🤔 د. ${shortName(d.name)} — تغيير دوام له أكثر من معنى: يتحدد من نص الرسالة، وإلا ينسأل ${askWriter() ? "كاتبها" : "أنس"}` : `🤔 د. ${shortName(d.name)} — تغيير دوام: أرسلت لك خيارات تختار منها قبل ما أطبّق`); continue;
      }
      if (d && ["starts_at", "present", "leaves_at"].includes(e.kind) && EVERY.test(norm(ctx.text)) && everyDays(ctx.text).length) {
        const sc0 = schedOf(ctx.text);
        e.kind = "schedule_change"; e.days = everyDays(ctx.text); e.date = "";
        e.from_time = e.at_time || (sc0.from != null ? hhmm(sc0.from) : ""); e.to_time = e.until_time || (sc0.to != null ? hhmm(sc0.to) : "");
      }
      if ((e.kind === "new_doctor" || e.kind === "schedule_change") && d) {
        // «دوام يوم الجمعة …» أو يوم محدد بدون «دائم» → دوام ذاك اليوم بس (مو تغيير الجدول الثابت)
        const onlyFri = Array.isArray(e.days) && e.days.length && e.days.every(x => x === 5);
        const oneDay = onlyFri || ((dayOf(ctx.text) || /الجمعه/.test(norm(ctx.text)) || TODAYW.test(norm(ctx.text))) && !PERMANENT.test(norm(ctx.text)) && !EVERY.test(norm(ctx.text)));
        if (d && oneDay) {
          for (const k of ["from_time", "to_time"]) if (e[k] && !timeInText(e[k], ctx.text)) e[k] = "";
          const sc1 = schedOf(ctx.text), a1 = toMin(e.from_time) ?? sc1.from, u1 = toMin(e.to_time) ?? sc1.to;
          const day = onlyFri || /الجمعه/.test(norm(ctx.text)) ? isoPlus(t.iso, ((5 - t.wd + 7) % 7) || 7) : dayOf(ctx.text) || t.iso;
          if (a1 != null && day) { e.kind = "starts_at"; e.date = day; e.at_time = hhmm(a1); e.until_time = u1 != null ? hhmm(u1) : ""; }
          else { applied.push("known"); continue; }
        }
      }
      // حدث ليوم ثاني (بكرة/الخميس): نحفظه ويتطبّق أول ما يجي يومه
      // الذكاء نسى التاريخ؟ «غداً فقط…» / «غلط دوامه غداً مو اليوم» → ناخذه من الكلام نفسه
      const evDate = /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : PLAN_KINDS.includes(e.kind) ? (() => { const fd = ctx.fixText != null ? fixDay(ctx.fixText) : null; return fd === "TODAY" ? "" : fd || textDay(ctx.text) || ""; })() : "";
      if (e.kind === "starts_at" && d && !((ctx.exact || e.__exact) && e.at_min != null) && toMin(e.at_time) != null && toMin(e.until_time) != null) {   // (3.8.1) كان كل وقت ينحسب لحاله حسب الساعة الحين: «٨ صباح إلى ٤ مساء» الظهر = 8م–4ص
        const r = fitDay(d, toMin(e.at_time), toMin(e.until_time), srcOf(ctx), evDate || t.iso); if (r) { e.__exact = true; e.at_min = r.f; e.until_min = r.t; }
      }
      if (evDate && evDate > t.iso && PLAN_KINDS.includes(e.kind) && d && ctx.fix) { delete cur.st?.[d.id]; cur.events = (cur.events || []).filter(x => !(x.doctorId === d.id && x.kind === e.kind)); }   // تصحيح: كان مطبّق اليوم بالغلط → نشيله من اليوم
      if (evDate && evDate > t.iso && PLAN_KINDS.includes(e.kind) && d) {
        if (evDate <= isoPlus(t.iso, e.__v2 ? 60 : 14)) {
          plans.push({ id: uid(), date: evDate, doctorId: d.id, kind: e.kind, at_time: e.at_time || "", until_time: e.until_time || "", delay_minutes: e.delay_minutes || 0, by: ctx.by, ...((ctx.exact || e.__exact) && (e.at_min != null || e.until_min != null) ? { at_min: e.at_min ?? null, until_min: e.until_min ?? null } : {}) }); applied.push("planned");
          // تنبيه للموظفين الحين: «🗓 بكرة: دوامه من 2م إلى 7م»
          const dl = evDate === isoPlus(t.iso, 1) ? "بكرة" : DAYN[new Date(evDate + "T12:00:00Z").getUTCDay()] + " " + evDate.slice(8, 10) + "/" + evDate.slice(5, 7);
          const pwd = new Date(evDate + "T12:00:00Z").getUTCDay(), a = (ctx.exact || e.__exact) && e.at_min != null ? e.at_min : fitMin(toMin(e.at_time), d, pwd), u = (ctx.exact || e.__exact) && e.until_min != null ? e.until_min % 1440 : fitMin(toMin(e.until_time), d, pwd);
          const what = e.kind === "starts_at" ? (a != null ? `دوامه من ${hm(a)}${u != null ? " إلى " + hm(u) : ""}` : "دوام مختلف") : e.kind === "absent_today" ? "غير متواجد" : e.kind === "late" ? "بيتأخر" : e.kind === "appointments_only" ? "مواعيد فقط" : e.kind === "stop" ? "ما يستقبل" : e.kind === "leaves_at" ? `يطلع ${a != null ? hm(a) : "بدري"}` : "";
          cur.events.push({ id: uid(), at: Date.now(), kind: "planned", doctorId: d.id, name: shortName(d.name), dep: d.dep, room: d.room || "", ext: d.ext || "", info: `${dl}: ${what}`, title: `🗓 ${dl}`, color: "blue", by: ctx.by });
          (ctx.rep ||= []).push(`🗓 د. ${shortName(d.name)} — ${dl}: ${what}\n   الموقع: ينطبق يوم ${evDate.split("-").reverse().slice(0, 2).join("/")} · الأداة: تنبيه «🗓 ${dl}»`);
        }
        continue;
      }
      // كشفية/غرفة/تحويلة
      if (e.kind === "info_change" && d) {
        const tk = telKeep(d, e, ctx), sch = { days: [], shifts: null, room: e.room || "", ext: tk.ext, fee: String(e.fee || "").replace(/\D/g, "") };
        if (sch.room || sch.ext || sch.fee) { upd.push({ d, sch, quiet: true }); applied.push("info_change"); (ctx.rep ||= []).push(`✏️ د. ${shortName(d.name)} — ${[sch.fee ? "الكشفية " + sch.fee : "", sch.room ? "غرفة " + sch.room : "", sch.ext ? "تحويلة " + sch.ext : sch.room && tk.known ? "تلفونها " + tk.known : ""].filter(Boolean).join(" · ")}\n   الموقع: انعدّل في الجدول`); }
        else if (e.ext) { applied.push("known"); (ctx.rep ||= []).push(`ℹ️ د. ${shortName(d.name)} — تلفون عيادة ${normRoom(d.room)} ثابت عندي ${tk.known}، ما تغيّر شي`); }
        continue;
      }
      // يرجع من الإجازة: نهاية إجازته = اليوم اللي قبل المباشرة
      if (e.kind === "returns" && d) {
        const day = /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : (dayOf(ctx.text) || "");
        if (day) {
          // (3.8.3) نقول اللي بيصير فعلاً: 26/12 «يباشر الثلاثاء» وإجازته خلصت الجمعة → ما انحفظ شي والبوت كتب «إجازته تخلص…» و«انحفظ»
          const dm = x => x.split("-").reverse().slice(0, 2).join("/"), pl = backPlan(board?.vacations || [], d, day, t.iso), head = `🔙 د. ${shortName(d.name)} — يباشر ${dm(day)}`;
          e.__back = pl.act; e.__backDay = day;
          if (pl.act === "cut") { backs.push({ d, day }); applied.push("returns"); (ctx.rep ||= []).push(`${head}\n   الموقع: إجازته تخلص ${dm(pl.end)}`); }
          // سطر ℹ️ عشان يطلع في تقرير الحارس جنب «المحفوظ الآن» (التقرير يعرض سطور التنبيه بس)
          else if (pl.act === "ext") { backs.push({ d, day }); applied.push("returns"); (ctx.rep ||= []).push(`ℹ️ د. ${shortName(d.name)} — يباشر ${dm(day)}: إجازته كانت لين ${dm(pl.from)} — مدّدتها لين ${dm(pl.end)}`); }
          else if (pl.act === "same") { applied.push("returns"); (ctx.rep ||= []).push(`ℹ️ د. ${shortName(d.name)} — يباشر ${dm(day)}: إجازته مسجّلة لين ${dm(pl.end)} من قبل — ما تغيّر شي`); }
          else if (day <= t.iso) (ctx.rep ||= []).push(`ℹ️ د. ${shortName(d.name)} — «يباشر ${dm(day)}»: ما عليه إجازة مسجّلة — ما تغيّر شي`);
          else (ctx.rep ||= []).push(`🤔 د. ${shortName(d.name)} — «يباشر ${dm(day)}»: ما له إجازة مسجّلة أمدّدها — ما غيّرت شي. لو هو غايب لين يباشر اكتب لي: «د. ${shortName(d.name)} إجازة من اليوم لين ${dm(pl.end)}»`);
        }
        continue;
      }
      // بيروح من الفرع: ما نحذف لحالنا — نسأل المسؤول
      if ((e.kind === "leaves_branch" || (e.kind === "moved" && d)) && d) { leavers.push({ d, e }); applied.push("leaves_branch"); (ctx.rep ||= []).push(`👋 د. ${shortName(d.name)} — بيروح من الفرع: أرسلت لك تأكد قبل ما أشيله`); continue; }
      if (!d && (e.kind === "new_doctor" || e.kind === "schedule_change") && admins.length) {   // (3.8.4) مو في الجدول → نسأل أنس يضيفه أو لا (بيوم مباشرته وتخصصه)
        const it = newItem(e, ctx), old = plannedAdds(it.name)[0]; e.__asked = true;
        if (old && sameItem(old, it)) { applied.push("asked"); (ctx.rep ||= []).push(`ℹ️ د. ${it.name} — مجدول من قبل: ينزل في الجدول ${dayAr(old.date)}`); continue; }
        newDocs.push(it); applied.push("asked"); (ctx.rep ||= []).push(`🆕 د. ${it.name} — طبيب مو موجود: أرسلت لك سؤال تضيفه أو لا`); continue;
      }
      if (e.kind === "new_doctor" || e.kind === "schedule_change") {      // دوام ثابت: موجود → نعدّله
        if (!e.__v2) for (const k of ["from_time", "to_time"]) if (e[k] && !timeInText(e[k], ctx.text)) e[k] = "";   // وقت مو مكتوب → ما نستخدمه
        // «من يوم الأحد» = بداية التغيير، مو أيام الدوام → نشيلها قبل ما نقرا الأيام
        const tDays = norm(ctx.text).replace(/(^|\s)(من|ابتداء من|اعتبارا من|بدايه من|يباشر|سيباشر|مباشره)\s+(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|اربعاء|خميس)\S*/g, " ");
        const sc = /دوام|يداوم/.test(norm(ctx.text)) ? schedOf(tDays) : { days: [], from: null, to: null };   // «يباشر السبت» مو أيام دوام
        const days = (Array.isArray(e.days) && e.days.length ? e.days : sc.days).filter(x => x >= 0 && x <= 6 && x !== 5);
        const from = toMin(e.from_time) ?? sc.from, to = toMin(e.to_time) ?? sc.to;
        const sch = { days, shifts: from != null && to != null ? [{ s: from, e: to }] : null, room: e.room || "", ext: d ? telKeep(d, e, ctx).ext : e.ext || "", fee: String(e.fee || "").replace(/\D/g, "") };
        if (d && !sch.shifts && (from != null || to != null)) (ctx.rep ||= []).push(`⚠️ د. ${shortName(d.name)} — ما عدّلت الدوام لأن وقت ${from == null ? "البداية" : "النهاية"} مو مكتوب`);
        // دوام ثابت يبدأ يوم قدّام («من يوم الأحد 1/11 كالآتي») → نحفظه ويتطبّق يومها (البطاقة تبقى على الدوام الحالي لين ذاك اليوم)
        const sFrom = /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : (/(^|\s)(من|ابتداء من|اعتبارا من|بدايه من|يباشر|سيباشر)\s+(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|اربعاء|خميس|بكره|غدا)/.test(norm(ctx.text)) ? dayOf(ctx.text) : null);
        if (d && sFrom && sFrom > t.iso && sFrom <= isoPlus(t.iso, 30) && (days.length || sch.shifts)) {
          plans.push({ id: uid(), date: sFrom, doctorId: d.id, kind: "set_schedule", sch, by: ctx.by }); applied.push("planned");
          (ctx.rep ||= []).push(`🗓 د. ${shortName(d.name)} — دوام ثابت من ${sFrom.split("-").reverse().slice(0, 2).join("/")}: ${schedTxt(sch)}\n   الموقع: يتعدّل يومها (لين ذاك اليوم يبقى الدوام الحالي)`); continue;
        }
        if (d && sch.shifts && days.length && EVERY.test(norm(ctx.text)) && days.every(x => (d.workdays || []).includes(x)) && days.length < (d.workdays || []).length) {
          sch.altOnly = true;                                                       // «كل خميس من 9 لـ 5» → الخميس بس، الباقي ما يتغير
          upd.push({ d, sch }); applied.push("schedule_change");
          (ctx.rep ||= []).push(`✏️ د. ${shortName(d.name)} — كل ${days.map(i => DAYN[i]).join(" و")}: ${sch.shifts.map(x => hm(x.s) + " – " + hm(x.e)).join(" و ")} (باقي الأيام زي ما هي)\n   الموقع: انعدّل في الجدول`); continue;
        }
        if (d && (days.length || sch.shifts || sch.room || sch.fee)) { upd.push({ d, sch }); applied.push("schedule_change"); (ctx.rep ||= []).push(`✏️ د. ${shortName(d.name)} — تغيير دوام ثابت: ${schedTxt(sch)}\n   الموقع: انعدّل في الجدول`); continue; }
        if (d) { applied.push("known"); (ctx.rep ||= []).push(`ℹ️ د. ${shortName(d.name)} — موجود بالجدول، ما تغيّر شي`); continue; }                      // موجود وما فيه شي يتعدل (✅ بدون تغيير)
      }
      if (["new_doctor", "moved", "schedule_change"].includes(e.kind)) { (ctx.rep ||= []).push(`💡 د. ${e.name} — ${KIND_AR[e.kind] || e.kind}: انحط في «اقتراحات من القروب» بصفحة الأطباء`); inbox.push({ id: uid(), at: Date.now(), kind: e.kind, name: e.name, dept: e.dept || "", room: e.room || "", branch: e.branch || "", date: e.start_date || "", doctorId: d?.id || "", text: ctx.text.slice(0, 300), by: ctx.by }); applied.push(e.kind); continue; }
      if (e.kind === "vacation") {                                       // التواريخ من Gemini، ولو ناقصة نحسبها من نص الرسالة
        const wp = ctx.text ? planOf(ctx.text, t.iso, t.wd, 12, { any: true }) : null, r = vacationRule(wp?.week && wp.lead ? wp.lead : ctx.text) || {}; e.start_date = /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : (r.start_date || t.iso);
        e.end_date = /^\d{4}-\d{2}-\d{2}$/.test(e.end_date || "") ? e.end_date : (r.end_date || "");
        if (d) { vacs.push({ d, e }); applied.push("vacation"); (ctx.rep ||= []).push(`🏖 د. ${shortName(d.name)} — ${e.__last ? `آخر دوام له ${e.__last}، وبعده ` : ""}${e.vtype || "إجازة"} من ${e.start_date}${e.end_date ? " إلى " + e.end_date : " (بدون نهاية)"}\n   الموقع: انضافت لقائمة الإجازات (لو كانت مسجّلة ما تتكرر)`); } continue;
      }
      const key = d ? d.id : "x:" + norm(e.name);
      if (!d && e.kind !== "present") continue;                         // طبيب مو في الجدول: نقبل بس «موجود» (مؤقت)
      // أي شي يدل إنه موجود اليوم وهو عليه إجازة → رجع من إجازته: نقفلها (الجدول والبطاقة يطلع فيها موجود)
      if (d && HERE_KINDS.has(e.kind) && !heres.some(x => x.d.id === d.id) && onVacation(d, t.iso)) {
        heres.push({ d }); applied.push("vacation_end");
        (ctx.rep ||= []).push(`🔙 د. ${shortName(d.name)} — كان عليه إجازة وهو موجود اليوم: قفلت الإجازة\n   الموقع: يطلع «موجود» بدل «في إجازة»`);
      }
      // أوقات بدون ص/م: «٩:٤٥» الساعة 8 بالليل = 21:45، و«موجود إلى ١» = 1 بعد نص الليل
      const pm = m => (m != null && m < 720 && m < t.m - 30 && m + 720 > t.m - 30) ? m + 720 : m;
      const nextDay = m => (m != null && m < t.m - 30) ? m + 1440 : m;
      // مجدول من أمس (يتطبّق أول اليوم): «لين 7» = 7م — نختار الوقت الأقرب لدوامه (مو حسب الساعة الحين)
      const fit = m => fitMin(m, d, t.wd);
      const at = Date.now(); let atMin = ctx.planned ? fit(toMin(e.at_time)) : pm(toMin(e.at_time)), untilMin = ctx.planned ? fit(toMin(e.until_time)) : nextDay(pm(toMin(e.until_time)));
      if ((ctx.exact || e.__exact) && (e.at_min != null || e.until_min != null)) { atMin = e.at_min ?? null; untilMin = e.until_min ?? null; }   // (2.9.13) جواب المسؤول «من كم لكم دوامه» — الأوقات محسوبة جاهزة
      // (26/11) «اكرامي ٥-١» الساعة ١٠ الصبح: «١» كانت تنقرا ١ الظهر (قبل البداية) → خلص دوامه ١ الظهر. النهاية قبل البداية = تعدّي نص الليل
      if (!(ctx.exact || e.__exact) && e.kind === "starts_at" && atMin != null && untilMin != null && untilMin <= atMin) {
        const u0 = (toMin(e.until_time) ?? untilMin) % 720, c = [u0, u0 + 720, u0 + 1440].find(x => x > atMin && x - atMin <= 16 * 60);
        if (c != null) untilMin = c;
      }
      // «موجود / يطلع / مداوم لين 7» (اليوم أو بكرة، قبل دوامه أو وهو فيه): البداية دايماً من الجدول، بس النهاية تتغيّر
      if (d && (["present", "leaves_at"].includes(e.kind) || (e.kind === "starts_at" && atMin == null))) {
        const x2 = e.__v2 && (e.at_min != null || e.until_min != null);              // (3.8.0) الوقت محسوب جاهز («12 بالليل» ما ترجع تنقرا الظهر)
        const raw = x2 ? (e.kind === "leaves_at" ? e.at_min ?? e.until_min : e.until_min) : e.kind === "leaves_at" ? (toMin(e.at_time) ?? toMin(e.until_time)) : toMin(e.until_time), sh0 = shiftsOn(d, t.wd)[0];
        if (raw != null && sh0) {
          let u = x2 ? raw : fitMin(raw, d, t.wd); if (u <= sh0.s && u + 1440 - sh0.s < 720) u += 1440;   // دوام يعدّي نص الليل
          e.kind = "starts_at"; atMin = sh0.s; untilMin = u; e.__conv = true;
        }
      }
      const name = d ? shortName(d.name) : e.name, dep = d ? d.dep : (e.dept || "");
      let info = "";
      if (e.kind === "stop" && atMin != null && atMin > t.m + 1) {      // «الساعة 9:45 وقف له» → نجدوله
        cur.scheduled = cur.scheduled.filter(x => x.key !== key);         // رسالة مكررة → جدولة وحدة
        cur.scheduled.push({ id: uid(), min: atMin, key, kind: "stop", name, dep, by: ctx.by });
        cur.st[key] = { kind: "stop_at", from: atMin, at, by: ctx.by };
        cur.events.push({ id: uid(), at, kind: "stop_at", doctorId: d?.id || "", name, dep, info: `يوقف الساعة ${hm(atMin)}`, title: "🕐 بيوقف الاستقبال", color: "orange", by: ctx.by });
        applied.push("stop_at"); (ctx.rep ||= []).push(`🕐 د. ${name} — يوقف الساعة ${hm(atMin)}\n   الموقع: «يوقف ${hm(atMin)}» وبعدها «وقف» · الأداة: تنبيه الحين وتنبيه ${hm(atMin)}`); continue;
      }
      if (e.kind === "appointments_only" && atMin != null && atMin > t.m + 1) {   // «يستقبل انتظار لين 5» → من 5 مواعيد بس
        cur.scheduled = cur.scheduled.filter(x => !(x.key === key && x.kind === "appt"));
        cur.scheduled.push({ id: uid(), min: atMin, key, kind: "appt", name, dep, by: ctx.by });
        if (cur.st[key]) cur.st[key].apptFrom = atMin; else cur.st[key] = { kind: "appt_at", from: atMin, at, by: ctx.by };
        cur.events.push({ id: uid(), at, kind: "appt_at", doctorId: d?.id || "", name, dep, room: d?.room || "", ext: d?.ext || "", info: `يستقبل انتظار لين ${hm(atMin)}، وبعدها مواعيد فقط`, title: "⏳ انتظار لين " + hm(atMin), color: "orange", by: ctx.by });
        applied.push("appt_at"); (ctx.rep ||= []).push(`⏳ د. ${name} — يستقبل انتظار لين ${hm(atMin)} وبعدها مواعيد فقط\n   الموقع: تتغيّر حالته ${hm(atMin)} · الأداة: تنبيه الحين وتنبيه ${hm(atMin)}`); continue;
      }
      if (["resume", "absent_today", "stop", "starts_at", "free"].includes(e.kind)) cur.scheduled = cur.scheduled.filter(x => x.key !== key || (e.kind === "starts_at" && x.kind === "appt"));
      if (e.kind === "resume") delete cur.st[key];
      else if (e.kind === "late") { const from = atMin ?? (t.m + (e.delay_minutes || 30)); cur.st[key] = { kind: "late", from, at, by: ctx.by }; info = `يوصل تقريباً ${hm(from)}`; }
      else if (e.kind === "leaves_at") {
        const lu = nextDay(atMin) ?? untilMin;
        cur.st[key] = { kind: "leaves", until: lu, at, by: ctx.by }; info = atMin != null ? `يطلع الساعة ${hm(atMin)}` : "";
        if (lu != null && lu > t.m && lu < 1440) { cur.scheduled = cur.scheduled.filter(x => !(x.key === key && x.kind === "off")); cur.scheduled.push({ id: uid(), min: lu, key, kind: "off", name, dep, by: ctx.by }); }   // بعد ما يطلع: البطاقة «خلص دوامه اليوم» (مو يرجع لدوامه العادي)
      }
      else if (e.kind === "starts_at" && atMin == null && untilMin != null) {   // «اليوم لين 7» بدون بداية → موجود لين 7
        cur.st[key] = { kind: "present", until: untilMin, at, by: ctx.by }; info = `موجود لين ${hm(untilMin)}`;
        if (untilMin > t.m && untilMin < 1440) { cur.scheduled = cur.scheduled.filter(x => !(x.key === key && x.kind === "off")); cur.scheduled.push({ id: uid(), min: untilMin, key, kind: "off", name, dep, by: ctx.by }); }
      }
      else if (e.kind === "starts_at") { const ap = cur.scheduled.find(x => x.key === key && x.kind === "appt"); cur.st[key] = { kind: "starts", from: atMin, until: untilMin, at, by: ctx.by, ...(ap ? { apptFrom: ap.min } : {}) };
        if (untilMin != null && untilMin > t.m && untilMin < 1440) { cur.scheduled = cur.scheduled.filter(x => !(x.key === key && x.kind === "off")); cur.scheduled.push({ id: uid(), min: untilMin, key, kind: "off", name, dep, by: ctx.by }); }   // بعد نهايته: «غير متواجد»
        info = atMin != null ? `اليوم من ${hm(atMin)}${untilMin != null ? " إلى " + hm(untilMin) : ""}` : "";
        { const ab = e.__cover && docs().find(y => y.id === e.__cover); if (ab && info) info += ` (بديل د. ${shortName(ab.name)})`; }
        // (2.19.0) «د أكرامي من 12 لين 8» بدون اليوم/ثابت/مدة → انطبق على اليوم، ونسأل أنس لمدة كم (اليوم بس / بكرة / ثابت / مدة)
        if (d && !e.__conv && atMin != null && untilMin != null && !ctx.confirmed && !ctx.fix && !ctx.planned && !ctx.admin && !ctx.exact && !e.__exact && admins.length && !noDurAsk(ctx.text) && !durAsks.some(x => x.d.id === d.id)) durAsks.push({ d, from: atMin % 1440, until: untilMin % 1440 }); }
      else if (e.kind === "present") {
        cur.st[key] = { kind: "present", until: untilMin, at, by: ctx.by }; info = untilMin != null ? `موجود لين ${hm(untilMin)}` : "";
        // (2.9.13) «موجود الحين» وهو برا دوامه بالجدول (لسى ما بدا / خلص / ما عنده دوام اليوم) → نسأل المسؤول من كم لكم دوامه اليوم
        if (d && untilMin == null && !ctx.fix && !ctx.planned && !ctx.admin && admins.length) {
          const sh = shiftsOn(d, t.wd), last = sh.length ? Math.max(...sh.map(x => x.e > x.s ? x.e : x.e + 1440)) : 0;
          if (!sh.length || t.m < sh[0].s - 30 || t.m > last) hourAsks.push({ d, sh });
        }
        if (untilMin != null && untilMin > t.m && untilMin < 1440) { cur.scheduled = cur.scheduled.filter(x => !(x.key === key && x.kind === "off")); cur.scheduled.push({ id: uid(), min: untilMin, key, kind: "off", name, dep, by: ctx.by }); }   // بعد الوقت: «خلص دوامه اليوم»
        if (!d && !cur.extra.some(x => x.key === key)) cur.extra.push({ key, name, dep, until: untilMin });
      }
      else if (e.kind === "busy") { cur.st[key] = { kind: "busy", count: e.waiting || 0, at, by: ctx.by }; info = e.waiting ? `${e.waiting} بالانتظار — بلّغوا اللي ما عندهم موعد` : ""; }
      else if (e.kind === "appointments_only") { cur.st[key] = { kind: "appt", at, by: ctx.by }; info = "لا تدخّلون حالات بدون موعد"; }
      else if (e.kind === "free") cur.st[key] = { kind: "free", at, by: ctx.by };
      else if (e.kind === "absent_today") cur.st[key] = { kind: "absent", at, by: ctx.by };
      else if (e.kind === "stop") cur.st[key] = { kind: "stop", at, by: ctx.by };
      const [title, color] = TITLES[e.kind] || ["ℹ️ تحديث", "blue"];
      cur.events.push({ id: uid(), at, kind: e.kind, doctorId: d?.id || "", name, dep, room: d?.room || "", ext: d?.ext || "", info, title, color, by: ctx.by });
      (ctx.rep ||= []).push(`${title} — د. ${name}${info ? ": " + info : ""}\n   الموقع: حالته اليوم «${title.replace(/^\S+\s/, "")}» · الأداة: تنبيه للموظفين${["stop", "free", "resume"].includes(e.kind) ? " (3 دقايق)" : ""}`);
      applied.push(e.kind);
    }
    cur.events = cur.events.slice(-40);
    stampExp(cur);
    if (applied.length) tx.set(ref, cur);
  });
  // (3.9.5) رسالة فيها أكثر من طبيب وجدول أسبوع ما انربط بولا واحد، وأحداثها عن شي ثاني (إجازة طبيب…) → الجدول ما يضيع بسكات: «حق مين؟»
  if (loose && !tblCands.size && namedIn(ctx.text, docs()).length >= 2) {
    const cs = nameSegments(ctx.text).filter(sg => tableIn(sg.text, t.iso, t.wd)).flatMap(sg => sg.names);   // طبيب مذكور في مقطع الجدول نفسه. جدول عام فوق والأطباء تحته («دوام العيادة في رمضان: …») → سكوت مثل الحي
    if (cs.length) { for (const d of cs) tblCands.set(d.id, d); applied.push("asked"); (ctx.rep ||= []).push("🤔 في الرسالة جدول أسبوع وما عرفت حق مين — سألت أنس قبل ما أحفظ"); }
  }
  if (ctx.__tel?.size) { const L = [...ctx.__tel.values()]; ctx.__tel = null; for (const x of L) await dmAdmin(`☎️ رسالة ${ctx.by || "القروب"} عن د. ${x.name}: ${telClash(x)}`); }   // (3.9.4)
  // إجازات بتواريخ → الجدول نفسه (مع حفظ النسخة السابقة)
  if (vacs.length) await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    const dd = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
    for (const { d, e } of vacs) {
      // نفس الإجازة مسجّلة (من الموارد البشرية أو رسالة قبل)؟ ما نكررها — بس نمدّد النهاية لو أطول
      let same = (next.vacations ||= []).find(v => v.doctorId === d.id && v.start && e.start_date && (dd(v.start, e.start_date) <= 3 || (v.start <= e.start_date && (!v.end || v.end >= e.start_date))));
      // (3.9.3) «آخر يوم له»: السطر المقصود محدد من قبل (إجازة مسجّلة تتأخر بدايتها) أو سطر جديد — ما ندمج بالتخمين
      if (e.__new) same = null; else if (e.__vstart) same = next.vacations.find(v => v.doctorId === d.id && (e.__vid ? v.id === e.__vid : v.start === e.__vstart)) || null;
      // إجازة شغّالة تخلص قبل البداية الجديدة = إجازة ثانية (ما نمسح الشغّالة)
      if (same && (e.__start || e.__last) && same.start <= t.iso && same.end && same.end < e.start_date) same = null;
      if (same && e.__set && e.end_date && e.end_date < same.start) same = null;      // تخلص قبل ما تبدأ المسجّلة = إجازة ثانية («إجازة يوم 3/1» والمسجّلة من 5/1)
      if (same) {
        if (e.__set) same.end = e.end_date || "";                                    // (3.8.0) نهاية مؤكدة (كانت مفتوحة، أو أنس وافق يقصّرها)
        else if (e.end_date && (!same.end || e.end_date > same.end)) same.end = e.end_date;   // تمديد، أو كانت مفتوحة وانعرفت نهايتها
        if (e.__v2 && e.start_date < same.start && e.start_date >= t.iso) same.start = e.start_date;
        // (3.9.3) أنس حدد البداية بنفسه (الخاص): إجازة ما بدأت تتحرك بدايتها، واللي بدأت بس لو قال «تبدأ من / آخر يوم له» — 29/12 كانت تبقى على 31/12 وينكتب «تأكدت»
        const lap = same.start <= (e.end_date || "9999-12-31") && (!same.end || same.end >= e.start_date);   // نفس الإجازة فعلاً (متداخلة)، مو وحدة قريبة منها
        if ((e.__set || e.__last) && e.start_date && e.start_date !== same.start && (e.__start || e.__last || (same.start > t.iso && lap))) same.start = e.start_date;
        if (e.__last && !e.__set) same.end = e.end_date || "";                       // من القروب: النهاية اللي حسبتها القاعدة (المسجّلة تبقى، أو مفتوحة)
        if (e.vtype) same.type = e.vtype;
        if (same.end && same.end < same.start) same.end = "";
        continue;
      }
      next.vacations.push({ id: uid(), doctorId: d.id, code: d.code || "", name: d.name, start: e.start_date, end: e.end_date || "", type: e.vtype || "إجازة" });
    }
    next.log = [{ at: Date.now(), by: `البوت (${ctx.by})`, what: `إجازة ${vacs.map(v => "د. " + shortName(v.d.name)).join("، ")} من القروب` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "إجازة من القروب" }); tx.set(ref, next);
  });
  if (aways.length) await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    next.awayDays = (next.awayDays || []).filter(x => x.date >= t.iso && !aways.some(a => a.d.id === x.doctorId && a.date === x.date));
    for (const a of aways) next.awayDays.push({ doctorId: a.d.id, date: a.date, branch: a.branch, by: `البوت (${ctx.by})` });
    next.log = [{ at: Date.now(), by: `البوت (${ctx.by})`, what: `في فرع ثاني: ${aways.map(a => `د. ${shortName(a.d.name)} — ${a.branch} ${a.date}`).join("، ")}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "يوم في فرع ثاني" }); tx.set(ref, next);
  });
  if (unvacs.length) await cancelVacations(unvacs, ctx, { now: true });
  if (inbox.length) await db.doc("board/bawadi_inbox").set({ items: FieldValue.arrayUnion(...inbox), at: Date.now() }, { merge: true });
  if (plans.length) await db.doc("board/bawadi_plan").set({ items: FieldValue.arrayUnion(...plans), at: Date.now() }, { merge: true });
  if (upd.length) await updateSchedules(upd, ctx);
  if (backs.length) await endVacations(backs, ctx);
  // (3.7.2) «موجودة ومو في إجازة / ليس إجازة» (طبيب واحد، بدون يوم محدد) → الإجازة تنلغي كلها، مو بس تتأخر لبكرة
  if (heres.length === 1 && deniesVacation(String(ctx.text || "").split("\n")[0])) { const gone = await cancelVacations(heres, ctx, { now: true }); if (!gone.length) await endVacationsToday(heres, ctx); else if (!reportsOn) await dmAdmin(`🔙 د. ${gone[0].name}: جات رسالة إنه مو في إجازة — لغيت إجازته كاملة (كانت ${gone.map(v => v.start.split("-").reverse().slice(0, 2).join("/") + " ← " + (v.end ? v.end.split("-").reverse().slice(0, 2).join("/") : "مفتوحة")).join("، ")}).\n(من رسالة ${ctx.by})\n\nلو غلط رد «تراجع».`); }
  else if (heres.length) await endVacationsToday(heres, ctx);
  for (const x of leavers) await askRemove(x.d, x.e, ctx);
  for (const a of asks) await askOptions(a, ctx).catch(err => log.warn({ err: String(err?.message || err) }, "خيارات الدوام"));
  // جدول أسبوع انحفظ لطبيب → أسئلة الجدول القديمة حقته (من رسالة قبلها) تنقفل: تصويت متأخر عليها كان بيرجّع القديم فوق الجديد
  if (wkSaved.size) { const cl = await closeWeekQs([...wkSaved], ctx.qcode || "").catch(() => []); if (cl.length) (ctx.rep ||= []).push(`☑️ قفلت سؤال الجدول القديم ${cl.map(c => "#" + c).join(" ")} — انحفظ جدول أحدث`); }
  for (const w of weekAsks) await askWeek(w, { ...ctx, text: wText }).catch(err => log.warn({ err: String(err?.message || err) }, "سؤال جدول الأسبوع"));
  if (tblCands.size) await askTable({ week: loose, cands: [...new Map([...tableCands(ctx.text).map(d => [d.id, d]), ...tblCands]).values()].slice(0, 6) }, ctx).catch(err => log.warn({ err: String(err?.message || err) }, "سؤال صاحب الجدول"));
  for (const a of hourAsks) {
    if (GUARD(ctx)) { (ctx.rep ||= []).push(`ℹ️ د. ${shortName(a.d.name)} — موجود برا دوامه بالجدول: خليته «موجود» لين آخر اليوم (بدون سؤال)`); continue; }   // (3.7.0)
    await askHours(a, ctx).catch(err => log.warn({ err: String(err?.message || err) }, "سؤال الدوام"));
  }
  for (const w of whoAsks.slice(0, 3)) {                                         // (3.0.0) مين المقصود؟ — استطلاع
    const labels = w.cands.map(d => `د. ${shortName(d.name)} — ${d.dep}`.slice(0, 100));
    const map = Object.fromEntries(w.cands.map((d, i) => [labels[i], d.id]));
    const ev = JSON.parse(JSON.stringify(w.e));
    if (GUARD(ctx)) {                                                              // (3.7.0)
      const all = [...labels, ...(w.e.kind === "new_doctor" ? ["🆕 طبيب جديد"] : []), "❌ تجاهلها"];
      await arbiter({ kind: "who", question: `مين تقصد بـ«${w.e.name}»؟`, labels: all, skip: all.map((l, i) => i).filter(i => i >= labels.length),
        pctx: { map, ev, text: String(ctx.text || "").slice(0, 1500), by: ctx.by, key: ctx.m?.key ? { remoteJid: ctx.m.key.remoteJid, id: ctx.m.key.id, participant: ctx.m.key.participant || "" } : null },
        text: ctx.text, quoted: ctx.q2 || "", by: ctx.by, m: ctx.m && !ctx.m.__guardReply ? ctx.m : null, ids: w.cands.map(d => d.id) }).catch(err => log.warn({ err: String(err?.message || err) }, "الحارس: مين"));
      continue;
    }
    await dmAdmin(`🤔 ${ctx.by} كتب في القروب:\n«${String(ctx.text || "").slice(0, 300)}»\n\nفيه أكثر من طبيب بالاسم «${w.e.name}» — اختر من الاستطلاع.`);
    await askPoll(`مين تقصد بـ«${w.e.name}»؟`, [...labels, ...(w.e.kind === "new_doctor" ? ["🆕 طبيب جديد"] : []), "❌ تجاهلها"], "who",
      { map, ev, text: String(ctx.text || "").slice(0, 1500), by: ctx.by, key: ctx.m?.key ? { remoteJid: ctx.m.key.remoteJid, id: ctx.m.key.id, participant: ctx.m.key.participant || "" } : null }).catch(err => log.warn({ err: String(err?.message || err) }, "استطلاع مين"));
  }
  if (durAsks.length && durAsks.length <= 3) for (const a of durAsks) await askDur(a, ctx).catch(err => log.warn({ err: String(err?.message || err) }, "سؤال المدة"));
  else if (durAsks.length) await dmAdmin(`ℹ️ ${ctx.by} كتب دوام ${durAsks.length} أطباء في القروب بدون ما يقول اليوم ولا ثابت — طبّقته على اليوم بس.
${durAsks.map(x => `• د. ${shortName(x.d.name)}: ${hm(x.from)} – ${hm(x.until)}`).join("\n")}
لو فيه شي ثابت أو لمدة قل لي.`);
  for (const x of newDocs) await askNew(x, ctx);
  // (2.20.0) انطبق في الجدول من القروب → المحضّر لنفس الأطباء من قروب الشكاوي يتعلّم «انطبق»
  if (!ctx.planned && applied.length) { try { const ids = [...new Set(evs.map(e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept)).filter(Boolean).map(d => d.id))]; if (ids.length) prepApplied(ids, [t.iso, ...evs.flatMap(e => [e.date, e.start_date, e.end_date, e.end_date && /^\d{4}-\d{2}-\d{2}$/.test(e.end_date) ? isoPlus(e.end_date, 1) : ""]).filter(Boolean)]); } catch { /* */ } }
  return applied;
}

/* ---------- (2.21.0) جدول أسبوع لطبيب واحد بأوقات مختلفة → حدث واحد فيه الأسبوع كامل (بدل أحداث تمسح بعض) ---------- */
const WEEK_K = new Set(["schedule_change", "starts_at", "present", "leaves_at", "new_doctor", "absent_today", "late", "appointments_only"]);
// (26/11) رسالة فيها كذا طبيب (رجوع إجازات + دوام جديد لواحد): نقسمها مقاطع — كل مقطع يبدأ بسطر فيه «د.» — ونقرا دوام الأسبوع لكل مقطع لحاله
function docSegments(text) {
  const out = []; let cur = null;
  for (const ln of String(text || "").split(/\n/)) {
    if (/(^|[\s•\-*])(?:[وف]?(?:ال)?دكتور|و?د\s*[.\/]|و?د\s)/.test(ln)) { if (cur) out.push(cur); cur = [ln]; }   // (3.9.5) + «ودكتورة / والدكتور / ود.» (الواو لاصقة)
    else if (cur) { if (ln.trim()) cur.push(ln); else { out.push(cur); cur = null; } }
  }
  if (cur) out.push(cur);
  return out.map(x => x.join("\n"));
}
// (3/12) «يومي الخميس والسبت من ٩:٣٠ إلى ٥:٣٠» لطبيب: أوقات اليوم بالدقيقة من السطر نفسه — تبدّل اللي فهمه الذكاء لنفس الطبيب ونفس اليوم (غياب/وقت غلط) وتضيف اللي فاته
const fitDay = (d, a, u, text, iso) => { const t = nowR(), wd = new Date(iso + "T12:00:00Z").getUTCDay(), on = shiftsOn(d, wd); return fitPair(on.length ? on : d.shifts || [], a, u, text, { now: iso === t.iso ? t.m : null }); };
function hoursFix(evs, text, at) {
  let hs = []; try { hs = scanHours(text, at); } catch (e) { log.warn({ err: String(e?.message || e) }, "أوقات اليوم"); }
  const t = nowR(), who = e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
  // (3.9.5) طبيب انربط له جدول أسبوع («السبت والأحد ٤-١١ ، الاثنين والثلاثاء ٩-٦» في سطر واحد) → الجدول يغلب: كانت الأيام كلها تاخذ أول وقت كحالة يوم
  //   يبقى له بس سطر يوم صريح مو من الجدول («اليوم دوامها ٥-٩» / «بكرة…» / «2/1…») بيومه هو
  const wk = new Set(evs.filter(e => e.__week || e.__tmp).map(e => who(e)?.id).filter(Boolean));
  if (wk.size) {
    const own = (ln, iso) => { const n = norm(ln); return iso === t.iso ? /(^|\s)(اليوم|الليله)(\s|$)/.test(n) : iso === isoPlus(t.iso, 1) && /(^|\s)(بكره|بكرا|غدا|باكر)(\s|$)/.test(n) ? true : new RegExp("(^|\\D)0?" + +iso.slice(8, 10) + "\\s*/\\s*0?" + +iso.slice(5, 7) + "(\\D|$)").test(ln); };
    hs = hs.filter(h => !wk.has(h.id) || (!isWeekRow(h.line || "") && own(h.line || "", h.date)));
  }
  if (!hs.length) {                                                               // (3.8.1) باقي «من كم لكم»: الصباح والمساء من المكتوب ودوام الطبيب، مرة وحدة هنا
    for (const e of evs) {
      if (e.kind !== "starts_at" || e.at_min != null) continue; const d = who(e), a = toMin(e.at_time), u = toMin(e.until_time); if (!d || a == null || u == null) continue;
      const r = fitDay(d, a, u, text, /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : textDay(text) || t.iso);
      e.__exact = true; e.at_min = r ? r.f : a; e.until_min = r ? r.t : u <= a ? u + 1440 : u;
      if (!r) { evs.unclear = true; evs.hard = true; evs.question = `د. ${shortName(d.name)} من ${hm(a)} لين ${hm(u)}: بعيد عن دوامه، صباح ولا مساء؟`; }
    }
    return evs;
  }
  const DAYK = new Set(["starts_at", "leaves_at", "present", "hours", "absent_today", "absent_tomorrow", "late", "appointments_only"]);
  const dayOf = e => e.date || e.start_date || (e.kind === "absent_tomorrow" ? isoPlus(t.iso, 1) : t.iso);
  const KEEP = new Set(["vacation", "return_from_vacation", "returns", "new_doctor", "remove_doctor", "last_day"]);   // سطر الطبيب بالأيام والأوقات يغني عن قراءة الذكاء له في نفس الرسالة (إلا الإجازات والإضافة/الشيل)
  let out = evs.filter(e => { const id = who(e)?.id; if (!id || !hs.some(h => h.id === id)) return true; return KEEP.has(e.kind) || !!(e.__week || e.__tmp); });
  for (const h of hs) out.push({ doctor_id: h.id, name: h.name, kind: "starts_at", date: h.date, at_min: h.from, until_min: h.until, __exact: true, at_time: "", until_time: "" });
  out.unclear = false;
  return out;
}
/**
 * (3.9.3) بعد قراءة الأوقات: «دوامه … إلى يوم الخميس» = من الحين لين الخميس (مو الخميس بس) · دوام مقسوم بين فرعين («4-1 البوادي ⏎ 9-4 الحرمين») = ساعات البوادي بس.
 * تشتغل على أحداث «دوام اليوم» اللي طلعت (من الذكاء أو من قراءة الأوقات). ما قدرنا نفصل كلام الطبيب عن غيره → ما نلمس.
 */
function spanFix(evs, text) {
  if (!Array.isArray(evs) || !evs.length) return evs;
  const t = nowR(), who = e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
  const hm24 = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const rng = e => { const f = e.at_min ?? toMin(e.at_time), u0 = e.until_min ?? toMin(e.until_time); return f == null || u0 == null ? null : { f, u: u0 > f ? u0 : u0 + 1440 }; };
  let out = evs.slice(); const seen = new Set();
  try {
    for (const e0 of evs) {
      const d = who(e0); if (!d || seen.has(d.id)) continue; seen.add(d.id);
      const seg = docSeg(text, d); if (!seg) continue;
      const bh = bawadiHours(seg), until = untilDayIn(seg, t.iso); if (!bh && !until) continue;
      let mine = out.filter(e => e.kind === "starts_at" && who(e)?.id === d.id && rng(e)); if (!mine.length) continue;
      const key = e => (/^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : "");
      if (bh) for (const day of new Set(mine.map(key))) {                           // الفترات المكتوبة لنفس اليوم (الكل + البوادي + الفرع الثاني) → فترة البوادي وحدها
        const G = mine.filter(e => key(e) === day), F = Math.min(...G.map(e => rng(e).f)), U = Math.max(...G.map(e => rng(e).u));
        const fit = bawadiFit(bh, F, U) || (() => { const r = fitDay(d, bh.a, bh.b, seg, day || t.iso); return r && !(r.f === F && r.t === U) ? { f: r.f, t: r.t } : null; })();
        if (!fit) continue;
        const keep = { ...G[0], at_min: fit.f, until_min: fit.t, __exact: true, at_time: hm24(fit.f), until_time: hm24(fit.t), from_time: "", to_time: "", __bw: true };
        out = out.filter(e => !G.includes(e)); out.push(keep);
      }
      if (bh && out.some(e => e.__bw && who(e)?.id === d.id)) out = out.filter(e => !(who(e)?.id === d.id && (["moved", "leaves_branch"].includes(e.kind) || e.__branch)));   // الشفت اللي في الفرع الثاني ما يهمنا
      mine = out.filter(e => e.kind === "starts_at" && who(e)?.id === d.id && rng(e));
      if (until && until > t.iso && until <= isoAdd(t.iso, 14) && mine.length === 1 && ["", until, t.iso].includes(key(mine[0]))) {
        const e = mine[0], r = rng(e), first = t.m < Math.min(r.u, 1440) ? t.iso : isoAdd(t.iso, 1), days = [];
        for (let x = first; x <= until; x = isoAdd(x, 1)) if (x === until || ((d.workdays || []).length ? d.workdays.includes(wdOf(x)) : wdOf(x) !== 5)) days.push(x);
        if (days.length > 1) { out = out.filter(x => x !== e); for (const x of days) out.push({ ...e, date: x, __until: until }); }   // اليوم بتاريخه الصريح — لو فاضي الحفظ ياخذ «الخميس» من النص
      }
    }
  } catch (err) { log.warn({ err: String(err?.message || err) }, "قاعدة المدى/البوادي"); return evs; }
  for (const k of ["unclear", "question", "unknown", "hard", "quiet", "assumed"]) if (evs[k] !== undefined) out[k] = evs[k];
  return out;
}
/* ---------- (3.5.0) «لا تسأل إلا للضرورة» — افتراضات أنس بدل الأسئلة (من تحليل محادثته مع البوت 12/2026) ---------- */
const lastBy = new Map();                 // كاتب الرسالة → آخر رسالة له في القروب (سياق لرسالة تكملة بدون اسم طبيب)
const dmSeen = [];                        // آخر رسايل أنس في الخاص — نفس الكلام لو انكتب في القروب بعدها: ما ينطبق مرتين ولا ينسأل عنه
const tokSet = s => new Set(norm(String(s || "").replace(/سابا\s*[1١]/g, " ")).split(" ").filter(w => w.length > 1 && !STOP.has(w)).map(w => deAl(w.replace(/^و(?=.{3,})/, ""))));
const noteDm = text => { const tok = tokSet(text); if (tok.size >= 4) { dmSeen.push({ at: Date.now(), tok }); while (dmSeen.length > 12) dmSeen.shift(); } };
function sameAsDm(text) {
  const a = tokSet(text); if (a.size < 4) return false;
  return dmSeen.some(x => { if (Date.now() - x.at > 3 * 3600e3) return false; let c = 0; for (const w of a) if (x.tok.has(w)) c++; return c / (a.size + x.tok.size - c) >= 0.7; });
}
const SHIFT_END = /(انته[يت]|خلص|خلصت)\s+(دوامه|دوامها|الدوام|دوام|شفته|شفتها)|(دوامه|دوامها|شفته|شفتها)\s+(انتهي|انتهت|خلص|خلصت)/;
// (3.8.3) «دكتورة وجدان مشيت» (26/12) انحفظت «يطلع بدري» بدون وقت — «مشى/مشت/مشيت/غادر/انصرف» بدون وقت = نفس «خلص دوامه»: طلع الحين. النفي والسؤال لا.
const GONE_W = /(^|\s)و?(مشي|مشت|مشيت|مشوا|مشو|غادر|غادرت|انصرف|انصرفت)(\s|$)/, NOT_GONE = /(^|\s)(ما|لسا|لسه|لسي|لساته|لساتها|مو|مش|لم|باقي|باقيه)\s+(مشي|مشت|مشيت|مشوا|مشو|غادر|غادرت|انصرف|انصرفت)/;
const shiftEnded = (n, text) => SHIFT_END.test(n) || (GONE_W.test(n) && !NOT_GONE.test(n) && !/[؟?]/.test(String(text || "")));
const NEXT_WEEK = /الاسبوع\s+(القادم|الجاي|المقبل|الي بعده|اللي بعده)/;
const STOP_W = /(^|\s)و?(وقف|وقفوا|وقفو|اوقف|اوقفوا|وقفي)(\s|$)/, NO_STOP = /(^|\s)(ما|لا|مو|مش|بدون)\s+(وقف|توقف|توقفوا|توقفون|يوقف)/;
const PLURAL_FREE = /(^|\s)و?(فاضيين|فاضين|فاضيات)(\s|$)/;
const NOBODY_IN = /(^|\s)(لحد|لا احد|لااحد|محد|ما احد|ماحد)\s+يدخل|(^|\s)لا\s+(تدخلوا|تدخلون|تدخلو)/;
const DEPT_ST = [[/وقف(وا)?\s+(ال)?انتظار|مواعيد فقط|فقط مواعيد|بس مواعيد/, "appointments_only"], [/فاضي|فاضيه|دخلوا|حولوا/, "free"], [/وقف|لحد يدخل|محد يدخل|لا احد يدخل/, "stop"], [/زحمه|انتظار/, "busy"]];
const OLD2NEW = { absent_today: "absent", leaves_at: "leaves", starts_at: "hours" };   // أسماء الأنواع عند محدد الاسم (who.js)
const STATUS_W = /وقف|فاضي|فاضيه|دخلوا|حولوا|غير متواجد|مو موجود|موجود|متواجد|انتظار|مواعيد|تاخر|متاخر|اجاز|يعتذر|دوام|يباشر|رجع|خلص|انته/;
const durMin = n => /ساعه ونص|ساعه و نص/.test(n) ? 90 : /نص ساعه|نصف ساعه/.test(n) ? 30 : /ربع ساعه/.test(n) ? 15 : /ساعتين/.test(n) ? 120 : +((/(\d{1,3})\s*(دقيقه|دقايق)/.exec(latin(n)) || [])[1] || 0) || (/(^|\s)ساعه(\s|$)/.test(n) ? 60 : 0);
const unAl = s => norm(s).split(" ").map(w => w.startsWith("ال") && w.length > 4 ? w.slice(2) : w).join(" ");
function deptIn(text) {                    // «طب أسرة فاضي» → قسم طب الأسرة
  const n = " " + unAl(text) + " ";
  const hit = (board?.departments || []).filter(p => { const k = unAl(p.name); return k.length >= 3 && n.includes(" " + k + " "); });
  return hit.length === 1 ? hit[0] : null;
}
function onNow(d, t) {                     // دوامه شغّال الحين؟ (نص ساعة قبل البداية محسوبة)
  return shiftsOn(d, t.wd).some(x => { const e = x.e > x.s ? x.e : x.e + 1440; return t.m >= x.s - 30 && t.m < e; }) || shiftsOn(d, (t.wd + 6) % 7).some(x => x.e <= x.s && t.m < x.e);
}
function shiftNow(d, t) {                  // الفترة اللي هو فيها (أو آخر فترة بدأت) — البداية والنهاية بالدقايق
  const st = today?.date === t.iso ? today?.st?.[d.id] : null;
  if (st && st.until != null && ["starts", "present", "leaves"].includes(st.kind)) return { s: st.from ?? null, e: st.until };
  const sh = shiftsOn(d, t.wd).map(x => ({ s: x.s, e: x.e > x.s ? x.e : x.e + 1440 })).filter(x => x.s - 30 <= t.m).sort((a, b) => a.s - b.s);
  return sh.length ? sh[sh.length - 1] : null;
}
function quietFix(evs, text, quoted, at = Date.now()) {
  if (!Array.isArray(evs)) return evs;
  const t = rAt(at), n = norm(text), who = e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
  const keep = { unclear: !!evs.unclear, question: evs.question || "", unknown: !!evs.unknown, hard: !!evs.hard, assumed: [], quiet: "" };
  let out = evs.map(e => ({ ...e }));
  const mk = (d, kind, x = {}) => ({ doctor_id: d.id, name: shortName(d.name), kind, ...x });
  const dropFor = ids => { out = out.filter(e => { const d = who(e); return !(d && ids.includes(d.id)); }); };
  const sure = () => { if (!keep.hard) { keep.unclear = false; keep.question = ""; } };
  const loose = keep.unclear || !out.length;                // الذكاء مو متأكد أو ما طلّع شي → نكمّل من القواعد
  try {
    // ١) «انتهى/خلص دوامه» بدون وقت = تذكير (بعد وقته المسجّل: ولا شي — قبله: خلص الحين)
    if (shiftEnded(n, text) && !/\d/.test(latin(text))) {
      const ds = [...new Map([...out.map(who), fuzzyPick(text), quoted ? fuzzyPick(quoted) : null].filter(Boolean).map(d => [d.id, d])).values()];
      if (ds.length) {
        dropFor(ds.map(d => d.id)); out = out.filter(e => who(e));
        for (const d of ds) {
          const sh = shiftNow(d, t);
          if (!sh || t.m >= sh.e - 20) { keep.quiet ||= `تذكير: د. ${shortName(d.name)} خلص دوامه اليوم — ما فيه شي يتغيّر`; continue; }
          out.push(mk(d, "starts_at", { at_min: sh.s ?? t.m, until_min: t.m, __exact: true, at_time: "", until_time: "" }));
          keep.assumed.push(`د. ${shortName(d.name)} خلص دوامه الحين (${hm(t.m)}) قبل وقته ${hm(sh.e % 1440)}`);
        }
        sure();
      }
    }
    // ٢) سطر سطر: «لحد يدخل لفلان نص ساعة» = مو متاح نص ساعة · «فيه فلان وفلان» = موجودين
    for (const line of String(text).split(/\n+/)) {
      const ln = norm(line); if (!ln) continue;
      const dur = durMin(ln);
      if (dur && NOBODY_IN.test(ln)) {
        const d = fuzzyPick(line.replace(/(نص|نصف|ربع)\s+ساع[ةه]/g, " ")); if (!d) continue;
        dropFor([d.id]); out.push(mk(d, "late", { delay_minutes: dur }));
        keep.assumed.push(`د. ${shortName(d.name)} مو متاح ${dur} دقيقة (لين ${hm((t.m + dur) % 1440)})`); sure(); continue;
      }
      const fi = /(^|\s)فيه\s+(.+)$/.exec(ln);
      if (fi && !/(^|\s)(ما|مو|مش|ماف|مافي)\s*فيه|مافيه/.test(ln) && loose) {
        const got = fi[2].split(" ").map(w => w.replace(/^و(?=.{3,})/, "")).filter(w => w.length >= 3 && !STOP.has(w)).map(w => matchDoctor(w)).filter(Boolean);
        for (const d of got) if (!out.some(e => who(e)?.id === d.id)) out.push(mk(d, "present"));
        if (got.length) sure();
      }
    }
    // ٣) حالة لقسم كامل بدون اسم طبيب («طب أسرة فاضي») → أطباء القسم اللي دوامهم الحين
    if (!out.some(who)) {
      const dep = deptIn(text), k = dep && !fuzzyPick(text.replace(new RegExp(dep.name, "g"), " ")) ? (DEPT_ST.find(([re]) => re.test(n)) || [])[1] : "";
      if (dep && k) {
        const on = docs().filter(d => d.dep === dep.name && onNow(d, t) && !onVacation(d, t.iso) && today?.st?.[d.id]?.kind !== "absent");
        out = on.map(d => mk(d, k));
        if (on.length) keep.assumed.push(`«${dep.name}» = ${on.map(d => "د. " + shortName(d.name)).join(" و ")} (اللي دوامهم الحين)`);
        else keep.quiet = `ما فيه طبيب من «${dep.name}» دوامه الحين`;
        keep.unknown = false; sure();
      }
    }
    // ٤) «غير متواجد الأسبوع القادم» = إجازة من السبت الجاي إلى الجمعة (ولو عنده إجازة تنتهي قبلها على طول: تمديد لها)
    if (NEXT_WEEK.test(n) && !/\d{1,2}\s*[\/\-]\s*\d{1,2}/.test(latin(text))) {
      const sat = nextWd(t.iso, 6, true), fri = isoAdd(sat, 6);
      for (const e of out) {
        if (!["absent_today", "vacation"].includes(e.kind)) continue; const d = who(e); if (!d) continue;
        const prev = (board?.vacations || []).find(v => v.doctorId === d.id && v.end && v.end >= isoAdd(sat, -2) && v.end < fri && v.start <= sat);
        Object.assign(e, { kind: "vacation", start_date: prev ? prev.start : sat, end_date: fri, date: "", at_time: "", until_time: "" });
        keep.assumed.push(`«الأسبوع القادم» = ${prev ? "تمديد إجازة د. " + shortName(d.name) + " لين" : "من السبت " + sat.slice(8) + "/" + sat.slice(5, 7) + " لين"} الجمعة ${fri.slice(8)}/${fri.slice(5, 7)}`);
        sure();
      }
      const seen = new Set(); out = out.filter(e => { if (e.kind !== "vacation") return true; const k = who(e)?.id + "|" + e.start_date + "|" + e.end_date; if (seen.has(k)) return false; seen.add(k); return true; });
    }
    // ٥) إجازة بدون بداية = من اليوم
    for (const e of out) if (e.kind === "vacation" && !/^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") && who(e)) { e.start_date = t.iso; keep.assumed.push(`إجازة د. ${e.name} تبدأ من اليوم`); }
    // ٥-ب) (3.5.2) «د.فلان وقف عنده ١٠ انتظار» = وقف استقبال (الانتظار هو السبب) — الذكاء كان يكتبها «عنده انتظار»
    {
      const lines = String(text).split(/\n+/).map(norm).filter(Boolean);
      for (const e of out) {
        if (e.kind !== "busy") continue; const d = who(e); if (!d) continue;
        const first = norm(shortName(d.name)).split(" ")[0], ln = out.length === 1 ? n : (lines.find(l => l.includes(first)) || "");
        if (STOP_W.test(ln) && !NO_STOP.test(ln)) { e.kind = "stop"; keep.assumed.push(`د. ${shortName(d.name)}: «وقف» = وقف استقبال (السبب: عنده انتظار)`); }
      }
    }
    // ٥-ج) (3.5.2) صفة بالجمع بعد أكثر من اسم («وجدان وعلياء موجودين وفاضيين») تنطبق على الكل
    if (PLURAL_FREE.test(n) && out.length >= 2 && out.every(e => who(e) && ["free", "present"].includes(e.kind)) && out.some(e => e.kind === "present")) {
      for (const e of out) e.kind = "free";
      keep.assumed.push("«فاضيين» = " + out.map(e => "د. " + shortName(who(e).name)).join(" و ") + " كلهم فاضيين");
    }
    // ٦) الذكاء «مو متأكد» بس كل الأحداث لأطباء معروفين وكاملة → نطبّق بدون سؤال (ونكتب لأنس وش افترضنا). اسم ينطبق على أكثر من طبيب → استطلاع «مين تقصد»
    if (keep.unclear && !keep.hard && out.length) {
      for (const e of out) if (e.doctor_id && e.name && !matchDoctor(e.name, e.dept) && nameCandidates(e.name, docs(), norm).length >= 2) e.doctor_id = "";
      const complete = e => e.kind === "starts_at" ? !!(e.at_time || e.until_time || e.at_min != null || e.until_min != null) : e.kind === "leaves_at" ? !!(e.at_time || e.until_time) : true;
      if (out.every(e => (who(e) || nameCandidates(e.name, docs(), norm).length >= 2) && complete(e))) { if (keep.question) keep.assumed.push("ما سألتك: " + keep.question.slice(0, 110)); keep.unclear = false; keep.question = ""; }
    }
  } catch (err) { log.warn({ err: String(err?.message || err) }, "الافتراضات"); }
  return Object.assign(out, keep);
}
// رسالة كلها كلمات حالة بدون أي اسم («يستقبل انتظار ومواعيد»، «مواعيد فقط»، «وقف») — أي كلمة غريبة (ممكن اسم) تلغيها
const ST_VOCAB = new Set(["وقف", "وقفت", "استقبال", "الاستقبال", "يستقبل", "تستقبل", "مواعيد", "المواعيد", "فقط", "بس", "انتظار", "الانتظار", "فاضي", "فاضيه", "خلاص", "رجع", "رجعت", "كمل", "كملت", "الحين", "الان", "حالات", "الحالات", "دخلوا", "له", "لها", "لين", "الين", "الى", "الي", "الساعه", "من", "موجود", "موجوده", "متواجد", "متواجده", "زحمه", "عنده", "عندها"]);
function onlyStatus(text) {
  const w = norm(text).split(" ").filter(Boolean).map(x => x.replace(/^و(?=.{3,})/, ""));
  return w.length >= 1 && w.length <= 7 && w.every(x => ST_VOCAB.has(x) || /^\d{1,2}(:\d{2})?$/.test(x) || /^(ص|م)$/.test(x)) && w.some(x => STATUS_W.test(x));
}
// اسم مكتوب بعد «د/دكتور» وما له طبيب في الجدول («دكتورة امينة فاضيه» وهي مو في الجدول)
function strangerIn(text, evs) {
  for (const e of evs || []) if (e.name && !((e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept)) && !deptIn(e.name)) return String(e.name).slice(0, 40);
  const m = /(?:^|\s)(?:د|دكتور|دكتوره|الدكتور|الدكتوره)\s+(\S{3,})(?:\s+(\S{3,}))?/.exec(norm(text));
  if (m && !fuzzyPick(m[1] + " " + (m[2] || "")) && !/^(all|فاضي|فاضيه|وقف|موجود|غير)$/.test(m[1])) return m[1];
  return "";
}
/* ---------- (3/12) تصحيحات ثابتة على قراءة الذكاء — من تحليل ١٧٩ رسالة من قروب الإنفورميشن ---------- */
// سطور الطبيب في رسالة فيها كذا طبيب (+ السطور اللي قبل أول طبيب، مثل «من يوم السبت»)
function docLines(text, d) {
  const L = String(text || "").split(/\n/), blocks = [], head = []; let cur = null;
  for (const ln of L) { const p = ln.trim() ? fuzzyPick(ln) : null; if (p) { cur = { id: p.id, lines: [ln] }; blocks.push(cur); } else if (cur) cur.lines.push(ln); else head.push(ln); }
  if (new Set(blocks.map(b => b.id)).size < 2) return text;
  const mine = blocks.filter(b => b.id === d.id); if (!mine.length) return text;
  return [...head, ...mine.flatMap(b => b.lines)].join("\n");
}
/** (3.9.3) كلام الطبيب نفسه حتى لو معه طبيب ثاني في نفس السطر («د. هند آخر يوم لها الخميس، د. ياسر فاضي»). ما قدرنا نفصل → null (القاعدة ما تشتغل) */
function docSeg(text, d) {
  const seg = docLines(text, d), parts = String(seg || "").split(/\n+|[،,؛]+|\.(?=\s|$)|\s+(?=و\s*(?:د\s*\.|د\s|دكتور|دكتوره|دكتورة|الدكتور))/).map(x => x.trim()).filter(Boolean);
  const blocks = [], head = []; let cur = null;
  for (const p of parts) { const k = fuzzyPick(p); if (k) { cur = { id: k.id, parts: [p] }; blocks.push(cur); } else if (cur) cur.parts.push(p); else head.push(p); }
  let own = seg;
  if (new Set(blocks.map(b => b.id)).size >= 2) { const mine = blocks.filter(b => b.id === d.id); if (!mine.length) return null; own = [...head, ...mine.flatMap(b => b.parts)].join("\n"); }
  if (/(^|\s)(لهم|لهن|لهما)(\s|$)/.test(norm(own)) && namedIn(String(text || ""), docs()).length > 1) return null;   // «آخر يوم لهم» = جملة مشتركة لأكثر من طبيب
  return namedIn(own, docs()).some(x => x.id !== d.id) ? null : own;                // باقي معه اسم طبيب ثاني («… وياسر إجازة بكره» بدون فاصلة) → ما انفصلوا
}
const DATE_LIKE = /\d{1,2}\s*[\/\-]\s*\d{1,2}|^\d{4}-\d{2}-\d{2}$/;
const DAY_KINDS = new Set(["absent_today", "late", "appointments_only", "present", "starts_at", "leaves_at"]);
const FIRST_P = /(^|\s)(انا|هداوم|حداوم|بداوم|راح اداوم|هاجي|حاجي|باجي|بجي|هكون|حكون|بكون|هبدا|هستقبل|حستقبل|عندي|ساداوم|سأداوم|اعتذر)(\s|$)/;
function fixEvents(evs, text, quoted, by) {
  if (!Array.isArray(evs)) return evs;
  const t = nowR(), n = norm(text), who = e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
  const keep = { unclear: evs.unclear, question: evs.question, unknown: evs.unknown };
  let out = evs.map(e => ({ ...e }));
  // ملاحظات رفع السكليف/الإجازات المرضية على طبيب ثاني = مو تغيير في الجدول
  if (/سكا?ليف|سكليف|الاجازات المرضيه|التقارير الطبيه|ارفعوها|ارفعوهم|ترفع علي|ترفع على/.test(n) && !/(غير متواجد|يعتذر|وقف|موجود|دوام)/.test(n)) out = out.filter(e => !["moved", "leaves_branch", "new_doctor", "info_change"].includes(e.kind));
  // رسالة الطبيب نفسه بصيغة المتكلم («هداوم اليوم الساعه ٥») → الطبيب = كاتب الرسالة
  const me = FIRST_P.test(n) && by ? fuzzyPick(by) : null;
  if (me) { for (const e of out) if (!who(e)) { e.doctor_id = me.id; e.name = shortName(me.name); } }
  for (const e of out) {
    const d = who(e);
    // أوقات في الخانة الغلط
    for (const k of ["at_time", "until_time", "from_time", "to_time"]) if (e[k] && DATE_LIKE.test(String(e[k]))) { if (e.kind === "vacation" && !e.end_date && k === "until_time") e.end_date = /^\d{4}-\d{2}-\d{2}$/.test(e[k]) ? e[k] : ""; e[k] = ""; }
    if (e.kind === "starts_at") { if (!e.at_time && e.from_time) e.at_time = e.from_time; if (!e.until_time && e.to_time) e.until_time = e.to_time;
      const nt = (latin(text).match(/\d{1,2}(?::\d{2})?/g) || []).filter(x => !/^\d{1,2}$/.test(x) || +x <= 24).length;   // «دوامه اليوم الساعة ٥» = بداية، مو نهاية
      if (!e.at_time && e.until_time && nt === 1 && !/(لين|الين|الى|الي|حتى|لغايه|لحد)\s*(الساعه\s*)?\d/.test(n)) { e.at_time = e.until_time; e.until_time = ""; } }
    if (e.kind === "present" && !e.until_time && e.to_time) e.until_time = e.to_time;
    if (e.kind === "leaves_at" && !e.at_time) e.at_time = e.until_time || e.to_time || "";
    if (e.kind === "late" && !e.at_time && e.from_time) e.at_time = e.from_time;
    // «وقف انتظار» = يكمّل المواعيد بس
    if (e.kind === "stop" && /وقف(وا)?\s+(ال)?انتظار|وقف (له|لها)?\s*(ال)?انتظار|بس مواعيد|مواعيد بس/.test(n)) e.kind = "appointments_only";
    // «اليوم آخر دوام له وبعدها إجازة» = إجازة، مو ترك الفرع
    const seg = d ? docLines(text, d) : text, ns = norm(seg);
    if (e.kind === "leaves_branch" && /اجاز/.test(ns) && !/(استقال|ترك العمل|ترك الشغل|نهائي|انتقل|بينتقل|سينتقل|ينتقل)/.test(ns)) { e.kind = "vacation"; e.start_date = ""; e.end_date = ""; }
    // تواريخ الإجازة من نص سطر الطبيب نفسه (الذكاء أحياناً يحط النهاية مكان الساعة أو يخليها فاضية)
    if (e.kind === "vacation") {
      // (3.9.5) «إجازة بكرة ⏎ ومن السبت دوامها لين 15/1: …» → «لين 15/1» نهاية الجدول مو نهاية الإجازة: تواريخ الإجازة من اللي قبل جزء الجدول بس
      const wp = planOf(seg, t.iso, t.wd, 12, { any: true }), r = vacRange(wp?.week && wp.lead ? wp.lead : seg);
      if (r) { if (r.sx || !/^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "")) e.start_date = r.start_date; if (r.ex) e.end_date = r.dur != null && /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? isoAdd(e.start_date, r.dur) : r.end_date; }   // (3.0.1) «لمدة أسبوع» من بداية الإجازة نفسها
      if (e.end_date && e.start_date && e.end_date < e.start_date) e.end_date = "";
      if (isOpenEnded(seg) && (!e.end_date || e.end_date === e.start_date)) e.end_date = "";   // (3.0.0) «لحين إشعار آخر» = مفتوحة، مو يوم واحد
      else if (e.end_date) { const own = docSeg(text, d); if (own && isOpenEnded(own) && !endWritten(own, e.start_date, t.iso)) e.end_date = ""; }   // (3.9.3) «مفتوحة» في كلام الطبيب نفسه وما فيه نهاية مكتوبة → نهاية الذكاء تنشال
    }
    // (3.0.0) «في الصفا/السليمانية» بدون كلام صريح عن ترك العمل = يوم في فرع ثاني — ما نشيله ولا نسأل عن الشيل
    //  (3.0.1) «آخر يوم لها، ستباشر في الصفا» = تروح من عندنا (يسأل أنس). وبس لو فيه يوم محدد («اليوم/بكرة/يوم الاثنين/كل ثلاثاء/١٢/١٢») — «سيعود لفرع الحرمين» بدون يوم = انتقال → يسأل أنس قبل الشيل (مو يتجاهلها)
    if ((e.kind === "leaves_branch" || e.kind === "moved") && !isPermanentLeave(seg) && !(/(^|\s)اخر (دوام|يوم)(\s|$)/.test(norm(seg)) && !/اجاز/.test(norm(seg))) && branchIn(seg) && (ONE_DAY.test(norm(seg)) || /\d{1,2}\s*\/\s*\d{1,2}/.test(latin(seg)))) { e.kind = "none"; e.__branch = branchIn(seg); }
    // (3.0.0) دوام الفجر (1ص–7ص) للطب العام بس: غيرهم «5» = 5 العصر
    if (d && !isGP(d.dep)) for (const k of ["at_time", "until_time", "from_time", "to_time"]) {
      const mm = /^(\d{1,2}):(\d{2})$/.exec(String(e[k] || "")); if (!mm) continue;
      const h = +mm[1]; if (h >= 1 && h < 7) e[k] = `${String(h + 12).padStart(2, "0")}:${mm[2]}`;
    }
  }
  // أيام بالاسم بدون تاريخ («غير متواجدة يوم الخميس»، «اليوم وبكرة») → تاريخ كل يوم
  if (!/\d{1,2}\s*[\/\-]\s*\d{1,2}/.test(text) && !PERMANENT.test(n) && !EVERY.test(n)) {
    const offsOf = d => {
      const ns = norm(d ? docLines(text, d) : text), w = ns.split(" "), offs = new Set();
      for (let i = 0; i < w.length; i++) {
        const x = w[i].replace(/^و/, "").replace(/^ال/, ""), f = DAYW.find(([k]) => k === x); if (!f) continue;
        const near = w.slice(Math.max(0, i - 3), i).join(" ") + " | " + w.slice(i + 1, i + 3).join(" ");
        if (/(كل|المباشره|يباشر|تباشر|يرجع|ترجع|يرجعون|العوده|بعد|القادم بعد)/.test(near)) continue;
        offs.add((f[1] - t.wd + 7) % 7);
      }
      const both = /اليوم و(بكره|بكرا|غدا|باكر)/.test(ns);
      if (both) { offs.add(0); offs.add(1); }
      if (offs.size) { if (/(^|\s)اليوم(\s|$)/.test(ns)) offs.add(0); if (/(^|\s)(بكره|بكرا|غدا|باكر)(\s|$)/.test(ns)) offs.add(1); }
      return offs;
    };
    const offIso = e => e.date && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? Math.round((Date.parse(e.date) - Date.parse(t.iso)) / 864e5) : 0;
    const groups = new Map();
    for (const e of out) { if (!DAY_KINDS.has(e.kind) || e.at_min != null) continue; const d = who(e); const k = (d?.id || e.name) + "|" + e.kind; if (!groups.has(k)) groups.set(k, { d, evs: [] }); groups.get(k).evs.push(e); }
    const drop = new Set(), add = [];
    for (const { d, evs: g } of groups.values()) {
      const offs = offsOf(d); if (!offs.size) continue;
      if (g.every(e => offs.has(offIso(e))) && g.length >= offs.size) continue;          // الذكاء حطها صح
      if (g.length !== 1) continue;                                                     // أكثر من حدث بتواريخ مختلفة — نخليها
      drop.add(g[0]); for (const k of [...offs].sort((a, b) => a - b)) add.push({ ...g[0], date: k === 0 ? "" : isoAdd(t.iso, k) });
    }
    if (drop.size) out = [...out.filter(e => !drop.has(e)), ...add];
  }
  // (3.9.3) «آخر يوم له يوم كذا» (29/12): اليوم المذكور دوام عادي، واللي بعده يبدأ من اليوم التالي. القاعدة تعدّل اللي فهمه الذكاء بس — ما تضيف من عندها لو الذكاء ما فهم إنه بيغيب
  { const seen = new Set();
    for (const e0 of out.slice()) {
      const d = who(e0); if (!d || seen.has(d.id)) continue; seen.add(d.id);
      const seg = docSeg(text, d); if (!seg) continue;                             // معه طبيب ثاني في نفس الجملة وما انفصلوا → ما نلمس
      const LD = lastDayIn(seg, t.iso); if (!LD || LD.day < t.iso) continue;
      const plan = lastDayPlan((board?.vacations || []).filter(v => v.doctorId === d.id), t.iso, LD.day, LD.after);
      if (plan.mode === "ask" || plan.mode === "later") continue;                   // إجازة شغّالة تغطي اليوم، أو إجازة مسجّلة بعدها: نخليها للفهم العادي
      const mine = out.filter(e => who(e)?.id === d.id), tv = plan.v || null;
      const early = e => e.kind === "vacation" && e.end_date && e.end_date < LD.day && (!e.start_date || e.start_date < LD.day);   // إجازة ثانية تخلص قبل آخر يوم → ما تنلمس
      if (!mine.some(e => (e.kind === "vacation" && !early(e)) || ["leaves_branch", "moved"].includes(e.kind) || (e.kind === "absent_today" && [LD.day, LD.after].includes(e.date || t.iso)))) continue;
      const aft = afterLastDay(seg), quit = saidQuit(seg); let has = false;
      for (const e of mine) {
        if ((e.kind === "absent_today" || e.__branch) && [LD.day, LD.after].includes(e.date || t.iso)) { e.__drop = true; continue; }
        if (e.kind === "leaves_branch" || e.kind === "moved") { if (quit) { e.start_date = LD.after; e.__last = LD.day; has = true; continue; } e.kind = "vacation"; e.end_date = ""; }
        if (e.kind !== "vacation" || early(e)) continue;
        if (has) { e.__drop = true; continue; } has = true;
        const aiEnd = e.end_date || "";
        e.start_date = LD.after; e.__last = LD.day;
        e.end_date = aiEnd >= LD.after && endWritten(seg, LD.after, t.iso) ? aiEnd : tv?.end && tv.end >= LD.after ? tv.end : "";
        e.vtype = aft.explicit || !tv ? aft.label : tv.type || aft.label;
        if (tv) { e.__vid = tv.id || ""; e.__vstart = tv.start; } else e.__new = true;
      }
      if (!has) out.push({ doctor_id: d.id, name: shortName(d.name), kind: "vacation", start_date: LD.after, end_date: tv?.end && tv.end >= LD.after ? tv.end : "", vtype: aft.explicit || !tv ? aft.label : tv.type || aft.label, __last: LD.day, ...(tv ? { __vid: tv.id || "", __vstart: tv.start } : { __new: true }) });
    }
    out = out.filter(e => !e.__drop); }
  // «سارة الين ٨» (اسم + لين + ساعة، رسالة قصيرة) — الذكاء أحياناً يفوّتها
  if (!out.length || evs.unclear) {
    const m = /^(?:د\s+|دكتور\s+|دكتوره\s+)?(.{2,30}?)\s+(?:الين|لين|الى|الي|حتى|لحد|لغايه)\s+(?:الساعه\s+)?(\d{1,2})(?::(\d{2}))?(?:\s*(ص|م|الصبح|صباحا|مساء|بالليل|الليل))?$/.exec(n);
    const d = m ? fuzzyPick(m[1]) : null;
    if (d) {
      const h = +m[2], mi = +(m[3] || 0), am = /^(ص|الصبح|صباحا)$/.test(m[4] || ""), pm = (h % 12 + 12) * 60 + mi, a = (h % 12) * 60 + mi;
      const u = h >= 13 ? h * 60 + mi : am ? a : m[4] ? pm : (pm > t.m ? pm : a > t.m ? a : pm);
      out = [{ doctor_id: d.id, name: shortName(d.name), kind: "present", until_time: `${String(Math.floor(u / 60) % 24).padStart(2, "0")}:${String(u % 60).padStart(2, "0")}` }];
      keep.unclear = false; keep.question = "";
    }
  }
  return Object.assign(out, keep);
}
/* (3.9.5) مقاطع الرسالة لكل طبيب بالاسم (مو باللقب بس): سطر فيه اسم طبيب أو لقب يبدأ مقطع، والأسطر اللي بعده له لين الاسم اللي بعده أو سطر فاضي.
   d = صاحب المقطع لو واحد وواضح، وإلا null (اسمين في السطر / لقب بدون اسم معروف) */
/* (3.9.5) بداية الجدول لو ما انكتبت في مقطع الطبيب: من رأس الرسالة بس — اللي قبل أول لقب/اسم في السطر («ابتداء من السبت القادم دكتورة فلانة …»)، أو سطر بدون طبيب ومو سطر جدول.
   «د. فلان إجازة بكرة» في سطر طبيب ثاني مو بداية الجدول (كانت تنحسب) */
function headStart(text, t) {
  const out = [];
  for (const ln of String(text || "").split(/\n/)) {
    if (!ln.trim() || isWeekRow(ln) && !namedIn(ln, docs()).length && !hasTitle(ln)) continue;
    const n = norm(ln); let i = n.search(/(^|\s)(?:[وف]?(?:ال)?دكتور[هة]?|و?د)(?=[\s\/])/);
    for (const d of namedIn(ln, docs())) for (const w of norm(shortName(d.name)).split(/\s+/).filter(x => x.length >= 3)) { const k = n.search(new RegExp("(^|\\s)[وف]?" + w + "(\\s|$)")); if (k >= 0 && (i < 0 || k < i)) i = k; }
    if (i < 0 && namedIn(ln, docs()).length) continue;                             // فيه طبيب وما عرفنا وين اسمه → ما ناخذ السطر
    out.push(i < 0 ? n : n.slice(0, i));
  }
  return startOf(out.join("\n"), t.iso, t.wd) || "";
}
/* صاحب الجدول في مقطع: اسم واحد → هو · اسمين → اللي الذكاء رجّع له تغيير دوام لو واحد بس، أو «فلانة لين يرجع فلان دوامها: …» → الأولى · غير كذا null (ينسأل «حق مين؟») */
function segOwner(sg, ids = []) {
  if (sg.d) return sg.d;
  const own = ids.filter(id => sg.names.some(x => x.id === id)); if (own.length === 1) return docs().find(x => x.id === own[0]) || null;
  if (sg.names.length === 2) {
    const m = /(?:^|\s)(?:لين|الين|الى|الي|حتى|حتي|لغايه|لحد)\s+(?:ما\s+|ان\s+)?(?:يرجع|ترجع|رجوع|عوده)\s+(.*)$/.exec(norm(sg.text.split("\n")[0]));
    const back = m ? namedIn(m[1], docs())[0] : null, o = back ? sg.names.find(x => x.id !== back.id) : null;
    if (back && o && sg.names.some(x => x.id === back.id)) return o;
  }
  return null;
}
function nameSegments(text) {
  const out = []; let cur = null;
  for (const ln of String(text || "").split(/\n/)) {
    if (!ln.trim()) { cur = null; continue; }
    const N = namedIn(ln, docs());
    if (N.length || hasTitle(ln)) { cur = { d: N.length === 1 ? N[0] : N.length ? null : fuzzyPick(ln), names: N, lines: [ln] }; out.push(cur); }
    else if (cur) cur.lines.push(ln);
  }
  return out.map(x => ({ d: x.d, names: x.names, text: x.lines.join("\n") }));
}
function weekFix(evs, text, quoted) {
  const t = nowR(), H = Math.floor(t.m / 60), P0 = planOf(text, t.iso, t.wd, H);   // (2.21.1) + دوام مؤقت لفترة (من… لين…)
  const many = namedIn(text, docs()).length >= 2;
  if (P0 && !many) return weekFix1(evs, text, quoted, P0, null);                  // طبيب واحد في الرسالة — مثل قبل
  const who = e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
  const top = text.replace(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*\d{2,4})?/g, "$1/$2");
  let out = evs, hit = false; const owners = [];
  const segs = P0 ? [] : docSegments(text);
  const wkIds = [...new Set((evs || []).filter(e => WEEK_K.has(e.kind)).map(who).filter(Boolean).map(d => d.id))];
  const evIds = [...new Set((evs || []).filter(e => WEEK_K.has(e.kind) || ["starts_at", "hours"].includes(e.kind)).map(who).filter(Boolean).map(d => d.id))];
  let refused = false;                                                             // اسم قبل الجدول بس كلامه مو عن دوامه → ما نربط، وما نرجع لأول اسم في الرسالة (apply يسأل «حق مين؟»)
  const tie = (sg, d, P) => { if (P.week && !ownsTable(text, sg, d, evIds)) { refused = true; return; } out = weekFix1(out, sg, null, P, d); hit = true; owners.push({ d, P }); };
  // (3.9.5) الجدول لآخر طبيب انذكر قبله (أسماء بدون «د.»، أو أكثر من طبيب في مقطع واحد).
  //   السطر فيه اسمين → اللي الذكاء رجّع له تغيير دوام لو واحد منهم بس؛ غير كذا ما نربطه (apply يسأل أنس «الجدول حق مين؟»)
  const byNames = src => { for (const sg of nameSegments(src)) {
    if (!tableIn(sg.text, t.iso, t.wd)) continue;
    const d = segOwner(sg, wkIds); if (!d) { refused = true; continue; }       // اسمين في مقطع الجدول وما انعرف صاحبه → ما نرجع لأول اسم في الرسالة («حق مين؟»)
    const P = planOf(sg.text, t.iso, t.wd, H, { any: true }); if (!P?.week) continue;
    if (!P.week.start) P.week.start = headStart(top, t);
    tie(sg.text, d, P);
  } };
  // مقطع لقب لطبيب واحد → مثل قبل. مقطع لقب جوّاه طبيب ثاني بدون لقب («د هند … ⏎ ريم الشمري … ⏎ ود ياسر …») → ينقسم بالأسماء (كان جدول الثانية ينحفظ على الأولى).
  //   كل مقطع لحاله: مقطع فيه اسمين («د. فلان إجازة وبديله فلان») ما يعطّل جدول + مؤقت طبيبة في مقطع ثاني
  if (segs.length >= 2) for (const sg of segs) {
    if (namedIn(sg, docs()).length > 1) { byNames(sg); continue; }
    const P = planOf(sg, t.iso, t.wd, H); if (!P) continue;
    const d = fuzzyPick(sg); if (!d) continue;
    if (P.week && !P.week.start) P.week.start = headStart(top, t);   // «بداية من الأسبوع القادم / السبت 28/11» فوق الرسالة
    tie(sg, d, P);
  }
  if (!hit) byNames(text);
  if (!hit && P0 && !(refused && P0.week)) return weekFix1(evs, text, quoted, P0, null);   // ما انربط شي بالمقاطع → مثل قبل 3.9.5 («فلانة هالأسبوع من بكرة لين الخميس ١-٨ وفلانة مثل ما هي»)
  // تغيير دوام لطبيب ثاني وقته من سطور جدول غيره ومو مكتوب في كلامه هو (الذكاء قرا أول سطر من الجدول له) → ينشال
  if (hit) { const kept = out.filter(e => { if (e.__week || e.__tmp || !["schedule_change", "starts_at", "hours"].includes(e.kind)) return true; const d = who(e), f = toMin(e.from_time || e.at_time), u = toMin(e.to_time || e.until_time); return !d || f == null || u == null || !tableStray(text, d.id, [{ s: f, e: u }], owners); }); if (kept.length !== out.length) out = Object.assign(kept, { unclear: out.unclear, question: out.question, assumed: out.assumed, quiet: out.quiet, hard: out.hard }); }
  return segs.length >= 2 || hit ? out.filter(e => e.kind !== "none") : evs;     // (3.0.0) اللي القواعد لغته (مثل يوم في فرع ثاني) ما يتطبق
}
// كلام الطبيب الثاني يرجع لدوام صاحب الجدول: «نفس الدوام» / «مثلها» / «يغطي عنها» / «بدلها». («وبديله د. فلان» / «انتقل مكان عيادته» مو منها — كلام عن نفسه)
const REFW = /(^|\s)[وفب]?(نفس|مثل|مثله|مثلها|مثلهم|زي|زيه|زيها|يغطي|تغطي|يغطيها|تغطيها|يغطيه|تغطيه|بدلها|بدله|بدالها|بداله|مكانها|مكانه|عنه|عنها)(\s|$)/;
// «ود. فلان بديلها» (سطره اسمه لحاله وبدون إجازة) = بديل صاحبة الجدول. «د. فلان إجازة وبديله د. فلان» = بديله هو
const BADIL = /(^|\s)[وف]?(بديل|بديله|بديلها|بدل|بدال)(\s|$)/;
// قبل اسمه مباشرة → مذكور في الكلام، مو صاحب الجدول («بالتنسيق مع د. فلانة» / «بطلب من د. فلان»)
const MENTW = /^(مع|بدل|بدال|عن|مكان|بديل|بديله|بديلها|حسب|بامر|بتوجيه|بتوجيهات|بموافقه|بعلم|باشراف|بطلب|عند|يغطي|تغطي|يغطيها|تغطيها)$/;
const MENT2 = /^(بطلب|بتوجيه|بتوجيهات|بامر|بموافقه|باذن|بتكليف|بتنسيق)$/;   // «بطلب من د. فلان» ذكر · «تعديل من د. فلانة على دوامها» / «المطلوب من الدكتورة فلانة» صاحبته
// سطره عن حالة ثانية (إجازة / غياب / تأخير…) وما فيه كلام عن دوام ولا «وبعدها / ومن السبت»
const OTHERW = /(^|\s)[وفب]?(ال)?(اجازه|اجازته|اجازتها|مجاز|مجازه|غايب|غايبه|غياب|معتذر|معتذره|اعتذر|اعتذرت|يعتذر|تعتذر|مريض|مريضه|مرضيه|متاخر|متاخره|مستاذن|مستاذنه|استاذن|استاذنت|مسافر|مسافره|انتداب)(\s|$)/;
const NEWCL = /(^|\s)[وف]?(بعدها|بعدين|ثم|بعد\s+(ال)?اجاز\S*|بعد\s+ال(عيد|رجوع|عوده)|بعد\s+(رجوع|رجعت|عود)\S*|خلصت|خلص|انتهت|انتهي|رجعتها|رجعته|رجوعها|رجوعه|عودتها|عودته|راجع|راجعه)(\s|$)|(^|\s)[وف](من|ابتداء|ابتدا|اعتبارا|بدايه)\s/;
const SCHEDW = /(^|\s)[وفبل]?(ال)?(دوام\S*|جدول\S*|شفت\S*|يداوم|تداوم|يعود|تعود|يرجع|ترجع|رجعت|رجع|يباشر|تباشر|باشرت|باشر|ساعات\S*)(\s|$)/;
/* صاحب الجدول بالمكان (آخر طبيب انذكر قبله) نثق فيه — إلا:
   · قبل اسمه مباشرة كلمة ذكر («دوام د. فلانة الجديد ⏎ بالتنسيق مع د. فلانة: ⏎ السبت…») → مو صاحبه
   · سطره عن حالة ثانية وما فيه كلام عن دوام («د. فلان إجازة بكرة ⏎ السبت والأحد ٤-١١ ⏎ …») → مو أكيد
   الاثنين ما ينربطون (ينسأل «حق مين؟»). الذكاء رجّع له حدث دوام → نثق.
   («د. فلانة من السبت القادم» / «د. فلانة نساء وولادة» / «تعديل د. فلانة» / «د. فلانة الثابت» + جدول = صاحبته، مثل الحي) */
function ownsTable(text, sg, d, evIds) {
  if (evIds.includes(d.id)) return true;
  const first = String(sg || "").split("\n").find(l => l.trim()) || "", full = String(text || "").split("\n").find(l => l.includes(first.trim())) || first;
  const toks = norm(full).replace(/[:؛;،,.!؟?()«»"\-–\/]/g, " ").split(/\s+/).filter(Boolean), nm = norm(shortName(d.name)).split(/\s+/).filter(x => x.length >= 2);
  let k = toks.findIndex(w => nm.includes(w) || nm.includes(w.replace(/^[وفلب]/, "")));
  while (k > 0 && /^[وفبل]{0,2}(ال)?(دكتور|دكتوره|د)$/.test(toks[k - 1])) k--;
  if (k > 0 && (MENTW.test(toks[k - 1]) || (toks[k - 1] === "من" && k > 1 && MENT2.test(toks[k - 2])))) return false;
  // سطور تكملة كلامه بس: تبدأ بـ«و/ف» أو فيها «دوامها/جدوله». عنوان عام تحته («الدوام الجديد:») مو كلامه — «د. فلان إجازة السبت ⏎ الدوام الجديد: ⏎ جدول» مو أكيد له
  const cont = String(sg).split("\n").slice(1).filter(l => l.trim() && !isWeekRow(l)).filter(l => { const n = norm(l).trim(); return /^[وف]/.test(n) || /(^|\s)[وفبل]?(دوام|جدول|شفت)(ه|ها|هم)(?![\u0621-\u064A])/.test(n); });
  const pre = norm([full, ...cont].join("\n"));
  if (SCHEDW.test(pre) || NEWCL.test(pre)) return true;
  return !OTHERW.test(pre);
}
/* تغيير دوام لطبيب ثاني وقته من جدول غيره ومو مكتوب في كلامه هو؟ owners = [{ d, P }] أصحاب الجداول. ما له مقطع لحاله (اسمه مع صاحب الجدول في نفس السطر) → ما نحكم */
function tableStray(text, id, shifts, owners) {
  const own = new Set((owners || []).map(o => o.d.id)); if (!own.size || own.has(id) || !shifts?.length) return false;
  const inTbl = x => owners.some(o => (o.P.week?.groups || []).some(g => g.shifts.some(y => y.s % 720 === x.s % 720 && y.e % 720 === x.e % 720)));
  if (!shifts.every(inTbl)) return false;
  const mine = nameSegments(text).filter(sg => sg.names.some(n => n.id === id) && !sg.names.some(n => own.has(n.id)));
  if (!mine.length) return false;
  if (mine.some(sg => { const n = norm(sg.text); return REFW.test(n) || (sg.names.length === 1 && BADIL.test(n) && !OTHERW.test(n)); })) return false;                        // «يغطي عنها السبت» / «نفس دوام السبت» / «نفس الدوام» → وقته من جدولها صح، ما ينشال
  return !mine.some(sg => shifts.every(x => timeInText(hhmm(x.s), sg.text) && timeInText(hhmm(x.e), sg.text)));
}
/* (3.9.5) للخاص: رسالة فيها أكثر من طبيب وجدول أسبوع → الجدول لصاحبه بالمكان (آخر طبيب انذكر قبله). ids = اللي الذكاء رجّع لهم تغيير دوام (يفك سطر فيه اسمين) */
function weekParts(text, ids = []) {
  const t = nowR(), H = Math.floor(t.m / 60), out = [], top = String(text || "").replace(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*\d{2,4})?/g, "$1/$2");
  for (const sg of nameSegments(text)) {
    if (!tableIn(sg.text, t.iso, t.wd)) continue;
    const d = segOwner(sg, ids); if (!d) continue;
    const P = planOf(sg.text, t.iso, t.wd, H, { any: true }); if (!P?.week) continue;
    if (!P.week.start) P.week.start = headStart(top, t);
    out.push({ d, P });
  }
  return out;
}
// جدول توزيع بالأيام («السبت: د. فلانة ٤-١١ ⏎ الأحد: د. فلان ٩-٦»): سطور الوقت نفسها فيها أطباء → كل سطر لصاحبه، مو جدول ينسأل عنه «حق مين؟»
const rosterLike = text => { let n = 0; for (const ln of String(text || "").split(/\n/)) if (isWeekRow(ln) && (hasTitle(ln) || namedIn(ln, docs()).length)) n++; return n >= 2; };
// مرشحين «الجدول حق مين؟»: الأسماء اللي في مقطع الجدول نفسه (مو كل اسم في الرسالة — «د. فلان إجازة» في سطر ثاني مو مرشح)
function tableCands(text) { const t = nowR(), m = new Map(); for (const sg of nameSegments(text)) if (tableIn(sg.text, t.iso, t.wd)) for (const d of sg.names) m.set(d.id, d); return m.size ? [...m.values()] : namedIn(text, docs()); }
const looseTable = text => { const t = nowR(), week = rosterLike(text) ? null : tableIn(text, t.iso, t.wd); return week ? { week, cands: tableCands(text).slice(0, 6) } : null; };
function weekFix1(evs, text, quoted, P, d0) {
  const who = e => (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
  const ids = [...new Set((evs || []).filter(e => WEEK_K.has(e.kind)).map(who).filter(Boolean).map(d => d.id))];
  const d = d0 || (ids.length === 1 ? docs().find(x => x.id === ids[0]) : ids.length ? null : (fuzzyPick(text) || (quoted ? fuzzyPick(quoted) : null)));
  if (!d) return evs;
  const DAYK = new Set([...WEEK_K, "starts_at", "leaves_at", "present", "hours"]);   // مقطع دوام أسبوع لطبيب → أي حالة يوم انفهمت له من نفس الأسطر تنشال
  const mine = e => who(e)?.id === d.id && ((d0 ? DAYK : WEEK_K).has(e.kind) || (e.kind === "vacation" && e.start_date && e.start_date === e.end_date));   // «الأحد: إجازة» = مو يوم دوام، مو إجازة
  const out = (evs || []).filter(e => !mine(e)), nm = shortName(d.name);
  if (P.tmp) out.push({ doctor_id: d.id, name: nm, kind: "schedule_change", __tmp: P.tmp });
  if (P.week) out.push({ doctor_id: d.id, name: nm, kind: "schedule_change", __week: weekSch(P.week.groups), start_date: P.week.start || (!P.tmp && (evs || []).filter(e => !d0 || who(e)?.id === d.id).map(e => e.start_date).find(x => /^\d{4}-\d{2}-\d{2}$/.test(x || ""))) || "" });   // (3.9.5) مقطع طبيب: البداية من أحداثه هو (مو من إجازة طبيب ثاني في نفس الرسالة)
  return Object.assign(out, { unclear: false, question: "" });
}

/* ---------- تغيير دوام → خيارات للمسؤول، يختار رقم، نطبّق الخيار الجاهز ونتأكد إنه انحفظ ---------- */
const TODAYW = /(^|\s)(اليوم|الليله)(\s|$)/;
const futureDay = (e, text, t) => (/^\d{4}-\d{2}-\d{2}$/.test(e.date || "") && e.date > t.iso ? e.date : null) || (() => { const d = textDay(text); return d && d > t.iso ? d : null; })();
function needsConfirm(e, text, t) {                                            // التغيير الدائم بس — «اليوم/بكرة فقط» حالة يومية تنطبق على طول
  if (e.kind === "schedule_change") { const n = norm(text); return EVERY.test(n) || PERMANENT.test(n) || !(dayOf(text) || TODAYW.test(n)); }   // «اليوم/بكرة/الخميس دوامه…» = يوم واحد → على طول
  if (["starts_at", "leaves_at", "present", "free"].includes(e.kind) && EVERY.test(norm(text))) return true;   // «كل خميس…»
  return false;
}
const daysIn = text => { const n = norm(text), out = []; for (const [k, i] of DAYW) if (new RegExp("(^|\\s)(يوم\\s+)?(ال|و|وال)?" + k + "(\\s|$)").test(n) && !out.includes(i)) out.push(i); return out; };
const nextOcc = (wd, t) => isoPlus(t.iso, ((wd - t.wd + 7) % 7) || 7);
const T = sh => (sh || []).map(x => hm(x.s) + " – " + hm(x.e)).join(" و ") || "—";
const dm = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const DATE_L = "لتاريخ معين — بكتب التاريخ", DATE_HINT = "اكتب لي لين متى: لين 15/1 / أسبوعين / لين يرجع د. فلان";
/** (3.9.5) وقت التغيير (اللي بتنبني منه الخيارات) هو واحد من أوقات جدول الأسبوع اللي في الرسالة؟ */
function fromTable(d, e, text, t, tbl) {
  const sh = buildOptions(d, e, text, t)?.__dur?.shifts?.[0]; if (!sh) return true;      // ما طلع وقت أصلاً → نسأل عن الجدول
  return tbl.groups.some(g => g.shifts.some(x => x.s % 720 === sh.s % 720 && x.e % 720 === sh.e % 720));
}
function buildOptions(d, e, text, t) {
  const sc = schedOf(text), ok = k => e[k] && timeInText(e[k], text) ? toMin(e[k]) : null;
  const named = everyDays(text).length ? everyDays(text) : (Array.isArray(e.days) && e.days.length ? e.days : daysIn(text)).filter(x => x !== 5);
  const fitT = m => m == null || /(^|\s|\d)(ص|صباحا|الصبح)(\s|$)/.test(norm(text)) ? m : fitMin(m, d, named[0] ?? t.wd) % 1440;   // «من 2 الى 7» = 2م–7م حسب دوامه
  let from = fitT(ok("from_time") ?? ok("at_time") ?? sc.from), to = fitT(ok("to_time") ?? ok("until_time") ?? sc.to);
  if (from == null || to == null) return null;
  if (to <= from && to < 720 && from < 720) to += 720;
  // (3.9.5) الرقمين ينقرون كزوج: «٨-٤» لطبيبة دوامها مقسوم طلعت «8م – 4م» (20 ساعة) لأن كل رقم انقرا لحاله. مدى مو معقول → نقراه كزوج، وما طلع شي → نسأل «اكتب الوقت»
  { const len = (((to - from) % 1440) + 1440) % 1440;
    if (len < 30 || len > 960) {
      const on = shiftsOn(d, named[0] ?? t.wd), pr = fitPair(on.length ? on : d.shifts || [], ok("from_time") ?? ok("at_time") ?? sc.from, ok("to_time") ?? ok("until_time") ?? sc.to, text, {});
      if (!pr) return null;
      from = pr.f % 1440; to = pr.t % 1440;
    } }
  const shifts = [{ s: from, e: to }], wd = (d.workdays || []).slice().sort((a, b) => a - b), n = norm(text);
  const fut = futureDay(e, text, t) || (named.length === 1 && !EVERY.test(n) ? nextOcc(named[0], t) : null);
  const opts = [];
  if (named.length && named.every(x => wd.includes(x)) && named.length < wd.length)
    opts.push({ label: `كل ${named.map(i => DAYN[i].replace(/^ال/, "")).join(" و")} ${T(shifts)}، وباقي الأيام زي ما هي (${T(d.shifts)})`, act: { type: "alt", days: named, shifts } });
  if (fut) opts.push({ label: `${DAYN[new Date(fut + "T12:00:00Z").getUTCDay()]} ${dm(fut)} بس ${T(shifts)}، والجدول الثابت ما يتغير`, act: { type: "plan", date: fut, at: hhmm(from), until: hhmm(to) } });
  if (/(^|\s)(اليوم|الليله)(\s|$)/.test(n)) opts.push({ label: `اليوم بس ${T(shifts)}`, act: { type: "today", at: hhmm(from), until: hhmm(to) } });
  opts.push({ label: `كل أيامه (${wd.map(i => DAYN[i]).join("، ")}) صارت ${T(shifts)}`, act: { type: "set", shifts } });
  if (named.length >= 2 && JSON.stringify(named.slice().sort()) !== JSON.stringify(wd)) opts.push({ label: `أيام دوامه صارت ${named.map(i => DAYN[i]).join("، ")} بس · ${T(shifts)}`, act: { type: "setdays", days: named, shifts } });
  if (PERMANENT.test(n) && !EVERY.test(n)) { const i = opts.findIndex(o => o.act.type === "set"); if (i > 0) opts.unshift(...opts.splice(i, 1)); }   // «دائم/من الحين» → الكل أول
  if (!named.length) for (const mate of vacMates(d, fut || t.iso)) opts.push({ label: mateLabel(mate), act: { type: "tmp", shifts, back: mate.d.id } });
  opts.push({ label: DATE_L, act: { type: "date" } });                              // (3.9.5) أنس: «حط إذا ثابت ولا لتاريخ معين لو مو مكتوب»
  opts.push({ label: "ولا شي — تجاهلها", act: { type: "none" } });
  opts.__dur = { shifts, start: fut || t.iso };
  return opts;
}
async function askOptions({ d, e }, ctx) {
  const t = nowR(), opts = buildOptions(d, e, ctx.text, t);
  if (!opts) { if (ctx.m) await askClarify(ctx.m, ctx.text, ctx.by, Object.assign([e], { question: `ما فهمت وقت الدوام الجديد لد. ${shortName(d.name)} — اكتبه لي` })); return; }
  const code = "S" + code3().slice(0, 2);
  const item = { code, at: Date.now(), text: ctx.text.slice(0, 600), by: ctx.by, doctorId: d.id, name: shortName(d.name), opts: [...opts], dur: opts.__dur || null, key: ctx.m?.key ? { remoteJid: ctx.m.key.remoteJid, id: ctx.m.key.id, participant: ctx.m.key.participant || "" } : null };
  const ref = db.doc("bot/pending_clarify");
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 24 * 3600e3), item].slice(-20) }); });
  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"];
  if (GUARD(ctx)) {                                                                // (3.7.0) المراجع يختار لو الرسالة تحسمها، وإلا كاتب الرسالة — مو أنس
    const all = [...opts.map(o => o.label), "✍️ ولا واحد — بكتب الصح"];
    // (3.9.5) المراجع يختار بس لو المدة مكتوبة («ثابت / دائم / كل خميس»). مو مكتوبة → ما يختار من عنده: السؤال يروح لصاحبه و«لتاريخ معين» من خياراته
    const written = permSaid(docSeg(ctx.text, d) || "") || EVERY.test(norm(ctx.text));
    await arbiter({ kind: "opt", question: `د. ${shortName(d.name)} — وش المقصود؟ #${code}`, labels: all, skip: all.map((l, i) => i).filter(i => i === all.length - 1 || ["none", "date"].includes(opts[i]?.act?.type)), pctx: { code }, ...(written ? {} : { rv: { pick: -1, sure: false, why: "", none: true } }),
      text: ctx.text, quoted: ctx.q2 || "", by: ctx.by, m: ctx.m && !ctx.m.__guardReply ? ctx.m : null, ids: [d.id] });
    return;
  }
  await dmAdmin([`🤔 ${ctx.by} كتب في القروب:  #${code}`, `«${ctx.text.slice(0, 300)}»`, "", "اختر من الاستطلاع تحت، أو اكتب الصح بكلامك."].join("\n"));   // (3.0.0) الخيارات استطلاع
  await askPoll(`د. ${shortName(d.name)} — وش المقصود؟ #${code}`, [...opts.map(o => o.label), "✍️ ولا واحد — بكتب الصح"], "opt", { code });
}
/* (3.9.5) جدول أسبوع كامل وما انكتب «ثابت» ولا تاريخ نهاية → أنس يختار (السؤال له هو بس، بدون المراجع) */
const keyOf = ctx => ctx.m?.key ? { remoteJid: ctx.m.key.remoteJid, id: ctx.m.key.id, participant: ctx.m.key.participant || "" } : null;
const dayDm = iso => `${DAYN[new Date(iso + "T12:00:00Z").getUTCDay()]} ${dm(iso)}`;
async function putClarify(item) { const ref = db.doc("bot/pending_clarify"); await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 24 * 3600e3 && i.code !== item.code && !(item.week && item.doctorId && i.week && i.doctorId === item.doctorId)), item].slice(-20) }); }); }
async function dropPending(code) { const ref = db.doc("bot/pending_clarify"); await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { ...c, items: (c.items || []).filter(i => i.code !== code) }); }); }
// جدول أسبوع انحفظ لطبيب (من الخاص أو من رسالة قروب ثانية) → أسئلة الجدول القديمة حقته تنقفل: «ثابت ولا لتاريخ معين؟» و«حق مين؟» اللي هو من مرشحيه
//   (تصويت متأخر عليها كان بيرجّع الجدول القديم فوق الجديد)
async function closeWeekQs(ids, except = "") {
  const ref = db.doc("bot/pending_clarify"), closed = [];
  const stale = i => i.week && i.code !== except && ((i.doctorId && ids.includes(i.doctorId)) || (!i.doctorId && (i.opts || []).some(o => o.act?.type === "whose" && ids.includes(o.act.id))));
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}, keep = (c.items || []).filter(i => !stale(i)); closed.length = 0; for (const i of c.items || []) if (stale(i)) closed.push(i.code); if (closed.length) tx.set(ref, { ...c, items: keep }); });
  return closed;
}
async function askWeek({ d, week }, ctx) {
  const t = nowR(), sch = weekSch(week.groups), code = "S" + code3().slice(0, 2);
  const opts = [{ label: "ثابت (بشكل دائم)", act: { type: "week" } }, { label: DATE_L, act: { type: "date" } }];
  for (const mate of vacMates(d, week.start || t.iso)) opts.push({ label: mateLabel(mate), act: { type: "week", back: mate.d.id } });
  opts.push({ label: "ولا شي — تجاهلها", act: { type: "none" } });
  await putClarify({ code, at: Date.now(), text: String(ctx.text || "").slice(0, 600), by: ctx.by, doctorId: d.id, name: shortName(d.name), opts, week: { groups: week.groups, start: week.start || "" }, key: keyOf(ctx), ...(ctx.dm ? { dm: true } : {}) });
  await dmAdmin([...(ctx.dm ? [`📋 جدول الأسبوع اللي في رسالتك:  #${code}`] : [`🤔 ${ctx.by} كتب في القروب:  #${code}`, `«${String(ctx.text || "").slice(0, 300)}»`]), "", `د. ${shortName(d.name)} — جدول أسبوع${week.start ? " من " + dayDm(week.start) : ""}:`, weekTxt(sch), "",
    `الرسالة ما كتبت «ثابت» ولا تاريخ نهاية. اختر من الاستطلاع تحت، أو ${DATE_HINT}`].join("\n"));
  await askPoll(`د. ${shortName(d.name)} — جدول الأسبوع ثابت ولا لتاريخ معين؟ #${code}`, [...opts.map(o => o.label), "✍️ غلط — بكتب الصح"], "opt", { code });
}
/* (3.9.5) جدول أسبوع في الرسالة وما قدرنا نربطه بطبيب واحد → «الجدول حق مين؟» والجدول كامل (بدل خيارات من أول وقت فيه) */
async function askTable({ week, cands }, ctx) {
  const sch = weekSch(week.groups), code = "S" + code3().slice(0, 2), t = nowR(), start = week.start && week.start > t.iso ? week.start : "";
  const opts = [...cands.map(d => ({ label: `د. ${shortName(d.name)}`.slice(0, 100), act: { type: "whose", id: d.id } })), { label: "ولا شي — تجاهلها", act: { type: "none" } }];
  await putClarify({ code, at: Date.now(), text: String(ctx.text || "").slice(0, 600), by: ctx.by, doctorId: "", name: "", opts, week: { groups: week.groups, start }, key: keyOf(ctx), ...(ctx.dm ? { dm: true } : {}) });   // بدون طبيب افتراضي: جواب مكتوب ما ينحفظ لأول مرشح
  await dmAdmin([...(ctx.dm ? [`📋 في رسالتك جدول أسبوع${start ? " من " + dayDm(start) : ""}:  #${code}`] : [`🤔 ${ctx.by} كتب في القروب:  #${code}`, `«${String(ctx.text || "").slice(0, 300)}»`, "", `فيها جدول أسبوع${start ? " من " + dayDm(start) : ""}:`]), weekTxt(sch), "", "ما عرفت الجدول حق مين — اختر من الاستطلاع تحت، أو اكتب الصح بكلامك."].join("\n"));
  await askPoll(`جدول الأسبوع هذا حق مين؟ #${code}`, [...opts.map(o => o.label), "✍️ ولا واحد — بكتب الصح"], "opt", { code });
}
// (2.19.0) زميل بنفس القسم عليه إجازة ذاك اليوم → خيار «لين يرجع د. فلان»
function vacMates(d, iso) {
  const out = [];
  for (const x of docs()) {
    if (x.id === d.id || x.dep !== d.dep) continue;
    const v = (board?.vacations || []).find(v => (v.doctorId === x.id || (x.code && String(v.code) === String(x.code))) && v.start <= iso && (!v.end || v.end >= iso));
    if (v) out.push({ d: x, ret: v.end ? isoPlus(v.end, 1) : "" });
  }
  return out.slice(0, 2);
}
const mateLabel = m => `لين يرجع د. ${shortName(m.d.name)}${m.ret ? ` (يرجع ${DAYN[new Date(m.ret + "T12:00:00Z").getUTCDay()]} ${dm(m.ret)})` : " (إجازته مفتوحة)"}`;
const DUR_HINT = "أو اكتب المدة: أسبوع / 3 أيام / لين 30/11 / من الأحد لين الخميس / لين يرجع د. فلان";
const noDurAsk = text => { const n = norm(text); return TODAYW.test(n) || !!dayOf(text) || !!textDay(text) || PERMANENT.test(n) || EVERY.test(n) || /(^|\s)(الحين|الان|بس|فقط|مؤقت|مؤقتا|يغطي|تغطي|تغطيه|بدال|بدل|عن)(\s|$)/.test(n); };
async function askDur({ d, from, until }, ctx) {
  const t = nowR(), tm = isoPlus(t.iso, 1), shifts = [{ s: from, e: until }];
  const opts = [{ label: "اليوم بس (طبّقته)", act: { type: "keep" } }, { label: `بكرة ${DAYN[new Date(tm + "T12:00:00Z").getUTCDay()]} كمان`, act: { type: "plan", date: tm, at: hhmm(from), until: hhmm(until) } }, { label: "ثابت (كل أيامه)", act: { type: "set", shifts } }];
  for (const mate of vacMates(d, t.iso)) opts.push({ label: mateLabel(mate), act: { type: "tmp", shifts, back: mate.d.id } });
  let grv = null;
  if (GUARD(ctx)) {                                                                // (3.7.0)
    grv = await choose({ text: ctx.text, quoted: ctx.q2 || "", by: ctx.by, question: `دوام د. ${shortName(d.name)} ${hm(from)}–${hm(until)} انطبق على اليوم. الرسالة تقول لمدة كم؟ (لو ما فيها مدة: «اليوم بس»)`, labels: opts.map(o => o.label), ids: [d.id] });
    if (!(grv.sure && grv.pick > 0)) { (ctx.rep ||= []).push(`↪︎ د. ${shortName(d.name)}: الرسالة ما حددت مدة — انطبق على اليوم بس`); return; }
  }
  const code = "S" + code3().slice(0, 2);
  const item = { code, at: Date.now(), text: ctx.text.slice(0, 600), by: ctx.by, doctorId: d.id, name: shortName(d.name), opts, dur: { shifts, start: t.iso }, key: ctx.m?.key ? { remoteJid: ctx.m.key.remoteJid, id: ctx.m.key.id, participant: ctx.m.key.participant || "" } : null };
  const ref = db.doc("bot/pending_clarify");
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 24 * 3600e3), item].slice(-20) }); });
  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
  if (grv) { await arbiter({ kind: "opt", question: `د. ${shortName(d.name)} ${hm(from)}–${hm(until)}: لمدة كم؟ #${code}`, labels: opts.map(o => o.label), pctx: { code }, text: ctx.text, by: ctx.by, m: null, ids: [d.id], rv: grv }); return; }
  await dmAdmin([`🤔 ${ctx.by} كتب في القروب:  #${code}`, `«${ctx.text.slice(0, 300)}»`, "", `د. ${shortName(d.name)} — ${hm(from)} – ${hm(until)}: طبّقته على اليوم. لمدة كم؟ اختر من الاستطلاع، أو ${DUR_HINT.replace(/^أو /, "")}`].join("\n"));   // (3.0.0)
  await askPoll(`د. ${shortName(d.name)} ${hm(from)}–${hm(until)}: لمدة كم؟ #${code}`, [...opts.map(o => o.label), "✍️ غير كذا — بكتب المدة"], "opt", { code });
}
async function applyOption(it, o) {
  const a = o.act, by = it.by + " (اختيار المسؤول)";
  if (a.type === "none") return { ok: true, none: true };
  if (a.type === "keep") return { ok: true };
  const d = docs().find(x => x.id === (a.type === "whose" ? a.id : it.doctorId)); if (!d) return { ok: false, why: "الدكتور ما عاد موجود في الجدول" };
  // (3.9.5) «لتاريخ معين»: السؤال يبقى مفتوح وأنس يكتب التاريخ (الخاص يكمّلها: durPre)
  if (a.type === "date") { await putClarify(it); await dmAdmin(`تمام — ${DATE_HINT}  #${it.code}`); return { ok: true, asked: true }; }
  // (3.9.5) «الجدول حق مين؟» → المدة مكتوبة في الرسالة: نحفظ · مو مكتوبة: «ثابت ولا لتاريخ معين؟»
  if (a.type === "whose") {
    const d2 = docs().find(x => x.id === a.id); if (!d2 || !it.week) return { ok: false, why: "الدكتور ما عاد موجود في الجدول" };
    // المدة من مقطع هالطبيب بس (مو من إجازة طبيب ثاني في نفس الرسالة، ولا «ثابت» في سطر غيره)
    const mine = nameSegments(it.text).filter(sg => sg.names.some(n => n.id === d2.id)).map(sg => sg.text).join("\n");
    const du = mine ? weekDur(mine, it.week.start || "") : null, it2 = { ...it, doctorId: d2.id, name: shortName(d2.name) };
    if (du?.until) return applyOption(it2, { label: `لين ${dm(du.until)}`, act: { type: "week", until: du.until } });
    if (du?.back && du.back !== d2.id) return applyOption(it2, { label: "لين يرجع", act: { type: "week", back: du.back } });
    if (mine && permSaid(mine)) return applyOption(it2, { label: "ثابت", act: { type: "week" } });
    await dropPending(it.code);                                                    // سؤال «حق مين؟» انجاوب → ينقفل، ويفتح سؤال المدة للطبيب المختار
    await askWeek({ d: d2, week: it.week }, { text: it.text, by: it.by, m: it.key ? { key: it.key } : null, dm: !!it.dm }); return { ok: true, asked: true };
  }
  if (a.type === "week") {                                                         // جدول أسبوع كامل: ثابت، أو مؤقت (لين تاريخ / لين يرجع زميله) ويرجع لحاله
    if (!it.week) return { ok: false, why: "ما لقيت الجدول" };
    const t = nowR(), sch = weekSch(it.week.groups), st = it.week.start && it.week.start > t.iso ? it.week.start : "", nm = shortName(d.name), tmp = a.until || a.back;
    const ev = tmp ? { kind: "schedule_change", doctor_id: d.id, name: nm, __tmp: { days: sch.days, shifts: sch.shifts, alts: sch.alts || [], from: st || t.iso, until: a.until || "", back: a.back || "" } }
      : { kind: "schedule_change", doctor_id: d.id, name: nm, __perm: true, __week: sch, start_date: st };
    const cx = { text: "", by, rep: [], confirmed: true, qcode: it.code }, done = await apply([ev], cx);
    const bad = done.length ? await verifyApplied([ev], cx).catch(err => [String(err?.message || err)]) : ["ما انطبق"];
    return { ok: !bad.length, why: bad.join("، "), msg: `د. ${nm} — جدول أسبوع${st ? " من " + dayDm(st) : ""} (${tmp ? (a.until ? "مؤقت لين " + dayDm(a.until) : "مؤقت " + o.label) + "، وبعدها يرجع لدوامه" : "ثابت"}):\n${weekTxt(sch)}${st ? "\nينطبق يومها" : ""}` };
  }
  if (a.type === "tmp") {
    await updateSchedules([{ d, sch: { days: [], shifts: a.shifts, tmp: { from: nowR().iso, until: a.until || "", back: a.back || "" } } }], { by });
    await new Promise(r => setTimeout(r, 1200));
    const b = (await db.doc("board/bawadi").get()).data(), x = (b?.departments || []).flatMap(p => p.doctors || []).find(y => y.id === d.id);
    return { ok: !!x?.tmp && JSON.stringify((x.shifts || []).map(y => [y.s, y.e])) === JSON.stringify(a.shifts.map(y => [y.s, y.e])) };
  }
  if (a.type === "alt" || a.type === "set" || a.type === "setdays") {
    const sch = a.type === "alt" ? { days: a.days, shifts: a.shifts, altOnly: true } : a.type === "set" ? { days: [], shifts: a.shifts } : { days: a.days, shifts: a.shifts };
    await updateSchedules([{ d, sch }], { by });
  } else {
    await apply([{ kind: "starts_at", doctor_id: d.id, name: shortName(d.name), at_time: a.at, until_time: a.until, ...(a.type === "plan" ? { date: a.date } : {}) }], { text: "", by, rep: [], confirmed: true });
  }
  // نتأكد من القاعدة نفسها إنه انحفظ (ما نصدّق نفسنا)
  await new Promise(r => setTimeout(r, 1200));
  const J = x => JSON.stringify((x || []).map(y => [y.s, y.e]));
  if (a.type === "plan") { const items = (await db.doc("board/bawadi_plan").get()).data()?.items || []; return { ok: items.some(i => i.doctorId === d.id && i.date === a.date && i.at_time === a.at) }; }
  if (a.type === "today") { const st = (await db.doc("board/bawadi_today").get()).data()?.st?.[d.id]; return { ok: !!st && st.from === toMin(a.at) }; }
  const b = (await db.doc("board/bawadi").get()).data(), x = (b?.departments || []).flatMap(p => p.doctors || []).find(y => y.id === d.id);
  if (!x) return { ok: false, why: "ما لقيت الدكتور" };
  if (a.type === "alt") return { ok: a.days.every(i => J(shFor(x, i)) === J(a.shifts)) };
  if (a.type === "set") return { ok: J(x.shifts) === J(a.shifts) };
  return { ok: J(x.shifts) === J(a.shifts) && JSON.stringify((x.workdays || []).slice().sort()) === JSON.stringify(a.days.slice().sort()) };
}

/* ---------- تعديل دوام طبيب موجود (من القروب) ---------- */
const tmpTxt = tp => !tp ? "" : tp.until ? `مؤقت لين ${tp.until.slice(8, 10)}/${tp.until.slice(5, 7)}` : tp.back ? `مؤقت لين يرجع د. ${shortName(docs().find(x => x.id === tp.back)?.name || "—")}` : "مؤقت";
const schedTxt = sch => sch.week || sch.alts?.length ? [weekTxt(sch), tmpTxt(sch.tmp)].filter(Boolean).join(" · ") : [sch.days?.length ? sch.days.map(i => DAYN[i]).join("، ") : "", sch.shifts ? sch.shifts.map(x => hm(x.s) + " – " + hm(x.e)).join(" و ") : "", tmpTxt(sch.tmp)].filter(Boolean).join(" · ");
async function updateSchedules(list, ctx) {
  const done = [];
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    for (const { d, sch } of list) {
      const t = next.departments.flatMap(p => p.doctors || []).find(x => x.id === d.id); if (!t) continue;
      if (sch.altOnly) {                                                          // دوام مختلف ليوم/أيام معيّنة، باقي الأيام زي ما هي
        putDays(t, sch.days, sch.shifts);                                         // (2.21.0) أكثر من مجموعة أيام (نفس الدوام العادي → اليوم يرجع عادي)
        done.push({ name: shortName(t.name), sch }); continue;
      }
      // (2.19.0) دوام مؤقت: نحفظ الدوام الثابت (أول مرة بس) ويرجع له لحاله لما تخلص المدة. أي تغيير ثابت بعدها يشيل «مؤقت»
      if (sch.tmp) { const base = t.tmp?.base || { shifts: t.shifts || [], workdays: t.workdays || [], ...(altsOf(t).length ? { alt: altsOf(t)[0], alts: altsOf(t) } : {}) }; t.tmp = { base, from: sch.tmp.from || nowR().iso, until: sch.tmp.until || "", back: sch.tmp.back || "", by: ctx.by || "", at: Date.now() }; }
      else if (sch.shifts || sch.days?.length) delete t.tmp;
      if (sch.days?.length) t.workdays = sch.days;
      if (sch.shifts) { t.shifts = sch.shifts; setAlts(t, []); }
      if ("alts" in sch || "alt" in sch) setAlts(t, sch.alts?.length ? sch.alts : sch.alt ? [sch.alt] : []);   // (2.19.0) رجوع لدوام ما قبل الإجازة · (2.21.0) جدول أسبوع كامل
      for (const f of ["room", "ext", "fee"]) if (sch[f]) t[f] = sch[f];
      if (sch.ext) setTel(next, t.room, sch.ext);                                  // (3.9.4) تلفون العيادة نفسها → كل أطبائها (والنقل بدون تلفون ياخذ تلفون العيادة الجديدة — teldb.js)
      done.push({ name: shortName(t.name), sch });
    }
    if (!done.some(x => !x.fail)) return;
    next.log = [{ at: Date.now(), by: `البوت (${ctx.by})`, what: `دوام ${done.filter(x => !x.fail).map(x => "د. " + x.name).join("، ")} من القروب` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "تعديل دوام من القروب" }); tx.set(ref, next);
  });
  for (const x of done.filter(x => x.fail)) await dmAdmin(`⚠️ ما عدّلت دوام د. ${x.name}: ${x.fail}\n(رسالة ${ctx.by})`);
  if (!reportsOn) for (const x of done.filter(x => !x.fail)) await dmAdmin(`✏️ عدّلت د. ${x.name} في الجدول\n${schedTxt(x.sch)}${x.sch.fee ? " · كشفية " + x.sch.fee : ""}\n(من رسالة ${ctx.by})\n\nلو فيه غلط رد «تراجع».`);
}

// يرجع من إجازة: نقفل الإجازة المفتوحة/الحالية يوم قبل المباشرة
/* (3.8.3) وش يصير لإجازات الطبيب لما ينكتب «يباشر يوم كذا» (end = اليوم اللي قبل المباشرة):
   cut  = إجازة تتعدى end → تتقصّر لين end (القديم)
   same = إجازة تخلص end بالضبط → ولا شي
   ext  = ما فيه إجازة شغّالة، بس آخر إجازة خلصت قريب (آخر 7 أيام) و end اليوم أو بعده → تتمدد لين end («يباشر الثلاثاء» وإجازته المسجّلة خلصت الجمعة)
   none = ما له إجازة تتعلق بهذا — ما ينحفظ شي (وما نقول «انحفظ») */
const BACK_EXT_DAYS = 7;
function backPlan(vacations, d, day, today) {
  const end = isoPlus(day, -1), mine = (vacations || []).filter(v => v.doctorId === d.id || (d.code && String(v.code) === String(d.code)));
  const vs = mine.filter(v => v.start <= end && (!v.end || v.end > end));
  if (vs.length) return { act: "cut", end, vs };
  if (mine.some(v => v.start <= end && v.end === end)) return { act: "same", end };
  const last = mine.filter(v => v.end && v.end < end && v.start <= end && v.end >= isoPlus(today, -BACK_EXT_DAYS)).sort((a, b) => b.end.localeCompare(a.end))[0];
  if (last && end >= today) return { act: "ext", end, from: last.end, v: last };
  return { act: "none", end };
}
async function endVacations(list, ctx) {
  let res = [];
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur); let n = 0; res = [];
    for (const { d, day } of list) {
      const pl = backPlan(next.vacations || [], d, day, nowR().iso);
      res.push({ id: d.id, act: pl.act, end: pl.end, ...(pl.from ? { from: pl.from } : {}) });
      if (pl.act === "cut") for (const v of pl.vs) { v.end = pl.end; n++; }                // كل إجازاته المفتوحة
      else if (pl.act === "ext") { pl.v.end = pl.end; n++; }
    }
    if (!n) return;
    next.log = [{ at: Date.now(), by: `البوت (${ctx.by})`, what: "نهاية إجازة من القروب" }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "نهاية إجازة" }); tx.set(ref, next);
  });
  return res;
}
// «موجود» وهو في إجازة: الإجازة اللي بدأت قبل اليوم تخلص أمس، واللي تبدأ اليوم تتأخر لبكرة (أو تنشال لو هي يوم واحد)
const HERE_KINDS = new Set(["present", "starts_at", "late", "free", "resume", "busy", "appointments_only", "leaves_at", "stop"]);
function onVacation(d, iso) { return (board?.vacations || []).some(v => (v.doctorId === d.id || (d.code && String(v.code) === String(d.code))) && v.start <= iso && (!v.end || v.end >= iso)); }
async function endVacationsToday(list, ctx) {
  const iso = nowR().iso, y = isoPlus(iso, -1), tm = isoPlus(iso, 1), names = [];
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur); let n = 0;
    for (const { d } of list) {
      const mine = v => (v.doctorId === d.id || (d.code && String(v.code) === String(d.code))) && v.start <= iso && (!v.end || v.end >= iso);
      const hit = (next.vacations || []).filter(mine); if (!hit.length) continue;
      for (const v of hit) { if (v.start < iso) v.end = y; else if (v.end && v.end <= iso) v.drop = true; else v.start = tm; n++; }
      names.push(shortName(d.name));
    }
    if (!n) return;
    next.vacations = (next.vacations || []).filter(v => !v.drop);
    next.log = [{ at: Date.now(), by: `البوت (${ctx.by})`, what: `رجع من الإجازة (موجود اليوم): ${names.map(x => "د. " + x).join("، ")}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "نهاية إجازة (موجود)" }); tx.set(ref, next);
  });
  if (!reportsOn) for (const nm of names) await dmAdmin(`🔙 د. ${nm} كان عليه إجازة وجات رسالة إنه موجود اليوم — قفلت إجازته، وصار يطلع «موجود».\n(من رسالة ${ctx.by})\n\nلو غلط رد «تراجع».`);
}
// (3.7.2) إلغاء الإجازة كاملة: اللي بدأت قبل اليوم تخلص أمس (يبقى سجلها)، واللي تبدأ اليوم أو بعده تنشال. ترجّع اللي انلغى [{id,name,start,end}]
// (3.8.0) now = الإجازة اللي عليه الحين بس (أو اللي تبدأ في start) — «موجود ومو في إجازة» كانت تحذف إجازته الجاية
async function cancelVacations(list, ctx, { now = false } = {}) {
  const iso = nowR().iso, y = isoPlus(iso, -1), tm = isoPlus(iso, 1), gone = [];
  await db.runTransaction(async tx => {
    gone.length = 0;
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    for (const { d, start } of list) {
      const live = (next.vacations || []).filter(v => (v.doctorId === d.id || (d.code && String(v.code) === String(d.code))) && v.start && (!v.end || v.end >= iso));
      const near = live.filter(v => v.start <= tm), hit = start ? live.filter(v => v.start === start) : now ? live.filter(v => v.start <= iso) : near.length ? near : live.length === 1 ? live : [];
      for (const v of hit) { gone.push({ id: d.id, name: shortName(d.name), start: v.start, end: v.end || "" }); if (v.start < iso) v.end = y; else v.drop = true; }
    }
    if (!gone.length) return;
    next.vacations = (next.vacations || []).filter(v => !v.drop);
    next.log = [{ at: Date.now(), by: `البوت (${ctx.by})`, what: `إلغاء إجازة: ${[...new Set(gone.map(x => "د. " + x.name))].join("، ")}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "إلغاء إجازة" }); tx.set(ref, next);
  });
  return gone;
}
// طبيب بيروح من الفرع → نسأل المسؤول «أشيله؟»
async function askRemove(d, e, ctx) {
  const code = "D" + code3().slice(0, 2), ref = db.doc("bot/pending_clarify");
  const from = /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : "";
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 3 * DAY), { code, at: Date.now(), text: srcOf(ctx).slice(0, 600), by: ctx.by, key: null, evs: [], remove: { id: d.id, name: shortName(d.name), from } }].slice(-30) }); });
  await dmAdmin(`👋 د. ${shortName(d.name)} بيروح من الفرع؟  #${code}\nمن رسالة ${ctx.by}: «${srcOf(ctx).slice(0, 200)}»\n\nأشيله من الجدول؟ اسحب هذي الرسالة ورد «نعم» أو «لا».`);
  noteRemoveQ({ code, id: d.id, name: shortName(d.name), from, by: ctx.by, text: srcOf(ctx) });      // (3.8.3) ما انرد عليه → يتكرر كل ليلة (كان ينسأل مرة وينتسى)
}
/** (3.8.3) تذكير الليل بسؤال شيل ما انرد عليه: نرجّع السؤال في قائمة الانتظار (عشان الرد عليه يشتغل) ونرسله من جديد بنفس الرمز */
async function reaskRemove(q, last = false) {
  const ref = db.doc("bot/pending_clarify");
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => i.code !== q.code && Date.now() - i.at < 3 * DAY), { code: q.code, at: Date.now(), text: String(q.text || "").slice(0, 600), by: q.by || "", key: null, evs: [], remove: { id: q.id, name: q.name, from: q.from || "" } }].slice(-30) }); });
  const since = new Date(q.at + 3 * 3600e3).toISOString().slice(5, 10).split("-").reverse().map(Number).join("/");
  await dmAdmin(`👋 تذكير: د. ${q.name} بيروح من الفرع؟  #${q.code}\nمن رسالة ${q.by || "القروب"} (${since}): «${String(q.text || "").slice(0, 200)}»\nسألتك وما جاني رد، وهو لسى في الجدول.\n\nأشيله من الجدول؟ اسحب هذي الرسالة ورد «نعم» أو «لا».${last ? "\n(آخر تذكير — بعده ما أسأل عنه)" : ""}`);
}
async function removeDoctor(id, by) {
  let name = "", removed = null;
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    for (const p of next.departments) { const i = (p.doctors || []).findIndex(x => x.id === id); if (i >= 0) { name = shortName(p.doctors[i].name); removed = { at: Date.now(), by, dep: { id: p.id, name: p.name, floor: p.floor || "G" }, doc: p.doctors[i] }; p.doctors.splice(i, 1); } }
    if (!name) return;
    next.departments = next.departments.filter(p => (p.doctors || []).length || p.notes);
    next.log = [{ at: Date.now(), by, what: `شال د. ${name}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "حذف طبيب" }); tx.set(ref, next);
  });
  // (2.13.0) نحفظ الطبيب المشال (بقسمه ودوامه) عشان نقدر نرجّعه بالضبط
  if (removed) await db.runTransaction(async tx => { const r = db.doc("bot/removed_doctors"), c = (await tx.get(r)).data() || {}; tx.set(r, { items: [...(c.items || []).filter(x => x.doc?.id !== removed.doc.id), removed].slice(-15) }); }).catch(() => {});
  return name;
}

/* ---------- يتعلّم الأسماء: اسم ما انعرف في القروب والمسؤول قال مين هو → يحفظه للمرة الجاية ---------- */
const cleanAlias = n => String(n || "").replace(/^(د|دكتور|دكتوره|الدكتور|الدكتوره|dr)\.?\s+/i, "").replace(/\s+/g, " ").trim().slice(0, 40);
async function learnAliases(origEvs, newEvs) {
  const ids = [...new Set((newEvs || []).map(e => e.doctor_id || matchDoctor(e.name, e.dept)?.id).filter(Boolean))];
  if (ids.length !== 1) return;                                                       // نتعلّم بس لما التصحيح عن طبيب واحد
  const id = ids[0], d = docs().find(x => x.id === id); if (!d) return;
  const names = [...new Set((origEvs || []).map(e => cleanAlias(e.name)).filter(n => norm(n).replace(/\s/g, "").length >= 3))]
    .filter(n => !sameName(n, d) && matchDoctor(n)?.id !== id);
  if (!names.length) return;
  let saved = [];
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    for (const p of next.departments) for (const x of p.doctors || []) if (x.id === id) {
      const have = new Set((x.aliases || []).map(norm));
      saved = names.filter(n => !have.has(norm(n)));
      if (saved.length) x.aliases = [...(x.aliases || []), ...saved].slice(-8);
    }
    if (!saved.length) return;
    next.log = [{ at: Date.now(), by: "البوت (تعلّم من المسؤول)", what: `اسم ثاني لد. ${shortName(d.name)}: ${saved.join("، ")}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(ref, next);
  });
  if (saved.length) await dmAdmin(`📝 حفظت «${saved.join("» و«")}» اسم ثاني لد. ${shortName(d.name)} — المرة الجاية بفهمه على طول.`);
}

/* ---------- طبيب مو موجود → رسالة للمسؤول على الخاص: يضيفه أو لا ---------- */
const adminJids = new Map();
const adminLog = [];                       // آخر رسائلنا للمسؤول (سياق لما يسأل «ليش؟»)
export async function dmAdmin(text) {
  adminLog.push({ at: Date.now(), text: String(text).slice(0, 700) }); while (adminLog.length > 8) adminLog.shift();
  const sock = getSock(); if (!sock || !admins.length) return false;
  try { noteOut(text); } catch {}
  let ok = false;
  for (const p of admins) {
    try {
      let jid = adminJids.get(p);
      if (!jid) { const [r] = await sock.onWhatsApp("966" + p); jid = r?.exists ? r.jid : ""; if (jid) adminJids.set(p, jid); }
      if (jid) { await sock.sendMessage(jid, { text }); ok = true; }
    } catch (e) { log.warn({ err: String(e?.message || e) }, "رسالة المسؤول"); }
  }
  return ok;
}
// (3.0.0) استطلاع لأنس (يضغط الخيار بدل ما يكتب). لو ما انرسل → رسالة نصية بالخيارات
export async function askPoll(question, options, kind, ctx = {}) {
  const sock = getSock(); if (!sock || !admins.length) return false;
  for (const p of admins) {
    try {
      let jid = adminJids.get(p);
      if (!jid) { const [r] = await sock.onWhatsApp("966" + p); jid = r?.exists ? r.jid : ""; if (jid) adminJids.set(p, jid); }
      if (jid) { await sendPoll(jid, question, options, kind, ctx); return true; }
    } catch (e) { log.warn({ err: String(e?.message || e) }, "استطلاع المسؤول"); }
  }
  return dmAdmin([question, ...options.map((o, i) => `${i + 1}. ${o}`)].join("\n"));
}
// رسالة خاصة لرقم واحد (ماجد)
async function dmTo(p, text) {
  const sock = getSock(); if (!sock || !p) return false;
  try {
    let jid = adminJids.get(p);
    if (!jid) { const [r] = await sock.onWhatsApp("966" + p); jid = r?.exists ? r.jid : ""; if (jid) adminJids.set(p, jid); }
    if (jid) { await sock.sendMessage(jid, { text }); return true; }
  } catch (e) { log.warn({ err: String(e?.message || e) }, "رسالة خاصة"); }
  return false;
}
// رقم كاتب رسالة القروب (9 أرقام)
async function groupSender(m) {
  let pj = m.key?.participantAlt || m.key?.participant || "";
  if (pj.endsWith("@lid")) { try { pj = (await getSock()?.signalRepository?.lidMapping?.getPNForLID?.(pj)) || ""; } catch { pj = ""; } }
  return String(pj).split(/[:@]/)[0].replace(/\D/g, "").replace(/^966/, "");
}
export const doctorNames = () => docs().map(d => shortName(d.name));
export const doctorList = () => docs().map(d => ({ id: d.id, name: shortName(d.name), aliases: d.aliases || [] }));
const findDep = name => { const n = norm(name || "").replace(/^ال/, ""); if (!n) return null; return (board?.departments || []).find(p => { const pn = norm(p.name).replace(/^ال/, ""); return pn.includes(n) || n.includes(pn); }) || null; };
const code3 = () => Array.from({ length: 3 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
// (3.8.4) الحدث + نص الرسالة → بطاقة الطبيب الجديد. المكتوب في الرسالة يغلب قراءة الذكاء، والناقص يبقى ناقص (كان ياخذ غرفة وتحويلة وكشفية زميله)
function newItem(e, ctx, sch0 = null) {
  const src = srcOf(ctx), t = nowR(), c = cleanName(e.name), A = announce(src, { today: t.iso }), mine = A && norm(A.name).split(" ")[0] === norm(c.name).split(" ")[0] ? A : null;
  const name = mine && norm(mine.name).startsWith(norm(c.name)) ? mine.name : c.name, spec = mine?.spec || specOfName(src, name) || c.spec || (/اخصا|استشار/.test(norm(e.dept)) ? String(e.dept).trim() : "");
  const dep = depFor(spec || mine?.dept || "", board?.departments) || findDep(e.dept) || depFor(e.dept || "", board?.departments);
  let days = sch0?.days || [], shifts = sch0?.shifts || [];
  if (!sch0) {
    const tDays = norm(src).replace(/(^|\s)(من|ابتداء من|اعتبارا من|بدايه من|يباشر|سيباشر|مباشره)\s+(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|اربعاء|خميس)(?!\s+(الي|لين|الين|حتي|لغايه|ل)\s)\S*/g, " "), sc = /دوام|يداوم/.test(norm(src)) ? schedOf(tDays) : { days: [], from: null, to: null };
    const said = v => v && (e.__v2 || timeInText(v, src)) ? toMin(v) : null, f = said(e.from_time) ?? sc.from, u = said(e.to_time) ?? sc.to;
    days = (Array.isArray(e.days) && e.days.length ? e.days : sc.days).filter(x => x >= 0 && x <= 6 && x !== 5);
    shifts = mine?.sure ? mine.shifts : f != null && u != null ? [{ s: f, e: u }] : mine?.shifts || [];
  }
  const x = namesOnly(src) <= 1 ? extrasIn(src) : {}, num = (v, w) => v && latin(src).includes(String(v).replace(/\D/g, "")) ? String(v) : w || "";
  const st = startIn(src, t.iso) || (/^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : "");
  return { v: 2, name, spec, dept: dep?.name || e.dept || "", depId: dep?.id || "", days, shifts, room: num(e.room || sch0?.room, x.room), ext: num(e.ext || sch0?.ext, x.ext), fee: num(String(e.fee || sch0?.fee || "").replace(/\D/g, ""), x.fee), start: st > t.iso ? st : "" };
}
const namesOnly = src => (norm(src).match(/(^|\s)(ال|بال|وال)?(د|دكتور|دكتوره)(\s|$)/g) || []).length;
const sameItem = (p, it) => p.date === it.start && (!it.shifts.length || sameShifts(p.doc?.shifts, it.shifts)) && ["room", "ext", "fee"].every(k => !it[k] || it[k] === p.doc?.[k] || (k === "ext" && !!telOf(board, it.room || p.doc?.room)));
/** (3.9.4) طبيب جديد له رقم عيادة → تلفونها لحاله. المكتوب في الرسالة غير المسجّل → يبقى المسجّل وننبّه */
function telFill(it) {
  delete it.telNote; const known = telOf(board, it.room), said = normTel(it.ext); if (!known) return it;
  if (said && said !== known) it.telNote = `⚠️ ${telClash({ room: normRoom(it.room), known, ext: said })}`;
  it.ext = known; return it;
}
/** الأطباء المجدولين ينزلون يوم مباشرتهم (من الخطة — صفر قراءات) */
function plannedAdds(name = "") {
  const k = norm(cleanName(name).name), L = (planCur?.items || []).filter(i => i.kind === "add_doctor");
  if (!k) return L; const ex = L.filter(i => norm(i.doc?.name) === k); return ex.length ? ex : L.filter(i => nameToks(k).length && nameToks(k).every(w => nameToks(i.doc?.name).includes(w)));
}
/** أسئلة أُرسلت قبل 3.8.4: بدون يوم مباشرة وببيانات منسوخة من زميله → نرجّعها من نص الرسالة */
function freshItem(it) {
  if (it.v === 2) return { ...it };
  const x = newItem({ name: it.name, dept: it.dept, room: "", ext: "", fee: "" }, { text: it.text || "" }, { days: it.days, shifts: it.shifts });
  return { ...it, ...x, dept: x.dept || it.dept, depId: x.depId || it.depId || "" };
}
const askAdmin = ({ e, sch }, ctx) => askNew(newItem(e, ctx, sch), ctx);
async function askNew(it, ctx) {
  if (!it.name) return; telFill(it);
  const key = ctx.m?.key?.id ? ctx.m.__reactKey || ctx.m.key : null, item = { code: code3(), at: Date.now(), ...it, by: ctx.by, text: srcOf(ctx).slice(0, 600), key: key ? { remoteJid: key.remoteJid, id: key.id, participant: key.participant || "" } : null };
  const ref = db.doc("bot/pending_doctors"), name = item.name;
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; const items = (c.items || []).filter(i => Date.now() - i.at < 7 * DAY && norm(i.name) !== norm(name)); items.push(item); tx.set(ref, { items }); });
  const dep = (board?.departments || []).find(p => p.id === item.depId), ms = missing(item, board), twins = nameCandidates(name, docs(), norm).slice(0, 4);
  const fl = dep ? (board.floorNames?.[dep.floor] || { B: "عيادة التجميل (بيوتي)", G: "الدور الأرضي", 1: "الدور الأول", 2: "الدور الثاني", 3: "الدور الثالث", 4: "الدور الرابع", 5: "الدور الخامس" }[dep.floor] || "") : "";
  const sent = await dmAdmin([
    `🆕 طبيب مو موجود في الجدول  #${item.code}`,
    `د. ${fullName(name, item.spec)}`,
    `القسم: ${dep ? dep.name + (fl ? " — " + fl : "") : (item.dept ? item.dept + " (قسم جديد)" : "ناقص — اكتبه مع الموافقة")}`,
    `يباشر: ${item.start ? dayAr(item.start) + " (ينزل في الجدول يومها لحاله)" : "ما انذكر يوم قدّام — ينزل أول ما توافق"}`,
    `الأيام: ${item.days.length ? item.days.map(i => DAYN[i]).join("، ") : "ما انذكرت (بحطه كل الأيام)"}`,
    `الدوام: ${item.shifts.length ? item.shifts.map(x => hm(x.s) + " – " + hm(x.e)).join(" و ") : "ناقص — ما انذكر"}`,
    [item.room && "الغرفة: " + item.room, item.ext && "التلفون: " + item.ext, item.fee && "الكشفية: " + item.fee].filter(Boolean).join(" · "), item.telNote || "",
    ms ? `ناقص: ${ms} — تقدر تكتبها مع الموافقة: «نعم غرفة 12 كشفية 100»${item.room ? "" : " (التلفون يجي لحاله من رقم العيادة)"}` : "",
    twins.length ? `⚠️ عندنا بنفس الاسم الأول: ${twins.map(d => "د. " + shortName(d.name) + " (" + d.dep + ")").join("، ")} — تأكد إنه غيره` : "",
    `من رسالة ${ctx.by}: «${srcOf(ctx).replace(/\s*\n\s*/g, " ⏎ ").slice(0, 160)}»`,
    "",
    `أضيفه للجدول؟ رد «نعم» أو «لا»`,
  ].filter((x, i, l) => x !== "" || i === l.length - 2).join("\n"));
  if (!sent) await db.doc("board/bawadi_inbox").set({ items: FieldValue.arrayUnion({ id: uid(), at: Date.now(), kind: "new_doctor", name, dept: item.dept || "", room: item.room || "", branch: "", date: item.start || "", doctorId: "", text: srcOf(ctx).slice(0, 300), by: ctx.by }), at: Date.now() }, { merge: true });
}
const reactKey = async k => { try { if (k?.id) await getSock()?.sendMessage(k.remoteJid, { react: { text: "✅", key: { ...k, participant: k.participant || undefined } } }); } catch { /* */ } };
/**
 * موافقة أنس: يوم المباشرة قدّام → ينحفظ في الخطة وينزل يومها الساعة 12 بالليل. اليوم أو ما انذكر → ينضاف الحين.
 * يرجّع { ok, done: "scheduled" | "added" | "exists", dep, why, item } بعد ما يقرا من القاعدة.
 */
async function approveNew(it0, by) {
  const it = telFill(freshItem(it0)), t = nowR();
  if (!it.depId) it.depId = findDep(it.dept)?.id || "";
  if (!it.depId && !it.dept) return { ok: false, why: "ناقص القسم — اكتب مثلاً «نعم قسم الأسنان»", item: it };
  const same = x => norm(shortName(x.name)) === norm(it.name);
  if (docs().some(same)) { await cancelAdd(it.name); return { ok: true, done: "exists", item: it }; }
  const dep = (board?.departments || []).find(p => p.id === it.depId)?.name || it.dept;
  if (it.start && it.start > t.iso) {
    const id = uid(), docId = uid().slice(0, 7), doc = { name: it.name, spec: it.spec || "", dept: it.dept || "", depId: it.depId || "", days: it.days || [], shifts: it.shifts || [], room: it.room || "", ext: it.ext || "", fee: it.fee || "" };
    const ref = db.doc("board/bawadi_plan"), before = plannedAdds(it.name)[0] || null;
    await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { ...c, items: [...(c.items || []).filter(i => !(i.kind === "add_doctor" && norm(i.doc?.name) === norm(it.name))), { id, date: it.start, doctorId: docId, kind: "add_doctor", doc, by, ...(it.key?.id ? { key: it.key } : {}) }], at: Date.now() }); });
    const ok = ((await ref.get()).data()?.items || []).some(i => i.id === id && i.date === it.start); if (ok) lastAdd = { at: Date.now(), id, name: it.name, before };
    return { ok, done: "scheduled", dep, item: it, why: ok ? "" : "ما لقيته في المحفوظ بعد الحفظ" };
  }
  const added = await addDoctor(it, by), b = (await db.doc("board/bawadi").get()).data() || {}, x = (b.departments || []).flatMap(p => p.doctors || []).find(same), ok = !!added && !!x;
  if (ok) { await cancelAdd(it.name); if (it.key?.id) await reactKey(it.key); }
  return { ok, done: added === "exists" ? "exists" : "added", dep, item: it, why: ok ? "" : "ما لقيته في الجدول بعد الحفظ" };
}
let lastAdd = null;                        // آخر إضافة/تعديل طبيب مجدول — «تراجع» بعدها على طول يرجّعها هي (مو تغيير قبلها)
/** يشيل طبيب مجدول قبل ما ينزل */
async function cancelAdd(name) {
  const L = plannedAdds(name); if (!L.length || !name) return 0; const ids = new Set(L.map(i => i.id)), ref = db.doc("board/bawadi_plan");
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { ...c, items: (c.items || []).filter(i => !ids.has(i.id)), at: Date.now() }); });
  return ((await ref.get()).data()?.items || []).some(i => ids.has(i.id)) ? 0 : L.length;
}
/** نتيجة الموافقة → كلام لأنس */
function newSaid(r) {
  const it = r.item, n = `د. ${it.name}`, ms = missing(it, board), sh = it.shifts?.length ? " · " + shTxt(it.shifts) : "";
  if (!r.ok) return `❌ ما انضاف ${n}: ${r.why}`;
  if (r.done === "exists") return `${n} موجود أصلاً في الجدول.`;
  const tail = (ms ? `\nناقص: ${ms} — اكتبها لي أي وقت: «د. ${it.name} غرفة 12»` : "") + (it.shifts?.length ? "" : "\nناقص: الدوام") + (it.telNote ? `\n${it.telNote}` : "");
  return r.done === "scheduled" ? `✅ انحفظ وتأكدت منه: ${n} ينزل في الجدول ${dayAr(it.start)} الساعة 12 بالليل لحاله — ${r.dep}${sh}${tail}\nغلط؟ اكتب «الغ إضافة د. ${it.name}»` : `✅ انحفظ وتأكدت منه: انضاف ${n} في ${r.dep}${sh}${tail}`;
}

/* ---------- (2.9.13) موجود برا دوامه → نسأل المسؤول «من كم لكم دوامه اليوم؟» ---------- */
async function askHours({ d, sh }, ctx) {
  const code = "H" + code3().slice(0, 2), ref = db.doc("bot/pending_clarify");
  const item = { code, at: Date.now(), text: String(ctx.text || "").slice(0, 600), by: ctx.by, key: ctx.key || null, evs: [{ doctor_id: d.id, name: shortName(d.name), kind: "starts_at" }], hours: { id: d.id, name: shortName(d.name) } };
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 12 * 3600e3 && !(i.hours?.id === d.id)), item].slice(-30) }); });
  await dmAdmin([`🕐 د. ${shortName(d.name)} موجود الحين، بس دوامه بالجدول اليوم ${sh.length ? sh.map(x => "من " + hm(x.s) + " لين " + hm(x.e)).join(" و ") : "— ما عنده دوام اليوم"}.  #${code}`,
    `من رسالة ${ctx.by}: «${String(ctx.text || "").slice(0, 160)}»`, "",
    `من كم لكم دوامه اليوم؟ اسحب هذي الرسالة ورد بالوقت، مثل: «من 8 الى 4».`,
    `(لين ترد يظل «موجود» في الموقع والأداة)`].join("\n"));
}
// «من 8 الى 4» / «8ص - 4م» / «من 2 لين 10 الليل» → [بداية، نهاية] بالدقايق (النهاية ممكن تعدّي نص الليل)
function parseHours(text) {
  const s = latin(String(text || "")).replace(/\d+\s*(ساعه|ساعة|ساعات|دقيقه|دقيقة|دقايق|دقائق|يوم|ايام)/g, " ").replace(/[٫.]/g, ":");   // «16 ساعة» مو وقت
  const xs = [...s.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(صباحا|صباحاً|الصبح|الصباح|ص|مساء|مساءً|المساء|العصر|عصر|الظهر|ظهر|بالليل|الليل|ليل|م)?/g)].filter(m => +m[1] <= 24).slice(0, 2);
  if (xs.length < 2) return null;
  const tag = (w, h) => !w ? null : /^(ص|صباحا|صباحاً|الصبح|الصباح)$/.test(w) ? "am" : /ليل/.test(w) && h <= 5 ? "am" : "pm";
  const val = (m, t) => { const h = +m[1], mi = +(m[2] || 0); if (h >= 13) return h * 60 + mi; return (h % 12) * 60 + mi + (t === "pm" ? 720 : 0); };
  const h0 = +xs[0][1], t0 = tag(xs[0][3], h0);
  const a = t0 || h0 >= 13 ? val(xs[0], t0) : val(xs[0], h0 >= 7 && h0 <= 11 ? "am" : "pm");      // بدون ص/م: 7–11 = الصبح، 12–6 = الظهر/العصر
  const h1 = +xs[1][1], t1 = tag(xs[1][3], h1);
  const cands = t1 || h1 >= 13 ? [val(xs[1], t1), val(xs[1], t1) + 1440] : [0, 720, 1440, 2160].map(k => (h1 % 12) * 60 + +(xs[1][2] || 0) + k);
  const b = cands.find(x => x > a);
  if (b == null || b - a > 16 * 60 || a >= 1440) return null;
  return [a, b];
}

// (2.9.14) «د اكرامي من 5 مساء السبت الى 9 صباح الأحد» → طبيب + وقت صريح (ص/م) + يوم البداية = أول يوم مذكور (اسم اليوم يغلب «بكرة»)
function explicitShift(text, ctxText) {
  const n = norm(text);
  if (!/(\d|[٠-٩])\s*(ص|م|صباحا|صباح|الصبح|الصباح|مساء|مساءا|المساء|العصر|عصر|الظهر|ظهر|الليل|بالليل|ليل)(\s|$)|(صباح|مساء|عصر|ليل)/.test(n)) return null;   // لازم ص/م عشان نكون متأكدين
  const r = parseHours(text); if (!r) return null;
  const d = fuzzyPick(text) || (ctxText ? fuzzyPick(ctxText) : null); if (!d) return null;
  const t = nowR(); let iso = null, at = Infinity;
  for (const [k, wd] of DAYW) { const m = new RegExp("(^|\\s)(يوم\\s+)?(ال|و|وال)?" + k + "(?=\\s|$)").exec(n); if (m && m.index < at) { at = m.index; iso = wd === t.wd ? t.iso : nextOcc(wd, t); } }
  if (!iso) { if (/(^|\s)(بكره|بكرا|غدا|باكر)(\s|$)/.test(n)) iso = isoPlus(t.iso, 1); else iso = t.iso; }
  return { d, a: r[0], b: r[1], iso, today: iso === t.iso };
}
async function applyExplicit(x, by, say) {
  const ev = { doctor_id: x.d.id, name: shortName(x.d.name), kind: "starts_at", at_min: x.a, until_min: x.b, ...(x.today ? {} : { date: x.iso, at_time: hhmm(x.a), until_time: hhmm(x.b) }) };   // (2.10.0) يوم جاي → خطة بالأوقات نفسها
  const cx = { text: "", by: by + (/ماجد|majed/i.test(by) ? "" : " (المسؤول)"), rep: [], fix: !!x.today, exact: true, confirmed: true, admin: true };
  const done = await apply([ev], cx);
  const bad = done.length ? await verifyApplied([ev], cx).catch(err => [String(err?.message || err)]) : ["ما انطبق"];
  const dayTxt = x.today ? "اليوم" : `${DAYN[new Date(x.iso + "T12:00:00Z").getUTCDay()]} ${x.iso.slice(8, 10)}/${x.iso.slice(5, 7)}`;
  await say(bad.length ? `❌ ما انحفظ: د. ${ev.name} ${dayTxt} من ${hm(x.a)} لين ${hm(x.b % 1440)}` : `✅ انحفظ وتأكدت منه: د. ${ev.name} — دوام ${dayTxt} من ${hm(x.a)} لين ${hm(x.b % 1440)}${x.b >= 1440 ? " (صباح اليوم اللي بعده)" : ""}`);
}

/* ---------- تقرير للمسؤول: كل رسالة قروب انطبقت (يقدر يوقفه بـ «وقف التقارير») ---------- */
let reportsOn = true;
async function reportToAdmin(by, text, rep, assumed = [], x = null) {
  const code = x?.code || "R" + code3().slice(0, 2), ref = db.doc("bot/pending_clarify");
  if (x?.snap) saveUndo(code, { by, text, snap: x.snap, what: rep.join(" | ") });  // (3.7.0) «تراجع» يشتغل حتى لو التقارير موقفة
  if (!reportsOn || !admins.length) return;
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 12 * 3600e3), { code, at: Date.now(), text: text.slice(0, 600), by, key: null, evs: [], report: true }].slice(-30) }); });
  // (3.5.0) مختصر: سطر للرسالة + سطر لكل تغيير (بدون «الموقع/الأداة» وبدون تذييل). التصحيح زي ما هو: اسحب الرسالة واكتب الصح
  const one = String(text).replace(/\s*\n\s*/g, " ⏎ ").slice(0, 160);
  const lines = rep.flatMap(r => String(r).split("\n").map(x => x.trim()).filter(x => x && !/^الموقع:/.test(x)));
  // (3.7.0) تحت الحارس: «المحفوظ الآن» مقري من الجدول نفسه بعد الحفظ (مو كلام البوت عن نفسه) + سطور التنبيه + طريقة التراجع
  if (x?.saved?.length) {
    const extra = lines.filter(l => /^(🤔|🆕|👋|⚠️|ℹ️|💡|↪︎)/.test(l));
    await dmAdmin([`✅ ${by}: «${one}»  #${code}`, x.note || "", "المحفوظ الآن:", ...x.saved, ...extra, assumed.length ? "↪︎ افترضت: " + assumed.join(" · ") : "", x.snap ? "↩️ غلط؟ اسحب هالرسالة واكتب «تراجع»" : ""].filter(Boolean).join("\n"));
    return;
  }
  await dmAdmin(`✅ ${by}: «${one}»  #${code}\n${lines.join("\n")}${assumed.length ? "\n↪︎ افترضت: " + assumed.join(" · ") : ""}`);
}

/* ---------- رسالة قروب مو واضحة → نسأل المسؤول ---------- */
const KIND_AR = { returns: "يباشر بعد الإجازة", info_change: "تعديل كشفية/غرفة", leaves_branch: "بيروح من الفرع", stop: "وقف استقبال", resume: "رجع يستقبل", free: "فاضي (دخلوا له)", appointments_only: "مواعيد فقط", busy: "زحمة/انتظار", absent_today: "غير متواجد", late: "متأخر", leaves_at: "يطلع بدري", starts_at: "دوام اليوم", present: "متواجد", vacation: "إجازة", new_doctor: "طبيب جديد", moved: "انتقل", schedule_change: "تغيير دوام ثابت" };
function describeEvs(evs) {
  return (evs || []).map(e => {
    const d = (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept);
    const wd0 = /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? new Date(e.date + "T12:00:00Z").getUTCDay() : nowR().wd, f0 = x => x == null ? null : fitMin(x, d, wd0) % 1440, a = e.at_min ?? f0(toMin(e.at_time)), u = e.until_min ?? f0(toMin(e.until_time));
    const when = [e.date ? "يوم " + e.date.split("-").reverse().slice(0, 2).join("/") : "", a != null ? (e.kind === "starts_at" ? "من " : "الساعة ") + hm(a) : "", u != null ? "إلى " + hm(u) : "", e.start_date ? "من " + e.start_date : "", e.end_date ? "إلى " + e.end_date : ""].filter(Boolean).join(" ");
    return `• د. ${d ? shortName(d.name) : (e.name || "؟")}: ${KIND_AR[e.kind] || e.kind}${when ? " — " + when : ""}`;
  }).join("\n");
}
async function askClarify(m, text, by, evs, owner = "") {
  if (guardOn() && m && !m.__guardReply && owner !== "majed") {                    // (3.7.0) كاتب الرسالة أدرى بقصده — أنس يوصله بس لو الكاتب ما رد
    // (3.8.4) حدث على اسم مو في الجدول ما ينعرض خيار (ما ينحفظ أصلاً: «ياسر يباشر بعد الإجازة» وهو مو موجود) — بداله «🆕 طبيب جديد»
    const nn1 = evs?.newName ? nameLike(text, evs.newName) : "", list = Array.from(evs || []).filter(e => e.kind && e.kind !== "none" && (!nn1 || (e.doctor_id && docs().some(d => d.id === e.doctor_id)) || (e.name && matchDoctor(e.name, e.dept)))), pl = nn1 ? plannedAdds(nn1)[0] : null;
    if (m.__out) m.__out.asked = true;
    return askAuthor({ m, text, quoted: m.__q2 || "", by, why: pl ? `د. ${pl.doc.name} مجدول ينزل في الجدول ${dayAr(pl.date)}، ولسى مو فيه` : evs?.question || "ما فهمت المقصود", opts: [...(list.length ? [{ label: describeEvs(list), evs: list }] : []), ...(nn1 && !pl ? [{ label: `🆕 طبيب جديد: د. ${nn1}`, evs: [{ kind: "new_doctor", doctor_id: "", name: nn1, __new: true }] }] : [])] });
  }
  if (m?.__out) m.__out.why = evs?.question || "ما فهمتها";
  const code = "Q" + code3().slice(0, 2);
  const item = { code, at: Date.now(), text: text.slice(0, 600), by, key: m.key ? { remoteJid: m.key.remoteJid, id: m.key.id, participant: m.key.participant || "" } : null, evs: JSON.parse(JSON.stringify(Array.from(evs || []))), ...(owner ? { owner } : {}) };
  const ref = db.doc("bot/pending_clarify");
  await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: [...(c.items || []).filter(i => Date.now() - i.at < 12 * 3600e3), item].slice(-20) }); });
  const sum = describeEvs(evs);
  // (3.5.0) سؤال قصير: الرسالة + السؤال بسطر + اللي فهمته — بدون شرح طويل
  return (owner === "majed" ? t => dmTo(majed, t) : dmAdmin)([
    `🤔 ${by}: «${String(text).replace(/\s*\n\s*/g, " ⏎ ").slice(0, 220)}»  #${code}`,
    evs?.question ? evs.question : (sum ? "" : "وش المقصود؟"),
    sum ? `فهمت:\n${sum}\nصح؟ («صح» / «تجاهل» / أو اكتب المقصود)` : (evs?.question ? "" : "(اسحب الرسالة واكتب المقصود، أو «تجاهل»)"),
  ].filter(Boolean).join("\n"));
}
async function handleClarify(m, text, who = "admin") {
  const say = who === "majed" ? t => dmTo(majed, t) : dmAdmin;
  const ref = db.doc("bot/pending_clarify");
  const items = ((await ref.get()).data()?.items || []).filter(i => Date.now() - i.at < 12 * 3600e3);
  const mine = who === "majed" ? items.filter(i => i.owner === "majed" && !i.report && !i.remove) : items;   // ماجد: بس أسئلة رسايله
  if (!mine.length) return false;
  const ctxi = m.message?.extendedTextMessage?.contextInfo;
  const qt = ctxi?.quotedMessage?.conversation || ctxi?.quotedMessage?.extendedTextMessage?.text || "";
  const code = (/#([QRDSH][A-Z0-9]{2})\b/.exec(qt) || [])[1];
  let it = code ? mine.find(i => i.code === code) : null;
  const n = norm(text);
  if (/^تراجع/.test(n)) return false;
  const qs = mine.filter(i => !i.report && !i.remove);
  if (!it && !qt && qs.length === 1 && Date.now() - qs[0].at < 30 * 60000) it = qs[0];   // سؤال واحد قريب وما سحب رسالة ثانية → رده عليه
  if (!it) return false;
  let evs, how;
  if (it.hours && who !== "majed" && !isQuestion(text) && !/^(لا|تجاهل|خلها|اتركها)(\s|$)/.test(n)) {      // (2.9.13) جواب «من كم لكم دوامه اليوم؟»
    const r = parseHours(text);
    if (!r) { await say("ما فهمت الوقت 🙏 اكتبه كذا: «من 8 الى 4» (أو 8ص - 4م)."); return true; }
    await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) });
    const ev = { doctor_id: it.hours.id, name: it.hours.name, kind: "starts_at", at_min: r[0], until_min: r[1] };
    const cx = { text: (text || "") + "\n" + (it.text || ""), by: it.by + " (دوام اليوم من المسؤول)", rep: [], fix: true, exact: true };
    const done = await apply([ev], cx);
    const bad = done.length ? await verifyApplied([ev], cx).catch(err => [String(err?.message || err)]) : ["ما انطبق"];
    await say(bad.length ? `❌ ما انحفظ: د. ${it.hours.name} اليوم من ${hm(r[0])} لين ${hm(r[1])}${bad[0] ? "\n" + bad[0] : ""}` : `✅ انحفظ وتأكدت منه: د. ${it.hours.name} دوامه اليوم من ${hm(r[0])} لين ${hm(r[1])}\nالموقع والأداة: «دوام اليوم» بهالوقت، وبعده «خلص دوامه اليوم».`);
    return true;
  }
  if (it.opts && who !== "majed") {                                              // خيارات تغيير الدوام: رقم = نطبّق الخيار الجاهز
    const num = parseInt(latin(text).replace(/[^\d]/g, "").slice(0, 1) || "0", 10), o = it.opts[num - 1];
    if (o && /^\s*[0-9٠-٩]\s*[.)\-]?\s*$/.test(text.replace(/[️⃣]/g, ""))) {
      await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) });
      const r = await applyOption(it, o).catch(err => ({ ok: false, why: String(err?.message || err).slice(0, 120) }));
      if (r.none) { await say("تمام، تجاهلتها."); return true; }
      if (r.asked) return true;                                                    // (3.9.5) سؤال ثاني انرسل
      if (!r.ok) { const r2 = await applyOption(it, o).catch(() => r); if (r2.ok) Object.assign(r, r2); }   // محاولة ثانية
      await say(r.ok ? `✅ انحفظ في الجدول وتأكدت منه: ${r.msg || (it.name ? `د. ${it.name} — ${o.label}` : o.label)}` : `❌ ما انحفظ: ${r.msg || (it.name ? `د. ${it.name} — ${o.label}` : o.label)}${r.why ? "\n" + r.why : ""}\nعدّله من صفحة الأطباء.`);
      if (r.ok && it.key?.id) { try { await getSock()?.sendMessage(it.key.remoteJid, { react: { text: "✅", key: { ...it.key, participant: it.key.participant || undefined } } }); } catch {} }
      return true;
    }
  }
  if (it.remove) {
    if (saidYesRemove(n)) {
      closeRemoveQ(it.code);
      await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) });
      if (it.remove.from && it.remove.from > nowR().iso) { await db.doc("board/bawadi_plan").set({ items: FieldValue.arrayUnion({ id: uid(), date: it.remove.from, doctorId: it.remove.id, kind: "remove_doctor", by: "المسؤول" }) }, { merge: true }); await say(`تمام، بشيل د. ${it.remove.name} من الجدول يوم ${it.remove.from.split("-").reverse().slice(0, 2).join("/")}.`); }
      else { const nm = await removeDoctor(it.remove.id, "البوت (موافقة المسؤول)"); await say(nm ? `✅ شلت د. ${nm} من الجدول نهائياً. (لو غلط اكتب «رجّع د. ${nm} للجدول»)` : "ما لقيته في الجدول."); }
      return true;
    }
    if (saidKeep(n)) { closeRemoveQ(it.code); await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) }); await say(`تمام، د. ${it.remove.name} باقي في الجدول.`); return true; }
  }
  if (it.report && /^(صح|صحيح|تمام|اوكي|ok|👍)(\s|$)/.test(n)) { await say("👍"); return true; }
  const dayAns = /^(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه)$|^(اليوم|بكره|بكرا|غدا)$/.test(n.trim());   // جواب «أي يوم؟» بكلمة وحدة
  if (dayAns && it.evs?.length) { const tt = nowR(), day = /^(اليوم)$/.test(n.trim()) ? tt.iso : (dayOf(text) || tt.iso); evs = it.evs.map(e => ({ ...e, date: day })); how = "ليوم " + DAYN[new Date(day + "T12:00:00Z").getUTCDay()] + " " + day.split("-").reverse().slice(0, 2).join("/"); }
  else if (/^(صح|صحيح|ايوه|ايوا|نعم|اي|ايه|تمام|اوكي|ok|طبق|طبقها)(\s|$)/.test(n) && it.evs?.length) { evs = it.evs; how = "زي ما فهمتها"; }
  else if (/^(لا|تجاهل|خلها|اتركها|ولا شي|ولاشي)(\s|$)/.test(n) && n.split(" ").length <= 3) { await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) }); if (!it.report) addFix({ said: it.text, right: "ولا شي — تتجاهلها بدون سؤال", src: "قروب" }); await say("تمام، تجاهلتها."); return true; }
  else if ((() => { const x = explicitShift(text, qt || it.text); return x ? (it.__x = x) : null; })()) {   // (2.10.0) ماجد بعد، ويوم جاي بعد (أكرامي 7/11 انحفظ على الأحد بالغلط)
    await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) });
    await applyExplicit(it.__x, who === "majed" ? (it.by || "ماجد") + " (تصحيح ماجد)" : "أنس", say); delete it.__x; return true;
  }
  else if (who !== "majed" && isQuestion(text)) {                                 // (2.9.13) سؤال على التقرير («متى دوامه؟») → نجاوب بس، ما نغيّر شي
    return adminAssist(m, text, { quoted: qt || it.text, answerOnly: true });
  }
  else {
    evs = await aiParse(`تصحيح من ${who === "majed" ? "كاتب الرسالة" : "المسؤول"} على رسالة القروب «${it.text}»:\n${text}`, it.text); if (evs == null) evs = ruleParse(text, it.text); how = "حسب كلامك";
    if (!evs.length) { await say("ما فهمت تصحيحك 🙏 اكتبها بشكل أوضح (اسم الطبيب + وش صار + الوقت)."); return true; }
  }
  await db.doc("bot/pending_clarify").set({ items: items.filter(i => i.code !== it.code) });
  const cctx = { text: (text || "") + "\n" + (it.text || ""), by: it.by + (who === "majed" ? " (تصحيح ماجد)" : " (تصحيح)"), rep: [], fix: true, fixText: text || "" };
  const applied = await apply(evs, cctx);
  if (applied.length && how === "حسب كلامك") learnAliases(it.evs, evs).catch(e => log.warn({ err: String(e?.message || e) }, "تعلّم الاسم"));
  const real = applied.filter(a => a !== "known");
  const bad = real.length ? await verifyApplied(evs, cctx).catch(err => [String(err?.message || err)]) : [];
  if (!real.length) { await say("ما انطبق شي — تأكد من اسم الطبيب ووش يتغيّر."); return true; }
  if (bad.length) { await say(`❌ طبّقتها بس ما لقيتها محفوظة في الموقع: ${bad.join("، ")}\nأرسلها مرة ثانية أو عدّلها من صفحة الأطباء.`); return true; }
  addFix({ said: it.text, right: how === "حسب كلامك" ? text : describeEvs(evs).replace(/\n/g, " ؛ "), src: "قروب" });      // (3.5.0) نفس الصيغة بعدين = نفس المقصود بدون سؤال
  await say(`✅ طبّقتها ${how} وتأكدت إنها انحفظت:\n${cctx.rep.length ? cctx.rep.join("\n") : describeEvs(evs)}`);
  if (it.key?.id) { try { await getSock()?.sendMessage(it.key.remoteJid, { react: { text: "✅", key: { ...it.key, participant: it.key.participant || undefined } } }); } catch {} }
  return true;
}

// ماجد رد على سؤال البوت عن رسالته في القروب
export async function handleMajedMessage(m, text) { try { return await handleClarify(m, text, "majed"); } catch (e) { log.warn({ err: String(e?.message || e) }, "تصحيح ماجد"); return false; } }

/* ---------- المسؤول يكتب كلام عادي (سؤال «ليش؟» أو تصحيح بدون ما يسحب رسالة) ---------- */
// سؤال؟ (ينتهي بـ ؟ أو يبدأ بكلمة سؤال) — السؤال ما يتطبّق على الجدول أبداً، نجاوب عليه بس
const isQuestion = t => { const s = String(t || "").trim(), n = norm(s); return /[؟?]\s*$/.test(s) || /^(متى|متي|كم|وش|ايش|اش|شنو|ليش|ليه|لماذا|هل|مين|من وين|وين|كيف|ايه اللي|شو)(\s|$)/.test(n); };
const ASSIST = `أنت بوت قروب استقبال عيادات سابا (فرع البوادي). تكلّم المسؤول (أنس) على الخاص باللهجة السعودية وباختصار.
عندك: آخر رسائلك له (تقارير وش سويت بالجدول)، ورسائل القروب الأصلية، وبيانات الأطباء المذكورين.
- لو يسأل ليش سويت شي أو من وين جبت معلومة: جاوب بصراحة من السياق. لو أخطأت أو اخترعت (مثل وقت مو مكتوب) اعترف بجملة وحدة واقترح التصحيح.
- لو يطلب تصحيح أو يعطيك معلومة: حط الأحداث في events بنفس أنواع القروب (للطبيب المقصود)، و reply يقول وش بتسوي.
- لو يطلب ترجع آخر تعديل: undo = true.
- لا تخترع أوقات أو أرقام ما قالها هو أو ما كانت في الرسالة.`;
async function adminAssist(m, text, opt = {}) {
  const recent = adminLog.filter(x => Date.now() - x.at < 2 * 3600e3);
  const items = ((await db.doc("bot/pending_clarify").get()).data()?.items || []).filter(i => Date.now() - i.at < 3 * 3600e3).slice(-3);
  if (!aiReady() || (!recent.length && !items.length)) { await dmAdmin("أنا معك 👋 لو تبغى تصحّح شي سويته، اسحب رسالتي (رد) واكتب الصح. ولو تبغى ترجع آخر تعديل اكتب «تراجع»."); return true; }
  if (!opt.answerOnly && isQuestion(text)) opt = { ...opt, answerOnly: true };     // سؤال بدون ما يسحب رسالة → نفس الشي: جواب بس
  const names = [...new Set(((opt.quoted || "") + " " + items.map(i => i.text).join(" ") + " " + recent.map(r => r.text).join(" ") + " " + text).match(/د\.?\s*[^\s،,.:]+(\s[^\s،,.:]+)?/g) || [])].slice(0, 6);
  const ds = names.map(nm => matchDoctor(nm.replace(/^د\.?\s*/, ""))).filter(Boolean);
  const info = [...new Set(ds)].map(d => `${d.id} | ${shortName(d.name)} | ${d.dep} | الدوام: ${(d.shifts || []).map(x => hm(x.s) + "-" + hm(x.e)).join(" و ") || "—"} | الأيام: ${(d.workdays || []).map(i => DAYN[i]).join("،")} | كشفية ${d.fee || "—"} | غرفة ${d.room || "—"}`).join("\n");
  const t = nowR();
  const body = {
    systemInstruction: { parts: [{ text: ASSIST + `\nاليوم ${t.iso}. الأنواع: ${KINDS.join(", ")}.\n\nرسائل القروب الأخيرة:\n${items.map(i => "«" + i.text + "»").join("\n") || "—"}\n\nآخر رسائلك للمسؤول:\n${recent.map(r => r.text).join("\n---\n")}\n\nبيانات الأطباء:\n${info || "—"}` }] },
    contents: [{ role: "user", parts: [{ text: (opt.quoted ? `(يرد على رسالتك: «${String(opt.quoted).slice(0, 400)}»)\n` : "") + text + (opt.answerOnly ? `\n\n[هذا سؤال: جاوب من بيانات الأطباء بس — events فاضية و undo = false. اليوم ${DAYN[new Date(nowR().iso + "T12:00:00Z").getUTCDay()]}]` : "") }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 700, responseMimeType: "application/json",
      responseSchema: { type: "OBJECT", properties: { reply: { type: "STRING" }, undo: { type: "BOOLEAN" }, events: { type: "ARRAY", items: { type: "OBJECT", properties: {
        doctor_id: { type: "STRING" }, name: { type: "STRING" }, kind: { type: "STRING", enum: KINDS }, at_time: { type: "STRING" }, until_time: { type: "STRING" }, date: { type: "STRING" },
        start_date: { type: "STRING" }, end_date: { type: "STRING" }, fee: { type: "STRING" }, room: { type: "STRING" }, ext: { type: "STRING" },
        days: { type: "ARRAY", items: { type: "INTEGER" } }, from_time: { type: "STRING" }, to_time: { type: "STRING" } }, required: ["name", "kind"] } } }, required: ["reply"] } },
  };
  const out = await ai({ system: body.systemInstruction.parts[0].text, contents: body.contents, schema: body.generationConfig.responseSchema, temp: 0.2, maxTokens: 1200, timeout: 30000, label: "مساعد القروب", models });   // (3.0.0)
  if (!out) { await dmAdmin("ما قدرت أفهم الحين 🙏 اسحب رسالتي اللي تبغى تصحّحها واكتب الصح."); return true; }
  if (out.undo && !opt.answerOnly) { await restorePrev(); }
  const evs = opt.answerOnly ? [] : (out.events || []).filter(e => KINDS.includes(e.kind) && e.kind !== "none");   // السؤال ما يغيّر شي
  let rep = [];
  // (3.7.0) نفس فحص الحارس: ولا تغيير على طبيب ما انذكر في كلام أنس أو الرسايل اللي يتكلم عنها
  const gEvs = guardOn() ? gateEvents(evs, { text: [text, opt.quoted || "", ...items.map(i => i.text)].join("\n") }) : { evs, dropped: [] };
  if (gEvs.evs.length) { const c = { text: text + "\n" + items.map(i => i.text).join("\n"), by: "أنس (الخاص)", rep: [] }; await apply(gEvs.evs, c); rep = c.rep; }
  if (gEvs.dropped.length) rep.push(...gEvs.dropped.map(x => `⚠️ ما طبّقت: ${x.why} — اكتب اسمه لو هو المقصود`));
  await dmAdmin([String(out.reply || "تمام").slice(0, 600), rep.length ? "\n" + rep.join("\n") : ""].join(""));
  return true;
}

// رد المسؤول على الخاص: «نعم» / «لا» (ولو فيه أكثر من طلب: يرد على الرسالة نفسها أو يكتب الرمز «نعم K7Q»)
export async function handleAdminMessage(m, phone, text) {
  const p = String(phone || "").replace(/^0/, "");
  if (!admins.includes(p)) return false;
  noteDm(text);
  // (3.9.4) تلفونات العيادات: «تلفون عيادة 26 1061» / قائمة / «كم تلفون عيادة 5؟» → بالكود، بدون ذكاء. و«تراجع» بعدها تخصها هي
  { const ciT = m.message?.extendedTextMessage?.contextInfo, qT = ciT?.quotedMessage?.conversation || ciT?.quotedMessage?.extendedTextMessage?.text || "";
    if (!(ciT?.isForwarded || ciT?.forwardingScore > 0)) try {
      const back = /^(تراجع|تراجع عنها|تراجع عنه|الغها|الغيها|رجعها|رجعه)$/.test(norm(text)) && telAt() && (qT ? /^☎️/.test(qT) : telAt() > Math.max(lastUndoAt(), lastAdd?.at || 0) && Date.now() - telAt() < 6 * 3600e3);
      const r = back ? await telUndo() : await telCmd(text, { quoted: qT, lastBot: lastBotText() }); if (r) { noteIn(text); await dmAdmin(r); return true; }
    } catch (e) { log.warn({ err: String(e?.message || e) }, "تلفونات العيادات"); } }
  // (3.8.4) «نعم / لا» رد على سؤال «أضيفه للجدول؟ #…»، و«الغ إضافة د. فلان» → الكود ينفّذ مباشرة (قبل «تراجع» العام: لو آخر شي إضافة طبيب، «تراجع» تخصها هي)
  { const qa = m.message?.extendedTextMessage?.contextInfo?.quotedMessage, qat = qa?.conversation || qa?.extendedTextMessage?.text || "";
    try { if (await newAnswer(text, qat)) return true; } catch (e) { log.warn({ err: String(e?.message || e) }, "رد إضافة الطبيب"); } }
  // (3.7.0) «الحارس / وقف الحارس / شغل الحارس» + «تراجع» عن تغيير محدد (اسحب تقريره) أو عن آخر تغيير
  { const gc = guardCmd(text); if (gc) { await dmAdmin(gc); return true; }
    if (/^تراجع/.test(norm(text)) && guardOn()) {
      const ci9 = m.message?.extendedTextMessage?.contextInfo, qt9 = ci9?.quotedMessage?.conversation || ci9?.quotedMessage?.extendedTextMessage?.text || "";
      const uc = undoCodeIn(qt9) || (!qt9 ? lastUndo() : "");
      if (uc) {
        const r = await guardUndo(uc).catch(e => ({ ok: false, why: String(e?.message || e).slice(0, 120) }));
        const now9 = r.ok ? await readSaved(r.ids || [], []).catch(() => []) : [];
        await dmAdmin(r.ok ? [`↩️ تراجعت — ${r.names.join("، ")}: رجع مثل ما كان قبل التغيير${r.did.length ? " (" + r.did.join(" + ") + ")" : " (ما لقيت شي متغيّر)"}.`, now9.length ? "المحفوظ الآن:\n" + now9.join("\n") : ""].filter(Boolean).join("\n") : `⚠️ ما تراجعت: ${r.why}`);
        return true;
      }
    } }
  { const uc = uCmd(text); if (uc) { await dmAdmin(uc); return true; } }              // (3.8.0) «الفهم الجديد» / «شغل الفهم الجديد» / «اختبار الفهم» / «الأسئلة لي»
  // (3.8.0) جواب أنس على سؤال البوت بالكتابة (بدل الضغط على التصويت)
  { const ciA = m.message?.extendedTextMessage?.contextInfo, qtA = ciA?.quotedMessage?.conversation || ciA?.quotedMessage?.extendedTextMessage?.text || ciA?.quotedMessage?.pollCreationMessage?.name || ciA?.quotedMessage?.pollCreationMessageV3?.name || "";
    let ans = guardOn() && !(ciA?.isForwarded || ciA?.forwardingScore > 0) ? pickAnswer(text, qtA) : null;
    // (3.9.5) سؤال جدول («حق مين؟» / «ثابت ولا لتاريخ معين؟») انسأل بعد سؤال الحارس → الجواب المكتوب بدون سحب («1» / «تجاهل») له هو، مو للأقدم
    if (ans && !qtA && ((await db.doc("bot/pending_clarify").get().catch(() => null))?.data()?.items || []).some(i => i.week && i.at > ans.p.at)) ans = null;
    if (ans?.opt) { await onGuardVote(ans.opt, { id: ans.p.id }, { say: t => dmAdmin(t) }); return true; }
    if (ans?.write && !isQuestion(text)) {
      const r = await reprocess({ text, quoted: ans.p.text, by: ans.p.by, key: ans.p.key }).catch(e => ({ ok: false, why: String(e?.message || e).slice(0, 120) }));
      if (r.ok) { closePend(ans.p.id); await dmAdmin("✅ تم، انحفظت."); return true; }   // ما انفهمت كتوضيح → تكمل للذكاء في الخاص تحت مع كل السياق
    } }
  if (MENU_RE.test(text || "")) { await sendMenu(m.key.remoteJid).catch(e => log.warn({ err: String(e?.message || e) }, "القائمة")); return true; }   // (3.0.0)
  // (3.7.2) «نعم / لا» رد على سؤال البوت «أشيله من الجدول؟ #D..» → الكود ينفّذ مباشرة وما يمر على الذكاء (26/12: الذكاء قال «بشيله» وانحفظ «في فرع فرع»)
  { const ciR = m.message?.extendedTextMessage?.contextInfo, qtR = ciR?.quotedMessage?.conversation || ciR?.quotedMessage?.extendedTextMessage?.text || "", nR = norm(text);
    if (/#D[A-Z0-9]{2}(?![A-Z0-9])/.test(qtR) && /شيله من الجدول/.test(qtR) && nR.split(" ").length <= 6 && (saidYesRemove(nR) || saidKeep(nR))) {
      try { if (await handleClarify(m, text)) return true; } catch (e) { log.warn({ err: String(e?.message || e) }, "رد سؤال الشيل"); }
    } }
  // (2.10.0) أي رسالة من أنس (رد، محوّلة، كلام عادي) → الذكاء مع كل السياق. لو الذكاء ما رد نكمل بالطريقة القديمة تحت
  { const ci0 = m.message?.extendedTextMessage?.contextInfo || {};
    try { if (await brainHandle(m, text, { forwarded: !!(ci0.isForwarded || ci0.forwardingScore > 0) })) return true; }
    catch (e) { log.warn({ err: String(e?.message || e) }, "الذكاء في الخاص"); } }
  { const n0 = norm(text);
    if (/^(وقف|اوقف|طفي|سكر) (ال)?تقارير/.test(n0)) { reportsOn = false; db.doc("bot/prefs").set({ reports: false }, { merge: true }).catch(() => {}); await dmAdmin("تمام، وقفت تقارير القروب. لو تبغاها رجّعها بـ «شغل التقارير»."); return true; }
    if (/^(شغل|رجع|فعل) (ال)?تقارير/.test(n0)) { reportsOn = true; db.doc("bot/prefs").set({ reports: true }, { merge: true }).catch(() => {}); await dmAdmin("تمام، رجعت تقارير القروب ✅"); return true; } }
  // (2.9.14) رسالة محوّلة من القروب → نعاملها كأنها انكتبت في القروب
  const ci = m.message?.extendedTextMessage?.contextInfo || {};
  if (ci.isForwarded || ci.forwardingScore > 0) {
    await handleGroupMessage({ ...m, pushName: "أنس (محوّلة)", __fwd: true, message: { conversation: text } });
    return true;
  }
  try { if (await handleClarify(m, text)) return true; } catch (e) { log.warn({ err: String(e?.message || e) }, "تصحيح المسؤول"); }
  { const x = explicitShift(text); if (x?.today) { await applyExplicit(x, "أنس", dmAdmin); return true; } }
  const n = norm(text);
  const yes = /^(نعم|ايوه|ايوا|اي|ايه|اضف|اضفه|ضيف|ضيفه|ضيفها|موافق|تمام|اوكي|ok|1)(?:\s|$)/.test(n) || /^(👍|✅)/.test(text);
  const no = (/^(لا|تجاهل|الغ|الغيه|لاتضيف|لا تضيف|2)(?:\s|$)/.test(n) && n.split(" ").length <= 3) || /^❌/.test(text);   // (2.9.14) «لا اليوم دوامه…» = تصحيح، مو رفض
  const undo = /^تراجع/.test(n);
  if (!yes && !no && !undo) return adminAssist(m, text);
  if (undo) { await restorePrev(); return true; }
  const q = m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  const qt = q?.conversation || q?.extendedTextMessage?.text || "";
  const code = (/#([A-Z0-9]{3})\b/.exec(qt) || /\b([A-Z0-9]{3})\s*$/.exec(latin(text).toUpperCase()) || [])[1];
  const ref = db.doc("bot/pending_doctors");
  const c = (await ref.get()).data() || {}, items = (c.items || []).filter(i => Date.now() - i.at < 7 * DAY);
  if (!items.length) return adminAssist(m, text);
  const it = code ? items.find(i => i.code === code) : items.length === 1 ? items[0] : null;
  if (!it) { await dmAdmin(`عندي ${items.length} أطباء ينتظرون: ${items.map(i => "د. " + i.name + " #" + i.code).join("، ")}\nرد على رسالة الطبيب نفسها بـ «نعم» أو «لا».`); return true; }
  await decideNew(it, text, no);
  return true;
}
/** ينفّذ جواب «أضيفه؟»: ما ينشال من الانتظار إلا بعد ما ينحفظ فعلاً */
async function decideNew(it, text, no) {
  const drop = () => db.runTransaction(async tx => { const ref = db.doc("bot/pending_doctors"), c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: (c.items || []).filter(i => i.code !== it.code) }); });
  if (no) { await drop(); await dmAdmin(`تمام، تجاهلت د. ${it.name}.`); return; }
  const it2 = freshItem(it), x = extrasIn(text), dq = /(?:^|\s)(?:قسم|بقسم|في قسم)\s+(.{2,30})$/.exec(norm(text)), dp = dq && findDep(dq[1].replace(/\s(غرفه|تحويله|كشفيه).*$/, ""));
  for (const k of ["room", "ext", "fee"]) if (x[k]) it2[k] = x[k];
  if (dp) { it2.dept = dp.name; it2.depId = dp.id; }
  const r = await approveNew(it2, "البوت (موافقة المسؤول)"); if (r.ok) await drop();
  await dmAdmin(newSaid(r));
}
const ADD_YES = /^(نعم|ايوه|ايوا|اي|ايه|اضف|اضفه|اضفها|ضيف|ضيفه|ضيفها|موافق|تمام|اوكي|ok|طيب|زين|صح)(?:\s|$)/, ADD_NO = /^(لا|لاء|تجاهل|تجاهله|تجاهلها|لا تضيفه|لا تضيفها|لا تضيف|مو)(?:\s|$)/;
async function newAnswer(text, qt) {
  const n = norm(text), un = /^(?:الغ|الغي|الغاء|كنسل|شيل|احذف|لا تضيف)\s+(?:اضافه\s+)?(?:ال)?(?:د|دكتور|دكتوره|طبيب|طبيبه)\s+(.{3,40})$/.exec(n);
  if (un && (/اضاف|لا تضيف/.test(n) || !strictFind(un[1])) && plannedAdds(un[1]).length === 1) { const p = plannedAdds(un[1])[0], k = await cancelAdd(p.doc.name); await dmAdmin(k ? `✅ لغيت إضافة د. ${p.doc.name} — ما راح ينزل في الجدول ${dayAr(p.date)}.` : "❌ ما قدرت ألغيها — جرّب مرة ثانية."); return true; }
  if (lastAdd && /^(تراجع|تراجع عنها|تراجع عنه|الغها|الغيها|رجعها)$/.test(n) && Date.now() - lastAdd.at < 6 * 3600e3 && lastAdd.at > lastUndoAt() && (!qt || norm(qt).includes(norm(lastAdd.name))) && plannedAdds(lastAdd.name).some(i => i.id === lastAdd.id)) {
    const L = lastAdd, ref = db.doc("board/bawadi_plan"); lastAdd = null;
    await db.runTransaction(async tx => { const c = (await tx.get(ref)).data() || {}; tx.set(ref, { ...c, items: [...(c.items || []).filter(i => i.id !== L.id), ...(L.before ? [L.before] : [])], at: Date.now() }); });
    const left = ((await ref.get()).data()?.items || []).some(i => i.id === L.id);
    await dmAdmin(left ? "❌ ما قدرت أتراجع — جرّب مرة ثانية." : L.before ? `↩️ رجّعت بيانات د. ${L.name} مثل قبل آخر تعديل (ينزل في الجدول ${dayAr(L.before.date)}).` : `↩️ تراجعت: لغيت إضافة د. ${L.name}.`); return true;
  }
  const code = /أضيفه للجدول؟/.test(qt) && (/#([A-Z0-9]{3})(?![A-Z0-9])/.exec(qt) || [])[1]; if (!code) return false;
  const yes = ADD_YES.test(n) || /^(👍|✅)/.test(text), no = ADD_NO.test(n) && n.split(" ").length <= 3; if (!yes && !no) return false;
  // «نعم بس دوامه من 2 لين 10» فيها تعديل غير الغرفة/التحويلة/الكشفية/القسم → للذكاء يفهمها كاملة
  const rest = n.replace(ADD_YES, " ").replace(/و?(ال|ب)?(غرفه|غرفته|غرفتها|تحويله|تحويلته|تحويلتها|كشفيه|كشفيته|كشفيتها)\s*(رقم\s*)?\d+/g, " ").replace(/(^|\s)(في\s+|ب)?قسم\s+.{2,30}$/, " ").replace(/(^|\s)(للجدول|الجدول|في|الدكتور|د|شكرا|الله|يعطيك|العافيه)(?=\s|$)/g, " ").trim();
  if (yes && rest && !norm(qt).includes(rest)) return false;
  const it = ((await db.doc("bot/pending_doctors").get()).data()?.items || []).find(i => i.code === code && Date.now() - i.at < 7 * DAY);
  if (!it) { await dmAdmin("هذا السؤال انتهى أو انحل قبل."); return true; }
  await decideNew(it, text, no); return true;
}
// طبيب جديد في الجدول (موافقة المسؤول) → اسم القسم، أو "exists"، أو "" لو ما انضاف
async function addDoctor(it, by) {
  let added = "";
  await db.runTransaction(async tx => {
    const bref = db.doc("board/bawadi"), prev = db.doc("board/bawadi_prev"), cur = (await tx.get(bref)).data(); if (!cur) return;
    const next = structuredClone(cur);
    if (next.departments.flatMap(x => x.doctors || []).some(x => norm(shortName(x.name)) === norm(it.name))) { added = "exists"; return; }
    let dep = next.departments.find(x => x.id === it.depId);
    if (!dep) { dep = { id: uid().slice(0, 7), name: it.dept || "أخرى", floor: "G", notes: "", doctors: [] }; next.departments.push(dep); }
    (dep.doctors ||= []).push({ id: it.id || uid().slice(0, 7), name: fullName(it.name, it.spec), code: "", ext: it.ext || "", room: it.room || "", fee: it.fee || "",
      workdays: (it.days || []).length ? it.days : [0, 1, 2, 3, 4, 6], shifts: it.shifts || [] });
    next.log = [{ at: Date.now(), by, what: `طبيب جديد: د. ${it.name}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "طبيب جديد" }); tx.set(bref, next);
    added = dep.name;
  });
  return added;
}
async function restorePrev(quiet = false) {
  const prev = (await db.doc("board/bawadi_prev").get()).data();
  if (!prev?.departments?.length) { if (!quiet) await dmAdmin("ما فيه نسخة سابقة أرجع لها."); return false; }
  const { savedAt, replacedBy, ...data } = prev;
  const cur = (await db.doc("board/bawadi").get()).data();
  await db.doc("board/bawadi").set({ ...data, log: [{ at: Date.now(), by: "البوت (المسؤول)", what: "تراجع عن آخر تعديل: " + (replacedBy || "") }, ...(cur?.log || [])].slice(0, 60), updatedAt: Date.now(), updatedBy: "البوت" });
  if (cur) await db.doc("board/bawadi_prev").set({ ...cur, savedAt: Date.now(), replacedBy: "تراجع" });
  if (!quiet) await dmAdmin(`↩️ رجّعت الجدول للنسخة اللي قبل: ${replacedBy || "آخر تعديل"}.`);
  return true;
}

// المجدول («9:45 وقف له») يتنفذ في وقته
async function runScheduled() {
  const t = nowR();
  if (!today || today.date !== t.iso || !(today.scheduled || []).some(s => s.min <= t.m)) return;
  try {
    await db.runTransaction(async tx => {
      const ref = db.doc("board/bawadi_today"), cur = (await tx.get(ref)).data();
      if (!cur || cur.date !== t.iso) return;
      const due = cur.scheduled.filter(s => s.min <= t.m); if (!due.length) return;
      cur.scheduled = cur.scheduled.filter(s => s.min > t.m);
      for (const s of due) {
        const d = docs().find(x => x.id === s.key), prev = cur.st[s.key];
        if (s.kind === "off") {                                            // خلص دوامه اليوم (دوام يوم معيّن) — بدون تنبيه
          cur.st[s.key] = { kind: "absent", off: true, at: Date.now(), by: s.by, ...(s.exp ? { exp: s.exp } : {}) };
          continue;
        }
        if (s.kind === "appt") {
          cur.st[s.key] = { kind: "appt", at: Date.now(), by: s.by, ...(prev?.until != null ? { until: prev.until, from: prev.from } : {}) };
          cur.events.push({ id: uid(), at: Date.now(), kind: "appointments_only", doctorId: d?.id || "", name: s.name, dep: s.dep, room: d?.room || "", ext: d?.ext || "", info: "من الحين مواعيد فقط — لا تدخّلون انتظار", title: "📅 مواعيد فقط", color: "orange", by: s.by });
          continue;
        }
        cur.st[s.key] = { kind: "stop", at: Date.now(), by: s.by };
        cur.events.push({ id: uid(), at: Date.now(), kind: "stop", doctorId: d?.id || "", name: s.name, dep: s.dep, room: d?.room || "", ext: d?.ext || "", info: "", title: "⛔ وقف استقبال الحالات", color: "red", by: s.by });
      }
      cur.events = cur.events.slice(-40);
      stampExp(cur);
      tx.set(ref, cur);
    });
  } catch (e) { log.warn({ err: String(e?.message || e) }, "مجدول القروب"); }
}

async function findGroup() {
  try {
    const all = await getSock()?.groupFetchAllParticipating(); if (!all) return "";
    for (const [jid, g] of Object.entries(all)) { subjects.set(jid, g.subject || ""); if (await isOurGroup(jid)) return jid; }
  } catch {}
  return "";
}

/* ---------- (3.8.4) إعلان طبيب جديد ----------
   الرسالة نفسها هي المرجع: «سوف يباشر الدكتور فلان الفلاني أخصائي…» واسمه مو في الجدول = طبيب جديد، حتى لو الذكاء قراها «رجوع من إجازة» أو ما طلّع شي */
const onBoardName = n => docs().some(d => sameName(cleanName(n).name, d));
function asNew(evs, text) {
  const A = announce(text, { today: nowR().iso, known: onBoardName }); if (!A?.strong) return evs;
  const named = new Set(namedIn(text, docs()).map(d => d.id)), mine = Array.from(evs || []).find(e => !e.doctor_id && e.kind === "new_doctor") || {};
  return [...Array.from(evs || []).filter(e => e.doctor_id && named.has(e.doctor_id)), { ...mine, doctor_id: "", kind: "new_doctor", name: A.name, dept: A.dept || mine.dept || "", start_date: A.start || mine.start_date || "" }];
}

/** (3.8.4) «ريم بدل هند اليوم بس»: ريم انحفظ لها شفت هند → هند «غير متواجد» (أو يبقى لها باقي دوامها)، لو ما انكتب عنها شي ثاني */
function goneFix(evs, text) {
  if (!Array.isArray(evs) || !evs.length || !coverSaid(text)) return evs;
  const t = nowR(), idsIn = s => { const w = String(s).split(/\s+/).filter(Boolean), o = []; for (let k = 1; k <= w.length; k++) for (const d of namedIn(w.slice(0, k).join(" "), docs())) if (!o.includes(d.id)) o.push(d.id); return o; };
  for (const p of coverPairs(text, idsIn)) {
    const e = evs.find(e => e.doctor_id === p.sub && e.kind === "starts_at"), d = docs().find(x => x.id === p.abs); if (!e || !d || evs.some(x => x.doctor_id === p.abs)) continue;
    const on = e.date || t.iso, wd = new Date(on + "T12:00:00Z").getUTCDay(), a = e.at_min ?? toMin(e.at_time), u = e.until_min ?? toMin(e.until_time);
    if (!(d.workdays || []).includes(wd) || (board.vacations || []).some(v => v.doctorId === d.id && v.start <= on && (!v.end || v.end >= on)) || (on === t.iso && today?.date === t.iso && today.st?.[d.id]?.kind === "absent")) continue;
    const R = a == null || u == null ? null : coverRest(shiftsOn(d, wd), [{ s: a, e: u }]); if (!R) continue;
    evs.push({ doctor_id: d.id, name: shortName(d.name), date: e.date || "", ...(R === "all" ? { kind: "absent_today" } : { kind: "starts_at", __exact: true, at_time: hhmm(R.s), until_time: hhmm(R.e), at_min: R.s, until_min: R.e }) });
  }
  return evs;
}

/* ---------- الرسالة الواردة من القروب ---------- */
async function isOurGroup(jid) {
  if (groupJid) return jid === groupJid;
  if (!subjects.has(jid)) { try { subjects.set(jid, (await getSock()?.groupMetadata(jid))?.subject || ""); } catch { subjects.set(jid, ""); } }
  if (subjKey(subjects.get(jid)) === subjKey(GROUP_NAME) || subjKey(subjects.get(jid)).includes(subjKey(GROUP_NAME))) {
    groupJid = jid;
    db.doc("bot/status").set({ group: { jid, name: subjects.get(jid), at: Date.now() } }, { merge: true }).catch(() => {});
    log.info({ jid, name: subjects.get(jid) }, "لقيت قروب الاستقبال");
    return true;
  }
  return false;
}

const done = new Set();
// (3.8.0) رسالة رسالة بالترتيب: كانت رسالة أقدم (ذكاؤها أبطأ) تنحفظ بعد الأحدث وتغلبها. رسالة علقت أكثر من دقيقتين ونص ما توقف اللي بعدها
let gQueue = Promise.resolve();
export function handleGroupMessage(m) {
  const run = () => { let tm; return Promise.race([handleGroupOne(m), new Promise(r => { tm = setTimeout(() => { log.warn("رسالة قروب علقت — كملت اللي بعدها"); r(); }, 150000); tm.unref?.(); })]).finally(() => clearTimeout(tm)); };
  const p = gQueue.then(run); gQueue = p.catch(() => {}); return p;
}
async function handleGroupOne(m) {
  await groupOld(m);
  if (m.__sh) shadowRead(m).catch(e => log.warn({ err: String(e?.message || e) }, "الفهم الجديد: المراقبة"));   // بعد ما يخلص الحالي، وما يعطّل اللي بعدها
}
async function groupOld(m) {
  const jid = m.key?.remoteJid || "";
  if (m.key?.id) { if (done.has(m.key.id)) return; done.add(m.key.id); if (done.size > 2000) done.clear(); }
  if (!m.__fwd && !(await isOurGroup(jid))) return;
  if (!m.__fwd && !can("GROUP_INFO", "schedule")) return;                       // (2.20.0) خانة قروب الإنفورميشن
  const msg = m.message || {};
  if (msg.protocolMessage || msg.editedMessage || msg.reactionMessage) return;
  const text = (msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || "").trim();
  if (!text || norm(text).replace(/\s/g, "").length < 2) return;           // «.» وأشباهها
  const q = msg.extendedTextMessage?.contextInfo?.quotedMessage;
  const quoted = (q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || "").trim();
  if (!board) { log.warn("جدول الأطباء مو جاهز — تجاهلت رسالة القروب"); return; }
  const by = m.pushName || "القروب";
  // (3.5.0) نفس الكلام أرسله أنس للبوت في الخاص قبل شوي → انطبق من هناك، ما نطبّقه مرتين ولا نسأل عنه
  if (!m.__fwd && sameAsDm(text)) { noteGroup(by, text, "نفس اللي كتبه أنس في الخاص قبل شوي — ما كررتها"); const an = announce(text, { today: nowR().iso }); if (!an?.strong || onBoardName(an.name)) await reactKey(m.key); return; }   // (3.8.4) إعلان طبيب لسى ما نزل → بدون ✅
  // (3.5.0) رسالة تكملة بدون اسم طبيب («يستقبل انتظار ومواعيد») بعد رسالة لنفس الكاتب قبل ٣ دقايق فيها طبيب → نفس الطبيب
  let q2 = quoted;
  { const sk = m.key?.participant || m.key?.participantAlt || by, p = lastBy.get(sk);
    if (!q2 && p && Date.now() - p.at < 180000 && onlyStatus(text) && fuzzyPick(p.text)) q2 = p.text;
    lastBy.set(sk, { at: Date.now(), text }); if (lastBy.size > 60) lastBy.delete(lastBy.keys().next().value); }
  const atMs = m.messageTimestamp ? Number(m.messageTimestamp) * 1000 : Date.now();
  const rk = m.__reactKey || m.key;                                               // (3.7.0) ✅ على رسالة القروب الأصلية (حتى لو التوضيح جا من كاتبها بالخاص)
  const react = async () => { try { if (rk?.id) await getSock()?.sendMessage(rk.remoteJid || jid, { react: { text: "✅", key: rk } }); } catch {} };
  // (3.8.0) القارئ الجديد: «شغال» = هو اللي يقرا ويحفظ (الذكاء ما رد → نكمل تحت) · «مراقب» = يقرا بعد الحالي ويسجّل بس
  { const mode = uMode(), at = rAt(atMs), u = { text, q2, by, atMs, react, state: { board, today, iso: at.iso, m: at.m } };
    if (mode === "new" && await readGroupNew(m, u)) return;
    if (mode === "shadow" && !m.__fwd && !m.__guardReply) m.__sh = u; }
  const fixAll = (x, tx, qq) => quietFix(spanFix(hoursFix(weekFix(fixEvents(x, tx, qq, by), tx, qq), tx, atMs), tx), tx, qq);
  const readEvs = async strong => { let x = await aiParse(text, q2, by, { strong }); if (x == null) { if (strong) return null; x = ruleParse(text, q2); } return goneFix(asNew(fixAll(x, text, q2), text), text); };
  let evs = await readEvs(false);
  // (3.7.0) الحارس — الفحص الأول (كود): الطبيب لازم مذكور في الرسالة نفسها. طبيب ما انذكر أو رسالة ما انفهمت → قراءة ثانية بالموديل الأقوى قبل أي سؤال
  const GON = guardOn(), glog = (res, k, o = {}) => { m.__k = k; if (GON) logMsg({ by, text, res, k, ...o }); };
  const who = to => to === "author" ? "كاتب الرسالة" : "أنس", ASKEE = GON && askWriter() ? "كاتب الرسالة" : "أنس";   // (3.8.0) كل الأسئلة لأنس لين يقول غير كذا
  m.__q2 = q2;
  let G = null;
  if (GON) {
    const self = fuzzyPick(by), gate = x => gateEvents(x, { text, quoted: q2, by, selfId: self?.id || "" });
    G = gate(evs);
    if ((G.dropped.length || evs.unclear) && strongReady() && reviewMode() !== "off") {
      const e2 = await readEvs(true).catch(() => null);
      if (e2 && !e2.unclear) { const G2 = gate(e2); if (!G2.dropped.length) { G = G2; G.reread = true; } }
    }
    if (G.dropped.length) { gstat("blocked", G.dropped.length); log.warn({ text: text.slice(0, 80), dropped: G.dropped.map(x => x.why) }, "الحارس: منع تغيير على طبيب ما انذكر في الرسالة"); }
    // (3.8.0) نفس الاسم لأكثر من طبيب: الاسم + التخصص، وبعدها اللي متواجد بالجدول (قاعدة أنس). الاثنين متواجدين → سؤال (مو اختيار الذكاء)
    if (G.amb.length) {
      const at = rAt(atMs), W = world({ board, today, iso: at.iso, m: at.m }), keep = [];
      for (const a of G.amb) {
        const nmA = norm(a.name), bare = e => norm(String(e.name || "").replace(/^(د|دكتور|دكتوره|دكتورة)\.?\s+/, "")), e0 = G.evs.find(e => bare(e) === nmA); if (!e0) continue;
        const r = whoIs({ who: a.name, spec: "", kind: OLD2NEW[e0.kind] || e0.kind, iso: at.iso, m: at.m, day: e0.date || "", start: e0.start_date || "", text }, W.docs.filter(d => a.ids.includes(d.id)), W.env);
        if (r.ok && r.d) { for (const e of G.evs) if (bare(e) === nmA) { e.doctor_id = r.d.id; e.name = shortName(r.d.name); } G.ids = [...new Set(G.evs.map(e => e.doctor_id).filter(Boolean))]; if (r.note) m.__note = `«${a.name}» = د. ${shortName(r.d.name)} (${r.note})`; }
        else keep.push({ ...a, ask: true });
      }
      G.amb = keep;
    }
    if (G.fixed.length) log.warn({ text: text.slice(0, 80), fixed: G.fixed }, "الحارس: صحّح الطبيب من الاسم المكتوب");
    evs = G.evs;
  }
  // البوت مو متأكد → يسأل قبل ما يطبّق شي
  // بعد 12 بالليل «بكرة/غداً» ممكن يقصد اليوم اللي بدأ أو اللي بعده → نسأل بدل ما نخمّن
  { const tn = nowR(), nn = norm(text);
    if (tn.m < 300 && /(^|\s)(غدا|بكره|بكرا|باكر)(\s|$)/.test(nn) && !/بعد (بكره|غد)/.test(nn) && evs.length) {
      const d0 = DAYN[tn.wd], d1 = DAYN[(tn.wd + 1) % 7], f = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
      evs.unclear = true; evs.hard = true; evs.question = `الرسالة بعد 12 بالليل وفيها «بكرة»: تقصد ${d0} ${f(tn.iso)} (اليوم اللي بدأ) ولا ${d1} ${f(isoPlus(tn.iso, 1))}؟ رد باسم اليوم.`;
    } }
  const fromMajed = askWriter() && majed && (await groupSender(m).catch(() => "")) === majed;
  // القروب ما يطلع فيه إلا ✅ (بعد ما نتأكد). ما فهمنا؟ نسأل على الخاص بدون أي إيموجي في القروب
  // (3.5.0) السؤال للضرورة بس: طبيب مو في الجدول، أو تغيير ما قدرنا نحدده. سوالف القروب وتذكير بشي معروف → نسكت (تنكتب في السجل)
  if (!evs.length && evs.quiet) { noteGroup(by, text, evs.quiet); glog(evs.quiet, "quiet"); await react(); if (m.__out) m.__out.ok = true; return; }
  if (!evs.length && !evs.hard) {
    // (3.7.0) القراءة نسبتها لطبيب ما انذكر (كنية أو اسم ما نعرفه) وفيها كلمة حالة → نتأكد من كاتبها: لا نطبّق تخمين ولا نضيّع تحديث
    if (GON && G.dropped.length && STATUS_W.test(norm(text)) && !G.dropped.every(x => dayWordHit(x.doc, text))) {   // (3.7.1) «الخميس الجاي إجازة رسمية» مو عن د. الخميسي
      const de = G.dropped.map(x => ({ ...x.e, doctor_id: x.doc.id, name: shortName(x.doc.name) }));
      if (m.__guardReply) { if (m.__out) m.__out.why = "ما عرفت مين الطبيب المقصود"; return; }
      const to = await askAuthor({ m, text, quoted: q2, by, why: "ما عرفت مين الطبيب المقصود", opts: [{ label: describeEvs(de), evs: de }] });
      noteGroup(by, text, `ما سجّلتها — الطبيب ما انذكر باسم أعرفه: سألت ${who(to)}`); glog(`ما عرفت الطبيب — سألت ${who(to)}`, "asked"); return;
    }
    const who0 = strangerIn(text, []);
    if (who0 && STATUS_W.test(norm(text)) && (fromMajed || admins.length)) { noteGroup(by, text, `«${who0}» مو في الجدول — سألت ${fromMajed ? "ماجد" : ASKEE}`); glog(`«${who0}» مو في الجدول — سألت`, "asked"); await askClarify(m, text, by, Object.assign(evs, { newName: who0, question: `ما لقيت «${nameLike(text, who0)}» في الجدول — مين تقصد؟ (أو «تجاهل»)` }), fromMajed ? "majed" : ""); return; }
    noteGroup(by, text, evs.unclear || evs.unknown ? "ما فيها تغيير واضح لطبيب — تجاهلتها بدون سؤال" : "ما فيها شي عن الأطباء — تجاهلتها"); glog("تجاهلتها — مو عن حالة طبيب", "ignored"); return;
  }
  if (evs.unclear && (fromMajed || admins.length)) {
    // (3.7.0) «بكرة» بعد 12 بالليل: خيارين جاهزين لكاتبها (اليوم اللي بدأ / اللي بعده) بدل سؤال كتابي
    if (GON && evs.hard && !fromMajed && !m.__guardReply && evs.length && evs.every(e => PLAN_KINDS.includes(e.kind))) {
      const tn = nowR(), tm = isoPlus(tn.iso, 1), f = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7), mk = iso => evs.map(e => ({ ...e, date: iso }));
      const to = await askAuthor({ m, text, quoted: q2, by, why: "الرسالة بعد 12 بالليل وفيها «بكرة»", opts: [{ label: `${DAYN[tn.wd]} ${f(tn.iso)} (اليوم اللي بدأ) — ${describeEvs(evs.map(e => ({ ...e, date: "" })))}`, evs: mk(tn.iso) }, { label: `${DAYN[(tn.wd + 1) % 7]} ${f(tm)} — ${describeEvs(evs.map(e => ({ ...e, date: "" })))}`, evs: mk(tm) }] });
      noteGroup(by, text, `«بكرة» بعد 12 بالليل — سألت ${who(to)} أي يوم`); glog(`«بكرة» بعد 12 بالليل — سألت ${who(to)}`, "asked"); return;
    }
    noteGroup(by, text, "ما فهمتها — سألت " + (fromMajed ? "ماجد" : ASKEE) + (evs.question ? ": " + evs.question : "")); glog("ما فهمتها — سألت", "asked"); await askClarify(m, text, by, evs, fromMajed ? "majed" : ""); return;
  }
  if (!evs.length) { noteGroup(by, text, "ما فيها شي عن الأطباء — تجاهلتها"); glog("تجاهلتها — مو عن حالة طبيب", "ignored"); return; }
  // (3.7.0) الحارس — الفحص الثاني: المراجع (موديل أقوى) يقارن الرسالة باللي ناوي البوت يسويه. ما اتفقوا → ما ينحفظ شي وينسأل كاتب الرسالة
  let snap = null, gids = [];
  if (GON) {
    gids = G.ids.length ? G.ids : [...new Set(evs.map(e => e.doctor_id).filter(Boolean))];
    // (3.7.1) الافتراضي «مراقب بس»: التغيير ينحفظ بفحص الكود والمراجع يقول رأيه بعد الحفظ (ما يوقف شي ولا يسأل أحد).
    // الاستثناء: اسم أول لأكثر من طبيب (رشا…) — لازم أحد يحسمها قبل الحفظ حتى في وضع المراقبة.
    const rargs = { text, quoted: q2, by, lines: describeEvs(evs).split("\n"), ids: gids, amb: G.amb, risky: isRisky(evs) || G.fixed.length > 0 || !!G.reread || G.amb.length > 0 };
    const enforce = reviewMode() === "on" || G.amb.length > 0;
    const rv = G.amb.some(a => a.ask) ? { v: "unsure", why: `فيه أكثر من طبيب اسمه «${G.amb[0].name}» ومتواجدين` } : enforce ? await review(rargs) : { v: "none" };
    if (!enforce) m.__shadow = rargs;
    if (rv.v === "wrong" || rv.v === "unsure") {
      const opts = [];
      if (G.amb.length && rv.v === "unsure") {                                     // نفس الاسم الأول لأكثر من طبيب → خيار لكل واحد
        const a0 = G.amb[0], nmA = norm(a0.name), bare = e => norm(String(e.name || "").replace(/^(د|دكتور|دكتوره|دكتورة)\.?\s+/, ""));
        for (const id of a0.ids) { const dd = docs().find(x => x.id === id); if (!dd) continue; const v = evs.map(e => bare(e) === nmA ? { ...e, doctor_id: id, name: shortName(dd.name), dept: dd.dep } : e); opts.push({ label: `${describeEvs(v)} (${dd.dep})`, evs: v }); }
      } else {
        opts.push({ label: describeEvs(evs), evs });
        if (rv.right && !/^ولا شي/.test(norm(rv.right))) {                          // قراءة المراجع = الخيار الثاني (والطبيب لازم مذكور في الرسالة الأصلية)
          const alt = await (async () => { let x = await aiParse(rv.right, "", by); if (x == null) x = ruleParse(rv.right, ""); x = fixAll(x, rv.right, ""); if (!x.length || x.unclear) return null; const g = gateEvents(x, { text, quoted: q2, by }); return g.dropped.length ? null : g.evs; })().catch(() => null);
          if (alt?.length) opts.push({ label: describeEvs(alt), evs: alt });
        }
      }
      const why = rv.why || (rv.v === "unsure" ? "الرسالة تحتمل أكثر من معنى" : "المراجعة الثانية ما اتفقت مع القراءة الأولى");
      if (m.__guardReply) { if (m.__out) m.__out.why = why; glog("ما سجّلتها بعد التوضيح: " + why, "asked"); return; }
      const to = await askAuthor({ m, text, quoted: q2, by, why, opts });
      noteGroup(by, text, `ما سجّلتها — ${why}: سألت ${who(to)}`); glog(`ما سجّلتها (${why}) — سألت ${who(to)}`, "asked"); return;
    }
    snap = await snapshotFresh(gids);
  }
  const ctx = { text, by, rep: [], m, q2, assumed: evs.assumed || [] };
  m.__did = JSON.parse(JSON.stringify(Array.from(evs)));                            // (3.8.0) للمقارنة مع القارئ الجديد (apply يغيّر الأحداث)
  let applied;
  try { applied = await apply(evs, ctx); }
  catch (err) {
    log.error({ err: String(err?.message || err), text: text.slice(0, 80) }, "رسالة القروب ما انطبقت");
    noteGroup(by, text, "❌ خطأ وما انطبقت: " + String(err?.message || err).slice(0, 100)); glog("❌ خطأ وما انطبقت", "error"); if (m.__out) m.__out.why = "صار خطأ في الحفظ";
    await dmAdmin(`❌ رسالة ${by} ما انطبقت على الجدول (صار خطأ):\n«${text.slice(0, 200)}»\n${String(err?.message || err).slice(0, 160)}\n\nطبّقها من صفحة الأطباء أو أرسلها مرة ثانية.`).catch(() => {});
    return;
  }
  log.info({ text: text.slice(0, 80), applied }, "قروب الاستقبال");
  if (!applied.length) {
    const who0 = strangerIn(text, evs);
    if (ctx.rep.length || !who0) { const w0 = "ما انطبق منها شي" + (ctx.rep.length ? ": " + ctx.rep.join(" | ").replace(/\n\s*/g, " ") : " — تجاهلتها بدون سؤال"); noteGroup(by, text, w0); glog(w0, "none"); if (m.__out) m.__out.why = "ما انطبق منها شي"; if (ctx.rep.length) reportToAdmin(by, text, ctx.rep, ctx.assumed).catch(() => {}); return; }
    noteGroup(by, text, `«${who0}» مو في الجدول — سألت ${ASKEE}`); glog(`«${who0}» مو في الجدول — سألت`, "asked"); if (admins.length) await askClarify(m, text, by, Object.assign(evs, { newName: who0, question: `ما لقيت «${nameLike(text, who0)}» في الجدول — مين تقصد؟ (أو «تجاهل»)` })); return;
  }
  if (applied.every(a => a === "known")) { noteGroup(by, text, "الطبيب معروف وما فيه شي يتغيّر — تجاهلتها بدون سؤال"); glog("معروف وما تغيّر شي", "known"); await react(); if (m.__out) m.__out.ok = true; return; }
  if (applied.every(a => a === "asked")) { if (ctx.rep.length && ctx.rep.every(x => /^(🆕|ℹ️)/.test(x))) { noteGroup(by, text, ctx.rep.join(" | ")); glog(ctx.rep.join(" | "), "asked"); if (m.__out) m.__out.asked = true; return; }   // (3.8.4) طبيب جديد ينتظر موافقة أنس — ما نحط ✅ لين ينضاف فعلاً
    noteGroup(by, text, (GON ? `تغيير دائم — يتحدد من نص الرسالة أو من ${ASKEE}: ` : "تغيير دائم — أرسلت لأنس خيارات: ") + ctx.rep.join(" | ")); glog(`تغيير دائم له أكثر من معنى — يتحدد من الرسالة أو ${ASKEE}`, "asked"); if (m.__out) m.__out.asked = true; return; }   // ✅ بعد ما يتحدد
  // نتأكد من القاعدة إن اللي طبّقناه انحفظ فعلاً، وبعدها بس ✅
  const bad = await verifyApplied(evs, ctx).catch(err => [String(err?.message || err)]);
  if (bad.length) { noteGroup(by, text, "❌ ما انحفظت كاملة: " + bad.join("، ")); glog("❌ ما انحفظت كاملة: " + bad.join("، "), "error"); if (m.__out) m.__out.why = "ما انحفظت كاملة"; await dmAdmin(`❌ رسالة ${by} ما انحفظت كاملة:\n«${text.slice(0, 200)}»\nاللي ما لقيته في الموقع: ${bad.join("، ")}\n\nأرسلها مرة ثانية أو عدّلها من صفحة الأطباء.`).catch(() => {}); return; }
  const what = ctx.rep.join(" | ").replace(/\n\s*/g, " ") || describeEvs(evs);
  noteGroup(by, text, "✅ انطبقت: " + what);
  // (3.7.0) التقرير لأنس: الرسالة الأصلية + «المحفوظ الآن» مقري من الجدول نفسه + طريقة التراجع
  const rcode = "R" + code3().slice(0, 2);
  let saved = null;
  if (GON) { saved = await readSaved(gids, evs, ctx.__read).catch(() => null); glog("✅ " + what, "applied", { saved: saved || [], code: rcode }); }
  if (ctx.rep.length) reportToAdmin(by, text, ctx.rep, ctx.assumed, GON ? { code: rcode, saved, snap, note: m.__note || "" } : null).catch(() => {});
  else if (GON && snap) saveUndo(rcode, { by, text, snap, what });
  if (GON && m.__shadow) shadowReview(m.__shadow, rcode);                             // (3.7.1) رأي المراجع بعد الحفظ — ينسجّل بس
  await react();
  if (m.__out) m.__out.ok = true;
}

/* ---------- (3.8.0) القارئ الجديد: القراءة في understand.js، والحفظ هنا ---------- */
const DAYEV = new Set([...PLAN_KINDS, "free", "resume", "busy"]);
/** أحداث القارئ → جاهزة لـ apply: حدث يومه راح ما ينحفظ، و«موجود/يطلع لين كذا» ليوم جاي = دوام ذاك اليوم */
function toExec(list, iso) {
  const t = nowR(), evs = [], late = [];
  for (const e0 of list || []) {
    const e = JSON.parse(JSON.stringify(e0)), day = e.__day || iso || t.iso;
    if (e.__tmp) { if (e.__tmp.until && e.__tmp.until < t.iso) { late.push(e); continue; } if (e.__tmp.from < t.iso) e.__tmp.from = t.iso; evs.push(e); continue; }
    if (DAYEV.has(e.kind) && !e.__week && !e.__unvac) {
      const on = e.date || day; if (on < t.iso || (on > t.iso && !PLAN_KINDS.includes(e.kind))) { late.push(e); continue; }
      e.date = on === t.iso ? "" : on;
      const u = e.kind === "leaves_at" ? e.at_min ?? e.until_min : e.kind === "present" ? e.until_min : null, d = docs().find(x => x.id === e.doctor_id);
      const s0 = e.date && u != null && d ? shiftsOn(d, new Date(e.date + "T12:00:00Z").getUTCDay())[0] : null;
      if (s0) Object.assign(e, { kind: "starts_at", at_min: s0.s, until_min: u, at_time: hhmm(s0.s), until_time: hhmm(u) });
    }
    evs.push(e);
  }
  return { evs, late };
}
/** نفس المسجّل بالضبط؟ (رسالة مكررة) → ✅ بدون تقرير ثاني */
function isKnown(e) {
  const d = docs().find(x => x.id === e.doctor_id); if (!d) return false;
  if (e.kind === "vacation") return (board?.vacations || []).some(v => v.doctorId === d.id && v.start <= e.start_date && (v.end || "") === (e.end_date || "") && !e.__set);
  if (e.__week && !e.__week.altOnly && !e.start_date) return !d.tmp && JSON.stringify(weekMap(d)) === JSON.stringify(weekMap({ workdays: e.__week.days.length ? e.__week.days : d.workdays, shifts: e.__week.shifts || d.shifts, alts: e.__week.alts || [] }));
  if (e.__cover && e.__tmp) { const same = x => x && (x.tmp?.back || "") === (e.__tmp.back || "") && (x.tmp?.until || "") === (e.__tmp.until || "") && sameShifts(x.shifts, e.__tmp.shifts); return same(d) || (planCur?.items || []).some(i => i.doctorId === d.id && i.kind === "set_schedule" && i.date === e.__tmp.from && same(i.sch)); }
  return false;
}
/** يحفظ أحداث القارئ الجديد بالضبط ويتأكد من القاعدة. يرجّع { ok, why, rep, saved, snap, code, late, known } */
async function applyExact(list, c) {
  const { evs: all, late } = toExec(list, c.iso), evs = all.filter(e => !isKnown(e));
  if (!evs.length) return { ok: all.length > 0, known: all.length > 0, late, why: late.length ? "اليوم المقصود راح" : "ما فيها شي ينحفظ" };
  const ids = [...new Set(evs.flatMap(e => [e.doctor_id, e.__cover]).filter(Boolean))], snap = await snapshotFresh(ids), code = "R" + code3().slice(0, 2);
  const cx = { text: "", src: c.text || "", by: c.by, rep: [], confirmed: true, exact: true, q2: c.quoted || "", m: c.m || null };
  const done1 = await apply(evs, cx); if (!done1.length) return { ok: false, late, why: cx.rep.join(" ").replace(/\n\s*/g, " ").slice(0, 160) || "ما انطبق" };
  if (done1.every(x => x === "asked")) return { ok: true, asked: true, evs, late, rep: cx.rep };   // (3.8.4) طبيب جديد: ينتظر موافقة أنس
  const real = evs.filter(e => !e.__asked);                                        // (3.9.5) جدول أسبوع ينتظر جواب «ثابت ولا لتاريخ معين؟» → ما نتحقق منه مع الباقي
  let bad = await verifyApplied(real, cx).catch(err => [String(err?.message || err)]);
  if (bad.length) { await new Promise(r => setTimeout(r, 1200)); bad = await verifyApplied(real, cx).catch(err => [String(err?.message || err)]); }
  if (bad.length) return { ok: false, late, why: bad.join("، ").slice(0, 200) };
  return { ok: true, evs: real, late, rep: cx.rep, snap, code, ids, saved: await readSaved(ids, real, cx.__read).catch(() => []) };
}
const LATE_AR = r => r.late?.length ? "⏭ ما سجّلت اللي يومه راح (رسالة قديمة)" : "";
/** يرجّع true لو تكفّل بالرسالة، و false لو الذكاء ما رد (الطريقة القديمة تكمل) */
async function readGroupNew(m, { text, q2, by, state, react }) {
  const r = await readNew({ text, quoted: q2, by, state }).catch(e => { log.warn({ err: String(e?.message || e) }, "الفهم الجديد"); return null; });
  if (!r) return false;
  const out = m.__out || {}, glog = (res, k, o = {}) => { if (guardOn()) logMsg({ by, text, res, k, ...o }); };
  if (!r.evs.length && !r.asks.length) { noteGroup(by, text, "ما فيها تغيير على طبيب — تجاهلتها"); glog("تجاهلتها — مو عن حالة طبيب", "ignored"); out.why = "ما لقيت فيها تغيير على طبيب"; return true; }
  let res = null;
  if (r.evs.length) {
    res = await applyExact(r.evs, { text, quoted: q2, by, iso: state.iso, m }).catch(e => ({ ok: false, err: true, why: String(e?.message || e).slice(0, 160) }));
    if (res.asked) { const w = res.rep.join(" | "); noteGroup(by, text, w); glog(w, "asked"); }
    else if (res.ok && !res.known) {
      const what = res.rep.join(" | ").replace(/\n\s*/g, " ") || r.lines.join(" ؛ ");
      noteGroup(by, text, "✅ انطبقت: " + what); glog("✅ " + what, "applied", { saved: res.saved, code: res.code });
      await reportToAdmin(by, text, res.rep.length ? res.rep : r.lines, [], { code: res.code, saved: res.saved, snap: res.snap, note: [m.__note, ...r.notes, LATE_AR(res)].filter(Boolean).join("\n") }).catch(() => {});
    } else if (res.ok) { noteGroup(by, text, "مسجّلة من قبل — ما تغيّر شي"); glog("مسجّلة من قبل", "known"); }
    else if (res.late?.length && !res.err) { noteGroup(by, text, "رسالة عن يوم راح — ما سجّلتها"); glog("رسالة عن يوم راح", "ignored"); }
    else {
      out.why = res.why || "ما انحفظت كاملة"; noteGroup(by, text, "❌ ما انحفظت كاملة: " + out.why); glog("❌ ما انحفظت كاملة: " + out.why, "error");
      await dmAdmin(`❌ رسالة ${by} ما انحفظت كاملة:\n«${text.slice(0, 200)}»\nفهمتها: ${r.lines.join(" ؛ ")}\nالسبب: ${out.why}\n\nأرسلها مرة ثانية أو عدّلها من صفحة الأطباء.`).catch(() => {});
    }
  }
  for (const q of r.asks) {
    if (m.__guardReply) { out.why = q.why; continue; }                              // هذا جواب على سؤال أصلاً: ما نسأل مرة ثانية
    const to = await askAuthor({ m, text, quoted: q2, by, why: q.why, opts: q.opts.map(o => ({ label: o.label, evs: o.evs.map(e => ({ ...e, __day: state.iso, ...(e.kind === "late" && e.at_min == null ? { at_min: state.m + (e.delay_minutes || 30), at_time: hhmm(state.m + (e.delay_minutes || 30)) } : {}) })) })), part: !!(res?.ok) });
    noteGroup(by, text, `${res?.ok ? "حفظت الواضح منها، والباقي" : "ما سجّلتها"} — ${q.why}: سألت ${to === "author" ? "كاتب الرسالة" : "أنس"}`); glog(`${q.why} — سألت ${to === "author" ? "كاتب الرسالة" : "أنس"}`, "asked");
  }
  if (res?.ok && !res.asked && !r.asks.length) { await react(); out.ok = true; }
  else if (res?.asked || (r.asks.length && !m.__guardReply)) out.asked = true;
  return true;
}
/** أنس (أو كاتب الرسالة) اختار من التصويت → ينحفظ اللي اختاره بالضبط */
async function confirmExact(list, c) {
  const res = await applyExact(list, { text: c.text || "", quoted: c.quoted || "", by: c.by, iso: list[0]?.__day || "", m: c.key ? { key: c.key, __guardReply: true } : null });
  if (!res.ok) return { ok: false, why: res.why };
  if (res.asked) return { ok: true, asked: true };
  if (!res.known) {
    const what = res.rep.join(" | ").replace(/\n\s*/g, " ");
    noteGroup(c.by, c.text || "", "✅ انطبقت بعد التأكيد: " + what); logMsg({ by: c.by, text: c.text || "", res: "✅ (بعد التأكيد) " + what, saved: res.saved, code: res.code, k: "applied" });
    await reportToAdmin(c.by, c.text || "", res.rep, [], { code: res.code, saved: res.saved, snap: res.snap, note: c.note || "" }).catch(() => {});
  }
  if (c.key?.id) { try { await getSock()?.sendMessage(c.key.remoteJid, { react: { text: "✅", key: { ...c.key, participant: c.key.participant || undefined } } }); } catch {} }
  return { ok: true };
}
/** المراقبة: نفس الرسالة ونفس الجدول اللي شافه الحالي، بدون أي حفظ أو سؤال */
async function shadowRead(m) {
  const u = m.__sh, did = m.__k === "applied" || m.__k === "known" ? m.__did || [] : [];
  const r = await readNew({ watch: true, text: u.text, quoted: u.q2, by: u.by, state: u.state }).catch(() => null);
  const iso = u.state.iso, bit = e => {                                            // حدث الحالي بنفس صيغة الجديد (الأوقات مثل ما انحفظت فعلاً)
    const d = docs().find(x => x.id === e.doctor_id) || matchDoctor(e.name, e.dept), on = /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : iso, wd = new Date(on + "T12:00:00Z").getUTCDay(), f0 = x => x == null ? null : fitMin(x, d, wd);
    const at = e.at_min ?? f0(toMin(e.at_time)), un = e.until_min ?? f0(toMin(e.until_time)), x = { ...e, doctor_id: d?.id || "", date: on === iso ? "" : on, at_min: at, until_min: un };
    if (e.kind === "vacation") Object.assign(x, { start_date: e.start_date || iso, end_date: e.end_date || "" });
    if (e.kind === "schedule_change" && !e.__week && !e.__tmp) x.__week = { days: e.days || [], shifts: toMin(e.from_time) != null && toMin(e.to_time) != null ? [{ s: toMin(e.from_time), e: toMin(e.to_time) }] : null, alts: [] };
    return x;
  };
  noteShadow({ by: u.by, text: u.text, quoted: u.q2, r, old: { sigs: did.map(e => sigOf(bit(e))), asked: m.__k === "asked", text: did.length ? describeEvs(did).replace(/^•\s*/gm, "").replace(/\n/g, " ؛ ") : m.__k === "asked" ? "يسأل" : m.__k === "error" ? "صار خطأ وما انحفظ" : "ما سوى شي" } });
}

/* ---------- (3.7.0) أدوات الحارس ---------- */
// كاتب رسالة القروب: رقمه و JID خاصّه. لو هو أنس نفسه (أو رسالة محوّلة منه، أو توضيح جا بعد سؤال) → {} والسؤال يروح لأنس
async function authorOf(m) {
  if (!askWriter()) return {};                                                    // (أنس 28/12) كل الأسئلة له هو بس، لين يكتب «الأسئلة لكاتب الرسالة»
  if (!m || m.__fwd || m.__guardReply || !(m.key?.participant || m.key?.participantAlt)) return {};
  const p = await groupSender(m).catch(() => "");
  if (p && (admins.includes(p) || p === majed)) return {};
  const sock = getSock(); if (!sock) return {};
  const ph = /^5\d{8}$/.test(p) ? p : "";
  if (ph) { try { const [r] = await sock.onWhatsApp("966" + ph); if (r?.exists && r.jid) return { jid: r.jid, phone: ph }; } catch {} }
  const j = m.key.participantAlt || m.key.participant || "";
  return j ? { jid: j, phone: ph } : {};
}
// كاتب الرسالة (أو أنس) اختار المقصود من التصويت → نطبّق اللي اختاره بالضبط، نتأكد إنه انحفظ، ونبلّغ أنس بالمحفوظ
async function applyConfirmed(list, c) {
  if (Array.from(list || []).some(e => e.__v2)) return confirmExact(list, c);          // (3.8.0) أحداث القارئ الجديد جاهزة: تنحفظ بالضبط بدون ما يرجع يقرا النص
  const evs = Array.from(list || []).map(e => ({ ...e }));
  const ids = [...new Set(evs.map(e => e.doctor_id).filter(Boolean))], snap = await snapshotFresh(ids);
  const cx = { text: c.text || "", by: c.by, rep: [], confirmed: true, q2: c.quoted || "", m: c.key ? { key: c.key, __guardReply: true } : null };
  const done0 = await apply(evs, cx);
  if (done0.length && done0.every(x => x === "asked")) return { ok: true, asked: true };   // (3.8.4) انسأل أنس «أضيفه؟» — لسى ما انحفظ شي
  if (!done0.length) return { ok: false, why: cx.rep.join(" ").replace(/\n\s*/g, " ").slice(0, 160) || "ما انطبق" };
  const real = evs.filter(e => !e.__asked);                                        // (3.9.5) جدول أسبوع ينتظر «ثابت ولا لتاريخ معين؟»
  const bad = await verifyApplied(real, cx).catch(err => [String(err?.message || err)]);
  if (bad.length) return { ok: false, why: bad.join("، ").slice(0, 160) };
  const what = cx.rep.join(" | ").replace(/\n\s*/g, " ") || describeEvs(real), saved = await readSaved(ids, real, cx.__read).catch(() => []), code = "R" + code3().slice(0, 2);
  noteGroup(c.by, c.text || "", "✅ انطبقت بعد التأكيد: " + what);
  logMsg({ by: c.by, text: c.text || "", res: "✅ (بعد التأكيد) " + what, saved, code, k: "applied" });
  await reportToAdmin(c.by, c.text || "", cx.rep.length ? cx.rep : [what], [], { code, saved, snap, note: c.note || "" }).catch(() => {});
  if (c.key?.id) { try { await getSock()?.sendMessage(c.key.remoteJid, { react: { text: "✅", key: { ...c.key, participant: c.key.participant || undefined } } }); } catch {} }
  return { ok: true };
}
// كاتب الرسالة كتب توضيح بالخاص → نقراه مع رسالته الأصلية بنفس مسار القروب (بالفحصين)، وبدون ما نرجع نسأله مرة ثانية
async function reprocess({ text, quoted, by, key }) {
  const out = {};
  await handleGroupMessage({ key: { ...(key || {}), id: (key?.id || uid()) + ":r" + uid().slice(0, 3) }, pushName: by, __fwd: true, __guardReply: true, __reactKey: key || null, __out: out, __note: `🗳 ${by} وضّح قصده بنفسه`,
    message: { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted || "" } } } } });
  return { ok: !!out.ok, asked: !!out.asked, why: out.why || "" };
}
const V2_ST = { stop: ["stop", "stop_at"], free: ["free"], appointments_only: ["appt", "appt_at"], busy: ["busy"], absent_today: ["absent"], late: ["late"], present: ["present", "starts"], leaves_at: ["leaves", "starts"], starts_at: ["starts", "present"] };
// بعد التطبيق: نقرا حالات اليوم والخطة (والجدول للإجازات) من القاعدة ونشيك كل طبيب
async function verifyApplied(evs, ctx) {
  const t = nowR(), bad = [];
  const [td, pl] = await Promise.all([db.doc("board/bawadi_today").get(), db.doc("board/bawadi_plan").get()]);
  const st = td.data()?.st || {}, events = td.data()?.events || [], items = pl.data()?.items || [];
  let b = null;
  for (const e of evs) {
    if (e.__asked || e.kind === "new_doctor") continue;
    const d = (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept); if (!d) continue;
    const nm = "د. " + shortName(d.name), fut = /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? (e.date > t.iso ? e.date : null) : futureDay(e, ctx.text, t);
    if (["vacation"].includes(e.kind)) {                                        // (3.0.0) التواريخ نفسها، مو بس إن فيه إجازة
      b ||= (await db.doc("board/bawadi").get()).data();
      const mine = (b?.vacations || []).filter(v => (v.doctorId === d.id || (d.code && String(v.code) === String(d.code))) && (!e.start_date || v.start <= e.start_date || Math.abs(Date.parse(v.start) - Date.parse(e.start_date)) <= 3 * DAY));
      const ok = mine.some(v => e.end_date ? v.end === e.end_date : !v.end), long = !ok && e.end_date && mine.find(v => (!v.end || v.end > e.end_date) && v.start <= e.end_date);
      if (!ok) bad.push(nm + (long ? ` (إجازته مسجّلة من قبل ${long.end ? "لين " + long.end.split("-").reverse().slice(0, 2).join("/") : "مفتوحة"} — ما قصّرتها. لو تبغاها أقصر قل لي)` : ` (الإجازة ${e.start_date || ""} → ${e.end_date || "مفتوحة"})`)); continue;
    }
    if (e.__tmp) {                                                               // (2.21.1) المؤقت انحفظ؟
      const x = e.__tmp;
      if (x.from > t.iso) { if (!items.some(i => i.doctorId === d.id && i.date === x.from && i.kind === "set_schedule" && i.sch?.tmp && (i.sch.tmp.until || "") === (x.until || "") && (i.sch.tmp.back || "") === (x.back || ""))) bad.push(nm + " (الدوام المؤقت)"); }
      else { b ||= (await db.doc("board/bawadi").get()).data(); const y = (b?.departments || []).flatMap(p => p.doctors || []).find(z => z.id === d.id); if (!y?.tmp || (y.tmp.until || "") !== (x.until || "") || (y.tmp.back || "") !== (x.back || "") || !sameShifts(y.shifts, x.shifts)) bad.push(nm + " (الدوام المؤقت)"); }
      continue;
    }
    if (e.__week) {                                                              // (2.21.0) الأسبوع كامل انحفظ؟ (يوم يوم)
      const st = /^\d{4}-\d{2}-\d{2}$/.test(e.start_date || "") ? e.start_date : "";
      if (st && st > t.iso) { if (!items.some(i => i.doctorId === d.id && i.date === st && i.kind === "set_schedule" && i.sch?.week)) bad.push(nm + " (الجدول الجديد)"); }
      else { b ||= (await db.doc("board/bawadi").get()).data(); const x = (b?.departments || []).flatMap(p => p.doctors || []).find(y => y.id === d.id);
        if (!x || JSON.stringify(weekMap(x)) !== JSON.stringify(weekMap({ workdays: e.__week.days, shifts: e.__week.shifts, alts: e.__week.alts }))) bad.push(nm + " (الجدول)"); }
      continue;
    }
    if (e.__branch) { b ||= (await db.doc("board/bawadi").get()).data(); if (!(b?.awayDays || []).some(x => x.doctorId === d.id && x.date === (e.date || t.iso))) bad.push(nm + ` (يوم في فرع ${e.__branch})`); continue; }
    if (e.__unvac) { b ||= (await db.doc("board/bawadi").get()).data(); if ((b?.vacations || []).some(v => v.doctorId === d.id && (e.__vac ? v.start === e.__vac : v.start <= t.iso && (!v.end || v.end >= t.iso)))) bad.push(nm + " (إلغاء الإجازة)"); continue; }
    if (e.__v2 && V2_ST[e.kind] && !fut) {                                         // (3.8.0) الحالة والوقت بالضبط (لو للطبيب أكثر من حدث، الأخير هو اللي يبقى)
      if (evs.some((y, i) => i > evs.indexOf(e) && y.doctor_id === e.doctor_id && V2_ST[y.kind] && !y.date)) continue;
      const x = st[d.id], z = v => ((v % 1440) + 1440) % 1440;
      if (!x || !(V2_ST[e.kind].includes(x.kind) || (e.kind === "appointments_only" && x.apptFrom != null))) bad.push(nm + " (حالة اليوم)");
      else if (e.kind === "starts_at" && ((e.at_min != null && x.from != null && z(x.from) !== z(e.at_min)) || (e.until_min != null && x.until != null && z(x.until) !== z(e.until_min)))) bad.push(nm + " (وقت الدوام)");
      continue;
    }
    if (e.kind === "returns" && e.__backDay && ["cut", "ext", "same"].includes(e.__back)) {   // (3.8.3) المباشرة: إجازته لازم تخلص اليوم اللي قبلها، وما فيه إجازة تغطي يوم المباشرة
      b ||= (await db.doc("board/bawadi").get()).data();
      const mine = (b?.vacations || []).filter(v => v.doctorId === d.id || (d.code && String(v.code) === String(d.code))), end = isoPlus(e.__backDay, -1);
      if (!mine.some(v => v.end === end) || mine.some(v => v.start <= e.__backDay && (!v.end || v.end >= e.__backDay))) bad.push(nm + ` (المباشرة ${e.__backDay.split("-").reverse().slice(0, 2).join("/")} — الإجازة ما تعدّلت)`);
      continue;
    }
    if (["returns", "info_change", "leaves_branch", "new_doctor", "moved", "schedule_change", "none"].includes(e.kind)) continue;   // لها تأكيدها الخاص
    if (fut && PLAN_KINDS.includes(e.kind)) { if (!items.some(i => i.doctorId === d.id && i.date === fut)) bad.push(nm + " (حالة " + DAYN[new Date(fut + "T12:00:00Z").getUTCDay()] + ")"); continue; }
    if (e.kind === "resume") { if (st[d.id]?.kind === "stop") bad.push(nm + " (رجع يستقبل)"); continue; }
    if (!st[d.id] && !events.some(x => x.doctorId === d.id)) { bad.push(nm + " (حالة اليوم)"); continue; }
    // (3.0.0) الأوقات اللي انحفظت لازم تكون مكتوبة في الرسالة نفسها (كان يحط ✅ و«5 العصر» محفوظة 5 الفجر)
    const said = minutesInText(docLines(ctx.text || "", d)), x = st[d.id] || {};
    const atSaved = !e.at_time ? null : e.kind === "appointments_only" ? (x.apptFrom ?? (x.kind === "appt_at" ? x.from : null)) : e.kind === "leaves_at" ? x.until : ["starts_at", "late", "stop"].includes(e.kind) ? x.from : null;
    const chk = [atSaved, e.until_time && e.kind !== "leaves_at" ? x.until : null];   // بس الأوقات اللي جت من الرسالة (البداية من الجدول ما تنحسب)   // بس الأوقات اللي جت من الرسالة (البداية من الجدول ما تنحسب)
    const sched = shiftsOn(d, t.wd).flatMap(z => [z.s % 1440, z.e % 1440]);
    if (said.length && !ctx.exact && !e.__exact) for (const m of chk.filter(v => v != null)) {
      if (!timeSaid(said, m) && !sched.includes(((m % 1440) + 1440) % 1440)) { bad.push(nm + ` (الوقت ${hm(((m % 1440) + 1440) % 1440)} مو مكتوب في الرسالة)`); break; }
    }
  }
  if (ctx) ctx.__read = { td: td.data() || {}, pl: pl.data() || {}, ...(b ? { b } : {}) };   // (3.7.0)
  return bad;
}
// (3.0.1) للمقارنة: نفس فهم رسالة القروب بالضبط (الذكاء + القواعد بعده) بدون أي تطبيق أو كتابة
export async function understandGroup(text, quoted = "", by = "القروب", atMs = Date.now()) {
  let evs = await aiParse(text, quoted, by);
  if (evs == null) return null;
  evs = fixEvents(evs, text, quoted, by);
  evs = weekFix(evs, text, quoted);
  evs = spanFix(hoursFix(evs, text, atMs), text);
  evs = quietFix(evs, text, quoted, atMs);
  const tn = nowR(), nn = norm(text);
  if (tn.m < 300 && /(^|\s)(غدا|بكره|بكرا|باكر)(\s|$)/.test(nn) && !/بعد (بكره|غد)/.test(nn) && evs.length) evs.unclear = true;
  return { events: evs.map(e => ({ ...e, __doc: (e.doctor_id && docs().find(x => x.id === e.doctor_id)) || matchDoctor(e.name, e.dept) || null })), unclear: !!evs.unclear, question: evs.question || "", assumed: evs.assumed || [], quiet: evs.quiet || "" };
}
export const boardDocs = () => docs();
export const boardRaw = () => board;                                         // (3.5.0) للنسخة الاحتياطية
export const findDoc = (name, dept) => matchDoctor(name, dept);
export const _g = { newItem: (...a) => newItem(...a), approveNew: (...a) => approveNew(...a), plannedAdds: (...a) => plannedAdds(...a), applyPlans: (...a) => applyPlans(...a), backPlan: (...a) => backPlan(...a), endVacations: (...a) => endVacations(...a), askRemove: (...a) => askRemove(...a), quietFix: (...a) => quietFix(...a), ruleParse: (...a) => ruleParse(...a), sameAsDm, noteDm, strangerIn, setBoard: (b, td) => { board = b; today = td || null; }, apply: (...a) => apply(...a), fixEvents: (...a) => fixEvents(...a), verifyApplied: (...a) => verifyApplied(...a), matchDoctor: (...a) => matchDoctor(...a) };   // (3.0.0) للاختبار
