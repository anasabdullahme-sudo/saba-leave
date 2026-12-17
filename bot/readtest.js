// (3.5.0) اختبار: هل Claude يقرا تقارير الإجازات بنفس دقة وسرعة Gemini؟ (ما يغيّر شي في الموقع — اختبار بس)
// أنس يكتب «جرب قراءة Claude» → ناخذ آخر الطلبات المرفوعة (بياناتها راجعها الموظف = الجواب الصح)،
// نقرا صورة كل طلب بالاثنين، ونقارن الخانات بالمحفوظ. النتيجة لأنس بسطرين + تفاصيل لـ Claude (بدون بيانات مرضى).
import { ai } from "./ai.js";
import { runCtx } from "./clock.js";

export const READTEST_RE = /^(جرب|جرّب|اختبر)\s+(قراء[ةه])\s+(claude|كلود)\s*$/i;
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const nName = s => latin(s).replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
const nDate = s => { const m = /(\d{1,4})\D+(\d{1,2})\D+(\d{1,4})/.exec(latin(s)); if (!m) return ""; const [a, b, c] = [m[1], m[2], m[3]]; const y = a.length === 4 ? a : c.length === 4 ? c : "20" + c.slice(-2), d = a.length === 4 ? c : a; return `${String(+d).padStart(2, "0")}/${String(+b).padStart(2, "0")}/${y}`; };
const SCHEMA = { type: "OBJECT", properties: { patient_name: { type: "STRING" }, id_number: { type: "STRING" }, leave_start: { type: "STRING" }, leave_end: { type: "STRING" }, visit_date: { type: "STRING" }, doctor_name: { type: "STRING" } }, required: ["patient_name", "id_number"] };
const PROMPT = "هذي صورة تقرير إجازة مرضية / مرافق / مشهد حضور من عيادة. استخرج: اسم المريض بالعربي كما هو مكتوب (patient_name)، رقم الهوية أو الإقامة ١٠ أرقام (id_number)، بداية الإجازة ونهايتها بصيغة DD/MM/YYYY ميلادي (leave_start, leave_end)، تاريخ الزيارة (visit_date)، واسم الطبيب المعالج (doctor_name). الخانة اللي مو موجودة خلّها فاضية — لا تخمّن.";

/** الخانات اللي تطابقت (دالة صافية للاختبار) */
export function score(out, want) {
  const r = {};
  if (want.idNumber) r.id = latin(out?.id_number).replace(/\D/g, "") === String(want.idNumber);
  if (want.patientName) { const a = nName(out?.patient_name).split(" "), b = nName(want.patientName).split(" "); r.name = a.length >= 2 && a[0] === b[0] && (a.at(-1) === b.at(-1) || b.includes(a.at(-1)) || a.includes(b.at(-1))); }
  if (want.leaveStart) r.start = nDate(out?.leave_start) === nDate(want.leaveStart);
  if (want.leaveEnd) r.end = nDate(out?.leave_end) === nDate(want.leaveEnd);
  if (want.visitDate && !want.leaveStart) r.visit = nDate(out?.visit_date) === nDate(want.visitDate);
  return r;
}
let busy = false;
export async function runReadTest({ db, log, requests, say, n = 12, read = ai }) {
  if (busy) return say("الاختبار شغّال الحين — أعطيك النتيجة لما يخلص.");
  busy = true;
  try {
    const list = requests.filter(([, x]) => x.status === "done" && /^fs:/.test(x.imagePath || "") && x.idNumber && !/^مكرر تلقائياً/.test(x.doneBy || ""))
      .sort((a, b) => (b[1].doneAt?.toMillis?.() || 0) - (a[1].doneAt?.toMillis?.() || 0)).slice(0, n);
    if (list.length < 3) return say("ما لقيت طلبات مرفوعة كفاية فيها صور عشان أجرب.");
    await say(`أجرب قراءة ${list.length} تقرير بـ Claude وبـ Gemini وأقارن بالبيانات اللي راجعها الموظف… (دقيقتين تقريباً)`);
    const R = { claude: { ok: 0, tot: 0, ms: 0, runs: 0, fail: 0, f: {} }, gemini: { ok: 0, tot: 0, ms: 0, runs: 0, fail: 0, f: {} } };
    for (const [, x] of list) {
      let url = "";
      try { url = (await db.doc("imageData/" + x.imagePath.slice(3)).get()).data()?.data || ""; } catch (e) { log.warn({ err: String(e?.message || e) }, "اختبار القراءة: الصورة"); }
      const m = /^data:(image\/jpeg|image\/png|application\/pdf);base64,(.+)$/s.exec(url); if (!m) continue;
      for (const p of ["claude", "gemini"]) {
        const t0 = Date.now();
        const out = await runCtx.run({ provider: p }, () => read({ parts: [{ text: PROMPT }, { inlineData: { mimeType: m[1], data: m[2] } }], schema: SCHEMA, temp: 0, maxTokens: 700, timeout: 45000, label: "اختبار قراءة" })).catch(() => null);
        const r = R[p]; if (!out) { r.fail++; continue; }
        r.runs++; r.ms += Date.now() - t0;
        for (const [k, v] of Object.entries(score(out, x))) { r.tot++; r.f[k] ||= [0, 0]; r.f[k][1]++; if (v) { r.ok++; r.f[k][0]++; } }
      }
      await new Promise(r => setTimeout(r, 4000));                                 // بهدوء — حدود Gemini المجانية
    }
    const pct = r => r.tot ? Math.round(r.ok / r.tot * 100) : 0, sec = r => r.runs ? (r.ms / r.runs / 1000).toFixed(1) : "—";
    const line = (nm, r) => `${nm}: دقة ${pct(r)}% · ${sec(r)} ث للتقرير${r.fail ? ` · ما رد ${r.fail} مرة` : ""}`;
    const c = R.claude, g = R.gemini;
    const verdict = !c.runs ? "Claude ما رد (المفتاح أو الحد الشهري) — نكمل على Gemini."
      : pct(c) >= pct(g) - 1 && c.ms / c.runs <= (g.runs ? g.ms / g.runs : 1e9) * 1.3 ? "Claude بنفس المستوى أو أحسن — يسوى ننقل عليه (قل لـ Claude)."
      : pct(c) >= pct(g) - 1 ? "Claude بنفس الدقة بس أبطأ — نخلي Gemini." : "Gemini أدق — نخلي Gemini.";
    await db.doc("board/bawadi_selftest").set({ readTest: { at: Date.now(), n: list.length, claude: { pct: pct(c), sec: sec(c), fail: c.fail, f: c.f }, gemini: { pct: pct(g), sec: sec(g), fail: g.fail, f: g.f }, verdict } }, { merge: true }).catch(() => {});
    await say(`🧪 قراءة ${list.length} تقرير:\n${line("Claude", c)}\n${line("Gemini", g)}\n${verdict}`);
  } catch (e) { log.warn({ err: String(e?.message || e) }, "اختبار القراءة"); await say("⚠ الاختبار ما كمل — Claude يشوف السبب."); }
  finally { busy = false; }
}
