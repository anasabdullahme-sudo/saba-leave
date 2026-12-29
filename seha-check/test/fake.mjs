// صحة وهمية + بوت وهمي لتجربة «سابا — فحص صحة» في كروم حقيقي (بدون نت). كل الأسماء والأرقام هنا وهمية.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../../bot/"));
const { WebSocketServer } = require("ws");

export const ACC = {
  bawadi:   { group: "سابا الطبية",                  role: "مدخل الإجازات المرضية", key: "البوادي" },
  tala:     { group: "مجمع عيادات تالة الجبل الطبية", role: "مدخل الإجازات المرضية", key: "تالة" },
  watanak:  { group: "مجمع عيادات وطنك",             role: "مدخل الإجازات المرضية", key: "وطنك" },
  haramain: { group: "شركة سابا المتطورة المحدودة",  role: "مدخل الإجازات المرضية", key: "الحرمين" },
  sulaimaniyah: { group: "سابا الطبية",                role: "مدخل الإجازات المرضية", key: "السليمانية" },
};
const FAC = { bawadi: "مجمع عيادات سابا الطبية - البوادي", tala: "مجمع عيادات تالة الجبل الطبية", watanak: "مجمع عيادات وطنك", haramain: "شركة سابا المتطورة المحدودة - الحرمين", other: "مجمع عيادات تجربة ثاني" };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const page = (body, dir = "rtl") => `<!doctype html><html lang="ar" dir="${dir}"><head><meta charset="utf-8"><title>صحة</title></head><body style="margin:0;font:15px Tahoma">${body}</body></html>`;

// القائمة الحقيقية فيها أدوار ثانية لنفس المنشأة (وتجي قبل «مدخل») — الأداة لازم تختار «مدخل الإجازات المرضية» بس
const ROLE = "مدخل الإجازات المرضية", DECOY = ["مدقق الإجازات المرضية", "مسؤول تراخيص الممارسين"];
function topHtml(s) {
  if (!s.login) return page(`<h2>تسجيل الدخول</h2><label>اسم المستخدم</label><input><label>كلمة المرور</label><input type="password"><script>location.hash = "#/Account/Login";</script>`);
  const cur = s.role || ROLE, li = (k, role) => `<li class="${k === s.account && role === cur ? "active" : ""}" data-k="${k}" data-role="${esc(role)}"><i></i><div><p>منشأة: ${esc(FAC[k])}</p><span>${esc(role)}</span></div></li>`;
  const items = s.accounts.map(k => [...(k === "bawadi" ? ["عرض جميع التطعيمات داخل المنشأة سجل التطعيمات"] : []), ...DECOY, ...((s.noEntry || []).includes(k) ? [] : [ROLE])].map(r => li(k, r)).join("")).join("");
  // مثل صحة الحقيقية (تقرير 29/12 — React + Ant Design):
  //  • قائمة الحسابات موجودة في الصفحة دايماً. الضغط على الاسم يشيل «deactive»، بس عليها transition وهي visibility:hidden → والتبويب مخفي الحركة ما تكتمل فتبقى مخفية.
  //  • الضغط على عنصر الحساب يشتغل حتى وهو مو مرسوم.   • «الخدمات»: عنصر «الإجازات المرضية» ما ينضاف للصفحة إلا بعد «إطار» (requestAnimationFrame).
  //  • صفحة الإجازات ما لها رابط: يبقى #/Dashboard والصفحة تحط الإطار فوقها (وتروح مع أي تحديث).
  return page(`
<style>
  .dashboard .warp-header { height: 56px; background: #eef; }
  .dashboard .warp-header .roles-user { position: relative; display: inline-block; padding: 6px 12px; }
  .dashboard .warp-header .roles-user .menu-roles { position: absolute; top: 56px; right: 0; width: 420px; background: #fff; border: 1px solid #99a; z-index: 5; transition: all 0.2s; }
  .dashboard .warp-header .roles-user .max-300 { max-height: 300px; overflow: auto; }
  .dashboard .warp-header .roles-user .deactive { visibility: hidden; }
  .menu_scrollable { list-style: none; margin: 0; padding: 0; } .menu_scrollable li { padding: 6px 10px; cursor: pointer; } .menu_scrollable li p { margin: 0; }
</style>
<div class="dashboard">
  <div class="warp-header"><div class="roles-user">
    <p style="margin:0;cursor:pointer" id="who"><span class="warp-info"><span class="name" id="fac">${esc(FAC[s.account])}</span><br><span id="role">${esc(cur)}</span></span></p>
    ${s.nolist ? "" : `<div class="menu-roles max-300 deactive" id="accs"><ul class="menu_scrollable">${items}</ul></div>`}
  </div></div>
  <ul id="menu" style="margin:14px 0 0"><li role="menuitem" id="home">الصفحة الرئيسية</li><li id="svc" class="ant-menu-submenu-title">الخدمات</li></ul>
  <ul id="side"></ul>
  <div id="pop"></div>
  <div id="view"></div>
</div>
<script>
  // s.choke: مؤقتات الصفحة مخنوقة والتبويب مخفي (كروم الحقيقي يوصّلها لدقيقة لكل مؤقت بعد فترة — قسناها على صحة الحقيقية 29/12)
  if (${s.choke ? "true" : "false"}) { const st = window.setTimeout, si = window.setInterval; window.setTimeout = (f, ms, ...a) => st(f, document.hidden ? 60000 : ms, ...a); window.setInterval = (f, ms, ...a) => si(f, document.hidden ? 60000 : ms, ...a); }
  const $ = id => document.getElementById(id), view = $("view"), pop = $("pop"), accs = $("accs"), MODE = ${JSON.stringify(s.ui || "raf")}, SWMS = ${Number(s.swDelay) || 0};
  //   raf = ينتظر requestAnimationFrame (ولين يجي ما يتحدّث شي ثاني) · vis = ما يتحدّث إلا والتبويب ظاهر (مهما سوينا) · any = يتحدّث فوراً
  let pend = false; const q = [];
  const flush = () => { pend = false; for (const f of q.splice(0)) f(); };
  const ui = f => {
    q.push(f);
    if (MODE === "any") return flush();
    if (pend) return; pend = true;
    if (MODE === "vis") { const go = () => { if (document.visibilityState !== "visible") return; document.removeEventListener("visibilitychange", go); flush(); }; document.addEventListener("visibilitychange", go); go(); }
    else requestAnimationFrame(flush);
  };
  let subOpen = false, sick = false;
  const draw = () => { pop.innerHTML = subOpen ? '<ul id="sub"><li role="menuitem" class="ant-menu-item" id="sl">الإجازات المرضية</li></ul>' : ""; };
  function render() {
    view.innerHTML = sick ? '<iframe src="https://sickleave.seha.sa/SickLeave/Index" style="width:100%;height:640px;border:0"></iframe>' : "<h2>لوحة المعلومات</h2>";
    $("side").innerHTML = sick ? '<li role="menuitem" id="sl2">الإجازات المرضية</li>' : "";      // القائمة الجانبية تطلع بعد دخول الخدمة
  }
  window.__goSick = () => { sick = true; subOpen = false; draw(); render(); };                    // للاختبار: الموظف فتح صفحة الإجازات بنفسه
  window.__sw = [];                                                                            // للاختبار: أي عنصر حساب انضغط
  $("who").addEventListener("click", () => { accs?.classList.toggle("deactive"); });
  accs?.addEventListener("click", async e => {
    const li = e.target.closest("li"); if (!li) return;
    window.__sw.push(li.dataset.k + "/" + li.dataset.role);
    if (li.classList.contains("active")) { accs.classList.add("deactive"); return; }
    if (SWMS) await new Promise(r => setTimeout(r, SWMS));
    await fetch("/api/Account/SwitchUserAccount", { method: "POST", body: JSON.stringify({ k: li.dataset.k, role: li.dataset.role }) }); location.reload();
  });
  $("svc").addEventListener("mouseenter", () => { subOpen = true; ui(draw); });
  pop.addEventListener("click", e => { if (e.target.closest("#sl")) { sick = true; subOpen = false; ui(() => { draw(); render(); }); } });
  $("side").addEventListener("click", e => { if (e.target.closest("li")) ui(render); });
  document.addEventListener("click", e => { if (accs && !e.target.closest?.(".roles-user")) accs.classList.add("deactive"); });   // ضغطة برا القائمة تقفلها
  $("home").addEventListener("click", () => { sick = false; ui(render); });
  location.hash = "#/Dashboard";
  render();
</script>`);
}
const rowHtml = (r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.id)}</td><td>${esc(r.psl)}</td><td>${esc(r.status)}</td><td>${esc(r.date)}</td><td><a title="عرض" onclick="Show(${r.sid})"><i class="fa fa-eye">👁</i></a> <a title="طباعة" onclick="Print(${r.sid})">🖨</a></td></tr>`;
function indexHtml(s) {
  if (s.noperm > 0) { s.noperm--; return page("<h3>لا تملك الصلاحيات لإتمام العملية</h3>"); }
  return page(`
<h3>بحث عن إجازة مرضية</h3>
${s.captcha ? '<div style="visibility:visible"><div><iframe title="recaptcha challenge expires in two minutes" src="https://www.google.com/recaptcha/api2/bframe?hl=ar" style="width:400px;height:580px"></iframe></div></div>' : '<div style="visibility:hidden;position:absolute;top:-10000px"><div><iframe title="recaptcha challenge expires in two minutes" src="https://www.google.com/recaptcha/api2/bframe?hl=ar" style="width:400px;height:580px"></iframe></div></div>'}
<input type="hidden" name="__RequestVerificationToken" value="tok-${s.account}">
<div><label>رقم هوية / إقامة المريض /المرافق</label><br><input type="text" id="IdNumber" name="IdNumber"></div>
<div><label>من تاريخ هجري</label><br><input type="text" class="hijri-date" name="FromHijri"></div>
<p><button type="button" id="search">بحث</button> <button type="button" id="reset">إعادة تعيين</button> <a href="/SickLeave/Create" id="add">إضافة إجازة مرضية</a></p>
<h4>نتائج البحث</h4>
<table border="1"><thead><tr><th>#</th><th>اسم المريض</th><th>رقم الهوية</th><th>رمز الخدمة</th><th>حالة الطلب</th><th>تاريخ الطلب</th><th>إجراءات</th></tr></thead><tbody id="tb"></tbody></table>
<script>
  const $ = id => document.getElementById(id), row = ${rowHtml.toString()}, esc = ${esc.toString()};
  async function load(id) {
    const fd = new FormData(); fd.append("IdNumber", id || ""); fd.append("__RequestVerificationToken", document.querySelector("[name=__RequestVerificationToken]").value);
    const r = await fetch("/ar/SickLeave/List", { method: "POST", body: fd });
    if (!r.ok) { $("tb").innerHTML = ""; document.body.insertAdjacentHTML("beforeend", "<p>401 - Unauthorized</p>"); return; }
    const j = await r.json();
    $("tb").innerHTML = j.aaData.length ? j.aaData.map(row).join("") : '<tr><td colspan="7" class="dataTables_empty">لم يعثر على أية سجلات</td></tr>';
  }
  $("search").onclick = () => load($("IdNumber").value); $("reset").onclick = () => { $("IdNumber").value = ""; };
  window.Show = sid => { location.href = "/SickLeave/Show/" + sid; };
  load("");
</script>`);
}
const showHtml = r => page(`
<h3>تفاصيل الإجازة المرضية</h3>
<p>${"هذه صفحة عرض بيانات الطلب كما هي مسجلة في المنصة، وتظهر فيها الحقول للقراءة فقط دون إمكانية التعديل. ".repeat(4)}</p>
<div><label>من تاريخ ميلادي</label> <input value="${r.from}"> <label>الى تاريخ ميلادي</label> <input value="${r.to}"> <label>منحه إجازة مرضية لمدة</label> <input value="${r.days}"> <label>اسم الطبيب المعالج</label> <input value="طبيب تجربة"></div>
<p><button type="button" onclick="location.href='/SickLeave/Index'">رجوع</button></p>`);
const createHtml = () => page(`<h3>إضافة إجازة مرضية</h3><h4>معلومات مقدم الطلب</h4><label>نوع الإجازة</label> <select><option>إجازة مرضية</option></select> <label>رقم الهوية</label> <input id="half" value="نص معبّى"><p><button type="button">رجوع</button> <button type="button">حفظ</button></p>`);

/** صحة الوهمية. s = { login, account, accounts, leaves:{فرع:[…]}, … } والعدادات تنكتب فيه.
    s.shared = { account } : نفس مستخدم صحة داخل من متصفحين — الحساب المفتوح واحد عند صحة (تبديله في واحد يغيّره على الثاني بدون ما صفحته تدري)
    s.strict401 : بحث من صفحة محمّلة على حساب غير الحالي يرجع 401 (مثل اللي في التقرير) · s.noFilter : صحة ترجّع الجدول كله بدون ما تفلتر بالهوية
    s.nolist : قائمة الحسابات مو موجودة في الصفحة أصلاً (صحة غيّرت شكلها) · s.noEntry : فروع ما لها دور «مدخل الإجازات المرضية» في القائمة (لها أدوار ثانية بس)
    s.choke : مؤقتات الصفحة (setTimeout/setInterval) تتأخر دقيقة والتبويب مخفي — الأداة لازم ما تعتمد عليها
    s.swDelay : كم ياخذ طلب تبديل الحساب (مللي ثانية) · s.swLog : كل تبديل وصل لصحة (فرع/دور)
    s.ui : كيف تحدّث الصفحة شاشتها بعد ضغطة/مرور — "raf" (الافتراضي: تنتظر إطار، فما تتحدّث والتبويب مخفي إلا بمساعد الخلفية) · "vis" (ما تتحدّث إلا وهي ظاهرة) · "any" (فوراً) */
export function fakeSeha(s) {
  Object.assign(s, { loads: 0, switches: 0, swLog: [], lists: [], pdfs: 0, shows: 0, creates: 0, noperm: 0, delay: 0, role: "", ...s });
  if (s.shared) Object.defineProperty(s, "account", { get: () => s.shared.account, set: v => { s.shared.account = v; }, enumerable: true });
  const all = () => Object.values(s.leaves).flat();
  return async route => {
    const q = route.request(); let u; try { u = new URL(q.url()); } catch { return route.abort(); }
    if (u.protocol === "chrome-extension:") return route.continue();               // ملفات الأداة نفسها
    const html = body => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body });
    if (u.hostname === "his.test") return html(page(`<h2>نظام العيادة</h2><label>رقم الملف</label> <input id="q"> <button id="b" type="button" onclick="document.getElementById('n').textContent = Number(document.getElementById('n').textContent) + 1">بحث</button> <span id="n">0</span>`));   // «صفحة السستم» — الموظف يشتغل فيها
    if (u.hostname === "www.seha.sa") {
      if (u.pathname === "/") { s.loads++; return html(topHtml(s)); }
      if (u.pathname === "/api/Account/SwitchUserAccount") { const b = JSON.parse(q.postData() || "{}"); s.switches++; s.swLog.push(b.k + "/" + b.role); if (s.accounts.includes(b.k)) { s.account = b.k; s.role = b.role === ROLE ? "" : String(b.role || ""); } return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Data: true, ErrorCode: 0 }) }); }
    }
    if (u.hostname === "sickleave.seha.sa") {
      if (!s.login) return route.fulfill({ status: 401, contentType: "text/html", body: "401 - Unauthorized: Access is denied due to invalid credentials" });
      if (u.pathname === "/SickLeave/Index") return html(indexHtml(s));
      if (u.pathname === "/SickLeave/Create") { s.creates++; return html(createHtml()); }
      const m = /^\/SickLeave\/Show\/(\d+)$/.exec(u.pathname);
      if (m) { s.shows++; const r = all().find(x => String(x.sid) === m[1]); return r ? html(showHtml(r)) : route.fulfill({ status: 404, body: "" }); }
      if (u.pathname === "/ar/SickLeave/List") {
        const body = q.postData() || "", id = (/name="IdNumber"\r?\n\r?\n([^\r\n]*)/.exec(body) || [])[1] || "";
        const token = /tok-\w+/.exec(body)?.[0] || "";
        s.lists.push({ id, account: s.account, token });
        if (s.delay) await new Promise(r => setTimeout(r, s.delay));
        if (s.strict401 && token !== "tok-" + s.account) return route.fulfill({ status: 401, contentType: "text/html", body: "401 - Unauthorized" });
        const rows = (s.leaves[s.account] || []).filter(r => s.noFilter || (!id ? r.id !== s.initSkip : r.id === id));   // initSkip: إجازة قديمة ما تطلع في الجدول الأول (قبل البحث)
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sEcho: 1, iTotalRecords: rows.length, aaData: rows }) });
      }
      if (u.pathname === "/Signature/GetSickleavePdf") { s.pdfs++; return route.fulfill({ status: 200, contentType: "application/pdf", body: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(900, 0x20)]) }); }
    }
    return route.abort();
  };
}

/** بوت وهمي: يستقبل الأداة ويرسل لها probe / job */
export async function fakeBot({ paired = true } = {}) {
  const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise(r => wss.on("listening", r));
  const b = { url: `ws://127.0.0.1:${wss.address().port}/seha-check`, ws: null, hello: null, hellos: 0, paired, msgs: [], acks: [], uses: 0, waits: new Map(), seq: 0 };
  let onHello = null;
  wss.on("connection", ws => {
    ws.on("message", buf => {
      const m = JSON.parse(String(buf)); b.msgs.push(m);
      if (m.t === "hello") { b.ws = ws; b.hello = m; b.hellos++; ws.send(JSON.stringify(b.paired ? { t: "ok", name: m.name || "جهاز تجربة" } : { t: "pair-wait" })); onHello?.(); onHello = null; return; }
      if (m.t === "ack") return void b.acks.push(m.id);
      if (m.t === "use") return void b.uses++;
      const w = m.id && b.waits.get(m.id); if (w && (m.t === "probe-res" || m.t === "res")) { b.waits.delete(m.id); w(m); }
    });
    ws.on("error", () => {});
  });
  b.connected = () => b.hello ? Promise.resolve() : new Promise(r => { onHello = r; });
  b.nextHello = () => new Promise(r => { onHello = r; });
  b.ask = (msg, ms = 120000) => new Promise(res => { const id = "t" + (++b.seq); const t = setTimeout(() => { b.waits.delete(id); res({ error: "test-timeout" }); }, ms); b.waits.set(id, m => { clearTimeout(t); res(m); }); b.ws.send(JSON.stringify({ ...msg, id })); });
  b.probe = () => b.ask({ t: "probe", accs: ACC }, 60000);
  b.job = (idNumber, accKey, extra = {}) => b.ask({ t: "job", idNumber, acc: ACC[accKey], accKey, noSwitch: true, detail: false, psl: "", ...extra });
  b.approve = () => { b.paired = true; b.ws.send(JSON.stringify({ t: "ok", name: b.hello.name || "جهاز تجربة" })); };
  b.close = () => new Promise(r => { for (const c of wss.clients) c.terminate(); wss.close(() => r()); });
  return b;
}
