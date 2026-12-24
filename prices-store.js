/* ==========================================================================
   الخدمات والأسعار — الربط بالموقع (بيانات الأسعار + الشيتات المرفوعة)
   --------------------------------------------------------------------------
   • الأسعار للموظف المسجّل دخوله من لوحة الإجازات بس (نفس الدخول المحفوظ على الجهاز).
   • ملف الأسعار في الموقع مشفّر (prices-data.bin)، ومفتاحه في Firestore بمستند prices/main
     اللي ما يقراه إلا الموظف. بدون دخول = ما ينفك الملف.
   • الشيتات المرفوعة تنحفظ في نفس المستند (خانة u) عشان تطلع عند كل الأجهزة.
   • كل فتحة للصفحة = قراءة مستند واحد (+ قراءة القاعدة) — ما فيه اتصال حي ولا متابعة.
   ========================================================================== */
import { firebaseConfig, FB_VERSION } from "./shared.js?v=20261218c";

export const LOCAL_ONLY = false;                 // الشيتات تنحفظ في قاعدة البيانات (مو على الجهاز)
export const isVolatile = () => false;       // (لنسخة التجربة بس) الحفظ هنا دايم في قاعدة البيانات
const DATA_URL = "./prices-data.bin", DATA_V = "20261224a";   // يتغيّر الرقم مع كل تحديث للأسعار

/** أخطاء لها رمز تعرفه الصفحة: login (ما فيه دخول موظف) · denied (الحساب مو موظف) · setup (الصفحة ما تفعّلت) ·
    conflict (تغيّرت من جهاز ثاني) · full (الحفظ انرفض قبل الإرسال، والسبب في نص الخطأ) */
export class StoreError extends Error { constructor(code, msg) { super(msg || code); this.name = "StoreError"; this.code = code; } }

const lib = n => import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-${n}.js`);
let _fb = null;
function fb() {
  return _fb ||= (async () => {
    const [A, AU, FS] = await Promise.all([lib("app"), lib("auth"), lib("firestore-lite")]);
    const app = A.getApps().length ? A.getApp() : A.initializeApp(firebaseConfig);
    const auth = AU.getAuth(app);
    await auth.authStateReady();
    const db = FS.getFirestore(app);
    return { auth, FS, db, ref: FS.doc(db, "prices", "main") };
  })().catch(e => { _fb = null; throw e; });
}

const denied = e => e?.code === "permission-denied" || e?.code === "unauthenticated";
async function staffSession() {
  const x = await fb(), u = x.auth.currentUser;
  if (!u || u.isAnonymous) throw new StoreError("login");
  return x;
}

let main = null;          // آخر نسخة قريناها من prices/main: { k, u, rev }
let first = null;         // أول قراءة مشتركة بين loadData و loadUploads (قراءة وحدة عند فتح الصفحة)
let boot = true;          // أول loadUploads ياخذ من قراءة الفتح نفسها
async function readMain() {
  const x = await staffSession();
  let s;
  try { s = await x.FS.getDoc(x.ref); }
  catch (e) { throw denied(e) ? new StoreError("denied") : e; }
  if (!s.exists() || typeof s.data().k !== "string") throw new StoreError("setup");
  const d = s.data();
  return (main = { k: d.k, u: typeof d.u === "string" ? d.u : "", rev: Number.isInteger(d.rev) ? d.rev : 0 });
}
const firstRead = () => first ||= readMain().catch(e => { first = null; throw e; });

/* ---------- ضغط / فك (gzip) و base64 ---------- */
const b64ToBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function bytesToB64(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
const pipe = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
const gunzipText = async bytes => new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")));
const gzipBytes = async text => new Uint8Array(await pipe(new TextEncoder().encode(text), new CompressionStream("gzip")));

/* ---------- بيانات الأسعار ---------- */
/** ملف الأسعار: 4 حروف «SBP1» + 12 بايت IV + البيانات (gzip ثم AES-256-GCM) */
async function decryptData(buf, k64) {
  const b = new Uint8Array(buf);
  if (b.length < 32 || String.fromCharCode(...b.subarray(0, 4)) !== "SBP1") throw new Error("ملف الأسعار مو بالشكل المتوقع");
  const key = await crypto.subtle.importKey("raw", b64ToBytes(k64), "AES-GCM", false, ["decrypt"]);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(4, 16) }, key, b.subarray(16)); }
  catch { throw new StoreError("setup", "مفتاح الأسعار ما يطابق الملف"); }
  return JSON.parse(await gunzipText(new Uint8Array(plain)));
}
export async function loadData() {
  const [m, res] = await Promise.all([firstRead(), fetch(`${DATA_URL}?v=${DATA_V}`)]);
  if (!res.ok) throw new Error("prices-data " + res.status);
  try { return await decryptData(await res.arrayBuffer(), m.k); }
  catch (e) { if (e?.code === "setup") { first = null; boot = true; } throw e; }   // المفتاح ما طابق: «حاول مرة ثانية» تقرا المفتاح من جديد
}

/* ---------- الشيتات المرفوعة ---------- */
let broken = false;       // الشيتات المحفوظة ما انقرت: نعرض الأسعار بدونها، وما نحفظ فوقها (عشان ما تنمسح شيتات الكل)
async function parseUploads(u) {
  broken = false;
  if (!u) return [];
  try { const l = JSON.parse(await gunzipText(b64ToBytes(u))); if (!Array.isArray(l)) throw new Error("مو قائمة"); return l.filter(x => x && x.id && Array.isArray(x.rows)); }
  catch (e) { broken = true; console.warn("الشيتات المرفوعة ما انقرت", e); return []; }
}
/** أول نداء ياخذ من قراءة الفتح نفسها؛ بعدها كل نداء يقرا من جديد (قبل الحفظ، أو تحديث دوري) */
export async function loadUploads() {
  const m = boot ? await firstRead() : await readMain();
  boot = false;
  return parseUploads(m.u);
}
/** يحفظ القائمة كاملة. لو المستند تغيّر من جهاز ثاني بعد آخر قراءة يرمي conflict (عشان ما نمسح شغل غيرنا) */
export async function saveUploads(list) {
  const x = await staffSession();
  if (!main) await parseUploads((await readMain()).u);
  if (broken) throw new StoreError("full", "الشيتات المحفوظة ما انقرت، فما نحفظ فوقها. كلّم أنس.");
  const u = bytesToB64(await gzipBytes(JSON.stringify(list)));
  if (u.length >= 900000) throw new StoreError("full", "الشيتات المرفوعة كثيرة — احذف القديم منها");
  const seen = main.rev;
  try {
    await x.FS.runTransaction(x.db, async tx => {
      const s = await tx.get(x.ref);
      if (!s.exists()) throw new StoreError("setup");
      const rev = Number.isInteger(s.data().rev) ? s.data().rev : 0;
      if (rev !== seen) throw new StoreError("conflict");
      tx.update(x.ref, { u, rev: rev + 1, at: x.FS.serverTimestamp() });
    });
  } catch (e) { throw denied(e) ? new StoreError("denied") : e; }
  main = { ...main, u, rev: seen + 1 };
}
