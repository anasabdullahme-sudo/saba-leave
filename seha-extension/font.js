// (1.18.0) خطوط الأداة «Tajawal» للنص و«El Messiri» للعناوين — تتحمّل من ملفات الأداة نفسها (بدون نت وبدون ما تلمس ستايل الصفحة).
// أي سكربت من الأداة يرسم شي في الصفحة ينادي sabaFont() مرة؛ لو ما تحمّل الخط لأي سبب تبقى خطوط الجهاز (Segoe UI) وما يتأثر الشغل.
(() => {
  if (globalThis.sabaFont) return;
  let started = false;
  const AR = "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";
  const LA = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212,U+2215";
  globalThis.sabaFont = () => {
    if (started) return; started = true;
    const FILES = [
      ["Tajawal", "tajawal-arabic-400.woff2", "400", AR], ["Tajawal", "tajawal-latin-400.woff2", "400", LA],
      ["Tajawal", "tajawal-arabic-500.woff2", "500", AR], ["Tajawal", "tajawal-latin-500.woff2", "500", LA],
      ["Tajawal", "tajawal-arabic-700.woff2", "700", AR], ["Tajawal", "tajawal-latin-700.woff2", "700", LA],
      ["El Messiri", "el-messiri-arabic.woff2", "400 700", AR], ["El Messiri", "el-messiri-latin.woff2", "400 700", LA],
    ];
    for (const [family, file, weight, unicodeRange] of FILES) {
      try {
        fetch(chrome.runtime.getURL("fonts/" + file)).then(r => r.ok ? r.arrayBuffer() : Promise.reject())
          .then(buf => new FontFace(family, buf, { weight, style: "normal", unicodeRange }).load())
          .then(face => document.fonts.add(face)).catch(() => {});
      } catch { /* الخط اختياري */ }
    }
  };
})();
