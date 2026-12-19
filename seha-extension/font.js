// (1.17.0) خط الأداة «Alexandria» — يتحمّل من ملفات الأداة نفسها (بدون نت وبدون ما يلمس ستايل الصفحة).
// أي سكربت من الأداة يرسم شي في الصفحة ينادي sabaFont() مرة؛ لو ما تحمّل الخط لأي سبب تبقى خطوط الجهاز (Segoe UI) وما يتأثر الشغل.
(() => {
  if (globalThis.sabaFont) return;
  let started = false;
  globalThis.sabaFont = () => {
    if (started) return; started = true;
    const FILES = [
      ["alexandria-arabic.woff2", "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC"],
      ["alexandria-latin.woff2", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212,U+2215"],
    ];
    for (const [file, unicodeRange] of FILES) {
      try {
        fetch(chrome.runtime.getURL("fonts/" + file)).then(r => r.ok ? r.arrayBuffer() : Promise.reject())
          .then(buf => new FontFace("Alexandria", buf, { weight: "100 900", style: "normal", unicodeRange }).load())
          .then(face => document.fonts.add(face)).catch(() => {});
      } catch { /* الخط اختياري */ }
    }
  };
})();
