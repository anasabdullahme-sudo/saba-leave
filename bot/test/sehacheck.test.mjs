// (3.9.0) خط أجهزة «فحص صحة»: الربط، اختيار الجهاز، وقاعدة «الجهاز المستخدم ما ينلمس». أجهزة وهمية على خط حقيقي (بدون نت ولا Firebase).
// التشغيل: node test/sehacheck.test.mjs
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { initCheck, attachCheck, checkJob, checkUp, checkOn, pairApprove, unpair, devicesText, pendingCodes, checkTrial, trialText, checkHealth, ACC, _cfg, _reset, _trace } from "../sehacheck.js";

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chk-"));
const quiet = { info() {}, warn() {} };
const server = http.createServer((q, s) => { s.writeHead(200); s.end("ok"); });
attachCheck(server, { others: ["/seha-link"] });
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL_ = `ws://127.0.0.1:${server.address().port}/seha-check`;
const FAST = { probeMs: 700, stagger: 5, ackMs: 300, jobMs: 900, detailMs: 900, pdfMs: 900, pingMs: 5000, authMs: 400, freshMs: 60e3, goodMs: 60e3 };
const fresh = () => { _reset(); try { fs.rmSync(path.join(dir, "seha-check.json")); } catch { /* */ } initCheck({ log: quiet, dir }); _cfg(FAST); };

let n = 0;
const hex = len => Array.from({ length: len }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
/** جهاز وهمي. beh: { probe: رد الاستعلام, job: (m) => رد البحث } */
function device(name, beh = {}, { dev = hex(16), key = hex(64), code = String(100000 + (++n)), url = URL_ } = {}) {
  const d = { name, dev, key, code, got: [], probes: 0, jobs: [], closed: 0, state: "", beh };
  d.open = () => new Promise(res => {
    const ws = d.ws = new WebSocket(url);
    ws.on("open", () => ws.send(JSON.stringify({ t: "hello", dev: d.dev, key: d.key, name, v: "1.0.0", ...(d.code ? { code: d.code } : {}) })));
    ws.on("message", buf => {
      const m = JSON.parse(String(buf)); d.got.push(m);
      if (m.t === "ok") { d.state = "ok"; res(d); }
      if (m.t === "pair-wait") { d.state = "pair"; res(d); }
      if (m.t === "ping") ws.send(JSON.stringify({ t: "pong" }));
      if (m.t === "probe") { d.probes++; const r = typeof d.beh.probe === "function" ? d.beh.probe(m) : d.beh.probe; if (r) setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: "probe-res", id: m.id, ...r })), r.delay || 5); }
      if (m.t === "job") { d.jobs.push(m); const r = d.beh.job?.(m); if (r === "drop") return ws.terminate(); if (r) { ws.send(JSON.stringify({ t: "ack", id: m.id })); setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: "res", id: m.id, ...r })), 10); } }
    });
    ws.on("close", c => { d.closed = c; d.state = "closed"; res(d); });
    ws.on("error", () => {});
  });
  return d;
}
const paired = async (name, beh) => { const d = device(name, beh); await d.open(); const a = pairApprove(d.code, name); if (!a.ok) throw new Error("pair " + name); await wait(20); return d; };
const READY = (on, idle = 400) => ({ state: "ready", login: true, on, idle });
const ROW = id => ({ headers: ["الاسم", "رقم الهوية", "حالة الطلب"], rows: [["مراجع تجربة", id, "مكتملة"]], details: [] });
const ID = "1000000001";

/* ---- 1) الربط ---- */
fresh();
{
  const noCode = device("بدون رقم", {}, { code: "" }); await noCode.open();
  ok("جهاز مو معروف وبدون رقم ربط → ينرفض", noCode.closed === 4002, noCode.closed);
  const bad = device("معرّف غلط", {}, { dev: "xyz" }); await bad.open();
  ok("معرّف مو بالشكل الصحيح → ينرفض", bad.closed === 4001, bad.closed);
  const a = device("الاستقبال 1"); await a.open();
  ok("جهاز جديد برقم ربط → ينتظر موافقة أنس", a.state === "pair" && pendingCodes().includes(a.code) && checkUp() === 0);
  ok("قبل الموافقة ما فيه أجهزة مربوطة", !checkOn());
  ok("رقم غلط → ما ينربط شي", pairApprove("999999").ok === false && checkUp() === 0);
  const ap = pairApprove(a.code, "الاستقبال 1"); await wait(30);
  ok("«اربط» بالرقم الصحيح → الجهاز انربط واتصل", ap.ok && ap.name === "الاستقبال 1" && a.state === "ok" && checkUp() === 1 && checkOn());
  const saved = fs.readFileSync(path.join(dir, "seha-check.json"), "utf8");
  ok("المحفوظ بصمة المفتاح بس (المفتاح نفسه ما ينحفظ)", !saved.includes(a.key) && saved.includes(a.dev) && /"kh":"[a-f0-9]{64}"/.test(saved), saved.slice(0, 120));
  ok("نفس الرقم ما ينفع مرتين", pairApprove(a.code).ok === false);
  a.ws.close(); await wait(40);
  ok("انقطع الجهاز → ما عاد محسوب متصل", checkUp() === 0);
  a.code = ""; a.state = ""; await a.open();
  ok("يرجع يتصل بمفتاحه بدون رقم ربط", a.state === "ok" && checkUp() === 1);
  const thief = device("منتحل", {}, { dev: a.dev, code: "" }); await thief.open();
  ok("نفس المعرّف بمفتاح ثاني → ينرفض", thief.closed === 4001 && checkUp() === 1, thief.closed);
  const b = device("جهاز ب", {}, { code: "555555" }), c = device("جهاز ج", {}, { code: "555555" });
  await b.open(); await c.open(); await wait(40);
  ok("نفس رقم الربط من جهازين → ينرفضون الاثنين", c.closed === 4003 && b.ws.readyState !== 1 && !pendingCodes().includes("555555"), [b.closed, c.closed]);
  const b2 = await paired("الاستقبال 1", {});
  ok("اسم مكرر ياخذ رقم", /الاستقبال 1 2/.test(devicesText()), devicesText());
  ok("قائمة الأجهزة تبيّن المتصل", /🟢 الاستقبال 1 — متصل/.test(devicesText()) && /2 متصل من 2/.test(devicesText()), devicesText());
  const up = unpair("الاستقبال 1 2"); await wait(40);
  ok("«افصل جهاز» → ينقفل خطه وينشال من السجل", up.ok && b2.closed === 4001 && checkUp() === 1 && !/الاستقبال 1 2/.test(devicesText()), [up, b2.closed]);
  b2.code = ""; await b2.open();
  ok("المفصول ما يرجع يتصل بمفتاحه القديم", b2.closed === 4002, b2.closed);
  ok("فصل اسم مو موجود", unpair("ما فيه").ok === false);
}
/* ---- 2) الخط ما يخرّب المسارات الثانية ---- */
{
  const tryPath = p => new Promise(res => { const ws = new WebSocket(URL_.replace("/seha-check", p)); ws.on("open", () => res("open")); ws.on("error", () => res("err")); ws.on("close", () => res("closed")); setTimeout(() => { try { ws.terminate(); } catch { /* */ } res("hang"); }, 400); });
  ok("مسار غريب → ينقفل", (await tryPath("/xyz")) !== "hang");
  ok("مسار خط كمبيوتر البيت → ما نلمسه (يبقى لصاحبه)", (await tryPath("/seha-link")) === "hang");
  const silent = new WebSocket(URL_); let code = 0; silent.on("close", c => code = c || 1006); silent.on("error", () => {});
  await wait(700);
  ok("اتصال ساكت بدون تعريف → ينقطع", code !== 0, code);
}
/* ---- 3) بدون أجهزة ---- */
fresh();
{
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("ما فيه جهاز متصل → offline ونص واضح", x.offline === true && /ما فيه جهاز/.test(x.whyText), x);
}
/* ---- 4) جهاز على نفس الفرع والثاني مستخدم ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi"), job: () => ROW(ID) });
  const b = await paired("الاستقبال 2", { probe: { state: "busy", idle: 20 }, job: () => ROW(ID) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"], detail: true, psl: "PSL123", name: "اسم المراجع", ref: "S-1" });
  ok("النتيجة من الجهاز اللي على نفس الفرع", x.status === "done" && x.result.hits[0]?.account === "bawadi" && x.result.hits[0].rows[0].cells[1] === ID && x.via === "الاستقبال 1", x);
  ok("بدون تبديل (noSwitch) ومعه رمز الخدمة", a.jobs.length === 1 && a.jobs[0].noSwitch === true && a.jobs[0].psl === "PSL123" && a.jobs[0].detail === true && a.jobs[0].acc.key === ACC.bawadi.key, a.jobs[0]);
  ok("الجهاز المستخدم ما وصله أي بحث", b.jobs.length === 0 && b.probes === 1);
  const probe = a.got.find(m => m.t === "probe");
  ok("الاستعلام ما فيه هوية ولا اسم", !JSON.stringify(probe).includes(ID) && !JSON.stringify(a.got).includes("اسم المراجع") && !JSON.stringify(a.got).includes("S-1"), probe);
  // الملف بعدها: نفس الجهاز مباشرة بدون استعلام جديد
  a.beh.job = m => ({ ...ROW(ID), pdf: { b64: "JVBERi0x", size: 6 }, pdfSt: "مكتملة" });
  const p = await checkJob({ idNumber: ID, accounts: ["bawadi"], pdf: true, companionId: "" });
  ok("ملف الإجازة من نفس الجهاز بدون تحديث الأجهزة من جديد", p.result.hits[0]?.pdf?.b64 === "JVBERi0x" && a.probes === 1 && b.probes === 1 && a.jobs[1].pdf === true && a.jobs[1].noSwitch === true, [a.probes, b.probes, p]);
}
/* ---- 5) الكل مستخدم / محد مسجل ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: { state: "busy", idle: 5 } }), b = await paired("الاستقبال 2", { probe: { state: "busy", idle: 100 } });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("الكل مستخدم → ما ينلمس أحد والنص واضح", x.offline && /كل الأجهزة تستخدم صحتي/.test(x.whyText) && a.jobs.length + b.jobs.length === 0, x.whyText);
  a.beh.probe = { state: "ready", login: false, on: "" }; b.beh.probe = { state: "notab" };
  const y = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("محد مسجل دخول → النص واضح", y.offline && /ما فيه أحد مسجّل دخول صحتي الحين/.test(y.whyText) && a.jobs.length + b.jobs.length === 0, y.whyText);
  a.beh.probe = null;                                                      // ما يرد على الاستعلام
  a.ws.send(JSON.stringify({ t: "use" })); b.ws.send(JSON.stringify({ t: "use" })); await wait(30);   // (حالة «مو مسجل» محفوظة دقيقة ونص — نلغيها)
  const z = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("جهاز ما رد + جهاز بدون صحتي → قائمة بالأسباب", z.offline && /الاستقبال 1: ما رد/.test(z.whyText) && /الاستقبال 2: صحتي مو مفتوحة/.test(z.whyText), z.whyText);
}
/* ---- 6) ما فيه جهاز على الفرع: واحد يبدّل (الأطول تركاً أول) ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 1000), job: () => ({ error: "account" }) });
  const b = await paired("الاستقبال 2", { probe: READY("tala", 500), job: () => ROW(ID) });
  const x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("الأطول تركاً جرّب أول وما عنده الفرع → راح للثاني", a.jobs.length === 1 && a.jobs[0].noSwitch === false && b.jobs.length === 1 && b.jobs[0].noSwitch === false && x.result.hits[0]?.account === "watanak" && x.via === "الاستقبال 2", [a.jobs.length, b.jobs.length, x]);
  b.beh.job = () => ({ error: "account" });
  const y = await checkJob({ idNumber: ID, accounts: ["haramain"] });
  ok("محد عنده صلاحية الفرع → نص واضح", y.offline && /ما فيه أحد عنده صلاحية فرع الحرمين/.test(y.whyText), y.whyText);
}
/* ---- 7) إجازة مفتوحة على جهاز الفرع → جهاز ثاني يبدّل ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: () => ({ error: "form-open" }) });
  const b = await paired("البيت", { probe: READY("tala", 400), job: () => ROW(ID) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("إجازة مفتوحة → ما انلمست، وجهاز ثاني بدّل وجاب النتيجة", x.result.hits.length === 1 && x.via === "البيت" && a.jobs.length === 1 && b.jobs[0].noSwitch === false, x);
  b.beh.job = () => ({ error: "busy" });
  const y = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("الموظف رجع وقت البحث → ما فيه نتيجة غلط", y.offline === true && /الموظف رجع لصحتي|إجازة مفتوحة/.test(y.whyText), y);
}
/* ---- 8) بدون طلب في اللوحة: كل الحسابات بالترتيب، وجهاز واحد يبدّل ---- */
fresh();
{
  const seen = [];
  const a = await paired("البيت", { probe: READY("bawadi", 5000), job: m => { seen.push([m.accKey, m.noSwitch]); return m.accKey === "tala" ? ROW(ID) : { headers: [], rows: [], details: [] }; } });
  const b = await paired("الاستقبال 1", { probe: READY("bawadi", 400), job: () => ({ headers: [], rows: [], details: [] }) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi", "haramain", "watanak", "tala", "sulaimaniyah"] });
  ok("يدوّر بالترتيب ويوقف عند أول حساب فيه الإجازة", x.result.tried.join() === "bawadi,haramain,watanak,tala" && x.result.hits[0].account === "tala", x.result.tried);
  ok("أول حساب بدون تبديل، والباقي جهاز واحد يبدّل", JSON.stringify(seen) === JSON.stringify([["bawadi", true], ["haramain", false], ["watanak", false], ["tala", false]]) && b.jobs.length === 0, seen);
  a.beh.job = () => ({ headers: ["x"], rows: [], details: [] });
  const y = await checkJob({ idNumber: "1000000002", accounts: ["tala"] });
  ok("نتيجة فاضية من جهاز على الفرع = «ما فيه إجازة» (بدون خطأ)", y.status === "done" && y.result.hits.length === 0 && !y.result.error && !y.offline, y);
}
/* ---- 9) الاستعلام المحفوظ دقيقة ونص، و«use» يلغيه ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi"), job: () => ({ headers: [], rows: [], details: [] }) });
  await checkJob({ idNumber: ID, accounts: ["bawadi"] }); await checkJob({ idNumber: "1000000003", accounts: ["bawadi"] });
  ok("طلبين ورا بعض → تحديث واحد للصفحة", a.probes === 1 && a.jobs.length === 2, [a.probes, a.jobs.length]);
  a.ws.send(JSON.stringify({ t: "use" })); await wait(30);
  await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("الموظف استخدم صحتي بينهم → استعلام جديد", a.probes === 2, a.probes);
}
/* ---- 10) انقطاع وسط البحث، وطلبين بنفس اللحظة ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: () => "drop" });
  const b = await paired("الاستقبال 2", { probe: READY("bawadi", 300), job: () => ROW(ID) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("جهاز انقطع وسط البحث → الثاني كمّل", x.result?.hits?.length === 1 && x.via === "الاستقبال 2", x);
  let busy = 0, max = 0;
  b.beh.job = () => { busy++; max = Math.max(max, busy); setTimeout(() => busy--, 8); return ROW(ID); };
  await Promise.all([checkJob({ idNumber: ID, accounts: ["bawadi"] }), checkJob({ idNumber: ID, accounts: ["bawadi"] }), checkJob({ idNumber: ID, accounts: ["bawadi"] })]);
  ok("الطلبات تمشي وحدة وحدة (ما تتزاحم على نفس الصفحة)", max === 1, max);
  b.beh.job = () => null;                                                   // ما يرد أبد
  const y = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("جهاز ما رد على البحث → بدون نتيجة غلط", y.offline === true, y);
}
/* ---- 11) تنظيف حجم الرد ---- */
fresh();
{
  const big = { headers: Array(40).fill("ع"), rows: Array(14).fill(0).map(() => Array(26).fill("ق".repeat(300))), details: Array(5).fill({ text: "ن".repeat(4000), how: "page" }), pdf: { b64: "A".repeat(3.7e6), size: 2.8e6 } };
  await paired("الاستقبال 1", { probe: READY("bawadi"), job: () => big });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"], pdf: true });
  const h = x.result.hits[0];
  ok("الرد الكبير ينقص (صفوف/خانات/تفاصيل) والملف الأكبر من الحد ينرفض", h.rows.length === 10 && h.rows[0].cells.length === 20 && h.rows[0].cells[0].length === 200 && h.details.length === 3 && h.details[0].text.length === 3500 && h.pdf === null, [h.rows.length, h.details.length, h.pdf]);
}
{
  const a = await paired("الاستقبال 2", { probe: READY("tala"), job: () => ({ headers: [], rows: [], details: [], pdf: { b64: "A".repeat(6e6), size: 5e6 } }) });
  const x = await checkJob({ idNumber: ID, accounts: ["tala"], pdf: true });
  ok("رد أكبر من حد الخط → ينقطع ذاك الجهاز، والبوت يكمل على غيره", a.ws.readyState !== 1 && x.via === "الاستقبال 1" && checkUp() === 1, [x.via, a.ws.readyState, checkUp()]);
}
/* ---- 12) «ما رُفعت» ما تنقال وفيه فرع ما انفحص · الحساب تغيّر تحتنا ---- */
fresh();
{
  // جهاز واحد عنده البوادي وتالة بس. الهوية مو في اللوحة → البوت يجرب كل الفروع
  const a = await paired("الاستقبال 1", { probe: READY("bawadi"), job: m => (m.accKey === "bawadi" || m.accKey === "tala" ? { headers: [], rows: [], details: [] } : { error: "account" }) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi", "haramain", "tala"] });
  ok("فرعين طلعوا فاضيين وفرع ما انفحص → «ما قدرت أتأكد» (مو «ما فيه إجازة»)", x.status === "error" && !x.offline && x.result.hits.length === 0 && x.result.unserved?.join() === "haramain" && /الحرمين/.test(x.whyText) && /صلاحيت/.test(x.whyText), x);
  a.beh.job = m => (m.accKey === "tala" ? ROW(ID) : m.accKey === "bawadi" ? { headers: [], rows: [], details: [] } : { error: "account" });
  const y = await checkJob({ idNumber: ID, accounts: ["bawadi", "haramain", "tala"] });
  ok("لو انلقت في فرع ثاني → النتيجة تطلع عادي حتى لو فرع ما انفحص", y.status === "done" && y.result.hits[0]?.account === "tala" && !y.whyText, y);
}
fresh();
{
  // الاستعلام قال «على البوادي» لكن الحساب تغيّر قبل البحث (أداة ثانية/موظف) → ما نتصارع معه، نروح لغيره
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: () => ({ error: "not-on" }) });
  const b = await paired("الاستقبال 2", { probe: READY("tala", 500), job: () => ROW(ID) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("الحساب تغيّر تحتنا → نفس الجهاز ما ينطلب منه يبدّل، وجهاز ثاني يخدم", x.status === "done" && x.via === "الاستقبال 2" && a.jobs.length === 1 && a.jobs[0].noSwitch === true && b.jobs.length === 1 && b.jobs[0].noSwitch === false, [x.via, a.jobs.length, b.jobs]);
  a.beh.probe = READY("bawadi", 900); a.beh.job = () => ({ error: "account-changed" }); b.beh.job = () => ({ error: "busy" });
  a.ws.send(JSON.stringify({ t: "use" })); b.ws.send(JSON.stringify({ t: "use" })); await wait(20);
  const y = await checkJob({ idNumber: ID, accounts: ["haramain"] });
  ok("الحساب تغيّر وقت البحث → ما تنقال «ما فيه إجازة»", y.offline === true && !/ما فيه إجازة/.test(y.whyText || ""), y);
}
/* ---- 13) (من تجربة المتصفحين) نتيجة مو واضحة · قائمة ما انفتحت · محاولة وحدة لكل جهاز ---- */
const EMPTY = { headers: [], rows: [], details: [] };
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: () => ({ error: "unsure" }) });
  const b = await paired("الاستقبال 2", { probe: READY("bawadi", 500), job: () => ({ error: "unsure" }) });
  const x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("صحة ما عطت نتيجة واضحة على الجهازين → «ما قدرت» بسببها (مو «ما فيه إجازة»)", x.offline === true && /نتيجة واضحة/.test(x.whyText) && !/صلاحية/.test(x.whyText), x.whyText);
  ok("وكل جهاز انجرّب مرة وحدة بس (بدون إعادة تلقائية)", a.jobs.length === 1 && b.jobs.length === 1, [a.jobs.length, b.jobs.length]);
  a.beh.job = () => ROW(ID);
  const y = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("الطلب اللي بعده: الأجهزة تتحدّث من جديد (ما نعتمد على حالة قديمة بعد فشل)", y.status === "done" && a.probes === 2 && b.probes === 2, [y.status, a.probes, b.probes]);
}
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: () => ({ error: "nolist" }) });
  const b = await paired("الاستقبال 2", { probe: READY("bawadi", 500), job: () => ({ error: "noswitch" }) });
  const x = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("القائمة ما انفتحت / الحساب ما تبدّل → السبب الصحيح، وما ينحسب «ما عنده صلاحية»", x.offline === true && /قائمة الحسابات ما انفتحت/.test(x.whyText) && /الحساب ما تبدّل/.test(x.whyText) && !/صلاحية/.test(x.whyText) && !/بدون صلاحية/.test(devicesText()), [x.whyText, devicesText()]);
}
/* ---- 14) جهاز ناقص فرع: يتأكد مرتين ثم ما يضيّع وقت عليه ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 300), job: m => (m.accKey === "watanak" ? ROW(ID) : EMPTY) });
  const b = await paired("الاستقبال 2", { probe: READY("bawadi", 900), job: m => (m.accKey === "watanak" ? { error: "account" } : EMPTY) });
  const use = async () => { a.ws.send(JSON.stringify({ t: "use" })); b.ws.send(JSON.stringify({ t: "use" })); await wait(20); };
  let x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("ب (الأطول تركاً) ما عنده وطنك → أ يبدّل ويخدم", x.status === "done" && x.via === "الاستقبال 1" && b.jobs.length === 1 && !/بدون صلاحية/.test(devicesText()), [x.via, b.jobs.length]);
  await use(); a.beh.probe = READY("bawadi", 300);
  x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("مرة ثانية: ينجرّب ب مرة أخيرة (تأكيد)", x.status === "done" && b.jobs.length === 2 && /الاستقبال 2[^\n]*بدون صلاحية: وطنك/.test(devicesText()), [b.jobs.length, devicesText()]);
  await use();
  x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("بعدها: يروح لأ مباشرة بدون ما يجرّب ب", x.status === "done" && x.via === "الاستقبال 1" && b.jobs.length === 2, [x.via, b.jobs.length]);
  await use(); a.beh.probe = { state: "busy", idle: 100 };
  x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("اللي عنده الصلاحية مستخدم + الثاني ناقص الفرع → يفصّل لكل جهاز (ما يقول «ما فيه أحد عنده صلاحية»)", x.offline === true && !/ما فيه أحد عنده صلاحية/.test(x.whyText) && /الاستقبال 1: صحتي مستخدمة/.test(x.whyText) && /الاستقبال 2: ما عنده صلاحية الفرع/.test(x.whyText) && b.jobs.length === 2, x.whyText);
  a.beh.probe = READY("bawadi", 300); a.beh.job = m => (m.accKey === "watanak" ? { error: "account" } : EMPTY);
  await use(); await checkJob({ idNumber: ID, accounts: ["watanak"] }); await use();
  x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("الاثنين جاهزين وكلهم ناقصين الفرع → «ما فيه أحد عنده صلاحية فرع وطنك»", x.offline === true && /ما فيه أحد عنده صلاحية فرع وطنك/.test(x.whyText), x.whyText);
  b.beh.job = () => ROW(ID); _cfg({ ...FAST, lackMs: 1 }); await wait(5); await use();
  x = await checkJob({ idNumber: ID, accounts: ["watanak"] });
  ok("بعد المدة (6 ساعات) ينجرّب من جديد — لو انعطى الصلاحية يشتغل", x.status === "done" && x.via === "الاستقبال 2" && !/بدون صلاحية/.test(devicesText()), [x.via, x.whyText, devicesText()]);
  _cfg(FAST);
}
/* ---- 15) تبديل الحساب على جهاز → باقي الأجهزة تتحدّث قبل أي بحث عليها (نفس مستخدم صحة بجهازين) ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: m => ({ ...(m.accKey === "tala" ? ROW(ID) : EMPTY), sw: !m.noSwitch }) });
  const b = await paired("الاستقبال 2", { probe: READY("bawadi", 500), job: () => EMPTY });
  let x = await checkJob({ idNumber: ID, accounts: ["haramain", "tala", "bawadi"] });       // الحرمين: أ يبدّل (فاضية) · تالة: أ يبدّل ويلقاها
  ok("طلب على كذا فرع: نفس الجهاز يكمل التبديل", x.status === "done" && x.via === "الاستقبال 1" && a.jobs.length === 2 && b.jobs.length === 0, [a.jobs.length, b.jobs.length]);
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("بعد تبديل أ: ب (اللي كان «على البوادي») ينسأل من جديد قبل ما ينبحث عليه", b.probes === 2 && x.status === "done" && x.via === "الاستقبال 2", [b.probes, x.via]);
  // داخل نفس الطلب: أ بدّل → ب ينطلب منه يحدّث صفحته أول (refresh) وما ننخدع بإنه «على البوادي»
  a.ws.send(JSON.stringify({ t: "use" })); b.ws.send(JSON.stringify({ t: "use" })); await wait(20);
  a.beh.probe = READY("tala", 900); b.beh.probe = READY("bawadi", 500); a.beh.job = m => ({ ...EMPTY, sw: !m.noSwitch }); b.jobs.length = 0;
  x = await checkJob({ idNumber: ID, accounts: ["watanak", "bawadi"] });                     // وطنك: أ يبدّل · البوادي: ب «كان» عليها
  const jb = b.jobs.at(-1);
  ok("داخل نفس الطلب بعد تبديل أ: البحث على ب يجي ومعه «حدّث صفحتك أول» ومسموح له يبدّل", x.status === "done" && jb?.accKey === "bawadi" && jb.refresh === true && jb.noSwitch === false, [x.status, jb]);
  a.ws.send(JSON.stringify({ t: "use" })); b.ws.send(JSON.stringify({ t: "use" })); await wait(20);
  a.beh.probe = READY("bawadi", 900); b.beh.probe = READY("tala", 500); a.beh.job = () => EMPTY; b.beh.job = () => EMPTY; a.jobs.length = 0; b.jobs.length = 0;
  x = await checkJob({ idNumber: ID, accounts: ["bawadi", "tala"] });
  ok("بدون أي تبديل (كل واحد على فرعه): ولا «حدّث صفحتك» زايدة", x.status === "done" && a.jobs[0].refresh === false && a.jobs[0].noSwitch === true && b.jobs[0].refresh === false && b.jobs[0].noSwitch === true, [a.jobs, b.jobs]);
}
/* ---- 16) بعد بحث ناجح: الطلب المباشر لنفس الجهاز لو فشل ما ينعاد عليه ---- */
fresh();
{
  let n2 = 0;
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: () => (++n2 === 1 ? ROW(ID) : { error: "unsure" }) });
  let x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"], pdf: true });
  ok("الطلب المباشر فشل «نتيجة مو واضحة» → ما ينعاد على نفس الجهاز، والسبب يوصل", x.offline === true && /نتيجة واضحة/.test(x.whyText) && a.jobs.length === 2, [x.whyText, a.jobs.length]);
}
/* ---- 17) «مو مسجّل دخول» ما تنحفظ (يمكن سجّل) · والسبب من محاولة البحث ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: { state: "ready", login: false, on: "", idle: 900 } });
  let x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("مو مسجّل دخول → «ما فيه أحد مسجّل دخول صحتي الحين»", x.offline === true && /ما فيه أحد مسجّل دخول/.test(x.whyText), x.whyText);
  a.beh.probe = READY("bawadi", 900); a.beh.job = () => ROW(ID);
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("سجّل دخول → الطلب اللي بعده يشتغل على طول (بدون انتظار دقيقة ونص)", x.status === "done" && a.probes === 2, [x.status, a.probes]);
  a.ws.send(JSON.stringify({ t: "use" })); await wait(20);
  a.beh.job = () => ({ error: "login" });
  x = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("الجلسة طاحت وقت البحث → «ما فيه أحد مسجّل دخول صحتي الحين»", x.offline === true && /ما فيه أحد مسجّل دخول/.test(x.whyText), x.whyText);
}
/* ---- 18) «جرب صحة»: حالة الأجهزة + الهوية على كل فرع · وملخص المتابعة بدون أسماء ---- */
fresh();
{
  const a = await paired("الاستقبال 1", { probe: READY("bawadi", 900), job: m => (m.accKey === "bawadi" ? ROW(ID) : m.accKey === "tala" || m.accKey === "watanak" ? { ...EMPTY, sw: !m.noSwitch } : { error: "account" }) });
  const b = await paired("الاستقبال 2", { probe: { state: "busy", idle: 180 } });
  let msg = "";
  let t = await checkTrial({ onProbe: o => { msg = trialText(o, "devs"); } });
  ok("«جرب صحة» بدون هوية: حالة كل جهاز بس، وولا بحث", t.steps.length === 0 && a.jobs.length === 0 && /الاستقبال 1: جاهز · على البوادي · متروكة 15 د/.test(msg) && /الاستقبال 2: مستخدم \(ما ينلمس\) · آخر استخدام قبل 3 د/.test(msg), msg);
  ok("والجهاز المستخدم ما انطلب منه شي غير السؤال", b.jobs.length === 0 && b.probes === 1);
  t = await checkTrial({ idNumber: "12345" });
  ok("هوية مو 10 أرقام → حالة الأجهزة بس", t.steps.length === 0 && a.jobs.length === 0);
  t = await checkTrial({ idNumber: ID });
  const txt = trialText(t);
  ok("مع هوية: 7 طلبات (الفروع الخمسة ثم رجعة لتالة والبوادي) كلها على الجهاز المتروك", t.steps.length === 7 && t.steps.map(s2 => s2.b).join() === "bawadi,tala,watanak,haramain,sulaimaniyah,tala,bawadi" && a.jobs.length === 7 && b.jobs.length === 0, t.steps.map(s2 => s2.b + ":" + s2.res));
  ok("النص: لقى في البوادي · ما فيه في تالة ووطنك · الحرمين والسليمانية ما قدر", /1\) البوادي: ✅ لقى إجازة \(مكتملة\) — الاستقبال 1 · بدون تبديل/.test(txt) && /2\) تالة: ▫️ ما فيه إجازة — الاستقبال 1 · بدّل الفرع/.test(txt) && /4\) الحرمين: ⚠️/.test(txt) && /تبديل الفرع صار \d+ مرة/.test(txt), txt);
  const h = checkHealth(), dump = JSON.stringify(h);
  ok("ملخص المتابعة: أجهزة برموز (ج1/ج2) وأكواد وأوقات — بدون رقم الهوية ولا اسم المراجع ولا أسماء الأجهزة", h.up === 2 && h.paired === 2 && h.trial.steps.length === 7 && h.trace.length === 7 && /"d":"ج1"/.test(dump) && ![ID, "مراجع", "الاستقبال"].some(v => dump.includes(v)), dump.slice(0, 500));
  ok("وسجل الطلبات يحتفظ بآخر 12 بس", _trace().length <= 12);
  const undef = o => o === undefined || (o !== null && typeof o === "object" && Object.values(o).some(undef));
  ok("وما فيه ولا قيمة فاضية (undefined) — Firestore يرفض الكتابة كلها لو فيه", !undef(h) && !undef(checkHealth()), dump.slice(0, 300));
  _cfg({ ...FAST, trialMs: 1 });
  t = await checkTrial({ idNumber: ID });
  ok("التجربة لو طوّلت توقف وتقول", t.cut === true && t.steps.length <= 1 && /وقفت قبل ما تكمل/.test(trialText(t)), [t.cut, t.steps.length]);
  _cfg(FAST);
}
/* ---- 19) (من التجربة على صحة الحقيقية) نفس الجهاز لقى على فرع ثم بدّل لغيره → ما ننخدع بـ«آخر جهاز لقى» ---- */
fresh();
{
  let on = "bawadi";
  const a = await paired("الاستقبال 1", { probe: () => READY(on, 900), job: m => {
    if (m.noSwitch && m.accKey !== on) return { error: "not-on" };
    const sw = m.accKey !== on; on = m.accKey;
    return { ...(m.accKey === "bawadi" ? ROW(ID) : EMPTY), sw };
  } });
  let x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("لقاها في البوادي", x.status === "done" && x.result.hits.length === 1);
  x = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("بعدها تالة: نفس الجهاز بدّل (فاضية)", x.status === "done" && x.result.hits.length === 0 && on === "tala", [x.status, on]);
  const n0 = a.jobs.length;
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("بعدها البوادي من جديد: يبدّل ويلقاها — ما يرسل له «بدون تبديل» على فرع طلع منه", x.status === "done" && x.result.hits.length === 1 && a.jobs.length === n0 + 1 && a.jobs.at(-1).noSwitch === false, [x.status, x.whyText, a.jobs.slice(n0).map(j => j.accKey + ":" + j.noSwitch)]);
  // الموظف بدّل الحساب بنفسه وما وصلنا «use» (نادر): الطلب المباشر يرجع «مو على الفرع» → الجهاز ما يطلع من الطلب، يتحدّث ويبدّل
  on = "tala"; const n1 = a.jobs.length, p1 = a.probes;
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("الطلب المباشر طلع «مو على الفرع» → يتحدّث ويبدّل ويخدم (ما ينحسب عطل)", x.status === "done" && x.result.hits.length === 1 && a.jobs.length === n1 + 2 && a.probes === p1 + 1, [x.status, x.whyText, a.jobs.slice(n1).map(j => j.accKey + ":" + j.noSwitch), a.probes - p1]);
}
/* ---- 20) (3.9.1) الأداة 1.1.0: «busy» بسببها (الجهاز عليه شغل / مقفول) + وين اشتغل (خلفية / قدام الشاشة) ---- */
fresh();
{
  await paired("الاستقبال 1", { probe: () => ({ state: "busy", why: "pc", idle: 700 }) });
  const b = await paired("الاستقبال 2", { probe: () => ({ state: "busy", why: "locked", idle: 900 }) });
  let x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("كل الأجهزة عليها شغل أو مقفولة → رد واحد واضح (مو «تستخدم صحتي»)", x.offline && /عليها شغل الحين أو مقفولة/.test(x.whyText) && !/6 دقايق/.test(x.whyText), x.whyText);
  b.beh.probe = () => ({ state: "busy", idle: 20 });
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("واحد عليه شغل وواحد صحتي نفسها مستخدمة → سبب كل جهاز لحاله", x.offline && /الاستقبال 1: الجهاز عليه شغل الحين/.test(x.whyText) && /الاستقبال 2: صحتي مستخدمة فيه الحين/.test(x.whyText), x.whyText);
  const t = await checkTrial({});
  const txt = trialText(t, "devs");
  ok("«جرب صحة»: الجهاز اللي عليه شغل ينكتب بسببه (بدون «آخر استخدام»)", /الاستقبال 1: الجهاز عليه شغل \(ما أسحب الشاشة\)$/m.test(txt) && /الاستقبال 2: مستخدم \(ما ينلمس\) · آخر استخدام قبل 20 ث/.test(txt), txt);
}
fresh();
{
  // جهاز أ: الخلفية ما مشت معه وعليه شغل → busy/pc (ومعه سبب الخلفية). جهاز ب: اشتغل قدام الشاشة
  const a = await paired("الاستقبال 1", { probe: () => ({ ...READY("bawadi", 900), vis: 0, pc: "active", bg: 1, raf: 1, ngv: "17.3.1" }), job: () => ({ error: "busy", why: "pc", mode: "bg", bgErr: "nav" }) });
  const b = await paired("الاستقبال 2", { probe: () => ({ ...READY("tala", 500), vis: 0, pc: "idle", bg: 0, raf: 1, ngv: "17.3.1" }), job: m => ({ ...ROW(ID), sw: m.accKey !== "tala", mode: "fg", bgErr: "nolist" }) });
  let x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  const tr = _trace().at(-1);
  ok("أ ردّ «الجهاز عليه شغل» → ب بدّل وخدم", x.status === "done" && x.via === "الاستقبال 2" && a.jobs.length === 1 && b.jobs.length === 1 && b.jobs[0].noSwitch === false, [x.status, x.whyText]);
  ok("سجل المتابعة يكتب وين اشتغل كل جهاز وليش الخلفية ما مشت", tr.tries.length === 2 && tr.tries[0].r === "busy" && tr.tries[0].why === "pc" && tr.tries[0].bg === "nav" && tr.tries[0].m === "bg" && tr.tries[1].m === "fg" && tr.tries[1].bg === "nolist" && tr.tries[1].did === 1, tr.tries);
  ok("وحالة الشاشة عند كل جهاز (ظاهر/الجهاز متروك/الخلفية/المساعد/إصدار الصفحة)", tr.probes.length === 2 && tr.probes.every(p => p.vis === 0 && p.raf === 1 && p.ngv === "17.3.1") && tr.probes.some(p => p.pc === "active" && p.bg === 1) && tr.probes.some(p => p.pc === "idle" && p.bg === 0), tr.probes);
  // أ لحاله: الرد لأنس «الجهاز عليه شغل الحين»
  b.ws.terminate(); await wait(60);
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("جهاز واحد: الخلفية ما مشت معه وعليه شغل → يقول الاثنين (مو «كل الأجهزة عليها شغل» بس)", x.offline && /الاستقبال 1: ما مشت بالخلفية \(ما لقى صفحة الإجازات\) والجهاز عليه شغل/.test(x.whyText), x.whyText);
  a.beh.job = () => ({ error: "busy", why: "pc", mode: "fg" });
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  ok("الموظف رجع للجهاز وقت الفحص (بدون محاولة خلفية) → «كل الأجهزة عليها شغل الحين»", x.offline && /كل الأجهزة عليها شغل الحين/.test(x.whyText), x.whyText);
  a.beh.job = () => ({ error: "busy", why: "hidden", mode: "fg" });
  x = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("صحتي ما ظهرت على الشاشة → ينكتب السبب", x.offline && /الاستقبال 1: صحتي ما ظهرت على الشاشة/.test(x.whyText), x.whyText);
  // الطريق المباشر (آخر جهاز لقى على نفس الفرع قبل شوي) يحمل نفس التفاصيل
  a.beh.job = m => ({ ...ROW(ID), sw: false, mode: "bg" });
  x = await checkJob({ idNumber: ID, accounts: ["tala"] });
  a.beh.job = () => ({ error: "busy", why: "pc", mode: "bg", bgErr: "nolist" });
  x = await checkJob({ idNumber: ID, accounts: ["tala"] });
  ok("الطريق المباشر: «busy» يطلع بسببه (مو «الموظف رجع لصحتي»)", x.offline && _trace().at(-1).tries[0].direct === 1 && /الاستقبال 1: ما مشت بالخلفية \(قائمة الحسابات ما انفتحت\) والجهاز عليه شغل/.test(x.whyText), [x.whyText, _trace().at(-1).tries]);
  // التجربة: نص الخطوة فيه «قدام الشاشة / بالخلفية»
  a.beh.job = m => ({ ...(m.accKey === "bawadi" ? ROW(ID) : EMPTY), sw: false, mode: m.accKey === "bawadi" ? "bg" : "fg" });
  a.beh.probe = () => ({ ...READY("bawadi", 900), vis: 0, pc: "idle", bg: 1, raf: 1, ngv: "17.3.1" });
  const t = await checkTrial({ idNumber: ID });
  const txt = trialText(t);
  ok("نص «جرب صحة» يكتب لكل طلب: بالخلفية ولا قدام الشاشة", /1\) البوادي: ✅[^\n]*· بالخلفية ·/.test(txt) && /2\) تالة: ▫️[^\n]*· قدام الشاشة ·/.test(txt), txt);
  const h = checkHealth(), dump = JSON.stringify(h);
  const undef = o => o === undefined || (o !== null && typeof o === "object" && Object.values(o).some(undef));
  ok("وملخص المتابعة فيه m و pc و ngv — بدون أسماء ولا هوية ولا قيم فاضية", h.trial.steps[0].m === "bg" && h.trial.devs[0].pc === "idle" && h.trial.devs[0].ngv === "17.3.1" && !undef(h) && ![ID, "الاستقبال", "مراجع"].some(v => dump.includes(v)), dump.slice(0, 500));
  // جهاز يرسل أكواد غريبة/طويلة → تتنظّف قبل ما تدخل السجل العام
  a.beh.probe = () => ({ ...READY("bawadi", 1000000001), vis: 1, pc: "idle<script>", bg: 1, raf: 1, ngv: "1000000001" });
  a.beh.job = () => ({ ...ROW(ID), sw: false, mode: "bg مراجع", bgErr: "x".repeat(60) });
  await checkTrial({});
  x = await checkJob({ idNumber: ID, accounts: ["bawadi"] });
  const d2 = JSON.stringify(checkHealth());
  ok("أكواد الجهاز تتنظّف (حروف لاتينية قصيرة بس) قبل السجل العام", x.status === "done" && !/مراجع|script>|1000000001|x{11}/.test(d2), d2.slice(0, 600));
}
_reset(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fail} ${fail ? "❌" : "✅"}`);
process.exit(fail ? 1 : 0);
