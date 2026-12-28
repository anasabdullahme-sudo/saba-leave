// (3.8.0) القارئ الجديد لرسايل القروب — مرتّب من الأول بدل قواعد فوق قواعد:
//   ١) الذكاء يفهم المعنى (وش صار، لمين، متى) وينسخ الاسم والتخصص مثل ما انكتبوا.
//   ٢) الكود يحدد الطبيب من المكتوب + الجدول (who.js). الذكاء ما يختار طبيب.
//   ٣) الكود ما يغيّر جواب الذكاء: يفحص المستحيل بس (اسم أو وقت أو تاريخ مو مكتوب، نهاية قبل البداية…).
//   ٤) فيه شك أو تغيير كبير (إجازة، بديل، دوام) → موديل أقوى يقراها مرة ثانية. اتفقوا = ينحفظ. ما اتفقوا = سؤال.
//   ٥) البديل: ياخذ دوام الغايب لين يرجع من إجازته، وبعدها يرجع لدوامه لحاله.
// ما يحفظ شي بنفسه: يرجّع أحداث جاهزة، والحفظ والتأكد في group.js.
import { resolve, written, mentioned, N } from "./who.js";
import { altsOf, shiftsFor, weekSch, sameShifts } from "./week.js";
import { hourMarks, markClash, coverRest } from "./rules.js";
import { announce, nameLike } from "./newdoc.js";

const DAYN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const DAYK = ["احد", "اثنين", "ثلاثا", "اربعا", "خميس", "جمعه", "سبت"];
const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const wdOf = iso => new Date(iso + "T12:00:00Z").getUTCDay();
export const plus = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dmy = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";
const dayTxt = iso => `${DAYN[wdOf(iso)]} ${dmy(iso)}`;
const hm = m => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mi = m % 60; return `${h % 12 || 12}${mi ? ":" + String(mi).padStart(2, "0") : ""}${h < 12 ? "ص" : "م"}`; };
const hhmm = m => { m = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const toMin = s => { const x = /^(\d{1,2}):(\d{2})$/.exec(String(s || "").trim()); return x && +x[1] <= 24 && +x[2] < 60 ? (+x[1] % 24) * 60 + +x[2] : null; };
const shTxt = l => (l || []).map(s => `${hm(s.s)}–${hm(s.e)}`).join(" و ");
const sn = d => String(d?.name || "").split(/\s*[–-]\s*/)[0].trim();

/* =====================================================================================
   ١) تعليمات الذكاء
   ===================================================================================== */
export const KINDS = ["stop", "appointments_only", "free", "resume", "busy", "absent", "late", "leaves", "hours", "present", "vacation", "returns", "not_on_vacation", "cover", "schedule", "other_branch", "left_for_good", "new_doctor", "info"];
const PROMPT = `أنت تقرأ رسايل قروب واتساب لموظفي استقبال عيادات سابا (فرع البوادي، جدة) وتطلّع منها وش تغيّر على كل طبيب. الرسايل باللهجة السعودية والمصرية: سريعة، فيها غلطات إملائية، بدون فواصل، والترتيب ممكن يكون مقلوب.

طريقة القراءة:
1) اقرأ الجملة كاملة وافهم تركيبتها: مين الطبيب؟ وش صار له؟ متى؟ وفيه طبيب ثاني، وش علاقته؟
2) كل كلمة تتبع أقرب طبيب لها في المعنى، مو بالترتيب بس. «د احمد فاضي ود سارة وقف» = أحمد فاضي، سارة وقف. «العيون وقف» في سطر لحاله = قسم العيون، مو الطبيب اللي قبله.
3) لا تخترع: أي اسم أو وقت أو تاريخ لازم يكون مكتوب في الرسالة (أو في الرسالة المقتبسة).

لكل تغيير حدث واحد:
- who: اسم الطبيب منسوخ مثل ما انكتب بالضبط، حتى لو فيه غلطة. بدون «د/دكتور»، وبدون كلمات الحالة. فاضي لو ما انكتب اسم.
- spec: التخصص أو القسم المكتوب عنه، منسوخ («احمد اسنان» → who=احمد، spec=اسنان. «محمد الجراح» → who=محمد، spec=الجراح. «دكتور العيون» → who فاضي، spec=العيون).
- all: true لو الكلام عن القسم كله («العيون وقف»، «الاسنان مواعيد فقط»).
- id: رمز الطبيب من القائمة لو واحد بس يطابق الاسم والتخصص، وإلا فاضي. لا تخمّن بين اثنين.
- kind واحد من:
  stop = وقف الاستقبال، لا أحد يدخل له.
  appointments_only = مواعيد فقط / وقف الانتظار. «يستقبل انتظار لين 5» أو «بعد 5 مواعيد فقط» → at=17:00.
  free = فاضي، دخلوا له، حولوا له.
  resume = رجع يستقبل بعد ما كان واقف.
  busy = زحمة أو عنده انتظار (waiting = العدد). «فلان وقف عنده 10 انتظار» = stop (الانتظار هو السبب).
  absent = غير متواجد / ما بيجي / معتذر، ليوم أو يومين (حدث لكل يوم). أكثر من يومين ورا بعض = vacation. لا تكتب السبب الصحي.
  late = متأخر: at = وقت وصوله لو انكتب، أو delay = الدقايق (ساعة=60، نص ساعة=30، شوي=20).
  leaves = يطلع بدري أو يخلص الساعة at.
  hours = دوامه في يوم محدد (at → until). فترتين → shifts. لو لمدة («هالأسبوع من 1 لـ 8»، «من الأحد لين الأربعاء 9-5») حط start و end = دوام مؤقت لهذي المدة.
  present = موجود (until لو «موجود لين 8»).
  vacation = إجازة: start و end. «لين الخميس» = الخميس آخر يوم إجازة. «يباشر السبت» أو «والمباشره السبت» أو «يرجع السبت» = آخر يوم إجازة هو اللي قبله (end = الجمعة)، وحدث واحد بس بدون returns. مفتوحة أو بدون نهاية → end فاضي و open=true.
  returns = راجع من إجازته: start = يوم المباشرة.
  not_on_vacation = تصحيح إنه مو في إجازة / ألغوا إجازته.
  cover = بديل: طبيب ياخذ مكان طبيب غايب. who/spec/id = البديل، و for_who/for_spec/for_id = الغايب.
  schedule = تغيير دوامه الثابت الدائم: shifts و days (الأحد=0، الإثنين=1، الثلاثاء=2، الأربعاء=3، الخميس=4، الجمعة=5، السبت=6). «كل خميس من 9 لـ 5» = days [4]. start لو يبدأ من يوم جاي. لو أيام بأوقات مختلفة، حدث لكل مجموعة أيام.
  other_branch = يداوم في فرع ثاني في يوم محدد (branch، day).
  left_for_good = ترك الفرع نهائياً / استقال / آخر يوم له عندنا.
  new_doctor = طبيب جديد مو في القائمة. info = تغيير غرفة أو تحويلة أو كشفية (room, ext, fee).
- day: تاريخ اليوم المقصود YYYY-MM-DD لو مو اليوم. ما انذكر يوم = اليوم → اتركه فاضي.
- الأوقات HH:MM بنظام 24 ساعة. بدون ص/م: اختر الأقرب لدوام الطبيب في القائمة («من 5 لـ 9» لطبيب مسائي = 17:00 → 21:00). «12 بالليل» = 00:00، «12 الظهر» = 12:00.
- quote: الكلمات من الرسالة اللي فهمت منها هالحدث، منسوخة.

البديل (مهم):
- «د فلانة إجازة وبديلها د علان بنفس الشفت»، «وسيكون بديله»، «والبديل»، «علان مكان فلانة»، «علان بدال فلانة»، «علان يغطي عن فلانة»، «علان بياخذ شفت فلانة» = حدثين: vacation (أو absent) لفلانة + cover لعلان. لا تنس واحد منهم.
- البديل مؤقت ويخلص لحاله لما يرجع الغايب. لا تكتبه schedule أبداً. «بنفس الشفت» يعني دوام الغايب، فلا تكتب أوقات. اكتب at/until أو shifts بس لو انكتب للبديل وقت مختلف.
- cover بدون day وبدون start وبدون end: المدة تنعرف من إجازة الغايب. اكتب day بس لو انكتب إن البديل ليوم واحد محدد («علان بدل فلان اليوم بس»، «وعلان مكانه الأربعاء»).
- سؤال («مين بدل فلان؟») أو نفي («لا تحطون علان بدل فلان»، «ما فيه بديل») = مو cover.

كلام له معنى ثابت عندنا:
- «انتهى دوامه / خلص دوامه / مشى / مشت / مشيت / غادر / انصرف» = يطلع الحين (leaves بدون وقت). «ما مشى / لسى ما مشت» = ولا شي. «لا أحد يدخل لفلان نص ساعة» = late و delay=30. «فيه فلان وفلان» = present لكل واحد.
- صفة بالجمع بعد أكثر من اسم («فلان وفلان فاضيين») تنطبق عليهم كلهم. «الاسبوع القادم/الجاي» = من السبت الجاي لين الجمعة اللي بعده، و«غير متواجد الاسبوع القادم» = vacation للأسبوع كله.
- «تذكير…»: لو فيها حالة لليوم اكتبها، وإلا ولا شي.

رسالة ما تغيّر حالة طبيب → events فاضية: سؤال، تحية، كلام عن مريض أو تأمين أو سكليف أو ملف، تعليمات للموظفين، شكر.
لو كاتب الرسالة يتكلم عن نفسه («أنا اليوم من 5») فالطبيب هو كاتب الرسالة: who = اسمه المكتوب فوق.
لو الرسالة رد على رسالة مقتبسة وما فيها اسم، خذ who و spec من المقتبسة.
unsure = true بس لو الرسالة فعلاً لها معنيين مختلفين وما تقدر ترجّح. question = سؤال قصير بكلام عادي.

أمثلة (أسماء وهمية):
«فهد جلديه وقف» → [{who:"فهد", spec:"جلديه", kind:"stop"}]
«د نوف اجازه من بكره لين الخميس وسيكون بديلها د بدر بنفس الشفت» → [{who:"نوف", kind:"vacation", start:بكرة, end:الخميس}, {who:"بدر", kind:"cover", for_who:"نوف"}]
«بدر اليوم مكان نوف من ٥ الى ٩» → [{who:"بدر", kind:"cover", for_who:"نوف", day:اليوم, at:"17:00", until:"21:00"}]
«نوف فاضيه\\nالعظام وقف» → [{who:"نوف", kind:"free"}, {spec:"العظام", all:true, kind:"stop"}]
«موجوده نوف وماهي في اجازه» → [{who:"نوف", kind:"not_on_vacation"}]
«بدر بكره في فرع الصفا» → [{who:"بدر", kind:"other_branch", branch:"الصفا", day:بكرة}]
«وقف انتظار د فهد» → [{who:"فهد", kind:"appointments_only"}]
«فهد وقف عليه ٧ انتظار» → [{who:"فهد", kind:"stop"}]
«مين بديل نوف؟» → []{RULES}`;

const STR = { type: "STRING" }, INT = { type: "INTEGER" }, BOOL = { type: "BOOLEAN" };
export const SCHEMA = { type: "OBJECT", properties: { events: { type: "ARRAY", items: { type: "OBJECT", properties: {
  who: STR, spec: STR, all: BOOL, id: STR, kind: { type: "STRING", enum: KINDS }, day: STR, at: STR, until: STR,
  shifts: { type: "ARRAY", items: { type: "OBJECT", properties: { from: STR, to: STR }, required: ["from", "to"] } },
  start: STR, end: STR, open: BOOL, days: { type: "ARRAY", items: INT }, for_who: STR, for_spec: STR, for_id: STR,
  delay: INT, waiting: INT, branch: STR, room: STR, ext: STR, fee: STR, quote: STR }, required: ["who", "kind", "quote"] } }, unsure: BOOL, question: STR }, required: ["events"] };

/* =====================================================================================
   ٢) أدوات الجدول (من نسخة في الذاكرة — صفر قراءات)
   ===================================================================================== */
/** state = { board, today, iso, m } وقت الرسالة نفسها */
export function world(state) {
  const b = state.board || {}, docs = (b.departments || []).flatMap(p => (p.doctors || []).map(d => ({ ...d, dep: p.name })));
  const vacs = d => (b.vacations || []).filter(v => v.doctorId === d.id || (d.code && String(v.code) === String(d.code)));
  const st = d => state.today?.date === state.iso ? state.today?.st?.[d.id] || null : null;
  const eff = (d, iso) => d.tmp?.until && iso > d.tmp.until ? { ...d, ...(d.tmp.base || {}), alts: d.tmp.base?.alts || [], alt: d.tmp.base?.alt } : d;   // بعد ما يخلص مؤقته = دوامه الثابت
  const works = (d, iso) => { const x = eff(d, iso); return (x.workdays || []).includes(wdOf(iso)) && (shiftsFor(x, wdOf(iso)) || []).length > 0; };
  const env = {
    st, works,
    onVac: (d, iso) => vacs(d).some(v => v.start <= iso && (!v.end || v.end >= iso)),
    vacSoon: (d, iso) => vacs(d).some(v => v.start > iso && v.start <= plus(iso, 14)) || vacs(d).some(v => v.end && v.end < iso && v.end >= plus(iso, -2)),
    away: (d, iso) => (b.awayDays || []).some(x => x.doctorId === d.id && x.date === iso),
    onNow: (d, iso, m) => { const x = st(d); if (x && x.from != null && x.until != null && x.kind === "starts") return m >= x.from - 30 && m < x.until;
      const run = (day, k) => works(d, day) && !env.onVac(d, day) && shiftsFor(eff(d, day), wdOf(day)).some(s => { const e = s.e > s.s ? s.e : s.e + 1440; return m + k >= s.s - 30 && m + k < e; });
      return run(iso, 0) || (m < 360 && run(plus(iso, -1), 1440)); },
  };
  return { docs, vacs, env, eff, byId: id => docs.find(d => d.id === id) || null };
}
/** دوام البديل: أيام دوام الغايب بشفتات الغايب، وباقي أيام البديل على دوامه */
export function coverSchedule(absent, sub, W, from) {
  const X = W.eff(absent, from), Y = sub.tmp?.base ? { ...sub, ...sub.tmp.base, alts: sub.tmp.base.alts || [], alt: sub.tmp.base.alt } : sub, groups = [];
  const put = (wd, sh) => { if (!sh?.length) return; const g = groups.find(g => sameShifts(g.shifts, sh)); if (g) g.days.push(wd); else groups.push({ days: [wd], shifts: sh.map(x => ({ s: x.s, e: x.e })) }); };
  for (const wd of [6, 0, 1, 2, 3, 4]) { if ((X.workdays || []).includes(wd)) put(wd, shiftsFor(X, wd)); else if ((Y.workdays || []).includes(wd)) put(wd, shiftsFor(Y, wd)); }
  if (!groups.length) return null;
  const s = weekSch(groups); return { days: s.days, shifts: s.shifts, alts: s.alts };
}

/* =====================================================================================
   ٣) فحص المستحيل: الوقت والتاريخ مكتوبين؟
   ===================================================================================== */
const NUMW = { "واحده": 1, "وحده": 1, "ثنتين": 2, "ثلاث": 3, "ثلاثه": 3, "اربع": 4, "اربعه": 4, "خمس": 5, "خمسه": 5, "ست": 6, "سته": 6, "سبع": 7, "سبعه": 7, "ثمان": 8, "ثمانيه": 8, "ثماني": 8, "تسع": 9, "تسعه": 9, "عشر": 10, "عشره": 10, "حدعش": 11, "احدعش": 11, "احدعشر": 11, "طنعش": 12, "اثنعش": 12, "اثناعشر": 12, "اطنعش": 12 };
const numsIn = t => { const o = [...t.matchAll(/\d{1,2}/g)].map(m => +m[0]); for (const w of t.replace(/:/g, " ").split(" ")) { const k = NUMW[w] ?? NUMW[w.replace(/^(ال|لل|و|ل|ب)/, "")] ?? NUMW[w.replace(/^(وال|بال)/, "")]; if (k) o.push(k); } return o; };
export function hourSaid(min, text) {
  const h = Math.floor((((min % 1440) + 1440) % 1440) / 60) % 12, mi = min % 60, H = new Set(numsIn(N(text)).filter(x => x <= 24).map(x => x % 12));
  return H.has(h) || (mi >= 40 && H.has((h + 1) % 12) && /(^|\s)(الا|ال)\s*(ربع|ثلث)/.test(N(text)));
}
const RELD = /(^|\s)(و?(اليوم|الليله|بكره|بكرا|باكر|غدا|غد|امس|الحين|اسبوع|اسبوعين|الاسبوع|شهر|شهرين|الشهر|يوم|يومين|ايام|بعدها|بعده))(\s|$)/;
function dateSaid(iso, text, { edge = 0 } = {}) {
  const t = N(String(text).replace(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})/g, " $1 $2 ")), nums = new Set([...t.matchAll(/\d{1,2}/g)].map(m => +m[0]));
  for (let k = 0; k <= edge; k++) { const x = plus(iso, k); if (nums.has(+x.slice(8, 10)) || new RegExp(`(^|\\s)\\S{0,3}${DAYK[wdOf(x)]}\\S?(\\s|$)`).test(t)) return true; }
  return RELD.test(t);
}
/** «28/12» بدون سنة → أقرب سنة لليوم (آخر السنة: 5/1 = السنة الجاية) */
export function nearYear(iso, today) {
  if (!isISO(iso)) return "";
  const y0 = +today.slice(0, 4), T = Date.parse(today + "T12:00:00Z"), md = iso.slice(4); let best = "", bd = Infinity;
  for (const y of [y0 - 1, y0, y0 + 1]) { const x = `${y}${md}`, d = (Date.parse(x + "T12:00:00Z") - T) / 864e5; if (Number.isNaN(d)) continue; const s = d < -60 ? 1e6 - d : Math.abs(d); if (s < bd) { bd = s; best = x; } }
  return best;
}
/** اليوم هذا مكتوب بنفسه في النص؟ (اسمه، رقمه في الشهر، أو «اليوم/بكرة/بعد بكرة») — بدون تساهل */
function dayIn(iso, text, today) {
  const t = N(String(text).replace(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})(\s*[/\-.]\s*\d{2,4})?/g, " $1 ")).replace(/(^|\s)(لا|ما فيه|ما في|اي)\s+احد(\s|$)/g, " ");
  if (new RegExp(`(^|\\s)(و|ل|ب|ال|وال|لل|بال)*${DAYK[wdOf(iso)]}\\S?(\\s|$)`).test(t) && Math.abs(Date.parse(iso) - Date.parse(today)) / 864e5 <= 8) return true;
  if (new Set([...t.matchAll(/\d{1,2}/g)].map(m => +m[0])).has(+iso.slice(8, 10)) && !/^\s*$/.test(t)) return true;
  const k = Math.round((Date.parse(iso) - Date.parse(today)) / 864e5), after = /(^|\s)بعد\s*(بكره|بكرا|باكر|غد|غدا)(\s|$)/;
  if (k === 0) return /(^|\s)و?(اليوم|الليله|النهارده)(\s|$)/.test(t);
  if (k === 1) return /(^|\s)[ول]?(بكره|بكرا|باكر|غدا|غد)(\s|$)/.test(t.replace(after, " "));
  return k === 2 && after.test(t);
}
const RETW = /(^|\s)و?(ال)?(مباشره|مباشرته|مباشرتها|يباشر|تباشر|بيباشر|بتباشر|سيباشر|ستباشر|يرجع|ترجع|بيرجع|بترجع|راجع|راجعه|عودته|عودتها|العوده)\s+(.{1,40})/;
/** «والمباشره السبت» / «يرجع 5/1» → يوم المباشرة نفسه (أول يوم مطابق بعد البداية)، أو "" */
function retDay(text, start, today) {
  const t = N(String(text).replace(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})(\s*[/\-.]\s*\d{2,4})?/g, " $1ش$2 ")), m = RETW.exec(t); if (!m || /(^|\s)بعد\s+(القادم|الجاي)/.test(m[4])) return "";
  const w = m[4].split(" ").filter(x => !/^(يوم|بتاريخ|تاريخ|من|في|ان|شاء|الله|باذن|بيوم|دوامه|دوامها|العمل|الدوام)$/.test(x)).slice(0, 2).join(" ");
  const d = /^(\d{1,2})ش(\d{1,2})/.exec(w); if (d) { const x = nearYear(`${today.slice(0, 4)}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`, today); return isISO(x) && x > start ? x : ""; }
  if (/^\d/.test(w)) return "";
  for (let k = 1; k <= 8; k++) { const x = plus(start, k); if (x > today && dayIn(x, w, today)) return x; }
  return "";
}
/** الجزء اللي يتكلم عن البديل بس (من كلمة البديل أو اسمه لين ما يبدا كلام الإجازة)، range=false يشيل «من … لين …» لأنها مدة مو يوم */
function coverPart(text, sub, range = false) {
  let t = " " + N(String(text).replace(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})(\s*[/\-.]\s*\d{2,4})?/g, " $1 ")) + " ";
  const c = COVERW.exec(t), first = N(sub).split(" ")[0], si = first ? t.indexOf(first) : -1; if (!c && si < 0) return t;
  t = t.slice(!c ? si : si >= 0 && si < c.index ? si : c.index); const cut = t.slice(1).search(/\s\S*(اجازه|مجاز|مجازه)\s/); if (cut > 0) t = t.slice(0, cut + 1);
  return range ? t : t.replace(/\s(ابتداء|اعتبارا|بدايه)?\s*من\s+(يوم\s+)?(بعد\s+)?\S+(\s+\S+){0,2}?\s+و?(لين|الين|الى|الي|لغايه|حتي|لحد)\s+(يوم\s+)?\S+/g, " ").replace(/\sمن\s+(يوم\s+)?(بعد\s+)?\S+/g, " ").replace(/\s(لين|الين|الى|الي|لغايه|حتي|لحد)\s+(يوم\s+)?\S+/g, " ");
}
/** «لين الخميس» → أول خميس بعد from. معه تاريخ أو «القادم/الجاي» → "" (نتركها للقراءة) */
const UNTILW = new RegExp(`(?:^|\\s)و?(?:لين|الين|الى|الي|لغايه|حتي|لحد)\\s+(?:يوم\\s+)?(?:ال)?(${DAYK.join("|")})\\S?(?=\\s|$)(?:\\s+(\\S+))?`);
function untilDay(t, from) {
  const m = UNTILW.exec(t); if (!m || /^(ال)?(قادم|قادمه|جاي|جايه|مقبل|مقبله|ثاني|تاني|بعد|اللي|الي)|\d/.test(m[2] || "")) return "";
  for (let k = 1; k <= 7; k++) { const x = plus(from, k); if (DAYK[wdOf(x)] === m[1]) return x; } return "";
}
const noDates = t => String(t).replace(/\d{1,2}\s*[/.]\s*\d{1,2}(\s*[/.]\s*\d{2,4})?/g, " ");
/**
 * نفس المعنى ينكتب بأكثر من شكل («إجازة + راجع السبت» = «إجازة لين الجمعة»…). هنا يصير شكل واحد قبل الفحص والمقارنة،
 * عشان ما تنحسب قراءتين متفقتين «اختلاف»، ولا ينحفظ جزء من المعنى بس. (اختبار 28/12: هذا كان سبب أغلب الأخطاء)
 */
export function tidy(list, { text, quoted = "", iso, W }) {
  let L = list.map(e => ({ ...e })); const lines = String(text).split(/[\n،,.؛]+/).map(N).filter(Boolean), t = lines.join(" ");
  const who = e => N([e.who, e.spec].filter(Boolean).join(" ")) || N(e.id), mate = (a, b) => who(a) === who(b) || (!!a.id && a.id === b.id && !!N(a.who) === !!N(b.who));
  const f1 = e => N(e.who).split(" ").find(x => x.length > 2) || "";
  // الجمل اللي تخص هالحدث: حدث واحد = كل الرسالة، وإلا الاقتباس حقه بشرط ما فيه طبيب ثاني من الرسالة
  const mine = e => { if (L.every(x => mate(x, e))) return lines; const q = String(e.quote || "").split(/[\n،,.؛]+/).map(N).filter(Boolean); return L.some(x => !mate(x, e) && f1(x) && q.join(" ").includes(f1(x))) ? [] : q; };
  const NOQ = /(^|\s)و?(وقف|وقفو|وقفوا|اوقفو|ايقاف|توقيف)\s+(له\s+|لها\s+)?(ال)?انتظار(\s|$)/;
  for (const e of L) {
    if (e.open && nearYear(e.end, iso)) e.open = false;                             // انكتبت نهاية = مو مفتوحة
    // «وقف انتظار فلان» = يكمّل مواعيده · «فلان وقف عنده 10 انتظار» = وقف (الانتظار هو السبب)
    const M = e.kind === "stop" || e.kind === "busy" ? mine(e) : [];
    if (e.kind === "stop" && M.some(l => NOQ.test(l))) e.kind = "appointments_only";
    if (e.kind === "busy" && M.some(l => /(^|\s)و?(وقف|وقفت|وقفو|وقفوا|اوقفو)(\s|$)/.test(l) && !/(^|\s)(لا|ما|مو|مش|ليش|بدون|كان|كانت)\s+(\S+\s+)?[تي]?و?قف/.test(l) && !NOQ.test(l))) e.kind = "stop";
    // «يستقبل انتظار لين 6» → من 6 مواعيد فقط
    if (e.kind === "appointments_only" && !e.at && e.until && !NOQ.test(t) && /(انتظار|يستقبل|تستقبل)\s+(\S+\s+){0,2}?((لين|الين|الى|الي|لحد|حتي|لغايه)\s|ل\s*\d)/.test(t)) { e.at = e.until; e.until = ""; }
  }
  // «يستقبل انتظار لين 6 وبعدها مواعيد»: حدث «يستقبل» الزايد
  L = L.filter(e => !(["free", "resume", "present"].includes(e.kind) && /انتظار|يستقبل|تستقبل/.test(t) && L.some(x => x.kind === "appointments_only" && x.at && mate(x, e) && (e.until === x.at || (e.kind !== "present" && !/فاضي|حول|دخل|رجع/.test(t))))));
  // (3.8.4) «لين الخميس» بدون تاريخ ولا «القادم/الجاي» = أقرب خميس بعد البداية (قراءة كانت تحسبه الأسبوع اللي بعده)
  for (const e of L) if (["vacation", "absent", "hours", "cover"].includes(e.kind) && isISO(e.end)) { const x = untilDay(mine(e).join(" "), nearYear(e.start, iso) || nearYear(e.day, iso) || iso), en = nearYear(e.end, iso); if (x && x !== en && wdOf(x) === wdOf(en)) e.end = x; }
  // إجازة + يوم المباشرة = إجازة لين اليوم اللي قبله. لو الرسالة فيها أكثر من طبيب ناخذ المباشرة المكتوبة لنفس الطبيب بس
  const vac = L.filter(e => e.kind === "vacation"), subs = L.filter(e => e.kind === "cover").length, solo = vac.length > 0 && L.every(e => e.kind === "cover" || mate(e, vac[0])) && mentioned(text, W.docs).length <= 1 + subs;
  for (const e of vac) {
    const s = nearYear(e.start, iso) || nearYear(e.day, iso) || iso, r = L.find(x => x.kind === "returns" && mate(x, e)), rs = r ? nearYear(r.start || r.day, iso) : "", end = nearYear(e.end, iso);
    const back = (solo && retDay(text, s, iso)) || (rs > s ? rs : ""); if (!back) continue;
    if (r) L = L.filter(x => x !== r);
    if (!end || end === back || !dayIn(end, text, iso)) { e.end = plus(back, -1); e.open = false; }
  }
  // غياب بمدة: يوم أو يومين = حدث لكل يوم، وأكثر = إجازة
  L = L.flatMap(e => {
    if (e.kind !== "absent") return [e]; const u = nearYear(e.end, iso), s = nearYear(e.start, iso) || (u ? nearYear(e.day, iso) || iso : ""); if (!s) return [e]; if (!u || u <= s) return [{ ...e, day: e.day || s, start: "", end: "" }];
    if ((Date.parse(u) - Date.parse(s)) / 864e5 >= 2) return [{ ...e, kind: "vacation", day: "" }];
    return [{ ...e, day: s, start: "", end: "" }, { ...e, day: u, start: "", end: "" }];
  });
  return L;
}

const AMW = /(^|\s|\d)(ص|صباحا|الصبح|صباح|الصباح|الفجر|فجر|am)(\s|$)/, NOONW = /12\s*(م|ظهرا|الظهر|ظهر|pm)(\s|$)/;
const QWORD = /[؟?]|(^|\s)(مين|منو|هل|وش|ايش|ليش|كيف|متي|كم)(\s|$)/;
export const COVERW = /(^|\s)(و?(ال)?بديل(ه|ها|هم|ته|تها)?|و?بدل|و?بدال(ه|ها)?|و?مكان(ه|ها)|و?مكان|و?(س|ب|ح|ه)?[يت]غطي|و?(س|ب|ح|ه)?[يت]اخذ\s+(شفت|شفته|شفتها|دوامه|دوامها|دوام|مكان)|و?عوض)(\s|$)/;

/* =====================================================================================
   ٤) جواب الذكاء → أحداث جاهزة للحفظ
   ===================================================================================== */
const KIND_AR = { stop: "وقف استقبال", resume: "رجع يستقبل", free: "فاضي (دخلوا له)", appointments_only: "مواعيد فقط", busy: "عنده انتظار", absent_today: "غير متواجد", late: "متأخر", leaves_at: "يطلع بدري", starts_at: "دوامه", present: "موجود", vacation: "إجازة", returns: "يباشر بعد الإجازة", info_change: "تعديل بيانات", leaves_branch: "بيترك الفرع", new_doctor: "طبيب جديد", schedule_change: "دوام ثابت" };
export function describe(evs, W) {
  return (evs || []).map(e => {
    const d = W.byId(e.doctor_id), n = `د. ${d ? sn(d) : e.name || "؟"}`, on = isISO(e.date) ? ` ${dayTxt(e.date)}` : "";
    if (e.__cover && !e.__tmp) return `• ${n}: بديل د. ${sn(W.byId(e.__cover))} ${isISO(e.date) ? dayTxt(e.date) : "اليوم"} — من ${hm(e.at_min)} لين ${hm(e.until_min)}`;
    if (e.__cover) { const x = e.__tmp; return `• ${n}: بديل د. ${sn(W.byId(e.__cover))} — ${x.alts?.length ? "نفس دوامه" : shTxt(x.shifts)} من ${dayTxt(x.from)} ${x.until ? (x.until === x.from ? "(يوم واحد)" : "لين " + dayTxt(x.until)) : "لين يرجع"}`; }
    if (e.__tmp) return `• ${n}: دوام مؤقت ${shTxt(e.__tmp.shifts)} من ${dayTxt(e.__tmp.from)} لين ${dayTxt(e.__tmp.until)}`;
    if (e.__week) return `• ${n}: دوام ثابت ${(e.__week.days || []).length ? (e.__week.days || []).map(i => DAYN[i]).join("، ") + " " : ""}${shTxt(e.__week.shifts)}${e.__week.alts?.length ? " + أيام بوقت مختلف" : ""}${e.start_date ? " من " + dayTxt(e.start_date) : ""}`;
    if (e.__unvac) return `• ${n}: مو في إجازة — تنلغي إجازته`;
    if (e.__branch) return `• ${n}: في فرع ${e.__branch}${on || " اليوم"}`;
    if (e.kind === "vacation") return `• ${n}: إجازة من ${dayTxt(e.start_date)} ${e.end_date ? "لين " + dayTxt(e.end_date) : "(مفتوحة)"}`;
    if (e.kind === "returns") return `• ${n}: يباشر ${dayTxt(e.start_date)}`;
    if (e.kind === "info_change") return `• ${n}: ${[e.room && "غرفة " + e.room, e.ext && "تحويلة " + e.ext, e.fee && "كشفية " + e.fee].filter(Boolean).join(" · ")}`;
    const a = e.at_min ?? toMin(e.at_time), u = e.until_min ?? toMin(e.until_time);
    return `• ${n}: ${KIND_AR[e.kind] || e.kind}${on}${a != null ? (e.kind === "starts_at" ? " من " : " الساعة ") + hm(a) : ""}${u != null ? " لين " + hm(u) : ""}${e.waiting ? ` (${e.waiting})` : ""}`;
  });
}
/** بصمة الحدث: قراءتين لهم نفس البصمة = نفس الشي ينحفظ */
export const sigOf = e => {
  const k = e.kind, a = e.at_min ?? toMin(e.at_time), u = e.until_min ?? toMin(e.until_time), day = e.date || "", mod = x => x == null ? "" : ((x % 1440) + 1440) % 1440;
  if (e.__cover && !e.__tmp) return `cover1|${e.doctor_id}|${e.__cover}|${day}|${mod(a)}|${mod(u)}`;
  if (e.__cover) return `cover|${e.doctor_id}|${e.__cover}|${e.__tmp.until || "back"}|${JSON.stringify(e.__tmp.shifts)}|${e.__tmp.from}`;
  if (e.__tmp) return `tmp|${e.doctor_id}|${JSON.stringify(e.__tmp.shifts)}|${e.__tmp.from}|${e.__tmp.until}`;
  if (e.__week) return `week|${e.doctor_id}|${JSON.stringify([e.__week.days, e.__week.shifts, e.__week.alts || []])}|${e.start_date || ""}`;
  if (e.__unvac) return `unvac|${e.doctor_id}`;
  if (e.__branch) return `branch|${e.doctor_id}|${N(e.__branch).replace(/^(فرع|سابا)\s+/, "").replace(/^ال/, "")}|${day}`;
  if (k === "vacation") return `vac|${e.doctor_id}|${e.start_date}|${e.end_date || ""}`;
  if (k === "returns") return `ret|${e.doctor_id}|${e.start_date}`;
  if (k === "info_change") return `info|${e.doctor_id}|${e.room || ""}|${e.ext || ""}|${e.fee || ""}`;
  if (["present", "leaves_at", "starts_at"].includes(k) && (k === "leaves_at" ? a ?? u : a == null && u != null ? u : null) != null) return `until|${e.doctor_id}|${day}|${mod(k === "leaves_at" ? a ?? u : u)}`;   // «موجود لين 8» = «يطلع 8»
  return `${k}|${e.doctor_id || "x:" + N(e.name)}|${day}|${mod(a)}|${mod(u)}|${k === "late" && a == null ? e.delay_minutes || "" : ""}`;
};
const RISKY = new Set(["vacation", "returns", "not_on_vacation", "cover", "schedule", "left_for_good", "new_doctor", "info", "other_branch"]);

/** جواب الذكاء الخام → { evs, asks, doubts }: evs = أكيد · asks = الطبيب يحتمل أكثر من واحد · doubts = أسباب الشك */
export function toEvents(raw, { text, quoted = "", by = "", state, W }) {
  const { iso, m } = state, evs = [], asks = [], doubts = [], both = [text, quoted].filter(Boolean).join("\n"), src = both + "\n" + by;
  const dbt = (why, hard = true, ask = false, lean = false) => { doubts.push({ why, hard, ask, lean }); };   // lean = فاتها كلام مكتوب: لو القراءة الثانية ما فاتها، ناخذ الثانية
  const qIds = quoted ? mentioned(quoted, W.docs).map(d => d.id) : [];
  const list = tidy(Array.from(raw?.events || []).filter(e => e && KINDS.includes(e.kind)), { text, quoted, iso, W });
  const find = (e, pre = "", x = {}) => {
    const who = String(e[pre + "who"] || "").trim(), spec = String(e[pre + "spec"] || "").trim();
    if (who && !written(who, src)) return { ok: false, ids: [], how: "invented", why: `«${who}» مو مكتوب في الرسالة` };
    return resolve({ who, spec, kind: e.kind, iso, m, text: both, quoted: qIds, all: !!e.all && !pre, ...x }, W.docs, W.env);
  };
  const day = e => { const d = nearYear(e.day, iso); return d && d !== iso ? d : ""; };
  // إجازات نفس الرسالة (البديل يحتاجها)
  const vacIn = [], absIn = [], named = [];
  const order = [...list].sort((a, b) => (a.kind === "cover") - (b.kind === "cover"));
  for (const e of order) {
    const start = nearYear(e.start, iso);
    let D = day(e);
    if (D && D < iso) { if (e.kind !== "vacation") { dbt(`اليوم ${dmy(D)} فات`); continue; } }
    if (D && !dateSaid(D, both)) dbt(`تاريخ ${dmy(D)} مو مكتوب`);
    if (e.kind === "new_doctor") { const nm = String(e.who || "").trim(); if (!nm) continue; const r0 = find(e); if (r0.ok && r0.d) { dbt(`د. ${sn(r0.d)} موجود في الجدول`); } evs.push({ kind: "new_doctor", doctor_id: "", name: nm, dept: e.spec || "", days: (e.days || []).filter(x => x >= 0 && x <= 6 && x !== 5), from_time: e.at || e.shifts?.[0]?.from || "", to_time: e.until || e.shifts?.[0]?.to || "", start_date: start, room: e.room || "", __new: true }); continue; }
    // البديل: الغايب أول، وبعده البديل (نفس الاسم لأكثر من واحد → نفس قسم الغايب)
    let abs = null, absVac = null;
    if (e.kind === "cover") {
      const r = find({ ...e, kind: "vacation" }, "for_");
      const gone = vacIn.filter(v => r.ids.includes(v.id));                          // الغايب انذكر في نفس الرسالة بإجازته
      abs = r.ok && r.d ? r.d : gone.length === 1 ? W.byId(gone[0].id) : !r.ids.length && vacIn.length === 1 && !String(e.for_who || "").trim() ? W.byId(vacIn[0].id) : null;
      if (!abs) { const away = r.ids.map(W.byId).filter(d => W.env.onVac(d, iso)); if (away.length === 1) abs = away[0]; }
      if (abs) named.push([String(e.for_who || ""), abs.id]);
      if (!abs) { asks.push({ why: r.why || "ما عرفت مين الطبيب الغايب", ids: r.ids, raw: e, role: "for" }); dbt(r.why || "الغايب مو واضح", true, true); continue; }
      const off = absIn.filter(x => x.id === abs.id).map(x => x.day).sort();          // «ما بتيجي اليوم وريم مكانها» → نفس الأيام بس
      absVac = vacIn.find(v => v.id === abs.id) || (off.length ? { id: abs.id, start: off[0], end: off[off.length - 1], days: true } : null) || (() => { const v = W.vacs(abs).filter(v => (!v.end || v.end >= iso)).sort((a, b) => a.start.localeCompare(b.start))[0]; return v ? { id: abs.id, start: v.start, end: v.end || "" } : null; })();
    }
    const r = find(e, "", { day: D, start, near: abs?.dep || "", not: abs ? [abs.id] : [] });
    if (!r.ok) {
      if (r.how === "empty" && !e.spec) { dbt("ما انكتب اسم الطبيب", true, true); asks.push({ why: "ما انكتب اسم الطبيب", ids: [], raw: e }); continue; }
      dbt(r.why, r.how !== "many", true); asks.push({ why: r.why, how: r.how, ids: r.ids, raw: e, abs, absVac }); continue;
    }
    if (r.d) named.push([String(e.who || ""), r.d.id]);
    if (r.how === "typo" || r.how === "common") dbt(`الاسم «${e.who}» قريب من د. ${sn(r.d)}`, false);
    for (const id of r.ids) {
      const d = W.byId(id), x = build(e, d, { D, start, abs, absVac, iso, m, W, both, dbt });
      if (!x) continue;
      if (r.note) x.__note = `«${[e.who, e.spec].filter(Boolean).join(" ")}» = د. ${sn(d)} (${r.note})`;
      if (e.kind === "vacation") vacIn.push({ id, start: x.start_date, end: x.end_date });
      if (e.kind === "absent") absIn.push({ id, day: x.date || iso });
      evs.push(x);
    }
    if (RISKY.has(e.kind) || (e.kind === "hours" && (start || e.end))) dbt("تغيير كبير — لازم قراءة ثانية", false);
  }
  // (3.8.4) بديل ليوم واحد: المُغطّى «غير متواجد» ذاك اليوم (أو يبقى له الباقي من دوامه)
  for (const e of evs.filter(e => e.__cover && !e.__noEnd && (!e.__tmp || e.__tmp.from === e.__tmp.until))) { const x = goneFor(e, e.__tmp ? e.__tmp.from : e.date || iso, { W, iso, evs, vacIn }); if (x) evs.push(x); }
  // «لا بكره مو اليوم»: غيابه بكرة، واليوم يرجع لدوامه لو كان محطوط عليه غياب
  if (/(^|\s)و?(مو|موب|مب|مهب|مش|ليس|ليست)\s+اليوم(\s|$)/.test(N(text))) for (const id of [...new Set(evs.filter(e => (e.kind === "absent_today" && e.date > iso) || (e.kind === "vacation" && e.start_date > iso)).map(e => e.doctor_id))]) {
    for (let i = evs.length - 1; i >= 0; i--) if (evs[i].doctor_id === id && !evs[i].date && ["present", "resume", "free", "absent_today"].includes(evs[i].kind) && !evs[i].__unvac && evs[i].until_min == null) evs.splice(i, 1);
    const d = W.byId(id); if (W.env.st(d)?.kind === "absent" || (qIds.includes(id) && /غير متواجد|غايب|غياب|معتذر|ما\s?(راح\s)?[بحه]?[يت]?(جي|يجي|تجي|كون)|(مو|مش|ما\s?هو|ما\s?هي|ماهي|ماهو)\s+(موجود|متواجد)/.test(N(quoted)))) evs.push({ doctor_id: id, name: sn(d), __exact: true, __v2: true, kind: "resume" });
  }
  if (/(^|\s)و?(مو|موب|مب|مهب|مش|ليس|ليست)\s+اليوم(\s|$)/.test(N(text)) && evs.some(e => e.kind === "absent_today" && !e.date)) dbt("الرسالة تقول «مو اليوم»");
  // يوم مكتوب وما دخل في أي حدث = القراءة فاتها شي
  if (evs.length && !asks.length && !QWORD.test(N(text))) { const w = lostDay(text, evs, iso, m); if (w) dbt(`«${w}» مكتوبة وما انحسبت`, false, false, true); }
  // أيام بأوقات مختلفة لنفس الطبيب → جدول واحد
  const wk = evs.filter(e => e.__grp);
  for (const id of new Set(wk.map(e => e.doctor_id))) {
    const g = wk.filter(e => e.doctor_id === id), d = W.byId(id); if (g.length < 2) continue;
    const s = weekSch(g.map(e => ({ days: e.__grp.days.length ? e.__grp.days : d.workdays || [], shifts: e.__grp.shifts }))), keep = { ...g[0], __week: { days: s.days, shifts: s.shifts, alts: s.alts, week: true } };
    delete keep.__week.altOnly; evs.splice(evs.indexOf(g[0]), 1, keep); for (const e of g.slice(1)) evs.splice(evs.indexOf(e), 1);
  }
  // الذكاء نسى البديل؟ كلمة بديل في الرسالة وما طلع حدث بديل
  if (COVERW.test(N(text)) && !QWORD.test(N(text)) && !/[؟?]/.test(text) && list.length && !list.some(e => e.kind === "cover") && mentioned(text, W.docs).length >= 2) dbt("فيه كلمة «بديل» وما انفهم مين البديل", false, false, true);
  if (list.length && !/[؟?]/.test(text) && !QWORD.test(N(text)) && /(^|\s)و?ب?(ال)?(اجازه|اجازته|اجازتها|مجاز|مجازه)\s+(\S+\s+)?(من|اعتبارا|ابتداء|لين|الين|الى|الي|لغايه|ولغايه)\s/.test(N(text)) && !list.some(e => ["vacation", "not_on_vacation"].includes(e.kind))) dbt("فيه كلام عن مدة إجازة وما انحسبت", false, false, 2);   // 2 = لو الاثنين فاتهم → سؤال
  // (3.8.6) تردد الذكاء في الاسم بس («تقصد أحمد الزهراني ولا أحمد القرني؟») والكود حدده من التخصص أو المتواجد → مو شك. قاعدة أنس: يسأل بس لو الاثنين متواجدين
  const unsure = !!raw?.unsure && list.length > 0 && !(!asks.length && nameOnly(raw.question, text, named, W));
  if (unsure) doubts.unshift({ why: raw.question || "الرسالة تحتمل أكثر من معنى", hard: false, ask: false, lean: false });
  return { evs, asks, doubts, unsure };
}
const MEANW = /(^|\s)[ولب]?(ال)?(وقف|وقفو|يوقف|توقف|فاضي|فاضيه|زحمه|انتظار|مواعيد|موعد|موجود|موجوده|متواجد|متواجده|غايب|غايبه|غياب|اجازه|اجازته|اجازتها|مجاز|بديل|بديله|بديلها|بدل|مكان|مكانه|مكانها|يغطي|تغطي|دوام|دوامه|دوامها|شفت|يطلع|تطلع|يمشي|تمشي|متاخر|متاخره|يباشر|تباشر|يرجع|ترجع|راجع|يستقبل|تستقبل|ثابت|موقت|فرع|غرفه|تحويله|كشفيه|اليوم|بكره|بكرا|غدا|امس|الاسبوع|شهر|الساعه|متي|كم|وقت|لين|يوم|صباح|مساء)(\s|$)/;
/**
 * سؤال الذكاء عن «أي طبيب من اللي بنفس الاسم» بس، والطبيب اللي حدده الكود واحد منهم؟
 * «هند ولا ريم؟» (اسمين مختلفين)، أو «وقف ولا مواعيد؟» (معنى مو مكتوب في الرسالة) = تردد حقيقي ويبقى.
 */
function nameOnly(question, text, named, W) {
  const q = N(question).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim(); if (!q || !named.length) return false;
  const inText = new Set(N(text).split(/\s+/)); if (/\d/.test(q) || MEANW.test(q.split(" ").filter(w => !inText.has(w)).join(" "))) return false;
  const M = mentioned(question, W.docs), fits = (who, d) => { const r = resolve({ who, spec: "", kind: "stop" }, [d], W.env); return r.ok && r.d?.id === d.id; };
  if (M.length >= 2) return named.some(([who, id]) => who.trim() && M.some(d => d.id === id) && M.every(d => fits(who, d)));
  return named.length === 1 && /(^|\s)(تقصد|تقصدون|المقصود|مين|منو|اي|ايهم|اي واحد)(\s|$)/.test(q);
}

/** (3.8.4) حدث المُغطّى في يوم on: «غير متواجد»، أو باقي دوامه، أو null (إجازة/غايب من قبل، ما يداوم، أو مو واضح) */
function goneFor(e, on, { W, iso, evs = [], vacIn = [] }) {
  const d = W.byId(e.__cover); if (!d || !W.env.works(d, on) || W.env.onVac(d, on) || W.env.away(d, on) || (on === iso && W.env.st(d)?.kind === "absent")) return null;
  if (vacIn.some(v => v.id === d.id && v.start <= on && (!v.end || v.end >= on)) || evs.some(x => x.doctor_id === d.id && !x.__cover && (x.date || iso) === on && x.kind !== "vacation")) return null;
  const R = coverRest(shiftsFor(W.eff(d, on), wdOf(on)), e.__tmp ? e.__tmp.shifts : [{ s: e.at_min, e: e.until_min }]); if (!R) return null;
  const b = { doctor_id: d.id, name: sn(d), __exact: true, __v2: true, ...(on !== iso ? { date: on } : {}), __gone: e.doctor_id };
  return R === "all" ? { ...b, kind: "absent_today" } : { ...b, kind: "starts_at", at_time: hhmm(R.s), until_time: hhmm(R.e), at_min: R.s, until_min: R.e };
}
/** يوم مكتوب («بكره»، «الخميس») وما فيه حدث يستخدمه → الكلمة نفسها، أو "" */
function lostDay(text, evs, iso, m) {
  const t = N(String(text)).replace(/(^|\s)(لا|ما فيه|ما في|اي)\s+احد(?=\s|$)/g, " ").replace(/(^|\s)(مو|مب|موب|مش|ليس)\s+\S+/g, " "), T = t.split(" "), used = new Set(), wds = new Set();
  for (const e of evs) { for (const x of [e.start_date, e.end_date, e.end_date && plus(e.end_date, 1), e.__tmp?.from, e.__tmp?.until, !e.start_date && !e.__tmp ? e.date || iso : ""]) if (isISO(x)) { used.add(x); wds.add(wdOf(x)); } for (const x of [...(e.__week?.days || []), ...(e.__grp?.days || []), ...(e.days || [])]) wds.add(x); if (e.kind === "vacation" || e.__tmp) for (let x = e.start_date || e.__tmp?.from, k = 0; isISO(x) && k < 7 && x <= (e.end_date || e.__tmp?.until || plus(x, 7)); x = plus(x, 1), k++) { used.add(x); wds.add(wdOf(x)); } }
  for (let i = 0; i < T.length; i++) {
    if (/^و?(بكره|بكرا|باكر|غدا|غد)$/.test(T[i])) { const x = plus(iso, T[i - 1] === "بعد" ? 2 : 1); if (!used.has(x) && !(m < 300 && used.has(plus(x, -1)))) return T[i]; continue; }
    const k = DAYK.findIndex(w => new RegExp(`^و?(ال|لل|بال)${w}\\S?$`).test(T[i])); if (k >= 0 && !wds.has(k)) return T[i];
  }
  return "";
}
/** أيام البديل + اليوم اللي يغطيه (لو مو من أيامه) */
const withDay = (d, iso) => [...new Set([...(d.workdays || []), wdOf(iso)])].sort((a, b) => a - b);
function build(e, d, { D, start, abs, absVac, iso, m, W, both, dbt }) {
  const base = { doctor_id: d.id, name: sn(d), __exact: true, __v2: true }, wd = wdOf(D || iso);
  const mine = (W.env.works(d, D || iso) ? shiftsFor(W.eff(d, D || iso), wd) : d.shifts) || [], night = mine.some(s => s.s < 420 || (s.e > s.s ? s.e : s.e + 1440) > 1440 + 60);
  const amSaid = x => { const L = hourMarks(both).filter(o => o.m === x % 720); return L.length ? L.some(o => o.ap === "am") : AMW.test(N(both)); };   // «صباح» مكتوبة لهالساعة نفسها، مو لغيرها
  const T = v => { const x = toMin(v); if (x == null) { if (String(v || "").trim()) dbt(`وقت مو مفهوم: ${v}`); return null; } if (!hourSaid(x, both)) dbt(`الوقت ${hm(x)} مو مكتوب في الرسالة`); if (markClash(x, both)) dbt(`الرسالة كاتبة ${x < 720 ? "مساء" : "صباح"} والقراءة ${hm(x)}`); else if (x >= 60 && x < 420 && !night && !amSaid(x)) dbt(`${hm(x)} بعيد عن دوام د. ${sn(d)}`); return x; };
  const range = (a, b) => { let s = T(a), u = T(b); if (s != null && u != null) { if (s === u) { dbt("البداية والنهاية نفس الوقت"); return null; } if (u < s) u += 1440; if (u - s > 14 * 60) dbt(`دوام ${Math.round((u - s) / 60)} ساعة — طويل`); } return { s, u }; };
  const shiftsOf = () => { const L = (e.shifts?.length ? e.shifts : e.at && e.until ? [{ from: e.at, to: e.until }] : []).map(x => range(x.from, x.to)).filter(x => x && x.s != null && x.u != null); return L.map(x => ({ s: x.s, e: x.u % 1440 === 0 ? 1440 : x.u > 1440 ? x.u - 1440 : x.u })); };
  const plan = D ? { date: D } : {};
  switch (e.kind) {
    case "stop": case "free": case "resume": case "appointments_only": case "busy": {
      const a = e.at ? T(e.at) : null, late = a != null && !D && a < m - 30 && a + 720 > m && a + 720 < 1440 && !AMW.test(N(both)) ? a + 720 : a;
      return { ...base, kind: e.kind, ...plan, ...(late != null && (e.kind === "stop" || e.kind === "appointments_only") ? { at_time: hhmm(late), at_min: late } : {}), waiting: e.waiting || 0 };
    }
    case "absent": return { ...base, kind: "absent_today", ...plan };
    case "late": { const a = e.at ? T(e.at) : null; return { ...base, kind: "late", ...plan, ...(a != null ? { at_time: hhmm(a), at_min: a } : { delay_minutes: e.delay > 0 && e.delay <= 480 ? e.delay : 30 }) }; }
    case "leaves": { const a = e.at || e.until ? T(e.at || e.until) : null; if (a == null) return { ...base, kind: "leaves_at", ...plan, at_time: hhmm(m), at_min: m }; const s0 = mine[0]?.s ?? 0, u = a <= s0 && a < 420 ? a + 1440 : a; return { ...base, kind: "leaves_at", ...plan, at_time: hhmm(a), at_min: u }; }
    case "present": { const u = e.until ? T(e.until) : null, s0 = mine[0]?.s ?? 0; return { ...base, kind: "present", ...plan, ...(u != null ? { until_time: hhmm(u), until_min: u <= s0 && u < 420 ? u + 1440 : u } : {}) }; }
    case "hours": {
      const S = shiftsOf(), end = nearYear(e.end, iso);
      if (start && end && end > start) { if (!S.length) { dbt("دوام مؤقت بدون وقت"); return null; } if (!dateSaid(start, both) || !dateSaid(end, both)) dbt("تاريخ المدة مو مكتوب"); return { ...base, kind: "schedule_change", __tmp: { from: start < iso ? iso : start, until: end, shifts: S } }; }
      const dd = D || (start && start > iso ? start : "");
      if (S.length >= 2) return { ...base, kind: "schedule_change", __tmp: { days: withDay(d, dd || iso), from: dd || iso, until: dd || iso, shifts: S } };   // فترتين في يوم واحد
      if (S.length) { const u = S[0].e <= S[0].s ? S[0].e + 1440 : S[0].e; return { ...base, kind: "starts_at", ...(dd ? { date: dd } : {}), at_time: hhmm(S[0].s), until_time: hhmm(u), at_min: S[0].s, until_min: u }; }
      const a = e.at ? T(e.at) : null, u = e.until ? T(e.until) : null; if (a == null && u == null) { dbt("دوام بدون وقت"); return null; }
      return a != null ? { ...base, kind: "starts_at", ...plan, at_time: hhmm(a), at_min: a, until_min: null } : { ...base, kind: "present", ...plan, until_time: hhmm(u), until_min: u };
    }
    case "vacation": {
      let s = start || D || iso, u = e.open ? "" : nearYear(e.end, iso); if (u && u < s) { const y = `${+u.slice(0, 4) + 1}${u.slice(4)}`; if ((Date.parse(y) - Date.parse(s)) / 864e5 <= 120) u = y; else { dbt("نهاية الإجازة قبل بدايتها"); return null; } }
      if (s !== iso && !dateSaid(s, both, { edge: 0 })) dbt(`بداية الإجازة ${dmy(s)} مو مكتوبة`);
      if (u && u !== s && !dateSaid(u, both, { edge: 2 })) dbt(`نهاية الإجازة ${dmy(u)} مو مكتوبة`);
      if (u && (Date.parse(u) - Date.parse(s)) / 864e5 > 120) dbt("إجازة أطول من 4 شهور");
      if (!u && !e.open) { if (/(^|\s)(لين|الين|الى|الي|لحد|حتي|لغايه|يباشر|تباشر|يرجع|ترجع)(\s|$)/.test(N(both))) dbt("الإجازة بدون نهاية وفي الرسالة كلام عن النهاية"); }
      return { ...base, kind: "vacation", start_date: s, end_date: u, date: "" };
    }
    case "returns": { const s = start || D || iso; return { ...base, kind: "returns", start_date: s }; }
    case "not_on_vacation": return { ...base, kind: "present", __unvac: true };
    case "other_branch": { const br = String(e.branch || "").replace(/^\s*(فرع|سابا)\s+/, "").trim(); if (br.length < 3) { dbt("اسم الفرع مو مكتوب"); return null; } return { ...base, kind: "none", __branch: br, date: D || iso }; }
    case "left_for_good": return { ...base, kind: "leaves_branch", start_date: start || "" };
    case "info": { const fee = String(e.fee || "").replace(/\D/g, ""); if (!e.room && !e.ext && !fee) return null; return { ...base, kind: "info_change", room: e.room || "", ext: e.ext || "", fee }; }
    case "schedule": {
      const S = shiftsOf(), days = [...new Set((e.days || []).filter(x => x >= 0 && x <= 6 && x !== 5))].sort((a, b) => a - b);
      if (!S.length && !days.length) { dbt("تغيير دوام ثابت بدون وقت ولا أيام"); return null; }
      const some = S.length && days.length && /(^|\s)كل(\s|$)/.test(N(both)) && days.every(x => (d.workdays || []).includes(x)) && days.length < (d.workdays || []).length;   // «كل خميس من 9 لـ 5» = الخميس بس
      return { ...base, kind: "schedule_change", __grp: { days, shifts: S.length ? S : d.shifts }, __week: some ? { days, shifts: S, altOnly: true } : { days, shifts: S.length ? S : null, ...(S.length ? { alts: [] } : {}) }, start_date: start && start > iso ? start : "" };
    }
    case "cover": {
      // الذكاء أحياناً يكتب شفت الغايب نفسه، أو يحط بداية الإجازة في خانة اليوم — ما يغيّر المعنى
      const raw = (e.shifts?.length ? e.shifts : e.at || e.until ? [{ from: e.at, to: e.until }] : []).map(x => [toMin(x.from), toMin(x.to)]), md = x => x == null ? null : x % 1440;
      const lists = [abs.shifts || [], ...[0, 1, 2, 3, 4, 5, 6].map(i => shiftsFor(W.eff(abs, iso), i) || [])].map(l => l.map(h => [md(h.s), md(h.e)].join("-"))), mineS = raw.map(x => x.join("-")), part = coverPart(both, e.who);
      const all = raw.length > 0 && lists.some(l => l.length === mineS.length && l.every(x => mineS.includes(x))), none = raw.length > 0 && raw.flat().every(x => x == null || !hourSaid(x, noDates(both))), per = /(^|\s)و?(ال)?(فتره|مسايي|مسايه|مساييه|صباحي|صباحيه|مساء|مسا|عصر|صباح|ليل|ليلي)(\s|$)/.test(part);
      const his1 = all || (none && !per), sub = !his1 && none && raw.every(x => lists.flat().includes(x.join("-")));   // sub = فترة وحدة من دوام الغايب («الفترة المسائية»)
      if (!his1 && raw.some(([a, b]) => a == null || b == null)) dbt("وقت البديل ناقص");
      const S = his1 ? [] : sub ? raw.map(([a, b]) => ({ s: a, e: b || 1440 })) : shiftsOf(), td = /(^|\s)(اليوم|الليله|النهارده)(\s|$)/.test(N(e.quote || "")) && !absVac;
      const d0 = nearYear(e.day, iso), first = absVac && (absVac.start > iso ? absVac.start : iso), whole = d0 && absVac && !absVac.days && d0 === first && (!absVac.end || absVac.end > first) && !dayIn(d0, part, iso);
      const oneDay = whole ? "" : D || (d0 === iso && dayIn(iso, both, iso) ? iso : "") || (td ? iso : "") || (absVac?.days && absVac.start === absVac.end ? absVac.start : "");
      const one = (on, sh) => {                                                    // يوم واحد: فترة = «دوام اليوم»، وفترتين = دوام مؤقت لذاك اليوم
        if (sh.length === 1) { const a = sh[0].s, u = sh[0].e > sh[0].s ? sh[0].e : sh[0].e + 1440; return { ...base, kind: "starts_at", __cover: abs.id, ...(on !== iso ? { date: on } : {}), at_time: hhmm(a), until_time: hhmm(u), at_min: a, until_min: u }; }
        return { ...base, kind: "schedule_change", __cover: abs.id, __tmp: { days: withDay(d, on), shifts: sh, from: on, until: on, back: "" } };
      };
      const absent = W.env.st(abs)?.kind === "absent", dayOff = on => { const x = shiftsFor(W.eff(abs, on), wdOf(on)); return x.length ? x : abs.shifts || []; };
      if (!oneDay && !absVac && !absent) {                                         // ما له إجازة ولا يوم محدد → لين متى؟
        const c = S.length ? { shifts: S } : coverSchedule(abs, d, W, iso); if (!c?.shifts?.length) { dbt(`د. ${sn(abs)} ما له دوام مسجّل ياخذه البديل`); return null; }
        dbt(`د. ${sn(abs)} ما له إجازة مسجّلة — البديل لين متى؟`);
        return { ...base, kind: "schedule_change", __cover: abs.id, __noEnd: true, __one: S.length ? S : dayOff(iso), __tmp: { ...c, from: iso, until: iso, back: "" } };
      }
      if (oneDay || !absVac) { const on = oneDay || iso, sh = S.length ? S : dayOff(on); if (!sh.length) { dbt(`د. ${sn(abs)} ما له دوام مسجّل ياخذه البديل`); return null; } return one(on, sh); }
      const s1 = nearYear(e.start, iso), partR = coverPart(both, e.who, true), from = s1 > first && (!absVac.end || s1 <= absVac.end) && dayIn(s1, partR, iso) ? s1 : first, end = nearYear(e.end, iso);
      const sc = S.length ? { shifts: S } : coverSchedule(abs, d, W, from);
      if (!sc?.shifts?.length) { dbt(`د. ${sn(abs)} ما له دوام مسجّل ياخذه البديل`); return null; }
      const until = absVac.days ? absVac.end : end && end >= from && (!absVac.end || end < absVac.end) && dayIn(end, partR, iso) ? end : "";
      return { ...base, kind: "schedule_change", __cover: abs.id, __tmp: { ...sc, from, until, back: until ? "" : abs.id } };
    }
  }
  return null;
}

/* =====================================================================================
   ٥) القراءة كاملة
   ===================================================================================== */
export function promptFor(state, W, rules = []) {
  const t = state, list = W.docs.map(d => {
    const al = [d.fullName, ...(d.aliases || [])].filter(Boolean).slice(0, 4), v = W.vacs(d).find(v => v.start <= t.iso && (!v.end || v.end >= t.iso));
    return `${d.id} | ${d.name}${al.length ? " (" + al.join(" / ") + ")" : ""} | ${d.dep} | ${(d.workdays || []).length >= 6 ? "كل الأيام" : (d.workdays || []).map(i => DAYN[i]).join("،") || "—"} ${shTxt(d.shifts) || "—"}${altsOf(d).length ? " (أيام بوقت مختلف)" : ""}${v ? ` | في إجازة لين ${v.end ? dmy(v.end) : "إشعار آخر"}` : ""}`;
  }).join("\n");
  return PROMPT.replace("{RULES}", rules.length ? `\n\nقواعد من المسؤول (اتبعها):\n${rules.map(x => "- " + x).join("\n")}` : "") + `\n\nأطباء البوادي (id | الاسم | القسم | الدوام):\n${list}`;
}
export function userMsg({ text, quoted = "", by = "", state }) {
  const cal = Array.from({ length: 15 }, (_, i) => { const x = plus(state.iso, i); return `${DAYN[wdOf(x)]} ${x}${i === 0 ? " (اليوم)" : i === 1 ? " (بكرة)" : i === 2 ? " (بعد بكرة)" : ""}`; }).join("، ");
  return `التقويم: ${cal}\nالساعة الحين: ${hhmm(state.m)}\n${quoted ? `الرسالة المقتبسة (اللي يرد عليها): «${quoted}»\n` : ""}${by && by !== "القروب" ? `كاتب الرسالة: ${by}\n` : ""}الرسالة: «${text}»`;
}

/**
 * read(system, user, strong) → جواب الذكاء الخام أو null.
 * يرجّع null لو الذكاء ما رد (البوت يكمل بالطريقة القديمة)، وإلا:
 *  { evs: [...جاهزة للحفظ], asks: [{ why, opts:[{label, evs}] }], lines, notes, reread, why }
 */
export async function understand({ text, quoted = "", by = "", state, rules = [] }, read) {
  const W = world(state), sys = promptFor(state, W, rules), usr = userMsg({ text, quoted, by, state }), arg = { text, quoted, by, state, W };
  // (3.8.4) إعلان طبيب جديد: الرسالة نفسها هي المرجع، مهما قراها الذكاء («رجوع من إجازة»، أو ولا شي، أو على زميل بنفس الاسم الأول)
  const rs = (who, x = {}) => resolve({ who, spec: "", kind: "stop", iso: state.iso, m: state.m, text, quoted: [], ...x }, W.docs, W.env), A = announce(text, { today: state.iso, known: n => rs(n).ok }), named = A?.strong ? mentioned(text, W.docs).map(d => d.id) : [];
  const ann = r => !A?.strong || !Array.isArray(r?.events) ? r : { ...r, unsure: false, events: [...r.events.filter(e => { const x = e?.who && e.kind !== "new_doctor" ? rs(e.who, { spec: e.spec || "" }) : null; return x?.ok && x.d && named.includes(x.d.id); }), { who: A.name, spec: A.dept, kind: "new_doctor", start: A.start, quote: "" }] };
  const r1 = ann(await read(sys, usr, false)); if (!r1 || !Array.isArray(r1.events)) return null;
  const a = toEvents(r1, arg);
  const done = (evs, asks, x = {}) => ({ evs, asks, lines: describe(evs, W), notes: [...new Set(evs.map(e => e.__note).filter(Boolean))], doubts: a.doubts.map(d => d.why), ...x });
  const night = /(^|\s)و?(غدا|بكره|بكرا|باكر)(\s|$)/.test(N(text)) && state.m < 300 && !/بعد (بكره|غد)/.test(N(text));
  // «بكرة» بعد 12 بالليل: اليوم اللي بدأ ولا اللي بعده؟ ما نخمّن
  const nightAsk = (evs) => {
    const tm = plus(state.iso, 1), td = state.iso, sh = evs.filter(e => e.date === tm || e.start_date === tm || e.__tmp?.from === tm); if (!sh.length) return null;
    const mv = evs.map(e => ({ ...e, ...(e.date === tm ? { date: "" } : {}), ...(e.start_date === tm ? { start_date: td } : {}), ...(e.__tmp?.from === tm ? { __tmp: { ...e.__tmp, from: td, ...(e.__tmp.until === tm ? { until: td } : {}) } } : {}) }));
    return { why: "الرسالة بعد 12 بالليل وفيها «بكرة»", opts: [{ label: `${dayTxt(td)} (اليوم اللي بدأ): ${describe(mv, W).join(" ؛ ")}`, evs: mv }, { label: `${dayTxt(tm)}: ${describe(evs, W).join(" ؛ ")}`, evs }] };
  };
  const finish = (evs0, asks0, x) => {
    const evs = [], asks = [...asks0];
    for (const e of evs0) {
      const d = W.byId(e.doctor_id), live = d ? W.vacs(d).filter(v => !v.end || v.end >= state.iso) : [], cur = live.find(v => v.start <= state.iso), n = d ? "د. " + sn(d) : "";
      if (e.kind === "vacation" && d) {
        const v = live.find(v => v.start <= e.start_date && (!v.end || v.end >= e.start_date) || (Math.abs(Date.parse(v.start) - Date.parse(e.start_date)) / 864e5 <= 3));
        if (v && e.end_date && (v.end || "9") > e.end_date) {                       // المسجّلة أطول من اللي في الرسالة → ما نقصّرها لحالنا
          if (v.end) { asks.push({ why: `إجازة ${n} مسجّلة من قبل لين ${dayTxt(v.end)}، والرسالة تقول لين ${dayTxt(e.end_date)}`, opts: [{ label: `أقصّرها: ${n} إجازة لين ${dayTxt(e.end_date)}`, evs: [{ ...e, __set: true }] }] }); continue; }
          evs.push({ ...e, __set: true }); continue;                                // كانت مفتوحة وانعرفت نهايتها
        }
      }
      if (e.__unvac && !cur) {
        if (live.length === 1) { asks.push({ why: `${n} ما عنده إجازة اليوم، بس عنده إجازة جاية من ${dayTxt(live[0].start)}`, opts: [{ label: `ألغي إجازته الجاية (${dayTxt(live[0].start)}${live[0].end ? " لين " + dayTxt(live[0].end) : ""})`, evs: [{ ...e, __vac: live[0].start }] }] }); continue; }
        const { __unvac, ...y } = e; evs.push(y); continue;                         // ما عنده إجازة أصلاً → موجود
      }
      evs.push(e);
    } if (night && evs.length) { const q = nightAsk(evs); if (q) return done([], [q, ...asks], x); } return done(evs, asks, x); };
  if (!a.doubts.length) return finish(a.evs, []);

  // فيه شك → الموديل الأقوى يقراها من جديد (ما يشوف القراءة الأولى)
  const r2 = ann(await Promise.resolve(read(sys, usr, true)).catch(() => null)), hard1 = a.doubts.some(d => d.hard) || a.asks.length > 0, lean1 = a.doubts.some(d => d.lean);
  if (!r2 || !Array.isArray(r2.events)) {                                          // ما رد: الأكيد ينحفظ، والمشكوك فيه ينسأل
    if (!hard1 && !lean1 && !a.unsure) return finish(a.evs, [], { second: "none" });
    const own = a.doubts.find(d => d.hard && !d.ask);                              // شك على الأحداث نفسها (مو على اسم) → ما ينحفظ منها شي
    if (a.asks.length && !own) return finish(a.evs, askOf(a.asks, arg, W), { second: "none" });
    return done([], a.evs.length ? [{ why: (a.doubts.find(d => d.hard) || a.doubts.find(d => d.lean) || a.doubts[0]).why, opts: [{ label: describe(a.evs, W).join(" ؛ "), evs: a.evs }] }] : [{ why: a.doubts.find(d => d.hard)?.why || "ما فهمتها", opts: [] }], { second: "none" });
  }
  const b = toEvents(r2, arg), hard2 = b.doubts.some(d => d.hard) || b.asks.length > 0;
  const S1 = new Map(a.evs.map(e => [sigOf(e), e])), S2 = new Map(b.evs.map(e => [sigOf(e), e]));
  const same = S1.size === S2.size && [...S1.keys()].every(k => S2.has(k));
  if (same && !a.asks.length && !b.asks.length) {                                   // نفس الفهم
    const noEnd = a.evs.filter(e => e.__noEnd);                                     // بديل بدون إجازة ولا يوم: لين متى؟
    if (noEnd.length) return finish(a.evs.filter(e => !e.__noEnd), noEnd.map(e => endAsk(e, W, state)), { second: "same" });
    const soft = a.unsure && b.unsure ? { why: r2.question || r1.question || "الرسالة تحتمل أكثر من معنى" } : null, bad = a.doubts.find(d => d.hard || d.lean === 2) || soft, bad2 = b.doubts.find(d => d.hard || d.lean === 2) || soft;
    if (bad && bad2 && a.evs.length) return done([], [{ why: bad.why, opts: [{ label: describe(a.evs, W).join(" ؛ "), evs: a.evs }] }], { second: "same" });   // الاثنين عليهم نفس الشك
    return finish(a.evs, [], { second: "same" });
  }
  if (hard1 && !hard2) return finish(b.evs, [], { second: "fixed" });              // الأولى فيها خلل واضح والثانية سليمة
  if (!hard1 && hard2 && !b.unsure) return finish(a.evs, [], { second: "kept" });
  const lean2 = b.doubts.some(d => d.lean);
  if (lean1 && !lean2 && !hard1 && !hard2 && !b.unsure) return finish(b.evs, [], { second: "fixed" });   // الأولى فاتها كلام مكتوب
  if (lean2 && !lean1 && !hard1 && !hard2 && !a.unsure) return finish(a.evs, [], { second: "kept" });
  // اللي اتفقوا عليه ينحفظ، واللي اختلفوا فيه ينسأل
  const agreed = [...S1].filter(([k]) => S2.has(k)).map(([, e]) => e), d1 = [...S1].filter(([k]) => !S2.has(k)).map(([, e]) => e), d2 = [...S2].filter(([k]) => !S1.has(k)).map(([, e]) => e);
  const asks = b.asks.length ? askOf(b.asks, arg, W) : a.asks.length && !d2.length ? askOf(a.asks, arg, W) : [];
  if ((d1.length || d2.length) && !asks.length) {
    // (3.8.4) البديل مربوط بإجازة الغايب: ما ينحفظ لحاله والإجازة لسى سؤال — يمشي مع الخيار اللي يختاره
    const isV = (l, id) => l.some(e => e.kind === "vacation" && e.doctor_id === id), dep = agreed.filter(e => e.__cover && (isV(d1, e.__cover) || isV(d2, e.__cover))); for (const e of dep) agreed.splice(agreed.indexOf(e), 1);
    asks.push({ why: "قريتها مرتين وطلع لي معنيين", opts: [d1, d2].filter(l => l.length).map(l => [...l, ...dep.filter(e => isV(l, e.__cover))]).map(l => ({ label: describe(l, W).join(" ؛ "), evs: l })) });
  }
  return finish(agreed, asks, { second: "differ" });
}
const endAsk = (e, W, state) => { const abs = W.byId(e.__cover), tm = plus(state.iso, 6), mk = until => { const { __noEnd, __one, ...x } = e; if (until === state.iso && __one?.length === 1) { const { __tmp, ...y } = x, a = __one[0].s, u = __one[0].e > a ? __one[0].e : __one[0].e + 1440; return { ...y, kind: "starts_at", at_time: hhmm(a), until_time: hhmm(u), at_min: a, until_min: u }; } return { ...x, __tmp: { ...x.__tmp, until } }; };
  const one = mk(state.iso), g = goneFor(one, state.iso, { W, iso: state.iso });
  return { why: `د. ${sn(abs)} ما له إجازة مسجّلة، فما أعرف متى يخلص البديل`, opts: [{ label: `د. ${sn(W.byId(e.doctor_id))} بديل د. ${sn(abs)} اليوم بس${g?.kind === "absent_today" ? ` (د. ${sn(abs)} غير متواجد)` : ""}`, evs: [one, ...(g ? [g] : [])] }, { label: `أسبوع، لين ${dayTxt(tm)} (د. ${sn(abs)} إجازة)`, evs: [{ doctor_id: abs.id, name: sn(abs), __exact: true, __v2: true, kind: "vacation", start_date: state.iso, end_date: tm, date: "" }, mk(tm)] }] }; };
/** اسم يحتمل أكثر من طبيب → خيار لكل واحد */
function askOf(asks, arg, W) {
  return asks.map(q => {
    const opts = [];
    for (const id of (q.ids || []).slice(0, 6)) {
      const d = W.byId(id); if (!d) continue;
      const raw = q.role === "for" ? { ...q.raw, for_who: d.name.split(/\s*[–-]\s*/)[0], for_spec: "" } : { ...q.raw, who: sn(d), spec: "", all: false };
      const x = toEvents({ events: [raw] }, { ...arg, text: arg.text + "\n" + sn(d) });
      const v = x.evs.filter(e => q.role === "for" ? e.__cover === id : e.doctor_id === id);
      if (v.length) v.push(...x.evs.filter(e => e.__gone && !v.includes(e))), opts.push({ label: `${describe(v, W).join(" ؛ ")} (${d.dep})`, evs: v });
    }
    // (3.8.4) الاسم مو في الجدول → ممكن طبيب جديد
    const nm = q.role !== "for" && (q.how === "none" || q.how === "partial") ? nameLike(arg.text, String(q.raw?.who || "").trim()) : ""; if (N(nm).length >= 3 && (q.how === "none" || N(nm).includes(" "))) opts.push({ label: `🆕 طبيب جديد: د. ${nm}`, evs: [{ kind: "new_doctor", doctor_id: "", name: nm, __new: true }] });
    return { why: q.why, opts };
  });
}
