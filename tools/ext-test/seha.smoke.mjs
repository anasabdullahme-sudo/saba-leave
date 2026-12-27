// (1.20.0) تجربة لوحة الأداة داخل صفحة صحة وهمية (jsdom): وش تعرض في كل حالة للقائمة.
// التشغيل: JSDOM_DIR=/tmp/jt node tools/ext-test/seha.smoke.mjs seha-extension
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire((process.env.JSDOM_DIR || process.cwd()) + "/");   // يحتاج jsdom: mkdir /tmp/jt && cd /tmp/jt && npm i jsdom ثم JSDOM_DIR=/tmp/jt
const { JSDOM, VirtualConsole } = require("jsdom");
const dir = process.argv[2];
const src = readFileSync(dir + "/seha.js", "utf8");
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗"} ${name}${cond ? "" : "  ← " + extra}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function panel(local, { after } = {}) {
  const errs = [];
  const vc = new VirtualConsole(); vc.on("jsdomError", e => errs.push(String(e?.detail || e?.message || e)));
  const dom = new JSDOM(`<!doctype html><html><head><title>صحة</title></head><body><div id="app"></div></body></html>`, { url: "https://www.seha.sa/#/Dashboard", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window, sent = [], changed = [];
  const area = { ...local };
  w.chrome = { runtime: { id: "x", getManifest: () => ({ version: "1.20.0" }), sendMessage: (m, cb) => { sent.push(m); cb?.({}); return Promise.resolve({}); }, onMessage: { addListener() {} }, getURL: u => "chrome-extension://x/" + u, lastError: null },
    storage: { local: { get: (k, cb) => { const o = k == null ? { ...area } : Object.fromEntries([].concat(k).filter(x => x in area).map(x => [x, area[x]])); cb?.(o); return Promise.resolve(o); },
        set: (o, cb) => { const ch = {}; for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: area[k], newValue: v }; area[k] = v; } cb?.(); changed.forEach(f => f(ch, "local")); return Promise.resolve(); },
        remove: (k, cb) => { for (const x of [].concat(k)) delete area[x]; cb?.(); return Promise.resolve(); } },
      onChanged: { addListener: f => changed.push(f) } } };
  w.matchMedia ||= () => ({ matches: false, addEventListener() {}, addListener() {} });
  if (!("innerText" in w.HTMLElement.prototype)) Object.defineProperty(w.HTMLElement.prototype, "innerText", { get() { return this.textContent; }, set(v) { this.textContent = v; }, configurable: true });
  w.addEventListener("error", e => errs.push("page: " + (e.error?.stack || e.message).split("\n").slice(0, 2).join(" ")));
  try { w.eval(readFileSync(dir + "/font.js", "utf8")); w.eval(src + "\n//# sourceURL=seha.js"); } catch (e) { errs.push("load: " + String(e.stack).split("\n").slice(0, 3).join(" ")); }
  await wait(60);
  const host = [...w.document.documentElement.children].find(el => el.shadowRoot) || [...w.document.querySelectorAll("*")].find(el => el.shadowRoot);
  const root = host?.shadowRoot;
  // اللوحة تبدأ مصغّرة بدون طلب → نكبّرها
  await wait(after ?? 60);                                                  // الموظف يرجع لتبويب صحة بعد شوي ويفتح اللوحة
  w.Element.prototype.setPointerCapture = () => {};   // jsdom يرفض مؤشر وهمي
  const p = root?.querySelector("#p"), hd = root?.querySelector("#hd");
  if (p?.classList.contains("min")) { hd.dispatchEvent(new w.MouseEvent("pointerdown", { bubbles: true, button: 0 })); hd.dispatchEvent(new w.MouseEvent("pointerup", { bubbles: true, button: 0 })); }
  await wait(40);
  const body = root?.querySelector("#body");
  const res = { errs, sent, text: (body?.textContent || "").replace(/\s+/g, " "), btn: root?.querySelector("#openBoard"), ver: root?.querySelector("#ver")?.textContent || "", root, w, area, set: o => w.chrome.storage.local.set(o) };
  return res;
}
const item = (id, name) => ({ id, patientName: name, type: "sick", branch: "bawadi", account: { key: "البوادي" } });
const now = Date.now();

{ // ١) ما وصلت قائمة أبداً
  const r = await panel({}, { after: 6500 });
  ok("بدون قائمة: بدون أخطاء", r.errs.length === 0, r.errs.join(" | "));
  ok("بدون قائمة: تنبيه + زر «افتح لوحة الإجازات»", /القائمة مو محدّثة/.test(r.text) && !!r.btn, r.text.slice(0, 200));
  ok("بدون قائمة: ما يكتب «ما فيه طلبات تنتظر ✓»", !/ما فيه طلبات تنتظر/.test(r.text) && /ما أقدر أتأكد/.test(r.text), r.text.slice(0, 200));
  r.btn?.dispatchEvent(new r.w.MouseEvent("click", { bubbles: true }));
  ok("الزر يرسل «افتح اللوحة» للخلفية", r.sent.some(m => m?.type === "SABA_OPEN_BOARD"), JSON.stringify(r.sent));
  r.w.close();
}
{ // ٢) قائمة قديمة فاضية (زي صورة أنس: صفر وهي قديمة)
  const r = await panel({ sabaQueue: { at: now - 24 * 60e3, items: [] } }, { after: 6500 });
  ok("قائمة قديمة فاضية: بدون أخطاء", r.errs.length === 0, r.errs.join(" | "));
  ok("قائمة قديمة فاضية: تنبيه بآخر تحديث + الزر، وبدون ✓", /القائمة مو محدّثة \(آخر تحديث/.test(r.text) && !!r.btn && !/✓/.test(r.text), r.text.slice(0, 220));
  r.w.close();
}
{ // ٣) قائمة قديمة فيها طلبات
  const r = await panel({ sabaQueue: { at: now - 5 * 60e3, items: [item("a", "مراجع أ"), item("b", "مراجع ب")] } }, { after: 6500 });
  ok("قائمة قديمة فيها طلبين: التنبيه + الزر + الطلبات تبان", /القائمة مو محدّثة/.test(r.text) && !!r.btn && /\(2\)/.test(r.text) && /تتأكد من كل طلب/.test(r.text), r.text.slice(0, 260));
  r.w.close();
}
{ // ٤) قائمة جديدة فاضية من اللوحة
  const r = await panel({ sabaQueue: { at: now, items: [] } });
  r.set({ sabaQueue: { at: Date.now(), items: [] } }); await wait(80);
  const t = (r.root.querySelector("#body").textContent || "").replace(/\s+/g, " ");
  ok("قائمة جديدة فاضية: «ما فيه طلبات تنتظر ✓» وبدون زر", /ما فيه طلبات تنتظر ✓/.test(t) && !r.root.querySelector("#openBoard"), t.slice(0, 200));
  ok("…ومكتوب المصدر لوحة الموظفين", /آخر تحديث من لوحة الموظفين/.test(t), t.slice(0, 260));
  r.w.close();
}
{ // ٥) قائمة جديدة من الاتصال المباشر
  const r = await panel({ sabaQueue: { at: now, items: [item("a", "مراجع أ")], src: "direct" }, sabaDevId: "ab3de12345" });
  r.set({ sabaQueue: { at: Date.now(), items: [item("a", "مراجع أ")], src: "direct" } }); await wait(80);
  const t = (r.root.querySelector("#body").textContent || "").replace(/\s+/g, " ");
  ok("مباشر: القائمة تبان ومكتوب «مباشر ⚡» وبدون تنبيه", /\(1\)/.test(t) && /آخر تحديث \(مباشر ⚡\)/.test(t) && !/مو محدّثة/.test(t), t.slice(0, 260));
  ok("رمز الجهاز يبان جنب الإصدار", /الإصدار 1\.20\.0 · جهاز ab3de/.test(r.ver), r.ver);
  ok("مباشر: بدون أخطاء", r.errs.length === 0, r.errs.join(" | "));
  r.w.close();
}
console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
