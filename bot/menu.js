// (3.0.0) قائمة أنس في الخاص — كل شي بالضغط (استطلاعات واتساب)، بدون كتابة وبدون قراءات Firebase (الجدول من النسخة المحلية)
// يكتب «قائمة» (أو مينيو / خيارات) → يختار من الاستطلاعات. الكلام العادي يظل شغال زي قبل.
import { sendPoll, onPoll } from "./polls.js";
import { returnDay } from "./rules.js";

let M = null;          // { log, docs, getBoard, getToday, nowR, isoPlus, shortName, hm, shiftsFor, applyStatus, restorePrev, adminJid, stats }
export const MENU_RE = /^\s*(القائم[ةه]|قائم[ةه]|مينيو|منيو|menu|خيارات|الخيارات)\s*$/i;
const DAYN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dname = iso => DAYN[new Date(iso + "T12:00:00Z").getUTCDay()];
const dm = iso => iso ? `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}` : "";
const cut = s => String(s).slice(0, 100);

const ROOT = ["⏸ حالة دكتور اليوم", "🟢 مين موجود الحين", "🏖 مين في إجازة", "📅 دوام دكتور", "↩️ تراجع عن آخر تعديل", "📊 القراءات والذكاء"];
const STATUSES = [["⛔ وقف استقبال", "stop"], ["▶️ رجع يستقبل", "resume"], ["🟢 فاضي (دخلوا له)", "free"], ["📅 مواعيد فقط", "appointments_only"], ["⏳ زحمة", "busy"], ["🟢 موجود", "present"], ["🚫 غير متواجد اليوم", "absent_today"]];

export function initMenu(api) {
  M = api;
  onPoll("m_root", async (opt, c, x) => {
    if (opt === ROOT[0]) return askDept(x.jid, "status");
    if (opt === ROOT[1]) return x.say(presentNow());
    if (opt === ROOT[2]) return x.say(onLeave());
    if (opt === ROOT[3]) return askDept(x.jid, "sched");
    if (opt === ROOT[4]) return sendPoll(x.jid, "أرجّع الجدول الثابت للنسخة اللي قبل آخر تعديل؟", ["✅ نعم، تراجع", "❌ لا"], "m_undo");
    if (opt === ROOT[5]) return x.say(M.stats());
  });
  onPoll("m_undo", async (opt, c, x) => { if (!/^✅/.test(opt)) return x.say("تمام، ما غيرت شي."); await M.restorePrev(); return x.say("✅ رجعت الجدول للنسخة اللي قبل آخر تعديل."); });
  onPoll("m_dept", async (opt, c, x) => {
    if (opt === "⬅️ أقسام ثانية") return askDept(x.jid, c.flow, (c.page || 0) + 1);
    const dep = (M.getBoard()?.departments || []).find(p => cut(p.name) === opt);
    if (!dep) return x.say("ما لقيت القسم.");
    const ds = (dep.doctors || []).slice(0, 12);
    if (!ds.length) return x.say("القسم فاضي.");
    return sendPoll(x.jid, `${dep.name} — أي دكتور؟`, ds.map(d => cut("د. " + M.shortName(d.name))), "m_doc", { flow: c.flow, ids: ds.map(d => d.id) });
  });
  onPoll("m_doc", async (opt, c, x) => {
    const d = (c.ids || []).map(id => M.docs().find(y => y.id === id)).find(d => d && cut("د. " + M.shortName(d.name)) === opt);
    if (!d) return x.say("ما لقيت الدكتور.");
    if (c.flow === "sched") return x.say(schedOf(d));
    return sendPoll(x.jid, `د. ${M.shortName(d.name)} — وش حالته اليوم؟`, STATUSES.map(s => s[0]), "m_status", { id: d.id });
  });
  onPoll("m_status", async (opt, c, x) => {
    const kind = (STATUSES.find(s => s[0] === opt) || [])[1], d = M.docs().find(y => y.id === c.id);
    if (!kind || !d) return x.say("ما عرفت الاختيار.");
    const r = await M.applyStatus(d, kind);
    return x.say(r.ok ? `✅ انحفظ وتأكدت منه: د. ${M.shortName(d.name)} — ${opt.replace(/^\S+\s/, "")}` : `❌ ما انحفظ: ${r.why || ""}`);
  });
}

export async function sendMenu(jid) {
  return sendPoll(jid, "وش تبي؟ 👇", ROOT, "m_root");
}
async function askDept(jid, flow, page = 0) {
  const deps = (M.getBoard()?.departments || []).filter(p => (p.doctors || []).length);
  const per = 11, slice = deps.slice(page * per, page * per + per), more = deps.length > (page + 1) * per;
  const opts = [...slice.map(p => cut(p.name)), ...(more ? ["⬅️ أقسام ثانية"] : [])];
  if (opts.length < 2) opts.push("⬅️ أقسام ثانية");
  return sendPoll(jid, "أي قسم؟", opts, "m_dept", { flow, page });
}

function onVac(d, iso) {
  return (M.getBoard()?.vacations || []).find(v => (v.doctorId === d.id || (d.code && String(v.code) === String(d.code))) && v.start <= iso && (!v.end || v.end >= iso));
}
function onLeave() {
  const t = M.nowR(), L = (M.getBoard()?.vacations || []).filter(v => !v.end || v.end >= t.iso).sort((a, b) => a.start.localeCompare(b.start));
  if (!L.length) return "ما فيه أحد في إجازة 👍";
  const now = [], soon = [];
  for (const v of L) {
    const d = M.docs().find(x => x.id === v.doctorId), r = returnDay(d, v.end, M.isoPlus);
    const line = `• ${M.shortName(v.name || d?.name || "")} — ${v.end ? `لين ${dname(v.end)} ${dm(v.end)}، يرجع ${dname(r)} ${dm(r)}` : "مفتوحة (حتى إشعار آخر)"}`;
    (v.start <= t.iso ? now : soon).push(v.start <= t.iso ? line : line.replace("— ", `— من ${dm(v.start)} `));
  }
  return [`🏖 في إجازة الحين (${now.length}):`, ...now, ...(soon.length ? ["", "🗓 إجازات جاية:", ...soon] : [])].join("\n");
}
function presentNow() {
  const t = M.nowR(), st = M.getToday()?.date === t.iso ? (M.getToday()?.st || {}) : {}, rows = [];
  for (const d of M.docs()) {
    if (onVac(d, t.iso)) continue;
    const s = st[d.id], sh = (d.workdays || []).includes(t.wd) ? M.shiftsFor(d, t.wd) : [];
    const cur = sh.find(x => x.e > x.s ? t.m >= x.s && t.m < x.e : t.m >= x.s || t.m < x.e);
    if (s?.kind === "absent" || s?.kind === "stop") continue;
    if (cur || ["present", "free", "starts", "busy", "appt", "late"].includes(s?.kind)) {
      const end = s?.until ?? cur?.e;
      rows.push(`• ${M.shortName(d.name)} (${d.dep})${end != null ? " لين " + M.hm(end % 1440) : ""}${s?.kind === "appt" ? " — مواعيد فقط" : s?.kind === "busy" ? " — زحمة" : ""}`);
    }
  }
  return rows.length ? [`🟢 موجودين الحين (${rows.length}):`, ...rows].join("\n") : "ما فيه أحد موجود الحين حسب الجدول.";
}
function schedOf(d) {
  const t = M.nowR(), v = onVac(d, t.iso) || (M.getBoard()?.vacations || []).find(x => x.doctorId === d.id && x.start > t.iso);
  const days = (d.workdays || []).map(i => DAYN[i]).join("، ");
  const lines = [`📅 د. ${M.shortName(d.name)} — ${d.dep}${d.room ? " · غرفة " + d.room : ""}`, `الأيام: ${days || "—"}`];
  const groups = new Map();
  for (const wd of d.workdays || []) { const k = M.shiftsFor(d, wd).map(s => `${M.hm(s.s)}–${M.hm(s.e)}`).join(" و "); groups.set(k, [...(groups.get(k) || []), DAYN[wd]]); }
  for (const [k, ds] of groups) lines.push(`${groups.size > 1 ? ds.join("/") + ": " : "الدوام: "}${k || "—"}`);
  if (d.tmp) { const b = d.tmp.back && M.docs().find(x => x.id === d.tmp.back); lines.push(`⏳ مؤقت${d.tmp.until ? " لين " + dm(d.tmp.until) : ""}${b ? " (مكان د. " + M.shortName(b.name) + " لين يرجع)" : ""}`); }
  if (v) { const r = returnDay(d, v.end, M.isoPlus); lines.push(`🏖 إجازة من ${dm(v.start)} ${v.end ? "لين " + dm(v.end) + "، يرجع " + dname(r) + " " + dm(r) : "مفتوحة"}`); }
  return lines.join("\n");
}
