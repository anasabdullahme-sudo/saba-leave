// (2.20.0) خانة لكل قروب في Railway Variables: وش المسموح للبوت يسويه فيه. أي شي برا القائمة يرفضه حتى لو الذكاء فهمه.
//   GROUP_INFO        قروب الإنفورميشن (الاستقبال)   schedule            = يطبّق تغييرات الجدول (دوام، وقف، موجود، إجازة، زحمة، طبيب جديد…)
//   GROUP_COMPLAINTS  قروب الشكاوي                  licenses,manasa     = التراخيص + «منصه» (التحضير «prepare» انلغى 16/12)
//                                                    (ممكن تضيف: apply = يطبّق الجدول على طول، complaints/tasks/summary = الشكاوي والمهام وملخص الخميس)
//   GROUP_ECG         قروب ECG                       collect,alerts      = يجمع الصور + تنبيه «صورة بدون رقم»
//   PATIENT_DM        خاص المراجعين                 inquiries           = متابعة طلبات الإجازات
// الكتابة: كلمات بفواصل، مثلاً GROUP_COMPLAINTS=prepare,licenses — و all = كل شي، و off = ولا شي
// (3.9.2) manasa = يرد في قروب الشكاوي على «منصه» (هوية/جوال + «منصه» أو «صحتي») بحالة الطلب
const DEF = { GROUP_INFO: "schedule", GROUP_COMPLAINTS: "licenses,manasa", GROUP_ECG: "collect,alerts", PATIENT_DM: "inquiries" };
// (16/12) أنس ألغى «تغييرات محضّرة من قروب الشكاوي» — تزعجه بدون فايدة. موقّفة حتى لو الخانة في Railway فيها prepare
const OFF = { GROUP_COMPLAINTS: ["prepare"] };
export function can(group, what) {
  if (OFF[group]?.includes(what)) return false;
  const v = String(process.env[group] ?? DEF[group] ?? "").toLowerCase().split(/[,\s،]+/).map(s => s.trim()).filter(Boolean);
  if (v.includes("off")) return false;
  return v.includes("all") || v.includes(what);
}
export const permsText = () => Object.keys(DEF).map(k => `${k}=${process.env[k] ?? DEF[k]}${process.env[k] == null ? " (الافتراضي)" : ""}`).join("\n");
