// (3.9.2) «منصه» في قروب الشكاوي والخاص: القراءة · اختيار طلب الموقع · نص الرد (قوالب أنس) · المسار كامل بدوال وهمية.
// كل الأسماء والهويات والجوالات وهمية.   التشغيل: node test/manasa.test.mjs
import { manasaAsk, parseManasa, hasAsk, pickReq, manasaText, makeManasa, OLD_DAYS } from "../manasa.js";

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const one = t => manasaAsk(t)[0] || null;
const DAY = 864e5, NOW = Date.UTC(2026, 11, 29, 9, 0, 0);

/* ---------- 1) القراءة: نفس أشكال رسايل قروب الشكاوي ---------- */
{
  let x = one("سابا ١\nخالد تجربة\n1000000001\n26/6/1990\nمنصه ماتم رفعها يحتاجها ع صحتي");
  ok("فرع + اسم + هوية + ميلاد + «منصه ماتم رفعها…»", x?.id === "1000000001" && x.phone === "" && x.branch === "bawadi" && x.name === "خالد تجربة", x);
  x = one("سابا 1 \n0500000002 \n1000000002 \nسارة تجربة \n19-7-1993 \nمنصه");
  ok("جوال قبل الهوية + ميلاد بشرطات", x?.id === "1000000002" && x.phone === "0500000002" && x.name === "سارة تجربة" && x.branch === "bawadi", x);
  x = one("سابا ١\nنورة تجربة\n1000000003\nمنصه");
  ok("أقصر شكل: فرع + اسم + هوية + منصه", x?.id === "1000000003" && x.name === "نورة تجربة", x);
  x = one("سابا ١\nسعد\n0500000004\n1000000004\nسكليف ع صحتي");
  ok("«سكليف ع صحتي» (بدون كلمة منصه) → طلب، والاسم «سعد» مو سطر الكلام", x?.id === "1000000004" && x.phone === "0500000004" && x.name === "سعد", x);
  x = one("سابا البوادي\nماجد تجربة\n2000000005\nمنصه");
  ok("إقامة تبدأ بـ2 + «سابا البوادي»", x?.id === "2000000005" && x.branch === "bawadi" && x.name === "ماجد تجربة", x);
  x = one("عزيزه تجربة الاختبار \n0500000006\n1000000006\nسابا / 1 \nمنصه");
  ok("«سابا / 1» = البوادي، والاسم أول سطر", x?.id === "1000000006" && x.branch === "bawadi" && x.name === "عزيزه تجربة الاختبار", x);
  x = one("سابا 1 \nهند تجربة الاختبار\n1000000007\n0500000007\nمنصة \nتحتاجها ضروري تقول مو موجوده عالمنصه صحتي");
  ok("«منصة» بالتاء + سطر ملاحظة طويل", x?.id === "1000000007" && x.phone === "0500000007" && x.name === "هند تجربة الاختبار", x);
  x = one("البوادي\nطلال\n0500000008\n1000000008\nمنصه");
  ok("«البوادي» بدون سابا + اسم كلمة وحدة", x?.id === "1000000008" && x.branch === "bawadi" && x.name === "طلال", x);
  x = one("0500000009 منصه");
  ok("جوال لحاله + منصه", x?.phone === "0500000009" && x.id === "" && x.name === "", x);
  x = one("1000000010 صحتي");
  ok("هوية لحالها + صحتي", x?.id === "1000000010", x);
  x = one("صحتي\n1000000010");
  ok("الكلمة قبل الرقم", x?.id === "1000000010", x);
  ok("هوية بدون «منصه» ولا «صحتي» → مو طلب", manasaAsk("سابا ١\nخالد تجربة\n1000000001").length === 0);
  ok("«منصه» بدون رقم → مو طلب", manasaAsk("المراجع يسأل عن المنصه متى تنزل").length === 0);
  ok("«تراخيص» → مو طلب منصه", manasaAsk("تراخيص").length === 0);
  x = one("١٠٠٠٠٠٠٠١١ منصه");
  ok("أرقام عربية", x?.id === "1000000011", x);
  ok("جوال +966 و 966", one("+966500000012 منصه")?.phone === "0500000012" && one("966500000012\nصحتي")?.phone === "0500000012");
  ok("9 أرقام بدون صفر ولا 966 → ما تنحسب جوال (ما نخمّن)", manasaAsk("500000013 منصه").length === 0);
  ok("تاريخ الميلاد ما ينقرا هوية ولا جوال", manasaAsk("خالد تجربة\n26/6/1990\nمنصه").length === 0);
  ok("رقم 11 خانة مو هوية", manasaAsk("10000000019 منصه").length === 0);
  ok("«صحتى» بالألف المقصورة + تطويل «منـصـه»", one("1000000014 صحتى")?.id === "1000000014" && one("1000000014 منـصـه")?.id === "1000000014");
  ok("رد البوت نفسه لو انعاد إرساله → مو طلب (ما يلف على نفسه)", manasaAsk("🏥 مراجع تجربة · 1000000001 · حساب البوادي\nحالة صحة: *غير موجودة في صحتي* — 🔍").length === 0
    && manasaAsk("حالة موقع الموظفين: *لايوجد طلب موقع الموظفين* — ❌ 1000000001 صحتي").length === 0 && manasaAsk("📄 مراجع · 1000000001 · البوادي\nحالة صحة: مكتملة صحتي").length === 0);
  ok("رسالة طويلة (أكثر من 600 حرف) → مو طلب", manasaAsk("1000000001 منصه " + "كلام ".repeat(130)).length === 0);
  ok("سطر «سكليف ع صحتي» ما يصير اسم لو ما فيه اسم", one("0500000004\nسكليف ع صحتي")?.name === "");
  ok("اسم فيه «رفعت» ما ينحذف", one("سابا ١\nخالد رفعت\n1000000015\nمنصه")?.name === "خالد رفعت");
  // أكثر من مراجع
  let l = manasaAsk("سابا ١\nخالد تجربة\n1000000001\nمنصه\n\nسابا ١\nسارة تجربة\n1000000002\nمنصه");
  ok("مراجعين في رسالة (كل واحد معه الكلمة) → اثنين", l.length === 2 && l[0].id === "1000000001" && l[1].id === "1000000002", l);
  l = manasaAsk("سابا ١\nخالد تجربة\n1000000001\n\nسابا ١\nسارة تجربة\n1000000002\n\nمنصه");
  ok("الكلمة في سطر لحالها آخر الرسالة → للاثنين", l.length === 2, l);
  l = manasaAsk("سابا ١\nخالد تجربة\n1000000001\n\nسابا ١\nسارة تجربة\n1000000002\nمنصه");
  ok("الكلمة مع واحد بس → هو بس", l.length === 1 && l[0].id === "1000000002", l);
  l = manasaAsk("سابا ١\nخالد تجربة\n1000000001\nسابا ١\nسارة تجربة\n1000000002\nمنصه");
  ok("مراجعين بدون سطر فاضي (ينفصلون عند سطر الفرع)", parseManasa("سابا ١\nخالد تجربة\n1000000001\nسابا ١\nسارة تجربة\n1000000002\nمنصه").length === 2 && l.length >= 1, l);
  ok("بالكثير 5 مراجعين في رسالة", manasaAsk(Array.from({ length: 7 }, (_, i) => `100000002${i} منصه`).join("\n\n")).length === 5);
  ok("hasAsk: منصه / منصة / صحتي نعم · «صحة» لحالها لا", hasAsk("منصه") && hasAsk("منصة") && hasAsk("ع صحتي") && !hasAsk("جرب صحة") && !hasAsk("صحه"));
}

/* ---------- 2) طلب الموقع: بالهوية، ولو ما فيه فبالجوال ---------- */
{
  const R = (id, o) => ({ id, r: { idNumber: "", phone: "", status: "pending", createdAt: NOW - DAY, ...o } });
  const list = [
    R("a", { idNumber: "1000000001", phone: "0500000001", status: "done", createdAt: NOW - 20 * DAY }),
    R("b", { idNumber: "1000000001", phone: "0500000001", status: "pending", createdAt: NOW - 1 * DAY }),
    R("c", { idNumber: "1000000002", phone: "0500000002", status: "trash", createdAt: NOW - 1 * DAY }),
    R("d", { idNumber: "1000000002", phone: "0500000002", status: "done", createdAt: NOW - 3 * DAY }),
    R("e", { idNumber: "1000000003", phone: "0500000003", status: "trash", createdAt: NOW - 2 * DAY }),
    R("f", { idNumber: "1000000004", companionId: "1000000044", phone: "0500000004", status: "held", createdAt: NOW - DAY }),
    R("g", { idNumber: "1000000005", phone: "0500000005", status: "done", doneBy: "مكرر تلقائياً من طلب ثاني", createdAt: NOW }),
    R("h", { idNumber: "1000000006", phone: "+966 50 000 0006", status: "pending", createdAt: NOW }),
  ];
  let p = pickReq(list, { id: "1000000001", phone: "" });
  ok("بالهوية: الأحدث", p.hit?.id === "b" && p.by === "id" && !p.idDiff, p);
  p = pickReq(list, { id: "1000000002", phone: "" });
  ok("الأحدث في المهملات وقبله طلب مرفوع → المرفوع", p.hit?.id === "d", p);
  p = pickReq(list, { id: "1000000003", phone: "" });
  ok("ما له إلا طلب في المهملات → هو", p.hit?.id === "e" && p.hit.r.status === "trash", p);
  p = pickReq(list, { id: "1000000044", phone: "" });
  ok("هوية المرافق تلقى الطلب", p.hit?.id === "f" && p.by === "id", p);
  p = pickReq(list, { id: "", phone: "0500000002" });
  ok("جوال لحاله", p.hit?.id === "d" && p.by === "phone" && !p.idDiff, p);
  p = pickReq(list, { id: "1000000099", phone: "0500000001" });
  ok("الهوية ما لها طلب بس الجوال له → يلقاه بالجوال وينبّه إن الهوية تختلف", p.hit?.id === "b" && p.by === "phone" && p.idDiff === true, p);
  p = pickReq(list, { id: "1000000001", phone: "0500000002" });
  ok("الهوية لها طلب → هو (حتى لو الجوال لطلب ثاني)", p.hit?.id === "b" && p.by === "id", p);
  p = pickReq(list, { id: "1000000005", phone: "" });
  ok("«مكرر تلقائياً» ما ينحسب طلب", p.hit === null && p.by === "", p);
  p = pickReq(list, { id: "", phone: "0500000006" });
  ok("جوال الطلب مكتوب بـ+966 ومسافات → ينلقى", p.hit?.id === "h", p);
  p = pickReq(list, { id: "1000000098", phone: "0500000098" });
  ok("لا هوية ولا جوال → ما فيه طلب", p.hit === null, p);
  ok("قائمة فاضية ما تطيّح", pickReq([], { id: "1000000001", phone: "" }).hit === null && pickReq(null, { id: "", phone: "0500000001" }).hit === null);
}

/* ---------- 3) نص الرد: قوالب أنس بالحرف ---------- */
{
  const B = { name: "هاشم تجربة الاختبار", id: "1000000001", account: "bawadi" };
  const H = "🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي";
  ok("مكتملة", manasaText({ ...B, site: "done", kind: "ok", st: "مكتملة", via: "الاستقبال 1" }) === `${H}\nحالة صحة: *مكتملة* — ✅\n🖥 من: الاستقبال 1`, manasaText({ ...B, site: "done", kind: "ok", st: "مكتملة", via: "الاستقبال 1" }));
  ok("بانتظار التدقيق + اسم الطبيب", manasaText({ ...B, site: "done", kind: "wait", st: "بانتظار التدقيق", doctor: "أحمد تجربة", via: "الاستقبال 2" }) === `${H}\nحالة صحة: *بانتظار التدقيق* — ⏳ - د. أحمد تجربة\n🖥 من: الاستقبال 2`);
  ok("اسم الطبيب فيه «د.» أصلاً → ما تتكرر", manasaText({ ...B, site: "done", kind: "wait", st: "بانتظار التدقيق", doctor: "د. أحمد تجربة" }).includes("⏳ - د. أحمد تجربة") && !manasaText({ ...B, site: "done", kind: "wait", doctor: "د. أحمد تجربة" }).includes("د. د."));
  ok("بانتظار التدقيق بدون اسم طبيب", manasaText({ ...B, site: "done", kind: "wait", st: "بانتظار التدقيق" }) === `${H}\nحالة صحة: *بانتظار التدقيق* — ⏳`);
  ok("معلق بانتظار تعديل المراجع", manasaText({ ...B, site: "held" }) === `${H}\nحالة موقع الموظفين: *معلق بانتظار تعديل المراجع* — ⏳`);
  ok("في الانتظار — لم ترفع", manasaText({ ...B, site: "pending" }) === `${H}\nحالة موقع الموظفين: *في الانتظار* — لم ترفع`);
  ok("لايوجد طلب", manasaText({ ...B, site: "none" }) === `${H}\nحالة موقع الموظفين: *لايوجد طلب موقع الموظفين* — ❌\nالرجاء التحقق بشكل يدوي في حال لم يتم رفعها عن طريق الموقع`);
  ok("لايوجد طلب بجوال لحاله (بدون اسم ولا فرع)", manasaText({ name: "", id: "", phone: "0500000009", account: "", site: "none" }).startsWith("🏥 مراجع · 0500000009\nحالة موقع الموظفين: *لايوجد طلب موقع الموظفين* — ❌"));
  ok("معادة للمدخل", manasaText({ ...B, site: "done", kind: "returned", st: "معادة للمدخل", via: "الاستقبال 1" }) === `${H}\nحالة صحة: *معادة للمدخل* — ↩️\n🖥 من: الاستقبال 1`);
  ok("مرفوضة", manasaText({ ...B, site: "done", kind: "rejected", st: "مرفوضة" }) === `${H}\nحالة صحة: *مرفوضة* — ⛔`);
  ok("مرفوعة في الموقع وغير موجودة في صحتي", manasaText({ ...B, site: "done", kind: "missing", via: "الاستقبال 1" }) === `${H}\nحالة صحة: *غير موجودة في صحتي* — 🔍\nالرجاء التحقق بشكل يدوي\n🖥 من: الاستقبال 1`);
  ok("ما قدر يتأكد (بدون سبب — القروب)", manasaText({ ...B, site: "done", kind: "error" }) === `${H}\nحالة موقع الموظفين: *مرفوعة* — ✅\nما قدرت أتأكد من صحتي الحين`);
  ok("ما قدر يتأكد (مع السبب — الخاص)", manasaText({ ...B, site: "done", kind: "error", why: "⚠️ كل الأجهزة تستخدم صحتي الحين" }) === `${H}\nحالة موقع الموظفين: *مرفوعة* — ✅\nما قدرت أتأكد من صحتي الحين\nℹ️ كل الأجهزة تستخدم صحتي الحين`);
  ok("ملغي + السبب", manasaText({ ...B, site: "trash", trashWhy: "مكرر" }) === `${H}\nحالة موقع الموظفين: *ملغي* — 🗑 مكرر` && manasaText({ ...B, site: "trash" }) === `${H}\nحالة موقع الموظفين: *ملغي* — 🗑`);
  ok("حالة في صحة ما نعرفها → مثل ما هي بدون ✅", manasaText({ ...B, site: "done", kind: "other", st: "قيد الإجراء" }) === `${H}\nحالة صحة: *قيد الإجراء* — ❔`);
  ok("أسماء الفروع: الزهراء / صفا / الحرمين / السليمانية", ["tala:الزهراء", "watanak:صفا", "haramain:الحرمين", "sulaimaniyah:السليمانية"].every(p => manasaText({ ...B, account: p.split(":")[0], site: "pending" }).includes("حساب " + p.split(":")[1])));
  ok("الهوية تختلف (لقيناه بالجوال) → سطر تنبيه", manasaText({ ...B, site: "pending", idDiff: true }).endsWith("ℹ️ الهوية في الطلب تختلف عن المكتوبة في الرسالة (لقيته بالجوال)"));
  ok(`طلب أقدم من ${OLD_DAYS} أيام → سطر بتاريخه`, manasaText({ ...B, site: "done", kind: "ok", st: "مكتملة", at: NOW - 20 * DAY }, NOW).endsWith("ℹ️ الطلب بتاريخ 9/12") && !manasaText({ ...B, site: "pending", at: NOW - 2 * DAY }, NOW).includes("بتاريخ") && !manasaText({ ...B, site: "none", at: NOW - 90 * DAY }, NOW).includes("بتاريخ"));
}

/* ---------- 4) المسار كامل (خاص + قروب) بدوال وهمية ---------- */
const mk = (reqs, o = {}) => {
  const W = { out: [], lookups: [], pdfs: [], saved: [], ready: true, nr: "", L: null, pdfFail: false, pdfThrow: false, ...o };
  const say = async t => { W.out.push(t); return { key: { id: "m" + W.out.length } }; };
  const D = {
    ready: async () => W.ready, reqs: () => reqs, notReady: () => W.nr, offText: x => "⚠️ " + (x?.whyText || "صحتي ما استلم الطلب"),
    lookup: async q => { W.lookups.push(q); return typeof W.L === "function" ? W.L(q) : W.L; },
    plan: (v, r) => ({ act: v.kind === "ok" ? "ok" : v.kind === "wait" ? "wait" : "" }),
    pdf: async (ctx, sayPdf) => { W.pdfs.push(ctx); if (W.pdfThrow) throw new Error("boom"); return W.pdfFail ? sayPdf("⚠️ كل الأجهزة تستخدم صحتي الحين\n📄 ملف الإجازة ما جاء — رد «صورة» على النتيجة بعد شوي.") : sayPdf({ document: Buffer.from("%PDF-1.4 x"), fileName: "إجازة.pdf", caption: "📄" }); },
    save: (id, ctx) => W.saved.push({ id, ctx }), pause: async () => {}, log: { info() {}, warn() {} },
  };
  return { W, say, M: makeManasa(D) };
};
const REQ = (id, o) => ({ id, r: { idNumber: "1000000001", phone: "0500000001", patientName: "هاشم تجربة الاختبار", branch: "bawadi", status: "done", doctorName: "أحمد تجربة", sehaRef: "PSL11", ref: "S-1", createdAt: NOW - DAY, ...o } });
const texts = W => W.out.filter(t => typeof t === "string"), docs = W => W.out.filter(t => typeof t !== "string");
{
  // ما فيه طلب
  let { W, say, M } = mk([]);
  await M.handle(manasaAsk("سابا ١\nخالد تجربة\n1000000009\nمنصه"), say, "group");
  ok("القروب · ما فيه طلب → رد واحد «لايوجد طلب» فوراً، وبدون بحث في صحتي", W.out.length === 1 && W.out[0] === "🏥 خالد تجربة · 1000000009 · حساب البوادي\nحالة موقع الموظفين: *لايوجد طلب موقع الموظفين* — ❌\nالرجاء التحقق بشكل يدوي في حال لم يتم رفعها عن طريق الموقع" && W.lookups.length === 0 && W.pdfs.length === 0, W.out);
  ({ W, say, M } = mk([]));
  await M.handle(manasaAsk("0500000009 منصه"), say, "group");
  ok("القروب · جوال لحاله وما له طلب → نفس الرد", W.out.length === 1 && /^🏥 مراجع · 0500000009\nحالة موقع الموظفين: \*لايوجد طلب موقع الموظفين\* — ❌/.test(W.out[0]) && W.lookups.length === 0, W.out);
  ({ W, say, M } = mk([]));
  await M.handle(parseManasa("1000000009 منصه").filter(x => x.want), say, "dm");
  ok("الخاص · ما فيه طلب → نفس الرد، بدون «أدوّر» وبدون بحث في صحتي", W.out.length === 1 && /لايوجد طلب موقع الموظفين/.test(W.out[0]) && W.lookups.length === 0, W.out);

  // معلّق / بالانتظار / مهملات
  ({ W, say, M } = mk([REQ("a", { status: "held" })]));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("معلّق → حالة الموقع بس (الاسم الكامل من الطلب)، بدون صحتي", W.out.length === 1 && W.out[0] === "🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي\nحالة موقع الموظفين: *معلق بانتظار تعديل المراجع* — ⏳" && W.lookups.length === 0, W.out);
  ({ W, say, M } = mk([REQ("a", { status: "pending" })]));
  await M.handle(manasaAsk("جود\n0500000001\nصحتي"), say, "group");
  ok("بالانتظار (لقيناه بالجوال) → «في الانتظار — لم ترفع»", W.out.length === 1 && W.out[0] === "🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي\nحالة موقع الموظفين: *في الانتظار* — لم ترفع" && W.lookups.length === 0, W.out);
  ({ W, say, M } = mk([REQ("a", { status: "trash", trashReason: "dupe" })]));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("في المهملات → «ملغي» + السبب", W.out.length === 1 && W.out[0].endsWith("حالة موقع الموظفين: *ملغي* — 🗑 مكرر"), W.out);

  // مرفوع + مكتملة
  const OKL = { x: { via: "الاستقبال 1" }, v: { kind: "ok", st: "مكتملة", account: "bawadi" } };
  ({ W, say, M } = mk([REQ("a")], { L: OKL }));
  await M.handle(manasaAsk("سابا ١\nجود\n1000000001\nمنصه"), say, "group");
  ok("القروب · مرفوع ومكتملة → الرد ثم ملف الإجازة، بدون رسالة «أدوّر»", W.out.length === 2 && W.out[0] === "🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي\nحالة صحة: *مكتملة* — ✅\n🖥 من: الاستقبال 1" && docs(W).length === 1 && W.lookups.length === 1 && W.lookups[0].branch === "bawadi", W.out.map(t => typeof t === "string" ? t : "[ملف]"));
  ok("القروب ما يحفظ نتيجة لأوامر الرد («ارسل/صورة» للخاص بس)", W.saved.length === 0);
  ok("الملف ينطلب بحساب الإجازة ورمزها", W.pdfs[0]?.account === "bawadi" && W.pdfs[0].psl === "PSL11" && W.pdfs[0].id === "1000000001", W.pdfs[0]);
  ({ W, say, M } = mk([REQ("a")], { L: OKL }));
  await M.handle(parseManasa("1000000001 منصه").filter(x => x.want), say, "dm");
  ok("الخاص · مكتملة → «أتأكد…» ثم الرد ثم الملف، والنتيجة محفوظة لرد «ارسل/صورة»", W.out.length === 3 && /^🔎 أتأكد من صحتي/.test(W.out[0]) && /حالة صحة: \*مكتملة\* — ✅\n🖥 من: الاستقبال 1$/.test(W.out[1]) && docs(W).length === 1 && W.saved.length === 1 && W.saved[0].id === "m2" && W.saved[0].ctx.act === "ok" && W.saved[0].ctx.reqId === "a", [W.out.map(t => typeof t === "string" ? t : "[ملف]"), W.saved]);
  ok("الرد في الخاص بدون سطور التلميح القديمة", !texts(W).some(t => /رد على هالرسالة|📄 عندنا|💡/.test(t)));

  // بانتظار التدقيق
  ({ W, say, M } = mk([REQ("a")], { L: { x: { via: "الاستقبال 2" }, v: { kind: "wait", st: "بانتظار التدقيق", account: "bawadi" } } }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("بانتظار التدقيق → اسم الطبيب من الطلب، وبدون ملف", W.out.length === 1 && W.out[0] === "🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي\nحالة صحة: *بانتظار التدقيق* — ⏳ - د. أحمد تجربة\n🖥 من: الاستقبال 2" && W.pdfs.length === 0, W.out);
  // معادة / مرفوضة / غير موجودة / ما نعرفها
  for (const [kind, st, re] of [["returned", "معادة للمدخل", /\*معادة للمدخل\* — ↩️/], ["rejected", "مرفوضة", /\*مرفوضة\* — ⛔/], ["missing", "", /\*غير موجودة في صحتي\* — 🔍\nالرجاء التحقق بشكل يدوي/], ["unknown", "قيد الإجراء", /\*قيد الإجراء\* — ❔/]]) {
    ({ W, say, M } = mk([REQ("a")], { L: { x: { via: "الاستقبال 1" }, v: { kind, st, account: "bawadi" } } }));
    await M.handle(manasaAsk("1000000001 منصه"), say, "group");
    ok(`مرفوع وصحتي «${st || "ما لقاها"}» → سطرها، وبدون ملف`, W.out.length === 1 && re.test(W.out[0]) && W.pdfs.length === 0, W.out);
  }
  ({ W, say, M } = mk([REQ("a")], { L: { x: { via: "الاستقبال 1" }, v: { kind: "unknown", st: "" } } }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("صحتي ردت بس ما قدرنا نحدد إجازة الطلب → «ما قدرت أتأكد» (مو ✅ ولا «غير موجودة»)", W.out.length === 1 && /حالة موقع الموظفين: \*مرفوعة\* — ✅\nما قدرت أتأكد من صحتي الحين$/.test(W.out[0]), W.out);

  // ما قدر يفحص
  ({ W, say, M } = mk([REQ("a")], { nr: "⚠️ ما فيه جهاز «فحص صحة» متصل الحين" }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("القروب · ما فيه جهاز متصل → «مرفوعة ✅ / ما قدرت أتأكد» بدون تفاصيل الأجهزة", W.out.length === 1 && W.out[0] === "🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي\nحالة موقع الموظفين: *مرفوعة* — ✅\nما قدرت أتأكد من صحتي الحين" && W.lookups.length === 0, W.out);
  ({ W, say, M } = mk([REQ("a")], { nr: "⚠️ ما فيه جهاز «فحص صحة» متصل الحين" }));
  await M.handle(parseManasa("1000000001 منصه").filter(x => x.want), say, "dm");
  ok("الخاص · نفس الحالة → معها السبب لأنس", W.out.length === 1 && W.out[0].endsWith("ما قدرت أتأكد من صحتي الحين\nℹ️ ما فيه جهاز «فحص صحة» متصل الحين"), W.out);
  ({ W, say, M } = mk([REQ("a")], { L: { offline: true, x: { whyText: "كل الأجهزة تستخدم صحتي الحين — جرّب بعد شوي." } } }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("القروب · كل الأجهزة مستخدمة → «ما قدرت أتأكد» (ما يقول «غير موجودة»)", W.out.length === 1 && /ما قدرت أتأكد من صحتي الحين$/.test(W.out[0]) && !/غير موجودة|لايوجد/.test(W.out[0]), W.out);
  ({ W, say, M } = mk([REQ("a")], { L: { x: { whyText: "ما قدرت أفحص البوادي (صحة ما ردت)." }, v: { kind: "error" } } }));
  await M.handle(parseManasa("1000000001 منصه").filter(x => x.want), say, "dm");
  ok("الخاص · الفحص فشل → السبب معه", /ما قدرت أتأكد من صحتي الحين\nℹ️ ما قدرت أفحص البوادي/.test(W.out.at(-1)), W.out);

  // الملف ما جاء
  ({ W, say, M } = mk([REQ("a")], { L: OKL, pdfFail: true }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("القروب · الملف ما جاء → سطر بسيط (بدون «رد صورة» ولا تفاصيل الأجهزة)", W.out.length === 2 && W.out[1] === "📄 ما قدرت أجيب ملف الإجازة الحين.", W.out);
  ({ W, say, M } = mk([REQ("a")], { L: OKL, pdfThrow: true }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("القروب · الملف طاح بخطأ → نفس السطر، والرد الأول وصل", W.out.length === 2 && /مكتملة/.test(W.out[0]) && W.out[1] === "📄 ما قدرت أجيب ملف الإجازة الحين.", W.out);
  ({ W, say, M } = mk([REQ("a")], { L: OKL, pdfFail: true }));
  await M.handle(parseManasa("1000000001 منصه").filter(x => x.want), say, "dm");
  ok("الخاص · الملف ما جاء → يبقى تلميح «صورة»", /رد «صورة»/.test(W.out.at(-1)), W.out);

  // هوية المكتوبة غير هوية الطلب (لقيناه بالجوال) · طلب قديم
  ({ W, say, M } = mk([REQ("a", { status: "pending" })]));
  await M.handle(manasaAsk("1000000077\n0500000001\nمنصه"), say, "group");
  ok("هوية الرسالة ما لها طلب والجوال له → يرد بهوية الطلب مع تنبيه", W.out.length === 1 && W.out[0].startsWith("🏥 هاشم تجربة الاختبار · 1000000001 · حساب البوادي") && /الهوية في الطلب تختلف/.test(W.out[0]), W.out);
  ({ W, say, M } = mk([REQ("a", { status: "done", createdAt: Date.now() - 30 * DAY })], { L: OKL }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("طلب قديم (30 يوم) → معه سطر تاريخه", /ℹ️ الطلب بتاريخ \d+\/\d+$/.test(W.out[0]), W.out[0]);

  // ذاكرة الطلبات ما جهزت
  ({ W, say, M } = mk([], { ready: false }));
  let r = await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("البوت توه اشتغل والطلبات ما تحمّلت · القروب → يسكت (ما يقول «لايوجد طلب» غلط)", r === false && W.out.length === 0);
  ({ W, say, M } = mk([], { ready: false }));
  r = await M.handle(parseManasa("1000000001 منصه").filter(x => x.want), say, "dm");
  ok("نفس الحالة · الخاص → «أعد بعد دقيقة»", r === false && W.out.length === 1 && /أعد الرسالة بعد دقيقة/.test(W.out[0]));

  // أكثر من مراجع + رسالتين مع بعض
  ({ W, say, M } = mk([REQ("a", { status: "pending" }), REQ("b", { idNumber: "1000000002", phone: "0500000002", patientName: "سارة تجربة", status: "held" })]));
  await M.handle(manasaAsk("سابا ١\nجود\n1000000001\nمنصه\n\nسابا ١\nسارة\n1000000002\nمنصه\n\nسابا ١\nثالث\n1000000003\nمنصه"), say, "group");
  ok("3 مراجعين في رسالة → 3 ردود بالترتيب، كل واحد بحالته", W.out.length === 3 && /في الانتظار/.test(W.out[0]) && /سارة تجربة[\s\S]*معلق/.test(W.out[1]) && /ثالث · 1000000003[\s\S]*لايوجد طلب/.test(W.out[2]), W.out);
  const order = [];
  ({ W, say, M } = mk([REQ("a")], { L: async q => { order.push("s" + q.id); await new Promise(res => setTimeout(res, q.id === "1000000001" ? 60 : 5)); order.push("e" + q.id); return OKL; } }));
  const reqs2 = [REQ("a"), REQ("b", { idNumber: "1000000002", phone: "0500000002" })];
  const two = mk(reqs2, { L: async q => { order.push("s" + q.id); await new Promise(res => setTimeout(res, q.id === "1000000001" ? 60 : 5)); order.push("e" + q.id); return { x: { via: "الاستقبال 1" }, v: { kind: "wait", st: "بانتظار التدقيق" } }; } });
  await Promise.all([two.M.handle(manasaAsk("1000000001 منصه"), two.say, "group"), two.M.handle(manasaAsk("1000000002 منصه"), two.say, "group")]);
  ok("رسالتين مع بعض → وحدة ورا الثانية (ما يتداخلون)", order.join(",") === "s1000000001,e1000000001,s1000000002,e1000000002" && two.W.out.length === 2, order);

  // خطأ داخلي ما يطيّح ولا يسكت الخاص
  ({ W, say, M } = mk([REQ("a")], { L: () => { throw new Error("خطأ تجربة"); } }));
  await M.handle(manasaAsk("1000000001 منصه"), say, "group");
  ok("خطأ داخلي · القروب → ساكت (ما يكتب رسالة خطأ في القروب)", W.out.length === 0, W.out);
  ({ W, say, M } = mk([REQ("a")], { L: () => { throw new Error("خطأ تجربة"); } }));
  await M.handle(parseManasa("1000000001 منصه").filter(x => x.want), say, "dm");
  ok("خطأ داخلي · الخاص → يقول لأنس", W.out.some(t => /^❌ .*خطأ تجربة/.test(t)), W.out);

  // المتابعة: أكواد بس
  ({ W, say, M } = mk([REQ("a")], { L: OKL }));
  await M.handle(manasaAsk("سابا ١\nجود\n1000000001\n0500000001\nمنصه"), say, "group");
  await M.handle(manasaAsk("0500000055 منصه"), say, "group");
  const st = JSON.stringify(M.stat());
  ok("سجل المتابعة: عدد وأكواد بس — بدون اسم ولا هوية ولا جوال", M.stat().n === 2 && M.stat().trace.length === 2 && !/1000000001|0500000001|0500000055|هاشم|جود/.test(st) && /"site":"done"/.test(st) && /"site":"none"/.test(st), st);
}

console.log(`\nمنصه: ${pass}/${pass + fail} ${fail ? "❌" : "✅"}`);
process.exit(fail ? 1 : 0);
