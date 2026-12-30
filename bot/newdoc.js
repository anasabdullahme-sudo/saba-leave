// (3.8.4) إعلان طبيب جديد: «ابتداء من يوم الأربعاء سوف يباشر الدكتور فلان الفلاني أخصائي … دوامه من 1 إلى 9»
// يقرا من النص نفسه (بالكود): الاسم، التخصص، القسم، يوم المباشرة، والدوام — عشان ما يعتمد على كيف قراها الذكاء:
//   كانت لو انقرت «رجوع من إجازة» يسأل «مين تقصد؟»، ولو انضاف ينزل من نفس اليوم (مو يوم مباشرته) وبغرفة وتحويلة وكشفية زميله.
// ملف مستقل: ما يقرا Firebase ولا يكتب.
import { N, specOf } from "./who.js";
import { hourRanges, fitHours } from "./rules.js";
import { telOf, normRoom } from "./phones.js";

const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const isoAdd = (iso, k) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
const wdOf = iso => new Date(iso + "T12:00:00Z").getUTCDay();
const WD = [["احد", 0], ["اثنين", 1], ["اتنين", 1], ["ثلاثا", 2], ["ثلوث", 2], ["تلات", 2], ["اربعا", 3], ["ربوع", 3], ["خميس", 4], ["جمعه", 5], ["سبت", 6]];
const wdIn = w => { const x = String(w || "").replace(/^(و|ل|ب)?(ال)?/, ""); const f = WD.find(([k]) => x.startsWith(k) && x.length <= k.length + 2); return f ? f[1] : null; };

const TITLE = /^و?(ال|بال|لل)?(د|دكتور|دكتوره|دكتورنا|طبيب|طبيبه)$/;
const VERB = /^و?(س|ب|ح|ه)?(يباشر|تباشر|ينضم|تنضم|يلتحق|تلتحق|يبدا|تبدا)(معنا|معاكم|معكم)?$|^و?(باشر|باشرت|انضم|انضمت|انضمام|التحق|التحقت|مباشره)$/;
const RANK = /^(ال)?(اخصايي|اخصاييه|اخصاي|اخصاءي|استشاري|استشاريه|طبيب|طبيبه|نايب|نايبه|مقيم|مقيمه|جراح|جراحه|اختصاصي|اختصاصيه)$/;   // بعد N(): ئ ← ي
const FILL = /^(سوف|راح|رح|تم|سيتم|انضمام|تعيين|معنا|معانا|معكم|الينا|لنا|عندنا|لدينا|لفريق|فريق|العمل|عمل|عيادات|سابا|الجديد|الجديده|جديد|جديده|الي|في|من|يوم|ابتداء|اعتبارا|بدايه|بتاريخ|تاريخ|دوام|دوامه|دوامها|الدوام|بدوام|يداوم|تداوم|ساعه|الساعه|اوقات|مواعيد|قسم|تخصص|عياده|اليوم|بكره|بكرا|غدا|باكر|بعد|وذلك|وهو|وهي|ان|شاء|الله|باذن|نرحب|نبلغكم|يسرنا|بديل|بديله|مكان|بدل|عن|لين|الين|حتي|وسيكون|سيكون|يكون|وسوف|خدمات|الخدمات|كشفيه|كشفيته|كشفيتها|الكشفيه|غرفه|غرفته|غرفتها|الغرفه|تحويله|تحويلته|تحويلتها|التحويله|هو|هي|كل|ايام|اسبوع|الاسبوع|شهر|الشهر|هذا|هذه|هذي|هاذا|فقط|بس|القادم|القادمه|الجاي|الجايه|المقبل|حاليا|الان|الحين|لمده|مده|بشكل|رسميا|نهائي|موجود|موجوده|متواجد|متواجده|نزل|نزلت|وصل|وصلت|بيجي|يجي|جا|كان|كانت|مع|او|على|علي|عليه|عليها|مره|ثاني|ثانيه|دوامات|تغير|تغيير|تغيرت|اضافه|نبي|نبغي|ابغي|عشان|لان|لانه|لانها|و)$/;
const NICE = Object.fromEntries(Object.entries({ "اخصائي": "أخصائي", "اخصائيه": "أخصائية", "اختصاصي": "أخصائي", "اختصاصيه": "أخصائية", "استشاري": "استشاري", "استشاريه": "استشارية", "اسنان": "أسنان", "الاسنان": "الأسنان", "اسره": "أسرة", "الاسره": "الأسرة", "اطفال": "أطفال", "الاطفال": "الأطفال", "انف": "أنف", "الانف": "الأنف", "اذن": "أذن", "الاذن": "الأذن", "واذن": "وأذن", "والاذن": "والأذن", "حنجره": "حنجرة", "الحنجره": "الحنجرة", "وحنجره": "وحنجرة", "والحنجره": "والحنجرة", "جراحه": "جراحة", "الجراحه": "الجراحة", "وجراحه": "وجراحة", "لثه": "لثة", "اللثه": "اللثة", "باطنه": "باطنة", "باطنيه": "باطنية", "الباطنيه": "الباطنية", "جلديه": "جلدية", "الجلديه": "الجلدية", "نفسيه": "نفسية", "النفسيه": "النفسية", "ولاده": "ولادة", "وولاده": "وولادة", "الولاده": "الولادة", "والولاده": "والولادة", "طبيبه": "طبيبة", "تغذيه": "تغذية", "بوليه": "بولية", "البوليه": "البولية", "زراعه": "زراعة" }).map(([k, v]) => [N(k), v]));
const nice = (raw, w) => NICE[w] || raw;

/** السطر → كلمات: { raw: مثل ما انكتبت، w: مبسّطة } */
const toks = line => latin(line).replace(/[ً-ْـ]/g, "").replace(/[^\p{L}\p{N}\s/:.\-–]/gu, " , ").split(/\s+/).map(raw => ({ raw: raw.replace(/^[.\-–:]+|[.\-–:]+$/g, ""), w: N(raw).replace(/\s/g, ""), cut: /[,.:\-–]$/.test(raw) || raw === "," })).filter(x => x.raw || x.cut);

/** الاسم بعد «د / الدكتور» في السطر + التخصص اللي بعده. يرجّع [{ name, spec }] */
function namesIn(line) {
  const T = toks(line), out = [];
  for (let i = 0; i < T.length; i++) {
    if (!TITLE.test(T[i].w)) continue;
    // «طبيب الأسنان» / «طبيب جديد» مو بداية اسم، إلا «الطبيب فلان»
    const name = [], spec = []; let j = i + 1;
    for (; j < T.length && name.length < 4; j++) {
      const { raw, w } = T[j]; if (!w) { if (name.length) break; continue; }
      if ((TITLE.test(w) || /^(ال)?جديده?$/.test(w)) && !name.length) continue;
      if (/\d/.test(w) || FILL.test(w) || RANK.test(w) || VERB.test(w) || TITLE.test(w) || wdIn(w) != null || (specOf(w) && name.length) || (specOf(w) && !name.length)) break;
      if (w.length < 2) break; name.push(raw); if (T[j].cut) { j++; break; }
    }
    if (!name.length) continue;
    for (let k = j; k < T.length && spec.length < 7; k++) {                        // «أخصائي طب أسنان الأسرة»
      const { raw, w } = T[k]; if (!w) { if (spec.length) break; continue; }
      const on = RANK.test(w) || !!specOf(w.replace(/^و(?=.{3})/, "")) || /^(طب|لثه|زراعه|جذور|علاج|تجميل|عصب|وعلاج|وزراعه)$/.test(w) || (spec.length && /^(و|في|عام)$/.test(w));
      if (!on || (/^(علاج|زراعه|جذور|تجميل)$/.test(w) && !spec.length)) break;
      spec.push(nice(raw, w)); if (T[k].cut) break;
    }
    while (spec.length && /^(و|في|وعلاج)$/.test(N(spec[spec.length - 1]))) spec.pop();
    out.push({ name: name.join(" "), spec: spec.join(" ") });
    i = j - 1;
  }
  return out;
}

/** يوم المباشرة المكتوب («ابتداء من يوم الأربعاء» / «يباشر الأحد 3/1» / «من بكرة») → YYYY-MM-DD أو "" */
export function startIn(text, today) {
  const S = N(latin(text).replace(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})(\s*[/\-.]\s*\d{2,4})?/g, " ت$1ش$2 ")).replace(/(^|\s)(ان شاء الله|انشاء الله|باذن الله)(?=\s|$)/g, " ").replace(/\s+/g, " ");
  // «من الأحد إلى الخميس» = أيام الدوام، مو بداية
  const DAYW = "(?:(?:يوم|اليوم)\\s+)?(?:ال)?(?:احد|اثنين|اتنين|ثلاثاء?|اربعاء?|ربوع|خميس|جمعه|سبت)", t = S.replace(new RegExp(`(^|\\s)من\\s+${DAYW}\\s+(?:الي|لين|الين|حتي|لغايه|ل)\\s*${DAYW}(?=\\s|$)`, "g"), " ");
  const near = (d, m) => { const mk = y => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, y0 = +today.slice(0, 4); if (d < 1 || d > 31 || m < 1 || m > 12) return ""; const L = [y0, y0 + 1].map(mk).filter(x => { const u = new Date(x + "T12:00:00Z"); return !Number.isNaN(+u) && u.toISOString().slice(0, 10) === x; }); return L.find(x => x >= today) || L[0] || ""; };
  const pick = seg => {
    const d = /ت(\d{1,2})ش(\d{1,2})/.exec(seg); if (d) return near(+d[1], +d[2]);
    if (/(^|\s)بعد\s+(بكره|بكرا|باكر|غدا?)(\s|$)/.test(seg)) return isoAdd(today, 2);
    if (/(^|\s)(بكره|بكرا|باكر|غدا?)(\s|$)/.test(seg)) return isoAdd(today, 1);
    const w = seg.split(" "), i = w.findIndex(x => wdIn(x) != null);
    if (i >= 0) { const k = (wdIn(w[i]) - wdOf(today) + 7) % 7; return isoAdd(today, k === 0 && /^(القادم|القادمه|الجاي|الجايه|المقبل)$/.test(w[i + 1] || "") ? 7 : k); }
    if (/(^|\s)(اليوم|الليله)(\s|$)/.test(seg)) return today;
    return "";
  };
  const A = /(?:^|\s)(?:ابتداء|اعتبارا|بدايه|بدءا|بدا|من\s+(?=يوم|تاريخ|ت\d|بكره|بكرا|غدا|باكر|اليوم|بعد))\s*(?:من)?\s*((?:\S+\s*){1,4})/.exec(t); if (A) { const x = pick(A[1].trim()); if (x) return x; }
  const V = /(?:^|\s)و?(?:س|ب|ح|ه)?(?:يباشر|تباشر|ينضم|تنضم|يبدا|تبدا|يداوم|تداوم|مباشرته|مباشرتها|المباشره|مباشره|يلتحق|تلتحق)(?=\s|$)(.{0,90})/.exec(t);
  if (V) { const x = pick(V[1].split(/\s(?:دوامه|دوامها|دوام|بدوام|الدوام|من الساعه)\s/)[0].trim()); if (x) return x; }
  const F = /(?:^|\s)من\s+((?:ال)?(?:احد|اثنين|اتنين|ثلاثاء?|اربعاء?|ربوع|خميس|سبت)(?:\s+(?:القادم|الجاي|المقبل))?)(?=\s|$)/.exec(t); if (F) return pick(F[1]);
  return "";
}

/** غرفة / تحويلة / كشفية المكتوبة في النص (رقم بس) */
export function extrasIn(text) {
  const t = N(text), g = re => { const m = re.exec(t); return m ? m[1] : ""; };
  return {
    room: g(/(?:^|\s)و?(?:ال|ب|بال)?(?:غرفه|غرفته|غرفتها)\s*(?:رقم\s*)?:?\s*(\d{1,3})(?=\s|$)/) || g(/(?:^|\s)و?(?:ال)?عياده\s+(?:رقم\s*)?(\d{1,3})(?=\s|$)/),
    ext: g(/(?:^|\s)و?(?:ال)?(?:تحويله|تحويلته|تحويلتها|تلفون|تلفونه|تلفونها|تليفون|تليفونه|تليفونها)\s*(?:رقم\s*)?:?\s*(\d{3,5})(?=\s|$)/),
    fee: g(/(?:^|\s)و?(?:ال)?(?:كشفيه|كشفيته|كشفيتها|كشف|سعر الكشف|الكشف)\s*(?:ب|بـ)?\s*:?\s*(\d{2,4})(?=\s|$)/),
  };
}

/* القسم من التخصص المكتوب: «طب أسنان الأسرة» = الأسنان (مو «طب أسرة») · «أسنان أطفال» = الأسنان · «جراحة عظام» = العظام */
const PRIO = ["dental", "orthod", "prosth", "eyes", "ent", "bone", "uro", "card", "psych", "ob", "derm", "chest", "neuro", "int", "nutr", "pt", "surg", "peds", "fam", "gp"];
export function depFor(spec, deps) {
  const K = [...new Set(N(spec).split(" ").map(w => specOf(w)).filter(Boolean))].map(k => (k === "orthod" || k === "prosth" ? "dental" : k)).sort((a, b) => PRIO.indexOf(a) - PRIO.indexOf(b)); if (!K.length) return null;
  const keyOf = p => { const L = N(p.name).split(" ").map(w => specOf(w)).filter(Boolean); return L.includes("dental") ? ["dental"] : L; };
  for (const k of K) { const p = (deps || []).find(p => keyOf(p).includes(k)); if (p) return p; }
  return null;
}

/** «فلان الفلاني» + «أخصائي طب أسنان الأسرة» → الاسم مثل ما هو مكتوب في الجدول */
export const fullName = (name, spec) => spec ? `${name} – ${spec}` : name;
/** الاسم من الذكاء ممكن يجي ومعه التخصص أو «د.» */
export function cleanName(name) {
  const [a, ...rest] = String(name || "").replace(/^\s*(ال)?(د|دكتور|دكتوره|دكتورة)\s*\.?\s+/, "").split(/\s+[–-]\s*|\s*–\s*/), w = a.trim().split(/\s+/), k = w.findIndex((x, i) => i > 0 && (RANK.test(N(x)) || (specOf(N(x)) && i >= 1)));
  return { name: (k > 0 ? w.slice(0, k) : w).join(" "), spec: k > 0 ? w.slice(k).map(x => nice(x, N(x))).join(" ") : rest.join(" ").trim() };
}

const NOT = /(^|\s)(ما|لن|لم|لا|مو|مش|ليس)\s+(راح\s+|سوف\s+)?[سبحه]?[يت](باشر|نضم|بدا)/, ASKQ = /[؟?]|(^|\s)(مين|هل|متي|وش|ايش|ليش|كيف)(\s|$)/, BACK = /اجاز|رجع|راجع|يرجع|ترجع|رجوع|عوده|عاد|عادت|غايب|غياب|بديل/;
/**
 * الرسالة إعلان طبيب جديد؟ → { name, spec, start, shifts, room, ext, fee, strong } أو null.
 * strong = فيها كلام طبيب جديد فعلاً (تخصص، أو دوامه، أو كلمة «جديد/انضم») — مو بس «د. فلان يباشر الأربعاء».
 * known(name) = الاسم لطبيب في الجدول؟ (وقتها مو جديد)
 */
export function announce(text, { today, known = () => false } = {}) {
  const t = N(text); if (!t || ASKQ.test(String(text)) || ASKQ.test(t) || NOT.test(t)) return null;
  const vs = t.split(" ").filter(w => VERB.test(w)), verb = vs.length > 0, joins = vs.some(w => !/يبدا|تبدا/.test(w));   // «يبدا» تنقال عن الدوام كثير («يبدا التغيير»، «تبدا من 5») → لحالها ما تكفي
  const fresh = /(^|\s)(ال)?(دكتور|دكتوره|طبيب|طبيبه|اخصايي|اخصاييه|استشاري|استشاريه)\s+(ال)?جديده?(\s|$)|(^|\s)(انضم|انضمت|انضمام|ينضم|تنضم|سينضم|ستنضم|تعيين)(\s|$)/.test(t);
  if (!verb && !fresh) return null;
  const L = String(text).split(/\n+/).flatMap(namesIn), uniq = []; for (const x of L) if (!uniq.some(y => N(y.name) === N(x.name))) uniq.push(x);
  if (uniq.length !== 1) return null;                                               // أكثر من طبيب (أو بدون اسم) → للذكاء
  const { name, spec } = uniq[0], cl = /(?:^|\s)ب?(?:ال)?(?:قسم|عياده|عيادات)\s+((?:\S+\s*){1,3})/.exec(t), dept = spec || (cl && cl[1].split(" ").some(w => specOf(w)) ? cl[1].split(" ").filter(w => specOf(w)).map(w => nice(w, w)).join(" ") : ""); if (N(name).length < 3 || known(name)) return null;
  if (!fresh && BACK.test(t)) return null;                                          // «يباشر بعد الإجازة» = رجوع
  const r = hourRanges(String(text))[0], h = r ? fitHours([{ s: 780, e: 1260 }], r) : null, shifts = h ? [{ s: h.f, e: h.t > 1440 ? h.t - 1440 : h.t }] : [];
  const start = startIn(text, today), more = !!dept || shifts.length > 0, full = N(name).includes(" ");
  // اسم من كلمة وحدة ممكن يكون غلطة إملائية في اسم طبيب عندنا → يحتاج دليل أكثر، وإلا سؤال «مين تقصد؟» وفيه «🆕 طبيب جديد»
  return { name, spec, dept, start, shifts, sure: !!(r && r.pa && r.pb), ...extrasIn(text), strong: full ? fresh || (more && joins) || (!!dept && !!start) : more && (fresh || (!!dept && !!start && joins)) };
}
/** «فلان» + «سوف يباشر الدكتور فلان الفلاني» → «فلان الفلاني» (الاسم كامل مثل ما انكتب) */
export function nameLike(text, w) { const k = N(w); const x = String(text || "").split(/\n+/).flatMap(namesIn).find(x => N(x.name) === k || N(x.name).startsWith(k + " ")); return x?.name || String(w || ""); }
/** التخصص المكتوب بعد اسم هذا الطبيب (لو الرسالة فيها أكثر من طبيب) */
export function specOfName(text, name) { const k = N(cleanName(name).name); if (!k) return ""; const x = String(text || "").split(/\n+/).flatMap(namesIn).find(x => N(x.name) === k || N(x.name).startsWith(k + " ") || k.startsWith(N(x.name) + " ")); return x?.spec || ""; }

const DAYN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const dayAr = iso => `${DAYN[wdOf(iso)]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** الناقص من بيانات الطبيب → «الغرفة، التحويلة» */
// (3.9.4) التلفون ثابت مع العيادة: ما ينطلب مع الطبيب. لو عيادته ما لها تلفون مسجّل → «تلفون عيادة 26»
export const missing = (d, board = null) => [!d.room && "الغرفة", d.room && !d.ext && !telOf(board, d.room) && `تلفون عيادة ${normRoom(d.room) || d.room}`, !d.fee && "الكشفية"].filter(Boolean).join("، ");
