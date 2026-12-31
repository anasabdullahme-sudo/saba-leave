// (3.9.4 / 30/12/2026) تلفون العيادة ثابت مع رقم العيادة، مو مع الطبيب
// كان الرقم محفوظ على الطبيب نفسه: لو انتقل لعيادة ثانية يبقى معه الرقم القديم، ولو جا طبيب جديد ما يكون له رقم وينسأل أنس كل مرة.
// الحين: board.phones = { "5": "1025", … } هي الأصل، و d.ext ينعبّى منها لحاله لكل طبيب له رقم عيادة (فالأداة والتنبيهات والموقع كلها تمشي بدون تغيير).
// ملف واحد لمكانين: phones.js (الموقع) و bot/phones.js (البوت) — نفس الملف بالحرف، والاختبار phones.test.mjs يتأكد إنهم متطابقين.
const latin = s => String(s ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
/** «٥» / «05» / «عيادة 5» → "5" · غير رقم (أو فاضي) → "" */
export const normRoom = r => { const m = /^\s*(?:ال)?(?:غرفة|غرفه|عيادة|عياده)?\s*(?:رقم)?\s*0*(\d{1,3})\s*$/.exec(latin(r)); return m ? m[1] : ""; };
export const normTel = x => latin(x).replace(/\s+/g, " ").trim();
/** تلفون العيادة المسجّل ("" لو مو معروف) */
export const telOf = (board, room) => { const r = normRoom(room); return (r && normTel(board?.phones?.[r])) || ""; };
/** تغيير صريح لتلفون عيادة ("" = انشال) */
export function setTel(board, room, tel) { const r = normRoom(room); if (!r) return false; board.phones = { ...(board.phones || {}), [r]: normTel(tel) }; return true; }
const docsOf = b => (b?.departments || []).flatMap(p => p.doctors || []);
/**
 * يربط تلفونات next بأرقام العيادات قبل ما ينحفظ (cur = المحفوظ الحين). يعدّل next نفسه ويرجّعه.
 * ١) تغيّر next.phones نفسه = كلام صريح، وهو اللي يمشي على كل أطباء العيادة
 * ٢) الطبيب في نفس عيادته وتغيّر رقمه = رقم العيادة تغيّر → يمشي على زملائه فيها
 * ٣) انتقل لعيادة ثانية، أو طبيب جديد = ياخذ رقم العيادة (ولو مو معروف ما ياخذ رقم عيادته القديمة معه)
 * ٤) عيادة مالها رقم وطبيبها له رقم = العيادة تتعلّمه
 * الطبيب اللي ماله رقم عيادة (عام، علاج طبيعي…) يبقى على رقمه هو.
 */
export function linkPhones(next, cur = null) {
  if (!next || !Array.isArray(next.departments)) return next;
  const clean = m => { const o = {}; for (const [k, v] of Object.entries(m || {})) { const r = normRoom(k), t = normTel(v); if (r && t) o[r] = t; } return o; };
  const had = clean(cur?.phones), P = clean(next.phones || cur?.phones), D = docsOf(next);
  const old = new Map(docsOf(cur).map(d => [d.id, { r: normRoom(d.room), x: normTel(d.ext) }]));
  const said = new Set(next.phones ? [...new Set([...Object.keys(had), ...Object.keys(P)])].filter(r => (P[r] || "") !== (had[r] || "")) : []);
  // ٢) نفس العيادة والرقم تغيّر
  for (const d of D) {
    const r = normRoom(d.room), x = normTel(d.ext), o = old.get(d.id);
    if (r && x && P[r] && x !== P[r] && !said.has(r) && o && o.r === r && o.x !== x) { P[r] = x; said.add(r); }
  }
  // ٤) عيادة ما نعرف رقمها
  const loose = new Set(D.filter(d => !normRoom(d.room)).map(d => normTel(d.ext)).filter(Boolean)), votes = {}, carried = new Set();
  for (const d of D) {
    const r = normRoom(d.room), x = normTel(d.ext), o = old.get(d.id); if (!r || P[r] || !x) continue;
    if (said.has(r) || (o && o.r && o.r !== r && o.x === x)) { carried.add(d); continue; }                    // الرقم انشال بكلام صريح، أو جاي معه من عيادته القديمة
    if (o && !o.r && o.x === x && (loose.has(x) || Object.values(P).includes(x))) continue;                   // رقم مشترك (مثل الأطباء العامين) → يبقى له هو، والعيادة ما تتعلّمه
    (votes[r] ||= {})[x] = (votes[r][x] || 0) + 1;
  }
  for (const [r, v] of Object.entries(votes)) P[r] = Object.entries(v).sort((a, b) => b[1] - a[1])[0][0];
  // ٣) كل طبيب له عيادة ياخذ رقمها
  for (const d of D) {
    const r = normRoom(d.room); if (!r) continue;
    if (P[r]) { if (d.ext !== P[r]) d.ext = P[r]; } else if (carried.has(d) && d.ext) d.ext = "";
  }
  next.phones = P;
  return next;
}
/** العيادات اللي لها أطباء وما لها تلفون → [{ room, names }] */
export function noTel(board, nameOf = n => String(n || "").split(/\s*[–-]\s*/)[0]) {
  const m = new Map();
  for (const d of docsOf(board)) { const r = normRoom(d.room); if (r && !telOf(board, r)) m.set(r, [...(m.get(r) || []), nameOf(d.name)]); }
  return [...m].sort((a, b) => a[0] - b[0]).map(([room, names]) => ({ room, names }));
}
