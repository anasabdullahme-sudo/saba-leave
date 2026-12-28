// (3.8.0) وضع القارئ الجديد لرسايل القروب (understand.js):
//   shadow (الافتراضي) = مراقب: البوت يشتغل مثل ما هو، والقارئ الجديد يقرا نفس الرسالة وينسجّل وش كان بيسوي — ما يحفظ شي ولا يسأل أحد.
//   new = هو اللي يقرا ويحفظ (ولو الذكاء ما رد يكمل القديم).   old = موقّف.
// يتغيّر من خاص أنس: «شغل الفهم الجديد» / «الفهم الجديد مراقب» / «وقف الفهم الجديد» · الحالة والفروقات: «الفهم الجديد» · «اختبار الفهم».
// كل شي على قرص Railway — صفر قراءات وكتابات في Firebase.
import fs from "node:fs";
import path from "node:path";
import { ai, aiStrong, strongReady, aiReady, aiStats } from "./ai.js";
import { understand, SCHEMA, sigOf } from "./understand.js";
import { rulesList } from "./lessons.js";
import { board as fakeBoard, CASES, hit, MON } from "./ucases.js";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = path.join(STORE, "understand.json");
let S = { mode: "", days: {}, diffs: [], self: null, asks: "" }, T = null, C = { log: { info() {}, warn() {} }, dm: async () => {}, nowR: () => ({ iso: "", m: 0 }), norm: s => String(s || "") };
export function initUmode(ctx) { C = { ...C, ...ctx }; try { S = { ...S, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; } catch { /* أول مرة */ } return S; }
function save() {
  clearTimeout(T);
  T = setTimeout(() => {
    S.diffs = S.diffs.slice(-200); const k = Object.keys(S.days).sort(); for (const d of k.slice(0, Math.max(0, k.length - 30))) delete S.days[d];
    try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(S)); fs.renameSync(FILE + ".tmp", FILE); } catch (e) { C.log.warn({ err: String(e?.message || e) }, "الفهم الجديد: الحفظ"); }
  }, 400); T.unref?.();
}
export const uMode = () => { const m = String(S.mode || process.env.UNDERSTAND || "shadow").toLowerCase(); return m === "new" || m === "old" ? m : "shadow"; };
/** (أنس 28/12) كل أسئلة البوت له هو بس، لين يقول غير كذا بنفسه: «الأسئلة لكاتب الرسالة» */
export const askWriter = () => S.asks === "writer";
export const _umode = { get state() { return S; }, reset(x = {}) { S = { mode: "", days: {}, diffs: [], self: null, asks: "", ...x }; } };

const good = o => Array.isArray(o?.events);
/** طلب القراءة: العادي (رخيص وسريع) أو الأقوى */
const read = models => (system, user, strong) => strong
  ? aiStrong({ system, parts: [{ text: user }], schema: SCHEMA, maxTokens: 1500, timeout: 30000, label: "فهم القروب (قراءة ثانية)", check: good })
  : ai({ system, parts: [{ text: user }], schema: SCHEMA, temp: 0, maxTokens: 2000, timeout: 25000, label: "فهم القروب (جديد)", check: good, ...(models ? { models } : {}) });
/**
 * watch = وضع المراقبة: القراءة الثانية (الموديل الأقوى) لها حد يومي، وتوقف لو راح نص سقفه الشهري — المراقبة ما تاكل من نصيب المراجع الشغال.
 * وصل الحد → يرجّع null (تنحسب «ما قرا»، مو «فرق»).
 */
const WATCH_DAY = +(process.env.UNDERSTAND_WATCH_STRONG || 12);
export async function readNew({ watch = false, ...x }) {
  const rd = read(C.models), day = C.nowR().iso; let over = false;
  const r = await understand({ ...x, rules: rulesList().map(q => q.rule) }, (sys, usr, strong) => {
    if (watch && strong) { const a = aiStats(); if ((S.days[day]?.st || 0) >= WATCH_DAY || a.reviewUsd >= a.reviewCapUsd / 2) { over = true; return null; } }
    if (strong) bump("st");
    return rd(sys, usr, strong);
  });
  if (over) { bump("over"); return null; }
  return r;
}

/* ---------- المراقبة: وش سوى القديم ووش كان بيسوي الجديد ---------- */
const bump = (k, day = C.nowR().iso) => { const d = (S.days[day] ||= { n: 0, same: 0, diff: 0, none: 0 }); d[k] = (d[k] || 0) + 1; save(); };
/** old = { sigs, text } · r = نتيجة القارئ الجديد (أو null) */
export function noteShadow({ by, text, quoted = "", old, r }) {
  bump("n"); if (!r) { bump("none"); return "none"; }
  const nw = { sigs: r.evs.map(sigOf), asks: r.asks.length }, eq = !old.asked === !nw.asks && [...nw.sigs].sort().join("\n") === [...old.sigs].sort().join("\n");
  if (eq) { bump("same"); return "same"; }
  bump("diff");
  const txt = [r.lines.join(" ؛ "), ...r.asks.map(q => `يسأل أنس: ${q.why}`)].filter(Boolean).join(" ؛ ") || "ما يسوي شي";
  S.diffs.push({ at: Date.now(), day: C.nowR().iso, by: String(by).slice(0, 40), text: String(text).slice(0, 400), quoted: String(quoted).slice(0, 200), old: old.text.slice(0, 300) || "ما سوى شي", nw: txt.slice(0, 300), v: "" });
  save(); return "diff";
}
const J_SYS = `أنت حكم. قدامك رسايل من قروب استقبال عيادات، وكل رسالة لها فهمين (أ) و(ب) لنفس الرسالة: وش يتغيّر في جدول الأطباء. احكم أي فهم أصح حسب نص الرسالة بس (والمقتبسة لو فيه).
- الصح: نفس الطبيب المقصود، ونفس التغيير، ونفس اليوم والوقت، وما نقص شي مهم (مثل البديل) ولا زاد شي مو مكتوب.
- السؤال أفضل من الحفظ الغلط، والحفظ الصح أفضل من السؤال.
better: "أ" أو "ب" أو "نفس الشي" أو "الاثنين غلط". why: سبب بجملة قصيرة.`;
const J_SCHEMA = { type: "OBJECT", properties: { items: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, better: { type: "STRING", enum: ["أ", "ب", "نفس الشي", "الاثنين غلط"] }, why: { type: "STRING" } }, required: ["n", "better"] } } }, required: ["items"] };
/** حكم أعمى (الموديل الأقوى ما يدري أيهم الجديد) على الفروقات اللي ما انحكم عليها. يرجّع سطور ملخص اليوم day أو "" */
export async function judge(day) {
  if (uMode() !== "shadow") return "";
  const todo = S.diffs.filter(x => !x.v).slice(-40);
  if (todo.length && strongReady()) {
    const flip = todo.map((_, i) => (i * 7 + todo.length) % 2 === 1);               // ترتيب ثابت بس مخلوط
    const parts = [{ text: todo.map((x, i) => `[${i + 1}] «${x.text}»${x.quoted ? `\n   (رد على: «${x.quoted}»)` : ""}\n   أ: ${flip[i] ? x.nw : x.old}\n   ب: ${flip[i] ? x.old : x.nw}`).join("\n") }];
    const out = await aiStrong({ system: J_SYS, parts, schema: J_SCHEMA, maxTokens: 2500, timeout: 70000, label: "حكم الفهم الجديد", check: o => Array.isArray(o?.items) }).catch(() => null);
    for (const q of out?.items || []) { const x = todo[q.n - 1]; if (!x) continue; x.v = q.better === "أ" ? (flip[q.n - 1] ? "new" : "old") : q.better === "ب" ? (flip[q.n - 1] ? "old" : "new") : q.better === "نفس الشي" ? "same" : "both"; x.why = String(q.why || "").slice(0, 140); }
    save();
  }
  const d = S.days[day]; if (!d?.n) return "";
  const L = S.diffs.filter(x => x.day === day), c = k => L.filter(x => x.v === k).length;
  return [`🧠 الفهم الجديد (مراقب، ما يحفظ شي): أمس قرا ${d.n} رسالة، نفس الحالي في ${d.same}${L.length ? `، واختلف في ${L.length}: الجديد أصح ${c("new")} · الحالي أصح ${c("old")} · نفس المعنى ${c("same")}${c("both") ? ` · الاثنين غلط ${c("both")}` : ""}` : ""}.`,
    ...L.filter(x => x.v === "new" || x.v === "old" || x.v === "both").slice(-4).map(x => `• «${one(x.text, 90)}»\n   الحالي: ${one(x.old, 90)}\n   الجديد: ${one(x.nw, 90)}\n   الأصح: ${x.v === "new" ? "الجديد" : x.v === "old" ? "الحالي" : "ولا واحد"}`), "لو عجبك: «شغل الفهم الجديد»."].join("\n");
}
const one = (s, n) => String(s || "").replace(/\s*\n\s*/g, " ⏎ ").slice(0, n);

/* ---------- اختبار الفهم بالذكاء الحقيقي على جدول وهمي (بدون أي حفظ) ---------- */
let running = false;
/** (3.8.1) الأخطاء تطلع في public/health عشان تتصلح بدون ما أنس يصوّرها — رسايل الاختبار أسماؤها خيالية كلها */
const short = bad => bad.slice(0, 8).map(b => `«${one(b.text, 80)}» → ${one(b.got, 220)}`);
export async function runCases(all = true) {
  if (running || !aiReady()) return null; running = true;
  try {
    const L = all ? CASES : CASES.filter(c => c[2]?.star), bad = []; let ok = 0, asked = 0, wrong = 0, none = 0;
    const one1 = async ([text, want, o = {}]) => {
      const r = await understand({ text, quoted: o.quoted || "", by: o.by || "موظف الاستقبال", state: { board: fakeBoard(), today: null, iso: MON, m: o.m || 900 }, rules: [] }, read(C.models)).catch(() => null);
      if (!r) { none++; return; }
      const got = r.evs.map(sigOf), pass = want === "ASK" ? r.asks.length > 0 && !got.length : hit(got, want) && !r.asks.length;
      if (pass) ok++; else { if (r.asks.length && want !== "ASK" && got.every(g => want.some(w => w.endsWith("*") ? g.startsWith(w.slice(0, -1)) : w === g))) asked++; else wrong++; bad.push({ text, got: [...r.lines, ...r.asks.map(q => "سؤال: " + q.why + (q.opts.length ? ` [${q.opts.map(x => x.label.replace(/• /g, "")).join(" / ")}]` : ""))].join(" ؛ ") || "ولا شي" }); }
    };
    for (let i = 0; i < L.length; i += 4) await Promise.all(L.slice(i, i + 4).map(one1));
    const out = { n: L.length, ok, asked, wrong, none, bad };
    if (all) { S.full = { at: Date.now(), n: L.length, ok, asked, wrong, none, bad: short(bad) }; save(); }
    return out;
  } finally { running = false; }
}
/** مرة وحدة بعد كل نسخة جديدة: 12 رسالة صعبة بالذكاء الحقيقي — النتيجة في public/health */
export async function uSelfTest(version) {
  if (S.self?.v === version && S.self.n > (S.self.none || 0)) return S.self;
  const r = await runCases(false); if (!r) return null;
  S.self = { v: version, at: Date.now(), n: r.n, ok: r.ok, asked: r.asked, wrong: r.wrong, none: r.none, bad: short(r.bad) }; save();
  C.log[r.wrong ? "warn" : "info"]({ ...S.self, bad: r.bad.slice(0, 5) }, "الفهم الجديد: الاختبار الذاتي");
  return S.self;
}
export const uHealth = () => { const d = S.days[C.nowR().iso] || {}; return { mode: uMode(), asks: askWriter() ? "writer" : "owner", n: d.n || 0, same: d.same || 0, diff: d.diff || 0, none: d.none || 0, strong: d.st || 0, over: d.over || 0, judged: { nw: S.diffs.filter(x => x.v === "new").length, old: S.diffs.filter(x => x.v === "old").length, same: S.diffs.filter(x => x.v === "same").length, both: S.diffs.filter(x => x.v === "both").length }, self: S.self, full: S.full || null }; };

/* ---------- أوامر أنس ---------- */
const NAME = "(?:ال)?(?:فهم|قاري)\\s+(?:ال)?جديد";
/** يرجّع نص الرد، أو "" لو مو أمر */
export function uCmd(text) {
  const n = C.norm(text).trim();
  if (/^(ال)?اسيله\s+(لي|لي انا|لي بس|لانس|علي)$|^(ال)?اسيله لي انا وبس$/.test(n.replace(/أسئلة|اسئله/g, "اسيله"))) { S.asks = ""; save(); return "تمام، كل أسئلة البوت تجيك أنت بس."; }
  if (/^(ال)?اسيله\s+(ل|الي\s*)?كاتب(ها)?(\s+(ال)?رساله)?$/.test(n.replace(/أسئلة|اسئله/g, "اسيله"))) { S.asks = "writer"; save(); return "تمام، من الحين البوت يسأل كاتب رسالة القروب في خاصه، ولو ما رد خلال 30 دقيقة يوصلك السؤال.\nترجّعها لك بـ «الأسئلة لي»."; }
  if (/^(اختبر|اختبار|جرب)\s+(ال)?فهم(\s+(ال)?جديد)?$/.test(n)) {
    if (!aiReady()) return "الذكاء مو متاح الحين.";
    runCases(true).then(r => r && C.dm([`🧪 اختبار الفهم الجديد (جدول وهمي، بدون حفظ): ${r.ok} صح من ${r.n}`, r.asked ? `سأل زيادة: ${r.asked}` : "", r.wrong ? `غلط: ${r.wrong}` : "", r.none ? `الذكاء ما رد: ${r.none}` : "", ...r.bad.slice(0, 8).map(b => `• «${one(b.text, 90)}» → ${one(b.got, 240)}`)].filter(Boolean).join("\n"))).catch(() => {});
    return `بدأت أختبره على ${CASES.length} رسالة صعبة (جدول وهمي، بدون حفظ). النتيجة توصلك بعد دقيقة أو دقيقتين.`;
  }
  let m = new RegExp(`^(شغل|فعل|وقف|اوقف|طفي)\\s+${NAME}$`).exec(n);
  if (m) {
    if (/^(شغل|فعل)$/.test(m[1])) { S.mode = "new"; save(); return "✅ شغّلت الفهم الجديد: هو اللي يقرا رسايل القروب ويحفظ من الحين.\nترجع للقديم بـ «وقف الفهم الجديد»، أو تخليه يراقب بس بـ «الفهم الجديد مراقب»."; }
    S.mode = "old"; save(); return "⏸ وقفت الفهم الجديد — البوت يقرا بالطريقة القديمة.";
  }
  if (new RegExp(`^${NAME}\\s+(مراقب|يراقب|مراقبه)$`).test(n)) { S.mode = "shadow"; save(); return "👀 الفهم الجديد «مراقب بس»: يقرا كل رسالة ويسجّل وش كان بيسوي، وما يحفظ شي."; }
  if (!new RegExp(`^(?:(?:حاله|وضع)\\s+)?${NAME}$`).test(n)) return "";
  const h = uHealth(), days = Object.values(S.days), sum = k => days.reduce((a, d) => a + (d[k] || 0), 0);
  return [`🧠 الفهم الجديد: ${{ shadow: "مراقب (ما يحفظ شي)", new: "شغال (هو اللي يحفظ)", old: "موقّف" }[h.mode]}`, `الأسئلة: ${askWriter() ? "لكاتب الرسالة" : "لك أنت بس"}`,
    `من البداية: ${sum("n")} رسالة · نفس الحالي ${sum("same")} · اختلفوا ${sum("diff")}`, sum("diff") ? `حكم الموديل الأقوى: الجديد أصح ${h.judged.nw} · الحالي أصح ${h.judged.old} · نفس المعنى ${h.judged.same}${h.judged.both ? ` · الاثنين غلط ${h.judged.both}` : ""}` : "",
    ...S.diffs.slice(-3).map(x => `• «${one(x.text, 90)}»\n   الحالي: ${one(x.old, 90)}\n   الجديد: ${one(x.nw, 90)}`), h.self ? `آخر اختبار ذاتي (${h.self.v}): ${h.self.ok} من ${h.self.n}` : "", h.mode !== "new" ? "تشغيله: «شغل الفهم الجديد»" : "إيقافه: «وقف الفهم الجديد»"].filter(Boolean).join("\n");
}
