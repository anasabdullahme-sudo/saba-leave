// (1.20.0) تجربة الأداة في كروم حقيقي (الصفحات وهمية، بدون نت): اللوحة في صحة، زر «افتح لوحة الإجازات»، ونفس الرابط مرتين.
// التشغيل: NODE_DIR=/tmp/jt node tools/ext-test/e2e.mjs "$PWD/seha-extension"   (يحتاج /usr/bin/google-chrome)
import { createRequire } from "node:module";
const require = createRequire((process.env.NODE_DIR || process.cwd()) + "/");   // يحتاج puppeteer-core: mkdir /tmp/jt && cd /tmp/jt && npm i puppeteer-core ثم NODE_DIR=/tmp/jt
const puppeteer = require("puppeteer-core");
const EXT = process.argv[2], SITE = "https://anasabdullahme-sudo.github.io/saba-leave/";
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗"} ${name}${cond ? "" : "  ← " + extra}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: process.env.HEADFUL ? false : "new", pipe: true, enableExtensions: [EXT],
  args: ["--no-sandbox", "--disable-gpu", "--window-size=1300,900", "--no-first-run", "--proxy-server=http://127.0.0.1:9", "--disable-background-networking"] });
const swErrs = [];
const swTarget = await browser.waitForTarget(t => t.type() === "service_worker" && t.url().endsWith("/bg.js"), { timeout: 20000 });
const sw = await swTarget.worker();
sw.on("console", m => { if (m.type() === "error") swErrs.push(m.text()); });
const tabs = () => sw.evaluate(async () => (await chrome.tabs.query({})).map(t => ({ id: t.id, url: t.url || t.pendingUrl || "", pinned: t.pinned, active: t.active, win: t.windowId })));
const fake = async (page, title) => { await page.setRequestInterception(true); page.on("request", r => { if (r.isInterceptResolutionHandled()) return; r.resourceType() === "document" ? r.respond({ status: 200, contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1></body></html>` }) : r.abort(); }); };
const open = async (url, title) => { const p = await browser.newPage(); await fake(p, title); await p.goto(url, { waitUntil: "domcontentloaded" }); return p; };

ok("الخلفية اشتغلت وفيها الدوال الجديدة", await sw.evaluate(() => typeof openBoard === "function" && typeof dedupSite === "function" && typeof ensureBoard === "function"));
ok("رقم النسخة 1.20.0 والصلاحيات نفسها", await sw.evaluate(() => { const m = chrome.runtime.getManifest(); return m.version === "1.20.0" && m.permissions.slice().sort().join() === "alarms,offscreen,scripting,storage"; }));

/* ---- صحة: اللوحة العائمة ---- */
const seha = await open("https://www.seha.sa/#/Dashboard", "صحة");
await seha.bringToFront();
await wait(7000);                                               // 1.5ث يسأل + 4ث ينتظر → يعيد الرسم
const panel = () => seha.evaluate(() => { const host = [...document.documentElement.children].find(e => e.shadowRoot); const r = host?.shadowRoot; if (!r) return null;
  const hd = r.querySelector("#hd").getBoundingClientRect(), ob = r.querySelector("#openBoard")?.getBoundingClientRect();
  return { min: r.querySelector("#p").classList.contains("min"), text: r.querySelector("#body").textContent.replace(/\s+/g, " "), ver: r.querySelector("#ver")?.textContent, hd: { x: hd.left + hd.width / 2, y: hd.top + hd.height / 2 }, ob: ob && ob.width ? { x: ob.left + ob.width / 2, y: ob.top + ob.height / 2 } : null }; });
let p = await panel();
ok("الأداة ظهرت في صفحة صحة", !!p, "ما لقيت اللوحة");
if (p?.min) { await seha.mouse.click(p.hd.x, p.hd.y); await wait(400); p = await panel(); }
ok("بدون قائمة: تنبيه «القائمة مو محدّثة» وزر فتح اللوحة، وبدون «ما فيه طلبات ✓»", /القائمة مو محدّثة/.test(p.text) && !!p.ob && !/ما فيه طلبات تنتظر/.test(p.text), p.text.slice(0, 160));
ok("ما انفتح أي تبويب للموقع لحاله", !(await tabs()).some(t => t.url.startsWith(SITE)), JSON.stringify(await tabs()));
ok("سطر الإصدار", /الإصدار 1\.20\.0/.test(p.ver || ""), p.ver);
await seha.mouse.click(p.ob.x, p.ob.y); await wait(2500);
let T = await tabs(), boards = T.filter(t => /\/staff\.html/.test(t.url));
ok("الزر فتح لوحة الإجازات: تبويب واحد، بالخلفية، مو مثبّت", boards.length === 1 && !boards[0].pinned && !boards[0].active, JSON.stringify(T));
ok("والموظف بقي على صحة", (await seha.evaluate(() => document.visibilityState)) === "visible" && T.filter(t => t.active).every(t => !t.url.startsWith(SITE)), JSON.stringify(T));   // الخلفية ما تشوف رابط صحة (بدون صلاحية) — نسأل الصفحة نفسها
await wait(5500); p = await panel();
if (p?.ob) { await seha.mouse.click(p.ob.x, p.ob.y); await wait(1500); T = await tabs(); boards = T.filter(t => /\/staff\.html/.test(t.url));
  ok("ضغطة ثانية واللوحة موجودة: يوديه لها (بدون تبويب جديد)", boards.length === 1 && boards[0].active, JSON.stringify(T)); }
else ok("ضغطة ثانية: الزر موجود", false, p?.text?.slice(0, 120));

/* ---- نفس الرابط مرتين ---- */
const d1 = await open(SITE + "doctors.html", "جدول الأطباء"); await wait(7500);       // أقدم من نافذة «توّه انفتح»؟ لا — نخليه يتجاوز فحص الإغلاق الأول
const pr = await open(SITE + "prices.html", "الأسعار"); await wait(500);
T = await tabs(); const before = T.filter(t => /doctors\.html/.test(t.url)).length;
const d2 = await open(SITE + "doctors.html", "جدول الأطباء");
await wait(9000);
T = await tabs(); const docs = T.filter(t => /doctors\.html/.test(t.url));
ok("فتحت «الأطباء» مرة ثانية في نفس النافذة: يبقى واحد بس", before === 1 && docs.length === 1, JSON.stringify(T));
ok("والتبويب الباقي هو الأول وصار قدام", docs[0] && docs[0].active, JSON.stringify(docs));
ok("صفحة «الأسعار» ما انلمست", T.filter(t => /prices\.html/.test(t.url)).length === 1);
ok("صحة ما انلمست", !seha.isClosed() && (await seha.evaluate(() => !![...document.documentElement.children].find(e => e.shadowRoot))));
ok("لوحة الإجازات باقية وحدة", T.filter(t => /\/staff\.html/.test(t.url)).length === 1);
ok("الخلفية بدون أخطاء", swErrs.length === 0, swErrs.join(" | ").slice(0, 300));
console.log(`\n${pass}/${pass + fail}`);
await browser.close(); process.exit(fail ? 1 : 0);
