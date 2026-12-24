/* ==========================================================================
   الخدمات والأسعار — الربط بالموقع (بيانات الأسعار + الشيتات المرفوعة)
   --------------------------------------------------------------------------
   • كل شي هنا على مشروع الجدول (saba-leave-backup) — مشروع الإجازات (saba-leave) ما ينلمس ولا تنحسب عليه قراءة.
   • عرضين:
     - الاستقبال (حساب أنس، mode = "main"): كل الخدمات + رفع الشيتات. الدخول بحسابه على مشروع الجدول، ومفتاح ملف الأسعار
       في المستند prices/main اللي ما يقراه إلا حسابه (bot/firestore-board.rules).
     - المختبر (mode = "lab"): التحاليل وبكجاتها فقط، بدون حساب ولا دخول. يفتحون رابط خاص فيه مفتاح ملف المختبر
       (‎prices.html#lab=…‎) مرة وحدة على الجهاز؛ المفتاح ينحفظ على الجهاز وينشال من شريط العنوان. ما عندهم أي حساب،
       فما لهم أي وصول للإجازات ولا يرفعون شيتات. لو تغيّر المفتاح (قطع الرابط) يطلع لهم إن الرابط انتهى.
   • ملفين مشفّرين في الموقع: prices-data.bin (كامل) و prices-lab.bin (تحاليل فقط) — كل واحد بمفتاحه.
   • الشيتات المرفوعة: أنس يحفظها في prices/main (خانة u)، ومعها نسخة صفوف التحاليل مشفّرة بمفتاح المختبر في prices/labpub
     (تنقرأ بدون دخول، وما تنفك إلا بمفتاح الرابط). مفتاح المختبر محفوظ لحساب أنس في prices/lab.
   • كل فتحة للصفحة = قراءة مستند واحد. ما فيه اتصال حي ولا مؤقّت.
   ========================================================================== */
import { boardConfig, FB_VERSION } from "./shared.js?v=20261218c";

export const LOCAL_ONLY = false;                 // الشيتات تنحفظ في قاعدة البيانات (مو على الجهاز)
export const isVolatile = () => false;           // (لنسخة التجربة بس) الحفظ هنا دايم في قاعدة البيانات
const FILES = { main: "./prices-data.bin", lab: "./prices-lab.bin" }, DATA_V = "20261224b";   // يتغيّر الرقم مع كل تحديث للأسعار

/** أخطاء لها رمز تعرفه الصفحة: login (ما فيه دخول) · denied (الحساب ما له صلاحية) · setup (الصفحة ما تفعّلت) ·
    link (رابط المختبر انتهى أو غلط) · conflict (تغيّرت من جهاز ثاني) · full (الحفظ انرفض قبل الإرسال، والسبب في نص الخطأ) ·
    ومن signIn: badlogin (الإيميل أو كلمة المرور غلط) · wait (محاولات كثيرة) · net (الشبكة) */
export class StoreError extends Error { constructor(code, msg) { super(msg || code); this.name = "StoreError"; this.code = code; } }

/* ---------- رابط المختبر ---------- */
const LAB_LS = "sabaPricesLabKey";
let linkKey = "";         // مفتاح ملف المختبر (base64) لو الجهاز فتح رابط المختبر
(function takeLinkKey() {
  try {
    const h = new URLSearchParams(location.hash.replace(/^#/, "")), k = h.get("lab");
    if (k) {
      const b64 = k.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "");
      linkKey = b64 + "=".repeat((4 - b64.length % 4) % 4);
      try { localStorage.setItem(LAB_LS, linkKey); } catch {}
      h.delete("lab"); const rest = h.toString();
      history.replaceState(null, "", location.pathname + location.search + (rest ? "#" + rest : ""));   // المفتاح ما يبقى في شريط العنوان
    } else linkKey = localStorage.getItem(LAB_LS) || "";
  } catch {}
})();

const lib = n => import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-${n}.js`);
// نفس اسم التطبيق اللي تستخدمه باقي الصفحات لمشروع الجدول ("board") — عشان دخول أنس المحفوظ على الجهاز واحد
const boardApp = A => A.getApps().find(a => a.name === "board") || A.initializeApp(boardConfig, "board");
let _fb = null, _lite = null;
/** للاستقبال: التطبيق + الدخول + القاعدة */
function fb() {
  return _fb ||= (async () => {
    const [A, AU, FS] = await Promise.all([lib("app"), lib("auth"), lib("firestore-lite")]);
    const app = boardApp(A), auth = AU.getAuth(app);
    await auth.authStateReady();
    return { AU, auth, FS, db: FS.getFirestore(app) };
  })().catch(e => { _fb = null; throw e; });
}
/** للمختبر: القاعدة بس (بدون مكتبة الدخول — الطلب يروح بدون حساب) */
function lite() {
  return _lite ||= (async () => {
    const [A, FS] = await Promise.all([lib("app"), lib("firestore-lite")]);
    return { FS, db: FS.getFirestore(boardApp(A)) };
  })().catch(e => { _lite = null; throw e; });
}

const denied = e => e?.code === "permission-denied" || e?.code === "unauthenticated";
async function session() {
  const x = await fb(), u = x.auth.currentUser;
  if (!u || u.isAnonymous) throw new StoreError("login");
  return x;
}

let mode = null;          // "main" (الاستقبال) أو "lab" (رابط المختبر) — يتحدد بعد نجاح loadData
let main = null;          // (الاستقبال) آخر نسخة قريناها من prices/main: { k, u, rev }
let first = null;         // (الاستقبال) أول قراءة مشتركة بين loadData و loadUploads (قراءة وحدة عند فتح الصفحة)
let boot = true;          // (الاستقبال) أول loadUploads ياخذ من قراءة الفتح نفسها
let broken = false;       // الشيتات المحفوظة ما انقرت: نعرض الأسعار بدونها، وما نحفظ فوقها (عشان ما تنمسح شيتات الكل)
let _email = "";
const pick = d => ({ k: d.k, u: typeof d.u === "string" ? d.u : "", rev: Number.isInteger(d.rev) ? d.rev : 0 });

async function readMain() {
  const x = await session();
  let s;
  try { s = await x.FS.getDoc(x.FS.doc(x.db, "prices", "main")); }
  catch (e) { throw denied(e) ? new StoreError("denied") : e; }
  if (!s.exists() || typeof s.data().k !== "string") throw new StoreError("setup");
  return (main = pick(s.data()));
}
const firstRead = () => first ||= readMain().catch(e => { first = null; throw e; });
const forget = () => { mode = null; main = null; first = null; boot = true; broken = false; };

/* ---------- مين فاتح الصفحة ---------- */
/** { mode: "main" | "lab" | null, email } — بعد نجاح loadData. الصفحة تعرض حسبه (المختبر: تحاليل فقط وبدون رفع شيت). */
export const who = () => ({ mode, email: _email });
export const canUpload = () => mode === "main";
/** دخول الاستقبال بالإيميل وكلمة المرور (تنكتب في نموذج الصفحة وتروح لـ Firebase مباشرة — ما تنحفظ عندنا). بعدها نادِ loadData من جديد. */
export async function signIn(email, password) {
  const x = await fb();
  try { await x.AU.signInWithEmailAndPassword(x.auth, String(email || "").trim(), String(password || "")); }
  catch (e) { const c = String(e?.code || ""); throw new StoreError(/network/.test(c) ? "net" : /too-many/.test(c) ? "wait" : "badlogin"); }
  forget();
}
/** خروج على هذا الجهاز: في عرض المختبر ينسى الرابط؛ في عرض الاستقبال يطلع من حساب الأسعار (ما يلمس دخول لوحة الإجازات). */
export async function signOut() {
  if (linkKey) { linkKey = ""; try { localStorage.removeItem(LAB_LS); } catch {} }
  else { const x = await fb(); await x.AU.signOut(x.auth); }
  forget(); _email = "";
}

/* ---------- ضغط / فك (gzip) و base64 والتشفير ---------- */
const b64ToBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function bytesToB64(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
const pipe = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
const gunzipText = async bytes => new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")));
const gzipBytes = async text => new Uint8Array(await pipe(new TextEncoder().encode(text), new CompressionStream("gzip")));
const aesKey = (k64, use) => crypto.subtle.importKey("raw", b64ToBytes(k64), "AES-GCM", false, [use]);
/** الشكل: 4 حروف (magic) + 12 بايت IV + البيانات (gzip ثم AES-256-GCM). يرمي لو المفتاح ما طابق. */
async function openBox(bytes, k64, magic) {
  if (bytes.length < 32 || String.fromCharCode(...bytes.subarray(0, 4)) !== magic) throw new Error("ملف مو بالشكل المتوقع");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(4, 16) }, await aesKey(k64, "decrypt"), bytes.subarray(16));
  return gunzipText(new Uint8Array(plain));
}
async function sealBox(text, k64, magic) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(k64, "encrypt"), await gzipBytes(text)));
  const out = new Uint8Array(16 + ct.length); out.set([...magic].map(c => c.charCodeAt(0)), 0); out.set(iv, 4); out.set(ct, 16);
  return out;
}

/* ---------- بيانات الأسعار ---------- */
async function fetchData(which, k64) {
  const res = await fetch(`${FILES[which]}?v=${DATA_V}`);
  if (!res.ok) throw new Error("prices-data " + res.status);
  const b = new Uint8Array(await res.arrayBuffer());
  if (b.length < 32 || String.fromCharCode(...b.subarray(0, 4)) !== "SBP1") throw new Error("ملف الأسعار مو بالشكل المتوقع");
  let text;
  try { text = await openBox(b, k64, "SBP1"); } catch { throw new StoreError(which === "lab" ? "link" : "setup", "مفتاح الأسعار ما يطابق الملف"); }
  return JSON.parse(text);
}
export async function loadData() {
  if (linkKey) {                                                   // المختبر: المفتاح من الرابط، بدون دخول
    let ok = false;
    try { ok = b64ToBytes(linkKey).length === 32; } catch {}
    if (!ok) throw new StoreError("link");
    const d = await fetchData("lab", linkKey);
    mode = "lab"; _email = "";
    return d;
  }
  const m = await firstRead();
  let d;
  try { d = await fetchData("main", m.k); }
  catch (e) { if (e?.code === "setup") { first = null; boot = true; } throw e; }   // المفتاح ما طابق: «حاول مرة ثانية» تقرا المفتاح من جديد
  mode = "main"; _email = (await fb()).auth.currentUser?.email || "";
  return d;
}

/* ---------- الشيتات المرفوعة ---------- */
const listOf = l => { if (!Array.isArray(l)) throw new Error("مو قائمة"); return l.filter(x => x && x.id && Array.isArray(x.rows)); };
async function parseUploads(u) {
  broken = false;
  if (!u) return [];
  try { return listOf(JSON.parse(await gunzipText(b64ToBytes(u)))); }
  catch (e) { broken = true; console.warn("الشيتات المرفوعة ما انقرت", e); return []; }
}
/** المختبر: نسخة صفوف التحاليل من prices/labpub (قراءة وحدة بدون دخول)، تنفك بمفتاح الرابط. ما فيه مستند = ما فيه شيتات. */
async function labUploads() {
  const x = await lite();
  const s = await x.FS.getDoc(x.FS.doc(x.db, "prices", "labpub"));
  const u = s.exists() ? s.data().u : "";
  if (typeof u !== "string" || !u) return [];
  try { return listOf(JSON.parse(await openBox(b64ToBytes(u), linkKey, "SBU1"))); }
  catch (e) { console.warn("شيتات المختبر ما انقرت", e); return []; }
}
/** الاستقبال: أول نداء ياخذ من قراءة الفتح نفسها؛ بعدها كل نداء يقرا من جديد (قبل الحفظ، أو لما الصفحة تصحى بعد ساعة) — قراءة وحدة */
export async function loadUploads() {
  if (linkKey) return labUploads();
  const m = boot ? await firstRead() : await readMain();
  boot = false;
  return parseUploads(m.u);
}
const isLabRow = r => String(r?.code || "").toUpperCase().startsWith("LA");
/** يحفظ القائمة كاملة (حساب أنس فقط) + نسخة المختبر المشفّرة. لو تغيّرت من جهاز ثاني بعد آخر قراءة يرمي conflict (عشان ما نمسح شغل غيرنا) */
export async function saveUploads(list) {
  if (linkKey) throw new StoreError("denied");
  const x = await session();
  if (!main) await parseUploads((await readMain()).u);
  if (broken) throw new StoreError("full", "الشيتات المحفوظة ما انقرت، فما نحفظ فوقها. كلّم أنس.");
  const u = bytesToB64(await gzipBytes(JSON.stringify(list)));
  if (u.length >= 900000) throw new StoreError("full", "الشيتات المرفوعة كثيرة — احذف القديم منها");
  const labList = list.map(up => ({ ...up, rows: up.rows.filter(isLabRow) })).filter(up => up.rows.length);
  const seen = main.rev, ref = id => x.FS.doc(x.db, "prices", id);
  try {
    await x.FS.runTransaction(x.db, async tx => {
      const [a, b] = await Promise.all([tx.get(ref("main")), tx.get(ref("lab"))]);
      if (!a.exists()) throw new StoreError("setup");
      const rev = Number.isInteger(a.data().rev) ? a.data().rev : 0;
      if (rev !== seen) throw new StoreError("conflict");
      const at = x.FS.serverTimestamp();
      tx.update(ref("main"), { u, rev: rev + 1, at });
      const lk = b.exists() ? b.data().k : null;                   // مفتاح المختبر (لحساب أنس فقط)
      if (typeof lk === "string" && lk) tx.set(ref("labpub"), { u: bytesToB64(await sealBox(JSON.stringify(labList), lk, "SBU1")), rev: rev + 1, at });
    });
  } catch (e) { throw denied(e) ? new StoreError("denied") : e; }
  main = { ...main, u, rev: seen + 1 };
}
