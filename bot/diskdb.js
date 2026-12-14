// (3.1.0) ملفات صغيرة على قرص البوت بدل Firestore (ECG والبانوراما) — صفر قراءات
// نفس شكل db.doc(path).get/set/delete. أول مرة يُقرأ ملف ما هو على القرص → ناخذه من Firestore مرة وحدة (نقل) ونحفظه.
import fs from "node:fs";
import nodePath from "node:path";

export function diskDb(fdb, dir, log = { warn() {} }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = p => nodePath.join(dir, String(p).replace(/[^\w.-]+/g, "__") + ".json");
  const snap = (p, data) => ({ id: String(p).split("/").pop(), exists: data !== undefined, data: () => (data === undefined ? undefined : structuredClone(data)), get: k => data?.[k] });
  const write = (p, data) => { const f = file(p); fs.writeFileSync(f + ".tmp", JSON.stringify(data)); fs.renameSync(f + ".tmp", f); };
  const doc = p => ({
    path: p,
    async get() {
      const f = file(p);
      if (fs.existsSync(f)) {
        try { const o = JSON.parse(fs.readFileSync(f, "utf8")); return snap(p, o.__gone ? undefined : o); }
        catch (e) { log.warn({ err: String(e?.message || e), p }, "قرص: ملف خربان"); }
      }
      // نقل لمرة وحدة من Firestore
      try {
        const s = await fdb.doc(p).get();
        const d = s.exists ? s.data() : undefined;
        write(p, d === undefined ? { __gone: true } : d);
        return snap(p, d);
      } catch (e) { log.warn({ err: String(e?.message || e), p }, "قرص: النقل من Firestore"); return snap(p, undefined); }
    },
    async set(data, opts) {
      let d = data;
      if (opts?.merge) { const cur = (await doc(p).get()).data() || {}; d = { ...cur, ...data }; }
      write(p, d);
    },
    async delete() { write(p, { __gone: true }); },
  });
  return { doc, __disk: true };
}
