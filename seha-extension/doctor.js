// زر الطبيب في أثير — يطلع بس على جهاز طبيب انربط مرة وحدة من صفحة «ربط جهاز الطبيب» في موقع سابا.
// الطبيب يضغط «وقف استقبال» وغيره → يوصل للبوت → يتحدث جدول المتواجدين + تنبيه عند الموظفين + رسالة في قروب الاستقبال
(() => {
  if (window.top !== window) return;
  const BASE = "https://firestore.googleapis.com/v1/projects/saba-leave-backup/databases/(default)/documents/";
  const OPTS = [
    { k: "stop", t: "وقف استقبال", c: "#E5383B", s: "موقف الاستقبال" },
    { k: "free", t: "أستقبل حالات", c: "#0E9F6E", s: "تستقبل حالات" },
    { k: "busy", t: "عندي انتظار", c: "#E59A1A", s: "عندك انتظار" },
    { k: "appt", t: "مواعيد فقط", c: "#0082D4", s: "مواعيد فقط" },
  ];
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dec = v => v == null ? null : "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "doubleValue" in v ? v.doubleValue
    : "booleanValue" in v ? v.booleanValue : "nullValue" in v ? null : "arrayValue" in v ? (v.arrayValue.values || []).map(dec)
    : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : null;
  const isoNow = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());

  let me = null, pc = "", host = null, root = null, open = false, cur = "", note = "", sending = false;

  async function readState() {
    try {
      const r = await fetch(BASE + "board/bawadi_today"); if (!r.ok) return null;
      const t = dec({ mapValue: { fields: (await r.json()).fields || {} } });
      if (t?.date !== isoNow()) return { kind: "", at: 0 };
      const s = t.st?.[me.id]; return s ? { kind: s.kind === "present" ? "free" : s.kind, at: s.at || 0 } : { kind: "", at: 0 };
    } catch { return null; }
  }
  async function refresh() { const s = await readState(); if (s) { cur = s.kind; render(); } }

  async function send(k) {
    if (sending || !alive()) return; sending = true; note = "⏳ يرسل…"; render();
    const at = Date.now();
    try {
      const r = await fetch(BASE + "signals", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { doctorId: { stringValue: me.id }, kind: { stringValue: k }, at: { integerValue: String(at) }, pc: { stringValue: pc } } }) });
      if (!r.ok) throw new Error(r.status);
      // نتأكد إن البوت طبّقها (تبان في حالات اليوم)
      let ok = false;
      for (let i = 0; i < 10 && !ok; i++) { await new Promise(x => setTimeout(x, 2000)); const s = await readState(); if (s && s.kind === k && s.at >= at - 5000) { ok = true; cur = k; } }
      note = ok ? "✓ وصل للاستقبال" : "انرسل — بيوصلهم أول ما يشتغل البوت";
      if (ok) setTimeout(() => { open = false; note = ""; render(); }, 2500);
    } catch { note = "⚠ ما انرسل — تأكد من النت وجرّب مرة ثانية"; }
    sending = false; render();
  }

  function render() {
    if (!me) { host?.remove(); host = null; return; }
    if (!host || !document.documentElement.contains(host)) {
      document.getElementById("saba-doc-btn")?.remove();
      try { globalThis.sabaFont?.(); } catch {}                                     // (1.17.0) خط الأداة
      host = document.createElement("div"); host.id = "saba-doc-btn";
      host.style.cssText = "all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646";
      root = host.attachShadow({ mode: "open" });
      const CSS = `
        .w{color-scheme:light;--bg:#FFFFFF;--table:#E7ECF1;--ink:#0C1A2B;--mut:#55657A;--mut2:#41566F;--line:#E4E9EF;--edge:#CBD4DE;--faint:#728092;--fill:#0A63CE;--fill2:#0955B2;--acc:#0A63CE;--acc2:#0A56B4;--tint:#EDF4FD;--hov:#F5F8FB;--ok:#0B7048;--okt:#E4F4EC;--dot:#12A06A;--warn:#A34A00;--wt:#FDF1E3;--red:#B42318;--rt:#FCEBE9;--dang:#B42318;--gone:#E6EBF1;--step:#B9C5D2;--paper:none}.w[data-mode=dark]{color-scheme:dark;--bg:#11171E;--table:#080B0F;--ink:#E9EFF5;--mut:#9CAAB9;--mut2:#B3C0CD;--line:#26303B;--edge:#3E4B5A;--faint:#8494A5;--fill:#1C6BD6;--fill2:#2E7BE4;--acc:#72B3FF;--acc2:#8AC1FF;--tint:#182A40;--hov:#18212B;--ok:#62CF9C;--okt:#143227;--dot:#33C28A;--warn:#F3AB6B;--wt:#33230F;--red:#FF9C92;--rt:#3B1C1A;--dang:#C73A2E;--gone:#212B35;--step:#4A596A;--paper:brightness(.92)}
        .w{direction:rtl;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif;display:grid;gap:8px;justify-items:end;color:var(--ink)}
        .pill{all:unset;cursor:pointer;display:flex;align-items:center;gap:9px;background:var(--bg);border-radius:14px;padding:11px 16px;box-shadow:0 0 0 1px var(--edge),0 16px 34px -16px rgba(8,18,32,.45);font-size:15px;font-weight:600}
        .pill:hover{background:var(--hov)}
        .dot{width:9px;height:9px;border-radius:50%;flex:none}
        .pill small{font-weight:400;color:var(--mut);font-size:14px}
        .card{background:var(--bg);border-radius:16px;padding:12px 8px 8px;box-shadow:0 0 0 1px var(--edge),0 20px 44px -16px rgba(8,18,32,.45);display:grid;width:236px}
        .card b{font-size:16px;font-weight:600;padding:0 12px 8px}
        .o{all:unset;cursor:pointer;display:flex;align-items:center;gap:11px;min-height:46px;padding:0 12px;border-radius:10px;font-size:15.5px;font-weight:500}
        .o::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--c)}
        .o:hover{background:var(--hov)}.o.on{background:var(--tint);color:var(--acc2);font-weight:600}.o[disabled]{opacity:.5;cursor:wait}
        .n{font-size:13.5px;color:var(--mut2);padding:6px 12px}`;
      try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; root.innerHTML = '<div class="w"></div>'; }
      catch { root.innerHTML = `<style>${CSS}</style><div class="w"></div>`; }
      globalThis.sabaMode?.(root.querySelector(".w"));
      document.documentElement.append(host);
    }
    const st = OPTS.find(o => o.k === cur) || OPTS[1];
    const w = root.querySelector(".w");
    w.innerHTML = (open ? `<div class="card"><b>د. ${esc(me.name)}</b>${OPTS.map(o => `<button class="o${o.k === cur ? " on" : ""}" data-k="${o.k}" ${sending ? "disabled" : ""}>${o.t}</button>`).join("")}${note ? `<div class="n">${esc(note)}</div>` : ""}</div>` : "")
      + `<button class="pill"><span class="dot"></span>${open ? "إغلاق" : `حالتي <small>${esc(st.s)}</small>`}</button>`;
    w.querySelector(".dot").style.background = st.c;
    w.querySelectorAll(".o").forEach(b => { b.style.setProperty("--c", OPTS.find(o => o.k === b.dataset.k).c); b.onclick = () => send(b.dataset.k); });
    w.querySelector(".pill").onclick = () => { open = !open; note = ""; render(); if (open) refresh(); };
  }

  chrome.storage.local.get(["sabaDoctorMe", "sabaPcId"], r => {
    me = r.sabaDoctorMe || null;
    pc = r.sabaPcId || Math.random().toString(36).slice(2, 12);
    if (!r.sabaPcId) chrome.storage.local.set({ sabaPcId: pc });
    render(); if (me) refresh();
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && "sabaDoctorMe" in ch) { me = ch.sabaDoctorMe.newValue || null; render(); if (me) refresh(); } });
  const iv = setInterval(() => { if (!alive()) { clearInterval(iv); host?.remove(); return; } if (me && document.visibilityState === "visible" && !sending) refresh(); }, 120000);
})();
