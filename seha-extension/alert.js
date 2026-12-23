// تنبيهات أطباء البوادي (من قروب الاستقبال) — تحت يسار فوق أي صفحة مفتوحة
// - «وقف استقبال» و«فاضي دخلوا له»: تبقى 3 دقايق أو لين الموظف يشيلها، وغيرها 5 ثواني
// - التنبيه الجديد يطلع فوق اللي قبله (ما يغطيه)، ولو فيه أكثر من تنبيه يصغرون عشان ما يغطون الشاشة
// - أداة صحة تنزاح فوق التنبيهات ولا تنغطى، وترجع مكانها لما تروح
(() => {
  if (window.top !== window) return;
  // (1.13.2) نقول للخلفية وش نوع هالتبويب (لوحة/أثير/صحة) عشان تقفل التبويبات المكررة — الإضافة ما تشوف روابط التبويبات بدون صلاحية زيادة
  const kind = () => { try { chrome.runtime.sendMessage({ type: "SABA_TAB_KIND", url: location.href }); } catch { /* الإضافة تحدّثت */ } };
  kind(); addEventListener("hashchange", kind);
  let host = null, wrap = null;
  const COLORS = { red: "#C73A2E", green: "#12A06A", orange: "#E08A12", blue: "#0A63CE" };
  const STICKY = new Set(["stop", "free", "resume"]);           // المهمة: تبقى 3 دقايق
  const STICKY_MS = 3 * 60000, SHORT_MS = 5000, MAX = 4;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function ensure() {
    if (host && document.documentElement.contains(host)) return;
    document.getElementById("saba-doc-alerts")?.remove();
    try { globalThis.sabaFont?.(); } catch {}                                       // (1.17.0) خط الأداة (في صحة وأثير؛ باقي المواقع خطوط الجهاز)
    host = document.createElement("div"); host.id = "saba-doc-alerts";
    host.style.cssText = "all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483647";
    const root = host.attachShadow({ mode: "open" });
    const CSS = `
      .w{color-scheme:light;--bg:#FFFFFF;--table:#E7ECF1;--ink:#0C1A2B;--mut:#55657A;--mut2:#41566F;--line:#E4E9EF;--edge:#CBD4DE;--faint:#728092;--fill:#0A63CE;--fill2:#0955B2;--acc:#0A63CE;--acc2:#0A56B4;--tint:#EDF4FD;--hov:#F5F8FB;--ok:#0B7048;--okt:#E4F4EC;--dot:#12A06A;--warn:#A34A00;--wt:#FDF1E3;--red:#B42318;--rt:#FCEBE9;--dang:#B42318;--gone:#E6EBF1;--step:#B9C5D2;--paper:none}.w[data-mode=dark]{color-scheme:dark;--bg:#11171E;--table:#080B0F;--ink:#E9EFF5;--mut:#9CAAB9;--mut2:#B3C0CD;--line:#26303B;--edge:#3E4B5A;--faint:#8494A5;--fill:#1C6BD6;--fill2:#2E7BE4;--acc:#72B3FF;--acc2:#8AC1FF;--tint:#182A40;--hov:#18212B;--ok:#62CF9C;--okt:#143227;--dot:#33C28A;--warn:#F3AB6B;--wt:#33230F;--red:#FF9C92;--rt:#3B1C1A;--dang:#C73A2E;--gone:#212B35;--step:#4A596A;--paper:brightness(.92)}
      .w{display:flex;flex-direction:column-reverse;gap:8px;direction:rtl;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif}
      .a{display:flex;width:min(360px,calc(100vw - 32px));background:var(--bg);color:var(--ink);border-radius:14px;box-shadow:0 0 0 1px var(--edge),0 20px 44px -16px rgba(8,18,32,.45);overflow:hidden;position:relative;animation:in .25s ease-out;transition:width .2s}
      @keyframes in{from{transform:translateY(16px);opacity:0}}
      .sd{width:5px;flex:none}.in{flex:1;min-width:0;padding:11px 15px 14px;display:grid;gap:1px;text-align:right}
      .l{display:flex;align-items:center;gap:8px;font-size:14px}.l b{font-weight:600}
      .red .l b{color:var(--red)}.green .l b{color:var(--ok)}.orange .l b{color:var(--warn)}.blue .l b{color:var(--acc2)}
      .l span{margin-inline-start:auto;font-size:13px;color:var(--mut)}
      .l button{all:unset;cursor:pointer;color:var(--mut);font-size:15px;padding:0 4px}
      .l button:hover{color:var(--ink)}
      .n{font-size:19px;font-weight:600}.m{font-size:13.5px;color:var(--mut)}
      .bar{position:absolute;left:0;right:5px;bottom:0;height:3px}.bar i{display:block;height:100%;width:100%;margin-inline-start:auto;transition-property:width;transition-timing-function:linear}
      /* أكثر من تنبيه: حجم أصغر */
      .w.many .a{width:min(290px,calc(100vw - 32px));border-radius:12px}
      .w.many .in{padding:7px 12px 9px}
      .w.many .l,.w.many .l span{font-size:12.5px}
      .w.many .n{font-size:15.5px}
      .w.many .m{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    `;
    // ستايل بدون <style> (بعض المواقع تمنع الستايل المضاف بسياسة CSP)
    try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; root.innerHTML = '<div class="w"></div>'; }
    catch { root.innerHTML = `<style>${CSS}</style><div class="w"></div>`; }
    wrap = root.querySelector(".w"); globalThis.sabaMode?.(wrap);                   // في صحة وأثير: نفس وضع الأداة (فاتح/غامق)
    document.documentElement.append(host);
  }
  // مساحة التنبيهات → أداة صحة تنزاح فوقها (نفس الإضافة، نفس العالم المعزول)
  function announce() {
    requestAnimationFrame(() => {
      const n = wrap ? wrap.children.length : 0;
      wrap?.classList.toggle("many", n > 1);
      requestAnimationFrame(() => {
        const r = n && host ? host.getBoundingClientRect() : null;
        window.dispatchEvent(new CustomEvent("saba-alert-area", { detail: JSON.stringify(r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null) }));
      });
    });
  }
  function removeEl(el) { if (!el.isConnected) return; clearTimeout(el._t); el.remove(); announce(); }
  const isSticky = ev => STICKY.has(ev.kind) || ev.color === "red" && /وقف/.test(ev.title || "");
  function show(ev, lifeLeft) {
    ensure();
    if ([...wrap.children].some(x => x.dataset.id === ev.id)) return;     // ظاهر أصلاً في هالتبويب
    const sticky = isSticky(ev);
    const life = lifeLeft || (sticky ? STICKY_MS : SHORT_MS);
    const c1 = COLORS[ev.color] || COLORS.blue;
    const time = new Date(ev.at).toLocaleTimeString("ar-SA", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" });
    const meta = [ev.info, ev.dep, ev.room ? "غرفة " + ev.room : "", ev.ext ? "تحويلة " + ev.ext : ""].filter(Boolean).join(" · ");
    const el = document.createElement("div"); el.className = "a " + (COLORS[ev.color] ? ev.color : "blue"); el.dataset.sticky = sticky ? "1" : "";
    el.innerHTML = `<div class="sd"></div><div class="in"><div class="l"><b>${esc(ev.title)}</b><span>${time}</span><button aria-label="إغلاق" title="إغلاق">✕</button></div>
      <div class="n">د. ${esc(ev.name)}</div>${meta ? `<div class="m" title="${esc(meta)}">${esc(meta)}</div>` : ""}</div><div class="bar"><i></i></div>`;
    el.querySelector(".sd").style.background = c1;           // عبر CSSOM (ما تمنعه CSP)
    el.querySelector(".bar").style.background = c1 + "33"; const bi = el.querySelector(".bar i"); bi.style.background = c1; bi.style.transitionDuration = life + "ms";
    el.dataset.id = ev.id || "";
    el.querySelector("button").onclick = () => { removeEl(el); dismiss(ev.id); };   // ✕ = ينقفل في كل التبويبات
    // «وقف» ثم «فاضي» لنفس الطبيب: الجديد يلغي القديم (غير كذا التنبيهات تتكدس فوق بعض)
    if (sticky) for (const old of [...wrap.children]) if (old.dataset.sticky && old.dataset.doc && old.dataset.doc === (ev.doctorId || ev.name)) removeEl(old);
    el.dataset.doc = ev.doctorId || ev.name || "";
    wrap.append(el);                                             // column-reverse: الجديد يطلع فوق
    while (wrap.children.length > MAX) {                          // الزحمة: نشيل أقدم القصير أولاً، وبعدها أقدم المهم
      const victim = [...wrap.children].find(x => !x.dataset.sticky) || wrap.firstElementChild;
      removeEl(victim);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => { if (bi) bi.style.width = "0%"; }));
    el._t = setTimeout(() => removeEl(el), life + 200);
    announce();
  }
  const shown = new Set();
  // التنبيه المهم (وقف/دخلوا له/رجع) يلحقك: تروح لأثير أو صحة أو أي تبويب خلال 3 دقايق ويطلع لك هناك بالوقت الباقي
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const ACTIVE = "sabaDocActive", GONE = "sabaDocDismissed";
  function remember(ev) {
    chrome.storage.local.get(ACTIVE, r => {
      const now = Date.now(), cur = (r[ACTIVE] || []).filter(x => x.until > now && x.ev.id !== ev.id && !(x.ev.doctorId && x.ev.doctorId === ev.doctorId));   // «فاضي» بعد «وقف» لنفس الطبيب يلغي القديم
      cur.push({ ev, until: (ev.shownAt || ev.at || now) + STICKY_MS });
      chrome.storage.local.set({ [ACTIVE]: cur.slice(-8) });
    });
  }
  function dismiss(id) {
    if (!id || !alive()) return;
    chrome.storage.local.get(GONE, r => chrome.storage.local.set({ [GONE]: [...(r[GONE] || []).filter(x => x !== id), id].slice(-50) }));
  }
  function catchUp() {
    if (!alive() || document.visibilityState !== "visible") return;
    chrome.storage.local.get([ACTIVE, GONE, "sabaDoctorMe"], r => {
      if (r.sabaDoctorMe) return;
      const now = Date.now(), gone = new Set(r[GONE] || []);
      for (const x of r[ACTIVE] || []) if (x.until - now > 3000 && !gone.has(x.ev.id)) { shown.add(x.ev.id); show(x.ev, x.until - now); }
    });
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch[GONE]?.newValue && wrap) { const g = new Set(ch[GONE].newValue); for (const el of [...wrap.children]) if (g.has(el.dataset.id)) removeEl(el); }
    const ev = ch.sabaDocAlert?.newValue;
    if (!ev || shown.has(ev.id)) return;                                  // نفس التنبيه من أكثر من مصدر
    shown.add(ev.id);
    if (Date.now() - (ev.shownAt || ev.at) > 60000) return;
    if (isSticky(ev)) remember(ev);                                      // نسجله عشان يلحقك لأي تبويب تفتحه
    if (document.visibilityState !== "visible") return;                  // يطلع في التبويب اللي قدامك، والباقي يلحقونه لما تفتحهم
    chrome.storage.local.get("sabaDoctorMe", r => { if (!r.sabaDoctorMe) show(ev); });   // جهاز طبيب: ما نزعجه بتنبيهات الاستقبال
  });
  document.addEventListener("visibilitychange", catchUp);
  setTimeout(catchUp, 400);                                                // صفحة جديدة انفتحت (أثير بعد ما ضغط بحث مثلاً)
  addEventListener("resize", announce);
})();

// (1.14.0) نشاط الجهاز: أي ضغطة/كتابة/تحريك في أي صفحة → اللوحة تعرف إن الكمبيوتر مستخدم (اللوحات اللي محد يستخدم جهازها توقف قراءاتها)
(() => { let t = 0; const mark = () => { const n = Date.now(); if (n - t < 15000) return; t = n; try { chrome.storage.local.set({ sabaActiveAt: n }); } catch { /* الأداة تحدّثت */ } };
  for (const e of ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"]) addEventListener(e, mark, { capture: true, passive: true }); })();
