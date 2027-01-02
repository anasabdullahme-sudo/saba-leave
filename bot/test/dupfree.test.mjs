// (3.9.6) علامة منع التكرار تنفك لما الطلب يروح للمهملات بسبب صورة/بيانات غلط — بدون أي اتصال حقيقي
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { dupFree } from "../dupfree.js";
let ok = 0; const T = (n, c) => { assert.ok(c, n); ok++; };
const at = n => ({ n, toMillis: () => n, isEqual: o => o.n === n });
function fdb(init = {}) {
  const D = new Map(Object.entries(init)), st = { reads: 0, del: 0, add: 0 };
  const q = (w = []) => ({ where: (f, o, v) => q([...w, [f, v]]), limit: () => q(w), get: async () => {
    const hit = [...D].filter(([, d]) => w.every(([f, v]) => v?.toMillis ? d[f]?.toMillis?.() === v.toMillis() : d[f] === v)); st.reads += Math.max(1, hit.length);
    return { docs: hit.map(([id, d]) => ({ id, data: () => d, ref: { delete: async () => { st.del++; D.delete(id); } } })) }; } });
  return { D, st, collection: c => (assert.equal(c, "dupKeys"), q()), doc: p => ({ create: async v => { const id = p.split("/")[1]; if (D.has(id)) throw Object.assign(new Error("exists"), { code: 6 }); st.add++; D.set(id, v); } }) };
}
const R = (o = {}) => ({ ref: "SB-T", uid: "u1", createdAt: at(100), status: "pending", ...o });
const log = { info() {}, warn(o) { log.w = o; } };
const K = { k1: { uid: "u1", at: at(100) }, k2: { uid: "u1", at: at(200) }, k3: { uid: "u2", at: at(100) } };
for (const [why, gone] of [["wrong", true], ["other", true], ["dupe", false], ["other_hospital", false]]) {
  const db = fdb({ ...K }), d = dupFree({ db, log });
  d.change("a", R(), R({ status: "trash", trashReason: why })); await d.idle();
  T(`${why}: علامته ${gone ? "تنمسح" : "تبقى"}`, db.D.has("k1") === !gone); T(`${why}: علامات الباقين ما تنلمس`, db.D.has("k2") && db.D.has("k3")); T(`${why}: قراءات`, db.st.reads === (gone ? 1 : 0));
}
{ // الموظف صحح البيانات قبل المهملات: نلقاها برضو
  const db = fdb({ ...K }), d = dupFree({ db, log }); d.change("a", R({ dob: "01/01/1990" }), R({ dob: "02/02/1992", leaveStart: "x", status: "trash", trashReason: "wrong" })); await d.idle(); T("بعد تصحيح الموظف", !db.D.has("k1")); }
{ // تغيير ثاني على طلب في المهملات ما يعيد الشغل
  const db = fdb({ ...K }), d = dupFree({ db, log }), t = R({ status: "trash", trashReason: "wrong" }); d.change("a", R(), t); d.change("a", t, { ...t, trashNote: "x" }); await d.idle(); T("مرة وحدة", db.st.reads === 1 && db.st.del === 1); }
{ // تراجع الموظف: ترجع العلامة
  const db = fdb({ ...K }), d = dupFree({ db, log }), t = R({ status: "trash", trashReason: "wrong" }); d.change("a", R(), t); d.change("a", t, R()); await d.idle(); T("ترجع مع التراجع", db.D.has("k1") && db.D.get("k1").at.toMillis() === 100);
  d.change("a", R(), t); await d.idle(); T("مهملات مرة ثانية", !db.D.has("k1")); }
{ // المراجع أرسل من جديد قبل التراجع: علامة الطلب الجديد ما ينكتب فوقها
  const db = fdb({ ...K }), d = dupFree({ db, log }), t = R({ status: "trash", trashReason: "wrong" }); d.change("a", R(), t); await d.idle(); db.D.set("k1", { uid: "u1", at: at(900) }); log.w = null; d.change("a", t, R()); await d.idle(); T("الجديد يبقى", db.D.get("k1").at.toMillis() === 900 && !log.w);
  const d2 = dupFree({ db, log }); d2.boot([["a", t]]); await d2.idle(); T("إعادة تشغيل ما تمسح علامة الطلب الجديد", db.D.has("k1")); }
{ // أول تشغيل: اللي عالقين من قبل
  const db = fdb({ ...K }), d = dupFree({ db, log, bootMax: 2 }); const n = d.boot([["a", R({ status: "trash", trashReason: "wrong", trashAt: at(5) })], ["b", R({ createdAt: at(200), status: "trash", trashReason: "other", trashAt: at(9) })], ["c", R({ uid: "u2", status: "trash", trashReason: "wrong", trashAt: at(1) })], ["e", R()], ["f", R({ status: "trash", trashReason: "dupe" })]]); await d.idle();
  T("أول تشغيل بسقف", n === 2 && !db.D.has("k1") && !db.D.has("k2") && db.D.has("k3")); }
{ // عطل في القاعدة ما يوقف اللي بعده ولا يطيّح البوت
  const db = fdb({ ...K }); let c = 0; const col = db.collection; db.collection = x => { if (!c++) throw new Error("down"); return col(x); }; const d = dupFree({ db, log }); d.change("a", R(), R({ status: "trash", trashReason: "wrong" })); d.change("b", R({ createdAt: at(200) }), R({ createdAt: at(200), status: "trash", trashReason: "wrong" })); await d.idle(); T("عطل", db.D.has("k1") && !db.D.has("k2") && log.w?.err === "down"); }
{ const db = fdb({ ...K }), d = dupFree({ db, log }); d.change("a", undefined, R({ uid: "", status: "trash", trashReason: "wrong" })); await d.idle(); T("بدون صاحب: ما نلمس شي", db.D.size === 3); }
console.log(`علامة التكرار: ${ok}/${ok} ✅`);
