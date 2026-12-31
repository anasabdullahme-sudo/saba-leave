// (2.20.0) «دفتر التحضير»: تغييرات الأطباء الجاية اللي تنقال في قروب الشكاوي — تنحفظ هنا وما تنطبق.
//  • لما نفس التغيير ينكتب في قروب الإنفورميشن وينطبق → يتعلّم «انطبق» لحاله (ويكمّل الناقص من هنا)
//  • «وش المتغيرات؟» في الخاص → القائمة، و«طبّق #N3» / «طبّقها» → مساعد الخاص يطبّقها
//  • يوم التغيير 8 الصبح: لو ما انطبق → سؤال لأنس «أطبّقه؟»
// التخزين على قرص Railway.
import fs from "node:fs";
import { can } from "./perms.js";
import { fitHours, hourRanges } from "./rules.js";
import { isWeekRow, hasTitle } from "./week.js";
import nodePath from "node:path";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = nodePath.join(STORE, "prep.json");
let S = { items: [], seq: 0 }, saveT = null, C = null;
try { S = { ...S, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; } catch { /* أول مرة */ }
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(S)); fs.renameSync(FILE + ".tmp", FILE); } catch { /* */ } }, 400);
}
const nrm = s => String(s || "").replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[ً-ْـ]/g, "").replace(/^(الدكتوره|الدكتور|دكتوره|دكتور|د|dr)(\.\s*|\s+)/i, "").trim().toLowerCase();
const WD = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dayTxt = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? `${WD[new Date(iso + "T12:00:00Z").getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";
const riyadh = () => { const d = new Date(Date.now() + 3 * 3600e3); return { iso: d.toISOString().slice(0, 10), m: d.getUTCHours() * 60 + d.getUTCMinutes() }; };

export function initPrep(ctx) {
  C = ctx;                                                     // { docs, dm, log }
  // (28/11) لحاق 2.22.2 حسب الأيام من وقت التشغيل (طلّع «الجمعة 4/12» من رسايل جمعة 27/11) → نشيل اللي انقرا مباشرة ويرجع ينقرا صح بعد دقيقتين
  if (!S.fix2811) { S.items = S.items.filter(i => !(i.status === "prep" && String(i.text || "").startsWith("دوام هاليوم بس (مؤقت)"))); S.fix2811 = true; save(); }
  if (!can("GROUP_COMPLAINTS", "prepare")) { const n = S.items.filter(i => i.status === "prep").length; S.items = S.items.filter(i => i.status !== "prep"); if (n) { save(); C.log?.info({ n }, "التحضير ملغى — مسحت المحضّر"); } }   // (16/12)
  setInterval(() => tick().catch(e => C.log?.warn({ err: String(e?.message || e) }, "التحضير")), 60e3);
  return { ext: { block, checkAct, describeAct, act } };
}
// الطبيب من الاسم (أول اسم + أي كلمة ثانية)
function docFor(name) {
  const n = nrm(name).split(/\s+/).filter(w => w.length > 1); if (!n.length) return null;
  const docs = C?.docs?.() || [];
  const sk = w => String(w || "").replace(/[ايو]/g, "");   // (28/11) «نرمين» = «نيرمين»: نقارن بدون حروف المد
  const sc = d => { const t = nrm(d.name).split(/[\s–-]+/).filter(Boolean); const al = (d.aliases || []).map(nrm); return (t[0] === n[0] || (n[0].length >= 4 && sk(t[0]) === sk(n[0])) || al.some(a => a.startsWith(n[0])) ? 2 : 0) + n.slice(1).filter(w => t.includes(w)).length; };
  const best = docs.map(d => [d, sc(d)]).filter(([, s]) => s >= 2).sort((a, b) => b[1] - a[1]);
  return best.length && (best.length === 1 || best[0][1] > best[1][1]) ? best[0][0] : null;
}
// من قروب الشكاوي: [{ doctor, date, text, by, quote }]
export function addPrep(list) {
  const out = [];
  for (const x of list) {
    const text = String(x.text || "").trim(); if (!text) continue;
    const d = docFor(x.doctor || text), date = /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") ? x.date : "";
    const dup = S.items.find(i => i.status === "prep" && i.did && d && i.did === d.id && i.date === date);
    if (dup) { dup.text = text.slice(0, 300); dup.at = Date.now(); dup.quote = String(x.quote || dup.quote || "").slice(0, 400); dup.reminded = false; out.push(dup); continue; }
    const it = { code: "N" + (++S.seq), at: Date.now(), did: d?.id || "", doctor: d ? d.name : String(x.doctor || "").slice(0, 60), date, text: text.slice(0, 300), by: String(x.by || "").slice(0, 60), quote: String(x.quote || "").slice(0, 400), status: "prep" };
    S.items.push(it); out.push(it);
  }
  S.items = S.items.filter(i => i.status === "prep" ? Date.now() - i.at < 45 * 864e5 : Date.now() - i.at < 7 * 864e5);
  save(); return out;
}
// قروب الإنفورميشن طبّق شي لهالأطباء → المحضّر لهم (اليوم أو قبل أو بدون تاريخ، أو تاريخه نفس اللي انطبق) يتعلّم «انطبق»
export function prepApplied(ids, date) {
  const t = riyadh().iso, ds = new Set([].concat(date || []).filter(Boolean)); let n = 0;   // (28/11) تواريخ كل اللي انطبق (بداية/نهاية إجازة، يوم الرجوع، يوم الخطة)
  for (const i of S.items) if (i.status === "prep" && i.did && ids.includes(i.did) && (!i.date || i.date <= t || ds.has(i.date))) { i.status = "applied"; i.appliedAt = Date.now(); i.how = "انكتب في قروب الإنفورميشن"; n++; }
  if (n) save(); return n;
}
const open = () => { const t = riyadh().iso; return S.items.filter(i => i.status === "prep" && (!i.date || i.date >= t)); };   // (28/11) اللي فات يومه ما يطلع في القائمة
const line = i => `#${i.code} ${i.doctor ? "د. " + String(i.doctor).split(" –")[0] : "—"}: ${i.text}${i.date ? ` (${dayTxt(i.date)} ${i.date})` : ""}${i.by ? ` — قاله ${i.by}` : ""}`;
// لقروب الإنفورميشن (group.js): يكمّل الناقص («د فلان باشر» بدون وقت)
export function prepFor(ids) { return open().filter(i => ids.includes(i.did)).map(line).join("\n"); }
export function prepList() { return open().map(line).join("\n"); }

async function tick() {
  if (!can("GROUP_COMPLAINTS", "prepare")) return;                    // (16/12) ملغى
  const t = riyadh(); if (t.m < 8 * 60 || t.m > 22 * 60) return;
  const due = open().filter(i => i.date && i.date <= t.iso && !i.reminded);
  if (!due.length || !C?.dm) return;
  for (const i of due) i.reminded = Date.now(); save();
  await C.dm(`📋 تغييرات محضّرة من قروب الشكاوي ليوم ${dayTxt(t.iso)} — ما انكتبت في قروب الإنفورميشن:\n${due.map(line).join("\n")}\n\nأطبّقها؟ رد «طبّق #${due[0].code}»${due.length > 1 ? " أو «طبّقها كلها»" : ""}، أو «لا» وتظل محفوظة.`);
}

/* ---------- لمساعد الخاص (brain.js) ---------- */
function block() {
  if (!can("GROUP_COMPLAINTS", "prepare")) return "";
  return `\n\n## تغييرات محضّرة (انقالت في قروب الشكاوي — ما انطبقت)
${prepList() || "—"}
- «وش المتغيرات؟» / «وش عندك من تغييرات» → اذكر المحضّرة هذي (بالرمز والتاريخ) ومعها التغييرات المسجّلة في الجدول. لا تطبّق شي.
- «طبّق #N3» / «طبّقها» / «طبّق اللي لفلان» → الأفعال المناسبة (status/schedule/vacation/end_vacation/add_doctor…) من نص التغيير وتاريخه، ومعها prep_done: code لكل وحدة طبّقتها.
- «شيل #N3» / «انلغت» → prep_drop: code.`;
}
const ACT = ["prep_done", "prep_drop"];
const find = c => S.items.find(i => i.code === String(c || "").replace(/^#/, "").toUpperCase().trim());
function checkAct(a) { if (!ACT.includes(a.type)) return null; return find(a.code) ? "" : `ما لقيت ${a.code} في المحضّرة`; }
function describeAct(a) { if (!ACT.includes(a.type)) return null; const i = find(a.code); return `• ${a.type === "prep_done" ? "انطبق" : "انشال"} من المحضّرة: ${i ? line(i) : a.code}`; }
async function act(a) {
  if (!ACT.includes(a.type)) return null;
  const i = find(a.code); if (!i) return { ok: false, why: "ما لقيته" };
  i.status = a.type === "prep_done" ? "applied" : "dropped"; i.appliedAt = Date.now(); i.how = a.type === "prep_done" ? "أنس طبّقه" : "أنس شاله"; save();
  return { ok: true };
}
export const _t = { S: () => S, addPrep, prepApplied, tick, docFor };

/* ---------- (28/11) قراءة مباشرة بدون ذكاء ----------
   «الخميس و السبت القادم / د نرمين ٦ الى ١١ / و د هيام ٩ ونص الى ٥ ونص» — الذكاء فوّتها مرة. هنا: كل سطر فيه طبيب + وقت (من … إلى …)
   × كل يوم انذكر في الرسالة (أسماء الأيام = أقرب يوم جاي، أو تاريخ 3/12، أو بكرة/اليوم) → تغيير محضّر ليوم واحد. */
const AR = s => String(s || "").replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g, c => "۰۱۲۳۴۵۶۷۸۹".indexOf(c));
const DAYW = [["احد", 0], ["اثنين", 1], ["ثلاثاء", 2], ["اربعاء", 3], ["خميس", 4], ["جمعه", 5], ["سبت", 6]];
const isoAdd = (iso, k) => { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
export function prepScan(text, by, at = Date.now()) {
  if (!can("GROUP_COMPLAINTS", "prepare")) return [];
  // (28/11) الأيام تنحسب من وقت الرسالة نفسها (رسالة الخميس عن «الجمعة» = 27/11، مو الجمعة الجاية)، واللي فات يومه ما ينحفظ
  const now = riyadh().iso, t = { iso: new Date(at + 3 * 3600e3).toISOString().slice(0, 10) };
  const raw = AR(text), n = nrm(raw), wd = new Date(t.iso + "T12:00:00Z").getUTCDay();
  const dates = new Set();
  for (const [w, k] of DAYW) if (new RegExp(`(^|[\\s،,و])(ال)?${w}(\\s|$|[،,.])`).test(n)) dates.add(isoAdd(t.iso, ((k - wd + 7) % 7) || 7));
  for (const m of raw.matchAll(/(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?(?!\d)/g)) { const y = t.iso.slice(0, 4), d = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) dates.add(d < t.iso ? `${+y + 1}${d.slice(4)}` : d); }
  const dd = new Set(); for (const m of raw.matchAll(/(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?(?!\d)/g)) { const y = t.iso.slice(0, 4), d = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) dd.add(d < t.iso ? `${+y + 1}${d.slice(4)}` : d); }
  if (dd.size) { dates.clear(); for (const d of dd) dates.add(d); }   // فيه تاريخ صريح (10/12) → هو المعتمد، مو اسم اليوم
  if (/(^|\s)(بكره|بكرا|غدا|غدًا)(\s|$)/.test(n)) dates.add(isoAdd(t.iso, 1));
  for (const d of [...dates]) if (d < now) dates.delete(d);
  if (!dates.size) return [];
  const TR = /(\d{1,2})(?:[:.](\d{2})|\s*و\s*نص|\s*ونص)?\s*(ص|م|صباحا|مساء|ظهرا)?\s*(?:الى|الي|إلى|لين|لغايه|-|–|ل)\s*(\d{1,2})(?:[:.](\d{2})|\s*و\s*نص|\s*ونص)?\s*(ص|م|صباحا|مساء|ظهرا)?/;
  const out = [];
  for (const ln of raw.split(/\n/)) {
    const l0 = " " + String(ln).replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[ً-ْـ]/g, "").trim();   // بدون شيل «د» من البداية
    if (!/[\s،,و.](د|دكتور|دكتوره|الدكتور|الدكتوره)(\s*\.|\s)/.test(l0)) continue;
    if (!TR.test(l0)) continue;
    const nameTxt = nrm(ln).replace(/^و\s*/, "").replace(/^(الدكتوره|الدكتور|دكتوره|دكتور|د)(\.\s*|\s+)/, "").split(/\s*(من\s+)?\d/)[0];
    const d = docFor(nameTxt); if (!d) continue;
    for (const date of dates) out.push({ doctor: d.name, date, text: `دوام هاليوم بس (مؤقت): ${ln.trim().replace(/^و\s*/, "")}`, by, quote: String(text).slice(0, 400) });
  }
  return out.length ? addPrep(out) : [];
}

/* ---------- (3/12) أوقات يوم محدد مكتوبة في سطر الطبيب ----------
   «دكتورة نرمين … يومي الخميس والسبت وستكون متواجدة الفترة المسائية من ٦-١١ / ود.هيام … يومي الخميس والسبت من ٩:٣٠ إلى ٥:٣٠»
   الذكاء طبّق نيرمين «غير متواجدة» اليوم كله، وفوّت هيام. هنا: كل سطر = طبيب + مدى وقت + أيام → دقائق جاهزة.
   الصباح/المساء: نجرب الاحتمالات ونختار المدى اللي يطابق دوام الطبيب أكثر (٩:٣٠–٥:٣٠ لهيام = ٩:٣٠ص–٥:٣٠م). */
export function scanHours(text, at = Date.now()) {
  const raw = AR(text), t = { iso: new Date(at + 3 * 3600e3).toISOString().slice(0, 10) }, now = riyadh().iso;
  const wd0 = new Date(t.iso + "T12:00:00Z").getUTCDay();
  const datesIn = src => {
    const n = nrm(src), dates = new Set();
    for (const [w, k] of DAYW) if (new RegExp(`(^|[\\s،,و])(ال)?${w}(\\s|$|[،,.])`).test(n)) dates.add(isoAdd(t.iso, ((k - wd0 + 7) % 7) || 7));
    const dd = new Set(); for (const m of src.matchAll(/(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*\d{2,4})?(?!\d)/g)) { const y = t.iso.slice(0, 4), d = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) dd.add(d < t.iso ? `${+y + 1}${d.slice(4)}` : d); }
    if (dd.size) { dates.clear(); for (const d of dd) dates.add(d); }
    if (/(^|\s)(اليوم)(\s|$)/.test(n)) dates.add(t.iso);
    if (/(^|\s)(بكره|بكرا|غدا)(\s|$)/.test(n)) dates.add(isoAdd(t.iso, 1));
    for (const d of [...dates]) if (d < now) dates.delete(d);
    return dates;
  };
  // (3.9.5) سطور جدول أسبوع (يوم + وقت بدون طبيب، سطرين فأكثر) أيامها للجدول نفسه — ما تتوزع على سطر طبيب ثاني في الرسالة
  //   («د. فلان من ٨ الى ٤ ⏎ ودكتورة فلانة ⏎ السبت والأحد ٤-١١ ⏎ والاثنين ٩-٦»: الأول كان ياخذ حالة يوم لكل أيام جدولها)
  //   بس السطور اللي تحت سطر طبيب (جدوله هو). سطور يوم+وقت في رأس الرسالة قبل أي طبيب («دوام السبت ٩-٥ ⏎ دوام الأحد ١٠-٦ ⏎ د. فلانة ٤-١١») تبقى أيام للكل مثل قبل
  const tbl = []; { let under = false; for (const ln of raw.split(/\n/)) { if (!ln.trim()) under = false; else if (hasTitle(ln)) under = true; else if (under && isWeekRow(ln)) tbl.push(ln); } }
  const L = tbl.length >= 2 ? raw.split(/\n/).filter(ln => !tbl.includes(ln)) : raw.split(/\n/);
  const dates = datesIn(L.join("\n"));
  if (!dates.size) return [];
  const out = [], rows = [];
  for (const ln of raw.split(/\n/)) {
    const l0 = " " + String(ln).replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[ً-ْـ]/g, "").trim();
    if (!/[\s،,و.](د|دكتور|دكتوره|الدكتور|الدكتوره)(\s*\.|\s)/.test(l0)) continue;
    const rg = hourRanges(l0)[0]; if (!rg) continue;
    if (/(اجازه|غياب|غايب|غايبه|ما بيجي|ماراح يجي)/.test(l0) && !/(متواجد|موجود|ستكون|سيكون|يداوم|تداوم)/.test(l0)) continue;
    const nameTxt = nrm(ln).replace(/^و\s*/, "").replace(/^(الدكتوره|الدكتور|دكتوره|دكتور|د)(\.\s*|\s+)/, "").split(/\s*(من\s+)?\d/)[0];
    const d = docFor(nameTxt); if (!d) continue;
    rows.push({ ln, rg, d, own: datesIn(ln) });
  }
  // (3.9.5) أكثر من طبيب وكل سطر فيه يومه («السبت د. فلانة ٤-١١ ⏎ الأحد د. فلان ٩-٦») → كل طبيب أيام سطره بس، مو كل أيام الرسالة.
  //   سطر بدون يوم ياخذ أيام الرسالة مثل قبل («الأحد والإثنين: ⏎ د. فلانة ٤-١١ ⏎ د. فلان ٩-٦»)
  //   بس لو ما فيه يوم في رأس الرسالة وأول سطر طبيب فيه يومه: «دوام بكرة الجمعة: ⏎ د. فلانة ٤-١١ ⏎ د. فلان ٥-١٠ بدل السبت» تبقى مثل قبل.
  //   سطر بدون يوم تحت سطر بيومه ياخذ يوم اللي فوقه («السبت د. فلانة ٤-١١ ⏎ ود. فلان ٩-٦ ⏎ الأحد د. فلانة ٩-٦ ⏎ ود. فلان ٤-١١»)
  const head = L.some(ln => !rows.some(r => r.ln === ln) && datesIn(ln).size);
  const split = new Set(rows.map(r => r.d.id)).size > 1 && !head && rows[0].own.size > 0;
  let cur = dates;
  for (const { ln, rg, d, own } of rows) {
    if (split && own.size) cur = own;
    for (const date of split ? cur : dates) {
      const wd = new Date(date + "T12:00:00Z").getUTCDay(), sh = (d.alts || []).find(g => (g.days || []).includes(wd))?.shifts || d.shifts || [], h3 = new Date(at + 3 * 3600e3);
      const r = fitHours(sh, rg, { now: date === t.iso && date === now ? h3.getUTCHours() * 60 + h3.getUTCMinutes() : null }); if (!r) continue;
      out.push({ id: d.id, name: d.name, date, from: r.f, until: r.t, line: ln.trim() });
    }
  }
  return out;
}
