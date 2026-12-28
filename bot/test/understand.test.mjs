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
{ let r = await run("ريم بدل هند اليوم بس", [E("ريم", "cover", { for_who: "هند", day: MON, quote: "ريم بدل هند اليوم بس" })]); eq("«اليوم بس» = دوام اليوم بشفت الغايبة، والغايبة غير متواجد", out(r), ["cover1|r1|h1||780|1260", "absent_today|h1||||"]);
  r = await run("هند ما بتيجي النهارده وريم مكانها", [E("هند", "absent"), E("ريم", "cover", { for_who: "هند" })]); eq("«ما بتيجي النهارده وريم مكانها» = اليوم بس وبدون سؤال", [out(r), r.asks.length], [["absent_today|h1||||", "cover1|r1|h1||780|1260"], 0]);
  r = await run("هند ما بتيجي اليوم وبكره وريم مكانها", [E("هند", "absent"), E("هند", "absent", { day: "2026-12-29" }), E("ريم", "cover", { for_who: "هند" })]); eq("غياب يومين → البديل يومين", cov(r).map(c => c.slice(0, 5)), [["r1", "h1", MON, "2026-12-29", ""]]);
  r = await run("بدر يغطي ريم بكره", [E("بدر", "cover", { for_who: "ريم", day: "2026-12-29" })]); eq("بديل ليوم واحد لطبيبة فترتين", cov(r)[0], ["g1", "r1", "2026-12-29", "2026-12-29", "", [{ s: 570, e: 750 }, { s: 1080, e: 1380 }], [0, 1, 2, 3, 4, 6]]);
  r = await run("ريم بديلة هند", [E("ريم", "cover", { for_who: "هند" })], { vac: [["h1", "2026-12-26", "2027-01-03"]] }); eq("الغايبة إجازتها مسجّلة من قبل → لين ترجع", cov(r), [["r1", "h1", MON, "", "h1", SH, [0, 1, 2, 3, 4, 6]]]);
  r = await run("ريم بديلة هند", [E("ريم", "cover", { for_who: "هند" })]); eq("ما لها إجازة ولا يوم → نسأل لين متى", [r.evs.length, r.asks.length, r.asks[0]?.opts.length, r.asks[0]?.opts.map(o => o.evs.find(e => e.doctor_id === "h1")?.kind)], [0, 1, 2, ["absent_today", "vacation"]]);
  r = await run("هند اجازه من بكره لين الخميس وريم بديلتها من 5 لين 9", [E("هند", "vacation", { start: "2026-12-29", end: THU }), E("ريم", "cover", { for_who: "هند", at: "17:00", until: "21:00" })]); eq("وقت مختلف للبديل", cov(r)[0][5], [{ s: 1020, e: 1260 }]);
  r = await run("د امل اجازه من بكره لين السبت وبديلتها ريم", [E("امل", "vacation", { start: "2026-12-29", end: "2027-01-02" }), E("ريم", "cover", { for_who: "امل" })]); const x = r.evs.find(e => e.__cover)?.__tmp;
  eq("الغايبة تداوم 3 أيام بس → البديلة تاخذ شفتها فيها، وباقي أيامها على دوامها", [x?.days, [...(x?.alts || []), { days: [], shifts: x?.shifts }].map(g => g.shifts.length).sort()], [[0, 1, 2, 3, 4, 6], [1, 2]]);
  r = await run("د لمى باطنه اجازه من بكره لين الخميس وبديلها لمى", [E("لمى", "vacation", { spec: "باطنه", start: "2026-12-29", end: THU }), E("لمى", "cover", { for_who: "لمى", for_spec: "باطنه" })]); eq("نفس الاسم للغايب والبديل → البديل الثاني", cov(r).map(c => c.slice(0, 2)), [["l2", "l1"]]);
  r = await run("د احمد الزهراني اجازه من بكره لين الخميس وبديله احمد", [E("احمد الزهراني", "vacation", { start: "2026-12-29", end: THU }), E("احمد", "cover", { for_who: "احمد الزهراني" })]); eq("بديل طبيب الأسنان = أحمد الأسنان", cov(r).map(c => c.slice(0, 2)), [["a2", "a1"]]);
  r = await run("د هند اجازه من بكره لين الخميس وبديلها د منصور", [E("هند", "vacation", { start: "2026-12-29", end: THU }), E("منصور", "cover", { for_who: "هند" })]); eq("البديل مو في الجدول → الإجازة تنحفظ والبديل ينسأل عنه", [out(r), r.asks.length], [[`vac|h1|2026-12-29|${THU}`], 1]);
  r = await run("د هند اجازه من بكره لين الخميس وسيكون بديلها د ريم بنفس الشفت", [THU_VAC[0]], { r2: THU_VAC }); eq("القراءة الأولى نست كلمة «بديلها» المكتوبة والثانية طلعتها → ناخذ الثانية بدون سؤال", [out(r).length, r.asks.length, r.second], [2, 0, "fixed"]);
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
  r = await run("هند اجازه لين الخميس", [E("هند", "vacation", { start: MON, end: "2027-01-07" })], { r2: [E("هند", "vacation", { start: MON, end: THU })] }); eq("«لين الخميس» بدون تاريخ = أقرب خميس، بدون سؤال", [out(r), r.asks.length], [[`vac|h1|${MON}|${THU}`], 0]);
  r = await run("هند اجازه لين الخميس القادم وبديلتها ريم", [E("هند", "vacation", { start: MON, end: "2027-01-07" }), E("ريم", "cover", { for_who: "هند" })], { r2: [E("هند", "vacation", { start: MON, end: THU }), E("ريم", "cover", { for_who: "هند" })] }); eq("«الخميس القادم» واختلفوا → سؤال، والبديلة جوا كل خيار (ما تنحفظ لحالها)", [r.evs.length, r.asks[0]?.opts.map(o => o.evs.map(e => e.doctor_id))], [0, [["h1", "r1"], ["h1", "r1"]]]);
  r = await run("لا بكره مو اليوم", [E("هند", "absent", { day: "2026-12-29" })], { quoted: "د هند غير متواجده اليوم" }); eq("«لا بكره مو اليوم» = غياب بكرة، واليوم ترجع", [out(r).sort(), r.asks.length], [["absent_today|h1|2026-12-29|||", "resume|h1||||"], 0]);
  r = await run("لا بكره مو اليوم", [E("هند", "present")], { quoted: "د هند غير متواجده اليوم", r2: [E("هند", "absent", { day: "2026-12-29" }), E("هند", "present")] }); eq("القراءة الأولى فاتتها «بكره» → الثانية", [out(r).sort(), r.asks.length], [["absent_today|h1|2026-12-29|||", "resume|h1||||"], 0]);
  r = await run("هند غير متواجده بكره", [E("هند", "absent", { day: "2026-12-29" })]); eq("بدون «مو اليوم» ما نضيف شي", out(r), ["absent_today|h1|2026-12-29|||"]);
  r = await run("د بدر يغطي د ساره اليوم", [E("بدر", "cover", { for_who: "ساره", day: MON })]); eq("«يغطي» مثل «بدل»: المُغطّى غير متواجد", out(r), ["cover1|g1|s1||720|1200", "absent_today|s1||||"]);
  r = await run("ريم بدل هند اليوم من 5 لين 9", [E("ريم", "cover", { for_who: "هند", day: MON, at: "17:00", until: "21:00" })]); eq("غطّت آخر الشفت → يبقى للغايبة أوله", out(r), ["cover1|r1|h1||1020|1260", "starts_at|h1||780|1020|"]);
  r = await run("ريم بدل هند اليوم من 5 لين 7", [E("ريم", "cover", { for_who: "هند", day: MON, at: "17:00", until: "19:00" })]); eq("نص الشفت من الوسط → ما نغيّر عليها", out(r), ["cover1|r1|h1||1020|1140"]);
  r = await run("هند اجازه اليوم وريم مكانها", [E("هند", "vacation", { start: MON, end: MON }), E("ريم", "cover", { for_who: "هند", day: MON })]); eq("في إجازة أصلاً → بدون حدث زايد", r.evs.filter(e => e.doctor_id === "h1").length, 1);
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

/* ---------- (3.8.1) نفس المعنى بأكثر من شكل → نفس الحفظ ---------- */
// من «اختبار الفهم» الحقيقي 28/12: الذكاء فاهم، بس يكتب الجواب بشكل ثاني (إجازة + راجع، بداية الإجازة في خانة يوم البديل، شفت الغايب مكتوب…).
{ const TUE = "2026-12-29", SAT = "2027-01-02", FRI = "2027-01-01", WED = W3, SHJ = JSON.stringify(SH), vt = E("هند", "vacation", { start: TUE, end: THU }), C = (x = {}) => E("ريم", "cover", { for_who: "هند", ...x }), V = x => E("هند", "vacation", x);
  const t1 = "د هند في اجازه من بكره والمباشره السبت", t2 = "د هند اجازه من بكره لين الخميس وسيكون بديلها د ريم بنفس الشفت", t3 = "نحيطكم علما ان الدكتوره هند الجهني باجازه اعتبارا من غدا الثلاثاء ولغاية الخميس وستغطي عنها الدكتوره ريم الشمري بنفس الدوام";
  const w1 = [`vac|h1|${TUE}|${FRI}`], w2 = [`vac|h1|${TUE}|${THU}`, `cover|r1|h1|back|${SHJ}|${TUE}`];
  for (const [n, t, evs, want] of [
 ["1 نهاية=يوم المباشرة",t1,[V({start:TUE,end:SAT})],w1],["1 إجازة+راجع",t1,[V({start:TUE,end:FRI}),E("هند","returns",{start:SAT})],w1],["1 إجازة مفتوحة+راجع",t1,[V({start:TUE,open:true}),E("هند","returns",{start:SAT})],w1],["1 نهاية+open",t1,[V({start:TUE,end:FRI,open:true})],w1],["1 نهاية=الخميس",t1,[V({start:TUE,end:THU})],w1],
 ["2 day=بداية",t2,[vt,C({day:TUE})],w2],["2 start/end",t2,[vt,C({start:TUE,end:THU})],w2],["2 day+start+end",t2,[vt,C({day:TUE,start:TUE,end:THU})],w2],["2 وقت الغايبة",t2,[vt,C({at:"13:00",until:"21:00"})],w2],["2 shifts الغايبة",t2,[vt,C({shifts:[{from:"13:00",to:"21:00"}]})],w2],["2 day+shifts",t2,[vt,C({day:TUE,shifts:[{from:"13:00",to:"21:00"}]})],w2],["2 شفت البديلة",t2,[vt,C({shifts:[{from:"09:30",to:"12:30"},{from:"18:00",to:"23:00"}]})],w2],["2 open",t2,[vt,C({open:true})],w2],
 ["3 day",t3,[V({who:"هند الجهني",start:TUE,end:THU}),E("ريم الشمري","cover",{for_who:"هند الجهني",day:TUE})],w2],
 ["يوم واحد مقصود","د هند اجازه من بكره لين الخميس وريم مكانها بكره بس",[vt,C({day:TUE})],[w2[0],"cover1|r1|h1|"+TUE+"|780|1260"]],
 ["يوم واحد مقصود 2","د هند اجازه لين الخميس وريم مكانها الاربعاء",[V({start:MON,end:THU}),C({day:WED})],[`vac|h1|${MON}|${THU}`,"cover1|r1|h1|"+WED+"|780|1260"]],
 ["غياب بمدة","ياسر غير متواجد اليوم وبكره",[E("ياسر","absent",{start:MON,end:TUE})],["absent_today|y1||||",`absent_today|y1|${TUE}|||`]],
 ["مواعيد until","هند تستقبل انتظار لين 6 وبعدها مواعيد فقط",[E("هند","appointments_only",{until:"18:00"})],["appointments_only|h1||1080||"]],
 ["فاضي+مواعيد","هند تستقبل انتظار لين 6 وبعدها مواعيد فقط",[E("هند","free",{until:"18:00"}),E("هند","appointments_only",{at:"18:00"})],["appointments_only|h1||1080||"]],
 ["دوام start فقط","بدر بكره من 10 ل 2",[E("بدر","hours",{start:TUE,end:TUE,at:"10:00",until:"14:00"})],[`starts_at|g1|${TUE}|600|840|`]],
 ["وقف+انتظار","ياسر وقف عنده 10 انتظار",[E("ياسر","busy",{waiting:10})],["stop|y1||||"]],["وقف انتظار","وقف انتظار د ياسر",[E("ياسر","stop")],["appointments_only|y1||||"]],["محمد 3 العصر","د محمد وقف",[E("محمد","stop")],["stop|b2||||"]],
  ]) { const r = await run(t, evs); eq(`شكل ثاني: ${n}`, [out(r).sort(), r.asks.length], [[...want].sort(), 0]); }
  // قريبة منها ومعناها غير: ما تتأثر
  for (const [t, evs, want] of [
 ["ياسر اجازه مفتوحه وهند تباشر السبت",[E("ياسر","vacation",{open:true}),E("هند","returns",{start:SAT})],[`vac|y1|${MON}|`,`ret|h1|${SAT}`]],
 ["ياسر اجازه مفتوحه وهند تباشر السبت (الذكاء نسى هند)",[E("ياسر","vacation",{open:true})],[`vac|y1|${MON}|`]],
 ["هند اجازه لين الخميس وترجع السبت",[E("هند","vacation",{end:THU})],[`vac|h1|${MON}|${THU}`]],
 ["هند اجازه من 28/12 والمباشره 5/1",[E("هند","vacation",{start:MON,end:"2027-01-05"})],[`vac|h1|${MON}|2027-01-04`]],
 ["هند اجازه من 28/12 لين 5/1 وتباشر 6/1",[E("هند","vacation",{start:MON,end:"2027-01-05"}),E("هند","returns",{start:"2027-01-06"})],[`vac|h1|${MON}|2027-01-05`]],
 ["هند اجازه وتباشر بكره",[E("هند","vacation",{}),E("هند","returns",{start:TUE})],[`vac|h1|${MON}|${MON}`]],
 ["هند تباشر السبت",[E("هند","returns",{start:SAT})],[`ret|h1|${SAT}`]],
 ["هند راجعه من اجازتها السبت",[E("هند","returns",{start:SAT})],[`ret|h1|${SAT}`]],
 ["وقف انتظار هند وياسر وقف",[E("هند","stop",{quote:"وقف انتظار هند"}),E("ياسر","stop",{quote:"ياسر وقف"})],["appointments_only|h1||||","stop|y1||||"]],
 ["هند وقف\nانتظار ياسر 5",[E("هند","stop",{quote:"هند وقف"}),E("ياسر","busy",{waiting:5,quote:"انتظار ياسر 5"})],["stop|h1||||","busy|y1||||"]],
 ["هند وقف، انتظار كثير عندها",[E("هند","stop")],["stop|h1||||"]],
 ["هند زحمه وياسر وقف",[E("هند","busy",{quote:"هند زحمه"}),E("ياسر","stop",{quote:"ياسر وقف"})],["busy|h1||||","stop|y1||||"]],
 ["هند زحمه وياسر وقف ",[E("هند","busy",{quote:"هند زحمه وياسر وقف"}),E("ياسر","stop",{quote:"هند زحمه وياسر وقف"})],["busy|h1||||","stop|y1||||"]],
 ["لا توقفون هند عندها 3 بس",[E("هند","busy",{waiting:3})],["busy|h1||||"]],
 ["هند ما وقفت عندها 3 انتظار",[E("هند","busy",{waiting:3})],["busy|h1||||"]],
 ["وقف انتظار هند لين 5",[E("هند","appointments_only",{until:"17:00"})],["appointments_only|h1||||"]],
 ["هند موجوده ومن 6 مواعيد فقط",[E("هند","present"),E("هند","appointments_only",{at:"18:00"})],["present|h1||||","appointments_only|h1||1080||"]],
 ["هند فاضيه وبعد 6 مواعيد فقط",[E("هند","free"),E("هند","appointments_only",{at:"18:00"})],["free|h1||||","appointments_only|h1||1080||"]],
 ["هند غير متواجده لين الخميس",[E("هند","absent",{end:THU})],[`vac|h1|${MON}|${THU}`]],
 ["هند ما بتجي بكره",[E("هند","absent",{start:TUE})],[`absent_today|h1|${TUE}|||`]],
 ["د هند اجازه لين الخميس وريم مكانها اليوم",[E("هند","vacation",{end:THU}),C({day:MON})],[`vac|h1|${MON}|${THU}`,"cover1|r1|h1||780|1260"]],
 ["د هند اجازه لين الخميس وريم مكانها",[E("هند","vacation",{end:THU}),C({day:MON})],[`vac|h1|${MON}|${THU}`,`cover|r1|h1|back|${SHJ}|${MON}`]],
 ["د هند اجازه بكره وبعده وريم مكانها",[E("هند","vacation",{start:TUE,end:WED}),C({day:TUE})],[`vac|h1|${TUE}|${WED}`,`cover|r1|h1|back|${SHJ}|${TUE}`]],
 ["د هند اجازه من بكره لين الخميس وريم مكانها من الاربعاء",[vt,C({start:WED,end:THU})],[`vac|h1|${TUE}|${THU}`,`cover|r1|h1|back|${SHJ}|${WED}`]],
 ["د هند اجازه من بكره والمباشره السبت وبديلتها ريم",[E("هند","vacation",{start:TUE,end:SAT}),C({start:TUE,end:SAT})],[`vac|h1|${TUE}|${FRI}`,`cover|r1|h1|back|${SHJ}|${TUE}`]],
 ["د هند اجازه من بكره لين الخميس وريم مكانها من 5 لين 9",[vt,C({at:"17:00",until:"21:00"})],[`vac|h1|${TUE}|${THU}`,`cover|r1|h1|back|[{"s":1020,"e":1260}]|${TUE}`]],
 ["د ريم اجازه من بكره لين الخميس وهند مكانها الفتره المسائيه",[E("ريم","vacation",{start:TUE,end:THU}),E("هند","cover",{for_who:"ريم",at:"18:00",until:"23:00"})],[`vac|r1|${TUE}|${THU}`,`cover|h1|r1|back|[{"s":1080,"e":1380}]|${TUE}`]],
 ["ريم بديلة هند",[C({day:MON})],"ASK"],
 ["هند اجازه من بكره لين الخميس وريم مكانها من 5",[vt,C({at:"17:00"})],"ASK"],
  ]) { const r = await run(t.replace(/ \(الذكاء.*/, ""), evs); eq(`قريبة: «${t}»`, want === "ASK" ? [r.asks.length > 0] : [out(r).sort(), r.asks.length], want === "ASK" ? [true] : [[...want].sort(), 0]); }
  let r = await run(t1, [E("هند", "returns", { start: SAT })]); eq("الاثنين فاتتهم مدة الإجازة المكتوبة → سؤال", [r.evs.length, r.asks.length], [0, 1]);
  r = await run(t1, [E("هند", "returns", { start: SAT })], { r2: [V({ start: TUE, end: SAT })] }); eq("الأولى فاتتها الإجازة والثانية لا → الثانية وبدون سؤال", [out(r), r.asks.length], [w1, 0]);
  r = await run(t2, [vt, C({ day: TUE })], { r2: [vt, C({ at: "13:00", until: "21:00" })] }); eq("كل قراءة بشكل → نفس المعنى، بدون سؤال", [out(r), r.asks.length, r.second], [w2, 0, "same"]);
  r = await run(t2, [vt], { r2: null }); eq("نست البديل والموديل الأقوى ما رد → سؤال، ما ينحفظ نص المعنى", [r.evs.length, r.asks.length], [0, 1]); }

/* ---------- (3.8.6) الذكاء متردد في الاسم والكود محدده من الجدول → بدون سؤال ---------- */
// من الاختبار الذاتي الحقيقي بعد 3.8.4 (28/12): «احمد اسنان وقف» وواحد منهم متواجد، والذكاء تردد في القراءتين → سأل زيادة
{ const uns = async (text, evs, question, o = {}) => { const S = { ...st(o) }; return understand({ text, quoted: o.quoted || "", by: "ريم", state: S }, async () => ({ events: evs, unsure: true, question })); };
  const A1 = [E("احمد", "stop", { spec: "اسنان" })];
  for (const q of ["تقصد أحمد الزهراني ولا أحمد القرني؟", "أي أحمد تقصد؟", "مين المقصود؟", "وقف أحمد الزهراني ولا أحمد القرني؟"]) { const r = await uns("احمد اسنان وقف", A1, q, { m: 15 * 60 }); eq(`واحد متواجد والذكاء سأل «${q}» → المتواجد بدون سؤال`, [out(r), r.asks.length, r.notes.length], [["stop|a1||||"], 0, 1]); }
  let r = await uns("احمد اسنان وقف", A1, "تقصد أحمد الزهراني ولا أحمد القرني؟", { m: 18 * 60 }); eq("الاثنين متواجدين → لازم يسأل، بخيارين", [r.evs.length, askIds(r)], [0, [["a1", "a2"]]]);
  for (const [t, evs, q] of [["احمد اسنان وقف", A1, "تقصد وقف الانتظار ولا وقف الاستقبال كله؟"], ["احمد اسنان وقف", A1, "اليوم ولا بكرة؟"], ["احمد اسنان وقف", A1, ""], ["هند وريم وقف", [E("هند", "stop")], "تقصد هند ولا ريم؟"], ["ريم بديلة هند اليوم بس", [E("ريم", "cover", { for_who: "هند", day: MON })], "مين البديل، هند ولا ريم؟"]]) { r = await uns(t, evs, q, { m: 15 * 60 }); eq(`تردد في المعنى يبقى سؤال: «${q || "بدون نص"}»`, [r.evs.length, r.asks.length], [0, 1]); } }

console.log(`\n${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
