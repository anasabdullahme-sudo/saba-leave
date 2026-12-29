/* ==========================================================================
   سابا — فحص صحة : يشتغل داخل صفحات منصة صحة على أجهزة الاستقبال.
   - ما يسوي شي من نفسه. يتحرك بس لما البوت يطلب فحص إجازة برقم هوية.
   - ما يلمس الصفحة (ولا يحدّثها) إلا لو صحتي متروكة في هالجهاز أكثر من 6 دقايق (الخلفية bg.js هي اللي تحكم).
   - ما يضغط «إضافة» ولا «حفظ» ولا «تحقق» أبداً، وما يطلع من إجازة مفتوحة (form-open).
   - كود البحث/تبديل الحساب/ملف الإجازة منسوخ من «موظفين ← صحة» 1.20.0 (seha-extension/seha.js) بدون تغيير في منطقه.
     الفروق: التخزين في الذاكرة (storage.session) بدل القرص · الانتظار من الخلفية (التبويب المخفي مؤقتاته بطيئة) ·
     الشاشة: نجرّب والتبويب بالخلفية أول (مع raf.js)، ولو ما مشى فالخلفية bg.js تجيب التبويب قدام بس لو الجهاز كله متروك، وترجّع تبويب الموظف بعدها.
   ========================================================================== */
(() => {
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  if (globalThis.__sabaCheck?.()) return;                   // نسخة شغّالة موجودة (النسخة اليتيمة بعد تحديث الأداة ما تنحسب)
  globalThis.__sabaCheck = alive;
  const TOP = window === window.top;
  const BORN = Date.now();
  // الذاكرة بس — رقم الهوية والنتيجة والملف ما ينكتبون على القرص. والكتابة لفحص خلص (أو توقف) ما تنحفظ: ما يبقى شي بعد الرد.
  const S = chrome.storage.session;
  const ST = {
    get: (...a) => S.get(...a),
    set: async o => {
      const job = (await S.get("sabaChkBusy")).sabaChkBusy?.job, out = {};
      for (const [k, v] of Object.entries(o)) if (!(v && v.at) || v.at === job) out[k] = v;
      if (Object.keys(out).length) await S.set(out);
    },
  };
  let MY_TAB = null, myJob = false;
  let swWhy = "account";                                    // ليش ما تبدّل الحساب (account = الفرع مو في قائمته · nolist = القائمة ما انفتحت)
  let epoch = 0, runEp = 0, srBusy = false;                // epoch يزيد لما الفحص يخلص أو يتوقف → أي بحث شغّال من قبل يوقف عند أول انتظار

  /* ---------- 1) هل الموظف يستخدم صحتي؟ (آخر حركة — الخلفية ما تلمس الصفحة قبل 6 دقايق منها) ---------- */
  // (1.1.2) مو بس يد الموظف: أداة ثانية تشتغل في صحتي (مثل «موظفين ← صحة» لما الموظف يضغط 🔍 من اللوحة أو يرفع إجازة) = استخدام بعد.
  //   قبل كانت تنحسب حركة الماوس والكيبورد الحقيقية بس، فكنا نحدّث الصفحة ونبحث فوق شغل الأداة الثانية (تجربة 29/12: بحث الموظف ضاع).
  //   نعرفها من شيئين ما تسويهم صحة نفسها: (أ) رقم هوية (10 أرقام) ينكتب بسكربت في أي خانة وهو مو هوية طلبنا · (ب) علامة بحث أداة الموظفين على الصفحة.
  let srInp = null, typedId = "", typing = false;            // خانة البحث اللي كتبنا فيها · هوية طلبنا · «الكتابة الحين كتابتنا»
  let useNow = () => {};                                     // «صحتي مستخدمة الحين» → الخلفية توقف الفحص لو شغّال، وما تلمس الصفحة 6 دقايق
  const idLike = v => /^\d{10}$/.test(v);
  const fieldVal = () => (srInp && srInp.isConnected ? String(srInp.value || "").trim() : null);
  const fieldMine = id => fieldVal() === id;                 // خانة البحث لسى فيها هوية طلبنا؟ (غير كذا: اللي في الجدول ممكن مو نتيجتنا)
  const fieldTaken = id => { const v = fieldVal(); return !!v && idLike(v) && v !== id; };   // انكتبت فيها هوية ثانية
  (() => {
    let last = 0, mx = null, my = null;
    useNow = () => { const n = Date.now(); if (n - last < 5000) return; last = n; try { if (alive()) chrome.storage.local.set({ sabaChkUseAt: n }); } catch { /* الأداة انعادت */ } };
    const mark = e => {
      if (e.type === "mousemove") {                         // كروم يرسل mousemove وهمي لما الصفحة تتغيّر تحت المؤشر — نحسب بس لو المؤشر تحرّك فعلاً
        const moved = mx !== null && (e.screenX !== mx || e.screenY !== my); mx = e.screenX; my = e.screenY;
        if (!moved) return;
      }
      if (!e.isTrusted) return;                             // حركة الموظف نفسه بس (كتابة الأدوات وسكربتات الصفحة ما تنحسب)
      if (e.target?.id === "saba-check-host") return;        // زر «إيقاف» حقنا — له رسالته
      useNow();
    };
    for (const t of ["pointerdown", "mousedown", "keydown", "wheel", "touchstart", "mousemove"]) addEventListener(t, mark, { capture: true, passive: true });
    addEventListener("input", e => {                          // (أ) كتابة بسكربت (مو من الكيبورد — الكيبورد محسوب فوق)
      if (e.isTrusted || typing) return;
      const t = e.target, v = t && /^(INPUT|TEXTAREA)$/.test(t.tagName || "") ? String(t.value || "").trim() : "";
      if (idLike(v) && v !== typedId) useNow();
    }, { capture: true, passive: true });
    if (TOP) try { new MutationObserver(() => useNow()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-saba-search"] }); } catch { /* */ }   // (ب)
  })();

  /* ---------- 2) الشريط الظاهر وقت الفحص + زر الإيقاف ---------- */
  let host = null, noteEl = null;
  function banner(on) {
    if (!TOP) return;
    if (!on) { host?.remove(); host = noteEl = null; return; }
    if (host?.isConnected) return;
    host = document.createElement("div"); host.id = "saba-check-host";
    const r = host.attachShadow({ mode: "open" });
    r.innerHTML = `<style>
      .b{all:initial;position:fixed;z-index:2147483646;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:10px;align-items:center;direction:rtl;
        font:600 14px/1.4 "Segoe UI",Tahoma,Arial,sans-serif;color:#fff;background:#0B6E4F;border-radius:999px;padding:8px 10px 8px 16px;box-shadow:0 6px 24px rgba(0,0,0,.28)}
      button{all:initial;cursor:pointer;font:700 13px "Segoe UI",Tahoma,Arial,sans-serif;color:#0B6E4F;background:#fff;border-radius:999px;padding:5px 14px}
    </style><div class="b" role="status"><span id="n">🔎 فحص إجازة — لحظات وأرجّع صفحتك</span><button id="x" type="button">إيقاف</button></div>`;
    noteEl = r.getElementById("n");
    r.getElementById("x").addEventListener("click", () => { epoch++; try { chrome.runtime.sendMessage({ t: "stop" }); } catch { /* */ } banner(false); });
    (document.documentElement || document.body).append(host);
  }
  const note = msg => { if (TOP && noteEl) noteEl.textContent = "🔎 " + String(msg).slice(0, 90); };

  /* ---------- 3) الانتظار من الخلفية (مؤقتات التبويب المخفي تتأخر لدقيقة) + الإيقاف ---------- */
  const nap = ms => new Promise(res => {
    let done = false;
    const fin = () => { if (done) return; done = true; clearTimeout(t); res(); };
    const t = setTimeout(fin, ms + 2500);
    try { chrome.runtime.sendMessage({ t: "sleep", ms }, () => { void chrome.runtime.lastError; fin(); }); } catch { /* الأداة انعادت — المؤقت يكمل */ }
  });
  const gone = () => srBusy && runEp !== epoch;             // البحث اللي أنا فيه انتهى فحصه (خلص/توقف) → أوقف
  const srWait = async ms => { if (gone()) throw new Error("stopped"); await nap(ms); if (gone()) throw new Error("stopped"); };
  const SR_MAX = 90000;
  const srFresh = c => !!c && c.at && Date.now() - c.at < SR_MAX && !c.done;
  const srSt = (c, step) => ST.set({ sabaSearchSt: { at: c.at, step, t: Date.now() } });
  const srRes = (c, o) => ST.set({ sabaSearchRes: { at: c.at, ...o, t: Date.now() } });
  const srMe = () => "t" + MY_TAB;                           // هوية التبويب (تبقى بعد إعادة التحميل — صحة تعيد التحميل بعد تبديل الحساب)

  // فيه إجازة مفتوحة في الإطار؟ (نسأل قبل ما نبدّل الحساب أو نرجع للقائمة — الاثنين يطلّعون من النموذج). أو صحة طالبة «أنا لست روبوت»؟
  async function blocked(c) {
    if (!document.querySelector('iframe[src*="sickleave"]')) return "";
    const n = Math.random().toString(36).slice(2);
    await ST.set({ sabaChkPeek: { at: c.at, tab: c.tab, n } });
    for (let i = 0; i < 6; i++) { await srWait(300); const f = (await ST.get("sabaChkForm")).sabaChkForm; if (f?.n === n) return f.open ? "form-open" : f.captcha ? "captcha" : ""; }
    return "";
  }


  const norm = s => String(s || "")
    .replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/[ىیئ]/g, "ي").replace(/ک/g, "ك").replace(/ؤ/g, "و").replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[*:：]/g, " ").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const shadowOf = el => el.shadowRoot || (chrome.dom?.openOrClosedShadowRoot ? (() => { try { return chrome.dom.openOrClosedShadowRoot(el); } catch { return null; } })() : null);
  let shadowHosts = [];
  function deepAll(sel) {
    const out = [], hosts = [];
    const walk = r => {
      out.push(...r.querySelectorAll(sel));
      for (const el of r.querySelectorAll("*")) { if ((el.id === "saba-seha-host" || el.id === "saba-check-host")) continue; const sr = shadowOf(el); if (sr) { hosts.push(el); walk(sr); } }
    };
    walk(document); shadowHosts = hosts;
    return out.filter(el => !el.closest("#saba-seha-host, #saba-check-host"));
  }
  // النص الظاهر فقط (بدون سكربتات أو عناصر مخفية)
  const deepText = () => deepAll("*").filter(el => !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(el.tagName) && ownText(el) && visible(el)).map(ownText).join(" ");
  const ownText = el => { let t = ""; for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent; return t.trim(); };
  const CONTROL = "input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=button]):not([type=submit]), select, textarea";
  function controlBelow(labelEl) {
    const L = labelEl.getBoundingClientRect(); if (!L.width) return null;
    let best = null, bestD = 1e9;
    for (const c of deepAll(CONTROL)) {
      if (c.closest("#saba-seha-host, #saba-check-host") || !visible(c)) continue;
      const R = c.getBoundingClientRect();
      const dy = R.top - L.bottom;
      if (dy < -6 || dy > 70) continue;
      const overlap = Math.min(L.right, R.right) - Math.max(L.left, R.left);
      if (overlap < Math.min(L.width, R.width) * 0.3) continue;
      const d = dy + Math.abs(R.right - L.right) * 0.05;   // RTL: العنوان على يمين الخانة
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }
  function controlFor(labelEl) {
    if (labelEl.htmlFor) { const c = document.getElementById(labelEl.htmlFor); if (c && c.matches(CONTROL)) return c; }
    const geo = controlBelow(labelEl); if (geo) return geo;
    let node = labelEl;
    for (let i = 0; i < 4 && node; i++) {
      node = node.parentElement; if (!node) break;
      const list = [...node.querySelectorAll(CONTROL)].filter(c => visible(c) && !c.disabled);
      if (!list.length) continue;
      // أول خانة بعد العنوان في ترتيب الصفحة
      const after = list.find(c => labelEl.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
      return after || list[0];
    }
    return null;
  }
  function setValue(el, v) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, v);
    ["input", "change", "keyup", "blur"].forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
  }
  const isSearchPage = t => /بحث عن اجازه مرضيه|نتائج البحث/.test(t);
  const isFormPage = t => !isSearchPage(t) && (/نوع الاجازه/.test(t) || /معلومات مقدم طلب|التوصيات/.test(t));
  // ---------- الحساب المفتوح في صحة ----------
  function currentAccountText() {
    return [...document.querySelectorAll("body *")]
      .filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host, #saba-check-host"))
      .map(el => ({ el, r: el.getBoundingClientRect(), t: el.textContent.trim() }))
      .filter(x => x.r.top >= 0 && x.r.top < 110 && x.t.length < 120 && /مجمع|شركة|عيادات/.test(x.t) && !/منشأة|منشاه/.test(x.t) && !/منشأة/.test(x.el.parentElement?.textContent || ""))
      .map(x => x.t).join(" | ");
  }
  function accountItems() {
    return deepAll("*").filter(el => visible(el) && /^منشا(ه|ة)/.test(norm(ownText(el))))
      .map(el => { const box = el.closest("a, li, button, [role=menuitem], .dropdown-item") || el.parentElement?.parentElement || el; return { el, box, t: norm(box.textContent) }; });
  }
  function pickAccountItem(acc) {
    const key = norm(acc.key), want = norm(acc.role);
    const items = accountItems().filter(x => x.t.includes(key));
    return items.find(x => x.t.includes(want)) || items.find(x => /اجازات المرضيه/.test(x.t) && /مدخل/.test(x.t)) || items.find(x => /اجازات المرضيه/.test(x.t)) || null;
  }
  const textEls = t => {
    const all = deepAll("a, button, span, li, div, p")
      .filter(el => !el.closest("#saba-seha-host, #saba-check-host") && el.childElementCount <= 2 && norm(el.textContent) === norm(t));
    const out = all.filter(el => !all.some(o => o !== el && el.contains(o)));   // الأعمق فقط
    if (out.length) return out;
    // (1.9.8) احتياط: العنوان داخل عنصر فيه أيقونات كثيرة (ما كان يلقاه و«افتح النموذج» ما يسوي شي)
    return deepAll("a, button, span, li, div, p, [role=menuitem], [role=button]").filter(el => !el.closest("#saba-seha-host, #saba-check-host") && norm(ownText(el)) === norm(t));
  };
  const clickable = el => el.closest("a, button, [role=button], [role=menuitem]") || el;
  const evAt = el => { const r = el.getBoundingClientRect(); return { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
  const realClick = el => { el = clickable(el); const o = evAt(el);
    [["pointerdown", PointerEvent], ["mousedown", MouseEvent], ["pointerup", PointerEvent], ["mouseup", MouseEvent], ["click", MouseEvent]].forEach(([t, C]) => el.dispatchEvent(new C(t, o))); };
  // قائمة «الخدمات» في صحة تنفتح بمرور الماوس (مو بالضغط)
  const hover = el => { for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) { const o = evAt(el);
    [["pointerover", PointerEvent], ["mouseover", MouseEvent], ["mousemove", MouseEvent]].forEach(([t, C]) => n.dispatchEvent(new C(t, o)));
    [["pointerenter", PointerEvent], ["mouseenter", MouseEvent]].forEach(([t, C]) => n.dispatchEvent(new C(t, { ...o, bubbles: false }))); } };
  /* ---------- البحث بالهوية (منسوخ من «موظفين ← صحة» 1.20.0 — مجرّب على كمبيوتر البيت) ---------- */
  const srClean = el => String(el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim();
  function srRead() {
    for (const tb of deepAll("table").filter(visible)) {
      const trs = [...tb.querySelectorAll("tbody tr")].filter(tr => tr.children.length > 1 && srClean(tr));
      const rows = trs.map(tr => [...tr.children].map(srClean));
      if (rows.length) { let H = [...tb.querySelectorAll("thead th, thead td")].map(srClean); if (!H.length) H = [...tb.querySelectorAll("tr th")].map(srClean); return { headers: H, rows, els: trs }; }
    }
    const CELL = "[role=cell], [role=gridcell], mat-cell, .mat-cell, .mat-mdc-cell";
    const rws = deepAll("[role=row], mat-row, .mat-row, .mat-mdc-row").filter(r => visible(r) && r.querySelector(CELL));
    if (rws.length) return { headers: deepAll("[role=columnheader], mat-header-cell, .mat-header-cell, .mat-mdc-header-cell").filter(visible).map(srClean), rows: rws.map(r => [...r.querySelectorAll(CELL)].map(srClean)), els: rws };
    return null;
  }
  const srLoading = () => deepAll("mat-spinner, mat-progress-spinner, .spinner, .loader, .loading, [role=progressbar], ngx-spinner, .ngx-spinner-overlay, .dataTables_processing").some(visible);
  async function srResults(g) {
    // (1.12.1) ما نقبل إلا صفوف فيها نفس الهوية — قبل كانت الجدول القديم (كل الطلبات) يُقرأ قبل ما توصل نتيجة البحث
    const id = String(g.id), t0 = Date.now();
    await srWait(1500);
    let r = null, empty = 0, sure = false, odd = 0;                             // odd: «لم يعثر» ظاهرة والخانة مو فيها هويتنا → ما نطوّل، نرجّع «مو واضحة»
    while (Date.now() - t0 < 40000) {
      r = srRead();
      if (!srLoading()) {
        if (r && r.rows.some(x => x.join(" ").includes(id))) break;
        if (fieldTaken(id)) { useNow(); await srWait(1500); break; }              // هوية ثانية في الخانة → نبلّغ «مستخدمة» (الخلفية توقفنا هنا)، وما نعتمد اللي في الجدول
        if (!r && (deepAll(".dataTables_empty").some(visible) || /لم يعثر على|لا توجد|لا يوجد|no data|no records|لم يتم العثور|لا يوجد نتائج/i.test(deepText()))) { if (!fieldMine(id)) { empty = 0; if (++odd >= 6) break; } else if (++empty >= 3 && isSearchPage(norm(deepText()))) { sure = true; break; } } else empty = 0;   // صحة: «لم يعثر على أية سجلات»
      }
      await srWait(500);
    }
    if (sure && !fieldMine(id)) sure = false;
    const mine = r ? r.rows.filter(x => x.join(" ").includes(id)) : [];
    srSt(g, `f:rows ${r ? r.rows.length : "-"} mine ${mine.length} ${Math.round((Date.now() - t0) / 1000)}s`);
    const out = { headers: r ? r.headers : [], rows: mine, ...(mine.length || !r ? {} : { note: "other-rows" }), ...(mine.length || sure ? {} : { unsure: true }) };
    return out;
  }
  /* (1.12.3) نفتح «👁» لكل صف (أحدث 3) ونقرأ التفاصيل (تواريخ الإجازة الحقيقية) ثم نرجع — ما نضغط غير العين */
  // (1.12.4) زر الرجوع من صفحة تفاصيل الإجازة (👁 يفتح صفحة داخل الإطار، مو نافذة)
  const srBackBtn = () => deepAll("button, a, [role=button], input[type=button]").filter(visible)
    .find(b => { const t = norm(b.value || b.textContent || ""); return t.length < 25 && /(^|\s)(رجوع|الرجوع|عوده|العوده|اغلاق|الغاء الرجوع)(\s|$)/.test(t); });
  const srModal = () => deepAll("[role=dialog], mat-dialog-container, .modal.show, .modal.in, .p-dialog, .cdk-overlay-pane, .swal2-popup").filter(visible).pop() || null;
  function srEye(tr) {
    // (1.12.9) صحة: <a title="عرض" onclick="Show(..)"><i class="fa fa-eye"> — ولا نلمس «تعديل» (Create) أو «طباعة» (Print) أبد
    const exact = tr.querySelector('a[onclick^="Show"], a[title="عرض"]') || tr.querySelector("i.fa-eye")?.closest("a, button");
    if (exact) return exact;
    const cands = [...tr.querySelectorAll("button, a, [role=button], i, svg, img, span, mat-icon")].filter(visible);
    const sig = el => `${el.className?.baseVal ?? el.className ?? ""} ${el.getAttribute?.("title") || ""} ${el.getAttribute?.("aria-label") || ""} ${el.getAttribute?.("mattooltip") || ""} ${el.getAttribute?.("src") || ""} ${el.tagName === "MAT-ICON" ? el.textContent : ""}`;
    let el = cands.find(e => /eye|view|visibility|عرض|تفاصيل|preview|show/i.test(sig(e)));
    if (!el) el = cands.filter(e => (/^(BUTTON|A)$/.test(e.tagName) || e.getAttribute?.("role") === "button") && !/تعديل|طباعه|طباعة|print|pencil|edit|Create|Print/i.test(sig(e) + " " + (e.getAttribute?.("onclick") || ""))).pop();
    return el ? (el.closest("button, a, [role=button]") || el) : null;
  }
  // (1.12.8) صفحة التفاصيل كلها خانات (القيم مو نص) → نقرأ العنوان وجنبه [القيمة]
  function srPageText() {
    const out = [];
    const walk = n => {
      if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, " ").trim(); if (t) out.push(t); return; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|SVG)$/i.test(n.tagName) || (n.id === "saba-seha-host" || n.id === "saba-check-host")) return;
      if (n.tagName === "INPUT" || n.tagName === "TEXTAREA") { if (!/^(hidden|checkbox|radio|button|submit)$/i.test(n.type || "")) out.push(`[${String(n.value || "").trim()}]`); return; }
      if (n.tagName === "SELECT") { out.push(`[${n.selectedOptions?.[0]?.text?.trim() || ""}]`); return; }
      if (n.shadowRoot) walk(n.shadowRoot);
      for (const c of n.childNodes) walk(c);
    };
    try { walk(document.body); } catch { /* */ }
    return out.join(" ");
  }
  const srDet = (g, k, o) => ST.set({ sabaDetailRes: { at: g.at, idx: k, how: o.how || "", err: o.err || "", text: String(o.text || "").replace(/\s+/g, " ").slice(0, 3500), t: Date.now() }, sabaDetail: { at: g.at, idx: k, done: true, t: Date.now() } });
  async function srDetailOne(g, k) {
    const id = String(g.id), r = srRead(), trs = r ? r.els.filter(tr => srClean(tr).includes(id)) : [];
    const tr = trs[k]; if (!tr) return srDet(g, k, { err: "no-row" });
    const eye = srEye(tr); if (!eye) return srDet(g, k, { err: "no-eye" });
    const txt0 = deepText(), t0 = Date.now();
    realClick(eye);
    while (Date.now() - t0 < 15000) {                                           // نفس الصفحة (نافذة/تغيّر داخلي) — لو انفتحت صفحة جديدة هالسكربت يموت والجديد يكمل
      await srWait(500);
      if (srLoading()) continue;
      const m = srModal();
      if (m && srClean(m).length > 30) { await srWait(800); return srDet(g, k, { text: srPageText(), how: "modal" }); }
      const t = deepText(); if (t !== txt0 && Math.abs(t.length - txt0.length) > 80) { await srWait(1200); return srDet(g, k, { text: srPageText(), how: "inline" }); }
    }
    return srDet(g, k, { err: "no-change" });
  }
  const blobB64 = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = rej; fr.readAsDataURL(b); });
  const isPdf = async b => !!b && b.size > 500 && (await b.slice(0, 4).text()) === "%PDF";
  async function srPdf(g) {
    const r = srRead(), id = String(g.id);
    const trs = r ? r.els.filter(tr => srClean(tr).includes(id)) : [];
    if (!trs.length) return { pdfErr: "no-row" };
    const H = r.headers || [];
    let si = H.findIndex(h => /حالة الطلب|^الحالة/.test(h)); if (si < 0) si = H.findIndex(h => /حال/.test(h) && !/الدفع/.test(h));
    const stOf = tr => si >= 0 && tr.children[si] ? srClean(tr.children[si]) : srClean(tr);
    const psl = String(g.psl || "").trim().toUpperCase();
    let k = psl ? trs.findIndex(tr => srClean(tr).toUpperCase().includes(psl)) : -1;
    if (k < 0) k = trs.findIndex(tr => /مكتمل/.test(stOf(tr)));                     // أحدث إجازة مكتملة
    if (k < 0) return { pdfErr: "not-complete", pdfSt: stOf(trs[0]) };
    const tr = trs[k], st = stOf(tr);
    if (!/مكتمل/.test(st)) return { pdfErr: "not-complete", pdfSt: st };
    const html = tr.outerHTML, m = html.match(/Print\D{0,8}(\d{5,})/i) || html.match(/Show\D{0,8}(\d{5,})/i);
    if (!m) return { pdfErr: "no-print", pdfSt: st };
    const base = location.origin;
    const tokOf = d => d.querySelector('input[name="__RequestVerificationToken"]')?.value || "";
    const getPdf = async (sid, idn, cid, tok) => {
      const fd = new FormData(); fd.append("SickLeaveId", sid); fd.append("IdNumber", idn); fd.append("CompanionId", cid || ""); if (tok) fd.append("__RequestVerificationToken", tok);
      const res = await fetch(base + "/Signature/GetSickleavePdf", { method: "POST", body: fd, credentials: "include" });
      return res.ok ? res.blob() : null;
    };
    let b = await getPdf(m[1], id, g.cid || "", tokOf(document));
    if (!(await isPdf(b))) {                                                            // احتياط: نفتح صفحة الطباعة (مثل الأيقونة) وناخذ بياناتها منها
      const fd = new FormData(); const t0 = tokOf(document); if (t0) fd.append("__RequestVerificationToken", t0);
      const pr = await fetch(base + "/ar/SickLeave/Print/" + m[1], { method: "POST", body: fd, credentials: "include" });
      const txt = pr.ok ? await pr.text() : "", d = new DOMParser().parseFromString(txt, "text/html");
      const v = re => (txt.match(re) || [])[1] || "";
      const sid = v(/\bId\s*=\s*['"]?(\d{5,})/) || m[1], idn = v(/PatientId\s*=\s*['"]?(\d{10})/) || id, cid = d.querySelector("#CompanionIdNumber")?.value || g.cid || "";
      b = await getPdf(sid, idn, cid, tokOf(d));
    }
    if (!(await isPdf(b))) return { pdfErr: "not-pdf", pdfSt: st };
    if (b.size > 2.5 * 1024 * 1024) return { pdfErr: "too-big", pdfSt: st };
    return { pdf: { b64: await blobB64(b), size: b.size }, pdfSt: st, pdfRow: k };
  }
  // صفحة التفاصيل انفتحت كصفحة جديدة داخل الإطار → نقرأها هنا
  if (!TOP && /sickleave/i.test(location.hostname)) nap(300).then(() => { try { ST.get("sabaDetail", async d => {
    const j = d?.sabaDetail; if (!j || j.done || Date.now() - j.t > 40000) return;
    const t0 = Date.now(); let t = "";
    while (Date.now() - t0 < 15000) { await srWait(600); if (srLoading()) continue; t = deepText(); if (t.length > 300) { for (let k = 0; k < 10 && !/\[\d{4}-\d{2}-\d{2}\]|\[\d{2}[-\/]\d{2}[-\/]\d{4}\]/.test(srPageText()); k++) await srWait(500); t = srPageText(); break; } }
    srDet({ at: j.at }, j.idx, t ? { text: t, how: "page" } : { err: "empty" });
  }); } catch { /* الأداة انعادت */ } });
  // (1.12.9) نفس المنشأة لها دورين (مدخل/مدقق) — صفحة البحث تبع «مدخل الإجازات المرضية»
  const currentRoleText = () => [...document.querySelectorAll("body *")]
    .filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host, #saba-check-host"))
    .map(el => ({ el, r: el.getBoundingClientRect(), t: el.textContent.trim() }))
    .filter(x => x.r.top >= 0 && x.r.top < 110 && x.r.width > 0 && /^(مدخل|مدقق)/.test(x.t) && !/منشأة|منشاه/.test(x.el.parentElement?.textContent || ""))
    .map(x => x.t).join(" | ");
  const accHas = acc => { if (!acc || !norm(currentAccountText() || "").includes(norm(acc.key))) return false; const r = norm(currentRoleText()); return !acc.role || !r || r.includes(norm(acc.role).split(" ")[0]); };
  // (1.1.1) عناصر الحسابات موجودة في صفحة صحة دايماً (‎.menu-roles li)، بس القائمة عليها حركة (transition) ما تكتمل والتبويب مخفي فتبقى مخفية
  //   (وهذا سبب «قائمة الحسابات ما انفتحت» في تجارب 28–29/12). فما نفتح القائمة ولا نشترط إن العنصر ظاهر: نختار عنصر الفرع بدور الطلب
  //   («مدخل الإجازات المرضية») ونضغطه مباشرة — مجرّب على صحة الحقيقية والتبويب مخفي. ولا نضغط دور ثاني لنفس المنشأة أبداً (مدقق / تراخيص…).
  const roleItems = () => {
    let ls = [...document.querySelectorAll(".menu-roles li")];
    if (!ls.length) ls = [...document.querySelectorAll("li")].filter(li => !li.closest("#saba-seha-host, #saba-check-host") && /^منشا(ه|ة)/.test(norm(li.textContent)));   // صحة غيّرت اسم القائمة؟ أي عنصر يبدأ بـ«منشأة»
    return ls.map(li => ({ li, t: norm(li.textContent), cur: li.classList.contains("active") }));
  };
  async function switchAcc(acc) {
    const all = roleItems();
    if (all.length) {
      const key = norm(acc.key), want = norm(acc.role || "مدخل الإجازات المرضية");
      const hit = all.filter(x => x.t.includes(key) && x.t.includes(want));
      const pick = hit.find(x => !x.cur) || hit[0];
      if (!pick) { swWhy = "account"; return false; }                              // الفرع مو في قائمة هالحساب بدور الطلب = ما عنده صلاحيته
      pick.li.click();                                                           // الصفحة ترسل طلب التبديل وتعيد التحميل لحالها
      return true;
    }
    for (let round = 0; round < 2; round++) {                                      // احتياط: القائمة مو في الصفحة أصلاً → الطريقة القديمة (نفتحها ونضغط الظاهر)
      let item = pickAccountItem(acc);
      if (!item && !accountItems().length) {
        const head = [...document.querySelectorAll("body *")].filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host, #saba-check-host") && visible(el))
          .find(el => { const r = el.getBoundingClientRect(); const t = el.textContent.trim(); return r.top >= 0 && r.top < 110 && /مجمع|شركة|عيادات/.test(t) && !/منشأة/.test(t); });
        if (!head) { swWhy = "nolist"; return false; }
        realClick(head);
        for (let i = 0; i < 16 && !item; i++) { await srWait(250); item = pickAccountItem(acc); }
      }
      if (!item) { swWhy = accountItems().length ? "account" : "nolist"; if (swWhy === "account") { try { realClick(document.body); } catch {} } return false; }
      try { item.box.scrollIntoView({ block: "nearest" }); } catch {}
      await srWait(150);
      if (item.el.isConnected && visible(item.el)) { realClick(item.el); return true; }
      await srWait(700);                                                          // القائمة تقفّلت تحتنا → نعيد فتحها
    }
    swWhy = "nolist"; return false;
  }
  async function srTop(c) {
    if (srBusy || !srFresh(c)) return; srBusy = true; runEp = epoch;
    try {
      // (1.12.9) أكثر من تبويب صحة مفتوح → واحد بس يشتغل
      await srWait(Math.random() * 400);
      const lk = (await ST.get("sabaSearchLock")).sabaSearchLock;
      if (lk && lk.at === c.at && lk.me !== srMe()) return;
      await ST.set({ sabaSearchLock: { at: c.at, me: srMe() } }); await srWait(300);
      if ((await ST.get("sabaSearchLock")).sabaSearchLock?.me !== srMe()) return;
      await ST.set({ sabaSearchAck: { at: c.at } });
      for (let i = 0; i < 20 && !currentAccountText(); i++) await srWait(500);
      if (!currentAccountText()) { note("سجّل دخولك في صحة واختر الحساب، وبعدها اضغط «افتح في صحة» مرة ثانية"); srRes(c, { error: "login" }); return srSt(c, "login"); }
      const blk = await blocked(c); if (blk) { srRes(c, { error: blk }); return srSt(c, blk); }   // إجازة مفتوحة → ما نبدّل ولا نطلع منها · تحدي «لست روبوت» → نوقف
      if (c.account && !accHas(c.account)) {
        if (c.noSwitch) { srRes(c, { error: "not-on" }); return srSt(c, "not-on"); }      // البوت اختار هالجهاز لأنه على نفس الفرع — لو تغيّر ما نبدّل
        note(`أبدّل الحساب إلى: ${c.account.key}…`);
        await ST.set({ sabaChkSw: { at: c.at } });
        if (!(await switchAcc(c.account))) { await ST.set({ sabaChkSw: null }); note(`ما لقيت حساب «${c.account.key}» في قائمتك — بدّله يدوياً واضغط مرة ثانية`); srRes(c, { error: swWhy }); return srSt(c, swWhy); }
        for (let i = 0; i < 70 && !accHas(c.account); i++) await srWait(300);   // طلب التبديل ياخذ ثواني (قسناه 5 ثواني والتبويب مخفي) ثم الصفحة تعيد التحميل
        if (!accHas(c.account)) { note("الحساب ما تبدّل — جرّب مرة ثانية"); srRes(c, { error: "noswitch" }); return srSt(c, "noswitch"); }
        await srWait(1200);
      }
      // الإجازات المرضية ← الهوية ← بحث، ونتأكد إنها تمّت (بعد تبديل الحساب صحة أحياناً تنقل للرئيسية متأخر وتشيل الصفحة)
      const deadline = c.at + (c.mode === "status" ? (c.detail ? 240e3 : 120e3) : 90e3);
      // (1.13.1) عنصر القائمة الجانبية (مو مسار الصفحة فوق «breadcrumb» — هذاك ما يسوي شي)
      const sideLink = () => [...document.querySelectorAll('[role=menuitem], .ant-menu-item')].find(el => visible(el) && el.textContent.trim() === "الإجازات المرضية")
        || textEls("الإجازات المرضية").find(el => visible(el) && !el.closest(".breadcrumb, .breadcrumb-item, nz-breadcrumb")) || null;
      // (1.12.7) نرجع لقائمة الإجازات بالضغط على «الإجازات المرضية» (يطلع من صفحة 👁) — وضع «حالة» بس (كمبيوتر البيت)
      const toList = async () => { const l = sideLink(); if (!l) return; hover(l); realClick(l); await srWait(3000); };
      const go = async (detIdx) => {
        let last = "";
        for (let attempt = 1; attempt <= 3 && Date.now() < deadline; attempt++) {
          if (/لا تملك الصلاحيات/.test(document.body.innerText)) { const home = textEls("الصفحة الرئيسية").find(visible); if (home) { realClick(home); await srWait(2000); } }
          if (!document.querySelector('iframe[src*="sickleave"]')) {               // مو في صفحة الإجازات المرضية → الخدمات ← الإجازات المرضية
            const find = async (txt, tries) => { for (let i = 0; i < tries; i++) { const el = textEls(txt).find(visible); if (el) return el; await srWait(250); } return null; };
            let link = sideLink();
            if (!link) { const svc = await find("الخدمات", 40); if (svc) { hover(svc); link = await find("الإجازات المرضية", 6); if (!link) { realClick(svc); hover(svc); link = await find("الإجازات المرضية", 8); } } }
            if (!link) link = textEls("الإجازات المرضية")[0] || null;
            if (!link) return "nav";
            hover(link); realClick(link);
          } else if (c.mode === "status" && attempt === 1 && detIdx === 0) await toList();   // ممكن الإطار واقف على صفحة تفاصيل من فحص قبل
          srSt(c, `search ${attempt}${detIdx ? " #" + detIdx : ""}`);
          await ST.set({ sabaSearchGo: { at: c.at, tab: c.tab, id: c.id, n: attempt, mode: c.mode || "", detail: !!c.detail, detIdx, psl: c.psl || "", ...(c.pdf ? { pdf: true, cid: c.cid || "" } : {}) } });
          if (attempt === 1 && !detIdx) note(`أدوّر على ${c.name || "المراجع"} في الإجازات المرضية…`);
          let st = "";
          for (let i = 0; i < (c.mode === "status" ? 160 : 50) && Date.now() < deadline && !/^(done|nofield|form-open|noperm|captcha)/.test(st); i++) { await srWait(400); const x = (await ST.get("sabaSearchSt")).sabaSearchSt || {}; st = x.at === c.at ? x.step || "" : ""; }
          if (st === "noperm" && attempt < 3) {                                    // صفحة «لا تملك الصلاحيات» → الرئيسية ونعيد من الخدمات
            note("صحة قالت «لا تملك الصلاحيات» — أرجع للرئيسية وأعيد…");
            const home = textEls("الصفحة الرئيسية").find(visible);
            if (home) realClick(home); else location.hash = "#/Dashboard";
            for (let k = 0; k < 20 && document.querySelector('iframe[src*="sickleave"]'); k++) await srWait(300);
            await srWait(2500); continue;
          }
          if (/^(done|nofield|form-open|noperm|captcha)/.test(st)) return st;
          last = st;
          await srWait(1500);                                                       // ما خلص — نعيد (الصفحة اتغيّرت تحتنا)
        }
        return "timeout " + (last || "");
      };
      let st = await go(0);
      if (st === "nav") { note("افتح: الخدمات ← الإجازات المرضية، وبعدها اضغط مرة ثانية"); srRes(c, { error: "nav" }); return srSt(c, "nav"); }
      if (st !== "done") { srRes(c, { error: st }); return st.startsWith("timeout") ? srSt(c, "nofield timeout") : undefined; }
      if (c.mode === "status" && c.detail) {
        // (1.12.7) 👁 ممكن تفتح صفحة جديدة داخل الإطار (السكربت القديم يموت) → السكربت الجديد يقرأ التفاصيل، وإحنا نرجع للقائمة ونعيد للصف اللي بعده
        const part = (await ST.get("sabaSearchPart")).sabaSearchPart || {};
        const res = part.at === c.at ? { headers: part.headers || [], rows: part.rows || [], ...(part.note ? { note: part.note } : {}), ...(part.unsure ? { unsure: true } : {}) } : { headers: [], rows: [], unsure: true };
        const psl = String(c.psl || "").trim().toUpperCase();
        const pslRow = psl ? res.rows.findIndex(r => r.some(v => String(v).trim().toUpperCase() === psl)) : -1;
        if (pslRow >= 0) res.pslRow = pslRow;                                     // (1.12.9) رمز الخدمة حقنا موجود في الجدول → هي نفسها، ما نحتاج نفتح 👁
        const n = pslRow >= 0 ? 0 : Math.min(3, res.rows.length), details = [];
        for (let i = 0; i < n; i++) {
          if (i > 0) { await toList(); const s2 = await go(i); if (s2 !== "done") { details.push({ err: s2 }); break; } }
          let d = null;
          for (let k = 0; k < 50 && !d && Date.now() < deadline; k++) { await srWait(500); const x = (await ST.get("sabaDetailRes")).sabaDetailRes; if (x && x.at === c.at && x.idx === i) d = x; }
          details.push(d ? { text: d.text || "", how: d.how || d.err || "" } : { err: "no-detail" });
          srSt(c, `f:detail ${i + 1}/${n} ${d ? (d.how || d.err) + " " + String(d.text || "").length : "none"}`);
        }
        await toList();
        srRes(c, { ...res, details });
      }
      return;
    } finally { srBusy = false; }
  }
  async function srFrame(g) {
    if (srBusy || !g || Date.now() - g.at > SR_MAX || g.done || !/sickleave/i.test(location.hostname)) return; srBusy = true; runEp = epoch;
    try {
      let diag = "";
      for (let i = 0; i < 50; i++) {
        const t = norm(deepText());
        // فيه إجازة مفتوحة (ممكن موظف في نصها) → ما نضغط «رجوع» ونضيّع شغله
        if (isFormPage(t)) { srSt(g, "form-open"); await ST.set({ sabaSearchGo: { ...g, done: true } }); return; }
        if (captchaUp()) { srSt(g, "captcha"); await ST.set({ sabaSearchGo: { ...g, done: true } }); return; }
        // (1.12.5) «لا تملك الصلاحيات لإتمام العملية» داخل الإطار (يصير بعد تبديل الحساب) → الإطار العلوي يرجع للرئيسية ويعيد
        if (/لا تملك الصلاحيات/.test(t)) { if (i >= 4) { srSt(g, "noperm"); return; } await srWait(500); continue; }
        if (t.length < 300 && /(^|\s)401(\s|$)|unauthorized|access is denied/i.test(t)) { if (i >= 3) { srSt(g, "nofield 401"); return; } await srWait(500); continue; }
        const btn = textEls("بحث").map(clickable).find(el => visible(el) && /^(BUTTON|A|INPUT)$/.test(el.tagName))
          || deepAll("button, input[type=submit], input[type=button], a, [role=button]").find(b => visible(b) && norm(b.value || b.textContent) === "بحث");
        // خانة الهوية: من العنوان («رقم هوية / إقامة المريض /المرافق»)، ولو ما لقيناه: أول خانة نص في نموذج البحث (هي أول خانة فوق يمين)
        // العنوان نفسه (الأعمق) — مو الصندوق اللي فيه العنوان والخانة (كان يختار الخانة اللي تحته: تاريخ هجري)
        const labs = deepAll("label, span, div, p, h6, small").filter(el => el.childElementCount <= 2 && visible(el) && /رقم هويه/.test(norm(el.textContent)) && /المريض/.test(norm(el.textContent)) && norm(el.textContent).length < 60);
        const lab = labs.find(el => !labs.some(o => o !== el && el.contains(o)));
        const isDate = x => !!x && /date|calendar|datepicker|hijri|تاريخ/i.test([x.className, x.placeholder, x.name, x.id, x.parentElement?.className, x.parentElement?.parentElement?.className].join(" "));
        let inp = lab && (controlFor(lab) || controlBelow(lab));
        if (inp && (!/^(INPUT|TEXTAREA)$/.test(inp.tagName) || isDate(inp))) inp = null;
        if (!inp && btn) {
          let box = btn.parentElement; for (let k = 0; k < 8 && box && !box.querySelector("input"); k++) box = box.parentElement;
          inp = box ? [...box.querySelectorAll("input")].find(x => visible(x) && !x.disabled && !x.readOnly && /^(text|search|number|tel|)$/.test(x.type) && !isDate(x)) : null;
        }
        diag = `${lab ? "L" : "-"}${inp ? "I" : "-"}${btn ? "B" : "-"} in=${deepAll("input").filter(visible).length} bt=${deepAll("button").filter(visible).length} ${location.hash.slice(0, 30)} [${deepAll("button, a[role=button]").filter(visible).slice(0, 6).map(b => norm(b.textContent).slice(0, 15)).join("|")}] ${location.pathname.slice(0, 40)}`;
        if (!inp && i >= 3 && (g.backs || 0) < 2) { const bk = srBackBtn(); if (bk) { realClick(bk); g.backs = (g.backs || 0) + 1; await srWait(2500); continue; } }   // (1.12.4) عالقين في صفحة تفاصيل → رجوع للقائمة
        if (inp && (btn || i >= 15)) {                                               // ما لقينا زر «بحث» → Enter في الخانة
          // نفضّي فلاتر البحث القديمة أول («إعادة تعيين») عشان ما يدوّر بتاريخ أو حالة من قبل
          const reset = textEls("إعادة تعيين").map(clickable).find(visible) || deepAll("button").find(b => visible(b) && /اعاده تعيين/.test(norm(b.textContent)));
          if (reset && !g.reset) { realClick(reset); g.reset = true; await srWait(700); continue; }
          try { inp.focus(); } catch {}
          srInp = inp; typedId = String(g.id); typing = true; try { setValue(inp, String(g.id)); } finally { typing = false; }
          await srWait(300);
          if (btn) realClick(btn);
          else { for (const type of ["keydown", "keypress", "keyup"]) inp.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true })); try { inp.form?.requestSubmit?.(); } catch {} }
          await ST.set({ sabaSearchGo: { ...g, done: true } });
          if (g.mode === "status") {
            srSt(g, "f:clicked " + diag);
            const out = await srResults(g);
            if (g.pdf) { srSt(g, "f:pdf"); Object.assign(out, await srPdf(g).catch(e => ({ pdfErr: "err " + String(e?.message || e).slice(0, 60) }))); }
            if (!g.detail) await srRes(g, out);
            else {
              await ST.set({ sabaSearchPart: { at: g.at, ...out } });
              const k = g.detIdx || 0;
              const psl = String(g.psl || "").trim().toUpperCase();
              const hasPsl = psl && out.rows.some(r => r.some(v => String(v).trim().toUpperCase() === psl));
              if (out.rows.length > k && !hasPsl) { await ST.set({ sabaDetail: { at: g.at, idx: k, t: Date.now() } }); srSt(g, "done"); await srDetailOne(g, k); return; }
            }
          }
          return srSt(g, "done");
        }
        await srWait(400);
      }
      srSt(g, "nofield " + diag);
    } finally { srBusy = false; }
  }

  /* ---------- 4) حالة الصفحة للخلفية (بعد التحديث): مسجّل دخول؟ وعلى أي فرع؟ ---------- */
  // vis: التبويب ظاهر على الشاشة؟ · raf: «مساعد الخلفية» متركّب؟ · ngv: إصدار إطار الصفحة (للتشخيص بس)
  const pageEnv = () => ({ vis: document.visibilityState, raf: document.documentElement.hasAttribute("data-saba-check"), ngv: String(document.querySelector("[ng-version]")?.getAttribute("ng-version") || "").slice(0, 12) });
  function pageStatus(accs) {
    const acct = currentAccountText();
    if (!acct) {
      const t = document.body?.innerText || "";
      const login = /Account\/Login|login/i.test(location.hash + location.pathname) || /حسابات صحة طبي|تسجيل الدخول|كلمة المرور|رمز التحقق/.test(t);
      return { born: BORN, ready: login && document.readyState === "complete", login: false, on: "" };
    }
    let on = "";
    for (const [k, a] of Object.entries(accs || {})) if (a && accHas(a)) { on = k; break; }
    return { born: BORN, ready: true, login: true, on };
  }
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!TOP || !m || !alive()) return;
    if (m.t === "status") reply({ ...pageStatus(m.accs), ...pageEnv(), captcha: captchaUp() });
    else if (m.t === "alive") reply({ born: BORN });
  });

  // صحة طلبت «أنا لست روبوت» (نافذة التحدي ظاهرة)؟ ما نحاول نتجاوزها أبداً — نوقف ونبلّغ
  const captchaUp = () => [...document.querySelectorAll('iframe[src*="recaptcha"][src*="bframe"], iframe[title*="recaptcha challenge" i], iframe[title*="تحدي"]')]
    .some(f => { const b = f.getBoundingClientRect(), cs = getComputedStyle(f.parentElement?.parentElement || f); return b.width > 150 && b.height > 150 && b.top > -50 && cs.visibility !== "hidden" && cs.display !== "none"; });

  /* ---------- 5) التوصيل ---------- */
  const mine = x => x && (x.tab == null || MY_TAB == null || x.tab === MY_TAB);      // البحث للتبويب اللي حدّثته الخلفية بس
  const run = p => { Promise.resolve(p).catch(e => { if (String(e?.message) !== "stopped") console.warn("saba-check", e); }); };
  // (1.1.1) «إطارات» للصفحة وهي مخفية: raf.js يخزّن طلبات الإطار، وإحنا نرسل له نبضة «saba-chk-frame» وقت الفحص بس.
  //   الوقت بين النبضات من الخلفية (nap) — مو من مؤقتات الصفحة، لأن كروم يخنقها لحد دقيقة والتبويب مخفي.
  let pumping = false;
  async function pump() {
    if (!TOP || pumping) return; pumping = true;
    try { while (alive() && myTurn && document.hidden) { await nap(30); if (myTurn && document.hidden) document.dispatchEvent(new Event("saba-chk-frame")); } }
    finally { pumping = false; }
  }
  let myTurn = false;                                                           // فيه فحص شغّال على تبويبنا الحين
  const setBusy = b => { myJob = !!b && Date.now() - (b.at || 0) < 6 * 60e3; myTurn = myJob && mine(b); banner(myTurn); if (myTurn) pump(); else { typedId = ""; srInp = null; } };
  if (TOP) document.addEventListener("visibilitychange", () => { if (myTurn && document.hidden) pump(); });   // الموظف راح لتبويب ثاني وقت الفحص → نكمل بالنبضة
  // بحث قديم لسى ما وقف (ينتظر أول صحوة) → ننتظره يطلع وبعدها نبدأ
  const start = async (fn, x, first = 0) => { if (first) await nap(first); for (let i = 0; i < 16 && srBusy; i++) await nap(500); run(fn(x)); };
  function boot() {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "session" || !alive()) return;
      if (ch.sabaChkBusy) { if (ch.sabaChkBusy.newValue?.job !== ch.sabaChkBusy.oldValue?.job) epoch++; setBusy(ch.sabaChkBusy.newValue); }
      if (ch.sabaChkStop?.newValue) epoch++;
      if (TOP && ch.sabaSearch?.newValue && ch.sabaSearch.newValue.at !== ch.sabaSearch.oldValue?.at && mine(ch.sabaSearch.newValue)) start(srTop, ch.sabaSearch.newValue);
      if (!TOP && ch.sabaSearchGo?.newValue && mine(ch.sabaSearchGo.newValue)) start(srFrame, ch.sabaSearchGo.newValue);
      if (!TOP && ch.sabaChkPeek?.newValue && mine(ch.sabaChkPeek.newValue) && /sickleave/i.test(location.hostname)) {
        const p = ch.sabaChkPeek.newValue; ST.set({ sabaChkForm: { at: p.at, n: p.n, open: isFormPage(norm(deepText())), captcha: captchaUp() } });
      }
    });
    ST.get(["sabaSearch", "sabaSearchGo", "sabaChkBusy", "sabaChkStop"], st => {
      if (chrome.runtime.lastError || !st) return;
      setBusy(st.sabaChkBusy);
      if (st.sabaChkStop) return;                                                  // الموظف ضغط «إيقاف» → ما نكمل
      // صحة تعيد تحميل الصفحة بعد تبديل الحساب → نكمل من وين وقفنا (لين ٣ محاولات، ولو البحث ما انرسل للحين)
      if (TOP && srFresh(st.sabaSearch) && mine(st.sabaSearch) && st.sabaSearchGo?.at !== st.sabaSearch.at) {
        const c = st.sabaSearch, n = (c.tries || 0) + 1;
        if (n <= 3) ST.set({ sabaSearch: { ...c, tries: n } }).then(() => start(srTop, { ...c, tries: n }, 2500));
      }
      if (!TOP && st.sabaSearchGo && !st.sabaSearchGo.done && mine(st.sabaSearchGo)) start(srFrame, st.sabaSearchGo, 1500);
    });
  }
  // الخلفية تفتح لنا تخزين الذاكرة وتقول لنا رقم تبويبنا — بعدها نبدأ
  (function hi(n) {
    if (!alive()) return;
    try {
      chrome.runtime.sendMessage({ t: "hi" }, r => {
        if (chrome.runtime.lastError || !r) { if (n < 6) setTimeout(() => hi(n + 1), 1500 * (n + 1)); return; }
        MY_TAB = r.tab ?? null; boot();
      });
    } catch { /* الأداة انعادت */ }
  })(0);
})();
