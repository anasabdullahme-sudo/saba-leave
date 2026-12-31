// (2.21.0) دوام مختلف لكل يوم — «السبت والأحد والأربعاء من ٤م-١١م / الاثنين والثلاثاء ٩ص-٦م / الخميس ١م-١٠م»
// الجدول يحفظ: shifts (الدوام الأساسي) + alts: [{ days, shifts }] (مجموعات أيام بدوام ثاني). alt = أول مجموعة (للصفحات القديمة)

const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const norm = s => latin(s).toLowerCase()
  .replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/[^\p{L}\p{N}\s:\/\-–]/gu, " ").replace(/\s+/g, " ").trim();

// مجموعات الأيام المختلفة (الجديد alts، والقديم alt)
export const altsOf = d => (d?.alts?.length ? d.alts : d?.alt?.days?.length ? [d.alt] : []).filter(g => g?.days?.length);
export const shiftsFor = (d, wd) => { const g = altsOf(d).find(g => g.days.includes(wd)); return g ? g.shifts || [] : d?.shifts || []; };
export function setAlts(t, list) {
  const L = (list || []).filter(g => g?.days?.length).map(g => ({ days: [...new Set(g.days)].sort((a, b) => a - b), shifts: g.shifts || [] }));
  if (L.length) { t.alts = L; t.alt = L[0]; } else { delete t.alts; delete t.alt; }
}
const J = x => JSON.stringify((x || []).map(y => [y.s, y.e]));
export const sameShifts = (a, b) => J(a) === J(b);

// نسخة كاملة من الأسبوع: { 6:[…], 0:[…], … } — للمقارنة والتحقق
export function weekMap(d) { const o = {}; for (const w of d?.workdays || []) o[w] = J(shiftsFor(d, w)); return o; }

// «كل خميس 9-5» وباقي الأيام زي ما هي: نشيل الأيام من كل المجموعات، ونحطها مع اللي نفس دوامها أو مجموعة جديدة
export function putDays(t, days, shifts) {
  let L = altsOf(t).map(g => ({ days: g.days.filter(x => !days.includes(x)), shifts: g.shifts }));
  if (!sameShifts(t.shifts, shifts)) {
    const g = L.find(g => sameShifts(g.shifts, shifts));
    if (g) g.days.push(...days); else L.push({ days: [...days], shifts });
  }
  setAlts(t, L);
}

/* ---------- قراءة جدول أسبوع من الكلام ---------- */
const DAYW = [["احد", 0], ["اثنين", 1], ["ثلاثاء", 2], ["ثلاثا", 2], ["اربعاء", 3], ["اربعا", 3], ["خميس", 4], ["جمعه", 5], ["سبت", 6]];
const daysIn = n => { const out = []; for (const [k, i] of DAYW) if (new RegExp("(^|[\\s:/])(يوم\\s+|ايام\\s+)?(ال|و|وال|بال|لل)?" + k + "(?=[\\s:،,]|$)").test(n) && !out.includes(i)) out.push(i); return out; };
// «من ٤ م إلى ١١ م» / «٩-٦» / «1 pm - 10 pm» → فترات (فترة أو فترتين)
const AP = "(ص|م|صباحا|صباح|الصبح|الصباح|مساء|مساءا|المساء|العصر|عصر|الظهر|ظهرا|ظهر|بالليل|الليل|ليلا|am|pm|a m|p m)";
const RANGE = new RegExp("(\\d{1,2})(?::(\\d{2}))?\\s*" + AP + "?\\s*(?:-|–|الى|الي|لين|الين|لحد|حتى|ل)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*" + AP + "?", "g");
const isPM = a => /^(م|مساء|مساءا|المساء|العصر|عصر|الظهر|ظهرا|ظهر|بالليل|الليل|ليلا|pm|p m)$/.test(a || "");
const isAM = a => /^(ص|صباحا|صباح|الصبح|الصباح|am|a m)$/.test(a || "");
function rangesIn(n) {
  const out = [];
  for (const m of n.matchAll(RANGE)) {
    const fa = m[3] || "", ta = m[6] || "";
    const h24 = (h, a, other) => { h = +h % 12; if (isPM(a)) return h + 12; if (isAM(a)) return h; if (isPM(other) && !isAM(a)) return h < 8 ? h + 12 : h; return h < 8 ? h + 12 : h; };
    let s = h24(m[1], fa, ta) * 60 + (+m[2] || 0), e = h24(m[4], ta, fa) * 60 + (+m[5] || 0);
    if (!fa && isPM(ta) && s >= e && s - 720 >= 0 && s - 720 < e) s -= 720;          // «١٠-١ م» → ١٠ص–١م
    if (!ta && e <= s && e + 720 > s) e += 720;                                     // «٥ م إلى ١٠:٣٠» = ١٠:٣٠م
    if (e > 1440) e -= 1440;
    if (s === e) continue;
    out.push({ s: s % 1440, e: e % 1440 });
  }
  return out;
}
const OFF = /(^|\s)(اجازه|اجازة|off|اوف|راحه|ما يداوم|ماتداوم|ما تداوم|مايداوم|لا يوجد دوام|بدون دوام)(\s|$)/;

const DAYRX = "(سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس)";
const dayIdx = k => DAYW.find(([x]) => x === k)[1];
const PERM = /(^|\s)(ثابت|ثابته|دائم|دائمه|دايم|دايمه|من الحين|من اليوم وطالع|ابتداء|ابتدا|اعتبارا|بدايه من|بداية من|كل اسبوع|الاسبوع الجاي|الاسبوع القادم|الاسبوع الياي|الاسبوع اللي بعده|والاسبوع الجاي|والاسبوع القادم)(\s|$)/;
const ONLYW = /(^|\s)(بس|فقط)(\s|$)/;                                     // (3.8.0) «بس من 5 إلى 7» مو مدة: ما تصير مؤقت لين الخميس
const TEMPW = /(^|\s)(هالاسبوع|هذا الاسبوع|الاسبوع هذا|مؤقت|مؤقتا|لمده)(\s|$)/;
const SKIP = /(اجاز|يغطي|تغطي|بدال|مكان|عيادته|عيادتها)/;

// التواريخ تتحوّل لـ «ت٢٤ت١١ت» قبل قراءة الأوقات (عشان «٢٤/١١ لين ٢٦/١١» ما تنقرا وقت)
const hideDates = n => n.replace(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*\d{2,4})?/g, " ت$1ت$2ت ");
const isoAdd = (iso, k) => { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
function mkDate(today, wd) {
  const plus = k => { const x = new Date(today + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  return {
    plus,
    dm: (d, mo) => { d = +d; mo = +mo; if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return null; let y = +today.slice(0, 4), iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; if (iso < plus(-60)) iso = `${y + 1}${iso.slice(4)}`; else if (`${y - 1}${iso.slice(4)}` >= plus(-60)) iso = `${y - 1}${iso.slice(4)}`; return iso; },   // (3.8.0) «28/12» مكتوبة في أول يناير = اللي راحت، مو بعد سنة
    day: (k, next) => { const i = dayIdx(k); let k2 = (i - wd + 7) % 7; if (next && !k2) k2 = 7; return plus(k2); },
    thu: () => plus((4 - wd + 7) % 7),                                   // نهاية الأسبوع (الخميس)
    sat: () => plus(((6 - wd + 7) % 7) || 7),                             // السبت الجاي
  };
}
// تاريخ من كلمة: «بكرة» «اليوم» «السبت» «السبت الجاي» «ت28ت11ت»
function whenOf(tok, D) {
  let m;
  if ((m = /^ت(\d{1,2})ت(\d{1,2})ت/.exec(tok))) return D.dm(m[1], m[2]);
  if (/^(بكره|بكرا|غدا|باكر)/.test(tok)) return D.plus(1);
  if (/^(اليوم|الحين)/.test(tok)) return D.plus(0);
  if (/^(نهايه|اخر)\s+(ال)?اسبوع/.test(tok)) return D.thu();
  if ((m = new RegExp("^(يوم\\s+)?(ال)?" + DAYRX + "(\\s+(الجاي|القادم|الياي|الجايه|القادمه))?").exec(tok))) return D.day(m[3], !!m[4]);
  return null;
}
const WHEN = "(ت\\d{1,2}ت\\d{1,2}ت|بكره|بكرا|غدا|باكر|اليوم|الحين|(?:نهايه|اخر)\\s+(?:ال)?اسبوع|(?:يوم\\s+)?(?:ال)?" + DAYRX + "(?:\\s+(?:الجاي|القادم|الياي|الجايه|القادمه))?)";
const FROMX = new RegExp("(?:^|\\s)[وف]?(?:من|ابتداء من|ابتداء|ابتدا من|اعتبارا من|بدايه من|بداية من|يبدا|تبدا|يباشر|تباشر)\\s+" + WHEN);
const UNTILX = new RegExp("(?:^|\\s)(?:لين|الين|الى|الي|حتى|لحد|ل)\\s+" + WHEN);

// يوم البداية: «٢٨/١١» أو «ابتداء من السبت» / «من يوم السبت» / «من الأسبوع الجاي»
export function startOf(text, today, wdToday) {
  const n = hideDates(norm(text)), D = mkDate(today, wdToday);
  const f = FROMX.exec(n); if (f) {
    // (3.9.5) «من السبت 16/1» → التاريخ المكتوب بعد اليوم، مو أقرب سبت (كان الجدول يبدأ قبل موعده بأسبوعين)
    const dt = /^ت/.test(f[1]) ? null : /^\s*(?:الموافق\s+|بتاريخ\s+|تاريخ\s+)?ت(\d{1,2})ت(\d{1,2})ت/.exec(n.slice(f.index + f[0].length));
    //   بس لو التاريخ يوافق نفس اليوم المكتوب (16/1 = سبت) — غير كذا مثل قبل
    const dx = dt ? D.dm(dt[1], dt[2]) : null, wx = whenOf(f[1], D), same = dx && wx && new Date(dx + "T12:00:00Z").getUTCDay() === new Date(wx + "T12:00:00Z").getUTCDay();
    const x = same ? dx : wx; if (x) return x; }
  // (3.9.5) «لين 15/1» نهاية مو بداية — ما ينقرا تاريخها بداية
  const d = /ت(\d{1,2})ت(\d{1,2})ت/.exec(n.replace(/(^|\s)(?:لين|الين|الي|حتي|لغايه|لحد)\s+(?:تاريخ\s+|يوم\s+)?(?:(?:ال)?(?:سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه)\s+(?:الموافق\s+)?)?ت\d{1,2}ت\d{1,2}ت/g, " "));   // + «لين الخميس 7/1» if (d) { const x = D.dm(d[1], d[2]); if (x) return x; }
  if (/(^|\s)(و)?(من\s+)?(ال)?اسبوع\s+(الجاي|القادم|الياي|اللي بعده)/.test(n.replace(/(^|\s)(نهايه|اخر)\s+(ال)?اسبوع\s+(الجاي|القادم|الياي|الجايه|القادمه)/g, " "))) return D.sat();   // «لين نهاية الأسبوع الجاي» نهاية مو بداية
  if (/(^|\s)(بكره|بكرا|غدا|باكر)(\s|$)/.test(n)) return D.plus(1);
  return null;
}

const unhide = x => String(x || "").replace(/\s?ت(\d{1,2})ت(\d{1,2})ت\s?/g, " $1/$2 ");
const THEN1 = /(?:^|\s)[وف]?(?:بعدها|بعد ذلك|بعدين|بعد الاجازه|بعد اجازتها|بعد اجازته|من بعدها|ثم)(?=\s|$)/;
const MARKG = new RegExp("(?:^|\\s)([وف])?(?:من|ابتداء من|ابتداء|ابتدا من|اعتبارا من|بدايه من|بداية من)\\s+(?:" + WHEN + "|(?:ال)?اسبوع\\s+(?:الجاي|القادم|الياي|اللي بعده))", "g");
/** اللي قبل سطور الجدول: نبدأ من آخر «وبعدها …» أو «ومن السبت …» (بدون واو → من أول سطرها) */
function durCut(pre) {
  let cut = 0; const sp = m => m.index + (/^\s/.test(m[0]) ? 1 : 0);
  for (const m of pre.matchAll(new RegExp(THEN1.source, "g"))) cut = Math.max(cut, sp(m));
  for (const m of pre.matchAll(MARKG)) { const i = sp(m); cut = Math.max(cut, m[1] ? i : pre.lastIndexOf("\n", i) + 1); }
  return pre.slice(cut);
}
/* (2.21.1) رسالة فيها لطبيب واحد: دوام مؤقت لفترة («هالأسبوع من بكرة لين الخميس ١م-٨م») و/أو جدول أسبوع ثابت بأوقات مختلفة
   → { tmp: { from, until, shifts } | null, week: { groups, start } | null } — أو null لو مو كذا */
// (3.9.5) «ودكتورة فلانة …» / «والدكتور …» / «ود. …» = بداية طبيب ثاني (31/12: الواو لاصقة → انحسبت الرسالة لطبيبة وحدة، وجدول الأسبوع ما انربط بصاحبته)
const TITLES = /(^|\s)(?:[وف]?(?:ال)?دكتور[هة]?|و?د)(?=[\s\/])/g;
export function planOf(text, today, wd, hour = 12, { any = false } = {}) {
  const n0 = norm(text);
  if (!any && (n0.match(TITLES) || []).length > 1) return null;                       // جدول لأكثر من طبيب (any: نبغى الجدول نفسه مهما كان عدد الأطباء)
  const D = mkDate(today, wd);
  // نقطّع: سطور/فواصل، وبعدها بعد كل وقت (عشان «… ٤-١١ والاثنين والثلاثاء ٩-٦» في سطر واحد)
  const pieces = [];
  for (const seg of String(text || "").split(/\n+|،|؛|;|\s\|\s/)) {
    const h = hideDates(norm(seg)); if (!h) continue;
    let last = 0; const R = new RegExp(RANGE.source, "g"); let m;
    while ((m = R.exec(h))) { pieces.push(h.slice(last, m.index + m[0].length)); last = m.index + m[0].length; }
    const rest = h.slice(last).trim(); if (rest) pieces.push(rest);
  }
  let tmp = null; const rows = [], weekTxt = [], off = [], wk = [];
  for (const p of pieces) {
    const r = rangesIn(p.replace(/ت\d{1,2}ت\d{1,2}ت/g, " "));
    const fr = FROMX.exec(p), un = UNTILX.exec(p);
    const bare = p.replace(FROMX, " ").replace(UNTILX, " ");             // الأيام اللي برا «من…» و«لين…»
    const isDay = x => new RegExp("^(يوم\\s+)?(ال)?" + DAYRX).test(x);
    const isTmp = r.length && !PERM.test(p) && (TEMPW.test(p) || (un && !isDay(un[1])) || (fr && !isDay(fr[1])));
    if (!isTmp && r.length && ONLYW.test(p) && !PERM.test(p) && !daysIn(bare).length) return null;
    if (isTmp) {
      if (!fr && !un && /(^|\s)(اليوم|الليله|بكره|بكرا|غدا|باكر)(\s|$)/.test(p) && !/(هالاسبوع|هذا الاسبوع|الاسبوع هذا|لمده)/.test(p)) return null;   // (3.0.1) «اليوم بس من 5 الى 10» = يوم واحد (كان يصير مؤقت لين الخميس)
      if (SKIP.test(p)) return null;                                      // تغطية/إجازة → الطريقة العادية
      if (daysIn(bare).length) return null;                               // «هالأسبوع السبت ٩-٥ والأحد…» = أيام معيّنة مؤقتة → الطريقة العادية
      const f2 = fr && whenOf(fr[1], D), u2 = (un && whenOf(un[1], D)) || (TEMPW.test(p) ? D.thu() : null);
      // (26/11) «لين نهاية الأسبوع» والبداية بعد الخميس (مثلاً تنكتب الخميس: من بكرة) = خميس الأسبوع الجاي
      const thuFix = (from, until) => until && until < from && (!un || /^(نهايه|اخر)\s+(ال)?اسبوع/.test(un[1])) ? isoAdd(until, 7) : until;
      if (tmp) {                                                          // «هالأسبوع ١-٨ … بمعنى من بكرة لين نهاية الأسبوع ١م-٨م» = نفس الفترة مشروحة مرتين
        if (!sameShifts(tmp.shifts, r.slice(0, 2))) return null;
        if (f2) tmp.from = f2; if (un && u2) tmp.until = u2; tmp.until = thuFix(tmp.from, tmp.until); if (tmp.until < tmp.from) return null; continue;
      }
      const from = f2 || D.plus(hour >= 18 ? 1 : 0), until = thuFix(from, u2);
      if (!until || until < from) return null;
      tmp = { from, until, shifts: r.slice(0, 2) }; continue;
    }
    weekTxt.push(p); const wi = { p, row: false }; wk.push(wi);
    let ds = daysIn(bare).filter(x => x !== 5);
    if (fr && un && new RegExp("^(يوم\\s+)?(ال)?" + DAYRX + "$").test(fr[1].trim()) && new RegExp("^(يوم\\s+)?(ال)?" + DAYRX + "$").test(un[1].trim())) {   // «من السبت لين الأربعاء ٤-١١»
      const a = dayIdx(new RegExp(DAYRX).exec(fr[1])[1]), b = dayIdx(new RegExp(DAYRX).exec(un[1])[1]), ORD = [6, 0, 1, 2, 3, 4];
      const ia = ORD.indexOf(a), ib = ORD.indexOf(b); if (ia >= 0 && ib >= ia) ds = [...new Set([...ds, ...ORD.slice(ia, ib + 1)])];
    }
    if (!ds.length) continue;
    // «الجمعة إجازة» = يوم راحة في الجدول. «إجازة من السبت 2/1 لين الخميس 7/1» = فترة إجازة بتواريخ، مو سطر من الجدول (كانت أيامها تنحسب راحة، ونهايتها نهاية للجدول)
    if (OFF.test(p) && !/ت\d{1,2}ت\d{1,2}ت/.test(p)) { off.push(...ds); wi.row = true; continue; }
    if (OFF.test(p)) continue;
    if (!r.length) continue;
    rows.push({ days: ds, shifts: r.slice(0, 2) }); wi.row = true;
  }
  const groups = [];
  for (const r of rows) {
    for (const g of groups) g.days = g.days.filter(x => !r.days.includes(x));                  // يوم انكتب مرتين → الأخير يغلب
    const g = groups.find(g => sameShifts(g.shifts, r.shifts));
    if (g) g.days.push(...r.days); else groups.push({ days: [...r.days], shifts: r.shifts });
  }
  const G = groups.filter(g => g.days.length).map(g => ({ days: [...new Set(g.days)].sort((a, b) => a - b), shifts: g.shifts }));
  let week = null;
  if (G.length >= 2 || (G.length === 1 && tmp && PERM.test(n0))) {
    if (!any && !tmp && !PERM.test(n0) && (TEMPW.test(n0) || ONLYW.test(n0))) return null;    // «هالأسبوع بس…» بدون فترة واضحة → الطريقة العادية (any: الجدول نفسه، والمدة يقراها weekDur)
    const wt = weekTxt.join("\n").replace(new RegExp("(^|\\s)من\\s+(يوم\\s+)?(ال)?" + DAYRX + "\\s+(لين|الين|الى|الي|حتى|لحد|ل)\\s+(يوم\\s+)?(ال)?" + DAYRX, "g"), " ");   // «من السبت لين الأربعاء» = أيام، مو بداية
    let start = startOf(wt.replace(/ت(\d{1,2})ت(\d{1,2})ت/g, "$1/$2"), today, wd);
    const fr0 = wk.findIndex(x => x.row), pre0 = wk.slice(0, fr0 < 0 ? wk.length : fr0).map(x => x.p).join("\n");
    // (3.9.5) «إجازة لين 15/1 وبعدها دوامها: …» → الجدول يبدأ بعد ذاك التاريخ. لازم «وبعدها» قبل سطور الجدول والتاريخ قبلها
    //   («دوامها لين 15/1: … ⏎ وبعدها ترجع لدوامها العادي» = نهاية الجدول، مو بدايته)
    //   «إجازة من 3/1 لين 10/1 وبعدها دوامها…»: «من 3/1» بداية الإجازة مو بداية الجدول → 11/1 (إلا لو بعد «وبعدها» بداية مكتوبة)
    { const m = THEN1.exec(pre0); if (m) {
      const e = endDateIn(unhide(pre0.slice(0, m.index)), today, wd), aft = startOf(unhide(pre0.slice(m.index + m[0].length)), today, wd);
      if (aft && (!e || aft > e)) start = aft;
      else if (e && (aft || !start || start <= e)) {                              // «إجازة لين 10/1 وبعدها من السبت دوامها» → أول سبت بعد 10/1 (مو سبت داخل الإجازة)
        start = isoAdd(e, 1);
        if (aft) { const w = new Date(aft + "T12:00:00Z").getUTCDay(); for (let i = 0; i < 7 && new Date(start + "T12:00:00Z").getUTCDay() !== w; i++) start = isoAdd(start, 1); }
      }
    } }
    if (tmp && (!start || start <= tmp.until)) { start = isoAdd(tmp.until, 1); if (new Date(start + "T12:00:00Z").getUTCDay() === 5) start = isoAdd(start, 1); }   // الثابت يبدأ بعد المؤقت (المؤقت يخلص الخميس → السبت، مو الجمعة)
    week = { groups: G, start: start || "" };
  }
  if (!tmp && !week) return null;
  // (3.9.5) النص اللي تنقرا منه مدة الجدول: بدون قطع الفترة المؤقتة، ومن آخر «وبعدها / ومن السبت» قبل سطور الجدول
  //   («إجازة لين 15/1 وبعدها دوامها…» / «هالأسبوع ١-٨ ⏎ ومن الأسبوع الجاي لين 30/1 دوامها…»: كل مدة لصاحبتها)
  const fr = wk.findIndex(x => x.row), pre = wk.slice(0, fr < 0 ? wk.length : fr).map(x => x.p).join("\n"), rest = fr < 0 ? "" : wk.slice(fr).map(x => x.p).join("\n");
  const tail = durCut(pre);
  return { tmp, week, off: [...new Set(off)], dur: unhide(tail + (rest ? "\n" + rest : "")), lead: unhide(pre.slice(0, pre.length - tail.length)).trim() };   // lead = اللي قبل جزء الجدول (الإجازة وتواريخها)
}
/* ---------- (3.9.5) جدول أسبوع في الرسالة + هل انكتبت مدته ---------- */
/** جدول أسبوع (مجموعتين أيام فأكثر بأوقات مختلفة) في النص مهما كان عدد الأطباء — أو null */
export function tableIn(text, today, wd) { const p = planOf(text, today, wd, 12, { any: true }); return p && !p.tmp && p.week && p.week.groups.length >= 2 ? p.week : null; }
/** سطر من جدول الأسبوع: أيام + وقت («السبت والأحد من ٤-١١»). «ابتداء من يوم السبت … من ٨-٤» مو سطر جدول (السبت = البداية) */
export function isWeekRow(line) {
  const h = hideDates(norm(line)), bare = h.replace(FROMX, " ").replace(UNTILX, " ");
  return daysIn(bare).some(x => x !== 5) && rangesIn(h.replace(/ت\d{1,2}ت\d{1,2}ت/g, " ")).length > 0;
}
/** السطر فيه لقب طبيب («د.» / «دكتورة» / «ودكتورة») */
export const hasTitle = line => new RegExp(TITLES.source).test(norm(line));
// «ثابت / دائم / على طول / كل أسبوع» مكتوبة صريح. «ابتداء من السبت» لحالها = بداية بس، مو مدة (أنس 31/12: «لو مو مكتوب ثابت ولا لتاريخ معين → اسألني»)
const PERM_X = /(^|\s)(?:ال)?(?:ثابت|ثابته|دايم|دايمه|دايمي|نهايي|نهاييا)(\s|$)|(^|\s)(?:علي طول|علطول|من (?:الحين|اليوم|الان) (?:وطالع|ورايح|وصاعدا|فصاعدا))(\s|$)|(^|\s)كل\s+(يوم|اسبوع|الايام)(\s|$)/;   // (norm: ئ→ي، ى→ي)
// «مؤقتاً مو دائم» / «غير ثابت» = مو ثابت. «مؤقت» و«ثابت» مع بعض بدون نفي → الأخيرة تغلب («كان مؤقت والحين صار ثابت» = ثابت)
const NEG_PERM = /(^|\s)(مو|مش|مب|موب|مهوب|غير|ليس|ليست|ما هو|ماهو)\s+(ب)?(ال)?(ثابت|ثابته|دايم|دايمه|دايمي|نهايي)(\s|$)/;
const TMP_G = /(?:^|\s)(?:ب?شكل\s+)?(?:موقت|موقتا|موقته)(?=\s|$)/g, PERM_G = new RegExp(PERM_X.source, "g");
const punct = text => norm(text).replace(/[:؛;،,.!؟?()«»"]/g, " ").replace(/\s+/g, " ").trim();   // «دوامها الثابت:» بنقطتين
const lastAt = (n, re) => { let i = -1; for (const m of n.matchAll(re)) i = m.index; return i; };
export const notPerm = text => { const n = punct(text); if (NEG_PERM.test(n)) return true; const a = lastAt(n, TMP_G); return a >= 0 && a > lastAt(n, PERM_G); };
export const permSaid = text => PERM_X.test(punct(text)) && !notPerm(text);
/** النص اللي تنقرا منه مدة جدول الأسبوع (بدون الفترة المؤقتة ولا مدة الإجازة اللي قبل «وبعدها / ومن السبت») — ما فيه جدول → النص نفسه */
export const durTextOf = (text, today, wd) => planOf(text, today, wd, 12, { any: true })?.dur ?? String(text || "");
/** النص اللي تنقرا منه «ثابت»: رسالة فيها فترة مؤقتة ثم جدول → جزء الجدول بس («بدل دوامها الثابت هالأسبوع ١-٨ ⏎ ومن الأسبوع الجاي دوامها: …» ما تخلي الجدول ثابت) */
export const permTextOf = (text, today, wd) => { const p = planOf(text, today, wd, 12, { any: true }); return p?.tmp && p.week ? p.dur : String(text || ""); };
/** نهاية بتاريخ مكتوب: «لين 15/1» / «إلى يوم 15/1» → ISO (تاريخ بس — «لين الخميس» ممكن تكون من أيام الجدول نفسه) */
export function endDateIn(text, today, wd) {
  // + «لين الخميس 7/1» (اليوم قبل التاريخ)
  const m = /(?:^|\s)(?:لين|الين|الي|حتي|لغايه|لحد)\s+(?:تاريخ\s+|يوم\s+)?(?:(?:ال)?(?:سبت|احد|اثنين|ثلاثاء|ثلاثا|اربعاء|اربعا|خميس|جمعه)\s+(?:الموافق\s+)?)?(\d{1,2})\s*\/\s*(\d{1,2})(?!\s*\d)/.exec(norm(text)); if (!m) return null;
  const x = mkDate(today, wd).dm(m[1], m[2]); return x && x >= today ? x : null;
}
/** سجل الجدول ← مجموعاته (عكس weekSch) */
export const groupsOf = sch => [{ days: (sch.days || []).filter(w => !(sch.alts || []).some(g => (g.days || []).includes(w))), shifts: sch.shifts || [] }, ...(sch.alts || []).map(g => ({ days: g.days, shifts: g.shifts }))].filter(g => g.days.length);

// (للتوافق) جدول الأسبوع بس
export function weekOf(text, today = new Date().toISOString().slice(0, 10), wd = new Date().getUTCDay()) { const p = planOf(text, today, wd); return p?.week ? { groups: p.week.groups, off: p.off } : null; }

// مجموعات → سجل الجدول: الأساسي = المجموعة اللي أيامها أكثر (لو تعادل: الأولى)
export function weekSch(groups) {
  const order = [...groups].map((g, i) => ({ ...g, i })).sort((a, b) => b.days.length - a.days.length || a.i - b.i);
  const main = order[0], rest = order.slice(1).sort((a, b) => a.i - b.i).map(({ days, shifts }) => ({ days, shifts }));
  const days = [...new Set(groups.flatMap(g => g.days))].filter(x => x !== 5).sort((a, b) => a - b);
  return { days, shifts: main.shifts, alts: rest, week: true };
}

const DAYN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const ORD = [6, 0, 1, 2, 3, 4, 5];
const hm = m => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mi = m % 60; return `${h % 12 || 12}${mi ? ":" + String(mi).padStart(2, "0") : ""}${h < 12 ? "ص" : "م"}`; };
export const shTxt = l => (l || []).map(s => `${hm(s.s)} – ${hm(s.e)}`).join(" و ");
// «السبت والأحد والأربعاء: 4م – 11م · الإثنين والثلاثاء: 9ص – 6م · الخميس: 1م – 10م»
export function weekTxt(sch) {
  const gs = [{ days: (sch.days || []).filter(w => !(sch.alts || []).some(g => g.days.includes(w))), shifts: sch.shifts }, ...(sch.alts || [])].filter(g => g.days.length);
  return gs.map(g => `${ORD.filter(w => g.days.includes(w)).map(w => DAYN[w]).join(" و")}: ${shTxt(g.shifts)}`).join(" · ");
}
