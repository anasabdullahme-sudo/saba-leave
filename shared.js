/* ==========================================================================
   سابا — بوابة رفع الإجازات (ملف مشترك بين صفحة المريض ولوحة الموظف)
   --------------------------------------------------------------------------
   1) عبّ firebaseConfig من: Firebase Console › Project settings › Your apps
   2) عبّ RECAPTCHA_SITE_KEY من: google.com/recaptcha/admin (نوع v3) وسجّله في Firebase › App Check
   إذا تركت apiKey فاضي → الموقع يشتغل "وضع تجريبي" على جهازك فقط (للمعاينة).
   ========================================================================== */

export const firebaseConfig = {
  apiKey: "AIzaSyCjfyElLq4gBcUu9H7O590yPDkDt8UPqwc",
  authDomain: "saba-leave.firebaseapp.com",
  projectId: "saba-leave",
  storageBucket: "saba-leave.firebasestorage.app",
  messagingSenderId: "371968010939",
  appId: "1:371968010939:web:987e7a3e10debb9409979e"
};
// (15/12) جدول الأطباء وحالات اليوم في مشروع Firebase ثاني (كل مشروع له 50 ألف قراءة) — الإجازات تظل في saba-leave
export const boardConfig = {
  apiKey: "AIzaSyALkZeSN-nibP7FQm5lwfXfUQ74j5bgZGQ",
  authDomain: "saba-leave-backup.firebaseapp.com",
  projectId: "saba-leave-backup",
  storageBucket: "saba-leave-backup.firebasestorage.app",
  messagingSenderId: "850339336993",
  appId: "1:850339336993:web:acce7e4f40433edd2d6460"
};
export const RECAPTCHA_SITE_KEY = "6Lc9f-8tAAAAAPM5ed7dEHEiRDcFezL0jXDkI9gc";        // مفتاح reCAPTCHA (مطلوب للذكاء الاصطناعي)
export const RECAPTCHA_PROVIDER = "enterprise";      // "v3" مجاني بدون فوترة | "enterprise" بعد تفعيل Blaze
export const IMAGE_STORE = "firestore";      // "firestore" يشتغل على الخطة المجانية | "storage" بعد تفعيل Blaze
export const AI_ENABLED = true;              // القراءة بالذكاء من الصورة
export const AI_MODEL = "gemini-3.5-flash-lite";   // الأسرع (Ultra fast)
// احتياط: لو الأول تأخر أكثر من AI_HEDGE_MS أو كان مزحوم، يبدأ الثاني بالتوازي وناخذ أول نتيجة
export const AI_GEMMA = "gemma-4-26b-a4b-it";            // (24/11) احتياط: ١٤٬٤٠٠ طلب باليوم مجاناً (بس ~٥ صور بالدقيقة)، أبطأ شوي (~٩ث)
export const AI_FALLBACK_MODELS = ["gemini-3.1-flash-lite", AI_GEMMA];   // flash (3.5/3.6) انشالت: حصتها ٢٠ باليوم وتخلص
// (26/11) حصة reCAPTCHA المجانية (١٠ آلاف بالشهر) خلصت → App Check وقّف القراءة عند الكل. أوقفنا الإلزام في الكونسول
// والقراءة الحين تمشي بدون App Check. نرجّعه true بعد ما تتفعل الفوترة (قوقل بيرجع يلزمه تلقائياً ٢١ يناير ٢٠٢٧)
export const AI_APPCHECK = false;
export const AI_HEDGE_MS = 6000;  // نسخة مستقرة حتى مايو 2027 على الأقل
export const FB_VERSION = "13.0.0";
/* (15/12) جوالات قديمة (آيفون iOS أقدم من 17.4): مكتبة Firebase AI تستخدم AbortSignal.any (و timeout) — ناقصة عندهم
   فكانت قراءة الإجازة تفشل فوراً «AbortSignal.any is not a function» والمراجع يكتب كل شي بيده. نكمّلها هنا قبل ما تتحمّل المكتبة */
try {
  if (typeof AbortSignal !== "undefined") {
    if (typeof AbortSignal.any !== "function") AbortSignal.any = signals => {
      const c = new AbortController();
      for (const sg of signals || []) { if (!sg) continue; if (sg.aborted) { c.abort(sg.reason); break; } sg.addEventListener("abort", () => c.abort(sg.reason), { once: true }); }
      return c.signal;
    };
    if (typeof AbortSignal.timeout !== "function") AbortSignal.timeout = ms => { const c = new AbortController(); setTimeout(() => c.abort(Object.assign(new Error("timeout"), { name: "TimeoutError" })), ms); return c.signal; };
  }
} catch {}
export const SEHA_URL = "https://www.seha.sa/";   // الصفحة الرئيسية (مو صفحة الدخول — فتحها وأنت داخل كان يطلّع الموظف)

export const DEMO = !firebaseConfig.apiKey;
// الوضع التجريبي مسموح فقط على جهازك أو داخل Claude — على الموقع الحقيقي بدون إعدادات يتوقف بدل ما يحفظ في المتصفح
const LOCAL_HOST = location.protocol === "file:" || ["localhost", "127.0.0.1", "", "[::1]"].includes(location.hostname);

/* ---------- الفروع ---------- */
export const BRANCHES = [
  { id: "haramain",     ar: "الحرمين" },
  { id: "sulaimaniyah", ar: "السليمانية" },
  { id: "tala",         ar: "الزهراء" },
  { id: "bawadi",       ar: "البوادي" },
  { id: "watanak",      ar: "صفا" },
];
// (19/11) فرع ترخيص الطبيب من البوت (يقراه من ملف الترخيص أو أنس يقوله) — public/docBranches يغلب الجدول اللي تحت،
// والطبيب اللي مو موجود ينضاف. كل طبيب له ترخيص واحد في فرع واحد = حساب صحة اللي تنرفع عليه إجازاته.
const nTok = s => normName(s).split(" ").filter(w => w.length > 1);
function strictDoc(name) {
  const T = nTok(name); if (T.length < 2) return null;
  return DOCTORS.find(d => [d.ar, d.en, d.seha, ...(d.alt || [])].some(n => { const D = nTok(n); return D.length >= 2 && D[0] === T[0] && (T.includes(D[D.length - 1]) || D.includes(T[T.length - 1])); })) || null;
}
export function applyDocBranches(items) {
  const ok = id => BRANCHES.some(b => b.id === id);
  for (const it of items || []) {
    if (!ok(it.branch)) continue;
    const names = (it.names || []).filter(Boolean);
    const d = names.map(strictDoc).find(Boolean);
    if (d) { d.branch = it.branch; for (const n of names) if (!(d.alt ||= []).includes(n)) d.alt.push(n); continue; }
    if (!it.ar && !names[0]) continue;
    DOCTORS.push({ id: "lic-" + normName(names[0] || it.ar).replace(/\s+/g, "-").slice(0, 40), branch: it.branch, ar: it.ar || names[0], en: it.en || "", seha: names[0] || it.ar, alt: names });
  }
}
export const DEFAULT_BRANCH = "bawadi";

/* ---------- حساب منصة صحة لكل فرع (من صفحة "حسابات صحة طبي") ---------- */
export const SEHA_ACCOUNTS = {
  bawadi:   { group: "سابا الطبية",                  role: "مدخل الإجازات المرضية", key: "البوادي" },
  tala:     { group: "مجمع عيادات تالة الجبل الطبية", role: "مدخل الإجازات المرضية", key: "تالة" },
  watanak:  { group: "مجمع عيادات وطنك",             role: "مدخل الإجازات المرضية", key: "وطنك" },
  haramain: { group: "شركة سابا المتطورة المحدودة",  role: "مدخل الإجازات المرضية", key: "الحرمين" },
  sulaimaniyah: { group: "سابا الطبية",                role: "مدخل الإجازات المرضية", key: "السليمانية" },
}; // أي طبيب غير مذكور → ترخيصه على البوادي
export const branchName = id => (BRANCHES.find(b => b.id === id) || {}).ar || id;

/* ---------- أنواع الطلبات ---------- */
export const TYPES = [
  { id: "sick",       ar: "إجازة مرضية",       short: "إجازة مرضية" },
  { id: "companion",  ar: "إجازة مرضية مرافق", short: "إجازة مرافق" },
  { id: "attendance", ar: "مشهد حضور",         short: "مشهد حضور" },
];
export const typeName = id => (TYPES.find(t => t.id === id) || {}).ar || id;

/* ---------- أسباب التعليق ---------- */
export const HOLD_REASONS = [
  { id: "license", ar: "ترخيص الطبيب" },
  { id: "data",    ar: "خطأ في البيانات" },
  { id: "other",   ar: "أخرى" },
];
export const holdName = id => (HOLD_REASONS.find(r => r.id === id) || {}).ar || id || "";

/* ---------- الأطباء المرخّصين في فروع أخرى (عربي + إنجليزي + صيغ بديلة) ---------- */
export const DOCTORS = [
  // عيادات تالا الجبل
  { id: "rasha-waziri",     branch: "tala", ar: "رشا الوزيري",     en: "Rasha Al-Waziri", seha: "رشا الوزيرى على",     alt: ["Rasha Elwaziry", "Rasha Waziry", "Rasha Alwazeery"] },
  { id: "nashwa-saqqa",     branch: "tala", ar: "نشوى السقا",      en: "Nashwa Al-Saqqa", seha: "نشوى عبد الكافي السقا",     alt: ["نشوى عبدالكافي السقا", "Nashwa Sakka", "Nachwa Sakka", "Nashwa Elsakka"] },
  { id: "ahmed-kashaf",     branch: "tala", ar: "أحمد كشاف",       en: "Ahmed Kashaf", seha: "احمد اسماعيل كشاف",        alt: ["Ahmad Kashaf", "Ahmed Kashef"] },
  { id: "walaa-mansour",    branch: "tala", ar: "ولاء منصور",      en: "Walaa Mansour", seha: "ولاء عبد الستار منصور",       alt: ["Wala Mansour", "Walaa Mansor"] },
  { id: "manal-dowidar",    branch: "tala", ar: "منال دويدار",     en: "Manal Dowidar", seha: "منال نعيم دويدار",       alt: ["Manal Dewidar", "Manal Doweidar"] },
  { id: "khaled-allam",     branch: "tala", ar: "خالد علام",       en: "Khaled Allam", seha: "خالد سعد علام",        alt: ["Khalid Allam", "Khaled Alam"] },
  { id: "rami-kilany",      branch: "tala", ar: "رامي الكيلاني",   en: "Rami El-Kilany", seha: "رامى زين العابدين الكيلانى",      alt: ["Ramy Elkilany", "Rami Al-Kilani", "Ramy Kilany"] },
  { id: "hussein-hamid",    branch: "tala", ar: "حسين عبدالحميد",  en: "Hussein Abdelhamid", seha: "حسين عبد الحميد حسن",  alt: ["حسين عبد الحميد حسن", "حسن عبدالحميد حسن", "Hussein Abdel Hamid", "Hussain Abdulhameed", "Hosein Abdelhamid"] },
  { id: "wejdan-bajubaa",   branch: "tala", ar: "وجدان باجبع",     en: "Wejdan Bajubaa", seha: "وجدان ناصر باجبع",      alt: ["Wijdan Bajabaa", "Wejdan Bajaba"] },
  { id: "karim-shedid",     branch: "tala", ar: "كريم شديد",       en: "Karim Shedid", seha: "كريم احمد شديد",      alt: ["كريم احمد شديد", "Kareem Shadid", "Karim Ahmed Shedid"] },
  { id: "mohamed-younis",   branch: "tala", ar: "محمد خالد يونس",  en: "Mohamed Khaled Younis", seha: "محمد خالد يونس", alt: ["Mohammed Khaled Younes", "Mohamed Khaled Yunis"] },
  // عيادات وطنك
  { id: "wafaa-mohamed",    branch: "watanak", ar: "وفاء محمد",    en: "Wafaa Mohamed",       alt: ["Wafa Mohammed", "Wafaa Muhammad"] },
  { id: "elham-shaheen",    branch: "watanak", ar: "إلهام شاهين",  en: "Elham Shaheen", seha: "الهام جمال الدين ابراهيم شاهين",       alt: ["Ilham Shahin", "Elham Shahin"] },
  { id: "amina-halawany",   branch: "watanak", ar: "أمينة الحلواني", en: "Amina Elhalawany", seha: "امينه صدقي الحلواني", alt: ["امينه الحلواني", "امينه صدقي الحلواني", "Amina Sedky Elhalawany", "Amina Halawani"] },
  { id: "hayam-helmy",      branch: "watanak", ar: "هيام حلمي", en: "Hayam Helmy", seha: "هيام محمد حلمي", alt: ["هيام محمد حلمي", "Hayam Mohamed Helmy", "Hayam Hilmy", "هيام محمد عبد البصير", "هيام محمد عبدالبصير", "Hayam Mohammed Abdulbasir", "Hayam Mohamed Abdelbasir", "Hayam Abdulbasir"] },   // (22/11) ختمها «عبد البصير»
  // سابا البوادي (أي طبيب غير مذكور يروح للبوادي تلقائياً — هنا بس عشان يتعرّف على الاسم العربي)
  { id: "amin-mahmoud",     branch: "bawadi", ar: "أمين محمد علي محمود", en: "Amin Mohammed Ali Mahmoud", seha: "امين محمدعلي محمود", alt: ["أمين كيماوي", "امين كيماوي", "Amin Kemawi", "Amin Kimawi", "Amin Kemawy", "Amin Mohamed Ali Mahmoud"] },
  { id: "ahmed-abulfadl",   branch: "bawadi", ar: "أحمد أبو الفضل", en: "Ahmed Abu Elfadl", seha: "عادل احمد الوداني", alt: ["أحمد إبراهيم أبو الفضل", "احمد ابو الفضل", "أحمد خالد إبراهيم", "احمد خالد ابراهيم", "Ahmed Abo Elfadl", "Ahmed Abouelfadl", "Ahmed Abo El Fadl", "Ahmed Khaled Ibrahim"] },
  { id: "ikramy-sharkawy",  branch: "bawadi", ar: "إكرامي الشرقاوي", en: "Ekramy Elsharkawy", seha: "اكرامي عبدالسلام الشرقاوي",   alt: ["اكرامي الشرقاوي", "إكرامي عبدالسلام الشرقاوي", "Ikramy Elsharkawy", "Ekramy El-Sharkawy", "Ekramy Abdelsalam Elsharkawy", "Abdelsalam Al sharqawy"] },
  { id: "hussam-hameed",    branch: "bawadi", ar: "حسام الدين محمد", en: "Hussam Alden Hameed", seha: "حسام الدين محمد محمد", alt: ["حسام الدين حميد", "حسام حميد", "Hussam Aldin Hameed", "Hussam Aldin Mohammed", "Hussam Eldin Hamid", "Hossam Eldin Hamid", "Hossam Aldin Mohamed"] },
  { id: "mohamed-wali",     branch: "bawadi", ar: "محمد والي",     en: "Mohamed Wali", seha: "محمد محمد والي",        alt: ["محمد والى", "Mohammed Wali", "Mohamed Waly", "Mohamed Wally", "Mohammad Wali"] },
  // سابا الحرمين
  { id: "alyaa-wara",       branch: "haramain", ar: "علياء الورع",    en: "Alyaa Al-Wara", seha: "عليا ابراهيم احمد الوريث",       alt: ["عليا ابراهيم احمد الوريث", "عليا الوريث", "Alia Alwaraa", "Aliaa Elwara", "علياء الوريث", "Aliya Alwareeth", "Alyaa Alwareeth"] },
  { id: "ehab-metwally",    branch: "haramain", ar: "إيهاب المتولي",  en: "Ehab El-Metwally", seha: "ايهاب محمد محمود المتولي",    alt: ["Ihab Metwally", "Ehab Elmetwaly", "Ehab Al-Mutawalli"] },
  { id: "fatma-ibrahim",    branch: "haramain", ar: "فاطمة إبراهيم",  en: "Fatma Ibrahim",       alt: ["فاطمة ابراهيم محمد ابراهيم", "فاطمة ابراهيم ابراهيم", "د.فاطمة ابراهيم", "Fatima Ebrahim Ebrahim", "Dr.Fatima Ebrahim", "فاطمه ابراهيم", "Fatima Ibrahim", "Fatma Ibrahim Mohamed", "Fatma Ebrahim", "Fatima Ibraheem"] },
  { id: "sahar-mohamed",    branch: "haramain", ar: "سحر محمد",        en: "Sahar Mohamed", seha: "سحر محمد محمود علي",       alt: ["Sahar Mohammed", "Sahar Muhammad"] },
  { id: "sara-shoreiji",     branch: "haramain", ar: "سارة الجارحي",    en: "Sara Fouad Elgarhi", seha: "ساره فؤاد الشوربجي الجارحي",  alt: ["سارة الشوربجي", "ساره الشوربجي", "سارة فؤاد الشوربجي", "ساره فؤاد الشوربجى الجارحى", "Sarah El-Shourbagy", "Sara Elshorbagy", "Sarah Elshourbagy", "Sara El Shorbagy", "Sara Fouad Elshorbagy", "سارة فؤاد الجارحي", "ساره فؤاد الجارحي", "سارة فؤاد", "Sara Elgarhi", "Sarah Elgarhi", "Sara El-Garhy", "Sara Elgarhy", "Sarah Fouad Elgarhy"] },
  // (18/11) أطباء البوادي اللي كانوا يطلعون «طبيب غير مدرج» — بدون فرع ثابت (branch فاضي):
  // يتعرّفون ويتحفظ رقمهم، والطلب يبقى في الفرع اللي جا منه (بعضهم يداوم في أكثر من فرع)
  { id: "majdi-sekla",      branch: "", ar: "مجدي نصيف",        en: "Majdi Nasif Sekla", seha: "مجدي نصيف سكلا", alt: ["مجدي نصيف سكلا", "Majdi Nasef Sekla", "Majdi Nasif", "Majdi Nasef", "Magdy Nassif", "Magdy Nasif"] },
  { id: "amgad-kamel",      branch: "", ar: "أمجد كامل",        en: "Amgad Hamed Kamel", seha: "امجد حامد محمد", alt: ["امجد حامد محمد", "أمجد حامد كامل", "Amgad Kamel", "Amjad Kamel", "Amgad Hamed"] },
  { id: "osama-rubayyi",    branch: "", ar: "أسامة يوسف",       en: "Osama Yousef Rubayyi", seha: "اسامة يوسف ربيع", alt: ["اسامة يوسف ربيع", "أسامة يوسف ربيع", "Osama Youssef", "Osama Yousef", "Osama Rubayyi", "Osama Yousef Rubayy"] },
  { id: "nermin-beshbishy", branch: "", ar: "نيرمين البشبيشي",  en: "Nermin Ibrahim Elbeshbishy", seha: "نرمين ابراهيم البشبيشي", alt: ["نرمين ابراهيم البشبيشي", "نرمين البشبيشي", "Nermeen Elbeshbishy", "Nermin Beshbishy", "Nermin Elbeshbishy"] },
  { id: "ashraf-sinjidi",   branch: "", ar: "أشرف السنجيدي",    en: "Ashraf Mohammed Alsinjidi", seha: "اشرف محمد السنجيدي", alt: ["اشرف محمد السنجيدي", "أشرف محمد السنجيدي", "Ashraf Mohamed Alsangerdi", "Ashraf Elsengedy", "Ashraf Sengedy", "Ashraf Alsinjidi"] },
  { id: "ahmed-maatouk",    branch: "", ar: "أحمد معتوق",       en: "Ahmed Abdulhamid Mattouk", seha: "احمد عبد الحميد محمد", alt: ["احمد معتوق", "احمد عبد الحميد معتوق", "Ahmed Abdulhamid Maatouk", "Ahmed Maatouk", "Ahmed Matouk", "Ahmed Mattouk"] },
  { id: "eman-mansour",     branch: "", ar: "إيمان منصور",      en: "Eman Gamal Mansour", seha: "ايمان جمال منصور", alt: ["ايمان جمال منصور", "ايمان منصور", "Eman Mansour", "Iman Mansour", "Iman Gamal Mansour"] },
  { id: "abdulhalim-qutb",  branch: "", ar: "عبدالحليم قطب",    en: "Abdulhalem Abdulhalem Qutob", seha: "عبدالحليم قطب قطب", alt: ["عبدالحليم قطب قطب", "عبد الحليم قطب", "Abdulhaleim Abdulhaleim Qutob", "Abdelhalim Kotb", "Abdulhalim Qutb"] },
  { id: "wael-hegeen",      branch: "", ar: "وائل الهجين",      en: "Wael Mohamed Elhagein", seha: "وائل محمد الهجين", alt: ["وائل محمد الهجين", "Wael Elhegeen", "Wael Elhagein", "Wael Mohammed Elhagein"] },
  { id: "rasha-fishawy",    branch: "", ar: "رشا الفيشاوي",     en: "Rasha Mahmoud Elfishawy", seha: "رشا محمود الفيشاوي", alt: ["رشا محمود الفيشاوي", "Rasha Elfishawy", "Rasha Fishawy"] },
  { id: "ashraf-amir",      branch: "", ar: "أشرف الأمير",      en: "Ashraf Abdulqayoum Amir", seha: "اشرف عبدالقيوم امير", alt: ["اشرف عبدالقيوم امير", "اشرف الامير", "Ashraf Abdulqayoum Abdulrazzaq Amir", "Ashraf Elamir", "Ashraf Amir"] },
  { id: "sherif-atreby",    branch: "", ar: "شريف الأتربي",     en: "Sherif Elatreby", seha: "شريف فتحي الأتربي", alt: ["شريف فتحي الأتربي", "شريف الاتربي", "Sherif Fathy Elatreby", "Sherif Atreby"] },
  { id: "raed-shaaban",     branch: "", ar: "رائد شعبان",       en: "Raed Shaaban", seha: "رائد شعبان على", alt: ["رائد شعبان على", "رائد شعبان علي", "Raed Shaban", "Raed Shaaban Ali"] },
  { id: "majd-adwani",      branch: "", ar: "مجد العدواني",     en: "Majd Aladwani", seha: "مجد معيوف العدواني", alt: ["مجد معيوف العدواني", "Majd Maayouf Aladwani", "Majd Adwani"] },
  { id: "abdelsamad-ashiry", branch: "", ar: "عبدالصمد العشيري", en: "Abdelsamad Elashiry", seha: "عبدالصمد انور العشيري", alt: ["عبدالصمد انور العشيري", "Abdelsamad Anwar Elashiry", "Abdulsamad Alashiry"] },
  { id: "amr-abolkheir",    branch: "", ar: "عمرو أبو الخير",   en: "Amr Abolkheir", seha: "عمرو عبدالله ابوالخير", alt: ["عمرو عبدالله ابوالخير", "عمرو ابو الخير", "Amr Abu Elkheir", "Amr Abdullah Abolkheir"] },
  { id: "heba-bakhuraiba",  branch: "", ar: "هبة باخريبة",      en: "Heba Bakhuraiba", seha: "هبه عادل باخريبه", alt: ["هبه عادل باخريبه", "هبة باخريبه", "Heba Adel Bakhuraiba"] },
];
export const doctorById = id => DOCTORS.find(d => d.id === id);

/* ---------- طلبات التعديل ---------- */
// الخانات اللي يقدر الموظف يطلب من المريض يعدّلها
export const FIX_FIELDS = [
  { k: "patientName", ar: "الاسم" },
  { k: "idNumber", ar: "رقم الهوية/الإقامة" },
  { k: "dob", ar: "تاريخ الميلاد" },
  { k: "phone", ar: "رقم الجوال" },
  // تواريخ الإجازة ما يعدّلها المريض أبداً — الموظف يتأكد منها من صورة التقرير
  { k: "companionName", ar: "اسم المرافق", types: ["companion"] },
  { k: "companionId", ar: "هوية المرافق", types: ["companion"] },
  { k: "companionDob", ar: "تاريخ ميلاد المرافق", types: ["companion"] },
  { k: "relationship", ar: "صلة القرابة", types: ["companion"] },
  { k: "photo", ar: "صورة التقرير" },
];
export const fixFieldsFor = type => FIX_FIELDS.filter(f => !f.types || f.types.includes(type));
/** لما الموظف يغيّر نوع الطلب (مثلاً مرضية ← مرافق): الخانات اللي لازم المريض يكمّلها للنوع الجديد */
export function typeSwitchFields(from, to) {
  if (!to || to === from) return [];
  if (to === "companion") return ["companionName", "companionId", "companionDob", "relationship"];
  return [];                                     // التواريخ ينقلها الموظف من التقرير، مو المريض
}
const DATE_LABELS = { leaveStart: "تاريخ بداية الإجازة", leaveEnd: "تاريخ نهاية الإجازة", visitDate: "تاريخ الحضور" };
export const fixLabel = k => (FIX_FIELDS.find(f => f.k === k) || {}).ar || DATE_LABELS[k] || k;
export const fixLink = id => new URL(`./?fix=${id}`, location.href).href;
export function fixMessage({ name, ref, type, newType, fields, note, link }) {
  const TN = { sick: "إجازة مرضية", companion: "إجازة مرافق", attendance: "مشهد حضور" };
  const t = TN[type] || "الإجازة", changed = newType && newType !== type;
  // (26/12) الرابط فوق ومكتوب عليه «رابط التعديل»، وسطر صريح «لا تكتبها هنا» — أغلب المراجعين كانوا يكتبون البيانات في المحادثة بدل ما يضغطون الرابط
  const what = (fields || []).map(fixLabel).join("، ");
  return [
    `السلام عليكم${name ? " " + name.split(" ")[0] : ""} 🌷`,
    `طلبك${ref ? " رقم " + ref : ""} يحتاج تعديل.`,
    "",
    "👇 *رابط التعديل — اضغط عليه:*",
    link,
    "",
    changed ? `طلبك لازم يكون «${TN[newType]}» بدل «${t}».` : null,
    what ? `${changed ? "كمّل" : "عدّل"} منه: ${what}` : null,
    note ? `ملاحظة: ${note}` : null,
    "*لا تكتبها هنا في المحادثة.*",
  ].filter(l => l !== null).join("\n");
}

/* ---------- تطبيع الأسماء + مطابقة الطبيب ---------- */
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩", FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function latinDigits(s = "") {
  return String(s).replace(/[٠-٩]/g, c => AR_DIGITS.indexOf(c)).replace(/[۰-۹]/g, c => FA_DIGITS.indexOf(c));
}
export function normName(s = "") {
  return latinDigits(s).toLowerCase()
    .replace(/[ً-ْـ]/g, "")            // تشكيل وتطويل
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/\b(dr|doctor|prof|consultant|specialist)\b\.?/g, " ")
    .replace(/(^|\s)(د|دكتور|دكتوره|الدكتور|الدكتوره|استشاري|استشاريه|اخصائي|اخصائيه)(\.|\s|$)/g, " ")
    .replace(/[^a-zء-ي\s-]/g, " ")
    .replace(/(^|\s)(al|el)[- ]/g, " ")
    .replace(/(^|\s)ال/g, " ")
    .replace(/-/g, " ").replace(/\s+/g, " ").trim();
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    m[i][j] = Math.min(m[i-1][j] + 1, m[i][j-1] + 1, m[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return m[a.length][b.length];
}
// (9/11) الإنجليزي يتكتب بأكثر من طريقة: Alwazeery = Al-Waziri = Elwaziry → نقارن «هيكل» الحروف الساكنة (بدون al/el وحروف العلة)
const SK_SKIP = new Set(["mohamed", "mohammed", "muhammad", "mohammad", "mahmoud", "mahmood", "ahmed", "ahmad", "ali", "aly", "abdullah", "abdallah", "hassan", "hussein", "hosein", "ibrahim", "khaled", "khalid", "omar", "amr", "mostafa", "mustafa", "saleh", "said", "sayed", "elsayed"]);   // أسماء شائعة: ما نطابقها بالهيكل (mahmoud ≠ mohammed)
const latSk = t => /^[a-z]+$/.test(t) && !SK_SKIP.has(t) ? (t.length >= 6 ? t.replace(/^(al|el)/, "") : t).replace(/[aeiouyw]/g, "").replace(/(.)\1+/g, "$1") : "";
const tokEq = (x, y) => x === y || (x.length > 3 && y.length > 3 && lev(x, y) <= 1) || (x.length > 5 && y.length > 5 && lev(x, y) <= 2)
  || (() => { const a = latSk(x), b = latSk(y); return a.length >= 2 && a === b && x.replace(/^(al|el)(?=.{4})/, "")[0] === y.replace(/^(al|el)(?=.{4})/, "")[0]; })();

/** يرجّع { doctor, branch } — الطبيب null إذا ما انعرف (الفرع = البوادي) */
export function matchDoctor(input) {
  const toks = normName(input).split(" ").filter(Boolean);
  if (!toks.length) return { doctor: null, branch: DEFAULT_BRANCH };
  let best = null, bestScore = 0;
  for (const d of DOCTORS) {
    for (const v of [d.ar, d.en, ...(d.alt || [])].filter(Boolean)) {
      const dt = normName(v).split(" ").filter(Boolean); if (!dt.length) continue;
      const eq = (t, x) => GENERIC.has(t) || GENERIC.has(x) ? t === x : tokEq(t, x);   // (22/11) محمد ≠ أحمد (الأسماء العامة لازم تتطابق بالضبط)
      const first = toks.some(t => eq(t, dt[0]));
      const rest = dt.slice(1).filter(x => toks.some(t => eq(t, x))).length;
      let score = (first ? 2 : 0) + rest * 1.5;
      if (first && rest) score += 2;
      if (score > bestScore) { bestScore = score; best = d; }
    }
  }
  if (best && bestScore >= 4) return { doctor: best, branch: best.branch };
  // اسم أول فقط: يُقبل إذا كان فريد بين الأطباء
  if (best && bestScore >= 2 && toks.length === 1) {
    const sameFirst = DOCTORS.filter(d => [d.ar, d.en].filter(Boolean).some(v => tokEq(normName(v).split(" ")[0] || "", toks[0])));
    if (sameFirst.length === 1) return { doctor: best, branch: best.branch };
  }
  return { doctor: null, branch: DEFAULT_BRANCH };
}

/** هل الطبيب (من رقم تعرّف الذكاء أو المحفوظ) يتوافق مع الأسماء المكتوبة فعلاً؟ يمنع «حسام» يصير «حسين» */
export function doctorFits(doc, ...names) {
  const ns = names.map(n => String(n || "")).filter(n => normName(n));
  if (!doc || !ns.length) return true;                       // ما فيه اسم مكتوب نقارن فيه
  if (ns.some(n => matchDoctor(n).doctor?.id === doc.id)) return true;
  // (22/11) الأسماء العامة (محمد/أحمد/عبد…) ما تنحسب — «محمد» كانت تطابق «أحمد» (فرق حرف) فختم هيام راح لأحمد معتوق
  const toks = ns.flatMap(n => normName(n).split(" ")).filter(t => t.length > 1 && !GENERIC.has(t));
  return [doc.ar, doc.en, ...(doc.alt || [])].some(v => {
    const f = normName(v).split(" ")[0]; if (!f || GENERIC.has(f)) return false;
    return toks.some(t => t === f || (t.length > 3 && f.length > 3 && lev(t, f) <= 1));
  });
}

/** طبيب الطلب: الختم له الأولوية. ختم مختلف عن المكتوب = طبيب الختم (حتى لو مو في القائمة → البوادي).
 *  ما فيه ختم (أو ما انقرأ) = المكتوب. يرجّع { doc, byStamp } */
const GENERIC = new Set(["dr", "doctor", "د", "دكتور", "دكتوره", "محمد", "mohammed", "mohamed", "mohammad", "muhammad", "احمد", "ahmed", "ahmad", "علي", "ali", "عبد", "abdel", "abdul",
  "general", "practitioner", "specialist", "consultant", "اخصائي", "اخصائيه", "استشاري", "استشاريه", "الطبيب", "العام", "طبيب", "عام"]);
const docToks = s => normName(s).split(" ").map(t => t.replace(/^(ال|al|el)(?=..)/, "")).filter(t => t.length > 1 && !["dr", "د", "doctor", "دكتور", "دكتوره"].includes(t));
export function sameDoctorName(a, b) {
  const x = docToks(a), y = [...new Set(docToks(b))]; if (!x.length || !y.length) return false;
  const hit = y.filter(t => x.some(u => tokEq(t, u)));                          // كلمات مختلفة من الاسم الثاني لقيناها في الأول
  return hit.some(t => !GENERIC.has(t)) || hit.length >= 2;
}
const allNames = d => [d.ar, d.en, ...(d.alt || [])].join(" ");
export function chooseDoctor(printed, stamp, ids = {}) {
  const fit = (d, n) => d && doctorFits(d, n) ? d : null;
  const pDoc = matchDoctor(printed).doctor || fit(doctorById(ids.printed), printed);
  if (!docToks(stamp).length) return { doc: pDoc, byStamp: false };              // ما فيه ختم → المكتوب
  const sDoc = matchDoctor(stamp).doctor || fit(doctorById(ids.stamp), stamp);
  // (22/11) الختم فيه الاسم الأول للطبيب المطبوع (هيام، إيهاب…) = نفس الطبيب، حتى لو اسم العائلة في الختم غير (هيام محمد عبد البصير = هيام حلمي)
  if (pDoc && (!sDoc || sDoc.id !== pDoc.id)) {
    const firsts = [pDoc.ar, pDoc.en, ...(pDoc.alt || [])].map(v => docToks(v)[0]).filter(f => f && !GENERIC.has(f));
    if (docToks(stamp).some(t => !GENERIC.has(t) && firsts.some(f => tokEq(t, f)))) return { doc: pDoc, byStamp: false };
  }
  const same = sDoc && pDoc ? sDoc.id === pDoc.id : sameDoctorName(printed, stamp) || (!!sDoc && sameDoctorName(allNames(sDoc), printed)) || (!!pDoc && sameDoctorName(allNames(pDoc), stamp));
  if (same || !normName(printed)) return { doc: sDoc || pDoc, byStamp: false };
  return { doc: sDoc, byStamp: true };                                           // الختم يختلف → طبيب الختم
}

/* ---------- أدوات عامة ---------- */
export function fmtDateInput(v) {             // يحوّل أي إدخال إلى dd/mm/yyyy أثناء الكتابة
  const d = latinDigits(v).replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return d.slice(0, 2) + "/" + d.slice(2);
  return d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4);
}
export function isoToDmy(iso = "") {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(latinDigits(iso));
  return m ? `${m[3].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[1]}` : (iso || "");
}
export function addDaysDmy(dmy, n) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || ""); if (!m || !(n > 0)) return "";
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1] + n - 1));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}
/** كتابة يدوية + اختيار من التقويم لنفس الخانة (dd/mm/yyyy) */
const CAL_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2"/></svg>';
export function attachDatePicker(inp) {
  if (!inp || inp.dataset.dp) return; inp.dataset.dp = "1";
  const doc = inp.ownerDocument, W = doc.defaultView;
  const wrap = doc.createElement("span"); wrap.className = "dp"; wrap.innerHTML = CAL_SVG;
  const nat = doc.createElement("input"); nat.type = "date"; nat.className = "dp-native"; nat.tabIndex = -1;
  nat.setAttribute("aria-label", "اختر من التقويم"); nat.min = "1900-01-01"; nat.max = "2100-12-31";
  wrap.append(nat);
  const sync = () => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(inp.value || ""); nat.value = m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
  nat.addEventListener("click", () => { try { nat.showPicker?.(); } catch {} });
  nat.addEventListener("change", () => {
    if (!nat.value) return;
    inp.value = isoToDmy(nat.value);
    inp.dispatchEvent(new W.Event("input", { bubbles: true }));
    inp.dispatchEvent(new W.Event("change", { bubbles: true }));
  });
  inp.addEventListener("input", sync); inp.addEventListener("focus", sync); sync();
  inp.insertAdjacentElement("afterend", wrap);
}
export function validDmy(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || "");
  if (!m) return false;
  const [d, mo, y] = [+m[1], +m[2], +m[3]];
  return d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 1300 && y <= 2100;
}
/* (16/12) هجري (أم القرى) ⇄ ميلادي — للتاريخ الميلاد في رابط التعديل. الصيغة dd/mm/yyyy في الجهتين */
const HIJ_FMT = (() => { try { return new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" }); } catch { return null; } })();
const hijParts = t => { const p = HIJ_FMT.formatToParts(new Date(t)), g = k => +(p.find(x => x.type === k)?.value || 0); return [g("day"), g("month"), g("year")]; };
const p2 = n => String(n).padStart(2, "0");
export function gregToHijri(dmy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || ""); if (!m || !HIJ_FMT || +m[3] < 1900) return "";
  const t = Date.UTC(+m[3], +m[2] - 1, +m[1], 12); const d = new Date(t);
  if (d.getUTCDate() !== +m[1] || d.getUTCMonth() !== +m[2] - 1) return "";
  const [hd, hm, hy] = hijParts(t); return hd ? `${p2(hd)}/${p2(hm)}/${hy}` : "";
}
export function hijriToGreg(dmy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || ""); if (!m || !HIJ_FMT) return "";
  const [d, mo, y] = [+m[1], +m[2], +m[3]];
  if (y < 1300 || y > 1500 || mo < 1 || mo > 12 || d < 1 || d > 30) return "";
  const guess = Date.UTC(622, 6, 16, 12) + ((y - 1) * 354.36707 + (mo - 1) * 29.530588 + (d - 1)) * 864e5;
  for (let k = 0; k <= 45; k++) for (const s of k ? [k, -k] : [0]) {
    const t = guess + s * 864e5, [hd, hm, hy] = hijParts(t);
    if (hd === d && hm === mo && hy === y) { const g = new Date(t); return `${p2(g.getUTCDate())}/${p2(g.getUTCMonth() + 1)}/${g.getUTCFullYear()}`; }
  }
  return "";                                                        // يوم ما يوجد (مثلاً 30 في شهر 29)
}
export const dmyKey = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || ""); return m ? +(m[3] + m[2] + m[1]) : 0; };
export function normPhone(s = "") {
  let p = latinDigits(s).replace(/\D/g, "");
  if (p.startsWith("00966")) p = p.slice(5);
  if (p.startsWith("966")) p = p.slice(3);
  if (p.length === 9 && p.startsWith("5")) p = "0" + p;
  return p;
}
export const validPhone = p => /^05\d{8}$/.test(normPhone(p));
export const validId = s => /^[12]\d{9}$/.test(latinDigits(s).replace(/\D/g, ""));
// (3.5.0) خانة التحقق في رقم الهوية/الإقامة (Luhn): رقم مكتوب غلط ينكشف ٩ مرات من ١٠. تنبيه للمريض بس — ما نمنع الإرسال (٩٧٪ من أرقامنا الحقيقية تطابق)
export const idChecksum = s => { const d = latinDigits(s).replace(/\D/g, ""); if (!/^[12]\d{9}$/.test(d)) return false; let t = 0; for (let i = 0; i < 10; i++) { let x = +d[i]; if (i % 2 === 0) { x *= 2; if (x > 9) x -= 9; } t += x; } return t % 10 === 0; };
/* ---------- كشف الطلب المكرر تماماً (نفس النوع والهوية والميلاد وتواريخ الإجازة) ---------- */
export const dupFields = r => [r.type, latinDigits(r.idNumber || ""), r.dob || "", r.leaveStart || "", r.leaveEnd || "", r.visitDate || "", latinDigits(r.companionId || "")].join("|");
export async function dupKey(r) {
  try {
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("saba-dup|" + dupFields(r)));
    return [...new Uint8Array(h)].slice(0, 10).map(b => b.toString(16).padStart(2, "0")).join("");
  } catch { return ""; }
}
/* ---------- «تابع طلبك»: بصمة (الهوية + الجوال) — نفس اللي يحسبها البوت ---------- */
export async function trackKey(id, phone) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`saba-track|${latinDigits(id || "").replace(/\D/g, "")}|${normPhone(phone || "")}`));
  return [...new Uint8Array(h)].slice(0, 10).map(b => b.toString(16).padStart(2, "0")).join("");
}
/* ---------- رقم الجهاز (الموظفين يدخلون بنفس الحساب: أنس ١، أنس ٢…) ---------- */
export async function devKey(n) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("saba-dev|" + n));
  return [...new Uint8Array(h)].slice(0, 10).map(b => b.toString(16).padStart(2, "0")).join("");
}
export const arNum = n => String(n).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);
/* ---------- تنبيهات الأطباء (من قروب الاستقبال) → إضافة كروم تعرضها فوق أي صفحة ---------- */
// تحديث تلقائي للصفحة لما ننزّل نسخة جديدة (بدل F5 على كل جهاز): كل 5 دقايق نسأل GitHub عن الصفحة (ما ياخذ من قراءات Firebase)،
// ولو تغيّرت نحدّثها — بس لما الموظف مو في نص شغل (isBusy)، وإلا نطلع شريط ونحدّث أول ما يفضى
export function autoUpdate(isBusy = () => false) {
  if (!/^https:/.test(location.protocol)) return;
  let base = "", pend = false, bar = null;
  const sig = async () => { const r = await fetch(location.pathname + "?_=" + Date.now(), { method: "HEAD", cache: "no-store" }); return r.ok ? (r.headers.get("etag") || r.headers.get("last-modified") || "") : ""; };
  sig().then(x => { base = x; }).catch(() => {});
  const busy = () => { try { const a = document.activeElement; return !!isBusy() || (!!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !!a.value); } catch { return true; } };
  const tryReload = () => {
    if (!pend) return;
    if (!busy()) { location.reload(); return; }
    if (!bar) { bar = document.createElement("div"); bar.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:10000;background:#EAF6FC;color:#0B4A87;border:1px solid #B9DDF2;border-top:0;border-radius:0 0 10px 10px;padding:6px 14px;font:600 13px 'IBM Plex Sans Arabic',system-ui,sans-serif;direction:rtl"; bar.textContent = "⟳ فيه تحديث للصفحة — بتتحدث لحالها أول ما تخلص"; document.body.append(bar); }
  };
  setInterval(async () => {
    if (!pend) { try { const x = await sig(); if (x && base && x !== base) pend = true; else if (x && !base) base = x; } catch {} }
    tryReload();
  }, 5 * 60000);
  setInterval(tryReload, 15000);                                                   // لو فيه تحديث معلّق: نشيك كل 15 ثانية هل فضي
}
export function relayDoctorAlerts(api, onLocal) {
  const seen = new Set(); let first = true;
  return api.watchToday?.(t => {
    for (const ev of t?.events || []) {
      if (seen.has(ev.id)) continue; seen.add(ev.id);
      if (first && Date.now() - ev.at > 120000) continue;          // القديمة وقت فتح الصفحة ما نعيدها
      if (Date.now() - ev.at > 10 * 60000) continue;
      window.postMessage({ type: "SABA_DOC_ALERT", ev }, location.origin);
      onLocal?.(ev);
    }
    first = false;
  });
}
/** عنوان الورقة فوق لازم يكون إجازة مرضية (أو مشهد) — غير كذا (وصفة، تحليل…) ما ينقبل */
export const leaveTitleOk = t => !String(t || "").trim() || /sick\s*leave|leave\s*report|medical\s*leave|attendance|visit|حضور|إجاز[ةه]\s*مرضي|اجاز[ةه]\s*مرضي|بإجاز[ةه]|باجاز[ةه]|مشهد|مرافق|companion/i.test(String(t));
export const makeRef = () => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "SB-" + Array.from(crypto.getRandomValues(new Uint8Array(5)), x => a[x % a.length]).join("");
};
export function timeAgo(ms) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "الآن";
  const m = Math.round(s / 60); if (m < 60) return `قبل ${m} د`;
  const h = Math.round(m / 60); if (h < 24) return `قبل ${h} س`;
  return `قبل ${Math.round(h / 24)} يوم`;
}

/** ضغط الصورة قبل الرفع (أسرع رفع + أسرع قراءة) */
export async function compressImage(file, maxSide = 1800, quality = 0.85) {
  // (14/12) آيفون: createImageBitmap أحياناً يفشل مع صور الكاميرا الكبيرة (ذاكرة سفاري) → «ما قدرنا نفتح هالصورة» مع إنها صورة كاميرا عادية.
  // الحين نجرب 3 طرق بالترتيب، وآخرها <img> (سفاري يفتحها دايماً ويعدّل اتجاه الصورة بنفسه)
  const draw = async (src, w, h) => {
    if (!w || !h) return null;
    const k = Math.min(1, maxSide / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", quality));
    c.width = c.height = 0;                                       // نفك ذاكرة اللوحة على طول (آيفون)
    return blob && blob.size > 1000 ? blob : null;
  };
  const viaBitmap = async opts => { const bmp = await createImageBitmap(file, opts); try { return await draw(bmp, bmp.width, bmp.height); } finally { bmp.close?.(); } };
  const viaImg = async () => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.decoding = "async";
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      return await draw(img, img.naturalWidth, img.naturalHeight);
    } finally { URL.revokeObjectURL(url); }
  };
  for (const tryIt of [() => viaBitmap({ imageOrientation: "from-image" }), viaImg, () => viaBitmap()]) {
    try { const b = await tryIt(); if (b) return b; } catch { /* الطريقة اللي بعدها */ }
  }
  return file;
}
export const TEAM_PART = 900000;                                   // حرف base64 في كل جزء (أقل من حد المستند 1 ميجا)
export const TEAM_MAX = 25 * 1024 * 1024;                          // أكبر ملف 25 ميجا
const splitB64 = b64 => { const o = []; for (let i = 0; i < b64.length; i += TEAM_PART) o.push(b64.slice(i, i + TEAM_PART)); return o; };
export const b64ToBlob = (b64, mime) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime || "application/octet-stream" }); };
export const blobToBase64 = b => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(b);
});
const blobToDataURL = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

/* ==========================================================================
   تعليمات القراءة الذكية
   ========================================================================== */
/* ---------- تاريخ الإجازة: الكود يقرر، مو الذكاء ----------
   الذكاء أحياناً يقلب 03-11 إلى 11 مارس. التقرير فيه التاريخ مرتين (جنب الإنجليزي وجنب العربي) + العمر (يطلع منه يوم الكشف).
   نقارن الثلاثة، ونختار الأقرب ليوم الرفع، وأي شك = تنبيه للموظف. */
const DAY = 864e5;
const utc = (y, m, d) => { const t = Date.UTC(y, m - 1, d), x = new Date(t); return y > 1900 && m >= 1 && m <= 12 && x.getUTCDate() === d && x.getUTCMonth() === m - 1 ? t : null; };
const isoOf = t => new Date(t).toISOString().slice(0, 10);
function printedCands(s) {                                  // المطبوع في سابا: يوم-شهر-سنة. (1/12) لو اليوم ≤ 12 أو جا بصيغة سنة-شهر-يوم (الذكاء يحوّله ويقلبه) = الترتيبين محتملين
  const n = latinDigits(String(s || "")).match(/\d+/g); if (!n || n.length < 3) return [];
  const [y, a, b] = n[0].length === 4 ? [+n[0], +n[1], +n[2]] : n[2].length === 4 ? [+n[2], +n[1], +n[0]] : [0, 0, 0];   // a = الشهر حسب الترتيب المطبوع
  if (!y) return [];
  const main = utc(y, a, b), alt = a !== b ? utc(y, b, a) : null;
  return [main, alt].filter(t => t != null);
}
function printedDate(s) { return printedCands(s)[0] ?? null; }
function visitFromAge(dob, age) {                           // الميلاد + «30 Y - 4 M - 23 D» = يوم طباعة التقرير (يوم الكشف)
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || "")), a = latinDigits(String(age || "")).match(/(\d+)\s*Y\D*(\d+)\s*M\D*(\d+)\s*D/i);
  if (!b || !a) return null;
  const t = Date.UTC(+b[1] + +a[1], +b[2] - 1 + +a[2], +b[3]) + +a[3] * DAY;
  return isNaN(t) ? null : t;
}
export function resolveAiDates(ai, type, now = Date.now()) {
  if (!ai || typeof ai !== "object") return ai;
  const att = type === "attendance", key = att ? "visit_date" : "leave_start";
  const today = utc(...new Date(now + 3 * 3600e3).toISOString().slice(0, 10).split("-").map(Number));   // يوم الرفع بتوقيت الرياض
  const near = t => t != null && today - t >= -DAY && today - t <= 45 * DAY;
  // (17/12) قانون صحة: الإجازة تبدأ يوم الكشف أو اللي بعده — والكشف صار يوم الرفع أو قبله → البداية مستحيل بعد «بكرة من يوم الرفع»
  const possible = t => t != null && t <= today + DAY;
  // العمر المطبوع (سنة/شهر/يوم) ينقرا غلط كثير (كيان: 17D بدل 15D → سحب التاريخ لـ18) — نستخدمه بس لو يطابق نسخة من التاريخ بالضبط
  const visit0 = visitFromAge(ai.dob, ai.age_printed);
  const visit = visit0 != null && [printedDate(ai.start_printed_en), printedDate(ai.start_printed_ar)].some(t => t != null && (t === visit0 || t - visit0 === DAY)) && possible(visit0) ? visit0 : null;
  const fitsVisit = t => visit == null || (t - visit >= -DAY && t - visit <= (att ? DAY : 2 * DAY));   // الإجازة تبدأ يوم الكشف أو اللي بعده
  // (1/12) أول الشهر «01-12» كان ينقلب «12 يناير»: كل نسخة نجرب لها الترتيبين ونختار اللي يطابق يوم الكشف/قريب من يوم الرفع — والترتيب المطبوع أولى لو الاثنين يصلحون
  let flipped = false;
  const best = raw => { const c = printedCands(raw); if (c.length < 2) return c[0] ?? null; const ok = c.filter(t => near(t) && possible(t) && fitsVisit(t)); const p = ok.length ? ok[0] : (c.filter(near)[0] ?? c[0]); if (p !== c[0] && !/^\s*\d{4}/.test(latinDigits(String(raw)))) flipped = true; return p; };
  const en = best(ai.start_printed_en), ar = best(ai.start_printed_ar), orig = ai[key] || ai.leave_start || "";
  let pick = null; const warn = [];
  const badCopy = [[ai.start_printed_en, en], [ai.start_printed_ar, ar]].some(([raw, t]) => String(raw || "").trim() && t == null);   // نسخة انقرت بس مو تاريخ صحيح (31-04 / 00-01)
  if (badCopy) warn.push("نسخة من التاريخ ما انقرت زين");
  if (flipped) warn.push("اليوم والشهر مقلوبين في القراءة — تأكد من التاريخ");
  delete ai._dateConflict; delete ai._dateImpossible;
  if (en != null && ar != null && en !== ar) {
    // (17/12) التاريخ مطبوع يمين ويسار ولازم يتطابقون — اختلفوا = وحدة منهم انقرت غلط (6↔8، 3↔8…)
    const ok = [en, ar].filter(possible);
    if (ok.length === 1) { pick = ok[0]; warn.push(`نسخة من التاريخ انقرت ${isoOf(ok[0] === en ? ar : en).split("-").reverse().join("/")} (مستحيل — بعد يوم الرفع بأكثر من يوم) وأخذنا الثانية`); }
    else {
      ai._dateConflict = true;                                    // الصفحة تعيد قراءة التاريخ بموديل أقوى
      warn.push(`التاريخ مكتوب مرتين ومختلف (${isoOf(en).split("-").reverse().join("/")} و ${isoOf(ar).split("-").reverse().join("/")})`);
      const c = ok.length ? ok : [en, ar];
      pick = visit != null && c.some(fitsVisit) ? c.filter(fitsVisit).sort((p, q) => Math.abs(p - visit) - Math.abs(q - visit))[0] : c.sort((p, q) => Math.abs(today - p) - Math.abs(today - q))[0];
    }
  } else if (en != null || ar != null) {
    pick = en ?? ar;
    if ((en == null || ar == null) && !badCopy && (visit == null || pick !== visit)) warn.push("التاريخ انقرأ من نسخة وحدة بس");
  } else {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(orig));     // ما قرا النص: نجرب الترتيبين ونختار الأقرب ليوم الرفع
    if (m) {
      const c = [...new Set([utc(+m[1], +m[2], +m[3]), utc(+m[1], +m[3], +m[2])].filter(t => t != null))];
      const good = c.filter(t => near(t) && fitsVisit(t)).sort((p, q) => (today - p) - (today - q));
      pick = good[0] ?? c.filter(near).sort((p, q) => (today - p) - (today - q))[0] ?? c[0] ?? null;
      if (c.length > 1 && c.filter(t => near(t) && fitsVisit(t)).length > 1) warn.push("اليوم والشهر ممكن ينقلبون");
    }
  }
  if (pick == null) return ai;
  if (!possible(pick)) { ai._dateImpossible = true; ai._dateConflict = true; }   // (17/12) بعد بكرة من يوم الرفع = انقرا غلط أكيد
  if (!near(pick)) warn.push(today - pick > 0 ? `التاريخ قبل يوم الرفع بـ ${Math.round((today - pick) / DAY)} يوم` : `التاريخ ${isoOf(pick).split("-").reverse().join("/")} بعد يوم الرفع — مستحيل (الإجازة تبدأ يوم الكشف أو اللي بعده)`);
  if (visit != null && !fitsVisit(pick)) warn.push(`ما يطابق يوم الكشف من العمر (${isoOf(visit).split("-").reverse().join("/")})`);
  const iso = isoOf(pick);
  if (iso !== orig) {                                        // تغيّر عن قراءة الذكاء: نعدّل النهاية بنفس الطريقة
    const days = parseInt(latinDigits(ai.leave_days || "").replace(/\D/g, "")) || 0;
    if (!att) ai.leave_end = days ? isoOf(pick + (days - 1) * DAY) : "";
    ai.date_fixed = orig ? `${orig} ← ${iso}` : iso;
  }
  ai[key] = iso; if (!att && !ai.visit_date) ai.visit_date = "";
  ai.date_check = warn.length ? "⚠ " + warn.join(" · ") : "";
  return ai;
}

function aiPrompt(type, lean = false) {
  const list = DOCTORS.map(d => `- id="${d.id}" | ${d.ar} | ${d.en}${d.alt?.length ? " | " + d.alt.join(" / ") : ""}`).join("\n");
  return `You read phone photos of Saba Clinics (سابا) printed reports. Photos may be tilted, curled, folded, shadowed, partly cropped, or upside down.
The patient chose request type: ${type} (${typeName(type)}).

THE USUAL TEMPLATE ("Sick Leave Report / تقرير بإجازة مرضية", printed by Athir HIS):
Top-right block, English label on the left, value in the middle, Arabic label on the right:
  Patient ID / رقم الملف الطبي  → a 7-digit clinic FILE number. This is NOT the national ID. Put it ONLY in patient_file_no.
  National ID / رقم الهوية الوطنية → 10 digits starting with 1 (Saudi) or 2 (Iqama). Put it in id_number.
  Name / الاسم → English name in CAPITALS, with the Arabic name printed in small text right under it.
  Nationality, Age ("33 Y - 6 M - 28 D" → copy exactly into age_printed), Date of Birth (YYYY-MM-DD), Gender.
Middle block:
  "Sick Leave for ( N ) one day / منحه إجازة مرضية لمدة ( N ) يوم" → leave_days = N
  "Starting from DD-MM-YYYY / اعتباراً من" → leave_start (note: DAY-MONTH-YEAR here, unlike Date of Birth).
    This date is printed TWICE: once after "Starting from" (English side) and once before "اعتباراً من" (Arabic side). Copy each one EXACTLY as printed, character by character, into start_printed_en and start_printed_ar (e.g. "03-11-2026") — do not reorder or convert them; read each copy on its own, even if they differ (a pen may have changed one).
  "Mobile number / رقم الجوال" → 12 digits like 9665XXXXXXXX
  "Accompanied By / برفقة" → usually empty; if filled it is the companion's name.
  "reason / السبب" → diagnosis text (English or Arabic).
Bottom: "Physician Name / اسم الطبيب" printed in English (left) and Arabic (right).
A blue/purple rubber STAMP (ختم) usually sits below it with the signing doctor's name, e.g. "Dr. Sarah El-Shourbagy / د. سارة الشوربجي".
The stamped doctor CAN DIFFER from the printed Physician Name — read both separately.
Ignore: Tax Number (300105513910003), branch address footer, clinic name "SABA CLINICS AL BAWADI".

OUTPUT RULES:
- "" for anything not clearly readable. Never invent or guess digits. Convert Arabic-Indic digits to 0-9.
- All dates as Gregorian YYYY-MM-DD. If only Hijri is shown, convert and put the original in *_raw.
- leave_end = leave_start + leave_days − 1 (if a separate end date is printed, use it).
- patient_name_en: the English (capitals) name. patient_name_ar: the Arabic name. patient_name: Arabic if present, else English.
- mobile: digits only as printed.
- doctor_name: printed Physician Name (English as printed; include the Arabic too, e.g. "Sara Fouad Elgarhi / ساره فؤاد الجارحي").
- stamp_doctor_name: the name on the stamp, or "" if no stamp/unreadable.
${lean ? "" : `- doctor_id: match the printed physician to the list below (any spelling, ignore titles like Dr./د./استشاري). stamp_doctor_id: same for the stamp. Use "" when no clear match — a shared first name alone is NOT a match.
${list}`}
- doc_title: the main title printed at the top of the document, exactly as written (Arabic and/or English), e.g. "Sick Leave Report / تقرير بإجازة مرضية" or "Drug Prescription / وصفة طبية".
- document_kind: "sick_leave" for a sick leave report with "Accompanied By" empty, "companion_leave" if it is a companion leave or "Accompanied By" is filled, "attendance" for an attendance/visit certificate (مشهد حضور/مراجعة), "other" otherwise — IMPORTANT: a drug prescription (Drug Prescription / وصفة طبية / وصفة علاجية, a list of medicines with dosage), lab or radiology results, an invoice/receipt, an appointment card, a referral, or any medical report that does NOT grant leave days is "other", even if it shows the patient and doctor details.
- For companion leave: companion_name / companion_id / companion_dob belong to the companion; patient_* to the sick patient.
- For attendance: visit_date = the visit date; copy the printed visit date exactly into start_printed_en / start_printed_ar too (each printed copy separately).
- Attendance template ("Visit Notice / مشهد مراجعة"): a table العيادة | الطبيب/ة | تاريخ الزيارة, e.g. "2026-11-12 17:11:45". visit_time = the TIME printed with the visit date, as 24-hour "HH:MM" exactly as printed (e.g. "17:11"); "" if no time is printed. The doctor is the name under الطبيب/ة.
- quality: "good", "blurry" (text hard to read), "cropped" (key fields cut off), or "not_document".
- date_altered: "yes" if the leave dates or days (Starting from / leave days / end date / visit date) look handwritten, written or corrected with a pen, crossed out, overwritten, scratched, covered with correction fluid, or otherwise manually changed on top of the printed text; "no" if they are cleanly printed.
- date_alter_note: when date_altered is "yes", a short Arabic note of what you saw (e.g. "تاريخ البداية مكتوب بالقلم فوق المطبوع")، else "".
- When a date is altered, still read the PRINTED value if visible; if only the handwritten value is readable, use it.`;
}

/* ==========================================================================
   الواجهة الخلفية (Firebase حقيقي أو وضع تجريبي)
   ========================================================================== */
let _api;
export function backend(role /* 'patient' | 'staff' */) {
  return _api ||= (async () => {
    if (!DEMO) return liveBackend(role);
    if (!LOCAL_HOST && !window.claude?.use) { blockPage(); return new Promise(() => {}); }
    if (window.claude?.use) { const a = await artifactBackend().catch(e => (console.warn(e), null)); if (a) return a; }
    return demoBackend();
  })();
}

function blockPage() {
  const d = document.createElement("div");
  d.setAttribute("role", "alert");
  d.style.cssText = "position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#F3FAFE;font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;direction:rtl;padding:24px;text-align:center;color:#003765";
  d.innerHTML = '<div style="max-width:420px"><h1 style="font-size:24px;margin:0 0 10px">الموقع غير مربوط بقاعدة البيانات</h1><p style="color:#5B7690;line-height:1.8;margin:0">إعدادات Firebase ناقصة في ملف shared.js، فتم إيقاف الموقع حتى لا تضيع أي بيانات. تواصل مع مسؤول النظام.</p></div>';
  (document.body || document.documentElement).append(d);
}

/* ------------- نسخة التجربة داخل Claude (قاعدة بيانات + قراءة بـ Claude) ------------- */
const AI_KEYS = ["patient_name","patient_name_ar","patient_name_en","patient_file_no","id_number","nationality","gender","dob","dob_raw","mobile",
  "leave_start","leave_start_raw","leave_days","leave_end","visit_date","visit_time","reason","accompanied_by",
  "doctor_name","doctor_id","stamp_doctor_name","stamp_doctor_id","companion_name","companion_id","companion_dob","relationship","doc_title","date_altered","date_alter_note","start_printed_en","start_printed_ar","age_printed"];
async function artifactBackend() {
  const [db, sample, assets, user] = await Promise.all(["db", "sample", "assets", "user"].map(n => window.claude.use(n).catch(() => null)));
  if (!db) return null;
  const col = db.collection("requests");
  const toObj = d => ({ id: d.id, ...d.data() });
  const own = b => b.arrayBuffer().then(buf => new Blob([buf], { type: b.type || "image/jpeg" })); // نسخة من نفس الصفحة
  async function topCrop(blob) {
    try {
      const bmp = await createImageBitmap(blob); const h = Math.round(bmp.height * 0.62);
      const c = document.createElement("canvas"); c.width = bmp.width; c.height = h;
      c.getContext("2d").drawImage(bmp, 0, 0, bmp.width, h, 0, 0, bmp.width, h);
      return await new Promise(r => c.toBlob(r, "image/jpeg", 0.9));
    } catch { return null; }
  }
  let me = null;
  const everSeen = new Set();
  const api = {
    demo: false, trial: true, extractTimeout: 120000,
    ensureAnon: async () => "trial",
    warmup: async () => {},
    async extract(blob, type) {
      if (!sample) throw new Error("sample unavailable");
      const lim = await sample.limits().catch(() => null);
      if (!lim?.images) throw new Error("images unavailable");
      const full = await own(blob);
      const imgs = [full];
      if ((lim.images.maxCount || 1) > 1) { const c = await topCrop(full); if (c) imgs.push(c); }
      const prompt = aiPrompt(type) + `

${imgs.length > 1 ? "Image 1 is the whole page. Image 2 is a zoomed crop of the TOP part of the same page (sharper digits) — use it to read the numbers and names accurately.\n" : ""}Reply with ONLY one JSON object with exactly these keys, every value a string ("" when unknown):
${AI_KEYS.join(", ")}, document_kind, quality.`;
      const r = await sample.json(prompt, { images: imgs, modelTier: "quick", cache: false });
      const out = {}; for (const k of [...AI_KEYS, "document_kind", "quality"]) out[k] = r && r[k] != null ? String(r[k]) : "";
      return out;
    },
    async uploadImage(blob, onProgress) {
      onProgress?.(0.15);
      const b = await own(blob);
      if (assets) {
        try { const r = await assets.upload(b, { type: b.type === "application/pdf" ? "application/pdf" : "image/jpeg" }); onProgress?.(1); return "/_blob/" + r.id; }
        catch (e) { console.warn("assets", e); }
      }
      const small = b.type === "application/pdf" ? b : await compressImage(b, 1000, 0.62);
      onProgress?.(1); return await blobToDataURL(small);
    },
    async createRequest(data) {
      const ref = col.doc();
      await ref.set({ ...data, status: "pending", createdAt: Date.now(), doneAt: null, doneBy: null });
      return ref.id;
    },
    onAuth(cb) {
      (async () => {
        let name = "";
        try { name = (await user?.me())?.name || ""; } catch {}
        me = { uid: "trial", email: "", name: name || "الموظف" }; cb(me);
      })();
      return () => {};
    },
    login: async () => {}, logout: async () => {},
    watchPending(cb, onErr) {
      let first = true;
      return col.where("status", "in", ["pending", "held"]).onSnapshot(s => {
        const list = s.docs.map(toObj).sort((a, b) => a.createdAt - b.createdAt);
        const added = first ? [] : list.filter(x => !everSeen.has(x.id)).map(x => x.id);
        list.forEach(x => everSeen.add(x.id)); first = false;
        cb(list, added);
      }, e => onErr?.({ code: e.code, message: e.message }));
    },
    async loadDone(branch, type) {
      let q = col.where("status", "==", "done").where("branch", "==", branch); if (type !== "all") q = q.where("type", "==", type);
      const s = await q.orderBy("doneAt", "desc").limit(50).get();
      return { items: s.docs.map(toObj), cursor: null, more: false };
    },
    async countDoneToday(branch, type) {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      let q = col.where("status", "==", "done").where("branch", "==", branch); if (type !== "all") q = q.where("type", "==", type);
      const s = await q.where("doneAt", ">=", +d0).get();
      return s.size;
    },
    async markDone(id, by) {
      const cur = await col.doc(id).get();
      if (cur.exists && cur.data().status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.data().doneBy });
      await col.doc(id).update({ status: "done", doneAt: Date.now(), doneBy: by });
    },
    claim: (id, by) => col.doc(id).update({ openedBy: by, openedAt: Date.now() }),
    undoDone: async id => { const d = await col.doc(id).get?.(); await col.doc(id).update({ status: "pending", doneAt: null, doneBy: null, reopenN: ((d?.data?.() || {}).reopenN || 0) + 1 }); },
    markHeld: (id, reason, note, by) => col.doc(id).update({ status: "held", holdReason: reason, holdNote: note || "", heldAt: Date.now(), heldBy: by }),
    unhold: id => col.doc(id).update({ status: "pending", holdReason: null, holdNote: null, heldAt: null, heldBy: null }),
    update: (id, patch) => col.doc(id).update(patch),
    imageUrl: async path => path,
  };
  return api;
}

/* ---------- (3.5.0) القائمة الحيّة من Realtime Database (قراءتها ما تنحسب من حد Firestore) ----------
   البوت ينسخ طلبات «الانتظار + المعلّق» في /q، واللوحة تقرا من هناك بدل مستمع Firestore (كان كل تغيير = قراءة عند كل لوحة مفتوحة).
   كل الكتابات (تم الرفع، القفل، التعليق…) باقية معاملات Firestore زي ما هي.
   • /cfg/queue = "rtdb" والنبض حي → من النسخة. غير كذا (النسخة واقفة، ما فيه صلاحية، أي خطأ) → Firestore لحاله، بدون ما الموظف يحس.
   • قبل التحويل: اللوحة تقارن النسختين بهدوء وتكتب النتيجة في /diag — البوت ما يحوّل إلا لو متطابقة.
   rt = { on(path, cb, err) → unsub, set(path, val) → Promise, offset() → فرق ساعة السيرفر بالملّي } */
// (3.5.3 — 25/12) السبب اللي خلّى القائمة السريعة ما تشتغل ولا يوم من 18/12: timers.clear كانت clearTimeout نفسها، والمتصفح يرفضها لو انّادت كدالة تابعة لكائن
// («Illegal invocation») — فكل مقارنة تطيح قبل ما تبدأ، وولا لوحة «تأكدت»، والبوت ناطر للأبد. (في Node ما تطلع، عشان كذا عدّت الاختبارات.) الحل: دوال صغيرة تنادي الأصلية.
export const LQ_VERSION = "3.5.3";
export const LQ_FIELDS = ["status", "openedBy", "holdReason", "branch", "type", "patientName", "idNumber", "leaveStart", "leaveEnd", "visitDate", "sehaRef", "reopenN"];
export function liveQueue({ rt, fsWatch, devId = "", version = "", now = Date.now, timers = { set: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id), every: (f, ms) => setInterval(f, ms), stop: id => clearInterval(id) }, STALE = 150000, WAIT = 4000, log = () => {} }) {
  const S = { boot: false, wake: false, fsOff: false, recheck: null, every: null, modeCbs: new Set(), cfg: null, hb: 0, restart: 0, bot: null, q: null, qAt: 0, mode: "", cb: null, onErr: null, fsUn: null, fsList: null, fsAt: 0, fsFresh: false, seen: new Set(), first: true, rtErr: "", ok: 0, bad: 0, fail: 0, last: "", runs: 0, sched: 0, skip: "", fsN: 0, fsOkN: 0, pN: 0, rN: 0, bits: "", cmpAt: 0, cbErr: "", diagAt: 0, un: [], tick: null, wait: null, cmp: null, botCbs: new Set() };
  const over = new Map();                                                   // تعديل محلي لين توصل النسخة (id → { patch | null=انشال, at })
  const sNow = () => now() + (rt.offset?.() || 0);
  const fresh = () => !!S.hb && sNow() - S.hb < (S.restart && sNow() - S.restart < 300000 ? 300000 : STALE);
  const want = () => (S.cfg?.queue === "rtdb" && fresh() && S.q !== null && !S.rtErr ? "rtdb" : "fs");
  const item = (id, x) => ({ id, ...x, createdAt: x.createdAt ?? now(), doneAt: x.doneAt ?? null, heldAt: x.heldAt ?? null, openedAt: x.openedAt ?? null, inquiryAt: x.inquiryAt ?? null, doctorRemindedAt: x.doctorRemindedAt ?? null });
  const rtList = () => Object.entries(S.q || {}).filter(([, x]) => x && typeof x === "object" && (x.status === "pending" || x.status === "held")).map(([id, x]) => item(id, x));
  function withOver(list) {
    if (!over.size) return list;
    const by = new Map(list.map(x => [x.id, x]));
    for (const [id, o] of over) {
      const cur = by.get(id), old = now() - o.at > 12000;
      const done = o.patch === null ? !cur : !!cur && Object.entries(o.patch).every(([k, v]) => (cur[k] ?? null) === (v ?? null) || (k.endsWith("At") && v != null && cur[k] != null));
      if (old || done) { over.delete(id); continue; }
      if (o.patch === null) by.delete(id); else if (cur) by.set(id, { ...cur, ...o.patch });
    }
    return [...by.values()];
  }
  function emit() {
    if (S.mode !== "rtdb" || !S.cb) return;
    const list = withOver(rtList()).sort((a, b) => a.createdAt - b.createdAt);
    const added = S.first ? [] : list.filter(x => !S.seen.has(x.id)).map(x => x.id);
    list.forEach(x => S.seen.add(x.id)); S.first = false; S.ok++;
    try { S.cb(list, added, { fromCache: false, live: "rtdb" }); } catch (e) { log("cb", e); }
  }
  function startFs() {
    if (S.fsUn) return;
    S.fsUn = fsWatch((list, added, meta = {}) => {
      S.fsList = list; S.fsAt = now(); S.fsFresh = !meta.fromCache; S.fsN++; if (S.fsFresh) S.fsOkN++;
      // (19/12) خطأ في رسم اللوحة ما يوقف المقارنة — ونسجّله في سطر التشخيص
      if (S.mode === "fs" && S.cb) { list.forEach(x => S.seen.add(x.id)); S.first = false; try { S.cb(list, added, { ...meta, live: "fs" }); } catch (e) { S.cbErr = String(e?.message || e).replace(/[\u0600-\u06FF]{3,}/g, "…").slice(0, 60); console.error(e); } }
      shadow();
    }, e => { if (S.mode === "fs") S.onErr?.(e); });
  }
  const stopFs = () => { try { S.fsUn?.(); } catch {} S.fsUn = null; S.fsList = null; S.fsFresh = false; };
  function settle(why = "") {
    if (!S.cb) return;
    const w = want();
    if (w === S.mode) return;
    if (S.boot && w === "fs" && !S.rtErr && (S.cfg === null || S.cfg.queue === "rtdb")) return;   // أول ثواني: ننتظر النسخة توصل قبل ما نفتح مستمع Firestore
    if (S.mode === "rtdb" && w === "fs") S.fail += S.cfg?.queue === "rtdb" ? 1 : 0;      // النسخة وقفت واحنا عليها
    S.mode = w; S.boot = false; log("mode", w, why);
    if (w === "rtdb") { stopFs(); emit(); } else startFs();
    for (const f of S.modeCbs) { try { f(w); } catch {} }
    report(true);
  }
  // مقارنة هادية (واحنا على Firestore): نفس الطلبات ونفس الخانات المهمة في النسختين؟
  //  (3.5.2) ما نقارن واللوحة نايمة (مستمع Firestore واقف = قائمته قديمة)، ولا والبوت يتحدّث (نبضه أقدم من ٤٥ث = النسخة متأخرة)،
  //  والفرق ما ينحسب إلا لو ثبت بعد ٢٠ ثانية (مو تأخير لحظي). ونعيد المقارنة كل ٥ دقايق حتى لو القائمة ما تحركت.
  const hbNow = () => !!S.hb && sNow() - S.hb < 45000;
  const canCmp = () => S.mode === "fs" && S.q !== null && S.fsFresh && !S.fsOff && !!S.fsList && hbNow();
  function diffNow() {
    const a = new Map(S.fsList.map(x => [x.id, x])), b = new Map(rtList().map(x => [x.id, x]));
    const miss = [...a.keys()].filter(k => !b.has(k)).length, extra = [...b.keys()].filter(k => !a.has(k)).length;
    const diff = []; for (const [k, x] of a) { const y = b.get(k); if (!y) continue; for (const f of LQ_FIELDS) if ((x[f] ?? "") !== (y[f] ?? "")) { diff.push(f); break; } }
    return miss || extra || diff.length ? `ناقص ${miss} · زايد ${extra} · مختلف ${diff.length}${diff.length ? " (" + [...new Set(diff)].slice(0, 4).join(",") + ")" : ""} · من ${a.size}` : "";
  }
  // (3.5.2) ليش ما قارنّا؟ سطر قصير (أرقام بس) يروح مع تقرير الجهاز لين تنجح أول مقارنة — عشان نعرف السبب بدون ما نفتح جهاز الموظف
  //  م=الوضع · q=عدد النسخة (- ما وصلت) · fs=عدد Firestore (c من الكاش · z نايمة) · hb=عمر نبض البوت بالثواني · r=مقارنات اشتغلت/انجدولت
  const why = () => `م${S.mode || "-"} q${S.q === null ? "-" : Object.keys(S.q).length} fs${S.fsList ? S.fsList.length : "-"}${S.fsFresh ? "" : "c"}${S.fsOff ? "z" : ""} hb${S.hb ? Math.round((sNow() - S.hb) / 1000) : "-"} r${S.runs}/${S.sched}${S.skip ? " " + S.skip : ""} s${S.fsOkN}/${S.fsN} p${S.rN}/${S.pN} x${S.bits || "-"}${S.rtErr ? " e:" + S.rtErr.slice(0, 40) : ""}${S.cbErr ? " cb:" + S.cbErr : ""}`;
  //  s=لقطات Firestore من السيرفر/الكل · p=مرات صحت/نامت · x=آخر فحص واللوحة صاحية: [وضع fs، النسخة وصلت، Firestore من السيرفر، صاحية، فيه قائمة، النبض جديد]
  function shadow() {
    if (!S.fsOff) S.bits = [S.mode === "fs", S.q !== null, S.fsFresh, !S.fsOff, !!S.fsList, hbNow()].map(b => (b ? 1 : 0)).join("");
    if (!canCmp()) { S.skip = "مو جاهز"; return; }
    timers.clear(S.cmp); timers.clear(S.recheck); S.sched++;
    S.cmp = timers.set(() => {
      S.runs++; S.cmpAt = now();
      if (!canCmp() || now() - S.fsAt < 5000 || now() - S.qAt < 5000) { S.skip = !canCmp() ? "مو جاهز٢" : "تغييرات جاية"; return; }   // لسى فيه تغييرات جاية → المرة الجاية
      S.skip = "";
      if (!diffNow()) { S.ok++; report(S.ok === 1); return; }                 // أول نجاح ينرسل على طول
      S.recheck = timers.set(() => {                                             // فيه فرق: ننتظر ٢٠ث ونتأكد إنه ثابت
        if (!canCmp() || now() - S.fsAt < 5000 || now() - S.qAt < 5000) return;
        const d = diffNow();
        if (d) { S.bad++; S.last = d; report(true); } else { S.ok++; report(S.ok === 1); }
      }, 20000);
    }, 6000);
  }
  function report(force) {
    if (!devId || !S.cfg || (!force && now() - S.diagAt < 4.5 * 60000)) return;   // ٤.٥ دقيقة (مو ٥): عشان تقرير الخمس دقايق الدوري ما ينحجب بفرق ثانية
    S.diagAt = now();
    rt.set("diag/" + devId, { at: { ".sv": "timestamp" }, ok: S.ok, bad: S.bad, fail: S.fail, mode: S.mode || "fs", v: String(version).slice(0, 20), last: String(S.last || (S.ok ? "" : why())).slice(0, 300) }).catch(() => {});
  }
  function open() {
    const err = what => e => { S.rtErr = what + ":" + String(e?.code || e?.message || e).slice(0, 60); log("rt", S.rtErr); settle("err"); };
    S.un.push(rt.on("cfg", v => { S.cfg = v || {}; S.rtErr = ""; settle("cfg"); }, err("cfg")));
    S.un.push(rt.on("meta", v => { S.hb = +v?.hb || 0; S.restart = +v?.restart || 0; S.bot = v?.bot || null; for (const f of S.botCbs) { try { f(S.bot, S.hb); } catch {} }
      if (S.wake && S.mode === "rtdb" && fresh()) { S.wake = false; S.boot = false; timers.clear(S.wait); emit(); }
      settle("hb");
      if (S.mode === "fs" && now() - S.cmpAt > 5 * 60000) shadow();           // (19/12) النبض كمان يشغّل المقارنة — كان لو وصل بعد قائمة Firestore ما أحد يرجع يقارن
    }, err("meta")));
    S.un.push(rt.on("q", v => { S.q = v || {}; S.qAt = now(); if (S.mode === "rtdb") emit(); else { settle("q"); shadow(); } }, err("q")));
    S.tick = timers.every(() => { settle("tick"); if (S.mode === "rtdb" && over.size) emit(); }, 20000);
    S.every = timers.every(() => { shadow(); if (!S.ok && S.cb) report(false); }, 5 * 60000);   // ما نجحت ولا مقارنة للحين → نرسل «ليش» كل ٥ دقايق
  }
  return {
    watch(cb, onErr) {
      stopFs(); S.cb = cb; S.onErr = onErr; S.first = true; S.mode = ""; S.boot = true;
      if (S.rtErr) { S.un.splice(0).forEach(u => { try { u(); } catch {} }); timers.stop(S.tick); timers.stop(S.every); S.rtErr = ""; S.cfg = null; S.q = null; S.hb = 0; }   // خطأ قبل (مثلاً قبل تسجيل الدخول) → نفتح من جديد
      if (!S.un.length) open();
      // نعطي النسخة لحظة توصل (عشان ما نفتح مستمع Firestore = قراءة كل القائمة) — ما وصلت؟ نكمل على Firestore
      timers.clear(S.wait); S.wait = timers.set(() => { if (S.boot) { S.boot = false; settle("wait"); } }, WAIT);
      settle("start");
      return () => { S.cb = null; S.boot = false; S.wake = false; timers.clear(S.wait); timers.clear(S.cmp); timers.clear(S.recheck); stopFs(); S.mode = ""; };
    },
    /** بعد كتابة ناجحة في Firestore: نطبّقها على القائمة فوراً لين توصل النسخة (patch = null → الطلب طلع من القائمة) */
    local(id, patch) { if (S.mode !== "rtdb") return; over.set(id, { patch, at: now() }); emit(); },
    watchBot(cb) { S.botCbs.add(cb); if (S.bot) cb(S.bot, S.hb); return () => S.botCbs.delete(cb); },
    /** (3.5.2) اللوحة نامت (محد استخدم الجهاز ١٠ دقايق): مستمع Firestore واقف → ما نقارن */
    paused() { S.fsOff = true; S.fsFresh = false; S.pN++; timers.clear(S.cmp); timers.clear(S.recheck); },
    /** اللوحة صحت: على النسخة الحيّة نطلّع القائمة فوراً (اللوحة تنتظر قائمة «من السيرفر» عشان ترسلها للأداة). النبض قديم (الجهاز كان نايم)؟ ننتظره ٤ ثواني قبل ما نرجع Firestore */
    resumed() {
      S.fsOff = false; S.rN++;
      if (!S.cb || S.mode !== "rtdb") return;
      if (fresh()) { emit(); return; }
      S.wake = true; S.boot = true; timers.clear(S.wait);
      S.wait = timers.set(() => { if (!S.wake) return; S.wake = false; S.boot = false; settle("wake"); if (S.mode === "rtdb") emit(); }, WAIT);
    },
    onMode(cb) { S.modeCbs.add(cb); return () => S.modeCbs.delete(cb); },
    mode: () => S.mode, botLive: () => S.mode === "rtdb" && fresh(), raw: () => rt.raw || {},
    state: () => ({ mode: S.mode, cfg: S.cfg?.queue || "", fresh: fresh(), n: S.q ? Object.keys(S.q).length : -1, ok: S.ok, bad: S.bad, fail: S.fail, last: S.last, err: S.rtErr, why: why() }),
    close() { S.un.splice(0).forEach(u => { try { u(); } catch {} }); timers.stop(S.tick); timers.stop(S.every); stopFs(); S.cb = null; },
  };
}

/* ---------------------------- Firebase ---------------------------- */
async function liveBackend(role) {
  const u = n => `https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-${n}.js`;
  const useStorage = IMAGE_STORE === "storage";
  const [A, AU, FS, AC, ST] = await Promise.all([u("app"), u("auth"), u("firestore"), u("app-check"), useStorage ? u("storage") : null].map(x => x && import(x)));
  const app = A.initializeApp(firebaseConfig);
  if (RECAPTCHA_SITE_KEY && AI_APPCHECK) AC.initializeAppCheck(app, {
    provider: RECAPTCHA_PROVIDER === "enterprise" ? new AC.ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY) : new AC.ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true });
  const auth = AU.getAuth(app);
  // (1.9.2) لوحة الإجازات لها اتصال خاص فيها (بدون مشاركة مع باقي الصفحات): لما تكون الصفحة الرئيسية أو الأطباء مفتوحة قبلها
  // كانت هي اللي ماسكة الاتصال، ولو كروم نيّمها بالخلفية اللوحة توقف تتحدث بدون ما تدري — طلبات جديدة ما تطلع، والمرفوع يرجع للأداة
  const db = role === "board"
    ? FS.initializeFirestore(app, { localCache: FS.memoryLocalCache() })
    : role === "staff"
    ? FS.initializeFirestore(app, { localCache: FS.persistentLocalCache({ tabManager: FS.persistentMultipleTabManager() }) })
    : FS.getFirestore(app);
  // (15/12) مشروع الجدول: نفس نوع الاتصال، وتسجيل الدخول فيه بنفس الإيميل وكلمة السر (لتعديل الجدول بس)
  const bapp = A.initializeApp(boardConfig, "board");
  const bauth = AU.getAuth(bapp);
  const bdb = role === "board"
    ? FS.initializeFirestore(bapp, { localCache: FS.memoryLocalCache() })
    : role === "staff"
    ? FS.initializeFirestore(bapp, { localCache: FS.persistentLocalCache({ tabManager: FS.persistentMultipleTabManager() }) })
    : FS.getFirestore(bapp);
  // (15/12) اتصالات مباشرة نقدر نوقفها ونرجعها (شاشة محد يستخدم جهازها = صفر قراءات)
  const LIVE_SUBS = new Set(); let livePaused = false;
  const LIVE = (...args) => { const sub = { args, un: livePaused ? null : FS.onSnapshot(...args) }; LIVE_SUBS.add(sub); return () => { sub.un?.(); sub.un = null; LIVE_SUBS.delete(sub); }; };
  const pauseLive = () => { if (livePaused) return; livePaused = true; for (const x of LIVE_SUBS) { x.un?.(); x.un = null; } try { LQ?.paused(); } catch {} };
  const resumeLive = () => { if (!livePaused) return; livePaused = false; for (const x of LIVE_SUBS) if (!x.un) x.un = FS.onSnapshot(...x.args); try { LQ?.resumed(); } catch {} };
  const st = useStorage ? ST.getStorage(app) : null;
  const col = FS.collection(db, "requests");
  // (3.5.0) القائمة الحيّة (Realtime Database): العنوان يكتبه البوت في public/rt (قراءة وحدة عند فتح اللوحة). ما فيه؟ نكمل على Firestore زي أول
  let LQ = null;
  // (مهلة ٦ ثواني: لو النت ضعيف أو المكتبة ما تحمّلت ما نأخّر القائمة — نكمل على Firestore لهالجلسة)
  const lqReady = role !== "board" ? Promise.resolve(null) : Promise.race([new Promise(r => setTimeout(() => r(null), 6000)), (async () => {
    try {
      const d = await FS.getDoc(FS.doc(db, "public", "rt")); const url = d.exists() ? String(d.data().url || "") : "";
      if (!/^https:\/\/[a-z0-9-]+\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/.test(url)) return null;
      const RT = await import(u("database")), rdb = RT.getDatabase(app, url);
      let off = 0; RT.onValue(RT.ref(rdb, ".info/serverTimeOffset"), x => { off = +x.val() || 0; });
      let dev = ""; try { dev = localStorage.getItem("sabaLqDev") || ""; if (!dev) { dev = "d" + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join(""); localStorage.setItem("sabaLqDev", dev); } } catch {}
      return liveQueue({ devId: dev, version: LQ_VERSION, fsWatch: fsWatchPending,
        rt: { on: (path, cb, err) => RT.onValue(RT.ref(rdb, path), x => cb(x.val()), err), set: (path, v) => RT.set(RT.ref(rdb, path), v), offset: () => off, raw: { RT, rdb, url } } });
    } catch (e) { console.info("القائمة الحيّة مو متاحة — نكمل على Firestore", e?.code || e?.message || e); return null; }
  })()]).then(lq => (LQ = lq));
  const fsWatchPending = (cb, onErr) =>
    // includeMetadataChanges: نعرف متى القائمة صارت «من السيرفر» (مو من ذاكرة المتصفح) — ما ياخذ قراءات زيادة
    LIVE(FS.query(col, FS.where("status", "in", ["pending", "held"])), { includeMetadataChanges: true }, s => {
      const list = s.docs.map(toObj).sort((a, b) => a.createdAt - b.createdAt);
      cb(list, s.docChanges().filter(c => c.type === "added" && !s.metadata.fromCache && !c.doc.metadata.hasPendingWrites).map(c => c.doc.id), { fromCache: s.metadata.fromCache });
    }, onErr);
  const lqLocal = (p, id, patch) => p.then(r => { try { LQ?.local(id, typeof patch === "function" ? patch(r) : patch); } catch {} return r; });
  FS.getDoc(FS.doc(db, "public", "docBranches")).then(d => { if (d.exists()) applyDocBranches(d.data().items || []); }).catch(() => {});   // (19/11) فروع التراخيص من البوت
  const toObj = d => { const x = d.data(); return { id: d.id, ...x, createdAt: x.createdAt?.toMillis?.() ?? Date.now(), doneAt: x.doneAt?.toMillis?.() ?? null, heldAt: x.heldAt?.toMillis?.() ?? null, openedAt: x.openedAt?.toMillis?.() ?? null, inquiryAt: x.inquiryAt?.toMillis?.() ?? null, doctorRemindedAt: x.doctorRemindedAt?.toMillis?.() ?? null }; };

  const models = {};
  let AIref = null, aiInst = null, aiCfg = null;
  // بدون «تفكير»: قراءة ورقة ما تحتاج تفكير، والتفكير يطوّل الرد. لو موديل ما يقبله نرجع للعادي تلقائياً
  const noThink = new Set();
  let lastSeen = null;                       // (23/11) آخر خانات انقرت (لو القراءة ما كملت)
  async function getModel(name = AI_MODEL, think = false) {
    const key = name + (think ? "|t" : "");
    if (models[key]) return models[key];
    const gc = () => think ? aiCfg : { ...aiCfg, thinkingConfig: { thinkingLevel: "MINIMAL" } };
    if (aiInst) return (models[key] = AIref.getGenerativeModel(aiInst, { model: name, generationConfig: gc() }));
    const AI = await import(u("ai"));
    const S = AI.Schema;
    const props = {};
    ["patient_name","patient_name_ar","patient_name_en","patient_file_no","id_number","nationality","gender","dob","dob_raw","mobile",
     "leave_start","leave_start_raw","leave_days","leave_end","visit_date","visit_time","reason","accompanied_by",
     "doctor_name","doctor_id","stamp_doctor_name","stamp_doctor_id","companion_name","companion_id","companion_dob","relationship","doc_title","date_altered","date_alter_note","start_printed_en","start_printed_ar","age_printed"].forEach(k => props[k] = S.string());
    props.document_kind = S.enumString({ enum: ["sick_leave", "companion_leave", "attendance", "other"] });
    props.quality = S.enumString({ enum: ["good", "blurry", "cropped", "not_document"] });
    const ai = AI.getAI(app, { backend: new AI.GoogleAIBackend(), useLimitedUseAppCheckTokens: false });   // (26/11) نفس التوكن ساعة كاملة بدل توكن لكل طلب
    const cfg = { responseMimeType: "application/json", responseSchema: S.object({ properties: props }), temperature: 0 };
    AIref = AI; aiInst = ai; aiCfg = cfg;
    return (models[key] = AI.getGenerativeModel(ai, { model: name, generationConfig: gc() }));
  }

  // نفس الإعداد بس خانات أقل ومرتّبة (الهوية والاسم والتاريخ أول) — للقراءة أول بأول
  const LEAN_KEYS = ["id_number", "patient_name_ar", "patient_name_en", "dob", "start_printed_en", "start_printed_ar", "leave_days", "leave_start", "leave_end", "age_printed", "mobile",
    "patient_file_no", "nationality", "gender", "doctor_name", "stamp_doctor_name", "document_kind", "quality", "doc_title", "date_altered", "date_alter_note", "reason", "visit_date", "visit_time",
    "companion_name", "companion_id", "companion_dob", "relationship", "accompanied_by"];
  let leanCfg = null;
  async function getLeanModel(name, think = false) {
    const key = "lean|" + name + (think ? "|t" : "");
    if (models[key]) return models[key];
    await getModel();
    if (!leanCfg) {
      const S = AIref.Schema, lp = {};
      LEAN_KEYS.forEach(k => lp[k] = S.string());
      lp.document_kind = S.enumString({ enum: ["sick_leave", "companion_leave", "attendance", "other"] }); lp.quality = S.enumString({ enum: ["good", "blurry", "cropped", "not_document"] });
      leanCfg = { responseMimeType: "application/json", responseSchema: S.object({ properties: lp, propertyOrdering: LEAN_KEYS }), temperature: 0 };
    }
    return (models[key] = AIref.getGenerativeModel(aiInst, { model: name, generationConfig: think ? leanCfg : { ...leanCfg, thinkingConfig: { thinkingLevel: "MINIMAL" } } }));
  }

  const api = {
    demo: false,
    /* --- المريض --- */
    async ensureAnon() { if (!auth.currentUser) await AU.signInAnonymously(auth); return auth.currentUser.uid; },
    aiEnabled: AI_ENABLED, // بدون مفتاح reCAPTCHA يشتغل لين يصير App Check إلزامي (2 نوفمبر 2026)
    async warmup() { try { await api.ensureAnon(); if (api.aiEnabled) await getModel(); } catch (e) { console.warn(e); } },
    extractTimeout: 45000,
    /* (17/12) نسختين التاريخ (يمين/يسار) اختلفوا أو طلع تاريخ مستحيل → نعيد قراءة التاريخ والأيام بس، بموديل أقوى وبتفكير */
    async rereadDates(blob) {
      await getModel();
      const S = AIref.Schema, K = ["start_en", "start_ar", "days_en", "days_ar"], pp = {}; K.forEach(k => pp[k] = S.string());
      const cfg = { responseMimeType: "application/json", responseSchema: S.object({ properties: pp, propertyOrdering: K }), temperature: 0 };
      const small = blob.type === "application/pdf" ? blob : await compressImage(blob, 1600, 0.88);
      const parts = [`Saba Clinics printed "Sick Leave Report". Read ONLY these printed values, digit by digit, very carefully (6 vs 8, 3 vs 8, 1 vs 7, 0 vs 6 look alike in this font — zoom in mentally):
- start_en: the date after "Starting from" on the LEFT (English) side, exactly as printed (DD-MM-YYYY).
- start_ar: the date after "اعتباراً من" on the RIGHT (Arabic) side, exactly as printed.
- days_en: the number inside "( N )" after "Sick Leave for" (left). days_ar: the number inside "( N )" on the right.
Both copies are printed by the same system and should match; still report each one as you SEE it. Empty string if not visible.`, { inlineData: { data: await blobToBase64(small), mimeType: small.type || "image/jpeg" } }];
      for (const [name, think] of [["gemini-3.5-flash", true], ["gemini-3.1-flash-lite", true], [AI_GEMMA, false]]) {
        try {
          const m = AIref.getGenerativeModel(aiInst, { model: name, generationConfig: think ? cfg : { ...cfg, thinkingConfig: { thinkingLevel: "MINIMAL" } } });
          const r = await Promise.race([m.generateContent(parts), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 12000))]);
          const o = JSON.parse(r.response.text());
          if (o && (o.start_en || o.start_ar)) return { ...o, _model: name };
        } catch (e) { console.warn("reread", name, e); }
      }
      return null;
    },
    /* --- صفحة تجربة سرعة المسح (scan-test.html): كل الموديلات على نفس الصورة، بالطريقة الحالية والطريقة الخفيفة (أول بأول) --- */
    async benchScan(blob, type, onRow, opts = {}) {
      await getModel();
      const S = AIref.Schema;
      const LEAN = ["id_number", "patient_name_ar", "patient_name_en", "dob", "start_printed_en", "start_printed_ar", "leave_days", "leave_start", "leave_end", "age_printed", "mobile",
        "patient_file_no", "nationality", "gender", "doctor_name", "stamp_doctor_name", "document_kind", "quality", "doc_title", "date_altered", "reason", "visit_date", "visit_time",
        "companion_name", "companion_id", "companion_dob", "relationship", "accompanied_by"];
      const lp = {}; LEAN.forEach(k => lp[k] = S.string());
      lp.document_kind = S.enumString({ enum: ["sick_leave", "companion_leave", "attendance", "other"] }); lp.quality = S.enumString({ enum: ["good", "blurry", "cropped", "not_document"] });
      const leanCfg = { responseMimeType: "application/json", responseSchema: S.object({ properties: lp, propertyOrdering: LEAN }), temperature: 0 };
      const aiStd = opts.stdToken ? AIref.getAI(app, { backend: new AIref.GoogleAIBackend(), useLimitedUseAppCheckTokens: false }) : null;
      const t0c = performance.now();
      const small = blob.type === "application/pdf" ? blob : await compressImage(blob, 1280, 0.8);
      const img = { inlineData: { data: await blobToBase64(small), mimeType: small.type || "image/jpeg" } };
      const prep = performance.now() - t0c;
      const one = async (name, variant, think = false) => {
        const row = { model: name, variant, prep, think }; onRow(row);
        const lean = variant !== "full", inst = variant === "lean-std" ? aiStd : aiInst;
        const cfg = lean ? leanCfg : aiCfg, gc = think ? cfg : { ...cfg, thinkingConfig: { thinkingLevel: "MINIMAL" } };
        const m = AIref.getGenerativeModel(inst, { model: name, generationConfig: gc });
        const parts = [aiPrompt(type, lean), img], t0 = performance.now(), sec = () => +((performance.now() - t0) / 1000).toFixed(1);
        try {
          let txt = "", meta = null;
          if (!lean) { const r = await m.generateContent(parts); txt = r.response.text(); meta = r.response.usageMetadata; }
          else {
            const r = await m.generateContentStream(parts);
            for await (const c of r.stream) { const t = c.text?.() || ""; if (t && row.first == null) row.first = sec(); txt += t; if (row.idAt == null && /"id_number"\s*:\s*"[^"]{6,}"/.test(txt)) row.idAt = sec(); onRow(row); }
            meta = (await r.response).usageMetadata;
          }
          row.total = sec(); row.out = JSON.parse(txt);
          row.tok = meta ? `${meta.promptTokenCount || 0}/${meta.candidatesTokenCount || 0}/${meta.thoughtsTokenCount || 0}` : "";
        } catch (e) {
          if (!think && /thinking|invalid.?argument|\b400\b/i.test(String(e?.message || e))) return one(name, variant, true);
          row.total = sec(); row.err = String(e?.message || e).slice(0, 160);
        }
        onRow(row); return row;
      };
      const MODELS = opts.models || [AI_MODEL, ...AI_FALLBACK_MODELS];
      await Promise.all(MODELS.map(n => one(n, "full")));                   // الجولة 1: الطريقة الحالية
      await Promise.all(MODELS.map(n => one(n, "lean")));                   // الجولة 2: خانات أقل + أول بأول
      if (aiStd) await one(AI_MODEL, "lean-std");                           // الجولة 3: نفس الخفيف بتوكن App Check عادي
    },
    partial: () => lastSeen,
    async extract(blob, type, onProgress, onNote) {
      // قراءة خفيفة (خانات أقل بالترتيب المهم أول) وتوصل أول بأول. موديلين lite مع بعض من أول ثانية وناخذ أسرعهم؛ الباقي احتياط لو فشلوا
      // (23/11) قوقل أحياناً يعلّق الطلب دقيقة بدون رد (ضغط عالي) · (24/11) بعد 8 ثواني بدون قراءة كاملة (حتى لو بدأ يرسل وعلّق) نرسل طلب جديد + Gemma، وبعد 20 ثانية مرة ثالثة.
      // قوقل قطع بعد ما وصلت الخانات المهمة (الهوية، الاسم، التاريخ، المدة)؟ نعتبرها قراءة كاملة — مو «ناقصة».
      // كلهم فشلوا بسرعة؟ نعيد مرة وحدة بعد ثانيتين ونص. وما انقرت كاملة؟ اللي انقرا (lastSeen) يتعبّى والباقي المريض يكمله
      lastSeen = null;
      const t0 = performance.now();
      const small = blob.type === "application/pdf" ? blob : await compressImage(blob, 1280, 0.8);
      const b64 = await blobToBase64(small);
      const t1 = performance.now(), sec = t => ((t - t1) / 1000).toFixed(1);
      const parts = [aiPrompt(type, true), { inlineData: { data: b64, mimeType: small.type || "image/jpeg" } }];
      const FIRST = [AI_MODEL, "gemini-3.1-flash-lite"];
      const times = {}; let chunk = false;
      const enough = o => o && String(o.id_number || "").replace(/\D/g, "").length >= 8 && (o.patient_name_ar || o.patient_name_en) && (o.start_printed_en || o.start_printed_ar || o.leave_start || o.visit_date) && (type === "attendance" || o.leave_days || o.leave_end);
      const stream = async (name, think) => {
        const m = await getLeanModel(name, think);
        const r = await m.generateContentStream(parts);
        let txt = "", seen = {};
        try {
          for await (const c of r.stream) {
            txt += c.text?.() || ""; chunk = true;
            seen = {}; for (const x of txt.matchAll(/"(\w+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) { try { seen[x[1]] = JSON.parse('"' + x[2] + '"'); } catch { seen[x[1]] = x[2]; } }
            if (Object.keys(seen).length > Object.keys(lastSeen || {}).length) lastSeen = seen;
            if (onProgress) onProgress(seen, name);
          }
          return JSON.parse(txt);
        } catch (e) {
          if (enough(seen)) return { ...seen, _cut: true };            // انقطع بعد ما وصل المهم → قراءة كاملة
          throw e;
        }
      };
      const run = name => (noThink.has(name) ? stream(name, true) : stream(name, false).catch(e => {
        if (!/thinking|invalid.?argument|\b400\b/i.test(String(e?.message || e))) throw e;
        noThink.add(name); return stream(name, true);
      })).then(v => { times[name] = sec(performance.now()); return v; }, e => { times[name] = "✗"; throw e; });
      let cut = false;
      const label = (win) => `تصغير ${((t1 - t0) / 1000).toFixed(1)}ث · قراءة ${times[win]}ث · ${win}${noThink.has(win) ? " (بتفكير)" : ""}${cut ? " (انقطع بالنهاية)" : ""}` +
        Object.entries(times).filter(([k]) => k !== win).map(([k, v]) => ` · ${k.replace("gemini-", "")} ${v}${v === "✗" ? "" : "ث"}`).join("");
      return await new Promise((resolve, reject) => {
        let done = false, left = 0, lastErr, retried = false;
        const waves = [[8000, () => true, [AI_MODEL, AI_GEMMA]], [20000, () => true, FIRST]];   // [متى، بشرط، الموديلات]
        const timers = waves.map(w => setTimeout(() => { w.fired = true; if (!done && w[1]()) start(w[2]); }, w[0]));
        const stop = () => { done = true; timers.forEach(clearTimeout); };
        const allFailed = () => {
          const next = waves.find(w => !w.fired);
          if (next) { next.fired = true; clearTimeout(timers[waves.indexOf(next)]); return start(next[2]); }   // الموجة الجاية على طول
          if (!retried && performance.now() - t1 < 25000) { retried = true; onNote?.("لحظة… نحاول مرة ثانية"); return setTimeout(() => { if (!done) start([AI_MODEL, AI_GEMMA]); }, 2500); }
          stop(); reject(Object.assign(lastErr || new Error("ai_failed"), { partial: lastSeen }));
        };
        const start = list => list.forEach(name => {
          left++;
          run(name).then(v => { if (done) return; stop(); if (v?._cut) { cut = true; delete v._cut; } if (v && typeof v === "object") { v.patient_name ||= v.patient_name_ar || v.patient_name_en || ""; v._scan = label(name); v._scanFn = () => label(name); } resolve(v); })
            .catch(e => { lastErr = e; console.warn("AI", name, e); if (--left === 0 && !done) allFailed(); });
        });
        start(FIRST);
      });
    },
    async uploadImage(blob, onProgress) {
      const uid = await api.ensureAnon();
      const pdf = blob.type === "application/pdf";
      if (!useStorage) {
        // الخطة المجانية: الصورة مضغوطة داخل Firestore (حد المستند 1MB)
        onProgress?.(0.2);
        let data = "";
        if (pdf) { data = await blobToDataURL(blob); if (data.length > 950000) throw Object.assign(new Error("pdf_too_big"), { code: "pdf_too_big" }); }
        else for (const [side, q] of [[1600, .8], [1400, .72], [1250, .66], [1100, .6], [950, .55]]) {
          data = await blobToDataURL(await compressImage(blob, side, q)); if (data.length < 950000) break;
        }
        const id = FS.doc(FS.collection(db, "images")).id;
        const b = FS.writeBatch(db);
        b.set(FS.doc(db, "images", id), { uid, createdAt: FS.serverTimestamp(), size: data.length });
        b.set(FS.doc(db, "imageData", id), { uid, data, createdAt: FS.serverTimestamp() });
        await b.commit(); onProgress?.(1);
        return "fs:" + id;
      }
      const path = `uploads/${uid}/${Date.now()}.${pdf ? "pdf" : "jpg"}`;
      const task = ST.uploadBytesResumable(ST.ref(st, path), blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
      await new Promise((res, rej) => task.on("state_changed", s => onProgress?.(s.bytesTransferred / s.totalBytes), rej, res));
      return path;
    },
    // نفس الطلب بالضبط مرسل من قبل؟ (بصمة بدون بيانات شخصية مقروءة)
    async isDuplicate(key) {
      if (!key) return false;
      try { await api.ensureAnon(); return (await FS.getDoc(FS.doc(db, "dupKeys", key))).exists(); } catch { return false; }
    },
    async createRequest(data, key) {
      const uid = await api.ensureAnon();
      const ref = FS.doc(col);
      const payload = { ...data, uid, status: "pending", createdAt: FS.serverTimestamp() };
      if (key) {
        try {
          // الطلب + بصمته مع بعض: لو البصمة موجودة (مكرر) يرفض الاثنين
          const b = FS.writeBatch(db);
          b.set(ref, payload);
          b.set(FS.doc(db, "dupKeys", key), { uid, at: FS.serverTimestamp() });
          await b.commit(); return ref.id;
        } catch (e) {
          if (e?.code !== "permission-denied") throw e;
          if (await api.isDuplicate(key)) throw Object.assign(new Error("duplicate"), { code: "duplicate" });
          // قواعد الحماية لسى ما تحدّثت → نرسل الطلب بدون البصمة (ما يتوقف الرفع)
        }
      }
      await FS.setDoc(ref, payload);
      return ref.id;
    },
    /* --- الموظف --- */
    onAuth(cb) {
      return AU.onAuthStateChanged(auth, async user => {
        if (!user || user.isAnonymous) return cb(null);
        const s = await FS.getDoc(FS.doc(db, "staff", user.uid)).catch(() => null);
        cb(s?.exists() ? { uid: user.uid, email: user.email, name: s.data().name || user.email, role: s.data().role || "staff" } : { uid: user.uid, email: user.email, denied: true });
      });
    },
    login: async (e, p) => { const r = await AU.signInWithEmailAndPassword(auth, e, p); await AU.signInWithEmailAndPassword(bauth, e, p).catch(() => {}); return r; },
    logout: () => Promise.all([AU.signOut(auth), AU.signOut(bauth).catch(() => {})]),
    boardSignedIn: () => !!bauth.currentUser,
    pauseLive, resumeLive, livePaused: () => livePaused,
    watchPending(cb, onErr) {
      // (3.5.0) من النسخة الحيّة لو شغّالة (صفر قراءات)، وإلا مستمع Firestore زي أول
      let un = null, dead = false;
      lqReady.then(lq => { if (!dead) un = lq ? lq.watch(cb, onErr) : fsWatchPending(cb, onErr); });
      return () => { dead = true; try { un?.(); } catch {} };
    },
    liveState: () => LQ?.state() || { mode: "fs", cfg: "", n: -1 },
    /** (3.5.0) دخول أداة صحة: نطلب من البوت توكن لنفس الموظف (عن طريق Realtime Database) — يرجّع { token, url } أو null */
    async toolToken(devId) {
      const lq = await lqReady, uid = auth.currentUser?.uid; if (!lq || !uid || !/^[A-Za-z0-9_-]{6,40}$/.test(devId || "")) return null;
      const { RT, rdb } = lq.raw();
      await RT.set(RT.ref(rdb, `tokreq/${uid}/${devId}`), { at: RT.serverTimestamp(), v: LQ_VERSION });
      return new Promise(res => {
        const t = setTimeout(() => { un(); res(null); }, 20000);
        const un = RT.onValue(RT.ref(rdb, `tok/${uid}/${devId}`), x => { const v = x.val(); if (v?.t) { clearTimeout(t); un(); res({ token: v.t, url: lq.raw().url }); } }, () => { clearTimeout(t); res(null); });
      });
    },
    // (20/12) type = "all": كل الأنواع في طلب واحد (in) — نفس الفهرس ونفس عدد القراءات (n مستند)
    async loadDone(branch, type, cursor, n = 30) {
      const head = t => [FS.where("status", "==", "done"), FS.where("branch", "==", branch), t];
      const ty = type === "all" ? FS.where("type", "in", TYPES.map(t => t.id)) : FS.where("type", "==", type);
      const cons = [...head(ty), FS.orderBy("doneAt", "desc"), FS.limit(n)];
      if (cursor) cons.splice(4, 0, FS.startAfter(cursor));
      try {
        const s = await FS.getDocs(FS.query(col, ...cons));
        return { items: s.docs.map(toObj), cursor: s.docs[s.docs.length - 1] || null, more: s.docs.length === n };
      } catch (e) {
        if (type !== "all" || cursor || e?.code !== "failed-precondition") throw e;
        // احتياط: لو القاعدة ما قبلت الطلب المجمّع → طلب صغير لكل نوع (نفس مجموع القراءات) ونرتبها هنا
        console.warn("loadDone all → per type", e.message);
        const k = Math.ceil(n / TYPES.length);
        const parts = await Promise.all(TYPES.map(t => FS.getDocs(FS.query(col, ...head(FS.where("type", "==", t.id)), FS.orderBy("doneAt", "desc"), FS.limit(k)))));
        return { items: parts.flatMap(x => x.docs.map(toObj)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)), cursor: null, more: false };
      }
    },
    // بحث في كل الفروع وكل الأنواع (حتى المرفوع القديم): هوية / جوال / رقم طلب = بحث دقيق في قاعدة البيانات
    async searchAll(q) {
      const t = latinDigits(String(q || "")).trim().toUpperCase().replace(/\s+/g, "");
      const tries = [];
      if (/^[12]\d{9}$/.test(t)) tries.push(["idNumber", t], ["companionId", t]);
      else if (/^0?5\d{8}$/.test(t)) tries.push(["phone", normPhone(t)]);
      else if (/^SB-?[A-Z0-9]{5}$/.test(t) || (/^[A-Z0-9]{5}$/.test(t) && /\d/.test(t))) tries.push(["ref", "SB-" + t.replace(/^SB-?/, "")]);   // (11/11) رقم طلب كله حروف (SB-MJWXY) بعد
      const out = new Map();
      for (const [f, v] of tries) { const sn = await FS.getDocs(FS.query(col, FS.where(f, "==", v), FS.limit(25))); sn.docs.forEach(d => out.set(d.id, toObj(d))); }
      // (11/11) بالاسم في كل الفروع (بداية الاسم — قاعدة البيانات ما تبحث وسط الكلام): أثير سطام → أثير سطام التبيتي
      const nm = String(q || "").trim().replace(/\s+/g, " ");
      if (!tries.length && nm.length >= 4 && !/\d/.test(nm)) {
        const vars = [...new Set([nm, nm.replace(/^[أإآ]/, "ا"), nm.replace(/^ا/, "أ")])].slice(0, 2);
        for (const v of vars) { const sn = await FS.getDocs(FS.query(col, FS.where("patientName", ">=", v), FS.where("patientName", "<=", v + "\uf8ff"), FS.limit(20))); sn.docs.forEach(d => out.set(d.id, toObj(d))); }
      }
      return [...out.values()];
    },
    async countDoneToday(branch, type) {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      const cnt = async t => (await FS.getCountFromServer(FS.query(col, FS.where("status", "==", "done"), FS.where("branch", "==", branch), t, FS.where("doneAt", ">=", FS.Timestamp.fromDate(d0))))).data().count;
      if (type !== "all") return cnt(FS.where("type", "==", type));
      try { return await cnt(FS.where("type", "in", TYPES.map(t => t.id))); }
      catch (e) { if (e?.code !== "failed-precondition") throw e; return (await Promise.all(TYPES.map(t => cnt(FS.where("type", "==", t.id))))).reduce((a, b) => a + b, 0); }
    },
    markDone: (id, by, extra = {}) => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (cur.exists() && cur.data().status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.data().doneBy, doneAt: cur.data().doneAt?.toMillis?.() || 0 });
      // «تم الرفع» ينقبل دايم حتى لو القفل صار عند جهاز ثاني: الموظف رفعه فعلاً في صحة، ورفضه يخلّي الثاني يرفعه مرة ثانية.
      // الجهاز الثاني يجيه تنبيه «تم رفعه مسبقاً» على طول. ونفك القفل بنفس الكتابة
      tx.update(ref, { ...extra, status: "done", doneAt: FS.serverTimestamp(), doneBy: by, openedBy: "", openedAt: null });   // رقم PSL مع «تم الرفع» بكتابة وحدة (كان كتابتين → الطلب يرجع ثانيتين)
    }).then(r => { try { LQ?.local(id, null); } catch {} return r; }),
    // حالة طلب واحد من قاعدة البيانات نفسها (قراءة وحدة)
    async getStatus(id, server) { const d = await (server ? FS.getDocFromServer : FS.getDoc)(FS.doc(col, id)); if (!d.exists()) return null; const x = d.data(); return { status: x.status, doneBy: x.doneBy || "", doneAt: x.doneAt?.toMillis?.() || 0, ref: x.ref || "", patientName: x.patientName || "", reopenN: x.reopenN || 0 }; },
    claim: (id, by) => lqLocal(FS.updateDoc(FS.doc(col, id), { openedBy: by, openedAt: FS.serverTimestamp() }), id, () => ({ openedBy: by, openedAt: Date.now() })),
    // قفل المراجع: جهاز واحد بس. معاملة (transaction) → لو جهازين ضغطوا بنفس اللحظة واحد بس ياخذه.
    // now() = وقت السيرفر التقريبي (من اللوحة) — عشان ساعة جهاز غلط ما تفك قفل غيره بدري
    lock: (id, tag, lockMs, now = Date.now) => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (!cur.exists()) throw Object.assign(new Error("gone"), { code: "gone" });
      const x = cur.data();
      if (x.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy, doneAt: x.doneAt?.toMillis?.() || 0 });
      const at = x.openedAt?.toMillis?.() || 0;
      if (x.openedBy && x.openedBy !== tag && at && now() - at < lockMs) throw Object.assign(new Error("locked"), { code: "locked", by: x.openedBy, at });
      tx.update(ref, { openedBy: tag, openedAt: FS.serverTimestamp() });
    }).then(r => { try { LQ?.local(id, { openedBy: tag, openedAt: Date.now() }); } catch {} return r; }),
    // فك القفل — بس لو للحين حقي (لو انتهى وأخذه جهاز ثاني ما نلمسه)
    unlock: (id, tag) => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (cur.exists() && cur.data().openedBy === tag) { tx.update(ref, { openedBy: "", openedAt: null }); return true; }
      return false;
    }).then(r => { try { if (r) LQ?.local(id, { openedBy: "", openedAt: null }); } catch {} return r; }),
    undoDone: id => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (cur.data()?.status !== "done") return;
      // reopenN: عدّاد «رجع للانتظار» — الأداة تعرف إن الطلب رجع فعلاً (مو قائمة قديمة) وتعرضه من جديد
      tx.update(ref, { status: "pending", doneAt: null, doneBy: null, reopenN: FS.increment(1) });
    }),
    // تعليق/إرجاع داخل معاملة: لو موظف ثاني رفعه بنفس اللحظة ما نرجّعه للانتظار (يمنع الرفع مرتين)
    markHeld: (id, reason, note, by) => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (cur.data()?.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.data().doneBy });
      tx.update(ref, { status: "held", holdReason: reason, holdNote: note || "", heldAt: FS.serverTimestamp(), heldBy: by });
    }).then(r => { try { LQ?.local(id, { status: "held", holdReason: reason, holdNote: note || "", heldAt: Date.now(), heldBy: by }); } catch {} return r; }),
    unhold: id => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (cur.data()?.status !== "held") return;
      tx.update(ref, { status: "pending", holdReason: null, holdNote: null, heldAt: null, heldBy: null }); return true;
    }).then(r => { try { if (r) LQ?.local(id, { status: "pending", holdReason: null, holdNote: null, heldAt: null, heldBy: null }); } catch {} return r; }),
    /* (15/12) المهملات: طلبات مو لنا (إجازة من مستشفى ثاني/مكرر/غلط). تطلع من القائمة المباشرة (صفر قراءات)،
       ما ينرسل للمراجع شي، والبوت يمسحها بعد 15 يوم. المرفوع ما ينقل للمهملات */
    markTrash: (id, reason, note, by) => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (!cur.exists()) throw Object.assign(new Error("gone"), { code: "gone" });
      if (cur.data().status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.data().doneBy });
      tx.update(ref, { status: "trash", trashReason: reason, trashNote: note || "", trashAt: FS.serverTimestamp(), trashBy: by || "", openedBy: "", openedAt: null });
    }).then(r => { try { LQ?.local(id, null); } catch {} return r; }),
    untrash: id => FS.runTransaction(db, async tx => {
      const ref = FS.doc(col, id), cur = await tx.get(ref);
      if (cur.data()?.status !== "trash") return false;
      tx.update(ref, { status: "pending", trashReason: null, trashNote: null, trashAt: null, trashBy: null, holdReason: null, holdNote: null, heldAt: null, heldBy: null });
      return true;
    }),
    // تتحمّل بس لما الموظف يفتح تبويب المهملات (قراءة لكل طلب فيها — عادة قليلة)
    async loadTrash() {
      const s = await FS.getDocs(FS.query(col, FS.where("status", "==", "trash")));
      return s.docs.map(d => ({ ...toObj(d), trashAt: d.data().trashAt?.toMillis?.() ?? Date.now() })).sort((a, b) => b.trashAt - a.trashAt);
    },
    update: (id, patch) => lqLocal(FS.updateDoc(FS.doc(col, id), patch), id, () => (Object.values(patch).every(v => v === null || ["string", "number", "boolean"].includes(typeof v)) ? (["done", "trash"].includes(patch.status) ? null : patch) : {})),
    async imageUrl(path) {
      if (String(path).startsWith("fs:")) {
        const d = await FS.getDoc(FS.doc(db, "imageData", path.slice(3)));
        if (!d.exists()) throw Object.assign(new Error("image_deleted"), { code: "image_deleted" });
        return d.data().data;
      }
      return ST.getDownloadURL(ST.ref(st, path));
    },
    /* --- رسالة واتساب للمراجع من اللوحة (نص + ملف) — البوت يرسلها من رقمه ويمسح الملف بعدها --- */
    async sendWa(data) {
      const ref = FS.doc(FS.collection(db, "outbox"));
      await FS.setDoc(ref, { ...data, sendStatus: "queued", at: FS.serverTimestamp() });
      return ref.id;
    },
    watchWa(id, cb) { return LIVE(FS.doc(db, "outbox", id), d => cb(d.exists() ? d.data() : null), e => cb({ sendStatus: "failed", sendError: e.code || e.message })); },
    /* --- ملفات الفريق: من اللوحة لأنس/ماجد، ومن جوالهم للوحة. الملف يتقسّم أجزاء (كل جزء أقل من حد المستند) --- */
    async sendTeam({ to, text, by, file }, onProgress) {
      const ref = FS.doc(FS.collection(db, "teamFiles")), parts = file ? splitB64(file.b64) : [];
      for (let i = 0; i < parts.length; i++) { await FS.setDoc(FS.doc(db, "teamFiles", ref.id, "parts", String(i)), { d: parts[i] }); onProgress?.((i + 1) / (parts.length + 1)); }
      await FS.setDoc(ref, { dir: "out", to, text: text || "", by: by || "", parts: parts.length, ...(file ? { name: file.name, mime: file.mime, size: file.size } : {}), sendStatus: "queued", at: FS.serverTimestamp() });
      onProgress?.(1);
      return ref.id;
    },
    watchTeam(id, cb) { return LIVE(FS.doc(db, "teamFiles", id), d => cb(d.exists() ? d.data() : null), e => cb({ sendStatus: "failed", sendError: e.code || e.message })); },
    watchTeamInbox(cb) {
      return LIVE(FS.query(FS.collection(db, "teamFiles"), FS.where("dir", "==", "in")),
        s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at?.toMillis?.() ?? d.data().at ?? 0 })).sort((a, b) => b.at - a.at)), e => console.warn("inbox", e?.code || e));
    },
    async getTeamFile(x, onProgress) {
      const out = [];
      for (let i = 0; i < (x.parts || 0); i++) { const d = await FS.getDoc(FS.doc(db, "teamFiles", x.id, "parts", String(i))); if (!d.exists()) throw new Error("جزء من الملف ناقص"); out.push(d.data().d); onProgress?.((i + 1) / x.parts); }
      return b64ToBlob(out.join(""), x.mime);
    },
    async deleteTeamFile(x) {
      for (let i = 0; i < (x.parts || 0); i++) await FS.deleteDoc(FS.doc(db, "teamFiles", x.id, "parts", String(i))).catch(() => {});
      await FS.deleteDoc(FS.doc(db, "teamFiles", x.id));
    },
    /* --- طلبات التعديل (الموظف ← بوت الواتساب ← المريض) --- */
    newFixId: () => FS.doc(FS.collection(db, "fixes")).id,
    async createFix(req, data, id) {
      const ref = id ? FS.doc(db, "fixes", id) : FS.doc(FS.collection(db, "fixes"));
      // داخل معاملة: لو موظف ثاني (حتى بنفس الحساب) أرسل تعديل أو رفعه بنفس اللحظة → ما نرسل مرتين
      await FS.runTransaction(db, async tx => {
        const rr = FS.doc(col, req.id), cur = (await tx.get(rr)).data() || {};
        if (cur.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.doneBy });
        if (cur.status === "held" && cur.fixToken) throw Object.assign(new Error("already_fixing"), { code: "already_fixing", by: cur.heldBy, at: cur.heldAt?.toMillis?.() || null });
        tx.set(ref, { ...data, reqId: req.id, ref: req.ref || "", name: req.patientName || "", phone: req.phone || "", type: req.type, status: "open", createdAt: FS.serverTimestamp() });
        tx.update(rr, { status: "held", holdReason: "data", holdNote: data.note || "بانتظار تعديل المريض", heldAt: FS.serverTimestamp(), heldBy: data.by || "", fixToken: ref.id, fixAt: FS.serverTimestamp() });
      });
      return ref.id;
    },
    watchFix(id, cb) { return LIVE(FS.doc(db, "fixes", id), d => cb(d.exists() ? { id: d.id, ...d.data() } : null), () => cb(null)); },
    // (6/12 تجربة) استفسارات واتساب على طلبات: آخر ٣ أيام (فلترة «مرفوع من ٨ ساعات» في اللوحة)
    // (10/12) توفير قراءات: الاستفسارات تتحمّل مرة وحدة لما الموظف يضغط «💬 الاستفسارات» — كانت مراقبة مباشرة في كل لوحة مفتوحة
    // (كل تعديل على أي طلب فيه استفسار = قراءة عند كل لوحة) وهي من أسباب خلوص حد القراءات من ٧/١٢
    async loadInquiries() {
      const s = await FS.getDocs(FS.query(col, FS.where("inquiryAt", ">=", FS.Timestamp.fromMillis(Date.now() - 3 * 864e5))));
      return s.docs.map(d => { const o = toObj(d), x = d.data(); return { ...o, inquiryAt: x.inquiryAt?.toMillis?.() || 0, doctorRemindedAt: x.doctorRemindedAt?.toMillis?.() || 0, inqHandledAt: x.inqHandledAt?.toMillis?.() || 0 }; });
    },
    /* (2.25.0) صحة من كمبيوتر البيت (?checker=on): طلبات البوت → الأداة → النتيجة */
    watchSehaChecks(cb) { return LIVE(FS.query(FS.collection(db, "sehaCheck"), FS.where("status", "==", "queued")), s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at?.toMillis?.() || 0 }))), e => console.warn("sehaCheck", e)); },
    claimSehaCheck: id => FS.runTransaction(db, async tx => {
      const r = FS.doc(db, "sehaCheck", id), d = await tx.get(r);
      if (!d.exists() || d.data().status !== "queued") return false;
      tx.update(r, { status: "working", startedAt: FS.serverTimestamp() }); return true;
    }),
    finishSehaCheck: (id, patch) => FS.updateDoc(FS.doc(db, "sehaCheck", id), { ...patch, doneAt: FS.serverTimestamp() }),
    sehaHeartbeat: p => FS.setDoc(FS.doc(db, "sehaAlive", "home"), { ...p, at: FS.serverTimestamp() }),
    watchAnsweredFixes(cb) { return LIVE(FS.query(FS.collection(db, "fixes"), FS.where("status", "==", "answered")), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), e => console.warn("fixes", e)); },
    applyFix: (fixId, patch, by) => FS.runTransaction(db, async tx => {
      const fr = FS.doc(db, "fixes", fixId), f = await tx.get(fr);
      if (!f.exists() || f.data().status !== "answered") return false;      // موظف ثاني طبّقه
      const rr = FS.doc(col, f.data().reqId), r = await tx.get(rr);
      if (r.exists() && r.data().status !== "done") tx.update(rr, { ...patch, status: "pending", holdReason: null, holdNote: null, heldAt: null, heldBy: null });
      tx.update(fr, { status: "applied", appliedAt: FS.serverTimestamp(), appliedBy: by || "" });
      return true;
    }),
    cancelFix: id => FS.updateDoc(FS.doc(db, "fixes", id), { status: "cancelled" }),
    markFixManual: id => FS.updateDoc(FS.doc(db, "fixes", id), { sendStatus: "manual" }),
    watchBot(cb) {
      const conv = x => x && { ...x, lastSeen: x.lastSeen?.toMillis?.() ?? x.lastSeen ?? 0, lastTest: x.lastTest ? { ...x.lastTest, at: x.lastTest.at?.toMillis?.() ?? x.lastTest.at ?? 0 } : null };
      const fsOn = () => LIVE(FS.doc(db, "bot", "status"), d => cb(conv(d.exists() ? d.data() : null)), e => console.warn("bot", e));
      let un = null, dead = false, offs = [];
      lqReady.then(lq => {
        if (dead) return;
        if (!lq) { un = fsOn(); return; }
        const sync = () => { const live = lq.mode() === "rtdb"; if (live && un) { un(); un = null; } else if (!live && !un && lq.mode()) un = fsOn(); };
        offs.push(lq.onMode(sync), lq.watchBot((b, hb) => { if (lq.mode() === "rtdb" && b) cb(conv({ ...b, lastSeen: hb || b.lastSeen })); }));
        sync();
      });
      return () => { dead = true; try { un?.(); } catch {} offs.forEach(f => { try { f(); } catch {} }); };
    },
    botLogout: () => FS.setDoc(FS.doc(db, "bot", "control"), { cmd: "logout", at: FS.serverTimestamp() }),
    async getDoctorPhones() { const d = await FS.getDoc(FS.doc(db, "bot", "doctors")); return d.exists() ? (d.data().phones || {}) : {}; },
    async exportAll() { const s = await FS.getDocs(col); return s.docs.map(toObj).sort((a, b) => a.createdAt - b.createdAt); },
    /* --- جداول الأطباء (مستند واحد لكل فرع) --- */
    watchBoard(cb, onErr) { return LIVE(FS.doc(bdb, "board", "bawadi"), d => cb(d.exists() ? d.data() : null), onErr); },
    // التعديل داخل معاملة على آخر نسخة (لو جهازين عدّلوا بنفس اللحظة ما يضيع تعديل أحد)
    // كل تعديل: النسخة الحالية تنحفظ كـ«نسخة سابقة» (وحدة بس — اللي قبلها تنمسح)
    saveBoard: (mutate, by, what) => FS.runTransaction(bdb, async tx => {
      const ref = FS.doc(bdb, "board", "bawadi"), prevRef = FS.doc(bdb, "board", "bawadi_prev"), cur = (await tx.get(ref)).data() || null;
      const next = mutate(cur ? structuredClone(cur) : null);
      next.log = [{ at: Date.now(), by: by || "", what: what || "" }, ...(cur?.log || [])].slice(0, 60);
      next.updatedAt = Date.now(); next.updatedBy = by || "";
      if (cur?.departments?.length) tx.set(prevRef, { ...cur, savedAt: Date.now(), replacedBy: what || "" });
      tx.set(ref, next);
    }),
    async getBoardPrev() { const d = await FS.getDoc(FS.doc(bdb, "board", "bawadi_prev")); return d.exists() ? d.data() : null; },
    // حالات اليوم من قروب الاستقبال (يكتبها البوت) + اقتراحات التغييرات الدائمة
    watchToday(cb) { return LIVE(FS.doc(bdb, "board", "bawadi_today"), d => cb(d.exists() ? d.data() : null), e => console.warn("today", e)); },
    watchInbox(cb) { return LIVE(FS.doc(bdb, "board", "bawadi_inbox"), d => cb(d.exists() ? (d.data().items || []) : []), e => console.warn("inbox", e)); },
    dropInbox: id => FS.runTransaction(bdb, async tx => { const r = FS.doc(bdb, "board", "bawadi_inbox"), cur = (await tx.get(r)).data() || { items: [] }; tx.set(r, { items: (cur.items || []).filter(x => x.id !== id), at: Date.now() }); }),
    // رجوع للنسخة السابقة (والحالية تصير هي السابقة — فتقدر ترجع لها لو غيّرت رأيك)
    restoreBoard: by => FS.runTransaction(bdb, async tx => {
      const ref = FS.doc(bdb, "board", "bawadi"), prevRef = FS.doc(bdb, "board", "bawadi_prev");
      const cur = (await tx.get(ref)).data(), prev = (await tx.get(prevRef)).data();
      if (!prev?.departments?.length) throw Object.assign(new Error("no_prev"), { code: "no_prev" });
      const { savedAt, replacedBy, ...p } = prev;
      p.log = [{ at: Date.now(), by: by || "", what: "رجّع النسخة السابقة" }, ...(cur?.log || [])].slice(0, 60);
      p.updatedAt = Date.now(); p.updatedBy = by || "";
      tx.set(ref, p);
      if (cur?.departments?.length) tx.set(prevRef, { ...cur, savedAt: Date.now(), replacedBy: "رجوع للنسخة السابقة" });
    }),
    botTest: phone => FS.setDoc(FS.doc(db, "bot", "control"), { cmd: "test", phone, at: FS.serverTimestamp() }),
    saveDoctorPhones: (phones, names) => FS.setDoc(FS.doc(db, "bot", "doctors"), { phones, names, at: FS.serverTimestamp() }),
    // يحجز أول رقم جهاز فاضي (مستند بصمة ما ينكتب فوقه — نفس قواعد dupKeys بدون أي تعديل)
    async claimDeviceNo() {
      for (let n = 1; n < 200; n++) {
        const ref = FS.doc(db, "dupKeys", await devKey(n));
        try {
          await FS.runTransaction(db, async tx => {
            if ((await tx.get(ref)).exists()) throw Object.assign(new Error("taken"), { code: "taken" });
            tx.set(ref, { uid: auth.currentUser.uid, at: FS.serverTimestamp() });
          });
          return n;
        } catch (e) { if (e?.code !== "taken" && e?.code !== "permission-denied") throw e; }
      }
      return 0;
    },
    /* --- المراجع: متابعة الطلب + رقم البوت --- */
    async getTrack(key) { await api.ensureAnon(); const d = await FS.getDoc(FS.doc(db, "track", key)); return d.exists() ? (d.data().items || {}) : null; },
    async getBotWa() { try { const d = await FS.getDoc(FS.doc(db, "public", "bot")); return d.exists() ? String(d.data().wa || "") : ""; } catch { return ""; } },
    async getBotSeen() { try { const d = await FS.getDoc(FS.doc(db, "public", "bot")); return d.exists() ? (d.data().seen ?? null) : null; } catch { return null; } },
    async getFix(id) { await api.ensureAnon(); const d = await FS.getDoc(FS.doc(db, "fixes", id)); return d.exists() ? { id: d.id, ...d.data() } : null; },
    async answerFix(id, answer) { await api.ensureAnon(); await FS.updateDoc(FS.doc(db, "fixes", id), { status: "answered", answer, answeredAt: FS.serverTimestamp() }); },
    /* --- تنظيف الصور الشهري (للمسؤول) --- */
    ...(useStorage ? {} : {
      async oldImages(cutoffMs) {
        const active = await FS.getDocs(FS.query(col, FS.where("status", "in", ["pending", "held"])));
        const keep = new Set(active.docs.map(d => d.data().imagePath).filter(p => String(p).startsWith("fs:")).map(p => p.slice(3)));
        // صور تعديلات المرضى اللي لسى ما تطبّقت
        const fx = await FS.getDocs(FS.query(FS.collection(db, "fixes"), FS.where("status", "in", ["open", "answered"])));
        fx.docs.forEach(d => { const p = d.data().answer?.imagePath; if (String(p || "").startsWith("fs:")) keep.add(p.slice(3)); });
        const old = await FS.getDocs(FS.query(FS.collection(db, "images"), FS.where("createdAt", "<", FS.Timestamp.fromMillis(cutoffMs))));
        return old.docs.filter(d => !keep.has(d.id)).map(d => ({ id: d.id, size: d.data().size || 0 }));   // size = حجم الصورة (base64 أكبر بـ 1.37 تقريباً)
      },
      async cleanupImages(cutoffMs, onProgress) {
        const list = await api.oldImages(cutoffMs);
        // دفعات صغيرة: Firestore يرفض الدفعة لو مجموع حجم المستندات الممسوحة كبير («invalid-argument: Transaction too big»)
        let b = FS.writeBatch(db), n = 0, bytes = 0, done = 0;
        for (const im of list) {
          b.delete(FS.doc(db, "imageData", im.id)); b.delete(FS.doc(db, "images", im.id)); n += 2; bytes += (im.size || 300000) * 1.4; done++;
          if (n >= 60 || bytes > 4e6) { await b.commit(); b = FS.writeBatch(db); n = 0; bytes = 0; onProgress?.(done / list.length); }
        }
        if (n) await b.commit();
        onProgress?.(1);
        return list.length;
      },
    }),
  };
  return api;
}

/* ---------------------------- وضع تجريبي ---------------------------- */
function demoBackend() {
  const KEY = "saba_leave_demo_v2", bc = "BroadcastChannel" in window ? new BroadcastChannel(KEY) : null;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
  const save = list => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { console.warn("demo storage full", e); } bc?.postMessage("x"); fire(); };
  const FXKEY = KEY + "_fixes";
  const loadFx = () => { try { return JSON.parse(localStorage.getItem(FXKEY)) || []; } catch { return []; } };
  const saveFx = fx => { try { localStorage.setItem(FXKEY, JSON.stringify(fx)); } catch {} bc?.postMessage("x"); fire(); };
  const demoBot = () => { try { return localStorage.getItem("saba_demo_bot") === "1"; } catch { return false; } };
  let listeners = [];
  const fire = () => listeners.forEach(f => f());
  bc && (bc.onmessage = fire);
  window.addEventListener("storage", e => [KEY, KEY + "_fixes", KEY + "_board", KEY + "_today", KEY + "_inbox"].includes(e.key) && fire());

  if (!load()) save(seed());

  const api = {
    demo: true,
    ensureAnon: async () => "demo",
    warmup: async () => {},
    async extract(blob, type, onProgress) {
      await new Promise(r => setTimeout(r, 1100)); onProgress?.({ id_number: "1098765432", patient_name_ar: "محمد" });
      await new Promise(r => setTimeout(r, 1100));
      const d = DOCTORS[Math.floor(Math.random() * DOCTORS.length)];
      return { patient_name: "محمد عبدالله الغامدي", patient_name_ar: "محمد عبدالله الغامدي", patient_name_en: "MOHAMMED ABDULLAH ALGHAMDI",
        patient_file_no: "7400123", nationality: "Saudi Arabia", gender: "Male", mobile: "966551234567", reason: "Acute gastroenteritis",
        stamp_doctor_name: "Dr. " + d.en, stamp_doctor_id: d.id, document_kind: type === "companion" ? "companion_leave" : type === "attendance" ? "attendance" : "sick_leave",
        id_number: "1098765432", dob: "1991-03-14", leave_start: new Date().toISOString().slice(0, 10), leave_end: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10),
        leave_days: "3", visit_date: new Date().toISOString().slice(0, 10), doctor_name: "Dr. " + d.en, doctor_id: d.id,
        companion_name: type === "companion" ? "عبدالله سعيد الغامدي" : "", companion_id: type === "companion" ? "1022334455" : "", companion_dob: type === "companion" ? "1965-07-02" : "", relationship: type === "companion" ? "ابن" : "", quality: "good",
        ...(Math.random() < 0.4 ? { date_altered: "yes", date_alter_note: "تاريخ البداية مكتوب بالقلم فوق المطبوع (تجربة)" } : { date_altered: "no", date_alter_note: "" }) };
    },
    async uploadImage(blob, onProgress) {
      for (let i = 1; i <= 5; i++) { await new Promise(r => setTimeout(r, 120)); onProgress?.(i / 5); }
      const small = blob.type === "application/pdf" ? blob : await compressImage(blob, 900, 0.7);
      return await blobToDataURL(small);
    },
    async isDuplicate(key) { try { return !!key && JSON.parse(localStorage.getItem(KEY + "_dup") || "[]").includes(key); } catch { return false; } },
    async createRequest(data, key) {
      if (key && await api.isDuplicate(key)) throw Object.assign(new Error("duplicate"), { code: "duplicate" });
      const list = load() || []; const id = "d" + Date.now();
      list.push({ ...data, id, status: "pending", createdAt: Date.now() }); save(list);
      if (key) try { localStorage.setItem(KEY + "_dup", JSON.stringify([...JSON.parse(localStorage.getItem(KEY + "_dup") || "[]"), key].slice(-500))); } catch {}
      return id;
    },
    onAuth(cb) { const u = sessionStorage.getItem(KEY + "_u"); cb(u ? { uid: "demo", email: u, name: u.split("@")[0], role: "admin" } : null); api._authCb = cb; return () => {}; },
    async login(e) { sessionStorage.setItem(KEY + "_u", e || "staff@saba.sa"); api._authCb?.({ uid: "demo", email: e, name: (e || "staff").split("@")[0], role: "admin" }); },
    async logout() { sessionStorage.removeItem(KEY + "_u"); api._authCb?.(null); },
    watchPending(cb) {
      let known = null; const everSeen = new Set();
      const run = () => {
        const list = (load() || []).filter(x => x.status === "pending" || x.status === "held").sort((a, b) => a.createdAt - b.createdAt);
        const added = known ? list.filter(x => !everSeen.has(x.id)).map(x => x.id) : [];
        known = true; list.forEach(x => everSeen.add(x.id)); cb(list, added);
      };
      listeners.push(run); run();
      return () => listeners = listeners.filter(f => f !== run);
    },
    async loadDone(branch, type) {
      const items = (load() || []).filter(x => x.status === "done" && x.branch === branch && (type === "all" || x.type === type)).sort((a, b) => b.doneAt - a.doneAt);
      return { items, cursor: null, more: false };
    },
    async searchAll(q) {
      const t = String(q || "").toLowerCase();
      return (load() || []).filter(x => [x.idNumber, x.phone, x.ref, x.companionId].some(v => String(v || "").toLowerCase().includes(t)));
    },
    async countDoneToday(branch, type) {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      return (load() || []).filter(x => x.status === "done" && x.branch === branch && (type === "all" || x.type === type) && x.doneAt >= +d0).length;
    },
    async markDone(id, by, extra = {}) { const l = load(); const x = l.find(r => r.id === id); if (x?.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy, doneAt: x.doneAt }); if (x) Object.assign(x, extra, { status: "done", doneAt: Date.now(), doneBy: by }); save(l); },
    async getStatus(id) { const x = load().find(r => r.id === id); return x ? { status: x.status, doneBy: x.doneBy || "", doneAt: x.doneAt || 0, ref: x.ref || "", patientName: x.patientName || "" } : null; },
    async claim(id, by) { const l = load(); const x = l.find(r => r.id === id); if (x) { x.openedBy = by; x.openedAt = Date.now(); } save(l); },
    async lock(id, tag, lockMs) { const l = load(); const x = l.find(r => r.id === id); if (!x) throw Object.assign(new Error("gone"), { code: "gone" }); if (x.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy, doneAt: x.doneAt }); if (x.openedBy && x.openedBy !== tag && x.openedAt && Date.now() - x.openedAt < lockMs) throw Object.assign(new Error("locked"), { code: "locked", by: x.openedBy, at: x.openedAt }); x.openedBy = tag; x.openedAt = Date.now(); save(l); },
    async unlock(id, tag) { const l = load(); const x = l.find(r => r.id === id); if (x && x.openedBy === tag) { x.openedBy = ""; x.openedAt = null; save(l); } },
    async undoDone(id) { const l = load(); const x = l.find(r => r.id === id); if (x) { x.status = "pending"; x.doneAt = null; x.doneBy = null; x.reopenN = (x.reopenN || 0) + 1; } save(l); },
    async markHeld(id, reason, note, by) { const l = load(); const x = l.find(r => r.id === id); if (x?.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy }); if (x) Object.assign(x, { status: "held", holdReason: reason, holdNote: note || "", heldAt: Date.now(), heldBy: by }); save(l); },
    async unhold(id) { const l = load(); const x = l.find(r => r.id === id); if (x) Object.assign(x, { status: "pending", holdReason: null, holdNote: null, heldAt: null, heldBy: null }); save(l); },
    async markTrash(id, reason, note, by) { const l = load(); const x = l.find(r => r.id === id); if (x?.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: x.doneBy }); if (x) Object.assign(x, { status: "trash", trashReason: reason, trashNote: note || "", trashAt: Date.now(), trashBy: by || "", openedBy: "", openedAt: null }); save(l); },
    async untrash(id) { const l = load(); const x = l.find(r => r.id === id); if (x?.status !== "trash") return false; Object.assign(x, { status: "pending", trashReason: null, trashNote: null, trashAt: null, trashBy: null, holdReason: null, holdNote: null, heldAt: null, heldBy: null }); save(l); return true; },
    async loadTrash() { return (load() || []).filter(x => x.status === "trash").sort((a, b) => b.trashAt - a.trashAt); },
    async update(id, patch) { const l = load(); const x = l.find(r => r.id === id); if (x) Object.assign(x, patch); save(l); },
    imageUrl: async path => path,
    async sendWa(data) { const id = "wa" + Date.now(); api._wa = { ...data, sendStatus: "queued" }; setTimeout(() => { api._wa = { ...api._wa, sendStatus: "sent" }; }, 1500); return id; },
    watchWa(id, cb) { cb(api._wa); const t = setInterval(() => cb(api._wa), 500); return () => clearInterval(t); },
    async sendTeam(data, onProgress) { for (let i = 1; i <= 4; i++) { await new Promise(r => setTimeout(r, 150)); onProgress?.(i / 4); } const id = "tm" + Date.now(); api._tm = { ...data, file: undefined, sendStatus: "queued" }; setTimeout(() => { api._tm = { ...api._tm, sendStatus: "sent" }; }, 1500); return id; },
    watchTeam(id, cb) { cb(api._tm); const t = setInterval(() => cb(api._tm), 500); return () => clearInterval(t); },
    async benchScan(blob, type, onRow) {                                   // تجربة (بدون ذكاء حقيقي)
      const out = { id_number: "1012363006", patient_name_ar: "تجربة", start_printed_en: "04-11-2026", start_printed_ar: "04-11-2026", leave_start: "2026-04-11", leave_days: "1" };
      for (const v of ["full", "lean"]) await Promise.all(["a", "b"].map(async (m, i) => { const r = { model: "demo-" + m, variant: v }; onRow(r); await new Promise(x => setTimeout(x, 300 + i * 200)); if (v === "lean") { r.first = 0.2; r.idAt = 0.3; } r.total = 0.5 + i * 0.2; r.out = { ...out }; r.tok = "900/300/0"; onRow(r); }));
    },
    watchTeamInbox(cb) { const demo = [{ id: "in1", dir: "in", from: "anas", fromName: "أنس", name: "جدول الدوام.pdf", mime: "application/pdf", size: 182000, parts: 1, text: "جدول الأسبوع الجاي", at: Date.now() - 3600e3, exp: Date.now() + 6 * 864e5 }];
      api._inCb = cb; cb(api._inbox ||= demo); return () => { api._inCb = null; }; },
    async getTeamFile(x) { return new Blob(["ملف تجريبي: " + x.name], { type: "text/plain" }); },
    async deleteTeamFile(x) { api._inbox = (api._inbox || []).filter(y => y.id !== x.id); api._inCb?.(api._inbox); },
    // طلبات التعديل (تجريبي) — لتجربة البوت: localStorage.saba_demo_bot = "1"
    newFixId: () => Array.from({ length: 20 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 62)]).join(""),
    async createFix(req, data, id) {
      id ||= api.newFixId();
      const cur = load().find(r => r.id === req.id) || {};
      if (cur.status === "done") throw Object.assign(new Error("already_done"), { code: "already_done", by: cur.doneBy });
      if (cur.status === "held" && cur.fixToken) throw Object.assign(new Error("already_fixing"), { code: "already_fixing", by: cur.heldBy, at: cur.heldAt || null });
      const fx = loadFx(); fx.push({ ...data, id, reqId: req.id, ref: req.ref || "", name: req.patientName || "", phone: req.phone || "", type: req.type, status: "open", createdAt: Date.now() }); saveFx(fx);
      await api.update(req.id, { status: "held", holdReason: "data", holdNote: data.note || "بانتظار تعديل المريض", heldAt: Date.now(), heldBy: data.by || "", fixToken: id, fixAt: Date.now() });
      if (demoBot() && data.sendStatus === "queued") setTimeout(() => { const f = loadFx(); const x = f.find(y => y.id === id); if (x) { x.sendStatus = "sent"; x.sentAt = Date.now(); saveFx(f); } }, 1200);
      return id;
    },
    watchFix(id, cb) { const run = () => cb(loadFx().find(x => x.id === id) || null); listeners.push(run); run(); return () => { listeners = listeners.filter(f => f !== run); }; },
    async loadInquiries() { return (load() || []).filter(x => x.inquiryAt); },
    watchSehaChecks() { return () => {}; },
    async claimSehaCheck() { return false; },
    async finishSehaCheck() {},
    async sehaHeartbeat() {},
    watchAnsweredFixes(cb) { const run = () => cb(loadFx().filter(x => x.status === "answered")); listeners.push(run); run(); return () => {}; },
    async applyFix(fixId, patch, by) {
      const fx = loadFx(), f = fx.find(x => x.id === fixId); if (!f || f.status !== "answered") return false;
      const l = load(), r = l.find(x => x.id === f.reqId);
      if (r && r.status !== "done") Object.assign(r, patch, { status: "pending", holdReason: null, holdNote: null, heldAt: null, heldBy: null });
      Object.assign(f, { status: "applied", appliedAt: Date.now(), appliedBy: by }); localStorage.setItem(FXKEY, JSON.stringify(fx)); save(l); return true;
    },
    async cancelFix(id) { const fx = loadFx(); const f = fx.find(x => x.id === id); if (f) f.status = "cancelled"; saveFx(fx); },
    async markFixManual(id) { const fx = loadFx(); const f = fx.find(x => x.id === id); if (f) f.sendStatus = "manual"; saveFx(fx); },
    watchBot(cb) { const run = () => cb(demoBot() ? { state: "connected", me: "966500000000", lastSeen: Date.now(), lastTest: api._lastTest || null } : { lastTest: api._lastTest || null }); listeners.push(run); run(); return () => {}; },
    async botLogout() {},
    async getDoctorPhones() { try { return JSON.parse(localStorage.getItem(KEY + "_docph") || "{}"); } catch { return {}; } },
    async saveDoctorPhones(phones) { localStorage.setItem(KEY + "_docph", JSON.stringify(phones)); },
    async claimDeviceNo() { const n = (+localStorage.getItem(KEY + "_devs") || 0) + 1; localStorage.setItem(KEY + "_devs", n); return n; },
    async exportAll() { return load(); },
    watchBoard(cb) { const f = () => { try { cb(JSON.parse(localStorage.getItem(KEY + "_board") || "null")); } catch { cb(null); } }; listeners.push(f); f(); return () => { listeners = listeners.filter(x => x !== f); }; },
    async getBoardPrev() { return JSON.parse(localStorage.getItem(KEY + "_board_prev") || "null"); },
    watchToday(cb) { const f = () => { try { cb(JSON.parse(localStorage.getItem(KEY + "_today") || "null")); } catch { cb(null); } }; listeners.push(f); f(); return () => { listeners = listeners.filter(x => x !== f); }; },
    watchInbox(cb) { const f = () => { try { cb(JSON.parse(localStorage.getItem(KEY + "_inbox") || "[]")); } catch { cb([]); } }; listeners.push(f); f(); return () => { listeners = listeners.filter(x => x !== f); }; },
    async dropInbox(id) { const l = JSON.parse(localStorage.getItem(KEY + "_inbox") || "[]").filter(x => x.id !== id); localStorage.setItem(KEY + "_inbox", JSON.stringify(l)); fire(); },
    async restoreBoard(by) {
      const cur = JSON.parse(localStorage.getItem(KEY + "_board") || "null"), prev = JSON.parse(localStorage.getItem(KEY + "_board_prev") || "null");
      if (!prev) throw Object.assign(new Error("no_prev"), { code: "no_prev" });
      const { savedAt, replacedBy, ...p } = prev; p.log = [{ at: Date.now(), by, what: "رجّع النسخة السابقة" }, ...(cur?.log || [])].slice(0, 60);
      localStorage.setItem(KEY + "_board", JSON.stringify(p)); if (cur) localStorage.setItem(KEY + "_board_prev", JSON.stringify({ ...cur, savedAt: Date.now(), replacedBy: "رجوع للنسخة السابقة" })); fire();
    },
    async saveBoard(mutate, by, what) {
      const cur = JSON.parse(localStorage.getItem(KEY + "_board") || "null"), next = mutate(cur ? structuredClone(cur) : null);
      if (cur) localStorage.setItem(KEY + "_board_prev", JSON.stringify({ ...cur, savedAt: Date.now(), replacedBy: what || "" }));
      next.log = [{ at: Date.now(), by: by || "", what: what || "" }, ...(cur?.log || [])].slice(0, 60); next.updatedAt = Date.now(); next.updatedBy = by || "";
      localStorage.setItem(KEY + "_board", JSON.stringify(next)); fire(); bc?.postMessage(1);
    },
    async botTest(phone) { api._lastTest = { phone, ok: demoBot(), err: demoBot() ? "" : "البوت مو متصل بواتساب", at: Date.now() }; fire(); },
    async getTrack(key) {
      const items = {};
      for (const r of load() || []) if (await trackKey(r.idNumber, r.phone) === key)
        items[r.id] = { ref: r.ref, type: r.type, state: r.status === "done" && /^مكرر تلقائياً/.test(r.doneBy || "") ? "dup" : r.status, hold: r.status === "held" ? r.holdReason || "" : "", fix: r.status === "held" && r.fixToken ? r.fixToken : "", leaveStart: r.leaveStart || "", leaveEnd: r.leaveEnd || "", visitDate: r.visitDate || "", createdAt: r.createdAt, doneAt: r.doneAt || 0 };
      return Object.keys(items).length ? items : null;
    },
    async getBotWa() { return demoBot() ? "966500000000" : ""; },
    async getFix(id) { return loadFx().find(x => x.id === id) || null; },
    async answerFix(id, answer) { const fx = loadFx(); const f = fx.find(x => x.id === id); if (!f || f.status !== "open") throw Object.assign(new Error("closed"), { code: "permission-denied" }); Object.assign(f, { status: "answered", answer, answeredAt: Date.now() }); saveFx(fx); },
  };
  return api;
}

function demoDoc(name, id, docName, kind) {
  const c = document.createElement("canvas"); c.width = 620; c.height = 820;
  const g = c.getContext("2d");
  g.fillStyle = "#fbfcfd"; g.fillRect(0, 0, 620, 820);
  g.fillStyle = "#0082D4"; g.fillRect(0, 0, 620, 90);
  g.fillStyle = "#fff"; g.font = "bold 30px sans-serif"; g.textAlign = "center"; g.fillText(kind, 310, 56);
  g.fillStyle = "#003765"; g.textAlign = "right"; g.font = "22px sans-serif";
  const rows = [["اسم المريض", name], ["رقم الهوية", id], ["الطبيب المعالج", docName], ["تاريخ الإصدار", new Date().toLocaleDateString("en-GB")]];
  rows.forEach(([k, v], i) => { g.fillStyle = "#6b8299"; g.fillText(k, 580, 160 + i * 90); g.fillStyle = "#003765"; g.font = "bold 24px sans-serif"; g.fillText(v, 580, 195 + i * 90); g.font = "22px sans-serif"; });
  g.strokeStyle = "#cfe3f1"; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(40, 560 + i * 26); g.lineTo(580, 560 + i * 26); g.stroke(); }
  g.save(); g.translate(310, 470); g.rotate(-0.5); g.fillStyle = "rgba(0,130,212,.12)"; g.font = "bold 64px sans-serif"; g.textAlign = "center"; g.fillText("نموذج تجريبي", 0, 0); g.restore();
  return c.toDataURL("image/jpeg", 0.6);
}
function seed() {
  const people = [
    ["سعد خالد الحربي", "1087654321", "rasha-waziri", "sick", 34],
    ["Fatimah Ali Hassan", "2456789012", "ehab-metwally", "sick", 21],
    ["نورة عبدالرحمن القحطاني", "1122334455", "nashwa-saqqa", "companion", 15],
    ["عمر سالم باوزير", "1099887766", "", "sick", 9],
    ["Ahmed Youssef Mahmoud", "2387766554", "elham-shaheen", "attendance", 6],
    ["ريم فهد العتيبي", "1144556677", "khaled-allam", "attendance", 3],
    ["ماجد حسن الزهراني", "1066554433", "sara-shoreiji", "sick", 2],
    ["هند محمد الشهري", "1033221100", "rami-kilany", "sick", 300],
    ["Yasser Kamal", "2211009988", "wafaa-mohamed", "sick", 200],
  ];
  return people.map(([n, id, did, type, mins], i) => {
    const d = doctorById(did);
    const docName = d ? (n.match(/[a-z]/i) ? "Dr. " + d.en : "د. " + d.ar) : "د. أكرم الشرقاوي";
    const done = i >= 7;
    const t = Date.now() - mins * 60000;
    const today = isoToDmy(new Date(t).toISOString());
    return { id: "seed" + i, ref: "SB-" + (48210 + i), type, patientName: n, idNumber: id, dob: "14/03/1990", phone: "05" + String(51234567 + i * 1111),
      leaveStart: type === "attendance" ? "" : today, leaveEnd: type === "attendance" ? "" : today, leaveDays: type === "attendance" ? "" : "1",
      visitDate: type === "attendance" ? today : "", doctorName: docName, doctorId: did || "", branch: d ? d.branch : DEFAULT_BRANCH,
      companionName: type === "companion" ? "فهد عبدالرحمن القحطاني" : "", companionId: type === "companion" ? "1011223344" : "", companionDob: type === "companion" ? "02/07/1985" : "", relationship: type === "companion" ? "زوج" : "",
      ...(i === 3 ? { holdReason: "license", holdNote: "الطبيب غير مسجل في أي فرع", heldAt: t + 120000, heldBy: "anas" } : {}),
      imagePath: demoDoc(n, id, docName, typeName(type)), status: done ? "done" : i === 3 ? "held" : "pending", createdAt: t, doneAt: done ? t + 600000 : null, doneBy: done ? "anas" : null, aiFilled: true };
  });
}
