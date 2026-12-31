// (3.9.4) تلفونات العيادات من خاص أنس: «تلفون عيادة 26 1061» / قائمة كاملة / «كم تلفون عيادة 5؟» / «تلفونات العيادات» / «تراجع».
// القراءة بالكود (بدون ذكاء): الرسالة لازم كل كلماتها معروفة هنا، وإلا نرجّع null وتكمل للذكاء مثل قبل.
import { normRoom, normTel, telOf, setTel, linkPhones, noTel } from "./phones.js";

const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const N = s => latin(s).toLowerCase().replace(/[\u064B-\u0652\u0640\u200e\u200f]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/([\u0621-\u064A])\1{2,}/g, "$1").replace(/(\d)(?=[\u0621-\u064A])/g, "$1 ").replace(/([\u0621-\u064A])(?=\d)/g, "$1 ");
/** مسافة التعديل (مع تبديل حرفين جنب بعض = غلطة وحدة) */
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const forms = w => { const o = new Set([w]); for (const x of [...o]) { const y = x.replace(/^(و|ف)?(بال|لل|ال|ل|ب|و)(?=.{3})/, ""); o.add(y); } for (const x of [...o]) { o.add(x.replace(/(ات|اتها|اتهم|تها|ته|ها|هم)$/, "")); } return [...o].filter(x => x.length >= 3); };
const near = (w, L, k = 1) => forms(w).some(x => L.some(y => Math.abs(x.length - y.length) <= k && lev(x, y) <= (y.length <= 4 ? 0 : k)));
const isTel = w => near(w, ["تلفون", "تليفون", "تيلفون", "تحويله", "تحويل", "هاتف"]), isClinic = w => near(w, ["عياده", "عياد", "غرفه"]) || /^(و|ف)?(ال|بال|لل|ل|ب)?غرف(ه|ات)?$/.test(w);
const NUMW = /^(و|ف)?(ال|بال|لل|ل|ب)?(رقم|ارقام|رقمها|رقمه|رقمهم|نمره|نمرتها|نمر|داخلي|سنترال)$/;
const FILL = /^(و|في|علي|هو|هي|صار|صارت|يصير|تصير|صاير|اتغير|تغير|تغيرت|يتغير|تتغير|انتغير|اصبح|غير|غيرت|عدلت|بدلت|سجلت|غيره|غيرها|غيري|عدل|عدله|عدلها|تعديل|تغيير|حدث|حدثه|حدثها|خل|خلي|خله|خليه|خلها|خليها|خليهم|حط|حطه|حطها|حطهم|سجل|سجله|سجلها|سجلهم|ضيف|ضيفه|ضيفها|ضيفهم|اضف|اضيف|احفظ|احفظه|احفظها|احفظهم|اكتب|ثبت|ثبته|ثبتها|جديد|الجديد|الجديده|ثابت|الثابت|الثابته|ثابته|الان|اللحين|الحين|هالحين|يا|كلاود|بوت|البوت|عمي|عند|عندك|الي|الى|ل|لـ|من|الصح|الصحيح|صح|طيب|اوكي|ok|تمام|لو|سمحت|فضلك|ابغا|ابغي|ابي|اريد|عطني|اعطني|عطيني|ارسل|ارسلي|جيب|هات|لي|وريني|قايمه|القايمه|لسته|كل|كلها|كلهم|جميع|كامله|كامل|هذي|هذه|هذا|هذول|هم|اللي|التي|باقي|الباقي|باقيه|رقمين|شكرا|الله|يعطيك|العافيه|حق|حقت|حقه|حقها|تبع|تبعها|العيادات|الاتي|التاليه|كالتالي)$/;
const ASK = /^(كم|وش|ايش|شنو|ماهو|ماهي|ما|هل|متي)$/, OLD = /^(مو|مش|ليس|ليست|بدل|بدال|كان|كانت|قديم|القديم|لا)$/, DEL = /^(شيل|شيله|شيلها|احذف|احذفه|احذفها|امسح|امسحه|امسحها|الغ|الغي|الغيه|الغيها|فضي)$/;
const LACK = /^(ناقص|ناقصه|ناقصها|الناقص|الناقصه|النواقص|بدون|مالها|ماعندها|ماعندك|عندها|لها|ماله|فاضيه|الفاضيه)$/;

/**
 * الرسالة عن تلفونات العيادات؟
 * → { set: [{ room, tel }] } | { del: [room] } | { ask: [room] } | { ask: "all" } | { ask: "lack" } | { unclear } | null (مو لنا → للذكاء)
 * lastBot = الرسالة اللي يرد عليها أو آخر رسالة من البوت (لو كانت رسالتنا «☎️…» نفهم الردود القصيرة «1061»)
 */
export function parseTel(text, { quoted = "", lastBot = "" } = {}) {
  const raw = String(text || ""), ctx = quoted || lastBot, ours = /^☎️/.test(ctx), q = /[؟?]/.test(raw);
  const T = N(raw).replace(/[^\p{L}\p{N}\n]+/gu, " ").split(/\s+/).filter(Boolean); if (!T.length || T.length > 220) return null;
  let tel = 0, clinic = 0, ask = q, del = false, lack = false, strict = false, bare = 0, was = false; const S = [];   // S = الأرقام بترتيبها
  for (let i = 0; i < T.length; i++) {
    const w = T[i];
    if (/^\d+$/.test(w)) {
      if (w.length >= 4 && w.length <= 5) S.push({ k: "t", v: w, old: was, from: T[i - 1] === "من" });
      if (w.length >= 4) { was = false; if (w.length > 5) return null; }
      else if (+w >= 1 && w.replace(/^0+/, "").length <= 2) S.push({ k: "r", v: String(+w) });
      else return null;
      continue;
    }
    if (OLD.test(w.replace(/^و(?=كان|مو|مش|ليس|بدل)/, "")) && w !== "لا") { was = true; continue; }                  // «مو 1025» / «كان تلفونها 1025»
    if (/^و?(صار|صارت|يصير|تصير|اصبح|الي|هو|هي|الحين|اللحين|الان|خليه|خليها|خله|خلها)$/.test(w)) { was = false; continue; }
    if (isClinic(w)) { clinic++; if (i && (isTel(T[i - 1]) || NUMW.test(T[i - 1]))) strict = true; if (i > 1 && NUMW.test(T[i - 1]) && isTel(T[i - 2])) strict = true; continue; }
    if (isTel(w)) { tel++; continue; }
    if (NUMW.test(w)) { bare++; continue; }
    if (DEL.test(w)) { del = true; continue; }
    if (LACK.test(w)) { lack = true; continue; }
    if (ASK.test(w)) { ask = true; continue; }
    if (w === "غلط" || w === "خطا" || w === "لا") continue;
    if (FILL.test(w) || (/^[وف].{2}/.test(w) && FILL.test(w.slice(1)))) continue;
    return null;                                                                                                     // كلمة ما نعرفها (اسم طبيب، دوام…) → مو لنا
  }
  const rooms = S.filter(x => x.k === "r"), tels = S.filter(x => x.k === "t");
  // رد قصير على رسالتنا: «1061» / «لا 1062» وهي عن عيادة وحدة
  if (!rooms.length && tels.length && ours && !clinic) {
    const R = [...new Set([...N(ctx).matchAll(/عياده\s+(\d{1,2})(?!\d)/g)].map(m => m[1]))], t = tels.filter(x => !x.old);
    if (R.length === 1 && t.length === 1) return { set: [{ room: R[0], tel: t[0].v }] };
    return R.length > 1 ? { unclear: "أي عيادة" } : null;
  }
  if (!clinic && !(ours && rooms.length && tels.length)) return null;
  if (!tel && !bare && !tels.length && !ours) return null;                                                           // «عيادة 5» لحالها
  if (!tel && !bare && !ours && tels.some(x => x.from)) return null;                                                 // «عيادة 9 من 1000 الى 1800» = وقت
  // جنب سؤال عن طبيب («ناقص: الغرفة…» / «أطبّق؟») «غرفة 12 تحويلة 1040» = بيانات الطبيب، مو العيادة
  if (!strict && !ours && /ناقص|أضيفه|أطبّق|اطبق|أحفظ/.test(ctx)) return null;
  if (!strict && !ours && quoted) return null;
  if (!tels.length) {
    if (del && rooms.length) return strict || ours ? { del: rooms.map(x => x.v) } : null;
    if (lack && !rooms.length) return { ask: "lack" };
    if (rooms.length) return tel || bare ? { ask: rooms.map(x => x.v) } : null;
    return (tel || bare) && !del ? { ask: "all" } : null;
  }
  if (!rooms.length) return strict ? { unclear: "رقم العيادة" } : null;
  if (ask && q && rooms.length === 1 && tels.length === 1) return { ask: rooms.map(x => x.v), said: tels[0].v };      // «تلفون عيادة 5 هو 1025؟»
  // الأزواج: عيادة ثم رقم (أو رقم ثم عيادة). «من 1025 إلى 1030» و«مو 1025» = الرقم القديم ما ينحسب
  const U = S.filter((x, i) => !(x.k === "t" && (x.old || (x.from && S[i + 1]?.k === "t")))), out = new Map(); let ok = true;
  const put = (r, t) => { if (out.has(r) && out.get(r) !== t) ok = false; out.set(r, t); };
  if (!U.some(x => x.k === "t")) return { unclear: "الرقم الجديد" };
  if (U[0].k === "r") { let R = [], got = false; for (const x of U) { if (x.k === "r") { if (got) { R = []; got = false; } R.push(x.v); } else { if (!R.length || got) { ok = false; break; } R.forEach(r => put(r, x.v)); got = true; } } if (!got) ok = false; }
  else { let t = "", used = true; for (const x of U) { if (x.k === "t") { if (!used) { ok = false; break; } t = x.v; used = false; } else { put(x.v, t); used = true; } } if (!used) ok = false; }
  if (!ok || !out.size) return { unclear: "كل عيادة ورقمها" };
  return { set: [...out].map(([room, t]) => ({ room, tel: t })) };
}

let C = null, last = null;                      // آخر تغيير تلفون (لـ«تراجع»)
export function initTel(api) { C = api; }       // { db, docs, getBoard, shortName }
const HOW = "اكتبها كذا: «تلفون عيادة 26 1061» — أو كلها مع بعض، كل عيادة في سطر.";
const inRoom = (b, r) => (b?.departments || []).flatMap(p => p.doctors || []).filter(d => normRoom(d.room) === r).map(d => "د. " + C.shortName(d.name));
const who = (b, r) => { const L = inRoom(b, r); return L.length ? L.slice(0, 5).join("، ") + (L.length > 5 ? "…" : "") : "ما فيها طبيب مسجّل الحين"; };
const lackLine = b => { const L = noTel(b); return L.length ? `باقي بدون تلفون: ${L.map(x => "عيادة " + x.room).join("، ")}` : ""; };
const readB = async () => (await C.db.doc("board/bawadi").get()).data() || {};

/** يحفظ تلفونات عيادات ويتأكد منها. list = [{ room, tel }] (tel = "" يشيله) */
export async function saveTels(list, by = "أنس (الخاص)") {
  const was = {}; let done = false;
  await C.db.runTransaction(async tx => {
    const ref = C.db.doc("board/bawadi"), prev = C.db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); done = false; if (!cur?.departments) return;
    const next = structuredClone(cur); linkPhones(next, cur);
    for (const { room } of list) was[room] = telOf(next, room);
    if (list.every(x => was[x.room] === normTel(x.tel))) return;
    const base = structuredClone(next); for (const { room, tel } of list) setTel(next, room, tel);
    linkPhones(next, base);
    next.log = [{ at: Date.now(), by, what: `تلفون ${list.map(x => `عيادة ${x.room}: ${x.tel || "انشال"}`).join("، ")}` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: "تلفون عيادة" }); tx.set(ref, next); done = true;
  });
  let b = await readB(); for (let i = 0; i < 10 && list.some(x => telOf(b, x.room) !== normTel(x.tel)); i++) { await new Promise(r => setTimeout(r, 300)); b = await readB(); }
  return { ok: list.every(x => telOf(b, x.room) === normTel(x.tel)), changed: done, was, b };
}
/** رد أنس (نص) أو "" لو الرسالة مو عن تلفونات العيادات */
export async function telCmd(text, o = {}) {
  if (!C) return ""; const p = parseTel(text, o); if (!p) return "";
  if (p.unclear) return `☎️ ما فهمت ${p.unclear} — ما حفظت شي.\n${HOW}`;
  if (p.ask) {
    const b = await readB();
    if (p.ask === "lack") { const L = noTel(b); return L.length ? `☎️ العيادات اللي ما عندي تلفونها:\n${L.map(x => `• عيادة ${x.room} — ${who(b, x.room)}`).join("\n")}\n${HOW}` : "☎️ كل العيادات اللي فيها أطباء تلفوناتها مسجّلة عندي ✅"; }
    if (p.ask === "all") { const K = Object.keys(b.phones || {}).sort((a, c) => a - c), l = lackLine(b); return K.length ? `☎️ تلفونات العيادات:\n${K.map(r => `• عيادة ${r}: ${telOf(b, r)} — ${who(b, r)}`).join("\n")}${l ? "\n" + l : ""}` : `☎️ ما عندي ولا تلفون عيادة مسجّل.\n${HOW}`; }
    const L = p.ask.map(r => { const t = telOf(b, r); return t ? `عيادة ${r}: ${t} — ${who(b, r)}${p.said && p.said !== t ? `\n(مو ${p.said}. لو تغيّر اكتب «تلفون عيادة ${r} ${p.said}»)` : ""}` : `عيادة ${r}: تلفونها مو مسجّل عندي — ${who(b, r)}.\nاكتب لي الرقم وأحفظه.`; });
    return "☎️ " + L.join("\n");
  }
  const list = p.del ? p.del.map(room => ({ room, tel: "" })) : p.set, r = await saveTels(list);
  if (!r.ok) return "❌ ما قدرت أحفظ التلفون — جرّب مرة ثانية.";
  if (!r.changed) return `☎️ مسجّل من قبل: ${list.map(x => `عيادة ${x.room}: ${x.tel || "بدون تلفون"}`).join("، ")} — ما تغيّر شي.`;
  last = { at: Date.now(), was: r.was, now: Object.fromEntries(list.map(x => [x.room, normTel(x.tel)])) };
  const dup = list.filter(x => x.tel).flatMap(x => { const o2 = Object.entries(r.b.phones || {}).filter(([k, v]) => v === normTel(x.tel) && k !== x.room).map(([k]) => k); return o2.length ? [`ℹ️ ${x.tel} مسجّل بعد لعيادة ${o2.join(" و")}`] : []; });
  return [`☎️ انحفظ وتأكدت منه:`, ...list.map(x => `• عيادة ${x.room}: ${x.tel || "انشال تلفونها"}${r.was[x.room] && r.was[x.room] !== normTel(x.tel) ? ` (كان ${r.was[x.room]})` : ""} — ${who(r.b, x.room)}`), ...dup, "ثابت للعيادة: أي طبيب يداوم فيها ياخذه لحاله.", lackLine(r.b), "↩️ غلط؟ اكتب «تراجع»"].filter(Boolean).join("\n");
}
export const telAt = () => last?.at || 0;
/** «تراجع» عن آخر تغيير تلفون (لو ما تغيّر بعدها) */
export async function telUndo() {
  const L = last; if (!L) return ""; last = null;
  const b = await readB(), list = Object.entries(L.was).filter(([r]) => telOf(b, r) === L.now[r]).map(([room, tel]) => ({ room, tel })); if (!list.length) return "☎️ تلفونات العيادات تغيّرت بعدها — ما رجّعت شي.";
  const r = await saveTels(list, "أنس (تراجع)");
  return r.ok ? `☎️ ↩️ تراجعت: ${list.map(x => `عيادة ${x.room} ${x.tel ? "رجع تلفونها " + x.tel : "صارت بدون تلفون مثل ما كانت"}`).join("، ")}.` : "❌ ما قدرت أتراجع — جرّب مرة ثانية.";
}
/** فعل الذكاء clinic_tel (لو الكلام ما انفهم بالكود) */
export const telExt = {
  block: () => "",
  checkAct: a => a.type !== "clinic_tel" ? null : !normRoom(a.room) ? "ناقص رقم العيادة" : !/^\d{3,5}$/.test(normTel(a.ext)) ? "ناقص رقم التلفون" : "",
  describeAct: a => a.type !== "clinic_tel" ? "" : `• تلفون عيادة ${normRoom(a.room)}: ${normTel(a.ext)} (لكل أطبائها)`,
  act: async a => { if (a.type !== "clinic_tel") return null; const r = await saveTels([{ room: normRoom(a.room), tel: normTel(a.ext) }]); if (r.ok && r.changed) last = { at: Date.now(), was: r.was, now: { [normRoom(a.room)]: normTel(a.ext) } }; return { ok: r.ok, note: r.ok ? (r.changed ? who(r.b, normRoom(a.room)) : "مسجّل من قبل") : "", why: "ما انحفظ" }; },
};
/** أول تشغيل: ينبني board.phones من الأرقام الموجودة على الأطباء (كتابة وحدة، مرة وحدة) */
export async function seedTels(db, log) {
  let n = 0;
  await db.runTransaction(async tx => {
    const ref = db.doc("board/bawadi"), cur = (await tx.get(ref)).data(); n = 0; if (!cur?.departments?.length || cur.phones) return;
    const next = linkPhones(structuredClone(cur), cur); n = Object.keys(next.phones).length;
    next.log = [{ at: Date.now(), by: "البوت", what: `ربط تلفونات العيادات بأرقامها (${n} عيادة)` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت"; tx.set(ref, next);
  });
  if (n) log?.info?.({ n }, "تلفونات العيادات: انربطت بأرقامها");
  return n;
}
/**
 * الجدول انكتب من مكان ما يعرف الربط (صفحة أطباء مفتوحة من قبل التحديث، أو رجوع لنسخة قديمة) → نصلّحه لحاله.
 * ما يكتب إلا لو فيه رقم فعلاً مو ماشي مع عيادته، فما يدور على نفسه.
 */
const sigT = b => JSON.stringify([Object.entries(b?.phones || {}).sort(), (b?.departments || []).flatMap(p => (p.doctors || []).map(d => [d.id, String(d.ext || "")]))]);
export async function healTels(prev, cur, log) {
  if (!C || !cur?.departments?.length || !(cur.phones || prev?.phones)) return false;
  const base = prev?.departments ? prev : cur; if (sigT(linkPhones(structuredClone(cur), base)) === sigT(cur)) return false;
  let done = false;
  await C.db.runTransaction(async tx => {
    const ref = C.db.doc("board/bawadi"), now = (await tx.get(ref)).data(); done = false; if (!now?.departments || now.updatedAt !== cur.updatedAt) return;   // تغيّر بعدها → النسخة الجديدة بتجي لحالها
    const next = linkPhones(structuredClone(now), base); if (sigT(next) === sigT(now)) return;
    next.updatedAt = Date.now(); tx.set(ref, next); done = true;
  });
  if (done) log?.info?.({}, "تلفونات العيادات: صلّحت رقم مو ماشي مع عيادته");
  return done;
}
