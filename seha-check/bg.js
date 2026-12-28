/* سابا — فحص صحة : الخلفية.
   - خط مباشر مع بوت سابا (بدون Firebase). البوت يرسل «probe» ثم «job»، وهذي ترد.
   - القاعدة اللي ما تنكسر: ما نلمس صفحة صحة (ولا نحدّثها) إلا لو آخر حركة للموظف في أي تبويب صحة قبل أكثر من 6 دقايق.
     لو ما نعرف آخر حركة (الأداة توها تثبّتت / كروم توه اشتغل) نحسبها «مستخدمة».
   - رقم الهوية والنتيجة وملف الإجازة في الذاكرة بس (storage.session)، وتنمسح أول ما ينرسل الرد. */
const BOT_URL = "wss://saba-leave-production.up.railway.app/seha-check";
const IDLE_MS = 6 * 60e3, SLACK = 10e3;                 // 6 دقايق + هامش (آخر حركة تنكتب كل 5 ثواني)
const SEHA_TABS = ["https://www.seha.sa/*", "https://seha.sa/*"];
const LS = chrome.storage.local, ST = chrome.storage.session;
const JOB_KEYS = ["sabaSearch", "sabaSearchGo", "sabaSearchAck", "sabaSearchRes", "sabaSearchPart", "sabaSearchSt", "sabaSearchLock", "sabaDetail", "sabaDetailRes", "sabaChkPeek", "sabaChkForm", "sabaChkSw"];
const open = ST.setAccessLevel({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" }).catch(() => {});   // صفحات صحة تقرأ/تكتب تخزين الذاكرة
open.then(() => ST.remove([...JOB_KEYS, "sabaChkBusy", "sabaChkStop"])).catch(() => {});                // الخلفية توها اشتغلت → ما فيه فحص شغّال (لو بقي شريط من قبل ينشال)

const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
const newCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
const setSt = (st, extra = {}) => LS.set({ sabaChkSt: { st, at: Date.now(), ...extra } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => Date.now();

/* ---------- الهوية والربط ---------- */
async function ident() {
  let { sabaChkDev: d } = await LS.get("sabaChkDev");
  if (!d?.dev || !d?.key) { d = { dev: hex(8), key: hex(32), code: newCode(), paired: false }; await LS.set({ sabaChkDev: d }); }
  if (!d.paired && !d.code) { d.code = newCode(); await LS.set({ sabaChkDev: d }); }
  return d;
}
async function rekey(full) {                              // البوت رفضنا → رقم ربط جديد (وهوية جديدة كاملة لو المفتاح انرفض / الجهاز انفصل)
  const d = await ident();
  await LS.set({ sabaChkDev: full ? { dev: hex(8), key: hex(32), code: newCode(), paired: false } : { ...d, code: newCode(), paired: false } });
}

/* ---------- الخط ---------- */
let ws = null, backoff = 5000, timer = 0, probed = null, working = false, stopNow = null;
const lsend = o => { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } } catch { /* */ } return false; };
async function connect() {
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  clearTimeout(timer);
  const d = await ident();
  const { sabaChkUrl: u, sabaChkName: name } = await LS.get(["sabaChkUrl", "sabaChkName"]);
  let s;
  try { s = new WebSocket(u || BOT_URL); } catch { return; }
  ws = s;
  s.onopen = () => s.send(JSON.stringify({ t: "hello", dev: d.dev, key: d.key, name: String(name || "").slice(0, 30), v: chrome.runtime.getManifest().version, ...(d.paired ? {} : { code: d.code }) }));
  s.onmessage = e => {
    let m = null; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === "ping") return lsend({ t: "pong" });
    if (m.t === "ok") { backoff = 5000; LS.set({ sabaChkDev: { ...d, paired: true, code: "" } }); return setSt("on", { name: String(m.name || "") }); }
    if (m.t === "pair-wait") { backoff = 5000; return setSt("pair", { code: d.code }); }
    if (m.t === "probe" && m.id) return void onProbe(m).catch(err => { console.warn("probe", err); lsend({ t: "probe-res", id: m.id, state: "error" }); });
    if (m.t === "job" && m.id) return void onJob(m).catch(err => { console.warn("job", err); lsend({ t: "res", id: m.id, error: "error" }); });
  };
  s.onclose = async e => {
    if (ws !== s) return;
    ws = null;
    if (e.code === 4001) await rekey(true);                 // مفتاح مرفوض / أنس فصل الجهاز → هوية جديدة وربط من جديد
    else if (e.code === 4002 || e.code === 4003) await rekey(false);   // البوت ما يعرفنا / رقم الربط مكرر → رقم جديد
    setSt(e.code === 4001 ? "unpaired" : "down");
    clearTimeout(timer); timer = setTimeout(connect, e.code === 4000 ? 60000 : backoff); backoff = Math.min(backoff * 2, 120000);
  };
  s.onerror = () => {};
}
chrome.alarms.create("saba-chk", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(a => { if (a.name === "saba-chk") connect(); });
chrome.runtime.onStartup.addListener(async () => { await LS.set({ sabaChkUseAt: now() }); connect(); });      // كروم توه اشتغل → ما نعرف → «مستخدمة»
chrome.runtime.onInstalled.addListener(async () => {
  await LS.set({ sabaChkUseAt: now() });                                                                    // توها تثبّتت → ما نعرف → «مستخدمة»
  for (const t of await sehaTabs()) inject(t.id);                                                          // التبويبات المفتوحة من قبل: نركّب فيها متابعة الحركة
  connect();
});
connect();

/* ---------- تبويبات صحة ---------- */
const sehaTabs = () => chrome.tabs.query({ url: SEHA_TABS }).catch(() => []);
const inject = id => chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: ["page.js"] }).catch(() => {});
const tell = (id, m) => chrome.tabs.sendMessage(id, m, { frameId: 0 }).catch(() => null);
async function pickTab() {
  const tabs = (await sehaTabs()).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  for (const t of tabs) {
    if (t.discarded || t.status === "unloaded") return t;                       // نايم — محد يستخدمه
    if (await tell(t.id, { t: "alive" })) return t;
    // تبويب بدون سكربتنا (مفتوح من قبل التثبيت): ما نعرف هل الموظف يستخدمه → نركّب المتابعة ونحسبه «مستخدم» من الحين
    const ok = await chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ["page.js"] }).then(() => true, () => false);
    if (ok) { await LS.set({ sabaChkUseAt: now() }); continue; }
    return t;                                                                   // صفحة خطأ/ما تقبل سكربت → محد يشتغل فيها، وتحديثها ينفعها
  }
  return null;
}
const idleNow = async () => {
  const { sabaChkUseAt: u, sabaChkIdleMs: test } = await LS.get(["sabaChkUseAt", "sabaChkIdleMs"]);
  const need = Number(test) > 0 ? Number(test) : IDLE_MS + SLACK;               // (sabaChkIdleMs للاختبار الآلي بس — ما له واجهة)
  const idle = u ? now() - u : 0;                                               // ما نعرف → صفر (= مستخدمة)
  return { idle, ok: idle >= need, useAt: u || 0 };
};
const busy = (on, tab, job = 0) => ST.set({ sabaChkBusy: on ? { at: now(), tab, job } : null });
const wipe = () => ST.remove(JOB_KEYS).catch(() => {});
async function refresh(tabId, accs) { const since = now(); await chrome.tabs.reload(tabId); return pollStatus(tabId, accs, since, 40e3); }
async function pollStatus(tabId, accs, since, ms) {
  const t0 = now(); let out = 0;
  while (now() - t0 < ms) {
    await sleep(1000);
    const r = await tell(tabId, { t: "status", accs });
    if (!r?.ready || r.born < since) { out = 0; continue; }
    if (r.login || ++out >= 3) return r;                                          // «مو مسجّل دخول» ما نصدّقها إلا لو ثبتت 3 ثواني (الصفحة وهي تحمّل تطلع كذا لحظة)
  }
  return null;
}
// صحة طلبت «أنا لست روبوت» داخل صفحة الإجازات؟ (نسأل الإطار)
async function captchaIn(tabId, at) {
  const n = hex(4);
  await ST.set({ sabaChkPeek: { at, tab: tabId, n } });
  const f = await waitStore("sabaChkForm", v => v?.n === n, 1500);
  return !!f?.captcha;
}

/* ---------- probe: حدّث الصفحة (لو متروكة) وقل للبوت: مسجّل دخول؟ وعلى أي فرع؟ ---------- */
async function onProbe(m) {
  const rep = o => lsend({ t: "probe-res", id: m.id, ...o });
  const { sabaChkPaused: paused } = await LS.get("sabaChkPaused");
  if (paused) return rep({ state: "paused" });
  if (working) return rep({ state: "busy", idle: 0 });
  const i = await idleNow();
  if (!i.ok) return rep({ state: "busy", idle: Math.round(i.idle / 1000) });      // مستخدمة → ما نلمسها ولا نحدّثها
  const tab = await pickTab();
  if (!tab) return rep({ state: "notab" });
  working = true;
  let st = null;
  try {
    await open; await wipe(); await ST.set({ sabaChkStop: null }); await busy(true, tab.id);
    st = await refresh(tab.id, m.accs || {});
  } finally { working = false; await busy(false).catch(() => {}); }
  if ((await idleNow()).useAt > i.useAt) return rep({ state: "busy", idle: 0 });   // الموظف رجع وقت التحديث
  if (!st) return rep({ state: "error" });
  probed = { tab: tab.id, at: now() };
  LS.set({ sabaChkLast: { at: now(), what: "probe" } });
  rep({ state: "ready", login: !!st.login, on: st.on || "", idle: Math.round(i.idle / 1000) });
}

/* ---------- job: ابحث بالهوية في حساب الفرع ---------- */
function waitStore(key, ok, ms) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (done) return; done = true; chrome.storage.onChanged.removeListener(on); clearTimeout(t); res(v); };
    const on = (ch, area) => { if (area === "session" && ch[key] && ok(ch[key].newValue)) fin(ch[key].newValue); };
    const t = setTimeout(() => fin(null), ms);
    chrome.storage.onChanged.addListener(on);
    ST.get(key).then(d => { if (ok(d?.[key])) fin(d[key]); }, () => {});
  });
}
async function onJob(m) {
  const res = o => lsend({ t: "res", id: m.id, ...o });
  const { sabaChkPaused: paused } = await LS.get("sabaChkPaused");
  if (paused) return res({ error: "paused" });
  if (working) return res({ error: "busy" });
  const i = await idleNow();
  if (!i.ok) return res({ error: "busy" });                                       // الموظف رجع بعد الاستعلام → ما نلمس صفحته
  let tab = probed && now() - probed.at < 10 * 60e3 ? await chrome.tabs.get(probed.tab).catch(() => null) : null;
  if (!tab) tab = await pickTab();
  if (!tab) return res({ error: "no-seha" });
  working = true;
  lsend({ t: "ack", id: m.id });                                                 // قبلنا الطلب — النتيجة (أو سببها) تجي في «res»
  let r = null, swd = false;
  try {
    await open;
    const pdf = !!m.pdf;
    await wipe(); await ST.set({ sabaChkStop: null });
    const stop = new Promise(r2 => { stopNow = why => r2({ error: why || "stopped" }); });
    // أول شي تحديث الصفحة (الصفحة المجمدة تقول «انتهت الجلسة») — إلا لو حدّثناها قبل شوي في الاستعلام
    if (m.refresh || !probed || probed.tab !== tab.id || now() - probed.at > 5 * 60e3) {       // (refresh: البوت يقول إن جهاز ثاني بدّل الحساب — ممكن حسابنا تغيّر معه)
      await busy(true, tab.id);
      const st = await Promise.race([refresh(tab.id, { x: m.acc }), stop]);
      if (!st || st.error || !st.login) r = { error: st?.error || (st ? "login" : "no-seha") };
    }
    if (!r) {
      const at = now();
      const c = { id: String(m.idNumber || "").slice(0, 12), account: m.acc, at, tab: tab.id, mode: "status", noSwitch: !!m.noSwitch, detail: !pdf && !!m.detail, psl: String(m.psl || "").slice(0, 30), ...(pdf ? { pdf: true, cid: String(m.companionId || "").slice(0, 12) } : {}) };
      await busy(true, tab.id, at);
      await ST.set({ sabaSearch: c });
      const ack = await Promise.race([waitStore("sabaSearchAck", v => v?.at === at, 15000), stop]);
      if (!ack || ack.error) r = { error: ack?.error || "no-seha" };
      else {
        r = await Promise.race([waitStore("sabaSearchRes", v => v?.at === at, (c.detail ? 245 : 125) * 1000), stop]) || { error: "timeout" };
        swd = (await ST.get("sabaChkSw").catch(() => ({}))).sabaChkSw?.at === at;       // الصفحة بدّلت الحساب فعلاً في هالطلب
        if (!r.error && !(r.rows || []).length && r.unsure) r = { error: "unsure" };     // صحة ما قالت «لم يعثر على أية سجلات» صريح (وقت انتهى / 401 / الجدول ما تفلتر) → ما نقول «ما فيه إجازة»
        if (!r.error) {                                                                // «ما رُفعت» ما تنقال إلا والحساب على فرع الطلب بعد البحث
          let s2 = await tell(tab.id, { t: "status", accs: { x: m.acc } });
          // وهي أخطر رد: المكتوب في الصفحة ممكن قديم (الحساب تغيّر من جهاز ثاني بنفس مستخدم صحة والصفحة ما درت) → نحدّثها ونقرا الفرع من صحة نفسها قبل ما نقولها
          if (!(r.rows || []).length) {
            await wipe();
            const st = await Promise.race([refresh(tab.id, { x: m.acc }), stop]);
            if (!st) r = { error: "unsure" }; else if (st.error) r = { error: st.error }; else if (!st.login) r = { error: "login" };
            s2 = st && !st.error ? st : null;
          }
          if (!r.error && s2?.on !== "x") r = { error: "account-changed" };
        }
        if (r.error && /^(timeout|nofield|nav|unsure)/.test(r.error)) {
          if ((await tell(tab.id, { t: "status", accs: {} }))?.captcha || await captchaIn(tab.id, at)) r = { error: "captcha" };   // ما نحاول نتجاوزها — نبلّغ بس
          else {                                                                     // البحث ما مشى: نحدّث الصفحة ونعرف السبب الحقيقي (الجلسة طاحت؟ الحساب تبدّل من مكان ثاني؟)
            await wipe();
            const st = await Promise.race([refresh(tab.id, { x: m.acc }), stop]);
            if (st?.error) r = { error: st.error }; else if (st && !st.login) r = { error: "login" }; else if (st && st.on !== "x") r = { error: "account-changed" };
          }
        }
      }
    }
  } finally {
    stopNow = null; working = false;
    await busy(false).catch(() => {}); await wipe();                              // الهوية والنتيجة والملف يطلعون من الذاكرة
    setTimeout(() => { if (!working) wipe(); }, 4000);                            // وكتابة متأخرة من الصفحة (لو صارت) تنمسح بعد
  }
  probed = { tab: tab.id, at: now() };
  LS.set({ sabaChkLast: { at: now(), what: r.error ? "fail" : "done" } });
  if (swd) for (const t of await sehaTabs()) if (t.id !== tab.id && !t.discarded) chrome.tabs.reload(t.id).catch(() => {});   // تبديل الحساب يعطّل تبويبات صحة الثانية → نحدّثها (كلها متروكة)
  if (r.error) return res({ error: String(r.error) });
  res({ headers: (r.headers || []).map(String).slice(0, 20), rows: (r.rows || []).slice(0, 10).map(cl => (cl || []).map(v => String(v).slice(0, 200)).slice(0, 20)),
    details: (r.details || []).slice(0, 3).map(d => ({ text: String(d?.text || "").slice(0, 3500), how: String(d?.how || d?.err || "") })), ...(Number.isInteger(r.pslRow) ? { pslRow: r.pslRow } : {}),
    sw: swd, ...(m.pdf ? { pdf: r.pdf || null, pdfErr: r.pdfErr || "", pdfSt: r.pdfSt || "" } : {}) });
}

/* ---------- رسائل الصفحات ---------- */
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || sender.id !== chrome.runtime.id) return;
  if (m.t === "sleep") { setTimeout(() => { try { reply(1); } catch { /* */ } }, Math.max(0, Math.min(Number(m.ms) || 0, 30000))); return true; }
  if (m.t === "hi") { open.then(() => { try { reply({ tab: sender.tab?.id ?? null }); } catch { /* */ } }); connect(); return true; }
  if (m.t === "stop") { ST.set({ sabaChkStop: { at: now() }, sabaSearch: null, sabaSearchGo: null }); stopNow?.("stopped"); LS.set({ sabaChkUseAt: now() }); return; }
  if (m.t === "reconnect") { try { ws?.close(); } catch { /* */ } ws = null; backoff = 5000; connect(); return; }
});
// الموظف رجع لصحتي بعد استعلام قريب → نقول للبوت إن الاستعلام ما عاد يصلح (مرة وحدة)
// وهو لو رجع وقت الفحص نفسه → نوقف فوراً ونترك له الصفحة (الرد للبوت «busy» فيروح لجهاز ثاني)
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.sabaChkUseAt) return;
  if (working && stopNow) { ST.set({ sabaChkStop: { at: now() }, sabaSearch: null, sabaSearchGo: null }); stopNow("busy"); return; }
  if (probed && !working) { probed = null; lsend({ t: "use" }); }
});
