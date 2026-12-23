// (1.19.0) خط الأداة «IBM Plex Sans Arabic» — يتحمّل من ملفات الأداة نفسها (بدون نت وبدون ما نلمس ستايل الصفحة).
// أي سكربت من الأداة يرسم شي في الصفحة ينادي sabaFont() مرة؛ لو ما تحمّل الخط لأي سبب تبقى خطوط الجهاز (Segoe UI) وما يتأثر الشغل.
(() => {
  if (globalThis.sabaFont) return;
  let started = false;
  const AR = "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";
  const LA = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212,U+2215";
  globalThis.sabaFont = () => {
    if (started) return; started = true;
    const FILES = [
      ["IBM Plex Sans Arabic", "plex-arabic-400.woff2", "400", AR], ["IBM Plex Sans Arabic", "plex-latin-400.woff2", "400", LA],
      ["IBM Plex Sans Arabic", "plex-arabic-500.woff2", "500", AR], ["IBM Plex Sans Arabic", "plex-latin-500.woff2", "500", LA],
      ["IBM Plex Sans Arabic", "plex-arabic-600.woff2", "600", AR], ["IBM Plex Sans Arabic", "plex-latin-600.woff2", "600", LA],
    ];
    for (const [family, file, weight, unicodeRange] of FILES) {
      try {
        fetch(chrome.runtime.getURL("fonts/" + file)).then(r => r.ok ? r.arrayBuffer() : Promise.reject())
          .then(buf => new FontFace(family, buf, { weight, style: "normal", unicodeRange }).load())
          .then(face => document.fonts.add(face)).catch(() => {});
      } catch { /* الخط اختياري */ }
    }
  };
  // فاتح/غامق: اختيار الجهاز (زر القمر والشمس في رأس الأداة) — شكل فقط، وما يلمس صفحة صحة أو أثير نفسها
  const els = new Set(); let mode = "light";
  const paint = m => { mode = m === "dark" ? "dark" : "light"; for (const e of els) e.dataset.mode = mode; };
  globalThis.sabaMode = el => { if (el) { els.add(el); el.dataset.mode = mode; } return mode; };
  globalThis.sabaFlip = () => { paint(mode === "dark" ? "light" : "dark"); try { chrome.storage.local.set({ sabaMode: mode }); } catch { /* الأداة تحدّثت */ } };
  try {
    chrome.storage.local.get("sabaMode", d => paint(d?.sabaMode));
    chrome.storage.onChanged.addListener((c, a) => { if (a === "local" && "sabaMode" in c) paint(c.sabaMode.newValue); });
  } catch { /* الشكل اختياري */ }
})();
