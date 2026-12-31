// (3.9.4) كل كتابة للجدول الثابت (board/bawadi) من أي مكان في البوت تمر من هنا → تلفونات العيادات تنربط قبل الحفظ (phones.js)
// صفر قراءات زايدة: يقارن بنفس النسخة اللي قرتها المعاملة، أو بنسخة store.js المحلية.
import { linkPhones } from "./phones.js";
const BOARD = "board/bawadi", pathOf = r => r?.__path || r?.path || "";
const full = (d, o) => d && Array.isArray(d.departments) && !o?.merge && !o?.mergeFields;
export function linkDb(db) {
  const wrapTx = tx => {
    let cur;
    const w = {
      async get(ref, ...a) { const s = await tx.get(ref, ...a); if (pathOf(ref) === BOARD) cur = s.exists === false ? null : s.data() || null; return s; },
      set(ref, data, o) { if (pathOf(ref) === BOARD && full(data, o)) linkPhones(data, cur || null); if (o === undefined) tx.set(ref, data); else tx.set(ref, data, o); return w; },
      update(...a) { tx.update(...a); return w; }, delete(...a) { tx.delete(...a); return w; }, create(...a) { tx.create(...a); return w; },
    };
    return w;
  };
  return new Proxy(db, {
    get(t, k) {
      if (k === "doc") return path => {
        const ref = t.doc(path); if (path !== BOARD) return ref;
        const w = Object.create(ref); w.__path = path;
        w.set = async (data, o) => { if (full(data, o)) { const s = await ref.get().catch(() => null); linkPhones(data, s?.data?.() || null); } return o === undefined ? ref.set(data) : ref.set(data, o); };
        return w;
      };
      if (k === "runTransaction") return (fn, o) => t.runTransaction(tx => fn(wrapTx(tx)), o);
      const v = t[k];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}
