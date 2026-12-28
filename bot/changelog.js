// (3.4.0) سجل كل تغيير يصير على أطباء البوادي — أسبوعين (الحالي واللي قبله، الأسبوع يبدأ الأحد) وبعدها ينحذف لحاله.
// يجي من نفس النسخ اللي البوت يسمع لها أصلاً (الجدول، حالات اليوم، الخطط) → ما يصرف ولا قراءة زيادة.
// يسجّل اللي يسويه البوت واللي يعدّله الموظفين بأيديهم في صفحة الأطباء. ينحفظ على قرص Railway (مو Firebase).
import fs from "fs";
import path from "path";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = path.join(STORE, "changelog.json");
const WD = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const ST_AR = { stop: "وقف استقبال", free: "فاضي (دخلوا له)", appt: "مواعيد فقط", busy: "زحمة/انتظار", absent: "غير متواجد", late: "متأخر", leaves: "يطلع بدري", starts: "دوام مختلف اليوم", present: "موجود" };
const PLAN_AR = { starts_at: "دوام مختلف", absent_today: "غير متواجد", late: "متأخر", leaves_at: "يطلع بدري", appointments_only: "مواعيد فقط", stop: "وقف استقبال", present: "موجود", set_schedule: "دوام جديد", remove_doctor: "يتشال من الجدول" };

let L = [], C = { log: console, docs: () => [], shortName: s => s }, saveT = null;
const rNow = (t = Date.now()) => { const d = new Date(t + 3 * 3600e3); return { iso: d.toISOString().slice(0, 10), wd: d.getUTCDay(), m: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
const isoAdd = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** بداية الأسبوع اللي قبل (الأحد) — اللي قبله ينحذف */
export const keepFrom = (t = Date.now()) => { const r = rNow(t); return isoAdd(r.iso, -r.wd - 7); };
const hh = m => m == null ? "" : `${Math.floor(((m % 1440) + 1440) % 1440 / 60) % 12 || 12}${(m % 60) ? ":" + String(m % 60).padStart(2, "0") : ""}${((m % 1440) + 1440) % 1440 < 720 ? "ص" : "م"}`;
const shTxt = sh => (sh || []).map(x => `${hh(x.s)}–${hh(x.e)}`).join(" و ") || "—";
const daysTxt = ds => (ds || []).slice().sort().map(i => WD[i]).join("،") || "—";
const dmy = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";

export function initChangelog(o) {
  C = { ...C, ...o };
  try { fs.mkdirSync(STORE, { recursive: true }); L = JSON.parse(fs.readFileSync(FILE, "utf8")); if (!Array.isArray(L)) L = []; } catch { L = []; }
  prune();
}
function prune() { const k = keepFrom(); const n = L.length; L = L.filter(e => (e.day || "") >= k); if (L.length !== n) save(); }
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(FILE + ".tmp", JSON.stringify(L)); fs.renameSync(FILE + ".tmp", FILE); } catch (e) { C.log.warn?.({ err: String(e?.message || e) }, "سجل التغييرات: حفظ"); } }, 1500); }
function add(e) {
  const r = rNow(e.at || Date.now());
  const x = { at: e.at || Date.now(), day: e.day || r.iso, id: e.id || "", name: e.name || "", what: e.what, by: String(e.by || "").slice(0, 40) };
  // نفس الشي خلال دقيقتين (البوت يكتب مرتين) → واحد
  if (L.some(y => y.id === x.id && y.what === x.what && y.day === x.day && (e.once || Math.abs(y.at - x.at) < 120e3))) return;   // once: بعد إعادة تشغيل البوت ما نكرر حالة مسجلة
  L.push(x); if (L.length > 5000) L.splice(0, L.length - 5000); save();
}
const docName = (b, id) => { for (const p of b?.departments || []) for (const d of p.doctors || []) if (d.id === id) return C.shortName(d.name); return ""; };
const flat = b => { const m = new Map(); for (const p of b?.departments || []) for (const d of p.doctors || []) m.set(d.id, { ...d, dep: p.name }); return m; };
const schSig = d => JSON.stringify([d.workdays || [], d.shifts || [], d.alts || d.alt || null, d.tmp || null]);
const by0 = b => b?.updatedBy || b?.by || "";

/** الجدول تغيّر (أي أحد: البوت أو صفحة الأطباء) */
export function onBoard(prev, cur) {
  if (!prev || !cur) return;
  try {
    const P = flat(prev), N = flat(cur), who = by0(cur) || "صفحة الأطباء";
    for (const [id, d] of N) {
      const o = P.get(id);
      if (!o) { add({ id, name: C.shortName(d.name), what: `انضاف للجدول (${d.dep}) — ${daysTxt(d.workdays)} ${shTxt(d.shifts)}`, by: who }); continue; }
      if (schSig(o) !== schSig(d)) {
        const tmp = d.tmp?.until ? ` (مؤقت لين ${dmy(d.tmp.until)})` : d.tmp ? " (مؤقت)" : "";
        add({ id, name: C.shortName(d.name), what: `تغيّر الدوام${tmp}: ${daysTxt(d.workdays)} ${shTxt(d.shifts)}${(d.alts || []).length ? " · " + d.alts.map(g => `${daysTxt(g.days)} ${shTxt(g.shifts)}`).join(" · ") : ""} (كان ${daysTxt(o.workdays)} ${shTxt(o.shifts)})`, by: who });
      }
      for (const k of ["room", "ext", "fee"]) if (String(o[k] || "") !== String(d[k] || "")) add({ id, name: C.shortName(d.name), what: `${{ room: "الغرفة", ext: "التحويلة", fee: "الكشفية" }[k]}: ${d[k] || "—"} (كانت ${o[k] || "—"})`, by: who });
      if (JSON.stringify(o.away || {}) !== JSON.stringify(d.away || {})) add({ id, name: C.shortName(d.name), what: `أيام الفروع الثانية: ${Object.entries(d.away || {}).map(([w, b]) => `${WD[+w]} ${b}`).join("، ") || "ما فيه"}`, by: who });
      if (!!o.noIns !== !!d.noIns || !!o.noGov !== !!d.noGov) add({ id, name: C.shortName(d.name), what: `التأمين/الخصم: ${d.noIns ? "ما يقبل التأمين" : "يقبل التأمين"} · ${d.noGov ? "ما يقبل الخصم الحكومي" : "يقبل الخصم الحكومي"}`, by: who });
    }
    for (const [id, o] of P) if (!N.has(id)) add({ id, name: C.shortName(o.name), what: "انشال من الجدول", by: who });
    const vk = v => v.id || `${v.doctorId}|${v.start}`;
    const PV = new Map((prev.vacations || []).map(v => [vk(v), v])), NV = new Map((cur.vacations || []).map(v => [vk(v), v]));
    const vt = v => `${v.type ? v.type + " " : "إجازة "}من ${dmy(v.start)} ${v.end ? "إلى " + dmy(v.end) : "(حتى إشعار آخر)"}`;
    for (const [k, v] of NV) {
      const o = PV.get(k), nm = C.shortName(v.name || docName(cur, v.doctorId));
      if (!o) add({ id: v.doctorId, name: nm, what: `إجازة جديدة: ${vt(v)}`, by: v.by || who });
      else if (o.start !== v.start || o.end !== v.end || o.type !== v.type) add({ id: v.doctorId, name: nm, what: `تعدّلت الإجازة: ${vt(v)} (كانت ${vt(o)})`, by: v.by || who });
    }
    for (const [k, o] of PV) if (!NV.has(k)) add({ id: o.doctorId, name: C.shortName(o.name || docName(prev, o.doctorId)), what: `انشالت الإجازة: ${vt(o)}`, by: who });
    const ak = x => `${x.doctorId}|${x.date}|${x.branch}`;
    const PA = new Set((prev.awayDays || []).map(ak));
    for (const x of cur.awayDays || []) if (!PA.has(ak(x))) add({ id: x.doctorId, name: docName(cur, x.doctorId), what: `يوم في فرع ${x.branch}: ${WD[new Date(x.date + "T12:00:00Z").getUTCDay()]} ${dmy(x.date)}`, by: x.by || who });
  } catch (e) { C.log.warn?.({ err: String(e?.message || e) }, "سجل التغييرات: الجدول"); }
}

/** حالات اليوم (موجود/غايب/وقف استقبال…) — نسجّل الجديد والمتغيّر بس (اللي يخلص وقته لحاله ما نسجّله) */
export function onToday(prev, cur) {
  if (!cur?.st) return;
  try {
    const same = prev && prev.date === cur.date, P = same ? prev.st || {} : {};
    const docs = new Map(C.docs().map(d => [d.id, d]));
    for (const [id, v] of Object.entries(cur.st)) {
      const o = P[id];
      if (o && o.kind === v.kind && o.from === v.from && o.until === v.until && o.apptFrom === v.apptFrom && o.delay === v.delay && !!o.off === !!v.off) continue;
      if (o && o.kind === v.kind && !o.off && v.off) continue;                     // «خلص دوامه» لحاله
      const t = `${ST_AR[v.kind] || v.kind}${v.from != null ? " من " + hh(v.from) : ""}${v.until != null ? " لين " + hh(v.until) : ""}${v.delay ? ` (${v.delay} دقيقة)` : ""}${v.apptFrom != null ? " ومواعيد فقط من " + hh(v.apptFrom) : ""}`;
      add({ at: v.at || Date.now(), day: cur.date, id, name: C.shortName(docs.get(id)?.name || id), what: t, by: v.by || "", once: !prev });
    }
    // (رجّعناه طبيعي بيد أحد — مو لأن وقته خلص)
    for (const [id, o] of Object.entries(P)) if (!cur.st[id] && !(o.exp && o.exp <= Date.now() + 60e3)) add({ day: cur.date, id, name: C.shortName(docs.get(id)?.name || id), what: `رجع طبيعي (انشالت «${ST_AR[o.kind] || o.kind}»)`, by: "" });
  } catch (e) { C.log.warn?.({ err: String(e?.message || e) }, "سجل التغييرات: اليوم"); }
}

/** الخطط لأيام جاية (انحفظت/انشالت قبل يومها) */
export function onPlan(prev, cur) {
  if (!prev || !cur) return;
  try {
    const today = rNow().iso, P = new Map((prev.items || []).map(i => [i.id, i])), N = new Map((cur.items || []).map(i => [i.id, i]));
    const docs = new Map(C.docs().map(d => [d.id, d]));
    for (const [k, i] of N) if (!P.has(k)) add({ id: i.doctorId, name: C.shortName(docs.get(i.doctorId)?.name || i.doc?.name || i.doctorId), what: `انحفظ ليوم ${WD[new Date(i.date + "T12:00:00Z").getUTCDay()]} ${dmy(i.date)}: ${planWhat(i)}`, by: i.by || "" });
    for (const [k, i] of P) if (!N.has(k) && i.date > today) add({ id: i.doctorId, name: C.shortName(docs.get(i.doctorId)?.name || i.doc?.name || i.doctorId), what: `انلغى المحفوظ ليوم ${dmy(i.date)}: ${planWhat(i)}`, by: "" });
  } catch (e) { C.log.warn?.({ err: String(e?.message || e) }, "سجل التغييرات: الخطط"); }
}
export function planWhat(i) {
  if (i.kind === "add_doctor") return `طبيب جديد ينزل في الجدول — ${i.doc?.dept || "—"} ${shTxt(i.doc?.shifts)}`;   // (3.8.4)
  if (i.kind === "set_schedule" && i.sch) return `${i.sch.tmp ? "دوام مؤقت" : "دوام ثابت"} ${i.sch.days?.length ? daysTxt(i.sch.days) + " " : ""}${shTxt(i.sch.shifts)}${i.sch.tmp?.until ? " لين " + dmy(i.sch.tmp.until) : i.sch.tmp?.back ? " (بديل، لين يرجع الطبيب الغايب)" : ""}`;
  const a = i.at_min ?? null, u = i.until_min ?? null;
  return `${PLAN_AR[i.kind] || i.kind}${a != null ? " من " + hh(a) : i.at_time ? " من " + i.at_time : ""}${u != null ? " لين " + hh(u) : i.until_time ? " لين " + i.until_time : ""}`;
}
/** سجل يدوي (تطبيق الساعة 12 وغيره) */
export function note(e) { add(e); }

/** للذكاء في الخاص: سجل الأطباء المذكورين (أو آخر 3 أيام لو ما ذكر أحد) */
export function block(ids = [], all = false) {
  prune();
  const want = new Set(ids), k = keepFrom(), from3 = isoAdd(rNow().iso, all ? -14 : -2);
  const rows = L.filter(e => want.size ? want.has(e.id) : e.day >= from3).filter(e => e.day >= k);
  const lim = rows.slice(-220);
  const head = `\n\n## سجل التغييرات اللي صارت فعلاً (البوت يحفظ أسبوعين: من ${k}${want.size ? "، للأطباء اللي ذكرهم" : all ? "، كل الأطباء" : "، هنا آخر 3 أيام — اسأل عن طبيب أو «الأسبوع» عشان يطلع أسبوعين"})\n`;
  if (!lim.length) return head + "— ما فيه تغييرات مسجلة" + (want.size ? " لهالطبيب" : "");
  return head + lim.map(e => { const t = new Date(e.at + 3 * 3600e3); return `${WD[new Date(e.day + "T12:00:00Z").getUTCDay()]} ${e.day} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")} | د. ${e.name} | ${e.what}${e.by ? " | " + e.by : ""}`; }).join("\n")
    + "\n(السجل بدأ يوم 17/12/2026 — قبله ما فيه سجل. لو ما فيه سطر ليوم معيّن يعني ما تغيّر شي عن الجدول ذاك اليوم)";
}
export const _cl = { all: () => L, reset: () => { L = []; } };
