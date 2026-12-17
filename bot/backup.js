// (3.5.0) نسخة احتياطية كل ليلة على قرص Railway — من ذاكرة البوت (صفر قراءات من Firebase)
//  • كل ليلة الساعة ٣ ونص: كل طلبات آخر ٤٥ يوم + جدول الأطباء → ملف مضغوط. نحتفظ بآخر ١٤ يوم + نسخة أول كل شهر (١٢ شهر)
//  • الخطة المجانية ما فيها نسخ احتياطي من قوقل — هذي تحمي من حذف بالغلط أو خطأ برمجي. (الملفات فيها بيانات مرضى: تبقى على القرص، ما تطلع للمستودع)
import fs from "fs";
import path from "path";
import zlib from "zlib";

const riyadh = (t = Date.now()) => { const d = new Date(t + 3 * 3600e3); return { iso: d.toISOString().slice(0, 10), h: d.getUTCHours(), m: d.getUTCMinutes() }; };
const plain = (v, depth = 0) => v == null ? null : typeof v?.toMillis === "function" ? { __ts: v.toMillis() } : v instanceof Date ? { __ts: v.getTime() }
  : Array.isArray(v) ? v.map(x => plain(x, depth + 1)) : typeof v === "object" ? (depth > 8 ? null : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x, depth + 1)]))) : v;

export function startBackup({ log, version, getRequests, getExtra = () => ({}), ready = () => true, dir = process.env.BACKUP_DIR || (fs.existsSync("/data") ? "/data/backup" : "./backup"), keepDays = 14, keepMonths = 12, hour = 3, minute = 30, deps = {} }) {
  const now = deps.now || (() => Date.now());
  const S = { lastAt: 0, file: "", n: 0, kb: 0, err: "", files: 0 };
  const list = d => { try { return fs.readdirSync(d).filter(f => /^saba-\d{4}-\d{2}(-\d{2})?\.json\.gz$/.test(f)).sort(); } catch { return []; } };
  function prune() {
    const daily = list(dir); for (const f of daily.slice(0, Math.max(0, daily.length - keepDays))) fs.rmSync(path.join(dir, f), { force: true });
    const md = path.join(dir, "monthly"), monthly = list(md); for (const f of monthly.slice(0, Math.max(0, monthly.length - keepMonths))) fs.rmSync(path.join(md, f), { force: true });
    S.files = list(dir).length + list(md).length;
  }
  function run(force = false) {
    const t = riyadh(now());
    try {
      if (!ready()) return false;                                            // الطلبات لسى ما وصلت من Firebase (البوت توه اشتغل)
      const file = path.join(dir, `saba-${t.iso}.json.gz`);
      if (!force && fs.existsSync(file)) return false;
      const reqs = {}; let n = 0;
      for (const [id, x] of getRequests()) { reqs[id] = plain(x); n++; }
      if (!n) { S.err = "ما فيه طلبات في الذاكرة — ما نسخت"; return false; }
      const buf = zlib.gzipSync(Buffer.from(JSON.stringify({ at: now(), day: t.iso, version, n, requests: reqs, extra: plain(getExtra()) })), { level: 9 });
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file + ".tmp", buf); fs.renameSync(file + ".tmp", file);
      if (t.iso.endsWith("-01") || !list(path.join(dir, "monthly")).length) { fs.mkdirSync(path.join(dir, "monthly"), { recursive: true }); fs.copyFileSync(file, path.join(dir, "monthly", `saba-${t.iso.slice(0, 7)}.json.gz`)); }
      prune();
      Object.assign(S, { lastAt: now(), file: path.basename(file), n, kb: Math.round(buf.length / 1024), err: "" });
      log.info({ n, kb: S.kb, files: S.files }, "💾 النسخة الاحتياطية الليلية");
      return true;
    } catch (e) { S.err = String(e?.message || e).slice(0, 200); log.error({ err: S.err }, "النسخة الاحتياطية فشلت"); return false; }
  }
  // آخر نسخة موجودة على القرص (بعد إعادة التشغيل)
  try { const l = list(dir); if (l.length) { const st = fs.statSync(path.join(dir, l[l.length - 1])); Object.assign(S, { lastAt: st.mtimeMs, file: l[l.length - 1], kb: Math.round(st.size / 1024), files: l.length + list(path.join(dir, "monthly")).length }); } } catch {}
  const tick = () => { const t = riyadh(now()); if (t.h > hour || (t.h === hour && t.m >= minute) || now() - S.lastAt > 36 * 3600e3) run(); };
  const timer = deps.noTimer ? null : setInterval(tick, 10 * 60000);
  return { run, tick, state: () => ({ ...S, ageH: S.lastAt ? Math.round((now() - S.lastAt) / 36e5) : null }), stop: () => clearInterval(timer), dir };
}
/** قراءة ملف نسخة (للاسترجاع اليدوي) */
export function readBackup(file) {
  const revive = v => v && typeof v === "object" ? ("__ts" in v && Object.keys(v).length === 1 ? new Date(v.__ts) : Array.isArray(v) ? v.map(revive) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, revive(x)]))) : v;
  return revive(JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8")));
}
