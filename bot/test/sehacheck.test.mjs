// (3.9.0) خط أجهزة «فحص صحة»: الربط، اختيار الجهاز، وقاعدة «الجهاز المستخدم ما ينلمس». أجهزة وهمية على خط حقيقي (بدون نت ولا Firebase).
// التشغيل: node test/sehacheck.test.mjs
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import WebSocket from "ws";
import { initCheck, attachCheck, checkJob, checkUp, checkOn, pairApprove, unpair, devicesText, pendingCodes, ACC, _cfg, _reset } from "../sehacheck.js";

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
_reset(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fail} ${fail ? "❌" : "✅"}`);
process.exit(fail ? 1 : 0);
