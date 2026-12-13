// (3.0.0) صفر قراءات زايدة من Firebase
// كل قراءة للجدول (board/bawadi و bawadi_today) تجي من نسخة محلية يحدّثها مستمع واحد (onSnapshot) — قراءة وحدة لكل تغيير بس.
// ملفات البوت الخاصة (bot/pending_clarify …) ما يكتبها غير البوت → تنحفظ بالذاكرة بعد أول قراءة.
// المعاملات (runTransaction) على هذي الملفات ما تقرا من Firebase: تاخذ من النسخة المحلية وتكتب بشرط «ما تغيّر من وقتها» (lastUpdateTime)،
// ولو تغيّر (الموقع عدّل بنفس اللحظة) تعيد بعد ما توصل النسخة الجديدة.
const SHARED = new Set(["board/bawadi", "board/bawadi_today"]);                 // يكتبها الموقع والبوت — مستمع واحد لكل ملف
const OWNED = new Set(["bot/pending_clarify", "bot/pending_doctors", "bot/removed_doctors", "bot/admin_chat", "bot/group_log",
  "bot/fixes_done", "board/bawadi_plan", "board/bawadi_brainlog", "board/bawadi_selftest", "bot/relay"]);   // البوت بس
const sleep = ms => new Promise(r => setTimeout(r, ms));
const READS = { listener: 0, owned: 0, passthrough: 0 };
export const readStats = () => ({ ...READS });

// قيم Firestore الخاصة (serverTimestamp، arrayUnion…) ما نقدر نخزنها محلياً → نعيد القراءة وقتها
function hasSentinel(v, depth = 0) {
  if (!v || typeof v !== "object" || depth > 8) return false;
  const c = v.constructor?.name || "";
  if (/Transform|FieldValue|Sentinel/.test(c)) return true;
  if (Array.isArray(v)) return v.some(x => hasSentinel(x, depth + 1));
  if (c && c !== "Object") return false;
  return Object.values(v).some(x => hasSentinel(x, depth + 1));
}
function snap(ref, data, updateTime) {
  return { id: ref.id, ref, exists: data !== undefined, updateTime, data: () => (data === undefined ? undefined : structuredClone(data)), get: f => data?.[f] };
}

export function wrapDb(db, log = { warn() {} }) {
  const shared = new Map();            // path → { snap, subs:Set, ready:Promise }
  const owned = new Map();             // path → { data, updateTime }

  function sharedEntry(path) {
    let e = shared.get(path);
    if (e) return e;
    e = { snap: null, subs: new Set(), waiters: [] };
    e.ready = new Promise(res => e.waiters.push(res));
    db.doc(path).onSnapshot(s => {
      READS.listener++;
      e.snap = s;
      for (const w of e.waiters.splice(0)) w();
      for (const fn of e.subs) { try { fn(s); } catch (err) { log.warn({ err: String(err?.message || err), path }, "مستمع"); } }
    }, err => { log.warn({ err: String(err?.message || err), path }, "مستمع الجدول"); for (const fn of e.subs) fn.__err?.(err); });
    shared.set(path, e);
    return e;
  }
  async function readShared(path) {
    const e = sharedEntry(path);
    if (!e.snap) await Promise.race([e.ready, sleep(15000)]);
    if (!e.snap) { READS.passthrough++; return db.doc(path).get(); }
    return e.snap;
  }
  async function readOwned(path) {
    const c = owned.get(path);
    if (c) return snap(db.doc(path), c.data, c.updateTime);
    READS.owned++;
    const s = await db.doc(path).get();
    owned.set(path, { data: s.exists ? s.data() : undefined, updateTime: s.updateTime });
    return s;
  }
  const isShared = p => SHARED.has(p), isOwned = p => OWNED.has(p);

  function wrapRef(path) {
    const real = db.doc(path);
    if (!isShared(path) && !isOwned(path)) return real;
    const w = Object.create(real);
    w.__path = path;
    w.get = () => isShared(path) ? readShared(path) : readOwned(path);
    w.onSnapshot = (fn, onErr) => {
      if (!isShared(path)) return real.onSnapshot(fn, onErr);
      const e = sharedEntry(path);
      const sub = s => fn(s); sub.__err = onErr;
      e.subs.add(sub);
      if (e.snap) setTimeout(() => sub(e.snap), 0);
      return () => e.subs.delete(sub);
    };
    w.set = async (data, opts) => {
      const r = await real.set(data, opts);
      if (isOwned(path)) { if (opts?.merge || opts?.mergeFields || hasSentinel(data)) owned.delete(path); else owned.set(path, { data: structuredClone(data), updateTime: r.writeTime }); }   // دمج/FieldValue → نقرا من جديد وقت الحاجة
      return r;
    };
    w.update = async (...a) => { const r = await real.update(...a); if (isOwned(path)) owned.delete(path); return r; };
    w.delete = async (...a) => { const r = await real.delete(...a); if (isOwned(path)) owned.set(path, { data: undefined, updateTime: r.writeTime }); return r; };
    return w;
  }
  const pathOf = ref => ref?.__path || ref?.path;

  class NeedsReal extends Error {}
  async function runTransaction(fn, opts) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const reads = new Map(), writes = [];
      const tx = {
        async get(ref) {
          const p = pathOf(ref);
          if (!p || (!isShared(p) && !isOwned(p))) throw new NeedsReal();
          const s = isShared(p) ? await readShared(p) : await readOwned(p);
          reads.set(p, s);
          return s;
        },
        set(ref, data, o) { writes.push({ op: "set", p: pathOf(ref), data, o }); return tx; },
        update(ref, ...a) { writes.push({ op: "update", p: pathOf(ref), a }); return tx; },
        delete(ref) { writes.push({ op: "delete", p: pathOf(ref) }); return tx; },
        create(ref, data) { writes.push({ op: "create", p: pathOf(ref), data }); return tx; },
      };
      let result;
      try { result = await fn(tx); }
      catch (e) { if (e instanceof NeedsReal) return db.runTransaction(fn, opts); throw e; }
      if (!writes.length) return result;
      const b = db.batch();
      for (const w of writes) {
        const ref = db.doc(w.p), s = reads.get(w.p);
        if (w.op === "set" && s?.exists && s.updateTime && !w.o) b.update(ref, w.data, { lastUpdateTime: s.updateTime });   // كتابة كاملة بشرط ما تغيّر
        else if (w.op === "set") b.set(ref, w.data, w.o || {});
        else if (w.op === "update") b.update(ref, ...w.a);
        else if (w.op === "delete") b.delete(ref);
        else if (w.op === "create") b.create(ref, w.data);
      }
      try {
        const res = await b.commit();
        writes.forEach((w, i) => {
          if (!isOwned(w.p)) return;
          if (w.op === "set" && !w.o && !hasSentinel(w.data)) owned.set(w.p, { data: structuredClone(w.data), updateTime: res[i]?.writeTime });
          else if (w.op === "delete") owned.set(w.p, { data: undefined, updateTime: res[i]?.writeTime });
          else owned.delete(w.p);
        });
        // الملفات المشتركة: نحدّث النسخة المحلية بالكتابة الجديدة فوراً (المستمع بيأكدها بعدين)
        writes.forEach((w, i) => { if (isShared(w.p) && w.op === "set" && !w.o && !hasSentinel(w.data)) { const e = sharedEntry(w.p); e.snap = snap(db.doc(w.p), w.data, res[i]?.writeTime); } });
        return result;
      } catch (e) {
        const code = e?.code;
        if (code === 9 || code === 5 || /FAILED_PRECONDITION|NOT_FOUND|stored version/i.test(String(e?.message))) {   // تغيّر من الموقع → نستنى النسخة الجديدة ونعيد
          for (const p of reads.keys()) if (isOwned(p)) owned.delete(p);
          await sleep(400 + attempt * 300);
          continue;
        }
        throw e;
      }
    }
    return db.runTransaction(fn, opts);          // آخر حل: معاملة عادية
  }

  return new Proxy(db, {
    get(t, k) {
      if (k === "doc") return path => wrapRef(path);
      if (k === "runTransaction") return runTransaction;
      if (k === "__raw") return db;
      const v = t[k];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}
