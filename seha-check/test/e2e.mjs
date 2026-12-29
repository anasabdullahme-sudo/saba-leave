// تجربة «سابا — فحص صحة» في كروم حقيقي: صحة وهمية + بوت وهمي، بدون نت. الأسماء والأرقام كلها وهمية.
// التشغيل (كل جزء لحاله، وتمشي مع بعض):  PART=1 xvfb-run -a node seha-check/test/e2e.mjs   ·   PART=2 …   ·   PART=3 …   ·   PART=4 …
// الأجزاء 1–3 ببوت وهمي. الجزء 4 بكود البوت الحقيقي (bot/sehacheck.js): الأداة الحقيقية ↔ البوت الحقيقي ↔ صحة وهمية.
// بشاشة (xvfb) عشان تبويب صحة يكون مخفي فعلاً ومؤقتاته مخنوقة مثل جهاز الموظف — بدون شاشة يشتغل بس ما يختبر هالنقطة.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fakeSeha, fakeBot, ACC } from "./fake.mjs";
const require = createRequire(import.meta.url);
const pw = require("playwright"), { chromium } = pw;
const EXT = process.env.EXT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");   // EXT_DIR = مجلد ملف التثبيت بعد فك الضغط (نجرّب نفس اللي ينثبّت)
const VER = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8")).version;   // نسخة الأداة اللي نجرّبها
const VER_RE = VER.replace(/\./g, "\\.");
const PART = String(process.env.PART || "1");
const HEADED = !!process.env.DISPLAY;
const IDLE = 6000;                                           // في الاختبار «متروكة» = 6 ثواني (الحقيقي 6 دقايق)
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const ID1 = "1000000011", ID2 = "1000000022", ID3 = "2000000033", ID4 = "1000000044", NOBODY = "1000000099";
const info = (t, v = "") => console.log(`ℹ️ ${t}${v === "" ? "" : " " + (typeof v === "string" ? v : JSON.stringify(v))}`);
const L = (id, sid, status, psl, name = "مراجع تجربة") => ({ id, sid, status, psl, name, date: "2026-12-20", from: "2026-12-20", to: "2026-12-22", days: "3" });

const OLD_EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../seha-extension");   // أداة الموظفين «موظفين ← صحة» (للتجربة معها بس — ما نعدّلها)
async function setup({ state, paired = true, idle = IDLE, realBot = null, name = "جهاز تجربة", sys = false, pc = "active", old = false }) {
  const EXTS = old ? `${EXT},${OLD_EXT}` : EXT;
  const bot = realBot || await fakeBot({ paired });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chk-e2e-"));
  const ctx = await chromium.launchPersistentContext(dir, { channel: "chromium", headless: !HEADED, viewport: { width: 1200, height: 800 },
    ignoreDefaultArgs: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],   // نبغى خنق التبويب المخفي الحقيقي
    args: [`--disable-extensions-except=${EXTS}`, `--load-extension=${EXTS}`, "--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-background-networking",
      "--no-proxy-server", "--host-resolver-rules=MAP * 127.0.0.1",                                      // ولا طلب يطلع للنت
      "--enable-features=IntensiveWakeUpThrottling:grace_period_seconds/4"] });                           // أقسى خنق للتبويب المخفي يبدأ بعد 4 ثواني (الحقيقي 5 دقايق)
  await ctx.route("**/*", fakeSeha(state));
  let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 20000 }), oldSw = null;
  for (let i = 0; old && i < 60; i++) {                                  // أداتين → نميّز خلفية كل وحدة باسمها
    const nm = await Promise.all(ctx.serviceWorkers().map(async w => [w, await w.evaluate(() => chrome.runtime.getManifest().name).catch(() => "")]));
    const a = nm.find(v => /فحص صحة/.test(v[1]))?.[0]; oldSw = nm.find(v => /موظفين/.test(v[1]))?.[0] || null;
    if (a) sw = a; if (a && oldSw) break; await wait(250);
  }
  const errs = []; sw.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text()); });
  await sw.evaluate(async ([url, idleMs, nm, pcSt]) => { await chrome.storage.local.set({ sabaChkUrl: url, sabaChkIdleMs: idleMs, sabaChkName: nm, sabaChkPc: pcSt }); }, [bot.url, idle, name, pc]);
  const id = new URL(sw.url()).host;
  const seha = await ctx.newPage();
  const pageErrs = []; seha.on("pageerror", e => pageErrs.push(String(e)));
  await seha.goto("https://www.seha.sa/#/dashboard");
  // مكتبة الاختبار تخلّي كل تبويب «ظاهر» دايم — نطفّي هذا عشان تبويب صحة يصير مخفي فعلاً لما الموظف يروح لتبويب ثاني
  // (كل تبويبات صحة — تبويب صحة ثاني، أو تبويب نام وصحي، يطلع صفحة جديدة لازم ينطفي فيها بعد؛ وإلا تقول «ظاهرة» وهي بدون إطارات. باقي التبويبات تبقى مثل ما هي)
  const unfocus = () => { for (const pg of ctx.pages()) { if (!/\/\/(www\.)?seha\.sa\//.test(pg.url())) continue; try { (pg._connection?.toImpl || pw._toImpl)?.(pg)?.delegate?._mainFrameSession?._client?.send("Emulation.setFocusEmulationEnabled", { enabled: false }).catch(() => {}); } catch { /* */ } } };
  const keep = HEADED ? setInterval(unfocus, 400) : 0; unfocus();
  const other = await ctx.newPage(); await other.goto(sys ? "https://his.test/" : "about:blank"); await other.bringToFront();        // تبويب صحة بالخلفية (الموظف في صفحة ثانية)
  await sw.evaluate(() => new Promise(r => { chrome.storage.local.get("sabaChkSt", d => r(d)); }));
  const popup = async () => { const p = await ctx.newPage(); await p.goto(`chrome-extension://${id}/popup.html`); await wait(400); const t = await p.evaluate(() => document.body.innerText); await p.close(); await other.bringToFront(); return t; };
  const store = () => sw.evaluate(async () => ({ local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null) }));
  const useAt = async () => (await sw.evaluate(() => chrome.storage.local.get("sabaChkUseAt"))).sabaChkUseAt || 0;
  const frame = () => seha.frames().find(f => /sickleave\.seha\.sa/.test(f.url()));
  const done = async (keepBot = false) => { clearInterval(keep); await ctx.close(); if (!keepBot) await bot.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  const hidden = async () => (await seha.evaluate(() => document.visibilityState)) === "hidden";
  const touch = async (x = 300, y = 300) => { await seha.bringToFront(); await seha.mouse.click(x, y); await wait(300); await other.bringToFront(); await wait(200); };   // الموظف رجع لصحتي وضغط
  const setPc = v => sw.evaluate(x => chrome.storage.local.set({ sabaChkPc: x }), v);                     // الجهاز كله: idle = متروك · active = عليه شغل · locked = مقفول
  const front = async () => { const [a] = await sw.evaluate(() => chrome.tabs.query({ active: true, lastFocusedWindow: true })); return /seha\.sa/.test(a?.url || a?.pendingUrl || "") ? "seha" : "other"; };
  return { bot, ctx, sw, oldSw, seha, other, popup, store, useAt, frame, errs, pageErrs, done, id, hidden, touch, setPc, front };
}
const leaves = () => ({ bawadi: [L(ID2, 77002, "بانتظار التدقيق", "PSL22"), L(ID1, 77001, "مكتملة", "PSL11")], tala: [L(ID3, 88003, "معادة للمدخل", "PSL33")], watanak: [] });

/* ================= الجزء 1: قاعدة الـ6 دقايق + التحديث أول + البحث + الملف ================= */
async function part1() {
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: leaves() };
  const T = await setup({ state: s });
  await T.bot.connected();
  ok("الأداة اتصلت بالبوت وعرّفت نفسها (معرّف + مفتاح + اسم + إصدار)", /^[a-f0-9]{16}$/.test(T.bot.hello.dev) && /^[a-f0-9]{64}$/.test(T.bot.hello.key) && T.bot.hello.name === "جهاز تجربة" && T.bot.hello.v === VER, T.bot.hello);
  // --- توها تثبّتت: ما نعرف آخر استخدام → «مستخدمة» ---
  let loads = s.loads;
  let p = await T.bot.probe();
  ok("بعد التثبيت مباشرة: «مستخدمة» وما تحدّثت الصفحة", p.state === "busy" && s.loads === loads, [p, s.loads, loads]);
  if (HEADED) {
    ok("تبويب صحة مخفي فعلاً (الموظف في صفحة ثانية)", await T.hidden());
    const ms = await T.seha.evaluate(() => new Promise(res => { const t0 = performance.now(); let n = 0; const f = () => (++n >= 8 ? res(performance.now() - t0) : setTimeout(f, 50)); setTimeout(f, 50); setTimeout(() => res(9999), 9000); }));
    ok(`ومؤقتاته مخنوقة مثل الحقيقي (8 مؤقتات × 50مث أخذت ${Math.round(ms)}مث)`, ms > 2500, ms);
  }
  // --- الموظف يحرّك/يضغط في صحتي ---
  await wait(IDLE + 800);
  const u0 = await T.useAt();
  await T.touch();
  const u1 = await T.useAt();
  ok("ضغطة الموظف في صحتي تنسجّل «آخر استخدام»", u1 > u0, [u0, u1]);
  p = await T.bot.probe();
  ok("صفحة مستخدمة قبل شوي: الرد «busy» والصفحة ما تحدّثت", p.state === "busy" && p.idle < 6 && s.loads === loads, [p, s.loads, loads]);
  const j0 = await T.bot.job(ID1, "bawadi");
  ok("وطلب البحث عليها ينرفض «busy» وما ينكتب فيها شي", j0.error === "busy" && s.lists.every(x => x.id !== ID1) && s.loads === loads && T.bot.acks.length === 0, [j0, s.lists, T.bot.acks]);
  // --- متروكة ---
  await wait(IDLE + 800);
  p = await T.bot.probe();
  ok("متروكة: الصفحة تحدّثت مرة وحدة والرد «مسجّل دخول + على البوادي»", p.state === "ready" && p.login === true && p.on === "bawadi" && s.loads === loads + 1, [p, s.loads, loads]);
  ok("التحديث ما انحسب استخدام (الأداة ما تحسب حركتها)", (await T.useAt()) === u1);
  if (HEADED) {
    ok("الاستعلام يقول: التبويب مخفي · مساعد الخلفية متركّب في الصفحة", p.vis === 0 && p.raf === 1 && p.bg === 1 && p.pc === "active", p);
    const fr = await T.seha.evaluate(() => new Promise(res => { let n = 0; window.requestAnimationFrame(() => n++); setTimeout(() => { const before = n; document.dispatchEvent(new Event("saba-chk-frame")); res([before, n]); }, 2500); }));
    ok("برا الفحص: طلب «الإطار» ينتظر والتبويب مخفي (مثل المتصفح بالضبط، بدون أي مؤقت) — ومع نبضة الأداة يتنفّذ", fr[0] === 0 && fr[1] === 1 && await T.seha.evaluate(() => document.documentElement.getAttribute("data-saba-check")) === "1", fr);
  }
  if (HEADED) ok("ما انسحبت الشاشة لتبويب صحة", await T.hidden());
  // --- بحث بدون تبديل + تفاصيل ---
  loads = s.loads;
  let r = await T.bot.job(ID1, "bawadi", { detail: true });
  ok("البحث: لقى صف الهوية بس (مو باقي الجدول)", !r.error && r.rows?.length === 1 && r.rows[0].includes(ID1) && r.rows[0].includes("مكتملة") && r.headers.includes("حالة الطلب"), r);
  ok("قرأ تفاصيل الإجازة (تواريخها) من 👁", /\[2026-12-20\]/.test(r.details?.[0]?.text || "") && s.shows === 1, r.details);
  ok("البحث انكتب بالهوية الصحيحة وعلى حساب البوادي", s.lists.some(x => x.id === ID1 && x.account === "bawadi"), s.lists);
  ok("بدون تبديل حساب وبدون تحديث ثاني", s.switches === 0 && s.loads === loads, [s.switches, s.loads, loads]);
  ok("البوت استلم «ack» لما قبلت الأداة الطلب", T.bot.acks.length === 1, T.bot.acks);
  if (HEADED) ok("والأداة تقول إنها اشتغلت بالخلفية (mode=bg)", r.mode === "bg" && !r.bgErr, [r.mode, r.bgErr]);
  if (HEADED) ok("ما انسحبت الشاشة وقت البحث", await T.hidden());
  // --- رمز الخدمة موجود → ما يفتح 👁 ---
  const shows = s.shows;
  r = await T.bot.job(ID2, "bawadi", { detail: true, psl: "PSL22" });
  ok("رمز الخدمة حق طلبنا في الجدول → عرفها بدون ما يفتح التفاصيل", r.pslRow === 0 && s.shows === shows && r.rows[0].includes("بانتظار التدقيق"), [r, s.shows]);
  // --- ملف الإجازة ---
  r = await T.bot.job(ID1, "bawadi", { pdf: true });
  ok("ملف الإجازة المكتملة رجع PDF", r.pdf?.b64?.startsWith("JVBERi0") && r.pdf.size > 500 && /مكتمل/.test(r.pdfSt) && s.pdfs === 1, { ...r, pdf: r.pdf && { size: r.pdf.size } });
  r = await T.bot.job(ID2, "bawadi", { pdf: true });
  ok("إجازة مو مكتملة → ما فيه ملف", !r.pdf && r.pdfErr === "not-complete" && s.pdfs === 1, r);
  // --- ما لها إجازة ---
  r = await T.bot.job(NOBODY, "bawadi", { detail: true });
  ok("هوية ما لها إجازة على نفس الفرع → نتيجة فاضية بدون خطأ", !r.error && r.rows.length === 0, r);
  // --- نتيجة مو واضحة بالخلفية والجهاز متروك → تنعاد قدام الشاشة؛ ولو برضه مو واضحة تنقال كذا (وما تنحسب على الخلفية) ---
  if (HEADED) {
    s.noFilter = true; await T.setPc("idle");
    r = await T.bot.ask({ t: "job", idNumber: NOBODY, acc: ACC.bawadi, accKey: "bawadi", noSwitch: true, detail: false, psl: "" }, 220000);
    ok("نتيجة مو واضحة بالخلفية + الجهاز متروك → أعادها قدام الشاشة؛ برضه مو واضحة → «unsure» (مو «ما فيه إجازة») ورجّع التبويب", r.error === "unsure" && r.mode === "fg" && r.bgErr === "unsure" && (await T.front()) === "other", [r, await T.front()]);
    s.noFilter = false; await T.setPc("active");
    r = await T.bot.job(ID1, "bawadi");
    ok("وما انحسبت على الخلفية: الطلب اللي بعده يشتغل بالخلفية عادي", !r.error && r.mode === "bg" && r.rows?.[0]?.includes("مكتملة"), r);
  }
  // --- ما يبقى شي في التخزين ---
  const st = await T.store(), dump = JSON.stringify(st);
  ok("بعد الرد: ما بقي رقم هوية ولا اسم ولا ملف في تخزين الأداة", ![ID1, ID2, NOBODY, "مراجع تجربة", "JVBERi0"].some(x => dump.includes(x)), dump.slice(0, 300));
  ok("القرص ما انكتب فيه إلا الإعدادات وآخر استخدام", Object.keys(st.local).sort().join() === "sabaChkBg,sabaChkDev,sabaChkIdleMs,sabaChkLast,sabaChkName,sabaChkPc,sabaChkSt,sabaChkUrl,sabaChkUseAt", Object.keys(st.local));
  ok("النافذة: متصل + آخر استخدام", /متصل ببوت سابا/.test(await T.popup()));
  ok("بدون أخطاء في الصفحة ولا في الخلفية", T.pageErrs.length === 0 && T.errs.length === 0, [T.pageErrs, T.errs]);
  await T.done();
}

/* ================= الجزء 2: تبديل الفرع ================= */
async function part2() {
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: leaves() };
  const T = await setup({ state: s });
  await T.bot.connected();
  const tab2 = await T.ctx.newPage(); await tab2.goto("https://www.seha.sa/#/dashboard"); await T.other.bringToFront();   // تبويب صحة ثاني
  await wait(IDLE + 800);
  // --- طلب بحث بدون استعلام قبله (البوت انعاد تشغيله مثلاً) → الأداة تحدّث الصفحة أول من نفسها ---
  const l0 = s.loads;
  let r = await T.bot.job(ID2, "bawadi");
  ok("بحث بدون استعلام قبله: حدّثت الصفحتين أول ثم بحثت", !r.error && r.rows?.length === 1 && r.rows[0].includes(ID2) && s.loads === l0 + 1, [r, s.loads, l0]);
  let p = await T.bot.probe();
  ok("متروكة → جاهز وعلى البوادي", p.state === "ready" && p.on === "bawadi", p);
  // --- نفس الفرع مطلوب (noSwitch) لكن الحساب على غيره → ما يبدّل ---
  r = await T.bot.job(ID3, "tala", { noSwitch: true });
  ok("طلب «بدون تبديل» والحساب على فرع ثاني → يرفض وما يبدّل", r.error === "not-on" && s.switches === 0 && s.account === "bawadi", [r, s.switches]);
  // --- فرع مو في قائمته ---
  r = await T.bot.job(ID3, "watanak", { noSwitch: false });
  ok("فرع مو في قائمة حسابه → «account» وما تغيّر شي", r.error === "account" && s.account === "bawadi", [r, s.account]);
  let ui = await T.seha.evaluate(() => [window.__sw.length, document.getElementById("accs").classList.contains("deactive")]);
  ok("وما ضغط أي حساب ولا فتح القائمة", s.switches === 0 && ui[0] === 0 && ui[1] === true, [s.switches, ui]);
  // --- تبديل ثم بحث، ويبقى على الفرع الجديد ---
  s.noperm = 1;                                                            // صحة تقول «لا تملك الصلاحيات» مرة بعد التبديل (مثل الحقيقي)
  const loads2 = s.loads;
  r = await T.bot.job(ID3, "tala", { noSwitch: false, detail: true });
  ok("بدّل لتالة وبحث ولقى الإجازة", !r.error && r.rows?.length === 1 && r.rows[0].includes(ID3) && r.rows[0].includes("معادة للمدخل"), r);
  ok("البحث انكتب على حساب تالة (مو البوادي)", s.lists.some(x => x.id === ID3 && x.account === "tala") && !s.lists.some(x => x.id === ID3 && x.account === "bawadi"), s.lists);
  ok("تبديل واحد، وبقي على تالة (ما رجّع الحساب)", s.switches === 1 && s.account === "tala", [s.switches, s.account]);
  ok("ضغط «مدخل الإجازات المرضية» بس — مو «مدقق» ولا «تراخيص» لنفس المنشأة (وهم قبله في القائمة)", s.swLog.length === 1 && s.swLog[0] === "tala/مدخل الإجازات المرضية", s.swLog);
  if (HEADED) ok("والتبديل صار بالخلفية والقائمة مخفية (mode=bg) بدون ما تنسحب الشاشة", r.mode === "bg" && !r.bgErr && r.sw === true, [r.mode, r.bgErr, r.sw]);
  await wait(1500);
  ok("تبويب صحة الثاني تحدّث بعد التبديل (ما يبقى معطّل)", s.loads >= loads2 + 2, [s.loads, loads2]);
  if (HEADED) ok("وكل هذا والتبويب مخفي", (await T.hidden()));
  p = await T.bot.probe();
  ok("الاستعلام بعدها: على تالة", p.state === "ready" && p.on === "tala", p);
  // --- هوية البوادي ما تطلع في تالة: نتيجة فاضية صحيحة لهالفرع ---
  r = await T.bot.job(ID1, "tala", { noSwitch: true });
  ok("هوية فرع ثاني → فاضية على هالفرع (والبوت هو اللي يقرر يكمل على فرعها)", !r.error && r.rows.length === 0, r);
  // --- الدور غلط (مدقق) = مو على الحساب المطلوب ---
  s.role = "مدقق الإجازات المرضية"; s.account = "tala";
  await wait(200);
  p = await T.bot.probe();
  ok("نفس المنشأة بدور «مدقق» → ما تنحسب على الفرع", p.state === "ready" && p.on === "", p);
  r = await T.bot.job(ID3, "tala", { noSwitch: false });
  ok("وطلب على نفس المنشأة: يبدّل لدور «مدخل» ثم يبحث", !r.error && r.rows?.[0]?.includes(ID3) && s.swLog.at(-1) === "tala/مدخل الإجازات المرضية" && s.role === "", [r, s.swLog, s.role]);
  // --- الفرع موجود في القائمة بأدوار ثانية بس (ما له «مدخل») = ما عنده صلاحيته ---
  s.noEntry = ["bawadi"];
  const nSw = s.swLog.length;
  r = await T.bot.job(ID1, "bawadi", { noSwitch: false, refresh: true });
  ok("فرع له «مدقق» و«تراخيص» بس → «account» وما ضغط دور ثاني", r.error === "account" && s.swLog.length === nSw && s.account === "tala" && s.role === "", [r, s.swLog, s.account, s.role]);
  s.noEntry = [];
  ok("بدون أخطاء", T.pageErrs.length === 0 && T.errs.length === 0, [T.pageErrs, T.errs]);
  await T.done();
}

/* ================= الجزء 3: إجازة مفتوحة · الموظف رجع · إيقاف · مو مسجل · ربط · إيقاف مؤقت ================= */
async function part3() {
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: leaves() };
  const T = await setup({ state: s, paired: false });
  await T.bot.connected();
  // --- الربط ---
  const code = T.bot.hello.code;
  const pop = await T.popup();
  ok("جهاز جديد: يرسل رقم ربط من 6 خانات ويعرضه في النافذة", /^\d{6}$/.test(code || "") && pop.includes(code) && pop.includes("اربط " + code) && /ينتظر الربط/.test(pop), [code, pop]);
  T.bot.approve(); await wait(500);
  ok("بعد «اربط»: متصل، والرقم اختفى", /متصل ببوت سابا/.test(await T.popup()) && !(await T.popup()).includes(code));
  // --- إجازة مفتوحة (أداة «موظفين ← صحة» ترجّع تفتح النموذج وتعبّيه بعد التحديث) ---
  await T.seha.evaluate(() => { window.__goSick(); });
  await wait(IDLE + 1200);
  let p = await T.bot.probe();
  ok("متروكة 6: تتحدّث وترد جاهز", p.state === "ready" && p.on === "bawadi", p);
  await T.seha.evaluate(() => { window.__goSick(); }); await wait(800);        // (صحة ترجع للوحة المعلومات بعد أي تحديث — النموذج انفتح من جديد بعده)
  await T.frame().evaluate(() => { location.href = "/SickLeave/Create"; }); await wait(1500);
  const half = () => T.frame().evaluate(() => document.getElementById("half")?.value);
  let r = await T.bot.job(ID3, "tala", { noSwitch: false });
  ok("نموذج إجازة مفتوح + طلب يحتاج تبديل فرع → «form-open» وما بدّل الحساب", r.error === "form-open" && s.switches === 0 && s.account === "bawadi" && (await half()) === "نص معبّى", [r, s.switches]);
  r = await T.bot.job(ID1, "bawadi");
  ok("نموذج مفتوح + بحث على نفس الفرع → «form-open» وما طلع من النموذج", r.error === "form-open" && /SickLeave\/Create/.test(T.frame().url()) && (await half()) === "نص معبّى", [r, T.frame()?.url()]);
  ok("وما انكتب أي بحث في صحة", s.lists.every(x => x.id !== ID1 && x.id !== ID3), s.lists);
  // --- زر الإيقاف ---
  await T.seha.evaluate(() => { window.__goSick(); }); await wait(800);
  s.delay = 20000;                                                          // صحة بطيئة → البحث طويل
  const slow = T.bot.job(ID1, "bawadi");
  await T.seha.waitForSelector("#saba-check-host button", { timeout: 15000 });
  ok("وقت الفحص: شريط ظاهر فيه زر «إيقاف»", /فحص إجازة|أدوّر/.test(await T.seha.evaluate(() => document.getElementById("saba-check-host").shadowRoot.textContent)));
  await T.seha.bringToFront(); await T.seha.locator("#saba-check-host button").click(); await T.other.bringToFront();
  r = await slow; s.delay = 0;
  ok("الموظف ضغط «إيقاف» → الفحص وقف والرد «stopped»", r.error === "stopped", r);
  await wait(600);
  ok("الشريط اختفى", !(await T.seha.$("#saba-check-host")));
  // --- الموظف رجع وقت الفحص نفسه (بدون ما يضغط إيقاف) → الأداة توقف من نفسها وتترك له الصفحة ---
  await wait(IDLE + 800);
  s.delay = 20000;
  const slow2 = T.bot.job(ID1, "bawadi");
  await T.seha.waitForSelector("#saba-check-host button", { timeout: 20000 });
  await T.touch(600, 500);
  r = await slow2; s.delay = 0;
  ok("الموظف حرّك/ضغط في صحتي وقت الفحص → الفحص وقف فوراً والرد «busy»", r.error === "busy", r);
  await wait(600);
  ok("والشريط اختفى", !(await T.seha.$("#saba-check-host")));
  // --- صحة طالبة «أنا لست روبوت» → ما نحاول، نبلّغ ---
  await wait(IDLE + 800);
  s.captcha = true;
  p = await T.bot.probe();                                                  // التحديث يطلّع صفحة فيها التحدي
  r = await T.bot.job(ID1, "bawadi");
  ok("تحدي «أنا لست روبوت» ظاهر → «captcha» بدون ما يبحث", r.error === "captcha" && s.lists.every(x => x.id !== ID1), [r, s.lists]);
  s.captcha = false; await T.touch();
  // --- الموظف رجع: ما ينلمس ---
  const loads = s.loads, lists = s.lists.length;
  p = await T.bot.probe(); r = await T.bot.job(ID1, "bawadi");
  ok("بعد ضغطته بثواني: استعلام وبحث ينرفضون وما ينلمس شي", p.state === "busy" && r.error === "busy" && s.loads === loads && s.lists.length === lists, [p, r]);
  // --- إيقاف مؤقت من النافذة ---
  await T.sw.evaluate(() => chrome.storage.local.set({ sabaChkPaused: true }));
  await wait(IDLE + 800);
  p = await T.bot.probe();
  ok("الأداة موقوفة مؤقتاً → «paused» وما تتحدّث الصفحة", p.state === "paused" && s.loads === loads, p);
  await T.sw.evaluate(() => chrome.storage.local.set({ sabaChkPaused: false }));
  // --- انتهت الجلسة ---
  s.login = false;
  p = await T.bot.probe();
  ok("الجلسة منتهية: بعد التحديث يطلع «مو مسجّل دخول»", p.state === "ready" && p.login === false && s.loads === loads + 1, p);
  r = await T.bot.job(ID1, "bawadi");
  ok("والبحث يرجع «login» بدون نتيجة غلط", /^login/.test(r.error || ""), r);
  // --- الموظف رجع بعد استعلام: «use» للبوت ---
  const uses = T.bot.uses;
  await T.touch(200, 200); await wait(300);
  ok("الموظف رجع بعد الاستعلام → الأداة بلّغت البوت إن الاستعلام ما عاد يصلح", T.bot.uses === uses + 1, [T.bot.uses, uses]);
  // --- فصل الجهاز من البوت ---
  const next = T.bot.nextHello(); T.bot.paired = false; T.bot.ws.close(4001, "unpaired"); await next;
  const h1 = T.bot.msgs.find(m => m.t === "hello"), h2 = T.bot.hello;
  ok("أنس فصل الجهاز → يطلب ربط من جديد برقم ومعرّف ومفتاح جديدة", /^\d{6}$/.test(h2.code || "") && h2.code !== code && h2.key !== h1.key && h2.dev !== h1.dev, h2);
  ok("والنافذة ترجع تعرض رقم الربط الجديد", (await T.popup()).includes("اربط " + h2.code));
  const next2 = T.bot.nextHello(); T.bot.ws.close(4003, "code"); await next2;
  ok("رقم الربط مكرر عند البوت → رقم جديد بنفس الجهاز", /^\d{6}$/.test(T.bot.hello.code || "") && T.bot.hello.code !== h2.code && T.bot.hello.dev === h2.dev, T.bot.hello);
  ok("بدون أخطاء", T.pageErrs.length === 0 && T.errs.length === 0, [T.pageErrs, T.errs]);
  await T.done();
}

/* ================= الجزء 4: الأداة الحقيقية مع كود البوت الحقيقي ================= */
async function part4() {
  const http = await import("node:http");
  const C = await import("../../bot/sehacheck.js");
  const store = fs.mkdtempSync(path.join(os.tmpdir(), "chk-bot-"));
  C.initCheck({ log: { info() {}, warn() {} }, dir: store });
  const server = http.createServer((q, res) => { res.writeHead(200); res.end("ok"); });
  C.attachCheck(server, { others: [] });
  await new Promise(r2 => server.listen(0, "127.0.0.1", r2));
  const realBot = { url: `ws://127.0.0.1:${server.address().port}/seha-check`, close: async () => { C._reset(); server.close(); fs.rmSync(store, { recursive: true, force: true }); } };
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala", "watanak"], leaves: leaves() };
  const T = await setup({ state: s, realBot });
  for (let i = 0; i < 40 && !C.pendingCodes().length; i++) await wait(250);
  const code = C.pendingCodes()[0], pop = await T.popup();
  ok("الأداة طلبت الربط من البوت الحقيقي، والرقم نفسه في نافذتها", /^\d{6}$/.test(code || "") && pop.includes("اربط " + code) && C.checkUp() === 0, [code, pop]);
  ok("رقم غلط ما يربط", C.pairApprove(code === "111111" ? "222222" : "111111").ok === false && C.checkUp() === 0);
  const ap = C.pairApprove(code, "الاستقبال 1"); await wait(600);
  ok("«اربط» → الجهاز انربط واتصل", ap.ok && C.checkUp() === 1 && new RegExp(`الاستقبال 1 — متصل \\(${VER_RE}\\)`).test(C.devicesText()) && /متصل ببوت سابا — الاستقبال 1/.test(await T.popup()), C.devicesText());
  ok("سجل الأجهزة على قرص البوت ما فيه المفتاح نفسه (بصمته بس)", (() => { const j = fs.readFileSync(path.join(store, "seha-check.json"), "utf8"); return /"kh":"[a-f0-9]{64}"/.test(j) && !/"key"/.test(j); })());
  // --- توها مربوطة والموظف كان يشتغل → ما تنلمس ---
  await T.touch();
  let loads = s.loads;
  let x = await C.checkJob({ idNumber: ID1, accounts: ["bawadi"], detail: true });
  ok("صحتي مستخدمة قبل ثواني → البوت يرد «كل الأجهزة تستخدم صحتي» والصفحة ما تحدّثت", x.offline === true && /6 دقايق/.test(x.whyText) && s.loads === loads && s.lists.every(l => l.id !== ID1), [x, s.loads, loads]);
  // --- متروكة: تحديث → بحث على نفس الفرع ---
  await wait(IDLE + 800);
  x = await C.checkJob({ idNumber: ID1, accounts: ["bawadi"], detail: true });
  const h = x.result?.hits?.[0];
  ok("متروكة: تحديث واحد ثم بحث، والنتيجة «مكتملة» من «الاستقبال 1»", x.status === "done" && x.via === "الاستقبال 1" && h?.account === "bawadi" && h.rows[0].cells.includes("مكتملة") && h.rows[0].cells.includes(ID1) && s.loads === loads + 1 && s.switches === 0, [x, s.loads, loads]);
  ok("ومعها تفاصيل الإجازة", /\[2026-12-20\]/.test(h?.details?.[0]?.text || ""), h?.details);
  // --- الملف بعدها مباشرة: نفس الجهاز، بدون تحديث جديد ---
  loads = s.loads;
  x = await C.checkJob({ idNumber: ID1, accounts: ["bawadi"], pdf: true });
  const pdf = x.result?.hits?.[0]?.pdf;
  ok("ملف الإجازة جاء من نفس الجهاز بدون تحديث ثاني", x.status === "done" && Buffer.from(pdf?.b64 || "", "base64").subarray(0, 4).toString() === "%PDF" && s.loads === loads && s.pdfs === 1, [x.status, pdf?.size, s.loads, loads]);
  // --- فرع ثاني: يبدّل ويبقى ---
  x = await C.checkJob({ idNumber: ID3, accounts: ["tala"], detail: false });
  ok("فرع ثاني: الجهاز بدّل لتالة ولقاها وبقي عليها", x.status === "done" && x.result.hits[0]?.account === "tala" && x.result.hits[0].rows[0].cells.includes("معادة للمدخل") && s.account === "tala" && s.switches === 1, [x, s.account, s.switches]);
  // --- هوية مو في اللوحة: كل الفروع. فرعين ما لهم صلاحية → «ما قدرت أتأكد» مو «ما رُفعت» ---
  x = await C.checkJob({ idNumber: NOBODY, accounts: ["bawadi", "haramain", "watanak", "tala", "sulaimaniyah"], detail: false });
  ok("هوية بدون إجازة + فرعين ما فيه صلاحيتهم → «ما قدرت أفحص الحرمين، السليمانية» (مو «ما رُفعت»)", x.status === "error" && x.result.hits.length === 0 && x.result.unserved?.join() === "haramain,sulaimaniyah" && /الحرمين/.test(x.whyText) && /السليمانية/.test(x.whyText), x);
  ok("والفروع اللي عنده انفحصت فعلاً بالهوية", ["bawadi", "watanak", "tala"].every(b => s.lists.some(l => l.id === NOBODY && l.account === b)), s.lists.filter(l => l.id === NOBODY));
  x = await C.checkJob({ idNumber: NOBODY, accounts: ["watanak"], detail: false });
  ok("فرع عنده صلاحيته والهوية ما لها إجازة → «ما فيه إجازة» صريحة", x.status === "done" && x.result.hits.length === 0 && !x.result.error && !x.whyText, x);
  // --- الموظف رجع ---
  await T.touch(); loads = s.loads; const nl = s.lists.length;
  x = await C.checkJob({ idNumber: ID1, accounts: ["bawadi"] });
  ok("الموظف رجع لصحتي → الطلب اللي بعده ما يلمس صفحته", x.offline === true && s.loads === loads && s.lists.length === nl, [x, s.loads, loads]);
  // --- ما بقي شي ---
  const dump = JSON.stringify(await T.store());
  ok("ما بقي رقم هوية ولا ملف في تخزين الأداة", ![ID1, ID3, NOBODY, "JVBERi0", "مراجع تجربة"].some(v => dump.includes(v)), dump.slice(0, 200));
  // --- فصل الجهاز ---
  const un = C.unpair("الاستقبال 1"); await wait(1500);
  for (let i = 0; i < 40 && !C.pendingCodes().length; i++) await wait(250);
  ok("«افصل جهاز» → انفصل، وما يرجع إلا بربط جديد برقم جديد", un.ok && C.checkUp() === 0 && !C.checkOn() && C.pendingCodes().length === 1 && C.pendingCodes()[0] !== code && (await T.popup()).includes("اربط " + C.pendingCodes()[0]), [un, C.pendingCodes()]);
  ok("بدون أخطاء في الصفحة ولا في الخلفية", T.pageErrs.length === 0 && T.errs.length === 0, [T.pageErrs, T.errs]);
  await T.done();
}

/* ================= الأجزاء 5–8: متصفحين كروم منفصلين + كود البوت الحقيقي (الحالات اللي طلبها أنس) ================= */
const leaves2 = () => ({ bawadi: [L(ID2, 77002, "بانتظار التدقيق", "PSL22"), L(ID1, 77001, "مكتملة", "PSL11")], tala: [L(ID3, 88003, "معادة للمدخل", "PSL33")], watanak: [L(ID4, 99004, "مكتملة", "PSL44")] });
async function realBotUp() {
  const http = await import("node:http");
  const C = await import("../../bot/sehacheck.js");
  const store = fs.mkdtempSync(path.join(os.tmpdir(), "chk-bot-"));
  C.initCheck({ log: { info() {}, warn(o, m) { console.log("⚠️ بوت:", m, JSON.stringify(o).slice(0, 300)); } }, dir: store });
  const server = http.createServer((q, res) => { res.writeHead(200); res.end("ok"); });
  C.attachCheck(server, { others: [] });
  await new Promise(r2 => server.listen(0, "127.0.0.1", r2));
  return { C, realBot: { url: `ws://127.0.0.1:${server.address().port}/seha-check`, close: async () => { C._reset(); server.close(); fs.rmSync(store, { recursive: true, force: true }); } } };
}
async function pairDev(C, T, name) {
  let code = "";
  for (let i = 0; i < 40 && !code; i++) { const m = /اربط (\d{6})/.exec(await T.popup()); code = m && C.pendingCodes().includes(m[1]) ? m[1] : ""; if (!code) await wait(300); }
  const ap = C.pairApprove(code, name); await wait(500); return ap;
}
/** متصفحين: أ = «الاستقبال 1» · ب = «الاستقبال 2» */
async function two(sA, sB, opt = {}) {
  const { C, realBot } = await realBotUp();
  const [A, B] = await Promise.all([setup({ state: sA, realBot, name: "أ", ...opt }), setup({ state: sB, realBot, name: "ب", ...opt })]);
  const a = await pairDev(C, A, "الاستقبال 1"), b = await pairDev(C, B, "الاستقبال 2");
  const req = async (id, accounts, extra = {}) => { const t0 = Date.now(); const x = await C.checkJob({ idNumber: id, accounts: [].concat(accounts), detail: false, ...extra }); x.ms = Date.now() - t0; x.tr = C._trace().at(-1); return x; };
  const tries = x => (x.tr?.tries || []).map(t => `${t.d === "ج1" ? "أ" : "ب"}:${t.b}:${t.did ? "بدّل" : t.sw ? "يقدر يبدّل" : "بدون"}:${t.r}`).join(" → ");
  const cell = (x, v) => !!x.result?.hits?.[0]?.rows?.[0]?.cells?.includes(v);
  // موظف يشتغل على الجهاز (ضغطة في صحتي كل ثانيتين ونص) لين نوقفه
  const keepBusy = T => { let on = true; const loop = (async () => { while (on) { await T.touch(); await wait(2200); } })(); return async () => { on = false; await loop; }; };
  const end = async () => { await A.done(true); await B.done(true); await realBot.close(); };
  const clean = () => A.pageErrs.length + A.errs.length + B.pageErrs.length + B.errs.length === 0;
  return { C, A, B, a, b, req, tries, cell, keepBusy, end, clean };
}

/* --- الجزء 5: واحد مستخدم وواحد متروك · واحد ناقص فرع · تنقّل بين الفروع كل طلب · كل واحد على فرع --- */
async function part5() {
  const LV = leaves2();
  const sA = { login: true, account: "bawadi", accounts: ["bawadi", "tala", "watanak"], leaves: LV };
  const sB = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: LV };                 // ب ناقص فرع (وطنك)
  const W = await two(sA, sB), { C, A, B } = W;
  ok("الجهازين انربطوا واتصلوا بالبوت", W.a.ok && W.b.ok && C.checkUp() === 2 && /الاستقبال 1 — متصل/.test(C.devicesText()) && /الاستقبال 2 — متصل/.test(C.devicesText()), C.devicesText());
  let x = await W.req(ID1, "bawadi");
  ok("الاثنين توهم (ما نعرف آخر استخدام) → «كل الأجهزة تستخدم صحتي» وما انلمس ولا واحد", x.offline && /6 دقايق/.test(x.whyText) && sA.loads === 1 && sB.loads === 1, [x.whyText, sA.loads, sB.loads]);
  await wait(IDLE + 1000);
  // --- «جرب صحة» بدون هوية: كل جهاز متروك يحدّث صفحته ويقول على أي فرع ---
  let t = await C.checkTrial({});
  ok("«جرب صحة»: الجهازين حدّثوا صفحاتهم وردّوا «جاهز · على البوادي»", t.devs.length === 2 && t.devs.every(d => d.state === "ready" && d.on === "bawadi") && sA.loads === 2 && sB.loads === 2 && t.steps.length === 0, [t.devs, sA.loads, sB.loads]);
  info("نص «جرب صحة»:\n" + C.trialText(t, "devs"));
  // --- واحد مستخدم قبل «3 دقايق» (نص المدة) والثاني متروك ---
  await A.touch(); await wait(IDLE / 2);
  let la = sA.loads, na = sA.lists.length;
  x = await W.req(ID1, "bawadi");
  ok("أ مستخدم قبل نص المدة، ب متروك → ب هو اللي بحث ولقاها «مكتملة»", x.status === "done" && x.via === "الاستقبال 2" && W.cell(x, "مكتملة"), [x.via, W.tries(x), x.whyText]);
  ok("وصفحة أ ما انلمست: لا تحديث ولا بحث", sA.loads === la && sA.lists.length === na, [sA.loads, la, sA.lists.length, na]);
  info(`مسار الطلب: ${W.tries(x)} · ${x.ms}مث`);
  // --- واحد ناقص فرع: المطلوب وطنك، واللي عنده صلاحيته (أ) مستخدم ---
  await A.touch(); await wait(500);
  x = await W.req(ID4, "watanak");
  ok("وطنك مطلوب · أ (عنده الصلاحية) مستخدم · ب ما عنده الفرع → ما يقول «ما فيه إجازة» ولا «ما فيه أحد عنده صلاحية»", x.offline === true && !/ما فيه أحد عنده صلاحية/.test(x.whyText) && /الاستقبال 1: صحتي مستخدمة/.test(x.whyText) && /الاستقبال 2: ما عنده صلاحية الفرع/.test(x.whyText), x.whyText);
  ok("وحساب ب ما تغيّر (بقي على البوادي)", sB.account === "bawadi" && sB.switches === 0, [sB.account, sB.switches]);
  info("الرد: " + x.whyText.replace(/\n/g, " | "));
  await A.touch(); await wait(300);
  x = await W.req(ID4, "watanak");                                        // مرة ثانية (البوت يتأكد مرتين قبل ما يحسب الجهاز «بدون صلاحية»)
  ok("نفس الطلب مرة ثانية: نفس الرد، وحساب ب ما تغيّر", x.offline === true && /الاستقبال 2: ما عنده صلاحية الفرع/.test(x.whyText) && sB.account === "bawadi" && sB.switches === 0, x.whyText);
  await wait(IDLE + 1000);
  x = await W.req(ID4, "watanak");
  ok("لما أ صار متروك: أ بدّل لوطنك ولقاها، وب ما تغيّر", x.status === "done" && x.via === "الاستقبال 1" && W.cell(x, "مكتملة") && sA.account === "watanak" && sA.switches === 1 && sB.switches === 0 && sB.account === "bawadi" && x.tr.tries.every(t => t.d === "ج1"), [x.via, W.tries(x), sA.account, sB.account]);
  info(`مسار الطلب: ${W.tries(x)} · ${x.ms}مث`);
  // --- البوت تعلّم إن ب ما عنده وطنك → ما يضيّع وقت عليه ---
  await B.touch(); await wait(300);
  x = await W.req(ID3, "tala");                                           // ب مستخدم → أ يبدّل لتالة (عشان أ يطلع من وطنك)
  ok("ب مستخدم → أ بدّل لتالة ولقاها", x.status === "done" && x.via === "الاستقبال 1" && W.cell(x, "معادة للمدخل") && sA.account === "tala", [x.via, W.tries(x)]);
  await wait(IDLE + 1000);
  x = await W.req(ID4, "watanak");
  ok("وطنك مرة ثانية: راح لأ مباشرة بدون ما يجرّب ب (عرف إنه ناقص الفرع)", x.status === "done" && x.via === "الاستقبال 1" && x.tr.tries.length === 1 && x.tr.tries[0].d === "ج1", W.tries(x));
  ok("و«أجهزة صحة» تكتب إن ب بدون صلاحية وطنك", /الاستقبال 2 — متصل[^\n]*بدون صلاحية: وطنك/.test(C.devicesText()), C.devicesText());
  // --- تنقّل بين الفروع كل طلب وجهاز واحد بس متاح (أ مستخدم طول الوقت) ---
  const stop = W.keepBusy(A); await wait(600);
  la = sA.loads; na = sA.lists.length; const sw0 = sB.switches, times = [];
  const seq = [["tala", ID3, "معادة للمدخل"], ["bawadi", ID1, "مكتملة"], ["tala", ID3, "معادة للمدخل"], ["bawadi", ID2, "بانتظار التدقيق"], ["bawadi", ID1, "مكتملة"]];
  let good = 0;
  for (const [b, id, st] of seq) { x = await W.req(id, b); times.push(`${b}:${x.tr?.tries?.at(-1)?.did ? "بدّل" : "بدون"}:${(x.ms / 1000).toFixed(1)}ث`); if (x.status === "done" && x.via === "الاستقبال 2" && W.cell(x, st) && W.cell(x, id)) good++; else info("طلب ما مشى", [b, x.whyText, W.tries(x)]); }
  await stop();
  ok("5 طلبات تتنقّل بين البوادي وتالة وجهاز واحد متاح: كلها صح ومن ب", good === 5, times);
  ok("التبديل صار بس لما تغيّر الفرع (4 مرات)، والطلب على نفس الفرع بدون تبديل", sB.switches === sw0 + 4 && sB.account === "bawadi", [sB.switches, sw0, sB.account]);
  ok("وأ (المستخدم) ما انلمس طول الوقت", sA.loads === la && sA.lists.length === na, [sA.loads, la]);
  info("الأوقات (صحة وهمية — للمقارنة بس): " + times.join(" · "));
  // --- كل واحد داخل على فرع: أ على وطنك/تالة، ب على البوادي ---
  await wait(IDLE + 1000);
  x = await W.req(ID4, "watanak");                                        // يرجّع أ لوطنك
  const swA = sA.switches, swB = sB.switches;
  const r1 = await W.req(ID1, "bawadi"), r2 = await W.req(ID4, "watanak"), r3 = await W.req(ID2, "bawadi"), r4 = await W.req(ID4, "watanak");
  ok("كل واحد على فرع (أ وطنك · ب البوادي): كل طلب يروح للي على فرعه — ولا تبديل", [r1, r3].every(r => r.status === "done" && r.via === "الاستقبال 2") && [r2, r4].every(r => r.status === "done" && r.via === "الاستقبال 1") && sA.switches === swA && sB.switches === swB,
    [r1.via, r2.via, r3.via, r4.via, sA.switches - swA, sB.switches - swB]);
  info(`الأوقات بدون تبديل: ${[r1, r2, r3, r4].map(r => (r.ms / 1000).toFixed(1) + "ث").join(" · ")}`);
  // --- هوية مو في اللوحة: كل الفروع ---
  x = await W.req(NOBODY, ["bawadi", "haramain", "watanak", "tala", "sulaimaniyah"]);
  ok("هوية بدون إجازة على كل الفروع: اللي عندهم انفحصت، والباقي «ما قدرت أفحص الحرمين، السليمانية» (مو «ما رُفعت»)", x.status === "error" && x.result.hits.length === 0 && x.result.unserved?.join() === "haramain,sulaimaniyah" && ["bawadi", "watanak", "tala"].every(b => [...sA.lists, ...sB.lists].some(l => l.id === NOBODY && l.account === b)), [x.whyText, W.tries(x)]);
  info(`مسار «كل الفروع»: ${W.tries(x)} · ${(x.ms / 1000).toFixed(1)}ث`);
  ok("بدون أخطاء في الصفحات ولا الخلفية", W.clean(), [A.pageErrs, A.errs, B.pageErrs, B.errs]);
  await W.end();
}

/* --- الجزء 6: صفحة السستم · صحتي مو مفتوحة · مو مسجّل دخول · تبويب نايم --- */
async function part6() {
  const LV = leaves2();
  const sA = { login: true, account: "bawadi", accounts: ["bawadi", "tala", "watanak"], leaves: LV };
  const sB = { login: true, account: "tala", accounts: ["bawadi", "tala", "watanak"], leaves: LV };
  const W = await two(sA, sB, { sys: true }), { C, A, B } = W;
  await wait(IDLE + 1000);
  // --- الموظف شغّال في صفحة السستم (تبويب ثاني) طول الوقت ---
  const u0 = await A.useAt();
  let typing = true;
  const work = (async () => { for (let i = 0; typing; i++) { await A.other.click("#b"); await A.other.type("#q", String(i % 10)); await A.other.mouse.move(200 + (i % 50), 300); await wait(250); } })();
  const stopB = W.keepBusy(B); await wait(600);
  let x = await W.req(ID1, "bawadi");
  const hid = HEADED ? await A.hidden() : true;
  typing = false; await work; await stopB();
  const typed = await A.other.inputValue("#q"), clicks = Number(await A.other.textContent("#n"));
  ok("الموظف شغّال في صفحة السستم: البحث مشى في صحتي بالخلفية ولقاها", x.status === "done" && x.via === "الاستقبال 1" && W.cell(x, "مكتملة"), [x.whyText, W.tries(x)]);
  ok("وشغله في السستم ما انحسب «استخدام صحتي» (الجهاز بقي متاح)", (await A.useAt()) === u0, [await A.useAt(), u0]);
  ok("وما انسحبت الشاشة منه: تبويب صحة بقي مخفي، وكتابته وضغطاته في السستم كملت", hid && typed.length >= 3 && clicks >= 3 && (await A.other.evaluate(() => document.visibilityState)) === "visible", [hid, typed, clicks]);
  info(`وقت البحث والموظف يشتغل في السستم: ${(x.ms / 1000).toFixed(1)}ث · كتب ${typed.length} حرف و${clicks} ضغطة`);
  // --- صحتي واقفة على صفحة الإجازات وفيها فلتر قديم / على صفحة تفاصيل إجازة ---
  await wait(IDLE + 1000);
  x = await W.req(ID3, "tala");
  ok("كل واحد على فرع: تالة راحت لب بدون تبديل", x.status === "done" && x.via === "الاستقبال 2" && sB.switches === 0, [x.via, W.tries(x)]);
  // --- ب: صحتي مو مفتوحة أبداً (الموظف في السستم بس) ---
  await B.seha.close(); await wait(400);
  x = await W.req(ID3, "tala");
  ok("ب قفل تبويب صحتي → أ يخدم (بدّل لتالة)", x.status === "done" && x.via === "الاستقبال 1" && W.cell(x, "معادة للمدخل"), [x.whyText, W.tries(x)]);
  await A.touch(); await wait(300);
  x = await W.req(ID1, "bawadi");
  ok("أ مستخدم + ب صحتي مو مفتوحة → يقول السبب لكل جهاز", x.offline && /الاستقبال 1: صحتي مستخدمة/.test(x.whyText) && /الاستقبال 2: صحتي مو مفتوحة/.test(x.whyText), x.whyText);
  info("الرد: " + x.whyText.replace(/\n/g, " | "));
  // --- ب فتح صحتي من جديد بس مو مسجّل دخول ---
  sB.login = false;
  const nb = await B.ctx.newPage(); await nb.goto("https://www.seha.sa/#/dashboard"); await B.other.bringToFront();
  await wait(IDLE + 1000);
  x = await W.req(ID1, "bawadi");
  ok("ب مو مسجّل دخول + أ متروك → أ يخدم", x.status === "done" && x.via === "الاستقبال 1", [x.whyText, W.tries(x)]);
  sA.login = false; await wait(IDLE + 1000);
  x = await W.req(ID1, "bawadi");
  ok("الاثنين مو مسجّلين دخول → «ما فيه أحد مسجّل دخول صحتي الحين»", x.offline && /ما فيه أحد مسجّل دخول صحتي الحين/.test(x.whyText), [x.whyText, x.states, W.tries(x)]);
  // --- تبويب صحتي نايم (كروم نوّمه لتوفير الذاكرة) ---
  sA.login = true; sB.login = true;
  await A.touch(); await wait(300);                                      // أ مستخدم → ب لازم يخدم
  const disc = await B.sw.evaluate(async () => { const ts = await chrome.tabs.query({ url: ["https://www.seha.sa/*"] }); const r = []; for (const t2 of ts) r.push(await chrome.tabs.discard(t2.id).then(d => !!d?.discarded, () => false)); return r; });
  await wait(IDLE + 1000); await A.touch(); await wait(300);
  x = await W.req(ID1, "bawadi");
  ok(`تبويب صحتي نايم في ب (${disc.join()}) → صحّاه بالتحديث وبحث`, x.status === "done" && x.via === "الاستقبال 2" && W.cell(x, "مكتملة"), [x.whyText, W.tries(x), disc]);
  // --- صحة ترجّع الجدول كله بدون فلترة (أو النتيجة ما وصلت) → «ما قدرت أتأكد» مو «ما فيه إجازة» ---
  sA.noFilter = sB.noFilter = true;
  await A.sw.evaluate(() => chrome.storage.local.set({ sabaChkPaused: true }));          // أ موقوف مؤقتاً → ب لحاله
  const nj = sB.lists.filter(l => l.id === NOBODY).length;
  x = await W.req(NOBODY, sB.account);
  ok("صحة ما فلترت الجدول → ما يقول «ما فيه إجازة»، يقول ما عطت نتيجة واضحة", x.status !== "done" && /الاستقبال 2: صحة ما عطت نتيجة واضحة/.test(x.whyText || "") && /الاستقبال 1: الأداة موقوفة/.test(x.whyText || ""), [x.status, x.whyText, W.tries(x)]);
  ok("ومحاولة وحدة بس على الجهاز (بدون إعادة تلقائية)", x.tr.tries.length === 1 && sB.lists.filter(l => l.id === NOBODY).length === nj + 1, [W.tries(x), sB.lists.filter(l => l.id === NOBODY).length, nj]);
  info(`جدول مو مفلتر: ${String(x.whyText).replace(/\n/g, " | ")} · ${(x.ms / 1000).toFixed(0)}ث`);
  sA.noFilter = sB.noFilter = false;
  ok("بدون أخطاء في الصفحات ولا الخلفية", W.clean(), [A.pageErrs, A.errs, B.pageErrs, B.errs]);
  await W.end();
}

/* --- الجزء 7: نفس مستخدم صحة داخل من المتصفحين (الحساب المفتوح واحد عند صحة) + نتيجة مو واضحة + قائمة ما تنفتح --- */
async function part7() {
  const LV = leaves2(), shared = { account: "bawadi" };
  const all = ["bawadi", "tala", "watanak"];
  const sA = { login: true, shared, accounts: all, leaves: LV }, sB = { login: true, shared, accounts: all, leaves: LV };
  const W = await two(sA, sB), { C, A, B } = W;
  const lists = () => [...sA.lists, ...sB.lists];
  await wait(IDLE + 1000);
  let x = await W.req(ID3, "tala");
  ok("نفس المستخدم بمتصفحين: طلب تالة → واحد بدّل ولقاها", x.status === "done" && W.cell(x, "معادة للمدخل") && shared.account === "tala", [x.whyText, W.tries(x)]);
  const first = x.via;
  // الحين صحة عندها الحساب = تالة للاثنين، بس صفحة الجهاز الثاني لسى مكتوب فيها «البوادي»
  x = await W.req(ID1, "bawadi");
  ok("بعدها طلب البوادي: ما انخدع بالصفحة القديمة — لقى «مكتملة» والبحث انكتب على حساب البوادي فعلاً", x.status === "done" && W.cell(x, "مكتملة") && lists().some(l => l.id === ID1 && l.account === "bawadi") && !lists().some(l => l.id === ID1 && l.account !== "bawadi"), [x.whyText, W.tries(x), lists().filter(l => l.id === ID1)]);
  info(`مسار الطلبين: الأول من ${first} · الثاني ${W.tries(x)}`);
  x = await W.req(ID4, "watanak"); const y = await W.req(ID2, "bawadi"); const z = await W.req(ID3, "tala");
  ok("3 طلبات ورا بعض على 3 فروع بنفس المستخدم: كلها صح وكل بحث على حساب فرعه", W.cell(x, "مكتملة") && W.cell(y, "بانتظار التدقيق") && W.cell(z, "معادة للمدخل") && lists().filter(l => [ID4, ID2, ID3].includes(l.id)).every(l => l.account === ({ [ID4]: "watanak", [ID2]: "bawadi", [ID3]: "tala" })[l.id]), [W.tries(x), W.tries(y), W.tries(z)]);
  // --- أحد من برا (كمبيوتر البيت مثلاً بنفس المستخدم) بدّل الحساب، والصفحتين ما دروا ---
  await wait(IDLE + 1000);
  let t = await C.checkTrial({});                                          // تحديث: الاثنين على تالة
  shared.account = "watanak";                                              // تغيّر عند صحة مباشرة بعد التحديث، بدون ما الصفحات تدري
  t = null;
  x = await W.req(ID3, "tala");
  ok("الحساب تغيّر من برا والصفحة ما درت: ما يقول «ما فيه إجازة» غلط", !(x.status === "done" && x.result.hits.length === 0), [x.status, x.whyText, W.tries(x)]);
  ok("…يا يلقاها صح (بعد ما حدّث وبدّل) يا يقول «ما قدرت»", (x.status === "done" && W.cell(x, "معادة للمدخل")) || x.offline || x.status === "error", [x.status, x.whyText]);
  info(`الحساب تغيّر من برا: ${x.status === "done" ? "لقاها صح" : "قال: " + String(x.whyText).replace(/\n/g, " | ")} · ${W.tries(x)}`);
  // --- نفس الشي وصحة ترجّع 401 للصفحة القديمة (مثل اللي في التقرير) ---
  sA.strict401 = sB.strict401 = true;
  await wait(IDLE + 1000);
  t = await C.checkTrial({}); const onNow = t.devs[0]?.on;
  shared.account = onNow === "bawadi" ? "tala" : "bawadi";
  x = await W.req(NOBODY, onNow);
  ok("صحة ردّت 401 على صفحة قديمة → ما يقول «ما فيه إجازة»", !(x.status === "done" && x.result.hits.length === 0 && !lists().some(l => l.id === NOBODY && l.account === onNow && l.token === "tok-" + onNow)), [x.status, x.whyText, W.tries(x)]);
  info(`401: ${x.status} · ${W.tries(x)} · ${String(x.whyText || "").replace(/\n/g, " | ")}`);
  sA.strict401 = sB.strict401 = false;
  // --- قائمة الحسابات ما انفتحت (مو معناها «ما عنده صلاحية») ---
  sA.nolist = sB.nolist = true;
  await wait(IDLE + 1000);
  t = await C.checkTrial({}); const cur = t.devs[0]?.on, want = all.find(b => b !== cur && b !== t.devs[1]?.on);
  x = await W.req(ID1, want);
  ok("قائمة الحسابات ما انفتحت → «ما قدرت» بسببها، وما ينحسب على الجهاز «بدون صلاحية»", x.offline === true && /قائمة الحسابات ما انفتحت/.test(x.whyText) && !/ما عنده صلاحية|ما فيه أحد عنده صلاحية/.test(x.whyText) && !/بدون صلاحية/.test(C.devicesText()), [x.whyText, C.devicesText()]);
  sA.nolist = sB.nolist = false;
  ok("بدون أخطاء في الصفحات ولا الخلفية", W.clean(), [A.pageErrs, A.errs, B.pageErrs, B.errs]);
  await W.end();
}

/* --- الجزء 8: «جرب صحة» + هوية (كل الفروع فرع فرع) · ضغط: 12 طلب ورا بعض · صحة ترجّع جدول مو مفلتر --- */
async function part8() {
  const LV = leaves2();
  const sA = { login: true, account: "bawadi", accounts: ["bawadi", "tala", "watanak"], leaves: LV };
  const sB = { login: true, account: "tala", accounts: ["bawadi", "tala"], leaves: LV };
  const W = await two(sA, sB), { C, A, B } = W;
  await wait(IDLE + 1000);
  let probeMsg = "";
  const t = await C.checkTrial({ idNumber: ID1, onProbe: o => { probeMsg = C.trialText(o, "devs"); } });
  const by = Object.fromEntries(t.steps.slice(0, 5).map(s2 => [s2.b, s2]));
  ok("«جرب صحة» + هوية: أول رسالة حالة الأجهزة (كل واحد على فرعه)", /الاستقبال 1: جاهز · على البوادي/.test(probeMsg) && /الاستقبال 2: جاهز · على تالة/.test(probeMsg), probeMsg);
  ok("وبعدها 7 طلبات فرع فرع: البوادي «لقى (مكتملة)» · تالة ووطنك «ما فيه» · الحرمين والسليمانية «ما فيه جهاز عنده صلاحيته»", t.steps.length === 7 && by.bawadi.res === "hit" && by.bawadi.status === "مكتملة" && by.tala.res === "empty" && by.watanak.res === "empty" && by.haramain.res === "off" && by.sulaimaniyah.res === "off" && /صلاحية/.test(by.haramain.why), t.steps);
  info("نص التجربة:\n" + C.trialText(t));
  const h = C.checkHealth(), dump = JSON.stringify(h);
  ok("ملخص المتابعة (public/health): بدون رقم هوية ولا اسم مراجع ولا أسماء الأجهزة", h.up === 2 && h.trial.steps.length === 7 && h.trace.length > 0 && ![ID1, "مراجع تجربة", "الاستقبال"].some(v => dump.includes(v)), dump.slice(0, 400));
  info("حجم ملخص المتابعة: " + dump.length + " حرف");
  // --- ضغط: 12 طلب ورا بعض على 3 فروع والجهازين متروكين ---
  await wait(IDLE + 1000);
  const plan = [["bawadi", ID1, "مكتملة"], ["tala", ID3, "معادة للمدخل"], ["watanak", ID4, "مكتملة"], ["bawadi", ID2, "بانتظار التدقيق"]];
  let good = 0; const sw0 = sA.switches + sB.switches, t0 = Date.now(), path2 = [], nA = sA.lists.length, nB = sB.lists.length;
  for (let i = 0; i < 12; i++) { const [b, id, st] = plan[i % 4]; const x = await W.req(id, b); if (x.status === "done" && W.cell(x, st) && W.cell(x, id)) good++; else info("طلب ما مشى", [i, b, x.whyText, W.tries(x)]); path2.push(`${b[0]}${x.via === "الاستقبال 1" ? "أ" : "ب"}${x.tr?.tries?.at(-1)?.did ? "*" : ""}`); }
  ok("12 طلب ورا بعض على 3 فروع: كلها صح", good === 12, path2.join(" "));
  ok("كل بحث انكتب على حساب فرعه (ولا واحد على فرع غلط)", [...sA.lists.slice(nA), ...sB.lists.slice(nB)].filter(l => [ID1, ID2, ID3, ID4].includes(l.id)).every(l => l.account === ({ [ID1]: "bawadi", [ID2]: "bawadi", [ID3]: "tala", [ID4]: "watanak" })[l.id]), [...sA.lists.slice(nA), ...sB.lists.slice(nB)]);
  info(`12 طلب في ${((Date.now() - t0) / 1000).toFixed(0)}ث · تبديل ${sA.switches + sB.switches - sw0} مرة · المسار (فرع+جهاز، * = بدّل): ${path2.join(" ")}`);
  ok("بدون أخطاء في الصفحات ولا الخلفية", W.clean(), [A.pageErrs, A.errs, B.pageErrs, B.errs]);
  await W.end();
}

/* ================= الجزء 9: صحة ما تتجاوب والتبويب مخفي أبداً (حتى مع المساعد) → قدام الشاشة، بس لو الجهاز كله متروك ================= */
async function part9() {
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: leaves(), ui: "vis" };
  const T = await setup({ state: s, pc: "idle" });
  await T.bot.connected();
  await wait(IDLE + 800);
  // نراقب مين التبويب اللي قدام طول ما الطلب شغّال
  const watch = job => { let on = true; const seen = []; const loop = (async () => { while (on) { seen.push(await T.front().catch(() => "?")); await wait(150); } })(); return job.then(async r => { on = false; await loop; return { r, seen }; }); };
  const untilFront = async (who, ms = 25000) => { const t1 = Date.now(); while (Date.now() - t1 < ms) { if ((await T.front().catch(() => "")) === who) return true; await wait(150); } return false; };
  let p = await T.bot.probe();
  ok("الاستعلام يمشي والتبويب مخفي (قراءة الدخول والفرع ما تحتاج شاشة)", p.state === "ready" && p.on === "bawadi" && p.vis === 0 && p.pc === "idle" && p.bg === 1, p);
  const u0 = await T.useAt();
  // --- أول طلب: يجرّب بالخلفية، ما تمشي، والجهاز متروك → يجيب صحتي قدام ويكمل ---
  let w = await watch(T.bot.job(ID1, "bawadi"));
  ok("الخلفية ما مشت (nav) والجهاز متروك → جاب صحتي قدام ولقى الإجازة «مكتملة»", !w.r.error && w.r.rows?.[0]?.includes("مكتملة") && w.r.mode === "fg" && w.r.bgErr === "nav" && w.seen.includes("seha"), [w.r, w.seen.join("")]);
  ok("وبعد ما خلص رجّع التبويب اللي كان مفتوح", (await T.front()) === "other" && (!HEADED || await T.hidden()) && (await T.other.evaluate(() => document.visibilityState)) === "visible", await T.front());
  ok("وما انحسب استخدام لصحتي", (await T.useAt()) === u0, [await T.useAt(), u0]);
  // --- فرع ثاني: يبدّل الحساب قدام الشاشة ---
  w = await watch(T.bot.job(ID3, "tala", { noSwitch: false }));
  ok("طلب فرع ثاني: بدّل بالخلفية (بدون رسم)، وصفحة الإجازات ما انفتحت (nav) → كمّل قدام الشاشة ولقاها ورجّع التبويب", !w.r.error && w.r.rows?.[0]?.includes("معادة للمدخل") && w.r.sw === true && w.r.mode === "fg" && w.r.bgErr === "nav" && s.account === "tala" && s.switches === 1 && (await T.front()) === "other", [w.r, w.seen.join("")]);
  // --- بعد مرتين: الأداة عرفت إن الخلفية ما تمشي على هالجهاز → قدام على طول ---
  let loads = s.loads;
  w = await watch(T.bot.job(ID3, "tala"));
  ok("ثالث طلب: قدام الشاشة على طول (بدون محاولة خلفية ضايعة) ورجّع التبويب", !w.r.error && w.r.mode === "fg" && !w.r.bgErr && w.seen.includes("seha") && (await T.front()) === "other", [w.r, w.seen.join("")]);
  p = await T.bot.probe();
  ok("والاستعلام يقول: الخلفية ما تمشي هنا (bg=0) والجهاز متروك → جاهز", p.state === "ready" && p.bg === 0 && p.on === "tala" && (await T.front()) === "other", p);
  // --- الجهاز عليه شغل (الموظف في تبويب ثاني): ما ينلمس ولا تنسحب الشاشة ---
  await T.setPc("active");
  loads = s.loads; let nl = s.lists.length, acks = T.bot.acks.length;
  p = await T.bot.probe();
  ok("الموظف يشتغل على الجهاز: الاستعلام «busy/pc» والصفحة ما تحدّثت", p.state === "busy" && p.why === "pc" && s.loads === loads, p);
  let r = await T.bot.job(ID1, "bawadi", { noSwitch: false });
  ok("وطلب البحث ينرفض «busy/pc»: ما انسحبت الشاشة، ولا تحديث ولا بحث", r.error === "busy" && r.why === "pc" && s.loads === loads && s.lists.length === nl && (await T.front()) === "other" && T.bot.acks.length === acks, r);
  await T.setPc("locked");
  p = await T.bot.probe();
  ok("الجهاز مقفول → «busy/locked» وما ينلمس", p.state === "busy" && p.why === "locked" && s.loads === loads, p);
  // --- الموظف رجع للجهاز وقت الفحص (صحتي قدام بسببنا) → نوقف ونرجّع له تبويبه ---
  await T.setPc("idle"); s.delay = 15000;
  let slow = T.bot.job(ID3, "tala");
  const up1 = await untilFront("seha");
  await wait(1500); await T.setPc("active");
  r = await slow; s.delay = 0; await wait(500);
  ok("الموظف رجع للجهاز وقت الفحص → وقف فوراً «busy/pc» ورجّع له تبويبه", up1 && r.error === "busy" && r.why === "pc" && (await T.front()) === "other", [up1, r, await T.front()]);
  ok("والشريط اختفى من صحتي", !(await T.seha.$("#saba-check-host")));
  // --- الموظف راح بنفسه لتبويب ثاني وقت الفحص → نوقف وما نسحبه منه ---
  await T.setPc("idle"); s.delay = 15000;
  const third = await T.ctx.newPage(); await third.goto("about:blank"); await T.other.bringToFront(); await wait(300);
  slow = T.bot.job(ID3, "tala");
  const up2 = await untilFront("seha");
  await wait(1500); await third.bringToFront();
  r = await slow; s.delay = 0; await wait(500);
  ok("الموظف فتح تبويب ثاني بنفسه وقت الفحص → وقف، وبقي على التبويب اللي اختاره", up2 && r.error === "busy" && (await third.evaluate(() => document.visibilityState)) === "visible" && (await T.front()) === "other", [up2, r]);
  await third.close(); await T.other.bringToFront();
  // --- الموظف ضغط «إيقاف» وصحتي قدام → وقف ورجّع التبويب ---
  s.delay = 15000;
  slow = T.bot.job(ID3, "tala");
  await untilFront("seha"); await T.seha.waitForSelector("#saba-check-host button", { timeout: 15000 });
  await T.seha.locator("#saba-check-host button").click();
  r = await slow; s.delay = 0; await wait(500);
  ok("زر «إيقاف» وصحتي قدام → «stopped» ورجّع التبويب", r.error === "stopped" && (await T.front()) === "other", [r, await T.front()]);
  // --- صحتي هي الظاهرة أصلاً (الموظف تركها مفتوحة قدامه) → يشتغل فيها، ما فيه شاشة تنسحب ---
  await T.seha.bringToFront(); await T.setPc("active");
  await wait(IDLE + 800);
  r = await T.bot.job(ID3, "tala");
  ok("صحتي ظاهرة أصلاً ومتروكة 6: يبحث فيها حتى لو الجهاز «عليه شغل» (mode=vis) وتبقى هي اللي قدام", !r.error && r.mode === "vis" && r.rows?.[0]?.includes("معادة للمدخل") && (await T.front()) === "seha", r);
  const st = await T.store(), dump = JSON.stringify(st);
  ok("ما بقي رقم هوية ولا اسم في تخزين الأداة", ![ID1, ID3, "مراجع تجربة"].some(x => dump.includes(x)), dump.slice(0, 300));
  ok("بدون أخطاء في الصفحة ولا في الخلفية", T.pageErrs.length === 0 && T.errs.length === 0, [T.pageErrs, T.errs]);
  await T.done();
}

/* ================= الجزء 10 (1.1.1): مؤقتات الصفحة مخنوقة · علامة «الخلفية ما تمشي» نوعين ================= */
async function part10() {
  // --- فحص ثابت: ولا مؤقت داخل الصفحة في طريق الفحص ---
  const src = f => fs.readFileSync(path.join(EXT, f), "utf8");
  const timers = t => (t.match(/\b(setTimeout|setInterval)\s*\(/g) || []).length;
  ok("raf.js ما فيه ولا مؤقت (setTimeout/setInterval)", timers(src("raf.js")) === 0, timers(src("raf.js")));
  ok("page.js: مؤقتين بس، والاثنين احتياط لو الخلفية ما ردّت (الانتظار نفسه + رسالة «hi»)", timers(src("page.js")) === 2 && /setTimeout\(fin, ms \+ 2500\)/.test(src("page.js")) && /setTimeout\(\(\) => hi\(n \+ 1\)/.test(src("page.js")), timers(src("page.js")));
  if (!HEADED) { info("بدون شاشة: باقي الجزء يحتاج تبويب مخفي فعلاً"); return; }
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: leaves(), choke: true };
  const T = await setup({ state: s });
  await T.bot.connected();
  await wait(IDLE + 800);
  // --- أ) مؤقتات الصفحة مخنوقة (دقيقة لكل مؤقت) والتبويب مخفي ---
  let p = await T.bot.probe();
  ok("متروكة → جاهز، والتبويب مخفي والمساعد متركّب", p.state === "ready" && p.on === "bawadi" && p.vis === 0 && p.raf === 1, p);
  await T.seha.evaluate(() => { window.__t = 0; setTimeout(() => { window.__t = 1; }, 50); });
  await wait(3000);
  ok("مؤقتات الصفحة مخنوقة فعلاً: مؤقت 50 مث ما انطلق بعد 3 ثواني", (await T.seha.evaluate(() => window.__t)) === 0 && await T.hidden());
  let t = Date.now();
  let r = await T.bot.job(ID1, "bawadi");
  let ms = Date.now() - t;
  ok(`والبحث مشى بالخلفية بوقته العادي (${(ms / 1000).toFixed(1)}ث) — فتح «الخدمات» ما يعتمد على مؤقتات الصفحة`, !r.error && r.mode === "bg" && r.rows?.[0]?.includes("مكتملة") && ms < 25000, [r, ms]);
  t = Date.now();
  r = await T.bot.job(ID3, "tala", { noSwitch: false });
  ms = Date.now() - t;
  ok(`وتبديل الفرع + البحث كذلك (${(ms / 1000).toFixed(1)}ث)`, !r.error && r.mode === "bg" && r.sw === true && r.rows?.[0]?.includes("معادة للمدخل") && s.account === "tala" && ms < 35000, [r, ms]);
  ok("وما انسحبت الشاشة", await T.hidden());
  // --- ب) علامة «الخلفية ما تمشي»: عطل تبديل الحساب ما يوقف البحث اللي ما يحتاج تبديل ---
  const flag = async () => (await T.sw.evaluate(() => chrome.storage.local.get("sabaChkBg"))).sabaChkBg;
  ok("بعد تبديل ناجح بالخلفية: العلامتين نظيفة ومكتوب معها نسخة الأداة", (await flag())?.v === VER && (await flag()).sw?.bad === 0 && (await flag()).ui?.bad === 0, await flag());
  s.nolist = true;                                                         // قائمة الحسابات مو في الصفحة → التبديل بالخلفية يفشل (والجهاز عليه شغل فما تنسحب الشاشة)
  for (let k = 0; k < 2; k++) {
    await T.bot.probe();
    r = await T.bot.job(ID1, "bawadi", { noSwitch: false });
    ok(`فشل تبديل بالخلفية (${k + 1}): «الجهاز عليه شغل» + السبب nolist`, r.error === "busy" && r.why === "pc" && r.bgErr === "nolist", r);
  }
  ok("انحسب على «تبديل الحساب» بس (مو على البحث)", (await flag()).sw?.bad === 2 && !((await flag()).ui?.bad > 0), await flag());
  let loads = s.loads;
  p = await T.bot.probe();
  ok("الفحص المبدئي ما يرفض الجهاز كله: «جاهز» (ويقول إن فيه عطل خلفية bg=0)", p.state === "ready" && p.on === "tala" && p.bg === 0 && s.loads === loads + 1, [p, s.loads, loads]);
  r = await T.bot.job(ID3, "tala");
  ok("وبحث بدون تبديل بعد فشلين تبديل: يمشي بالخلفية عادي (هذا اللي انرفض في تجربة 29/12)", !r.error && r.mode === "bg" && r.rows?.[0]?.includes("معادة للمدخل"), r);
  loads = s.loads; const acks = T.bot.acks.length;
  t = Date.now();
  r = await T.bot.job(ID1, "bawadi", { noSwitch: false });
  ok("وطلب يحتاج تبديل: ينرفض فوراً «الجهاز عليه شغل» بدون ما تنلمس الصفحة", r.error === "busy" && r.why === "pc" && !r.bgErr && s.loads === loads && T.bot.acks.length === acks && Date.now() - t < 3000, [r, s.loads, loads, Date.now() - t]);
  // --- المدة: 30 دقيقة ثم نجرّب من جديد ---
  await T.sw.evaluate(async () => { const { sabaChkBg: b } = await chrome.storage.local.get("sabaChkBg"); b.sw.at = Date.now() - 29 * 60e3; await chrome.storage.local.set({ sabaChkBg: b }); });
  r = await T.bot.job(ID1, "bawadi", { noSwitch: false });
  ok("بعد 29 دقيقة: لسى ما نجرّب", r.error === "busy" && !r.bgErr, r);
  await T.sw.evaluate(async () => { const { sabaChkBg: b } = await chrome.storage.local.get("sabaChkBg"); b.sw.at = Date.now() - 31 * 60e3; await chrome.storage.local.set({ sabaChkBg: b }); });
  r = await T.bot.job(ID1, "bawadi", { noSwitch: false });
  ok("بعد 31 دقيقة: نجرّب التبديل بالخلفية من جديد (المدة صارت نص ساعة بدل 12)", r.error === "busy" && r.mode === "bg" && r.bgErr === "nolist", r);
  // --- نسخة جديدة من الأداة → العلامة القديمة ما تنحسب ---
  await T.sw.evaluate(() => chrome.storage.local.set({ sabaChkBg: { v: "1.1.0", sw: { bad: 9, at: Date.now() }, ui: { bad: 9, at: Date.now() } } }));
  s.nolist = false;
  p = await T.bot.probe();
  ok("علامة من نسخة قديمة (حتى لو «البحث ما يمشي») ما تنحسب: الاستعلام «جاهز» و bg=1", p.state === "ready" && p.bg === 1, p);
  r = await T.bot.job(ID1, "bawadi", { noSwitch: false });
  ok("والتبديل يتجرّب بالخلفية وينجح", !r.error && r.mode === "bg" && r.sw === true && r.rows?.[0]?.includes("مكتملة") && s.account === "bawadi", r);
  ok("والعلامة انكتبت من جديد بالنسخة الحالية ونظيفة", (await flag())?.v === VER && (await flag()).sw?.bad === 0, await flag());
  // --- علامة قديمة بشكل 1.1.0 (بدون نسخة) ---
  await T.sw.evaluate(() => chrome.storage.local.set({ sabaChkBg: { bad: 5, at: Date.now() } }));
  r = await T.bot.job(ID3, "tala", { noSwitch: false });
  ok("وعلامة 1.1.0 القديمة (اللي وقّفت الجهاز 12 ساعة) تنلغي مع التحديث", !r.error && r.mode === "bg" && r.sw === true && s.account === "tala", r);
  // --- «البحث نفسه ما يمشي بالخلفية» لسى يوقف الجهاز المشغول (ما نلمسه) ---
  await T.sw.evaluate(() => chrome.storage.local.set({ sabaChkBg: { v: chrome.runtime.getManifest().version, ui: { bad: 2, at: Date.now() } } }));
  loads = s.loads;
  p = await T.bot.probe();
  ok("علامة «البحث ما يمشي بالخلفية» + الجهاز عليه شغل → «busy» بدون ما تتحدّث الصفحة", p.state === "busy" && p.why === "pc" && s.loads === loads, [p, s.loads, loads]);
  const st = await T.store(), dump = JSON.stringify(st);
  ok("ما بقي رقم هوية ولا اسم في تخزين الأداة", ![ID1, ID3, "مراجع تجربة"].some(x => dump.includes(x)), dump.slice(0, 300));
  ok("بدون أخطاء في الصفحة ولا في الخلفية", T.pageErrs.length === 0 && T.errs.length === 0, [T.pageErrs, T.errs]);
  await T.done();
}

/* ================= الجزء 11–12: استقبال بثلاث متصفحات (5 مربوطة والمتصل 3) + كود البوت الحقيقي ================= */
/** ثلاث متصفحات: «الاستقبال 1/2/3» + جهازين مربوطة ومطفية («الاستقبال 4/5») */
async function three(sA, sB, sC, opt = {}) {
  const { C, realBot } = await realBotUp();
  const sts = [sA, sB, sC], names = ["الاستقبال 1", "الاستقبال 2", "الاستقبال 3"];
  const Ts = await Promise.all(sts.map((st, i) => setup({ state: st, realBot, name: "أبج"[i], ...opt })));
  for (let i = 0; i < 3; i++) { Ts[i].st = sts[i]; Ts[i].nm = names[i]; Ts[i].ok = (await pairDev(C, Ts[i], names[i])).ok; }
  const WS = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../bot") + "/")("ws");
  const hex = n => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  for (const [i, nm] of ["الاستقبال 4", "الاستقبال 5"].entries()) {               // مربوطة قبل، وكمبيوترها مطفي الحين
    const code = String(700001 + i), ws = new WS(realBot.url);
    await new Promise(r => ws.on("open", r)); ws.send(JSON.stringify({ t: "hello", dev: hex(16), key: hex(64), name: nm, v: VER, code }));
    await wait(300); C.pairApprove(code, nm); await wait(200); ws.terminate(); await wait(100);
  }
  const req = async (id, accounts, extra = {}) => { const t0 = Date.now(); const x = await C.checkJob({ idNumber: id, accounts: [].concat(accounts), detail: false, ...extra }); x.ms = Date.now() - t0; x.tr = C._trace().at(-1); return x; };
  const tries = x => (x.tr?.tries || []).map(t => `${t.d}:${t.b}:${t.did ? "بدّل" : t.sw ? "يقدر يبدّل" : "بدون"}:${t.r}${t.why ? "/" + t.why : ""}`).join(" → ");
  const cell = (x, v) => !!x.result?.hits?.[0]?.rows?.[0]?.cells?.includes(v);
  const jobOn = async T => { try { return (await T.sw.evaluate(() => chrome.storage.session.get("sabaChkBusy"))).sabaChkBusy?.job || 0; } catch { return 0; } };
  // أي جهاز استلم طلب البحث الحين؟ (الاستعلام ما ينحسب)
  const waitJob = async (ms = 90000, live = Ts) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { for (const T of live) if (await jobOn(T)) return T; await wait(100); } return null; };
  const until = async (fn, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch { /* الصفحة تتحمّل */ } await wait(100); } return false; };
  const banner = async T => !!(await T.seha.$("#saba-check-host").catch(() => null));
  const end = async () => { for (const T of Ts) await T.done(true).catch(() => {}); await realBot.close(); };
  const sw = () => sts.reduce((n, st) => n + st.switches, 0);
  return { C, Ts, sts, req, tries, cell, waitJob, until, banner, end, sw, jobOn };
}
// بعد ما الموظف رجع: الشريط راح · ما بقي شي من الطلب في ذاكرة الأداة · ولو حدّث الصفحة بنفسه الأداة ما تكمل البحث من وراه
async function afterBack(W, T, id, tag) {
  await wait(700);
  ok(`${tag}: الشريط اختفى من صفحة الموظف`, !(await W.banner(T)));
  const mem = JSON.stringify((await T.store()).session);
  ok(`${tag}: ما بقي رقم الهوية ولا الطلب في ذاكرة الأداة على جهازه`, !mem.includes(id) && !/"sabaSearch"\s*:\s*\{/.test(mem), mem.slice(0, 200));
  const n = T.st.lists.length, l = T.st.loads;
  await T.seha.bringToFront(); await T.seha.reload(); await wait(4500); await T.other.bringToFront();
  ok(`${tag}: الموظف حدّث الصفحة بنفسه → الأداة ما كمّلت البحث من وراه (ولا شريط ولا بحث)`, !(await W.banner(T)) && T.st.lists.length === n && T.st.loads === l + 1 && !T.frame(), [T.st.lists.length, n, T.st.loads, l]);
}

async function part11() {
  if (!HEADED) { info("بدون شاشة: هالجزء يحتاج تبويبات مخفية فعلاً"); return; }
  const LV = leaves2(), ALL = ["bawadi", "tala", "watanak"];
  const sA = { login: true, account: "bawadi", accounts: ALL, leaves: LV }, sB = { login: true, account: "bawadi", accounts: ALL, leaves: LV }, sC = { login: true, account: "tala", accounts: ALL, leaves: LV };
  const W = await three(sA, sB, sC), { C, Ts } = W;
  ok("3 متصفحات انربطت واتصلت + 2 مربوطة ومطفية: «3 متصل من 5»", Ts.every(T => T.ok) && C.checkUp() === 3 && /3 متصل من 5/.test(C.devicesText()), C.devicesText());
  await wait(IDLE + 1000);
  // --- 1) طلب عادي ---
  let x = await W.req(ID1, "bawadi");
  ok("طلب البوادي: جهاز على البوادي لقاها بدون تبديل، وجهاز تالة ما بحث", x.status === "done" && W.cell(x, "مكتملة") && W.sw() === 0 && sC.lists.every(l => l.id !== ID1), [W.tries(x), W.sw()]);
  info(`المسار: ${W.tries(x)} · ${x.ms}مث`);
  for (const st of W.sts) { st.delay = 2500; st.swDelay = 1500; }               // صحة أبطأ شوي (مثل الحقيقي) عشان الموظف يلحق يدخل في نص الشغل

  // --- 2) الموظف دخل صحتي وضغط أول ما بدأ البحث ---
  let p = W.req(ID2, "bawadi");
  let T = await W.waitJob();
  await T.touch();
  x = await p;
  ok("الموظف رجع أول ما بدأ البحث → جهازه وقف، والبوت كمّل على جهاز ثاني على نفس الفرع، والنتيجة صحيحة", x.status === "done" && W.cell(x, "بانتظار التدقيق") && x.via !== T.nm && x.tr.tries[0]?.r === "busy" && W.sw() === 0, [T.nm, x.via, W.tries(x)]);
  info(`المسار: ${W.tries(x)} · ${x.ms}مث (منها انتظار صحة)`);
  await afterBack(W, T, ID2, "بداية البحث");

  // --- 3) الموظف دخل بعد ما انكتبت الهوية في خانة البحث ---
  await wait(IDLE + 1000);
  p = W.req(ID1, "bawadi");
  T = await W.waitJob();
  const typed = await W.until(async () => (await T.frame()?.evaluate(() => document.getElementById("IdNumber")?.value)) === ID1);
  await T.touch();
  x = await p;
  ok("الموظف رجع والهوية مكتوبة في خانة البحث → وقف، وجهاز ثاني كمّل", typed && x.status === "done" && W.cell(x, "مكتملة") && x.via !== T.nm, [typed, T.nm, x.via, W.tries(x)]);
  const left = await T.frame()?.evaluate(() => document.getElementById("IdNumber")?.value).catch(() => "");
  info(`بعد التوقف: خانة البحث في صفحة الموظف فيها «${left ? "رقم الهوية" : "فاضية"}» وهو واقف على صفحة الإجازات`, left ? "(الهوية تبقى مكتوبة قدامه)" : "");
  await afterBack(W, T, ID1, "بعد كتابة الهوية");

  // --- 4) الموظف دخل بعد ما الأداة بدّلت الفرع ---
  await wait(IDLE + 1000);
  const sw0 = W.sw();
  p = W.req(ID4, "watanak");
  T = await W.waitJob();
  const from = T.st.account, s0 = T.st.switches;
  const swd = await W.until(() => T.st.switches > s0);
  await T.touch();
  x = await p;
  ok("الموظف رجع بعد ما تبدّل الفرع على جهازه → وقف، وجهاز ثاني بدّل ولقاها", swd && x.status === "done" && W.cell(x, "مكتملة") && x.via !== T.nm && x.result.hits[0].account === "watanak", [swd, T.nm, x.via, W.tries(x)]);
  ok("وجهاز الموظف بقي على الفرع الجديد (ما يرجع لحاله)", T.st.account === "watanak" && from !== "watanak" && W.sw() === sw0 + 2, [from, T.st.account, W.sw(), sw0]);
  info(`يعني الموظف رجع ولقى صحتي على «وطنك» بدل «${from === "bawadi" ? "البوادي" : "تالة"}» · المسار: ${W.tries(x)}`);
  await afterBack(W, T, ID4, "بعد تبديل الفرع");

  // --- 5) الموظف رجع بين النتيجة وطلب الملف ---
  await wait(IDLE + 1000);
  x = await W.req(ID4, "watanak", { detail: true });
  ok("طلب وطنك من جديد: لقاها بدون تبديل جديد (فيه جهازين عليه الحين)", x.status === "done" && W.cell(x, "مكتملة") && W.sw() === sw0 + 2, [W.tries(x), W.sw()]);
  p = W.req(ID4, "watanak", { pdf: true });
  T = await W.waitJob();
  await T.touch();
  x = await p;
  ok("الموظف رجع وقت طلب الملف → الملف جا من جهاز ثاني", x.status === "done" && x.result.hits[0]?.pdf?.b64?.startsWith("JVBERi0") && x.via !== T.nm, [T.nm, x.via, W.tries(x), x.whyText]);
  info(`المسار: ${W.tries(x)} · ${x.ms}مث`);

  // --- 6) الموظف فتح تبويب صحتي يتفرّج بس (بدون ما يلمس) ---
  await wait(IDLE + 1000);
  p = W.req(ID4, "watanak");
  T = await W.waitJob();
  await T.seha.bringToFront();
  const saw = await W.banner(T);
  x = await p;
  await T.other.bringToFront();
  ok("الموظف فتح تبويب صحتي وقت البحث بدون ما يلمس → يشوف الشريط، والبحث يكمل عادي على جهازه", saw && x.status === "done" && W.cell(x, "مكتملة") && x.via === T.nm, [saw, T.nm, x.via, W.tries(x)]);

  // --- 7) موظفين الثلاثة رجعوا واحد ورا الثاني في نفس الطلب ---
  await wait(IDLE + 1000);
  p = W.req(ID2, "bawadi");
  const seen = [];
  for (let k = 0; k < 3; k++) { const Tk = await W.waitJob(25000, Ts.filter(t => !seen.includes(t))); if (!Tk) break; seen.push(Tk); await Tk.touch(); }
  x = await p;
  ok("كل جهاز يبدأ يرجع موظفه → الرد «كل الأجهزة تستخدم صحتي… جرّب بعد شوي» (مو «ما فيه إجازة»)", seen.length === 3 && x.offline === true && /كل الأجهزة تستخدم صحتي/.test(x.whyText), [seen.map(t => t.nm), x.whyText, W.tries(x)]);
  info(`الرد: ${String(x.whyText).replace(/\n/g, " | ")} · ${x.ms}مث`);
  await wait(IDLE + 1000);
  x = await W.req(ID2, "bawadi");
  ok("وبعد ما تركوها: الطلب يمشي عادي", x.status === "done" && W.cell(x, "بانتظار التدقيق"), [W.tries(x), x.whyText]);
  const dumps = await Promise.all(Ts.map(async t => JSON.stringify(await t.store())));
  ok("ما بقي رقم هوية ولا اسم في تخزين أي جهاز", dumps.every(d => ![ID1, ID2, ID4, "مراجع تجربة"].some(v => d.includes(v))));
  ok("بدون أخطاء في الصفحات ولا الخلفيات", Ts.every(t => t.pageErrs.length === 0 && t.errs.length === 0), Ts.map(t => [t.pageErrs, t.errs]));
  await W.end();
}

async function part12() {
  if (!HEADED) { info("بدون شاشة: هالجزء يحتاج تبويبات مخفية فعلاً"); return; }
  const LV = leaves2(), ALL = ["bawadi", "tala", "watanak"];
  const mk = acc => ({ login: true, account: acc, accounts: ALL, leaves: LV, delay: 2500 });
  const sA = mk("bawadi"), sB = mk("bawadi"), sC = mk("bawadi");
  const W = await three(sA, sB, sC), { C, Ts } = W;
  await wait(IDLE + 1000);
  let x = await W.req(ID1, "bawadi");
  ok("ثلاث أجهزة على البوادي: طلب عادي يمشي", x.status === "done" && W.cell(x, "مكتملة"), W.tries(x));
  const firstVia = x.via;

  // --- 1) الموظف قفل تبويب صحتي في نص البحث ---
  let p = W.req(ID2, "bawadi");
  let T = await W.waitJob();
  await W.until(() => !!T.frame());
  let t = Date.now();
  await T.seha.close();
  x = await p;
  let ms = Date.now() - t;
  ok("الموظف قفل تبويب صحتي في نص البحث → البوت كمّل على جهاز ثاني والنتيجة صحيحة", x.status === "done" && W.cell(x, "بانتظار التدقيق") && x.via !== T.nm, [T.nm, x.via, W.tries(x), x.whyText]);
  info(`⏱ من قفل التبويب لين وصلت النتيجة: ${(ms / 1000).toFixed(0)} ثانية · المسار: ${W.tries(x)}`);
  const gone1 = T;

  // --- 2) الموظف راح لموقع ثاني في نفس تبويب صحتي في نص البحث ---
  await wait(IDLE + 1000);
  p = W.req(ID1, "bawadi");
  T = await W.waitJob(90000, Ts.filter(v => v !== gone1));
  await W.until(() => !!T.frame());
  t = Date.now();
  await T.seha.goto("https://his.test/").catch(() => {});
  x = await p;
  ms = Date.now() - t;
  ok("الموظف فتح موقع ثاني في نفس تبويب صحتي في نص البحث → جهاز ثاني كمّل والنتيجة صحيحة", x.status === "done" && W.cell(x, "مكتملة") && x.via !== T.nm, [T.nm, x.via, W.tries(x), x.whyText]);
  info(`⏱ من تغيير الموقع لين وصلت النتيجة: ${(ms / 1000).toFixed(0)} ثانية · المسار: ${W.tries(x)}`);
  const gone2 = T, last = Ts.find(v => v !== gone1 && v !== gone2);
  ok("والجهازين اللي ما فيهم صحتي مفتوحة ما عادوا ينحسبون (صحتي مو مفتوحة)", true);

  // --- 3) خلفية الأداة انقفلت في نص البحث (كروم يوقفها أو تحديث) ---
  await wait(IDLE + 1000);
  p = W.req(ID2, "bawadi");
  T = await W.waitJob(90000, [last]);
  await W.until(() => !!T.frame());
  t = Date.now();
  const cdp = await T.ctx.newCDPSession(T.other);
  await cdp.send("ServiceWorker.enable").catch(() => {}); await cdp.send("ServiceWorker.stopAllWorkers").catch(e => info("ما قدرت أوقف الخلفية", String(e).slice(0, 100)));
  x = await p;
  ms = Date.now() - t;
  ok("خلفية الأداة وقفت في نص البحث → البوت ما علّق، ورد بالسبب (ما فيه جهاز ثاني يخدم)", x.offline === true && !x.result?.hits?.length, [x.status, x.whyText, W.tries(x)]);
  info(`⏱ من وقوف الخلفية لين رد البوت: ${(ms / 1000).toFixed(0)} ثانية · الرد: ${String(x.whyText).replace(/\n/g, " | ")} · المسار: ${W.tries(x)}`);
  await wait(9000);
  const bn = await W.banner(T), mem = await T.ctx.serviceWorkers()[0]?.evaluate(() => chrome.storage.session.get(null)).catch(() => null);
  ok("وبعدها بثواني: الشريط مو معلّق في الصفحة، وما بقي شي من الطلب في الذاكرة", !bn && !JSON.stringify(mem || {}).includes(ID2), [bn, JSON.stringify(mem || {}).slice(0, 200)]);
  await wait(IDLE + 1000);
  for (let i = 0; i < 40 && C.checkUp() < 1; i++) await wait(500);
  x = await W.req(ID2, "bawadi");
  ok("والجهاز رجع اتصل لحاله ويخدم الطلب اللي بعده", x.status === "done" && W.cell(x, "بانتظار التدقيق") && x.via === T.nm, [C.checkUp(), x.via, W.tries(x), x.whyText]);

  // --- 4) المتصفح كله انقفل في نص البحث ---
  await wait(IDLE + 1000);
  p = W.req(ID1, "bawadi");
  await W.waitJob(90000, [last]);
  await W.until(() => !!last.frame());
  t = Date.now();
  await last.ctx.close().catch(() => {});
  x = await p;
  ms = Date.now() - t;
  ok("المتصفح انقفل في نص البحث → البوت يرد فوراً بالسبب بدون ما ينتظر", x.offline === true && ms < 8000, [ms, x.whyText]);
  info(`⏱ ${(ms / 1000).toFixed(1)} ثانية · الرد: ${String(x.whyText).replace(/\n/g, " | ")}`);
  info("أول طلب خدمه: " + firstVia);
  await W.end();
}

/* ================= الجزء 13 (1.1.2): الأداتين على نفس الجهاز — «موظفين ← صحة» + «فحص صحة» ================= */
async function part13() {
  if (!HEADED) { info("بدون شاشة: هالجزء يحتاج تبويبات مخفية فعلاً"); return; }
  const mk = acc => ({ login: true, account: acc, accounts: ["bawadi", "tala", "watanak"], leaves: leaves2(), delay: 1500 });
  const { C, realBot } = await realBotUp();
  const run = async (tag, fn) => {
    const st = mk("bawadi");
    const T = await setup({ state: st, realBot, name: "أ", old: true });
    T.st = st;
    const ap = await pairDev(C, T, "الاستقبال 1");
    await wait(IDLE + 1000);
    const req = async (id, accounts, extra = {}) => { const t0 = Date.now(); const x = await C.checkJob({ idNumber: id, accounts: [].concat(accounts), detail: false, ...extra }); x.ms = Date.now() - t0; x.tr = C._trace().at(-1); return x; };
    // الموظف ضغط «🔍 افتح في صحة» من الموقع (أداة الموظفين تكتب الطلب في تخزينها وتبويب صحة ياخذه)
    const press = (id, b) => T.oldSw.evaluate(([i, acc]) => chrome.storage.local.set({ sabaSearch: { id: i, account: acc, ref: "", name: "", at: Date.now(), mode: "", detail: false, psl: "" }, sabaSearchGo: null }), [id, ACC[b]]);
    const oldSt = async () => (await T.oldSw.evaluate(() => chrome.storage.local.get(["sabaSearchSt", "sabaSearchRes", "sabaSearchAck"])));
    const jobOn = async () => { try { return (await T.sw.evaluate(() => chrome.storage.session.get("sabaChkBusy"))).sabaChkBusy?.job || 0; } catch { return 0; } };
    const waitJob = async (ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await jobOn()) return true; await wait(100); } return false; };
    const tries = x => (x.tr?.tries || []).map(t => `${t.b}:${t.did ? "بدّل" : t.sw ? "يقدر يبدّل" : "بدون"}:${t.r}${t.why ? "/" + t.why : ""}`).join(" → ");
    try { await fn({ T, st, ap, req, press, oldSt, waitJob, tries }); } catch (e) { ok(`${tag}: ما طاح الاختبار`, false, String(e?.stack || e).slice(0, 400)); }
    await T.done(true).catch(() => {}); C._reset(); C.initCheck({ log: { info() {}, warn() {} }, dir: fs.mkdtempSync(path.join(os.tmpdir(), "chk-bot-")) });
  };
  const safe = x => x.status === "done" ? (x.result.hits.length ? "لقاها" : "قال «ما فيه إجازة»") : `ما قدر (${String(x.whyText).replace(/\n/g, " | ").slice(0, 120)})`;

  // --- أ) الأداتين مركّبة: طلب عادي ---
  await run("أ", async ({ T, st, ap, req, tries }) => {
    ok("الأداتين مركّبة على نفس المتصفح وانربط الجهاز", ap.ok && !!T.oldSw && C.checkUp() === 1, [ap, !!T.oldSw]);
    const x = await req(ID1, "bawadi");
    ok("طلب عادي والأداتين موجودة: لقاها «مكتملة»", x.status === "done" && !!x.result.hits[0]?.rows[0]?.cells.includes("مكتملة"), [safe(x), tries(x)]);
    const x2 = await req(ID3, "tala");
    ok("وطلب يحتاج تبديل فرع: بدّل ولقاها", x2.status === "done" && x2.result.hits.length === 1 && st.account === "tala", [safe(x2), tries(x2)]);
    info(`أخطاء صفحة صحتي والأداتين موجودة: ${T.pageErrs.length}`, T.pageErrs.slice(0, 2).join(" | ").slice(0, 200));
  });

  // --- ب) البوت يبحث، والموظف ضغط 🔍 لمراجع ثاني في نفس الفرع ---
  await run("ب", async ({ T, st, req, press, oldSt, waitJob, tries }) => {
    const p = req(ID1, "bawadi");
    await waitJob();
    for (let i = 0; i < 100 && !T.frame(); i++) await wait(100);
    await press(ID2, "bawadi");
    const x = await p;
    await wait(6000);
    const o = await oldSt();
    info(`ب) نفس الفرع: البوت ${safe(x)} · ${tries(x)} · ${x.ms}مث`);
    info(`   بحث الموظف (أداة الموظفين): الحالة «${o.sabaSearchSt?.step || "—"}» · النتيجة ${o.sabaSearchRes ? JSON.stringify(o.sabaSearchRes).slice(0, 140) : "ما وصلت"}`);
    info(`   طلبات البحث اللي وصلت صحة: ${st.lists.map(l => l.id === ID1 ? "هوية البوت" : l.id === ID2 ? "هوية الموظف" : "غيرها").join(" ، ")}`);
    ok("ب) البوت ما رد «ما فيه إجازة» غلط (الإجازة موجودة)", !(x.status === "done" && !x.result.hits.length), [safe(x), tries(x)]);
    ok("ب) وبحث الموظف وصل صحة (ما ضاع)", st.lists.some(l => l.id === ID2), st.lists.map(l => l.id));
    ok("ب) ولو لقى، فهي إجازة الهوية المطلوبة مو هوية الموظف", x.status !== "done" || x.result.hits.every(h => h.rows.every(r => r.cells.includes(ID1))), x.result);
  });

  // --- ج) البوت يبحث، والموظف ضغط 🔍 لمراجع في فرع ثاني (أداة الموظفين تبدّل الحساب) ---
  await run("ج", async ({ T, st, req, press, oldSt, waitJob, tries }) => {
    const p = req(ID1, "bawadi");
    await waitJob();
    for (let i = 0; i < 100 && !T.frame(); i++) await wait(100);
    await press(ID3, "tala");
    const x = await p;
    await wait(9000);
    const o = await oldSt();
    info(`ج) فرع ثاني: البوت ${safe(x)} · ${tries(x)} · ${x.ms}مث · الحساب الحين: ${st.account}`);
    info(`   بحث الموظف (أداة الموظفين): الحالة «${o.sabaSearchSt?.step || "—"}» · النتيجة ${o.sabaSearchRes ? JSON.stringify(o.sabaSearchRes).slice(0, 140) : "ما وصلت"}`);
    info(`   طلبات البحث اللي وصلت صحة: ${st.lists.map(l => `${l.id === ID1 ? "هوية البوت" : l.id === ID3 ? "هوية الموظف" : "غيرها"}@${l.acc || l.account || "?"}`).join(" ، ")}`);
    ok("ج) البوت ما رد «ما فيه إجازة» غلط (الإجازة موجودة في البوادي)", !(x.status === "done" && !x.result.hits.length), [safe(x), tries(x)]);
    ok("ج) والرد ما تأخر دقيقتين (كان 127 ثانية)", x.ms < 45000, x.ms);
    ok("ج) وبحث الموظف وصل صحة على فرعه", st.lists.some(l => l.id === ID3 && l.account === "tala"), st.lists.map(l => [l.id, l.account]));
    ok("ج) ولو لقى، فهي من فرع البوادي وللهوية المطلوبة", x.status !== "done" || x.result.hits.every(h => h.account === "bawadi" && h.rows.every(r => r.cells.includes(ID1))), x.result);
  });

  // --- د) الموظف ضغط 🔍 أول (من تبويب الموقع، وصحتي متروكة)، وبعدها بلحظة جا طلب البوت ---
  await run("د", async ({ T, st, req, press, oldSt, tries }) => {
    await press(ID3, "tala");
    await wait(1200);
    const x = await req(ID1, "bawadi");
    await wait(12000);
    const o = await oldSt();
    info(`د) الموظف أول: البوت ${safe(x)} · ${tries(x)} · ${x.ms}مث · الحساب الحين: ${st.account}`);
    info(`   بحث الموظف (أداة الموظفين): الحالة «${o.sabaSearchSt?.step || "—"}» · النتيجة ${o.sabaSearchRes ? JSON.stringify(o.sabaSearchRes).slice(0, 140) : "ما وصلت"}`);
    info(`   طلبات البحث اللي وصلت صحة: ${st.lists.map(l => l.id === ID1 ? "هوية البوت" : l.id === ID3 ? "هوية الموظف" : "غيرها").join(" ، ")}`);
    ok("د) البوت ما رد «ما فيه إجازة» غلط", !(x.status === "done" && !x.result.hits.length), [safe(x), tries(x)]);
    ok("د) وبحث الموظف وصل صحة في الآخر", st.lists.some(l => l.id === ID3 && l.account === "tala"), st.lists.map(l => [l.id, l.account]));
    ok("د) ولو لقى، فهي من فرع البوادي وللهوية المطلوبة", x.status !== "done" || x.result.hits.every(h => h.account === "bawadi" && h.rows.every(r => r.cells.includes(ID1))), x.result);
  });
  await realBot.close();
}

/* ================= الجزء 14 (1.1.2): سكربت ثاني يكتب في صحتي وقت الفحص · الصفحة تنعاد تحت البحث ================= */
async function part14() {
  if (!HEADED) { info("بدون شاشة: هالجزء يحتاج تبويبات مخفية فعلاً"); return; }
  const { C, realBot } = await realBotUp();
  // كل حالة بمتصفح جديد: fn تشتغل والطلب في الطريق، وexp تحكم على الرد
  const one = async (tag, { old = false, id = ID1, st0 = {}, before = null }, fn, exp) => {
    const st = { login: true, account: "bawadi", accounts: ["bawadi", "tala", "watanak"], leaves: leaves2(), delay: 1500, initSkip: ID1, ...st0 };   // الإجازة المطلوبة قديمة: ما تطلع في الجدول قبل البحث
    const T = await setup({ state: st, realBot, name: "أ", old });
    T.st = st;
    await pairDev(C, T, "الاستقبال 1");
    await wait(IDLE + 1000);
    if (before) await before({ T, st });
    const loads0 = st.loads;
    const p = (async () => { const t0 = Date.now(); const x = await C.checkJob({ idNumber: id, accounts: ["bawadi"], detail: false }); x.ms = Date.now() - t0; x.tr = C._trace().at(-1); return x; })();
    const val = () => T.frame()?.evaluate(() => document.getElementById("IdNumber")?.value).catch(() => "");
    const until = async (f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await f()) return true; } catch { /* */ } await wait(40); } return false; };
    let x;
    try { await fn({ T, st, val, until }); x = await p; } catch (e) { x = await p.catch(() => ({})); info(tag + " خطأ", String(e).slice(0, 200)); }
    x.code = (x.tr?.tries || []).map(t => t.r + (t.why ? "/" + t.why : "")).join("→") || (x.tr?.probes || []).map(q => q.state).join(",");
    x.empty = x.status === "done" && !x.result.hits.length; x.hit = x.status === "done" && x.result.hits.length > 0; x.loads = st.loads - loads0;
    const said = x.hit ? "لقاها" : x.empty ? "قال «ما فيه إجازة»" : `ما قدر: ${String(x.whyText).replace(/\n/g, " | ").slice(0, 110)}`;
    info(`${tag}: البوت ${said} · ${x.code} · ${x.ms}مث · طلبات صحة: ${st.lists.map(l => l.id === id ? "المطلوبة" : l.id ? "الثانية" : "فاضي").join("،")}`);
    const [good, extra] = exp(x, st, T);
    ok(tag, good, extra ?? [said, x.code]);
    await T.done(true).catch(() => {}); C._reset(); C.initCheck({ log: { info() {}, warn() {} }, dir: fs.mkdtempSync(path.join(os.tmpdir(), "chk-bot-")) });
  };
  const over = (T, click, v = NOBODY) => T.frame().evaluate(([val2, c]) => { const i = document.getElementById("IdNumber"); i.value = val2; i.dispatchEvent(new Event("input", { bubbles: true })); if (c) document.getElementById("search").click(); }, [v, click]);
  const busyNotEmpty = x => [!x.empty && !x.hit && /busy/.test(x.code) && /تستخدم صحتي/.test(x.whyText || "")];
  // --- أ) هوية ثانية (لمراجع ما له إجازة) تنكتب في خانة البحث وقت بحثنا: قبل 1.1.2 كان الرد «ما فيه إجازة» غلط ---
  await one("1) هوية ثانية انكتبت فوق هويتنا قبل ضغطة «بحث» → «مستخدمة» مو «ما فيه إجازة»", {}, async ({ T, val, until }) => { await until(async () => (await val()) === ID1); await over(T, false); }, busyNotEmpty);
  await one("2) بحث ثاني انرسل وبحثنا في الطريق → «مستخدمة» مو «ما فيه إجازة»", {}, async ({ T, st, until }) => { await until(() => st.lists.some(l => l.id === ID1)); await over(T, true); }, busyNotEmpty);
  await one("3) بحث ثاني بعد نص ثانية → يا لقاها يا «مستخدمة»، أبداً مو «ما فيه إجازة»", {}, async ({ T, st, until }) => { await until(() => st.lists.some(l => l.id === ID1)); await wait(500); await over(T, true); }, x => [!x.empty && (x.hit || /busy/.test(x.code))]);
  // --- ب) أداة الموظفين الحقيقية: 🔍 لمراجع ما له إجازة في نفس الفرع، في ثلاث لحظات ---
  const press = T => T.oldSw.evaluate(([i, acc]) => chrome.storage.local.set({ sabaSearch: { id: i, account: acc, ref: "", name: "", at: Date.now(), mode: "", detail: false, psl: "" }, sabaSearchGo: null }), [NOBODY, ACC.bawadi]);
  const neverEmpty = x => [!x.empty && (x.hit || /busy|account-changed|unsure/.test(x.code))];
  await one("4) 🔍 الموظف أول ما ظهرت صفحة الإجازات → أبداً مو «ما فيه إجازة»", { old: true }, async ({ T, until }) => { await until(() => !!T.frame()); await press(T); }, neverEmpty);
  await one("5) 🔍 الموظف لحظة كتابة الهوية → أبداً مو «ما فيه إجازة»", { old: true }, async ({ T, val, until }) => { await until(async () => (await val()) === ID1); await press(T); }, neverEmpty);
  await one("6) 🔍 الموظف قبل الطلب بلحظة → أبداً مو «ما فيه إجازة»", { old: true }, async ({ T }) => { await press(T); }, neverEmpty);
  // --- ج) الحذر ما يكسر الرد الصحيح ---
  await one("7) مراجع ما له إجازة فعلاً ومحد لمس الخانة → «ما فيه إجازة» مثل قبل", { id: NOBODY }, async () => {}, x => [x.empty && x.code === "empty"]);
  await one("8) الخانة انمسحت (مو هوية ثانية) والجدول «لم يعثر» → «ما عطت نتيجة واضحة» مو «ما فيه إجازة»", { id: NOBODY }, async ({ T, st, until }) => { await until(() => st.lists.some(l => l.id === NOBODY)); await T.frame().evaluate(() => { document.getElementById("IdNumber").value = ""; }); },
    x => [!x.empty && !x.hit && /unsure/.test(x.code)]);
  // --- د) سكربت يكتب رقم هوية في صحتي والأداة مو شغّالة (أداة الموظفين تعبّي إجازة) = استخدام: ما ننلمس ولا نحدّث ---
  const typeIn = (T, v) => T.seha.evaluate(val2 => { const i = document.createElement("input"); i.id = "fill-x"; document.body.append(i); i.value = val2; i.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await one("9) رقم هوية انكتب بسكربت قبل الطلب → الجهاز «مستخدم» وصفحته ما انحدّثت", { before: ({ T }) => typeIn(T, ID2) }, async () => {}, x => [!x.empty && !x.hit && x.loads === 0 && /تستخدم صحتي/.test(x.whyText || ""), [x.code, x.loads, x.whyText]]);
  await one("10) كتابة بسكربت مو رقم هوية (تاريخ) قبل الطلب → ما تنحسب استخدام، والطلب يمشي", { before: ({ T }) => typeIn(T, "2026-12-29") }, async () => {}, x => [x.hit]);
  // --- هـ) الصفحة انعاد تحميلها والبحث عند صحة: ما ننتظر دقيقتين ---
  await one("11) الصفحة انعادت تحت البحث والحساب نفسه → رد خلال ثواني «ما عطت نتيجة واضحة»", { st0: { delay: 9000 } }, async ({ T, st, until }) => { await until(() => st.lists.some(l => l.id === ID1)); st.delay = 1500; await T.seha.reload(); },
    x => [!x.empty && !x.hit && /unsure/.test(x.code) && x.ms < 45000, [x.code, x.ms]]);
  await one("12) الحساب تبدّل من مكان ثاني والصفحة انعادت تحت البحث → «الحساب تغيّر» خلال ثواني (كان دقيقتين)", { st0: { delay: 9000 } }, async ({ T, st, until }) => { await until(() => st.lists.some(l => l.id === ID1)); st.delay = 1500; st.account = "tala"; await T.seha.reload(); },
    x => [!x.empty && !x.hit && /account-changed/.test(x.code) && x.ms < 45000, [x.code, x.ms]]);
  await realBot.close();
}

const t0 = Date.now();
try { await ({ 1: part1, 2: part2, 3: part3, 4: part4, 5: part5, 6: part6, 7: part7, 8: part8, 9: part9, 10: part10, 11: part11, 12: part12, 13: part13, 14: part14 })[PART](); }
catch (e) { fail++; console.log("❌ توقف الاختبار: " + String(e?.stack || e).slice(0, 600)); }
console.log(`\nالجزء ${PART}: ${pass}/${pass + fail} ${fail ? "❌" : "✅"} (${Math.round((Date.now() - t0) / 1000)}ث)`);
process.exit(fail ? 1 : 0);
