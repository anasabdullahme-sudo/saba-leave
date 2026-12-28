// (3.9.0) «فحص صحة» من أجهزة الاستقبال — خط مباشر (WebSocket) بين البوت وأداة «سابا — فحص صحة» (مجلد seha-check). صفر Firebase.
//  • كل جهاز له معرّف ومفتاح خاص فيه. الربط مرة وحدة: الأداة تعرض رقم من 6 خانات وأنس يرسل للبوت «اربط 123456».
//    المحفوظ عند البوت بصمة المفتاح بس (مو المفتاح)، وما فيه كلمة سر مشتركة ولا شي ينكتب في المستودع.
//  • الطلب: (1) «probe» لكل الأجهزة — الجهاز اللي صحتي متروكة فيه أكثر من 6 دقايق يحدّث صفحته ويرد: مسجل دخول؟ وعلى أي فرع؟
//           الجهاز المستخدم يرد «busy» وما يلمس صفحته أبداً (القاعدة مطبّقة في الأداة نفسها، مو هنا بس).
//           (2) جهاز على نفس الفرع يبحث بدون تبديل. ما فيه → جهاز واحد يبدّل الفرع ويبحث ويبقى عليه.
//  • النتيجة بنفس شكل خط كمبيوتر البيت القديم (sehalink.linkJob) عشان باقي البوت ما يتغيّر.
//  • ما ينحفظ على القرص إلا سجل الأجهزة (بدون أي بيانات مراجعين). ملف الإجازة يمر في الذاكرة بس.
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

const DEF = { probeMs: 50e3, stagger: 500, ackMs: 20e3, jobMs: 190e3, detailMs: 310e3, pdfMs: 200e3, pairMs: 15 * 60e3, pingMs: 20e3, deadMs: 70e3, authMs: 8e3, freshMs: 90e3, goodMs: 3 * 60e3 };
let T = { ...DEF };
let C = { log: console };
let FILE = "";
let R = { devs: {} };                 // السجل: معرّف الجهاز → { kh, name, at }
const live = new Map();               // معرّف الجهاز → الخط (معتمد ومتصل)
const pend = new Map();               // رقم الربط → { ws, dev, kh, name, at }
const waits = new Map();              // رقم الرسالة → { res, ws, … }
const fresh = new Map();              // معرّف الجهاز → { at, login, on, idle } آخر استعلام (صالح دقيقة ونص)
let wss = null, seq = 0, lastGood = null, chain = Promise.resolve();

const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const safeEq = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
const cleanName = s => String(s || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30);
const normName = s => cleanName(s).replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const send = (ws, o) => { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } } catch { /* */ } return false; };
const nameOf = dev => R.devs[dev]?.name || "جهاز";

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
  delete R.devs[dev]; save(); fresh.delete(dev); if (lastGood?.dev === dev) lastGood = null;
  const ws = live.get(dev); if (ws) { live.delete(dev); try { ws.close(4001, "unpaired"); } catch { /* */ } }
  return { ok: true, name: d.name };
}
export const checkOn = () => Object.keys(R.devs).length > 0;          // فيه جهاز مربوط
export const checkUp = () => live.size;                                // كم جهاز متصل الحين
export const pendingCodes = () => (prunePend(), [...pend.keys()]);
export function devicesText() {
  const ds = Object.entries(R.devs);
  if (!ds.length) return "ما فيه أجهزة «فحص صحة» مربوطة.\nثبّت الأداة على الجهاز، وأرسل لي الرقم اللي تعرضه: «اربط 123456».";
  const line = ([dev, d]) => { const ws = live.get(dev); return `${ws ? "🟢" : "⚪"} ${d.name}${ws ? ` — متصل${ws.info?.v ? ` (${ws.info.v})` : ""}` : " — غير متصل"}`; };
  return `🖥 أجهزة «فحص صحة» (${live.size} متصل من ${ds.length}):\n${ds.map(line).join("\n")}\n\nلفصل جهاز: «افصل جهاز» واسمه.`;
}

/* ---------- الطلب ---------- */
const STATE_AR = { busy: "صحتي مستخدمة فيه الحين", paused: "الأداة موقوفة فيه", notab: "صحتي مو مفتوحة فيه", nologin: "مو مسجّل دخول صحتي", timeout: "ما رد", closed: "انقطع", "no-ack": "ما رد", error: "ما قدر يحدّث الصفحة" };
function whyText(states, accounts, noperm) {
  const names = accounts.map(b => BR[b] || b).join("، ");
  if (!states.length) return "ما فيه جهاز «فحص صحة» متصل الحين.";
  const all = k => states.every(s => s.state === k);
  if (all("busy")) return "كل الأجهزة تستخدم صحتي الحين (ما ألمس صفحة ما كملت 6 دقايق متروكة) — جرّب بعد شوي.";
  if (states.every(s => s.state === "nologin" || s.state === "notab")) return "ما فيه أحد مسجّل دخول صحتي الحين.";
  if (noperm && states.some(s => s.state === "ready") && states.filter(s => s.state === "ready").every(s => s.noperm)) return `ما فيه أحد عنده صلاحية فرع ${names}.`;
  return `ما قدر ولا جهاز يفحص ${names ? `(${names}) ` : ""}الحين:\n${states.map(s => `• ${s.name}: ${s.noperm ? "ما عنده صلاحية الفرع" : s.fail ? (JOB_AR[s.fail] || s.fail) : STATE_AR[s.state] || s.state}`).join("\n")}`;
}
const JOB_AR = { busy: "الموظف رجع لصحتي", login: "مو مسجّل دخول صحتي", "form-open": "فيه إجازة مفتوحة في صحتي", noperm: "صحة قالت «لا تملك الصلاحيات»", nav: "ما لقى صفحة الإجازات", nofield: "ما لقى خانة البحث", timeout: "صحة ما ردت", stopped: "الموظف وقّف الفحص", "no-seha": "صحتي مو مفتوحة فيه", "not-on": "الحساب تغيّر", "account-changed": "الحساب تغيّر وقت البحث", captcha: "صحة طلبت «أنا لست روبوت» — يحتاج موظف يحلها", paused: "الأداة موقوفة فيه", closed: "انقطع", "no-ack": "ما رد" };

async function probeAll(devs, st) {
  const jobs = devs.map((ws, i) => (async () => {
    const f = fresh.get(ws.dev);
    if (f && Date.now() - f.at < T.freshMs) { st.set(ws.dev, { ...f, state: f.login ? "ready" : "nologin", cached: true }); return; }
    if (i) await new Promise(r => setTimeout(r, i * T.stagger));               // نفرّق التحديثات عشان ما تطلع لصحة كأنها ضغط من نفس الشبكة
    const r = await ask(ws, { t: "probe", accs: ACC }, { ms: T.probeMs });
    let state = r.error ? (r.closed ? "closed" : r.error === "timeout" ? "timeout" : "error") : String(r.state || "error");
    if (state === "ready" && !r.login) state = "nologin";
    const on = state === "ready" && ACC[r.on] ? r.on : "";
    const rec = { state, login: state === "ready", on, idle: Number(r.idle) || 0 };
    st.set(ws.dev, rec);
    if (state === "ready" || state === "nologin") fresh.set(ws.dev, { at: Date.now(), login: rec.login, on, idle: rec.idle }); else fresh.delete(ws.dev);
  })());
  await Promise.all(jobs);
}
const cut = (v, n) => String(v ?? "").slice(0, n);
async function runJob(ws, job, b, noSwitch) {
  const pdf = !!job.pdf;
  const r = await ask(ws, { t: "job", idNumber: cut(job.idNumber, 12), acc: ACC[b], accKey: b, noSwitch: !!noSwitch, detail: !pdf && !!job.detail, psl: cut(job.psl, 30), ...(pdf ? { pdf: true, companionId: cut(job.companionId, 12) } : {}) },
    { ms: pdf ? T.pdfMs : job.detail ? T.detailMs : T.jobMs, ackMs: T.ackMs });
  if (r.error) return { error: String(r.error) };
  return {
    headers: (r.headers || []).map(h => cut(h, 60)).slice(0, 20),
    rows: (r.rows || []).slice(0, 10).map(c => ({ cells: (c || []).map(v => cut(v, 200)).slice(0, 20) })),
    details: (r.details || []).slice(0, 3).map(d => ({ text: cut(d?.text, 3500), how: cut(d?.how || d?.err, 40) })),
    ...(Number.isInteger(r.pslRow) ? { pslRow: r.pslRow } : {}),
    ...(pdf ? { pdf: r.pdf?.b64 && String(r.pdf.b64).length < 3.6e6 ? { b64: String(r.pdf.b64), size: Number(r.pdf.size) || 0 } : null, pdfErr: cut(r.pdfErr, 60), pdfSt: cut(r.pdfSt, 60) } : {}),
  };
}
async function runCheck(job) {
  const accounts = (job.accounts || []).filter(b => ACC[b]);
  const off = (states, noperm) => ({ offline: true, error: "chk-none", whyText: whyText(states, accounts, noperm), states });
  if (!live.size || !accounts.length) return off([]);
  const st = new Map(), tried = [], hits = [];
  let via = "", servedAny = false, sticky = "", nopermAll = true;
  const miss = [];                                                                 // فروع ما قدر ولا جهاز يفحصها — وهي موجودة ما نقول «ما رُفعت»
  const hitOf = (b, r) => ({ account: b, headers: r.headers, rows: r.rows, details: r.details, ...(Number.isInteger(r.pslRow) ? { pslRow: r.pslRow } : {}), ...(job.pdf ? { pdf: r.pdf, pdfErr: r.pdfErr, pdfSt: r.pdfSt } : {}) });
  // ملف الإجازة بعد بحث ناجح قبل شوي على نفس الجهاز ونفس الفرع → نروح له مباشرة بدون ما نحدّث الأجهزة كلها من جديد
  if (accounts.length === 1 && lastGood && lastGood.b === accounts[0] && Date.now() - lastGood.at < T.goodMs && live.get(lastGood.dev)) {
    const r = await runJob(live.get(lastGood.dev), job, accounts[0], true);
    if (!r.error) return { status: "done", result: { tried: [accounts[0]], hits: r.rows.length ? [hitOf(accounts[0], r)] : [] }, via: nameOf(lastGood.dev) };
    lastGood = null;
  }
  await probeAll([...live.values()], st);
  const states = () => [...st].map(([dev, s]) => ({ name: nameOf(dev), state: s.state, fail: s.fail || "", noperm: !!s.noperm }));
  const usable = () => [...st].filter(([dev, s]) => s.state === "ready" && !s.dead && live.get(dev)).sort((a, b) => b[1].idle - a[1].idle);
  if (!usable().length) return off(states());
  for (const b of accounts) {
    tried.push(b);
    let got = null, last = "";
    const attempt = async (dev, s, noSwitch) => {
      const r = await runJob(live.get(dev), job, b, noSwitch);
      if (!r.error) { got = { r, dev }; s.on = b; const f = fresh.get(dev); if (f) f.on = b; return true; }
      last = r.error.split(" ")[0];
      if (last !== "account") fresh.delete(dev);                                  // ما ندري وين وقف (ممكن بدّل الحساب وما كمّل) → الاستعلام الجاي يحدّث صفحته من جديد
      if (last === "account") { (s.npFor ||= new Set()).add(b); }                 // الفرع مو في قائمة حسابه → ما عنده صلاحيته
      else { s.fail = last; if (/^(busy|login|closed|no-ack|paused|stopped|no-seha|form-open|not-on|account-changed|captcha)/.test(last)) s.dead = true; }   // (الحساب تغيّر تحتنا = أحد/أداة ثانية تشتغل عليه → ما نتصارع معه)
      return false;
    };
    for (const [dev, s] of usable().filter(([, s]) => s.on === b)) if (await attempt(dev, s, true)) break;          // 1) جهاز على نفس الفرع — بدون تبديل
    if (!got) {                                                                                                   // 2) جهاز واحد يبدّل: اللي بدّل قبل أول، وبعده الأطول تركاً
      const sw = usable().filter(([, s]) => s.on !== b && !s.npFor?.has(b)).sort((x, y) => (y[0] === sticky) - (x[0] === sticky));
      for (const [dev, s] of sw) if (await attempt(dev, s, false)) { sticky = dev; break; }
    }
    if (!got) { miss.push({ b, why: last || "nodev" }); if (last !== "account") nopermAll = false; continue; }
    servedAny = true; nopermAll = false;
    if (got.r.rows.length) { hits.push(hitOf(b, got.r)); via = nameOf(got.dev); lastGood = { dev: got.dev, b, at: Date.now() }; break; }
    via = nameOf(got.dev);
  }
  if (!servedAny) { for (const [, s] of st) if (s.npFor?.size) s.noperm = true; return off(states(), nopermAll); }
  if (hits.length || !miss.length) return { status: "done", result: { tried, hits }, via };
  // انفحص بعض الفروع وطلعت فاضية، وباقي فروع ما قدرنا نفحصها → «ما قدرت أتأكد» (مو «ما رُفعت»)
  const error = miss[0].why;
  return { status: "error", error, result: { tried, hits, error, unserved: miss.map(m => m.b) }, via,
    whyText: `ما قدرت أفحص ${miss.map(m => `${BR[m.b] || m.b} (${m.why === "account" ? "ما فيه جهاز عنده صلاحيته" : JOB_AR[m.why] || m.why})`).join("، ")}.` };
}
/** نفس عقد sehalink.linkJob: { status, result:{ tried, hits, error? } } أو { offline:true, whyText } لو ما قدر ولا جهاز يخدم */
export function checkJob(job) {
  const run = chain.then(() => runCheck(job)).catch(e => { C.log.warn({ err: String(e?.stack || e) }, "فحص صحة"); return { offline: true, error: "chk-err", whyText: "صار خطأ في فحص الأجهزة." }; });
  chain = run.then(() => {}, () => {});
  return run;
}

/** للاختبار */
export function _cfg(t = {}) { T = { ...DEF, ...t }; }
export function _reset() { for (const ws of [...live.values(), ...[...pend.values()].map(p => p.ws)]) { try { ws.terminate(); } catch { /* */ } } live.clear(); pend.clear(); fresh.clear(); for (const id of [...waits.keys()]) done(id, { closed: true, error: "closed" }); R = { devs: {} }; lastGood = null; chain = Promise.resolve(); T = { ...DEF }; }
