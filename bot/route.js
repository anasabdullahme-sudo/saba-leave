// (3.1.0) قاعدتين Firebase: الإجازات (saba-leave) والجدول (saba-leave-backup)
// كل ملف له مكان واحد بس. هالملف يوجّه db.doc(path)/collection(name)/batch()/runTransaction() للمشروع الصح
// عشان باقي كود البوت ما يتغيّر. البوت هو الوحيد اللي يتصل بالاثنين.
export const BOARD_DOCS = new Set([
  "bot/pending_clarify", "bot/pending_doctors", "bot/removed_doctors", "bot/group_log", "bot/prefs", "bot/agent",
]);
export const BOARD_COLLS = new Set(["board", "signals", "agent"]);
export const isBoardPath = p => {
  const s = String(p || "").replace(/^\/+/, "");
  return BOARD_COLLS.has(s.split("/")[0]) || BOARD_DOCS.has(s);
};
// (مؤقت) ملفات تقراها نسخ الأداة القديمة من المشروع الرئيسي — ننسخها له لين تتحدّث كل الأجهزة
export const MIRROR_DOCS = new Set(["board/bawadi", "board/bawadi_today"]);

export function routeDb(main, board, { mirrorUntil = 0, log = { warn() {} } } = {}) {
  let off = false;                                            // لو ما قدرنا نوصل لمشروع الجدول: كل شي يرجع للرئيسي (مثل قبل)
  const pick = p => (!off && isBoardPath(p) ? board : main);
  const pathOf = r => r?.__path || r?.path || "";
  const mirrorOn = p => !off && MIRROR_DOCS.has(p) && Date.now() < mirrorUntil;
  const mirror = (p, fn) => { if (mirrorOn(p)) fn(main.doc(p)).catch(e => log.warn({ err: String(e?.message || e), p }, "نسخ مؤقت للرئيسي")); };

  function doc(p) {
    const ref = pick(p).doc(p);
    if (!MIRROR_DOCS.has(p)) return ref;
    const w = Object.create(ref);
    w.__path = p;
    w.set = async (d, o) => { const r = await ref.set(d, o); mirror(p, m => m.set(d, o || {})); return r; };
    w.update = async (...a) => { const r = await ref.update(...a); mirror(p, m => m.update(...a)); return r; };
    return w;
  }
  function batch() {
    const ops = [];
    const b = {
      set(r, d, o) { ops.push(["set", pathOf(r), d, o]); return b; },
      update(r, ...a) { ops.push(["update", pathOf(r), ...a]); return b; },
      delete(r) { ops.push(["delete", pathOf(r)]); return b; },
      create(r, d) { ops.push(["create", pathOf(r), d]); return b; },
      async commit() {
        const by = new Map();                                   // مشروع ← دفعة
        const out = [];
        for (const op of ops) {
          const [k, p, ...a] = op, D = pick(p);
          if (!by.has(D)) by.set(D, { b: D.batch(), idx: [] });
          const g = by.get(D);
          g.b[k](D.doc(p), ...a);
          g.idx.push(out.length); out.push(null);
        }
        for (const [, g] of by) { const res = await g.b.commit(); g.idx.forEach((i, j) => { out[i] = res[j]; }); }
        for (const [k, p, ...a] of ops) if (mirrorOn(p)) mirror(p, m => (k === "set" ? m.set(a[0], a[1] || {}) : k === "update" ? m.update(a[0]) : Promise.resolve()));
        return out;
      },
    };
    return b;
  }
  // المعاملة: نعرف مشروعها من أول ملف تلمسه (تجربة بدون كتابة)، وبعدين نشغلها على المشروع هذاك
  const PROBE = Symbol("probe");
  async function runTransaction(fn, opts) {
    let target = null;
    const seen = r => { if (!target) target = pick(pathOf(r)); };
    const probe = {
      get: async r => { seen(r); throw PROBE; },
      set(r) { seen(r); return probe; }, update(r) { seen(r); return probe; }, delete(r) { seen(r); return probe; }, create(r) { seen(r); return probe; },
    };
    try { await fn(probe); } catch (e) { if (e !== PROBE && !target) throw e; }
    const D = target || main;
    return D.runTransaction(async tx => {
      const t = {
        get: r => tx.get(D.doc(pathOf(r))),
        set: (r, ...a) => { tx.set(D.doc(pathOf(r)), ...a); return t; },
        update: (r, ...a) => { tx.update(D.doc(pathOf(r)), ...a); return t; },
        delete: r => { tx.delete(D.doc(pathOf(r))); return t; },
        create: (r, d) => { tx.create(D.doc(pathOf(r)), d); return t; },
      };
      return fn(t);
    }, opts);
  }
  return new Proxy(main, {
    get(t, k) {
      if (k === "doc") return doc;
      if (k === "collection") return name => pick(name).collection(name);
      if (k === "batch") return batch;
      if (k === "runTransaction") return runTransaction;
      if (k === "__main") return main;
      if (k === "__board") return off ? main : board;
      if (k === "__fallback") return () => { off = true; };
      if (k === "__split") return !off;
      const v = t[k];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}

/* نقل لمرة وحدة: لو الجدول مو موجود في المشروع الجديد ننسخ كل ملفاته من الرئيسي (كم قراءة بس) */
export async function migrateBoard(main, board, log) {
  const probe = await board.doc("board/bawadi").get();
  if (probe.exists) return { moved: 0, already: true };
  let moved = 0;
  const bs = await main.collection("board").get();
  for (const d of bs.docs) { await board.doc(`board/${d.id}`).set(d.data()); moved++; }
  for (const p of BOARD_DOCS) {
    const s = await main.doc(p).get();
    if (s.exists) { await board.doc(p).set(s.data()); moved++; }
  }
  log?.info?.({ moved }, "الجدول انتقل للمشروع الجديد");
  return { moved, already: false };
}
