// (3.5.0) دروس أنس — البوت يتعلّم مرة وحدة وما ينسى:
//  • قواعد يكتبها أنس: «قاعدة: لما أقول … أقصد …» (تنحفظ دايم)
//  • تصحيحاته: كل مرة يصحّح فهم البوت (في الخاص أو على سؤال 🤔) تنحفظ الرسالة + المقصود
//  تنحط كلها في تعليمات الذكاء (القروب والخاص) عشان نفس الغلط ما يتكرر. الحفظ على قرص Railway (مو Firebase ولا المستودع).
import fs from "fs";
import path from "path";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = path.join(STORE, "lessons.json");
const MAX_RULES = 80, MAX_FIX = 60;
let L = [], log = console, saveT = null;

const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const key = s => latin(s).toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}]/gu, "");
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

/* قواعد أساسية — من تحليل محادثات أنس مع البوت (ديسمبر 2026): كل وحدة كانت سؤال ما له داعي */
export const BASE = [
  "لا تسأل إلا للضرورة: لو فيه معنى واحد معقول طبّقه. السؤال بس لو الاسم ينطبق على أكثر من طبيب، أو طبيب مو في الجدول، أو تغيير دوام دائم بدون أوقات.",
  "ما انذكر يوم = اليوم. إجازة أو غياب بدون بداية = من اليوم.",
  "«الأسبوع القادم/الجاي» = من السبت الجاي إلى الجمعة اللي بعده. «الأحد القادم» = أقرب أحد جاي (ونفس الشي لباقي الأيام).",
  "«إجازة لين/الين <يوم>» = ذاك اليوم هو آخر يوم إجازة. «يباشر/المباشرة/يرجع <يوم>» = آخر يوم إجازة هو اللي قبله.",
  "«غير متواجد الأسبوع القادم» = إجازة الأسبوع كله (ولو عنده إجازة تنتهي قبلها على طول فهي تمديد لها).",
  "«انتهى دوامه / خلص دوامه» بدون وقت = تذكير إن دوامه اليوم خلص. قبل نهاية دوامه المسجّل: يطلع الحين. بعدها: ولا شي. لا تسأل.",
  "«فلان فاضي/فاضية» أو «دخلوا له» = فاضي. «<القسم> فاضي» (مثل: طب أسرة فاضي) = أطباء القسم اللي دوامهم الحين فاضيين.",
  "«لحد يدخل لفلان نص ساعة» = متأخر/مو متاح نص ساعة من الحين.",
  "«فيه فلان وفلان» أو «<القسم> فيه فلان» = موجودين.",
  "وقت بدون ص/م = الأقرب لدوام الطبيب وللساعة الحين. لا تسأل «صباحاً ولا مساءً».",
  "«تذكير …» أو «كم مرة نعيد …» = تذكير بشي معروف: لو فيه حالة لليوم طبّقها، وإلا ولا شي.",
  "سوالف القروب اللي مو عن حالة طبيب (تعليمات للموظفين، @all، كلام عن مريض أو حالة، «ما يقبل تأمين») = ولا شي وبدون سؤال.",
  "«د. فلان وقف عنده ١٠ انتظار» أو «وقف، عنده انتظار» = وقف استقبال (الانتظار هو السبب) — مو «عنده انتظار».",
  "صفة بالجمع بعد أكثر من اسم («فلان وفلان موجودين وفاضيين») تنطبق على كل الأسماء: كلهم فاضيين.",
  "«لين يرجع فلان» وفلان ما له إجازة مسجّلة: طبّق التغيير عادي (مؤقت بدون ربط) ولا تسأل.",
  "السؤال لو لزم: سطر واحد بكلام عادي — بدون أسماء حقول (from_time, stop, busy…) وبدون «ما فيه أفعال».",
];

export function initLessons(o = {}) {
  log = o.log || console;
  try { L = JSON.parse(fs.readFileSync(FILE, "utf8")).items || []; } catch { L = []; }
  return L.length;
}
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify({ items: L })); fs.renameSync(FILE + ".tmp", FILE); } catch (e) { log.warn?.({ err: String(e?.message || e) }, "الدروس: الحفظ"); } }, 300);
}
const trim = () => {
  const rules = L.filter(x => x.kind === "rule").slice(-MAX_RULES), fixes = L.filter(x => x.kind !== "rule").slice(-MAX_FIX);
  L = [...rules, ...fixes].sort((a, b) => a.at - b.at);
};
/** قاعدة كتبها أنس بكلامه */
export function addRule(text, at = Date.now()) {
  const rule = clip(text, 400); if (rule.length < 6) return null;
  const k = key(rule), old = L.find(x => x.kind === "rule" && key(x.rule) === k); if (old) return old;      // نفس القاعدة → ما تتكرر
  const it = { kind: "rule", rule, at }; L.push(it); trim(); save(); return it;
}
/** تصحيح: said = الرسالة الأصلية، wrong = وش فهم البوت (اختياري)، right = المقصود بكلام أنس */
export function addFix({ said, wrong = "", right, src = "" }, at = Date.now()) {
  const s = clip(said, 320), r = clip(right, 320); if (s.length < 3 || r.length < 2) return null;
  const k = key(s); L = L.filter(x => !(x.kind === "fix" && key(x.said) === k));      // نفس الرسالة → آخر تصحيح هو الصح
  const it = { kind: "fix", said: s, wrong: clip(wrong, 200), right: r, src, at }; L.push(it); trim(); save(); return it;
}
export const rulesList = () => L.filter(x => x.kind === "rule");
export const fixesList = () => L.filter(x => x.kind !== "rule");
export function removeRule(n) { const r = rulesList()[n - 1]; if (!r) return null; L = L.filter(x => x !== r); save(); return r; }

/** يتحط في تعليمات الذكاء (القروب والخاص) */
export function lessonsBlock({ maxFix = 25 } = {}) {
  const rules = rulesList(), fixes = fixesList().slice(-maxFix);
  return `\n\n## قواعد أنس (لها الأولوية على أي شي فوق — اتبعها بالحرف)\n${[...BASE, ...rules.map(x => x.rule)].map(x => "- " + x).join("\n")}` +
    (fixes.length ? `\n\n## تصحيحات أنس السابقة (نفس الصيغة أو قريب منها = نفس المقصود، بدون سؤال)\n${fixes.map(x => `- «${x.said}»${x.wrong ? ` (انفهمت غلط: ${x.wrong})` : ""} ← المقصود: ${x.right}`).join("\n")}` : "");
}

const CMD_ADD = /^\s*(?:احفظ\s+)?(?:قاعد[ةه]|تعل[ّ]?م|درس)\s*(?:جديد[ةه]?\s*)?[:：\-—]\s*([\s\S]{6,})$/;
const CMD_ADD2 = /^\s*(?:تعل[ّ]?م|احفظ|اعرف)\s+(?:ان|إن|أن|انه|إنه)\s+([\s\S]{6,})$/;
const CMD_IF = /^\s*(?:من اليوم\s+|بعد كذا\s+|دايم(?:اً|ا)?\s+)?(?:اذا|إذا|لما|لو)\s+(?:قلت|كتبت|قلنا|قالوا|انكتب|كتبوا|شفت)\s[\s\S]{3,}?(?:يعني|معناها|معناه|اقصد|أقصد|قصدي|المقصود)\s+[\s\S]{2,}$/;
const CMD_LIST = /^\s*(?:وش|ايش|إيش|اعرض|ورني|عطني)?\s*(?:ال)?(?:قواعد|دروس)(?:ك|ي)?\s*(?:اللي\s+(?:تعلمتها|حفظتها))?\s*[؟?]?\s*$|^\s*(?:وش|ايش|إيش)\s+تعل[ّ]?مت\s*[؟?]?\s*$/;
const CMD_DEL = /^\s*(?:انس[ىَ]?|احذف|شيل|امسح)\s+(?:ال)?(?:قاعد[ةه]|درس)\s*(?:رقم\s*)?#?\s*(\d{1,3})\s*$/;
/** أوامر التعليم من أنس في الخاص — ترجع نص الرد، أو null لو مو أمر */
export function lessonCmd(text) {
  const t = latin(String(text || "")).trim(); if (!t || t.length > 600) return null;
  let m;
  if ((m = CMD_DEL.exec(t))) { const r = removeRule(+m[1]); return r ? `تمام، نسيت القاعدة ${+m[1]}:\n«${r.rule}»` : `ما عندي قاعدة رقم ${+m[1]} — اكتب «القواعد» وأعطيك القائمة.`; }
  if (CMD_LIST.test(t)) {
    const r = rulesList(), f = fixesList().slice(-8);
    if (!r.length && !f.length) return "ما علّمتني قواعد للحين.\nاكتب مثلاً: «قاعدة: لما يكتبون فلان خلص = وقف استقبال» وأحفظها وأمشي عليها دايم.";
    return [r.length ? "📚 قواعدك:\n" + r.map((x, i) => `${i + 1}. ${x.rule}`).join("\n") : "", f.length ? `🩹 آخر تصحيحاتك (${fixesList().length}):\n` + f.map(x => `• «${clip(x.said, 90)}» ← ${clip(x.right, 110)}`).join("\n") : "",
      r.length ? "تحذف قاعدة: «انس القاعدة 2»" : ""].filter(Boolean).join("\n\n");
  }
  const body = (CMD_ADD.exec(t) || CMD_ADD2.exec(t) || [])[1] || (CMD_IF.test(t) ? t : "");
  if (body) { const it = addRule(body); return it ? `📚 حفظتها وبمشي عليها دايم (قاعدة ${rulesList().length}):\n«${it.rule}»` : null; }
  return null;
}
