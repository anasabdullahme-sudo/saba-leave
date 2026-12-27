// (3.8.0) مين المقصود؟ — الطبيب يتحدد بالكود من الكلام المكتوب: الاسم + التخصص + مين المتواجد في الجدول.
// الذكاء ينسخ الاسم مثل ما انكتب بس، وما يقدر يختار طبيب ولا يألف اسم.
//   «محمد جراحة»  → محمد اللي في الجراحة بس. ما فيه محمد في الجراحة؟ ما ناخذ محمد ثاني، نسأل.
//   «أحمد أسنان»  وفيه أحمدين في الأسنان → المتواجد منهم في الجدول. الاثنين متواجدين؟ نسأل أنس.
//   «رجع أحمد من الإجازة» → اللي في الإجازة، مو المتواجد.
// ملف مستقل: ما يقرا Firebase ولا يكتب، وكل اللي يحتاجه ينعطى له.
import { nameScore } from "./names.js";

const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
export const N = s => latin(s).toLowerCase()
  .replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/[^\p{L}\p{N}\s:]/gu, " ").replace(/\s+/g, " ").trim();
const deAl = t => t.length > 4 && t.startsWith("ال") ? t.slice(2) : t;
const TITLE = /^(د|دكتور|دكتوره|الدكتور|الدكتوره|دكاتره|dr|doctor|استاذ|استاذه|حكيم)$/;
const FILL = /^(اخصائي|اخصائيه|استشاري|استشاريه|طبيب|طبيبه|نائب|مقيم|قسم|عياده|عيادات|طب|تخصص|حق|حقت|تبع|بتاع|بتاعت|اللي|في|ال|هو|هي|يا|من)$/;
const COMMON = new Set(["محمد", "احمد", "عبدالله", "علي", "حسن", "حسين", "محمود", "ابراهيم", "خالد", "عمر", "مصطفي", "سيد", "صالح", "يوسف", "عبدالرحمن", "دين", "الله"]);
// كلمات حالة أو يوم ممكن الذكاء يلصقها مع الاسم — ما تنحسب من الاسم
const NOISE = /^(وقف|اوقف|وقفوا|فاضي|فاضيه|متاخر|متاخره|يتاخر|اجازه|غايب|غايبه|موجود|موجوده|متواجد|متواجده|مواعيد|زحمه|رجع|رجعت|دخلوا|مشغول|دوام|دوامه|دوامها|استقبال|انتظار|اليوم|بكره|بكرا|غدا|الساعه|بديل|بديله|بديلها|البديل|مكان|مكانه|مكانها|بدل|بداله|بدالها|عنه|عنها|الحين|الان|و)$/;

// التخصصات: كل كلمة تدل على تخصص → رمز واحد
const SPEC = [
  ["dental", /^(اسنان|سنان|سنون|ضروس|dental|dentist|teeth)$/], ["orthod", /^(تقويم|ortho\w*)$/], ["prosth", /^(تركيبات|تركيب|زراعه)$/],
  ["peds", /^(اطفال|طفل|pediatric\w*|peds)$/], ["eyes", /^(عيون|عين|رمد|بصريات|eye|eyes|ophthal\w*)$/], ["ent", /^(انف|اذن|حنجره|ent)$/],
  ["int", /^(باطنيه|باطنه|باطني|باطن|internal)$/], ["derm", /^(جلديه|جلدي|جلد|تجميل|ليزر|بشره|derma\w*|skin)$/], ["ob", /^(نساء|نسا|نسايي|نساييه|ولاده|توليد|gyn\w*|obgyn)$/],
  ["bone", /^(عظام|عظم|عضام|ortho|orthopedic\w*)$/], ["surg", /^(جراحه|جراح|جراحيه|جراحين|surg\w*)$/], ["uro", /^(مسالك|بوليه|بولي|uro\w*)$/],
  ["card", /^(قلب|قلبيه|cardio\w*|heart)$/], ["psych", /^(نفسيه|نفسي|نفسه|psych\w*)$/], ["gp", /^(عام|عامه|عموم|gp|general)$/], ["fam", /^(اسره|اسريه|family)$/],
  ["pt", /^(طبيعي|فيزيو|physio\w*)$/], ["nutr", /^(تغذيه|nutri\w*|diet\w*)$/], ["chest", /^(صدر|صدريه)$/], ["neuro", /^(مخ|اعصاب|عصبيه)$/], ["radio", /^(اشعه)$/], ["lab", /^(مختبر)$/],
];
export const specOf = w => { const x = deAl(String(w || "").replace(/^[ولب](?=ال)/, "")); for (const [k, re] of SPEC) if (re.test(x) || re.test(w)) return k; return ""; };

const swap1 = (a, b) => a.length === b.length && (() => { for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); return false; })();
const lev1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return e + (a.length - i) + (b.length - j) <= 1; };
const near = (a, b) => a !== b && Math.min(a.length, b.length) >= 4 && (lev1(a, b) || swap1(a, b));

/** «عبد الصمد» = «عبدالصمد» = كلمة وحدة · «أبو الفضل» كلمة وحدة · بدون «ال» */
function words(s) {
  const t = N(s).replace(/:/g, " ").split(" ").filter(Boolean), out = [];
  for (let i = 0; i < t.length; i++) {
    let w = t[i];
    if (/^(عبد|ابو|ابي|ام|بن|ابن)$/.test(w) && t[i + 1] && !TITLE.test(t[i + 1])) { w = (w === "ابي" ? "ابو" : w) + deAl(t[++i]); }
    else w = w.replace(/^(عبد|ابو)ال(?=.{2,})/, "$1");
    out.push(deAl(w));
  }
  return out;
}

/* ---------- بطاقة كل طبيب: صيغ اسمه + تخصصاته ---------- */
const cache = new WeakMap(), byKey = new Map();
function card(d) {
  const c0 = cache.get(d); if (c0) return c0;
  const sig = [d.id, d.name, d.fullName, ...(d.aliases || []), d.dep].join("|"), c1 = byKey.get(sig);
  if (c1) { cache.set(d, c1); return c1; }
  const [nm, ...titles] = String(d.name || "").split(/\s*[–-]\s*/);
  const forms = [nm, d.fullName, ...(d.aliases || [])].filter(Boolean).map(x => words(x).filter(w => !TITLE.test(w))).filter(f => f.length);
  const spec = new Set(), rawDep = new Set();
  for (const w of N(d.dep).split(" ")) { const k = specOf(w); if (k) spec.add(k); if (deAl(w).length >= 3 && !FILL.test(w)) rawDep.add(deAl(w)); }
  const dep = new Set(spec);
  for (const w of N(titles.join(" ")).split(" ")) { const k = specOf(w); if (k) spec.add(k); }
  const c = { forms, spec, dep, rawDep, latinNames: [nm, d.fullName, ...(d.aliases || [])].filter(Boolean) };
  if (byKey.size > 600) byKey.clear();
  byKey.set(sig, c); cache.set(d, c); return c;
}

/** الكلمات المكتوبة → اسم + تخصصات */
export function split(who, spec, docs) {
  const names = [], specs = new Set(), raw = [];
  const allNames = new Set(docs.flatMap(d => card(d).forms.flat())), deps = new Set(docs.flatMap(d => [...card(d).rawDep]));
  const feed = (s, isSpec) => {
    for (const w0 of words(s)) {
      const cut = /^[ولب]/.test(w0) && w0.length >= 4 ? deAl(w0.slice(1)) : "";
      const w = cut && !allNames.has(w0) && !specOf(w0) && (allNames.has(cut) || specOf(cut)) ? cut : w0;   // «وسارة» = سارة · «أنف وأذن» = أذن
      if (TITLE.test(w)) continue;
      const k = specOf(w);
      if (k && !(allNames.has(w) && !isSpec)) { specs.add(k); continue; }
      if (FILL.test(w) || NOISE.test(w)) continue;
      if (isSpec) { if (deps.has(w)) raw.push(w); continue; }
      if (w.length >= 2) names.push(w);
    }
  };
  feed(who, false); feed(spec, true);
  return { names, specs: [...specs], raw };
}

/* ---------- الاسم → المرشحين ----------
   مراتب: 5 كل الكلمات المكتوبة تطابق أول الاسم · 4 لقب/اسم ثاني مميّز («السنجيدي») · 3 نفسها بغلطة حرف · 2 اسم شائع مو أول الاسم («د. يوسف» = بدر يوسف) */
function match(names, docs) {
  const all = new Set([...COMMON, ...docs.flatMap(d => card(d).forms.flat())]);
  const hit = (w, k) => w === k ? 2 : !all.has(w) && (near(w, k) || (w.length >= 4 && k.startsWith(w) && k.length - w.length <= 2)) ? 1 : 0;
  const out = [];
  for (const d of docs) {
    let best = null;
    for (const [fi, f] of card(d).forms.entries()) {
      let exact = 0, fuzzy = 0, miss = 0, firstHit = false, distinct = false, used = new Set();
      names.forEach(w => {
        let bi = -1, bv = 0;
        f.forEach((k, j) => { if (used.has(j)) return; const v = hit(w, k); if (v > bv) { bv = v; bi = j; } });
        if (!bv && w.length >= 4) { const j = f.findIndex((k, x) => !used.has(x) && f[x + 1] && k + f[x + 1] === w); if (j >= 0) { bv = 2; bi = j; } }        // «محمدوالي»
        if (!bv) { miss++; return; }
        used.add(bi); if (bv === 2) exact++; else fuzzy++;
        if (bi === 0) firstHit = true; else if (!COMMON.has(f[bi])) distinct = true;
      });
      if (!(exact + fuzzy)) continue;
      const tier = (firstHit || distinct) ? (fuzzy ? 3 : firstHit ? 5 : 4) : 2;
      const s = { d, tier, n: exact + fuzzy, exact, miss, pri: fi === 1 && d.fullName ? 0 : 1 };   // الاسم الكامل (فيه اسم الأب والجد) أضعف من الاسم المعروف
      if (!best || s.n > best.n || (s.n === best.n && (s.tier > best.tier || (s.tier === best.tier && (s.pri > best.pri || (s.pri === best.pri && s.exact > best.exact)))))) best = s;
    }
    if (best) out.push(best);
  }
  if (!out.length) return { list: [], miss: names.length, tier: 0 };
  // اسمين مكتوبين («محمد الغامدي») يغلبون اسم واحد («محمد» بس)؛ وبعدها المرتبة
  const n = Math.max(...out.map(x => x.n)), a = out.filter(x => x.n === n), tier = Math.max(...a.map(x => x.tier)), b0 = a.filter(x => x.tier === tier), pri = Math.max(...b0.map(x => x.pri)), b = b0.filter(x => x.pri === pri);
  return { list: b.map(x => x.d), miss: Math.min(...b.map(x => x.miss)), tier };
}

const NOWK = new Set(["stop", "resume", "free", "busy", "appointments_only"]);
const EXTEND = /(^|\s)(و?(مدد|مددت|تمدد|تمديد|يمدد|زادت|زياده)\S*)(\s|$)/;
/**
 * نفس الاسم لأكثر من طبيب → المتواجد في الجدول.
 * env: { onVac(d,iso), away(d,iso), works(d,iso), onNow(d,iso,m), st(d) } · at: { iso, m }
 */
export function present(cands, { kind = "", iso, m, day = "", start = "", text = "", env }) {
  const D = day || start || iso, today = D === iso;
  const pick = l => l.length === 1 ? l : null;
  if (kind === "returns" || kind === "cancel_vacation" || ((kind === "vacation") && EXTEND.test(N(text)))) return pick(cands.filter(d => env.onVac(d, D) || env.onVac(d, iso) || env.vacSoon?.(d, iso))) || cands;
  if (kind === "vacation" || kind === "schedule" || kind === "info") { const l = cands.filter(d => !env.onVac(d, D)); return pick(l) || (l.length ? l : cands); }
  if (kind === "resume" && today) { const l = pick(cands.filter(d => /^(stop|appt|absent)/.test(env.st?.(d)?.kind || ""))); if (l) return l; }
  const here = cands.filter(d => !env.onVac(d, D) && !env.away(d, D) && env.works(d, D) && !(today && env.st?.(d)?.kind === "absent" && kind !== "present"));
  if (NOWK.has(kind) && today && m != null) { const now = here.filter(d => env.onNow(d, iso, m)); if (now.length) return now; }
  return here.length ? here : cands;
}

/**
 * الطبيب المقصود من الكلمات المكتوبة.
 * يرجّع { ok, d, ids, how, why }:
 *   ok=true → طبيب واحد بالتأكيد · ok=false و ids فيها أكثر من واحد → نسأل بينهم · ids فاضية → ما لقيناه
 */
export function resolve({ who = "", spec = "", kind = "", iso = "", m = null, day = "", start = "", text = "", quoted = [], near: nearDep = "", not = [], all = false }, docs, env) {
  const L = docs.filter(d => !not.includes(d.id)), S = split(who, spec, L);
  const one = (d, how, note = "") => ({ ok: true, d, ids: [d.id], how, note, ...S });
  const many = (l, why) => ({ ok: false, d: null, ids: l.map(d => d.id), how: "many", why, ...S });
  const specHit = d => { const c = card(d); return S.specs.filter(k => c.spec.has(k)).length + S.raw.filter(w => c.rawDep.has(w)).length; };
  const specN = S.specs.length + S.raw.length;
  let c, how = "name";
  const lat = (String(who).match(/[A-Za-z][A-Za-z'-]{2,}/g) || []).filter(w => !specOf(w.toLowerCase()) && !/^(dr|doctor)$/i.test(w)).join(" ");
  if (lat) {                                                                        // «Dr Magdy»
    const sc = L.map(d => [d, nameScore(card(d).latinNames, lat)]).filter(x => x[1] >= 3), top = Math.max(0, ...sc.map(x => x[1]));
    c = sc.filter(x => x[1] === top).map(x => x[0]); how = "latin";
    if (!c.length) return { ok: false, d: null, ids: [], how: "none", why: `ما لقيت «${lat}» في الجدول`, ...S };
    if (c.length > 1) { const y = /(y|i|ee)$/i.test(lat.split(/\s+/)[0]), l = c.filter(d => card(d).forms.some(f => /ي$/.test(f[0]) === y)); if (l.length) c = l; }   // Magdy = مجدي مو مجد
  } else if (S.names.length) {
    const r = match(S.names, L); c = r.list;
    if (!c.length) return { ok: false, d: null, ids: [], how: "none", why: `ما لقيت «${String(who).trim()}» في الجدول`, ...S };
    if (r.miss && r.tier === 3) return { ok: false, d: null, ids: [], how: "none", why: `ما لقيت «${String(who).trim()}» في الجدول`, ...S };
    if (r.miss && c.length) {                                                       // «محمد السيد» وما فيه سيد: ممكن طبيب ثاني — ما نخمّن
      const l = specN ? c.filter(d => specHit(d) === specN) : c;
      return { ok: false, d: null, ids: (l.length ? l : c).map(d => d.id), how: "partial", why: `«${String(who).trim()}» — بعض الاسم مو موجود عندي`, ...S };
    }
    if (r.tier === 3) how = "typo"; else if (r.tier === 2) how = "common";
  } else if (specN) {                                                               // «دكتور العيون» / «العيون وقف»
    c = L.filter(d => { const k = card(d); return S.specs.every(x => k.dep.has(x)) && S.raw.every(x => k.rawDep.has(x)); });
    if (!c.length) c = L.filter(d => specHit(d) === specN);
    if (!c.length) return { ok: false, d: null, ids: [], how: "none", why: `ما لقيت قسم «${String(spec || who).trim()}» في الجدول`, ...S };
    how = "spec";
    if (all) { const p = present(c, { kind, iso, m, day, start, text, env }); return { ok: true, d: null, ids: p.map(d => d.id), how: "dept", ...S }; }
  } else return { ok: false, d: null, ids: [], how: "empty", why: "ما انكتب اسم طبيب", ...S };

  // التخصص المكتوب لازم يطابق: «محمد جراحة» = محمد الجراحة بس
  if (specN && how !== "spec") {
    const top = Math.max(...c.map(specHit)), f = top ? c.filter(d => specHit(d) === top) : [];
    if (!f.length) return { ok: false, d: null, ids: c.map(d => d.id), how: "conflict", why: `«${String(who).trim()}» عندنا مو في «${String(spec || who).trim()}»`, ...S };
    c = f; if (c.length === 1) return one(c[0], how === "typo" ? "typo" : "name+spec");
  }
  if (c.length === 1) return one(c[0], how);
  // أكثر من واحد بنفس الاسم: ١) الرسالة المقتبسة تفرّق ٢) نفس قسم الطبيب الغايب (للبديل) ٣) المتواجد في الجدول ٤) نسأل
  const q = c.filter(d => quoted.includes(d.id)); if (q.length === 1) return one(q[0], "quoted", "من الرسالة المقتبسة");
  if (nearDep) { const s = c.filter(d => d.dep === nearDep); if (s.length === 1) return one(s[0], "same-dep", "نفس قسم الطبيب الغايب"); if (s.length) c = s; }
  const p = present(c, { kind, iso, m, day, start, text, env });
  if (p.length === 1) return one(p[0], "present", "هو المتواجد في الجدول");
  return many(p, `«${[who, spec].filter(Boolean).join(" ").trim()}» ينطبق على ${p.length} أطباء`);
}

/** الكلمات اللي نسخها الذكاء موجودة فعلاً في الرسالة؟ (نقبل غلطة حرف، و«وسارة»/«لسارة») */
export function written(who, text) {
  const T = words(text), v = new Set(T);
  for (const w of T) for (const p of ["وال", "بال", "لل", "و", "ل", "ب", "ف", "د"]) if (w.startsWith(p) && w.length - p.length >= 3) v.add(deAl(w.slice(p.length)));
  const J = N(text).replace(/\s/g, ""), list = [...v];
  const w = words(who).filter(x => !TITLE.test(x) && !FILL.test(x));
  return !!w.length && w.every(x => v.has(x) || (x.length >= 5 && J.includes(x)) || (x.length >= 4 && list.some(y => near(x, y))));
}

const NOT_NAME = new Set(["لين", "مني", "بعد", "سبت", "حد", "كان", "يوم", "شفت"]);           // أسماء قصيرة تشبه كلام عادي («لين الخميس»، «مني لك»)
/** كل الأطباء المكتوبة أسماؤهم صراحة في نص (اسم أول مميّز أو اسمين) — لاكتشاف طبيب انذكر والذكاء ما قال عنه شي */
export function mentioned(text, docs) {
  const T = words(text), v = new Set(T);
  for (const w of T) for (const p of ["و", "ل", "ب"]) if (w.startsWith(p) && w.length - p.length >= 3) v.add(deAl(w.slice(p.length)));
  const cnt = new Map(); for (const d of docs) for (const f of card(d).forms) if (f[0]) cnt.set(f[0], (cnt.get(f[0]) || new Set()).add(d.id));
  // «محمد محمود»: اللي اسمه يبدأ فيها هو المقصود، مو طبيبة اسم أبوها «محمد محمود»
  const pairAt = (f, i) => i < f.length - 1 && T.some((w, j) => w === f[i] && T[j + 1] === f[i + 1]), lead = new Set();
  for (const d of docs) for (const f of card(d).forms) if (pairAt(f, 0)) lead.add(f[0] + " " + f[1]);
  return docs.filter(d => card(d).forms.some(f => (f.length >= 2 && f.some((k, i) => pairAt(f, i) && (i === 0 || !lead.has(f[i] + " " + f[i + 1])))) || (f[0] && cnt.get(f[0]).size === 1 && !COMMON.has(f[0]) && !specOf(f[0]) && f[0].length >= 3 && !NOT_NAME.has(f[0]) && v.has(f[0]))));
}
