/* سابا — فحص صحة : «مساعد الخلفية» (يشتغل في عالم الصفحة نفسها، وقت الفحص بس).
   المشكلة: صفحة صحة تأجّل تحديث شاشتها بعد أي ضغطة/مرور لين «الإطار الجاي» (requestAnimationFrame)، والمتصفح ما يعطي
   إطارات لتبويب مخفي → القوايم ما تنفتح والتبويب بالخلفية (وهذا اللي طلع في تجربة 28/12 على صحة الحقيقية).
   الحل: والتبويب مخفي بس، نعطي الصفحة «إطار» بمؤقت عادي بدل ما تنتظر للأبد. والتبويب ظاهر: ولا شي يتغيّر.
   ما يتركّب إلا لو الأداة حطّت علامتها قبل تحديث الصفحة بدقايق (يعني فيه فحص) — في استخدام الموظف العادي الصفحة ما ينلمس فيها شي. */
(() => {
  try {
    if (window.__sabaChkRaf) return;
    const at = Number(sessionStorage.getItem("sabaChkAt")) || 0;
    if (!(Date.now() - at >= 0 && Date.now() - at < 7 * 60e3)) return;
    const raf = window.requestAnimationFrame, caf = window.cancelAnimationFrame;
    if (typeof raf !== "function" || typeof caf !== "function") return;
    window.__sabaChkRaf = true;
    const T = new Map(); let seq = 2 ** 30;                          // أرقام بعيدة عن أرقام المتصفح (وعن -1 اللي تستخدمه الصفحة كـ«ما فيه»)
    window.requestAnimationFrame = function (cb) {
      if (!document.hidden) return raf.call(window, cb);
      const id = ++seq;
      T.set(id, setTimeout(() => { T.delete(id); cb(performance.now()); }, 16));
      return id;
    };
    window.cancelAnimationFrame = function (id) { const t = T.get(id); if (t === undefined) return caf.call(window, id); clearTimeout(t); T.delete(id); };
    document.documentElement.setAttribute("data-saba-check", "1");   // عشان الأداة تعرف إنه تركّب
  } catch { /* تخزين الصفحة مقفول → نتركها مثل ما هي */ }
})();
