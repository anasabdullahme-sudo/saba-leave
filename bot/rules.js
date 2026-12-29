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
const PERM_LEAVE_RE = /(استقال|استقاله|ترك\s*(العمل|الشغل|العياده|الفرع)|ما\s*عاد\s*(يداوم|تداوم|يشتغل|تشتغل|موجود|موجوده)|انته(ي|ت|اء)\s*(عقده|عقدها|العقد)|(خلص|خلصت|فسخ|فسخت|نهايه)\s*(عقده|عقدها|العقد)|نهائي|نهائيا|اخر\s*(دوام|يوم)\s*(له|لها)\s*(عندنا|معنا|في\s*البوادي)|(^|\s)(شيل|شيله|شيلها|احذف|احذفه|احذفها|امسح|امسحه|امسحها)(\s|$)|طلع\s*من\s*عندنا|طلعت\s*من\s*عندنا|انتقل\s*نهائي|انتقلت\s*نهائي)/;
export const BRANCH_RE = /(الصفا|صفا|السليمانيه|سليمانيه|الحرمين|حرمين|الزهراء|زهراء|تالا|تاله|وطنك|المروه|ام\s*السلم|فرع)/;
export const isPermanentLeave = text => PERM_LEAVE_RE.test(n(text));
const NAMED_BRANCH = /(الصفا|صفا|السليمانيه|سليمانيه|الحرمين|حرمين|الزهراء|زهراء|تالا|تاله|وطنك|المروه|ام\s*السلم)/;
// (3.7.2) «بيروح من الفرع» / «في فرع ثاني» ما فيها اسم فرع — كانت ترجّع «فرع» وينحفظ «في فرع فرع» (26/12: رامي الكيلاني)
const BR_STOP = /^(ثاني|ثانيه|اخر|اخري|غير|اليوم|بكره|بكرا|غدا|هذا|هذي|من|في|الي|علي|و|او|نهائي|نهائيا)$/;
export const branchIn = text => {
  const t = n(text), m = NAMED_BRANCH.exec(t); if (m) return m[1].replace(/^ال/, "");
  const g = /(?:^|\s)(?:ال)?فرع\s+([^\s،,.؟?!:؛()«»]{3,})/.exec(t), w = g ? g[1].replace(/^ال/, "") : "";
  return w && !BR_STOP.test(w) && !BR_STOP.test(g[1]) ? w : "";
};
/** اسم فرع حقيقي؟ («فرع» لحالها أو فاضي = لا) */
export const realBranch = b => { const x = n(b).replace(/^\s*(?:ال)?(?:فرع|سابا)\s*/, "").trim(); return x.length >= 3 && !BR_STOP.test(x) && !/^(?:ال)?فرع$/.test(x); };

// (3.7.2) ٣-ب) «فلان مو في إجازة / ليس إجازة / ما عليه إجازة / إجازته غلط / الغ إجازته» بدون يوم محدد → الإجازة المسجلة تنلغي كلها
//   (26/12: أنس قال «د هيام موجوده وماهي في اجازه» ثم «د هيام ليس اجازه» — البوت خلّى الإجازة من بكرة لين 31/12)
const NEG_W = "(?:مو|مهو|مهي|مب|موب|مش|ماهو|ماهي|ماهوب|مهوب|مانه|مانها|مانيب|ليس|ليست|ما\\s+هو|ما\\s+هي|ما\\s+كان|ما\\s+كانت)";
const VAC_W = "(?:ال)?(?:اجازه|اجازته|اجازتها|اجازات|مجاز|مجازه)";
const NO_VAC_RE = new RegExp(
  "(?:^|\\s)و?" + NEG_W + "\\s+(?:(?:هو|هي|في|علي|عليه|عليها|عنده|عندها|له|لها|فيه|ماخذ|ماخذه|اخذ|اخذت|طالع|طالعه|داخل|داخله)\\s+){0,2}ب?" + VAC_W + "(?:\\s|$)" +
  "|(?:^|\\s)و?ما\\s+(?:(?:في|فيه|علي|عليه|عليها|عنده|عندها|له|لها|اخذ|اخذت|خذ|خذت|طلع|طلعت)\\s+){1,2}(?:اي\\s+)?ب?" + VAC_W + "(?:\\s|$)" +
  "|(?:^|\\s)و?(?:مافي|مافيه|ماعليه|ماعليها|ماعنده|ماعندها|بدون)\\s+" + VAC_W + "(?:\\s|$)" +
  "|(?:^|\\s)" + VAC_W + "\\s+(?:\\S+\\s+){0,2}(?:غلط|غلطه|خطا|خطاء|مو\\s+صح|مش\\s+صح|مهي\\s+صح|ماهي\\s+صح|غير\\s+صحيحه|غير\\s+صحيح|ملغيه|ملغاه|انلغت|التغت|تلغت|الغيت|اتلغت|تكنسلت)(?:\\s|$)" +
  "|(?:^|\\s)(?:الغ|الغي|الغاء|شيل|شيلي|شل|احذف|امسح|كنسل|وقف|اوقف)\\s+(?:لي\\s+)?" + VAC_W + "(?:\\s|$)");
// يوم محدد في نفس الكلام («اليوم مو إجازة»، «مو إجازة بكرة»، «من 5 لين 8») = مو إلغاء كامل — يتعامل معه الذكاء/قاعدة «موجود اليوم»
const DAY_Q_RE = /(^|\s)(اليوم|الليله|بكره|بكرا|باكر|غدا|امس|البارح|البارحه)(\s|$)|(^|\s)(يوم\s+)?(ال)?(سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه)(\s|$)|\d|[٠-٩]|(^|\s)(من|لين|الين|لحد|حتي)\s+(يوم|تاريخ)|(^|\s)(ال)?(ثلوث|ربوع)(\s|$)|(^|\s)(بكري|هالاسبوع|هاليوم|الاسبوع|تبدا|يبدا|بتبدا|بيبدا)(\s|$)/;   // (3.8.0) + «الثلوث / بكرى / هالأسبوع / تبدا…» = يوم محدد مو إلغاء كامل
// سؤال («هيام مو في إجازة؟»، «ليش…»، «هل…») = مو نفي
const ASK_RE = /[؟?]|(^|\s)(هل|ليش|ليه|لماذا|مين|منو|وش|ايش|شو|كيف|متي|كم)(\s|$)/;
export const deniesVacation = text => { if (ASK_RE.test(n(text))) return false; const t = n(text).replace(/[؟?!.،,:؛«»()\-]/g, " ").replace(/\s+/g, " ").trim(); return !!t && NO_VAC_RE.test(t) && !DAY_Q_RE.test(t); };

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

// (3.8.0) «د هند إجازة وسيكون بديلها د ريم بنفس الشفت» / «البديل ريم» / «ريم بديلة عن هند» / «ريم تنوب عن هند» / «هند إجازة، ريم مكانها»
//   مين البديل ومين الغايب يتحدد من مكان كلمة البديل بين الاسمين. idsIn(نص) = الأطباء المكتوبين فيه بالترتيب.
const COVER_NOT = /(^|\s)(مو|مب|موب|مش|ما|ليس|مهو|مهي|بدون|رفض|رفضت|يرفض|ترفض|كان|كانت|امس|البارح)(\s|$)|(^|\s)لا\s+(تحط|تخلي|تسوي|يغطي|تغطي|تجيب|يكون|تكون)\S*/;
const ONE_DAY = /(^|\s)(اليوم|الليله|بكره|بكرا|غدا|هاليوم)\s+(بس|فقط|لحاله)(\s|$)|(^|\s)(بس|فقط)\s+(اليوم|الليله|بكره|بكرا|غدا|هاليوم)(\s|$)|(^|\s)ليوم\s+(واحد\s*)?(بس|فقط|واحد)?(\s|$)/;
const COVER_AFTER = /(?:^|\s)و?(?:ال)?(?:بديل|بديله|بدل|بداله|بداله|مكان|عوض)(?:ه|ها|هم)?\s*(?:راح|سوف|هو|هي|يكون|تكون|بيكون|بتكون|سيكون|ستكون)?(?=\s|$)/g;
const COVER_BETWEEN = /(?:^|\s)(?:بدل|بدال|بدلا\s+(?:من|عن)|بديل|بديله|بديل(?:ه)?\s+(?:عن|ل)|مكان|عوض|يغطي|تغطي|بيغطي|بتغطي|ينوب|تنوب|ياخذ|تاخذ)(?:\s+(?:عن|علي|ل|مكان|دوام|شفت|شفتات|عياده))*(?=\s|$)/;
export const coverWord = text => /(^|\s)[وفب]?(ال)?(بديل|بدل|بدال|مكان|عوض|يغطي|تغطي|بيغطي|بتغطي|ينوب|تنوب|ياخذ دوام|تاخذ دوام|ياخذ شفت|تاخذ شفت)(ه|ها|هم)?(\s|$)/.test(n(text).replace(/[،,.:؛]/g, " "));
/** تغطية لين يرجع الغايب؟ (مو سؤال، ولا نفي، ولا «اليوم بس») */
export const standingCover = text => { const t = n(text).replace(/[،,.:؛]/g, " "); return !ASK_RE.test(n(text)) && !COVER_NOT.test(t) && !ONE_DAY.test(t); };
export function coverPairs(text, idsIn) {
  const out = [];
  for (const line of String(text || "").split(/\n+/)) {
    const t = n(line).replace(/[،,.:؛]/g, " ").replace(/\s+/g, " ").trim(); if (!t || !coverWord(t)) continue;
    const all = idsIn(t); if (all.length !== 2) continue;                      // أكثر من طبيبين في السطر → ما نخمّن مين بديل مين
    let hit = null;
    for (const m of t.matchAll(COVER_AFTER)) {                                 // «… بديلها ريم» / «البديل ريم»: قبلها الغايب وبعدها البديل
      if (/^\s*(عن|ل|لل?د|علي)(\s|$)/.test(t.slice(m.index + m[0].length))) continue;   // «ريم بديلة عن هند» = البديل قبل الكلمة
      const w = m[0].trim(), own = /(بديل|بدال|مكان|عوض|بدل)(ه|ها|هم)(\s|$)/.test(w) || /^و?ال(بديل|بدل)/.test(w); if (!own) continue;
      const before = idsIn(t.slice(0, m.index)), after = idsIn(t.slice(m.index + m[0].length));
      if (before.length === 1 && after.length === 1 && before[0] !== after[0]) hit = { sub: after[0], abs: before[0], ...(/^بديله$/.test(w) ? { amb: true } : {}) };   // «أحمد بديله محمد» / «ريم بديلة هند» نفس الكتابة: اللي في الإجازة هو الغايب
      else if (before.length === 2 && !after.length) hit = { sub: before[1], abs: before[0] };   // «هند إجازة ريم مكانها»
      if (hit) break;
    }
    if (!hit) { const m = COVER_BETWEEN.exec(t); if (m) { const b = idsIn(t.slice(0, m.index)), a = idsIn(t.slice(m.index + m[0].length)); if (b.length === 1 && a.length === 1 && b[0] !== a[0]) hit = { sub: b[0], abs: a[0] }; } }
    if (hit) out.push(hit);
  }
  return out;
}

// (3.8.0) جواب «أشيله من الجدول؟»: أي كلمة إبقاء أو نفي أو تأجيل تغلب «تمام/اوكي/نعم» اللي قبلها («تمام خله»، «اوكي لا تشيله»، «نعم بس مو الحين»)
const KEEP_W = /(^|\s)(لا|لاء|خله|خلها|خليه|خليها|اتركه|اتركها|مو|مش|موب|مب|ما|بعدين|استني|انتظر|اصبر|لسا|لسي|لسه|يبقي|تبقي|بيبقي|باقي|خطا|غلط)(\s|$)/;
const YES_W = /^(نعم|ايوه|ايوا|اي|ايه|اشيله|اشيلها|شيله|شيلها|احذفه|احذفها|تمام|اوكي|ok|okay|موافق|يلا|اعتمد|صح|ابشر)(\s|$)/i;
export const saidKeep = t => KEEP_W.test(n(t).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").replace(/(^|\s)ما عاد(?=\s)/g, " ").trim());
export const saidYesRemove = t => { const x = n(t).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim(); return YES_W.test(x) && !saidKeep(x); };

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
    if (/ليل/.test(ap) && h === 12) h = 0;                                       // (3.8.0) «12 بالليل» = نص الليل (كانت تنحسب الظهر)
    else if (/^(م|مساء|مساءا|العصر|عصر|الليل|بالليل|ليل|المغرب)$/.test(ap) && h < 12 && !(/ليل/.test(ap) && h <= 4)) h += 12;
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

/* ---------- (3.8.1) صباح ولا مساء؟ مكان واحد لكل البوت ----------
   «من ٨ إلى ٤» لطبيب دوامه ٤م–١٠م كانت تنحفظ ٨ بالليل لين ٤ الفجر (الأقرب لدوامه)، حتى لو الذكاء قراها صح.
   القاعدة: المكتوب (ص/م/صباح/مساء) يغلب دايماً · طبيب ما يداوم بعد نص الليل ما ينحط له دوام فجر · ما فيه مدى معقول = null (سؤال). */
const digits = s => n(String(s || "").replace(/[٠-٩]/g, c => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[ءئؤ]/g, "")).toLowerCase();
const APW = "(صباحا|الصباح|صباح|بالصبح|الصبح|صبح|الفجر|فجرا|فجر|ص|am|مسايا|المسا|مسا|العصر|عصرا|عصر|الظهر|ظهرا|ظهر|المغرب|مغرب|العشا|بالليل|الليل|ليلا|ليل|م|pm)(?![\\p{L}])";
const HRW = "(\\d{1,2})(?:[:.](\\d{2})|\\s*و\\s*(نص\\S*|نصف|ربع))?";
const apOf = (w, h) => !w ? "" : /^(ص|am)$|صبح|صباح|فجر/.test(w) ? "am" : /ليل/.test(w) ? (h % 12 === 0 || h <= 5 ? "am" : "pm") : h % 12 === 0 && !/ظهر/.test(w) ? "" : /ظهر/.test(w) && h === 11 ? "am" : "pm";   // «١٢ م» تنكتب للظهر ولنص الليل → مو صريحة
const minOf = (mm, w) => mm ? +mm : /^نص/.test(w || "") ? 30 : w ? 15 : 0;
const noDate = t => t.replace(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*\/\s*\d{1,2}(\s*\/\s*\d{2,4})?/g, " / ");
/** كل ساعة مكتوبة ومعها كلمة وقتها → [{ m: الدقايق على 12 ساعة، ap: "am"/"pm"/"" }] */
export function hourMarks(text) {
  const out = []; for (const m of noDate(digits(text)).matchAll(new RegExp(`(?<![\\d:])${HRW}\\s*(?:${APW})?(?![\\d:])`, "gu"))) { const h = +m[1]; if (h > 24) continue; out.push({ m: (h % 12) * 60 + minOf(m[2], m[3]), ap: h > 12 && h < 24 ? "pm" : apOf(m[4], h) }); }
  return out;
}
/** الوقت المحفوظ يعارض المكتوب؟ («٨ صباح» وانحفظ 8م) */
export function markClash(min, text) { const x = ((min % 1440) + 1440) % 1440, L = hourMarks(text).filter(o => o.m === x % 720); return L.length > 0 && L.every(o => o.ap && o.ap !== (x < 720 ? "am" : "pm")); }
/** «من ٨ إلى ٤» → [{ a, b, pa, pb }] بنظام 12 ساعة مع الصريح منها */
export function hourRanges(text) {
  const re = new RegExp(`(?<![\\d:])${HRW}\\s*(?:${APW})?\\s*(?:و?(?:الى|الي|لين|الين|حتي|لحد|لغايه|ل)\\s*|[-–]\\s*)(?:الساعه\\s*)?${HRW}\\s*(?:${APW})?(?![\\d:])`, "gu"), out = [];
  for (const m of noDate(digits(text)).matchAll(re)) { const h1 = +m[1], h2 = +m[5]; if (h1 > 24 || h2 > 24) continue; out.push({ a: (h1 % 12) * 60 + minOf(m[2], m[3]), b: (h2 % 12) * 60 + minOf(m[6], m[7]), pa: h1 > 12 && h1 < 24 ? "pm" : apOf(m[4], h1), pb: h2 > 12 && h2 < 24 ? "pm" : apOf(m[8], h2) }); }
  return out;
}
/**
 * sh = شفتات الطبيب ذاك اليوم · r = { a, b, pa, pb } · now = دقيقة الحين (لو الكلام عن اليوم)
 * يرجّع { f, t } بالدقايق (t فوق 1440 = يعدّي نص الليل) أو null لو ما فيه مدى معقول
 */
export function fitHours(sh, r, { now = null } = {}) {
  const S = (sh || []).map(x => [x.s, x.e > x.s ? x.e : x.e + 1440]), night = S.some(([s, e]) => s < 420 || e > 1440), c = (x, p) => p === "am" ? [x] : p === "pm" ? [x + 720] : [x, x + 720];
  const all = [];
  for (const f of c(r.a, r.pa)) for (const t0 of c(r.b, r.pb)) for (const t of [t0, t0 + 1440]) {
    const dur = t - f; if (dur < 60 || dur > 960) continue;
    const ov = S.reduce((k, [s, e]) => k + Math.max(0, Math.min(e, t) - Math.max(s, f)), 0);
    const late = t > 1440 && !night && r.pb !== "am" && r.pa !== "pm", dawn = f < 420 && !night && r.pa !== "am" && r.pb !== "am";
    all.push({ f, t, late, dawn, over: now != null && t <= now, sc: ov * 10 - (dur - ov) * 6 - Math.max(0, dur - 720) * 40 });
  }
  const best = l => l.reduce((a, b) => !a || b.sc > a.sc ? b : a, null), ok = all.filter(x => !x.late && !x.dawn), x = best(ok.filter(x => !x.over)) || best(ok) || best(all.filter(x => !x.dawn && x.t <= 1560));   // «من ٥ إلى ١» = ٥م–١ بعد نص الليل
  return x ? { f: x.f, t: x.t } : null;
}
/** وقت الذكاء (at/until بالدقايق) + النص → المدى الصح، أو null */
export function fitPair(sh, at, until, text, o) {
  const a = at % 720, b = until % 720, L = hourRanges(text).filter(r => r.a === a && r.b === b), M = hourMarks(text), one = m => { const l = M.filter(x => x.m === m); return l.length && l.every(x => x.ap && x.ap === l[0].ap) ? l[0].ap : ""; };
  return fitHours(sh, L[0] || { a, b, pa: at >= 780 && !M.some(x => x.m === a) ? "pm" : one(a), pb: until >= 780 && !M.some(x => x.m === b) ? "pm" : one(b) }, o);
}

/* ---------- (3.8.4) اللي له بديل = غير متواجد ----------
   «ريم بدل هند اليوم بس»: ريم تاخذ شفت هند، وهند لازم تنحط «غير متواجد» — كانت تبقى متواجدة والاثنين ظاهرين بنفس الشفت.
   shifts = دوام المُغطّى ذاك اليوم · cover = اللي ياخذه البديل. يرجّع "all" (كل دوامه) أو { s, e } (الباقي له من دوامه) أو null (مو واضح — ما نغيّر عليه شي) */
export function coverRest(shifts, cover) {
  const nz = l => (l || []).filter(x => x && x.s != null && x.e != null).map(x => { const s = ((x.s % 1440) + 1440) % 1440, e = ((x.e % 1440) + 1440) % 1440; return { s, e: e > s ? e : e + 1440 }; });
  const S = nz(shifts), C = nz(cover); if (!S.length || !C.length) return null;
  let rest = [], cut = false;
  for (const x of S) {
    let L = [x];
    for (const c of C) L = L.flatMap(y => { if (c.e <= y.s || c.s >= y.e) return [y]; cut = true; return [{ s: y.s, e: c.s }, { s: c.e, e: y.e }].filter(z => z.e - z.s >= 30); });
    if (L.length > 1) return null;                                                 // نص الشفت من الوسط
    rest.push(...L);
  }
  return !cut ? null : !rest.length ? "all" : rest.length === 1 ? rest[0] : null;
}
/** كلام فعلي عن بديل (مو سؤال ولا نفي ولا شي راح) — ليوم أو لمدة */
export const coverSaid = text => { const t = n(text).replace(/[،,.:؛]/g, " "); return coverWord(text) && !ASK_RE.test(n(text)) && !COVER_NOT.test(t); };

/* ---------- (3.9.3) «آخر يوم له يوم كذا» · «إلى يوم الخميس» · دوام مقسوم بين فرعين · «مفتوحة» بدون نهاية ----------
   29/12: «إجازته المفتوحة تبدأ من الجمعة 1/1» انحفظت «لين 31/12» (الذكاء حط نهاية من عنده)،
   و«حيرجع دوامه من 1-9 الى يوم الخميس ⏎ 4-1 البوادي ⏎ 9-4 الحرمين» انحفظت «الخميس بس من 1 إلى 9».
   كلها قواعد ثابتة تشتغل بعد الذكاء. القاعدة اللي مو متأكدة ترجّع «لا شي» (يبقى فهم الذكاء مثل قبل). */
const lt = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const flat = s => n(lt(s)).replace(/[*_~«»"()\[\]]/g, " ").replace(/[،,.:؛!؟?]/g, " ").replace(/\s+/g, " ").trim();
const dPlus = (iso, k) => new Date(Date.parse(iso + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
const dWd = iso => new Date(iso + "T12:00:00Z").getUTCDay();
const WDS = { "احد": 0, "اثنين": 1, "ثلاثاء": 2, "ثلاثا": 2, "اربعاء": 3, "اربعا": 3, "خميس": 4, "جمعه": 5, "سبت": 6 };
const WDN = "احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه|سبت";
const DMX = p => `(?<${p}d>\\d{1,2})\\s*(?<${p}s>[\\/\\-])\\s*(?<${p}m>\\d{1,2})(?:\\s*[\\/\\-]\\s*\\d{2,4})?`;
// يوم مكتوب: اسم يوم (ومعه تاريخه لو انكتب: «الخميس 7/1» = التاريخ هو اللي يمشي) / اليوم / بكره / بعد بكره / تاريخ. ينحط مرة وحدة في أي نمط (خاناته بأسماء)
const WD_A = "اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه|سبت";   // «احد» لحالها = «أي أحد» مو يوم الأحد → لازم «الأحد» أو «يوم أحد»
const DAYX = `(?:(?:(?:يوم\\s+)?(?:هال|ال)?(?<wd>${WD_A})|(?:يوم\\s+(?:هال|ال)?|هال|ال)(?<wd2>احد))(?<nx>\\s+(?:القادم|الجاي|الجايه))?(?:\\s+(?:الموافق\\s+)?${DMX("a")})?|(?<td>اليوم)|(?<d2>بعد\\s+(?:بكره|بكرا|باكر|غد|غدا))|(?<d1>بكره|بكرا|باكر|غدا|الغد)|(?:يوم\\s+)?${DMX("b")})(?![\\p{L}\\d])`;
/** يوم/شهر → تاريخ: آخر مرة مرّت لو كانت قريبة (45 يوم — «كان آخر يوم له 31/12» يوم 2/1 = قبل يومين)، وإلا أول مرة جاية. «1-9» بالشرطة = ساعات مو تاريخ */
export function dmNear(d, mo, sep, today) {
  if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12) || !ISO(today)) return "";
  if (sep === "-" && d <= 12) return "";
  const y = +today.slice(0, 4), mk = Y => { const iso = `${Y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, x = new Date(iso + "T12:00:00Z"); return isNaN(x) || x.getUTCDate() !== d ? "" : iso; };
  const all = [mk(y - 1), mk(y), mk(y + 1)].filter(Boolean), past = all.filter(x => x <= today).pop() || "", next = all.find(x => x > today) || "";
  return past && (past === today || !next || (Date.parse(today) - Date.parse(past)) / 864e5 <= 45) ? past : next;
}
/** نتيجة DAYX → تاريخ. اسم يوم = أقرب واحد جاي (واليوم نفسه ينحسب)، ومع «القادم» واليوم هو نفسه = الأسبوع الجاي */
function dayAt(m, today) {
  const g = m?.groups || {};
  const wd = g.wd || g.wd2;
  if (wd) { const x = g.ad ? dmNear(+g.ad, +g.am, g.as, today) : ""; if (x) return x; const k = (WDS[wd] - dWd(today) + 7) % 7; return dPlus(today, k === 0 && g.nx ? 7 : k); }
  if (g.td) return today;
  if (g.d2) return dPlus(today, 2);
  if (g.d1) return dPlus(today, 1);
  return g.bd ? dmNear(+g.bd, +g.bm, g.bs, today) : "";
}
const LASTW = "اخر\\s+(?:يوم|دوام|شفت)(?:\\s+(?:عمل|دوام|شغل))?";
const AFTER_SPLIT = /(?:^|\s)(?:و|ثم\s+)?(?:من\s+)?(?:بعدها|بعده|بعد\s+ذلك|بعدين)(?=\s|$)/;
const QW = /(?:^|\s)(?:هل|متي|وش|ايش|اش|ليش|ليه|كيف|مين|منو|كم)(?:\s|$)/;
const DOC_T = "(?:د|دكتور|دكتوره|الدكتور|الدكتوره|طبيب|طبيبه|استشاري|استشاريه|اخصائي|اخصائيه)";
const OTHER_THING = /^(?:(?:له|لها|لهم)\s+)?(?:(?:في|علي|من)\s+|ب)?(?:ال)?(?:فتره|مناوبه|عرض|عروض|خصم|تخفيض|حمله|باقه|تسجيل|حجز|دوره|كورس|تدريب|مسائي|مسائيه|صباحي|صباحيه|مساء|صباح)(?:\s|$)/;
/**
 * «آخر يوم (عمل/دوام) له يوم كذا» → { day = آخر يوم دوام (يبقى دوام عادي)، after = أول يوم بعده }. ما فيه يوم مكتوب = null.
 * مو منها (ترجّع null): سؤال · نفي («مو آخر يوم») · ماضي («كان آخر يوم») · «آخر يوم إجازة» · «آخر يوم للعرض / في الفترة المسائية» ·
 * آخر يوم في فرع ثاني («آخر يوم لها في الحرمين الخميس») · معها «وترجع» بدون إجازة.
 */
export function lastDayIn(text, today) {
  const raw = String(text ?? ""), t = flat(raw); if (!t || !ISO(today)) return null;
  const P = new RegExp(`(^|\\s)([وف]?)${LASTW}(?=\\s|$)`, "u").exec(t); if (!P) return null;
  const ln = raw.split(/\n+/).find(l => new RegExp(LASTW, "u").test(flat(l))) ?? raw;   // السؤال في نفس سطر «آخر يوم» بس («…الخميس ⏎ مين بيغطي؟» مو سؤال عنه)
  if (/[?؟]/.test(ln) || QW.test(flat(ln))) return null;
  const tail = t.slice(P.index + P[0].length).trim(), head = t.slice(0, P.index).trim();
  if (/(?:^|\s)(?:مو|مهو|مهي|مب|موب|مش|ماهو|ماهي|ليس|ليست|ما\s+هو|ما\s+هي|ما\s+كان|ما\s+كانت|لا|كان|كانت|كانو)$/.test(head)) return null;   // نفي / ماضي
  if (/^(?:(?:له|لها|لهم|في|من|ل)\s+){0,2}(?:ال|لل|بال|ل|ب)?اجاز/.test(tail) || /اجاز\S*$/.test(head)) return null;      // آخر يوم إجازة / إجازته آخر يوم…
  const work = /اخر\s+(?:دوام|شفت)|اخر\s+يوم\s+(?:عمل|دوام|شغل)/.test(P[0]);
  if (!work && /اجاز/.test(head)) return null;                                  // «إجازتها لين الخميس آخر يوم» = نهاية إجازة، مو آخر دوام
  if (new RegExp(`(?:^|\\s)(?:الى|الي|لين|الين|لغايه|لحد|حتي)\\s+${DAYX}$`, "u").test(head)) return null;   // «… لين الخميس آخر يوم»
  if (OTHER_THING.test(tail) || new RegExp(`^لل(?!${DOC_T}(?:[\\s\\/]|$))\\S{2,}`, "u").test(tail)) return null;   // آخر يوم لشي ثاني: «للعرض» / «في الفترة المسائية»
  const cut = tail.split(AFTER_SPLIT)[0];
  let day = "", pre = cut;
  const B = new RegExp(`(?:^|\\s)[وف]?${DAYX}(?:\\s+(?:هو|هي|يكون|بيكون|حيكون|سيكون|راح\\s+يكون))?$`, "u").exec(head);   // «الخميس آخر يوم له»
  if (B && !P[2] && !/(?:^|\s)من\s+(?:يوم\s+)?\S+$/.test(head)) day = dayAt(B, today);   // «إجازة من الأحد وآخر يوم دوام لها السبت»: الأحد حق الجملة اللي قبل
  if (!day) {                                                                  // «آخر يوم عمل للدكتور فلان يوم الخميس» — أول يوم مكتوب في أول 12 كلمة، ويوقف عند «وبعدها / ومن بعدها»
    const W = cut.split(" ").slice(0, 12).join(" ");
    for (const A of W.matchAll(new RegExp(`(?:^|\\s)${DAYX}`, "gu"))) { day = dayAt(A, today); if (day) { pre = W.slice(0, A.index); break; } }
  }
  if (!day) return null;
  if (/(?:^|\s)(?:كان|كانت)(?:\s|$)/.test(pre)) return null;                    // «آخر يوم لها كان الخميس»
  const br = branchIn(pre); if (br && !/بوادي/.test(br)) return null;           // آخر يوم «في فرع ثاني» = مو طلوع من البوادي
  if (!/اجاز/.test(t) && /(?:^|\s)[وف]?(?:ح|ب|س|راح\s+|رح\s+)?(?:يرجع|ترجع|يعود|تعود|يرجعون)(?:\s|$)/.test(tail)) return null;   // «… وترجع السبت» بدون إجازة = مو واضح
  return { day, after: dPlus(day, 1) };
}
const DEL_W = /(^|\s)[وف]?(شيل|شيله|شيلها|شيلو|شيلوه|احذف|احذفه|احذفها|امسح|امسحه|امسحها|يتشال|تتشال|ينحذف|تنحذف)(\s|$)/;
/** وش يصير بعد آخر يوم؟ remove = كتب «احذفه/شيله» صريح · branch = يغطي في فرع ثاني · vacation = إجازة · away = غير متواجد. explicit = انكتب صريح (مو الافتراضي) */
export function afterLastDay(text) {
  const t = flat(text), post = t.split(AFTER_SPLIT).slice(1).join(" "), br = branchIn(post || t);
  if (DEL_W.test(t)) return { kind: "remove", label: "غير متواجد", explicit: false };
  if (br && !/بوادي/.test(br)) { const w = new RegExp(`(?:^|\\s)[بفل]?((?:ال)?${br.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=\\s|$)`, "u").exec(t); return { kind: "branch", branch: br, label: "في فرع " + (w ? w[1] : br), explicit: true }; }
  if (/اجاز/.test(post || t)) return { kind: "vacation", label: "إجازة", explicit: true };
  return { kind: "away", label: "غير متواجد", explicit: /(?:غير|مو|مش|ماهو|ماهي|ما\s+هو|ما\s+هي)\s+(?:متواجد|متواجده|موجود|موجوده)|ما\s+(?:يداوم|تداوم)/.test(t) };
}
export const saidDelete = text => DEL_W.test(flat(text));
const QUIT_RE = /(استقال|استقاله|ترك\s*(العمل|الشغل|العياده|الفرع)|ما\s*عاد\s*(يداوم|تداوم|يشتغل|تشتغل)|انته(ي|ت|اء)\s*(عقده|عقدها|العقد)|(خلص|خلصت|فسخ|فسخت|نهايه)\s*(عقده|عقدها|العقد)|نهائي|نهائيا|طلع\s*من\s*عندنا|طلعت\s*من\s*عندنا)/;
/** كلام صريح إنه ترك العمل (غير «آخر يوم» لحالها) أو طلب حذف */
export const saidQuit = text => QUIT_RE.test(flat(text)) || DEL_W.test(flat(text));
/**
 * وش نسوي بإجازات الطبيب المسجّلة لما ينقال «آخر يوم له X»؟ (vacs = إجازاته: { id, start, end })
 *   ask   = في إجازة شغّالة الحين تغطي X → معنيين، ما نخمّن
 *   move  = إجازة ما بدأت وتغطي X (مسجّلة من يوم X أو قبله) → بدايتها تتأخر لليوم التالي ونهايتها تبقى
 *   same  = مسجّلة أصلاً من اليوم التالي → تبقى مثل ما هي
 *   later = عنده إجازة تبدأ بعد كذا → الجديدة تتداخل معها: بتأكيد
 *   new   = غير كذا → سطر جديد (واللي خلصت قبل ما تنلمس)
 */
export function lastDayPlan(vacs, today, X, after) {
  const L = (vacs || []).filter(v => ISO(v.start) && (!v.end || v.end >= today)).sort((a, b) => a.start.localeCompare(b.start));
  if (L.some(v => v.start <= today && (!v.end || v.end >= X))) return { mode: "ask" };
  const cov = L.find(v => v.start > today && v.start <= X && (!v.end || v.end >= X)); if (cov) return { mode: "move", v: cov };
  const at = L.find(v => v.start === after); if (at) return { mode: "same", v: at };
  const later = L.find(v => v.start > after); if (later) return { mode: "later", v: later };
  return { mode: "new" };
}
/** «(دوامه …) إلى/لين/لغاية يوم الخميس» → تاريخ آخر يوم (الخميس نفسه داخل). عن الدوام بس — مو عن الإجازة. */
export function untilDayIn(text, today) {
  const raw = String(text ?? ""), t = flat(raw); if (!t || !ISO(today) || /اجاز/.test(t) || /[?؟]/.test(raw)) return "";
  const m = new RegExp(`(?:^|\\s)(?:الى|الي|لين|الين|لغايه|لحد|حتي)\\s+(?:نهايه\\s+)?${DAYX}`, "u").exec(t); if (!m) return "";
  const head = t.slice(0, m.index).trim();
  // «من الأحد إلى الخميس» = أيام الأسبوع (جدول ثابت) مو «لين الخميس» · «من 3/1 إلى 5/1» = مدى له بداية غير اليوم → نخليه للفهم العادي
  const F = new RegExp(`(?:^|\\s)(?:من\\s+)?${DAYX}$`, "u").exec(head), fd = F ? dayAt(F, today) : "";
  if (F && (F.groups.wd || F.groups.wd2 || (fd && fd !== today))) return "";
  // «تأجل / انتقل دوامه إلى يوم الخميس» = الخميس نفسه، مو «لين الخميس»
  if (/(?:^|\s)\S*(?:تاجل|تاجيل|اجل|اجلنا|اجلت|اجلو|ينتقل|تنتقل|انتقل|نقل|نقلنا|تحول|تحويل|حولنا|حول|يتحول|بدل)\S*(?:\s|$)/.test(head)) return "";
  return dayAt(m, today);
}
const BAW = /(^|\s)[بفل]?(?:ال)?بوادي(\s|$)/;
/**
 * دوام مقسوم بين فرعين: «4-1 البوادي ⏎ 9-4 الحرمين» → ساعات البوادي بس { a, b } بنظام 12 ساعة (دقايق)، أو null.
 * لازم سطر/جزء فيه مدى + «البوادي»، وسطر ثاني فيه مدى + فرع ثاني. «4-1» (مكتوبة من اليمين) = من 1 إلى 4.
 */
export function bawadiHours(text) {
  const parts = lt(text).split(/\n+|[،؛]|\s+و(?=\s*(?:من\s+)?(?:الساعه\s+|الساعة\s+)?\d)/).map(x => x.trim()).filter(Boolean);
  let mine = null, other = null, main = null;
  for (const p of parts) {
    const R = hourRanges(p); if (!R.length) continue;
    const f = flat(p), isB = BAW.test(f), br = isB ? "" : branchIn(p);
    if (isB && R.length === 1) mine ||= R[0]; else if (br && !/بوادي/.test(br) && R.length === 1) other ||= R[0]; else if (!isB && !br) main ||= R[0];
  }
  if (!mine || !other) return null;
  const rev = r => ({ a: r.b, b: r.a }), len = r => ((r.b - r.a) + 720) % 720 || 720;
  // الاتجاه: الفترتين لازم يتصلون (نهاية وحدة = بداية الثانية). لو ما اتصلوا بأي اتجاه → الأقصر
  const fitsMain = ([x, y]) => !!main && ((x.b === y.a && x.a === main.a && y.b === main.b) || (y.b === x.a && y.a === main.a && x.b === main.b));
  const cands = [[mine, other], [rev(mine), rev(other)], [mine, rev(other)], [rev(mine), other]].filter(([x, y]) => x.b === y.a || y.b === x.a).sort((p, q) => (fitsMain(q) - fitsMain(p)) || (len(p[0]) + len(p[1])) - (len(q[0]) + len(q[1])));
  const pick = cands[0];
  const r = pick ? pick[0] : (len(mine) <= len(rev(mine)) ? mine : rev(mine));
  return r.a === r.b ? null : { a: r.a, b: r.b };
}
/** ساعات البوادي (12 ساعة) داخل المدى اللي فهمه الذكاء [from, until] بالدقايق → { f, t } أو null */
export function bawadiFit(r, from, until) {
  if (!r || from == null || until == null) return null;
  const U = until > from ? until : until + 1440;
  for (const f of [r.a, r.a + 720, r.a + 1440]) for (const t of [r.b, r.b + 720, r.b + 1440, r.b + 2160]) if (t > f && f >= from && t <= U && !(f === from && t === U)) return { f, t };
  return null;
}
const BACK_V = "(?:ح|ب|س|راح\\s+|رح\\s+)?(?:يرجع|ترجع|يباشر|تباشر|يعود|تعود)|(?:ال)?(?:مباشره|مباشرته|مباشرتها|عوده|عودته|عودتها|رجوع|رجوعه|رجوعها)|نهايتها|نهايته|تنتهي|ينتهي|اخرها|اخره";
/** نهاية مكتوبة بالكلام؟ («لين الخميس» / «إلى 5/1» / «للاثنين» / «حترجع 10/1» / «نهايتها 9/1» / «أسبوعين») */
export function saidVacEnd(text) {
  const t = flat(text), u = t.replace(/(?:الى|الي|لين|الين|لحين|لحد|حتي)\s+(?:اشعار|اخطار)\s*اخر/g, " ");
  return new RegExp(`(?:^|\\s)(?:الى|الي|لين|الين|لغايه|لحد|حتي)\\s+(?:يوم\\s+)?(?:(?:ال)?(?:${WDN})|\\d{1,2}(?:\\s*[\\/\\-]\\s*\\d{1,2})?(?![\\d:]))`, "u").test(u)
    || new RegExp(`(?:^|\\s)(?:لل(?:${WDN})|ليوم\\s+(?:ال)?(?:${WDN}))(?:\\s|$)`, "u").test(u)
    || new RegExp(`(?:^|\\s)[وف]?(?:${BACK_V})\\s+(?:(?:يوم|في|بتاريخ)\\s+)?(?:(?:ال)?(?:${WDN})|\\d)`, "u").test(u)
    || /(?:^|\s)[ول]?(?:يومين|اسبوع|اسبوعين|شهر|شهرين)(?:\s|$)/.test(u)
    || /(?:^|\s)(?:ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)\S*\s+(?:ايام|اسابيع|اشهر|شهور)(?:\s|$)/.test(u)
    || new RegExp(`(?:^|[^\\d\\/\\-])\\d{1,3}\\s*(?:يوم|ايام|اسبوع|اسابيع|شهر|اشهر|شهور)(?=\\s|$)(?!\\s+(?:ال)?(?:${WDN}))`, "u").test(u);   // «1/1 يوم الجمعة» مو مدة
}
/**
 * «مفتوحة» ومعها نهاية مكتوبة فعلاً؟ — بالكلام (saidVacEnd) أو بتاريخ ثاني مكتوب مو حق البداية («من 1/1 - 5/1»).
 * غير كذا أي نهاية من الذكاء تنشال. start = بداية الإجازة (عشان تاريخها ما ينحسب نهاية).
 */
export function endWritten(text, start = "", today = "") {
  if (saidVacEnd(text)) return true;
  const t = flat(text), base = ISO(today) ? today : ISO(start) ? start : "";
  for (const m of t.matchAll(/(?<![\d\/\-])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d\/])/g)) {
    const before = t.slice(0, m.index);
    if (/(?:^|\s)(?:من|تبدا|يبدا|تبدي|ابتداء|اعتبارا|بدايه|بدايتها|بدايته|بتاريخ)(?:\s+من)?(?:\s+يوم)?(?:\s+(?:ال)?\S+)?\s*$/.test(before) && !/(?:الى|الي|لين|الين|لغايه|لحد|حتي)\s*(?:\S+\s*)?$/.test(before)) continue;   // تاريخ البداية
    const iso = base ? dmNear(+m[1], +m[2], "/", base) : "";
    if (!iso || !ISO(start) || iso > start) return true;                          // تاريخ قبل البداية أو هي نفسها مو نهاية
  }
  return false;
}
/**
 * كلمات اليوم النسبية في رسالة قديمة → تواريخ صريحة محسوبة من يوم كتابتها (base): «بكره» في رسالة أمس = اليوم، مو بكرة.
 * تستخدم مع «اعتمد 2» (الرسالة الأصلية من تقرير أمس).
 */
export function absDays(text, base) {
  let s = String(text ?? ""); if (!ISO(base)) return s;
  const dm = iso => `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}`, B = "(^|[\\s،,.؛:*«(])", E = "(?=$|[\\s،,.؛:*»)!؟?])";
  s = s.replace(new RegExp(`${B}بعد\\s+(?:بكره|بكرة|بكرا|غدٍ|غد|غداً|غدا)${E}`, "gu"), (_, p) => `${p}يوم ${dm(dPlus(base, 2))}`);
  s = s.replace(new RegExp(`${B}([وف]?)(?:بكره|بكرة|بكرا|باكر|غداً|غدا|الغد)${E}`, "gu"), (_, p, c) => `${p}${c}يوم ${dm(dPlus(base, 1))}`);
  s = s.replace(new RegExp(`${B}([وف]?)اليوم${E}`, "gu"), (_, p, c) => `${p}${c}يوم ${dm(base)}`);
  s = s.replace(new RegExp(`${B}((?:[وف]?يوم\\s+)?[وف]?(?:بال|لل|هال|ال|ب|ل)?(?:[أاإ]ثنين|ثلاثاء|ثلاثا|[أاإ]ربعاء|[أاإ]ربعا|خميس|جمع[ةه]|سبت)|(?:[وف]?يوم\\s+(?:ال)?|[وف]?(?:بال|لل|هال|ال))[أاإ]حد)(\\s+(?:القادم|الجاي|الجاية|الجايه))?(?!\\s*\\*?\\s*(?:الموافق\\s+)?[\\d٠-٩]{1,2}\\s*[\\/\\-])(?![\\p{L}])`, "gu"),
    (_, p, w, nx) => { const k0 = WDS[n(w).replace(/^[وف]?يوم\s+/, "").replace(/^[وف]?(?:بال|لل|هال|ال|ب|ل)?(?=(?:احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه|سبت)$)/, "")]; if (k0 == null) return _; const k = (k0 - dWd(base) + 7) % 7; return `${p}${w} ${dm(dPlus(base, k === 0 && nx ? 7 : k))}`; });
  return s;
}
