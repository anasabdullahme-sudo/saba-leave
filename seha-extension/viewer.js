// صورة تقرير الطلب المفتوح في صحة (من لوحة الموظفين) — تكبير وتحريك وتدوير
// (1.16.1) التكبير صار على المكان اللي تختاره (عجلة الماوس أو ضغطة)، والصورة تنسحب لأي جهة — كان يكبّر على الوسط وما يتحرك إلا فوق وتحت
const m = document.getElementById("m"), $ = id => document.getElementById(id);
let rot = 0, zoom = 1, im = null, wrap = null;
const MAXZ = 6, STEP = 1.3;
function fitScale() {                                   // مقاس «الصورة كاملة في الصفحة»
  const W = m.clientWidth - 24, H = m.clientHeight - 24, side = rot % 180 !== 0;
  const w = side ? im.naturalHeight : im.naturalWidth, h = side ? im.naturalWidth : im.naturalHeight;
  return Math.min(W / w, H / h, 1.5) || 1;
}
function layout() {
  const s = fitScale() * zoom, side = rot % 180 !== 0, w = im.naturalWidth * s, h = im.naturalHeight * s;
  im.style.width = w + "px"; im.style.height = h + "px";
  im.style.transform = `translate(-50%,-50%) rotate(${rot}deg)`;
  wrap.style.width = (side ? h : w) + "px"; wrap.style.height = (side ? w : h) + "px";
  wrap.classList.toggle("zoomed", zoom > 1.01);
  $("fit").textContent = Math.round(zoom * 100) + "%";
}
// نكبّر/نصغّر ونخلي النقطة (cx,cy) من الشاشة ثابتة مكانها
let anc = null;                                         // لفّات العجلة ورا بعض على نفس المكان = نفس النقطة (حتى لو الحافة منعت التحريك في أول لفّة)
function zoomAt(z, cx, cy, keep) {
  z = Math.min(MAXZ, Math.max(1, z)); if (!im || Math.abs(z - zoom) < 0.001) return;
  const r = wrap.getBoundingClientRect(); let fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
  if (keep && anc && Date.now() - anc.t < 600 && Math.hypot(cx - anc.cx, cy - anc.cy) < 4) { fx = anc.fx; fy = anc.fy; }
  anc = keep ? { fx, fy, cx, cy, t: Date.now() } : null;
  zoom = z; layout();
  const r2 = wrap.getBoundingClientRect();
  m.scrollLeft += r2.left + fx * r2.width - cx; m.scrollTop += r2.top + fy * r2.height - cy;
}
const center = () => { const b = m.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
chrome.storage.local.get(["sabaReqImg", "sabaReq"], ({ sabaReqImg: x, sabaReq: r }) => {
  if (!x || (r && r.id !== x.id)) return;
  if (r?.patientName) $("t").textContent = "صورة التقرير — " + r.patientName;
  m.textContent = "";
  if (x.pdf) {
    let src = x.url;
    if (src.startsWith("data:")) { const [, b] = src.split(","); const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); src = URL.createObjectURL(new Blob([u], { type: "application/pdf" })); }
    const f = document.createElement("iframe"); f.src = src; m.append(f);
    $("tools").hidden = true; $("hint").hidden = true;
    return;
  }
  wrap = document.createElement("div"); wrap.id = "wrap";
  im = document.createElement("img"); im.alt = "صورة التقرير"; im.draggable = false;
  im.onload = () => { layout(); };
  im.src = x.url; wrap.append(im); m.append(wrap);
  // عجلة الماوس: تكبير/تصغير على مكان المؤشر
  m.addEventListener("wheel", e => { if (!im.naturalWidth) return; e.preventDefault(); const dy = Math.max(-150, Math.min(150, e.deltaY)); zoomAt(zoom * Math.exp(-dy * (e.ctrlKey ? 0.012 : Math.log(STEP) / 100)), e.clientX, e.clientY, true); }, { passive: false });   // لفّة ماوس = ×1.3 · لوحة اللمس (قرصة) أنعم
  // سحب = تحريك · ضغطة بدون سحب = تكبير على مكان الضغطة (ولو مكبّر: ترجع الصورة كاملة)
  let d = null;
  wrap.addEventListener("pointerdown", e => { if (e.button !== 0) return; d = { x: e.clientX, y: e.clientY, sl: m.scrollLeft, st: m.scrollTop, moved: false }; wrap.setPointerCapture(e.pointerId); });
  wrap.addEventListener("pointermove", e => {
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true; wrap.classList.add("drag"); m.scrollLeft = d.sl - dx; m.scrollTop = d.st - dy;
  });
  const up = e => {
    if (!d) return; const was = d; d = null; wrap.classList.remove("drag");
    if (!was.moved && e.type === "pointerup") zoom > 1.01 ? (zoom = 1, layout()) : zoomAt(2.5, e.clientX, e.clientY);
  };
  wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
  $("zi").onclick = () => zoomAt(zoom * STEP, ...center());
  $("zo").onclick = () => zoomAt(zoom / STEP, ...center());
  $("fit").onclick = () => { zoom = 1; layout(); };
  $("rot").onclick = () => { rot = (rot + 90) % 360; layout(); };
  addEventListener("keydown", e => {
    if (e.key === "+" || e.key === "=") zoomAt(zoom * STEP, ...center());
    else if (e.key === "-") zoomAt(zoom / STEP, ...center());
    else if (e.key === "0") { zoom = 1; layout(); }
    else if (e.key === "r" || e.key === "R" || e.key === "ق") { rot = (rot + 90) % 360; layout(); }
  });
  addEventListener("resize", () => { if (im.naturalWidth) layout(); });
});
globalThis.sabaMode?.(document.documentElement);   // (1.19.0) نفس وضع الأداة (فاتح/غامق)
