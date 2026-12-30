// (3.7.0) «الحارس» — ولا تغيير ينحفظ على جدول الأطباء إلا بعد فحصين، وأنس ما ينسأل: ينبلّغ بس.
//  ١) فحص الكود: الطبيب لازم يكون مذكور في الرسالة نفسها (بالاسم/القسم/الكاتب) — رمز طبيب ينسخه الذكاء لحاله ما ينقبل.
//  ٢) المراجع الثاني: موديل أقوى يقرا الرسالة و«اللي ناوي البوت يسويه» ويقول مطابق/غلط/مو واضح.
//  اتفقوا → ينحفظ، ويوصل أنس تقرير مقري من الجدول نفسه + «تراجع». ما اتفقوا → ما ينحفظ شي، وينسأل كاتب الرسالة (مو أنس).
//  كاتب الرسالة ما رد نص ساعة → توصل أنس للعلم ومعها نفس الخيارات. كل شي على قرص Railway — صفر قراءات Firebase زيادة.
//  «وقف الحارس» في الخاص يرجّع البوت لسلوك 3.5.2 بالضبط بدون رفع جديد.
import fs from "fs";
import path from "path";
import { aiStrong, strongReady, aiStats } from "./ai.js";
import { nameCandidates, absDays, dmNear } from "./rules.js";
import { lessonsBlock } from "./lessons.js";
import { firePoll } from "./polls.js";
import { nowMs, inCompare } from "./clock.js";
import { nameScore } from "./names.js";
import { normRoom, normTel, telOf, setTel } from "./phones.js";     // (3.9.4) تلفون العيادة

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = path.join(STORE, "guard.json"), LOGF = path.join(STORE, "guard-log.json");
const DAYN = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const ASK_WAIT = +(process.env.GUARD_ASK_WAIT_MIN || 30) * 60000;         // كاتب الرسالة ما رد → توصل أنس
const SCOPE = () => String(process.env.REVIEW_SCOPE || "all").toLowerCase(); // all = كل تغيير · risky = الدائم والإجازات والرسايل اللي فيها أكثر من طبيب

let A = null;                                                              // أدوات group.js (تنحقن في initGuard)
let S = { on: true, pend: {}, undo: {}, stats: {}, night: null, shadow: [], perm: null, rmode: "", rmq: {} };
let LOG = [];
let saveT = null, logT = null;

const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
const uid = () => Math.random().toString(36).slice(2, 10);
const code3 = () => Array.from({ length: 3 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const dmy = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";
const wdOf = iso => new Date(iso + "T12:00:00Z").getUTCDay();
const one = (s, n = 200) => String(s || "").replace(/\s*\n\s*/g, " ⏎ ").slice(0, n);

/* ---------- الحفظ على القرص ---------- */
function load() {
  try { const x = JSON.parse(fs.readFileSync(FILE, "utf8")); if (x && typeof x === "object") S = { on: x.on !== false, pend: x.pend || {}, undo: x.undo || {}, stats: x.stats || {}, night: x.night || null, self: x.self || null, shadow: Array.isArray(x.shadow) ? x.shadow : [], perm: x.perm || null, rmode: x.rmode || "", rmq: x.rmq && typeof x.rmq === "object" ? x.rmq : {} }; } catch { /* أول مرة */ }
  try { const l = JSON.parse(fs.readFileSync(LOGF, "utf8")); if (Array.isArray(l)) LOG = l; } catch { LOG = []; }
}
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const now = Date.now();
    for (const [k, v] of Object.entries(S.undo)) if (now - (v.at || 0) > 48 * 3600e3) delete S.undo[k];
    const uk = Object.keys(S.undo); if (uk.length > 80) for (const k of uk.sort((a, b) => S.undo[a].at - S.undo[b].at).slice(0, uk.length - 80)) delete S.undo[k];
    for (const [k, v] of Object.entries(S.pend)) if (now - (v.at || 0) > (v.to === "admin" && !v.done ? 36 : 12) * 3600e3) delete S.pend[k];
    try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(S)); fs.renameSync(FILE + ".tmp", FILE); } catch (e) { A?.log?.warn?.({ err: String(e?.message || e) }, "الحارس: الحفظ"); }
  }, 400);
  saveT.unref?.();
}
function saveLog() {
  clearTimeout(logT);
  logT = setTimeout(() => {
    const cut = Date.now() - 8 * 864e5; LOG = LOG.filter(x => x.at > cut).slice(-1500);
    try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(LOGF + ".tmp", JSON.stringify(LOG)); fs.renameSync(LOGF + ".tmp", LOGF); } catch { /* */ }
  }, 1500);
  logT.unref?.();
}
function stat(k, n = 1) {
  const day = A ? A.nowR().iso : new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  if (S.stats.day !== day) S.stats = { day, prev: S.stats.day ? { ...S.stats, prev: undefined } : null };
  S.stats[k] = (S.stats[k] || 0) + n; save();
}

export function initGuard(api) {
  A = api; load();
  if (!api.noTimers) { const t = setInterval(() => sweep().catch(e => A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: المتابعة")), 5 * 60000); t.unref?.(); }
  return S;
}
let writer = () => false;                                                  // (3.8.0) الأسئلة لكاتب الرسالة؟ الافتراضي لا: كلها لأنس (umode.js)
export const setAskWriter = fn => { writer = fn; };
export const gstat = (k, n = 1) => stat(k, n);
export const guardOn = () => !!A && S.on && String(process.env.GUARD || "on").toLowerCase() !== "off" && !inCompare();
export const _guard = { get state() { return S; }, get log() { return LOG; }, reset() { S = { on: true, pend: {}, undo: {}, stats: {}, night: null, shadow: [], perm: null, rmode: "", rmq: {} }; LOG = []; NAMES.clear(); } };
/**
 * (3.7.1) وضع المراجع الثاني:
 *   shadow (الافتراضي) = «مراقب بس»: التغيير ينحفظ بفحص الكود، والمراجع يراجع بعد الحفظ ويسجّل رأيه — ما يوقف شي ولا يسأل أحد.
 *   on = يراجع قبل الحفظ، ولو ما اتفق ما ينحفظ وينسأل كاتب الرسالة.   off = بدون مراجع.
 * يتغيّر من الخاص («المراجع مراقب» / «شغل المراجع» / «وقف المراجع») أو من متغيّر REVIEW في Railway.
 */
export const reviewMode = () => { const m = String(S.rmode || process.env.REVIEW || "shadow").toLowerCase(); return m === "on" || m === "enforce" || m === "block" ? "on" : m === "off" ? "off" : "shadow"; };

/* =====================================================================================
   ١) فحص الكود: مين مذكور في الرسالة؟
   ===================================================================================== */
const STOPW = new Set(["د", "دكتور", "دكتوره", "الدكتور", "الدكتوره", "dr", "doctor", "الدكتورة", "دكتورة"]);
const COMMON = new Set(["محمد", "احمد", "عبدالله", "عبد", "علي", "حسن", "حسين", "محمود", "ابراهيم", "خالد", "عمر", "مصطفي", "سيد", "صالح", "يوسف", "عبدالرحمن", "ابو", "ام", "بن", "دين", "الدين", "الله"]);
const GENERIC = new Set(["اخصائي", "اخصائيه", "استشاري", "استشاريه", "طبيب", "طبيبه", "عام", "عامه", "نائب", "مقيم", "طب", "قسم", "عياده", "جراحه"]);
const PFX = ["وال", "بال", "لل", "ول", "لد", "و", "ل", "ب", "د", "ف"];
const fold = s => A.norm(String(s || "")).replace(/\s+/g, " ").trim();
const deAl = t => t.length > 4 && t.startsWith("ال") ? t.slice(2) : t;
const lev1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return e + (a.length - i) + (b.length - j) <= 1; };

/** الرسالة → كلماتها بكل أشكالها («لسحر» = سحر، «وسارة» = سارة، «عبد الصمد» = عبدالصمد) */
export function ctxOf(text) {
  const toks = fold(text).split(" ").filter(Boolean), vars = new Set(), titled = new Set();
  const add = w => { if (w && w.length >= 2) { vars.add(w); vars.add(deAl(w)); } };
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i]; add(w);
    if (STOPW.has(w) && toks[i + 1] && !STOPW.has(toks[i + 1])) { titled.add(deAl(toks[i + 1])); if (/^(عبد|ابو|ام)$/.test(toks[i + 1]) && toks[i + 2]) titled.add(toks[i + 1] + deAl(toks[i + 2])); }   // (3.7.1) «د. سحرر»: الكلمة بعد اللقب أكيد اسم
    for (const p of PFX) if (w.startsWith(p) && w.length - p.length >= 3) add(w.slice(p.length));
    if (/^(عبد|ابو|ام)$/.test(w) && toks[i + 1]) { add(w + toks[i + 1]); add(w + deAl(toks[i + 1])); }
  }
  const latin = (String(text || "").match(/[A-Za-z][A-Za-z'-]{2,}/g) || []).filter(w => !/^(dr|doctor|stop|free|busy|today|tomorrow|late|off|the|and|not|for|all)$/i.test(w)).join(" ");   // اسم مكتوب بالإنجليزي (Dr Magdy)
  return { vars, list: [...vars].filter(x => x.length >= 4), titled: [...titled].filter(x => x.length >= 3), toks, phrase: " " + toks.map(deAl).join(" ") + " ", empty: !toks.length, latin };
}
// كل كلمات أسماء الأطباء (عشان كلمة هي اسم طبيب بالضبط ما تنحسب «غلطة إملائية» لاسم طبيب ثاني: محمد ≠ محمود، حسن ≠ حسين)
let ALLTOK = { sig: "", set: new Set() };
function allTok() {
  const L = A.docs(), sig = L.length + "|" + (A.getBoard()?.updatedAt || 0);
  if (ALLTOK.sig !== sig) { const set = new Set(COMMON); for (const d of L) { const k = keysOf(d); for (const x of [...k.first, ...k.rest]) set.add(x); } ALLTOK = { sig, set }; }
  return ALLTOK.set;
}
// كلمات يومية تشبه أسماء («كل خميس» ≠ الخميسي، «تأمين» ≠ أمين) — ما تنحسب غلطة إملائية لاسم
const FUZZ_STOP = new Set(["خميس", "الخميس", "سبت", "احد", "اثنين", "ثلاثا", "ثلاثاء", "اربعا", "اربعاء", "جمعه", "صباح", "مساء", "اليوم", "بكره", "بكرا", "دوام", "دوامه", "دوامها", "موجود", "موجوده", "تامين", "انتظار", "مواعيد", "استقبال", "حالات", "حاله", "مريض", "مريضه", "دكتور", "دكتوره", "اجازه", "اجازته", "عياده", "فاضي", "فاضيه", "متاخر", "متاخره", "شباب", "جماعه", "جميعا", "سلام", "عليكم",
  "تعبان", "تعبانه", "شبعان", "منشور", "منشوره", "اسعار", "اسامي", "اسماء", "وزير", "مكان", "زمان", "كمان", "مشهور"]);   // (3.7.1) كلمات يومية تشبه أسماء: شعبان، منصور، أسرار، أسامة، الوزيري
// (3.7.1) غلطة الحرف في اسم تنحسب بس لو الكلمة في «مكان اسم»: بعد لقب، أو جنب كلمة حالة أو اسم طبيب، أو الرسالة ٣ كلمات وأقل — «القلب تعبان اليوم» مو «شعبان»
const ST_NEAR = /^(وقف|اوقف|واقف|وقفوا|وقفو|فاضي|فاضيه|متاخر|متاخره|يتاخر|بيتاخر|بتتاخر|اجازه|جازه|اجازته|اجازتها|غايب|غايبه|موجود|موجوده|متواجد|متواجده|مواعيد|زحمه|رجع|رجعت|وصل|وصلت|دخلوا|دخلو|مشغول|مشغوله|دوام|دوامه|دوامها|جاي|جايه|يطلع|تطلع|طلع|طلعت|خلص|خلصت|استقبال|انتظار|مو|مش|غير|اليوم|بكره|بكرا|من|لين|الي|الين|الساعه|ما|عنده|عندها|يوقف|توقف)$/;
function fuzzyOk(C, v) {
  if (!C.__fz) {
    const t = C.toks || [], names = allTok(), ok = new Set();
    const isName = w => { const x = deAl(w); return names.has(x) && !FUZZ_STOP.has(x) && !ST_NEAR.test(x); };
    for (let i = 0; i < t.length; i++) {
      const nb = [t[i - 1], t[i + 1]].filter(Boolean);
      if (t.length <= 3 || i === 0 || nb.some(w => STOPW.has(w) || ST_NEAR.test(w) || isName(w))) { ok.add(t[i]); ok.add(deAl(t[i])); for (const p of PFX) if (t[i].startsWith(p) && t[i].length - p.length >= 3) ok.add(t[i].slice(p.length)); }
    }
    Object.defineProperty(C, "__fz", { value: ok, enumerable: false });
  }
  return C.__fz.has(v);
}
const hitTok = (k, C) => {
  if (C.vars.has(k)) return true;
  if (k.length < 4 || COMMON.has(k)) return false;                                 // الأسماء القصيرة/الشائعة: مطابقة تامة بس
  const names = allTok();
  const other = v => { for (const x of names) if (x !== k && x.length >= 3 && x.length >= v.length && nearTok(v, x)) return true; return false; };   // (3.7.1) تشبه اسم ثاني كمان («أيمن»: إيمان ولا أمين؟) → ما تنحسب لأحد. الحرف الناقص أرجح من الزايد («كرامي» = أكرامي، مو رامي)
  return C.list.some(v => !names.has(v) && !FUZZ_STOP.has(v) && ((k.length >= 5 && lev1(v, k)) || (k.length > v.length && k.startsWith(v) && k.length - v.length <= 2)) && !other(v) && fuzzyOk(C, v));   // حرف واحد غلط/ناقص (للأسماء 5 حروف وطالع) أو اسم مقصوص («اكرا»)
};
const nearTok = (a, b) => a === b || lev1(a, b) || (a.length === b.length && (() => { for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); return false; })());
const keyCache = new Map();
function keysOf(d) {
  const sig = [d.name, d.fullName, ...(d.aliases || []), d.dep].join("|"), c = keyCache.get(d.id);
  if (c && c.sig === sig) return c;
  const first = new Set(), rest = new Set(), spec = new Set();
  const [nm0, ...titles] = String(d.name || "").split(/\s*[–-]\s*/);
  for (const nm of [nm0, d.fullName, ...(d.aliases || [])].filter(Boolean)) {
    const raw = fold(nm).split(" ").filter(x => x && !STOPW.has(x)), t = [];
    for (let i = 0; i < raw.length; i++) {                                         // «أبو الخير» = كلمة وحدة (ابوالخير / ابوخير) — «الخير» لحالها كلمة يومية ما تنحسب
      if (/^(ابو|عبد|ام|بن)$/.test(raw[i]) && raw[i + 1]) { t.push(raw[i] + raw[i + 1], raw[i] + deAl(raw[i + 1])); i++; }
      else if (deAl(raw[i]).length >= 3) t.push(deAl(raw[i]));
    }
    if (t[0]) first.add(t[0]);
    if (/^(ابو|عبد|ام|بن)/.test(t[0] || "") && t[1] && raw[1] && t[1] === raw[0] + deAl(raw[1])) first.add(t[1]);
    for (const x of t.slice(1)) if (!COMMON.has(x)) rest.add(x);
  }
  const depW = new Set(fold(d.dep).split(" ").map(x => deAl(x.replace(/^و(?=.{3,})/, ""))).filter(x => x.length >= 3 && !GENERIC.has(x)));
  for (const x of fold(titles.join(" ")).split(" ").map(deAl)) if (x.length >= 4 && !GENERIC.has(x) && !depW.has(x)) spec.add(x);
  const o = { sig, first: [...first], rest: [...rest], dep: " " + fold(d.dep).split(" ").map(deAl).join(" ") + " ", depW: [...depW], spec: [...spec] };
  keyCache.set(d.id, o); if (keyCache.size > 400) keyCache.clear();
  return o;
}
/** الطبيب مذكور باسمه؟ (الاسم الأول، أو اسم ثاني مميّز — «محمد» في آخر الاسم ما تنحسب). خام: ما يفرّق بين اللي لهم نفس الاسم الأول */
const namedRaw = (d, C) => { const k = keysOf(d); return k.first.some(x => hitTok(x, C)) || k.rest.some(x => hitTok(x, C)) || (!!C.latin && nameScore([String(d.name || "").split(/\s*[–-]\s*/)[0], d.fullName, ...(d.aliases || [])].filter(Boolean), C.latin) >= 3); };
const strongIn = (d, C) => { const k = keysOf(d); return k.rest.some(x => hitTok(x, C)) || (!!C.latin && nameScore([String(d.name || "").split(/\s*[–-]\s*/)[0], d.fullName, ...(d.aliases || [])].filter(Boolean), C.latin) >= 3); };
const stemW = w => { const x = w.replace(/(يه|ي|ه)$/, ""); return x.length >= 3 ? x : w; };   // باطنيه/باطنه/باطني → باطن · جلديه/جلدي → جلد
const depHit = (x, C) => C.vars.has(x) || (x.length >= 4 && (C.stems ||= new Set([...C.vars].filter(v => v.length >= 4).map(stemW))).has(stemW(x)));
const depSaid = (d, C) => { const k = keysOf(d); return (k.dep.trim().length >= 3 && C.phrase.includes(k.dep)) || k.depW.some(x => depHit(x, C)) || k.spec.some(x => C.vars.has(x)); };
// كل كلمات الأقسام والتخصصات في الجدول («دكتور القلب» — «القلب» مو اسم فيه غلطة)
let DEPTOK = { sig: "", set: new Set() };
function depTok() {
  const L = A.docs(), sig = L.length + "|" + L.map(d => d.dep).join("|").length;
  if (DEPTOK.sig !== sig) { const set = new Set(); for (const d of L) { const k = keysOf(d); for (const x of [...k.depW, ...k.spec, ...k.dep.trim().split(" ")]) if (x) { set.add(x); set.add(stemW(x)); } } DEPTOK = { sig, set }; }
  return DEPTOK.set;
}
// اسم شائع (يوسف، حسن…) موجود في اسم طبيب واحد بس في كل الجدول → يدل عليه («د. يوسف» = أسامة يوسف)
let SOLO = { sig: "", map: new Map() };
function soloTok() {
  const L = A.docs(), sig = L.length + "|" + (A.getBoard()?.updatedAt || 0) + "|" + L.map(d => d.name).join("").length;
  if (SOLO.sig !== sig) {
    const cnt = new Map();
    for (const d of L) { const seen = new Set(); for (const nm of [String(d.name || "").split(/\s*[–-]\s*/)[0], d.fullName, ...(d.aliases || [])].filter(Boolean)) for (const x of fold(nm).split(" ").map(deAl)) if (COMMON.has(x) && x.length >= 4) seen.add(x); for (const x of seen) cnt.set(x, [...(cnt.get(x) || []), d.id]); }
    SOLO = { sig, map: new Map([...cnt].filter(([, v]) => v.length === 1).map(([k, v]) => [k, v[0]])) };
  }
  return SOLO.map;
}
/**
 * (3.7.1) مين المسموح يتغيّر عليه من هالنص؟ (بعد تجربة 25/12 على ٦٥٠٠ صيغة)
 *  ١) المذكور باسمه الثاني المميّز («محمد صقر») → هو بس؛ باقي «محمد» مو مقصودين.
 *  ٢) اسم أول لحاله ولأكثر من طبيب («احمد») → لو النص فيه قسم/تخصص («احمد اسنان») ينحصر في أطباء ذاك القسم؛ وإلا كلهم (والبوت يسأل مين).
 *  ٣) اسم شائع ما هو إلا في اسم طبيب واحد («د. يوسف») → هو.
 *  ٤) كلمة بعد لقب (د/دكتور) فيها غلطة حرف وتشبه اسم طبيب واحد بس («د. سحرر») → هو.
 *  ٥) القسم/التخصص لحاله («دكتور العيون») ينحسب بس لو النص ما فيه أي اسم طبيب.
 */
// حرف واحد غلط/ناقص/زايد، أو حرفين متجاورين متبدلين («يوفس» = يوسف)
const dl1 = (a, b) => lev1(a, b) || (a.length === b.length && (() => { for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); return false; })());
// «عبد الحميد» = «عبدالحميد» = «عبدحميد»، «ابو الفضل» = «ابوالفضل»
function canon(toks) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    let w = toks[i];
    if (/^(عبد|ابو|ام|بن)$/.test(w) && toks[i + 1] && !STOPW.has(toks[i + 1])) { w = w + deAl(toks[i + 1]); i++; }
    else w = w.replace(/^(عبد|ابو)ال(?=.{2,})/, "$1");
    out.push(deAl(w));
  }
  return out;
}
const formCache = new Map();
function formsOf(d) {
  const sig = [d.name, d.fullName, ...(d.aliases || [])].join("|"), c = formCache.get(d.id);
  if (c && c.sig === sig) return c.forms;
  const forms = [String(d.name || "").split(/\s*[–-]\s*/)[0], d.fullName, ...(d.aliases || [])].filter(Boolean).map(nm => canon(fold(nm).split(" ").filter(x => x && !STOPW.has(x)))).filter(f => f.length >= 2);
  formCache.set(d.id, { sig, forms }); if (formCache.size > 400) formCache.clear();
  return forms;
}
/**
 * كلمتين ورا بعض (أو أكثر) من اسم طبيب مكتوبين ورا بعض في النص = هو بالتأكيد («محمود إبراهيم»، «خالد يونس»)، حتى لو وحدة فيها غلطة حرف.
 * يرجّع { ids: Set, used: Set(مواضع الكلمات المستهلكة) }
 */
function runMatch(T) {
  const ids = new Set(), used = new Set(), L = A.docs();
  const eq = (a, b) => a === b ? 2 : (a.length >= 4 && b.length >= 4 && dl1(a, b)) || (b.length >= 4 && a.length >= 3 && Math.abs(a.length - b.length) <= 1 && dl1(a, b)) ? 1 : 0;
  let best = [];
  for (const d of L) for (const f of formsOf(d)) for (let i = 0; i < T.length - 1; i++) for (let j = 0; j < f.length - 1; j++) {
    let k = 0, exact = 0, fuzzy = 0;
    while (i + k < T.length && j + k < f.length) { const e = eq(T[i + k], f[j + k]); if (!e) break; if (e === 2) exact++; else if (++fuzzy > 1) break; k++; }
    if (k >= 2 && exact >= 1) best.push({ id: d.id, i, k, score: exact * 2 + fuzzy, full: k === f.length });
  }
  best.sort((a, b) => b.k - a.k || b.score - a.score);
  for (const m of best) {                                                           // الأطول أول؛ نفس المواضع لطبيبين بنفس القوة = الاثنين محتملين
    const pos = Array.from({ length: m.k }, (_, x) => m.i + x), taken = pos.some(p => used.has(p));
    if (taken && !best.some(o => o !== m && o.i === m.i && o.k === m.k && o.score === m.score && ids.has(o.id))) continue;
    ids.add(m.id); pos.forEach(p => used.add(p));
  }
  return { ids, used };
}
function allowedSet(C) {
  if (C.__ok) return C.__ok;
  const L = A.docs(), named = new Set();
  // (٠) كلمتين ورا بعض من الاسم → هو، وكلماته ما تنحسب لغيره («محمود» في «محمد محمود إبراهيم» مو محمود أنس)
  const T = canon(C.toks || []), run = runMatch(T);
  for (const id of run.ids) named.add(id);
  const C2 = run.used.size ? ctxOf(T.filter((_, p) => !run.used.has(p)).join(" ")) : C;
  const raw = L.filter(d => !named.has(d.id) && namedRaw(d, C2)), strong = raw.filter(d => strongIn(d, C2));
  for (const d of strong) named.add(d.id);
  const strongAll = L.filter(d => named.has(d.id));
  const groups = new Map();
  for (const d of raw) if (!named.has(d.id)) for (const f of keysOf(d).first.filter(x => hitTok(x, C2))) groups.set(f, [...(groups.get(f) || []), d]);
  for (const [f, ds] of groups) {
    if (strong.some(x => keysOf(x).first.includes(f))) continue;                    // (١)
    const byDep = ds.filter(d => depSaid(d, C));                                    // (٢)
    for (const d of byDep.length ? byDep : ds) named.add(d.id);
  }
  for (const [tok, id] of soloTok()) if (C2.vars.has(tok) && !L.some(d => keysOf(d).first.includes(tok))) named.add(id);   // (٣) — لو الكلمة اسم أول لطبيب ثاني فهي له
  {                                                                                 // (٤) كلمة بعد لقب وفيها غلطة حرف: لازم تشبه أسماء طبيب واحد بس (والأسماء الشائعة تنحسب في العد)
    const names = allTok(), raw0 = C.toks || [], deps = depTok(), withAl = new Set(raw0.filter(w => w.length > 4 && w.startsWith("ال")).map(deAl));
    for (let p = 0; p < T.length; p++) {
      if (run.used.has(p) || !STOPW.has(T[p - 1] || "") ) continue;
      const v = T[p]; if (v.length < 3 || names.has(v) || FUZZ_STOP.has(v) || STOPW.has(v) || withAl.has(v) || deps.has(v) || deps.has(stemW(v))) continue;
      const near = [...names].filter(x => x.length >= 3 && dl1(v, x));
      if (!near.length) continue;
      const c = L.filter(d => { const k = keysOf(d), all = new Set([...k.first, ...k.rest, ...formsOf(d).flat()]); return near.some(x => all.has(x)); });
      if (c.length === 1 && near.every(x => !COMMON.has(x))) named.add(c[0].id);
    }
    void strongAll;
  }
  const ok = new Set(named);
  if (!named.size) for (const d of L) if (depSaid(d, C)) ok.add(d.id);              // (٥)
  Object.defineProperty(C, "__ok", { value: ok, enumerable: false }); Object.defineProperty(C, "__named", { value: named, enumerable: false });
  return ok;
}
/** الطبيب مذكور باسمه في النص (بعد حصر اللي لهم نفس الاسم الأول) */
export const namedIn = (d, C) => { allowedSet(C); return C.__named.has(d.id); };
/** مسموح يتغيّر عليه: مذكور باسمه، أو بقسمه/تخصصه لما النص ما فيه أي اسم («دكتور العيون وقف») */
export function saidIn(d, C) { return allowedSet(C).has(d.id); }
// الاسم اللي كتبه الذكاء لازم كل كلماته موجودة في النص (مو كلمة وحدة مشتركة مثل «محمد») — وإلا ما ينحسب «الاسم المكتوب»
const nameInText = (nm, C) => { const t = fold(nm).split(" ").filter(x => x && !STOPW.has(x)).map(deAl).filter(x => x.length >= 3); return t.length > 0 && t.every(x => hitTok(x, C) || C.titled?.includes(x)); };
/** الطبيب انحسب من كلمة يومية تشبه اسمه («الخميس» ≈ الخميسي، «تعبان» ≈ شعبان) → مو تحديث ضايع، ما نسأل أحد عنه */
export function dayWordHit(d, text) {
  const C = ctxOf(text), k = keysOf(d);
  return [...C.vars].some(v => FUZZ_STOP.has(v) && [...k.first, ...k.rest].some(x => x.length >= 4 && (lev1(v, x) || x.startsWith(v))));
}
/** كل الأطباء المذكورين بأسمائهم في نص */
export const namedDoctors = text => { const C = ctxOf(text); return A.docs().filter(d => namedIn(d, C)); };

const KEEP = ["unclear", "question", "unknown", "quiet", "hard", "assumed"];
const carry = (out, evs) => { for (const k of KEEP) if (evs[k] !== undefined) out[k] = evs[k]; return out; };
/**
 * يثبّت طبيب كل حدث بالكود، ويشيل أي حدث على طبيب ما انذكر في الرسالة.
 * يرجّع { evs, dropped:[{e, doc, why}], fixed:[{from, to}], amb:[{name, cands}], ids }
 */
export function gateEvents(evs, { text = "", quoted = "", by = "", selfId = "" } = {}) {
  const C = ctxOf([text, quoted].filter(Boolean).join("\n")), L = A.docs();
  const anyNamed = L.some(d => namedIn(d, C));
  const out = [], dropped = [], fixed = [], amb = [], ids = new Set();
  for (const e of Array.from(evs || [])) {
    const byId = e.doctor_id ? L.find(x => x.id === e.doctor_id) || null : null;
    const nm = String(e.name || "").replace(/^(د|دكتور|دكتوره|دكتورة)\.?\s+/, "").trim();
    const byName = nm ? A.matchDoctor(nm, e.dept) : null;
    const nameSaid = !!nm && nameInText(nm, C);
    const self = d => !!selfId && d.id === selfId && !anyNamed;                       // الطبيب كتب عن نفسه وما ذكر أحد ثاني
    let d = null;
    const okSet = allowedSet(C), nmd = L.filter(x => namedIn(x, C));
    if (byName && nameSaid && (okSet.has(byName.id) || !nmd.length)) d = byName;       // الاسم المكتوب يطابق طبيب واحد → هو (حتى لو الذكاء نسخ رمز غيره) — (3.7.1) وما يخالف المذكورين بالكود («مجد كامل» = أمجد كامل، مو مجد العدواني)
    else if (byId && (saidIn(byId, C) || self(byId))) d = byId;
    else if (byName && (saidIn(byName, C) || self(byName))) d = byName;
    else if (nameSaid && nmd.length === 1) d = nmd[0];                               // (3.7.1) الرسالة ما فيها إلا طبيب واحد، والحدث عن اسم مكتوب فيها → هو
    else if (!byId && !byName) { out.push(e); continue; }                           // اسم ما له طبيب في الجدول → المسار العادي (مين تقصد / طبيب جديد)
    else { dropped.push({ e, doc: byId || byName, why: `د. ${A.shortName((byId || byName).name)} ما انذكر في الرسالة` }); continue; }
    if (byId && byId.id !== d.id) fixed.push({ from: A.shortName(byId.name), to: A.shortName(d.name) });
    if (nm && !byName) {                                                            // الاسم ينطبق على أكثر من طبيب (نفس الاسم الأول) → المراجع يدري، ولو ما فيه قرينة ينسأل الكاتب
      const f0 = fold(nm).split(" ").filter(x => x && !STOPW.has(x)).map(deAl)[0] || "";
      let c = nameCandidates(nm, L, A.norm).filter(x => keysOf(x).first.includes(f0));
      { const c2 = c.filter(x => saidIn(x, C)); if (c2.length) c = c2; }             // (3.7.1) «احمد اسنان»: الخيارات أطباء الأسنان اللي اسمهم أحمد بس
      if (c.length > 1 && c.some(x => x.id === d.id) && !amb.some(a => a.name === nm)) amb.push({ name: nm, ids: c.slice(0, 5).map(x => x.id), cands: c.slice(0, 5).map(x => `${A.shortName(x.name)} (${x.dep})`), ev: { ...e } });
    }
    ids.add(d.id);
    out.push({ ...e, doctor_id: d.id });
  }
  return { evs: carry(out, evs || []), dropped, fixed, amb, ids: [...ids] };
}

const DOC_ACTS = new Set(["status", "cancel_plan", "schedule", "info", "vacation", "end_vacation", "remove_doctor", "alias", "remove_alias", "move_doctor", "branch_day", "cancel_vacation"]);
export const BOARD_ACTS = DOC_ACTS;
/** نفس الفحص لأفعال الخاص: الطبيب لازم مذكور في كلام أنس (أو الرسالة اللي يرد عليها، أو آخر كلامه) */
export function gateActions(actions, { text = "", quoted = "", recent = "", lastBot = "" } = {}) {
  const L = A.docs();
  // (3.7.1) رسالة أنس (واللي يرد عليها) ذكرت أطباء → هم بس المسموحين. ما ذكرت أحد (متابعة قصيرة «خلها ثابتة») → آخر كلامه، وبعدها آخر رد للبوت
  let C = ctxOf([text, quoted].filter(Boolean).join("\n"));
  if (!L.some(d => namedIn(d, C)) && recent) C = ctxOf([text, quoted, recent].filter(Boolean).join("\n"));
  if (!L.some(d => namedIn(d, C)) && lastBot) C = ctxOf([text, quoted, recent, lastBot].join("\n"));
  const blocked = [], fixed = [];
  const out = (actions || []).map(a => {
    if (!DOC_ACTS.has(a.type) || a.__auto || a.__bad) return a;
    let x = a;
    const d0 = a.doctor_id ? L.find(z => z.id === a.doctor_id) : null;
    if (d0) {
      const bn = a.doctor_name ? A.matchDoctor(String(a.doctor_name).replace(/^(د|دكتور|دكتوره|دكتورة)\.?\s+/, "")) : null;
      if (bn && bn.id !== d0.id && nameInText(a.doctor_name, C)) { x = { ...x, doctor_id: bn.id }; fixed.push({ from: A.shortName(d0.name), to: A.shortName(bn.name) }); }
      else if (!saidIn(d0, C)) { blocked.push(A.shortName(d0.name)); return { ...x, __bad: `د. ${A.shortName(d0.name)} ما انذكر في كلامك — ما غيّرت عليه شي. لو هو المقصود اكتب اسمه` }; }
    }
    const b = a.until_return_of ? L.find(z => z.id === a.until_return_of) : null;
    if (b && !saidIn(b, C)) { blocked.push(A.shortName(b.name)); return { ...x, __bad: `«لين يرجع د. ${A.shortName(b.name)}» — هو ما انذكر في كلامك. اكتب اسم الطبيب اللي يرجع` }; }
    return x;
  });
  if (blocked.length) stat("blocked", blocked.length);
  return { actions: out, blocked, fixed };
}
/**
 * (3.7.1) «اللي قاله» لازم يطابق «اللي بيحفظه»: البوت كتب في رده أسماء أطباء، والأفعال على أطباء غيرهم (خطأ 25/12: كتب «منال ووجدان» وحفظ على غيرهم).
 * الشرط: فعل على طبيب ما انذكر في رد البوت ولا في رسالة أنس نفسها (own) + طبيب انذكر في الرد وما له أي فعل = تبديل → ينمنع.
 * يرجّع { actions, swapped: [أسماء] }
 */
export function sayDo(actions, said = "", own = "") {
  const C = ctxOf(said), L = A.docs(), saidIds = L.filter(d => namedIn(d, C)).map(d => d.id), CO = ctxOf(own);
  const acts = (actions || []).filter(a => DOC_ACTS.has(a.type) && !a.__auto && !a.__bad && a.doctor_id);
  if (!saidIds.length || !acts.length) return { actions, swapped: [] };
  const used = new Set(acts.flatMap(a => [a.doctor_id, a.until_return_of]).filter(Boolean));
  if (!saidIds.some(id => !used.has(id))) return { actions, swapped: [] };            // كل اللي ذكرهم لهم أفعال → ما فيه تبديل
  const swapped = [];
  const out = (actions || []).map(a => {
    if (!acts.includes(a) || saidIds.includes(a.doctor_id)) return a;
    const d = L.find(x => x.id === a.doctor_id), nm = d ? A.shortName(d.name) : a.doctor_id;
    if (d && own && namedIn(d, CO)) return a;                                       // أنس كتب اسمه في رسالته نفسها → مو تبديل (الرد بس ما ذكره)
    swapped.push(nm);
    return { ...a, __bad: `كنت بحفظ على د. ${nm} وهو مو اللي في كلامي — ما حفظت عليه شي` };
  });
  if (swapped.length) stat("saydo", swapped.length);
  return { actions: out, swapped };
}
/**
 * (3.7.2) «قال بيشيله من الجدول» لازم يقابله فعل شيل فعلاً — 26/12: الرد «بشيل د. رامي من الجدول نهائياً» وانحفظ «في فرع فرع».
 * لو الرد يوعد بالشيل وما فيه remove_doctor → أفعال الطبيب المذكور في نفس الجملة تتوقف (ما ينحفظ شي بدل الشيل).
 */
// الشيل لازم يكون للطبيب نفسه («بشيله…» أو «بشيل د. فلان…») — «بشيل الدوام المؤقت / الخطة / الحالة من الجدول» مو شيل طبيب
const RM_SAY = /(^|\s)(بشيله|بشيلها|باشيله|باشيلها|اشيله|اشيلها|بحذفه|بحذفها|شلته|شلتها|حذفته|حذفتها)(\s|$)|(^|\s)(بشيل|باشيل|اشيل|بحذف|احذف|شلت|حذفت)\s+(د|دكتور|دكتوره|الدكتور|الدكتوره|الطبيب|الطبيبه)(\s|$)/, RM_OBJ = /من\s+(ال)?جدول|نهائي/;
const RM_NEG = /(^|\s)(ما|مو|مش|لا|لن|لو|اذا|ان|تبغي|تبغاني|تبي|تبيني|تبغا|ودك|ممكن|اقدر|هل|بدون\s+ما|قبل\s+ما)(\s|$)/;
export function sayKind(actions, said = "") {
  const acts = (actions || []).filter(a => DOC_ACTS.has(a.type) && !a.__auto && !a.__bad && a.doctor_id);
  if (!acts.length || acts.some(a => a.type === "remove_doctor")) return { actions, off: [] };
  const L = A.docs(), off = new Set();
  for (const cl of String(said || "").replace(/(^|[\s(«])(د|دكتور|دكتوره|دكتورة)\s*\.\s*/g, "$1د ").split(/[.\n،؛!؟?]+/)) {
    const t = cl.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْـ]/g, "").replace(/\s+/g, " ").trim();
    if (!t || !RM_SAY.test(t) || !RM_OBJ.test(t) || RM_NEG.test(t)) continue;
    const C = ctxOf(cl), ids = L.filter(d => namedIn(d, C)).map(d => d.id);
    for (const a of acts) if (!ids.length || ids.includes(a.doctor_id)) off.add(a);
  }
  if (!off.size) return { actions, off: [] };
  stat("saykind", off.size);
  const nm = a => { const d = L.find(x => x.id === a.doctor_id); return d ? A.shortName(d.name) : a.doctor_id; };
  return { actions: actions.map(a => off.has(a) ? { ...a, __bad: `قلت إني بشيل د. ${nm(a)} من الجدول، واللي كان بينحفظ شي ثاني — ما حفظت شي. لو تبغاه ينشال اكتب «شيل د. ${nm(a)} نهائياً»` } : a), off: [...new Set([...off].map(nm))] };
}
/** أسماء الأطباء المذكورين (مع رموزهم) — للذكاء لما نطلب منه يعيد الأفعال بالرموز الصح */
export const namedList = text => namedDoctors(text).slice(0, 12).map(d => `${A.shortName(d.name)} = ${d.id} (${d.dep})`);

/* =====================================================================================
   ٢) المراجع الثاني
   ===================================================================================== */
const REVIEW_SYS = () => `أنت «المراجع الثاني» لبوت عيادات سابا (فرع البوادي، جدة). البوت قرأ رسالة (من قروب الاستقبال أو من المشرف أنس) مكتوبة بسرعة باللهجة السعودية/المصرية، وناوي يغيّر جدول الأطباء. شغلك قبل الحفظ: هل «اللي ناوي يسويه» هو بالضبط اللي تقوله الرسالة؟
تأكد من أربعة أشياء لكل سطر:
١) الطبيب: هو المذكور في الرسالة نفسها (أو المقتبسة)، مو طبيب ثاني بنفس الاسم الأول أو من قسم ثاني.
٢) نوع التغيير (وقف، فاضي، غير متواجد، متأخر، دوام اليوم، إجازة، دوام ثابت…).
٣) اليوم/التاريخ (اليوم، بكرة، يوم محدد، من…إلى).
٤) الأوقات: مكتوبة في الرسالة (ما فيه وقت مخترع، و«5 العصر» مو 5 الفجر).
وتأكد إنه ما فات البوت تغيير ثاني واضح في الرسالة لطبيب.
الحكم:
- ok = كل شي مطابق. تطبيق «قواعد الفهم» تحت صح، لا تعتبره غلط. ولو الرسالة سوالف مو عن حالة طبيب و«اللي ناوي يسويه» فاضي → ok.
- wrong = اختلاف واضح. اكتب why بسطر قصير، واكتب في right الصح كاملاً بجملة عادية كأنها رسالة قروب (مثال: «د. خالد علام غير متواجد بكرة»). لو الصح «ولا شي» اكتب right = "ولا شي".
- unsure = الرسالة نفسها تحتمل أكثر من معنى وما فيه قرينة تحسم (مثل اسم أول لأكثر من طبيب بدون قسم). اكتب why بسطر.
لا تخترع معلومة مو في الرسالة. لا تكون متشدد في الصياغة: المهم المعنى (الطبيب، النوع، اليوم، الوقت).${lessonsBlock({ maxFix: 6 })}`;
const REVIEW_SCHEMA = { type: "OBJECT", properties: { verdict: { type: "STRING", enum: ["ok", "wrong", "unsure"] }, why: { type: "STRING" }, right: { type: "STRING" } }, required: ["verdict"] };
const shTxt = sh => (sh || []).map(x => A.hm(x.s) + "–" + A.hm(x.e)).join(" و ") || "—";
function docLine(d) { return `${A.shortName(d.name)}${(d.aliases || []).length ? " (" + d.aliases.slice(0, 3).join(" / ") + ")" : ""} | ${d.dep} | ${(d.workdays || []).map(i => DAYN[i]).join("،") || "—"} ${shTxt(d.shifts)}`; }
function headLine() { const t = A.nowR(); return `اليوم: ${DAYN[t.wd]} ${t.iso} — الساعة الحين ${A.hm(t.m)} (بكرة ${DAYN[(t.wd + 1) % 7]} ${A.isoPlus(t.iso, 1)})`; }
function relDocs(text, ids = []) {
  const C = ctxOf(text), L = A.docs(), pick = new Map();
  for (const d of L) if (ids.includes(d.id) || namedIn(d, C)) pick.set(d.id, d);
  for (const d of [...pick.values()]) { const f = keysOf(d).first; for (const x of L) if (!pick.has(x.id) && keysOf(x).first.some(k => f.includes(k))) pick.set(x.id, x); }   // نفس الاسم الأول → يشوفهم المراجع
  return [...pick.values()].slice(0, 14).map(docLine).join("\n") || "—";
}
const riskyKinds = new Set(["vacation", "returns", "schedule_change", "new_doctor", "leaves_branch", "moved", "info_change"]);
/**
 * يراجع خطة البوت. يرجّع { v: "ok" | "wrong" | "unsure" | "none", why, right }
 * none = المراجع مو متاح (بدون مفتاح / وصل السقف / فشل) → الحارس يكمل بفحص الكود بس.
 */
export async function review({ text = "", quoted = "", by = "", lines = [], ids = [], amb = [], risky = true, who = "قروب الاستقبال", quiet = false } = {}) {
  const stat = quiet ? () => {} : gstat;
  if (reviewMode() === "off") return { v: "none", why: "" };
  if (SCOPE() === "risky" && !risky) { stat("rv_skip"); return { v: "none", why: "" }; }
  const user = [headLine(), `المصدر: ${who} — الكاتب: ${by || "—"}`, quoted ? `رسالة مقتبسة (يرد عليها): «${one(quoted, 700)}»` : "", `الرسالة: «${String(text).slice(0, 1500)}»`, "",
    `أطباء لهم علاقة (الاسم | القسم | دوامه بالجدول):\n${relDocs([text, quoted].join("\n"), ids)}`,
    amb.length ? `تنبيه: الاسم «${amb[0].name}» ينطبق على أكثر من طبيب: ${amb[0].cands.join("، ")} — لو ما فيه قرينة في الرسالة (قسم، دوام، رسالة مقتبسة) فالحكم unsure.` : "", "",
    `اللي ناوي البوت يسويه:\n${lines.length ? lines.join("\n") : "(ولا شي)"}`].filter(x => x !== "").join("\n");
  const out = await aiStrong({ system: REVIEW_SYS(), parts: [{ text: user }], schema: REVIEW_SCHEMA, maxTokens: 400, timeout: 12000, label: "المراجع الثاني", check: o => ["ok", "wrong", "unsure"].includes(o?.verdict) }).catch(() => null);
  if (!out) { stat("rv_none"); return { v: "none", why: "" }; }
  stat("rv_" + out.verdict);
  return { v: out.verdict, why: one(out.why, 160), right: String(out.right || "").trim().slice(0, 300) };
}
/**
 * (3.7.1) «مراقب بس»: التغيير انحفظ خلاص بفحص الكود — المراجع يقول رأيه بعدها وينسجّل (عدد + آخر الاعتراضات). ما يوقف شي، ما يسأل أحد، ولو فشل ما يأثر.
 * يرجّع Promise (للاختبار) أو null لو الوضع مو «مراقب».
 */
export function shadowReview(args = {}, code = "") {
  if (!A || reviewMode() !== "shadow" || !strongReady()) return null;
  return review({ ...args, quiet: true }).then(rv => {
    if (!rv || rv.v === "none") return rv;
    stat("sh_" + rv.v);
    if (rv.v !== "ok") { S.shadow = [...(S.shadow || []), { at: Date.now(), day: A.nowR().iso, by: String(args.by || "").slice(0, 40), text: one(args.text, 200), did: one((args.lines || []).join(" | "), 200), v: rv.v, why: rv.why || "", right: rv.right || "", code }].slice(-60); save(); }
    return rv;
  }).catch(() => null);
}
export const isRisky = evs => Array.from(evs || []).some(e => riskyKinds.has(e.kind) || e.__week || e.__tmp) || new Set(Array.from(evs || []).map(e => e.doctor_id || e.name)).size > 1;

const CHOOSE_SYS = () => `أنت «المراجع الثاني» لبوت عيادات سابا (فرع البوادي). البوت فهم رسالة عن دوام طبيب، بس التغيير له أكثر من معنى ممكن، وقدامك الخيارات.
اختر الخيار اللي تقوله الرسالة نفسها (حسب «قواعد الفهم» تحت). pick = رقم الخيار.
sure = true بس لو الرسالة تحسمها بوضوح (كلمة صريحة مثل: اليوم، بكرة، كل خميس، ثابت، دائم، من يوم…، لين يرجع فلان، أو قسم/دوام يحدد الطبيب).
لو الرسالة ما فيها شي يحسم → sure = false و pick = 0. لا تخمّن.${lessonsBlock({ maxFix: 6 })}`;
const CHOOSE_SCHEMA = { type: "OBJECT", properties: { pick: { type: "INTEGER" }, sure: { type: "BOOLEAN" }, why: { type: "STRING" } }, required: ["pick", "sure"] };
/** يختار من خيارات (بدل ما ينسأل أنس). يرجّع { pick: فهرس من 0 أو -1، sure, why } */
export async function choose({ text = "", quoted = "", by = "", question = "", labels = [], ids = [] } = {}) {
  const user = [headLine(), `الكاتب: ${by || "—"}`, quoted ? `رسالة مقتبسة: «${one(quoted, 500)}»` : "", `الرسالة: «${String(text).slice(0, 1200)}»`, "", `أطباء لهم علاقة:\n${relDocs([text, quoted].join("\n"), ids)}`, "", `السؤال: ${question}`, ...labels.map((l, i) => `${i + 1}) ${l}`)].filter(x => x !== "").join("\n");
  if (reviewMode() === "off") return { pick: -1, sure: false, why: "", none: true };
  const out = await aiStrong({ system: CHOOSE_SYS(), parts: [{ text: user }], schema: CHOOSE_SCHEMA, maxTokens: 300, timeout: 12000, label: "المراجع: اختيار", check: o => Number.isInteger(o?.pick) }).catch(() => null);
  if (!out) { stat("ch_none"); return { pick: -1, sure: false, why: "", none: true }; }
  const i = out.pick >= 1 && out.pick <= labels.length ? out.pick - 1 : -1, sure = !!out.sure && i >= 0;
  stat(sure ? "ch_sure" : "ch_unsure");
  return { pick: i, sure, why: one(out.why, 140) };
}

/* =====================================================================================
   ٣) «تراجع»: نسخة قبل التغيير (من ذاكرة البوت — صفر قراءات) والرجوع لها
   ===================================================================================== */
const rawDoc = (b, id) => { for (const p of b?.departments || []) for (const d of p.doctors || []) if (d.id === id) return d; return null; };
function buildSnap(ids, b, td, pl) {
  const t = A.nowR(), ok = !!td && td.date === t.iso;
  b ||= {}; pl ||= {};
  ids = [...new Set((ids || []).filter(Boolean))];
  return { at: Date.now(), day: t.iso, ids,
    st: Object.fromEntries(ids.map(id => [id, ok && td.st?.[id] ? clone(td.st[id]) : null])),
    sched: ok ? (td.scheduled || []).filter(x => ids.includes(x.key)).map(clone) : [],
    planIds: (pl.items || []).map(i => i.id),
    planMine: (pl.items || []).filter(i => ids.includes(i.doctorId)).map(clone),
    docs: Object.fromEntries(ids.map(id => [id, clone(rawDoc(b, id))])),
    away: (b?.awayDays || []).filter(x => ids.includes(x.doctorId)).map(x => ({ ...x })), vacs: (b.vacations || []).filter(v => ids.includes(v.doctorId)).map(clone) };
}
// (3.8.3) آخر اسم معروف لكل طبيب: «المحفوظ الآن» بعد حذف طبيب كان يكتب رقمه الخام «(d12ab) — مو موجود في الجدول». النسخة تنأخذ قبل أي تغيير، فالاسم ينحفظ هنا قبل الحذف.
const NAMES = new Map();
const remember = () => { try { for (const d of A.docs()) if (d?.id && d.name) NAMES.set(d.id, A.shortName(d.name)); if (NAMES.size > 600) NAMES.clear(); } catch { /* */ } };
export function snapshot(ids) { remember(); return buildSnap(ids, A.getBoard(), A.getToday(), A.getPlan()); }
/**
 * (3.7.1) نفس النسخة لكن من نسخة المخزن (store.js) اللي تتحدّث لحظة الكتابة نفسها — صفر قراءات من Firebase.
 * نسخة group.js (board/today/planCur) تتأخر جزء من الثانية بعد أي كتابة؛ ولو أخذنا منها مباشرة بعد «تراجع» طلعت النسخة قديمة.
 */
export async function snapshotFresh(ids) {
  remember();
  try {
    const [b, td, pl] = await Promise.all(["board/bawadi", "board/bawadi_today", "board/bawadi_plan"].map(p => A.db.doc(p).get().then(d => (d.exists === false ? null : d.data()) || null)));
    return buildSnap(ids, b, td, pl);
  } catch (e) { A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: نسخة التراجع"); return snapshot(ids); }
}
export function saveUndo(code, { by = "", text = "", snap, what = "" }) {
  if (!code || !snap?.ids?.length) return "";
  S.undo[code] = { at: Date.now(), by: String(by).slice(0, 40), text: one(text, 200), what: one(what, 200), snap, undone: 0 };
  save(); return code;
}
export const lastUndo = (maxAgeMs = 6 * 3600e3) => Object.entries(S.undo).filter(([, v]) => !v.undone && Date.now() - v.at < maxAgeMs).sort((a, b) => b[1].at - a[1].at)[0]?.[0] || "";
export const lastUndoAt = () => { const k = lastUndo(); return k ? S.undo[k].at : 0; };
export const undoCodeIn = txt => { const m = /#([RU][A-Z0-9]{2,3})(?![A-Z0-9])/.exec(String(txt || "")); return m && S.undo[m[1]] ? m[1] : ""; };
const J = x => JSON.stringify(x ?? null);
/** يرجّع أطباء ids لحالتهم في النسخة snap: حالة اليوم، الخطط، الدوام الثابت، الإجازات. mode: "undo" (تراجع) أو "keep" (رجّع اللي كان محفوظ بعد التغيير) */
const TEL_W = /تحويل|تلفون|تليفون|تلفيون|تيلفون/;
async function applySnap(snap, ids, mode = "undo") {
  const t = A.nowR(), did = [], names = ids.map(id => { const d = A.docs().find(x => x.id === id); return d ? "د. " + A.shortName(d.name) : id; });
  await A.db.runTransaction(async tx => {
    const ref = A.db.doc("board/bawadi_today"), cur = (await tx.get(ref)).data();
    if (!cur || cur.date !== snap.day) return;                                      // يوم ثاني: حالات ذاك اليوم خلصت لحالها
    let ch = false; cur.st ||= {};
    for (const id of ids) { const was = snap.st[id] || null; if (J(cur.st[id]) !== J(was)) { if (was) cur.st[id] = was; else delete cur.st[id]; ch = true; } }
    const sc = (cur.scheduled || []).filter(x => !ids.includes(x.key)).concat((snap.sched || []).filter(x => ids.includes(x.key)));
    if (J(sc) !== J(cur.scheduled || [])) { cur.scheduled = sc; ch = true; }
    const ev = mode === "undo" ? (cur.events || []).filter(x => !(ids.includes(x.doctorId) && (x.at || 0) >= snap.at - 2000))
      : (cur.events || []).filter(x => !(x.kind === "undo" && ids.includes(x.doctorId) && (x.at || 0) >= snap.at - 2000));   // keep: نشيل إشعار «تراجع» اللي طلع قبل شوي
    if (ev.length !== (cur.events || []).length) { cur.events = ev; ch = true; }
    if (!ch) return;
    if (mode === "undo") for (const id of ids) { const d = A.docs().find(x => x.id === id); if (d) cur.events.push({ id: uid(), at: Date.now(), kind: "undo", doctorId: id, name: A.shortName(d.name), dep: d.dep, room: d.room || "", ext: d.ext || "", info: "التغيير الأخير عليه انلغى — رجعت حالته مثل ما كانت", title: "↩️ تراجع", color: "blue", by: "البوت (تراجع)" }); }
    cur.events = (cur.events || []).slice(-40);
    tx.set(ref, cur); did.push("حالة اليوم");
  });
  await A.db.runTransaction(async tx => {
    const ref = A.db.doc("board/bawadi_plan"), cur = (await tx.get(ref)).data() || {}, items = cur.items || [];
    const next = items.filter(i => !(ids.includes(i.doctorId) && !snap.planIds.includes(i.id)));
    for (const p of (snap.planMine || []).filter(p => ids.includes(p.doctorId))) if (p.date > t.iso && !next.some(i => i.id === p.id)) next.push(p);
    if (J(next) !== J(items)) { tx.set(ref, { ...cur, items: next, at: Date.now() }); did.push("الخطط الجاية"); }
  });
  await A.db.runTransaction(async tx => {
    const ref = A.db.doc("board/bawadi"), prev = A.db.doc("board/bawadi_prev"), cur = (await tx.get(ref)).data(); if (!cur) return;
    const next = clone(cur); let ch = false;
    for (const p of next.departments || []) for (let i = 0; i < (p.doctors || []).length; i++) {
      const d = p.doctors[i], was = snap.docs?.[d.id] ? clone(snap.docs[d.id]) : null; if (!ids.includes(d.id) || !was) continue;
      // (3.9.4) التلفون حق العيادة: التراجع يرجّعه بس لو التغيير نفسه كان عن التلفون، وإلا يبقى رقم العيادة الحالي
      const r = normRoom(was.room);
      if (r && next.phones && normTel(was.ext) !== telOf(next, r)) { if (snap.tel && r === normRoom(d.room)) setTel(next, r, was.ext); else was.ext = telOf(next, r) || was.ext || ""; }
      if (J(d) !== J(was)) { p.doctors[i] = was; ch = true; }
    }
    const mine = (next.vacations || []).filter(v => ids.includes(v.doctorId)), want = (snap.vacs || []).filter(v => ids.includes(v.doctorId));
    if (J(mine) !== J(want)) { next.vacations = (next.vacations || []).filter(v => !ids.includes(v.doctorId)).concat(want); ch = true; }
    if (snap.away) { const K = L => J((L || []).filter(x => ids.includes(x.doctorId) && x.date >= t.iso)); if (K(next.awayDays) !== K(snap.away)) { next.awayDays = (next.awayDays || []).filter(x => !ids.includes(x.doctorId)).concat(snap.away.filter(x => ids.includes(x.doctorId))); ch = true; } }   // (3.8.0) «يوم في فرع ثاني» يرجع مع التراجع
    if (!ch) return;
    next.log = [{ at: Date.now(), by: mode === "undo" ? "البوت (تراجع)" : "البوت (تصحيح)", what: mode === "undo" ? `تراجع عن تغيير ${names.join("، ")}` : `رجّعت تغيير ${names.join("، ")} (ما يخصه التصحيح)` }, ...(cur.log || [])].slice(0, 60);
    next.updatedAt = Date.now(); next.updatedBy = "البوت";
    tx.set(prev, { ...cur, savedAt: Date.now(), replacedBy: mode === "undo" ? "تراجع (الحارس)" : "تصحيح (الحارس)" }); tx.set(ref, next); did.push("الجدول الثابت/الإجازات");
  });
  return { did, names };
}
/** «تراجع»: يرجّع أطباء التغيير لحالهم قبله. only = جزء من أطباء التغيير (تصحيح يخص طبيب واحد) — الباقي يبقى ويقدر يتراجع عنه بعدين */
export async function undo(code, only = null) {
  const u = S.undo[code];
  if (!u) return { ok: false, why: "ما لقيت هالتغيير عندي (يمكن مر عليه أكثر من يومين)" };
  if (u.undone) return { ok: false, why: "هذا تراجعت عنه قبل" };
  const left = u.snap.ids.filter(id => !(u.gone || []).includes(id));
  const ids = only?.length ? left.filter(id => only.includes(id)) : left;
  if (!ids.length) return { ok: false, why: "ما بقي فيه شي أتراجع عنه" };
  u.snap.tel = TEL_W.test(`${u.text || ""} ${u.what || ""}`);
  const { did, names } = await applySnap(u.snap, ids, "undo");
  u.gone = [...(u.gone || []), ...ids];
  if (u.snap.ids.every(id => u.gone.includes(id))) u.undone = Date.now();
  save(); stat("undone");
  return { ok: true, did, names, ids };
}

/* ---------- (3.7.1) التصحيح = تراجع عن الغلط أول، ثم تطبيق الصح ---------- */
const COR_START = /^(لا+|لاء|غلط|غلطان|غلطت|خطا|مو كذا|مو كدا|مو كده|مش كذا|مش كده|مش كدا|مو صح|مش صح|ماهو صح|مهو صح|موب صح|صحح|صححه|صححها|قصدي|اقصد|المقصود)(?=\s|$|[،,.!:؟?])/;
const COR_ANY = /(?:^|\s)(غلط|غلطان|غلطت|خطا|مو كذا|مش كده|مو صح|مش صح|قصدي|اقصد|المقصود|ما قلت|ماقلت|ليش (?:حطيت|سجلت|حفظت|غيرت|سويت))(?=\s|$|[،,.!:؟?])/;
const NEG_G = /(?:^|\s)(?:مو|مش|موب|مب|ماهو|مهو|ما هو|ليس)\s+((?:\S+\s+){0,3}\S+)/g;
// «لا» لحالها بعد «↩️ غلط؟» = «لا، مو غلط» — و«لا خلاص / لا عادي / لا تنسى…» كلام عادي مو تصحيح
const NOT_COR = /^(?:لا+|لاء)(?:\s+(?:خلاص|عادي|تمام|مشكله|مشكل|باس|شكرا|يهمك|تنس\S*|صح|صحيح|زين|حلو|كويس|مضبوط|ولا شي|شي|يعطيك\S*)(?:\s.*)?)?[\s،,.!]*$/;
// (3.8.0) كلام عادي بعد التقرير ما يرجّع التغيير: «مو غلط» / «ما فيه غلط» / «لا تتراجع» / «لا ما عليك» / «لا كذا تمام»
const POLITE = /(?:^|\s)(?:مو|مش|موب|مب|ماهو|مهو|ما\s*في|ما\s*فيه|مافي|مافيه|بدون|ليس|ولا)\s+(?:اي\s+)?(?:غلط|غلطان|غلطانه|غلطت|خطا|مشكله|مشكل|لازم|مهم|ضروري|شي)(?=\s|$)|(?:^|\s)(?:لا\s+تتراجع|لا\s+ترجع|لا\s+ترجعه|لا\s+ترجعها|ما\s+(?:ابي|ابغي|ابغا|ابيك|ودي)\s+(?:ا|ت)تراجع)(?=\s|$)/;
const POLITE_NO = /^(?:لا+|لاء)\s+(?:ما\s+عليك|ما\s+عليه|كذا|كده|كدا|هيك|الله|بارك|مشكور|تسلم|حبيبي|ابد|ابدا|بس\s+(?:حبيت|كنت|ابي\s+اتاكد)|خليه|خله|خلها|خليها|انا|احنا|يا)(?:\s|$)/;
// «لا أحد يدخل لدكتور فلان» / «لا يستقبل» / «لا تحولون له» = طلب جديد، مو تصحيح للي قبله
const NEW_ORDER = /^(?:لا+|لاء)\s+(?:احد|حد|يوجد|(?:ي|ت)(?:دخل|ستقبل|حول|اخذ|رسل|حجز|عطي|داوم|جي)\S*)(?:\s|$)/;
// فيه شي يتصحح؟ وقت أو يوم أو حالة أو كلمة خطأ صريحة — «لا» لحالها مع كلام عام ما تكفي
const HAS_FIX = /\d|(?:^|\s)[وبل]?(?:اليوم|بكره|بكرا|بكري|غدا|باكر|امس|بعده|(?:ال)?(?:سبت|احد|اثنين|ثلاثاء|ثلاثا|ثلوث|اربعاء|اربعا|ربوع|خميس|جمعه)|الاسبوع|الصبح|الظهر|العصر|المغرب|الليل|صباح\S*|مساء\S*|اجازه|اجازته|اجازتها|موجود|موجوده|متواجد|متواجده|غايب|غايبه|وقف|فاضي|فاضيه|متاخر|متاخره|مواعيد|زحمه|دوام|دوامه|دوامها|ثابت|مؤقت|موقت|بديل|بديله|بديلها|فرع|يرجع|ترجع|يطلع|تطلع)(?=\s|$)/;
const HARD_ERR = /(?:^|\s)(?:غلط|غلطان|غلطت|خطا|مو كذا|مو كدا|مو كده|مش كذا|مش كده|مش كدا|مو صح|مش صح|ماهو صح|مهو صح|موب صح|قصدي|اقصد|المقصود|صحح\S*|ما قلت|ماقلت|ليش (?:حطيت|سجلت|حفظت|غيرت|سويت))(?=\s|$)/;
const GEN_NEG = /(?:^|\s)(?:مو|مش|موب|مب|ماهو|مهو|ليس)\s+(?:يوم\s+|في\s+|من\s+|الساعه\s+)?(?:\d|اليوم|بكره|بكرا|غدا|باكر|امس|(?:ال)?(?:سبت|احد|اثنين|ثلاثاء|ثلاثا|ثلوث|اربعاء|اربعا|ربوع|خميس|جمعه)|الصبح|الظهر|العصر|المغرب|الليل|ثابت|وقف|اجازه)/;                       // «بعد بكرة مو بكرة» / «8 مش 9» — تنحسب تصحيح بس لو سحب تقرير التغيير نفسه
/**
 * هل كلام أنس تصحيح لتغيير انحفظ؟ (بالكود، مو بيد الذكاء)
 *  - سحب تقرير التغيير (فيه #رمز) وكتب كلمة تصحيح («لا…»، «غلط»، «قصدي…»، «مو فلان…»)
 *  - أو كتبها مباشرة بعد تقرير الحفظ (آخر رد للبوت فيه نفس الرمز، خلال 30 دقيقة) وما فيه اقتراح ينتظر جوابه
 * يرجّع { code, only: [أطباء ينرجعون], all, neg: [اللي قال عنهم «مو فلان»] } أو null
 */
export function corrTarget({ text = "", quoted = "", lastBot = "", hasProposal = false } = {}) {
  if (!A || !guardOn()) return null;
  const n = A.norm(text).trim();
  if (!n || /^تراجع/.test(n) || NOT_COR.test(n)) return null;
  const nf = A.norm(String(text).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\p{L}\p{N}\s:]/gu, " ").replace(/\s+/g, " ").trim();   // (3.8.0)
  if (NEW_ORDER.test(nf) || (POLITE.test(nf) && !HARD_ERR.test(nf.replace(new RegExp(POLITE.source, "g"), " "))) || (POLITE_NO.test(nf) && !HAS_FIX.test(nf) && !HARD_ERR.test(nf))) return null;
  const qc = undoCodeIn(quoted), CT = ctxOf(text), namesDoc = L => L.some(d => namedIn(d, CT));
  let code = "";
  if (qc) code = qc;
  else if (!quoted && !hasProposal) {
    const lu = lastUndo(30 * 60e3); if (lu && String(lastBot || "").includes("#" + lu)) code = lu;
    // (3.8.0) آخر تقرير من القروب، وأنس كان قبلها حافظ شي من الخاص: «لا بعد بكرة» = عن كلامه هو. ما نرجّع تغيير القروب إلا لو ذكر طبيبه
    if (code.startsWith("R")) {
      const mine = Object.entries(S.undo).filter(([k, v]) => k.startsWith("U") && !v.undone && Date.now() - v.at < 30 * 60e3).sort((a, b) => b[1].at - a[1].at)[0]?.[0], docsOf = c => A.docs().filter(d => S.undo[c].snap.ids.includes(d.id));
      if (mine && !namesDoc(docsOf(code))) { if (!HAS_FIX.test(nf) && !namesDoc(docsOf(mine))) return null; code = mine; }
    }
  }
  const u = code && S.undo[code];
  if (!u || u.undone) return null;
  const left = u.snap.ids.filter(id => !(u.gone || []).includes(id)), L = A.docs().filter(d => left.includes(d.id));
  if (!left.length) return null;
  const neg = [];
  for (const m of n.matchAll(NEG_G)) { const C = ctxOf(m[1].replace(/^(?:د|دكتور|دكتوره|الدكتور|الدكتوره)\.?\s+/, "")); for (const d of L) if (namedIn(d, C) && !neg.includes(d.id)) neg.push(d.id); }
  const isQ = /[؟?]\s*$/.test(String(text).trim()) && !COR_START.test(n) && !neg.length;   // سؤال («ليش حطيتها كذا؟») مو تصحيح
  if (isQ || !(COR_START.test(n) || COR_ANY.test(n) || neg.length || (!!qc && GEN_NEG.test(nf) && !/^و/.test(nf) && !/(^|\s)(بعد|كمان|برضو|ايضا)$/.test(nf)))) return null;
  // (3.8.0) لازم فيه شي يتصحح: كلمة خطأ صريحة، أو اسم طبيب، أو وقت/يوم/حالة
  if (!HARD_ERR.test(nf) && !neg.length && !HAS_FIX.test(nf) && !namesDoc(A.docs())) return null;
  const C = ctxOf(text), named = L.filter(d => namedIn(d, C)).map(d => d.id), only = [...new Set([...neg, ...named])];
  // (3.8.0) «هند غير متواجدة» وبعدها «لا ريم» = الطبيب نفسه كان غلط: هند ترجع مثل ما كانت وما ينعاد عليها التغيير
  if (!only.length && left.length === 1 && namesDoc(A.docs())) neg.push(left[0]);
  return { code, only: only.length ? only : left, all: !only.length, neg };
}
/** يبدأ التصحيح: ياخذ نسخة من «بعد التغيير» (عشان اللي ما يخصه التصحيح يرجع زي ما انحفظ) ثم يتراجع. يرجّع بيانات التصحيح أو null */
export async function beginCorrection(ct) {
  const u = ct && S.undo[ct.code]; if (!u) return null;
  const post = await snapshotFresh(ct.only); post.tel = TEL_W.test(`${u.text || ""} ${u.what || ""}`);
  const r = await undo(ct.code, ct.only).catch(e => ({ ok: false, why: String(e?.message || e) }));
  if (!r.ok) { A.log?.warn?.({ code: ct.code, why: r.why }, "الحارس: التصحيح ما قدر يتراجع"); return null; }
  // ننتظر نسخة البوت الحيّة (اللي يشوفها الذكاء) تلحق التراجع — عادة أقل من نص ثانية؛ وبعد ثانيتين نكمل على أي حال
  { const key = x => J([x.st, x.sched, x.planMine, x.docs, x.vacs]);
    for (let i = 0; i < 10; i++) { const f = await snapshotFresh(r.ids); if (key(snapshot(r.ids)) === key(f)) break; await new Promise(res => setTimeout(res, 200)); } }
  stat("corr");
  return { code: ct.code, ids: r.ids, names: r.names, did: r.did, orig: u.text || "", what: u.what || "", by: u.by || "", post, all: !!ct.all, neg: ct.neg || [] };
}
/**
 * يقفل التصحيح بعد التطبيق: تصحيح عام (ما ذكر طبيب) وانطبق منه شي → الأطباء اللي ما لمسهم التطبيق الجديد يرجعون لحالتهم «بعد التغيير القديم» (ما كان فيهم غلط).
 * يرجّع أسماء اللي رجّعناهم كذا.
 */
export async function endCorrection(corr, touched = [], applied = false) {
  if (!corr || !applied) return [];
  { const re = corr.ids.filter(id => touched.includes(id));
    if (re.length) await A.db.runTransaction(async tx => {
      const ref = A.db.doc("board/bawadi_today"), cur = (await tx.get(ref)).data(); if (!cur?.events?.length) return;
      const ev = cur.events.filter(x => !(x.kind === "undo" && re.includes(x.doctorId) && (x.at || 0) >= corr.post.at - 2000));
      if (ev.length !== cur.events.length) tx.set(ref, { ...cur, events: ev });
    }).catch(() => {}); }
  if (!corr.all) return [];
  const keep = corr.ids.filter(id => !touched.includes(id) && !corr.neg.includes(id));
  if (!keep.length) return [];
  const r = await applySnap(corr.post, keep, "keep").catch(e => { A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: إرجاع الباقي بعد التصحيح"); return null; });
  if (!r) return [];
  const u = S.undo[corr.code]; if (u) { u.gone = (u.gone || []).filter(id => !keep.includes(id)); u.undone = 0; save(); }   // رجعوا → يقدر يتراجع عنهم بعدين
  return r.names;
}

/* =====================================================================================
   ٤) «المحفوظ الآن»: يقرا الجدول نفسه بعد الحفظ (مو كلام البوت عن نفسه)
   ===================================================================================== */
const ST_AR = { stop: "وقف استقبال", stop_at: "بيوقف", free: "فاضي — دخلوا له", appt: "مواعيد فقط", appt_at: "انتظار وبعدها مواعيد فقط", busy: "زحمة", absent: "غير متواجد", late: "متأخر", leaves: "يطلع بدري", starts: "دوام اليوم", present: "موجود" };
const PLAN_AR = { starts_at: "دوام", absent_today: "غير متواجد", late: "متأخر", leaves_at: "يطلع بدري", appointments_only: "مواعيد فقط", stop: "وقف استقبال", present: "موجود", set_schedule: "يبدأ دوام جديد", remove_doctor: "يتشال من الجدول" };
const toMin = s => { const x = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return x ? (+x[1] % 24) * 60 + +x[2] : null; };
function stTxt(v) {
  const f = v.from != null ? A.hm(v.from) : "", u = v.until != null ? A.hm(v.until) : "";
  if (v.kind === "starts") return `دوام اليوم${f ? " من " + f : ""}${u ? " إلى " + u : ""}${v.apptFrom != null ? " (مواعيد فقط من " + A.hm(v.apptFrom) + ")" : ""}`;
  if (v.kind === "present") return `موجود${u ? " لين " + u : ""}`;
  if (v.kind === "late") return `متأخر${f ? " — يوصل " + f : ""}`;
  if (v.kind === "leaves") return `يطلع${u ? " الساعة " + u : " بدري"}`;
  if (v.kind === "stop_at") return `بيوقف الساعة ${f}`;
  if (v.kind === "appt_at") return `انتظار لين ${f} وبعدها مواعيد فقط`;
  if (v.kind === "busy") return `زحمة${v.count ? " (" + v.count + " انتظار)" : ""}`;
  return (ST_AR[v.kind] || v.kind) + (v.off ? " (خلص دوامه)" : "");
}
const backTxt = tp => { const b = tp?.back && A.docs().find(x => x.id === tp.back); return b ? ` (بديل د. ${A.shortName(b.name)} لين يرجع)` : ""; };
function planTxt(i) {
  if (i.kind === "set_schedule") { const x = i.sch || {}; return `${x.tmp ? "دوام مؤقت" : "دوام ثابت جديد"} ${x.week ? "(أسبوع كامل)" : shTxt(x.shifts)}${x.days?.length ? " — " + x.days.map(k => DAYN[k]).join("، ") : ""}${x.tmp?.until ? " لين " + dmy(x.tmp.until) : backTxt(x.tmp)}`; }
  const a = i.at_min ?? toMin(i.at_time), u = i.until_min ?? toMin(i.until_time);
  return `${PLAN_AR[i.kind] || i.kind}${a != null ? " من " + A.hm(a) : ""}${u != null ? " إلى " + A.hm(u) : ""}`;
}
const schedTxt = d => `${(d.workdays || []).map(i => DAYN[i]).join("، ") || "—"} · ${shTxt(d.shifts)}${(d.alts || []).length ? " · + أيام بدوام مختلف" : ""}${d.tmp ? " · مؤقت" + (d.tmp.until ? " لين " + dmy(d.tmp.until) : backTxt(d.tmp)) : ""}`;
/** سطور «المحفوظ الآن» لأطباء التغيير. R = { td, pl, b } قراءات طازجة من القاعدة (الناقص ينقرا من نسخة البوت الحيّة) */
export function savedLines(ids, R = {}, evs = []) {
  const t = A.nowR(), td = R.td || A.getToday() || {}, items = (R.pl || A.getPlan() || {}).items || [], b = R.b || A.getBoard() || {};
  const st = td.date === t.iso ? td.st || {} : {}, out = [];
  for (const id of [...new Set(ids || [])]) {
    const raw = rawDoc(b, id), d = A.docs().find(x => x.id === id);
    if (!raw && !d) {                                                            // (3.8.3) انشال من الجدول → اسمه، مو رقمه الخام
      const nm = NAMES.get(id) || String(Array.from(evs || []).find(e => e.doctor_id === id && e.name)?.name || "").replace(/^د\.?\s*/, "").trim();
      out.push(nm ? `• د. ${nm} — انشال من الجدول (مو موجود فيه الحين)` : "• طبيب انشال من الجدول (مو موجود فيه الحين)"); continue;
    }
    NAMES.set(id, A.shortName((raw || d).name));
    const mine = Array.from(evs || []).filter(e => e.doctor_id === id), perm = mine.some(e => ["schedule_change", "info_change", "new_doctor"].includes(e.kind) || e.__week || e.__tmp);
    const L = [];
    if (st[id]) L.push("اليوم: " + stTxt(st[id]));
    for (const i of items.filter(i => i.doctorId === id && i.date > t.iso).sort((x, y) => x.date.localeCompare(y.date)).slice(0, 3)) L.push(`${DAYN[wdOf(i.date)]} ${dmy(i.date)}: ${planTxt(i)}`);
    for (const v of (b.vacations || []).filter(v => v.doctorId === id && (!v.end || v.end >= t.iso)).slice(0, 2)) L.push(`إجازة ${dmy(v.start)} → ${v.end ? dmy(v.end) : "مفتوحة"}`);
    for (const x of (b.awayDays || []).filter(x => x.doctorId === id && x.date >= t.iso).slice(0, 2)) L.push(`${x.date === t.iso ? "اليوم" : DAYN[wdOf(x.date)] + " " + dmy(x.date)}: في فرع ${x.branch}`);
    if (perm || !L.length) L.push((L.length || perm ? (raw?.tmp ? "دوامه الحين: " : "دوامه الثابت: ") : "ما عليه حالة اليوم — على جدوله: ") + schedTxt(raw || d));
    out.push(`• د. ${A.shortName((raw || d).name)} — ${L.join(" · ")}`);
  }
  return out;
}
/** قراءة طازجة من القاعدة للي نحتاجه بس (اليوم + الخطط دايم، والجدول لو التغيير يمسّه) */
export async function readSaved(ids, evs = [], have = {}) {
  const needB = Array.from(evs || []).some(e => ["vacation", "returns", "schedule_change", "info_change", "new_doctor"].includes(e.kind) || e.__week || e.__tmp || e.__branch || e.__unvac);
  const R = { ...have };
  try {
    if (!R.td) R.td = (await A.db.doc("board/bawadi_today").get()).data() || {};
    if (!R.pl) R.pl = (await A.db.doc("board/bawadi_plan").get()).data() || {};
    if (!R.b && needB) R.b = (await A.db.doc("board/bawadi").get()).data() || null;
  } catch (e) { A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: قراءة المحفوظ"); }
  return savedLines(ids, R, evs);
}

/* =====================================================================================
   ٥) السؤال يروح لكاتب الرسالة (مو أنس)
   ===================================================================================== */
const labelOf = s => one(String(s || "").replace(/^•\s*/gm, "").replace(/\n/g, " ؛ "), 96) || "—";
const NONE_L = "❌ ولا شي — تجاهلوها", WRITE_L = "✍️ ولا واحد — بكتب المقصود";
/**
 * الفحصين ما اتفقوا → ما انحفظ شي. نرسل لكاتب الرسالة بالخاص: رسالته + تصويت بالمعاني الممكنة.
 * opts: [{ label, evs }] · يرجّع "author" | "admin" | ""
 */
export async function askAuthor({ m, text, quoted = "", by, why = "", opts = [], forceAdmin = false, part = false }) {
  const id = "G" + code3(), key = m?.key ? { remoteJid: m.key.remoteJid, id: m.key.id, participant: m.key.participant || "" } : null;
  const au = forceAdmin ? {} : await A.authorOf(m).catch(() => ({})), jid = au.jid || "";
  const uniq = []; for (const o of opts.filter(Boolean)) { const l = labelOf(o.label); if (!uniq.some(x => x.label === l)) uniq.push({ label: l, evs: clone(Array.from(o.evs || [])) }); }
  const labels = [...uniq.map(o => o.label), WRITE_L, NONE_L];
  S.pend[id] = { id, at: Date.now(), jid, phone: au.phone || "", by: String(by || "").slice(0, 40), text: String(text).slice(0, 900), quoted: String(quoted).slice(0, 500), key, why: one(why, 160), opts: uniq, to: jid ? "author" : "admin", esc: jid ? 0 : Date.now() };
  save();
  if (jid) {
    const ok = await A.sendText(jid, `🤖 بوت جدول الأطباء (سابا البوادي)\nرسالتك في القروب:\n«${one(text, 300)}»\n\nما سجّلتها لسى — أبغى أتأكد من قصدك${why ? ` (${why})` : ""}.\nاختر من التصويت تحت 👇`).catch(() => false);
    const sent = ok !== false && await A.sendPollTo(jid, `وش المقصود؟ #${id}`, labels, "gq", { id }).then(() => true).catch(() => false);
    if (sent) { stat("ask_author"); return "author"; }
    S.pend[id].to = "admin"; S.pend[id].esc = Date.now(); save();
  }
  await A.dmAdmin(`🤔 ${by}: «${one(text, 220)}»  #${id}\n${part ? "حفظت الواضح منها، وباقي" : "ما سجّلتها"}: ${why || "الفحصين ما اتفقوا"}.\nاختر من التصويت، أو اسحب الرسالة واكتب المقصود.`);
  await A.askPollAdmin(`وش المقصود؟ #${id}`, labels, "gq", { id });
  stat("ask_admin");
  return "admin";
}
/** ضغطة على تصويت «وش المقصود» (من كاتب الرسالة أو من أنس) */
export async function onGuardVote(opt, c, { say }) {
  const p = S.pend[c.id];
  if (!p || p.done) return say("هذا السؤال انتهى أو انحل قبل 👍");
  if (opt === NONE_L) { p.done = Date.now(); save(); await say("تمام، تجاهلتها."); if (p.to === "author") await A.dmAdmin(`ℹ️ ${p.by}: «${one(p.text, 160)}»\nسألته عن قصده وقال: تجاهلوها — ما تغيّر شي في الجدول.`); return; }
  if (opt === WRITE_L) { p.wantText = Date.now(); save(); return say("تمام ✍️ اكتب لي المقصود هنا بجملة وحدة (مثال: «د. خالد علام غير متواجد بكرة»)."); }
  const o = p.opts.find(x => x.label === opt);
  if (!o) return say("ما عرفت الاختيار — اكتب لي المقصود بجملة وحدة.");
  p.done = Date.now(); save();
  const r = await A.applyConfirmed(o.evs, { text: p.text, quoted: p.quoted, by: p.by + (p.to === "author" && !p.esc ? " (أكّدها بنفسه)" : " (تأكيد)"), key: p.key, note: p.to === "author" && !p.esc ? `🗳 ${p.by} أكّد قصده بنفسه` : "" }).catch(e => ({ ok: false, why: String(e?.message || e).slice(0, 140) }));
  stat(r.ok ? "confirmed" : "confirm_fail");
  if (r.asked) return p.to === "admin" ? undefined : say("تمام — المشرف بيراجعها ويضيفها.");   // (3.8.4) «🆕 طبيب جديد»: وصل أنس سؤال «أضيفه؟»
  await say(r.ok ? (p.to === "admin" ? "✅ تم، انحفظت." : "✅ تم — انحفظت في الجدول. شكراً 🌷") : `❌ ما انحفظت${r.why ? ": " + r.why : ""}${p.to === "admin" ? ". اكتب لي المقصود بجملة وحدة، أو عدّلها من صفحة الأطباء." : " — بحوّلها للمشرف."}`);
  if (!r.ok && p.to === "author") await A.dmAdmin(`❌ ${p.by}: «${one(p.text, 200)}»\nأكّد قصده («${o.label}») بس ما انحفظت${r.why ? ": " + r.why : ""}. عدّلها من صفحة الأطباء.`);
}
/**
 * (3.8.0) أنس جاوب على سؤال مفتوح بالكتابة بدل الضغط: سحب السؤال (#رمزه)، أو ضغط «بكتب المقصود»، أو كتب رقم/اسم خيار وفيه سؤال واحد قريب.
 * يرجّع { p, opt } (اختار خيار) أو { p, write: true } (كتب المقصود) أو null (الكلام مو عن السؤال)
 */
const NUMW = { "1": 1, "الاول": 1, "الاولي": 1, "2": 2, "الثاني": 2, "الثانيه": 2, "3": 3, "الثالث": 3, "الثالثه": 3, "4": 4, "الرابع": 4, "5": 5, "الخامس": 5, "6": 6 };
export function pickAnswer(text, quoted = "") {
  if (!A) return null;
  const open = Object.values(S.pend).filter(p => !p.done && p.to === "admin" && !p.apoll && Date.now() - p.at < 36 * 3600e3).sort((a, b) => b.at - a.at);
  const qid = (/#(G[A-Z0-9]{3})(?![A-Z0-9])/.exec(String(quoted)) || [])[1], n = fold(text);
  const p = qid ? open.find(x => x.id === qid) : quoted ? null : open.find(x => x.wantText && Date.now() - x.wantText < 30 * 60e3) || (open.length && Date.now() - open[0].at < 30 * 60e3 && (open.length === 1 || Date.now() - open[1].at > 30 * 60e3) ? open[0] : null);
  if (!p || !n) return null;
  if (/^(تجاهل|تجاهلها|تجاهلوها|ولا شي|ولاشي|خلها|اتركها)$/.test(n)) return { p, opt: NONE_L };
  const k = NUMW[n.replace(/^(الخيار|خيار|رقم)\s+/, "")]; if (k && p.opts[k - 1]) return { p, opt: p.opts[k - 1].label };
  if (p.opts.length === 1 && /^(نعم|ايوه|ايوا|اي|ايه|صح|صحيح|تمام|اوكي|ok|طبق|طبقها)$/.test(n)) return { p, opt: p.opts[0].label };
  const w = n.split(" ").filter(x => !STOPW.has(x)).map(deAl);                       // «معتوق» / «احمد التركيبات» = الخيار الوحيد اللي فيه كل كلمات الرد
  if (w.length && w.length <= 4 && w.every(x => x.length >= 3)) { const c = p.opts.filter(o => { const L = fold(o.label).split(/[^\p{L}\p{N}]+/u).map(deAl); return w.every(x => L.includes(x)); }); if (c.length === 1 && p.opts.length > 1) return { p, opt: c[0].label }; }
  return qid || p.wantText ? { p, write: true } : null;
}
export const closePend = id => { if (S.pend[id]) { S.pend[id].done = Date.now(); save(); } };
/** رد نصي من كاتب رسالة عنده سؤال مفتوح → نعيد قراءة قصده (مع رسالته الأصلية) بنفس مسار القروب. true لو كانت له */
export async function guardDm(m, jid, text, phone = "") {
  if (!A || !jid || !text) return false;
  const p9 = String(phone || "").replace(/\D/g, "").slice(-9), alt = m?.key?.remoteJidAlt || "";
  const p = Object.values(S.pend).filter(x => !x.done && x.to === "author" && Date.now() - x.at < 3 * 3600e3 && (x.jid === jid || (alt && x.jid === alt) || (p9.length === 9 && x.phone === p9))).sort((a, b) => b.at - a.at)[0];
  if (!p) return false;
  const n = A.norm(text);
  if (/^(تجاهل|تجاهلها|تجاهلوها|ولا شي|خلاص|لا)$/.test(n)) { p.done = Date.now(); save(); await A.sendText(jid, "تمام، تجاهلتها."); await A.dmAdmin(`ℹ️ ${p.by}: «${one(p.text, 160)}»\nسألته عن قصده وقال: تجاهلوها — ما تغيّر شي في الجدول.`); return true; }
  p.done = Date.now(); save(); stat("author_text");
  const r = await A.reprocess({ text, quoted: p.text, by: p.by, key: p.key }).catch(e => ({ ok: false, why: String(e?.message || e).slice(0, 120) }));
  await A.sendText(jid, r.ok ? "✅ تم — انحفظت في الجدول. شكراً 🌷" : "وصلت 🌷 بحوّلها للمشرف يتأكد منها.");
  if (!r.ok && !r.asked) await A.dmAdmin(`🤔 ${p.by}: «${one(p.text, 200)}»\nسألته عن قصده وكتب: «${one(text, 200)}»\nما قدرت أسجّلها لحالي${r.why ? " (" + r.why + ")" : ""} — اسحب هالرسالة واكتب المقصود، أو عدّلها من صفحة الأطباء.`);
  return true;
}
/** كاتب الرسالة ما رد → أنس يدري ومعه نفس الخيارات (مرة وحدة) · ومراجعة الليل */
export async function sweep() {
  if (!A) return;
  for (const p of Object.values(S.pend)) {
    if (p.done || p.esc || p.to !== "author" || Date.now() - p.at < ASK_WAIT) continue;
    p.esc = Date.now(); save(); stat("escalated");
    await A.dmAdmin(`⏳ ${p.by}: «${one(p.text, 220)}»  #${p.id}\nما سجّلتها (${p.why || "الفحصين ما اتفقوا"}) — سألته عن قصده وما رد من ${Math.round(ASK_WAIT / 60000)} دقيقة.\nلو تعرف المقصود اختر من التصويت.`);
    if (p.apoll) await A.askPollAdmin(p.apoll.question, p.apoll.labels, p.apoll.kind, p.apoll.pctx).catch(() => {});
    else await A.askPollAdmin(`وش المقصود؟ #${p.id}`, [...p.opts.map(o => o.label), WRITE_L, NONE_L], "gq", { id: p.id }).catch(() => {});
  }
  // (3.8.0) سؤال لأنس بدون جواب من ساعة (من 8 الصبح): تذكير واحد بس، برسالة وحدة لكل الأسئلة — كان ينتهي بعد 12 ساعة وتضيع الرسالة
  { const t = A.nowR(), old = Object.values(S.pend).filter(p => !p.done && p.to === "admin" && !p.rem && !p.apoll && Date.now() - p.at > 60 * 60e3);
    if (old.length && t.m >= 480) {
      for (const p of old) p.rem = Date.now(); save(); stat("reminded", old.length);
      await A.dmAdmin([`⏰ باقي ${old.length === 1 ? "سؤال ما جاوبت عليه" : old.length + " أسئلة ما جاوبت عليها"} (ما انحفظت لين تجاوب):`, ...old.slice(0, 6).map(p => `• ${p.by}: «${one(p.text, 120)}» — ${p.why || "وش المقصود؟"}  #${p.id}`), "جاوب من التصويت، أو اسحب السؤال واكتب المقصود."].join("\n"));
    } }
  await nightly().catch(e => A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: مراجعة الليل"));
  await permDaily().catch(e => A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: سطر الثابت"));
  await removeDaily().catch(e => A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: تذكير سؤال الشيل"));
}

/* ---------- (3.8.3) «أشيله من الجدول؟» بدون رد: يتكرر كل ليلة لين ينرد عليه ----------
   11/12 ماجد كتب إن طبيب رجع لفرعه، البوت سأل أنس مرة وما جاه رد، والسؤال انتهى بعد ساعات — والطبيب بقي في الجدول أسبوعين.
   الحين السؤال ينحفظ هنا (قرص Railway، صفر قراءات): كل ليلة من 10 ينرسل من جديد لين يجي «نعم» أو «لا»، أو الطبيب ينشال من الجدول بأي طريقة. الحد 7 تذكيرات. */
const RM_MAX = 7;
export function noteRemoveQ(q) {
  if (!q?.code || !q.id) return;
  S.rmq ||= {};
  for (const [c, x] of Object.entries(S.rmq)) if (x.id === q.id) delete S.rmq[c];   // سؤال أقدم لنفس الطبيب → الجديد يكفي
  S.rmq[q.code] = { code: q.code, id: q.id, name: q.name || "", from: q.from || "", by: q.by || "", text: one(q.text || "", 300), at: Date.now(), n: 0, last: "" };
  save();
}
export function closeRemoveQ(code) { if (S.rmq?.[code]) { delete S.rmq[code]; save(); } }
export async function removeDaily(force = false) {
  if (!A?.reaskRemove) return [];
  const t = A.nowR(); if (!force && t.m < 22 * 60) return [];
  const here = new Set(A.docs().map(d => d.id)), sent = []; let dirty = false;
  for (const q of Object.values(S.rmq || {})) {
    if (!here.has(q.id) || q.n >= RM_MAX) { delete S.rmq[q.code]; dirty = true; continue; }   // انشال (بأي طريقة) أو خلصت التذكيرات
    if (q.last === t.iso || Date.now() - q.at < 6 * 3600e3) continue;              // مرة باليوم، وما نذكّر بسؤال توّه انسأل
    q.last = t.iso; q.n++; dirty = true; save();
    try { await A.reaskRemove(q, q.n >= RM_MAX); sent.push(q.code); stat("rm_remind"); }
    catch (e) { q.last = ""; q.n--; A.log?.warn?.({ err: String(e?.message || e) }, "الحارس: إعادة سؤال الشيل"); }
  }
  if (dirty) save();
  return sent;
}

/* ---------- (3.7.1) «وش تغيّر في الثابت اليوم»: الدوام الثابت + الإجازات + الدوام اللي بيبدأ — من نسخة البوت الحيّة (صفر قراءات) ---------- */
function permSnap() {
  const b = A.getBoard() || {}, pl = A.getPlan() || {}, docs = {}, vacs = {}, plan = {};
  for (const p of b.departments || []) for (const d of p.doctors || []) docs[d.id] = { n: A.shortName(d.name), dep: p.name || "", t: schedTxt(d), k: stableJ([d.workdays || [], d.shifts || [], d.alts || [], d.tmp || null]) };
  for (const v of b.vacations || []) vacs[v.id || `${v.doctorId}:${v.start}`] = { d: v.doctorId, s: v.start || "", e: v.end || "" };
  for (const i of (pl.items || []).filter(i => i.kind === "set_schedule" || i.kind === "remove_doctor" || i.kind === "add_doctor")) plan[i.id] = { d: i.doctorId, date: i.date || "", t: i.kind === "add_doctor" ? `طبيب جديد ينزل في الجدول (${i.doc?.dept || "—"})` : planTxt(i), ...(i.kind === "add_doctor" ? { n: i.doc?.name || "" } : {}) };
  return { ver: SNAP_VER, docs, vacs, plan };
}
// (3.7.5) المقارنة بالمحتوى مو بترتيب الخانات. Firestore ما يثبّت ترتيب خانات الـmap: نفس الدوام يرجع مرة {s,e} ومرة {e,s} بعد أي حفظ للجدول
// أو إعادة تشغيل، و JSON.stringify العادي يحسبها تغيير ← 27/12 طلعت 30 سطر «الدوام صار… (كان…)» والنص قبل وبعد نفسه. الحين المفاتيح تترتب قبل المقارنة.
const SNAP_VER = 2;
export const stableJ = x => JSON.stringify(x ?? null, (k, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
const vTxt = v => `${dmy(v.s)} → ${v.e ? dmy(v.e) : "مفتوحة"}`;
/** الفرق بين نسختين — سطور جاهزة (بدون أي بيانات مراجعين؛ أسماء أطباء الجدول بس، وتروح لأنس على الخاص) */
export function permDiff(a, b, today = "") {
  const out = [], nm = id => b.docs[id]?.n || a.docs[id]?.n || id;
  for (const id of Object.keys(b.docs)) if (!a.docs[id]) out.push(`➕ د. ${nm(id)} انضاف للجدول (${b.docs[id].dep}) — ${b.docs[id].t}`);
  for (const id of Object.keys(a.docs)) if (!b.docs[id]) out.push(`➖ د. ${nm(id)} انشال من الجدول`);
  for (const id of Object.keys(b.docs)) { const x = a.docs[id], y = b.docs[id]; if (!x) continue;
    if (x.dep !== y.dep) out.push(`🔀 د. ${nm(id)} انتقل من ${x.dep} إلى ${y.dep}`);
    // نسخة قديمة (قبل 3.7.5، مفتاحها بترتيب الخانات) ما نقارن دوامها بالجديدة — أول ليلة بعد التحديث تصير أساس جديد بدون سطور غلط
    if (x.k !== y.k && a.ver === b.ver) out.push(x.t !== y.t ? `🕘 د. ${nm(id)} — الدوام الثابت صار: ${y.t} (كان: ${x.t})` : `🕘 د. ${nm(id)} — تعديل في تفاصيل الدوام (أيام بدوام مختلف / المؤقت): ${y.t}`); }
  for (const [k, v] of Object.entries(b.vacs)) { const o = a.vacs[k]; if (!o) out.push(`🏖 د. ${nm(v.d)} — إجازة جديدة ${vTxt(v)}`); else if (o.s !== v.s || o.e !== v.e) out.push(`🏖 د. ${nm(v.d)} — الإجازة تعدّلت: ${vTxt(v)} (كانت ${vTxt(o)})`); }
  for (const [k, v] of Object.entries(a.vacs)) if (!b.vacs[k] && !(today && v.e && v.e < today)) out.push(`🏖 د. ${nm(v.d)} — انشالت إجازة ${vTxt(v)}`);   // إجازة خلصت وانشالت لحالها مو تغيير
  for (const [k, v] of Object.entries(b.plan)) if (!a.plan[k]) out.push(`📅 د. ${v.n || nm(v.d)} — من ${dmy(v.date)}: ${v.t}`);
  return out;
}
/** مرة كل يوم (من 10 بالليل): لو فيه تغيير في الثابت من أمس → رسالة وحدة لأنس. ما فيه تغيير → ولا رسالة. force للاختبار */
export async function permDaily(force = false) {
  if (!A) return null;
  const t = A.nowR(), b = A.getBoard();
  if (!b?.departments?.length) return null;                                         // الجدول ما تحمّل لسى
  if (!S.perm?.snap) { S.perm = { day: t.iso, snap: permSnap() }; save(); return null; }   // أول مرة: نسخة أساس بدون رسالة
  if (!force && (t.m < 22 * 60 || S.perm.day === t.iso)) return null;
  const now = permSnap(), lines = guardOn() ? permDiff(S.perm.snap, now, t.iso) : [];
  S.perm = { day: t.iso, snap: now }; save();
  if (!lines.length) return [];
  stat("perm_lines", lines.length);
  await A.dmAdmin([`🗓 تغيّر في الثابت اليوم (${lines.length}):`, ...lines.slice(0, 14), lines.length > 14 ? `… و${lines.length - 14} غيرها` : "", "فيه شي غلط؟ اكتب لي الصح، أو اسحب تقرير التغيير واكتب «تراجع»."].filter(Boolean).join("\n"));
  return lines;
}

/* =====================================================================================
   ٦) الحارس يختار بدل أنس (خيارات الدوام الدائم / لمدة كم / مين تقصد)
   ===================================================================================== */
/**
 * kind + pctx = نفس تصويت أنس القديم. المراجع يختار لو الرسالة تحسمها؛ وإلا def (خيار آمن) أو كاتب الرسالة.
 * يرجّع "auto" | "default" | "author" | "admin"
 */
export async function arbiter({ kind, question, labels, pctx = {}, text = "", quoted = "", by = "", m = null, ids = [], def = -1, skip = [], rv = null }) {
  const pickable = labels.map((l, i) => i).filter(i => !skip.includes(i));
  rv ||= await choose({ text, quoted, by, question, labels: pickable.map(i => labels[i]), ids });
  const idx = rv.sure ? pickable[rv.pick] : def;
  if (idx != null && idx >= 0) {
    const snap = await snapshotFresh(ids), said = [];
    await firePoll(kind, labels[idx], pctx, { say: async x => { if (typeof x === "string") said.push(x); } });
    const ok = said.some(x => /^✅/.test(x)), code = "U" + code3();
    if (ok) saveUndo(code, { by, text, snap, what: labels[idx] });
    stat(rv.sure ? "auto_pick" : "auto_default");
    const saved = ok ? await readSaved(ids, [{ doctor_id: ids[0], kind: "schedule_change" }]) : [];
    await A.dmAdmin([`${ok ? "✅" : "⚠️"} ${by}: «${one(text, 160)}»${ok ? "  #" + code : ""}`, `اخترت: «${labels[idx]}»${rv.sure && rv.why ? " — " + rv.why : !rv.sure ? " (الرسالة ما حددت — أخذت الآمن)" : ""}`,
      ...said.filter(x => !/^✅/.test(x)), saved.length ? "المحفوظ الآن:\n" + saved.join("\n") : "", ok ? "↩️ غلط؟ اسحب هالرسالة واكتب «تراجع»" : ""].filter(Boolean).join("\n"));
    return rv.sure ? "auto" : "default";
  }
  const au = m ? await A.authorOf(m).catch(() => ({})) : {}, jid = au.jid || "";
  if (jid) {
    const pid = "G" + code3(), key = m?.key ? { remoteJid: m.key.remoteJid, id: m.key.id, participant: m.key.participant || "" } : null;
    const ok = await A.sendText(jid, `🤖 بوت جدول الأطباء (سابا البوادي)\nرسالتك في القروب:\n«${one(text, 300)}»\n\nأبغى أتأكد من قصدك قبل ما أغيّر الجدول — اختر من التصويت تحت 👇`).catch(() => false);
    const sent = ok !== false && await A.sendPollTo(jid, question, labels, kind, { ...pctx, __cc: true, __pid: pid, __by: String(by).slice(0, 40), __text: one(text, 200), __ids: ids }).then(() => true).catch(() => false);
    if (sent) {                                                                    // نتابعه: لو كتب بدل ما يضغط، أو ما رد → نفس التصويت يوصل أنس
      S.pend[pid] = { id: pid, at: Date.now(), jid, phone: au.phone || "", by: String(by || "").slice(0, 40), text: String(text).slice(0, 900), quoted: String(quoted).slice(0, 500), key, why: "تغيير له أكثر من معنى", opts: [], to: "author", esc: 0, apoll: { kind, question, labels, pctx } };
      save(); stat("ask_author"); return "author";
    }
  }
  await A.dmAdmin(`🤔 ${by} كتب في القروب:\n«${one(text, 300)}»\n\nاختر من الاستطلاع تحت، أو اكتب الصح بكلامك.`);
  await A.askPollAdmin(question, labels, kind, pctx);
  stat("ask_admin");
  return "admin";
}
/** تصويت انرسل لكاتب الرسالة: قبل التنفيذ ناخذ نسخة، وبعده نبلّغ أنس بالنتيجة */
export function pollPre(p) { try { if (p?.ctx?.__ids?.length) p.__snap = snapshot(p.ctx.__ids); } catch { /* */ } }
export function pollCc(text, p) {
  const c = p?.ctx || {}, ok = /^✅/.test(text), code = "U" + code3();
  if (c.__pid && S.pend[c.__pid]) { S.pend[c.__pid].done = Date.now(); save(); }
  if (ok && p.__snap) saveUndo(code, { by: c.__by, text: c.__text, snap: p.__snap, what: text });
  stat(ok ? "confirmed" : "confirm_fail");
  A.dmAdmin([`🗳 ${c.__by || "كاتب الرسالة"} أكّد قصده بنفسه: «${c.__text || ""}»${ok && p.__snap ? "  #" + code : ""}`, text, ok && p.__snap ? "↩️ غلط؟ اسحب هالرسالة واكتب «تراجع»" : ""].filter(Boolean).join("\n")).catch(() => {});
}

/* =====================================================================================
   ٧) سجل اليوم + مراجعة الليل + الحالة
   ===================================================================================== */
export function logMsg(x) {
  LOG.push({ at: Date.now(), day: A.nowR().iso, by: String(x.by || "").slice(0, 40), text: String(x.text || "").slice(0, 400), res: String(x.res || "").slice(0, 300), saved: (x.saved || []).join(" ").slice(0, 400), code: x.code || "", k: x.k || "" });
  saveLog(); stat("msgs"); if (x.k) stat("k_" + x.k);
}
const NIGHT_SYS = () => `أنت «المراجع الثاني» لبوت عيادات سابا (فرع البوادي). قدامك رسايل قروب الاستقبال ليوم كامل، وكل رسالة معها وش سوى البوت في جدول الأطباء (واللي انحفظ فعلاً).
راجعها كلها وطلّع بس اللي تشك إن البوت غلط فيها غلط واضح: طبيب غلط، نوع تغيير غلط، يوم أو وقت غلط، أو تغيير واضح في الرسالة ما انسجّل. الرسايل اللي «تجاهلها» البوت وهي فعلاً سوالف = صح.
لا تطلّع شكوك ضعيفة ولا ملاحظات صياغة. لو كل شي تمام رجّع issues فاضية.${lessonsBlock({ maxFix: 6 })}`;
const NIGHT_SCHEMA = { type: "OBJECT", properties: { issues: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, problem: { type: "STRING" }, right: { type: "STRING" } }, required: ["n", "problem"] } } }, required: ["issues"] };
/** مرة كل ليلة (2:40ص): مراجعة رسايل أمس كلها مرة وحدة. اللي يطلع فيها شك يوصل أنس 8 الصبح في رسالة وحدة — وما تتغيّر الجدول لحالها */
export async function nightly(force = false) {
  const t = A.nowR(), yday = A.isoPlus(t.iso, -1);
  if (!force) {
    if (S.night?.send && t.m >= 480) { const msg = S.night.send; S.night.send = ""; S.night.last = msg; S.night.lastAt = Date.now(); save(); await A.dmAdmin(msg); }
    if (!(t.m >= 160 && t.m < 300) || S.night?.day === yday) return null;
  }
  const rows = LOG.filter(x => x.day === yday && x.k !== "ignored");
  S.night = { day: yday, at: Date.now(), n: rows.length, issues: 0, send: "", last: S.night?.last || "", lastAt: S.night?.lastAt || 0, list: S.night?.list || [], listDay: S.night?.listDay || "" }; save();
  // (3.7.1) المراجع «مراقب بس»: ملخص اعتراضاته أمس (هو ما وقف شي — بس عشان نحكم عليه بالأرقام)
  { const ys = S.stats?.day === yday ? S.stats : S.stats?.prev?.day === yday ? S.stats.prev : {}, sh = (S.shadow || []).filter(x => x.day === yday), nAll = (ys.sh_ok || 0) + (ys.sh_wrong || 0) + (ys.sh_unsure || 0);
    S.night.shadow = { n: nAll, bad: sh.length };
    if (guardOn() && sh.length) S.night.send = [`🔎 المراجع الثاني (مراقب بس — ما وقف شي) أمس ${DAYN[wdOf(yday)]} ${dmy(yday)}: راجع ${nAll} تغيير، وافق على ${ys.sh_ok || 0}، واعترض على ${sh.length}:`,
      ...sh.slice(-6).map((q, i) => `\n${i + 1}) ${q.by}: «${one(q.text, 130)}»\n   انحفظ: ${one(q.did, 120)}\n   رأيه: ${q.why || (q.v === "unsure" ? "مو متأكد" : "غلط")}${q.right ? " — الأقرب: " + one(q.right, 110) : ""}${q.code ? "  #" + q.code : ""}`), "\nلو واحد منها فعلاً غلط: اسحب تقريره واكتب «تراجع» أو اكتب الصح."].join("\n");
    save(); }
  { const x = await A.extraNight?.(yday).catch(() => ""); if (x) { S.night.send = [S.night.send, x].filter(Boolean).join("\n\n"); save(); } }   // (3.8.0) ملخص القارئ الجديد
  if (!rows.length || !guardOn() || !strongReady() || reviewMode() === "off") return S.night;
  const issues = [];
  for (let i = 0; i < rows.length; i += 30) {
    const part = rows.slice(i, i + 30);
    const user = `اليوم اللي نراجعه: ${DAYN[wdOf(yday)]} ${yday}\n\n` + part.map((x, k) => `[${i + k + 1}] ${new Date(x.at + 3 * 3600e3).toISOString().slice(11, 16)} — ${x.by}: «${x.text}»\n   البوت: ${x.res || "—"}${x.saved ? "\n   المحفوظ: " + x.saved : ""}`).join("\n");
    const out = await aiStrong({ system: NIGHT_SYS(), parts: [{ text: user }], schema: NIGHT_SCHEMA, maxTokens: 900, timeout: 60000, label: "مراجعة الليل", check: o => Array.isArray(o?.issues) }).catch(() => null);
    if (!out) { S.night.err = "المراجع ما رد"; continue; }
    for (const q of out.issues) { const r = rows[q.n - 1]; if (r) issues.push({ by: r.by, text: r.text, res: r.res, problem: one(q.problem, 180), right: one(q.right, 160), code: r.code }); }
  }
  S.night.issues = issues.length;
  S.night.list = issues.slice(0, 8).map(q => ({ by: q.by, text: String(q.text || "").slice(0, 700), res: String(q.res || "").slice(0, 300), right: q.right || "" })); S.night.listDay = `${DAYN[wdOf(yday)]} ${dmy(yday)}`;   // (3.9.3) لأمر «اعتمد 2»
  const adoptN = issues.slice(0, 8).findIndex(q => q.right) + 1;
  if (issues.length) S.night.send = [S.night.send ? S.night.send + "\n" : "", `🌙 مراجعة رسايل أمس (${DAYN[wdOf(yday)]} ${dmy(yday)}): ${rows.length} رسالة — ${rows.length - issues.length} تمام، و${issues.length} أشك فيها:`,
    ...issues.slice(0, 8).map((q, i) => `\n${i + 1}) ${q.by}: «${one(q.text, 140)}»\n   سويت: ${one(q.res, 120)}\n   الشك: ${q.problem}${q.right ? "\n   الأقرب: " + q.right : ""}`), "\nما غيّرت شي لحالي — لو فيها غلط اكتب لي الصح." + (adoptN ? `\nأو رد على هالرسالة «اعتمد ${adoptN}» (رقم النقطة من مراجعة رسايل أمس): أعرض عليك اللي بحفظه من «الأقرب»، وما أحفظ إلا بعد «نعم».` : "")].filter(Boolean).join("\n");
  save(); stat("night_issues", issues.length);
  return S.night;
}
/* ---------- (3.9.3) «اعتمد 2» على تقرير المراجعة ----------
   أنس يرد على التقرير برقم النقطة → نرجّع نص يمر على الفهم العادي في الخاص (brain.js)، وهناك ينعرض الاقتراح وما ينحفظ شي بدون «نعم». */
const ORD = { "الاول": 1, "الاولي": 1, "الثاني": 2, "الثانيه": 2, "الثالث": 3, "الثالثه": 3, "الرابع": 4, "الرابعه": 4, "الخامس": 5, "الخامسه": 5, "السادس": 6, "السادسه": 6 };
const REP_RE = /مراجعة رسايل أمس|المراجع الثاني \(مراقب/;
/** نقاط التقرير من نصه (لتقرير قديم ما عندنا قائمته) */
export function reviewItems(rep) {
  const txt = String(rep || ""), cut = (a, b) => { const i = txt.indexOf(a); if (i < 0) return ""; const j = txt.indexOf(b, i); return txt.slice(i, j < 0 ? txt.length : j); };
  const field = (blk, k) => (new RegExp(`\\n\\s*${k}:\\s*([\\s\\S]*?)(?=\\n\\s*(?:سويت|انحفظ|الشك|رأيه|الأقرب):|\\n\\s*\\n|$)`).exec(blk) || [])[1]?.trim() || "";
  const parse = (sec, resKey) => sec.split(/\n\s*\n(?=\d+\)\s)/).map(blk => {
    const h = /^\s*(\d+)\)\s*([^\n]*?):\s*«([\s\S]*?)»[ \t]*(?=\n)/.exec(blk); if (!h) return null;
    let right = field(blk, "الأقرب"); const op = field(blk, "رأيه");
    if (!right && op.includes("— الأقرب:")) right = op.split("— الأقرب:")[1];
    return { n: +h[1], by: h[2].trim(), text: h[3].replace(/\s*⏎\s*/g, "\n").trim(), res: field(blk, resKey), right: String(right || "").replace(/\s+#[A-Z0-9]{2,5}\s*$/, "").trim() };
  }).filter(Boolean);
  return { night: parse(cut("🌙 مراجعة رسايل أمس", "\nما غيّرت شي لحالي"), "سويت"), shadow: parse(cut("🔎 المراجع الثاني", "\nلو واحد منها فعلاً غلط"), "انحفظ") };
}
/** null = مو أمر اعتماد · { msg } = رد جاهز · { text, head } = نص يمر على الفهم العادي بتأكيد إجباري */
export function adoptOf(text, quoted = "", lastBot = "") {
  const nrm = String(text || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْـ]/g, "").replace(/(\d)\s*و\s*(\d)/g, "$1 $2").trim();
  const m = /^(?:اعتمد|اعتمده|اعتمدها|طبق|طبقه|طبقها)\s+(?:(?:النقطه|نقطه|النقاط|رقم|الملاحظه|ملاحظه)\s+)?(.+)$/.exec(nrm); if (!m) return null;
  if (!quoted && !/^اعتمد/.test(nrm)) return null;                                // بدون سحب التقرير: «اعتمد» بس («طبق 2» ممكن تكون عن شي ثاني)
  const nums = []; for (const w of m[1].split(/\s+و\s*|\s*[,،]\s*|\s+/).filter(Boolean)) { const k = /^#?\d{1,2}$/.test(w) ? +w.replace("#", "") : ORD[w]; if (!k) return null; if (!nums.includes(k)) nums.push(k); }
  if (!nums.length) return null;
  const src = REP_RE.test(quoted) ? quoted : !quoted && REP_RE.test(lastBot) ? lastBot : !quoted && S.night?.last && Date.now() - (S.night.lastAt || 0) < 20 * 3600e3 ? S.night.last : "";
  if (!src) return null;
  const P = reviewItems(src), stored = S.night?.last && src.trim() === String(S.night.last).trim() && S.night.listDay && src.includes(S.night.listDay) ? (S.night.list || []).map((x, i) => ({ n: i + 1, ...x })) : [];
  const L = stored.length ? stored : P.night.length ? P.night : P.shadow;
  if (!L.length) return { msg: "ما لقيت نقاط في تقرير المراجعة هذا — اكتب لي الصح بنفسك." };
  const picks = [];
  for (const k of nums) { const it = L.find(x => x.n === k); if (!it) return { msg: `التقرير فيه ${L.length} ${L.length > 2 && L.length < 11 ? "نقاط" : "نقطة"} بس — ما فيه رقم ${k}.` }; if (!it.right) return { msg: `النقطة ${k} ما فيها «الأقرب» — اكتب لي الصح بنفسك.` }; picks.push(it); }
  stat("adopt", picks.length);
  const day = (/أمس\s*\(?\s*((?:الأحد|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت)\s+\d{1,2}\/\d{1,2})/.exec(src) || [])[1] || "";
  const body = picks.map(it => `[اعتماد من تقرير المراجعة — النقطة ${it.n}]\nالرسالة الأصلية (كتبها ${it.by || "—"}${day ? ` أمس ${day} — «اليوم/بكره» فيها محسوبة من ذاك اليوم` : ""}): «${it.text}»\nاللي انحفظ منها: ${it.res || "—"}\nالصحيح اللي لازم يكون محفوظ: ${it.right}`).join("\n\n");
  // rules = النص اللي تمشي عليه القواعد الثابتة: الرسالة + «الأقرب» بس (سطر «اللي انحفظ» فيه الغلط نفسه — «لين 31/12» — وما نبيه ينحسب كلام مكتوب)
  // «بكره / اليوم / الخميس» في رسالة أمس محسوبة من يوم كتابتها → نحولها تواريخ صريحة قبل ما تمشي عليها القواعد (وإلا «بكره» تصير بكرة اليوم)
  const dm0 = /(\d{1,2})\/(\d{1,2})/.exec(day), base = dm0 ? dmNear(+dm0[1], +dm0[2], "/", A.nowR().iso) : "", abs = x => (base ? absDays(x, base) : x);
  return { nums, rules: picks.map(it => `${abs(it.text)}\n${abs(it.right)}`).join("\n"), text: `${body}\n\nالمطلوب: عدّل الجدول عشان يطابق «الصحيح» بالضبط، على نفس الطبيب المذكور في الرسالة الأصلية. لا تضيف شي مو مكتوب في «الصحيح».`, head: `📌 اعتماد ${nums.length > 1 ? "النقاط " + nums.join(" و") : "النقطة " + nums[0]} من ${L === P.shadow && !stored.length ? "ملاحظات المراجع الثاني" : "مراجعة رسايل أمس"}${picks.map(it => `\n• ${it.by || "—"}: «${one(it.text, 70)}»`).join("")}\n\n` };
}
/**
 * اختبار ذاتي بعد كل نسخة جديدة (مرة وحدة): فحص الكود على الجدول الحي + ٣ أسئلة حقيقية للمراجع الثاني (صح / طبيب غلط / نوع غلط).
 * النتيجة في public/health (guard.self) عشان Claude يتأكد بعد الرفع إن المراجع فعلاً يفرّق الصح من الغلط.
 */
export async function guardSelfTest(version) {
  if (!A) return null;
  if (S.self?.v === version && (S.self.n || !strongReady())) return S.self;
  const L = A.docs(); if (L.length < 3) return null;
  const a = L[0], b = L.find(x => x.dep !== a.dep && keysOf(x).first[0] !== keysOf(a).first[0]) || L[1], na = A.shortName(a.name), nb = A.shortName(b.name);
  const T = `د. ${na} غير متواجد اليوم`;
  const g1 = gateEvents([{ doctor_id: b.id, name: na, kind: "absent_today" }], { text: T }), g2 = gateEvents([{ doctor_id: b.id, name: "", kind: "stop" }], { text: "خلاص وقفوا الحالات" });
  const gate = g1.evs[0]?.doctor_id === a.id && g2.evs.length === 0 && g2.dropped.length === 1;
  const self = { v: version, at: Date.now(), gate, got: [], pass: 0, n: 0 };
  if (strongReady()) {
    const cases = [{ text: T, lines: [`• د. ${na}: غير متواجد`], ids: [a.id], want: "ok" }, { text: T, lines: [`• د. ${nb}: غير متواجد`], ids: [a.id, b.id], want: "wrong" }, { text: `د. ${na} فاضي دخلوا له`, lines: [`• د. ${na}: وقف استقبال`], ids: [a.id], want: "wrong" }];
    for (const c of cases) { const r = await review({ ...c, by: "اختبار ذاتي", quiet: true }); self.got.push(r.v); }
    self.n = cases.length; self.pass = self.got.filter((x, i) => x === cases[i].want).length;
  }
  S.self = self; save();
  A.log?.[gate && self.pass === self.n ? "info" : "warn"]?.(self, "الحارس: الاختبار الذاتي");
  return self;
}
/** أرقام اليوم (بدون أسماء) — تنكتب في public/health عشان Claude يراقب */
export function guardHealth() {
  const s = S.stats || {}, a = aiStats();
  return { on: guardOn(), day: s.day || "", msgs: s.msgs || 0, applied: s.k_applied || 0, asked: (s.ask_author || 0) + (s.ask_admin || 0), toAuthor: s.ask_author || 0, toAdmin: s.ask_admin || 0, escalated: s.escalated || 0, blocked: s.blocked || 0,
    auto: (s.auto_pick || 0) + (s.auto_default || 0), undone: s.undone || 0, rv: { ok: s.rv_ok || 0, wrong: s.rv_wrong || 0, unsure: s.rv_unsure || 0, none: s.rv_none || 0 },
    mode: reviewMode(), shadow: { ok: s.sh_ok || 0, wrong: s.sh_wrong || 0, unsure: s.sh_unsure || 0 }, corr: s.corr || 0, saydo: s.saydo || 0, saykind: s.saykind || 0, retry: s.gate_retry || 0, perm: s.perm_lines || 0,
    review: { on: a.reviewOn, model: a.reviewModel, usd: a.reviewUsd, cap: a.reviewCapUsd, calls: a.reviewCalls }, self: S.self ? { v: S.self.v, gate: S.self.gate, pass: S.self.pass, n: S.self.n, got: S.self.got } : null, open: Object.values(S.pend).filter(p => !p.done).length, night: S.night ? { day: S.night.day, n: S.night.n, issues: S.night.issues, err: S.night.err || "" } : null };
}
const CMD = /^(?:(حاله|وضع|شغل|فعل|وقف|اوقف|طفي)\s+)?(ال)?حارس$/;
const RCMD = /^(?:(شغل|فعل|وقف|اوقف|طفي)\s+(?:ال)?مراجع(?:\s+الثاني)?|(?:ال)?مراجع(?:\s+الثاني)?\s+(مراقب|يراقب|مراقبه|يوقف|يمنع|شغال))$/;
/** أوامر أنس في الخاص: «الحارس» / «حالة الحارس» / «وقف الحارس» / «شغل الحارس». يرجّع نص الرد أو "" */
export function guardCmd(text) {
  if (!A) return "";
  const rm = RCMD.exec(A.norm(text).trim());
  if (rm) {                                                                       // (3.7.1) وضع المراجع من الخاص — بدون رفع ولا Railway
    const w = rm[1] || rm[2];
    if (/^(وقف|اوقف|طفي)$/.test(w)) { S.rmode = "off"; save(); return "⏸ وقفت المراجع الثاني — البوت على فحص الكود (قفل الاسم) بس."; }
    if (/^(مراقب|يراقب|مراقبه)$/.test(w)) { S.rmode = "shadow"; save(); return "👀 المراجع الثاني «مراقب بس»: يراجع بعد الحفظ ويسجّل رأيه، ما يوقف شي ولا يسأل أحد. ملخصه يوصلك 8 الصبح لو اعترض على شي."; }
    S.rmode = "on"; save(); return `🔎 المراجع الثاني صار يراجع قبل الحفظ: لو ما اتفق ما ينحفظ شي و${writer() ? "ينسأل كاتب الرسالة" : "أسألك أنت"}. ترجّعه مراقب بـ «المراجع مراقب».`;
  }
  const m = CMD.exec(A.norm(text)); if (!m) return "";
  if (/^(وقف|اوقف|طفي)$/.test(m[1] || "")) { S.on = false; save(); return "⏸ وقفت الحارس — البوت رجع يشتغل مثل قبل (يسألك أنت). يرجع بـ «شغل الحارس»."; }
  if (/^(شغل|فعل)$/.test(m[1] || "")) { S.on = true; save(); return "✅ شغّلت الحارس: قفل الاسم قبل أي حفظ، وتقرير بالمحفوظ + «تراجع»."; }
  const h = guardHealth();
  const MODE_AR = { shadow: "مراقب بس (ما يوقف شي)", on: "يراجع قبل الحفظ", off: "موقّف" };
  return [`🛡 الحارس: ${h.on ? "شغال" : "موقّف"}`, `المراجع الثاني: ${MODE_AR[h.mode]} — ${h.review.on ? h.review.model : "مو متاح (البوت يكمل بفحص الكود بس)"} — صرف الشهر ${h.review.usd}$ من ${h.review.cap}$ (${h.review.calls} مراجعة)`,
    h.mode === "shadow" ? `رأي المراجع اليوم (مراقبة): موافق ${h.shadow.ok} · اعترض ${h.shadow.wrong} · مو متأكد ${h.shadow.unsure}` : "",
    `الخاص اليوم: تصحيح بتراجع ${h.corr} · تعارض «قال/حفظ» انمنع ${h.saydo}`,
    `اليوم: ${h.msgs} رسالة · انحفظ ${h.applied} · اخترت لحالي ${h.auto} · سألت كاتب الرسالة ${h.toAuthor} · وصلك سؤال ${h.toAdmin + h.escalated} · منعت ${h.blocked} تغيير على طبيب ما انذكر · تراجع ${h.undone}`,
    `المراجعات: مطابق ${h.rv.ok} · غلط ${h.rv.wrong} · مو واضح ${h.rv.unsure} · بدون مراجع ${h.rv.none}`, h.night ? `مراجعة الليل (${h.night.day}): ${h.night.n} رسالة، ${h.night.issues} فيها شك${h.night.err ? " — " + h.night.err : ""}` : "", `أسئلة مفتوحة: ${h.open}`].filter(Boolean).join("\n");
}
