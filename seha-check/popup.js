// سابا — فحص صحة: نافذة الأداة (الحالة، رقم الربط، اسم الجهاز، الإيقاف المؤقت)
const $ = id => document.getElementById(id);
const ago = t => { if (!t) return "ما نعرف"; const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? "قبل أقل من دقيقة" : m < 60 ? `قبل ${m} دقيقة` : `قبل ${Math.floor(m / 60)} ساعة`; };
async function draw() {
  const d = await chrome.storage.local.get(["sabaChkSt", "sabaChkDev", "sabaChkName", "sabaChkPaused", "sabaChkUseAt", "sabaChkLast"]);
  const s = d.sabaChkSt || {}, dev = d.sabaChkDev || {}, st = $("st");
  const T = { on: ["🟢 متصل ببوت سابا" + (s.name ? ` — ${s.name}` : ""), "on"], pair: ["🟡 ينتظر الربط", "wait"], down: ["🔴 غير متصل — يحاول من جديد", "off"], unpaired: ["🟡 الجهاز مو مربوط — اربطه من جديد", "wait"] }[s.st] || ["… يتصل", "wait"];
  st.textContent = T[0]; st.className = "st " + T[1];
  const code = !dev.paired && dev.code ? dev.code : "";
  $("pair").hidden = !code; $("code").textContent = code; $("cmd").textContent = code ? `اربط ${code}` : "";
  if (document.activeElement !== $("name")) $("name").value = d.sabaChkName || "";
  $("pause").textContent = d.sabaChkPaused ? "▶️ شغّل الأداة" : "⏸ وقّف الأداة مؤقتاً";
  $("pause").className = d.sabaChkPaused ? "" : "sec";
  $("use").textContent = "آخر استخدام لصحتي في هالجهاز: " + ago(d.sabaChkUseAt) + " (ما تنلمس الصفحة قبل 6 دقايق)";
  $("last").textContent = d.sabaChkLast?.at ? "آخر فحص: " + ago(d.sabaChkLast.at) : "";
  $("ver").textContent = "الإصدار " + chrome.runtime.getManifest().version;
}
$("save").onclick = async () => { await chrome.storage.local.set({ sabaChkName: $("name").value.trim().slice(0, 30) }); chrome.runtime.sendMessage({ t: "reconnect" }); $("save").textContent = "✓ انحفظ"; setTimeout(() => $("save").textContent = "حفظ الاسم", 1500); };
$("pause").onclick = async () => { const { sabaChkPaused: p } = await chrome.storage.local.get("sabaChkPaused"); await chrome.storage.local.set({ sabaChkPaused: !p }); draw(); };
chrome.storage.onChanged.addListener(draw);
chrome.runtime.sendMessage({ t: "hi" }, () => void chrome.runtime.lastError);        // نصحّي الخلفية عشان تتصل
draw(); setInterval(draw, 20000);
