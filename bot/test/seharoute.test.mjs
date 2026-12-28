// (3.9.0) توجيه فحص صحة: الأجهزة أول وكمبيوتر البيت احتياط + أوامر ربط الأجهزة. كله بدائل وهمية (بدون نت). الأرقام وهمية.
// التشغيل: node test/seharoute.test.mjs
import { makeRoute, parseDevCmd } from "../seharoute.js";
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const ID = "1000000001", HIT = b => ({ account: b, headers: ["حالة الطلب"], rows: [{ cells: ["مكتملة"] }], details: [] });
const verAtLeast = (v, w) => { const a = String(v || "0").split(".").map(Number), b = w.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); } return true; };
function world({ devs = 0, paired = devs > 0, home = "up", ver = "1.20.0", chk, lnk } = {}) {
  const calls = { chk: [], lnk: [] };
  const R = makeRoute({
    link: { linkOn: () => home !== "off", linkUp: () => home === "up", linkVer: () => ver, verAtLeast, isOffline: x => !x || !!x.offline || (x.status === "error" && /^(no-seha|login|closed|no-ack)/.test(String(x.error || x.result?.error || ""))),
      linkJob: async j => { calls.lnk.push(j); return lnk ? lnk(j) : { status: "done", result: { tried: j.accounts, hits: [] } }; } },
    check: { checkUp: () => devs, checkOn: () => paired, checkJob: async j => { calls.chk.push(j); return chk(j); } },
  });
  return { R, calls };
}
const job = (accounts, extra = {}) => ({ idNumber: ID, accounts, ...extra });

/* ---- جاهزية ---- */
ok("ولا شي مفعّل → يشرح كيف يربط جهاز", /اربط 123456/.test(world({ home: "off" }).R.notReady()));
ok("أجهزة مربوطة بس ولا واحد متصل، والبيت مو متصل → يقول «أجهزة صحة»", /أجهزة صحة/.test(world({ paired: true, home: "down" }).R.notReady()));
ok("بدون أجهزة والبيت مو متصل → رسالة كمبيوتر البيت القديمة", /كمبيوتر البيت/.test(world({ home: "down" }).R.notReady()));
ok("جهاز متصل → جاهز حتى لو البيت طافي", world({ devs: 1, home: "off", chk: () => ({}) }).R.notReady() === "");
ok("البيت متصل بدون أجهزة → جاهز (مثل قبل)", world({ home: "up" }).R.notReady() === "");

/* ---- التوجيه ---- */
{
  const w = world({ devs: 2, chk: j => ({ status: "done", result: { tried: j.accounts, hits: [HIT("bawadi")] }, via: "الاستقبال 1" }) });
  const x = await w.R.run(job(["bawadi"]));
  ok("جهاز خدم الطلب → ما نلمس كمبيوتر البيت", x.via === "الاستقبال 1" && x.result.hits.length === 1 && w.calls.lnk.length === 0, [x, w.calls]);
}
{
  const w = world({ devs: 1, chk: j => ({ status: "done", result: { tried: j.accounts, hits: [] }, via: "الاستقبال 1" }) });
  const x = await w.R.run(job(["tala"]));
  ok("جهاز على الفرع قال فاضية → هذي الإجابة (ما نعيدها على البيت)", x.status === "done" && x.result.hits.length === 0 && w.calls.lnk.length === 0, [x, w.calls]);
}
{
  const w = world({ devs: 0, lnk: j => ({ status: "done", result: { tried: j.accounts, hits: [HIT("bawadi")] } }) });
  const x = await w.R.run(job(["bawadi"]));
  ok("بدون أجهزة متصلة → كمبيوتر البيت مثل قبل", x.result.hits.length === 1 && w.calls.chk.length === 0 && w.calls.lnk.length === 1, [x, w.calls]);
}
{
  const w = world({ devs: 2, chk: () => ({ offline: true, error: "chk-none", whyText: "كل الأجهزة تستخدم صحتي الحين" }), lnk: j => ({ status: "done", result: { tried: j.accounts, hits: [HIT("bawadi")] } }) });
  const x = await w.R.run(job(["bawadi"]));
  ok("كل الأجهزة مشغولة والبيت متصل → البيت يخدم", x.via === "كمبيوتر البيت" && x.result.hits.length === 1 && w.calls.lnk[0].accounts.join() === "bawadi", [x, w.calls]);
}
{
  const w = world({ devs: 2, home: "down", chk: () => ({ offline: true, error: "chk-none", whyText: "كل الأجهزة تستخدم صحتي الحين (ما ألمس صفحة ما كملت 6 دقايق متروكة) — جرّب بعد شوي." }) });
  const x = await w.R.run(job(["bawadi"]));
  ok("كل الأجهزة مشغولة والبيت طافي → السبب يطلع لأنس كما هو", x.offline && /6 دقايق/.test(w.R.offText(x)) && w.calls.lnk.length === 0, [x, w.R.offText(x)]);
}
{
  const part = { status: "error", error: "account", result: { tried: ["bawadi", "haramain", "tala"], hits: [], error: "account", unserved: ["haramain"] }, via: "الاستقبال 1", whyText: "ما قدرت أفحص الحرمين (ما فيه جهاز عنده صلاحيته)." };
  let w = world({ devs: 1, chk: () => part, lnk: j => ({ status: "done", result: { tried: j.accounts, hits: [HIT("haramain")] } }) });
  let x = await w.R.run(job(["bawadi", "haramain", "tala"]));
  ok("فرع ما انفحص بالأجهزة → البيت يفحص ذاك الفرع بس", w.calls.lnk[0].accounts.join() === "haramain" && x.result.hits[0].account === "haramain" && x.result.tried.join() === "bawadi,haramain,tala", [x, w.calls.lnk]);
  w = world({ devs: 1, home: "down", chk: () => part });
  x = await w.R.run(job(["bawadi", "haramain", "tala"]));
  ok("ونفسها والبيت طافي → «ما قدرت أفحص الحرمين» (مو «ما فيه إجازة»)", x.status === "error" && /الحرمين/.test(x.whyText) && x.result.hits.length === 0, x);
  w = world({ devs: 1, chk: () => part, lnk: () => ({ offline: true }) });
  x = await w.R.run(job(["bawadi", "haramain", "tala"]));
  ok("والبيت ما استلم → نرجع لنتيجة الأجهزة بسببها", x.status === "error" && /الحرمين/.test(x.whyText), x);
}
{
  let w = world({ devs: 1, ver: "1.14.0", chk: () => ({ offline: true, error: "chk-none", whyText: "كل الأجهزة تستخدم صحتي الحين" }) });
  let x = await w.R.run(job(["bawadi"], { pdf: true }));
  ok("ملف الإجازة وأداة البيت قديمة → ما نرسله للبيت", x.offline && w.calls.lnk.length === 0, [x, w.calls]);
  w = world({ devs: 0, home: "off" });
  x = await w.R.run(job(["bawadi"]));
  ok("ولا مصدر متصل → «مو مفعّل» بدون ما ننتظر", x.offline && /اربط/.test(w.R.offText(x)), x);
  ok("رسالة كمبيوتر البيت القديمة لو ما فيه سبب", /كمبيوتر البيت \(مو مسجّل دخول\)/.test(w.R.offText({ offline: true, error: "login" })));
}

/* ---- أوامر الأجهزة ---- */
const P = t => parseDevCmd(t);
ok("«اربط 123456»", P("اربط 123456")?.cmd === "pair" && P("اربط 123456").code === "123456" && P("اربط 123456").name === "");
ok("«اربط ١٢٣٤٥٦ الاستقبال 1» (أرقام عربية + اسم)", P("اربط ١٢٣٤٥٦ الاستقبال 1")?.code === "123456" && P("اربط ١٢٣٤٥٦ الاستقبال 1").name === "الاستقبال 1", P("اربط ١٢٣٤٥٦ الاستقبال 1"));
ok("«أربط جهاز 654321»", P("أربط جهاز 654321")?.code === "654321");
ok("رقم مو 6 خانات → مو أمر ربط", P("اربط 12345") === null && P("اربط 1234567") === null);
ok("«أجهزة صحة» / «اجهزه صحتي» / «أجهزة فحص صحة»", ["أجهزة صحة", "اجهزه صحتي", "أجهزة فحص صحة"].every(t => P(t)?.cmd === "list"));
ok("«افصل جهاز الاستقبال 2»", P("افصل جهاز الاستقبال 2")?.cmd === "unpair" && P("افصل جهاز الاستقبال 2").name === "الاستقبال 2");
ok("كلام عادي فيه الكلمات → مو أمر", [ "اربط الدكتور بالعيادة", "وين اجهزة الاشعة", "افصل دوام د. فلان عن العيادة", "1000000001", "منصه 1000000001", "اربط 123456 " + "ا".repeat(60) ].every(t => P(t) === null));
ok("«جرب صحة» / «جرّب صحتي» / «اختبر الأجهزة» / «جرب أجهزة صحة» → حالة الأجهزة (بدون هوية)", ["جرب صحة", "جرّب صحتي", "اختبر الأجهزة", "جرب اجهزه صحه", "جرب صحه"].every(t => P(t)?.cmd === "trial" && P(t).id === ""), ["جرب صحة", "جرّب صحتي", "اختبر الأجهزة", "جرب اجهزه صحه", "جرب صحه"].map(t => P(t)));
ok("«جرب صحة 1000000001» / بأرقام عربية → تجربة بالهوية", P("جرب صحة 1000000001")?.id === "1000000001" && P("جرب صحة ١٠٠٠٠٠٠٠٠١")?.id === "1000000001" && P("جرب صحة ١٠٠٠٠٠٠٠٠١").cmd === "trial");
ok("هوية مو 10 أرقام أو كلام زايد → مو أمر تجربة", ["جرب صحة 12345", "جرب صحة 10000000011", "جرب صحة الدكتور اليوم", "جرب قراءة claude", "جرب", "صحة 1000000001"].every(t => P(t) === null), ["جرب صحة 12345", "جرب قراءة claude"].map(t => P(t)));
console.log(`\n${pass}/${pass + fail} ${fail ? "❌" : "✅"}`);
process.exit(fail ? 1 : 0);
