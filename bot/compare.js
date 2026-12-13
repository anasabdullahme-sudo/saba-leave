// (3.0.1) «مقارنة»: نفس الحالات الحقيقية على Claude وعلى Gemini — وش فهم كل واحد، ومين صح
//  • أنس يرسل ملف الحزمة (saba-compare-*.zip فيه cases.json + الصور/الملفات) في الخاص
//  • كل حالة تنقرا بنفس طريقة البوت بالضبط (نفس الأوامر، نفس القواعد بعدها) وبتاريخ الرسالة الأصلي
//  • ما يطبّق ولا يحفظ أي شي، وما يقرا Firebase (الجدول من الذاكرة) — والتقرير يثبت عدد القراءات
//  • النتيجة: ملف Excel (الملخص + كل حالة: المتوقع، فهم Claude، فهم Gemini، ✅/🟡/❌)
//  الحزمة فيها بيانات مرضى → ما تنحفظ في الـrepo أبد، وتنمسح من الذاكرة بعد التشغيل.
import JSZip from "jszip";
import ExcelJS from "exceljs";
import { downloadMediaMessage } from "baileys";
import { runCtx } from "./clock.js";
import { providers } from "./ai.js";
import { readStats } from "./store.js";
import { understandGroup, boardDocs, findDoc } from "./group.js";
import { understand } from "./brain.js";
import { _h } from "./hrvac.js";
import { _readEcg } from "./ecg.js";
import { _readLicense } from "./licenses.js";

let C = null, running = null;
export function initCompare(ctx) { C = ctx; }                // { log, getSock }
export const COMPARE_RE = /^(مقارنه|مقارنة|قارن)(\s|$)/;
export const isPackDoc = m => { const d = docOf(m); return !!d && /\.zip$/i.test(d.fileName || "") && (/saba-compare/i.test(d.fileName || "") || COMPARE_RE.test(norm(d.caption || ""))); };
const docOf = m => { const g = m.message || {}; return g.documentMessage || g.documentWithCaptionMessage?.message?.documentMessage || null; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const GAP = { claude: +(process.env.COMPARE_GAP_CLAUDE_MS || 300), gemini: +(process.env.COMPARE_GAP_GEMINI_MS || 2500) };

/* ---------- تطبيع ---------- */
const latin = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
function norm(s) {
  return latin(s).toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s:\-\/]/gu, " ").replace(/\s+/g, " ").trim();
}
const STOP = new Set(["د", "دكتور", "دكتوره", "الدكتور", "الدكتوره", "dr"]);
const toks = s => norm(s).split(" ").filter(t => t.length > 1 && !STOP.has(t)).map(t => t.length > 4 && t.startsWith("ال") ? t.slice(2) : t);
const tm = v => {                                             // «9:00» / «09:00» / 540 → 540
  if (v == null || v === "") return null;
  if (typeof v === "number") return v;
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(latin(v).trim()); return m ? (+m[1] % 24) * 60 + (+m[2] || 0) : null;
};
const hm = m => m == null ? "—" : `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const arr = v => v == null ? null : Array.isArray(v) ? v : [v];
const ISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const dmy = s => ISO(s) ? `${+s.slice(8, 10)}/${+s.slice(5, 7)}` : (s || "—");
const short = n => String(n || "").split(/\s+[–-]\s+/)[0].trim();

/* ---------- الطبيب المتوقع ---------- */
function expDocIds(names) {
  const ids = new Set();
  for (const n of arr(names) || []) { const d = findDoc(n); if (d) ids.add(d.id); }
  return ids;
}
function docOk(exp, gotDoc, gotName) {
  if (exp == null) return true;
  const ids = expDocIds(exp);
  if (ids.size) return !!gotDoc && ids.has(gotDoc.id);
  // الطبيب مو في الجدول الحين (طلع/ما انضاف) → نقارن بالاسم المكتوب
  const want = (arr(exp) || []).map(toks), got = toks([gotName, gotDoc?.name].filter(Boolean).join(" "));
  return want.some(w => w.length && w.every(t => got.some(g => g === t || (t.length >= 4 && g.startsWith(t.slice(0, 4))))));
}
const valIn = (want, got) => (arr(want) || []).some(w => String(w) === String(got ?? ""));
const timeIn = (want, got) => (arr(want) || []).some(w => tm(w) === tm(got));
function inRange(r, v) { return ISO(v) && v >= r[0] && v <= r[1]; }

/* ---------- تقييم حدث (قروب) أو فعل (خاص) ---------- */
// ev: { doc, kind, date, start_date, end_date, end_range, t_from, t_to, days, waiting, delay }
function matchGroupEv(ev, e) {
  const why = [];
  if (!docOk(ev.doc, e.__doc, e.name)) return null;
  if (ev.kind && !valIn(ev.kind, e.kind)) return null;
  const date = e.date || e.start_date || "";
  if (ev.date !== undefined && !valIn(ev.date, date)) why.push(`اليوم ${dmy(date)} (المفروض ${arr(ev.date).map(dmy).join(" أو ")})`);
  if (ev.start_date !== undefined && !valIn(ev.start_date, e.start_date || "")) why.push(`البداية ${dmy(e.start_date)} (المفروض ${arr(ev.start_date).map(dmy).join(" أو ")})`);
  if (ev.end_date !== undefined && !valIn(ev.end_date, e.end_date || "")) why.push(`النهاية ${dmy(e.end_date) || "مفتوحة"} (المفروض ${arr(ev.end_date).map(x => x ? dmy(x) : "مفتوحة").join(" أو ")})`);
  if (ev.end_range && !inRange(ev.end_range, e.end_date)) why.push(`النهاية ${dmy(e.end_date)} (المفروض بين ${dmy(ev.end_range[0])} و ${dmy(ev.end_range[1])})`);
  const f = e.from_time || e.at_time, u = e.to_time || e.until_time;
  if (ev.t_from !== undefined && !timeIn(ev.t_from, f)) why.push(`البداية ${f || "—"} (المفروض ${arr(ev.t_from).join(" أو ")})`);
  if (ev.t_to !== undefined && !timeIn(ev.t_to, u)) why.push(`النهاية ${u || "—"} (المفروض ${arr(ev.t_to).join(" أو ")})`);
  if (ev.days && JSON.stringify([...(e.days || [])].sort()) !== JSON.stringify([...ev.days].sort())) why.push(`الأيام [${(e.days || []).join(",")}] (المفروض [${ev.days.join(",")}])`);
  if (ev.waiting != null && +e.waiting !== +ev.waiting) why.push(`الانتظار ${e.waiting ?? "—"} (المفروض ${ev.waiting})`);
  if (ev.delay != null && !(Math.abs((+e.delay_minutes || 0) - ev.delay) <= 15 || tm(e.at_time) != null)) why.push(`التأخير ${e.delay_minutes ?? "—"} (المفروض ${ev.delay})`);
  return why;
}
// a: فعل الخاص بعد القواعد (from/until/at، __sh الفترات)
function matchDmAct(ex, a) {
  const why = [];
  if (ex.type && !valIn(ex.type, a.type)) return null;
  if (!docOk(ex.doc, a.__doc, a.name)) return null;
  if (ex.kind && !valIn(ex.kind, a.kind)) return null;
  const date = a.date || a.start_date || "";
  if (ex.date !== undefined && !valIn(ex.date, date)) why.push(`اليوم ${dmy(date)} (المفروض ${arr(ex.date).map(dmy).join(" أو ")})`);
  if (ex.start_date !== undefined && !valIn(ex.start_date, a.start_date || "")) why.push(`البداية ${dmy(a.start_date)} (المفروض ${arr(ex.start_date).map(dmy).join(" أو ")})`);
  if (ex.end_date !== undefined && !valIn(ex.end_date, a.end_date || "")) why.push(`النهاية ${a.end_date ? dmy(a.end_date) : "مفتوحة"} (المفروض ${arr(ex.end_date).map(x => x ? dmy(x) : "مفتوحة").join(" أو ")})`);
  if (ex.return_date !== undefined && !valIn(ex.return_date, a.return_date || "")) why.push(`المباشرة ${dmy(a.return_date)} (المفروض ${arr(ex.return_date).map(dmy).join(" أو ")})`);
  if (ex.t_from !== undefined && !timeIn(ex.t_from, a.from ?? a.at ?? (a.__sh?.[0] && hm(a.__sh[0].s)))) why.push(`البداية ${a.from || a.at || "—"} (المفروض ${arr(ex.t_from).join(" أو ")})`);
  if (ex.t_to !== undefined && !timeIn(ex.t_to, a.until ?? (a.__sh?.length && hm(a.__sh[a.__sh.length - 1].e)))) why.push(`النهاية ${a.until || "—"} (المفروض ${arr(ex.t_to).join(" أو ")})`);
  if (ex.shifts) {
    const got = (a.__sh || []).map(x => `${hm(x.s)}-${hm(x.e)}`).join(" و "), want = ex.shifts.map(([s, e]) => `${hm(tm(s))}-${hm(tm(e))}`).join(" و ");
    if (got !== want) why.push(`الدوام ${got || "—"} (المفروض ${want})`);
  }
  if (ex.days && JSON.stringify([...(a.days || [])].sort()) !== JSON.stringify([...ex.days].sort())) why.push(`الأيام [${(a.days || []).join(",")}] (المفروض [${ex.days.join(",")}])`);
  if (ex.until_return_of && !(a.until_return_of && expDocIds(ex.until_return_of).has(a.until_return_of)) && !(ex.or_end && valIn(ex.or_end, a.end_date))) why.push(`لين يرجع: ${a.until_return_of || "—"}${a.end_date ? " / لين " + dmy(a.end_date) : ""}`);
  if (ex.branch && !norm(a.branch || "").includes(norm(ex.branch))) why.push(`الفرع «${a.branch || "—"}» (المفروض ${ex.branch})`);
  if (ex.room && String(a.room || "") !== String(ex.room)) why.push(`الغرفة «${a.room || "—"}» (المفروض ${ex.room})`);
  return why;
}
// أفضل مطابقة لقائمة متوقعة كاملة
function matchList(expList, gotList, fn) {
  const used = new Set(), notes = [];
  let ok = true;
  for (const ex of expList) {
    let best = null;
    gotList.forEach((g, i) => { if (used.has(i)) return; const w = fn(ex, g); if (w && (!best || w.length < best.w.length)) best = { i, w }; });
    if (!best) { ok = false; notes.push(`ما طلّع: ${expLabel(ex)}`); continue; }
    used.add(best.i);
    if (best.w.length) { ok = false; notes.push(...best.w); }
  }
  return { ok, notes, used };
}
const KIND_AR = { stop: "وقف", resume: "رجع يستقبل", free: "فاضي", appointments_only: "مواعيد بس", busy: "زحمة", absent_today: "غير متواجد", late: "متأخر", leaves_at: "يمشي", starts_at: "دوام اليوم", present: "موجود", vacation: "إجازة", returns: "يباشر", info_change: "تعديل بيانات", leaves_branch: "يروح من الفرع", new_doctor: "طبيب جديد", moved: "انتقل", schedule_change: "تغيير دوام ثابت" };
const expLabel = ex => [ex.type, ex.kind && arr(ex.kind).map(k => KIND_AR[k] || k).join("/"), ex.doc && "د. " + arr(ex.doc)[0]].filter(Boolean).join(" ");

/* ---------- وصف النتيجة (للتقرير) ---------- */
function descGroup(r) {
  if (!r) return "❗ ما رد";
  const L = r.events.map(e => [KIND_AR[e.kind] || e.kind, "د. " + (e.__doc ? short(e.__doc.name) : (e.name || "؟") + " (مو في الجدول)"),
    (e.date || e.start_date) && "يوم " + dmy(e.date || e.start_date), e.end_date && "لين " + dmy(e.end_date),
    (e.from_time || e.at_time) && "من " + (e.from_time || e.at_time), (e.to_time || e.until_time) && "لين " + (e.to_time || e.until_time),
    e.days?.length && "أيام [" + e.days.join(",") + "]", e.waiting && "انتظار " + e.waiting, e.delay_minutes && "تأخير " + e.delay_minutes + "د"].filter(Boolean).join(" "));
  return (L.join("\n") || "(ما طلّع شي)") + (r.unclear ? `\n🤔 سأل: ${r.question || ""}` : "");
}
function descDm(r) {
  if (!r) return "❗ ما رد";
  const L = r.actions.map(a => [a.type, a.kind, a.__doc ? "د. " + short(a.__doc.name) : a.name && "«" + a.name + "»",
    (a.date || a.start_date) && "من " + dmy(a.date || a.start_date), a.end_date && "لين " + dmy(a.end_date), a.__open && "مفتوحة", a.return_date && "يباشر " + dmy(a.return_date),
    a.__sh?.length ? a.__sh.map(x => `${hm(x.s)}-${hm(x.e)}`).join(" و ") : [a.from && "من " + a.from, a.until && "لين " + a.until, a.at && "الساعة " + a.at].filter(Boolean).join(" "),
    a.days?.length && "أيام [" + a.days.join(",") + "]", a.until_return_of && "لين يرجع " + a.until_return_of, a.branch && "فرع " + a.branch, a.room && "غرفة " + a.room, a.__bad && "⚠️ " + a.__bad].filter(Boolean).join(" "));
  return (L.join("\n") || "(بدون أفعال)") + (r.reply ? `\n💬 ${r.reply.slice(0, 220)}` : "");
}

/* ---------- تقييم كل نوع ---------- */
function scoreGroup(c, r) {
  const x = c.expect || {};
  if (!r) return { v: "❌", notes: ["ما رد"] };
  if (x.empty) return r.events.length ? { v: "❌", notes: ["المفروض ما يطلع شي (مو عن الأطباء)"] } : { v: "✅", notes: [] };
  const alts = x.any || [x.events || []];
  let best = null;
  for (const list of alts) { const m = matchList(list, r.events, matchGroupEv); if (!best || (m.ok && !best.ok) || m.notes.length < best.notes.length) best = m; }
  const forb = (x.forbid || []);
  const bad = r.events.filter(e => forb.includes(e.kind));
  if (bad.length) { best.ok = false; best.notes.push(`طلّع «${bad.map(e => KIND_AR[e.kind] || e.kind).join("، ")}» وهذا غلط هنا`); }
  if (!best.ok) return { v: r.unclear ? "🟡" : "❌", notes: best.notes.concat(r.unclear ? ["(سأل أنس قبل ما يطبّق)"] : []) };
  if (r.unclear && !x.askOk) return { v: "🟡", notes: ["فهمها صح بس سأل قبل ما يطبّق"] };
  return { v: "✅", notes: [] };
}
function scoreDm(c, r) {
  const x = c.expect || {};
  if (!r) return { v: "❌", notes: ["ما رد"] };
  const asked = !r.actions.length && /[؟?]/.test(r.reply);
  const alts = x.any || [x.actions || []];
  let best = null;
  for (const list of alts) { const m = matchList(list, r.actions, matchDmAct); if (!best || (m.ok && !best.ok) || m.notes.length < best.notes.length) best = m; }
  const bad = r.actions.filter(a => (x.forbid || []).includes(a.type) || (x.forbid || []).includes(a.kind));
  if (bad.length) { best.ok = false; best.notes.push(`سوّى «${bad.map(a => a.type + (a.kind ? "/" + a.kind : "")).join("، ")}» وهذا غلط هنا`); }
  const broken = r.actions.filter(a => a.__bad);
  if (best.ok && broken.length) { best.ok = false; best.notes.push(...broken.map(a => "⚠️ " + a.__bad)); }
  if (best.ok) return { v: "✅", notes: [] };
  if (asked) return { v: x.askOk ? "✅" : "🟡", notes: ["ما سوّى شي وسأل: " + r.reply.slice(0, 120)] };
  return { v: "❌", notes: best.notes };
}
function scoreHr(c, r) {
  const x = c.expect || {};
  if (!r) return { v: "❌", notes: ["ما رد"] };
  if (!r.is_leave) return { v: "❌", notes: ["ما عرف إنها إجازة"] };
  const notes = [];
  for (const ex of x.items || []) {
    const it = (r.items || []).find(i => !ex.name_has || norm(i.name).includes(norm(ex.name_has)));
    if (!it) { notes.push(`ما لقى ${ex.name_has}`); continue; }
    if (ex.code && String(it.code || "").replace(/\D/g, "") !== ex.code) notes.push(`الكود ${it.code || "—"} (المفروض ${ex.code})`);
    if (ex.start && it.start !== ex.start) notes.push(`من ${it.start || "—"} (المفروض ${ex.start})`);
    if (ex.end && it.end !== ex.end) notes.push(`إلى ${it.end || "—"} (المفروض ${ex.end})`);
    if (ex.type_ar && _h.TYPE(it.type) !== ex.type_ar) notes.push(`النوع «${_h.TYPE(it.type)}» (المفروض ${ex.type_ar})`);
    if (ex.doc !== undefined) {
      const want = ex.doc ? expDocIds(ex.doc) : new Set();
      const gotId = it.__doc?.id || "";
      if (want.size && !want.has(gotId)) notes.push(`طابقه مع ${it.__doc ? "د. " + short(it.__doc.name) : "ولا طبيب"} (المفروض د. ${arr(ex.doc)[0]})`);
      if (ex.doc === null && gotId) notes.push(`طابقه مع د. ${short(it.__doc.name)} وهو مو طبيب في الجدول`);
    }
  }
  return { v: notes.length ? "❌" : "✅", notes };
}
function scoreEcg(c, r) {
  const x = c.expect || {};
  if (!r) return { v: "❌", notes: ["ما رد"] };
  const notes = [], got = latin(r.file_no || "").replace(/\D/g, "");
  if (x.kind && r.kind !== x.kind) notes.push(`النوع «${r.kind}» (المفروض ${x.kind})`);
  if (got && x.file_no && got !== x.file_no) notes.push(`رقم الملف ${got} (الصح ${x.file_no}) — اخترع/غلط`);
  return { v: notes.length ? "❌" : "✅", notes, read: !!got && got === x.file_no };
}
function scoreLic(c, r) {
  const x = c.expect || {};
  if (!r) return { v: "❌", notes: ["ما رد"] };
  if (!r.is_license) return { v: "❌", notes: ["ما عرف إنه ترخيص"] };
  const notes = [], al = s => latin(s).toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (x.name_has && !toks(r.name_ar + " " + r.name_en).some(t => toks(x.name_has).includes(t))) notes.push(`الاسم «${r.name_ar || r.name_en}»`);
  if (x.license_any && !x.license_any.map(al).includes(al(r.license_number))) notes.push(`رقم الترخيص ${r.license_number || "—"} (المفروض ${x.license_any.join(" أو ")})`);
  if (x.expiry_hijri && latin(r.expiry_hijri || "").replace(/\//g, "-") !== x.expiry_hijri) notes.push(`الانتهاء الهجري ${r.expiry_hijri || "—"} (المفروض ${x.expiry_hijri})`);
  if (x.trap && (latin(r.expiry_gregorian || "") === x.trap || latin(r.expiry_hijri || "") === x.trap)) notes.push(`حط تاريخ انتهاء المنشأة ${x.trap} بدل تاريخ الممارس`);
  if (x.facility_has && !norm(r.facility).includes(norm(x.facility_has))) notes.push(`المنشأة «${r.facility || "—"}» (المفروض فيها ${x.facility_has})`);
  return { v: notes.length ? "❌" : "✅", notes };
}
function descHr(r) { return !r ? "❗ ما رد" : !r.is_leave ? "مو إجازة" : (r.items || []).map(i => `${i.name} · COD ${i.code || "—"} · ${i.start}→${i.end} · ${i.type} · ${i.__doc ? "د. " + short(i.__doc.name) : "مو طبيب بالجدول"}`).join("\n"); }
function descEcg(r) { return !r ? "❗ ما رد" : `${r.kind} · رقم: ${r.file_no || "—"} · تاريخ: ${r.date || "—"}`; }
function descLic(r) { return !r ? "❗ ما رد" : !r.is_license ? "مو ترخيص" : `${r.name_ar || ""} / ${r.name_en || ""}\nرقم: ${r.license_number || "—"} · ينتهي: ${r.expiry_hijri || "—"} هـ / ${r.expiry_gregorian || "—"} م\n${r.facility || ""}`; }

// جدول أسبوع / دوام مؤقت (weekFix) → حدث لكل مجموعة أيام، بأوقاتها، عشان ينقارن
function expand(evs) {
  const out = [];
  for (const e of evs || []) {
    if (e.__week) {
      const w = e.__week, gs = [{ days: (w.days || []).filter(x => !(w.alts || []).some(g => g.days.includes(x))), shifts: w.shifts }, ...(w.alts || [])].filter(g => g.days.length && g.shifts?.length);
      for (const g of gs) out.push({ ...e, days: g.days, from_time: hm(g.shifts[0].s), to_time: hm(g.shifts[g.shifts.length - 1].e) });
      if (!gs.length) out.push(e);
    } else if (e.__tmp?.shifts?.length) {
      const sh = e.__tmp.shifts;
      out.push({ ...e, start_date: e.__tmp.from || "", end_date: e.__tmp.until || "", from_time: hm(sh[0].s), to_time: hm(sh[sh.length - 1].e) });
    } else out.push(e);
  }
  return out;
}
/* ---------- تشغيل حالة ---------- */
async function runCase(c, media) {
  const buf = c.file ? media.get(c.file) : null;
  if (c.file && !buf) throw new Error("الملف ناقص في الحزمة: " + c.file);
  switch (c.type) {
    case "group": { const r = await understandGroup(c.text, c.quoted || "", c.by || "القروب", Date.parse(c.at)); if (r) r.events = expand(r.events); return r; }
    case "dm": return understand(c.text, c.quoted || "");
    case "hr": {
      const docs = boardDocs(), o = await _h.readCards(buf, docs);
      if (o?.items) for (const it of o.items) it.__doc = docs.find(d => d.id === it.doctor_id) || _h.matchDoc(it, docs) || null;
      return o;
    }
    case "ecg": return _readEcg(buf);
    case "license": return _readLicense(buf, c.mime || "application/pdf");
  }
  throw new Error("نوع غريب: " + c.type);
}
const SCORE = { group: scoreGroup, dm: scoreDm, hr: scoreHr, ecg: scoreEcg, license: scoreLic };
const DESC = { group: descGroup, dm: descDm, hr: descHr, ecg: descEcg, license: descLic };
const TYPE_AR = { group: "رسايل القروب", dm: "رسايل أنس (الخاص)", hr: "صور إجازات HR", ecg: "صور ECG", license: "التراخيص" };

export async function loadPack(buf) {
  const zip = await JSZip.loadAsync(buf);
  const f = zip.file("cases.json"); if (!f) throw new Error("الحزمة ما فيها cases.json");
  const pack = JSON.parse(await f.async("string"));
  const media = new Map();
  for (const c of pack.cases || []) if (c.file && !media.has(c.file)) { const z = zip.file(c.file); if (z) media.set(c.file, await z.async("nodebuffer")); }
  return { pack, media };
}

/** يشغّل الحزمة. opts: { only: "claude"|"gemini", types: [...], limit: n, progress(msg) } */
export async function runPack({ pack, media }, opts = {}) {
  const P = providers(), who = (opts.only ? [opts.only] : ["claude", "gemini"]).filter(p => P[p]);
  if (!who.length) throw new Error("ما فيه مفتاح لـ " + (opts.only || "Claude ولا Gemini"));
  let cases = (pack.cases || []).filter(c => !opts.types || opts.types.includes(c.type));
  if (opts.limit) { const per = {}; cases = cases.filter(c => (per[c.type] = (per[c.type] || 0) + 1) <= opts.limit); }
  const r0 = readStats(), t0 = Date.now(), rows = [];
  let n = 0, lastPct = 0;
  for (const c of cases) {
    const row = { c, res: {} };
    for (const p of who) {
      const ctx = { now: Date.parse(c.at || new Date().toISOString()), provider: p, usd: 0, model: "" };
      const s = Date.now(); let got = null, err = "";
      try { got = await runCtx.run(ctx, () => runCase(c, media)); } catch (e) { err = String(e?.message || e).slice(0, 200); }
      const sc = err ? { v: "❌", notes: ["خطأ: " + err] } : SCORE[c.type](c, got);
      row.res[p] = { got, err, ms: Date.now() - s, usd: ctx.usd, model: ctx.model, ...sc, desc: err ? "❗ " + err : DESC[c.type](got) };
      await sleep(GAP[p]);
    }
    rows.push(row);
    const pct = Math.floor(++n / cases.length * 4) * 25;
    if (opts.progress && pct > lastPct && pct < 100) { lastPct = pct; await opts.progress(`⏳ المقارنة ${pct}% (${n}/${cases.length})`); }
  }
  const r1 = readStats();
  return { rows, who, reads: (r1.owned - r0.owned) + (r1.passthrough - r0.passthrough), mins: (Date.now() - t0) / 60e3, P };
}

/* ---------- التقرير ---------- */
const FILL = { "✅": "FFC6EFCE", "🟡": "FFFFEB9C", "❌": "FFFFC7CE" };
export async function report({ rows, who, reads, mins, P }) {
  const wb = new ExcelJS.Workbook();
  const sum = wb.addWorksheet("الملخص", { views: [{ rightToLeft: true }] });
  const det = wb.addWorksheet("كل حالة", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  const name = p => p === "claude" ? `Claude (${P.model})` : `Gemini (${P.gModels[0]})`;
  const types = [...new Set(rows.map(r => r.c.type))];
  sum.columns = [{ width: 24 }, ...who.flatMap(() => [{ width: 16 }, { width: 10 }, { width: 10 }, { width: 12 }])];
  sum.addRow(["مقارنة الفهم — حالات حقيقية من القروبات والخاص وصور HR وECG والتراخيص"]).font = { bold: true, size: 14 };
  sum.addRow([`عدد الحالات: ${rows.length} · المدة: ${mins.toFixed(1)} دقيقة · قراءات Firebase أثناء المقارنة: ${reads} · ما انطبق شي على الجدول`]);
  sum.addRow([]);
  const h = sum.addRow(["النوع", ...who.flatMap(p => [name(p), "🟡 سأل", "❌ غلط", "متوسط الوقت"])]); h.font = { bold: true };
  const line = (label, rs) => sum.addRow([label, ...who.flatMap(p => {
    const ok = rs.filter(r => r.res[p].v === "✅").length, q = rs.filter(r => r.res[p].v === "🟡").length, bad = rs.filter(r => r.res[p].v === "❌").length;
    return [`${ok}/${rs.length} (${Math.round(ok / rs.length * 100)}%)`, q, bad, (rs.reduce((s, r) => s + r.res[p].ms, 0) / rs.length / 1000).toFixed(1) + " ث"];
  })]);
  for (const t of types) line(TYPE_AR[t] || t, rows.filter(r => r.c.type === t));
  line("الكل", rows).font = { bold: true };
  const ecg = rows.filter(r => r.c.type === "ecg");
  if (ecg.length) sum.addRow(["ECG: قرأ رقم الملف من الصورة صح", ...who.flatMap(p => [`${ecg.filter(r => r.res[p].read).length}/${ecg.length}`, "", "", ""])]);
  sum.addRow([]);
  if (who.includes("claude")) { const usd = rows.reduce((s, r) => s + (r.res.claude?.usd || 0), 0); sum.addRow([`تكلفة Claude لكل المقارنة: $${usd.toFixed(4)} (≈ ${(usd * 3.75).toFixed(3)} ريال)`]); }
  sum.addRow(["✅ = فهمها صح وبيطبّقها · 🟡 = ما غلط بس سألك قبل ما يطبّق · ❌ = فهمها غلط (أو ما رد)"]);
  sum.addRow(["الجواب الصح مكتوب من الرسالة نفسها ومن تصحيحاتك للبوت. صور ECG: الصح = الرقم اللي كتبه الموظف مع الصورة (لو الصورة ما فيها رقم، «ما قرا رقم» مو غلط — الغلط إنه يخترع رقم)."]);

  det.columns = [{ header: "#", width: 7 }, { header: "النوع", width: 13 }, { header: "التاريخ", width: 11 }, { header: "الرسالة / الملف", width: 50 }, { header: "الجواب الصح", width: 38 },
    ...who.flatMap(p => [{ header: name(p), width: 46 }, { header: "", width: 5 }, { header: "ليش", width: 34 }])];
  det.getRow(1).font = { bold: true };
  for (const { c, res } of rows) {
    const r = det.addRow([c.id, TYPE_AR[c.type] || c.type, (c.at || "").slice(0, 10), (c.quoted ? `↩️ «${c.quoted.slice(0, 120)}»\n` : "") + (c.text || c.file || ""), c.expect_ar || "",
      ...who.flatMap(p => [res[p].desc, res[p].v, (res[p].notes || []).join("\n") + (res[p].model && res[p].model !== P.model && p === "claude" ? "" : "")])]);
    r.alignment = { wrapText: true, vertical: "top" };
    who.forEach((p, i) => { const cell = r.getCell(6 + i * 3 + 1); cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FILL[res[p].v] || "FFFFFFFF" } }; cell.alignment = { horizontal: "center", vertical: "top" }; });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export function summaryText({ rows, who, reads, mins, P }) {
  const L = [`📊 نتيجة المقارنة (${rows.length} حالة، ${mins.toFixed(0)} دقيقة، قراءات Firebase: ${reads}):`];
  const types = [...new Set(rows.map(r => r.c.type))];
  for (const p of who) {
    const ok = rs => rs.filter(r => r.res[p].v === "✅").length;
    L.push(`\n*${p === "claude" ? "Claude" : "Gemini"}*: ${ok(rows)}/${rows.length} صح (${Math.round(ok(rows) / rows.length * 100)}%)`);
    for (const t of types) { const rs = rows.filter(r => r.c.type === t); L.push(`• ${TYPE_AR[t]}: ${ok(rs)}/${rs.length}`); }
  }
  if (who.includes("claude")) L.push(`\n💵 تكلفة Claude: $${rows.reduce((s, r) => s + (r.res.claude?.usd || 0), 0).toFixed(3)}`);
  L.push("التفاصيل كلها في الملف (كل حالة: المتوقع، وش فهم كل واحد، وليش غلط).");
  return L.join("\n");
}

/* ---------- واتساب: أنس يرسل الحزمة ---------- */
// «مقارنة» لحالها → شرح. الملف مع «مقارنة كلاود» / «مقارنة جيميناي» / «مقارنة 10» (أول 10 من كل نوع) / «مقارنة قروب خاص»
export function parseOpts(caption) {
  const t = norm(caption), o = {};
  if (/كلاود|claude/.test(t) && !/جيميناي|جيمناي|gemini/.test(t)) o.only = "claude";
  else if (/جيميناي|جيمناي|gemini/.test(t) && !/كلاود|claude/.test(t)) o.only = "gemini";
  const n = /(\d{1,3})/.exec(t); if (n) o.limit = +n[1];
  const ty = [[/قروب/, "group"], [/خاص/, "dm"], [/hr|موارد|اجازات/, "hr"], [/ecg|تخطيط/, "ecg"], [/ترخيص|تراخيص/, "license"]].filter(([re]) => re.test(t)).map(([, k]) => k);
  if (ty.length) o.types = ty;
  return o;
}
export async function compareText(jid) {
  const P = providers();
  await C.getSock().sendMessage(jid, { text: running ? `⏳ فيه مقارنة شغالة الحين (${running}).`
    : `📊 *المقارنة*: أرسل لي ملف الحزمة (saba-compare-….zip) هنا في الخاص، وأنا أشغّل كل حالة على Claude وعلى Gemini بنفس طريقة البوت بالضبط — بدون ما أطبّق شي على الجدول وبدون قراءات Firebase — وأرجع لك ملف Excel بالنتيجة.
مع الملف تقدر تكتب: «مقارنة كلاود» أو «مقارنة جيميناي» (واحد بس)، «مقارنة 10» (أول 10 من كل نوع)، «مقارنة قروب خاص» (أنواع معيّنة).
المفاتيح: Claude ${P.claude ? "✅" : "❌ (حط ANTHROPIC_API_KEY في Railway)"} · Gemini ${P.gemini ? "✅" : "❌"}` });
}
export async function onPackDoc(m) {
  const jid = m.key.remoteJid, sock = C.getSock(), say = t => sock.sendMessage(jid, { text: t }, { quoted: m }).catch(() => {});
  if (running) { await say(`⏳ فيه مقارنة شغالة الحين (${running}) — أرسلها بعد ما تخلص.`); return true; }
  const d = docOf(m), opts = parseOpts(d.caption || "");
  running = "تجهيز";
  try {
    const buf = await downloadMediaMessage(m, "buffer", {}, { logger: C.log, reuploadRequest: sock.updateMediaMessage });
    const pk = await loadPack(buf);
    const n = (pk.pack.cases || []).filter(c => !opts.types || opts.types.includes(c.type)).length;
    await say(`✅ وصلت الحزمة: ${pk.pack.cases.length} حالة${opts.types ? ` (بشغّل ${n} منها)` : ""}${opts.limit ? ` — أول ${opts.limit} من كل نوع` : ""}.\nبديت أشغّلها على ${opts.only === "claude" ? "Claude بس" : opts.only === "gemini" ? "Gemini بس" : "Claude و Gemini"} — بدون أي تطبيق على الجدول وبدون قراءات Firebase. بعطيك خبر كل 25%.`);
    running = "شغالة";
    const res = await runPack(pk, { ...opts, progress: say });
    pk.media.clear();
    const x = await report(res);
    await sock.sendMessage(jid, { document: x, fileName: `مقارنة-الفهم-${new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)}.xlsx`, mimetype: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", caption: summaryText(res) });
    C.log.info({ cases: res.rows.length, reads: res.reads, mins: +res.mins.toFixed(1) }, "مقارنة خلصت");
  } catch (e) {
    C.log.warn({ err: String(e?.message || e) }, "مقارنة");
    await say("❌ المقارنة وقفت: " + String(e?.message || e).slice(0, 200));
  } finally { running = null; }
  return true;
}
