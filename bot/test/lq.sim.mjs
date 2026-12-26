// اختبار «القائمة السريعة» في اللوحة (liveQueue من shared.js) بدون متصفح ولا Firebase.
// التشغيل:  cd bot && node test/lq.sim.mjs
// مهم: نقلّد قاعدة المتصفح اللي خبّت خطأ 18–25/12 — clearTimeout/clearInterval ترفض لو انّادت كدالة تابعة لكائن («Illegal invocation»).
// Node لحاله ما يرفضها، فأي اختبار بدون هالتقليد يعدّي والمتصفح يطيح.
import fs from "fs";
import os from "os";
import path from "path";
{ const _ct = globalThis.clearTimeout, _ci = globalThis.clearInterval;
  globalThis.clearTimeout = function (id) { if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation"); return _ct(id); };
  globalThis.clearInterval = function (id) { if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation"); return _ci(id); }; }
const SRC = fs.readFileSync(new URL("../../shared.js", import.meta.url), "utf8");
const A0 = SRC.indexOf("export const LQ_VERSION"), A1 = SRC.indexOf("/* ---------------------------- Firebase");
if (A0 < 0 || A1 < A0) { console.log("❌ ما لقيت liveQueue في shared.js"); process.exit(1); }
const TMPF = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "saba-lq-")), "lq.mjs");
fs.writeFileSync(TMPF, SRC.slice(A0, A1));
const { liveQueue } = await import(TMPF);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function clock() {
  let t = 1_800_000_000_000, id = 0; const q = new Map();
  const T = { now: () => t,
    timers: { set: (f, ms) => { q.set(++id, { at: t + ms, f }); return id; }, clear: i => { q.delete(i); }, every: (f, ms) => { const i = ++id; q.set(i, { at: t + ms, f, ev: ms }); return i; }, stop: i => { q.delete(i); } },
    adv(ms) { const end = t + ms; for (;;) { const due = [...q.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; const [i, x] = due; t = x.at; if (x.ev) x.at = t + x.ev; else q.delete(i); x.f(); } t = end; } };
  return T;
}
function world(T) {
  const subs = {}, diag = {}; let fsCb = null, fsOpen = 0, fsClosed = 0;
  const rt = { on: (p, cb) => { (subs[p] ||= []).push(cb); return () => { subs[p] = subs[p].filter(x => x !== cb); }; }, set: async (p, v) => { diag[p] = v; }, offset: () => 0 };
  return { rt, diag, push: (p, v) => (subs[p] || []).forEach(cb => cb(v)), fsWatch: cb => { fsCb = cb; fsOpen++; return () => { fsCb = null; fsClosed++; }; }, fs: (list, fromCache = false) => fsCb && fsCb(list, [], { fromCache }), st: () => ({ fsOpen, fsClosed, listening: !!fsCb }) };
}
const item = (n, o = {}) => ({ id: "r" + n, status: "pending", branch: "bawadi", type: "sick", patientName: "م" + n, idNumber: "1" + n, leaveStart: "2026-12-26", leaveEnd: "2026-12-27", createdAt: +n, ...o });
const asQ = list => Object.fromEntries(list.map(x => { const { id, ...r } = x; return [id, r]; }));
let n = 0, bad = 0; const ok = (c, name, extra = "") => { n++; if (!c) { bad++; console.log("❌", name, extra); } else console.log("✅", name); };
/* ٠) بالمؤقتات الافتراضية (نفس اللي في المتصفح): watch ما يطيح، والمقارنة تشتغل فعلاً */
{
  const subs = {}, diag = {}; let fsCb = null;
  const rt = { on: (p, cb) => { (subs[p] ||= []).push(cb); return () => {}; }, set: async (p, v) => { diag[p] = v; }, offset: () => 0 };
  const lq = liveQueue({ rt, fsWatch: cb => { fsCb = cb; return () => { fsCb = null; }; }, devId: "dreal0", version: "t" });
  let err = "", un = null;
  try { un = lq.watch(() => {}, () => {}); } catch (e) { err = String(e); }
  const list = [{ id: "a", status: "pending" }, { id: "b", status: "held" }];
  const push = (p, v) => (subs[p] || []).forEach(cb => cb(v));
  try { push("cfg", { queue: "fs" }); push("meta", { hb: Date.now() }); push("q", { a: { status: "pending" }, b: { status: "held" } }); fsCb(list, [], { fromCache: false }); } catch (e) { err += " | " + String(e); }
  await sleep(6600);
  const s = lq.state();
  ok(!err && typeof un === "function", "المتصفح: watch يشتغل ويرجّع دالة الإيقاف (بدون Illegal invocation)", err);
  ok(s.ok === 1 && s.bad === 0 && /r1\/1/.test(s.why), "المتصفح: المقارنة اشتغلت فعلاً (كانت r0/0 من 18/12)", s.why);
  try { lq.paused(); lq.resumed(); lq.close(); ok(true, "المتصفح: النوم والصحيان والإغلاق بدون خطأ"); } catch (e) { ok(false, "المتصفح: النوم والصحيان والإغلاق بدون خطأ", String(e)); }
}


/* ١) يوم عمل على Firestore: ٣٠ تغيير، البوت ينسخها بعد ثانية — لازم ≥٢٠ مقارنة نظيفة وصفر فرق */
{
  const T = clock(), W = world(T), draws = [];
  const lq = liveQueue({ rt: W.rt, fsWatch: W.fsWatch, devId: "dsim01", version: "3.5.3", now: T.now, timers: T.timers });
  lq.watch((list, added, meta) => draws.push(meta.live + ":" + list.length), () => {});
  let list = [item(1), item(2)];
  const hb = () => W.push("meta", { hb: T.now() });
  W.push("cfg", { queue: "fs" }); hb(); W.push("q", asQ(list)); W.fs(list);
  for (let k = 3; k < 33; k++) {
    list = k % 4 === 0 ? list.slice(1) : [...list, item(k, k % 5 === 0 ? { status: "held", holdReason: "date" } : {})];
    W.fs(list); T.adv(1000); W.push("q", asQ(list));           // البوت ينسخ بعد ثانية
    for (let s = 0; s < 4; s++) { T.adv(30000); hb(); }          // دقيقتين بين كل تغيير، والنبض كل ٣٠ث
  }
  const s = lq.state(), d = W.diag["diag/dsim01"];
  ok(s.mode === "fs" && s.ok >= 20 && s.bad === 0 && s.fail === 0, "يوم على Firestore: مقارنات نظيفة كافية للتحويل", JSON.stringify({ ok: s.ok, bad: s.bad, why: s.why }));
  ok(d && d.ok >= 20 && d.bad === 0 && d.mode === "fs" && d.v === "3.5.3", "والتقرير وصل البوت (ok≥20، بدون فرق، والنسخة 3.5.3)", JSON.stringify(d));
  ok(draws.every(x => x.startsWith("fs:")), "واللوحة ترسم من Firestore طول الوقت (ما تغيّر شي على الموظف)");
  lq.close();
}
/* ٢) فرق حقيقي: النسخة السريعة ناقصها طلب وما وصل → لازم تبلّغ «فرق» (والبوت ما يحوّل) */
{
  const T = clock(), W = world(T);
  const lq = liveQueue({ rt: W.rt, fsWatch: W.fsWatch, devId: "dsim02", version: "3.5.3", now: T.now, timers: T.timers });
  lq.watch(() => {}, () => {});
  const list = [item(1), item(2), item(3)];
  W.push("cfg", { queue: "fs" }); W.push("meta", { hb: T.now() }); W.push("q", asQ(list.slice(0, 2))); W.fs(list);
  for (let s = 0; s < 4; s++) { T.adv(15000); W.push("meta", { hb: T.now() }); }
  const s = lq.state();
  ok(s.bad === 1 && /ناقص 1/.test(W.diag["diag/dsim02"]?.last || ""), "فرق حقيقي ينكشف ويتبلّغ", JSON.stringify(W.diag["diag/dsim02"]));
  lq.close();
}
/* ٣) تأخير عادي (النسخة توصل بعد ٣ ثواني) ما ينحسب فرق */
{
  const T = clock(), W = world(T);
  const lq = liveQueue({ rt: W.rt, fsWatch: W.fsWatch, devId: "dsim03", version: "3.5.3", now: T.now, timers: T.timers });
  lq.watch(() => {}, () => {});
  let list = [item(1)];
  W.push("cfg", { queue: "fs" }); W.push("meta", { hb: T.now() }); W.push("q", asQ(list)); W.fs(list);
  list = [...list, item(2)]; W.fs(list); T.adv(3000); W.push("q", asQ(list));
  for (let s = 0; s < 3; s++) { T.adv(15000); W.push("meta", { hb: T.now() }); }
  const s = lq.state();
  ok(s.bad === 0 && s.ok >= 1, "تأخير ٣ ثواني عادي — ما ينحسب فرق", JSON.stringify({ ok: s.ok, bad: s.bad }));
  lq.close();
}
/* ٤) النوم والصحيان على Firestore: وهي نايمة ما تقارن، وبعد الصحيان ترجع تقارن */
{
  const T = clock(), W = world(T);
  const lq = liveQueue({ rt: W.rt, fsWatch: W.fsWatch, devId: "dsim04", version: "3.5.3", now: T.now, timers: T.timers });
  lq.watch(() => {}, () => {});
  const list = [item(1)];
  W.push("cfg", { queue: "fs" }); W.push("meta", { hb: T.now() }); W.push("q", asQ(list)); W.fs(list); T.adv(8000);
  const ok1 = lq.state().ok;
  let err = ""; try { lq.paused(); T.adv(20 * 60000); lq.resumed(); } catch (e) { err = String(e); }
  const okSleep = lq.state().ok;
  W.push("meta", { hb: T.now() }); W.fs(list); T.adv(8000);
  ok(!err && ok1 >= 1 && okSleep === ok1 && lq.state().ok > okSleep && lq.state().bad === 0, "نوم ٢٠ دقيقة بدون مقارنة، وبعد الصحيان تكمل", JSON.stringify({ err, ok1, okSleep, now: lq.state().ok }));
  lq.close();
}
/* ٥) البوت حوّل للنسخة السريعة واللوحة مفتوحة: تقفل مستمع Firestore، وكل تغيير يوصل من النسخة؛ نوم وصحيان؛ ثم البوت يوقف → ترجع Firestore لحالها */
{
  const T = clock(), W = world(T), draws = [];
  const lq = liveQueue({ rt: W.rt, fsWatch: W.fsWatch, devId: "dsim05", version: "3.5.3", now: T.now, timers: T.timers });
  lq.watch((list, added, meta) => draws.push(meta.live + ":" + list.length + (added?.length ? "+" + added.length : "")), () => {});
  let list = [item(1), item(2)];
  W.push("cfg", { queue: "fs" }); W.push("meta", { hb: T.now() }); W.push("q", asQ(list)); W.fs(list); T.adv(8000);
  W.push("cfg", { queue: "rtdb" });                                                 // البوت حوّل
  ok(lq.mode() === "rtdb" && !W.st().listening && W.st().fsClosed === 1, "بعد التحويل: مستمع Firestore انقفل (صفر قراءات للقائمة)", JSON.stringify(W.st()));
  const before = draws.length;
  list = [...list, item(3)]; W.push("q", asQ(list)); W.push("meta", { hb: T.now() });
  ok(draws.length > before && /^rtdb:3/.test(draws[draws.length - 1]), "طلب جديد يوصل اللوحة من النسخة السريعة", draws.slice(-2).join(","));
  lq.local("r2", { openedBy: "كمبيوتر ١", openedAt: T.now() });                       // موظف فتح طلب: يبان فوراً قبل ما ترجع النسخة
  ok(/^rtdb:3/.test(draws[draws.length - 1]), "تعديل محلي (فتح طلب) يبان فوراً");
  let err = ""; try { lq.paused(); T.adv(15 * 60000); list = list.slice(1); W.push("q", asQ(list)); W.push("meta", { hb: T.now() }); lq.resumed(); W.push("meta", { hb: T.now() }); } catch (e) { err = String(e); }
  ok(!err && /^rtdb:2/.test(draws[draws.length - 1]) && !W.st().listening, "نوم ١٥ دقيقة وصحيان على النسخة السريعة: القائمة تتحدّث وبدون Firestore", err + " " + draws.slice(-2).join(","));
  for (let s = 0; s < 12; s++) T.adv(20000);                                        // البوت وقف: ٤ دقايق بدون نبض
  ok(lq.mode() === "fs" && W.st().listening && lq.state().fail >= 1, "البوت وقف → اللوحة رجعت Firestore لحالها وبلّغت", JSON.stringify({ mode: lq.mode(), st: W.st(), fail: lq.state().fail }));
  W.fs(list);
  ok(/^fs:2/.test(draws[draws.length - 1]), "وتكمل ترسم من Firestore");
  W.push("meta", { hb: T.now() }); W.push("q", asQ(list)); for (let s = 0; s < 3; s++) { T.adv(20000); W.push("meta", { hb: T.now() }); }
  ok(lq.mode() === "rtdb" && !W.st().listening, "البوت رجع → ترجع للنسخة السريعة لحالها", JSON.stringify({ mode: lq.mode(), st: W.st() }));
  lq.close();
}
console.log(`\n${n - bad}/${n} ${bad ? "❌" : "✅"}`);
process.exit(bad ? 1 : 0);
