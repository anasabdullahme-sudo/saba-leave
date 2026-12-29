// (3.2.0) «منصه»: أنس يرسل بيانات مراجع (فرع، اسم، جوال، هوية) → نبحث في صحة. لو أكثر من مراجع كل واحد لحاله
// (3.9.2) نفس القراءة لقروب الشكاوي (هوية أو جوال + «منصه» أو «صحتي») + اختيار طلب الموقع + نصوص الرد (قوالب أنس 29/12).
//   بدون واتساب ولا Firebase ولا ذكاء — قواعد ثابتة تنختبر لحالها (test/manasa.test.mjs).
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const bare = s => String(s || "").replace(/[\u064B-\u0652\u0640]/g, "");            // بدون تشكيل ولا تطويل
export const MANASA_RE = /منص[هة]/;
export const ASK_RE = /منص[هة]|صحت[يى]/;                                             // (3.9.2) «منصه/منصة» أو «صحتي»
export const hasAsk = t => ASK_RE.test(bare(t));
export const BR_WORDS = [[/سابا\s*[\/\\\-–—]?\s*(١|1)(?![\d٠-٩])|البوادي|بوادي/, "bawadi"], [/الحرمين|حرمين/, "haramain"], [/السليمانيه|السليمانية|سليمانيه|سليمانية/, "sulaimaniyah"], [/الزهراء|تاله|تالة|تالا/, "tala"], [/وطنك|(^|\s)صفا(\s|$)|الصفا/, "watanak"]];
const brOf = line => (BR_WORDS.find(([re]) => re.test(line)) || [])[1] || "";
// سطر كلام عن الطلب (مو اسم مراجع): «سكليف ع صحتي» · «تحتاجها ضروري» · «ما تم رفعها»…
const NOTE_RE = /سكليف|سك\s*ليف|سيك\s*ليف|[اإأ]جاز[هة]|تحتاج|يحتاج|محتاج|ضروري|مستعجل|عاجل|رفعها|ترفع|انرفع|ما\s*تم|ماتم|مو\s*موجود|غير\s*موجود|تقول|يقول|الرجاء|لو سمحت|ياليت|شكو[ىي]/;
const ID_RE = /(?<!\d)[12]\d{9}(?!\d)/, PHONE_RE = /(?<!\d)(?:\+?966\s?|0)(5\d{8})(?!\d)/;                      // هوية/إقامة 10 أرقام · جوال 05… أو 966…
const hasNum = ls => { const t = latin(ls.join(" ")); return ID_RE.test(t) || PHONE_RE.test(t); };
export function parseManasa(text, re = ASK_RE) {
  const lines = bare(text).split(/\r?\n/).map(l => l.trim());
  // كتل: سطر فاضي يفصل، ولو كتلة فيها أكثر من هوية نقسمها عند سطر الفرع
  let blocks = []; let cur = [];
  for (const l of lines) { if (!l) { if (cur.length) blocks.push(cur); cur = []; } else cur.push(l); }
  if (cur.length) blocks.push(cur);
  const ids = ls => ls.join(" ").match(/(?<![\d٠-٩])[12١٢][\d٠-٩]{9}(?![\d٠-٩])/g) || [];
  blocks = blocks.flatMap(b => {
    if (ids(b).length <= 1) return [b];
    const out = []; let c2 = [];
    for (const l of b) { if (brOf(l) && c2.some(x => /\d|[٠-٩]/.test(x))) { out.push(c2); c2 = []; } c2.push(l); }
    if (c2.length) out.push(c2);
    return out;
  });
  // الكلمة مكتوبة مع كتلة فيها رقم → لها هي بس. مكتوبة لحالها (سطر مفصول) → لكل المراجعين في الرسالة
  const tied = blocks.some(b => hasNum(b) && re.test(b.join(" "))), anyKey = re.test(bare(text));
  return blocks.map(b => {
    const t = latin(b.join("\n"));
    const id = (t.match(ID_RE) || [])[0] || "";
    const pm = t.match(PHONE_RE), phone = pm ? "0" + pm[1] : "";
    const branch = b.map(brOf).find(Boolean) || "";
    const name = b.find(l => /[؀-ۿ]/.test(l) && !brOf(l) && !re.test(l) && !MANASA_RE.test(l) && !NOTE_RE.test(l) && !/^سابا\s*[\d٠-٩]*$/.test(l) && l.split(/\s+/).length <= 5 && !/\d|[٠-٩]/.test(l)) || "";
    return { id, phone, branch, name, want: re.test(b.join(" ")) || (!tied && anyKey), raw: b.join(" · ").slice(0, 120) };
  }).filter(x => x.id || x.phone);
}
/** (3.9.2) رسالة في قروب الشكاوي: فيها طلب «منصه»؟ ترجّع المراجعين المطلوبين (أو []). ما ترجّع شي لرد البوت نفسه لو انعاد إرساله. */
export function manasaAsk(text) {
  const t = String(text || "");
  if (!t.trim() || t.length > 600) return [];
  if (/^\s*(🏥|📄)/.test(t) || /حالة صحة:|حالة موقع الموظفين:/.test(t)) return [];
  if (!ASK_RE.test(bare(t))) return [];
  return parseManasa(t).filter(x => x.want).slice(0, 5);
}

/* ---------- طلب الموقع: بالهوية، ولو ما فيه فبالجوال ---------- */
const normPhone = p => { let d = latin(p).replace(/\D/g, ""); if (d.startsWith("00966")) d = d.slice(5); if (d.startsWith("966")) d = d.slice(3); if (d.length === 9 && d.startsWith("5")) d = "0" + d; return d; };
const tms = v => !v ? 0 : typeof v.toMillis === "function" ? v.toMillis() : v.seconds ? v.seconds * 1000 : +v || 0;
const dupe = r => r.status === "done" && /^مكرر تلقائياً/.test(r.doneBy || "");
/** list = [{ id, r }] (طلبات الموقع من ذاكرة البوت) · x = { id, phone } → { hit, by: "id"|"phone"|"", idDiff } — الأحدث، وغير المهملات أول */
export function pickReq(list, x, isDupe = dupe) {
  const live = (list || []).filter(d => d?.r && !isDupe(d.r));
  const best = ds => { const s = [...ds].sort((a, b) => tms(b.r.createdAt) - tms(a.r.createdAt)); return s.find(d => d.r.status !== "trash") || s[0] || null; };
  let hit = x.id ? best(live.filter(d => String(d.r.idNumber || "") === x.id || String(d.r.companionId || "") === x.id)) : null, by = hit ? "id" : "";
  if (!hit && x.phone) { hit = best(live.filter(d => normPhone(d.r.phone) === x.phone)); by = hit ? "phone" : ""; }
  return { hit, by, idDiff: !!(hit && by === "phone" && x.id) };              // لقيناه بالجوال والهوية المكتوبة مو هويته
}

/* ---------- نص الرد (قوالب أنس 29/12 — نفسها في الخاص وفي قروب الشكاوي) ---------- */
export const BR_AR = { haramain: "الحرمين", sulaimaniyah: "السليمانية", tala: "الزهراء", bawadi: "البوادي", watanak: "صفا" };
const TRASH_AR = { other_hospital: "من مستشفى ثاني", dupe: "مكرر", wrong: "صورة/بيانات غلط", other: "" };
const dr = n => { const s = String(n || "").trim(); return !s ? "" : /^د\s*[.\/]|^د\s|^دكتور/.test(s) ? s : "د. " + s; };
const dmy = t => { const d = new Date(t + 3 * 3600e3); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
export const OLD_DAYS = 7;
/** o = { name, id, phone, account, site: "none"|"held"|"pending"|"trash"|"done", kind, st, doctor, via, why, trashWhy, idDiff, at }
    kind (للمرفوع بس): ok · wait · returned · rejected · missing · other (حالة ما نعرفها) · error (ما قدرنا نتأكد) */
export function manasaText(o, now = Date.now()) {
  const L = [`🏥 ${o.name || "مراجع"} · ${o.id || o.phone || ""}${o.account ? ` · حساب ${BR_AR[o.account] || o.account}` : ""}`];
  if (o.site === "none") L.push("حالة موقع الموظفين: *لايوجد طلب موقع الموظفين* — ❌", "الرجاء التحقق بشكل يدوي في حال لم يتم رفعها عن طريق الموقع");
  else if (o.site === "held") L.push("حالة موقع الموظفين: *معلق بانتظار تعديل المراجع* — ⏳");
  else if (o.site === "pending") L.push("حالة موقع الموظفين: *في الانتظار* — لم ترفع");
  else if (o.site === "trash") L.push(`حالة موقع الموظفين: *ملغي* — 🗑${o.trashWhy ? " " + String(o.trashWhy).slice(0, 80) : ""}`);
  else {
    const st = String(o.st || "").trim(), via = o.via ? [`🖥 من: ${o.via}`] : [];
    if (o.kind === "ok") L.push(`حالة صحة: *${st || "مكتملة"}* — ✅`, ...via);
    else if (o.kind === "wait") L.push(`حالة صحة: *${st || "بانتظار التدقيق"}* — ⏳${dr(o.doctor) ? " - " + dr(o.doctor) : ""}`, ...via);
    else if (o.kind === "returned") L.push(`حالة صحة: *${st || "معادة للمدخل"}* — ↩️`, ...via);
    else if (o.kind === "rejected") L.push(`حالة صحة: *${st || "مرفوضة"}* — ⛔`, ...via);
    else if (o.kind === "other" && st) L.push(`حالة صحة: *${st}* — ❔`, ...via);                                        // حالة في صحة ما نعرف نصنّفها → مثل ما هي
    else if (o.kind === "missing") L.push("حالة صحة: *غير موجودة في صحتي* — 🔍", "الرجاء التحقق بشكل يدوي", ...via);
    else { L.push("حالة موقع الموظفين: *مرفوعة* — ✅", "ما قدرت أتأكد من صحتي الحين"); if (o.why) L.push("ℹ️ " + String(o.why).replace(/^⚠️\s*/, "")); }
  }
  if (o.idDiff) L.push("ℹ️ الهوية في الطلب تختلف عن المكتوبة في الرسالة (لقيته بالجوال)");
  if (o.site !== "none" && o.at && now - o.at > OLD_DAYS * 864e5) L.push(`ℹ️ الطلب بتاريخ ${dmy(o.at)}`);                   // طلب قديم → نبيّن تاريخه (ممكن السؤال عن زيارة جديدة ما لها طلب)
  return L.join("\n");
}
export const trashWhy = r => String(r?.trashNote || TRASH_AR[r?.trashReason] || "").trim();
export const reqAt = r => tms(r?.createdAt);

/* ---------- المسار (نفسه للخاص والقروب) ----------
   D = { ready() → Promise<bool> · reqs() → [{ id, r }] · notReady() → نص أو "" · offText(x) · lookup({ r }) → { offline, x, v } ·
         plan(v, r) → { act } · pdf(ctx, say) · save(msgId, ctx) · log }
   say(نص أو رسالة ملف) → الرسالة المرسلة.   where = "dm" (خاص أنس) | "group" (قروب الشكاوي) */
export function makeManasa(D) {
  let chain = Promise.resolve(), n = 0;
  const trace = [];                                                             // للمتابعة: أكواد وأوقات بس — بدون اسم ولا هوية ولا جوال
  const note = o => { n++; trace.push({ at: Date.now(), ...o }); if (trace.length > 12) trace.shift(); };
  async function one(x, say, where) {
    const dm = where === "dm";
    const { hit, by, idDiff } = pickReq(D.reqs(), x);
    if (!hit) { note({ w: where, site: "none", has: x.id ? "id" : "phone" }); return say(manasaText({ name: x.name, id: x.id, phone: x.phone, account: x.branch, site: "none" })); }   // بدون بحث في صحتي
    const r = hit.r, name = r.patientName || x.name || "", id = String(r.idNumber || x.id || "");
    const base = { name, id, phone: x.phone, account: r.branch || "", idDiff, at: reqAt(r) };
    if (r.status !== "done") { const site = r.status === "held" ? "held" : r.status === "trash" ? "trash" : "pending"; note({ w: where, site, by }); return say(manasaText({ ...base, site, trashWhy: trashWhy(r) })); }
    // مرفوع في الموقع → نتأكد من صحتي في حساب فرع الطلب
    const nr = D.notReady();
    if (nr) { note({ w: where, site: "done", by, kind: "notready" }); return say(manasaText({ ...base, site: "done", kind: "error", why: dm ? nr : "" })); }
    if (dm) await say(`🔎 أتأكد من صحتي — ${name || id}…`);
    const Lk = await D.lookup({ r, id, branch: r.branch, name });
    if (Lk.offline) { note({ w: where, site: "done", by, kind: "offline" }); return say(manasaText({ ...base, site: "done", kind: "error", why: dm ? D.offText(Lk.x) : "" })); }
    const v = Lk.v || { kind: "error" }, plan = D.plan(v, r) || {};
    const kind = v.kind === "unknown" ? (v.st ? "other" : "error") : v.kind;                                         // ما قدرنا نحدد إجازة الطلب بين صفوف صحة → «ما قدرت أتأكد»
    const txt = manasaText({ ...base, account: v.account || r.branch || "", site: "done", kind, st: v.st, doctor: r.doctorName, via: Lk.x?.via, why: dm && kind === "error" ? Lk.x?.whyText || "" : "" });
    note({ w: where, site: "done", by, kind });
    const sent = await say(txt);
    const ctx = { id, reqId: hit.id, name, phone: x.phone || r.phone || "", jid: "", branch: r.branch || "", account: v.account || "", st: v.st || "", kind: v.kind, act: plan.act || "",
      psl: String(r.sehaRef || "").trim(), companionId: r.type === "companion" ? String(r.companionId || "") : "", done: false };
    if (dm) D.save(sent?.key?.id, ctx);                                         // رد أنس «ارسل / صورة» على النتيجة (الخاص بس)
    D.log?.info({ ref: r.ref || "", kind: v.kind, st: v.st, where, via: Lk.x?.via || "" }, "منصه");
    if (/مكتمل/.test(v.st || "")) {                                            // مكتملة → ملف الإجازة
      const sayPdf = dm ? say : t => say(typeof t === "string" ? "📄 ما قدرت أجيب ملف الإجازة الحين." : t);
      await D.pdf(ctx, sayPdf).catch(e => { D.log?.warn({ err: String(e?.message || e) }, "منصه: الملف"); return say(dm ? "📄 ما قدرت أجيب ملف الإجازة — رد «صورة» على النتيجة وأعيد." : "📄 ما قدرت أجيب ملف الإجازة الحين."); });
    }
  }
  /** list = اللي رجّعه manasaAsk/parseManasa. ترجّع true لو انرد على شي. طلب ورا طلب (ما نرد على رسالتين مع بعض). */
  function handle(list, say, where) {
    const run = async () => {
      if (!(await D.ready())) { if (where === "dm") await say("⏳ لسى أحمّل طلبات الموقع (البوت توه اشتغل) — أعد الرسالة بعد دقيقة."); return false; }   // القروب: نسكت بدل ما نقول «لايوجد طلب» غلط
      for (const x of list) {
        await one(x, say, where).catch(e => { D.log?.warn({ err: String(e?.stack || e) }, "منصه"); return where === "dm" ? say(`❌ ${x.name || x.id || x.phone}: ${String(e?.message || e).slice(0, 120)}`) : null; });
        if (list.length > 1) await (D.pause ? D.pause() : new Promise(res => setTimeout(res, 3000)));                  // نهدّي بين بحث والثاني
      }
      return true;
    };
    const p = chain.then(run, run); chain = p.catch(() => {}); return p;
  }
  return { handle, one, stat: () => ({ n, trace: trace.slice(-8) }) };
}
