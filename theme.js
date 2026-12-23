// (23/12) زر القمر/الشمس: يبدأ فاتح، وكل جهاز يحفظ اختياره لحاله. شكل فقط — ما له دخل بالبيانات
(function () {
  var K = "saba_mode", D = document.documentElement;
  function get() { try { return localStorage.getItem(K) === "dark" ? "dark" : "light"; } catch (e) { return "light"; } }
  function set(m) {
    D.setAttribute("data-mode", m);
    var c = document.querySelector('meta[name="theme-color"]'); if (c) c.content = m === "dark" ? "#11171E" : "#FFFFFF";
    document.querySelectorAll("[data-flip]").forEach(function (b) { b.setAttribute("aria-checked", m === "dark" ? "true" : "false"); });
  }
  set(get());
  document.addEventListener("DOMContentLoaded", function () { set(D.getAttribute("data-mode")); });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-flip]"); if (!b) return;
    var m = D.getAttribute("data-mode") === "dark" ? "light" : "dark"; try { localStorage.setItem(K, m); } catch (x) {} set(m);
  });
  addEventListener("storage", function (e) { if (e.key === K) set(get()); });   // تبويب ثاني غيّر الوضع
})();
