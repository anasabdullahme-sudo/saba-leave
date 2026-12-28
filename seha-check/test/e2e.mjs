// تجربة «سابا — فحص صحة» في كروم حقيقي: صحة وهمية + بوت وهمي، بدون نت. الأسماء والأرقام كلها وهمية.
// التشغيل (كل جزء لحاله، وتمشي مع بعض):  PART=1 xvfb-run -a node seha-check/test/e2e.mjs   ·   PART=2 …   ·   PART=3 …   ·   PART=4 …
// الأجزاء 1–3 ببوت وهمي. الجزء 4 بكود البوت الحقيقي (bot/sehacheck.js): الأداة الحقيقية ↔ البوت الحقيقي ↔ صحة وهمية.
// بشاشة (xvfb) عشان تبويب صحة يكون مخفي فعلاً ومؤقتاته مخنوقة مثل جهاز الموظف — بدون شاشة يشتغل بس ما يختبر هالنقطة.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fakeSeha, fakeBot } from "./fake.mjs";
const require = createRequire(import.meta.url);
const pw = require("playwright"), { chromium } = pw;
const EXT = process.env.EXT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");   // EXT_DIR = مجلد ملف التثبيت بعد فك الضغط (نجرّب نفس اللي ينثبّت)
const PART = String(process.env.PART || "1");
const HEADED = !!process.env.DISPLAY;
const IDLE = 6000;                                           // في الاختبار «متروكة» = 6 ثواني (الحقيقي 6 دقايق)
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const ID1 = "1000000011", ID2 = "1000000022", ID3 = "2000000033", NOBODY = "1000000099";
const L = (id, sid, status, psl, name = "مراجع تجربة") => ({ id, sid, status, psl, name, date: "2026-12-20", from: "2026-12-20", to: "2026-12-22", days: "3" });

async function setup({ state, paired = true, idle = IDLE, realBot = null }) {
  const bot = realBot || await fakeBot({ paired });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chk-e2e-"));
  const ctx = await chromium.launchPersistentContext(dir, { channel: "chromium", headless: !HEADED, viewport: { width: 1200, height: 800 },
    ignoreDefaultArgs: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],   // نبغى خنق التبويب المخفي الحقيقي
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-background-networking",
      "--no-proxy-server", "--host-resolver-rules=MAP * 127.0.0.1",                                      // ولا طلب يطلع للنت
      "--enable-features=IntensiveWakeUpThrottling:grace_period_seconds/4"] });                           // أقسى خنق للتبويب المخفي يبدأ بعد 4 ثواني (الحقيقي 5 دقايق)
  await ctx.route("**/*", fakeSeha(state));
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 20000 });
  const errs = []; sw.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text()); });
  await sw.evaluate(async ([url, idleMs]) => { await chrome.storage.local.set({ sabaChkUrl: url, sabaChkIdleMs: idleMs, sabaChkName: "جهاز تجربة" }); }, [bot.url, idle]);
  const id = new URL(sw.url()).host;
  const seha = await ctx.newPage();
  const pageErrs = []; seha.on("pageerror", e => pageErrs.push(String(e)));
  await seha.goto("https://www.seha.sa/#/dashboard");
  // مكتبة الاختبار تخلّي كل تبويب «ظاهر» دايم — نطفّي هذا عشان تبويب صحة يصير مخفي فعلاً لما الموظف يروح لتبويب ثاني
  const unfocus = () => { try { (seha._connection?.toImpl || pw._toImpl)?.(seha)?.delegate?._mainFrameSession?._client?.send("Emulation.setFocusEmulationEnabled", { enabled: false }).catch(() => {}); } catch { /* */ } };
  const keep = HEADED ? setInterval(unfocus, 400) : 0; unfocus();
  const other = await ctx.newPage(); await other.goto("about:blank"); await other.bringToFront();        // تبويب صحة بالخلفية (الموظف في صفحة ثانية)
  await sw.evaluate(() => new Promise(r => { chrome.storage.local.get("sabaChkSt", d => r(d)); }));
  const popup = async () => { const p = await ctx.newPage(); await p.goto(`chrome-extension://${id}/popup.html`); await wait(400); const t = await p.evaluate(() => document.body.innerText); await p.close(); await other.bringToFront(); return t; };
  const store = () => sw.evaluate(async () => ({ local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null) }));
  const useAt = async () => (await sw.evaluate(() => chrome.storage.local.get("sabaChkUseAt"))).sabaChkUseAt || 0;
  const frame = () => seha.frames().find(f => /sickleave\.seha\.sa/.test(f.url()));
  const done = async () => { clearInterval(keep); await ctx.close(); await bot.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  const hidden = async () => (await seha.evaluate(() => document.visibilityState)) === "hidden";
  const touch = async (x = 300, y = 300) => { await seha.bringToFront(); await seha.mouse.click(x, y); await wait(300); await other.bringToFront(); await wait(200); };   // الموظف رجع لصحتي وضغط
  return { bot, ctx, sw, seha, other, popup, store, useAt, frame, errs, pageErrs, done, id, hidden, touch };
}
const leaves = () => ({ bawadi: [L(ID2, 77002, "بانتظار التدقيق", "PSL22"), L(ID1, 77001, "مكتملة", "PSL11")], tala: [L(ID3, 88003, "معادة للمدخل", "PSL33")], watanak: [] });

/* ================= الجزء 1: قاعدة الـ6 دقايق + التحديث أول + البحث + الملف ================= */
async function part1() {
  const s = { login: true, account: "bawadi", accounts: ["bawadi", "tala"], leaves: leaves() };
  const T = await setup({ state: s });
  await T.bot.connected();
  ok("الأداة اتصلت بالبوت وعرّفت نفسها (معرّف + مفتاح + اسم + إصدار)", /^[a-f0-9]{16}$/.test(T.bot.hello.dev) && /^[a-f0-9]{64}$/.test(T.bot.hello.key) && T.bot.hello.name === "جهاز تجربة" && T.bot.hello.v === "1.0.0", T.bot.hello);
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
  if (HEADED) ok("ما انسحبت الشاشة لتبويب صحة", await T.hidden());
  // --- بحث بدون تبديل + تفاصيل ---
  loads = s.loads;
  let r = await T.bot.job(ID1, "bawadi", { detail: true });
  ok("البحث: لقى صف الهوية بس (مو باقي الجدول)", !r.error && r.rows?.length === 1 && r.rows[0].includes(ID1) && r.rows[0].includes("مكتملة") && r.headers.includes("حالة الطلب"), r);
  ok("قرأ تفاصيل الإجازة (تواريخها) من 👁", /\[2026-12-20\]/.test(r.details?.[0]?.text || "") && s.shows === 1, r.details);
  ok("البحث انكتب بالهوية الصحيحة وعلى حساب البوادي", s.lists.some(x => x.id === ID1 && x.account === "bawadi"), s.lists);
  ok("بدون تبديل حساب وبدون تحديث ثاني", s.switches === 0 && s.loads === loads, [s.switches, s.loads, loads]);
  ok("البوت استلم «ack» لما قبلت الأداة الطلب", T.bot.acks.length === 1, T.bot.acks);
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
  // --- ما يبقى شي في التخزين ---
  const st = await T.store(), dump = JSON.stringify(st);
  ok("بعد الرد: ما بقي رقم هوية ولا اسم ولا ملف في تخزين الأداة", ![ID1, ID2, NOBODY, "مراجع تجربة", "JVBERi0"].some(x => dump.includes(x)), dump.slice(0, 300));
  ok("القرص ما انكتب فيه إلا الإعدادات وآخر استخدام", Object.keys(st.local).sort().join() === "sabaChkDev,sabaChkIdleMs,sabaChkLast,sabaChkName,sabaChkSt,sabaChkUrl,sabaChkUseAt", Object.keys(st.local));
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
  // --- تبديل ثم بحث، ويبقى على الفرع الجديد ---
  s.noperm = 1;                                                            // صحة تقول «لا تملك الصلاحيات» مرة بعد التبديل (مثل الحقيقي)
  const loads2 = s.loads;
  r = await T.bot.job(ID3, "tala", { noSwitch: false, detail: true });
  ok("بدّل لتالة وبحث ولقى الإجازة", !r.error && r.rows?.length === 1 && r.rows[0].includes(ID3) && r.rows[0].includes("معادة للمدخل"), r);
  ok("البحث انكتب على حساب تالة (مو البوادي)", s.lists.some(x => x.id === ID3 && x.account === "tala") && !s.lists.some(x => x.id === ID3 && x.account === "bawadi"), s.lists);
  ok("تبديل واحد، وبقي على تالة (ما رجّع الحساب)", s.switches === 1 && s.account === "tala", [s.switches, s.account]);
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
  await T.seha.evaluate(() => { document.getElementById("sl").click(); });
  await wait(IDLE + 1200);
  let p = await T.bot.probe();
  ok("متروكة 6: تتحدّث وترد جاهز", p.state === "ready" && p.on === "bawadi", p);
  await T.frame().evaluate(() => { location.href = "/SickLeave/Create"; }); await wait(1500);
  const half = () => T.frame().evaluate(() => document.getElementById("half")?.value);
  let r = await T.bot.job(ID3, "tala", { noSwitch: false });
  ok("نموذج إجازة مفتوح + طلب يحتاج تبديل فرع → «form-open» وما بدّل الحساب", r.error === "form-open" && s.switches === 0 && s.account === "bawadi" && (await half()) === "نص معبّى", [r, s.switches]);
  r = await T.bot.job(ID1, "bawadi");
  ok("نموذج مفتوح + بحث على نفس الفرع → «form-open» وما طلع من النموذج", r.error === "form-open" && /SickLeave\/Create/.test(T.frame().url()) && (await half()) === "نص معبّى", [r, T.frame()?.url()]);
  ok("وما انكتب أي بحث في صحة", s.lists.every(x => x.id !== ID1 && x.id !== ID3), s.lists);
  // --- زر الإيقاف ---
  await T.seha.evaluate(() => { document.getElementById("sl").click(); }); await wait(800);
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
  ok("«اربط» → الجهاز انربط واتصل", ap.ok && C.checkUp() === 1 && /الاستقبال 1 — متصل \(1\.0\.0\)/.test(C.devicesText()) && /متصل ببوت سابا — الاستقبال 1/.test(await T.popup()), C.devicesText());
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

const t0 = Date.now();
try { await ({ 1: part1, 2: part2, 3: part3, 4: part4 })[PART](); }
catch (e) { fail++; console.log("❌ توقف الاختبار: " + String(e?.stack || e).slice(0, 600)); }
console.log(`\nالجزء ${PART}: ${pass}/${pass + fail} ${fail ? "❌" : "✅"} (${Math.round((Date.now() - t0) / 1000)}ث)`);
process.exit(fail ? 1 : 0);
