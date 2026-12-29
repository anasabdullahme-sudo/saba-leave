/* سابا — فحص صحة : «مساعد الخلفية» (يشتغل في عالم الصفحة نفسها، وقت الفحص بس).
   المشكلة: صفحة صحة تأجّل بعض تحديثات شاشتها (مثل فتح قائمة «الخدمات») لين «الإطار الجاي» (requestAnimationFrame)، والمتصفح ما يعطي
   إطارات لتبويب مخفي → عنصر «الإجازات المرضية» ما ينضاف للصفحة والتبويب بالخلفية (تجربة 28/12 وتقرير 29/12 على صحة الحقيقية).
   الحل: والتبويب مخفي بس، نخزّن طلبات الإطار وننفّذها لما الأداة ترسل «saba-chk-frame». والتبويب ظاهر: ولا شي يتغيّر.
   (1.1.1) بدون أي مؤقت داخل الصفحة: كروم يخنق مؤقتات التبويب المخفي لحد دقيقة لكل مؤقت (قسناها على صحة الحقيقية)، فالنبضة تجي من
   page.js اللي ياخذ وقته من خلفية الأداة — ووقت الفحص بس. برا الفحص الطلبات تنتظر لين التبويب يظهر، مثل المتصفح بدون المساعد بالضبط.
   ما يتركّب إلا لو الأداة حطّت علامتها قبل تحديث الصفحة بدقايق (يعني فيه فحص) — في استخدام الموظف العادي الصفحة ما ينلمس فيها شي. */
(() => {
  try {
    if (window.__sabaChkRaf) return;
    const at = Number(sessionStorage.getItem("sabaChkAt")) || 0;
    if (!(Date.now() - at >= 0 && Date.now() - at < 7 * 60e3)) return;
    const raf = window.requestAnimationFrame, caf = window.cancelAnimationFrame;
    if (typeof raf !== "function" || typeof caf !== "function") return;
    window.__sabaChkRaf = true;
    let Q = new Map(), cur = null, seq = 2 ** 30;                    // أرقام بعيدة عن أرقام المتصفح (وعن -1 اللي تستخدمه الصفحة كـ«ما فيه»)
    const flush = () => {
      if (!Q.size) return;
      cur = Q; Q = new Map();                                        // طلب جديد من داخل التنفيذ يروح للإطار اللي بعده (مثل المتصفح)
      const t = performance.now();
      for (const id of [...cur.keys()]) {
        const cb = cur.get(id); if (!cb) continue;                   // انلغى من طلب قبله في نفس الإطار
        cur.delete(id);
        try { cb(t); } catch (e) { try { window.reportError(e); } catch { /* */ } }   // خطأ من كود الصفحة → يطلع في كونسولها مثل العادة، والباقي يكمل
      }
      cur = null;
    };
    window.requestAnimationFrame = function (cb) {
      if (!document.hidden) return raf.call(window, cb);
      const id = ++seq; Q.set(id, cb); return id;
    };
    window.cancelAnimationFrame = function (id) { if (Q.delete(id) || cur?.delete(id)) return; caf.call(window, id); };
    document.addEventListener("saba-chk-frame", flush);              // النبضة من الأداة (وقت الفحص والتبويب مخفي)
    document.addEventListener("visibilitychange", () => { if (!document.hidden && Q.size) raf.call(window, flush); });   // التبويب ظهر → اللي تجمّع يتنفّذ مع أول إطار حقيقي
    document.documentElement.setAttribute("data-saba-check", "1");   // عشان الأداة تعرف إنه تركّب
  } catch { /* تخزين الصفحة مقفول → نتركها مثل ما هي */ }
})();
