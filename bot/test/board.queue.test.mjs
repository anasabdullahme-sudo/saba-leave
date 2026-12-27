// (27/12) لوحة الإجازات ما ترسل للأداة قائمة فاضية/قديمة قبل ما توصل أول قائمة من السيرفر أو وهي على شاشة الدخول.
// نسحب دالة postQueue من staff.html نفسها ونشغّلها بحالات اللوحة المختلفة.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const html = readFileSync(process.argv[2] || fileURLToPath(new URL("../../staff.html", import.meta.url)), "utf8");
const m = /function postQueue\(\) \{[\s\S]*?\n\}/.exec(html);
if (!m) { console.error("ما لقيت postQueue"); process.exit(1); }
let pass = 0, fail = 0;
function run(name, st, want) {
  const sent = [];
  const ctx = { S: { pending: [], ...st.S }, extVersion: "extVersion" in st ? st.extVersion : "1.19.0", wakeCheck() {}, isLeader: () => st.leader !== false,
    api: { livePaused: () => !!st.paused }, sehaPayload: x => ({ id: x.id }), openByOther: () => "", location: { origin: "o" }, window: { postMessage: msg => sent.push(msg) } };
  vm.runInNewContext(m[0] + "\npostQueue();", ctx);
  const got = sent.length ? sent[0].items.length : null;
  const ok = got === want; ok ? pass++ : fail++;
  console.log(`${ok ? "✓" : "✗"} ${name} — ${got === null ? "ما انرسل شي" : "انرسل " + got}${ok ? "" : `  (المتوقع: ${want === null ? "ما ينرسل" : want})`}`);
}
const me = { uid: "u", role: "staff" }, two = [{ id: "a" }, { id: "b" }];
run("اللوحة توها مفتوحة (قبل start)", { S: { me } }, null);
run("قبل ما يكمل الدخول (بدون مستخدم)", { S: {} }, null);
run("شاشة تسجيل الدخول بعد خروج (قائمة قديمة)", { S: { me: null, stale: false, pending: two } }, null);
run("حساب غير مفعّل", { S: { me: { denied: true }, stale: false, pending: two } }, null);
run("بدأ الاشتراك ولسا ما وصلت القائمة", { S: { me, stale: true } }, null);
run("القائمة من ذاكرة المتصفح بس", { S: { me, stale: true, pending: two } }, null);
run("انقطع الاتصال", { S: { me, stale: false, liveErr: 1, pending: two } }, null);
run("مو التبويب القائد", { S: { me, stale: false, pending: two }, leader: false }, null);
run("بدون أداة", { S: { me, stale: false, pending: two }, extVersion: "" }, null);
run("جاهزة وفيها طلبين", { S: { me, stale: false, pending: two } }, 2);
run("جاهزة والقائمة فاضية فعلاً", { S: { me, stale: false, pending: [] } }, 0);
run("نايمة (قائمتها قديمة) — ما تنرسل", { S: { me, stale: false, pending: two }, paused: true }, null);
console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
