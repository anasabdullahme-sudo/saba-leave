// (3.9.6) علامة منع التكرار (dupKeys) والمهملات
// المشكلة: كل طلب له علامة تمنع إرساله مرتين، وما كانت تنمسح أبداً. فلو الموظف نقل الطلب للمهملات لأن الصورة غلط،
// المراجع يرسل الصورة الصحيحة بنفس البيانات ويطلع له «طلبك وصلنا من قبل» وما ينقبل — يعلق.
// الحل: لما يروح للمهملات بسبب «صورة/بيانات غلط» أو «سبب ثاني» نمسح علامته. «مكرر» و«من مستشفى ثاني» تبقى علامتهم (مقصود).
// نلقى العلامة بصاحب الطلب ووقته (ينكتبون مع الطلب بنفس اللحظة) — مو بالبيانات، لأن الموظف ممكن يكون صححها.
// التكلفة: قراءة وحدة ومسح واحد لكل طلب ينتقل للمهملات.
export const FREE_REASONS = new Set(["wrong", "other"]);
const isFree = r => !!r && r.status === "trash" && FREE_REASONS.has(r.trashReason);

export function dupFree({ db, log = console, bootMax = 60 }) {
  const freed = new Map();                                   // رقم الطلب → [{ id, data }] (عشان نرجّعها لو الموظف تراجع)
  const inTrash = new Set();                                 // تتعلّم على طول (قبل ما يخلص المسح) — لو الموظف تراجع بسرعة ما تضيع
  let chain = Promise.resolve();
  const later = (what, id, fn) => (chain = chain.then(fn).catch(e => log.warn?.({ id, err: String(e?.message || e) }, what)));

  const free = (id, r) => later("علامة التكرار: مسح", id, async () => {
    if (!r.uid || !r.createdAt || freed.has(id)) return;
    const s = await db.collection("dupKeys").where("uid", "==", r.uid).where("at", "==", r.createdAt).limit(2).get();
    freed.set(id, s.docs.map(d => ({ id: d.id, data: d.data() })));
    for (const d of s.docs) await d.ref.delete();
    if (s.docs.length) log.info?.({ ref: r.ref }, "علامة التكرار انمسحت — المراجع يقدر يرسل من جديد");
  });
  // الموظف رجّع الطلب من المهملات: نرجّع العلامة، إلا لو المراجع أرسل طلب جديد (create ما يكتب فوق الموجود)
  const back = (id, r) => later("علامة التكرار: ترجيع", id, async () => {
    const ks = freed.get(id); if (!ks) return;
    freed.delete(id);
    for (const k of ks) await db.doc(`dupKeys/${k.id}`).create(k.data).catch(e => { if (e?.code !== 6 && e?.code !== "already-exists") throw e; });
    if (ks.length) log.info?.({ ref: r.ref }, "علامة التكرار رجعت مع الطلب");
  });

  return {
    /** كل تغيير على طلب: prev = اللي كان عندنا، cur = الجديد */
    change(id, prev, cur) {
      if (isFree(cur) && !inTrash.has(id) && !isFree(prev)) { inTrash.add(id); return free(id, cur); }
      if (!isFree(cur) && inTrash.delete(id)) return back(id, cur);
    },
    /** أول ما يشتغل البوت: اللي انتقلوا للمهملات قبل الإصلاح (أو والبوت طافي) */
    boot(entries) {
      const L = entries.filter(([, r]) => isFree(r)).sort((a, b) => (b[1].trashAt?.toMillis?.() || 0) - (a[1].trashAt?.toMillis?.() || 0)).slice(0, bootMax);
      for (const [id, r] of L) { inTrash.add(id); free(id, r); }
      return L.length;
    },
    idle: () => chain,
  };
}
