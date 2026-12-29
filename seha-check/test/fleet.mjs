// «فحص صحة» بأسطول استقبال: 5 أجهزة مربوطة والمتصل منها 3 — وش يصير لو الموظف رجع لصحتي في نص البحث، جهاز انقطع، طلبين ورا بعض…
// أجهزة وهمية على خط البوت الحقيقي (بدون نت ولا Firebase). كل الأسماء والأرقام وهمية.   التشغيل: node seha-check/test/fleet.mjs
// (الملف هنا مو في bot/test عشان رفعه ما يعيد تشغيل البوت — يختبر bot/sehacheck.js مثل ما هو بدون ما يعدّله)
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { initCheck, attachCheck, checkJob, checkUp, pairApprove, devicesText, checkTrial, trialText, _cfg, _reset, _trace } from "../../bot/sehacheck.js";
const WebSocket = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../bot") + "/")("ws");

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const info = (t, v = "") => console.log(`ℹ️ ${t}${v === "" ? "" : " " + (typeof v === "string" ? v : JSON.stringify(v))}`);
const wait = ms => new Promise(r => setTimeout(r, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-"));
const quiet = { info() {}, warn() {} };
const server = http.createServer((q, s) => { s.writeHead(200); s.end("ok"); });
attachCheck(server, { others: ["/seha-link"] });
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL_ = `ws://127.0.0.1:${server.address().port}/seha-check`;
// نفس نِسَب الأوقات الحقيقية (÷100 تقريباً): الاستعلام 50ث · القبول 20ث · البحث 190ث · التفاصيل 310ث · الملف 200ث · «الجهاز ميت» 70ث
const FAST = { probeMs: 500, stagger: 5, ackMs: 200, jobMs: 1900, detailMs: 3100, pdfMs: 2000, pingMs: 200, deadMs: 700, authMs: 400, freshMs: 60e3, goodMs: 60e3 };
const fresh = (t = FAST) => { _reset(); try { fs.rmSync(path.join(dir, "seha-check.json")); } catch { /* */ } initCheck({ log: quiet, dir }); _cfg(t); };
const hex = len => Array.from({ length: len }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
let n = 0;

const LEAVES = { bawadi: ["1000000011", "1000000012"], tala: ["2000000021"], watanak: ["1000000031"] };   // هوية ← فرعها
const ROW = id => ({ headers: ["الاسم", "رقم الهوية", "حالة الطلب"], rows: [["مراجع تجربة", id, "مكتملة"]], details: [] });
/** جهاز استقبال وهمي له حالة: على أي فرع · متروك كم · الفروع اللي في حسابه · وسلوك خاص للطلب الجاي (next) */
function pc(name, on, { idle = 400, has = ["bawadi", "tala", "watanak", "haramain", "sulaimaniyah"], jobDelay = 20 } = {}) {
  const d = { name, on, idle, has, dev: hex(16), key: hex(64), code: String(200000 + (++n)), state: "", probes: 0, jobs: [], sw: 0, next: [], mode: "ready", silent: false };
  d.open = () => new Promise(res => {
    const ws = d.ws = new WebSocket(URL_);
    ws.on("open", () => ws.send(JSON.stringify({ t: "hello", dev: d.dev, key: d.key, name, v: "1.1.1", ...(d.code ? { code: d.code } : {}) })));
    ws.on("message", buf => {
      const m = JSON.parse(String(buf));
      if (m.t === "ok") { d.state = "ok"; res(d); }
      if (m.t === "pair-wait") { d.state = "pair"; res(d); }
      if (d.silent) return;                                                       // الجهاز علّق (نوم / تجمّد): ما يرد على شي
      const out = o => ws.readyState === 1 && ws.send(JSON.stringify(o));
      if (m.t === "ping") out({ t: "pong" });
      if (m.t === "probe") {
        d.probes++;
        if (d.mode === "stuck") return;                                           // متصل بس صفحته معلّقة: ما يرد على الاستعلام
        const r = d.mode === "ready" ? { state: "ready", login: true, on: d.on, idle: d.idle, vis: 0, pc: "active", bg: 1, raf: 1 } : d.mode === "nologin" ? { state: "ready", login: false, on: "", idle: d.idle } : { state: d.mode, idle: d.mode === "busy" ? 20 : d.idle };
        setTimeout(() => out({ t: "probe-res", id: m.id, ...r }), 5);
      }
      if (m.t === "job") {
        d.jobs.push({ b: m.accKey, id: m.idNumber, noSwitch: m.noSwitch, pdf: !!m.pdf });
        const act = d.next.shift() || "do";
        if (act === "refuse") return void out({ t: "res", id: m.id, error: "busy" });       // الموظف رجع قبل ما نبدأ (بدون ack)
        out({ t: "ack", id: m.id });
        if (act === "drop") return void setTimeout(() => ws.terminate(), 30);            // المتصفح انقفل / النت طاح في نص البحث
        if (act === "hang") return;                                                      // قبل الطلب ثم علّق وما رد
        if (act === "freeze") { d.silent = true; return; }                               // الجهاز نام: ولا رد ولا pong
        setTimeout(() => {
          if (act === "back") return out({ t: "res", id: m.id, error: "busy", mode: "bg" });                       // الموظف دخل صحتي وحرّك الماوس في نص البحث (قبل التبديل)
          let sw = false;
          if (d.on !== m.accKey) {
            if (m.noSwitch) return out({ t: "res", id: m.id, error: "not-on", mode: "bg" });
            if (!d.has.includes(m.accKey)) return out({ t: "res", id: m.id, error: "account", mode: "bg" });
            d.on = m.accKey; d.sw++; sw = true;
          }
          if (act === "back-after-switch") return out({ t: "res", id: m.id, error: "busy", mode: "bg" });         // بدّل الفرع ثم الموظف رجع قبل البحث
          const hit = (LEAVES[m.accKey] || []).includes(m.idNumber);
          out({ t: "res", id: m.id, ...(hit ? ROW(m.idNumber) : { headers: [], rows: [], details: [] }), sw, mode: "bg", ...(m.pdf ? { pdf: hit ? { b64: "JVBERi0xLjQK", size: 900 } : null, pdfErr: "", pdfSt: hit ? "مكتملة" : "" } : {}) });
        }, jobDelay);
      }
    });
    ws.on("close", () => { d.state = "closed"; res(d); });
    ws.on("error", () => {});
  });
  d.pair = async () => { await d.open(); const a = pairApprove(d.code, name); if (!a.ok) throw new Error("pair " + name); d.code = ""; await wait(20); return d; };
  d.off = async () => { d.ws.terminate(); await wait(40); };
  return d;
}
/** استقبال: 5 أجهزة مربوطة — 3 شغّالة (أ على البوادي · ب على تالة · ج على البوادي) و2 مطفية */
async function fleet(t) {
  fresh(t);
  const A = await pc("الاستقبال 1", "bawadi", { idle: 900 }).pair(), B = await pc("الاستقبال 2", "tala", { idle: 700 }).pair(), C = await pc("الاستقبال 3", "bawadi", { idle: 500 }).pair();
  const D = await pc("الاستقبال 4", "bawadi").pair(), E = await pc("الاستقبال 5", "tala").pair();
  await D.off(); await E.off();
  return { A, B, C, D, E, all: [A, B, C, D, E] };
}
const tries = () => _trace().at(-1).tries.map(t => `${t.d}:${t.b}:${t.sw ? "بدّل" : "بدون"}:${t.r}`).join(" → ");
const jobsOf = F => F.all.map(d => d.jobs.length).join("");
const swOf = F => F.all.reduce((s, d) => s + d.sw, 0);
const ask = (id, accounts, extra = {}) => checkJob({ idNumber: id, accounts, ...extra });

/* ---- 1) 3 من 5: الطلب يروح للي على الفرع، والمطفية ما تأخّر شي ---- */
{
  const F = await fleet();
  ok("5 مربوطة والمتصل 3", checkUp() === 3 && /3 متصل من 5/.test(devicesText()) && (devicesText().match(/⚪/g) || []).length === 2, devicesText());
  const t = Date.now();
  let x = await ask("1000000011", ["bawadi"]);
  ok("طلب البوادي → الأطول تركاً من اللي على البوادي، بدون تبديل، والباقين ما انلمسوا", x.status === "done" && x.result.hits.length === 1 && x.via === "الاستقبال 1" && jobsOf(F) === "10000" && swOf(F) === 0, [x.via, jobsOf(F), tries()]);
  ok("والمطفية ما تأخّر الطلب (ما تنسأل أصلاً)", Date.now() - t < 400 && F.D.probes === 0 && F.E.probes === 0, Date.now() - t);
  x = await ask("2000000021", ["tala"]);
  ok("طلب تالة → الجهاز اللي على تالة، بدون تبديل", x.result?.hits.length === 1 && x.via === "الاستقبال 2" && swOf(F) === 0, [x.via, tries()]);
}

/* ---- 2) الموظف دخل صحتي في نص البحث ---- */
{
  let F = await fleet();
  F.A.next = ["back"];
  let t = Date.now();
  let x = await ask("1000000011", ["bawadi"]);
  ok("الجهاز الأول وقف (الموظف رجع) → البوت كمّل على جهاز ثاني على نفس الفرع بدون تبديل، والنتيجة صحيحة", x.status === "done" && x.result.hits[0]?.rows[0].cells.includes("1000000011") && x.via === "الاستقبال 3" && swOf(F) === 0, [x, tries()]);
  ok("وجهاز تالة ما انلمس (ما احتاج تبديل)", F.B.jobs.length === 0, jobsOf(F));
  info("المسار", tries() + ` · ${Date.now() - t}مث`);
  ok("والجهاز اللي وقف ما ينعاد عليه في نفس الطلب (محاولة وحدة)", F.A.jobs.length === 1);
  // الطلب اللي بعده: الجهاز الأول ينسأل من جديد (ما نعتمد على استعلام قديم)
  F.A.mode = "busy";
  const p0 = F.A.probes;
  x = await ask("1000000012", ["bawadi"]);
  ok("الطلب اللي بعده (نفس الفرع): يروح مباشرة للجهاز اللي خدم قبل شوي، والأول ما ينلمس", F.A.probes === p0 && F.A.jobs.length === 1 && x.via === "الاستقبال 3" && _trace().at(-1).tries[0].direct === 1, [F.A.probes, p0, x.via, tries()]);
  x = await ask("2000000021", ["bawadi", "tala"]);
  ok("وطلب على فرعين: الكل ينسأل من جديد، والأول «مستخدم» ما ينرسل له بحث", F.A.probes === p0 + 1 && F.A.jobs.length === 1 && x.result?.hits[0]?.account === "tala", [F.A.probes, p0, tries()]);

  // الاثنين اللي على الفرع انقطعوا بالموظف → واحد بس يبدّل
  F = await fleet(); F.A.next = ["back"]; F.C.next = ["back"];
  x = await ask("1000000011", ["bawadi"]);
  ok("الجهازين اللي على الفرع رجع موظفينهم → جهاز تالة يبدّل للبوادي ويلقاها (تبديل واحد)", x.status === "done" && x.result.hits.length === 1 && x.via === "الاستقبال 2" && swOf(F) === 1 && F.B.on === "bawadi", [x.via, swOf(F), tries()]);

  // الثلاثة انقطعوا
  F = await fleet(); F.A.next = ["back"]; F.C.next = ["back"]; F.B.next = ["back"];
  x = await ask("1000000011", ["bawadi"]);
  ok("الثلاثة رجع موظفينهم → ما يقول «ما رُفعت»، يقول «كل الأجهزة تستخدم صحتي… جرّب بعد شوي»", x.offline === true && !x.result && /كل الأجهزة تستخدم صحتي الحين/.test(x.whyText) && jobsOf(F) === "11100", [x.whyText, jobsOf(F)]);
  info("الرد", x.whyText.replace(/\n/g, " | "));

  // بدّل الفرع ثم الموظف رجع قبل البحث
  F = await fleet(); F.A.mode = F.C.mode = "busy"; F.B.next = ["back-after-switch"];
  x = await ask("1000000011", ["bawadi"]);
  ok("جهاز بدّل الفرع ثم رجع موظفه قبل البحث → «كل الأجهزة تستخدم صحتي» (والجهاز بقي على الفرع الجديد)", x.offline === true && /كل الأجهزة تستخدم صحتي الحين/.test(x.whyText) && F.B.on === "bawadi" && F.B.sw === 1, x.whyText);
  F.A.mode = F.C.mode = "ready"; F.A.idle = F.C.idle = 30;   // (نخلّيهم أقل تركاً — عشان نشوف هل يروح للي صار على البوادي)
  x = await ask("1000000011", ["bawadi"]);
  ok("والطلب اللي بعده يلقى 3 أجهزة على البوادي ويخدم بدون تبديل جديد", x.status === "done" && x.result.hits.length === 1 && swOf(F) === 1, [x.via, swOf(F), tries()]);

  // رفض قبل ما يبدأ (بدون ack)
  F = await fleet(); F.A.next = ["refuse"];
  x = await ask("1000000011", ["bawadi"]);
  ok("الموظف رجع بين الاستعلام والطلب (الجهاز رفض قبل ما يبدأ) → الثالث يخدم", x.status === "done" && x.via === "الاستقبال 3", [x.via, tries()]);
}

/* ---- 3) جهاز انقطع / علّق في نص الطلب ---- */
{
  let F = await fleet(); F.A.next = ["drop"];
  let t = Date.now();
  let x = await ask("1000000011", ["bawadi"]);
  let ms = Date.now() - t;
  ok(`المتصفح انقفل في نص البحث → البوت يروح للثالث فوراً (${ms}مث، بدون ما ينتظر وقت البحث كله)`, x.status === "done" && x.via === "الاستقبال 3" && ms < 500, [x.via, ms, tries()]);
  ok("والمنقطع صار غير متصل في القائمة", checkUp() === 2 && /الاستقبال 1 — غير متصل/.test(devicesText()), devicesText());

  F = await fleet(); F.A.next = ["hang"];
  t = Date.now();
  x = await ask("1000000011", ["bawadi"]);
  ms = Date.now() - t;
  ok("جهاز قبل الطلب ثم علّق وما رد (والاتصال حي) → البوت يكمل على الثالث بعد ما ينتهي وقت البحث", x.status === "done" && x.via === "الاستقبال 3", [x.via, tries()]);
  info(`⏱ انتظر الجهاز المعلّق ${ms}مث من ${FAST.jobMs} (بالحقيقي: 190 ثانية للحالة · 310 للتفاصيل · 200 للملف)`);

  F = await fleet(); F.A.next = ["freeze"];
  t = Date.now();
  x = await ask("1000000011", ["bawadi"]);
  ms = Date.now() - t;
  ok("الجهاز نام في نص الطلب (ولا رد ولا نبض) → ينكشف من النبض ويكمل على الثالث", x.status === "done" && x.via === "الاستقبال 3", [x.via, tries()]);
  info(`⏱ انكشف بعد ${ms}مث (حد «الجهاز ميت» ${FAST.deadMs} + نبضة — بالحقيقي لين 70–90 ثانية)`);

  F = await fleet(); F.A.next = ["hang"];
  t = Date.now();
  x = await ask("1000000011", ["bawadi"], { detail: true });
  info(`⏱ نفس الشي بطلب تفاصيل: ${Date.now() - t}مث من ${FAST.detailMs}`);
}

/* ---- 4) طلبين ورا بعض + تنقّل بين الفروع ---- */
{
  let F = await fleet();
  const [x1, x2] = await Promise.all([ask("1000000011", ["bawadi"]), ask("2000000021", ["tala"])]);
  ok("طلبين في نفس اللحظة: كل واحد أخذ نتيجته هو (ما تلخبطت)", x1.result?.hits[0]?.rows[0].cells.includes("1000000011") && x2.result?.hits[0]?.rows[0].cells.includes("2000000021") && x1.via === "الاستقبال 1" && x2.via === "الاستقبال 2", [x1.via, x2.via]);
  ok("وبدون ولا تبديل (كل طلب راح للي على فرعه)", swOf(F) === 0);
  // طلبين لنفس الفرع وجهاز واحد عليه
  F = await fleet(); F.C.on = "tala";
  const [y1, y2] = await Promise.all([ask("1000000011", ["bawadi"]), ask("1000000012", ["bawadi"])]);
  ok("طلبين لنفس الفرع وجهاز واحد عليه: ينخدمون ورا بعض من نفس الجهاز بدون تبديل", y1.result?.hits.length === 1 && y2.result?.hits.length === 1 && F.A.jobs.length === 2 && swOf(F) === 0, [jobsOf(F), swOf(F)]);

  // 12 طلب على 3 فروع (وطنك ما أحد عليه)
  F = await fleet();
  const seq = ["bawadi", "tala", "watanak", "bawadi", "tala", "watanak", "watanak", "bawadi", "tala", "bawadi", "watanak", "tala"];
  const ids = { bawadi: "1000000011", tala: "2000000021", watanak: "1000000031" };
  let good = 0; const path_ = [];
  for (const b of seq) { const x = await ask(ids[b], [b]); if (x.result?.hits.length === 1) good++; path_.push(`${b[0]}${(x.via || "?").slice(-1)}`); }
  ok("12 طلب على 3 فروع بثلاث أجهزة: كلها صح، وتبديل واحد بس طول السلسلة", good === 12 && swOf(F) === 1, [good, swOf(F), path_.join(" ")]);
  info("المسار (فرع+جهاز)", path_.join(" ") + ` · الأجهزة الحين: ${F.all.slice(0, 3).map(d => d.on).join("/")}`);
}

/* ---- 5) الملف بعد ما لقى الإجازة ---- */
{
  let F = await fleet();
  let x = await ask("1000000011", ["bawadi"], { detail: true });
  F.A.next = ["back"];                                                            // الموظف رجع بين النتيجة والملف
  let p = await ask("1000000011", ["bawadi"], { pdf: true });
  ok("الموظف رجع بين النتيجة وطلب الملف → الملف يجي من جهاز ثاني على نفس الفرع بدون تبديل", p.status === "done" && !!p.result.hits[0]?.pdf?.b64 && p.via === "الاستقبال 3" && swOf(F) === 0, [p.via, tries()]);
  F = await fleet(); F.C.on = "tala";
  x = await ask("1000000011", ["bawadi"], { detail: true });
  F.A.next = ["back"];
  p = await ask("1000000011", ["bawadi"], { pdf: true });
  ok("ولو ما فيه غيره على الفرع → جهاز واحد يبدّل ويجيب الملف", p.status === "done" && !!p.result.hits[0]?.pdf?.b64 && swOf(F) === 1, [p.via, swOf(F), tries()]);
}

/* ---- 6) حالات الاستقبال: الكل مستخدم · واحد موقوف · واحد مو مسجّل · جهاز رجع اشتغل ---- */
{
  let F = await fleet(); F.A.mode = F.B.mode = F.C.mode = "busy";
  let t = Date.now();
  let x = await ask("1000000011", ["bawadi"]);
  ok("الثلاثة مستخدمين → رد سريع «كل الأجهزة تستخدم صحتي» وولا جهاز انلمس", x.offline === true && /كل الأجهزة تستخدم صحتي/.test(x.whyText) && jobsOf(F) === "00000" && Date.now() - t < 300, [x.whyText, Date.now() - t]);
  F = await fleet(); F.A.mode = "paused"; F.C.mode = "nologin";
  x = await ask("1000000011", ["bawadi"]);
  ok("واحد موقوف وواحد مو مسجّل دخول → الثالث يبدّل ويخدم", x.status === "done" && x.via === "الاستقبال 2" && swOf(F) === 1, [x.via, tries()]);
  F = await fleet(); F.A.mode = "paused"; F.C.mode = "nologin"; F.B.mode = "busy";
  x = await ask("1000000011", ["bawadi"]);
  ok("موقوف + مو مسجّل + مستخدم → يكتب سبب كل جهاز", x.offline === true && /الاستقبال 1: الأداة موقوفة فيه/.test(x.whyText) && /الاستقبال 3: مو مسجّل دخول صحتي/.test(x.whyText) && /الاستقبال 2: صحتي مستخدمة فيه الحين/.test(x.whyText), x.whyText);
  info("الرد", x.whyText.replace(/\n/g, " | "));
  // جهاز مطفي رجع اشتغل
  F = await fleet(); F.A.mode = F.B.mode = F.C.mode = "busy";
  await F.D.open(); await wait(40);
  x = await ask("1000000011", ["bawadi"]);
  ok("جهاز كان مطفي ورجع اشتغل → ينحسب من أول طلب بدون ربط جديد", checkUp() === 4 && x.status === "done" && x.via === "الاستقبال 4", [checkUp(), x.via]);
  // فرع ما أحد عنده صلاحيته من المتصلين
  F = await fleet(); for (const d of [F.A, F.B, F.C]) d.has = ["bawadi", "tala"];
  x = await ask("1000000031", ["watanak"]);
  ok("فرع ما فيه أحد من المتصلين عنده صلاحيته → «ما فيه أحد عنده صلاحية فرع وطنك» وما تغيّر فرع أي جهاز", x.offline === true && /ما فيه أحد عنده صلاحية فرع وطنك/.test(x.whyText) && swOf(F) === 0, [x.whyText, swOf(F)]);
  // طلب على كل الفروع (المراجع ما نعرف فرعه) والإجازة في وطنك
  F = await fleet();
  x = await ask("1000000031", ["bawadi", "tala", "watanak"]);
  ok("طلب يدوّر في 3 فروع والإجازة في الثالث: يلقاها بتبديل واحد", x.status === "done" && x.result.hits[0]?.account === "watanak" && swOf(F) === 1, [x.result, swOf(F), tries()]);
  info("المسار", tries());
}

/* ---- 7) «جرب صحة» بثلاث أجهزة ---- */
{
  const F = await fleet(); F.C.mode = "busy";
  const out = await checkTrial({});
  const txt = trialText(out, "devs");
  ok("«جرب صحة»: يعرض الثلاثة المتصلين بحالتهم", /الاستقبال 1: جاهز · على البوادي/.test(txt) && /الاستقبال 2: جاهز · على تالة/.test(txt) && /الاستقبال 3: مستخدم/.test(txt), txt);
  info("جرب صحة", txt.replace(/\n/g, " | "));
}

/* ---- 8) جهاز متصل بس صفحته معلّقة (ما يرد على الاستعلام) ---- */
{
  const F = await fleet(); F.C.mode = "stuck";
  let t = Date.now();
  let x = await ask("1000000011", ["bawadi"]);
  let ms = Date.now() - t;
  ok("جهاز معلّق ما يرد على الاستعلام → الطلب ينخدم من غيره", x.status === "done" && x.via === "الاستقبال 1", [x.via, tries()]);
  info(`⏱ بس الطلب انتظر الجهاز المعلّق ${ms}مث من ${FAST.probeMs} (بالحقيقي: لين 50 ثانية زيادة على كل طلب يحتاج استعلام)`);
  t = Date.now();
  x = await ask("1000000012", ["bawadi"]);
  info(`⏱ والطلب اللي بعده على نفس الفرع (خلال 3 دقايق): ${Date.now() - t}مث — يروح مباشرة بدون انتظار`);
  t = Date.now();
  x = await ask("2000000021", ["tala"]);
  info(`⏱ وطلب فرع ثاني بعده (خلال دقيقة ونص من الاستعلام): ${Date.now() - t}مث · ${tries()}`);
}

console.log(`\nالأسطول: ${pass}/${pass + fail} ${fail ? "❌" : "✅"}`);
server.close(); setTimeout(() => process.exit(fail ? 1 : 0), 100);
