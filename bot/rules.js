// (3.0.0) قواعد ثابتة بالكود — كل غلط صار مع البوت صار له قاعدة هنا، والذكاء ما يقدر يتجاوزها.
// تشتغل بعد الذكاء وقبل الحفظ: تصحح أو توقف وتسأل أنس (استطلاع).
const ISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const n = s => String(s || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْـ]/g, "");

// ١) الإجازة المفتوحة («لحين إشعار آخر»، «مفتوحة»، «رجوعه غير معروف») → بدون تاريخ نهاية أبداً (كانت تنحفظ يوم واحد)
const OPEN_RE = /ابلاغكم\s*(حين|عند|وقت|لما)|(حين|عند|لحين|لين)\s*(عودت|رجوع)(ه|ها)(?!\s*(يوم|في|بتاريخ|\d))|(لحين|لحد|حتي|حتى|لين|الين|الي|الى)\s*(اشعار|اخطار)|اشعار\s*اخر|مفتوحه|مفتوح|غير\s*(معروف|محدد|معلوم)|مو\s*(معروف|محدد)|ما\s*(تحدد|انعرف|يعرف)|بدون\s*(تاريخ|نهايه|رجوع)|(لين|لحين|حين|الين)\s*(ارسل|اقول|ابلغ|يرجع|ترجع|رجوعه|رجوعها|يباشر|تباشر)/;
export const isOpenEnded = text => OPEN_RE.test(n(text));

// ٢) يوم الرجوع = اليوم اللي بعد آخر يوم إجازة (وأول يوم من أيام دوامه، والجمعة ما هي يوم دوام) — كانت تقول «تباشر» بآخر يوم إجازة
export function returnDay(doc, endIso, isoPlus) {
  if (!ISO(endIso)) return "";
  let d = isoPlus(endIso, 1);
  const wd = doc?.workdays?.length ? new Set(doc.workdays) : null;
  for (let i = 0; i < 7; i++) {
    const w = new Date(d + "T12:00:00Z").getUTCDay();
    if (w !== 5 && (!wd || wd.has(w))) return d;
    d = isoPlus(d, 1);
  }
  return isoPlus(endIso, 1);
}

// ٣) الشيل من الجدول نهائياً: بس بكلام صريح. «في الصفا يوم كذا» = يوم في فرع ثاني، مو شيل (شالت أمينة الحلواني بالغلط)
const PERM_LEAVE_RE = /(استقال|استقاله|ترك\s*(العمل|الشغل|العياده|الفرع)|ما\s*عاد\s*(يداوم|تداوم|يشتغل|تشتغل|موجود|موجوده)|انتهي\s*(عقده|عقدها)|نهائي|نهائيا|اخر\s*(دوام|يوم)\s*(له|لها)\s*(عندنا|معنا|في\s*البوادي)|(^|\s)(شيل|شيله|شيلها|احذف|احذفه|احذفها|امسح|امسحه|امسحها)(\s|$)|طلع\s*من\s*عندنا|طلعت\s*من\s*عندنا|انتقل\s*نهائي|انتقلت\s*نهائي)/;
export const BRANCH_RE = /(الصفا|صفا|السليمانيه|سليمانيه|الحرمين|حرمين|الزهراء|زهراء|تالا|تاله|وطنك|المروه|ام\s*السلم|فرع)/;
export const isPermanentLeave = text => PERM_LEAVE_RE.test(n(text));
const NAMED_BRANCH = /(الصفا|صفا|السليمانيه|سليمانيه|الحرمين|حرمين|الزهراء|زهراء|تالا|تاله|وطنك|المروه|ام\s*السلم)/;
export const branchIn = text => { const t = n(text), m = NAMED_BRANCH.exec(t) || BRANCH_RE.exec(t); return m ? m[1].replace(/^ال/, "") : ""; };

// ٤) «فلان بدل/مكان فلان» → البديل ياخذ شفتات الغايب طول غيابه
const SUB_RE = /(?:د\.?\s*|دكتور\s*|دكتوره\s*)?([^\s،,.:()]+(?:\s+[^\s،,.:()]+){0,2})\s+(?:بدل|بدال|مكان|عوض|يغطي(?:\s*علي)?|تغطي(?:\s*علي)?|يغطي\s*مكان|تغطي\s*مكان|(?:ياخذ|تاخذ|ياخد|تاخد)\s+(?:دوام|شفت|شفتات|عياده))\s+(?:د\.?\s*|دكتور\s*|دكتوره\s*)?([^\s،,.:()]+(?:\s+[^\s،,.:()]+){0,4})/g;
/** يرجّع [{subName, absName}] من النص */
// (3.0.1) «تامر موجود لين ترجع الهام من الاجازه» = نفس الشي (البديل ياخذ دوام الغايب لين يرجع)
const SUB2_RE = /(?:د\.?\s*|دكتور\s*|دكتوره\s*)?([^\s،,.:()]+(?:\s+[^\s،,.:()]+){0,2}?)\s+(?:موجود|موجوده|يداوم|تداوم|بيداوم|بيكون|بتكون|يكون|تكون)\s+(?:لين|الين|لحد|حتي|حتى|الي\s*ان|الى\s*ان)\s+(?:يرجع|ترجع|تباشر|يباشر)\s+(?:د\.?\s*|دكتور\s*|دكتوره\s*)?([^\s،,.:()]+(?:\s+[^\s،,.:()]+){0,2})/g;
const cutAbs = x => x.replace(/^((فتره|اجازه|غياب|عياده|دوام|شفتات|شفت|د\.?|دكتور|دكتوره)\s+)+/, "").replace(/\s+(من|في|بعد|لين|و|بنفس|نفسه|نفسها)(\s.*)?$/, "").trim();
const cutSub = x => x.replace(/\s+(سوف|راح|حيكون|سيكون|بيكون|هو|هي)$/, "").trim();
export function substitutions(text) {
  const out = [], t = n(text);
  for (const m of t.matchAll(SUB_RE)) out.push({ subName: cutSub(m[1].trim()), absName: cutAbs(m[2].trim()) });
  for (const m of t.matchAll(SUB2_RE)) out.push({ subName: cutSub(m[1].trim()), absName: cutAbs(m[2].trim()) });
  return out;
}

// ٥) دوام الفجر (1ص–7ص) للطب العام بس (في 2.26.5) — هنا نفس القاعدة للقروب
export const isGP = dep => /الطبيب العام|طب عام|عموم/.test(String(dep || ""));

// ٦) الاسم الأول لحاله ولقيناه عند أكثر من طبيب → لا «طبيب جديد» ولا تخمين: نسأل باستطلاع
export function nameCandidates(name, docs, norm) {
  const x = norm(String(name || "").replace(/^(د|دكتور|دكتوره)\.?\s*/, "")).trim();
  if (x.length < 2) return [];
  const first = x.split(" ")[0];
  return docs.filter(d => [d.name, d.fullName, ...(d.aliases || [])].filter(Boolean).some(k => { const kn = norm(k); return kn === x || kn.split(" ")[0] === first || kn.includes(x); }));
}

// ٧) الأوقات المكتوبة في الرسالة (للتأكيد قبل ✅): «من 9 الصبح لين 12 الظهر» → [{m:540,exact}, {m:720,exact}]
/** يطابق؟ وقت محفوظ (دقايق) مع الأوقات المكتوبة — المكتوب بـ ص/م لازم بالضبط، والباقي الصبح أو العصر */
export const timeSaid = (said, m) => { const mm = ((m % 1440) + 1440) % 1440; return said.some(x => x.exact ? x.m % 1440 === mm : x.m % 720 === mm % 720); };
export function minutesInText(text) {
  const t = n(String(text || "").replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)));
  const out = [];
  // تواريخ (13/12، 13-12-2026، 2026-12-13) ما تنحسب أوقات؛ «٥-١» = من 5 لين 1
  const t2 = t.replace(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*[\/-]\s*\d{1,2}\s*[\/-]\s*\d{2,4}|\d{1,2}\s*\/\s*\d{1,2}/g, " ");
  const re = /(?<!\d)(\d{1,2})(?:[:.](\d{2}))?\s*(ص|صباحا|الصبح|صباح|الفجر|فجر|م|مساء|مساءا|العصر|عصر|الظهر|ظهر|الليل|بالليل|ليل|المغرب)?(?!\d)/g;
  for (const m of t2.matchAll(re)) {
    let h = +m[1], mi = +(m[2] || 0); const ap = m[3] || "";
    if (h > 24 || mi > 59) continue;
    if (/ص|صباح|الصبح|فجر/.test(ap) && h === 12) h = 0;
    if (/^(م|مساء|مساءا|العصر|عصر|الليل|بالليل|ليل|المغرب)$/.test(ap) && h < 12) h += 12;
    if (/ظهر/.test(ap) && h < 6) h += 12;
    out.push({ m: h * 60 + mi, exact: !!ap || h >= 13 || h === 0 });   // بدون ص/م وأقل من 13 = ممكن صبح أو عصر
  }
  return out;
}

/** اسم من الكلام (ممكن قبله كلام زايد) → طبيب واحد بالضبط: نجرب آخر 3 كلمات ثم 2 ثم 1، وكل كلمة لازم موجودة في اسمه */
export function resolveName(name, docs, norm) {
  const toks = norm(String(name || "")).replace(/^و(?=\S{3})/, "").split(/\s+/).filter(w => w.length >= 2 && !/^(د|دكتور|دكتوره|بدل|مكان)$/.test(w)).map(w => w.replace(/^و(?=\S{3})/, ""));
  for (let k = Math.min(3, toks.length); k >= 1; k--) {
    const tk = toks.slice(-k);
    const hit = docs.filter(d => { const all = [d.name, d.fullName, ...(d.aliases || [])].filter(Boolean).map(norm).join(" | "); return tk.every(w => all.split(/[\s|–-]+/).includes(w)); });
    if (hit.length === 1) return hit[0];
    if (hit.length > 1 && k === Math.min(3, toks.length)) continue;
  }
  return null;
}
