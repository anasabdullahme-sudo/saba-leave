// (3.8.0) اختبار القارئ الجديد — بدون أي اتصال: الذكاء هنا مكتوب بالاختبار (صح أو غلط متعمد)، ونشوف وش بينحفظ.
import { understand, world, sigOf, nearYear, coverSchedule } from "../understand.js";
import { resolve } from "../who.js";
import { board } from "../ucases.js";
let ok = 0, bad = 0;
const eq = (n, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { ok++; if (process.env.V) console.log("✅ " + n); } else { bad++; console.log(`❌ ${n}\n   طلع: ${g}\n   المفروض: ${w}`); } };
const MON = "2026-12-28", W3 = "2026-12-30", THU = "2026-12-31";                  // الإثنين · الأربعاء · الخميس
const st = (o = {}) => { const b = board(); (o.vac || []).forEach(([id, s, e]) => b.vacations.push({ id: "v" + id, doctorId: id, start: s, end: e || "" })); (o.away || []).forEach(([id, d]) => b.awayDays.push({ doctorId: id, date: d, branch: "الصفا" })); return { board: b, today: o.today ? { date: o.iso || MON, st: o.today } : null, iso: o.iso || MON, m: o.m ?? 15 * 60 }; };
/** قراءة وهمية: r1 = العادي، r2 = الأقوى (لو ما انعطى = نفس الأول) */
const run = async (text, r1, o = {}) => { let n2 = 0; const r = await understand({ text, quoted: o.quoted || "", by: o.by || "ريم", state: st(o) }, async (s, u, strong) => { if (strong) { n2++; return o.r2 === null ? null : { events: o.r2 || r1, unsure: !!o.unsure2 }; } return { events: r1, unsure: !!o.unsure }; }); return { ...r, n2 }; };
const E = (who, kind, x = {}) => ({ who, kind, quote: "", ...x });
const out = r => r.evs.map(e => sigOf(e)), ids = r => r.evs.map(e => e.doctor_id), askIds = r => r.asks.map(q => q.opts.map(x => x.evs[0]?.doctor_id));

/* ---------- الاسم + التخصص ---------- */
const W = world(st()), who = (w, spec = "", x = {}) => { const r = resolve({ who: w, spec, kind: "stop", iso: MON, m: 15 * 60, ...x }, W.docs, W.env); return r.ok ? (r.d ? r.d.id : r.ids) : r.ids.length ? "?" + r.ids.join(",") : "—"; };
for (const [w, s, want, x] of [
  ["محمد جراحه", "", "b1"], ["محمد", "جراحة", "b1"], ["محمد الجراح", "", "b1"], ["محمد", "الجراح", "b1"], ["محمد", "انف واذن", "b2"], ["محمد مسالك", "", "b3"], ["محمد اسره", "", "b4"],
  ["احمد تركيبات", "", "a1"], ["احمد انف", "", "a4"], ["لمى باطنه", "", "l1"], ["لمي", "الباطنيه", "l1"], ["لمى جلديه", "", "l2"], ["فهد عام", "", "f2"], ["فهد", "طبيب عام", "f2"], ["فهد اسره", "", "f1"],
  ["الغامدي", "", "b1"], ["احمد القرني", "", "a2"], ["احمد الزهرانى", "", "a1"], ["عبد الصمد", "", "k1"], ["عبدالصمد", "", "k1"], ["عبدالصمد الاطفال", "", "k1"], ["د. ساره", "", "s1"], ["وساره", "", "s1"], ["سارا", "", "s1"], ["طلل", "", "—"], ["طلاال", "", "t1"],
  ["", "العيون", "t1"], ["", "دكتور العظام", "y1"], ["خالد الدوسري", "", "b3"],
  // ما فيه محمد في الأسنان ولا طلال في الجراحة → ما ناخذ واحد ثاني
  ["محمد اسنان", "", "?b1,b2,b3,b4"], ["طلال جراحه", "", "?t1"], ["محمد السيد", "", "?b1,b2,b3,b4"], ["منصور", "", "—"],
  // أحمدين في الأسنان → المتواجد
  ["احمد اسنان", "", "a1", { iso: W3, m: 18 * 60 }], ["احمد اسنان", "", "a1", { m: 15 * 60 }], ["احمد اسنان", "", "?a1,a2", { m: 18 * 60 }], ["احمد اسنان", "", "?a1,a2", { iso: THU, m: 18 * 60 }],
]) eq(`الاسم: «${w}» ${s ? "+ " + s : ""} ${x ? JSON.stringify(x) : ""}`, who(w, s, x), want);
{ const w2 = world(st({ vac: [["a1", "2026-12-20", "2027-01-05"]] })), q = (kind, text = "") => resolve({ who: "احمد", spec: "اسنان", kind, iso: MON, m: 18 * 60, text }, w2.docs, w2.env).d?.id;
  eq("واحد منهم في إجازة → الثاني", q("stop"), "a2"); eq("«رجع احمد اسنان من الإجازة» → اللي في الإجازة", q("returns"), "a1"); eq("«مددوا إجازة احمد اسنان» → اللي في الإجازة", q("vacation", "مددوا اجازه احمد اسنان"), "a1");
  const w3 = world(st({ away: [["a1", MON]] })); eq("واحد منهم في فرع ثاني اليوم → الثاني", resolve({ who: "احمد", spec: "اسنان", kind: "stop", iso: MON, m: 18 * 60 }, w3.docs, w3.env).d?.id, "a2");
  const w4 = world(st({ today: { a2: { kind: "stop" } } })); eq("«رجع يستقبل احمد اسنان» → الواقف منهم", resolve({ who: "احمد", spec: "اسنان", kind: "resume", iso: MON, m: 18 * 60 }, w4.docs, w4.env).d?.id, "a2"); }

/* ---------- الذكاء غلط في الرمز أو ألّف اسم ---------- */
{ let r = await run("محمد جراحه وقف", [E("محمد", "stop", { spec: "جراحه", id: "b2" })]); eq("الذكاء عطى رمز محمد ثاني → الكود ياخذ الجراحة وبدون سؤال", [ids(r), r.asks.length, r.n2], [["b1"], 0, 0]);
  r = await run("محمد جراحه وقف", [E("محمد الشهري", "stop", { id: "b2" })], { r2: [E("محمد", "stop", { spec: "جراحه" })] }); eq("الذكاء ألّف اسم كامل → قراءة ثانية صحّحته", [ids(r), r.asks.length, r.second], [["b1"], 0, "fixed"]);
  r = await run("محمد جراحه وقف", [E("منصور", "stop")], { r2: [E("منصور", "stop")] }); eq("الاثنين ألّفوا اسم → ما ينحفظ شي", [r.evs.length, r.asks.length], [0, 1]);
  r = await run("احمد اسنان وقف", [E("احمد", "stop", { spec: "اسنان", id: "a1" })], { m: 18 * 60 }); eq("أحمدين متواجدين → سؤال بخيارين", [r.evs.length, askIds(r)], [0, [["a1", "a2"]]]);
  r = await run("احمد اسنان وقف", [E("احمد", "stop", { spec: "اسنان", id: "a2" })], { m: 15 * 60 }); eq("واحد متواجد → هو، حتى لو الذكاء قال الثاني", [ids(r), r.asks.length, r.notes.length], [["a1"], 0, 1]);
  r = await run("احمد فاضي", [E("احمد", "free")], { quoted: "د احمد القرني وقف", m: 18 * 60 }); eq("الرد على رسالة فيها الاسم الكامل", ids(r), ["a2"]);
  r = await run("د لمى وقف\nالعيون وقف", [E("لمى", "stop"), E("", "stop", { spec: "العيون", all: true })], { m: 12 * 60 }); eq("اسم + قسم كامل", ids(r), ["l1", "t1"]);
  r = await run("د سارة فاضية\nالعيون وقف", [E("سارة", "free"), E("", "stop", { spec: "العيون", all: true })], { m: 18 * 60 }); eq("«العيون وقف» ما تجي على سارة", out(r), ["free|s1||||", "stop|t1||||"]); }

/* ---------- البديل ---------- */
const THU_VAC = [E("هند", "vacation", { start: "2026-12-29", end: THU }), E("ريم", "cover", { for_who: "هند" })], SH = [{ s: 780, e: 1260 }];
const cov = r => r.evs.filter(e => e.__cover).map(e => [e.doctor_id, e.__cover, e.__tmp.from, e.__tmp.until, e.__tmp.back, e.__tmp.shifts, e.__tmp.days]);
for (const t of ["د هند اجازه من بكره لين الخميس وسيكون بديلها د ريم بنفس الشفت", "د هند اجازه من بكره لين الخميس والبديل د ريم", "هند اجازه من بكره لين الخميس وريم مكانها", "هند اجازه من بكره لين الخميس وتغطي عنها ريم", "من بكره لين الخميس اجازه د هند وريم بدالها بنفس الدوام"]) {
  const r = await run(t, THU_VAC); eq(`البديل: «${t}»`, [r.evs[0] && sigOf(r.evs[0]), cov(r), r.asks.length], [`vac|h1|2026-12-29|${THU}`, [["r1", "h1", "2026-12-29", "", "h1", SH, [0, 1, 2, 3, 4, 6]]], 0]); }
{ let r = await run("ريم بدل هند اليوم بس", [E("ريم", "cover", { for_who: "هند", day: MON, quote: "ريم بدل هند اليوم بس" })]); eq("«اليوم بس» = دوام اليوم بشفت الغايبة", out(r), ["cover1|r1|h1||780|1260"]);
  r = await run("هند ما بتيجي النهارده وريم مكانها", [E("هند", "absent"), E("ريم", "cover", { for_who: "هند" })]); eq("«ما بتيجي النهارده وريم مكانها» = اليوم بس وبدون سؤال", [out(r), r.asks.length], [["absent_today|h1||||", "cover1|r1|h1||780|1260"], 0]);
  r = await run("هند ما بتيجي اليوم وبكره وريم مكانها", [E("هند", "absent"), E("هند", "absent", { day: "2026-12-29" }), E("ريم", "cover", { for_who: "هند" })]); eq("غياب يومين → البديل يومين", cov(r).map(c => c.slice(0, 5)), [["r1", "h1", MON, "2026-12-29", ""]]);
  r = await run("بدر يغطي ريم بكره", [E("بدر", "cover", { for_who: "ريم", day: "2026-12-29" })]); eq("بديل ليوم واحد لطبيبة فترتين", cov(r)[0], ["g1", "r1", "2026-12-29", "2026-12-29", "", [{ s: 570, e: 750 }, { s: 1080, e: 1380 }], [0, 1, 2, 3, 4, 6]]);
  r = await run("ريم بديلة هند", [E("ريم", "cover", { for_who: "هند" })], { vac: [["h1", "2026-12-26", "2027-01-03"]] }); eq("الغايبة إجازتها مسجّلة من قبل → لين ترجع", cov(r), [["r1", "h1", MON, "", "h1", SH, [0, 1, 2, 3, 4, 6]]]);
  r = await run("ريم بديلة هند", [E("ريم", "cover", { for_who: "هند" })]); eq("ما لها إجازة ولا يوم → نسأل لين متى", [r.evs.length, r.asks.length, r.asks[0]?.opts.length], [0, 1, 2]);
  r = await run("هند اجازه من بكره لين الخميس وريم بديلتها من 5 لين 9", [E("هند", "vacation", { start: "2026-12-29", end: THU }), E("ريم", "cover", { for_who: "هند", at: "17:00", until: "21:00" })]); eq("وقت مختلف للبديل", cov(r)[0][5], [{ s: 1020, e: 1260 }]);
  r = await run("د امل اجازه من بكره لين السبت وبديلتها ريم", [E("امل", "vacation", { start: "2026-12-29", end: "2027-01-02" }), E("ريم", "cover", { for_who: "امل" })]); const x = r.evs.find(e => e.__cover)?.__tmp;
  eq("الغايبة تداوم 3 أيام بس → البديلة تاخذ شفتها فيها، وباقي أيامها على دوامها", [x?.days, [...(x?.alts || []), { days: [], shifts: x?.shifts }].map(g => g.shifts.length).sort()], [[0, 1, 2, 3, 4, 6], [1, 2]]);
  r = await run("د لمى باطنه اجازه من بكره لين الخميس وبديلها لمى", [E("لمى", "vacation", { spec: "باطنه", start: "2026-12-29", end: THU }), E("لمى", "cover", { for_who: "لمى", for_spec: "باطنه" })]); eq("نفس الاسم للغايب والبديل → البديل الثاني", cov(r).map(c => c.slice(0, 2)), [["l2", "l1"]]);
  r = await run("د احمد الزهراني اجازه من بكره لين الخميس وبديله احمد", [E("احمد الزهراني", "vacation", { start: "2026-12-29", end: THU }), E("احمد", "cover", { for_who: "احمد الزهراني" })]); eq("بديل طبيب الأسنان = أحمد الأسنان", cov(r).map(c => c.slice(0, 2)), [["a2", "a1"]]);
  r = await run("د هند اجازه من بكره لين الخميس وبديلها د منصور", [E("هند", "vacation", { start: "2026-12-29", end: THU }), E("منصور", "cover", { for_who: "هند" })]); eq("البديل مو في الجدول → الإجازة تنحفظ والبديل ينسأل عنه", [out(r), r.asks.length], [[`vac|h1|2026-12-29|${THU}`], 1]);
  r = await run("د هند اجازه من بكره لين الخميس وسيكون بديلها د ريم بنفس الشفت", [THU_VAC[0]], { r2: THU_VAC }); eq("القراءة الأولى نست البديل → الثانية تطلعه ونسأل (ما اتفقوا)", [out(r).length, r.asks.length], [1, 1]);
  const w = world(st()), c = coverSchedule(w.byId("t1"), w.byId("s1"), w, MON); eq("دوام فترتين ينتقل كامل", c.shifts, [{ s: 540, e: 720 }, { s: 1020, e: 1320 }]); }

/* ---------- الأوقات والتواريخ ---------- */
{ let r = await run("د هند اليوم من ٥ الى ٩", [E("هند", "hours", { at: "17:00", until: "21:00" })]); eq("«من ٥ الى ٩» تنحفظ مثل ما فهمها الذكاء", [out(r), r.n2], [["starts_at|h1||1020|1260|"], 0]);
  r = await run("د هند اليوم من ٥ الى ٩", [E("هند", "hours", { at: "05:00", until: "21:00" })], { r2: [E("هند", "hours", { at: "17:00", until: "21:00" })] }); eq("5 الفجر لطبيبة مسائية → قراءة ثانية", out(r), ["starts_at|h1||1020|1260|"]);
  r = await run("سارة موجوده لين 12 بالليل", [E("سارة", "present", { until: "00:00" })]); eq("«12 بالليل» = نص الليل", [r.evs[0].until_min, r.asks.length], [1440, 0]);
  r = await run("هند مواعيد فقط من 5", [E("هند", "appointments_only", { at: "17:00" })]); eq("مواعيد فقط من 5", out(r), ["appointments_only|h1||1020||"]);
  r = await run("هند اليوم بس من 5 الى 7", [E("هند", "hours", { at: "17:00", until: "19:00" })]); eq("«بس من 5 الى 7» = اليوم مو أسبوع", [out(r), !!r.evs[0].__tmp], [["starts_at|h1||1020|1140|"], false]);
  r = await run("هند من ٥", [E("هند", "hours", { at: "17:00", until: "22:00" })], { r2: [E("هند", "hours", { at: "17:00" })] }); eq("وقت مخترع → الثانية تصححه", out(r), ["starts_at|h1||1020||"]);
  r = await run("هند من خمسه ونص لين تسعه", [E("هند", "hours", { at: "17:30", until: "21:00" })]); eq("الوقت مكتوب بالحروف", [out(r), r.asks.length], [["starts_at|h1||1050|1260|"], 0]);
  r = await run("فهد عام اليوم من ٢ الى ٨", [E("فهد", "hours", { spec: "عام", at: "02:00", until: "08:00" })]); eq("دوام الفجر للطبيب العام مقبول", [out(r), r.asks.length], [["starts_at|f2||120|480|"], 0]);
  r = await run("هند اجازه من 28/12 لين 5/1", [E("هند", "vacation", { start: "2026-12-28", end: "2026-01-05" })]); eq("آخر السنة: 5/1 = السنة الجاية", out(r), ["vac|h1|2026-12-28|2027-01-05"]);
  r = await run("هند اجازه من 28/12 لين 5/1", [E("هند", "vacation", { start: "2027-12-28", end: "2027-01-05" })], { iso: "2027-01-02" }); eq("بعد راس السنة: 28/12 = السنة اللي راحت", out(r), ["vac|h1|2026-12-28|2027-01-05"]);
  eq("nearYear", [nearYear("2026-01-05", "2026-12-28"), nearYear("2027-12-28", "2027-01-02"), nearYear("2027-02-10", "2026-12-28")], ["2027-01-05", "2026-12-28", "2027-02-10"]);
  r = await run("هند اجازه لين الخميس", [E("هند", "vacation", { start: MON, end: "2027-01-07" })], { r2: [E("هند", "vacation", { start: MON, end: THU })] }); eq("اختلفوا في نهاية الإجازة → سؤال بخيارين", [r.evs.length, r.asks[0]?.opts.length], [0, 2]);
  r = await run("هند اجازه ونبلغكم حين عودتها", [E("هند", "vacation", { open: true })]); eq("إجازة مفتوحة", out(r), [`vac|h1|${MON}|`]);
  r = await run("هند بكره ما بتجي", [E("هند", "absent", { day: "2026-12-29" })], { m: 60 }); eq("«بكره» بعد 12 بالليل → سؤال أي يوم", [r.evs.length, r.asks[0]?.opts.length], [0, 2]);
  r = await run("هند بكره ما بتجي", [E("هند", "absent", { day: "2026-12-29" })]); eq("«بكره» العصر → بكرة", out(r), ["absent_today|h1|2026-12-29|||"]);
  r = await run("هند هالاسبوع من بكره لين الخميس من 1 لين 8", [E("هند", "hours", { start: "2026-12-29", end: THU, at: "13:00", until: "20:00" })]); eq("دوام مؤقت لمدة", r.evs[0].__tmp, { from: "2026-12-29", until: THU, shifts: [{ s: 780, e: 1200 }] });
  r = await run("هند كل خميس من 9 لين 5", [E("هند", "schedule", { days: [4], at: "09:00", until: "17:00" })]); eq("«كل خميس» = الخميس بس", r.evs[0].__week, { days: [4], shifts: [{ s: 540, e: 1020 }], altOnly: true });
  r = await run("هند دوامها الثابت السبت والاحد من 4 لين 10 والاثنين والثلاثاء من 9 لين 5", [E("هند", "schedule", { days: [6, 0], at: "16:00", until: "22:00" }), E("هند", "schedule", { days: [1, 2], at: "09:00", until: "17:00" })]); eq("أيام بأوقات مختلفة = جدول واحد", [r.evs.length, r.evs[0].__week.days, r.evs[0].__week.alts.length], [1, [0, 1, 2, 6], 1]); }

/* ---------- التعارض مع المسجّل ---------- */
{ let r = await run("هند اجازه لين الخميس", [E("هند", "vacation", { end: THU })], { vac: [["h1", "2026-12-26", "2027-01-05"]] }); eq("مسجّلة أطول من الرسالة → سؤال (ما نقصّرها لحالنا)", [r.evs.length, r.asks[0]?.opts[0].evs[0].__set], [0, true]);
  r = await run("مددوا اجازه هند لين الثلاثاء 5/1", [E("هند", "vacation", { end: "2027-01-05" })], { vac: [["h1", "2026-12-26", THU]] }); eq("تمديد → ينحفظ بدون سؤال", [out(r), r.asks.length], [[`vac|h1|${MON}|2027-01-05`], 0]);
  r = await run("هند اجازه لين الخميس", [E("هند", "vacation", { end: THU })], { vac: [["h1", "2026-12-20", ""]] }); eq("كانت مفتوحة وانعرفت نهايتها → تنحفظ", [r.evs[0]?.__set, r.asks.length], [true, 0]);
  r = await run("هند موجوده وماهي في اجازه", [E("هند", "not_on_vacation")], { vac: [["h1", "2027-01-03", "2027-01-09"]] }); eq("«ماهي في إجازة» وعندها إجازة جاية → ما تنحذف، سؤال", [r.evs.length, r.asks.length], [0, 1]);
  r = await run("هند موجوده وماهي في اجازه", [E("هند", "not_on_vacation")]); eq("ما عندها إجازة أصلاً → موجودة", out(r), ["present|h1||||"]); }

/* ---------- المعنى ---------- */
{ let r = await run("بدر بكره في فرع الصفا", [E("بدر", "other_branch", { branch: "الصفا", day: "2026-12-29" })]); eq("يوم في فرع ثاني", out(r), ["branch|g1|صفا|2026-12-29"]);
  r = await run("موجوده هند وماهي في اجازه", [E("هند", "not_on_vacation")], { vac: [["h1", MON, THU]] }); eq("«ماهي في إجازة»", out(r), ["unvac|h1"]);
  r = await run("مين بديل هند؟", []); eq("سؤال = ولا شي وبدون قراءة ثانية", [r.evs.length, r.asks.length, r.n2], [0, 0, 0]);
  r = await run("هند وقف", [E("هند", "stop")], { r2: null }); eq("رسالة واضحة ما تحتاج الموديل الأقوى", [out(r), r.n2], [["stop|h1||||"], 0]);
  r = await run("هند اجازه لين الخميس", [E("هند", "vacation", { end: THU })], { r2: null }); eq("الموديل الأقوى ما رد والرسالة سليمة → تنحفظ", out(r), [`vac|h1|${MON}|${THU}`]);
  r = await run("هند وقف", [E("هند", "stop")], { unsure: true, r2: [E("هند", "stop")] }); eq("الأول مو متأكد والثاني اتفق معه → ينحفظ بدون سؤال", [out(r), r.asks.length], [["stop|h1||||"], 0]);
  r = await run("هند خلاص", [E("هند", "stop")], { unsure: true, unsure2: true, r2: [E("هند", "stop")] }); eq("الاثنين مو متأكدين → سؤال", [r.evs.length, r.asks.length], [0, 1]);
  r = await run("هند خلاص", [E("هند", "stop")], { unsure: true, r2: null }); eq("مو متأكد والموديل الأقوى ما رد → سؤال", [r.evs.length, r.asks.length], [0, 1]);
  r = await run("هند طلعت", [E("هند", "leaves")], { unsure: true, r2: [E("هند", "stop")] }); eq("اختلفوا في المعنى → سؤال بخيارين", [r.evs.length, r.asks[0]?.opts.length], [0, 2]);
  r = await run("هند وقف وساره فاضيه", [E("هند", "stop"), E("ساره", "free")], { unsure: true, r2: [E("هند", "stop"), E("ساره", "busy")] }); eq("اتفقوا على وحدة → تنحفظ، والثانية تنسأل", [out(r), r.asks.length], [["stop|h1||||"], 1]);
  r = await run("انا اليوم من 5", [E("طلال", "hours", { at: "17:00" })], { by: "د. طلال العنزي" }); eq("الطبيب يكتب عن نفسه", out(r), ["starts_at|t1||1020||"]); }

console.log(`\n${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
