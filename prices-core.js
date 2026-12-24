// prices-core.js — محرك البحث في الخدمات والعروض. كله داخل الصفحة: بدون سيرفر وبدون ذكاء اصطناعي وبدون قراءات.
// الواجهة (الصفحة) تستخدم الدوال المصدّرة فقط وما تلمس الداخل.

const AR_D = "٠١٢٣٤٥٦٧٨٩", FA_D = "۰۱۲۳۴۵۶۷۸۹";

/** توحيد النص: أرقام لاتينية، بدون تشكيل، همزات موحدة، ة→ه، ى→ي، وفصل الحرف عن الرقم (b12 → b 12). */
export function norm(s) {
  s = String(s ?? "").toLowerCase();
  s = s.replace(/[٠-٩]/g, d => AR_D.indexOf(d)).replace(/[۰-۹]/g, d => FA_D.indexOf(d));
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
  s = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه");
  s = s.replace(/[^a-z0-9\u0621-\u064A]+/g, " ");
  s = s.replace(/([a-z\u0621-\u064A])(\d)/g, "$1 $2").replace(/(\d)([a-z\u0621-\u064A])/g, "$1 $2");
  return s.replace(/\s+/g, " ").trim();
}

const isAr = t => /[\u0621-\u064A]/.test(t);
/** يشيل (ال / لل / بال / وال) من أول الكلمة العربية. */
function stem(t) {
  if (!isAr(t)) return t;
  for (const p of ["وال", "بال", "كال", "فال", "لل", "ال"]) if (t.startsWith(p) && t.length - p.length >= 2) return t.slice(p.length);
  return t;
}
export function tokens(s) { const n = norm(s); return n ? n.split(" ").map(stem) : []; }

// مسافة التعديل مع حد أعلى (للأخطاء الإملائية)
function lev(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev = new Array(lb + 1), cur = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i; let best = cur[0];
    for (let j = 1; j <= lb; j++) {
      const c = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    [prev, cur] = [cur, prev];
  }
  return prev[lb];
}

const ST_RANK = { ok: 0, offer: 1, unused: 2 };
// فئة قوة التطابق: 3 = الكلمة نفسها في الاسم/الكود/المرادف، 2 = بداية كلمة أو كلمة مفتاحية، 1 = خطأ إملائي قريب.
// «الأكثر طلباً» (u = عدد الفواتير من أثير) يرفع البند: داخل الفئة الواحدة دائماً، وبند مطلوب كثير يتقدّم على تطابق أقوى ما أحد يطلبه
// (الرفع بحد أقصى 1.2 فئة: u=10 ≈ 0.6، u=100 ≈ 1.2). «لا يُستخدم» دائماً آخر شي.
const tier = (score, n) => { const a = score / (n || 1); return a >= 9.9 ? 3 : a >= 5.9 ? 2 : a >= 2.9 ? 1 : 0; };
const use = x => x.u || 0;
const rank = (score, n, x) => tier(score, n) + Math.min(1.2, 0.6 * Math.log10(1 + use(x)));
const dead = it => (it.st === "unused" ? 1 : 0);
// كلمات حشو في طلب المستخدم ما لها معنى في البحث
const FILLER = new Set(["ابغا", "ابغي", "ابي", "اريد", "بغيت", "ودي", "عطني", "اعطني", "هات", "ابحث", "عن", "فيه", "فيها", "مع", "بكج", "بكجات", "باقه", "باقات", "عرض", "عروض", "لي", "اللي", "الي", "في", "من", "على", "او", "ثم", "بس", "كمان", "ايضا", "يكون", "شامل", "يشمل", "كم", "سعر", "بكم", "هل", "عندكم", "و"]);

function addTok(vocab, text, i, w) {
  for (const t of tokens(text)) {
    let m = vocab.get(t); if (!m) vocab.set(t, m = new Map());
    if ((m.get(i) || 0) < w) m.set(i, w);
  }
}

/** يبني الفهرس مرة وحدة من ملف البيانات. */
export function buildIndex(data, today = new Date()) {
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;   // تاريخ الجهاز المحلي (السعودية) — مو UTC
  const items = data.items;
  const offers = data.offers.filter(o => !o.exp || o.exp >= iso);
  const iv = new Map(), ov = new Map();
  items.forEach((it, i) => {
    it._i = i;
    addTok(iv, it.ar, i, 1); addTok(iv, it.en, i, 1); addTok(iv, it.code, i, 1.2);
    (it.al || []).forEach(a => addTok(iv, a, i, 1));
    addTok(iv, it.kw, i, 0.6);
  });
  const days = +(data.cfg?.nw) || 0, t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const fresh = nw => { if (!days || !nw) return false; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nw); if (!m) return false; const age = (t0 - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 864e5; return age >= 0 && age < days; };
  for (const it of items) { delete it._new; delete it._newk; if (fresh(it.nw)) { it._new = it.nw; it._newk = "new"; } }
  const byItem = new Map();
  offers.forEach((o, k) => {
    o._k = k;
    delete o._new;
    if (fresh(o.nw)) {
      const uniq = new Set(o.items);
      if (uniq.size === 1) { const it = items[o.items[0]]; if (it && !(it._new > o.nw)) { it._new = o.nw; it._newk = o.nwk || "new"; } }   // عرض على تحليل واحد: الجديد يطلع على صف التحليل نفسه
      else o._new = o.nw;
    }
    addTok(ov, o.name, k, 1); addTok(ov, o.ar, k, 1); addTok(ov, o.code, k, 1.2); addTok(ov, o.kw, k, 0.6);
    for (const i of o.items) {
      const it = items[i];
      addTok(ov, it.ar, k, 0.8); addTok(ov, it.en, k, 0.8); (it.al || []).forEach(a => addTok(ov, a, k, 0.8));
      let l = byItem.get(i); if (!l) byItem.set(i, l = []); l.push(k);
    }
  });
  // بند «عن طريق العرض فقط» وكل عروضه انتهت = ما عاد يُستخدم
  for (const it of items) if (it.st === "offer" && !byItem.has(it._i)) it.st = "unused";
  return { data, items, offers, iv, ov, byItem, ivKeys: [...iv.keys()], ovKeys: [...ov.keys()], cache: new Map() };
}

// كل الرموز في الفهرس اللي تطابق كلمة من البحث، مع قوة المطابقة
function matchTok(keys, cache, tag, q) {
  const ck = tag + q; let r = cache.get(ck); if (r) return r;
  r = [];
  const n = q.length, digits = /^\d+$/.test(q);
  for (const k of keys) {
    if (k === q) { r.push([k, 10]); continue; }
    if (n < 2 || digits) continue;                       // حرف واحد أو رقم: تطابق تام فقط
    if (k.startsWith(q)) { r.push([k, n >= 3 ? 6 : 4]); continue; }
    if (n >= 4 && !/^\d/.test(k)) {
      const max = n >= 8 ? 2 : 1;
      if (Math.abs(k.length - n) <= max && k[0] === q[0]) { const d = lev(q, k, max); if (d <= max) r.push([k, d === 1 ? 3 : 2]); }
    }
  }
  if (cache.size > 4000) cache.clear();
  cache.set(ck, r); return r;
}

function scoreAll(vocab, keys, cache, tag, qs) {
  // يرجّع Map(رقم العنصر → {s: المجموع, n: كم كلمة طابقت})
  const acc = new Map();
  qs.forEach((q, qi) => {
    const best = new Map();
    for (const [k, base] of matchTok(keys, cache, tag, q)) for (const [i, w] of vocab.get(k)) { const v = base * w; if ((best.get(i) || 0) < v) best.set(i, v); }
    for (const [i, v] of best) { let a = acc.get(i); if (!a) acc.set(i, a = { s: 0, n: 0, mask: 0 }); a.s += v; a.n++; a.mask |= 1 << qi; }
  });
  return acc;
}

// مرادفات تتوحّد وقت البحث: «أشعة تلفزيونية» = «سونار» = «التراساوند» … تطلع نفس النتائج وبنفس الترتيب بالضبط
const CANON = [
  [["اشعه", "تلفزيونيه"], "سونار"], [["اشعه", "تلفزيون"], "سونار"], [["موجات", "فوق", "صوتيه"], "سونار"], [["موجات", "صوتيه"], "سونار"],
  [["الترا", "ساوند"], "سونار"], [["ultra", "sound"], "سونار"], [["u", "s"], "سونار"], [["تلفزيونيه"], "سونار"], [["تلفزيون"], "سونار"],
  [["تراساوند"], "سونار"], [["ultrasound"], "سونار"], [["sonar"], "سونار"], [["سونر"], "سونار"], [["صونار"], "سونار"],
  [["رنين", "مغناطيسي"], "رنين"], [["mri"], "رنين"],
  [["اشعه", "مقطعيه"], "مقطعيه"], [["طبقي", "محوري"], "مقطعيه"], [["ct", "scan"], "مقطعيه"], [["ct"], "مقطعيه"],
];
function canon(ts) {
  const out = [];
  for (let i = 0; i < ts.length;) {
    let hit = null;
    for (const [from, to] of CANON) if (from.every((w, k) => ts[i + k] === w)) { hit = [from.length, to]; break; }
    if (hit) { if (out[out.length - 1] !== hit[1]) out.push(hit[1]); i += hit[0]; } else out.push(ts[i++]);
  }
  return out;
}
function cleanQuery(q) { const all = canon(tokens(q)); const t = all.filter(x => !FILLER.has(x)); return t.length ? t : all; }
// «شامل» كلمة حشو في «بكج شامل فيتامين د»، لكنها جزء من الاسم في «صحتي الشامل»:
// نجرّب البحث وهي موجودة، وإذا فيه نتيجة تطابق كل الكلمات نعتمدها، وإلا نرجع للبحث بدونها.
const SOFT = new Set(["شامل"]);
function queryFor(q, vocab, keys, cache, tag, okAt) {
  const all = canon(tokens(q)), core = all.filter(x => !FILLER.has(x));
  if (!core.length) return { qs: all };
  const soft = all.filter(x => !FILLER.has(x) || SOFT.has(x));
  if (soft.length === core.length) return { qs: core };
  const acc = scoreAll(vocab, keys, cache, tag, soft);
  for (const [i, a] of acc) if (a.n === soft.length && okAt(i)) return { qs: soft, acc };
  return { qs: core };
}

/**
 * بحث في البنود. بدون opts.tab يبحث في كل الخانات مرة وحدة (تحاليل + أشعة + أسنان + طوارئ + عيادات).
 * opts.tab: "lab" | "rad" | "dental" | "er" (الطوارئ) | "clinic" (باقي العيادات) | null (الكل)
 * opts.cat: قسم أثير داخل الخانة (مثل "DERMATOLOGY") — opts.limit — opts.includeUnused (افتراضي true، وتنزل آخر النتائج)
 * يرجّع [{ item, score, partial }]. بدون نص بحث يرجّع بنود الخانة مرتبة (المستخدم أولاً).
 */
export function searchItems(idx, query, opts = {}) {
  const { tab = null, cat = null, limit = 60, includeUnused = true } = opts;
  const ok = it => (!tab || it.tab === tab) && (!cat || it.cat === cat) && (includeUnused || it.st !== "unused");
  const { qs, acc: pre } = queryFor(query, idx.iv, idx.ivKeys, idx.cache, "i:", i => ok(idx.items[i]));
  if (!qs.length) {
    return idx.items.filter(ok).sort((a, b) => dead(a) - dead(b) || use(b) - use(a) || ST_RANK[a.st] - ST_RANK[b.st] || a._i - b._i).slice(0, limit).map(item => ({ item, score: 0, partial: false }));
  }
  const acc = pre || scoreAll(idx.iv, idx.ivKeys, idx.cache, "i:", qs);
  let res = [];
  for (const [i, a] of acc) { const it = idx.items[i]; if (ok(it)) res.push({ item: it, score: a.s, n: a.n }); }
  const full = res.filter(r => r.n === qs.length);
  let partial = false;
  if (full.length) res = full; else { partial = true; const need = Math.max(1, Math.ceil(qs.length / 2)); res = res.filter(r => r.n >= need); }
  res.sort((a, b) => b.n - a.n || dead(a.item) - dead(b.item) || rank(b.score, b.n, b.item) - rank(a.score, a.n, a.item) || use(b.item) - use(a.item)
    || ST_RANK[a.item.st] - ST_RANK[b.item.st] || b.score - a.score || a.item._i - b.item._i);   // التعادل: بترتيب أثير نفسه
  return res.slice(0, limit).map(r => ({ item: r.item, score: r.score, partial }));
}

/** بحث في العروض بالاسم أو بأي خدمة داخلها. يرجّع [{ offer, score, partial }]. بدون نص: كل العروض، الأكثر طلباً أولاً. */
export function searchOffers(idx, query, opts = {}) {
  const { limit = 60, kind = null, multi = false } = opts;   // multi: البكجات فقط (مو عرض على خدمة وحدة) — باقة الشيت اللي محتواها نص تعتبر بكج
  const ok = o => (!kind || o.kind === kind) && (!multi || new Set(o.items).size !== 1);
  const { qs, acc: pre } = queryFor(query, idx.ov, idx.ovKeys, idx.cache, "o:", k => ok(idx.offers[k]));
  if (!qs.length) return idx.offers.filter(ok).sort((a, b) => use(b) - use(a) || a._k - b._k).slice(0, limit).map(offer => ({ offer, score: 0, partial: false }));
  const acc = pre || scoreAll(idx.ov, idx.ovKeys, idx.cache, "o:", qs);
  let res = [];
  for (const [k, a] of acc) { const o = idx.offers[k]; if (ok(o)) res.push({ offer: o, score: a.s, n: a.n }); }
  const full = res.filter(r => r.n === qs.length);
  let partial = false;
  if (full.length) res = full; else { partial = true; const need = Math.max(1, Math.ceil(qs.length / 2)); res = res.filter(r => r.n >= need); }
  // العروض تطابق بمحتواها بسهولة، فهنا التطابق بالاسم (فئة أعلى) يتقدّم دائماً، و«الأكثر طلباً» يرتّب داخل الفئة فقط
  res.sort((a, b) => b.n - a.n || tier(b.score, b.n) - tier(a.score, a.n) || use(b.offer) - use(a.offer) || b.score - a.score || a.offer.items.length - b.offer.items.length || a.offer.p - b.offer.p);
  return res.slice(0, limit).map(r => ({ offer: r.offer, score: r.score, partial }));
}

/**
 * يفهم طلب مكتوب بحرية ويحوّله لقائمة بنود:
 *   "ابغا تحليل فيه فيتامين دال وفيتامين ب ١٢ و سكر تراكمي"  →  [Vitamin D, Vitamin B12, HbA1c]
 * opts.tab يحصر البحث في خانة (الافتراضي "lab").
 * يرجّع [{ text, item, alts:[item…] }] — alts بدائل قريبة عشان الواجهة تخلي المستخدم يبدّل.
 */
export function parseWanted(idx, text, opts = {}) {
  const { tab = "lab" } = opts;
  const known = t => idx.iv.has(t);
  const segs = [];
  for (const part of String(text ?? "").split(/[،,;؛+\/\n|]+|\s+-\s+/)) {
    let cur = [];
    for (let t of tokens(part)) {
      if (t === "و") { if (cur.length) { segs.push(cur); cur = []; } continue; }
      if (isAr(t) && t.length > 2 && t[0] === "و" && !known(t)) { const r = stem(t.slice(1)); if (/^و+$/.test(t)) continue; if (cur.length) { segs.push(cur); cur = []; } t = r; }
      if (FILLER.has(t) || /^(تحليل|تحاليل|فحص|فحوصات|اختبار)$/.test(t)) continue;
      cur.push(t);
    }
    if (cur.length) segs.push(cur);
  }
  for (let k = 0; k < segs.length; k++) segs[k] = canon(segs[k]);
  const out = [], seen = new Set();
  const strict = toks => {
    const acc = scoreAll(idx.iv, idx.ivKeys, idx.cache, "i:", toks);
    const res = [];
    for (const [i, a] of acc) { const it = idx.items[i]; if (a.n === toks.length && (!tab || it.tab === tab)) res.push({ it, s: a.s, n: a.n }); }
    res.sort((a, b) => dead(a.it) - dead(b.it) || rank(b.s, b.n, b.it) - rank(a.s, a.n, a.it) || use(b.it) - use(a.it) || ST_RANK[a.it.st] - ST_RANK[b.it.st] || b.s - a.s || a.it._i - b.it._i);
    return res;
  };
  for (const seg of segs) {
    let i = 0;
    while (i < seg.length) {
      let hit = null, j = Math.min(seg.length, i + 6);
      for (; j > i; j--) { const r = strict(seg.slice(i, j)); if (r.length) { hit = r; break; } }
      if (!hit) { i++; continue; }
      const best = hit[0].it;
      if (!seen.has(best._i)) { seen.add(best._i); out.push({ text: seg.slice(i, j).join(" "), item: best, alts: hit.slice(1, 6).map(x => x.it) }); }
      i = j;
    }
  }
  return out;
}

/**
 * يلقى العروض اللي تجمع البنود المطلوبة.
 * wanted: مصفوفة بنود (أو أرقامها _i).
 * يرجّع { full:[…], partial:[…], combo, separate } وكل عنصر { offer, have:[item], missing:[item], extra:عدد }.
 *   full = عروض فيها كل المطلوب (الأرخص أولاً) — partial = الأقرب — combo = أرخص تجميعة عروض تغطي الكل لو ما فيه عرض واحد
 *   separate = { total, items:[{item, price}] } سعرها لو انطلبت متفرقة (بأفضل سعر متاح لكل بند).
 */
export function findOffers(idx, wanted, opts = {}) {
  const { limit = 12 } = opts;
  const want = [...new Set(wanted.map(w => (typeof w === "number" ? w : w._i)))];
  const wset = new Set(want);
  const cand = new Map();
  for (const i of want) for (const k of idx.byItem.get(i) || []) cand.set(k, (cand.get(k) || 0) + 1);
  const rows = [];
  for (const [k] of cand) {
    const o = idx.offers[k];
    const have = [...new Set(o.items.filter(i => wset.has(i)))];
    rows.push({ offer: o, have: have.map(i => idx.items[i]), missing: want.filter(i => !have.includes(i)).map(i => idx.items[i]), extra: new Set(o.items).size - have.length });
  }
  const byPrice = (a, b) => a.offer.p - b.offer.p || a.extra - b.extra;
  const full = rows.filter(r => !r.missing.length).sort(byPrice).slice(0, limit);
  const partial = rows.filter(r => r.missing.length).sort((a, b) => b.have.length - a.have.length || byPrice(a, b)).slice(0, limit);
  const best = it => (it.op != null && (it.p == null || it.op < it.p) ? it.op : it.p);
  const sepItems = want.map(i => ({ item: idx.items[i], price: best(idx.items[i]) }));
  const separate = { total: sepItems.every(x => x.price != null) ? sepItems.reduce((a, x) => a + x.price, 0) : null, items: sepItems };
  let combo = null;
  if (!full.length && want.length > 1) {
    // تغطية تقريبية: كل مرة ناخذ العرض الأرخص لكل بند جديد يغطيه
    const left = new Set(want), picks = []; let total = 0;
    while (left.size) {
      let bestRow = null, bestRate = Infinity;
      for (const r of rows) { const gain = r.have.filter(it => left.has(it._i)).length; if (!gain) continue; const rate = r.offer.p / gain; if (rate < bestRate) { bestRate = rate; bestRow = r; } }
      if (!bestRow) break;
      picks.push(bestRow.offer); total += bestRow.offer.p; bestRow.have.forEach(it => left.delete(it._i));
    }
    if (picks.length > 1 || (picks.length === 1 && left.size)) combo = { offers: picks, total, missing: [...left].map(i => idx.items[i]) };
  }
  return { full, partial, combo, separate };
}

/**
 * بحث واحد في كل شي: كل الخانات + العروض.
 * يرجّع { items:[{item,score,partial}], offers:[{offer,score,partial}] }
 * offers هنا البكجات فقط (أكثر من خدمة) وتطابق بالاسم أو بأي خدمة داخلها؛ عرض الخدمة الوحدة ظاهر أصلاً في سعر البند (op).
 * opts.limit (البنود) — opts.offerLimit (البكجات) — opts.includeUnused
 */
export function searchAll(idx, query, opts = {}) {
  const { limit = 60, offerLimit = 12, includeUnused = true } = opts;
  const has = cleanQuery(query).length > 0;
  let items = searchItems(idx, query, { tab: null, limit, includeUnused });
  const offers = has ? searchOffers(idx, query, { limit: offerLimit, multi: true }) : [];
  // كتب كود عرض بالضبط وما فيه خدمة بهالكود: يطلع العرض لحاله، بدون «أقرب النتائج» من الخدمات
  if (items[0]?.partial && offers.length && !offers[0].partial) {
    const c = codeKey(query);
    if (c && offers.some(r => r.offer.code && codeKey(r.offer.code) === c)) items = [];
  }
  return { items, offers };
}
const codeKey = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** الأكثر طلباً من البنود حسب فواتير أثير (الأكثر أولاً). opts.tab / opts.cat / opts.limit — كل بند فيه u = عدد الفواتير. */
export function topItems(idx, opts = {}) {
  const { tab = null, cat = null, limit = 12 } = opts;
  return idx.items.filter(it => it.u && it.st !== "unused" && (!tab || it.tab === tab) && (!cat || it.cat === cat))
    .sort((a, b) => b.u - a.u || a._i - b._i).slice(0, limit);
}

/** الأكثر طلباً من العروض. opts.multi = true يحصرها في البكجات (أكثر من خدمة) — opts.kind — opts.limit */
export function topOffers(idx, opts = {}) {
  const { limit = 8, kind = null, multi = false } = opts;
  return idx.offers.filter(o => o.u && (!kind || o.kind === kind) && (!multi || new Set(o.items).size !== 1))
    .sort((a, b) => b.u - a.u || a.p - b.p).slice(0, limit);
}

/**
 * مجموعات واجهة «الأكثر طلباً» بالترتيب المعتمد من إعدادات البيانات (cfg.front):
 * أولاً البنود المثبّتة (cfg.pins بنفس ترتيبها) ثم الخانات. البند المثبّت ما يتكرر في مجموعة خانته، والمجموعة الفاضية تنحذف.
 * يرجّع [{ key:"pin"|"lab"|"er"|"rad"|"dental"|"clinic", items:[item] } | { key:"offers", offers:[offer] }]
 * opts.rows = عدد الصفوف في كل مجموعة خانة (المثبّتة تطلع كلها).
 */
/** الجديد خلال آخر cfg.nw يوم (لو البيانات مفعّلة فيها): { items:[بند], offers:[بكج] } — الأحدث أولاً. كل عنصر عليه _new (تاريخ) والبند عليه _newk ("new"|"price"|"back"). */
export function whatsNew(idx) {
  const by = (a, b) => (a._new < b._new ? 1 : a._new > b._new ? -1 : 0) || (b.u || 0) - (a.u || 0);
  return { items: idx.items.filter(it => it._new && it.st !== "unused").sort((a, b) => by(a, b) || a._i - b._i), offers: idx.offers.filter(o => o._new).sort((a, b) => by(a, b) || a._k - b._k) };
}

export function frontGroups(idx, opts = {}) {
  const { rows = 6 } = opts, cfg = idx.data.cfg || {};
  const pins = (cfg.pins || []).map(c => idx.items.find(it => it.code === c && it.st !== "unused")).filter(Boolean);
  const skip = new Set(pins.map(it => it._i));
  const order = cfg.front || ["pin", "er", "lab", "rad", "dental", "clinic", "offers"], out = [];
  for (const key of order) {
    if (key === "pin") { if (pins.length) out.push({ key, items: pins }); continue; }
    if (key === "new") { const n = whatsNew(idx); if (n.items.length || n.offers.length) out.push({ key, items: n.items, offers: n.offers }); continue; }
    if (key === "offers") { const offers = topOffers(idx, { multi: true, limit: rows }); if (offers.length) out.push({ key, offers }); continue; }
    const items = idx.items.filter(it => it.u && it.st !== "unused" && it.tab === key && !skip.has(it._i)).sort((a, b) => b.u - a.u || a._i - b._i).slice(0, rows);
    if (items.length) out.push({ key, items });
  }
  return out;
}

/* ───────── الخصومات والضريبة ───────── */

/** النسب بالمئة من إعدادات البيانات: { gov: 25, d10: 10, d20: 20, vat: 15 }. */
export function rates(idx) { const c = idx.data.cfg || {}; return { gov: c.gov ?? 25, d10: c.d10 ?? 10, d20: c.d20 ?? 20, vat: c.vat ?? 15 }; }

/**
 * هل يشمل البند «خصم الدوائر الحكومية»؟
 * لا يشمل: العروض والبكجات (أي offer)، البنود اللي «عن طريق العرض فقط»، الأسنان، الليزر، وأي بند عليه ng في البيانات.
 */
export function canGov(x) { return !!(x && x.tab && x.st === "ok" && x.p != null && !x.ng); }

/**
 * الخصومات المتاحة لبند (بالترتيب اللي تنعرض فيه). خصم واحد فقط ينطبق على الصف — ما تجتمع.
 *   التحاليل:                 ["gov", "d10"]   (يا حكومي 25% يا 10% — ما لها 20%)
 *   باقي ما يشمله الحكومي:     ["gov", "d20"]
 *   الأسنان / الليزر / العروض:  []              (الضريبة فقط)
 */
export function discountsFor(x) { return !canGov(x) ? [] : x.tab === "lab" ? ["gov", "d10"] : ["gov", "d20"]; }

/**
 * السعر بعد الاختيارات: الخصم (واحد فقط) أولاً، ثم الضريبة على الباقي. تقريب لهللتين.
 * opts.disc = "gov" | "d10" | "d20" | null — opts.vat = true/false   (opts.gov = true اختصار لـ disc:"gov")
 * calcPrice(idx, 100, { disc:"gov" }) = 75 — { disc:"d10" } = 90 — { disc:"d20" } = 80 — { vat:true } = 115 — { disc:"gov", vat:true } = 86.25
 */
export function calcPrice(idx, amount, opts = {}) {
  if (amount == null) return null;
  const r = rates(idx), disc = opts.disc || (opts.gov ? "gov" : null);
  let h = Math.round(amount * 100);                 // بالهللات
  if (disc && r[disc] != null && disc !== "vat") h = h * (100 - r[disc]) / 100;
  if (opts.vat) h = h * (100 + r.vat) / 100;
  return Math.round(h + 1e-7) / 100;
}

/**
 * أسعار بند أو عرض بعد المربعات. opts = { disc, vat } اختيار المستخدم على هذا الصف (disc واحد أو null).
 * يرجّع { base, p, op, disc, gov, vat }:
 *   base = السعر الأصلي — p = السعر بعد الحساب (الخصم ينطبق فقط إذا كان ضمن discountsFor(x)) —
 *   op = سعر العرض للبند إن وجد، بعد الضريبة فقط (أسعار العروض ما يشملها أي خصم) —
 *   disc = الخصم اللي انطبق فعلاً أو null — gov = (disc === "gov") — vat = هل انضافت الضريبة.
 */
export function priced(idx, x, opts = {}) {
  const want = opts.disc || (opts.gov ? "gov" : null);
  const disc = want && discountsFor(x).includes(want) ? want : null, vat = !!opts.vat;
  return { base: x.p ?? null, p: calcPrice(idx, x.p ?? null, { disc, vat }), op: x.op != null ? calcPrice(idx, x.op, { vat }) : null, disc, gov: disc === "gov", vat };
}

/** فترة الفواتير اللي انحسب منها «الأكثر طلباً»: { period:[من,إلى] بصيغة YYYY-MM-DD, invoices:عدد } أو null. */
export function usageInfo(idx) { return idx.data.usage || null; }

/** عدد البنود المستخدمة في كل خانة: { lab, rad, dental, er, clinic, all }. */
export function countsByTab(idx) {
  const c = { all: 0 };
  for (const it of idx.items) if (it.st !== "unused") { c[it.tab] = (c[it.tab] || 0) + 1; c.all++; }
  return c;
}

/** العروض اللي فيها بند معيّن (لعرضها تحت البند). */
export function offersOf(idx, item) { return (idx.byItem.get(item._i) || []).map(k => idx.offers[k]).sort((a, b) => a.p - b.p); }

/** بنود العرض ككائنات. */
export function itemsOf(idx, offer) { return offer.items.map((i, n) => ({ item: idx.items[i], qty: offer.q ? offer.q[n] : 1 })); }

export const STATUS_AR = { ok: "", offer: "عن طريق العرض فقط", unused: "لا يُستخدم" };
export const TAB_AR = { all: "الكل", offers: "العروض", lab: "التحاليل", dental: "الأسنان", rad: "الأشعة", er: "الطوارئ", clinic: "العيادات" };
export const CAT_AR = {
  DERMATOLOGY: "الجلدية والتجميل", SURGERY: "الجراحة", OPHTHALMOLOGY: "العيون", MACHINES: "الأجهزة", "E.N.T": "الأنف والأذن",
  ORTHOPODIC: "العظام", VACCINES: "التطعيمات", OBYGYANA: "النساء والولادة", "INTERNAL MEDICINE": "الباطنة", PHYSIOTHERAPY: "العلاج الطبيعي",
  PSYCHIATRIST: "النفسية", UROLOGY: "المسالك البولية", NUTRITION: "التغذية", "DIABETICS PROGRAMS": "برامج السكري", CARDIOLOGY: "القلب",
  OTHER: "أخرى", PACKAGES: "باقات", NAD: "NAD", "EMERGENCY (SERVICES)": "الطوارئ",
};
/** أقسام خانة معيّنة مع عدد البنود المستخدمة في كل قسم (الأكثر أولاً) — لرسم أزرار الأقسام. */
export function catsOf(idx, tab) {
  const m = new Map();
  for (const it of idx.items) if (it.tab === tab && it.st !== "unused") m.set(it.cat, (m.get(it.cat) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([cat, n]) => ({ cat, label: CAT_AR[cat] || cat, n }));
}

/* ═══════════════════ رفع شيتات الإدارة (xlsx) ═══════════════════
 * الإدارة ترسل شيتات عروض/باقات (والتاريخ في الإيميل مو في الشيت). هذي الوحدة:
 *   readXlsx      تقرا ملف xlsx بدون مكتبات (zip + DecompressionStream) — تشتغل في المتصفح و Node
 *   parseWorkbook تتعرف على شكل الشيت (جدول بأعمدة كود/سعر/اسم، أو بلوكات «اسم الباقة» + التحاليل المشمولة)
 *   planUpload    تقارن صفوف الشيت بالموجود وتطلع ملخص (جديد / تغيّر سعره / موجود) قبل الاعتماد
 *   makeUpload / mergeUploads   سجل الرفع (مع من/إلى) — نفس الكود في رفع أحدث يحل محل القديم بدون تكرار
 *   applyUploads  تدمج الشيتات مع البيانات الأساسية قبل buildIndex — العرض اللي انتهى تاريخه ينشال لحاله
 * التخزين (وين تنحفظ قائمة الرفع) مو هنا — الصفحة هي اللي تحفظها.
 */

const localISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const AR_RE = /[\u0600-\u06FF]/;
const latinDigits = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const hnorm = s => latinDigits(s).replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();
const clean = s => String(s ?? "").replace(/\s+/g, " ").trim();
/** الكود بصيغة موحدة: "la-007" / "YD-320 " → "LA-007" / "YD-320" */
export const normCode = s => latinDigits(s).toUpperCase().replace(/\s+/g, "").replace(/[‐-―]/g, "-");

/* ---------- قراءة xlsx ---------- */
async function unzip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 22 || u8.length > 12e6) throw new Error(u8.length > 12e6 ? "too-big" : "not-xlsx");
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22; const min = Math.max(0, e - 65535);
  while (e >= min && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < min) throw new Error("not-xlsx");
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const files = new Map(), td = new TextDecoder();
  for (let i = 0; i < n && p + 46 <= u8.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("not-xlsx");
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    files.set(td.decode(u8.subarray(p + 46, p + 46 + nl)), { method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), usize: dv.getUint32(p + 24, true), off: dv.getUint32(p + 42, true) });
    p += 46 + nl + el + cl;
  }
  return { u8, dv, files };
}
async function entryText(z, name) {
  const f = z.files.get(name); if (!f) return null;
  if (f.usize > 40e6) throw new Error("too-big");
  const start = f.off + 30 + z.dv.getUint16(f.off + 26, true) + z.dv.getUint16(f.off + 28, true);
  const raw = z.u8.subarray(start, start + f.csize);
  let out;
  if (f.method === 0) out = raw;
  else if (f.method === 8) out = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  else throw new Error("not-xlsx");
  if (out.length > 40e6) throw new Error("too-big");
  return new TextDecoder("utf-8").decode(out);
}
const unx = s => s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (m, e) => e === "amp" ? "&" : e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? '"' : e === "apos" ? "'" : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
const xattr = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag); return m ? unx(m[1]) : null; };
const tText = xml => { let s = "", m; const re = /<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g; while ((m = re.exec(xml))) s += unx(m[1] || ""); return s; };
const colOf = ref => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref.toUpperCase())?.[0] || "A") n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/**
 * يقرا ملف xlsx (ArrayBuffer / Uint8Array). يرجّع { sheets: [{ name, rows: string[][], merges: [{r1,c1,r2,c2}] }] } — الأوراق الظاهرة فقط.
 * يرمي Error برسالة: "not-xlsx" (مو ملف xlsx — مثلاً xls قديم) أو "too-big".
 */
export async function readXlsx(buf) {
  const z = await unzip(buf);
  const wb = await entryText(z, "xl/workbook.xml"); if (!wb) throw new Error("not-xlsx");
  const rels = (await entryText(z, "xl/_rels/workbook.xml.rels")) || "", relMap = new Map(); let m;
  const relRe = /<(?:\w+:)?Relationship\b([^>]*?)\/?>/g;
  while ((m = relRe.exec(rels))) relMap.set(xattr(m[1], "Id"), xattr(m[1], "Target"));
  const ss = (await entryText(z, "xl/sharedStrings.xml")) || "", shared = [];
  const siRe = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
  while ((m = siRe.exec(ss))) shared.push(tText((m[1] || "").replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "")));
  const sheets = [], shRe = /<(?:\w+:)?sheet\b([^>]*?)\/?>/g; let k = 0;
  while ((m = shRe.exec(wb))) {
    k++;
    const name = xattr(m[1], "name") || `Sheet${k}`, state = xattr(m[1], "state"), rid = xattr(m[1], "r:id") || xattr(m[1], "id");
    if (state === "hidden" || state === "veryHidden") continue;
    let target = relMap.get(rid) || `worksheets/sheet${k}.xml`;
    target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
    const xml = await entryText(z, target); if (xml == null) continue;
    const rows = [], merges = []; let auto = 0, rm;
    const rowRe = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
    while ((rm = rowRe.exec(xml))) {
      const r = (parseInt(xattr(rm[1], "r"), 10) || auto + 1) - 1; auto = r + 1;
      if (r > 6000) break;
      const cells = [], cRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g; let c, ci = 0;
      while ((c = cRe.exec(rm[2] || ""))) {
        const ref = xattr(c[1], "r"), col = ref ? colOf(ref) : ci; ci = col + 1;
        if (col > 80) continue;
        const t = xattr(c[1], "t"), body = c[2] || ""; let v = "";
        if (t === "inlineStr") v = tText(body);
        else { const vm = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body); if (vm) { v = unx(vm[1]); if (t === "s") v = shared[+v] ?? ""; } }
        if (v !== "") cells[col] = v;
      }
      rows[r] = cells;
    }
    const mgRe = /<(?:\w+:)?mergeCell\b[^>]*?ref="([A-Za-z]+)(\d+):([A-Za-z]+)(\d+)"/g;
    while ((rm = mgRe.exec(xml))) merges.push({ r1: +rm[2] - 1, c1: colOf(rm[1]), r2: +rm[4] - 1, c2: colOf(rm[3]) });
    for (let i = 0; i < rows.length; i++) rows[i] = Array.from(rows[i] || [], v => v ?? "");
    sheets.push({ name, rows, merges });
  }
  if (!sheets.length) throw new Error("not-xlsx");
  return { sheets };
}

/* ---------- التعرف على الشكل ---------- */
const roleOf = h => {
  const s = hnorm(h); if (!s) return null;
  if (/كود|code/.test(s)) return "code";
  if (/قبل العرض|الاساسي|الاصلي|قبل الخصم|before|regular|original|base/.test(s)) return "base";
  if (/سعر|price|offer|flash/.test(s)) return "price";
  if (/note|ملاحظ/.test(s)) return "note";
  return "name";
};
const priceOf = v => {
  const s = latinDigits(v).replace(/(\d),(?=\d{3}\b)/g, "$1"), m = /\d+(?:\.\d+)?/.exec(s);
  if (!m) return { p: null, note: clean(s) };
  const rest = clean(s);
  return { p: Math.round(parseFloat(m[0]) * 100) / 100, note: /^\d+(?:\.\d+)?$/.test(rest) ? "" : rest };
};
const splitName = s => {           // "باقة المناعة:  Immunity Package2" → { ar, en }
  const t = clean(s), i = t.search(/[:：]/);
  if (i > 0) { const a = clean(t.slice(0, i)), b = clean(t.slice(i + 1)); if (AR_RE.test(a) !== AR_RE.test(b)) return AR_RE.test(a) ? { ar: a, en: b } : { ar: b, en: a }; }
  return AR_RE.test(t) ? { ar: t, en: "" } : { ar: "", en: t };
};
const DEFAULT_SHEET = /^(sheet\s*\d*|ورق[ةه]\s*\d*|feuil\d*)$/i;

/**
 * يحوّل ملف مقروء إلى صفوف موحدة. يرجّع:
 *   { file, rows: [{ code, ar, en, p, lp, note, sheet, tests?: [{ar,en}] }], sheets: [{ name, kind: "table"|"packages", count }], warnings: [نص عربي], error?: "no-columns"|"empty" }
 * p = السعر (سعر العرض) — lp = السعر قبل العرض إن وجد — note = ملاحظة الصف أو نص السعر لو ما كان رقم صافي («يبدأ من 7990 …»).
 */
export function parseWorkbook(wb, fileName = "") {
  const out = { file: fileName, rows: [], sheets: [], warnings: [] };
  for (const sh of wb.sheets) {
    const rows = sh.rows.map(r => r.map(clean));
    for (const g of sh.merges) for (let r = g.r1 + 1; r <= g.r2 && r < rows.length; r++) if (!rows[r][g.c1]) { while (rows[r].length <= g.c1) rows[r].push(""); rows[r][g.c1] = rows[g.r1]?.[g.c1] || ""; }   // الخلايا المدموجة عمودياً: نفس القيمة لكل صفوفها
    const label = DEFAULT_SHEET.test(sh.name.trim()) ? "" : clean(sh.name);
    const isMarker = r => /^اسم الباق/.test(hnorm(r[0] || ""));
    const got = [];
    if (rows.some(isMarker)) {                                   // ── بلوكات الباقات
      let cur = null, roles = null;
      const flush = () => { if (cur && (cur.code || cur.p != null)) got.push(cur); cur = null; };
      for (const r of rows) {
        if (!r.some(Boolean)) continue;
        if (isMarker(r)) { flush(); cur = { ...splitName(r.slice(1).find(Boolean) || ""), code: "", p: null, lp: null, note: "", sheet: label, tests: [] }; roles = null; continue; }
        if (!cur) continue;
        if (!roles) { const rr = r.map(roleOf); if (rr.includes("code") || rr.includes("price")) { roles = rr; continue; } }
        const names = r.filter((v, c) => v && (!roles || roles[c] === "name" || roles[c] == null));
        const ar = names.find(v => AR_RE.test(v)) || "", en = names.find(v => !AR_RE.test(v)) || "";
        if (ar || en) cur.tests.push({ ar, en: en.replace(/^\(\s*|\s*\)$/g, m => "").replace(/\s+\)/g, ")").trim() });
        if (roles) r.forEach((v, c) => {
          if (!v) return;
          if (roles[c] === "code" && !cur.code) cur.code = normCode(v);
          else if (roles[c] === "price" && cur.p == null) { const x = priceOf(v); cur.p = x.p; if (x.note) cur.note = x.note; }
          else if (roles[c] === "base" && cur.lp == null) cur.lp = priceOf(v).p;
        });
      }
      flush();
      if (got.length) out.sheets.push({ name: sh.name, kind: "packages", count: got.length });
    } else {                                                     // ── جدول عادي
      let hi = -1, roles = null;
      for (let i = 0; i < Math.min(rows.length, 25); i++) { const rr = rows[i].map(roleOf); if ((rr.includes("code") && rr.filter(Boolean).length >= 2) || (rr.includes("price") && rr.includes("name") && rows[i].filter(Boolean).length >= 2 && !rows[i].some(v => /^\d+(\.\d+)?$/.test(v)))) { hi = i; roles = rr; break; } }
      if (hi < 0) { if (rows.some(r => r.some(Boolean))) out.warnings.push(`الورقة «${sh.name}»: ما قدرت أتعرف على أعمدتها (الكود / السعر) فتجاهلتها.`); continue; }
      for (let i = hi + 1; i < rows.length; i++) {
        const r = rows[i]; if (!r.some(Boolean)) continue;
        const row = { code: "", ar: "", en: "", p: null, lp: null, note: "", sheet: label };
        r.forEach((v, c) => {
          if (!v) return;
          const role = roles[c] || "name";
          if (role === "code") row.code = normCode(v);
          else if (role === "price") { const x = priceOf(v); row.p = x.p; if (x.note) row.note = row.note ? row.note + " — " + x.note : x.note; }
          else if (role === "base") row.lp = priceOf(v).p;
          else if (role === "note") row.note = row.note ? v + " — " + row.note : v;
          else if (AR_RE.test(v)) { if (!row.ar) row.ar = v; } else if (!row.en) row.en = v;
        });
        if (!row.code && row.p == null) continue;                // سطر عنوان فرعي أو ملاحظة
        if (row.p == null) { out.warnings.push(`«${row.code || row.ar || row.en}»: ما له سعر في الشيت فتجاهلته.`); continue; }
        if (!row.code && !row.ar && !row.en) continue;
        got.push(row);
      }
      if (got.length) out.sheets.push({ name: sh.name, kind: "table", count: got.length });
    }
    out.rows.push(...got);
  }
  if (!out.rows.length) out.error = out.warnings.length ? "no-columns" : "empty";
  return out;
}

/** يقرا الملف ويحوّله مرة وحدة. يرمي نفس أخطاء readXlsx. */
export async function readSheetFile(buf, fileName = "") { return parseWorkbook(await readXlsx(buf), fileName); }

/* ---------- المقارنة قبل الاعتماد ---------- */
const rowKey = r => r.code || "n:" + hnorm(r.ar || r.en);
const nameToks = s => new Set(tokens(String(s || "").replace(/[+＋،,()\-–]/g, " ")));

/**
 * يقارن صفوف الشيت بالموجود الحين في الفهرس (البيانات الأساسية + الشيتات المرفوعة قبل).
 * يرجّع { rows: [{ ...صف الشيت, k, t: "offer"|"item"|"new", oid?: [معرّفات عروض أثير], status, old: السعر الساري الحين أو null, target: اسم الموجود أو "" }], counts: { new, price, same, back, total } }
 *   new   = عرض/باقة مو موجودة (أو أول عرض على تحليل موجود)
 *   price = موجود وسعره يتغيّر            same = موجود بنفس السعر (يتجدد تاريخه فقط)
 *   back  = كان موجود وانتهى تاريخه، ويرجع بهذا الرفع
 */
export function planUpload(idx, parsed) {
  const active = new Set(idx.offers.map(o => String(o.id)));
  const byCode = new Map(), noCode = [], curByCode = new Map();
  for (const o of idx.offers) if (o.code) { const c = normCode(o.code); if (!curByCode.has(c) || o.p < curByCode.get(c)) curByCode.set(c, o.p); }
  for (const o of idx.data.offers) {                              // عروض أثير نفسها (حتى الموقوفة بتاريخ شيت سابق) — مو العروض اللي جت من شيت
    if (String(o.id).startsWith("sh:")) continue;
    if (o.code) { const c = normCode(o.code); (byCode.get(c) || byCode.set(c, []).get(c)).push(o); }
    else noCode.push({ o, t: nameToks(o.title || o.name) });
  }
  const itemByCode = new Map(); for (const it of idx.items) if (!itemByCode.has(normCode(it.code))) itemByCode.set(normCode(it.code), it);
  const rows = [], counts = { new: 0, price: 0, same: 0, back: 0, total: 0 }, seen = new Set();
  for (const r of parsed.rows) {
    const k = rowKey(r); if (seen.has(k)) continue; seen.add(k);
    const row = { ...r, k, t: "new", status: "new", old: null, target: "" };
    let offs = r.code ? byCode.get(r.code) : null; const it = r.code ? itemByCode.get(r.code) : null;
    if (!offs && !it) {                                           // بدون كود معروف: نطابق بالاسم مع عروض أثير اللي ما لها كود (باقات صحتي)
      const want = nameToks(r.ar || r.en);
      if (want.size >= 2) {
        const c = noCode.filter(x => [...want].every(w => x.t.has(w))).sort((a, b) => a.t.size - b.t.size);
        if (c.length && (c.length === 1 || c[0].t.size < c[1].t.size)) offs = [c[0].o];
      }
    }
    let was = false;
    if (offs) {
      row.t = "offer"; row.oid = offs.map(o => String(o.id)); row.target = offs[0].title || offs[0].name;
      const live = offs.filter(o => active.has(String(o.id)));
      if (live.length) row.old = Math.min(...live.map(o => o.p)); else was = true;
    } else if (it) { row.t = "item"; row.old = it.op ?? null; row.target = it.ar || it.en; }
    else if (r.code && curByCode.has(r.code)) row.old = curByCode.get(r.code);   // باقة جديدة جت من شيت سابق وما زالت سارية
    row.status = row.old == null ? (was ? "back" : "new") : row.old === r.p ? "same" : "price";
    counts[row.status]++; counts.total++;
    rows.push(row);
  }
  return { rows, counts };
}

/* ---------- سجل الرفع ---------- */
const AR_MONTHS = { يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, اغسطس: 8, سبتمبر: 9, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12, january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
/** اقتراح مبدئي للتاريخ من اسم الملف («عروض ديسمبر 2026» → 2026-12-01 إلى 2026-12-31). يرجّع { from, to } أو null. المستخدم يعدّله من الإيميل. */
export function suggestDates(fileName) {
  const s = hnorm(String(fileName || "").replace(/[_\-.]+/g, " ")), y = /(20\d{2})/.exec(s);
  const mo = Object.keys(AR_MONTHS).find(m => s.includes(m));
  if (!y || !mo) return null;
  const m = AR_MONTHS[mo], last = new Date(+y[1], m, 0).getDate(), mm = String(m).padStart(2, "0");
  return { from: `${y[1]}-${mm}-01`, to: `${y[1]}-${mm}-${last}` };
}

/** يبني سجل رفع من نتيجة planUpload. opts: { from, to } بصيغة YYYY-MM-DD أو null — now: Date. */
export function makeUpload(parsed, plan, opts = {}) {
  const now = opts.now || new Date();
  return {
    id: "u" + now.getTime().toString(36) + Math.random().toString(36).slice(2, 6), file: parsed.file || "", at: now.toISOString(), from: opts.from || null, to: opts.to || null,
    rows: plan.rows.map(r => { const x = { k: r.k, code: r.code, ar: r.ar, en: r.en, p: r.p, t: r.t }; if (r.lp != null) x.lp = r.lp; if (r.note) x.note = r.note; if (r.sheet) x.sheet = r.sheet; if (r.tests?.length) x.tests = r.tests; if (r.oid) x.oid = r.oid; if (r.status && r.status !== "same") x.st = r.status; return x; }),
  };
}

/**
 * يضيف رفع جديد للقائمة ويرجّع قائمة جديدة.
 * إذا الرفع الجديد بدأ تاريخه (أو ما له تاريخ بداية): أي صف في رفع أقدم له نفس الكود (أو نفس الاسم لو بدون كود) ينشال من القديم — فما يتكرر شي، والرفع القديم اللي يفضى ينحذف.
 * إذا الجديد يبدأ بتاريخ قادم (مثل شيت الشهر الجاي مرفوع بدري): القديم يبقى كما هو ويستمر لين يبدأ الجديد — applyUploads ياخذ لكل كود أحدث رفع بدأ تاريخه.
 */
export function mergeUploads(uploads, up, today = new Date()) {
  if (up.from && up.from > localISO(today)) return [...(uploads || []), up];
  const keys = new Set(up.rows.map(r => r.k));
  return [...(uploads || []).map(u => ({ ...u, rows: u.rows.filter(r => !keys.has(r.k)) })).filter(u => u.rows.length), up];
}

/** حالة سجل الرفع اليوم: "active" ساري — "expired" انتهى تاريخه (عروضه موقوفة) — "scheduled" ما بدأ تاريخه. */
export function uploadState(u, today = new Date()) { const iso = localISO(today); return u.from && u.from > iso ? "scheduled" : u.to && u.to < iso ? "expired" : "active"; }

const dayOf = at => { const d = new Date(at); return isNaN(d) ? "" : localISO(d); };
const kindByCode = c => /^LA/.test(c) ? "lab" : /^YD/.test(c) ? "dental" : /^(SK|MA)/.test(c) ? "derm" : "other";

/**
 * يدمج الشيتات المرفوعة مع البيانات الأساسية ويرجّع بيانات جديدة (الأصل ما يتغيّر) — نادِ buildIndex على الناتج.
 *   - عرض موجود في أثير: ياخذ سعر الشيت وكوده، وتاريخ انتهائه يصير تاريخ الشيت — فإذا انتهى التاريخ ينشال العرض من الصفحة لين يترفع من جديد.
 *   - تحليل موجود ما له عرض: ينضاف له عرض مفرد بسعر الشيت.   - باقة/عرض جديد: ينضاف للعروض (محتواه نص من الشيت في o.tests).
 *   - الرفع اللي ما بدأ تاريخه ما ينطبق. العروض الجاية من شيت عليها o.sh (معرّف الرفع) و o.src (اسم الملف) و o.note إن وجدت.
 */
export function applyUploads(data, uploads, today = new Date()) {
  const iso = localISO(today);
  const only = data.cfg?.only;                                    // عرض قسم واحد (المختبر: "LA"): صفوف الشيتات اللي كودها مو من القسم ما تدخل
  if (only) uploads = (uploads || []).map(u => ({ ...u, rows: u.rows.filter(r => r.code && normCode(r.code).startsWith(only)) })).filter(u => u.rows.length);
  const items = data.items.map(it => ({ ...it })), offers = data.offers.map(o => ({ ...o }));
  const byId = new Map(offers.map(o => [String(o.id), o])), itemIx = new Map();
  items.forEach((it, i) => { const c = normCode(it.code); if (!itemIx.has(c)) itemIx.set(c, i); });
  const eff = new Map();                                          // لكل كود: أحدث رفع بدأ تاريخه (القائمة مرتبة من الأقدم للأحدث)
  for (const u of uploads || []) { if (u.from && u.from > iso) continue; for (const r of u.rows) eff.set(r.k, u); }
  for (const u of uploads || []) {
    if (u.from && u.from > iso) continue;
    for (const r of u.rows) {
      if (eff.get(r.k) !== u) continue;
      const since = r.st ? dayOf(u.at) : "";                      // صف جديد/تغيّر سعره/رجع: «جديد» من يوم الرفع (cfg.nw يحدد كم يوم يبقى الوسم)
      const tag = o => { o.sh = u.id; o.src = u.file; if (r.note) o.note = r.note; if (r.sheet) o.grp = r.sheet; if (u.from) o.from = u.from; if (since) { o.nw = since; o.nwk = r.st; } };
      const targets = r.t === "offer" ? (r.oid || []).map(id => byId.get(String(id))).filter(Boolean) : [];
      if (targets.length) { for (const o of targets) { o.p = r.p; if (r.lp != null && r.lp > r.p) o.lp = r.lp; if (!o.code && r.code) { o.code = r.code; o.nc = 1; } if (!o.ar && r.ar) o.ar = r.ar; o.kw = [o.kw, r.en, r.ar, r.code].filter(Boolean).join(" "); if (u.to) o.exp = u.to; tag(o); } continue; }
      const i = r.code ? itemIx.get(r.code) : undefined, it = i != null ? items[i] : null;
      const o = { id: `sh:${u.id}:${r.k}`, name: r.en || r.ar || r.code, code: r.code || "", title: r.ar || r.en || r.code, ar: r.ar || "", d: "", kw: [r.sheet, r.en, ...(r.tests || []).flatMap(t => [t.ar, t.en])].filter(Boolean).join(" "),
        p: r.p, lp: r.lp != null && r.lp > r.p ? r.lp : it && it.p != null && it.p > r.p ? it.p : null, exp: u.to || "", items: it ? [i] : [], kind: it ? (["lab", "rad", "dental"].includes(it.tab) ? it.tab : it.cat === "DERMATOLOGY" ? "derm" : "other") : kindByCode(r.code || "") };
      if (r.tests?.length) o.tests = r.tests;
      tag(o); offers.push(o); byId.set(o.id, o);
    }
  }
  // سعر العرض للبند لحاله = أرخص عرض ساري فيه هذا البند فقط
  for (const it of items) it.op = null;
  for (const o of offers) {
    if (o.p == null || o.q || (o.exp && o.exp < iso) || !o.items.length || new Set(o.items).size !== 1) continue;
    const it = items[o.items[0]]; if (it.op == null || o.p < it.op) it.op = o.p;
  }
  return { ...data, items, offers };
}
