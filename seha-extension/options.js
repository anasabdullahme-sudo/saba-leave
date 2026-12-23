// (1.14.0) كلمة سر خط صحة — تنحفظ في هالجهاز بس (chrome.storage.local، ما تتزامن مع باقي الأجهزة)
const $ = id => document.getElementById(id);
const TXT = { on: "✅ متصل بالبوت", down: "⏳ يحاول يتصل بالبوت…", off: "⚪ مو مفعّل على هالجهاز", badkey: "❌ البوت رفض كلمة السر — تأكد إنها نفس اللي في Railway" };
function show() {
  chrome.storage.local.get(["sabaLinkKey", "sabaLinkSt"], d => {
    $("k").placeholder = d.sabaLinkKey ? "محفوظة ••••••" : "الصق كلمة السر هنا";
    const s = d.sabaLinkSt || {};
    $("st").textContent = d.sabaLinkKey ? (TXT[s.st] || TXT.down) : TXT.off;
  });
}
$("save").onclick = () => {
  const k = $("k").value.trim();
  if (!k) return;
  chrome.storage.local.set({ sabaLinkKey: k }, () => { $("k").value = ""; show(); });
};
$("clear").onclick = () => chrome.storage.local.remove("sabaLinkKey", show);
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch.sabaLinkSt || ch.sabaLinkKey)) show(); });
show();
globalThis.sabaMode?.(document.documentElement);   // (1.19.0) نفس وضع الأداة (فاتح/غامق)
