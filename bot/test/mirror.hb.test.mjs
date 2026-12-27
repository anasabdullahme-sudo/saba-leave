// (3.7.4) نبض النسخة الحيّة يوقف لو القائمة مو سليمة — عشان الأداة واللوحات ما تعرض قائمة واقفة كأنها حيّة.
// التشغيل: cd bot && node test/mirror.hb.test.mjs
import { mock } from "node:test";
mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
const { startMirror } = await import("../mirror.js");
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗"} ${name}${cond ? "" : "  ← " + extra}`); };

// Realtime Database وهمية
const metaUpdates = []; const handlers = {}; let failQ = false;
const rdb = { setRules: async () => {}, ref: p => ({
  get: async () => ({ val: () => (p === "cfg" ? { queue: "fs", since: 1 } : null) }),
  update: async v => { if (p === "meta") metaUpdates.push(v); if (p === "q" && failQ) throw new Error("rtdb down"); },
  set: async () => { if (p === "q" && failQ) throw new Error("rtdb down"); },
  on: (ev, cb) => { handlers[p] = cb; }, remove: async () => {} }) };
// Firestore وهمية
let qCb = null, qErr = null, qSubs = 0;
const snap = (docs, changes = []) => ({ size: docs.length, forEach: f => docs.forEach(f), docChanges: () => changes });
const docOf = id => ({ id, data: () => ({ status: "pending", patientName: "x" }) });
const db = { doc: () => ({ set: async () => {} }), collection: name => name === "requests"
  ? { where: () => ({ onSnapshot: (cb, err) => { qCb = cb; qErr = err; qSubs++; return () => {}; } }) }
  : { onSnapshot: cb => { cb({ forEach: () => {} }); return () => {}; } } };
const log = { info() {}, warn() {}, error() {} };
const M = startMirror({ db, log, project: "p", version: "t", envUrl: "https://p-default-rtdb.europe-west1.firebasedatabase.app", deps: { getDb: () => rdb, mint: async () => "tok" } });
await flush();
const last = () => metaUpdates[metaUpdates.length - 1] || {};
const beat = async () => { metaUpdates.length = 0; mock.timers.tick(30000); await flush(); };

await beat();
ok("قبل ما تنسخ القائمة: ما فيه نبض", metaUpdates.length > 0 && !("hb" in last()) && last().ok === false, JSON.stringify(last()));
qCb(snap([docOf("a"), docOf("b")])); await flush();
ok("بعد نسخ القائمة: النبض يشتغل", "hb" in last() && last().ok === true && last().n === 2, JSON.stringify(last()));
await beat();
ok("النبض مستمر والقائمة سليمة", "hb" in last() && last().ok === true);
qErr(new Error("RESOURCE_EXHAUSTED: Quota exceeded")); await flush();
await beat();
ok("مستمع Firestore طاح (خلصت القراءات): النبض يوقف", !("hb" in last()) && last().ok === false, JSON.stringify(last()));
ok("والإعدادات تكمل توصل للأداة", !!last().cfg && last().cfg.tool === "off");
ok("health تقول النسخة واقفة", M.state().ok === false && /مستمع القائمة/.test(M.state().err));
const before = qSubs; mock.timers.tick(31000); await flush();
ok("يعيد الاستماع بعد دقيقة", qSubs === before + 1, `subs ${before} → ${qSubs}`);
qCb(snap([docOf("a")])); await flush();
ok("رجعت القائمة: النبض يرجع", "hb" in last() && last().ok === true && last().n === 1, JSON.stringify(last()));
failQ = true; qCb(snap([docOf("a"), docOf("c")], [{ type: "added", doc: docOf("c") }])); await flush();
await beat();
ok("الكتابة في النسخة فشلت: النبض يوقف", !("hb" in last()) && last().ok === false, JSON.stringify(last()));
failQ = false;
await M.bye();
console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
