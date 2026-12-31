// (2.10.0) الخاص مع أنس: كل رسالة منه (رد، محوّلة، كلام عادي) تروح للذكاء مع كل السياق
// (جدول الأطباء، حالات اليوم وبكرة، آخر رسايل القروب، الطلبات المنتظرة، آخر كلامنا).
// الذكاء يرد بكلام طبيعي ويقول وش فهم، ويسأل لو مو متأكد، ويطلب «أفعال» لو الشي واضح.
// الكود هو اللي ينفّذ الأفعال، ويقرا التغيير من القاعدة، وبعدها بس يقول «انحفظ».
// القروب ما يتغيّر: ✅ بس.

import { startIn, depFor, cleanName, specOfName, extrasIn, missing, dayAr, announce } from "./newdoc.js";   // (3.8.4) الطبيب الجديد
import { altsOf, shiftsFor as shFor, planOf, weekSch, startOf, weekTxt, weekMap, endDateIn, permSaid, notPerm, durTextOf, permTextOf } from "./week.js";
import { ai, aiReady } from "./ai.js";
import { block as changeLog } from "./changelog.js";
import { isOpenEnded, returnDay, isPermanentLeave, branchIn, substitutions, nameCandidates, resolveName, deniesVacation, realBranch, coverWord, standingCover, coverPairs, coverSaid, coverRest, saidYesRemove, saidKeep, lastDayIn, afterLastDay, lastDayPlan, untilDayIn, bawadiHours, bawadiFit, endWritten } from "./rules.js";
import { mentioned } from "./who.js";
import { telOf, normRoom, normTel } from "./phones.js";   // (3.9.4) تلفون العيادة ثابت مع رقمها
import { coverSchedule, world } from "./understand.js";
import { lessonsBlock, lessonCmd, addFix } from "./lessons.js";
import { guardOn, gateActions, review, BOARD_ACTS, snapshotFresh, saveUndo, readSaved, logMsg, sayDo, sayKind, namedList, corrTarget, beginCorrection, endCorrection, reviewMode, shadowReview, gstat, adoptOf } from "./guard.js";   // (3.7.0) الحارس · (3.7.1) إصلاحات الخاص
let A = null;                                   // أدوات group.js (تنمرّر من initBrain)
const chat = [];                                // آخر كلامنا {role: user|model, text, at}
let saveT = null, proposal = null;              // اقتراح ينتظر موافقته
let durQ = null;                                // (2.19.0) تغيير دوام ينتظر «لمدة كم؟»
const EXT = [];                                 // (2.16.0) مساعد قروب الشكاوي (assist.js) + (2.17.0) التراخيص (licenses.js)
export function setAssist(api) { if (api && !EXT.includes(api)) EXT.push(api); }
const AS = { block: () => EXT.map(e => e.block()).join(""), checkAct: a => { for (const e of EXT) { const w = e.checkAct(a); if (w != null) return w; } return null; },
  describeAct: a => { for (const e of EXT) { const x = e.describeAct(a); if (x) return x; } return null; }, act: async a => { for (const e of EXT) { const r = await e.act(a); if (r) return r; } return null; },
  pre: async x => { for (const e of EXT) if (e.pre) { const r = await e.pre(x); if (r) return r; } return null; },          // (2.19.0) رد على سؤال (رجوع من إجازة) قبل الذكاء
  after: async acts => { for (const e of EXT) if (e.after) await e.after(acts).catch(() => {}); } };

export function initBrain(api) {
  A = api;
  A.db.doc("bot/admin_chat").get().then(d => {
    const old = (d.data()?.msgs || []).filter(x => Date.now() - x.at < 24 * 3600e3);
    chat.unshift(...old); chat.sort((a, b) => a.at - b.at); trim();
    proposal = d.data()?.proposal && Date.now() - d.data().proposal.at < 6 * 3600e3 ? d.data().proposal : null;
    durQ = d.data()?.durQ && Date.now() - d.data().durQ.at < 24 * 3600e3 ? d.data().durQ : null;
  }).catch(() => {});
}
const trim = () => { while (chat.length > 24) chat.shift(); };
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => A.db.doc("bot/admin_chat").set({ msgs: chat.slice(-24), proposal: proposal || null, durQ: durQ || null, at: Date.now() }).catch(() => {}), 3000);
}
// كل رسالة تطلع لأنس (تقارير، أسئلة، ردود) تنحفظ في المحادثة عشان الذكاء يعرف وش قال البوت
let lastFull = "";                                // (3.7.1) آخر رسالة طلعت لأنس كاملة (المحفوظة في المحادثة تنقص عند 1500 حرف، ورمز التراجع في آخرها)
export function noteOut(text) { lastFull = String(text || ""); chat.push({ role: "model", text: String(text).slice(0, 1500), at: Date.now() }); trim(); persist(); }
export const lastBotText = () => lastFull || lastModel();
export function noteIn(text) { chat.push({ role: "user", text: String(text).slice(0, 1500), at: Date.now() }); trim(); persist(); }

/* ---------- السياق ---------- */
const WD = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dmy = iso => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "";
const dayName = iso => WD[new Date(iso + "T12:00:00Z").getUTCDay()];
const hh = m => m == null ? "" : `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}${m >= 1440 ? " (اليوم اللي بعده)" : ""}`;
const shiftTxt = sh => (sh || []).map(x => `${hh(x.s)}–${hh(x.e)}${x.e <= x.s ? " (يعدّي نص الليل)" : ""}`).join(" و ") || "—";
const ST_AR = { stop: "وقف استقبال", stop_at: "بيوقف", free: "فاضي", appt: "مواعيد فقط", appt_at: "انتظار لين وقت وبعدها مواعيد", busy: "زحمة", absent: "غير متواجد", late: "متأخر", leaves: "يطلع بدري", starts: "دوام اليوم", present: "موجود" };

function doctorsBlock() {
  return A.docs().map(d => [d.id, A.shortName(d.name), (d.aliases || []).join("/") || "-", d.dep,
    "أيام: " + ((d.workdays || []).map(i => WD[i]).join("،") || "—"), "دوام: " + shiftTxt(d.shifts),
    ...altsOf(d).map(g => `دوام ثاني ${g.days.map(i => WD[i]).join("،")}: ${shiftTxt(g.shifts)}`),
    d.away && Object.keys(d.away).length ? "في فروع ثانية كل أسبوع: " + Object.entries(d.away).map(([w, b]) => `${WD[+w]} ${b}`).join("، ") : "",
    d.room ? "غرفة " + d.room : "", d.ext ? "تلفون " + d.ext : "", d.fee ? "كشفية " + d.fee : ""].filter(Boolean).join(" | ")).join("\n");
}
// (2.17.2) التغييرات يوم يوم (اليوم + 9 أيام) — عشان «جهّز لي رسالة تغييرات الجمعة / الأسبوع الجاي» يطلع من بيانات حقيقية
// (26/11) دوام الطبيب في يوم جاي — يحسب الخطط المحفوظة ورجوع الدوام المؤقت (قبل كان ياخذ دوام اليوم لكل الأيام)
function dayView(d, day, plans) {
  const wd = new Date(day + "T12:00:00Z").getUTCDay();
  let src = { workdays: d.workdays || [], shifts: d.shifts || [], alts: altsOf(d) }, tmpTo = null;
  if (d.tmp) {
    if (d.tmp.until && day > d.tmp.until) { const b = d.tmp.base || {}; src = { workdays: b.workdays || src.workdays, shifts: b.shifts || src.shifts, alts: altsOf(b) }; }
    else tmpTo = d.tmp.until || "رجوع " + (d.tmp.back || "");
  }
  for (const p of (plans || []).filter(i => i.doctorId === d.id && i.kind === "set_schedule" && i.sch && i.date <= day).sort((a, b) => a.date.localeCompare(b.date))) {
    const x = p.sch, days = x.days?.length ? x.days : src.workdays;
    if (x.tmp) { if (!x.tmp.until || day <= x.tmp.until) { src = { workdays: days, shifts: x.shifts || src.shifts, alts: x.days?.length ? altsOf(x) : [] }; tmpTo = x.tmp.until || "رجوع"; } }
    else if (x.altOnly) src = { ...src, alts: [...src.alts.map(g => ({ ...g, days: g.days.filter(w => !(x.days || []).includes(w)) })).filter(g => g.days.length), { days: x.days || [], shifts: x.shifts || [] }] };
    else { src = { workdays: days, shifts: x.shifts || src.shifts, alts: altsOf(x) }; tmpTo = null; }
  }
  return { works: src.workdays.includes(wd), shifts: shFor({ shifts: src.shifts, alts: src.alts }, wd), tmpTo };
}
// (3.8.4) طبيب جديد مجدول ينزل يوم مباشرته
const newTxt = p => `طبيب جديد ينزل في الجدول يومها لحاله: د. ${p.doc?.name}${p.doc?.spec ? " (" + p.doc.spec + ")" : ""} — ${p.doc?.dept || "—"}، ${shiftTxt(p.doc?.shifts)}${missing(p.doc || {}, A.getBoard()) ? "، ناقص: " + missing(p.doc || {}, A.getBoard()) : ""}`;
function planTxt(p) {
  if (p.kind === "add_doctor") return newTxt(p);
  const d = docOf(p.doctorId), n = "د. " + A.shortName(d?.name || p.doctorId), x = p.sch;
  if (p.kind === "set_schedule" && x) {
    if (x.tmp) return `يبدأ دوام مؤقت: ${n} ${shiftTxt(x.shifts)}${x.days?.length ? " (" + x.days.map(i => WD[i]).join("، ") + ")" : ""} لين ${x.tmp.until || "يرجع " + (x.tmp.back || "")}، وبعدها يرجع لدوامه`;
    if (x.altOnly) return `يتغير دوام ${n} أيام ${(x.days || []).map(i => WD[i]).join("، ")}: ${shiftTxt(x.shifts)} (ثابت)`;
    return `يبدأ دوام ثابت جديد: ${n} — ${weekTxt({ days: x.days?.length ? x.days : d?.workdays || [], shifts: x.shifts || [], alts: x.alts || [] })}`;
  }
  if (p.kind === "remove_doctor") return `يتشال من الجدول: ${n}`;
  return `${n}: ${p.kind}${p.at_min != null ? " من " + hh(p.at_min) : ""}${p.until_min != null ? " لين " + hh(p.until_min) : ""}`;
}
function changesBlock(iso, plans) {
  const b = A.getBoard() || {}, out = [];
  for (let i = 0; i <= 9; i++) {
    const day = A.isoPlus(iso, i), wd = new Date(day + "T12:00:00Z").getUTCDay(), L = [];
    for (const v of b.vacations || []) {
      if (v.start === day) L.push(`يبدأ إجازة: د. ${A.shortName(v.name)}${v.end ? ` (لين ${v.end}، يرجع ${A.isoPlus(v.end, 1)})` : ""}`);
      if (v.end && A.isoPlus(v.end, 1) === day) L.push(`يرجع من الإجازة: د. ${A.shortName(v.name)}`);
      if (v.start < day && (!v.end || v.end >= day) && i === 0) L.push(`في إجازة: د. ${A.shortName(v.name)}`);
    }
    for (const p of plans || []) if (p.date === day) L.push(planTxt(p));
    for (const d of A.docs()) if (d.tmp?.until && A.isoPlus(d.tmp.until, 1) === day) L.push(`يخلص الدوام المؤقت ويرجع لدوامه: د. ${A.shortName(d.name)}`);
    for (const x of b.awayDays || []) if (x.date === day) L.push(`في فرع ثاني: د. ${A.shortName(docOf(x.doctorId)?.name || x.doctorId)} (${x.branch})`);
    const working = A.docs().map(d => ({ d, v: dayView(d, day, plans) })).filter(({ d, v }) => v.works && !(b.vacations || []).some(x => x.doctorId === d.id && x.start <= day && (!x.end || x.end >= day)));
    if (wd === 5 || L.length) L.push(`يداومون (حسب الجدول): ${working.map(({ d, v }) => `${A.shortName(d.name)} ${shiftTxt(v.shifts)}${v.tmpTo ? " (مؤقت لين " + v.tmpTo + ")" : ""}`).join("، ") || "—"}`);
    if (L.length) out.push(`${dayName(day)} ${day}:\n  ${L.join("\n  ")}`);
  }
  return out.join("\n") || "—";
}
function vacBlock(iso) {
  // (3.0.0) يوم الرجوع محسوب بالكود (اليوم اللي بعد آخر يوم إجازة) — الذكاء ينقله زي ما هو وما يحسبه
  return (A.getBoard()?.vacations || []).filter(v => !v.end || v.end >= iso).map(v => { const d = A.docs().find(x => x.id === v.doctorId); const r = returnDay(d, v.end, A.isoPlus); return `${A.shortName(v.name)} (${v.doctorId}): إجازة ${v.start} → ${v.end ? "آخر يوم إجازة " + v.end + " (" + dayName(v.end) + ")" : "مفتوحة (حتى إشعار آخر)"}${r ? " — يرجع/يباشر " + dayName(r) + " " + r : ""}`; }).join("\n") || "—";
}
// (3.4.1) «إجازات» → القائمة من الجدول مباشرة (بدون الذكاء وبدون سؤال): كل إجازة من يوم كذا إلى يوم كذا + يوم الرجوع
const VAC_STOP = new Set(["وش", "ايش", "مين", "من", "اللي", "الي", "في", "فى", "على", "عليه", "عليها", "عليهم", "كل", "الحاليه", "الحالية", "حاليا", "حاليه", "الحين", "اللحين", "والجايه", "الجايه", "والقادمه", "القادمه", "الدكاتره", "الدكاترة", "الاطباء", "الأطباء", "دكاتره", "اطباء", "هي", "ابي", "ابغى", "ابغا", "ابغي", "عطني", "ارسل", "لي", "قائمه", "قائمة", "و"]);
export function isVacQuery(text) {
  const t = String(text || "").replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/[؟?!.،,]/g, " ").trim();
  if (!t || t.length > 50 || !/اجاز/.test(t)) return false;
  const left = t.split(/\s+/).filter(w => !VAC_STOP.has(w) && !/^(ال|بال|بـ?ال|ب)?اجاز(ات|ه|ة)$/.test(w));
  return left.length === 0;
}
export function vacList(iso = A.nowR().iso) {
  const y0 = iso.slice(0, 4), d = x => x ? `${dayName(x)} ${dmy(x)}${x.slice(0, 4) !== y0 ? "/" + x.slice(0, 4) : ""}` : "";
  const vs = (A.getBoard()?.vacations || []).filter(v => v.start && (!v.end || v.end >= iso)).sort((a, b) => a.start.localeCompare(b.start));
  if (!vs.length) return "ما فيه إجازات مسجّلة حالياً ولا جاية.";
  const line = v => { const doc = A.docs().find(x => x.id === v.doctorId); const r = v.end ? returnDay(doc, v.end, A.isoPlus) : ""; return `• د. ${A.shortName(v.name)}: من ${d(v.start)}${v.end ? ` إلى ${d(v.end)}` : " — مفتوحة (حتى إشعار آخر)"}${r ? ` — الرجوع ${d(r)}` : ""}`; };
  const now = vs.filter(v => v.start <= iso), soon = vs.filter(v => v.start > iso);
  return [now.length ? `🏖️ في إجازة الحين:\n${now.map(line).join("\n")}` : "", soon.length ? `📅 إجازات جاية:\n${soon.map(line).join("\n")}` : ""].filter(Boolean).join("\n\n");
}
function todayBlock(iso) {
  const t = A.getToday(); if (!t || t.date !== iso) return "— ما فيه حالات اليوم";
  const nm = id => { const d = A.docs().find(x => x.id === id); return d ? `${A.shortName(d.name)} (${id})` : id; };
  const st = Object.entries(t.st || {}).map(([k, v]) => `${nm(k)}: ${ST_AR[v.kind] || v.kind}${v.off ? " (خلص دوامه)" : ""}${v.from != null ? " من " + hh(v.from) : ""}${v.until != null ? " لين " + hh(v.until) : ""}${v.apptFrom != null ? " ومواعيد فقط من " + hh(v.apptFrom) : ""} — ${v.by || ""}`);
  const sc = (t.scheduled || []).map(s => `مجدول ${hh(s.min)}: ${nm(s.key)} → ${s.kind === "off" ? "خلص دوامه" : s.kind === "appt" ? "مواعيد فقط" : "وقف"}`);
  return [...st, ...sc].join("\n") || "— ما فيه حالات اليوم";
}
function planBlock(items) {
  const nm = id => { const d = A.docs().find(x => x.id === id); return d ? `${A.shortName(d.name)} (${id})` : id; };
  return items.map(i => i.kind === "add_doctor" ? `${i.date} ${dayName(i.date)}: ${newTxt(i)} [${i.doctorId}] (${i.by || ""})` : i.kind === "set_schedule" ? `${i.date} ${dayName(i.date)}: ${planTxt(i)} [${i.doctorId}] (${i.by || ""})` : `${i.date} ${dayName(i.date)}: ${nm(i.doctorId)} — ${i.kind === "set_schedule" ? "دوام ثابت جديد" : i.kind === "remove_doctor" ? "يتشال من الجدول" : i.kind}${i.at_min != null ? " من " + hh(i.at_min) : i.at_time ? " من " + i.at_time : ""}${i.until_min != null ? " لين " + hh(i.until_min) : i.until_time ? " لين " + i.until_time : ""} (${i.by || ""})`).join("\n") || "—";
}
function pendingBlock(docsP, clar) {
  const a = docsP.map(i => `#${i.code} طبيب جديد ينتظر موافقتك: ${i.name} | ${i.dept || "—"} | أيام ${(i.days || []).map(x => WD[x]).join("،") || "—"} | ${shiftTxt(i.shifts)}${i.start ? " | يباشر " + i.start : ""} | من رسالة ${i.by}: «${String(i.text || "").slice(0, 160)}»`);
  const b = clar.map(i => `#${i.code} ${i.report ? "تقرير" : i.opts ? "خيارات تغيير دوام" : i.hours ? "سؤال «من كم لكم دوامه اليوم» عن " + i.hours.name : i.remove ? "يشيل د. " + i.remove.name + "؟" : "رسالة قروب ما انفهمت"} — ${i.by}: «${String(i.text || "").slice(0, 200)}»${i.opts ? "\n   " + i.opts.map((o, n) => `${n + 1}) ${o.label}`).join("\n   ") : ""}${i.key?.id ? " [لها ✅ في القروب]" : ""}`);
  return [...a, ...b].join("\n") || "—";
}
function groupBlock() {
  return A.groupLog().filter(g => Date.now() - g.at < 36 * 3600e3).slice(-20).map(g => {
    const t = new Date(g.at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
    return `[${t}] ${g.by}: «${g.text.slice(0, 300)}» → ${g.res}`;
  }).join("\n") || "—";
}

const RULES = `أنت مساعد أنس (مشرف عيادات سابا — فرع البوادي، جدة) على الواتساب الخاص. تدير صفحة أطباء البوادي (الجدول + حالات اليوم) اللي الاستقبال والأداة يشوفونها.
تكلّم باللهجة السعودية، بطبيعية واختصار (سطرين لخمسة)، كأنك زميل فاهم. بدون مقدمات ولا إيموجي كثير.

(2.17.2) «جهّز لي رسالة …» (تغييرات الجمعة، تغييرات الأسبوع الجاي، دوام يوم، تعميم، تذكير، رد على المدير):
- اكتب الرسالة كاملة جاهزة للنسخ في reply على طول — لا تقول «بجهّز» ولا «أبشر بجهزها» وتسكت. الطول هنا مو مشكلة.
- (3.4.1) أي قائمة أو ذكر لإجازة طبيب: اكتب بدايتها ونهايتها دايماً («من السبت 26/12 إلى الخميس 31/12») + يوم الرجوع من «الإجازات» — لا تكتب «لين …» بس، ولا تسأل «تقصد الحالية والجاية؟».
- خذ المعلومات من «التغييرات يوم يوم» و«الإجازات» و«الخطط» و«حالات اليوم» و«الجدول» و«قروب الشكاوي» (آخر رسايله) — لا تخترع. اكتب الرسالة بأسلوب رسمي مختصر (تحية سطر، بعدها النقاط: اليوم والتاريخ ← الطبيب ← التغيير)، واللي ما تأكدت منه قل لأنس تحت الرسالة.
- لو أنس قال «عدّل/ضيف/شيل/غيّر …» بعد رسالة جهزتها → رجّع الرسالة كاملة بعد التعديل (مو الجزء المعدّل بس).
- «أرسلها في القروب» بعد رسالة جاهزة → group_send: text = الرسالة كاملة كما هي.
- الرسالة الجاهزة ما تحتاج actions (إلا group_send لما يطلب الإرسال).
- (2.19.4) الأوقات بنظام 12 ساعة دايم في كل ردودك والرسايل الجاهزة: «11ص – 2م»، «5:30م – 10:30م»، «9م – 9ص» — لا تكتب 14:00 ولا 22:30 أبداً (إلا داخل actions).
- تغيير تطبّقه الحين (actions) وتحطه في رسالة جاهزة بنفس الرد: اكتبه زي ما طلب أنس بالضبط؛ والنظام يحط تنبيه فوق الرسالة لو ما انطبق.

كيف تشتغل:
- (2.16.1) أول شي اكتب في understood كلامه بصياغتك أنت، واضحة ومرتبة: كل طبيب لحاله (اسمه الكامل من الجدول) ← وش المطلوب ← اليوم بالتاريخ YYYY-MM-DD ← الوقت HH:MM.
  أنس يكتب بسرعة: أخطاء إملائية («اكرا» = إكرامي، «الوزري» = الوزيري)، بدون فواصل، كلمات ناقصة، ترتيب ملخبط، مصري أو سعودي، كلام فويس. أعد قراءة الجملة أكثر من مرة واربطها بالرسالة اللي يرد عليها وباللي قبلها لين تفهم وش يبي.
  «خلها ثابتة / نفسها كل يوم / مثل امس» = خذ الأوقات من الرسالة اللي يرد عليها أو من آخر شي انحكى عن نفس الطبيب.
  بعدها actions تطابق understood بالضبط: كل طبيب في understood له فعله بكل حقوله (ما تنسى end_date ولا end_time).
- افهم قصده من كلامه ومن السياق كله: المحادثة، الرسالة اللي يرد عليها، رسايل القروب الأخيرة، الطلبات المنتظرة، والجدول.
- في reply قل وش فهمت بالضبط (الطبيب، اليوم والتاريخ، الوقت) ووش بتسوي — بصيغة المستقبل («بعدّل…»، «بحط…»)، مو الماضي، لأن التنفيذ يصير بعد ردك.
- قبل أي فعل شيك على حالات اليوم والخطط والجدول: لو الشي المطلوب موجود أصلاً قل له إنه موجود وبدون أفعال.
- «فقط/بس السبت» أو «هذا السبت» أو يوم معيّن بدون «كل/دائم/ثابت» = يوم واحد (status)، مو دوام ثابت.
- الشي واضح؟ حط الأفعال في actions وطبّق على طول.
- (3.5.0) لا تسأل إلا للضرورة: لو فيه معنى واحد معقول طبّقه وقل بسطر وش افترضت (أنس يصحّح لو غلط) — حسب «قواعد أنس» و«تصحيحات أنس السابقة» تحت. السؤال (واحد، قصير، و actions فاضية) بس لو: الاسم ينطبق على أكثر من طبيب وما فيه سياق يفرّق، أو الطبيب مو في الجدول، أو الطلب حذف/تغيير دائم مو صريح. لا تسأل «تقصد…؟» عن شي له جواب واحد معقول، ولا تعيد سؤال جاوبه قبل في المحادثة.
- (3.5.0) سؤال من أنس (اعطيني/وش/ايش/متى/مين/كم/هل) = جاوب على طول من البيانات. ممنوع في reply: «ما فيه أفعال»، «actions»، أسماء الحقول، أو شرح وش ما راح تسويه — ابدأ بالجواب نفسه.
- (2.19.0) مدة تغيير الدوام: لو قال يوم معيّن (اليوم/بكرة/الإثنين) بدون ثابت → status. لكن «بداية من / ابتداءً من / اعتباراً من / من يوم الإثنين …» = بداية تغيير (schedule مع start_date)، مو يوم واحد. لو قال ثابت/دائم/كل يوم → schedule بدون end_date. لو قال مدة → schedule مع end_date (آخر يوم بالمؤقت: «أسبوع» من البداية = البداية+6، «3 أيام» = البداية+2، «لين 30/11» = 2026-11-30، «من الأحد لين الخميس» = start_date الأحد و end_date الخميس) أو until_return_of = doctor_id الطبيب اللي «لين يرجع/ترجع من إجازته». بعد المؤقت يرجع لدوامه الثابت لحاله.
  ما قال مدة أبداً («د سارة من 5 لين 1»، «سيتم تغيير شفتها»)؟ لا تسأل أنت ولا تختار — حط schedule بدون end_date (و start_date لو قال «بداية من …») والنظام يسأله عن المدة بخيارات.
- دوام بفترتين («من 11ص لين 2م و من 5:30م لين 10:30م»، «شفتين من ١١ ص الى ٢ م ومن ٥:٣٠ م الى ١٠:٣٠») → shifts فيها الفترتين كل وحدة start_time و end_time (مو فترة وحدة). وقت بدون ص/م بعد وقت مسائي بنفس الفترة = مسائي (٥:٣٠م الى ١٠:٣٠ = 17:30–22:30).
- until_return_of = طبيب ثاني عليه إجازة (اللي الدوام يغطي مكانه) — مو نفس الطبيب أبداً. لو أنس ما قال «لين يرجع/ترجع فلان» لا تحطها. رد على سؤال رجوع من إجازة (#B) فيه تغييرات لزملائه = تغييرات من يوم الرجوع (ثابت لو قال ثابت/الطبيعي/المعتاد) — مو «لين يرجع» الطبيب الراجع.
- رسالة تبدأ بـ «لا» = رفض الاقتراح المنتظر (use_proposal = false)؛ طبّق اللي كتبه بعدها بس. نفس دوامه المسجّل بالضبط؟ قل «نفس دوامه» وبدون أفعال.
- «فلان نفس دوامه / بشفته الطبيعي» = ما يتغيّر شي (إلا لو هو في إجازة ويرجع → end_vacation).
- تغيير كبير (دوام ثابت، إضافة/حذف طبيب، تراجع) وأنت فاهمه من كلامه الصريح → طبّق. لو فاهمه من استنتاجك أو من رسالة قروب محوّلة بس → confirm_first = true و actions = اللي بتسويه، واسأله «أطبّق؟».
- لو عندك «اقتراح ينتظر موافقته» ووافق («نعم/ايوه/طبق/تمام») → use_proposal = true و actions فاضية (ينفّذ الاقتراح كامل). لو عدّل عليه → اكتب الأفعال الجديدة كاملة.
- سؤال (متى دوامه؟ ليش سويت كذا؟ وش صار؟) → جاوب من البيانات بس، بدون أفعال. لو أخطأت قبل، اعترف بجملة واقترح التصحيح.
- تصحيح لشي انحفظ غلط → صحّح الحالة النهائية كاملة (مثلاً: ألغِ الخطة الغلط بـ cancel_plan، وحط الصح).
- رسالة محوّلة من القروب = كلام الاستقبال؛ افهمها زي رسالة قروب وطبّق اللي فيها (التغييرات اليومية على طول، الدائمة بتأكيد).
- لا تكتب أبداً «انحفظ» أو «تم» أو «حفظت» أو ✅ — النظام يقرا الموقع بعد التنفيذ ويضيف النتيجة بنفسه.
- لا تخترع أوقات أو أيام أو أرقام ما انقالت. الأوقات بصيغة 24 ساعة HH:MM. في العيادة 1–7 بدون ص/م غالباً مساءً، و8–11 حسب دوام الطبيب.
- الدوام اللي يعدّي نص الليل (مثل 5 العصر لين 9 الصبح): date = يوم البداية، start_time = 17:00، end_time = 09:00، و until_next_day = true. لا تحطه على اليوم اللي بعده.
- بعد 12 بالليل ولين 5 الفجر، «بكرة» و«الليلة» ممكن تعني يومين — لو ما وضّح اسأل باسم اليوم.
- status و cancel_plan لازم فيها date دايم (YYYY-MM-DD). رسالة فيها «دوام يوم الجمعة» أو «بكرة» → date = ذاك اليوم بالضبط، مو اليوم. التواريخ مكتوبة تحت عند «الحين» و«الأيام الجاية».
- لا تكرر نفس الفعل مرتين. ولو نفس الدوام محفوظ أصلاً في الخطط (من القروب) قل «موجود من قبل» وبدون أفعال.
- لا تضيف طبيب ما انذكر في القروب أو ما طلبه أنس صراحة.

الأفعال (type):
كل الأوقات في start_time / end_time / at_time بصيغة "HH:MM" أرقام إنجليزية 24 ساعة (مثل "12:00" و "20:00") — لا تحطها في reply بس، لازم في الحقول.
- status: حالة ليوم واحد (اليوم أو يوم جاي خلال أسبوعين). kind واحد من: starts_at (دوام ذاك اليوم: start_time و end_time — الاثنين لازم)، present (موجود، end_time اختياري)، leaves_at (يطلع الساعة end_time)، late (يوصل الساعة at_time أو delay_minutes)، stop (وقف استقبال، at_time لو بوقت جاي)، free، appointments_only (at_time = من متى مواعيد فقط)، busy، absent_today (غير متواجد ذاك اليوم)، clear (يشيل حالة اليوم ويرجع لجدوله). date = YYYY-MM-DD.
- cancel_plan: يلغي كل الخطط المحفوظة لطبيب في date.
- schedule: دوام ثابت أو مؤقت (start_time و end_time، أو shifts لو أكثر من فترة). mode = all_days (كل أيامه صارت هالوقت) / only_days (الأيام days بس بدوام مختلف، الباقي زي ما هو) / set_days (أيام دوامه صارت days بهالوقت). start_date لو يبدأ يوم جاي. مؤقت: end_date (آخر يوم) أو until_return_of (doctor_id).
- info: room / ext / fee. (التلفون = التحويلة = ext، وهو ثابت مع رقم العيادة مو مع الطبيب: لو الطبيب انتقل لعيادة ثانية حط room بس، وتلفونها يتغيّر لحاله. لا تسأل أنس عن التلفون/التحويلة لو رقم العيادة معروف.)
- clinic_tel: room + ext — أنس يعطيك تلفون عيادة برقمها بدون اسم طبيب («عيادة ستة وعشرين تلفونها صار 1061») → يتغيّر لكل أطبائها.
- vacation: start_date و end_date (آخر يوم إجازة).
- end_vacation: return_date = يوم المباشرة.
- cancel_vacation: doctor_id — يلغي إجازته المسجلة كلها (الحالية أو اللي تبدأ اليوم/بكرة). استخدمه لو أنس قال إن الطبيب «مو في إجازة / ليس إجازة / ما عليه إجازة / الإجازة غلط / الغ إجازته» بدون يوم محدد. لا تحط بدله vacation ولا end_vacation، ولا تحفظ إجازة جديدة من كلام ينفي الإجازة.
- add_doctor: name (الاسم بس)، spec (تخصصه مثل ما انكتب)، dept (لازم قسم من أقسام الجدول — لو ما تعرفه اسأل قبل ما تضيف)، days, start_time, end_time, room, ext, fee، و start_date لو يباشر يوم جاي (ينزل في الجدول يومها لحاله). اللي ما انكتب اتركه فاضي — لا تنسخه من طبيب ثاني.
- طبيب جديد «ينزل في الجدول يومها» (في «خطط محفوظة») لسى مو في الجدول: تعديله قبل ما ينزل (غرفة، تحويلة، كشفية، دوام، يوم المباشرة) = add_doctor بنفس الاسم + اللي تغيّر بس. إلغاؤه = cancel_plan بـ doctor_id حقه.
- move_doctor: doctor_id + dept — ينقل الطبيب لقسم ثاني.
- remove_doctor: doctor_id (و start_date لو من يوم جاي) — يشيل الطبيب من الجدول كله نهائياً. بس لو أنس قال صراحة إنه ترك/ما عاد يداوم في البوادي. «شيله يوم الإثنين» مو حذف: هذا schedule (set_days) أو branch_day. حط الفعل نفسه وبس: طلب التأكيد ينكتب لحاله تحت ردك، فلا تكتب «النظام بيسألك».
- restore_doctor: doctor_id — يرجّع طبيب انشال (من «أطباء انشالوا مؤخراً») لقسمه بدوامه.
- branch_day: doctor_id + branch (اسم الفرع مثل الصفا، السليمانية) — الطبيب يكون في فرع ثاني: days = أيام الأسبوع (دائم كل أسبوع) أو date = YYYY-MM-DD (يوم واحد). clear = true يشيلها. لو أنس ما قال يوم واحد ولا دائم → اسأله.
- alias: doctor_id + alias (اسم ثاني يكتبونه في القروب).
- remove_alias: doctor_id + alias — يشيل اسم ثاني انحفظ غلط (مثل اسم طبيب ثاني انربط فيه).
- رسالة «صورة إجازة من الموارد البشرية» فيها «مو في جدول الأطباء» وأنس قال مين الطبيب → vacation بنفس التواريخ (start_date/end_date) + alias بالاسم الإنجليزي من الرسالة.
- طبيب مو في الجدول؟ شيك على «أطباء انشالوا مؤخراً» قبل ما تقول «مو موجود» — ولو انشال بالغلط قل له الصدق واقترح restore_doctor.
- لا توعد بشي ما تسويه الأفعال («ما راح أربط…»): لو فيه ربط غلط شيله بـ remove_alias.
- pending_doctor: code + decision (approve/reject)، وتقدر تعدّل dept/days/start_time/end_time/start_date/room/ext/fee قبل الإضافة.
- option: code + n (رقم خيار من رسالة الخيارات).
- resolve: code — يقفل سؤال/رسالة قروب منتظرة (ويحط ✅ على رسالتها في القروب بعد ما ينحفظ). حطه مع أفعال التصحيح، أو لحاله لو قال «تجاهلها».
- undo: يرجّع الجدول الثابت للنسخة اللي قبل آخر تعديل.
- reports: on = true/false (تقارير القروب له).
doctor_id لازم من الجدول تحت.
(3.7.0) مع كل doctor_id اكتب doctor_name = اسم الطبيب بالضبط كما كتبه أنس في رسالته (أو في الرسالة اللي يرد عليها). النظام يتأكد إن الطبيب مذكور فعلاً في كلامه، ويرفض أي تغيير على طبيب ما انذكر — فلو أنس ما ذكر طبيب بالاسم ولا واضح من اللي يرد عليه: اسأله ولا تحط أفعال.

قروب الشكاوي (البوت يقراه ويتابع الشكاوي والطلبات — تحت «شكاوي هالأسبوع» و«طلبات تنتظر أنس»):
- رسالة تبدأ بـ «[من قروب الشكاوي — …]» = طلب وصل من القروب (غالباً المدير)، مو كلام أنس: طبّق تغييرات الجدول اللي ليوم أو أيام محددة (إجازة، مرضية، غياب، تغطية، تأخير) على طول، والدائمة confirm_first. وفي reply قل لأنس باختصار وش بتسجّل.
- أنس قال إن شكوى انحلت («شكوى فلانة انحلت، كلمناها…») → complaint_resolve: code (#C…) + how = كيف انحلت بكلامه. مو متأكد أي شكوى؟ اسأله وعدّد له المفتوحة.
- رسالة محوّلة فيها شكوى مراجع (من الخاص أو مكان ثاني) أو أنس قال «سجّل شكوى…» → complaint_add: text = الشكوى بجملة واضحة، name = مين نقلها، patient و about لو معروفة، how لو قال إنها انحلت. (رسالة محوّلة عن دوام الأطباء تبقى زي ما هي فوق.)
- «أرسل» / «أرسلها» / «تمام أرسل» بعد رسالة جاهزة (#T) → task_send: code (آخر #T فيه رسالة جاهزة لو ما حدد)، و text = النص بعد تعديله لو طلب تعديل (اكتب النص كامل). البوت يرسلها في قروب الشكاوي ردّاً على رسالة الطلب.
- «خلصت» / «سويتها» عن طلب #T → task_done (code + how لو قال كيف). «لا تسويها / انسه» → task_drop.
- «وش الشكاوي / ملخص الشكاوي» → complaints_summary.
- لا تقول إن الشكوى انحلت أو الرسالة انرسلت إلا بفعل.

تراخيص الممارسين (تحت «تراخيص الممارسين» — أنس يرسل ملفات PDF والبوت يقراها؛ كل ترخيص يدخل آخر شهرين ينرسل عنه مرة وحدة في قروب الشكاوي):
- «ترخيص فلان تجدد لين …» → license_renew: code (#L…) لو موجود في القائمة أو name = اسمه، و end_date = تاريخ الانتهاء الجديد YYYY-MM-DD.
- «وش التراخيص اللي بتنتهي / مين ترخيصه قرب» → license_list.
- «فلان ترخيصه بالحرمين / بالزهراء (تالا) / بصفا (وطنك) / بالسليمانية / بالبوادي» → license_branch: name = اسم الطبيب، branch = اسم الفرع (الزهراء = تالا، صفا = وطنك). أسماء الفروع لأنس: البوادي، الحرمين، صفا، السليمانية، الزهراء. (كل طبيب ترخيص واحد في فرع واحد؛ يتحدّث في موقع الإجازات.)
- «مين باقي ما عنده ترخيص / مين ماعندك ترخيصه / مين ناقص ترخيصه / الدكاترة اللي ما رسلت ترخيصهم» → license_missing (مو license_list — هذا عن اللي ما وصل ترخيصهم أصلاً).`;

const SCHEMA = { type: "OBJECT", properties: {
  understood: { type: "STRING" },
  reply: { type: "STRING" }, confirm_first: { type: "BOOLEAN" }, use_proposal: { type: "BOOLEAN" },
  actions: { type: "ARRAY", items: { type: "OBJECT", properties: {
    type: { type: "STRING", enum: ["status", "cancel_plan", "schedule", "info", "clinic_tel", "vacation", "end_vacation", "cancel_vacation", "add_doctor", "move_doctor", "remove_doctor", "restore_doctor", "branch_day", "alias", "remove_alias", "pending_doctor", "option", "resolve", "undo", "reports", "complaint_add", "complaint_resolve", "complaint_reopen", "task_send", "task_done", "task_drop", "complaints_summary", "license_renew", "license_list", "license_missing", "license_branch", "group_send", "friday_unit", "friday_draft", "prep_done", "prep_drop"] },
    text: { type: "STRING" }, how: { type: "STRING" }, patient: { type: "STRING" }, about: { type: "STRING" },
    doctor_id: { type: "STRING" }, doctor_name: { type: "STRING" }, kind: { type: "STRING" }, date: { type: "STRING" },
    start_time: { type: "STRING" }, end_time: { type: "STRING" }, until_next_day: { type: "BOOLEAN" }, at_time: { type: "STRING" }, delay_minutes: { type: "INTEGER" },
    mode: { type: "STRING" }, days: { type: "ARRAY", items: { type: "INTEGER" } }, start_date: { type: "STRING" }, end_date: { type: "STRING" }, return_date: { type: "STRING" },
    name: { type: "STRING" }, spec: { type: "STRING" }, dept: { type: "STRING" }, room: { type: "STRING" }, ext: { type: "STRING" }, fee: { type: "STRING" }, alias: { type: "STRING" },
    branch: { type: "STRING" }, clear: { type: "BOOLEAN" }, code: { type: "STRING" }, decision: { type: "STRING" }, n: { type: "INTEGER" }, on: { type: "BOOLEAN" },
    shifts: { type: "ARRAY", items: { type: "OBJECT", properties: { start_time: { type: "STRING" }, end_time: { type: "STRING" } } } }, until_return_of: { type: "STRING" } }, required: ["type"] } } },
  required: ["understood", "reply"], propertyOrdering: ["understood", "reply", "confirm_first", "use_proposal", "actions"] };

async function callAI(system, contents, { models, temp = 0.3 } = {}) {   // (3.0.0) Claude ثم Gemini عبر ai.js
  const out = await ai({ system, contents, schema: SCHEMA, temp, maxTokens: 8192, timeout: 60000, label: "الخاص", models: models || A.models, check: o => typeof o?.reply === "string" });
  if (!out) return null;
  if (!Array.isArray(out.actions)) out.actions = [];
  return out;
}

/* ---------- الرسالة من أنس ---------- */
// (3.4.0) الأطباء المذكورين في السؤال (أو آخر كلامنا) → سجلهم كامل (أسبوعين)
function mentionedIds(text) {
  const ws = A.norm(String(text || "")).split(/\s+/).map(w => w.replace(/^(د|ود|و|لد|ل)(?=[\u0600-\u06FF]{3})/, ""));
  return A.docs().filter(d => nameKeys(d).some(k => ws.some(w => nameHit(w, k)))).map(d => d.id);
}
async function buildCtx(text = "") {
  const t = A.nowR(), tomorrow = A.isoPlus(t.iso, 1);
  const [planD, pdD, pcD, rmD] = await Promise.all([A.db.doc("board/bawadi_plan").get(), A.db.doc("bot/pending_doctors").get(), A.db.doc("bot/pending_clarify").get(), A.db.doc("bot/removed_doctors").get()]);
  const removed = (rmD.data()?.items || []).filter(x => Date.now() - x.at < 30 * 864e5);
  const plans = (planD.data()?.items || []).filter(i => i.date >= t.iso).sort((a, b) => a.date.localeCompare(b.date));
  const pdocs = (pdD.data()?.items || []).filter(i => Date.now() - i.at < 7 * 864e5);
  const pclar = (pcD.data()?.items || []).filter(i => Date.now() - i.at < 12 * 3600e3);
  const night = t.m < 300 ? `\nملاحظة: الساعة الحين بعد 12 بالليل — «اليوم» بدأ للتو (${dayName(t.iso)})، واللي قبله ${dayName(A.isoPlus(t.iso, -1))}.` : "";
  const system = RULES + lessonsBlock() + `\n\nالحين: ${dayName(t.iso)} ${t.iso} الساعة ${hh(t.m)} (بكرة ${dayName(tomorrow)} ${tomorrow}).${night}
الأيام الجاية: ${[2, 3, 4, 5, 6].map(i => dayName(A.isoPlus(t.iso, i)) + " " + A.isoPlus(t.iso, i)).join("، ")}
\n## جدول أطباء البوادي (id | الاسم | أسماء ثانية | القسم | الأيام | الدوام | …)\n${doctorsBlock()}
\n## الإجازات (الحالية والجاية) — يوم الرجوع/المباشرة محسوب جاهز: انقله زي ما هو، لا تحسبه ولا تقول «يباشر» بآخر يوم إجازة\n${vacBlock(t.iso)}
\n## التغييرات يوم يوم (للرسايل)\n${changesBlock(t.iso, plans)}
\n## حالات اليوم ${t.iso} (على الموقع والأداة الحين)\n${todayBlock(t.iso)}
\n## خطط محفوظة لأيام جاية (تنطبق أول يومها)\n${planBlock(plans)}
\n## طلبات تنتظر أنس\n${pendingBlock(pdocs, pclar)}
\n## آخر رسايل القروب (وش سوى البوت فيها)\n${groupBlock()}
\n## أطباء انشالوا مؤخراً من الجدول (id | الاسم | القسم | متى | مين)\n${removed.map(x => `${x.doc.id} | ${A.shortName(x.doc.name)} | ${x.dep.name} | ${new Date(x.at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })} | ${x.by}`).join("\n") || "—"}
\n## أيام في فروع ثانية (يوم واحد)\n${(A.getBoard()?.awayDays || []).filter(x => x.date >= t.iso).map(x => `${A.shortName(docOf(x.doctorId)?.name || x.doctorId)}: ${x.date} في ${x.branch}`).join("\n") || "—"}
\n## اقتراح ينتظر موافقته\n${proposal ? proposal.summary : "—"}${changeLog(text ? (() => { const a = mentionedIds(text); return a.length ? a : mentionedIds(chat.slice(-4).map(x => x.text).join(" ")); })() : [], /(اسبوع|أسبوع|امس|أمس|قبل امس|الايام|الأيام|سجل|وش صار|ايش صار|شو صار|تغيير|تغييرات|متغيرات)/.test(text))}${AS ? AS.block() : ""}`;
  return { system, plans, pdocs, pclar };
}
// (3.0.0) قواعد ثابتة بعد الذكاء (rules.js)
// (3.7.2) إجازات الطبيب اللي يقصدها «مو في إجازة»: اللي تغطي اليوم أو تبدأ اليوم/بكرة — ولو ما فيه وعنده إجازة جاية وحدة بس فهي المقصودة
export function vacPick(id, iso = A.nowR().iso, nowOnly = false) {                   // nowOnly: «ماهي في إجازة» = الحالية بس، ما تنشال إجازة بعد شهر
  const d = docOf(id), tm = A.isoPlus(iso, 1);
  const L = (A.getBoard()?.vacations || []).filter(v => (v.doctorId === id || (d?.code && String(v.code) === String(d.code))) && v.start && (!v.end || v.end >= iso));
  const near = L.filter(v => v.start <= tm);
  return near.length || nowOnly ? near : L.length === 1 ? L : [];
}
const YES_RM = { test: t => saidYesRemove(A.norm(t)) };                         // (3.8.0) نفس قاعدة القروب: «تمام خله» / «اوكي لا تشيله» = يبقى
const isBotQ = q => /✅|📋|↩️|🗓|🌙|🔎|اللي (?:بسويه لو وافقت|كنت بسويه):|أطبّق؟|ما سويت هذا|ما انحفظ|ما دخل في الاقتراح|اعتماد النقطة|آخر دوام له [^\n]*، وبعده|#[A-Z0-9]{3,5}(?![A-Z0-9])/.test(String(q || ""));   // رسالة من البوت نفسه (تقرير / اقتراح)
const START_W = /(^|\s)[وف]?(تبدا|يبدا|تبدي|بدايتها|بدايته|بدايه\s+(ال)?اجاز\S*|تتاجل|تاجلت|اجلها|اجلت|تتقدم|تقدمت|قدمها)(\s|$)/;
/** كلام الطبيب نفسه من النص (النص كله لو ما انذكر غيره). سطر ما فيه غيره = السطر كله؛ سطر فيه أكثر من طبيب = من اسمه لين الاسم اللي بعده، وأول واحد في السطر له اللي قبل اسمه («إجازة مفتوحة للدكتورة هند … ود ياسر …») */
const vacSeg = (a, src) => {
  const d = docOf(a.doctor_id), all = d ? mentioned(src, A.docs()) : []; if (!d || all.length <= 1) return src;
  const out = [];
  for (const line of String(src || "").split(/\n+/)) {
    const L = mentioned(line, A.docs()); if (!L.some(x => x.id === d.id)) continue;
    if (L.length === 1) { out.push(line); continue; }
    const at = x => { const g = segsFor(x, line)[0]?.[0]; return g ? line.indexOf(g) : -1; }, mine = segsFor(d, line).map(g => g[0]), i0 = at(d);
    if (i0 > 0 && L.every(x => x.id === d.id || at(x) < 0 || at(x) > i0)) out.push(line.slice(0, i0));
    out.push(...mine);
  }
  return out.length ? out.join("\n") : src;
};
/**
 * (3.9.3) قواعد ثابتة بعد الذكاء (29/12):
 *  • «آخر يوم له يوم كذا» = اليوم المذكور دوام عادي، واللي بعده (إجازة / غير متواجد / فرع ثاني) يبدأ من اليوم التالي. ما ينحذف إلا لو كتب «احذفه/شيله».
 *  • «دوامه … إلى يوم الخميس» = من الحين لين الخميس (مو «الخميس بس»).
 *  • «4-1 البوادي ⏎ 9-4 الحرمين» = ينحفظ ساعات البوادي بس.
 */
function dayRules(list, T2, txt, quoted = "") {
  const t = A.nowR(); let out = list.slice();
  const S0 = quoted && !isBotQ(quoted) ? T2 : txt;   // تقرير البوت المسحوب ما تنقرا منه القاعدة (فيه «آخر دوام له…» حقنا)
  const named = mentioned(S0, A.docs()), actIds = [...new Set(out.filter(a => a.doctor_id && !a.__bad).map(a => a.doctor_id))];
  const pool = named.length ? named : actIds.length === 1 ? [docOf(actIds[0])].filter(Boolean) : [];
  for (const d of pool) {
    const src = pool.length === 1 ? S0 : segsFor(d, S0).map(s => s[0]).join("\n"); if (!src) continue;
    const bh = bawadiHours(src), until = untilDayIn(src, t.iso);
    if (bh || until) out = out.map(a => {
      if (a.doctor_id !== d.id || a.__bad) return a;
      const isSt = a.type === "status" && a.kind === "starts_at", isSc = a.type === "schedule" && !["week", "set_days", "only_days"].includes(a.mode) && !a.until_return_of;
      if (!isSt && !isSc) return a;
      let o = a; const sh = shiftsOf(isSt ? { from: a.from ?? a.at, until: a.until } : a);
      if (bh && sh?.length) {
        const fit = bawadiFit(bh, Math.min(...sh.map(x => x.s)), Math.max(...sh.map(x => x.e > x.s ? x.e : x.e + 1440)));
        if (fit) { const { shifts, at, ...r } = o; o = { ...r, from: hh(fit.f % 1440), until: hh(fit.t % 1440), __bw: true }; }
      }
      if (until && until > t.iso && !PERMW.test(nn(src))) {
        const F = o.from ?? o.at, U = o.until;
        if (isSt && F && U && (!ISO(o.date) || o.date === until || o.date === t.iso)) { const { kind, date, at, ...r } = o; o = { ...r, type: "schedule", mode: "all_days", from: F, until: U, end_date: until, __until: true }; }
        else if (isSc && !ISO(o.end_date)) {                                         // «من السبت … لين الخميس»: الخميس اللي بعد البداية، مو اللي قبلها
          const st = ISO(o.start_date) && o.start_date > t.iso ? o.start_date : "", u2 = st ? untilDayIn(src, st) : until;
          if (u2 && (!st || u2 > st)) o = { ...o, end_date: u2, __until: true };
        }
      }
      return o;
    });
    if (bh && out.some(a => a.doctor_id === d.id && a.__bw)) out = out.filter(a => !(a.doctor_id === d.id && a.type === "branch_day"));   // الشفت الثاني في فرع ثاني ما يهمنا — ما ينحط «يوم في فرع ثاني» فوق دوام البوادي
    const L = pool.length > 1 && /(^|\s)(لهم|لهن|لهما)(\s|$)/.test(nn(S0)) ? null : lastDayIn(src, t.iso);   // «آخر يوم لهم» = جملة مشتركة لأكثر من طبيب → ما نطبّقها على واحد ونترك الثاني
    if (L && L.day >= t.iso) {
      const X = L.day, after = L.after, aft = afterLastDay(src);
      const plan = lastDayPlan((A.getBoard()?.vacations || []).filter(v => v.doctorId === d.id || (d.code && String(v.code) === String(d.code))), t.iso, X, after), tv = plan.v || null;
      if (plan.mode === "ask") {                                                    // في إجازة شغّالة الحين وتغطي ذاك اليوم → «آخر يوم» لها معنيين: ما نخمّن، نسأل أنس
        const why = `د. ${A.shortName(d.name)} مسجّل في إجازة الحين، و«آخر يوم ${dayName(X)}» لها معنيين — اكتب لي أيهم: «إجازته لين ${dayName(X)} ${dmy(X)}» أو «يرجع يداوم وآخر دوام له ${dayName(X)}»`;
        const mine = out.filter(a => a.doctor_id === d.id && !a.__bad);
        out = mine.length ? out.map(a => a.doctor_id === d.id && !a.__bad ? { ...a, __bad: why } : a) : [...out, { type: "vacation", doctor_id: d.id, __bad: why }];
        continue;
      }
      // الذكاء نفسه فهم إنه بيغيب / يطلع؟ لو لا (رجّع شي ثاني أو ولا شي) → القاعدة لحالها ما تحفظ: تعرض وتنتظر «نعم»
      const early = a => a.type === "vacation" && ISO(a.end_date) && a.end_date < X && (!ISO(a.start_date) || a.start_date < X);   // إجازة ثانية تخلص قبل آخر يوم («إجازة بكره وآخر يوم لها الخميس») → ما تنلمس
      const understood = out.some(a => a.doctor_id === d.id && (a.type === "remove_doctor" || (!a.__bad && ((a.type === "vacation" && !early(a)) || a.type === "branch_day" || (a.type === "status" && a.kind === "absent_today")))));
      // السطر اللي ينحفظ: من اليوم التالي. إجازة مسجّلة تغطي ذاك اليوم = نفسها تتأخر بدايتها ونهايتها ونوعها يبقون (إلا لو كتب غيرهم). اللي خلصت قبل ما تنلمس (سطر جديد)
      const mk = (r, aiEnd) => {
        const written = ISO(aiEnd) && aiEnd >= after && endWritten(src, after, t.iso);
        const sep = plan.mode === "later" && written && aiEnd < tv.start, use = tv && !sep ? tv : null;   // كتب نهاية قبل الإجازة المسجّلة الجاية → سطر لحاله، ما تندمج
        const end = written ? aiEnd : use && plan.mode !== "later" && use.end && use.end >= after ? use.end : "";
        return { ...r, type: "vacation", doctor_id: d.id, start_date: after, ...(end ? { end_date: end } : { __open: true }), __last: X, __start: true,
          vtype: aft.explicit || !use || plan.mode === "later" ? aft.label : use.type || aft.label, ...(use ? { __vid: use.id || "", __vstart: use.start } : { __new: true }),
          ...(use && plan.mode === "later" ? { __confirm: true, __note: `عنده إجازة مسجّلة من ${dmy(use.start)}${use.end ? " لين " + dmy(use.end) : " (مفتوحة)"} — بتندمج في هذي` } : {}) };
      };
      let kept = false, has = false;
      out = out.flatMap(a => {
        if (a.doctor_id !== d.id) return [a];
        if (a.type === "remove_doctor") { if (aft.kind === "remove") return [a.__bad ? a : { ...a, start_date: after, __last: X }]; kept = true; return []; }   // ما كتب «احذفه» → ما فيه حذف ولا سؤال عنه
        if (a.__bad) return [a];
        if (a.type === "status" && a.kind === "absent_today" && [X, after].includes(ISO(a.date) ? a.date : t.iso)) return [];
        if (a.type === "branch_day" && aft.kind === "branch") return [];
        if (a.type !== "vacation" || early(a)) return [a];
        if (has) return []; has = true;
        const { end_date, __open, __fixed, ...r } = a;
        return [mk(r, end_date)];
      });
      if (!has) out.push({ ...mk({}, ""), __auto: "آخر يوم", ...(understood ? {} : { __confirm: true }) });
      if (kept) out = out.map(a => a.type === "vacation" && a.doctor_id === d.id && a.__last ? { ...a, __kept: true } : a);
    }
  }
  return out;
}
function guardActs(list, T2, txt = "", quoted = "") {
  const t = A.nowR(); let out = [];
  const askedRm = /اشيله من الجدول/.test(nn(quoted)), yesRm = YES_RM.test(nn(txt).trim());   // (3.7.2) رد على سؤال البوت نفسه «أشيله من الجدول؟»
  for (let a of list) {
    // إجازة مفتوحة → بدون نهاية (كانت تنحفظ يوم واحد)
    // (3.9.3) 29/12: «إجازته المفتوحة تبدأ من 1/1» انحفظت «لين 31/12» — الذكاء حط نهاية من عنده. «مفتوحة» في كلام الطبيب نفسه وما فيه نهاية مكتوبة = بدون نهاية مهما رجّع.
    //   «مفتوحة» جاية من تقرير البوت المسحوب بس (أو من سطر طبيب ثاني) → مثل قبل: تنفتح بس لو الذكاء ما رجّع نهاية
    if (a.type === "vacation") {
      const own = vacSeg(a, quoted && !isBotQ(quoted) ? T2 : txt), noEnd = !ISO(a.end_date) || a.end_date === a.start_date, me = a;
      // إجازتين لنفس الطبيب في رسالة وحدة («إجازة بكره … وبعدها إجازة مفتوحة»): «مفتوحة» للي بدون نهاية، واللي لها نهاية تبقى مثل ما هي
      const sib = ISO(a.end_date) && list.some(b => b !== me && b.type === "vacation" && b.doctor_id === a.doctor_id && !ISO(b.end_date));
      if (!sib && (isOpenEnded(own) ? (noEnd || !endWritten(own, a.start_date, t.iso)) : (noEnd && isOpenEnded(vacSeg(a, T2))))) { const { end_date, ...r } = a; a = { ...r, __open: true, ...(ISO(end_date) && end_date !== a.start_date ? { __fixed: true } : {}) }; }
    }
    if (a.type === "vacation" && START_W.test(nn(txt))) a = { ...a, __start: true };   // (3.9.3) «تبدأ من / بدل» = أنس يحدد البداية بنفسه
    // «إجازته تبدأ من 1/1» وما كتب نهاية: النهاية المسجّلة تبقى مثل ما هي (مفتوحة تبقى مفتوحة) — ما نسأله «لين متى» عن شي ما غيّره
    if (a.type === "vacation" && a.__start && !a.__open && !ISO(a.end_date) && ISO(a.start_date)) { const cur = vacPick(a.doctor_id); if (cur.length === 1) a = !cur[0].end ? { ...a, __open: true } : cur[0].end >= a.start_date ? { ...a, end_date: cur[0].end } : a; }
    // الشيل النهائي بكلام صريح بس — «في الصفا» = يوم في فرع ثاني
    // (3.7.2) «نعم» على سؤال البوت «أشيله من الجدول؟» = هو التأكيد الصريح — ما يتحول ليوم في فرع (26/12: رامي انحفظ «في فرع فرع»). وغير «نعم» = ما ينشال
    if (a.type === "remove_doctor" && askedRm) {
      const dR = docOf(a.doctor_id), asked = A.norm(String(quoted).split(/بيروح من الفرع/)[0]);   // (3.8.0) الطبيب اللي سأل عنه السؤال نفسه، مو طبيب ثاني مكتوب في الرسالة المنقولة
      if (!yesRm && !isPermanentLeave(txt)) a = { ...a, __bad: "ما رديت «نعم» على سؤال الشيل — ما شلته من الجدول" };
      else if (dR && !asked.includes(A.norm(A.shortName(dR.name)))) a = { ...a, __bad: `السؤال مو عن د. ${A.shortName(dR.name)} — ما شلته` };
    }
    else if (a.type === "remove_doctor" && !isPermanentLeave(T2)) {
      const br = branchIn(T2);
      if (br) a = { type: "branch_day", doctor_id: a.doctor_id, branch: br, date: ISO(a.start_date) ? a.start_date : t.iso };
      else a = { ...a, __bad: "شيل نهائي من الجدول؟ ما قلت إنه ترك العمل — أكّد لي «شيله نهائياً» لو هذا المقصود" };
    }
    out.push(a);
  }
  out = dayRules(out, T2, txt, quoted);                                            // (3.9.3) «آخر يوم له يوم كذا» · «إلى يوم الخميس» · دوام مقسوم بين فرعين
  // (3.7.2) «فلان مو في إجازة / ليس إجازة / إجازته غلط» (بدون يوم محدد) → إجازته المسجلة تنلغي كلها، وما تنحفظ إجازة من كلام ينفيها
  if (deniesVacation(txt) && mentioned(txt, A.docs()).length <= 1) {               // (3.8.0) «هند مو في إجازة، ريم اللي في إجازة» = طبيبين → للذكاء
    const ids = [...new Set(out.filter(a => ["status", "vacation", "end_vacation", "cancel_vacation"].includes(a.type) && !a.__bad).map(a => a.doctor_id).filter(Boolean))];
    for (const id of ids.length === 1 ? ids : []) {                                // طبيب واحد بس — رسالة فيها أكثر من طبيب تبقى للذكاء (ما نعرف النفي لمين)
      const V = vacPick(id, t.iso, !/(^|\s)(الغ|الغي|الغاء|شيل|شيلي|شل|احذف|امسح|كنسل)(\s|$)/.test(nn(txt)));
      if (!V.length) { out = out.map(a => a.doctor_id === id && a.type === "vacation" ? { ...a, __bad: "كلامك يقول إنه مو في إجازة — ما حفظت عليه إجازة" } : a).filter(a => !(a.doctor_id === id && a.type === "cancel_vacation")); continue; }
      const at = out.findIndex(a => a.doctor_id === id);
      out = out.filter(a => !(a.doctor_id === id && ["vacation", "end_vacation", "cancel_vacation"].includes(a.type)));
      out.splice(Math.max(0, Math.min(at, out.length)), 0, { type: "cancel_vacation", doctor_id: id, __vac: V.map(v => ({ start: v.start, end: v.end || "" })) });
    }
  }
  out = out.map(a => a.type === "cancel_vacation" && !a.__vac ? { ...a, __vac: vacPick(a.doctor_id, t.iso).map(v => ({ start: v.start, end: v.end || "" })) } : a);
  // «فلان بدل فلان» → البديل ياخذ شفتات الغايب لين يرجع (لو الذكاء نساها)
  // (3.8.0) + «وسيكون بديلها فلان بنفس الشفت». سؤال أو نفي أو «اليوم بس» = ما نسوي دوام مؤقت
  const off = id => (A.getBoard()?.vacations || []).some(v => v.doctorId === id && (!v.end || v.end >= t.iso)) || out.some(a => a.type === "vacation" && a.doctor_id === id);
  const pairs = coverPairs(T2, idsIn).map(p => p.amb && !off(p.abs) && off(p.sub) ? { sub: p.abs, abs: p.sub } : p).map(p => ({ sub: docOf(p.sub), abs: docOf(p.abs) })).filter(p => p.sub && p.abs);
  // (3.8.4) بديل ليوم واحد: انحفظ له شفت الغايب → الغايب «غير متواجد» ذاك اليوم (أو يبقى له باقي دوامه)، لو ما انكتب عنه شي ثاني
  if (coverSaid(T2)) for (const { sub, abs } of pairs) {
    const a = out.find(a => a.type === "status" && a.doctor_id === sub.id && a.kind === "starts_at" && !a.__bad); if (!a || out.some(x => x.doctor_id === abs.id)) continue;
    const on = ISO(a.date) ? a.date : t.iso, wd = new Date(on + "T12:00:00Z").getUTCDay(), td = A.getToday?.(), f = toMin(a.from ?? a.at), u = toMin(a.until);
    if (!(abs.workdays || []).includes(wd) || (A.getBoard()?.vacations || []).some(v => v.doctorId === abs.id && v.start <= on && (!v.end || v.end >= on)) || (on === t.iso && td?.date === on && td.st?.[abs.id]?.kind === "absent")) continue;
    const R = f == null || u == null ? null : coverRest(shFor(abs, wd), [{ s: f, e: u }]); if (!R) continue;
    out.push({ type: "status", doctor_id: abs.id, ...(ISO(a.date) ? { date: a.date } : {}), ...(R === "all" ? { kind: "absent_today" } : { kind: "starts_at", from: hh(R.s % 1440), until: hh(R.e % 1440) }), __auto: "بدل" });
  }
  if (!standingCover(T2)) return tidy(out);
  for (const { sub, abs } of pairs) out = out.map(a => a.type === "schedule" && a.doctor_id === sub.id && !ISO(a.end_date) && !a.until_return_of && !PERMW.test(nn(txt))
    ? { ...a, until_return_of: abs.id, ...((shiftsOf(a) || []).length ? {} : { mode: "all_days", shifts: (abs.shifts || []).map(x => ({ start_time: hh(x.s), end_time: hh(x.e) })) }) } : a);
  for (const { subName, absName, sub: s0, abs: a0 } of [...pairs, ...(pairs.length ? [] : substitutions(T2))]) {
    const pre = x => { const w = String(x).split(/\s+/); for (let k = Math.min(3, w.length); k >= 1; k--) { const d = resolveName(w.slice(0, k).join(" "), A.docs(), A.norm); if (d) return d; } return null; };   // (3.0.1) اسم الغايب من أول كلماته
    const sub = s0 || resolveName(subName, A.docs(), A.norm), abs = a0 || resolveName(absName, A.docs(), A.norm) || pre(absName);   // (3.8.0) بدون بحث بجزء من الاسم: «مين بدل فلان» كانت تلقط طبيب ما انذكر
    if (!sub || !abs || sub.id === abs.id) continue;
    if (out.some(a => a.type === "schedule" && a.doctor_id === sub.id)) continue;
    const sh = (abs.shifts || []).map(x => ({ start_time: hh(x.s), end_time: hh(x.e) }));
    if (!sh.length) continue;
    const vac = (A.getBoard()?.vacations || []).find(v => v.doctorId === abs.id && (!v.end || v.end >= t.iso))
      || out.find(a => a.type === "vacation" && a.doctor_id === abs.id && (a.__open || !ISO(a.end_date) || a.end_date >= t.iso)) && { start: out.find(a => a.type === "vacation" && a.doctor_id === abs.id).start_date || t.iso };
    if (!vac) continue;                       // الغايب مو في إجازة = تبديل ليوم واحد → الذكاء يتعامل معه، ما نسوي دوام مؤقت
    out.push({ type: "schedule", doctor_id: sub.id, mode: "all_days", shifts: sh, start_date: vac && vac.start > t.iso ? vac.start : t.iso, until_return_of: abs.id, __auto: "بدل" });
  }
  return tidy(out);
}
// الإجازة تنحفظ قبل دوام البديل (البديل مربوط برجوع صاحب الإجازة)
const tidy = L => L.some(a => a.until_return_of) ? [...L.filter(a => a.type === "vacation"), ...L.filter(a => a.type !== "vacation")] : L;
/** الأطباء المكتوبين في نص، بترتيب كتابتهم */
function idsIn(t) {
  const w = String(t || "").split(/\s+/).filter(Boolean), out = []; if (!w.length) return out;
  for (let k = 1; k <= w.length; k++) for (const d of mentioned(w.slice(0, k).join(" "), A.docs())) if (!out.includes(d.id)) out.push(d.id);
  const all = new Set(mentioned(t, A.docs()).map(d => d.id)); return out.filter(id => all.has(id));
}
// الأفعال من رد الذكاء + تعبئة الناقص من الكلام نفسه (الرسالة المقتبسة، ردّه، وفهمه)
function prepActs(o, txt, quoted) {
  const R = [o.understood, o.reply].filter(Boolean).join("\n"), T2 = [quoted, txt].filter(Boolean).join("\n");
  // (3.8.0) كتب وقت بنفسه؟ الأوقات تنقرا من كلامه هو بس — كان يسحب التقرير ويكتب وقت جديد، والكود يرجّع الوقت القديم المكتوب في التقرير
  const own = lat(txt).replace(/\d{1,4}\s*[\/-]\s*\d{1,2}(\s*[\/-]\s*\d{2,4})?/g, " "), TT = timesIn(own).length || /(^|\s)(من|الى|إلى|الي|لين|الين|الساعه|الساعة|ل)\s*\d{1,2}(?!\d)/.test(own) ? txt : T2;
  return guardActs(uniq((Array.isArray(o.actions) ? o.actions : []).map(normA).map(a => fillDept(a, o.reply, txt)).map((a, i, all) => fillTimes(a, R, TT, all.filter(NEEDS_T).length > 1)).map(a => fillShifts(a, TT, R)).map(a => lineTimes(a, TT)).map(a => fixAmPm(a, TT)).map((a, i, all) => fillBack(a, all)).map(a => fillVac(a, R, T2)).map(a => fillDate(a, o.reply, txt)).map(a => fillNew(a, txt, T2))).filter(a => !a.__drop), T2, txt, quoted);
}

export async function handle(m, text, { forwarded = false } = {}) {
  if (!aiReady()) return false;
  const ci = m.message?.extendedTextMessage?.contextInfo || {};
  const q = ci.quotedMessage; let quoted = (q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || "").trim();
  let user = (forwarded ? "[رسالة محوّلة من قروب الاستقبال]\n" : "") + (quoted ? `[يرد على: «${quoted.slice(0, 2500)}»]\n` : "") + text;
  // (2.19.0) جواب على سؤال جاهز (المدة، الرجوع من الإجازة) → بدون الذكاء
  if (!forwarded && !quoted && isVacQuery(text)) { noteIn(user); const t = vacList(); await A.dmAdmin(t); return true; }
  if (!forwarded && !quoted) { const lc = lessonCmd(text); if (lc) { noteIn(user); await A.dmAdmin(lc); return true; } }   // (3.5.0) «قاعدة: …» / «القواعد» / «انس القاعدة 2»
  if (!forwarded) {
    const pr = await AS.pre({ text, quoted, lastOut: lastModel() }).catch(e => { A.log.warn({ err: String(e?.message || e) }, "رد سؤال"); return null; });
    if (pr) { noteIn(user); await A.dmAdmin(pr.msg || "تمام."); return true; }
    const dq = await durPre(text, quoted).catch(e => { A.log.warn({ err: String(e?.message || e) }, "رد المدة"); return null; });
    if (dq) { noteIn(user); chat[chat.length - 1].ans = 1; if (typeof dq === "string") await A.dmAdmin(dq); return true; }   // ans: جواب على سؤال جاهز — ما يقطع ربط الجواب اللي بعده بسؤال ثاني مفتوح   // (3.9.5) quiet = الرد انرسل قبل (سؤال ثاني)
  }
  // (3.9.3) «اعتمد 2» على تقرير المراجعة: «الأقرب» حق النقطة يمر على الفهم العادي وينعرض أول — ما ينحفظ شي بدون «نعم»
  let adopt = null;
  if (!forwarded && (quoted || !proposal?.actions?.length)) {
    adopt = adoptOf(text, quoted, lastFull || lastModel() || "");
    if (adopt?.msg) { noteIn(user); await A.dmAdmin(adopt.msg); return true; }
    if (adopt) { user = adopt.text; text = adopt.rules; quoted = ""; }   // الذكاء يشوف النقطة كاملة، والقواعد الثابتة تمشي على الرسالة + «الأقرب»
  }
  // (3.7.1) تصحيح لتغيير انحفظ = نتراجع عنه أول (بالكود)، وبعدها الذكاء يطبّق الصح على جدول نظيف — ما يبقى الغلط تحت الصح
  let corr = null, corrKept = [];
  if (!forwarded && guardOn() && !adopt) {
    const ct = corrTarget({ text, quoted, lastBot: lastFull || lastModel(), hasProposal: !!proposal?.actions?.length });
    if (ct) corr = await beginCorrection(ct).catch(e => { A.log.warn({ err: String(e?.message || e) }, "بداية التصحيح"); return null; });
    if (corr) user += `\n[النظام] كلام أنس هذا تصحيح للتغيير #${corr.code}. النظام تراجع عنه الحين (${corr.names.join("، ")} رجعوا مثل ما كانوا قبله)، والجدول اللي قدامك هو الجدول بعد التراجع.\nالرسالة الأصلية: «${corr.orig}»\nاللي كان انحفظ منها وانلغى: ${corr.what}\nالمطلوب: طبّق الصح كامل من جديد حسب الرسالة الأصلية + تصحيح أنس (كل طبيب له تغيير لازم يرجع في actions). لا تفترض إن أي جزء من التغيير القديم باقي. لو تصحيحه ما يوضّح الصح اسأله سؤال واحد و actions فاضية.`;
  }
  const corrHead = () => corr ? `↩️ رجّعت التغيير السابق أول (#${corr.code}): ${corr.names.join("، ")} ${corr.names.length > 1 ? "رجعوا مثل ما كانوا" : "رجع مثل ما كان"} قبله${corrKept.length ? ` — و${corrKept.join("، ")} خلّيته زي ما انحفظ لأن تصحيحك ما يخصه` : ""}.\n\n` : "";
  const dmC = t => A.dmAdmin(corrHead() + (adopt ? adopt.head : "") + t);
  // (3.8.6) «نعم» على اقتراح معروض = ينفّذ الاقتراح نفسه كامل بالكود. 28/12: الذكاء رجّع جزء من الاقتراح والباقي راح بدون تنبيه، و«نعم» على الحذف كانت ترجّع نفس السؤال كل مرة
  const pq = corr || forwarded ? null : propReply(text, quoted);
  if (pq === "old") { noteIn(user); await dmC("هذا اقتراح قديم، وما سويت منه شي الحين. اكتب لي الطلب مرة ثانية."); return true; }
  if (pq === "no") { proposal = null; persist(); noteIn(user); await dmC("تمام، ما سويت شي من الاقتراح."); return true; }
  const { system, pdocs, pclar } = await buildCtx(user);
  const hist = chat.filter(x => Date.now() - x.at < 24 * 3600e3).slice(-16).map(x => ({ role: x.role, parts: [{ text: x.text }] }));
  while (hist.length && hist[0].role !== "user") hist.shift();
  const contents = []; for (const h of hist) { if (contents.length && contents[contents.length - 1].role === h.role) contents[contents.length - 1].parts[0].text += "\n" + h.parts[0].text; else contents.push(h); }
  if (contents.length && contents[contents.length - 1].role === "user") contents[contents.length - 1].parts[0].text += "\n" + user; else contents.push({ role: "user", parts: [{ text: user }] });
  const sock = A.getSock(), jid = m.key?.remoteJid;
  try { if (jid) await sock?.sendPresenceUpdate("composing", jid); } catch {}
  let out = pq === "yes" ? { understood: "", reply: "تمام.", use_proposal: true, actions: [] } : await callAI(system, contents);
  try { if (jid) sock?.sendPresenceUpdate("paused", jid); } catch {}
  if (!out && corr) { noteIn(user); await dmC("ما قدرت أقرا تصحيحك الحين (الذكاء ما رد) — اكتب لي الصح كامل مرة ثانية."); return true; }   // (3.7.1) التراجع صار؛ لازم يدري
  if (!out) return false;                                        // الذكاء ما رد → group.js يكمل بالطريقة القديمة
  noteIn(user);
  // (3.9.5) جدول أسبوع في الرسالة وما انربط بطبيب واحد → ما ينحفظ منه تغيير دوام (كان ينبني من أول وقت فيه)؛ نسأل «الجدول حق مين؟» والجدول كامل.
  //   الفلترة داخل prep عشان تشمل كل إعادات الذكاء (كانت الإعادة ترجّع نفس الأفعال وتنحفظ والسؤال مفتوح)
  const tb = A.looseTable?.(text) || null; let tblAsked = false;
  const prep = (o, txt) => { const a = weekActs(prepActs(o, txt, quoted), txt); if (txt !== text || o.use_proposal || !tb || tb.cands.length < 2 || a.some(x => x.mode === "week")) return a; return Object.assign(a.filter(x => !(x.type === "schedule" && tb.cands.some(c => c.id === x.doctor_id))), { __tbl: true }); };
  const tblAsk = async a => { if (a?.__tbl && !tblAsked) { tblAsked = true; await A.askTableDm(tb, text); } };
  let actions = prep(out, text);
  await tblAsk(actions); if (tblAsked && !actions.length) return true;
  // فعل ناقص (حقول ما تعبّت) → نرجع للذكاء مرة وحدة يكمّله بدل ما نقول «ما طبّقت»
  const miss = actions.map(a => [a, check(a)]).filter(([, w]) => w);
  if (miss.length && !out.use_proposal) {
    const fix = await callAI(system, [...contents, { role: "model", parts: [{ text: JSON.stringify({ reply: out.reply, actions: out.actions }) }] },
      { role: "user", parts: [{ text: "[النظام] الأفعال هذي ناقصة وما تنفع:\n" + miss.map(([a, w]) => `- ${a.type}: ${w}`).join("\n") + "\nرجّع نفس الرد مع actions كاملة: كل فعل فيه حقوله المطلوبة بالضبط (status: doctor_id, kind, date, start_time/end_time أو at_time حسب النوع — move_doctor: doctor_id و dept باسم قسم من الجدول — add_doctor: name و dept …). لو فعلاً ناقصك معلومة من أنس، اسأله و actions فاضية." }] }]).catch(() => null);
    let fa = fix ? prep(fix, text) : null;
    if (fix && (!fa.length || !fa.some(a => check(a)))) { blog(user, out); out = fix; actions = fa; }
    else {                                                                     // (2.16.1) محاولة ثالثة: نعيد صياغة الطلب خطوة خطوة، بموديل ثاني وحرارة صفر
      const miss2 = (fa || actions).map(a => [a, check(a)]).filter(([, w]) => w);
      const fix2 = await callAI(system, [...contents, { role: "model", parts: [{ text: JSON.stringify({ understood: (fix || out).understood, reply: (fix || out).reply, actions: (fix || out).actions }) }] },
        { role: "user", parts: [{ text: "[النظام] لسى ناقص:\n" + miss2.map(([a, w]) => `- ${a.type}: ${w}`).join("\n") + "\nأعد قراءة كلام أنس والرسالة اللي يرد عليها كلمة كلمة. اكتب understood من جديد: كل طبيب ← المطلوب ← التاريخ YYYY-MM-DD ← الوقت HH:MM (التواريخ والأوقات موجودة في الكلام أو في الرسالة المقتبسة أو في ردك أنت). بعدها actions كاملة. لو فعلاً المعلومة مو موجودة في أي مكان: اسأله سؤال واحد واضح عن الناقص بس، و actions فاضية." }] }],
        { models: [...A.models].reverse(), temp: 0 }).catch(() => null);
      if (fix2) { const f2 = prep(fix2, text); if (!f2.length || f2.filter(a => check(a)).length < miss2.length) { blog(user, out); out = fix2; actions = f2; } }
    }
  }
  await tblAsk(actions); if (tblAsked && !actions.length) return true;
  blog(user, out);
  // (3.7.0) الحارس — الفحص الأول (كود): كل تغيير لازم طبيبه مذكور في كلام أنس نفسه (أو الرسالة اللي يرد عليها، أو آخر كلامه) — رمز ينسخه الذكاء لحاله ما ينقبل
  // (3.7.1) + «اللي قاله = اللي بيحفظه»، ولو الرمز غلط نرجّعه للذكاء مرة وحدة مع أسماء المذكورين ورموزهم (بدل ما نقول لأنس «ما طبّقت»)
  const GON = guardOn();
  let gFixed = [];
  if (GON && actions.length) {
    const recentU = chat.filter(x => x.role === "user" && Date.now() - x.at < 20 * 60e3).slice(-4, -1).map(x => x.text).join("\n");
    const codes = [...String(quoted || "").matchAll(/#([A-Z0-9]{2,3})(?![A-Z0-9])/g)].map(x => x[1]);
    const pend = pclar.filter(i => codes.includes(i.code)).map(i => i.text || "").join("\n");
    const gq = [quoted, pend, corr?.orig || ""].filter(Boolean).join("\n");
    const run = (acts, o) => { const g0 = gateActions(acts, { text, quoted: gq, recent: recentU, lastBot: lastModel() }), sd = sayDo(g0.actions, [o.understood, o.reply].filter(Boolean).join("\n"), text), sk = sayKind(sd.actions, String(o.reply || "")); return { actions: sk.actions, blocked: g0.blocked, fixed: g0.fixed, swapped: sd.swapped, off: sk.off }; };
    let g = run(actions, out);
    if ((g.blocked.length || g.swapped.length) && !out.use_proposal) {
      const names = namedList([text, gq].join("\n"));
      if (names.length) {
        gstat("gate_retry");
        const fixG = await callAI(system, [...contents, { role: "model", parts: [{ text: JSON.stringify({ understood: out.understood, reply: out.reply, actions: out.actions }) }] },
          { role: "user", parts: [{ text: `[النظام] الأفعال مرفوضة: فيها doctor_id لطبيب ما ذكره أنس (${[...new Set([...g.blocked, ...g.swapped])].join("، ")}).\nالأطباء المذكورين في كلامه ورموزهم بالضبط:\n${names.map(x => "- " + x).join("\n")}\nرجّع نفس الرد و actions كاملة من جديد: doctor_id في كل فعل من القائمة هذي بس، و doctor_name = اسم الطبيب كما كتبه أنس.` }] }], { temp: 0 }).catch(() => null);
        if (fixG) { const fa = prep(fixG, text), g2 = run(fa, fixG); if (fa.length && !g2.blocked.length && !g2.swapped.length) { blog(user, fixG); out = fixG; g = g2; g.retried = true; await tblAsk(fa); } }
      }
    }
    actions = g.actions; gFixed = g.fixed;
    if (g.blocked.length || g.fixed.length || g.swapped.length || g.retried) A.log.warn({ blocked: g.blocked, fixed: g.fixed, swapped: g.swapped, retried: !!g.retried, text: String(text).slice(0, 80) }, "الحارس (الخاص)");
  }
  // (2.19.5) «لا …» = رفض الاقتراح دايم (مو بيد الذكاء)، ورسالة طويلة فيها طلبات جديدة مو موافقة
  const nt = nn(text).trim();
  const NO = /^(لا|لاء|لأ|no|الغ|الغي|الغيه|كنسل|cancel|غلط|لا تسوي|لا تطبق|وقف)(\s|$|[،,.!؟])/i.test(nt);
  const YES = /^(ايوه|ايوا|اي|نعم|تمام|طبق|طبقه|طبقها|موافق|اوكي|ok|okay|يلا|سو|سوه|سويه|اعتمد|صح|ابشر|زين|كمل)(\s|$|[،,.!])/i.test(nt);
  if (NO || (out.use_proposal && !YES && nt.length > 60)) { if (out.use_proposal) A.log.warn({ text: nt.slice(0, 80) }, "use_proposal انرفض — مو موافقة"); out.use_proposal = false; if (NO) { proposal = null; persist(); } }
  const shown = proposal?.actions || [], sameAct = (a, b) => a.type === b.type && (a.doctor_id || a.name || "") === (b.doctor_id || b.name || "") && (a.start_date || a.date || "") === (b.start_date || b.date || "");
  const keep = saidKeep(nt) || /(^|\s)(خل|خلي|اترك|الا|عدا|ماعدا|بدون|غير)(\s|$)/.test(nt), agreed = a => YES && !NO && !keep && shown.some(b => sameAct(a, b));   // «تمام خله» = موافقة على الباقي بس، والطبيب ما ينشال
  actions = actions.map(a => a.__bad && agreed(a) ? shown.find(b => sameAct(a, b)) : a);   // وافق على جزء معروض: الفعل المعروض نفسه مفحوص قبل، وما يحتاج يكتب الأسماء مرة ثانية
  // الحذف ما يكفي فيه إن الذكاء يقول «وافق»: لازم كلمة موافقة من أنس نفسه
  if (pq !== "yes" && out.use_proposal && !keep && [...actions, ...(actions.length ? [] : shown)].some(a => a.type === "remove_doctor") && !YES && !/(^|\s)(نعم|ايوه|ايوا|موافق|تمام|اوكي|طبق|طبقه|طبقها|سوه|سويه|شيله|شيلها|شيلهم|احذفه|احذفها|احذفهم|اعتمد)(\s|$)/.test(nt)) {
    await dmC([String(out.reply || "").trim() && noSysAsk(out.reply), `ما سويت شي لسى. ${PROP_HEAD}\n${proposal?.summary || actions.map(describe).join("\n")}\n\nأطبّق؟ رد «نعم» أو «لا».`].filter(Boolean).join("\n\n")); return true;
  }
  if (!out.use_proposal && actions.length && actions.every(agreed)) out.use_proposal = true;
  if (out.use_proposal && shown.length && !actions.length) actions = keep ? shown.filter(a => a.type !== "remove_doctor") : shown;
  if (out.use_proposal && keep) actions = actions.filter(a => a.type !== "remove_doctor");
  const leftOut = out.use_proposal ? shown.filter(b => !actions.some(a => a.type === b.type && (a.doctor_id || a.name || "") === (b.doctor_id || b.name || ""))) : [];   // من الاقتراح وما انطلب ينفّذ → ينكتب، ما يضيع بسكات
  let reply = String(out.reply || "").split("\n").filter(l => !/✅|انحفظ|حفظته|تم الحفظ/.test(l)).join("\n").trim();
  reply = reply.replace(/^\s*(?:ما\s*فيه|مافيه|ما\s*في|بدون|لا\s*يوجد)\s+(?:أي\s+)?(?:أفعال|افعال|actions?)\s*(?:هنا|مطلوبة|للتنفيذ|تتنفذ)?\s*[،,.:؛\-—]*\s*(?:بس|لكن)?\s*/i, "").replace(/\b(?:from_time|to_time|until_time|at_time|start_time|end_time|doctor_id|actions?)\b/g, "").trim();   // (3.5.0)
  reply = noSysAsk(reply);
  if (!out.use_proposal && actions.some(a => !a.__bad && (a.__last || a.__bw || a.__until || a.__fixed))) reply = "تمام.";   // (3.9.3) القاعدة الثابتة عدّلت الفعل → رد الذكاء القديم ممكن يعارض اللي ينحفظ
  if (actions.length) for (const [a, b] of TENSE) reply = reply.replace(a, b);   // التنفيذ بعد الرد — ما نقول «عدّلت» قبل ما ينحفظ
  // (28/11) «نعم» رد على سؤال البوت نفسه («أشيله من الجدول؟ … ورد «نعم» أو «لا»») = هذا هو التأكيد — ما نسأله مرة ثانية
  const yesToAsk = YES && /ورد «نعم»|أشيله|أطبّق؟|أطبق؟/.test(String(quoted || ""));
  if (actions.some(a => a.type === "remove_doctor" && !agreed(a)) && !out.use_proposal && !yesToAsk) out.confirm_first = true;   // (2.13.0) الحذف دايم بتأكيد
  if (yesToAsk) out.confirm_first = false;
  // (28/11) «نفس بيانات د. إيهاب» طلع منها add_doctor مرتين لنفس الطبيب (الأول ناقص بدون دوام) → ندمجها في وحدة
  { const seen = new Map(); actions = actions.filter(a => { if (a.type !== "add_doctor") return true; const k = nn(a.name || "").replace(/^(د|دكتور|الدكتور)\s*\.?\s*/, "").trim(); const p = seen.get(k); if (!p) { seen.set(k, a); return true; } for (const [f, v] of Object.entries(a)) if (v != null && v !== "" && !(Array.isArray(v) && !v.length) && (p[f] == null || p[f] === "" || (Array.isArray(p[f]) && !p[f].length) || ["shifts", "dept", "fee"].includes(f))) p[f] = v; return false; }); }
  // (2.19.0) تغيير دوام بدون مدة (لا ثابت ولا يوم ولا مدة) → نسأله «لمدة كم؟» بخيارات بدل ما نطبّقه ثابت
  let held = [];
  {
    // (3.8.0) «ثابت» تنقرا من كلام عن نفس الطبيب بس: كانت كلمة «ثابت» في رسالة عن طبيب ثاني (أو «دوامه الثابت» في تقرير البوت) تخلي التغيير دايم
    const past = chat.filter(x => x.role === "user" && Date.now() - x.at < 20 * 60e3).slice(-4, -1).map(x => x.text), clean = x => String(x || "").replace(/دوامه الثابت[^\n]*/g, "");
    const ctxFor = (id, own = text) => nn([clean(quoted), own, ...past.filter(x => { const L = mentioned(x, A.docs()); return !L.length || L.some(d => d.id === id); }).map(clean)].join("\n"));
    const dur = shortMsg(text) ? durOf(text, null) : null;                    // (2.19.6) رسالة طويلة فيها تواريخ كثيرة (تعميم) → ما ناخذ منها «مدة»
    actions = actions.map(a => {
      if (out.use_proposal && (a.mode !== "week" || shown.some(b => sameAct(a, b)))) return a;         // وافق على اقتراح معروض → مثل قبل. جدول أسبوع جديد مو من الاقتراح → يمر على سؤال المدة
      if (a.type !== "schedule" || a.mode === "only_days" || ISO(a.end_date) || a.until_return_of || check(a)) return a;
      // (3.9.5) جدول أسبوع: «لين 15/1» مكتوبة → مؤقت لين ذاك اليوم · «ثابت/دائم» مكتوبة → ثابت · ولا وحدة → نسأله «ثابت ولا لتاريخ معين؟» (كان ينحفظ ثابت بدون سؤال)
      if (a.mode === "week") {
        const own = vacSeg(a, text); let du = weekDur(own, a.start_date);
        if (!du) { const r = weekDur(String(text).split(/\n+/).filter(l => mentioned(l, A.docs()).some(x => x.id === a.doctor_id)).join("\n"), a.start_date); if (r?.back && r.back !== a.doctor_id) du = r; }   // «د. فلانة لين يرجع د. فلان دوامها: …»
        if (du?.until) return { ...a, end_date: du.until };
        if (du?.back && du.back !== a.doctor_id) return { ...a, until_return_of: du.back };
        // «ثابت» من كلامه عن الجدول نفسه بس: مو من رسالة سابقة («ثابت» جواب سؤال قبله) ولا من نص البوت المقتبس («ثابت ولا لتاريخ معين؟») ولا سطر طبيب ثاني
        const pt = permTextOf(own, A.nowR().iso, A.nowR().wd);                    // فترة مؤقتة ثم جدول → «ثابت» من جزء الجدول بس
        if ((permSaid(pt) || PERMW.test(nn(pt))) && !notPerm(pt)) return a;
        held.push(a); return null;
      }
      if (dur) return { ...a, ...(dur.start && !ISO(a.start_date) ? { start_date: dur.start } : {}), ...(dur.until ? { end_date: dur.until } : {}), ...(dur.back ? { until_return_of: dur.back } : {}) };
      const d = docOf(a.doctor_id);
      if (PERMW.test(ctxFor(a.doctor_id)) || (d && !d.tmp && sameSh(shiftsOf(a), d.shifts))) return a;
      held.push(a); return null;
    }).filter(Boolean);
  }
  if (!out.use_proposal && actions.some(a => a.__confirm && !a.__bad)) out.confirm_first = true;   // (3.9.3) القاعدة مو متأكدة لحالها → تعرض وتنتظر «نعم»
  if (adopt) { out.confirm_first = true; out.use_proposal = false; if (!actions.length) { await dmC(`${reply || "ما طلع لي تغيير واضح من «الأقرب»."}\n\nما حفظت شي — اكتب لي الصح بنفسك.`); return true; } }
  if (out.confirm_first && actions.length && !out.use_proposal) {
    const bad = actions.map(a => check(a)).filter(Boolean);
    if (bad.length) { await dmC(`${reply}\n\n⚠️ ${bad.join("\n⚠️ ")}`); return true; }
    proposal = { at: Date.now(), actions, summary: actions.map(describe).join("\n") }; persist();
    // (3.9.3) تغيير دوام ناقصه المدة وما دخل في الاقتراح → ينكتب، ما يضيع بسكات
    await dmC(`${reply}\n\n${PROP_HEAD}\n${proposal.summary}\n\nأطبّق؟ رد «نعم» أو «لا».${held.length ? `\n\nℹ️ وهذا ما دخل في الاقتراح (ما انكتبت مدته) — اكتبه لي لحاله بعدها:\n${held.map(describe).join("\n")}` : ""}`.trim());
    return true;
  }
  const ask = held.length ? askDurText(held) : "";
  // (3.5.0) أنس صحّح فهم رسالة قروب (سحب 🤔/✅ وكتب المقصود) → تنحفظ درس: نفس الصيغة بعدين = نفس المقصود بدون سؤال
  let learned = false;
  try {
    const qc = (/#([QR][A-Z0-9]{2})(?![A-Z0-9])/.exec(quoted) || [])[1], it = qc ? pclar.find(i => i.code === qc) : null;
    if (it?.text && !forwarded && !/[؟?]\s*$/.test(text.trim()) && !/^(ليش|ليه|وش|ايش|متى|مين|كيف|كم|هل)(\s|$)/.test(nt)) {
      const skip = /^(تجاهل|تجاهلها|لا تجاهل|ولا شي|ولاشي|خلها|اتركها)(\s|$)/.test(nt) || (NO && nt.split(" ").length <= 2);
      const yes = YES && nt.split(" ").length <= 2;
      learned = !!addFix({ said: it.text, right: skip ? "ولا شي — تتجاهلها بدون سؤال" : yes ? "صح كما انفهمت: " + String(out.understood || "").slice(0, 200) : text, src: "قروب" });
    }
  } catch {}
  if (!actions.length) {
    let now = "";                                                                   // (3.7.1) تراجعنا وما فيه شي جديد ينطبق → يشوف الجدول الحين ويكتب الصح
    if (corr) { const sv = await readSaved(corr.ids, corr.ids.map(id => ({ doctor_id: id, kind: "vacation" }))).catch(() => []); now = [sv.length ? `📋 الجدول الحين (بعد التراجع):\n${sv.join("\n")}` : "", "اكتب لي الصح كامل وأطبّقه."].filter(Boolean).join("\n"); }
    await dmC([corr && /^تمام\.?$/.test(reply) ? "" : reply || (ask || corr ? "" : "تمام."), now, ask].filter(Boolean).join("\n\n")); return true;
  }
  // (3.7.0) الحارس — الفحص الثاني (المراجع). (3.7.1) الافتراضي «مراقب بس»: ينحفظ بفحص الكود والمراجع يقول رأيه بعدها. وضع on: قبل الحفظ، وما اتفق → اقتراح ينتظر «ايوه»
  const gActs = GON ? actions.filter(a => BOARD_ACTS.has(a.type) && !check(a)) : [];
  const gIds = [...new Set(gActs.flatMap(a => [a.doctor_id, a.until_return_of]).filter(Boolean))];
  let shArgs = null;
  if (gActs.length && !out.use_proposal && !yesToAsk) {
    const rargs = { text, quoted: [quoted, corr?.orig || ""].filter(Boolean).join("\n"), by: "أنس", who: "خاص المشرف أنس", lines: gActs.map(describe), ids: gIds, risky: gActs.some(a => a.type !== "status") || gActs.length > 1 || gFixed.length > 0 };
    if (reviewMode() === "on") {
      const rv = await review(rargs);
      if (rv.v === "wrong" || rv.v === "unsure") {
        proposal = { at: Date.now(), actions, summary: actions.map(describe).join("\n") }; persist();
        logMsg({ by: BY, text, res: "ما حفظت — المراجعة الثانية: " + (rv.why || rv.v), k: "asked" });
        await dmC(`${reply}\n\n🔎 ما حفظت لسى — المراجعة الثانية ${rv.v === "unsure" ? "مو متأكدة" : "ما اتفقت"}: ${rv.why || "—"}${rv.v === "wrong" && rv.right ? "\nتشوف إن الصح: " + rv.right : ""}\n\nاللي كنت بسويه:\n${proposal.summary}\n\nأطبّق؟ («ايوه» أو اكتب الصح)`);
        return true;
      }
    } else shArgs = rargs;
  }
  const gSnap = gIds.length ? await snapshotFresh(gIds) : null;
  proposal = null; persist();
  const lines = await execute(actions, pclar, pdocs);
  const okSave = lines.some(l => /^✅/.test(String(l)));
  // (3.7.1) تصحيح عام وانطبق → اللي ما يخصه التصحيح يرجع زي ما كان محفوظ
  if (corr) corrKept = await endCorrection(corr, gIds, okSave).catch(() => []);
  // (3.7.0) بعد الحفظ: «المحفوظ الآن» مقري من الجدول نفسه (مو كلام البوت عن نفسه) + نسخة للتراجع
  let gSaved = "";
  if (gSnap && okSave) {
    const gcode = "U" + Math.random().toString(36).slice(2, 5).toUpperCase();
    saveUndo(gcode, { by: BY, text, snap: gSnap, what: gActs.map(describe).join(" | ") });
    const showIds = [...new Set([...gIds, ...(corr?.ids || [])])];
    const sv = await readSaved(showIds, [...gActs.map(a => ({ doctor_id: a.doctor_id, name: a.doctor_name || "", kind: a.type === "status" ? "starts_at" : a.type === "vacation" || a.type === "end_vacation" || a.type === "cancel_vacation" ? "vacation" : "schedule_change" })), ...(corr ? corr.ids.map(id => ({ doctor_id: id, kind: "vacation" })) : [])]).catch(() => []);
    if (sv.length) gSaved = `📋 المحفوظ الآن في الجدول:\n${sv.join("\n")}\n↩️ غلط؟ اكتب «تراجع»  #${gcode}`;
    logMsg({ by: BY, text, res: lines.join(" | ").slice(0, 280), saved: sv, code: gcode, k: "applied" });
    if (shArgs) shadowReview(shArgs, gcode);
  } else if (corr) {                                                                // تراجعنا وما انحفظ شي جديد → يشوف الجدول الحين
    const sv = await readSaved(corr.ids, corr.ids.map(id => ({ doctor_id: id, kind: "vacation" }))).catch(() => []);
    if (sv.length) gSaved = `📋 الجدول الحين (بعد التراجع):\n${sv.join("\n")}`;
  }
  // (2.19.4) رسالة جاهزة + فعل ما انطبق → تنبيه فوق الرسالة (عشان ما تنسخ تغيير ما صار)
  const bad = lines.filter(l => /^(⚠️ ما طبّقت|❌)/.test(String(l).trim()));
  const warn = bad.length && String(reply).length > 150 && /السلام عليكم|جاهز|للنسخ|تعميم|تنبيهات|تغييرات/.test(reply) ? `⚠️ انتبه: الرسالة الجاهزة تحت فيها تغيير ما انطبق — لا تنسخها قبل ما تعدّله:\n${bad.map(l => "• " + String(l).replace(/^(⚠️ ما طبّقت: |❌ )/, "")).join("\n")}` : "";
  // (3.8.6) اللي انقال أو انعرض وما انسوى ينكتب بصراحة
  const untouched = [...leftOut.map(describe), ...saidNotDone(reply, actions, leftOut)];
  const left = untouched.length ? `⚠️ ما سويت هذا — لو تبغاه اكتبه لي لحاله:\n${untouched.join("\n")}` : "";
  await dmC([warn, reply, lines.join("\n"), left, gSaved, ask].filter(Boolean).join("\n\n"));
  // (3.5.0) «لا …» بعد رد البوت وانطبق تصحيح فعلي → درس (الطلب الأصلي ← المقصود بكلام أنس)
  try {
    if (!learned && corr && /^(لا|لاء|غلط|خطا|مو|مش|قصدي|اقصد)(\s|$|[،,.!])/.test(nt) && nt.split(" ").length >= 3 && !forwarded && lines.some(l => /✅/.test(String(l)))) {
      const u = chat.filter(x => x.role === "user"), prevU = u[u.length - 2], prevM = [...chat].reverse().find(x => x.role === "model" && prevU && x.at >= prevU.at);
      if (prevU && Date.now() - prevU.at < 30 * 60e3) addFix({ said: String(prevU.text).replace(/^\[يرد على: «[\s\S]*?»\]\n/, ""), wrong: String(prevM?.text || "").split("\n")[0].slice(0, 160), right: text, src: "خاص" });
    }
  } catch {}
  await AS.after(actions);
  return true;
}
// (3.8.6) الرد على اقتراح معروض: "yes" / "no" / "old" (سحب اقتراح غير اللي ينتظر) / "" = يكمّل للذكاء
const PROP_HEAD = "اللي بسويه لو وافقت:", PROP_RE = /اللي (?:بسويه لو وافقت|كنت بسويه):/;
const YES1 = new Set("نعم ايوه ايوا اي ايه اوكي اوك ok okay yes yep تمام موافق طبق طبقه طبقها طبقهم سو سوه سويه سوها يلا اعتمد اعتمده صح ابشر زين كمل اكيد شيله شيلها شيلهم احذفه احذفها احذفهم".split(" ")), NO1 = new Set("لا لاء no الغ الغي الغيه الغيها كنسل cancel".split(" "));
function propReply(text, quoted) {
  const T = String(text || "").trim(), w = nn(T).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const yes = w.length ? w.length <= 4 && w.every(x => YES1.has(x)) : /^(👍|✅|👌)/u.test(T), no = w.length ? w.length <= 2 && w.every(x => NO1.has(x)) : /^(❌|👎)/u.test(T);
  if (!yes && !no) return "";
  const flat = x => nn(x).replace(/[^\p{L}\p{N}]+/gu, " ").trim(), isProp = x => PROP_RE.test(String(x || ""));
  const live = !!proposal?.actions?.length && Date.now() - proposal.at < 6 * 3600e3;
  if (quoted) {
    if (!isProp(quoted)) return "";                                                 // سحب رسالة ثانية → مو جواب الاقتراح
    const body = flat(String(quoted).split(PROP_RE)[1].split("أطبّق؟")[0]), sum = flat(proposal?.summary || "");
    if (!live || (body && !sum.startsWith(body.slice(0, 200)) && !body.startsWith(sum.slice(0, 200)))) return yes ? "old" : "";
  } else if (!live || !isProp(lastFull || lastModel())) return "";                  // بدون سحب: لازم الاقتراح يكون آخر رسالة من البوت
  return yes ? "yes" : "no";
}
// «النظام بيسألك تأكيد» — ما فيه نظام ثاني: البوت هو اللي يسأل، وسؤاله مكتوب تحت
const noSysAsk = t => String(t || "").replace(/\s*\([^()\n]*(?:النظام[^()\n]*(?:يسألك|يسالك)|(?:يسألك|يسالك)[^()\n]*النظام)[^()\n]*\)/g, "").replace(/[،,]?\s*(?:و)?النظام\s+(?:راح\s+)?(?:ب|سي|س)?(?:يسألك|يسالك)[^.\n]*\.?/g, "").replace(/[ \t]+$/gm, "").trim();
/** أسطر «• د. فلان: …» في رد فيه وعد بالتنفيذ، والطبيب ما له أي فعل */
function saidNotDone(reply, actions, left = []) {
  const R = String(reply || ""); if (!/بطب[ّ]?ق|بنفذ|بنفّذ|بسوي|بشيل|بعدل|بعدّل/.test(R) || /السلام عليكم|للنسخ|تعميم/.test(R)) return [];
  const L = R.split("\n").filter(l => /^\s*[•\-*]/.test(l)); if (!L.length || L.length > 10) return [];
  const did = new Set([...actions, ...left].flatMap(a => [a.doctor_id, a.until_return_of]).filter(Boolean));
  return L.filter(l => { const M = mentioned(l.split(/[:：]/)[0], A.docs()); return M.length === 1 && !did.has(M[0].id); }).map(l => "• " + l.replace(/^\s*[•\-*]\s*/, "").trim());
}
// (2.21.0) جدول أسبوع لطبيب واحد بأوقات مختلفة → فعل واحد (mode: week) بدل أفعال تمسح بعض
function weekActs(actions, text) {
  const t = A.nowR(), H = Math.floor((t.m ?? 720) / 60);
  const K = a => a.type === "schedule" || (a.type === "status" && ["starts_at", "present", "leaves_at", "absent_today"].includes(a.kind));
  const ids = [...new Set(actions.filter(K).map(a => a.doctor_id).filter(Boolean))];
  const HH = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const own = d => actions.filter(a => !a.doctor_id || a.doctor_id === d.id).map(a => a.start_date);   // بداية الجدول من أفعال صاحبه (مو من «السبت 2/1» حق طبيب ثاني)
  const mk = (d, P) => {
    const add = [];
    if (P.tmp) add.push({ type: "schedule", doctor_id: d.id, mode: "all_days", shifts: P.tmp.shifts.map(x => ({ start_time: HH(x.s), end_time: HH(x.e) })), start_date: P.tmp.from, end_date: P.tmp.until });
    if (P.week) add.push({ type: "schedule", doctor_id: d.id, mode: "week", groups: P.week.groups, ...(P.week.start ? { start_date: P.week.start } : !P.tmp && own(d).find(x => ISO(x)) ? { start_date: own(d).find(x => ISO(x)) } : {}) });
    return add;
  };
  // (3.9.5) أكثر من طبيب في الرسالة («… ودكتورة فلانة تعود الى دوامها ⏎ السبت والأحد ٤-١١ ⏎ …»): الجدول لصاحبه بالمكان — مو للي الذكاء اختاره ولا لأول اسم
  const P = planOf(text, t.iso, t.wd, H);                                       // (2.21.1) + دوام مؤقت لفترة
  if (!P || mentioned(text, A.docs()).length >= 2) {                            // + «هالأسبوع / لمدة أسبوعين» مع جدول (طبيب واحد): الجدول ينقرا، والمدة من weekDur
    const parts = A.weekParts?.(text, ids) || [];
    if (parts.length) {
      let out = actions; for (const { d, P } of parts) out = [...out.filter(a => !(K(a) && a.doctor_id === d.id)), ...mk(d, P)];
      // الذكاء قرا أول سطر من الجدول لطبيب ثاني (وقته مو مكتوب في كلامه هو) → ينشال، ما ينحفظ له
      return out.filter(a => !(a.type === "schedule" && a.mode !== "week" && a.doctor_id && A.tableStray?.(text, a.doctor_id, shiftsOf(a), parts)));
    }
  }
  if (!P) return actions;
  const d = ids.length === 1 ? docOf(ids[0]) : ids.length ? null : A.fuzzyPick?.(text);
  if (!d) return actions;
  return [...actions.filter(a => !(K(a) && a.doctor_id === d.id)), ...mk(d, P)];
}
const lastModel = () => [...chat].reverse().find(x => x.role === "model")?.text || "";

/* ---------- (2.19.0) «لمدة كم؟» ---------- */
const nn = s => lat(String(s || "")).replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const PERMW = /ثابت|دائم|دايم|كل يوم|كل الايام|كل ايام|على طول|علي طول|علطول|من الحين وطالع|من اليوم وطالع|بشكل دائم|المعتاد|نهائي|للايام القادمه|الايام الجايه|الايام القادمه/;
const WDW = [["احد", 0], ["اثنين", 1], ["ثلاثا", 2], ["اربعا", 3], ["خميس", 4], ["جمع", 5], ["سبت", 6]];
const wdW = w => (WDW.find(([k]) => String(w || "").includes(k)) || [])[1];
const nextOn = (wd, from) => A.isoPlus(from, (wd - new Date(from + "T12:00:00Z").getUTCDay() + 7) % 7);
// المدة من كلام أنس → { start?, until? } أو { back } (لين يرجع د. فلان)
function durOf(text, start) {
  const s = nn(text); let m;
  if ((m = /(لين|الين|الى|حتى|لغايه|لحد|ل)\s*(ما\s+)?(يرجع|ترجع|رجوع|عوده|يجي|تجي|يباشر|تباشر)\s+(من\s+\S+\s+)?(د\.?\s*|دكتور\S*\s+)?([\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+)?)/.exec(s))) {
    const w = m[6].replace(/\s+(من|بعد|من اجازته|من اجازتها)$/, "");
    const d = findDocLoose(w) || findDocLoose(w.split(" ")[0]); if (d) return { back: d.id };
  }
  const base = start || A.nowR().iso;
  if (/(^|\s)اسبوعين/.test(s)) return { until: A.isoPlus(base, 13) };
  if (/(^|\s)(لمده\s+)?اسبوع(\s|$)/.test(s)) return { until: A.isoPlus(base, 6) };
  if (/(^|\s)(لمده\s+)?شهر(\s|$)/.test(s)) return { until: A.isoPlus(base, 29) };
  if (/(^|\s)يومين(\s|$)/.test(s)) return { until: A.isoPlus(base, 1) };
  if ((m = /(?<![\d\/:.-])(\d{1,2})\s*(ايام|يوم)(\s|$)/.exec(s)) && +m[1] > 0 && +m[1] <= 60) return { until: A.isoPlus(base, +m[1] - 1) };
  for (const [w, k] of [["ثلاث", 3], ["ثلاثه", 3], ["اربع", 4], ["اربعه", 4], ["خمس", 5], ["خمسه", 5], ["ست", 6], ["سته", 6], ["سبع", 7], ["سبعه", 7], ["عشر", 10], ["عشره", 10]]) if (new RegExp(`(^|\\s)${w}\\s+(ايام|يوم)`).test(s)) return { until: A.isoPlus(base, k - 1) };
  const ds = [...s.matchAll(/(?<![\d:])(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?(?![\d:])/g)].map(x => toISO(x[0])).filter(Boolean);
  if (ds.length >= 2 && s.split(/\n+/).some(l => /من\s*(يوم\s+)?\S*\s*\d{1,2}[\/\-.]\d{1,2}.*(لين|الين|الى|حتى|لغايه|لحد)\s*(يوم\s+)?\S*\s*\d{1,2}[\/\-.]\d{1,2}/.test(l))) return { start: ds[0], until: ds[1] };
  if (ds.length === 1 && /(لين|الين|الى|حتى|لغايه|لحد)\s*(يوم\s+)?(\S+\s+)?\d/.test(s)) return { until: ds[0] };
  if ((m = /من\s+(يوم\s+)?(\S+)\s+(لين|الين|الى|حتى)\s*(يوم\s+)?(\S+)/.exec(s)) && wdW(m[2]) != null && wdW(m[5]) != null) { const st = nextOn(wdW(m[2]), A.nowR().iso); return { start: st, until: nextOn(wdW(m[5]), st) }; }
  if ((m = /(لين|الين|الى|حتى|لغايه|لحد)\s*(يوم\s+)?(\S+)/.exec(s)) && wdW(m[3]) != null) return { until: nextOn(wdW(m[3]), base) };
  if ((m = /(لين|الين|الى|حتى|لغايه|لحد)\s*(\d{1,2}\s+[\u0600-\u06FFa-z]+)/.exec(s))) { const v = toISO(m[2]); if (v) return { until: v }; }
  return null;
}
/* مدد زيادة: «3 أسابيع» / «شهرين» / «نهاية الشهر» / «نهاية الأسبوع». تنقرا من جواب صافي على سؤال الجدول (pureAns) أو من «لمدة …» في رسالة الجدول بس —
   مو من أي رسالة خاصة: «رمضان باقي عليه شهرين» / «دوامها الثابت … وبعد شهرين نراجعه» مو مدة دوام (كانت تنحفظ مؤقت). «نهاية الشهر الجاي» ما تنقرا هنا (تروح للذكاء) */
function durMore(text, base) {
  const s = nn(text).replace(/[:؛،,.!؟?]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim(); let m;
  if (/(^|\s)شهرين(\s|$)/.test(s)) return { until: A.isoPlus(base, 59) };
  if ((m = /(?<![\d\/:.-])(\d{1,2}|ثلاثه?|اربعه?|خمسه?|سته?)\s*(اسابيع|اشهر|شهور)(\s|$)/.exec(s))) { const k = +m[1] || { ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6 }[m[1]]; if (k > 0 && k <= 12) return { until: A.isoPlus(base, k * (m[2] === "اسابيع" ? 7 : 30) - 1) }; }
  if (/(^|\s)ل?(نهايه|اخر)\s+(ال|هال)?شهر$/.test(s)) { const y = +base.slice(0, 4), mo = +base.slice(5, 7), e = `${base.slice(0, 8)}${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`; return e > base ? { until: e } : null; }
  if (/(^|\s)ل?(نهايه|اخر)\s+(ال|هال)?اسبوع$/.test(s)) { let x = base; for (let i = 0; i < 7 && new Date(x + "T12:00:00Z").getUTCDay() !== 4; i++) x = A.isoPlus(x, 1); return x > base ? { until: x } : null; }
  return null;
}
const onLeave = (id, base) => { const x = docOf(id); return !!x && (A.getBoard()?.vacations || []).some(v => (v.doctorId === id || (x.code && String(v.code) === String(x.code))) && (!v.end || v.end >= base)); };
/** (3.9.5) مدة مكتوبة مع جدول أسبوع، من كلام الطبيب نفسه: «لين 15/1» · «لين يرجع د. فلان» · «لمدة أسبوعين / 10 أيام / شهر» · «هالأسبوع» → { until } | { back } | null */
export function weekDur(text, start) {
  const t = A.nowR(), base = ISO(start) && start > t.iso ? start : t.iso;
  // المدة تنقرا من جزء الجدول بس: بدون الفترة المؤقتة اللي قبله، ولا مدة الإجازة اللي قبل «وبعدها / ومن السبت»
  //   («إجازة لين 15/1 وبعدها دوامها: …» ← نهاية الإجازة مو نهاية الجدول · «رجعت من الإجازة ودوامها لين 15/1: …» ← نهاية الجدول)
  const txt = durTextOf(text, t.iso, t.wd), s = nn(txt).replace(/[:؛،,.!؟?]+(?=\s|$)/gm, " ");
  let m = /(?:^|\s)(?:لين|الين|الى|الي|حتى|حتي|لغايه|لحد)\s+(?:ما\s+|ان\s+)?((?:يرجع|ترجع|رجوع|عوده)\s+\S.*)$/m.exec(s);
  if (m) { const r = durOf("لين " + m[1], base); if (r?.back) return onLeave(r.back, base) ? { back: r.back } : null; }   // مو مسجّل عليه إجازة → ما نربط الدوام برجوعه (كان يرجع لحاله بعد دقيقة) → ينسأل
  const e = endDateIn(txt, t.iso, t.wd); if (e) return e >= base ? { until: e } : null;
  if ((m = /(?:^|\s)ل?مده\s+(\S+(?:\s+\S+)?)/.exec(s))) { const r = durOf(m[1], base) || durMore(m[1], base); if (r?.until && !r.start && !r.back) return { until: r.until }; }
  if (/(^|\s)اسبوعين(\s|$)/.test(s)) return { until: A.isoPlus(base, 13) };
  if (/(^|\s)(هالاسبوع|هذا الاسبوع|الاسبوع هذا)(\s|$)/.test(s)) { let x = base; for (let i = 0; i < 7 && new Date(x + "T12:00:00Z").getUTCDay() !== 4; i++) x = A.isoPlus(x, 1); return x > base ? { until: x } : null; }   // لين الخميس (لو اليوم الخميس نفسه → نسأل)
  return null;
}
// جواب مكتوب على سؤال الجدول = اسم / مدة / «ثابت» بس. أي كلمة غيرها (إجازة، وقف، مو، جدول جديد…) = رسالة جديدة مو جواب → تمشي طريقها العادي
const ANS_W = new Set("حق حقت حقه حقها تبع الجدول جدول دوام دوامه دوامها الدوام هو هي د دكتور دكتوره الدكتور الدكتوره لين الين الي حتي لغايه لحد ما ان يرجع ترجع رجوع عوده يجي تجي يباشر تباشر من يوم تاريخ بكره بكرا غدا اليوم نهايه اخر الشهر الاسبوع الجاي القادم هالاسبوع هذا اسبوع اسبوعين اسابيع شهر شهرين ايام يومين لمده مده ثابت ثابته دايم دايمه دائم دائمه بشكل علي طول علطول نهائي مؤقت مؤقتا موقت موقتا بس فقط ايوه نعم اي اجازته اجازتها الاجازه يناير فبراير مارس ابريل مايو يونيو يوليو اغسطس سبتمبر اكتوبر نوفمبر ديسمبر سبت احد اثنين ثلاثاء ثلاثا اربعاء اربعا خميس جمعه ثلاث ثلاثه اربع اربعه خمس خمسه ست سته سبع سبعه عشر عشره اشهر شهور خله خليه خليها خلها خلي يكون تكون شاء الله انشالله طبعا اكيد لا تخلص يخلص تنتهي ينتهي بعد".split(" "));
const nameToks = d => nn(A.shortName(d?.name || "")).split(/\s+/).filter(w => w.length >= 2);
const UNTILS = new Set(["لين", "الين", "الي", "حتي", "لغايه", "لحد"]), MONW = "يناير|فبراير|مارس|ابريل|مايو|يونيو|يوليو|اغسطس|سبتمبر|اكتوبر|نوفمبر|ديسمبر";
const UNITW = new RegExp("^(ايام|يوم|اسابيع|اسبوع|اشهر|شهور|شهر|" + MONW + ")$");
function pureAns(text, docsOk = []) {
  if (String(text || "").split(/\n+/).filter(l => l.trim()).length > 2) return false;
  const names = new Set([...docsOk, ...mentioned(text, A.docs())].flatMap(nameToks));
  const flat = nn(text).replace(/\d{1,2}\s*[\/.]\s*\d{1,2}(\s*[\/.]\s*\d{2,4})?/g, " تاريخ ")
    .replace(/(^|\s)(لين|الين|الي|حتي|لغايه|لحد|تاريخ|لتاريخ|يوم)\s+\d{1,2}-\d{1,2}(-\d{2,4})?(?=\s|$)/g, "$1$2 تاريخ ").replace(/^\s*\d{1,2}-\d{1,2}(-\d{2,4})?\s*$/, " تاريخ ");   // «لين 15-1» / «15-1» تاريخ؛ غيرها «٤-١١» وقت
  // وقت دوام («من 4 الى 11» / «٤-١١») = رسالة جديدة (حالة يوم لطبيب)، مو جواب
  if (/\d\s*[-–]\s*\d/.test(flat) || /\d{1,2}(:\d{2})?\s*(ص|م|صباحا|مساء)?\s+(الي|لين|ل)\s+(الساعه\s+)?\d/.test(flat)) return false;
  const toks = flat.replace(/[^\u0621-\u064A0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  if (!toks.length || toks.length > 12) return false;
  const ok = w => /^\d+$/.test(w) || ANS_W.has(w) || names.has(w) || (w.startsWith("ال") && ANS_W.has(w.slice(2)));
  if (!toks.every(w => ok(w) || (/^(لل|ل|و|ب|ف)./.test(w) && [w.replace(/^(لل|ل|و|ب|ف)/, ""), "ال" + w.replace(/^لل/, "")].some(ok)))) return false;
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i], pv = toks[i - 1] || "", nx = toks[i + 1] || "";
    if (/^\d+$/.test(w) && !UNITW.test(nx)) return false;                                   // رقم لحاله («لين 10»: تاريخ ولا ساعة؟) مو واضح
    if (/^(اليوم|بكره|بكرا|غدا)$/.test(w) && !UNTILS.has(pv) && pv !== "من") return false;                  // «فلانة اليوم / بكرة …» حالة يوم، مو مدة
    if (/^(اجازته|اجازتها|الاجازه)$/.test(w) && !/^(من|نهايه|تخلص|يخلص|تنتهي|ينتهي|بعد)$/.test(pv)) return false;   // «فلانة اجازتها لين 15/1» إجازة جديدة («لين ترجع من اجازتها» جواب)
    if (w === "لا" && i > 0) return false;
  }
  return true;
}
// مدة من جواب مكتوب: «15/1» أو «15 يناير» أو «الخميس» لحالها = «لين …» · «الى / حتى / لتاريخ / ينتهي» = «لين»
const WD_ONLY = /^(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه)(\s+(الجاي|القادم|الجايه|القادمه))?$/;
const ansDur = (text, base) => {
  const x = lat(String(text || "")).trim().replace(/[:؛،,.!؟?]+$/, "").trim().replace(/^(?:ل?تاريخ|ينتهي|تنتهي|يخلص|تخلص)\s+(?=\S)/, "لين "), n = nn(x);
  const bare = new RegExp("^(يوم\\s+)?(\\d{1,2}\\s*[\\/\\-.]\\s*\\d{1,2}(\\s*[\\/\\-.]\\s*\\d{2,4})?|\\d{1,2}\\s+(" + MONW + "))$").test(n) || WD_ONLY.test(n) || /^(نهايه|اخر)\s+(ال|هال)?(شهر|اسبوع)$/.test(n);
  return durOf(bare ? "لين " + x : x.replace(/(^|\s)(الى|إلى|الي|حتى|حتي)(?=\s)/g, "$1لين"), base) || durMore(x, base);
};
// الجواب بدون اسم الطبيب ولقبه («ريم 15/1» → «15/1»)
const sansName = (raw, d) => { const nm = nameToks(d); return String(raw || "").split(/\s+/).filter(w => { const x = nn(w).replace(/[^\u0621-\u064A]/g, ""); return !x || !(/^(و|ل|لل)?(ال)?(دكتور|دكتوره|د)$/.test(x) || nm.includes(x) || nm.includes(x.replace(/^(لل|ل|و|ب)/, ""))); }).join(" "); };
const ORDW = { الاول: 1, الاولي: 1, اول: 1, الثاني: 2, الثانيه: 2, ثاني: 2, الثالث: 3, الثالثه: 3, ثالث: 3, الرابع: 4, الرابعه: 4 };
const shortMsg = t => String(t || "").length <= 140 && String(t || "").split(/\n+/).filter(l => l.trim()).length <= 3;
function askDurText(acts) {
  const t = A.nowR(), start = acts.map(a => ISO(a.start_date) && a.start_date > t.iso ? a.start_date : t.iso).sort()[0];
  const wk = acts.some(a => a.mode === "week");                                 // (3.9.5) جدول أسبوع: «يوم واحد بس» ما له معنى — ثابت ولا لتاريخ
  const opts = wk ? [] : start === t.iso ? [{ k: "one", date: t.iso, label: "اليوم بس" }, { k: "one", date: A.isoPlus(t.iso, 1), label: `بكرة ${dayName(A.isoPlus(t.iso, 1))} بس` }] : [{ k: "one", date: start, label: `${dayName(start)} ${dmy(start)} بس` }];
  opts.push({ k: "perm", label: wk ? "ثابت (بشكل دائم)" : "ثابت" });
  for (const a of acts) {                                                     // زميل بنفس القسم عليه إجازة → «لين يرجع»
    const d = docOf(a.doctor_id); if (!d) continue;
    for (const mate of A.docs().filter(x => x.id !== d.id && x.dep === d.dep && (A.getBoard()?.vacations || []).some(v => v.doctorId === x.id && v.start <= start && (!v.end || v.end >= start))))
      if (!opts.some(o => o.id === mate.id) && opts.length < 6) opts.push({ k: "back", id: mate.id, label: `لين يرجع د. ${A.shortName(mate.name)} (${backInfo(mate.id)})` });
  }
  durQ = { code: "W" + String(Date.now() % 100).padStart(2, "0"), at: Date.now(), acts, start, opts }; persist();
  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"];
  return [wk ? `⏳ ثابت ولا لتاريخ معين؟  #${durQ.code}` : `⏳ لمدة كم؟  #${durQ.code}`, ...acts.map(a => describe(a).replace("دوام ثابت", "دوام")), ...opts.map((o, i) => `${nums[i]} ${o.label}${acts.length > 1 ? " (للكل)" : ""}`),
    wk ? "أو اكتب لين متى: لين 15/1 / أسبوعين / لين يرجع د. فلان" : "أو اكتب المدة: أسبوع / 3 أيام / لين 30/11 / من الأحد لين الخميس / لين يرجع د. فلان"].join("\n");
}
// الأفعال بعد ما عرفنا المدة
function withDur(acts, o, dur) {
  return acts.map(a => {
    if (o?.k === "perm") return a;
    if (o?.k === "back") return { ...a, until_return_of: o.id };
    if (o?.k === "one") {
      const sh = shiftsOf(a) || [];
      if (sh.length === 1) return { type: "status", doctor_id: a.doctor_id, kind: "starts_at", date: o.date, from: A.hhmm(sh[0].s), until: A.hhmm(sh[0].e), ...(sh[0].e <= sh[0].s ? { until_next_day: true } : {}) };
      return { ...a, start_date: o.date, end_date: o.date };
    }
    return { ...a, ...(dur.start ? { start_date: dur.start } : {}), ...(dur.until ? { end_date: dur.until } : {}), ...(dur.back ? { until_return_of: dur.back } : {}) };
  });
}
function pickOpt(text, opts) {
  const raw = lat(text).replace(/[️⃣.!،,]/g, "").trim(), n = nn(raw).trim();
  const num = /^([1-9])$/.exec(raw)?.[1]; if (num) return opts[+num - 1] || null;
  const t = A.nowR();
  if (/^(اليوم)(\s+(بس|فقط))?$/.test(n)) return { k: "one", date: t.iso };
  if (/^(بكره|بكرا|غدا|باكر)(\s+(بس|فقط))?$/.test(n)) return { k: "one", date: A.isoPlus(t.iso, 1) };
  { const m = /^(يوم\s+)?(ال)?(\S+)(\s+(بس|فقط))?$/.exec(n); if (m && wdW(m[3]) != null) return { k: "one", date: nextOn(wdW(m[3]), t.iso) }; }
  if (PERMW.test(n) && n.split(/\s+/).length <= 4) return { k: "perm" };
  return null;
}
async function durPre(text, quoted) {
  const qc = /#([A-Z]\d{2}|[A-Z][A-Z0-9]{2})\b/.exec(quoted || "")?.[1], lo = lastModel();
  // 1) سؤال «لمدة كم؟» من الخاص
  if (durQ && Date.now() - durQ.at < 24 * 3600e3 && (qc ? qc === durQ.code : lo.includes("#" + durQ.code))) {
    // (3.8.0) رسالة عن طبيب ثاني أو طلب جديد (إجازة/وقف/غايب) مو جواب على «لمدة كم؟» — كانت تنبلع ويضيع الطلب الجديد
    const ids = durQ.acts.map(a => a.doctor_id), tq = A.norm(text), back = /(^|\s)(يرجع|ترجع|رجوع|عوده)/.test(tq);
    if (!back && !pickOpt(text, durQ.opts) && (mentioned(text, A.docs()).some(d => !ids.includes(d.id)) || /(^|\s)[وب]?(ال)?(اجازه|اجازته|اجازتها|غايب|غايبه|غياب|وقف|اوقف|متاخر|متاخره|فاضي|فاضيه|بديل|بديله|مواعيد)(\s|$)/.test(tq) || tq.split(" ").length > 14)) return null;
    const o = pickOpt(text, durQ.opts), dur = o ? null : durOf(text, durQ.start) || (pureAns(text, ids.map(docOf).filter(Boolean)) ? ansDur(text, durQ.start) : null);
    if (o || dur) { const acts = withDur(durQ.acts, o, dur); durQ = null; persist(); const out = (await execute(acts, [], [])).join("\n"); await AS.after(acts); return out; }
    return null;
  }
  // 2) خيارات تغيير دوام من قروب الاستقبال (#S…) وأنس كتب مدة أو رقم
  // رسائل البوت اللي بعد آخر شي كتبه أنس: سؤال الجدول وبعده تقرير «✅ المحفوظ الآن» (رسالة القروب فيها حفظ ثاني) → الجواب المكتوب لسى للسؤال
  //   (جواب سابق على سؤال جاهز ما يقطع: سؤالين عن طبيبين وجاوب عليهم ورا بعض)
  //   السلسلة تمشي على تقارير الحفظ (✅) وأسئلة الجدول بس. أي رسالة ثانية من البوت بعدها (سؤال الحارس #G، سؤال «وش المقصود؟»، رد عادي) تقطعها:
  //   آخر سؤال على الشاشة مو سؤال الجدول → «1» ما تنحفظ على جدول أقدم منه
  const tailOut = (() => { const o = []; for (let i = chat.length - 1; i >= 0 && (chat[i].role === "model" || chat[i].ans); i--) { if (chat[i].role !== "model") continue; const x = chat[i].text; if (Date.now() - chat[i].at > 60 * 60e3 || !(/^\s*✅/.test(x) || (/#S[A-Z0-9]{2}/.test(x) && /جدول أسبوع/.test(x)))) break; o.push(x); } return o.join("\n"); })();
  if (!/#S[A-Z0-9]{2}/.test((quoted || "") + "\n" + lo + "\n" + tailOut)) return null;
  const items = ((await A.db.doc("bot/pending_clarify").get()).data()?.items || []).filter(i => i.opts && Date.now() - i.at < 24 * 3600e3);
  let it = qc ? items.find(i => i.code === qc) : items.find(i => lo.includes("#" + i.code));
  // أسئلة مفتوحة انسألت بعد آخر شي كتبه أنس (بالوقت، مو بالرمز: نص سؤال «وش المقصود؟» ما فيه رمزه — الرمز في الاستطلاع بس)
  const typedAt = (() => { for (let i = chat.length - 1; i >= 0; i--) if (chat[i].role === "user" && !chat[i].ans) return chat[i].at; return 0; })();
  const openQ = qc ? [] : items.filter(i => i.at > typedAt && Date.now() - i.at < 60 * 60e3);
  if (!qc) {
    const wk = items.filter(i => i.week?.groups?.length && tailOut.includes("#" + i.code)).sort((a, b) => b.at - a.at);
    const named = mentioned(text, A.docs()).map(d => d.id), byName = wk.filter(i => i.doctorId && named.includes(i.doctorId));
    if (byName.length === 1) it = byName[0];                                    // سؤالين مفتوحين و«هند ثابت» → سؤال هند
    else if (!it && wk.length) it = wk[0];                                      // أحدث سؤال جدول
  }
  if (!it) return null;
  const raw = lat(text).replace(/[️⃣.!،,]/g, "").trim();
  // رقم لحاله («1» / «الأول») وفيه أكثر من سؤال مفتوح وواحد منهم سؤال جدول → مو واضح لأي سؤال: ما ينطبق على الأحدث (كان ينحفظ جدول غير المقصود)
  const numAmb = openQ.length > 1 && openQ.some(i => i.week?.groups?.length) ? `فيه ${openQ.length} أسئلة مفتوحة وما عرفت رقمك لأي واحد — اضغط جوابك في استطلاع كل سؤال، أو اسحب السؤال (رد عليه) واكتب الرقم.` : null;
  const runOpt = async n => { const L = await execute([{ type: "option", code: it.code, n }], items, []); return L.length ? L.join("\n") : { quiet: true }; };
  if (/^[1-9]$/.test(raw) && it.opts[+raw - 1]) return numAmb || runOpt(+raw);
  if (it.week?.groups?.length) {
    const q0 = nn(raw).trim().replace(/^(الخيار|خيار|الرقم|رقم)\s+/, ""), k0 = /^[1-9]$/.test(q0) ? +q0 : ORDW[q0];   // «الأول» / «رقم 2»
    if (k0 && it.opts[k0 - 1]) return numAmb || runOpt(k0);
    if (/^(خلاص\s+)?(تجاهل|تجاهلها|تجاهله|ولا شي|ولا شيء|لا شي|الغ|الغي|الغه|الغيه|الغها|الغيها|الغاء|كنسل|لا تحفظ|لا تحفظه|لا تحفظها)$/.test(nn(raw).trim())) { const i0 = it.opts.findIndex(o => o.act?.type === "none"); if (i0 >= 0) return runOpt(i0 + 1); }
  }
  { // (3.9.5) «جدول الأسبوع هذا حق مين؟»: يكتب اسم الطبيب (ومعه المدة لو يبي) → للطبيب اللي سمّاه، مو لأول مرشح
    const wi = it.opts.map((o, i) => (o.act?.type === "whose" ? i : -1)).filter(i => i >= 0);
    if (wi.length && it.week?.groups?.length) {
      const cands = wi.map(i => docOf(it.opts[i].act.id));
      if (!pureAns(text, cands.filter(Boolean))) return null;                    // رسالة فيها كلام ثاني (جدول مصحّح، إجازة، وقف…) مو جواب على السؤال
      // اللي بعد «لين يرجع …» هو اللي يرجع، مو صاحب الجدول («هند لين ترجع ريم»)
      const pt = nn(raw).replace(/(^|\s)(لين|الين|الي|حتي|لغايه|لحد)\s+(ما\s+|ان\s+)?(يرجع|ترجع|رجوع|عوده)\s[\s\S]*$/, " ");
      const ptoks = new Set(pt.replace(/[^\u0621-\u064A\s]/g, " ").split(/\s+/).filter(Boolean).flatMap(w => [w, w.replace(/^(لل|ل|و|ب)/, "")]));
      const part = d => !!d && nameToks(d).some(w => w.length >= 3 && ptoks.has(w)), all = d => !!d && nameToks(d).every(w => ptoks.has(w));
      let hit = wi.filter((_, k) => part(cands[k])); if (hit.length > 1) { const f = wi.filter((_, k) => all(cands[k])); if (f.length === 1) hit = f; }
      const today = A.nowR().iso, st = it.week.start && it.week.start > today ? it.week.start : "";
      const other = !hit.length ? mentioned(pt, A.docs()) : [];                   // سمّى طبيب مو من المرشحين (أنس أدرى) → له، بس لازم معه المدة
      const id = hit.length === 1 ? it.opts[hit[0]].act.id : other.length === 1 ? other[0].id : null;
      const du = ansDur(text, st || today) || (id ? ansDur(sansName(raw, docOf(id)), st || today) : null), perm = (permSaid(raw) || PERMW.test(nn(raw))) && !notPerm(raw);   // «ريم 15/1»
      if (!id) return du || perm ? `الجدول لمين؟ اختر الدكتور من الاستطلاع، أو اكتب اسمه مع المدة («د. فلان لين 15/1»).  #${it.code}` : null;
      const okDu = du && (du.until || (du.back && du.back !== id && onLeave(du.back, st || today)));
      if (!okDu && !perm) return hit.length === 1 ? runOpt(hit[0] + 1) : `اكتب مع اسمه المدة: «د. ${A.shortName(docOf(id)?.name || "فلان")} ثابت» أو «… لين 15/1».  #${it.code}`;   // سمّى الطبيب بس → يكمل (المدة من الرسالة أو ينسأل عنها)
      const wb = { type: "schedule", doctor_id: id, mode: "week", groups: it.week.groups, ...(st ? { start_date: st } : {}) };
      return (await execute([...(okDu ? withDur([wb], null, du) : [wb]), { type: "resolve", code: it.code }], items, [])).join("\n");
    }
  }
  if (it.week?.groups?.length) {                                                // (3.9.5) سؤال «ثابت ولا لتاريخ معين؟» عن جدول أسبوع من القروب
    if (!pureAns(text, [docOf(it.doctorId)].filter(Boolean))) return null;      // «د. فلان إجازة من بكرة لين 15/1» رسالة جديدة، مو مدة الجدول
    { const ptw = nn(raw).replace(/(^|\s)(لين|الين|الي|حتي|لغايه|لحد)\s+(ما\s+|ان\s+)?(يرجع|ترجع|رجوع|عوده)\s[\s\S]*$/, " "); if (mentioned(ptw, A.docs()).some(d => d.id !== it.doctorId)) return null; }   // «د. فلان ثابت» على سؤال طبيبة ثانية = مو جواب هالسؤال (كان ينحفظ لها)
    const iw = it.opts.findIndex(o => o.act?.type === "week" && !o.act.back && !o.act.until), nq = nn(raw).trim(), today = A.nowR().iso;
    const st = it.week.start && it.week.start > today ? it.week.start : "", du = ansDur(text, st || today) || ansDur(sansName(raw, docOf(it.doctorId)), st || today);
    if (!(du?.until || du?.back) && iw >= 0 && PERMW.test(nq) && !notPerm(raw) && nq.split(/\s+/).length <= 6) return runOpt(iw + 1);   // المدة المكتوبة تغلب: «خله ثابت لين 15/1» = لين 15/1
    if (!du || (!du.until && !du.back)) return null;
    if (!du.until && du.back && !onLeave(du.back, st || today)) return `د. ${A.shortName(docOf(du.back)?.name || "—")} مو مسجّل عليه إجازة — ما أقدر أربط الجدول برجوعه. اكتب لي تاريخ (لين 15/1) أو مدة (أسبوعين)، أو «ثابت».  #${it.code}`;
    const wbase = { type: "schedule", doctor_id: it.doctorId, mode: "week", groups: it.week.groups, ...(st ? { start_date: st } : {}) };
    return (await execute([...withDur([wbase], null, du), { type: "resolve", code: it.code }], items, [])).join("\n");
  }
  const dur = it.dur?.shifts?.length ? durOf(text, it.dur.start) : null; if (!dur) return null;
  const sh = it.dur.shifts, base = { type: "schedule", doctor_id: it.doctorId, mode: "all_days", shifts: sh.map(x => ({ start_time: A.hhmm(x.s), end_time: A.hhmm(x.e) })), from: A.hhmm(sh[0].s), until: A.hhmm(sh[0].e), ...(it.dur.start > A.nowR().iso ? { start_date: it.dur.start } : {}) };
  return (await execute([...withDur([base], null, dur), { type: "resolve", code: it.code }], items, [])).join("\n");
}

const TENSE = [[/(^|\s)(عدّلت|عدلت)(?=\s|$)/g, "$1بعدّل"], [/(^|\s)(أضفت|اضفت|ضفت)(?=\s|$)/g, "$1بضيف"], [/(^|\s)(حطيت)(?=\s|$)/g, "$1بحط"], [/(^|\s)(شلت)(?=\s|$)/g, "$1بشيل"],
  [/(^|\s)(سجّلت|سجلت)(?=\s|$)/g, "$1بسجّل"], [/(^|\s)(غيّرت|غيرت)(?=\s|$)/g, "$1بغيّر"], [/(^|\s)(طبّقت|طبقت)(?=\s|$)/g, "$1بطبّق"], [/(^|\s)(خليت|خلّيت)(?=\s|$)/g, "$1بخلّي"],
  [/(^|\s)(ألغيت|الغيت)(?=\s|$)/g, "$1بلغي"], [/(^|\s)(رجّعت|رجعت)(?=\s|$)/g, "$1برجّع"], [/(^|\s)(نقلت)(?=\s|$)/g, "$1بنقل"], [/(^|\s)(وأضفت|واضفت)(?=\s|$)/g, "$1وبضيف"], [/(^|\s)(وعدّلت|وعدلت)(?=\s|$)/g, "$1وبعدّل"]];
// آخر 10 ردود للذكاء (للمراجعة لو صار شي غلط) — بدون بيانات مراجعين
const bl = [];
function blog(user, out) {
  bl.push({ at: Date.now(), model: out.__model || "", user: String(user).slice(0, 400), understood: String(out.understood || "").slice(0, 600), reply: String(out.reply || "").slice(0, 400), actions: JSON.stringify(out.actions || []).slice(0, 1500), cf: !!out.confirm_first, up: !!out.use_proposal });
  while (bl.length > 10) bl.shift();
  A.db.doc("board/bawadi_brainlog").set({ items: bl, at: Date.now() }).catch(() => {});
}

/* ---------- التحقق قبل التنفيذ ---------- */
const lat = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
// «12:00» / «١٢:٠٠» / «8» / «8:30 م» / «8pm» → دقايق (ص/م لو انكتبت تغلب)
const toMin = s => {
  const t = lat(s).trim().toLowerCase(), x = /^(\d{1,2})(?::(\d{2}))?\s*(ص|م|am|pm|صباحا|مساء|مساءً)?/.exec(t); if (!x || +x[1] > 24) return null;
  let h = +x[1] % 24; const ap = x[3] || ""; if (/^(م|pm|مساء)/.test(ap) && h < 12) h += 12; if (/^(ص|am|صباح)/.test(ap) && h === 12) h = 0;
  return h * 60 + +(x[2] || 0);
};
// (2.16.1) التاريخ بأي شكل يكتبه الذكاء أو أنس → YYYY-MM-DD («28-11-2026» و«28/11» و«28 نوفمبر» و«٢٨-١١» كانت تطيح الإجازة بـ«ناقص تاريخ»)
const MON = [["يناير", "jan"], ["فبراير", "feb"], ["مارس", "mar"], ["ابريل", "apr"], ["مايو", "may"], ["يونيو", "jun"], ["يوليو", "jul"], ["اغسطس", "aug"], ["سبتمبر", "sep"], ["اكتوبر", "oct"], ["نوفمبر", "nov"], ["ديسمبر", "dec"]];
const monthNum = w => { const n = String(w || "").toLowerCase().replace(/[أإآ]/g, "ا"); const i = MON.findIndex(([ar, en]) => n.startsWith(ar) || n.startsWith(en)); return i < 0 ? 0 : i + 1; };
const mkISO = (y, m, d) => { if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 2000)) return ""; const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 ? x.toISOString().slice(0, 10) : ""; };
function guessY(m, d, ref) {                                                   // بدون سنة: هالسنة، ولو فات بأكثر من شهرين → السنة الجاية
  const y = +ref.slice(0, 4), a = mkISO(y, m, d); if (!a) return "";
  const p = mkISO(y - 1, m, d);                                                  // (3.8.0) «28/12» مكتوبة يوم 2 يناير = اللي راحت، مو بعد سنة
  return a < A.isoPlus(ref, -60) ? mkISO(y + 1, m, d) : p && p >= A.isoPlus(ref, -60) ? p : a;
}
const afterY = (m, d, start) => { for (let y = +start.slice(0, 4); y < +start.slice(0, 4) + 3; y++) { const x = mkISO(y, m, d); if (x && x >= start) return x; } return ""; };   // أول تاريخ بهاليوم والشهر بعد البداية
function toISO(v, ref) {
  if (v == null || v === "") return "";
  ref = ref || A.nowR().iso;
  const t = lat(v).trim().replace(/[\u200e\u200f]/g, ""); let m;
  if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(t))) return mkISO(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/.exec(t))) return mkISO(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})$/.exec(t))) return guessY(+m[2], +m[1], ref);
  if ((m = /^(\d{1,2})\s*(?:من\s+)?([\p{L}]+)(?:\s+(\d{4}))?/u.exec(t)) && monthNum(m[2])) return m[3] ? mkISO(+m[3], monthNum(m[2]), +m[1]) : guessY(monthNum(m[2]), +m[1], ref);
  return "";
}
// الكلام مقطّع: سطور، وفواصل، و«ود.» — وكل طبيب ياخذ من مقطعه (ولو مقطعه ما فيه وقت/تاريخ: من المقطع اللي بعده — «د. علياء ود. كريم من 23 إلى 27»)
const GENERIC = new Set(["محمد", "احمد", "علي", "عبدالله", "دكتور", "دكتوره", "الدكتور", "الدكتوره"]);
function nameKeys(d) {
  const ws = [A.shortName(d.name), ...(d.aliases || [])].flatMap(n => A.norm(n).split(/\s+/)).map(w => w.replace(/^د$/, "")).filter(w => w.length > 2 && !GENERIC.has(w));
  return [...new Set(ws)];
}
// اسم مكتوب غلط أو ناقص: «اكرا» = اكرامي، «الشوربجي»، «سكلا»… (حرف زيادة/ناقص يمر)
function lev(x, y) { if (Math.abs(x.length - y.length) > 1) return 9; const dp = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]); for (let j = 1; j <= y.length; j++) dp[0][j] = j; for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); return dp[x.length][y.length]; }
function nameHit(w, k) {
  if (!w || w.length < 3) return false;
  const k2 = k.replace(/^ال(?=[\u0600-\u06FF]{4})/, "");
  return w === k || w === k2 || (w.length >= 4 && (k.startsWith(w) || k2.startsWith(w))) || (k2.length >= 5 && w.startsWith(k2.slice(0, 5))) || (w.length >= 5 && lev(w, k2) <= 1);
}
// لكل ذكر للطبيب: نافذة من اسمه لين اسم الطبيب اللي بعده — ولو ما فيها وقت/تاريخ تكبر وتشمل اللي بعده («علياء وكريم 23 الى 27»)
const cleanTok = w => A.norm(w).replace(/^(د|ود|و|لد|ل)(?=[\u0600-\u06FF]{3})/, "").replace(/^ال(?=[\u0600-\u06FF]{4})/, "");
function segsFor(d, txt) {
  if (!d) return [];
  const mine = nameKeys(d), others = A.docs().filter(x => x.id !== d.id).map(nameKeys), out = [];
  for (const line of String(txt || "").split(/\n+/)) {
    const raw = line.split(/\s+/).filter(Boolean), toks = raw.map(cleanTok);
    const hit = toks.map(w => mine.some(k => nameHit(w, k)));
    const oth = toks.map((w, i) => !hit[i] && others.some(ks => ks.some(k => nameHit(w, k))));
    hit.forEach((h, i) => {
      if (!h || (i > 0 && hit[i - 1])) return;                               // أول كلمة من اسمه بس
      const bounds = []; for (let j = i + 1; j < toks.length; j++) if (oth[j] && !oth[j - 1] && !hit[j - 1]) bounds.push(j);
      bounds.push(toks.length);
      out.push([...new Set(bounds.slice(0, 3))].map(b => raw.slice(i, b).join(" ")));
    });
  }
  return out;
}
// مدى الإجازة من نص: «من 23 إلى 28 نوفمبر» / «23-11-2026 إلى 25-11-2026» / «من ٢٣ الى ٢٥ يرجع ٢٦»
const TIMEW = /^(ص|م|صباحا|صباحاً|صباح|مساء|مساءا|مساءً|العصر|عصرا|الظهر|ظهرا|الصبح|الفجر|بالليل|الليل|ليلا|am|pm)$/i;
function rangeIn(txt, ref) {
  const t = lat(txt); ref = ref || A.nowR().iso; let m;
  const full = [...t.matchAll(/\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2}|\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4}/g)].map(x => toISO(x[0], ref)).filter(Boolean);
  const ret = /(?:يرجع|ترجع|يباشر|تباشر|يداوم|تداوم|عودته|عودتها|رجوعه|رجوعها|مباشرته|مباشرتها)[^\d]{0,12}(\d{1,2}(?:[-\/.]\d{1,2}(?:[-\/.]\d{2,4})?)?)(?:\s*([\p{L}]+))?/u.exec(t);
  let start = "", end = "";
  if (full.length < 2) {                                                     // «من 23/11 الى 2/12» (بدون سنة)
    const part = [...t.matchAll(/(?<![\d\/.-])(\d{1,2})[\/.-](\d{1,2})(?![\d\/.-])/g)].map(x => guessY(+x[2], +x[1], ref)).filter(Boolean);
    if (part.length >= 2 && !full.length) { start = part[0]; end = part[1] < part[0] ? afterY(+part[1].slice(5, 7), +part[1].slice(8, 10), part[0]) : part[1]; }
  }
  if (start && end) { /* خلاص */ }
  else if (full.length >= 2) { start = full[0]; end = full[1]; }
  else if ((m = /(?:من|بين)?\s*(\d{1,2})(?:\s*([\p{L}]+))?\s*(?:الى|إلى|لين|لغاية|حتى|ل|-|–|و)\s*(\d{1,2})(?!\d|[-\/.:]\d)(?:\s*([\p{L}]+))?/u.exec(t)) && !TIMEW.test(m[2] || "") && !TIMEW.test(m[4] || "")) {   // (3.0.1) «من ٩ص إلى ١٢م» وقت، مو تواريخ
    const mon2 = monthNum(m[4]) || monthNum(m[2]), mon1 = monthNum(m[2]) || mon2;
    const today = ref, y = +ref.slice(0, 4);
    let M1 = mon1, M2 = mon2;
    if (!M2) { M1 = M2 = +ref.slice(5, 7); if (+m[1] < +ref.slice(8, 10) - 3 && +m[3] < +ref.slice(8, 10) - 3) { M1 = M2 = M1 % 12 + 1; } }
    if (+m[3] < +m[1] && M1 === M2) M2 = M1 % 12 + 1;                          // «من 28 إلى 3» → الشهر اللي بعده
    start = guessY(M1, +m[1], today); end = guessY(M2, +m[3], today);
    if (start && end && end < start) end = afterY(M2, +m[3], start);
  } else if (full.length === 1) start = full[0];
  if (!start && ret) { const lone = /(?<![\d:])(\d{1,2})(?![\d:])/.exec(t.slice(0, ret.index)); if (lone) { const cm = +ref.slice(5, 7); start = guessY(+lone[1] < +ref.slice(8, 10) - 3 ? cm % 12 + 1 : cm, +lone[1], ref); } }
  if (!end && ret) { const r = toISO(/[-\/.]/.test(ret[1]) ? ret[1] : ret[1] + (monthNum(ret[2]) ? " " + ret[2] : "-" + (start ? +start.slice(5, 7) : +ref.slice(5, 7))), ref); if (r) end = A.isoPlus(r, -1); }
  return { start, end };
}
function fillVac(a, reply, user) {
  if (a.type !== "vacation" || (ISO(a.start_date) && ISO(a.end_date))) return a;
  const o = { ...a };
  if (ISO(o.start_date) && !ISO(o.end_date) && !ISO(o.return_date) && isOpenEnded(user)) return o;   // (3.0.1) مفتوحة: ما ندوّر نهاية (كان ياخذ «من ٩ص إلى ١٢م» تواريخ)
  if (!ISO(o.end_date) && ISO(o.return_date)) o.end_date = A.isoPlus(o.return_date, -1);
  if (ISO(o.start_date) && ISO(o.end_date)) return o;
  const d = o.doctor_id ? docOf(o.doctor_id) : null;
  for (const src of [user, reply]) for (const seg of segsFor(d, src)) {
    for (let k = 1; k <= seg.length; k++) {
      const r = rangeIn(seg.slice(0, k).join(" ")); if (!r.start && !r.end) continue;
      if (!ISO(o.start_date) && r.start) o.start_date = r.start;
      if (!ISO(o.end_date) && r.end) o.end_date = r.end;
      if (ISO(o.start_date) && ISO(o.end_date)) return o;
      break;
    }
  }
  return o;
}
// أسماء الحقول من الذكاء → الأسماء الداخلية (يقبل الاسم القديم احتياط)
function normA(a) {
  const o = {}; for (const [k, v] of Object.entries(a || {})) if (v !== "" && v != null && !(Array.isArray(v) && !v.length)) o[k] = v;   // الحقول الفاضية اللي يعبّيها الذكاء بلا معنى
  for (const k of ["date", "start_date", "end_date", "return_date"]) if (o[k] != null && !ISO(o[k])) { const v = toISO(o[k]); if (v) o[k] = v; else delete o[k]; }
  if (!o.end_date && o.until_date) { const v = toISO(o.until_date); if (v) o.end_date = v; }
  if (!o.date && o.start_date && ["status", "cancel_plan"].includes(o.type)) o.date = o.start_date;
  o.from = a.start_time ?? a.from ?? (a.kind === "starts_at" ? a.at_time : undefined);
  o.until = a.end_time ?? a.until;
  o.at = a.at_time ?? a.at;
  if (o.room != null) o.room = String(o.room).replace(/^\s*(رقم\s*)?(ال)?غرف(ة|ه)\s*(رقم\s*)?/, "").trim();   // (2.26.5) «غرفة 25» → «25» (الموقع يكتب «غرفة» قدامها)
  if ((o.type === "alias" || o.type === "remove_alias") && !o.alias && o.name) o.alias = o.name;
  return o;
}
// (2.13.1) الذكاء (خصوصاً flash-lite) يكتب الوقت في الرد وينسى end_time → ناخذ الوقتين من رده أو من كلام أنس
// (3.8.4) تعديل «غرفة» على طبيب مجدول ما يحتاج أوقات
const NEEDS_T = a => (a.type === "status" && a.kind === "starts_at") || (a.type === "schedule" && a.mode !== "set_days") || (a.type === "schedule" && a.mode === "set_days" && a.from) || a.type === "add_doctor";
function timesIn(txt) {
  const t = lat(txt), out = [];
  for (const m of t.matchAll(/(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(?:ال?ساعه|الساعة)?\s*(صباحاً|صباحا|صباح|مساءً|مساء|الصبح|بالصبح|الصباح|الفجر|فجراً|فجرا|الظهر|ظهراً|ظهرا|العصر|عصراً|عصرا|المغرب|الليل|بالليل|ليلاً|ليلا|ص|م|am|pm)?(?![\d:])/gi)) {
    if (!m[2] && !m[3]) continue;                                           // رقم بدون : ولا ص/م (تاريخ/عدد) → نتجاهله
    let h = +m[1]; if (h > 24) continue; const ap = m[3] || "";
    if (/^(م|pm|مساء|العصر|عصر|المغرب|الليل|بالليل|ليل)/i.test(ap) && h < 12 && !(/ليل/.test(ap) && h <= 4)) h += 12; else if (/ليل/.test(ap) && h === 12) h = 0; if (/^(ص|am|صباح|الصبح|بالصبح|الصباح|الفجر|فجر)/i.test(ap) && h === 12) h = 0; if (/ظهر/.test(ap) && h < 6) h += 12;
    out.push(String(h % 24).padStart(2, "0") + ":" + (m[2] || "00"));
  }
  return [...new Set(out)];
}
// (2.16.1) أوقات كل طبيب من سطره هو: «د. مجدي نصيف — بكرة: دوامه من 9ص إلى 5م» (رسالة البوت اللي أنس رد عليها) أو «د.اكرامي الشرقاوي من ٥-١»
function timesFor(d, txt) {
  if (!d) return [];
  for (const seg of segsFor(d, txt)) for (let k = 1; k <= seg.length; k++) { const ts = timesIn(seg.slice(0, k).join(" ")); if (ts.length >= 2) return ts; if (ts.length) break; }
  return [];
}
function fillTimes(a, reply, user, many = false) {
  if (!NEEDS_T(a) || (a.from && a.until) || (a.type === "schedule" && (shiftsOf(a) || []).length)) return a;
  const own = timesFor(a.doctor_id ? docOf(a.doctor_id) : null, (user || "") + "\n" + (reply || ""));
  if (own.length >= 2) return { ...a, from: a.from || own[0], until: a.until || own.find(x => x !== (a.from || own[0])) || own[1] };
  if (many) return a;                                                        // أكثر من طبيب: لا ناخذ أوقات طبيب ثاني — الأحسن يقول «ناقص» من إنه يحفظ غلط
  for (const src of [reply, user]) {
    const ts = timesIn(src || ""); if (ts.length < 2) continue;
    const o = { ...a };
    if (!o.from) o.from = ts[0];
    if (!o.until) o.until = ts.find(x => x !== o.from) || ts[1];
    return o;
  }
  return a;
}
// (2.19.6) سطر الطبيب نفسه هو المرجع: «نفس دوامه» = ما نسوي له status/schedule، ووقت مكتوب في سطره (فترة وحدة) يغلب وقت الذكاء
const SAMEW = /نفس\s*(دوام|شفت|الدوام|الشفت)|زي\s*ما\s*هو|مثل\s*ما\s*هو|ما\s*تغير|بدون\s*تغيير/;
function lineTimes(a, user) {
  if (!["status", "schedule"].includes(a.type) || !a.doctor_id) return a;
  const d = docOf(a.doctor_id); if (!d) return a;
  const segs = segsFor(d, user); if (!segs.length) return a;
  const line = segs[0][0] || "";
  if (SAMEW.test(A.norm(line)) && !a.until_return_of && !String(user).split(/[\n،,؛]+/).some(c => SAMEW.test(A.norm(c)) && coverWord(c))) return { ...a, __drop: true };   // (3.8.0) «وبديلها ريم بنفس الشفت» = ياخذ شفت الغايبة، مو «ما تغيّر شي»                 // «د اشرف نفس دوامه (1ص – 9ص)» → ولا شي
  if (a.type === "status" && a.kind !== "starts_at") return a;
  const ts = timesIn(line); if (ts.length !== 2) return a;
  if (a.type === "schedule" && (shiftsOf(a) || []).length > 1) return a;
  const f = toMin(ts[0]), u = toMin(ts[1]);
  if (toMin(a.from) === f && toMin(a.until) === u) return a;
  const o = { ...a, from: ts[0], until: ts[1] }; if (a.type === "schedule") delete o.shifts;
  if (a.type === "status") { if (u <= f) o.until_next_day = true; else delete o.until_next_day; }
  return o;
}
// (2.26.5) وقت من الذكاء ما انكتب في كلام أنس، ونفس الساعة بعد ±12 مكتوبة فيه («من 5 العصر» → رجع 05:00) → نصححه من الكلام
function fixAmPm(a, user) {
  if (!(a.type === "schedule" || a.type === "add_doctor" || (a.type === "status" && a.kind === "starts_at"))) return a;
  const said = new Set(timesIn(user || "").map(toMin).filter(m => m != null));
  // (2.26.5) دوام بالفجر (1ص–7ص) للطب العام بس — غيرهم «5» = 5 العصر
  const dep = a.type === "add_doctor" ? a.dept : docOf(a.doctor_id)?.dep, gp = /الطبيب العام|طب عام|عموم/.test(String(dep || ""));
  const fx = m => m != null && !said.has(m) && said.has((m + 720) % 1440) ? (m + 720) % 1440 : m;
  const pair = (s, e) => { s = fx(s); e = fx(e); if (!gp && s >= 60 && s < 420) s += 720; if (!gp && e < s && e < 720 && e + 720 > s) e += 720; return [s, e]; };   // النهاية تنقلب بس لو صارت بعد البداية (5م–1ص تبقى)
  const hh = m => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  let o = a;
  if (Array.isArray(a.shifts) && a.shifts.length) o = { ...o, shifts: a.shifts.map(x => { const s = tmn(x.start_time ?? x.from ?? x.s), e = tmn(x.end_time ?? x.until ?? x.e); if (s == null || e == null) return x; const [s2, e2] = pair(s, e); return { start_time: hh(s2), end_time: hh(e2) }; }) };
  const f = toMin(o.from), u = toMin(o.until);
  if (f != null && u != null) { const [f2, u2] = pair(f, u); if (f2 !== f) o = { ...o, from: hh(f2) }; if (u2 !== u) o = { ...o, until: hh(u2) }; }
  else if (f != null && fx(f) !== f) o = { ...o, from: hh(fx(f)) };
  return o;
}
// (2.19.0) فترات الدوام: shifts من الذكاء (فترتين) أو from/until (فترة وحدة) → [{s, e}] بالدقايق
const tmn = v => typeof v === "number" ? v : toMin(v);
function shiftsOf(a) {
  if (Array.isArray(a.shifts) && a.shifts.length) {
    const L = a.shifts.map(x => ({ s: tmn(x.start_time ?? x.from ?? x.s), e: tmn(x.end_time ?? x.until ?? x.e) })).filter(x => x.s != null && x.e != null && x.s !== x.e).map(pmFix);
    if (L.length) return L.sort((x, y) => x.s - y.s);
  }
  const f = toMin(a.from), u = toMin(a.until); return f != null && u != null && f !== u ? [pmFix({ s: f, e: u })] : null;
}
// (2.19.4) «من ٥:٣٠ م الى ١٠:٣٠» → 10:30 انقرت صباح (فترة 17 ساعة) — فترة تعدّي نص الليل أطول من 12 ساعة والنهاية قبل 12 الظهر = مسائي
function pmFix(x) { const len = (x.e - x.s + 1440) % 1440; return x.e < x.s && x.e < 720 && len > 720 && x.e + 720 > x.s ? { s: x.s, e: x.e + 720 } : x; }
const sameSh = (x, y) => JSON.stringify((x || []).map(z => [z.s, z.e])) === JSON.stringify((y || []).map(z => [z.s, z.e]));
// الذكاء كتب فترة وحدة والسطر فيه فترتين («سحر 11 am الى 2 pm و من 5:30 pm الى 10:30 pm») → نكمّلها من سطر الطبيب نفسه
function fillShifts(a, user, reply = "") {
  if (a.type !== "schedule" || a.mode === "only_days") return a;
  const d = a.doctor_id ? docOf(a.doctor_id) : null; if (!d) return a;
  const r = fillShiftsIn(a, d, user); if (r !== a || !reply) return r;
  return fillShiftsIn(a, d, reply);                                               // (2.19.4) كلام أنس بدون ص/م → من رد الذكاء (يكتبها 11:00–14:00 و 17:30–22:30)
}
// (3.0.1) «… ولما يرجع، يونس يرجع لدوامه العادي من ١م إلى ٤:٣٠م» — الأوقات بعد هالكلام مو من الدوام الجديد
const AFTER_RET = /(و?لما|و?بعد ما|و?اذا|و?إذا)\s*(يرجع|ترجع|تخلص|يخلص)|(يرجع|ترجع)\s*(ل|على\s*|الى\s*)?دوام|دوام(ه|ها)\s*(العادي|الاصلي|الأصلي|الطبيعي|القديم)|شيل\s*دوام/;
const beforeRet = line => { const i = String(line || "").search(AFTER_RET); return i > 0 ? line.slice(0, i) : line; };
function fillShiftsIn(a, d, user) {
  for (const seg of segsFor(d, user)) {
    let ts = timesIn(beforeRet(seg[0] || "")); if (ts.length < 4 || ts.length % 2) continue;
    const pairs = []; for (let i = 0; i < ts.length; i += 2) pairs.push({ start_time: ts[i], end_time: ts[i + 1] });
    if ((shiftsOf(a) || []).length < pairs.length) return { ...a, shifts: pairs, from: pairs[0].start_time, until: pairs[0].end_time };
    return a;
  }
  return a;
}
// «لين يرجع أكرامي»: الذكاء ممكن يكتب الاسم بدل الـ id
const findDocLoose = v => { if (!v) return null; const x = docOf(v); if (x) return x; const n = A.norm(String(v).replace(/^(د|دكتور|دكتوره)\.?\s+/, "")); return n.length < 3 ? null : A.docs().find(d => A.norm(A.shortName(d.name)).includes(n) || (d.aliases || []).some(y => A.norm(y).includes(n)) || nameKeys(d).some(k => nameHit(n.split(" ")[0], k))) || null; };
function fillBack(a, all = []) {
  if (a.type !== "schedule" || !a.until_return_of) return a;
  const d = findDocLoose(a.until_return_of);
  if (d && d.id === a.doctor_id) { const { until_return_of, ...rest } = a; return rest; }   // (2.19.4) «لين يرجع» نفس الطبيب = غلط من الذكاء → نشيلها
  // (2.19.5) «لين يرجع فلان» وفلان مو في إجازة يوم بداية التغيير (راجع قبلها أو نفس اليوم) = ما لها معنى → نشيلها
  if (d) { const st = ISO(a.start_date) ? a.start_date : A.nowR().iso; const away = (A.getBoard()?.vacations || []).some(v => (v.doctorId === d.id || (d.code && String(v.code) === String(d.code))) && v.start <= st && (!v.end || v.end >= st)) || all.some(x => x.type === "vacation" && x.doctor_id === d.id); if (!away) { const { until_return_of, ...rest } = a; return rest; } }
  return d ? { ...a, until_return_of: d.id } : { ...a, __bad: `«لين يرجع ${a.until_return_of}» — ما عرفت مين الطبيب` };
}
/** (3.8.0) بديل ياخذ دوام الغايب نفسه؟ → أيام الغايب بشفتاته، وباقي أيام البديل على دوامه (كان ياخذ شفت الغايب كل الأيام حتى لو الغايب يداوم يومين) */
function coverOf(a) {
  if (a.type !== "schedule" || !a.until_return_of || a.mode === "only_days" || a.mode === "week" || ISO(a.end_date)) return null;
  const t = A.nowR(), W = world({ board: A.getBoard(), today: null, iso: t.iso, m: t.m }), ab = W.byId(a.until_return_of), d = W.byId(a.doctor_id); if (!ab || !d || ab.id === d.id) return null;
  if (!a.__auto && !sameSh(shiftsOf(a), ab.shifts)) return null;                  // قال وقت غير دوام الغايب → وقته هو
  const c = coverSchedule(ab, d, W, ISO(a.start_date) && a.start_date > t.iso ? a.start_date : t.iso); return c?.shifts?.length ? { ...c, absDays: ab.workdays || [], absShifts: ab.shifts || [] } : null;
}
const backInfo = id => { const v = (A.getBoard()?.vacations || []).filter(x => x.doctorId === id && (!x.end || x.end >= A.nowR().iso)).sort((p, q) => p.start.localeCompare(q.start))[0]; return v ? (v.end ? (r => `يرجع ${dayName(r)} ${dmy(r)}`)(returnDay(docOf(id), v.end, A.isoPlus) || A.isoPlus(v.end, 1)) : "إجازته مفتوحة") : "مو مسجّل عليه إجازة"; };
const tmpLabel = a => ISO(a.end_date) ? `مؤقت لين ${dayName(a.end_date)} ${dmy(a.end_date)}` : a.until_return_of ? `مؤقت لين يرجع د. ${A.shortName(docOf(a.until_return_of)?.name || "—")} (${backInfo(a.until_return_of)})` : "";
// القسم ناقص في نقل/إضافة → من رد الذكاء («لقسم الأطفال») أو من كلام أنس
function fillDept(a, reply, user) {
  if (!["move_doctor", "add_doctor"].includes(a.type) || A.findDep(a.dept)) return a;
  const m = /قسم\s+([^\s.،,]+(?:\s+(?:و|والأذن|البولية|الطبيعي|العام|والولادة|والحنجرة)[^\s.،,]*)*)/.exec(reply || "");
  const dep = (m && A.findDep(m[1])) || A.findDep(String(user || "").split("\n").pop());
  return dep && !/أخرى/.test(dep.name) ? { ...a, dept: dep.name } : a;
}
// (3.8.4) طبيب جديد: يوم المباشرة والتخصص والقسم والغرفة من الكلام المكتوب نفسه، والتعديل/الإلغاء على طبيب مجدول لسى ما نزل
const plannedOf = a => { const L = A.plannedAdds?.() || []; if (!L.length) return null; const x = a.doctor_id && L.find(i => i.doctorId === a.doctor_id); if (x) return x; if (a.doctor_id && docOf(a.doctor_id)) return null; const n = a.doctor_name || a.name; const M = n ? A.plannedAdds(n) : []; return M.length === 1 ? M[0] : null; };
function fillNew(a, txt, T2) {
  const p = ["info", "schedule", "move_doctor", "cancel_plan", "remove_doctor", "add_doctor"].includes(a.type) ? plannedOf(a) : null;
  if (p && ["cancel_plan", "remove_doctor"].includes(a.type)) return { type: "cancel_add", name: p.doc.name, date: p.date };
  if (p && a.type !== "add_doctor") a = { ...a, type: "add_doctor", name: p.doc.name, doctor_id: undefined };
  if (a.type === "pending_doctor") { const x = extrasIn(txt); return { ...a, ...Object.fromEntries(Object.entries(x).filter(([k, v]) => v && !a[k])) }; }
  if (a.type !== "add_doctor") return a;
  const c = cleanName(a.name), t = A.nowR(), src = p ? txt : T2, o = { ...a, name: p ? p.doc.name : c.name || a.name }; delete o.doctor_id;
  const N0 = announce(src, { today: t.iso }), spec = (N0 && A.norm(N0.name) === A.norm(o.name) && N0.spec) || specOfName(src, o.name) || c.spec || "";   // تخصص مكتوب فعلاً، مو من عند الذكاء
  if (spec) o.spec = spec; else if (a.spec && A.norm(src).includes(A.norm(a.spec))) o.spec = a.spec; else delete o.spec;
  const st = startIn(src, t.iso); if (st) o.start_date = st; else if (!ISO(o.start_date) || o.start_date <= t.iso) delete o.start_date;
  const dep = depFor(o.spec || "", A.getBoard()?.departments); if (dep) o.dept = dep.name;
  const x = extrasIn(txt); for (const k of ["room", "ext", "fee"]) { if (x[k]) o[k] = x[k]; else if (o[k] && !lat(src).includes(String(o[k]).replace(/\D/g, ""))) delete o[k]; }
  if (p) { o.__plan = p; for (const [k, v] of Object.entries({ dept: p.doc.dept, spec: p.doc.spec, start_date: p.date })) if (!o[k]) o[k] = v; }
  return o;
}
const ISO = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
// (2.13.2) التاريخ: الذكاء ينسى date → كان ينحفظ على اليوم (دوام الجمعة انحفظ الخميس 12/11). الحين ناخذ اليوم من كلام أنس أو من الرد،
// ولو الرد يقول «بكرة/الجمعة» والفعل على يوم ثاني → نوقفه ونرجع للذكاء
const WDN = [/الاحد/, /(^|\s)(ال)?اثنين/, /(^|\s)(ال)?ثلاثا/, /(^|\s)(ال)?اربعا/, /(^|\s)(ال)?خميس/, /(^|\s)(ال)?جمعه/, /(^|\s)(ال)?سبت/];
function daysIn(txt) {
  const t = A.nowR(), out = new Set();
  let s = String(txt || "").replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
  s = s.replace(/(صباح|فجر|الصبح|ص)\s*(يوم\s+)?(ال)?(احد|اثنين|ثلاثاء?|اربعاء?|خميس|جمعه|سبت)/g, " ");   // نهاية دوام يعدّي الليل — مو يوم الدوام
  if (/بعد\s*(بكره|بكرا|غدا|باكر)/.test(s)) { out.add(A.isoPlus(t.iso, 2)); s = s.replace(/بعد\s*(بكره|بكرا|غدا|باكر)/g, " "); }
  if (/(^|[^\p{L}])(بكره|بكرا|غدا|باكر)(?![\p{L}])/u.test(s)) out.add(A.isoPlus(t.iso, 1));
  if (/(^|[^\p{L}])(اليوم|الليله)(?![\p{L}])/u.test(s)) out.add(t.iso);
  WDN.forEach((re, wd) => { if (re.test(s)) out.add(A.isoPlus(t.iso, (wd - t.wd + 7) % 7)); });
  return out;
}
function fillDate(a, reply, user) {
  if (!["status", "cancel_plan"].includes(a.type)) return a;
  const U = daysIn(user), R = daysIn(reply), o = { ...a };
  if (!ISO(o.date)) {
    const pick = U.size === 1 ? U : U.size ? null : R.size === 1 ? R : R.size ? null : new Set([A.nowR().iso]);
    if (pick) o.date = [...pick][0]; else o.__bad = "أي يوم بالضبط؟ (date ناقص)";
    return o;
  }
  const t = A.nowR();
  if (o.until_next_day && o.date === A.isoPlus(t.iso, -1)) return o;               // دوام أمس اللي يعدّي الليل
  const one = U.size === 1 ? U : R.size === 1 && !U.size ? R : null;
  if (one && !one.has(o.date)) o.__bad = `التاريخ ${o.date} ما يطابق اليوم المذكور (${[...one][0]})`;
  return o;
}
// نفس الفعل مرتين (د. مجدي انكتب مرتين 12/11) → مرة وحدة
function uniq(list) { const seen = new Set(); return list.filter(a => { const k = JSON.stringify(a); if (seen.has(k)) return false; seen.add(k); return true; }); }
const docOf = id => A.docs().find(x => x.id === id);
function check(a) {
  if (a.__bad) return a.__bad;
  if (a.type === "schedule" && a.mode === "week") return !docOf(a.doctor_id) ? `ما لقيت الطبيب (${a.doctor_id || "—"}) في الجدول` : (a.groups || []).length >= 2 && a.groups.every(g => (g.days || []).length && (g.shifts || []).length) ? null : "الجدول ناقص (أيام أو أوقات)";
  { const w = AS?.checkAct(a); if (w != null) return w; }
  const d = a.doctor_id ? docOf(a.doctor_id) : null, t = A.nowR();
  if (["status", "cancel_plan", "schedule", "info", "vacation", "end_vacation", "cancel_vacation", "remove_doctor", "alias", "remove_alias", "move_doctor", "branch_day"].includes(a.type) && !d) { const p = plannedOf(a); if (p) return `د. ${p.doc.name} لسى ما نزل في الجدول (ينزل ${dayAr(p.date)}) — الحين أقدر أعدّل بياناته أو ألغي إضافته، وهذا بعد ما ينزل`; }
  if (["status", "cancel_plan", "schedule", "info", "vacation", "end_vacation", "cancel_vacation", "remove_doctor", "alias", "remove_alias", "move_doctor", "branch_day"].includes(a.type) && !d) return `ما لقيت الطبيب (${a.doctor_id || "—"}) في الجدول`;
  if (a.type === "status") {
    const date = ISO(a.date) ? a.date : t.iso;
    if (date < t.iso && !(date === A.isoPlus(t.iso, -1) && a.until_next_day)) return `التاريخ ${a.date} فات`;
    if (date > A.isoPlus(t.iso, 14)) return "التاريخ بعيد (أكثر من أسبوعين)";
    if (a.kind === "starts_at" && toMin(a.from) == null) return `د. ${A.shortName(d.name)}: ناقص وقت البداية`;
    if (!["starts_at", "present", "leaves_at", "late", "stop", "free", "appointments_only", "busy", "absent_today", "clear"].includes(a.kind)) return `نوع حالة غريب (${a.kind})`;
  }
  if (a.type === "schedule" && a.mode === "set_days" && !(a.days || []).length) return `د. ${A.shortName(d.name)}: أي أيام؟ (set_days بدون أيام)`;
  if (a.type === "schedule" && !shiftsOf(a) && (a.mode !== "set_days" || a.from || a.until || (a.shifts || []).length)) return `د. ${A.shortName(d.name)}: وش وقت دوامه؟ (مثلاً «9ص–5م»)`;
  if (a.type === "schedule" || a.type === "add_doctor") { const L = (shiftsOf(a) || []).find(x => (x.e - x.s + 1440) % 1440 > 840); if (L) return `د. ${A.shortName(d?.name || a.name || "")}: فترة ${A.hm(L.s)}–${A.hm(L.e)} أطول من 14 ساعة — تأكد من الصبح/العصر`; }   // (2.26.5) «5ص–10م» انحفظت بدل «5م–10م»
  if (a.type === "schedule" && ISO(a.end_date) && a.end_date < (ISO(a.start_date) ? a.start_date : t.iso)) return `د. ${A.shortName(d.name)}: نهاية المؤقت (${a.end_date}) قبل بدايته`;
  if (a.type === "schedule" && a.until_return_of && a.until_return_of === a.doctor_id) return "لين يرجع مين؟ (نفس الطبيب)";
  if (a.type === "vacation" && (!ISO(a.start_date) || (!ISO(a.end_date) && !a.__open))) return `د. ${A.shortName(d.name)}: من متى لين متى الإجازة؟ (مثلاً «من 23 لين 25»)`;
  if (a.type === "vacation" && ISO(a.end_date) && a.end_date < a.start_date) return `د. ${A.shortName(d.name)}: نهاية الإجازة (${dmy(a.end_date)}) قبل بدايتها (${dmy(a.start_date)})`;   // (3.8.0)
  if (a.type === "end_vacation" && !ISO(a.return_date)) return "ناقص يوم المباشرة";
  if (a.type === "add_doctor" && !String(a.name || "").trim()) return "ناقص اسم الطبيب";
  if (a.type === "branch_day" && !a.clear && !String(a.branch || "").trim()) return "ناقص اسم الفرع";
  if (a.type === "branch_day" && !a.clear && !realBranch(a.branch)) return `د. ${A.shortName(d.name)}: أي فرع؟ اكتب اسم الفرع (الصفا، السليمانية، الحرمين…) — ما حفظت شي`;   // (3.7.2) «فرع» لحالها مو اسم
  if (a.type === "cancel_vacation" && !(a.__vac || []).length && !vacPick(a.doctor_id).length) return `د. ${A.shortName(d.name)} ما عليه إجازة مسجلة الحين — ما فيه شي ينلغي`;
  if (a.type === "branch_day" && !(a.days || []).length && !ISO(a.date)) return "يوم واحد (date) ولا كل أسبوع (days)؟";
  if (a.type === "restore_doctor" && !a.doctor_id) return "ناقص الطبيب";
  if (a.type === "add_doctor" && !A.findDep(a.dept)) return `ناقص القسم${a.dept ? " («" + a.dept + "» مو من أقسام الجدول)" : ""} — وش قسمه؟`;
  if ((a.type === "alias" || a.type === "remove_alias") && !String(a.alias || "").trim()) return "ناقص الاسم الثاني (alias)";
  if (a.type === "move_doctor" && !A.findDep(a.dept)) return `القسم «${a.dept || "—"}» مو موجود في الجدول`;
  return "";
}
function describe(a) { const s = describe0(a); return a?.__bw && s ? `${s}\n   ℹ️ أخذت ساعات البوادي بس — الباقي في فرع ثاني` : s; }   // (3.9.3)
function describe0(a) {
  { const x = AS?.describeAct(a); if (x) return x; }
  const d = a.doctor_id ? docOf(a.doctor_id) : null, n = d ? "د. " + A.shortName(d.name) : a.name ? "د. " + a.name : a.doctor_id ? `(${a.doctor_id})` : "";
  const t = A.nowR(), date = ISO(a.date) ? a.date : t.iso, when = date === t.iso ? "اليوم" : date === A.isoPlus(t.iso, 1) ? `بكرة ${dayName(date)}` : `${dayName(date)} ${dmy(date)}`;
  const f = toMin(a.from), u = toMin(a.until), at = toMin(a.at), next = a.until_next_day || (f != null && u != null && u <= f);
  const H = m => A.hm(m), uTxt = u != null ? H(u) + (next ? ` (صباح ${dayName(A.isoPlus(date, 1))})` : "") : "";
  switch (a.type) {
    case "status": return `• ${n} — ${when}: ` + ({ starts_at: `دوام من ${f != null ? H(f) : "؟"}${u != null ? " لين " + uTxt : ""}`, present: `موجود${u != null ? " لين " + uTxt : ""}`, leaves_at: `يطلع ${uTxt || (at != null ? H(at) : "")}`, late: `متأخر${at != null ? " يوصل " + H(at) : a.delay_minutes ? " " + a.delay_minutes + " دقيقة" : ""}`, stop: `وقف استقبال${at != null ? " الساعة " + H(at) : ""}`, free: "فاضي — دخّلوا له", appointments_only: `مواعيد فقط${at != null ? " من " + H(at) : ""}`, busy: "زحمة", absent_today: "غير متواجد", clear: "شلت حالته — يرجع لجدوله" }[a.kind] || a.kind);
    case "cancel_plan": return `• ${n} — ألغيت المحفوظ ليوم ${dayName(a.date || date)} ${dmy(a.date || date)}`;
    case "schedule": { { const c = coverOf(a); if (c) return `• ${n} — بديل د. ${A.shortName(docOf(a.until_return_of).name)}: ياخذ دوامه (${c.absShifts.map(x => H(x.s) + " – " + H(x.e)).join(" و ")}${c.absDays.length && c.absDays.length < 6 ? " أيام " + c.absDays.map(i => WD[i]).join("، ") + "، وباقي أيامه على دوامه" : ""})${ISO(a.start_date) && a.start_date > A.nowR().iso ? " من " + dayName(a.start_date) + " " + dmy(a.start_date) : ""} — ${tmpLabel(a).replace(/^مؤقت /, "")}، وبعدها يرجع لدوامه`; }
      if (a.mode === "week") { const bk = a.until_return_of && docOf(a.until_return_of);   // (3.9.5) + مؤقت لين تاريخ / لين يرجع زميله
        return `• ${n} — ${ISO(a.end_date) || bk ? "دوام مؤقت" : "دوام ثابت"}${ISO(a.start_date) ? " من " + dayName(a.start_date) + " " + dmy(a.start_date) : ""}${ISO(a.end_date) ? " لين " + dayName(a.end_date) + " " + dmy(a.end_date) : bk ? " لين يرجع د. " + A.shortName(bk.name) : ""}:\n   ${weekTxt(weekSch(a.groups))}${ISO(a.end_date) || bk ? "\n   وبعدها يرجع لدوامه" : ""}`; }
      const sh = shiftsOf(a), tl = tmpLabel(a); return `• ${n} — ${tl ? "دوام مؤقت" : "دوام ثابت"}: ${a.mode === "only_days" ? "كل " + (a.days || []).map(i => WD[i]).join(" و") + " " : a.mode === "set_days" ? "أيامه " + (a.days || []).map(i => WD[i]).join("، ") + " " : "كل أيامه "}${sh ? sh.map(x => H(x.s) + " – " + H(x.e)).join(" و ") : ""}${ISO(a.start_date) ? " (من " + dayName(a.start_date) + " " + dmy(a.start_date) + ")" : ""}${tl ? " — " + tl.replace(/^مؤقت /, "") + "، وبعدها يرجع لدوامه الثابت" : ""}`; }
    case "info": return `• ${n} — ${[a.fee ? "كشفية " + a.fee : "", a.room ? "غرفة " + a.room : "", a.ext ? "تحويلة " + a.ext : ""].filter(Boolean).join(" · ")}`;   // تلفون العيادة ينكتب بعد الحفظ (run)
    case "vacation": { const r = ISO(a.end_date) ? returnDay(docOf(a.doctor_id), a.end_date, A.isoPlus) : "", lbl = a.vtype || "إجازة";   // (3.9.3) «غير متواجد» / «في فرع …» بعد آخر يوم
      return `• ${n} — ${a.__last ? `آخر دوام له ${dayName(a.__last)} ${dmy(a.__last)}، وبعده ${lbl}` : lbl} من ${dmy(a.start_date)} ${ISO(a.end_date) ? "لين " + dmy(a.end_date) + (r ? ` (يرجع ${dayName(r)} ${dmy(r)})` : "") : "مفتوحة (حتى إشعار آخر)"}${a.__note ? `\n   ℹ️ ${a.__note}` : ""}${a.__kept ? `\n   ℹ️ ما حذفته من الجدول. لو تبيه ينشال بعد آخر يوم اكتب: «احذف ${n} يوم ${dmy(a.start_date)}»` : ""}`; }
    case "end_vacation": return `• ${n} — يباشر ${dayName(a.return_date)} ${dmy(a.return_date)}`;
    case "cancel_vacation": { const V = (a.__vac || []).length ? a.__vac : vacPick(a.doctor_id); return `• ${n} — إلغاء إجازته كاملة${V.length ? " (كانت " + V.map(v => dmy(v.start) + " ← " + (v.end ? dmy(v.end) : "مفتوحة")).join("، ") + ")" : ""}`; }
    case "cancel_add": return `• إلغاء إضافة د. ${a.name} (كان ينزل ${dayAr(a.date)})`;
    case "add_doctor": return `• ${a.__plan ? "تعديل الطبيب المجدول" : "إضافة"} د. ${a.name}${a.spec ? " (" + a.spec + ")" : ""} — ${a.dept || "—"}${ISO(a.start_date) && a.start_date > t.iso ? " — ينزل " + dayAr(a.start_date) : ""}${["room", "ext", "fee"].some(k => a[k]) ? " · " + [a.room && "غرفة " + a.room, a.ext && "تحويلة " + a.ext, a.fee && "كشفية " + a.fee].filter(Boolean).join(" · ") : ""}${f != null && u != null ? " · " + H(f) + " – " + H(u) : ""}${a.days?.length ? " · " + a.days.map(i => WD[i]).join("،") : ""}`;
    case "move_doctor": return `• نقل ${n} لقسم ${a.dept}`;
    case "restore_doctor": return `• رجّعت د. ${a.__name || a.doctor_id} للجدول`;
    case "branch_day": return `• ${n} — ${a.clear ? "شلت «في فرع ثاني»" : "في فرع " + String(a.branch || "").replace(/^(فرع|سابا)\s+/, "")}${(a.days || []).length ? " كل " + a.days.map(i => WD[i]).join(" و") : ISO(a.date) ? ` يوم ${dayName(a.date)} ${dmy(a.date)}` : ""}`;
    case "remove_doctor": return `• شيل ${n} من الجدول كله نهائياً${ISO(a.start_date) ? " يوم " + dmy(a.start_date) : ""}`;
    case "remove_alias": return `• ${n} — شلت الاسم الثاني «${a.alias}»`;
    case "alias": return `• ${n} — اسم ثاني «${a.alias}»`;
    case "pending_doctor": return `• الطبيب المنتظر #${a.code}: ${a.decision === "approve" ? "إضافة" : "رفض"}`;
    case "option": return `• #${a.code}: الخيار ${a.n}`;
    case "resolve": return `• قفلت #${a.code}`;
    case "undo": return "• تراجع عن آخر تعديل في الجدول";
    case "reports": return `• تقارير القروب: ${a.on ? "شغالة" : "موقفة"}`;
  }
  return "• " + a.type;
}

/* ---------- التنفيذ + القراءة من القاعدة ---------- */
const BY = "أنس (الخاص)";
const STK = { starts_at: ["starts"], present: ["present"], leaves_at: ["leaves"], late: ["late"], stop: ["stop", "stop_at"], free: ["free"], appointments_only: ["appt", "appt_at"], busy: ["busy"], absent_today: ["absent"] };
async function execute(actions, pclar, pdocs) {
  const out = [], t = A.nowR(), resolves = [], weekOk = [];
  for (const a of actions) {
    const why = check(a);
    if (why) { out.push(`⚠️ ما طبّقت: ${describe(a).replace(/^• /, "")} — ${why}`); continue; }
    if (a.type === "resolve") { resolves.push(a); continue; }
    let r, desc = describe(a);                                             // قبل التنفيذ (بعد الحذف ما نلقى اسم الطبيب)
    try { r = await run(a, t, pclar, pdocs); } catch (e) { r = { ok: false, why: String(e?.message || e).slice(0, 140) }; }
    if (r?.skip) continue;
    if (r?.ok && a.type === "schedule" && a.mode === "week" && a.doctor_id) weekOk.push(a.doctor_id);
    if (a.type === "restore_doctor") desc = describe(a);                       // الاسم يعرف بعد التنفيذ
    out.push(r?.ok ? `✅ ${/^(complaint|task|license)_/.test(a.type) ? "" : "انحفظ وتأكدت منه في الموقع: "}${desc.replace(/^• /, "")}${r.note ? " — " + r.note : ""}` : `❌ ما انحفظ: ${desc.replace(/^• /, "")}${r?.why ? " — " + r.why : ""}`);
  }
  // نقفل الأسئلة المنتظرة ونحط ✅ في القروب — بس لو كل اللي قبلها انحفظ
  const allOk = !out.some(l => /^(❌|⚠️)/.test(l));
  for (const a of resolves) {
    const it = pclar.find(i => i.code === String(a.code || "").replace("#", "").toUpperCase()) || null;
    if (!it && /^#?[BWKF]\w*$/i.test(String(a.code || ""))) continue;               // (2.19.5) سؤال رجوع/مدة/بانوراما — ينقفل من مكانه، بدون تنبيه
    if (!it) { out.push(`⚠️ ما لقيت #${a.code}`); continue; }
    if (!allOk && actions.length > 1) { out.push(`⏸ ما قفلت #${it.code} لأن فيه شي ما انحفظ`); continue; }
    await A.db.runTransaction(async tx => { const ref = A.db.doc("bot/pending_clarify"), c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: (c.items || []).filter(i => i.code !== it.code) }); });
    let react = false;
    if (it.key?.id && actions.length > 1) { try { await A.getSock()?.sendMessage(it.key.remoteJid, { react: { text: "✅", key: { ...it.key, participant: it.key.participant || undefined } } }); react = true; } catch {} }
    out.push(`☑️ قفلت #${it.code}${react ? " وحطيت ✅ على رسالته في القروب" : ""}`);
  }
  // (3.9.5) جدول أسبوع انحفظ من الخاص → أسئلة «ثابت ولا لتاريخ معين؟» القديمة لنفس الطبيب تنقفل (تصويت متأخر عليها كان بيرجّع الجدول القديم)
  if (weekOk.length) { const cl = (await A.closeWeekQs?.(weekOk).catch(() => [])) || []; if (cl.length) out.push(`☑️ قفلت سؤال الجدول القديم ${cl.map(c => "#" + c).join(" ")} — انحفظ جدول أحدث`); }
  return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function run(a, t, pclar, pdocs) {
  { const r = AS ? await AS.act(a) : null; if (r) return r; }
  const d = a.doctor_id ? docOf(a.doctor_id) : null, id = d?.id;
  const readToday = async () => (await A.db.doc("board/bawadi_today").get()).data() || {};
  const readPlan = async () => (await A.db.doc("board/bawadi_plan").get()).data()?.items || [];
  const readBoardDoc = async () => { const b = (await A.db.doc("board/bawadi").get()).data() || {}; return { b, x: (b.departments || []).flatMap(p => p.doctors || []).find(y => y.id === id) }; };

  if (a.type === "status") {
    let date = ISO(a.date) ? a.date : t.iso, f = toMin(a.from), u = toMin(a.until), at = toMin(a.at);
    if (u != null && (a.until_next_day || (f != null && u <= f))) u += 1440;
    if (date < t.iso) {                                          // دوام أمس اللي يعدّي نص الليل → جزء اليوم منه
      if (u == null || u < 1440) return { ok: false, why: "اليوم فات" };
      date = t.iso; f = 0; u -= 1440;
    }
    const future = date > t.iso;
    if (a.kind === "clear") {
      if (future) return run({ type: "cancel_plan", doctor_id: id, date }, t);
      await A.db.runTransaction(async tx => {
        const ref = A.db.doc("board/bawadi_today"), c = (await tx.get(ref)).data(); if (!c || c.date !== t.iso) return;
        delete (c.st || {})[id]; c.scheduled = (c.scheduled || []).filter(s => s.key !== id); tx.set(ref, c);
      });
      await sleep(800); const c = await readToday();
      return { ok: c.date !== t.iso || !c.st?.[id] };
    }
    const ev = { doctor_id: id, name: A.shortName(d.name), kind: a.kind };
    if (a.kind === "starts_at") { ev.at_min = f; ev.until_min = u; }
    else if (["present", "leaves_at"].includes(a.kind)) { if (u != null) ev.until_min = u; else if (a.kind === "leaves_at" && at != null) ev.until_min = at; }
    else if (["late", "stop", "appointments_only"].includes(a.kind) && at != null) ev.at_min = at;
    if (a.kind === "late" && at == null) ev.delay_minutes = a.delay_minutes || 30;
    if (future) {
      ev.date = date;
      if (ev.at_min != null) ev.at_time = A.hhmm(ev.at_min);
      if (ev.until_min != null) ev.until_time = A.hhmm(ev.until_min);
      const same = i => i.doctorId === id && i.date === date && i.kind === a.kind && (ev.at_min == null || i.at_min === ev.at_min) && (ev.until_min == null || i.until_min === ev.until_min);
      if ((await readPlan()).some(same)) return { ok: true, note: "كان محفوظ من قبل" };
      // نفس الطبيب ونفس اليوم: الجديد يحل محل القديم (ما تتطبّق خطتين)
      await A.db.runTransaction(async tx => { const ref = A.db.doc("board/bawadi_plan"), c = (await tx.get(ref)).data() || {}; tx.set(ref, { ...c, items: (c.items || []).filter(i => !(i.doctorId === id && i.date === date && i.kind !== "set_schedule" && i.kind !== "remove_doctor")), at: Date.now() }); });
    }
    const done = await A.apply([ev], { text: "", by: BY, rep: [], confirmed: true, exact: true, admin: true });
    if (!done.length) return { ok: false, why: "ما انطبق" };
    await sleep(1000);
    if (future) { const items = await readPlan(); return { ok: items.some(i => i.doctorId === id && i.date === date && i.kind === a.kind && (ev.at_min == null || i.at_min === ev.at_min) && (ev.until_min == null || i.until_min === ev.until_min)) }; }
    const c = await readToday(), s = c.st?.[id];
    if (c.date !== t.iso || !s) return { ok: false, why: "ما لقيت الحالة في حالات اليوم" };
    if (!(STK[a.kind] || []).includes(s.kind) && !(a.kind === "appointments_only" && s.apptFrom != null)) return { ok: false, why: `المحفوظ «${ST_AR[s.kind] || s.kind}»` };
    if (a.kind === "starts_at" && (s.from !== f || (u != null && s.until !== u))) return { ok: false, why: `المحفوظ من ${A.hm(s.from)} لين ${s.until != null ? A.hm(s.until % 1440) : "—"}` };
    return { ok: true };
  }
  if (a.type === "cancel_plan") {
    const date = ISO(a.date) ? a.date : t.iso;
    await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi_plan"), tref = A.db.doc("board/bawadi_today");
      const c = (await tx.get(ref)).data() || {}, td = (await tx.get(tref)).data();
      tx.set(ref, { ...c, items: (c.items || []).filter(i => !(i.doctorId === id && i.date === date && i.kind !== "remove_doctor")), at: Date.now() });
      if (td?.events?.some(e => e.kind === "planned" && e.doctorId === id)) tx.set(tref, { ...td, events: td.events.filter(e => !(e.kind === "planned" && e.doctorId === id)) });   // تنبيه «🗓 بكرة» الغلط في الأداة
    });
    await sleep(800); const items = await readPlan();
    return { ok: !items.some(i => i.doctorId === id && i.date === date && i.kind !== "remove_doctor") };
  }
  if (a.type === "schedule" && a.mode === "week") {                           // (2.21.0) أسبوع كامل بأوقات مختلفة
    const sch = weekSch(a.groups), J2 = x => JSON.stringify(x);
    const want = J2(weekMap({ workdays: sch.days, shifts: sch.shifts, alts: sch.alts }));
    // (3.9.5) جدول أسبوع مؤقت (لين تاريخ / لين يرجع زميله): ينحفظ الدوام الأصلي ويرجع له لحاله (نفس «الدوام المؤقت»)
    const from0 = ISO(a.start_date) && a.start_date > t.iso ? a.start_date : t.iso, tmpW = ISO(a.end_date) || a.until_return_of ? { from: from0, until: ISO(a.end_date) ? a.end_date : "", back: ISO(a.end_date) ? "" : a.until_return_of } : null;
    if (tmpW) {
      if (tmpW.until && tmpW.until < from0) return { ok: false, why: "النهاية قبل البداية" };
      const st = { days: sch.days, shifts: sch.shifts, alts: sch.alts || [], week: true, tmp: tmpW }, same = x => !!x?.tmp && (x.tmp.until || "") === tmpW.until && (x.tmp.back || "") === tmpW.back;
      if (from0 > t.iso) {
        await A.db.doc("board/bawadi_plan").set({ items: A.FieldValue.arrayUnion({ id: A.uid(), date: from0, doctorId: id, kind: "set_schedule", sch: st, by: BY }), at: Date.now() }, { merge: true });
        await sleep(800); return { ok: (await readPlan()).some(i => i.doctorId === id && i.date === from0 && i.kind === "set_schedule" && same(i.sch)), note: "ينطبق يومها ويرجع لحاله" };
      }
      await A.updateSchedules([{ d, sch: st }], { by: BY });
      await sleep(1000); const { x } = await readBoardDoc(); if (!x) return { ok: false, why: "ما لقيته" };
      return { ok: same(x) && J2(weekMap(x)) === want, why: "المحفوظ ما يطابق الجدول المؤقت" };
    }
    if (ISO(a.start_date) && a.start_date > t.iso) {
      await A.db.doc("board/bawadi_plan").set({ items: A.FieldValue.arrayUnion({ id: A.uid(), date: a.start_date, doctorId: id, kind: "set_schedule", sch, by: BY }), at: Date.now() }, { merge: true });
      await sleep(800); return { ok: (await readPlan()).some(i => i.doctorId === id && i.date === a.start_date && i.kind === "set_schedule" && i.sch?.week), note: "ينطبق يومها" };
    }
    if (!d.tmp && J2(weekMap(d)) === want) return { ok: true, note: "نفس دوامه المسجّل — ما تغيّر شي" };
    await A.updateSchedules([{ d, sch }], { by: BY });
    await sleep(1000); const { x } = await readBoardDoc(); if (!x) return { ok: false, why: "ما لقيته" };
    return { ok: J2(weekMap(x)) === want, why: "المحفوظ ما يطابق الجدول" };
  }
  if (a.type === "schedule") {
    const shifts = shiftsOf(a);
    const days = (a.days || []).filter(x => x >= 0 && x <= 6 && x !== 5);
    const sch = a.mode === "only_days" ? { days, shifts, altOnly: true } : a.mode === "set_days" ? { days, shifts } : { days: [], shifts };
    const from0 = ISO(a.start_date) && a.start_date > t.iso ? a.start_date : t.iso;
    const cov = coverOf(a);
    if (cov) {
      const sc = { days: cov.days, shifts: cov.shifts, ...(cov.alts?.length ? { alts: cov.alts } : {}), tmp: { from: from0, until: "", back: a.until_return_of } }, K = x => JSON.stringify(weekMap(x)), want = K({ workdays: cov.days, shifts: cov.shifts, alts: cov.alts || [] });
      if (from0 > t.iso) {
        await A.db.doc("board/bawadi_plan").set({ items: A.FieldValue.arrayUnion({ id: A.uid(), date: from0, doctorId: id, kind: "set_schedule", sch: sc, by: BY }), at: Date.now() }, { merge: true });
        await sleep(800); return { ok: (await readPlan()).some(i => i.doctorId === id && i.date === from0 && i.kind === "set_schedule" && i.sch?.tmp?.back === a.until_return_of), note: "ينطبق يومها" };
      }
      await A.updateSchedules([{ d, sch: sc }], { by: BY });
      await sleep(1000); const { x } = await readBoardDoc(); if (!x) return { ok: false, why: "ما لقيته" };
      return { ok: x.tmp?.back === a.until_return_of && K(x) === want, why: "المحفوظ ما يطابق دوام الغايب" };
    }
    if (a.mode !== "only_days" && (ISO(a.end_date) || a.until_return_of)) sch.tmp = { from: from0, until: ISO(a.end_date) ? a.end_date : "", back: ISO(a.end_date) ? "" : a.until_return_of };
    // نفس دوامه المسجّل بالضبط (وثابت) → ما نلمس شي
    if (!sch.tmp && !d.tmp && !sch.altOnly && sameSh(shifts, d.shifts) && (!days.length || JSON.stringify([...days].sort()) === JSON.stringify([...(d.workdays || [])].sort()))) return { ok: true, note: "نفس دوامه المسجّل — ما تغيّر شي" };
    if (ISO(a.start_date) && a.start_date > t.iso) {
      await A.db.doc("board/bawadi_plan").set({ items: A.FieldValue.arrayUnion({ id: A.uid(), date: a.start_date, doctorId: id, kind: "set_schedule", sch, by: BY }), at: Date.now() }, { merge: true });
      await sleep(800); return { ok: (await readPlan()).some(i => i.doctorId === id && i.date === a.start_date && i.kind === "set_schedule"), note: "ينطبق يومها" };
    }
    await A.updateSchedules([{ d, sch }], { by: BY });
    await sleep(1000); const { x } = await readBoardDoc(); if (!x) return { ok: false, why: "ما لقيته" };
    const J = v => JSON.stringify((v || []).map(y => [y.s, y.e]));
    if (sch.altOnly) return { ok: days.every(i => J(shFor(x, i)) === J(shifts)) };
    if (!shifts && !days.length) return { ok: false, why: "ما فيه شي يتغيّر" };
    const tmpOk = !sch.tmp || (!!x.tmp && (x.tmp.until || "") === sch.tmp.until && (x.tmp.back || "") === (sch.tmp.back || ""));
    return { ok: tmpOk && (!shifts || J(x.shifts) === J(shifts)) && (!days.length || JSON.stringify([...x.workdays].sort()) === JSON.stringify([...days].sort())), why: `المحفوظ ${(x.shifts || []).map(y => A.hm(y.s) + "–" + A.hm(y.e)).join("، ")}${sch.tmp && !x.tmp ? " (بدون «مؤقت»)" : ""}` };
  }
  if (a.type === "info") {
    const sch = { days: [], shifts: null, room: a.room ? normRoom(a.room) || a.room : "", ext: normTel(a.ext), fee: String(a.fee || "").replace(/\D/g, "") };
    // (3.9.4) التلفون حق العيادة: نقل لعيادة ثانية ياخذ تلفونها لحاله، وتغيير التلفون يمشي على كل أطبائها
    const rm = normRoom(sch.room || d.room), was = telOf(A.getBoard(), rm);
    await A.updateSchedules([{ d, sch }], { by: BY });
    await sleep(1000); const { b, x } = await readBoardDoc(), now = telOf(b, rm), mates = (b.departments || []).flatMap(p => p.doctors || []).filter(y => y.id !== id && rm && normRoom(y.room) === rm);
    const note = !rm || !(sch.room || sch.ext) ? "" : !now ? `تلفون عيادة ${rm} مو مسجّل عندي — اكتبه لي: «تلفون عيادة ${rm} …»` : sch.ext && was !== now ? `صار تلفون عيادة ${rm}: ${now}${was ? ` (كان ${was})` : ""}${mates.length ? ` — ومعه ${mates.map(y => "د. " + A.shortName(y.name)).slice(0, 4).join("، ")}` : ""}` : sch.room ? `تلفون عيادة ${rm}: ${now}` : "";
    return { ok: !!x && ["room", "ext", "fee"].every(k => !sch[k] || String(x[k]) === sch[k]), note };
  }
  if (a.type === "vacation") {
    // (3.8.0) أنس قال النهاية بنفسه = هي بالضبط: تقصير أو تمديد أو إقفال إجازة مفتوحة ينحفظ فعلاً (كان يقول «انحفظ» والقديمة على حالها)
    await A.apply([{ doctor_id: id, name: A.shortName(d.name), kind: "vacation", start_date: a.start_date, end_date: a.end_date || "", __set: true, ...(a.__start ? { __start: true } : {}), ...(a.vtype ? { vtype: a.vtype } : {}), ...(a.__last ? { __last: a.__last } : {}), ...(a.__new ? { __new: true } : {}), ...(a.__vstart ? { __vid: a.__vid || "", __vstart: a.__vstart } : {}) }], { text: "", by: BY, rep: [], confirmed: true, admin: true });
    await sleep(1000); const { b } = await readBoardDoc();
    // (3.9.3) الفحص يقارن البداية والنهاية: 29/12 قال «✅ تأكدت» والبداية باقية على القديم. البداية لازم نفسها — إلا إجازة بدأت من قبل وكلامه يمدّدها بس
    const today = A.nowR().iso, V = (b.vacations || []).filter(v => (v.doctorId === id || (d.code && String(v.code) === String(d.code))) && (!v.end || v.end >= today || v.start >= a.start_date));
    const hit = V.find(v => (v.end || "") === (ISO(a.end_date) ? a.end_date : "") && (v.start === a.start_date || (v.start < a.start_date && v.start <= today && !a.__start)));
    return { ok: !!hit, why: hit ? "" : `المسجّل: ${V.map(v => `${dmy(v.start)} لين ${v.end ? dmy(v.end) : "مفتوحة"}`).join("، ") || "ما فيه إجازة"}` };
  }
  if (a.type === "cancel_vacation") {                                             // (3.7.2)
    const gone = await A.cancelVacations([{ d }], { by: BY });
    await sleep(1000); const { b } = await readBoardDoc(); const t0 = A.nowR().iso, tm0 = A.isoPlus(t0, 1);
    const left = (b.vacations || []).filter(v => (v.doctorId === id || (d.code && String(v.code) === String(d.code))) && (!v.end || v.end >= t0) && v.start <= tm0);
    return { ok: gone.length > 0 && !left.length, note: gone.length ? "" : "ما لقيت عليه إجازة" };
  }
  if (a.type === "end_vacation") {
    // (3.8.3) 26/12: «يباشر الثلاثاء» وإجازته المسجّلة خلصت الجمعة → ما انحفظ شي وطلع «✅ انحفظ» (والطبيب ظهر موجود 3 أيام وهو غايب).
    // الحين: الإجازة اللي خلصت قريب تتمدد لين يوم قبل المباشرة، ولو ما له إجازة أصلاً ما نقول «انحفظ».
    const r = ((await A.endVacations([{ d, day: a.return_date }], { by: BY })) || [])[0] || {};
    await sleep(1000); const { b } = await readBoardDoc();
    const mine = (b.vacations || []).filter(v => v.doctorId === id || (d.code && String(v.code) === String(d.code))), end = A.isoPlus(a.return_date, -1);
    if (mine.some(v => v.start <= a.return_date && (!v.end || v.end >= a.return_date))) return { ok: false, why: "إجازته المسجّلة لسى تغطي يوم المباشرة" };
    if (r.act === "ext") return { ok: mine.some(v => v.end === end), note: `إجازته كانت لين ${dmy(r.from)} — مدّدتها لين ${dmy(end)}`, why: "الإجازة ما تمددت" };
    if (r.act === "same") return { ok: true, note: `إجازته مسجّلة لين ${dmy(end)} من قبل — ما تغيّر شي` };
    if (r.act === "none" && a.return_date > A.nowR().iso) return { ok: false, why: `ما له إجازة مسجّلة أمدّدها. لو هو غايب لين يباشر اكتب: «د. ${A.shortName(d.name)} إجازة من اليوم لين ${dmy(end)}»` };
    if (r.act === "none") return { ok: true, note: "ما عليه إجازة مسجّلة — ما تغيّر شي" };
    return { ok: true };
  }
  if (a.type === "cancel_add") { const k = await A.cancelAdd(a.name); return { ok: k > 0, note: k ? "ما راح ينزل في الجدول" : "", why: "ما لقيته في المحفوظ" }; }
  if (a.type === "add_doctor" || a.type === "pending_doctor") {
    let it, code = "";
    const drop = () => A.db.runTransaction(async tx => { const ref = A.db.doc("bot/pending_doctors"), c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: (c.items || []).filter(i => i.code !== code) }); });
    if (a.type === "pending_doctor") {
      code = String(a.code || "").replace("#", "").toUpperCase(); it = pdocs.find(i => i.code === code);
      if (!it) return { ok: false, why: `ما لقيت #${code} في قائمة الانتظار` };
      if (a.decision !== "approve") { await drop(); await sleep(600); const left = (await A.db.doc("bot/pending_doctors").get()).data()?.items || []; return { ok: !left.some(i => i.code === code) }; }
      it = A.freshItem(it);
    } else if (a.__plan) it = { v: 2, ...a.__plan.doc, start: a.__plan.date, key: a.__plan.key };
    else it = { v: 2, name: cleanName(a.name).name, spec: a.spec || "", dept: a.dept || "", days: [], shifts: [], room: "", ext: "", fee: "", start: "" };
    if (a.dept) { it.dept = a.dept; it.depId = A.findDep(a.dept)?.id || ""; } else if (!it.depId) it.depId = A.findDep(it.dept)?.id || "";
    if (a.spec) it.spec = a.spec;
    if (a.days?.length) it.days = a.days.filter(x => x >= 0 && x <= 6 && x !== 5);
    { const S0 = shiftsOf(a), f = toMin(a.from), u = toMin(a.until); if (S0?.length) it.shifts = S0.map(x => ({ s: x.s, e: x.e })); else if (f != null && u != null) it.shifts = [{ s: f, e: u }]; }
    for (const k of ["room", "ext", "fee"]) if (a[k]) it[k] = String(a[k]);
    if (ISO(a.start_date)) it.start = a.start_date > t.iso ? a.start_date : "";
    // (3.8.4) يوم المباشرة قدّام → ينحفظ وينزل يومها. وما ينشال من الانتظار إلا بعد ما ينحفظ فعلاً
    const r = await A.approveNew(it, BY); if (r.ok && code) await drop();
    if (!r.ok) return { ok: false, why: r.why };
    if (r.done === "exists") return { ok: true, note: "كان موجود أصلاً" };
    const ms = missing(it, A.getBoard()), nm = `د. ${it.name}`;
    return { ok: true, note: (r.done === "scheduled" ? `ينزل في الجدول ${dayAr(it.start)} الساعة 12 بالليل لحاله` : "في " + r.dep) + (ms || !it.shifts.length ? `\n   ناقص: ${[!it.shifts.length && "الدوام", ms].filter(Boolean).join("، ")} — اكتبها لي أي وقت: «${nm} غرفة 12»` : "") + (r.item?.telNote ? `\n   ${r.item.telNote}` : "") + (r.done === "scheduled" && !a.__plan ? `\n   غلط؟ اكتب «الغ إضافة ${nm}»` : "") };
  }
  if (a.type === "move_doctor") {
    const dep = A.findDep(a.dept);
    await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi"), prev = A.db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
      const next = structuredClone(cur); let doc = null;
      for (const p of next.departments) { const i = (p.doctors || []).findIndex(x => x.id === id); if (i >= 0) doc = p.doctors.splice(i, 1)[0]; }
      const to = next.departments.find(p => p.id === dep.id); if (!doc || !to) return;
      (to.doctors ||= []).push(doc);
      next.departments = next.departments.filter(p => (p.doctors || []).length || p.notes);   // قسم فاضي (مثل «أخرى» الزايد) ينشال
      next.log = [{ at: Date.now(), by: BY, what: `نقل د. ${A.shortName(doc.name)} لقسم ${to.name}` }, ...(cur.log || [])].slice(0, 60); next.updatedAt = Date.now(); next.updatedBy = "البوت";
      tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "نقل طبيب" }); tx.set(ref, next);
    });
    await sleep(1000); const b = (await A.db.doc("board/bawadi").get()).data() || {};
    return { ok: (b.departments || []).some(p => p.id === dep.id && (p.doctors || []).some(x => x.id === id)) };
  }
  if (a.type === "restore_doctor") {
    const items = (await A.db.doc("bot/removed_doctors").get()).data()?.items || [], r = items.filter(x => x.doc?.id === a.doctor_id).pop();
    if (!r) return { ok: false, why: "ما لقيته في الأطباء المشالين" };
    a.__name = A.shortName(r.doc.name);
    await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi"), prev = A.db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
      const next = structuredClone(cur);
      if (next.departments.flatMap(p => p.doctors || []).some(x => x.id === r.doc.id)) return;
      let dep = next.departments.find(p => p.id === r.dep.id) || next.departments.find(p => p.name === r.dep.name);
      if (!dep) { dep = { id: r.dep.id, name: r.dep.name, floor: r.dep.floor || "G", notes: "", doctors: [] }; next.departments.push(dep); }
      (dep.doctors ||= []).push(r.doc);
      next.log = [{ at: Date.now(), by: BY, what: `رجّع د. ${a.__name} للجدول` }, ...(cur.log || [])].slice(0, 60); next.updatedAt = Date.now(); next.updatedBy = "البوت";
      tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "إرجاع طبيب" }); tx.set(ref, next);
    });
    await sleep(1000); const b = (await A.db.doc("board/bawadi").get()).data() || {};
    return { ok: (b.departments || []).some(p => (p.doctors || []).some(x => x.id === r.doc.id)), note: "في " + r.dep.name };
  }
  if (a.type === "branch_day") {
    const br = String(a.branch || "").replace(/^(فرع|سابا)\s+/, "").trim(), days = (a.days || []).filter(x => x >= 0 && x <= 6 && x !== 5);
    await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi"), cur = (await tx.get(ref)).data(); if (!cur) return;
      const today = A.nowR().iso;
      if (days.length) { for (const p of cur.departments) for (const x of p.doctors || []) if (x.id === id) { const aw = { ...(x.away || {}) }; for (const w of days) { if (a.clear) delete aw[w]; else aw[w] = br; } x.away = aw; } }
      else { cur.awayDays = (cur.awayDays || []).filter(x => x.date >= today && !(x.doctorId === id && x.date === a.date)); if (!a.clear) cur.awayDays.push({ doctorId: id, date: a.date, branch: br, by: BY }); }
      cur.log = [{ at: Date.now(), by: BY, what: `د. ${A.shortName(d.name)}: ${a.clear ? "شال" : "في فرع " + br} ${days.length ? days.map(i => WD[i]).join(" و") : a.date}` }, ...(cur.log || [])].slice(0, 60); cur.updatedAt = Date.now(); cur.updatedBy = "البوت";
      tx.set(ref, cur);
    });
    await sleep(900); const { b, x } = await readBoardDoc(); if (!x) return { ok: false, why: "ما لقيت الطبيب" };
    if (days.length) return { ok: days.every(w => a.clear ? !x.away?.[w] : x.away?.[w] === br) };
    const has = (b.awayDays || []).some(y => y.doctorId === id && y.date === a.date && y.branch === br);
    return { ok: a.clear ? !(b.awayDays || []).some(y => y.doctorId === id && y.date === a.date) : has };
  }
  if (a.type === "remove_doctor") {
    if (ISO(a.start_date) && a.start_date > t.iso) {
      await A.db.doc("board/bawadi_plan").set({ items: A.FieldValue.arrayUnion({ id: A.uid(), date: a.start_date, doctorId: id, kind: "remove_doctor", by: BY }) }, { merge: true });
      await sleep(800); return { ok: (await readPlan()).some(i => i.doctorId === id && i.kind === "remove_doctor"), note: "يتشال يومها" };
    }
    await A.removeDoctor(id, "البوت (أنس)");
    await sleep(1000); const { x } = await readBoardDoc(); return { ok: !x };
  }
  if (a.type === "alias") {
    const al = String(a.alias || "").replace(/^(د|دكتور|دكتوره)\.?\s+/, "").trim().slice(0, 40); if (!al) return { ok: false, why: "الاسم فاضي" };
    await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi"), cur = (await tx.get(ref)).data(); if (!cur) return;
      for (const p of cur.departments) for (const x of p.doctors || []) if (x.id === id && !(x.aliases || []).some(y => A.norm(y) === A.norm(al))) x.aliases = [...(x.aliases || []), al].slice(-8);
      cur.log = [{ at: Date.now(), by: BY, what: `اسم ثاني لد. ${A.shortName(d.name)}: ${al}` }, ...(cur.log || [])].slice(0, 60); cur.updatedAt = Date.now(); cur.updatedBy = "البوت";
      tx.set(ref, cur);
    });
    await sleep(800); const { x } = await readBoardDoc(); return { ok: (x?.aliases || []).some(y => A.norm(y) === A.norm(al)) };
  }
  if (a.type === "remove_alias") {
    const al = A.norm(String(a.alias || "").replace(/^(د|دكتور|دكتوره)\.?\s+/, "").trim()); if (!al) return { ok: false, why: "الاسم فاضي" };
    await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi"), cur = (await tx.get(ref)).data(); if (!cur) return;
      for (const p of cur.departments) for (const x of p.doctors || []) if (x.id === id) x.aliases = (x.aliases || []).filter(y => A.norm(y) !== al);
      cur.log = [{ at: Date.now(), by: BY, what: `شلت الاسم الثاني «${a.alias}» من د. ${A.shortName(d.name)}` }, ...(cur.log || [])].slice(0, 60); cur.updatedAt = Date.now(); cur.updatedBy = "البوت";
      tx.set(ref, cur);
    });
    await sleep(800); const { x } = await readBoardDoc(); return { ok: !!x && !(x.aliases || []).some(y => A.norm(y) === al) };
  }
  if (a.type === "option") {
    const code = String(a.code || "").replace("#", "").toUpperCase(), it = pclar.find(i => i.code === code), o = it?.opts?.[(a.n || 0) - 1];
    if (!o) return { ok: false, why: `ما لقيت الخيار ${a.n} في #${code}` };
    await A.db.runTransaction(async tx => { const ref = A.db.doc("bot/pending_clarify"), c = (await tx.get(ref)).data() || {}; tx.set(ref, { items: (c.items || []).filter(i => i.code !== code) }); });
    let r = await A.applyOption(it, o).catch(e => ({ ok: false, why: String(e?.message || e) }));
    if (!r.ok && !r.none) r = await A.applyOption(it, o).catch(() => r);
    if (r.ok && !r.none && it.key?.id) { try { await A.getSock()?.sendMessage(it.key.remoteJid, { react: { text: "✅", key: { ...it.key, participant: it.key.participant || undefined } } }); } catch {} }
    if (r.asked) return { skip: true };                                            // (3.9.5) سؤال ثاني انرسل لأنس (لين متى؟ / ثابت ولا لتاريخ؟) — ما فيه شي ينقال هنا
    return { ok: !!r.ok, why: r.why || "", note: r.none ? "تجاهلتها" : r.msg || o.label };
  }
  if (a.type === "undo") { const ok = await A.restorePrev(true); return { ok: !!ok, why: ok ? "" : "ما فيه نسخة سابقة" }; }
  if (a.type === "reports") { A.setReports(!!a.on); return { ok: true }; }
  return { ok: false, why: "فعل غير معروف" };
}

/* ---------- تصحيحات مرة وحدة (7/11) — تنطبق أول ما يشتغل البوت وتتأكد من الموقع ---------- */
export async function bootFixes() {
  const ref = A.db.doc("bot/fixes_done"), doneIds = new Set((await ref.get()).data()?.ids || []);
  const t = A.nowR(), lines = [], mark = [];
  const wait = async () => { for (let i = 0; i < 20 && !A.docs().length; i++) await sleep(1000); };
  await wait();
  const byName = s => A.docs().find(d => A.norm(d.name).includes(A.norm(s)) || (d.aliases || []).some(x => A.norm(x).includes(A.norm(s))));
  // 1) أكرامي: دوام السبت 7/11 من 5م لين 9ص الأحد (كان محفوظ غلط بكرة الأحد 5م–9م)
  if (!doneIds.has("fx0711ak")) {
    const d = A.docs().find(x => x.id === "g62723r") || byName("كرامي");
    const end = Date.parse("2026-11-08T09:00:00+03:00");
    if (d && Date.now() < end) {
      const items = (await A.db.doc("board/bawadi_plan").get()).data()?.items || [];
      const wrong = items.filter(i => i.doctorId === d.id && i.date === "2026-11-08" && i.kind !== "set_schedule" && i.kind !== "remove_doctor");
      const pclar = []; const out = [];
      if (wrong.length) out.push(...await execute([{ type: "cancel_plan", doctor_id: d.id, date: "2026-11-08" }], pclar, []));
      const act = { type: "status", doctor_id: d.id, kind: "starts_at", date: "2026-11-07", from: "17:00", until: "09:00", until_next_day: true };   // بعد 12 الليل: run() يحط جزء الأحد (12ص–9ص)
      out.push(...await execute([act], pclar, []));
      lines.push(`د. أكرامي:${wrong.length ? ` لقيت محفوظ بكرة الأحد (${wrong.map(i => (i.at_time || "") + "–" + (i.until_time || "")).join("، ")})` : " ما لقيت خطة الأحد الغلط"}\n${out.join("\n")}`);
      if (!out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx0711ak");
    } else if (d) mark.push("fx0711ak");
  }
  // 3) أمينة الحلواني: ترجع لقائمة الانتظار (انحذفت بالغلط من «لا + كلام»)
  if (!doneIds.has("fx0711am")) {
    const inBoard = byName("الحلواني");
    const pd = (await A.db.doc("bot/pending_doctors").get()).data()?.items || [];
    if (inBoard) { lines.push(`د. أمينة الحلواني: موجودة في الجدول (${inBoard.dep}) — ما يحتاج ترجع للانتظار.`); mark.push("fx0711am"); }
    else if (pd.some(i => /حلوان/.test(A.norm(i.name)))) { lines.push("د. أمينة الحلواني: موجودة في قائمة الانتظار ✓"); mark.push("fx0711am"); }
    else {
      const [ib, pc] = await Promise.all([A.db.doc("board/bawadi_inbox").get(), A.db.doc("bot/pending_clarify").get()]);
      const src = [...(ib.data()?.items || []), ...(pc.data()?.items || []), ...A.groupLog()].reverse().find(x => /حلوان/.test(A.norm(x.text || x.name || "")));
      let ok = false;
      if (src?.text) {
        const evs = (await A.aiParse(src.text, "")) || [];
        const e = evs.find(x => x.kind === "new_doctor" && /حلوان/.test(A.norm(x.name))) || { name: "أمينة الحلواني", dept: src.dept || "", kind: "new_doctor" };
        const f0 = toMin(e.from_time), u0 = toMin(e.to_time);
        await A.askAdmin({ e, sch: { days: (e.days || []).filter(x => x !== 5), shifts: f0 != null && u0 != null ? [{ s: f0, e: u0 }] : [], room: e.room || "", ext: e.ext || "", fee: String(e.fee || "").replace(/\D/g, "") } }, { text: src.text, by: src.by || "القروب" });
        await sleep(800); ok = ((await A.db.doc("bot/pending_doctors").get()).data()?.items || []).some(i => /حلوان/.test(A.norm(i.name)));
        lines.push(ok ? "د. أمينة الحلواني: رجّعتها لقائمة الانتظار ✓ (رسالة الإضافة فوق — رد عليها أو قل لي بكلامك)" : "❌ د. أمينة الحلواني: ما قدرت أرجّعها للانتظار");
      } else lines.push("د. أمينة الحلواني: ما لقيت رسالتها الأصلية عندي — حوّل لي رسالة القروب حقتها (أو اكتب قسمها ودوامها) وأتصرف.");
      if (ok || !src?.text) mark.push("fx0711am");
    }
  }
  // 4) (2.10.2) أمينة الحلواني → قسم الأطفال، و«أمينه» تنشال من أسماء د. سحر (انربطت غلط من رسالة القروب)
  if (!doneIds.has("fx0711am2")) {
    const am = A.docs().find(x => x.id === "5r64m1l") || byName("الحلواني"), sa = A.docs().find(x => x.id === "nsvukis");
    const acts = [];
    if (am && !/أطفال/.test(am.dep)) acts.push({ type: "move_doctor", doctor_id: am.id, dept: "الأطفال" });
    if (sa && (sa.aliases || []).some(y => /^امين/.test(A.norm(y)))) for (const y of sa.aliases.filter(y => /^امين/.test(A.norm(y)))) acts.push({ type: "remove_alias", doctor_id: sa.id, alias: y });
    if (acts.length) { const out = await execute(acts, [], []); lines.push(`د. أمينة الحلواني / د. سحر محمد:\n${out.join("\n")}`); if (!out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx0711am2"); }
    else mark.push("fx0711am2");
  }
  // 5) (2.10.3 — «ابدأ» 7/11) د. مدحت عبدالحكيم ترك سابا → ينشال، نورة اليامي → قسم الأسنان (الاسم يظل)، واسم صحة + فرع الترخيص لكل طبيب
  if (!doneIds.has("fx0711seha")) {
    const acts = [], out = [];
    const md = A.docs().find(x => x.id === "3l52c9c") || byName("مدحت عبدالحكيم");
    if (md) acts.push({ type: "remove_doctor", doctor_id: md.id });
    const nr = A.docs().find(x => x.id === "psaved4") || byName("نورة اليامي");
    if (nr && !/اسنان/.test(A.norm(nr.dep))) acts.push({ type: "move_doctor", doctor_id: nr.id, dept: "الأسنان" });
    if (acts.length) out.push(...await execute(acts, [], []));
    let n = 0;
    try {
      const list = JSON.parse((await import("node:fs")).readFileSync(new URL("./seha-names.json", import.meta.url), "utf8"));
      await A.db.runTransaction(async tx => {
        const bref = A.db.doc("board/bawadi"), cur = (await tx.get(bref)).data(); if (!cur) return;
        for (const p of cur.departments) for (const x of p.doctors || []) { const e = list.find(l => l.id === x.id); if (e) { x.sehaName = e.seha; x.sehaBranch = e.branch; } }
        cur.log = [{ at: Date.now(), by: BY, what: "اسم صحة وفرع الترخيص لكل طبيب" }, ...(cur.log || [])].slice(0, 60); cur.updatedAt = Date.now(); cur.updatedBy = "البوت";
        tx.set(bref, cur);
      });
      await sleep(1000);
      const b = (await A.db.doc("board/bawadi").get()).data() || {}, all = (b.departments || []).flatMap(p => p.doctors || []);
      n = all.filter(x => list.some(l => l.id === x.id && x.sehaName === l.seha)).length;
      const miss = all.filter(x => !x.sehaName).map(x => A.shortName(x.name));
      out.push(`${n ? "✅" : "❌"} اسم صحة انحفظ لـ ${n} طبيب${miss.length ? ` — بدون اسم صحة: ${miss.join("، ")}` : ""}`);
    } catch (e) { out.push("❌ أسماء صحة ما انحفظت: " + String(e?.message || e).slice(0, 100)); }
    lines.push(`الجدول (مدحت، نورة، أسماء صحة):\n${out.join("\n")}`);
    if (n && !out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx0711seha");
  }
  // 6) (2.12.2) د. هيام حلمي: ترخيصها صار تحت وطنك
  if (!doneIds.has("fx0811hy")) {
    await A.db.runTransaction(async tx => {
      const bref = A.db.doc("board/bawadi"), cur = (await tx.get(bref)).data(); if (!cur) return;
      for (const p of cur.departments) for (const x of p.doctors || []) if (x.id === "u4eikim") x.sehaBranch = "watanak";
      cur.log = [{ at: Date.now(), by: BY, what: "د. هيام حلمي: فرع الترخيص وطنك" }, ...(cur.log || [])].slice(0, 60); cur.updatedAt = Date.now(); cur.updatedBy = "البوت";
      tx.set(bref, cur);
    });
    await sleep(800);
    const ok = ((await A.db.doc("board/bawadi").get()).data()?.departments || []).flatMap(p => p.doctors || []).some(x => x.id === "u4eikim" && x.sehaBranch === "watanak");
    lines.push(ok ? "✅ د. هيام حلمي: فرع الترخيص صار وطنك (إجازاتها تروح لحساب وطنك في صحة)" : "❌ د. هيام حلمي: فرع الترخيص ما تغيّر");
    if (ok) mark.push("fx0811hy");
  }
  // 7) (2.13.0) د. كريم شديد انشال بالغلط 9/11 (كان المقصود «الإثنين في الصفا والثلاثاء في السليمانية») → يرجع من نسخة ما قبل الحذف
  if (!doneIds.has("fx0911kr")) {
    if (A.docs().some(x => x.id === "nlf1lpm" || /كريم شديد/.test(x.name))) { mark.push("fx0911kr"); lines.push("د. كريم شديد: موجود في الجدول ✓ (ما يحتاج إرجاع)"); }
    else {
      const prevB = (await A.db.doc("board/bawadi_prev").get()).data() || {};
      let found = null; for (const p of prevB.departments || []) for (const x of p.doctors || []) if (x.id === "nlf1lpm") found = { dep: { id: p.id, name: p.name, floor: p.floor }, doc: x };
      if (!found) { const rm = ((await A.db.doc("bot/removed_doctors").get()).data()?.items || []).find(x => x.doc?.id === "nlf1lpm"); if (rm) found = rm; }
      if (found) {
        await A.db.runTransaction(async tx => { const r = A.db.doc("bot/removed_doctors"), c = (await tx.get(r)).data() || {}; tx.set(r, { items: [...(c.items || []).filter(x => x.doc?.id !== "nlf1lpm"), { at: Date.now(), by: "إصلاح", ...found }] }); });
        const out = await execute([{ type: "restore_doctor", doctor_id: "nlf1lpm" }], [], []);
        lines.push(`د. كريم شديد (انشال بالغلط):\n${out.join("\n")}`); if (!out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx0911kr");
      } else lines.push("❌ د. كريم شديد: ما لقيت نسخته — قل لي قسمه ودوامه وأرجّعه");
    }
  }
  // 8) (2.13.1) د. أمينة الحلواني: دوامها الثابت السبت–الخميس 12م–8م (طلبه أنس 9/11 والبوت قال انحفظ وما انحفظ)
  if (!doneIds.has("fx0911am3")) {
    const am = A.docs().find(x => x.id === "5r64m1l");
    if (am) { const out = await execute([{ type: "schedule", doctor_id: am.id, mode: "set_days", days: [6, 0, 1, 2, 3, 4], from: "12:00", until: "20:00" }], [], []); lines.push(`د. أمينة الحلواني:\n${out.join("\n")}`); if (!out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx0911am3"); }
    else mark.push("fx0911am3");
  }
  // 9) (2.16.1) الطب العام — دوام ثابت (رسالة ماجد #R6Q، وأنس قال 17/11 «الدوامات هذي بتكون ثابتة» والبوت ما حفظها: الأوقات ما وصلت للذكاء)
  if (!doneIds.has("fx1911gp")) {
    const want = [["gguqlrc", "مجدي نصيف", "09:00", "17:00"], ["bxm6z5u", "سارة الجارحي", "12:00", "20:00"], ["g62723r", "كرامي", "17:00", "01:00"], ["zdrud94", "السنجيدي", "01:00", "09:00"]];
    const acts = [], miss = [];
    for (const [id, nm, f, u] of want) { const d = A.docs().find(x => x.id === id) || byName(nm); if (d) acts.push({ type: "schedule", doctor_id: d.id, mode: "all_days", from: f, until: u }); else miss.push(nm); }
    const out = acts.length ? await execute(acts, [], []) : [];
    lines.push(`الطب العام — الدوام الثابت (طلبك 17/11 اللي ما انحفظ):\n${out.join("\n")}${miss.length ? "\n❌ ما لقيت: " + miss.join("، ") : ""}`);
    if (!miss.length && !out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx1911gp");
  }
  // 10) (2.16.1) إجازات طلبها المدير في قروب الشكاوي 19/11 وما انحفظت («ناقص تاريخ» — الذكاء كتب التاريخ 23-11-2026 بدل 2026-11-23)
  if (!doneIds.has("fx1911vac")) {
    const want = [["علياء", "2026-11-23", "2026-11-27"], ["كريم شديد", "2026-11-23", "2026-11-27"], ["مجد العدواني", "2026-11-23", "2026-11-28"], ["كرامي", "2026-11-23", "2026-11-25"]];
    const vacs = (await A.db.doc("board/bawadi").get()).data()?.vacations || [];
    const acts = [], have = [], miss = [];
    for (const [nm, s0, e0] of want) {
      const d = byName(nm); if (!d) { miss.push(nm); continue; }
      if (vacs.some(v => v.doctorId === d.id && v.start <= s0 && (!v.end || v.end >= e0))) { have.push("د. " + A.shortName(d.name)); continue; }
      acts.push({ type: "vacation", doctor_id: d.id, start_date: s0, end_date: e0 });
    }
    const out = acts.length ? await execute(acts, [], []) : [];
    lines.push(`إجازات قروب الشكاوي (23/11):\n${[...out, have.length ? "✅ محفوظة من قبل: " + have.join("، ") : "", miss.length ? "❌ ما لقيت: " + miss.join("، ") : ""].filter(Boolean).join("\n")}`);
    if (!miss.length && !out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx1911vac");
  }
  // 11) (2.18.3) قروب الشكاوي 19/11 — أنس: «تامر دوامه ١-٩، اليوم آخر يوم، والهام ترجع السبت» (البوت قراها وما طبّقها)
  if (!doneIds.has("fx1911tamer")) {
    const t0 = A.nowR(), acts = [], miss = [];
    const tamer = byName("تامر"), elham = byName("إلهام") || byName("الهام");
    if (tamer && t0.iso === "2026-11-19" && t0.m < 21 * 60) acts.push({ type: "status", doctor_id: tamer.id, kind: "starts_at", date: "2026-11-19", from: "13:00", until: "21:00" }); else if (!tamer) miss.push("تامر");
    const ev = elham && (A.getBoard()?.vacations || []).find(v => v.doctorId === elham.id && (!v.end || v.end >= "2026-11-20"));
    if (ev && ev.end !== "2026-11-20") acts.push({ type: "end_vacation", doctor_id: elham.id, return_date: "2026-11-21" }); else if (!elham) miss.push("إلهام");
    const out = acts.length ? await execute(acts, [], []) : [];
    if (acts.length || miss.length) lines.push(`قروب الشكاوي (تامر وإلهام):\n${[...out, miss.length ? "❌ ما لقيت: " + miss.join("، ") : ""].filter(Boolean).join("\n")}`);
    if (!out.some(l => /^(❌|⚠️)/.test(l))) mark.push("fx1911tamer");
  }
  // 11) (2.19.5) د. سحر: انحفظت «مؤقت لين يرجع عبدالصمد» بالغلط (عبدالصمد راجع نفس اليوم → كانت بترجع 2م–10م) → ثابت
  if (!doneIds.has("fx2195sahar")) {
    const sahar = byName("سحر محمد") || byName("سحر"), sh = [{ s: 660, e: 840 }, { s: 1050, e: 1350 }];
    let msg = "";
    if (!sahar) msg = "❌ ما لقيت د. سحر في الجدول";
    else {
      const pref = A.db.doc("board/bawadi_plan");
      const fixedPlan = await A.db.runTransaction(async tx => {
        const c = (await tx.get(pref)).data() || {}; let n = 0;
        const items = (c.items || []).map(i => { if (i.doctorId === sahar.id && i.kind === "set_schedule" && i.sch?.tmp) { n++; const { tmp, ...sch } = i.sch; return { ...i, sch: { ...sch, shifts: sh } }; } return i; });
        if (n) tx.set(pref, { ...c, items, at: Date.now() }); return n;
      });
      const d0 = docOf(sahar.id);
      if (d0?.tmp) await A.updateSchedules([{ d: d0, sch: { days: [], shifts: sh } }], { by: BY });   // لو انطبق قبل
      await sleep(1200);
      const plan = ((await pref.get()).data()?.items || []).find(i => i.doctorId === sahar.id && i.kind === "set_schedule");
      const okPlan = plan ? !plan.sch?.tmp && JSON.stringify((plan.sch?.shifts || []).map(x => [x.s, x.e])) === JSON.stringify(sh.map(x => [x.s, x.e])) : false;
      const cur = docOf(sahar.id), okNow = !cur?.tmp && JSON.stringify((cur?.shifts || []).map(x => [x.s, x.e])) === JSON.stringify(sh.map(x => [x.s, x.e]));
      msg = okPlan ? `✅ د. سحر محمد: دوامها من الإثنين ${plan.date ? "(" + plan.date + ")" : ""} صار ثابت 11ص – 2م و 5:30م – 10:30م (شلت «مؤقت لين يرجع عبدالصمد»)` : okNow ? "✅ د. سحر محمد: دوامها الثابت الحين 11ص – 2م و 5:30م – 10:30م" : fixedPlan ? "❌ د. سحر: عدّلت الخطة بس ما قدرت أتأكد منها — شيك عليها في صفحة الأطباء" : "⚠️ د. سحر: ما لقيت لها تغيير محفوظ للإثنين — اكتب لي «سحر ثابت من الاثنين ١١ص-٢م و ٥:٣٠م-١٠:٣٠م»";
      if (okPlan || okNow) mark.push("fx2195sahar");
    }
    lines.push(msg);
  }
  // 12) (2.19.6) رسالة التعميم اللي انرسلت للبوت 8:49: «مؤقت لين الخميس» لسحر وعبدالصمد + «لين 11م» لأشرف ومجدي وسارة → نشيلها
  if (!doneIds.has("fx2196mon")) {
    const BAD = new Set(["knkwf0iw", "bmq7w3l8", "pn75xfo6", "jmmw9wsl", "kfybetst"]);
    const pref = A.db.doc("board/bawadi_plan");
    const isBad = i => i.date === "2026-11-23" && (BAD.has(i.id) || (i.kind === "set_schedule" && i.sch?.tmp?.until === "2026-11-26") || (i.kind === "starts_at" && (i.until_time === "23:00" || i.until_min === 1380)));
    const gone = await A.db.runTransaction(async tx => {
      const c = (await tx.get(pref)).data() || {}; const bad = (c.items || []).filter(isBad);
      if (bad.length) tx.set(pref, { ...c, items: (c.items || []).filter(i => !isBad(i)), at: Date.now() });
      return bad.map(i => A.shortName(docOf(i.doctorId)?.name || i.doctorId));
    });
    await sleep(1200);
    const left = ((await pref.get()).data()?.items || []).filter(isBad);
    const keep = ((await pref.get()).data()?.items || []).filter(i => i.date === "2026-11-23").map(i => `${A.shortName(docOf(i.doctorId)?.name || "")} (${i.kind === "set_schedule" ? (i.sch?.tmp ? "مؤقت" : "ثابت") : i.kind === "remove_doctor" ? "يتشال" : i.kind})`);
    lines.push(left.length ? `❌ ما قدرت أشيل ${left.length} من تغييرات الإثنين الغلط — قل لي` : `✅ شلت تغييرات الإثنين الغلط (${gone.length}): ${[...new Set(gone)].join("، ") || "—"}\nالباقي للإثنين: ${[...new Set(keep)].join("، ")}`);
    if (!left.length) mark.push("fx2196mon");
  }
  if (mark.length) await ref.set({ ids: [...doneIds, ...mark], at: Date.now() }, { merge: true });
  if (lines.length) await A.dmAdmin(`🔧 تصحيحات بعد التحديث:\n\n${lines.join("\n\n")}`);
  // 12) (2.19.0) مراجعة لمرة وحدة: الجدول الثابت مقابل اللي انقال في القروبين (المحفوظ عندي) — بدون ما نغيّر شي
  if (!doneIds.has("au2119") && aiReady()) {
    await sleep(20000);
    const { system } = await buildCtx();
    const q = "[النظام — مراجعة لمرة وحدة، مو كلام أنس] قارن «جدول أطباء البوادي» (عمود الدوام الثابت) بكل اللي انقال في «آخر رسايل القروب» و«قروب الشكاوي» و«حالات اليوم» و«الخطط». اكتب في reply قائمة الأطباء اللي دوامهم الثابت بالجدول يختلف عن اللي انقال (كل طبيب سطر: د. الاسم — بالجدول: … — انقال: … (مين ومتى)). لا تحط الأطباء اللي الكلام عنهم ليوم واحد بس واضح. لو ما فيه اختلاف قل كذا. actions فاضية.";
    const out = await callAI(system, [{ role: "user", parts: [{ text: q }] }], { temp: 0 }).catch(() => null);
    if (out?.reply) {
      await A.dmAdmin(`🔎 مراجعة الجدول مقابل رسايل القروبين (اللي محفوظ عندي: آخر يومين تقريباً من قروب الاستقبال و3 أيام من قروب الشكاوي):\n\n${String(out.reply).slice(0, 1800)}\n\nلو تبغى أعدّل أحد قل لي اسمه ودوامه (ولمدة كم).`);
      await ref.set({ ids: [...doneIds, ...mark, "au2119"], at: Date.now() }, { merge: true });
    }
  }
}

/* ---------- (2.16.1) اختبار الفهم: البوت يجرّب نفسه على رسايل صعبة بعد كل تحديث — بدون ما يحفظ شي ---------- */
// كل حالة: نص (و«يرد على» لو فيه) + المتوقّع. النتيجة تنحفظ في board/bawadi_selftest (بدون بيانات مراجعين) وسطر واحد لأنس.
function selfCases() {
  const t = A.nowR(), D = n => A.isoPlus(t.iso, n), wd = w => D(((w - t.wd + 7) % 7) || 7), WDA = ["الاحد", "الاثنين", "الثلاثاء", "الاربعاء", "الخميس", "الجمعه", "السبت"];
  const awayNow = nm => { const d = A.docs().find(x => A.norm(x.name).includes(A.norm(nm))); return !!d && (A.getBoard()?.vacations || []).some(v => v.doctorId === d.id && v.start <= t.iso && (!v.end || v.end >= t.iso)); };
  const R6Q = `✅ قريت رسالة #R6Q  Majed:\n«سابا 1\nمن غدا الثلاثاء ستكون عيادة الطب العام كالاتي :\nد.مجدي نصيف ٩-٥\nد.سارة الشوربجي ١٢م-٨م\nد.اكرامي الشرقاوي من ٥-١\nد.اشرف السنجيدي من ١ص-٩ص»\n\nاللي سويته:\n📅 د. مجدي نصيف — بكرة: دوامه من 9ص إلى 5م\n📅 د. سارة الجارحي — بكرة: دوامه من 12م إلى 8م\n📅 د. أكرامي الشرقاوي — بكرة: دوامه من 5م إلى 1ص\n📅 د. أشرف السنجيدي — بكرة: دوامه من 1ص إلى 9ص`;
  return [
    { q: "اكرا وقف", all: [{ doc: "كرامي", type: "status", kind: ["stop"], date: D(0) }] },
    { q: "اكرامي وقف استقبال", all: [{ doc: "كرامي", type: "status", kind: ["stop"] }] },
    { q: "وقف استقبال نشوى الساعه ٨ بالليل", all: [{ doc: "نشوى", type: "status", kind: ["stop"], at: "20:00" }] },
    { q: "رشا مواعيد بس", all: [{ doc: "الوزيري", type: "status", kind: ["appointments_only"] }], orAsk: ["الوزيري", "الفيشاوي"] },   // (3.5.2) فيه رشا ثانية (الجلدية) → «مين تقصد» صح
    { q: "الوزري زحمه مره", all: [{ doc: "الوزيري", type: "status", kind: ["busy"] }] },
    { q: "منال مو جايه اليوم", all: [{ doc: "منال", type: "status", kind: ["absent_today"], date: D(0) }] },
    { q: "دكتوره رشا مش جايه النهارده", all: [{ doc: "الوزيري", type: "status", kind: ["absent_today"], date: D(0) }] },
    { q: "نشوى بتتاخر ساعه", all: [{ doc: "نشوى", type: "status", kind: ["late"] }] },
    { q: "مجدي بكره اجازه", any: [{ doc: "مجدي", type: "status", kind: ["absent_today"], date: D(1) }, { doc: "مجدي", type: "vacation", start: D(1), end: D(1) }] },
    { q: "الشرقاوي من ٢٣ الى ٢٥ يرجع ٢٦", all: [{ doc: "كرامي", type: "vacation", start: "2026-11-23", end: "2026-11-25" }], until: "2026-11-23" },
    { q: "اجازة مجد العدواني من 23 ل 28", all: [{ doc: "مجد العدواني", type: "vacation", start: "2026-11-23", end: "2026-11-28" }], until: "2026-11-23" },
    { q: "عليا وكريم شديد اجازه 23 الى 27", all: [{ doc: "علياء", type: "vacation", start: "2026-11-23", end: "2026-11-27" }, { doc: "كريم شديد", type: "vacation", start: "2026-11-23", end: "2026-11-27" }], until: "2026-11-23" },
    { q: "دوام مجدي بكرة من 9 الصبح لين 5 العصر", all: [{ doc: "مجدي", type: "status", kind: ["starts_at"], date: D(1), from: "09:00", until: "17:00" }], noop: "مجدي" },
    { q: "سارة الشوربجي دوامها ثابت ١٢م-٨م", all: [{ doc: "سارة الجارحي", type: "schedule", from: "12:00", until: "20:00" }] },
    { q: "الدوامات هذي بتكون ثابته للايام القادمه", quoted: R6Q, all: [
      { doc: "مجدي", type: "schedule", from: "09:00", until: "17:00" }, { doc: "سارة الجارحي", type: "schedule", from: "12:00", until: "20:00" },
      { doc: "كرامي", type: "schedule", from: "17:00", until: "01:00" }, { doc: "السنجيدي", type: "schedule", from: "01:00", until: "09:00" }] },
    { q: "خلها ثابته", quoted: R6Q, all: [{ doc: "مجدي", type: "schedule", from: "09:00", until: "17:00" }, { doc: "كرامي", type: "schedule", from: "17:00", until: "01:00" }] },
    { q: "مجدي اجازه بكره واكرامي يغطي عنه من ٩ الصبح لين ٥ العصر", all: [{ doc: "كرامي", type: "status", kind: ["starts_at"], date: D(1), from: "09:00", until: "17:00" }], any: [{ doc: "مجدي", type: "status", kind: ["absent_today"], date: D(1) }, { doc: "مجدي", type: "vacation", start: D(1) }] },
    { q: "اشرف السنجيدي الخميس الجاي من ٥ العصر لين ١ بالليل", all: [{ doc: "السنجيدي", type: "status", kind: ["starts_at"], date: wd(4), from: "17:00", until: "01:00" }] },
    { q: "ولاء طلعت", any: [{ doc: "ولاء", type: "status", kind: ["absent_today", "leaves_at"] }] },
    { q: "الغي حالة نشوى ورجعها لجدولها", all: [{ doc: "نشوى", type: "status", kind: ["clear"] }], noop: "نشوى" },   // (3.5.2) ما عندها حالة اليوم = ما فيه شي ينلغي → صح
    { q: "عبدالحليم موجود", all: [{ doc: "عبدالحليم", type: "status", kind: ["present"] }] },
    { q: "نيرمين بكرا تبدا ١٠ الصبح لين ٢ الظهر", all: [{ doc: "نيرمين", type: "status", kind: ["starts_at"], date: D(1), from: "10:00", until: "14:00" }] },
    { q: "اسامه يوسف السبت مايجي", all: [{ doc: "أسامة", type: "status", kind: ["absent_today"], date: t.wd === 6 ? [D(0), D(7)] : wd(6) }] },   // (3.5.2) لو اليوم سبت: اليوم أو السبت الجاي
    { q: "منال دوامها صار من ٨ الصبح لين ٤ العصر كل يوم", all: [{ doc: "منال", type: "schedule", from: "08:00", until: "16:00" }], noop: "منال" },   // (3.5.2) دوامها المسجّل نفسه → «ما يحتاج تغيير» صح
    { q: "[رسالة محوّلة من قروب الاستقبال]\nد.مجدي نصيف بكره ٩ص-٥م", all: [{ doc: "مجدي", type: "status", kind: ["starts_at"], date: D(1), from: "09:00", until: "17:00" }], noop: "مجدي" },
    // (2.19.0) فترتين + مؤقت + «بداية من»
    { q: "د سحر دوامها ثابت من 9 am الى 1 pm و من 5 pm الى 9 pm", all: [{ doc: "سحر", type: "schedule", shifts: [["09:00", "13:00"], ["17:00", "21:00"]] }] },
    { q: "د سحر شفتين من ١٠ ص الى ١ م ومن ٥ م الى ٩:٣٠ ثابت", all: [{ doc: "سحر", type: "schedule", shifts: [["10:00", "13:00"], ["17:00", "21:30"]] }] },
    // (2.19.5) رد على سؤال رجوع: تغيير زميل ثابت — مو «لين يرجع» الطبيب الراجع
    { q: "1\nسحر شفتين من ١١ ص - ٢م والشفت الثاني من ٥:٣٠ م - ١٠:٣٠ م ثابت", quoted: `🔙 د. عبدالصمد العشيري يرجع بكرة ${WDA[(t.wd + 1) % 7]} من الإجازة  #B9\n1️⃣ شفته الطبيعي: 2م – 10م\n2️⃣ شفت ثاني — اكتبه لي\n\nومعه في الأطفال:\n• سحر محمد: 2م – 10م\nيكونون نفس شفتهم؟ رد «نفس» أو اكتب التغييرات.`, all: [{ doc: "سحر", type: "schedule", shifts: [["11:00", "14:00"], ["17:30", "22:30"]], noBack: true }] },
    { q: "منال من ٨ الصبح لين ٤ العصر لمدة اسبوع", all: [{ doc: "منال", type: "schedule", from: "08:00", until: "16:00", endIn: D(6) }] },
    { q: "د ساره من 5 pm الى 1 am لين يرجع اكرامي", all: [{ doc: "سارة الجارحي", type: "schedule", from: "17:00", until: "01:00", ...(awayNow("كرامي") ? { back: "كرامي" } : {}) }] },   // (3.5.2) الربط برجوع أكرامي بس لو هو في إجازة الحين (الكود يشيله لو مو غايب)
    { q: `بداية من يوم ${WDA[(t.wd + 2) % 7 === 5 ? 6 : (t.wd + 2) % 7]}\nد ساره من 5 pm الى 1 am`, all: [{ doc: "سارة الجارحي", type: "schedule", from: "17:00", until: "01:00", startIn: wd((t.wd + 2) % 7 === 5 ? 6 : (t.wd + 2) % 7) }] },
    { q: "جهز لي رساله التغييرات ليوم الجمعه وتغييرات الاسبوع القادم", draft: true },
    { q: "جهز لي رساله بدوام الجمعه", draft: true },
    // (2.21.0) دوام مختلف لكل أيام (ثلاث دوامات)
    { q: "دوام د. وجدان باجبع ثابت:\nالسبت والأحد والأربعاء: من ٤ م إلى ١١ م\nالاثنين والثلاثاء: من ٩ ص إلى ٦ م\nالخميس: من ١ م إلى ١٠ م", all: [{ doc: "وجدان", type: "schedule", week: [[[0, 3, 6], "16:00", "23:00"], [[1, 2], "09:00", "18:00"], [[4], "13:00", "22:00"]] }] },
    { q: "دوام دكتورة وجدان دائم\nالسبت واحد واربعاء من ٤-١١ (٧ ساعات)\nوالاثنين والثلاثاء ٩-٦ ( ٩ ساعات)\nوالخميس من ١-١٠ ( ٩ ساعات )", all: [{ doc: "وجدان", type: "schedule", week: [[[0, 3, 6], "16:00", "23:00"], [[1, 2], "09:00", "18:00"], [[4], "13:00", "22:00"]] }] },
    { q: "الدكتورة وجدان الاسبوع هذا فقط سوف يتم تغير دوامها من ١ الى ٨ بمعنى من غداً الى نهاية الاسبوع من ١ م ل ٨ م\nوالاسبوع القادم يبدا التغير وبيكون ثابت\nالسبت واحد واربعاء من ٤-١١ (٧ ساعات)\nوالاثنين والثلاثاء ٩-٦ ( ٩ ساعات)\nوالخميس من ١-١٠ ( ٩ ساعات )", all: [{ doc: "وجدان", type: "schedule", week: [[[0, 3, 6], "16:00", "23:00"], [[1, 2], "09:00", "18:00"], [[4], "13:00", "22:00"]] }] },
    // (3.5.0) من محادثة أنس 12/2026: كان يسأل بدل ما يطبّق/يجاوب
    { q: "دكتور خالد علام غير متواجد الاسبوع القادم", any: [{ doc: "خالد علام", type: "vacation", end: D((((6 - t.wd + 7) % 7) || 7) + 6) }] },
    { q: "اعطيني دوام الدكتوره ندى الاسبوع هذا", answer: true },
    { q: "ايش حالة دكتوره ساره؟", answer: true },
    { q: "شكرا", none: true },
    { q: "كيف الحال", none: true },
  ].filter(c => !c.until || t.iso < c.until);
}
function hitSpec(a, sp) {
  const d = A.docs().find(x => A.norm(x.name).includes(A.norm(sp.doc)) || (x.aliases || []).some(y => A.norm(y).includes(A.norm(sp.doc))));
  if (!d || a.doctor_id !== d.id || a.type !== sp.type) return false;
  if (sp.kind && !sp.kind.includes(a.kind)) return false;
  if (sp.date && ![].concat(sp.date).includes(a.date || A.nowR().iso)) return false;
  if (sp.start && a.start_date !== sp.start) return false;
  if (sp.end && a.end_date !== sp.end) return false;
  if (sp.from && toMin(a.from) !== toMin(sp.from)) return false;
  if (sp.until && toMin(a.until) !== toMin(sp.until)) return false;
  if (sp.at && toMin(a.at) !== toMin(sp.at)) return false;
  if (sp.shifts && JSON.stringify((shiftsOf(a) || []).map(x => [x.s, x.e])) !== JSON.stringify(sp.shifts.map(([f, u]) => [toMin(f), toMin(u)]))) return false;
  if (sp.back) { const bd = A.docs().find(x => A.norm(x.name).includes(A.norm(sp.back))); if (!bd || a.until_return_of !== bd.id) return false; }
  if (sp.endIn && a.end_date !== sp.endIn) return false;
  if (sp.noBack && a.until_return_of) return false;
  if (sp.startIn && a.start_date !== sp.startIn) return false;
  if (sp.week) { if (a.mode !== "week") return false; const got = JSON.stringify((a.groups || []).map(g => [[...g.days].sort((x, y) => x - y), g.shifts.map(x => [x.s, x.e])]).sort()), want = JSON.stringify(sp.week.map(([d, f, u]) => [[...d].sort((x, y) => x - y), [[toMin(f), toMin(u)]]]).sort()); if (got !== want) return false; }
  return true;
}
export async function selfTest(version) {
  if (!A?.gemini) return;
  const ref = A.db.doc("board/bawadi_selftest"), prev = (await ref.get()).data() || {};
  if (prev.version === version) return;                                      // مرة وحدة لكل نسخة
  const { system } = await buildCtx(), res = [];
  for (const c of selfCases()) {
    const user = (c.quoted ? `[يرد على: «${c.quoted.slice(0, 2500)}»]\n` : "") + c.q;
    let out = await callAI(system, [{ role: "user", parts: [{ text: user }] }]).catch(() => null);
    let acts = out ? weekActs(prepActs(out, c.q, c.quoted || ""), c.q) : [];
    if (out && acts.some(a => check(a))) {                                    // نفس المحاولة الثانية اللي يسويها مع أنس
      const fix = await callAI(system, [{ role: "user", parts: [{ text: user }] }, { role: "model", parts: [{ text: JSON.stringify({ understood: out.understood, reply: out.reply, actions: out.actions }) }] },
        { role: "user", parts: [{ text: "[النظام] الأفعال هذي ناقصة:\n" + acts.map(a => [a, check(a)]).filter(([, w]) => w).map(([a, w]) => `- ${a.type}: ${w}`).join("\n") + "\nأعد قراءة الكلام والرسالة المقتبسة، اكتب understood من جديد، ورجّع actions كاملة." }] }], { models: [...A.models].reverse(), temp: 0 }).catch(() => null);
      if (fix) { const fa = weekActs(prepActs(fix, c.q, c.quoted || ""), c.q); if (fa.filter(a => check(a)).length < acts.filter(a => check(a)).length || !fa.some(a => check(a))) { out = fix; acts = fa; } }
    }
    const good = acts.filter(a => !check(a));
    const ok = !out ? false : c.answer ? !acts.length && String(out.reply || "").length > 15 && !/أفعال|افعال|actions|تقصد/.test(out.reply || "") : c.draft ? !acts.length && String(out.reply || "").length > 120 && /\d{1,2}[\/-]\d{1,2}|الجمعة|الجمعه/.test(out.reply || "") : c.none ? !acts.length : ((c.all || []).every(sp => good.some(a => hitSpec(a, sp))) && (!c.any || c.any.some(sp => good.some(a => hitSpec(a, sp)))))
      || (!acts.length && !!c.noop && A.norm(out.understood || "").includes(A.norm(c.noop)) && /نفس|اصلا|ما يحتاج|مسجل|ما فيه حال|مو مسجل|بدون تغيير/.test(A.norm(out.understood || "")))        // (3.5.2) فهم صح بس الجدول أصلاً كذا
      || (!acts.length && !!c.orAsk && c.orAsk.every(nm => A.norm((out.understood || "") + " " + (out.reply || "")).includes(A.norm(nm))));   // (3.5.2) الاسم ينطبق على طبيبين وسأل «مين تقصد»
    res.push({ q: c.q.slice(0, 160), ok, understood: String(out?.understood || "").slice(0, 300), got: good.map(describe).join(" | ").slice(0, 400), bad: acts.filter(a => check(a)).map(a => check(a)).join(" | ").slice(0, 300), model: out?.__model || "" });
    await sleep(6000);                                                        // بهدوء — حدود Gemini المجانية
  }
  const n = res.filter(r => r.ok).length, down = res.filter(r => !r.ok && !r.model && !r.understood).length;   // (2.21.2) ما وصل رد من قوقل ≠ ما فهم
  await ref.set({ version, at: Date.now(), pass: n, total: res.length, down, results: res });
  const miss = res.filter(r => !r.ok && (r.model || r.understood));
  // (3.5.0) النتيجة تنحفظ لـ Claude بس — ما نرسل لأنس رسالة الساعة ٣ الفجر
  A.log?.info?.({ version, pass: n, total: res.length, down, miss: miss.length }, "🧪 اختبار الفهم");
  // رسايل القروب اللي كان البوت يسأل عنها (من محادثة أنس 12/2026): لازم تنفهم بدون سؤال
  if (A.understandGroup) {
    const gres = [];
    for (const c of groupCases()) {
      const r = await A.understandGroup(c.g, "", c.by || "Majed").catch(() => null);
      const evs = r?.events || [], has = sp => evs.some(e => e.__doc && A.norm(e.__doc.name).includes(A.norm(sp.doc)) && (!sp.kind || sp.kind.includes(e.kind)) && (!sp.end || e.end_date === sp.end) && (!sp.start || e.start_date === sp.start));
      const ok = !!r && !r.unclear && (c.empty ? !evs.length : true) && (c.all || []).every(has);
      gres.push({ g: c.g.slice(0, 120), ok, unclear: !!r?.unclear, question: String(r?.question || "").slice(0, 160), got: evs.map(e => `${e.__doc ? A.shortName(e.__doc.name) : "؟" + (e.name || "")}:${e.kind}${e.start_date ? " " + e.start_date : ""}${e.end_date ? "→" + e.end_date : ""}`).join(" | ").slice(0, 300), assumed: (r?.assumed || []).join(" · ").slice(0, 200), quiet: String(r?.quiet || "").slice(0, 120), down: !r });
      await sleep(6000);
    }
    await ref.set({ gpass: gres.filter(x => x.ok).length, gtotal: gres.length, gresults: gres }, { merge: true });
    A.log?.info?.({ version, pass: gres.filter(x => x.ok).length, total: gres.length }, "🧪 اختبار فهم القروب");
  }
}
function groupCases() {
  const t = A.nowR(), sat = A.isoPlus(t.iso, ((6 - t.wd + 7) % 7) || 7), fri = A.isoPlus(sat, 6);
  return [
    { g: "المرضى اللي عندهم مواعيد تدخلوهم بمواعيدهم \nلحد يدخلهم انتظار", empty: true },
    { g: "فقط بيشوف الحالة هذي", empty: true },
    { g: "المريض ممكن يجي \nلحد يقول مو موجود او يجي الساعة ٥ \nالدكتور فيه للحالة هذي فقط", empty: true },
    { g: "يا جماعة الخير \nكم مرة نعيد دكتور كريم شديد تقويم  \nما يقبل تامين \nما يقبل تامين \nما يقبل تامين \nولا خصم حكومي في الخدمات \nزيه زي التغذية والنفسية", empty: true },
    { g: "د.سارة انتهى دوامها" },
    { g: "دكتور رامي انتهى دوامه" },
    { g: "دكتورة ساره موجوده من ١٠", by: "Adel Ahmad", all: [{ doc: "سارة", kind: ["starts_at", "present"] }] },
    { g: "طب أسرة فاضي \nدخلوا ولو حالتين" },
    { g: "طب أسرة فيه أمين" },
    { g: "لحد يدخل لإكرامي نص ساعة \nفيه سارة وأمين", all: [{ doc: "كرامي", kind: ["late"] }] },
    { g: "تذكير احمد معتوق الين ٦ اليوم وكل خميس", all: [{ doc: "معتوق" }] },
    { g: "سابا ١\nد. خالد علام غير متواجد الأسبوع القادم، ويكمل د. محمد يونس نفس الشفت.", by: "Anas", all: [{ doc: "خالد علام", kind: ["vacation"], end: fri }] },
    { g: "ولاء القلب اجازة الين الاحد القادم", all: [{ doc: "ولاء", kind: ["vacation"], start: t.iso }] },
    { g: "د.وائل العيون وقف عنده ١٠ انتظار", all: [{ doc: "وائل", kind: ["stop"] }] },
    { g: "دخلوا لوجدان وعلياء موجودين وفاضيين", all: [{ doc: "وجدان", kind: ["free"] }, { doc: "علياء", kind: ["free"] }] },
    { g: "حسام وقف", all: [{ doc: "حسام", kind: ["stop"] }] },
    { g: "د احمد معتوق وقف استقبال ينتهي دوامه ٦", by: "Anas", all: [{ doc: "معتوق", kind: ["stop"] }] },
  ];
}
// (2.21.2) اختبار محلي بعد كل تشغيل — بدون قوقل: قراءة الأوقات والجداول من الكلام. يرسل لأنس بس لو فيه خطأ
export async function localTest(version) {
  const t = A.nowR(), plus = k => A.isoPlus(t.iso, k), sat = plus(((6 - t.wd + 7) % 7) || 7);
  const W = "دوام د. وجدان ثابت:\nالسبت والأحد والأربعاء: من ٤ م إلى ١١ م\nالاثنين والثلاثاء: من ٩ ص إلى ٦ م\nالخميس: من ١ م إلى ١٠ م";
  const cases = [
    [W, p => p?.week && weekTxt(weekSch(p.week.groups)) === "السبت والأحد والأربعاء: 4م – 11م · الإثنين والثلاثاء: 9ص – 6م · الخميس: 1م – 10م"],
    ["د وجدان من بكرة لين نهاية الاسبوع من ١ م ل ٨ م\nومن الاسبوع الجاي ثابت\nالسبت والاحد والاربعاء ٤-١١\nالاثنين والثلاثاء ٩-٦\nالخميس ١-١٠", p => p?.tmp && p.tmp.shifts[0].s === 780 && p.tmp.shifts[0].e === 1200 && new Date(p.tmp.until + "T12:00:00Z").getUTCDay() === 4 && p.tmp.until >= p.tmp.from && new Date(p?.week?.start + "T12:00:00Z").getUTCDay() === 6 && p.week.start > p.tmp.until],   // (26/11) مستقل عن يوم التشغيل
    ["د سارة هالاسبوع بس السبت ٩-٥ والاحد ٥-١", p => p === null],
    ["د. أشرف السبت ٩-٥\nد. مجدي الأحد ٥-١ ثابت", p => p === null],
    ["د مجدي اجازه من ٢٤/١١ لين ٢٦/١١", p => p === null],
  ];
  const bad = cases.filter(([q, ok]) => { try { return !ok(planOf(q, t.iso, t.wd, 12)); } catch { return true; } });
  if (bad.length) { A.log?.warn?.({ version, bad: bad.map(([q]) => q.split("\n")[0].slice(0, 60)) }, "⚠️ اختبار القراءة المحلي — Claude لازم يشوفها"); A.db.doc("board/bawadi_selftest").set({ localBad: bad.map(([q]) => q.slice(0, 200)), localAt: Date.now(), localVersion: version }, { merge: true }).catch(() => {}); }   // (3.5.0) التنبيه لـ Claude مو لأنس
  A.log?.info?.({ version, local: `${cases.length - bad.length}/${cases.length}` }, "اختبار محلي");
}
// (3.0.1) للمقارنة: نفس فهم رسالة الخاص (السياق + الذكاء + القواعد بعده) — محاولة وحدة، بدون تاريخ محادثة، بدون تنفيذ ولا حفظ
export async function understand(text, quoted = "") {
  const user = (quoted ? `[يرد على: «${String(quoted).slice(0, 2500)}»]\n` : "") + text;
  const { system } = await buildCtx();
  const out = await callAI(system, [{ role: "user", parts: [{ text: user }] }]);
  if (!out) return null;
  const actions = weekActs(prepActs(out, text, quoted), text).map(a => ({ ...a, __sh: shiftsOf(a), __doc: a.doctor_id ? docOf(a.doctor_id) || null : null }));
  return { reply: String(out.reply || ""), understood: String(out.understood || ""), actions };
}
export const _t = { changesBlock, dayView, durOf, shiftsOf, fillShifts, prepActs, pickOpt, withDur, check, describe, askDurText, timesIn, fillBack };
