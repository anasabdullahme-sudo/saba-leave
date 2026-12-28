/* (3.9.0) توجيه فحص صحة: أجهزة الاستقبال («سابا — فحص صحة») أول، وكمبيوتر البيت احتياط — وأوامر ربط الأجهزة.
   بدون أي معرفة بالواتساب ولا Firebase (عشان ينختبر لحاله). */
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));

/** link = دوال sehalink.js (كمبيوتر البيت) · check = دوال sehacheck.js (أجهزة الاستقبال) */
export function makeRoute({ link, check }) {
  const homeOn = () => link.linkOn() && link.linkUp();
  const homeUp = job => homeOn() && (!job?.pdf || link.verAtLeast(link.linkVer(), "1.15.0"));     // ملف الإجازة يحتاج أداة البيت 1.15.0
  const notReady = () => check.checkUp() || homeOn() ? ""
    : check.checkOn() ? "⚠️ ما فيه جهاز «فحص صحة» متصل الحين — لازم كروم مفتوح على واحد من الأجهزة المربوطة (أرسل «أجهزة صحة» تشوف حالتها)."
    : link.linkOn() ? "⚠️ صحتي غير متصل في كمبيوتر البيت — افتح صحة وسجّل دخول وادخل حساب الفرع، وبعدها اطلب مرة ثانية."
    : "⚠️ فحص صحة مو مفعّل — ثبّت أداة «سابا — فحص صحة» على جهاز وأرسل لي الرقم اللي تعرضه: «اربط 123456».";
  const offText = x => x?.whyText ? `⚠️ ${x.whyText}` : `⚠️ صحتي ما استلم الطلب في كمبيوتر البيت${x?.error === "login" ? " (مو مسجّل دخول)" : ""} — افتحه وجرّب مرة ثانية.`;
  /** نفس عقد linkJob: { status, result:{ tried, hits, error? }, via? } أو { offline:true, whyText }.
      لو ما قدر ولا جهاز (أو بقي فروع ما انفحصت) وكمبيوتر البيت متصل → يكمل هو على اللي بقي. */
  async function run(job, opt) {
    if (!check.checkUp()) return homeUp(job) ? link.linkJob(job, opt) : { offline: true, error: "none", whyText: notReady().replace(/^⚠️\s*/, "") };
    const x = await check.checkJob(job);
    if (x.status === "done" || !homeUp(job)) return x;
    const rest = x.result?.unserved?.length ? x.result.unserved : job.accounts;
    const y = await link.linkJob({ ...job, accounts: rest }, opt);
    if (!y || link.isOffline(y)) return x;
    return { ...y, result: { ...y.result, tried: [...new Set([...(x.result?.tried || []), ...(y.result?.tried || [])])] }, via: "كمبيوتر البيت" };
  }
  return { homeUp, notReady, offText, run };
}

/* أنس بالخاص: «اربط 123456 [اسم]» · «أجهزة صحة» · «افصل جهاز <اسم>» · «جرب صحة» (حالة الأجهزة) · «جرب صحة 1xxxxxxxxx» (نفس الهوية على كل فرع) */
const TRIAL_RE = /^(?:جرب|جرّب|اختبر)\s+(?:صح[هة]|صحتي|ال[اأ]جهز[هة]|[اأ]جهز[هة]\s*صح[هة])(?:\s+(\d{10}))?$/;
const PAIR_RE = /^(?:اربط|أربط|ربط)\s*(?:جهاز\s*)?(\d{6})(?:\s+(.{1,30}))?$/, DEVS_RE = /^[اأ]جهز[هة]\s*(?:فحص\s*)?(?:صح[هة]|صحتي)$/, UNPAIR_RE = /^(?:افصل|أفصل|احذف|شيل)\s+جهاز\s+(.{1,30})$/;
export function parseDevCmd(text) {
  const t = latin(text).replace(/\s+/g, " ").trim();
  if (t.length > 60) return null;
  const p = PAIR_RE.exec(t); if (p) return { cmd: "pair", code: p[1], name: (p[2] || "").trim() };
  if (DEVS_RE.test(t)) return { cmd: "list" };
  const tr = TRIAL_RE.exec(t); if (tr) return { cmd: "trial", id: tr[1] || "" };
  const u = UNPAIR_RE.exec(t); if (u) return { cmd: "unpair", name: u[1].trim() };
  return null;
}
