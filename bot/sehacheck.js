// (3.9.0 · 3.9.1) «فحص صحة» من أجهزة الاستقبال — خط مباشر (WebSocket) بين البوت وأداة «سابا — فحص صحة» (مجلد seha-check). صفر Firebase.
//  • كل جهاز له معرّف ومفتاح خاص فيه. الربط مرة وحدة: الأداة تعرض رقم من 6 خانات وأنس يرسل للبوت «اربط 123456».
//    المحفوظ عند البوت بصمة المفتاح بس (مو المفتاح)، وما فيه كلمة سر مشتركة ولا شي ينكتب في المستودع.
//  • الطلب: (1) «probe» لكل الأجهزة — الجهاز اللي صحتي متروكة فيه أكثر من 6 دقايق يحدّث صفحته ويرد: مسجل دخول؟ وعلى أي فرع؟
//           الجهاز المستخدم يرد «busy» وما يلمس صفحته أبداً (القاعدة مطبّقة في الأداة نفسها، مو هنا بس).
//           (2) جهاز على نفس الفرع يبحث بدون تبديل. ما فيه → جهاز واحد يبدّل الفرع ويبحث ويبقى عليه.
//  • النتيجة بنفس شكل خط كمبيوتر البيت القديم (sehalink.linkJob) عشان باقي البوت ما يتغيّر.
//  • ما ينحفظ على القرص إلا سجل الأجهزة (بدون أي بيانات مراجعين). ملف الإجازة يمر في الذاكرة بس.
// (3.9.1) بعد تجربة 28/12 على صحة الحقيقية: قوايم صحة ما تنفتح والتبويب مخفي. الأداة 1.1.0 تجرّب بالخلفية (بمساعد)، ولو ما مشت تجيب صحتي
//    قدام الشاشة بس لو الجهاز كله متروك. الجهاز اللي عليه شغل يرد «busy» ومعه why (pc = عليه شغل · locked = مقفول · hidden = صحتي ما ظهرت) → نص أوضح لأنس.
//    وكل محاولة تسجّل وين اشتغلت (m: bg/fg/vis) للمتابعة. وإصلاح: «آخر جهاز لقى على فرع كذا» ينلغي لو نفس الجهاز بدّل لفرع ثاني بعدها.
import crypto from "node:crypto";
import fs from "node:fs";
import nodePath from "node:path";
import { WebSocketServer } from "ws";

export const CHECK_PATH = "/seha-check";
export const ACC = {
  bawadi:   { group: "سابا الطبية",                  role: "مدخل الإجازات المرضية", key: "البوادي" },
  tala:     { group: "مجمع عيادات تالة الجبل الطبية", role: "مدخل الإجازات المرضية", key: "تالة" },
  watanak:  { group: "مجمع عيادات وطنك",             role: "مدخل الإجازات المرضية", key: "وطنك" },
  haramain: { group: "شركة سابا المتطورة المحدودة",  role: "مدخل الإجازات المرضية", key: "الحرمين" },
  sulaimaniyah: { group: "سابا الطبية",                role: "مدخل الإجازات المرضية", key: "السليمانية" },
};
const BR = { bawadi: "البوادي", tala: "تالة", watanak: "وطنك", haramain: "الحرمين", sulaimaniyah: "السليمانية" };

const DEF = { probeMs: 50e3, stagger: 500, ackMs: 20e3, jobMs: 190e3, detailMs: 310e3, pdfMs: 200e3, pairMs: 15 * 60e3, pingMs: 20e3, deadMs: 70e3, authMs: 8e3, freshMs: 90e3, goodMs: 3 * 60e3, lackMs: 6 * 3600e3, trialMs: 7 * 60e3 };
let T = { ...DEF };
let C = { log: console };
let FILE = "";
let R = { devs: {} };                 // السجل: معرّف الجهاز → { kh, name, at }
const live = new Map();               // معرّف الجهاز → الخط (معتمد ومتصل)
const pend = new Map();               // رقم الربط → { ws, dev, kh, name, at }
const waits = new Map();              // رقم الرسالة → { res, ws, … }
const fresh = new Map();              // معرّف الجهاز → { at, login, on, idle } آخر استعلام طلع فيه جاهز (صالح دقيقة ونص)
const lacks = new Map();              // معرّف الجهاز → Map(فرع → { n, at }) : الفرع مو في قائمة حسابه. بعد مرتين ما نجرّبه عليه (6 ساعات)
const TR = [];                        // آخر الطلبات للمتابعة (بدون رقم هوية ولا أي بيانات مراجع)
let wss = null, seq = 0, lastGood = null, chain = Promise.resolve(), lastTrial = null;

const cut = (v, n) => String(v ?? "").slice(0, n);
const code8 = v => cut(v, 10).replace(/[^a-z-]/gi, "");                              // كود قصير من الجهاز (حروف بس)
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const safeEq = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
const cleanName = s => String(s || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30);
const normName = s => cleanName(s).replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const send = (ws, o) => { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } } catch { /* */ } return false; };
const nameOf = dev => R.devs[dev]?.name || "جهاز";
const label = dev => "ج" + (Object.keys(R.devs).indexOf(dev) + 1);                 // اسم مختصر للمتابعة العامة (بدون اسم الجهاز)
const lackHit = (dev, b) => { const m = lacks.get(dev) || lacks.set(dev, new Map()).get(dev), x = m.get(b); m.set(b, { n: (x && Date.now() - x.at < T.lackMs ? x.n : 0) + 1, at: Date.now() }); };
const lacksB = (dev, b) => { const x = lacks.get(dev)?.get(b); return !!x && x.n >= 2 && Date.now() - x.at < T.lackMs; };
const lackList = dev => [...(lacks.get(dev) || [])].filter(([b]) => lacksB(dev, b)).map(([b]) => BR[b] || b);

export function initCheck(ctx = {}) {
  C = { ...C, ...ctx };
  const dir = ctx.dir || process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
  FILE = nodePath.join(dir, "seha-check.json");
  try { const j = JSON.parse(fs.readFileSync(FILE, "utf8")); if (j && typeof j.devs === "object") R = { devs: j.devs }; } catch { /* أول مرة */ }
}
function save() {
  try { fs.mkdirSync(nodePath.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(R)); fs.renameSync(FILE + ".tmp", FILE); }
  catch (e) { C.log.warn({ err: String(e?.message || e) }, "فحص صحة: حفظ سجل الأجهزة"); }
}

/** يربط الخط على سيرفر http الموجود. others = مسارات يمسكها أحد ثاني (خط كمبيوتر البيت) فما نقفلها */
export function attachCheck(server, { others = [] } = {}) {
  if (!wss) wss = new WebSocketServer({ noServer: true, maxPayload: 5 * 1024 * 1024 });
  server.on("upgrade", (req, sock, head) => {
    let path = "";
    try { path = new URL(req.url || "/", "http://x").pathname; } catch { /* */ }
    if (path !== CHECK_PATH) { if (!others.includes(path)) sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, ws => onConn(ws));
  });
  return true;
}
function prunePend() { for (const [code, p] of pend) if (Date.now() - p.at > T.pairMs || p.ws.readyState !== 1) { pend.delete(code); if (p.ws.readyState === 1) p.ws.close(4005, "pair-expired"); } }
function accept(ws) {
  const old = live.get(ws.dev);
  if (old && old !== ws) { try { old.close(4000, "replaced"); } catch { /* */ } }
  ws.authed = true; ws.pending = ""; live.set(ws.dev, ws); fresh.delete(ws.dev);
  send(ws, { t: "ok", name: nameOf(ws.dev) });
  C.log.info({ name: nameOf(ws.dev), v: ws.info?.v }, "فحص صحة: جهاز اتصل");
}
function onConn(ws) {
  ws.authed = false; ws.pending = ""; ws.dev = ""; ws.lastPong = Date.now();
  const authT = setTimeout(() => { if (!ws.authed && !ws.pending) ws.terminate(); }, T.authMs);
  ws.on("message", buf => {
    let m = null;
    try { m = JSON.parse(String(buf)); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "pong") { ws.lastPong = Date.now(); return; }
    if (!ws.authed) {
      if (ws.pending || m.t !== "hello") return;
      const dev = String(m.dev || ""), key = String(m.key || "");
      if (!/^[a-f0-9]{16,40}$/.test(dev) || !/^[a-f0-9]{48,128}$/.test(key)) return ws.close(4001, "auth");
      clearTimeout(authT);
      ws.dev = dev; ws.info = { v: String(m.v || "").slice(0, 12), name: cleanName(m.name) };
      const kh = sha(key), rec = R.devs[dev];
      if (rec) { if (!safeEq(rec.kh, kh)) return ws.close(4001, "auth"); return accept(ws); }
      const code = String(m.code || "");
      if (!/^\d{6}$/.test(code)) return ws.close(4002, "pair");
      prunePend();
      const same = pend.get(code);
      if (same && same.dev !== dev) { pend.delete(code); try { same.ws.close(4003, "code"); } catch { /* */ } return ws.close(4003, "code"); }   // نفس الرقم من جهازين → نرفض الاثنين (كل واحد يطلّع رقم جديد)
      if (!same && pend.size >= 20) return ws.close(4004, "full");
      if (same && same.ws !== ws) { try { same.ws.close(4000, "replaced"); } catch { /* */ } }
      pend.set(code, { ws, dev, kh, name: ws.info.name, at: Date.now() });
      ws.pending = code;
      send(ws, { t: "pair-wait" });
      return;
    }
    if (m.t === "use") { fresh.delete(ws.dev); if (lastGood?.dev === ws.dev) lastGood = null; return; }   // الموظف رجع لصحتي → الاستعلام القديم ما عاد يصلح
    const w = m.id && waits.get(m.id);
    if (!w || w.ws !== ws) return;
    if (m.t === "ack") { w.acked = true; clearTimeout(w.ackT); return; }
    if (m.t === "probe-res" || m.t === "res") done(m.id, m);
  });
  const ping = setInterval(() => {
    if (ws.readyState !== 1) return;
    if (Date.now() - ws.lastPong > T.deadMs) { ws.terminate(); return; }
    send(ws, { t: "ping" });
  }, T.pingMs);
  ws.on("close", () => {
    clearInterval(ping); clearTimeout(authT);
    if (ws.pending && pend.get(ws.pending)?.ws === ws) pend.delete(ws.pending);
    if (ws.dev && live.get(ws.dev) === ws) { live.delete(ws.dev); fresh.delete(ws.dev); C.log.info({ name: nameOf(ws.dev) }, "فحص صحة: جهاز انقطع"); }
    for (const [id, w] of waits) if (w.ws === ws) done(id, { closed: true, error: "closed" });
  });
  ws.on("error", () => {});
}
function done(id, out) { const w = waits.get(id); if (!w) return; waits.delete(id); clearTimeout(w.ackT); clearTimeout(w.allT); w.res(out); }
/** يرسل رسالة لجهاز وينتظر ردها */
function ask(ws, msg, { ms, ackMs = 0 }) {
  const id = "c" + Date.now().toString(36) + (++seq);
  return new Promise(res => {
    const w = { res, ws, acked: false };
    if (ackMs) w.ackT = setTimeout(() => { if (!w.acked) done(id, { error: "no-ack" }); }, ackMs);
    w.allT = setTimeout(() => done(id, { error: "timeout" }), ms);
    waits.set(id, w);
    if (!send(ws, { ...msg, id })) done(id, { closed: true, error: "closed" });
  });
}

/* ---------- الربط والأجهزة ---------- */
/** أنس أرسل «اربط 123456» */
export function pairApprove(code, name = "") {
  prunePend();
  const p = pend.get(String(code));
  if (!p) return { ok: false };
  pend.delete(String(code));
  const taken = new Set(Object.values(R.devs).map(d => normName(d.name)));
  let nm = cleanName(name) || p.name || "جهاز";
  for (let i = 2; taken.has(normName(nm)) && i < 60; i++) nm = `${cleanName(name) || p.name || "جهاز"} ${i}`;
  R.devs[p.dev] = { kh: p.kh, name: nm, at: Date.now() };
  save();
  accept(p.ws);
  return { ok: true, name: nm };
}
export function unpair(name) {
  const want = normName(name);
  const hit = Object.entries(R.devs).filter(([, d]) => normName(d.name) === want);
  if (hit.length !== 1) return { ok: false, n: hit.length };
  const [dev, d] = hit[0];
  delete R.devs[dev]; save(); fresh.delete(dev); lacks.delete(dev); if (lastGood?.dev === dev) lastGood = null;
  const ws = live.get(dev); if (ws) { live.delete(dev); try { ws.close(4001, "unpaired"); } catch { /* */ } }
  return { ok: true, name: d.name };
}
export const checkOn = () => Object.keys(R.devs).length > 0;          // فيه جهاز مربوط
export const checkUp = () => live.size;                                // كم جهاز متصل الحين
export const pendingCodes = () => (prunePend(), [...pend.keys()]);
export function devicesText() {
  const ds = Object.entries(R.devs);
  if (!ds.length) return "ما فيه أجهزة «فحص صحة» مربوطة.\nثبّت الأداة على الجهاز، وأرسل لي الرقم اللي تعرضه: «اربط 123456».";
  const line = ([dev, d]) => { const ws = live.get(dev), no = lackList(dev); return `${ws ? "🟢" : "⚪"} ${d.name}${ws ? ` — متصل${ws.info?.v ? ` (${ws.info.v})` : ""}` : " — غير متصل"}${no.length ? ` · بدون صلاحية: ${no.join("، ")}` : ""}`; };
  return `🖥 أجهزة «فحص صحة» (${live.size} متصل من ${ds.length}):\n${ds.map(line).join("\n")}\n\nتشوف حالتها الحين (مين مستخدم ومين على أي فرع): «جرب صحة».\nلفصل جهاز: «افصل جهاز» واسمه.`;
}

/* ---------- الطلب ---------- */
const STATE_AR = { busy: "صحتي مستخدمة فيه الحين", paused: "الأداة موقوفة فيه", notab: "صحتي مو مفتوحة فيه", nologin: "مو مسجّل دخول صحتي", timeout: "ما رد", closed: "انقطع", "no-ack": "ما رد", error: "ما قدر يحدّث الصفحة" };
// (3.9.1) «busy» لها أكثر من سبب: صحتي نفسها مستخدمة (بدون why) · الجهاز عليه شغل وما نقدر نجيب صحتي قدام (pc) · مقفول (locked) · صحتي ما ظهرت (hidden)
const BUSY_AR = { pc: "الجهاز عليه شغل الحين (ما أسحب الشاشة من الموظف)", locked: "الجهاز مقفول أو شاشته طافية", hidden: "صحتي ما ظهرت على الشاشة" };
const stateText = s => (s.state === "busy" && BUSY_AR[s.why]) || STATE_AR[s.state] || s.state;
// الجهاز جرّب بالخلفية وما مشى، وما قدر يجيب صحتي قدام (عليه شغل) → نقول الاثنين
const failText = s => s.fail === "busy" && s.failBg && /^(pc|locked)$/.test(s.failWhy) ? `ما مشت بالخلفية (${JOB_AR[s.failBg] || s.failBg}) و${s.failWhy === "locked" ? "الجهاز مقفول" : "الجهاز عليه شغل فما أسحب شاشته"}`
  : (s.fail === "busy" && BUSY_AR[s.failWhy]) || JOB_AR[s.fail] || s.fail;
function whyText(states, accounts, noperm) {
  const names = accounts.map(b => BR[b] || b).join("، ");
  if (!states.length) return "ما فيه جهاز «فحص صحة» متصل الحين.";
  const eff = s => s.state !== "ready" ? s.state : s.noperm ? "noperm" : s.fail || "ready";   // السبب الفعلي لكل جهاز: حالته من الاستعلام، ولو جاهز فمن محاولة البحث
  const effWhy = s => s.state === "busy" ? s.why || "" : s.state === "ready" && !s.noperm && s.fail === "busy" ? s.failWhy || "" : "";
  const all = re => states.every(s => re.test(eff(s)));
  if (all(/^busy$/) && states.every(s => !effWhy(s))) return "كل الأجهزة تستخدم صحتي الحين (ما ألمس صفحة ما كملت 6 دقايق متروكة) — جرّب بعد شوي.";
  if (all(/^busy$/) && states.every(s => /^(pc|locked)$/.test(effWhy(s)) && !s.failBg)) return "كل الأجهزة عليها شغل الحين أو مقفولة (ما أجيب صحتي قدام الشاشة وموظف يشتغل) — جرّب بعد شوي.";
  if (all(/^(nologin|notab|login|no-seha)$/)) return "ما فيه أحد مسجّل دخول صحتي الحين.";
  if (noperm && states.every(s => s.state === "ready" && s.noperm)) return `ما فيه أحد عنده صلاحية فرع ${names}.`;       // جهاز مستخدم/مو مسجّل ما ندري عن صلاحيته → نفصّل تحت
  return `ما قدر ولا جهاز يفحص ${names ? `(${names}) ` : ""}الحين:\n${states.map(s => `• ${s.name}: ${s.state !== "ready" ? stateText(s) : s.noperm ? "ما عنده صلاحية الفرع" : s.fail ? failText(s) : "جاهز بس ما انطلب منه"}`).join("\n")}`;
}
const JOB_AR = { busy: "الموظف رجع لصحتي", login: "مو مسجّل دخول صحتي", "form-open": "فيه إجازة مفتوحة في صحتي", noperm: "صحة قالت «لا تملك الصلاحيات»", nav: "ما لقى صفحة الإجازات", nofield: "ما لقى خانة البحث", timeout: "صحة ما ردت", stopped: "الموظف وقّف الفحص", "no-seha": "صحتي مو مفتوحة فيه", "not-on": "الحساب تغيّر", "account-changed": "الحساب تغيّر وقت البحث", captcha: "صحة طلبت «أنا لست روبوت» — يحتاج موظف يحلها", unsure: "صحة ما عطت نتيجة واضحة — أعد الطلب", nolist: "قائمة الحسابات ما انفتحت", noswitch: "الحساب ما تبدّل", nodev: "ما فيه جهاز جاهز", error: "صار خطأ في الجهاز", paused: "الأداة موقوفة فيه", closed: "انقطع", "no-ack": "ما رد" };

async function probeAll(devs, st) {
  const jobs = devs.map((ws, i) => (async () => {
    const f = fresh.get(ws.dev);
    if (f && Date.now() - f.at < T.freshMs) { st.set(ws.dev, { ...f, state: "ready", cached: true }); return; }
    if (i) await new Promise(r => setTimeout(r, i * T.stagger));               // نفرّق التحديثات عشان ما تطلع لصحة كأنها ضغط من نفس الشبكة
    const r = await ask(ws, { t: "probe", accs: ACC }, { ms: T.probeMs });
    let state = r.error ? (r.closed ? "closed" : r.error === "timeout" ? "timeout" : "error") : String(r.state || "error");
    if (state === "ready" && !r.login) state = "nologin";
    const on = state === "ready" && ACC[r.on] ? r.on : "";
    // (3.9.1) why: ليش «busy» · env: حالة الشاشة عند الجهاز (للمتابعة بس — أرقام وأكواد)
    const env = state === "ready" && r.pc !== undefined ? { vis: r.vis ? 1 : 0, pc: code8(r.pc), bg: r.bg === 0 ? 0 : 1, raf: r.raf ? 1 : 0, ngv: (/^\d{1,2}\.\d{1,2}\.\d{1,3}/.exec(String(r.ngv || "")) || [""])[0] } : null;
    const rec = { state, login: state === "ready", on, idle: Math.min(Math.max(Math.round(Number(r.idle) || 0), 0), 999999), why: state === "busy" ? code8(r.why) : "", env };
    st.set(ws.dev, rec);
    if (state === "ready") fresh.set(ws.dev, { at: Date.now(), login: true, on, idle: rec.idle, why: "", env }); else fresh.delete(ws.dev);   // اللي مو جاهز ينسأل من جديد كل طلب (يمكن سجّل دخول)
  })());
  await Promise.all(jobs);
}
async function runJob(ws, job, b, noSwitch, refresh) {
  const pdf = !!job.pdf;
  const r = await ask(ws, { t: "job", idNumber: cut(job.idNumber, 12), acc: ACC[b], accKey: b, noSwitch: !!noSwitch, refresh: !!refresh, detail: !pdf && !!job.detail, psl: cut(job.psl, 30), ...(pdf ? { pdf: true, companionId: cut(job.companionId, 12) } : {}) },
    { ms: pdf ? T.pdfMs : job.detail ? T.detailMs : T.jobMs, ackMs: T.ackMs });
  const how = { mode: code8(r.mode), bgErr: code8(r.bgErr) };                       // (3.9.1) وين اشتغل الجهاز: bg بالخلفية · fg قدام الشاشة · vis صحتي ظاهرة أصلاً — وليش الخلفية ما مشت
  if (r.error) return { error: String(r.error), why: code8(r.why), ...how };
  return {
    sw: !!r.sw, ...how,
    headers: (r.headers || []).map(h => cut(h, 60)).slice(0, 20),
    rows: (r.rows || []).slice(0, 10).map(c => ({ cells: (c || []).map(v => cut(v, 200)).slice(0, 20) })),
    details: (r.details || []).slice(0, 3).map(d => ({ text: cut(d?.text, 3500), how: cut(d?.how || d?.err, 40) })),
    ...(Number.isInteger(r.pslRow) ? { pslRow: r.pslRow } : {}),
    ...(pdf ? { pdf: r.pdf?.b64 && String(r.pdf.b64).length < 3.6e6 ? { b64: String(r.pdf.b64), size: Number(r.pdf.size) || 0 } : null, pdfErr: cut(r.pdfErr, 60), pdfSt: cut(r.pdfSt, 60) } : {}),
  };
}
async function runCheck(job, tr = {}) {
  const accounts = (job.accounts || []).filter(b => ACC[b]);
  Object.assign(tr, { at: Date.now(), acc: accounts, kind: job.pdf ? "pdf" : job.detail ? "detail" : "status", probes: [], tries: [], out: "", via: "", ms: 0 });
  TR.push(tr); if (TR.length > 12) TR.shift();
  const fin = x => { tr.ms = Date.now() - tr.at; tr.out = x.offline ? "off" : x.status === "done" ? (x.result.hits.length ? "hit" : "empty") : "err:" + (x.error || ""); tr.via = tr.tries.filter(t => t.r === "hit" || t.r === "empty").pop()?.d || ""; return x; };
  const off = (states, noperm) => fin({ offline: true, error: "chk-none", whyText: whyText(states, accounts, noperm), states });
  if (!live.size || !accounts.length) return off([]);
  const st = new Map(), tried = [], hits = [];
  let via = "", servedAny = false, sticky = "", nopermAll = true, direct = null;
  const miss = [];                                                                 // فروع ما قدر ولا جهاز يفحصها — وهي موجودة ما نقول «ما رُفعت»
  const hitOf = (b, r) => ({ account: b, headers: r.headers, rows: r.rows, details: r.details, ...(Number.isInteger(r.pslRow) ? { pslRow: r.pslRow } : {}), ...(job.pdf ? { pdf: r.pdf, pdfErr: r.pdfErr, pdfSt: r.pdfSt } : {}) });
  // ملف الإجازة بعد بحث ناجح قبل شوي على نفس الجهاز ونفس الفرع → نروح له مباشرة بدون ما نحدّث الأجهزة كلها من جديد
  if (accounts.length === 1 && lastGood && lastGood.b === accounts[0] && Date.now() - lastGood.at < T.goodMs && live.get(lastGood.dev)) {
    const t0 = Date.now(), dev0 = lastGood.dev;
    const r = await runJob(live.get(dev0), job, accounts[0], true);
    tr.tries.push({ d: label(dev0), b: accounts[0], sw: 0, direct: 1, r: r.error ? r.error.split(" ")[0] : r.rows.length ? "hit" : "empty", ms: Date.now() - t0, ...(r.mode ? { m: r.mode } : {}), ...(r.bgErr ? { bg: r.bgErr } : {}), ...(r.error && r.why ? { why: r.why } : {}) });
    if (!r.error) return fin({ status: "done", result: { tried: [accounts[0]], hits: r.rows.length ? [hitOf(accounts[0], r)] : [] }, via: nameOf(dev0) });
    lastGood = null; fresh.delete(dev0);
    const why = r.error.split(" ")[0];
    if (why !== "not-on") direct = { dev: dev0, b: accounts[0], why, failWhy: r.why || "", failBg: r.bgErr || "" };            // ما مشى → الطريق العادي (وهالجهاز ما ينعاد عليه نفس الفرع في نفس الطلب). «مو على الفرع» = تخميننا غلط بس: يتحدّث وينحسب عادي
  }
  await probeAll([...live.values()], st);
  tr.probes = [...st].map(([dev, s]) => ({ d: label(dev), state: s.state, on: s.on || "", idle: s.idle || 0, ...(s.cached ? { cached: 1 } : {}), ...(s.why ? { why: s.why } : {}), ...(s.env || {}) }));
  const states = () => [...st].map(([dev, s]) => ({ d: label(dev), name: nameOf(dev), state: s.state, why: s.why || "", fail: s.fail || "", failWhy: s.failWhy || "", failBg: s.failBg || "", noperm: !!s.noperm }));
  const usable = () => [...st].filter(([dev, s]) => s.state === "ready" && !s.dead && live.get(dev)).sort((a, b) => b[1].idle - a[1].idle);
  const DEAD = /^(busy|login|closed|no-ack|paused|stopped|no-seha|form-open|not-on|account-changed|captcha|nolist|noswitch)/;   // الجهاز يطلع من هالطلب (الحساب تغيّر تحتنا = أحد/أداة ثانية تشتغل عليه → ما نتصارع معه)
  if (direct) { const s = st.get(direct.dev); if (s) { s.fail = direct.why; s.failWhy = direct.failWhy; s.failBg = direct.failBg; s.stale = true; (s.did ||= new Set()).add(direct.b); if (DEAD.test(direct.why)) s.dead = true; } }
  if (!usable().length) return off(states());
  for (const b of accounts) {
    tried.push(b);
    let got = null, last = direct?.b === b ? direct.why : "";
    const attempt = async (dev, s, noSwitch) => {
      const t0 = Date.now(), wasStale = !!s.stale;
      (s.did ||= new Set()).add(b);                                               // كل جهاز محاولة وحدة للفرع في الطلب الواحد (بدون إعادة تلقائية)
      const r = await runJob(live.get(dev), job, b, noSwitch, wasStale);
      const code = r.error ? r.error.split(" ")[0] : r.rows.length ? "hit" : "empty";
      tr.tries.push({ d: label(dev), b, sw: noSwitch ? 0 : 1, did: r.sw ? 1 : 0, r: code, ms: Date.now() - t0, ...(r.mode ? { m: r.mode } : {}), ...(r.bgErr ? { bg: r.bgErr } : {}), ...(r.error && r.why ? { why: r.why } : {}) });
      // تبديل الحساب على جهاز ممكن يغيّره على جهاز ثاني داخل بنفس مستخدم صحة → باقي الأجهزة حالتها ما عاد تنضمن (تتحدّث قبل أي بحث عليها).
      // (لو فشل وما ندري هل ضغط التبديل ولا لا → نحسبه بدّل)
      // (3.9.1: الجهاز جرّب بالخلفية وما مشى ثم رد «busy» → نحكم بسبب محاولة الخلفية نفسها)
      const moved = !noSwitch && (r.error ? !/^(account|nolist|busy|paused|no-seha|login|form-open|captcha)$/.test(r.bgErr || code) : r.sw);
      if (moved) for (const [d2, s2] of st) if (d2 !== dev) { s2.stale = true; fresh.delete(d2); }
      // «آخر جهاز لقى على فرع كذا» يصلح بس وهو باقي على ذاك الفرع: أي تبديل (هنا أو على جهاز ثاني)، أو نفس الجهاز خدم فرع غيره → ينلغي
      if (lastGood && (moved || (lastGood.dev === dev && !r.error && lastGood.b !== b))) lastGood = null;
      if (!r.error) { got = { r, dev }; s.on = b; s.stale = false; lacks.get(dev)?.delete(b); const f = fresh.get(dev); if (f) f.on = b; return true; }
      last = r.error.split(" ")[0];
      if (last === "account") { lackHit(dev, b); (s.npFor ||= new Set()).add(b); return false; }   // الفرع مو في قائمة حسابه → ما عنده صلاحيته (الحساب ما تغيّر)
      fresh.delete(dev); s.stale = true; s.fail = last; s.failWhy = r.why || ""; s.failBg = r.bgErr || "";   // ما ندري وين وقف (ممكن بدّل الحساب وما كمّل) → يتحدّث قبل أي شي ثاني عليه
      if (DEAD.test(last)) s.dead = true;
      return false;
    };
    for (const [dev, s] of usable().filter(([, s]) => s.on === b && !s.stale && !s.did?.has(b))) if (await attempt(dev, s, true)) break;   // 1) جهاز على نفس الفرع — بدون تبديل
    if (!got) {                                                                                                   // 2) جهاز واحد يبدّل: اللي كان على الفرع (يتحدّث ويتأكد) أول، ثم اللي بدّل قبل، وبعده الأطول تركاً
      const rank = ([dev, s]) => (s.on === b ? 2 : dev === sticky ? 1 : 0);
      for (const [dev, s] of usable()) if (lacksB(dev, b)) { (s.npFor ||= new Set()).add(b); last ||= "account"; }   // عرفنا من قبل إن الفرع مو في قائمته → ما نضيّع وقت عليه
      const sw = usable().filter(([, s]) => (s.on !== b || s.stale) && !s.npFor?.has(b) && !s.did?.has(b)).sort((x, y) => rank(y) - rank(x));
      for (const [dev, s] of sw) if (await attempt(dev, s, false)) { if (got.r.sw) sticky = dev; break; }
    }
    if (!got) { miss.push({ b, why: last || "nodev" }); if (last !== "account") nopermAll = false; continue; }
    servedAny = true; nopermAll = false;
    if (got.r.rows.length) { hits.push(hitOf(b, got.r)); via = nameOf(got.dev); lastGood = { dev: got.dev, b, at: Date.now() }; break; }
    via = nameOf(got.dev);
  }
  if (!servedAny) { for (const [, s] of st) if (s.npFor?.size) s.noperm = true; return off(states(), nopermAll); }
  if (hits.length || !miss.length) return fin({ status: "done", result: { tried, hits }, via });
  // انفحص بعض الفروع وطلعت فاضية، وباقي فروع ما قدرنا نفحصها → «ما قدرت أتأكد» (مو «ما رُفعت»)
  const error = miss[0].why;
  return fin({ status: "error", error, result: { tried, hits, error, unserved: miss.map(m => m.b) }, via,
    whyText: `ما قدرت أفحص ${miss.map(m => `${BR[m.b] || m.b} (${m.why === "account" ? "ما فيه جهاز عنده صلاحيته" : JOB_AR[m.why] || m.why})`).join("، ")}.` });
}
/** نفس عقد sehalink.linkJob: { status, result:{ tried, hits, error? } } أو { offline:true, whyText } لو ما قدر ولا جهاز يخدم */
export function checkJob(job) {
  const run = chain.then(() => runCheck(job)).catch(e => { C.log.warn({ err: String(e?.stack || e) }, "فحص صحة"); return { offline: true, error: "chk-err", whyText: "صار خطأ في فحص الأجهزة." }; });
  chain = run.then(() => {}, () => {});
  return run;
}

/* ---------- تجربة الأجهزة (أنس: «جرب صحة» = حالة كل جهاز بس · «جرب صحة» + هوية = نفس الهوية على كل فرع، فرع فرع) ---------- */
const STATE_SHORT = { ready: "جاهز", busy: "مستخدم (ما ينلمس)", paused: "الأداة موقوفة", notab: "صحتي مو مفتوحة", nologin: "مو مسجّل دخول صحتي", timeout: "ما رد", closed: "انقطع", error: "ما قدر يحدّث الصفحة" };
const dur = sec => sec >= 90 ? `${Math.round(sec / 60)} د` : `${sec} ث`;
export function checkTrial({ idNumber = "", onProbe } = {}) {
  const run = chain.then(async () => {
    const t0 = Date.now(), out = { at: t0, devs: [], steps: [], cut: false, ms: 0 };
    lastTrial = out;
    fresh.clear(); lastGood = null;                                              // تجربة = كل الصفحات المتروكة تتحدّث من جديد
    const st = new Map();
    await probeAll([...live.values()], st);
    out.devs = [...st].map(([dev, s]) => ({ d: label(dev), name: nameOf(dev), state: s.state, why: s.why || "", on: s.on || "", idle: s.idle || 0, no: lackList(dev), env: s.env || null }));
    out.ms = Date.now() - t0;
    try { await onProbe?.(out); } catch { /* */ }
    if (!/^\d{10}$/.test(String(idNumber)) || !out.devs.some(d => d.state === "ready")) return out;
    const keys = Object.keys(ACC), seq = [...keys, keys[1], keys[0]];             // كل الفروع بالترتيب، ثم رجعة لأول فرعين (= تنقّل بين الفروع كل طلب)
    for (const b of seq) {
      if (Date.now() - t0 > T.trialMs) { out.cut = true; break; }
      const tr = {};
      const x = await runCheck({ idNumber: String(idNumber), accounts: [b], detail: false }, tr);
      const hit = x.result?.hits?.[0], hi = hit ? hit.headers.findIndex(h => /حال/.test(h)) : -1;
      const ok = tr.tries.filter(t => t.r === "hit" || t.r === "empty").pop();
      out.steps.push({ b, ms: tr.ms, res: x.offline ? "off" : x.status === "done" ? (hit ? "hit" : "empty") : "err", d: ok?.d || "", name: x.status === "done" ? x.via || "" : "", did: ok?.did || 0, m: ok?.m || "",
        code: x.offline ? "off:" + (x.states || []).map(z => `${z.d}=${z.noperm ? "noperm" : z.fail || z.state}`).join(",") : x.status === "done" ? "" : `err:${x.error || ""}`,
        why: x.offline || x.status !== "done" ? cut(x.whyText || x.error, 200) : "", status: hit && hi >= 0 ? cut(hit.rows[0]?.cells?.[hi], 30) : "", fails: tr.tries.filter(t => t !== ok).map(t => `${t.d}:${t.r}${t.why ? "/" + t.why : ""}${t.bg ? "<" + t.bg : ""}`), ...(ok?.bg ? { bg: ok.bg } : {}) });
    }
    out.ms = Date.now() - t0;
    return out;
  }).catch(e => { C.log.warn({ err: String(e?.stack || e) }, "فحص صحة: تجربة"); return { error: "trial-err", devs: [], steps: [], cut: false, ms: 0 }; });
  chain = run.then(() => {}, () => {});
  return run;
}
/** نص التجربة لأنس (فيه أسماء الأجهزة — ما فيه رقم الهوية ولا اسم المراجع) */
export function trialText(out, part = "all") {
  if (out.error) return "⚠️ صار خطأ في تجربة الأجهزة.";
  const BUSY_SHORT = { pc: "الجهاز عليه شغل (ما أسحب الشاشة)", locked: "الجهاز مقفول أو شاشته طافية" };
  const devLine = d => `${d.state === "ready" ? "🟢" : d.state === "busy" ? "🟡" : "⚪"} ${d.name}: ${(d.state === "busy" && BUSY_SHORT[d.why]) || STATE_SHORT[d.state] || d.state}`
    + (d.state === "ready" ? (d.on ? ` · على ${BR[d.on]}` : " · على حساب مو من فروعنا") + (d.idle ? ` · متروكة ${dur(d.idle)}` : "") : d.state === "busy" && d.idle && !BUSY_SHORT[d.why] ? ` · آخر استخدام قبل ${dur(d.idle)}` : "")
    + (d.no?.length ? ` · بدون صلاحية: ${d.no.join("، ")}` : "");
  const head = out.devs.length ? `🖥 حالة الأجهزة الحين (${Math.round(out.ms / 1000)}ث):\n${out.devs.map(devLine).join("\n")}` : "⚠️ ما فيه جهاز «فحص صحة» متصل الحين.";
  if (part === "devs") return head;
  const stepLine = (x, i) => `${i + 1}) ${BR[x.b] || x.b}: ` + (x.res === "hit" ? `✅ لقى إجازة${x.status ? ` (${x.status})` : ""}` : x.res === "empty" ? "▫️ ما فيه إجازة" : `⚠️ ${x.why || "ما قدر"}`)
    + (x.name ? ` — ${x.name} · ${x.did ? "بدّل الفرع" : "بدون تبديل"}${x.m === "fg" ? " · قدام الشاشة" : x.m === "bg" ? " · بالخلفية" : ""}` : "") + ` · ${Math.round(x.ms / 1000)}ث`;
  const sw = out.steps.filter(x => x.did).length;
  return `🧪 تجربة صحة — ${out.steps.length} طلب في ${dur(Math.round(out.ms / 1000))}${out.cut ? " (وقفت قبل ما تكمل — طوّلت)" : ""}:\n${out.steps.map(stepLine).join("\n")}\n\nتبديل الفرع صار ${sw} مرة. كل جهاز بقي على آخر فرع بحث فيه.`;
}
/** للمتابعة (public/health): أرقام وأكواد بس — بدون أسماء أجهزة ولا رقم هوية ولا أي شي عن المراجع */
export function checkHealth() {
  const tr = t => ({ at: t.at || 0, acc: t.acc || [], kind: t.kind || "", probes: t.probes || [], tries: t.tries || [], out: t.out || "", via: t.via || "", ms: t.ms || 0 });
  const tl = lastTrial && !lastTrial.error ? { at: lastTrial.at, ms: lastTrial.ms, cut: !!lastTrial.cut,
    devs: lastTrial.devs.map(d => ({ d: d.d, state: d.state, on: d.on, idle: d.idle, no: d.no?.length || 0, ...(d.why ? { why: d.why } : {}), ...(d.env || {}) })),
    steps: lastTrial.steps.map(x => ({ b: x.b, ms: x.ms, res: x.res, d: x.d, did: x.did, code: x.code, status: x.status, fails: x.fails, ...(x.m ? { m: x.m } : {}), ...(x.bg ? { bg: x.bg } : {}) })) } : null;
  return { paired: Object.keys(R.devs).length, up: live.size, v: [...new Set([...live.values()].map(w => w.info?.v || "?"))], trace: TR.slice(-8).map(tr), trial: tl };
}

/** للاختبار */
export function _cfg(t = {}) { T = { ...DEF, ...t }; }
export function _trace() { return TR; }
export function _reset() { lacks.clear(); TR.length = 0; lastTrial = null; for (const ws of [...live.values(), ...[...pend.values()].map(p => p.ws)]) { try { ws.terminate(); } catch { /* */ } } live.clear(); pend.clear(); fresh.clear(); for (const id of [...waits.keys()]) done(id, { closed: true, error: "closed" }); R = { devs: {} }; lastGood = null; chain = Promise.resolve(); T = { ...DEF }; }
