// (3.4.0) بيانات الأطباء من شيت الموظفين — أنس يرسل الشيت للبوت بالخاص، والبوت يحفظ لكل طبيب:
// الرقم الوظيفي، الاسم (عربي/إنجليزي)، الجوال، تاريخ الميلاد (+ الفرع والمسمى عشان نفرّق بين الأسماء المتشابهة).
// ينحفظ على قرص Railway بس (ما يدخل الـ repo ولا Firebase)، ويرد على أنس بس بالخاص.
import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = path.join(STORE, "staff.json");
let S = { at: 0, list: [] };
try { S = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { /* ما انرسل للحين */ }

const latin = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const nAr = s => latin(s).replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ئ/g, "ي").replace(/ؤ/g, "و")
  .replace(/\bعبد\s+/g, "عبد").replace(/\bابو\s+/g, "ابو").toLowerCase();
const toks = s => nAr(s).replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ").split(/\s+/).map(w => w.replace(/^ال(?=..)/, "").replace(/^(el|al)(?=...)/, "")).filter(w => w.length > 1);
const cellTxt = v => v == null ? "" : typeof v === "object" ? (v.text ?? v.result ?? (v instanceof Date ? v : v.richText?.map(x => x.text).join("") ?? "")) : v;
const dmy = v => { if (v instanceof Date) return `${String(v.getUTCDate()).padStart(2, "0")}/${String(v.getUTCMonth() + 1).padStart(2, "0")}/${v.getUTCFullYear()}`; const t = latin(v).trim(); const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(t); return m ? `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[3]}` : t; };
const mob = v => { let d = latin(v).replace(/\D/g, ""); if (d.startsWith("00")) d = d.slice(2); if (d.startsWith("966")) d = "0" + d.slice(3); else if (/^5\d{8}$/.test(d)) d = "0" + d; return d ? (d.startsWith("0") ? d : "+" + d) : ""; };

export const staffCount = () => S.list.length;

/** شيت موظفين؟ → { n, skipped } أو null لو مو شيت موظفين */
export async function importStaff(buf) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  for (const ws of wb.worksheets) {
    let hr = 0, H = [];
    for (let r = 1; r <= Math.min(ws.rowCount, 6) && !hr; r++) { const vals = ws.getRow(r).values.map(cellTxt).map(String); if (vals.some(v => /employee code/i.test(v)) && vals.some(v => /employee name arabic/i.test(v))) { hr = r; H = vals; } }
    if (!hr) continue;
    const col = re => H.findIndex(v => re.test(v));
    const c = { code: col(/employee code/i), en: col(/employee name english/i), ar: col(/employee name arabic/i), dob: col(/birth date/i), mobile: col(/^mobile/i), loc: col(/work location/i), cat: col(/category/i), pos: col(/position - english/i), posAr: col(/position - arabic/i) };
    const list = []; let skipped = 0;
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const v = ws.getRow(r).values.map(cellTxt), g = k => c[k] >= 0 ? v[c[k]] : "";
      if (!g("ar") && !g("en")) continue;
      const cat = String(g("cat") || ""), pos = String(g("pos") || "");
      if (cat && !/^doctors$/i.test(cat.trim())) { skipped++; continue; }               // أطباء بس
      if (/laborator|radiolog/i.test(pos)) { skipped++; continue; }                       // بدون مختبر وأشعة
      list.push({ code: String(g("code") || "").trim(), ar: String(g("ar") || "").trim(), en: String(g("en") || "").trim(), mobile: mob(g("mobile")), dob: dmy(g("dob")),
        branch: String(g("loc") || "").replace(/^SABA\s*/i, "").trim(), pos: String(g("posAr") || pos || "").trim() });
    }
    if (!list.length) return { n: 0, skipped };
    S = { at: Date.now(), list };
    fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(S)); fs.renameSync(FILE + ".tmp", FILE);
    return { n: list.length, skipped };
  }
  return null;
}

/* ---------- السؤال: «الرقم الوظيفي لعمرو الحادق» · «جوال د. خالد علام» · «بيانات هبة» ---------- */
const ASK = { code: /(وظيفي|الوظيفي|رقم\s*الموظف|كود)/, mobile: /(جوال|جواله|موبايل|رقم\s*الجوال|رقمه(?!\s*الوظيفي)|تلفون|هاتف)/, dob: /(ميلاد|مواليد|عمره|كم\s*عمر)/, all: /(بيانات|معلومات|كل\s*شي|تفاصيل)/ };
const STOP = /^(اعطني|عطني|ابي|ابغى|ابغي|ابغا|ابا|ابيك|ابغاك|ارسل|ارسلي|جيب|جيبلي|طلع|وش|ايش|شو|كم|هو|هي|حق|حقت|حقه|لـ|ل|للدكتور|للدكتوره|الدكتور|الدكتوره|دكتور|دكتوره|د|رقم|الرقم|جوال|جواله|رقمه|الوظيفي|وظيفي|الوظيفيه|تاريخ|ميلاد|الميلاد|بيانات|معلومات|كل|شي|تفاصيل|عمر|عمره|و|او|مع|من|في|لو|سمحت|بليز|رقم الموظف|الموظف|كود|موبايل|تلفون|هاتف|مواليد|المواليد|يا|بوت)$/;
export function staffAsk(text) {
  const t = nAr(text);
  const want = Object.keys(ASK).filter(k => ASK[k].test(t));
  if (!want.length || !S.list.length) return null;
  // كل كلمة بشكلين: زي ما هي، وبدون «ل/و/لد» في أولها («لعمرو» = عمرو) — ونتجاهل كلمات السؤال نفسه
  const raw = nAr(t).replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const q = raw.filter(w => !STOP.test(w) && !STOP.test(w.replace(/^ال/, "")) && w.length > 1)
    .map(w => { const a = w.replace(/^ال(?=..)/, "").replace(/^(el|al)(?=...)/, ""); const b = a.replace(/^(لد|ل|ود|و)(?=[\u0600-\u06FF]{3})/, ""); return [...new Set([a, b])]; });
  if (!q.length) return null;
  const eqW = (vs, x) => vs.some(w => x === w || (w.length >= 4 && x.startsWith(w)));
  const hits = S.list.map(p => {
    const A = toks(p.ar), E = toks(p.en), all = [...A, ...E];
    const hit = q.filter(vs => all.some(x => eqW(vs, x)));
    const firstOk = (A[0] && eqW(q[0], A[0])) || (E[0] && eqW(q[0], E[0]));
    return { p, sc: hit.length + (firstOk ? 1 : 0), full: hit.length === q.length };
  }).filter(x => x.full && x.sc >= 1).sort((a, b) => b.sc - a.sc);
  if (!hits.length && (!q.some(v => /[\u0600-\u06FFa-z]/.test(v[0])) || (want.length === 1 && want[0] === "mobile"))) return null;   // «جوال 05…» أو كلام ثاني → مو لنا
  if (!hits.length) return { text: `ما لقيت «${q.map(v => v[v.length - 1]).join(" ")}» في بيانات الأطباء (${S.list.length} طبيب). جرّب اسم ثاني أو الاسم بالإنجليزي.` };
  const best = hits.filter(x => x.sc === hits[0].sc);
  const line = (p, k) => ({ code: `🔢 الرقم الوظيفي: ${p.code || "—"}`, mobile: `📱 الجوال: ${p.mobile || "—"}`, dob: `🎂 تاريخ الميلاد: ${p.dob || "—"}` })[k];
  const card = p => [`👨‍⚕️ ${p.ar}`, p.en, `${p.pos}${p.branch ? " · " + p.branch : ""}`, ...(want.includes("all") ? ["code", "mobile", "dob"] : want.filter(k => k !== "all")).map(k => line(p, k))].filter(Boolean).join("\n");
  if (best.length > 4) return { text: `فيه ${best.length} أطباء بهالاسم — اكتب الاسم الثاني أو العائلة:\n${best.slice(0, 12).map(x => `• ${x.p.ar} — ${x.p.pos}${x.p.branch ? " · " + x.p.branch : ""}`).join("\n")}` };
  return { text: (best.length > 1 ? `لقيت ${best.length} بهالاسم:\n\n` : "") + best.map(x => card(x.p)).join("\n\n") };
}
