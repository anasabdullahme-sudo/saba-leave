// (3.8.0) الخاص مع أنس من الرسالة لين الجدول: البديل، الأوقات، التصحيح، الشيل، السنة. ذكاء وواتساب وقاعدة وهميين، وأسماء خيالية.
// التشغيل: cd bot && node test/dm.new.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-dm-"));
process.env.UNDERSTAND = "old"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock(process.env.AT || "2026-12-28T18:00:00+03:00");
{ const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, ms >= 500 && ms < 3000 ? ms / 25 : ms, ...a); }   // انتظار ما بعد الحفظ أقصر في الاختبار
const { board, MON, TUE, THU } = await import("../ucases.js");
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls } = await import("../polls.js");
const G = await import("../group.js"), GD = await import("../guard.js"), RU = await import("../rules.js"), PR = await import("../prep.js"), WK = await import("../week.js");
const ADMIN = "500000001", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const db = fakeDb(), sock = fakeSock();
let ok = 0, bad = 0; const is = (c, n, x = "") => { if (c) { ok++; if (process.env.V) console.log("✅ " + n); } else { bad++; console.log("❌ " + n, typeof x === "string" ? x : JSON.stringify(x)); } };
const eq = (a, b, n, x = "") => is(JSON.stringify(a) === JSON.stringify(b), n, `\n   طلع: ${JSON.stringify(a)}\n   المفروض: ${JSON.stringify(b)}${x ? "\n   " + x : ""}`);
await db.doc("board/bawadi").set(board()); await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);
let next = null, calls = 0; _setAiMock(async () => { calls++; return next || { understood: "", reply: "تمام", actions: [] }; }); _setStrongMock(async () => ({ verdict: "ok" }));
const txt = x => x.content?.text || (x.content?.poll ? `[تصويت] ${x.content.poll.name}` : ""); let n = 0;
const dm = async (t, actions, { quoted = "", reply = "تمام" } = {}) => { next = { understood: "", reply, actions: actions || [] }; const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "a" + ++n }, message: quoted ? { extendedTextMessage: { text: t, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: t } }, "0" + ADMIN, t); await tick(50); return sock.sent.slice(at).filter(x => x.jid === adminJid).map(txt).join("\n"); };
const reset = async (o = {}) => { const b = board(); (o.vac || []).forEach(([id, s, e]) => b.vacations.push({ id: "v" + id + s, doctorId: id, name: id, start: s, end: e })); await db.doc("board/bawadi").set({ ...b, updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: [] }); await db.doc("board/bawadi_today").set({ date: MON, st: {}, events: [], scheduled: [], extra: [] }); await db.doc("bot/pending_clarify").set({ items: o.clar || [] }); for (const [k] of Object.entries(GD._guard.state.undo)) delete GD._guard.state.undo[k]; await tick(40); await dm("سلام", []); };
const B = () => db.peek("board/bawadi"), D = id => B().departments.flatMap(p => p.doctors).find(d => d.id === id), P = () => db.peek("board/bawadi_plan").items, ST = id => db.peek("board/bawadi_today").st?.[id], V = () => B().vacations.map(v => [v.doctorId, v.start, v.end || ""]);
const H = [{ s: 780, e: 1260 }], sh = [{ start_time: "13:00", end_time: "21:00" }], ab = id => ({ type: "status", doctor_id: id, kind: "absent_today" });

/* ---------- البديل المؤقت بكل صيغه ---------- */
{ const VAC = { type: "vacation", doctor_id: "h1", start_date: MON, end_date: THU };
  for (const [t, acts, n] of [
    ["د هند اجازه لين الخميس وسيكون بديلها د ريم بنفس الشفت", [VAC, { type: "schedule", doctor_id: "r1", mode: "all_days", shifts: sh, until_return_of: "h1" }], "الذكاء فهمها كاملة"],
    ["د هند اجازه لين الخميس وسيكون بديلها د ريم بنفس الشفت", [VAC], "الذكاء نسى البديلة"],
    ["د هند اجازه لين الخميس وسيكون بديلها د ريم بنفس الشفت", [VAC, { type: "schedule", doctor_id: "r1", mode: "all_days", shifts: sh }], "الذكاء ما قال لين متى (كان يسأل لمدة كم)"],
    ["د هند اجازه لين الخميس والبديله ريم", [VAC], "والبديلة ريم"], ["د هند اجازه لين الخميس ريم مكانها", [VAC], "ريم مكانها"], ["د هند اجازه لين الخميس\nريم بديله عن هند", [VAC], "بديلة عن"], ["د هند اجازه لين الخميس\nريم بديله هند", [VAC], "بديلة بدون عن"], ["د هند في اجازه وبتغطي عنها ريم", [VAC], null], ["ريم تغطي هند لانها اجازه لين الخميس", [VAC], "تغطي"], ["د هند اجازه لين الخميس وريم تنوب عنها", [VAC], null] ]) {
    await reset(); const r = await dm(t, acts); if (n === null) { is(!/لمدة كم/.test(r), "صيغة ما يعرفها الكود → ما يخرّب"); continue; }
    eq([V(), D("r1").shifts, D("r1").tmp?.back], [[["h1", MON, THU]], H, "h1"], "بديل: " + n, r); is(!/لمدة كم|أطبّق/.test(r), "بدون سؤال: " + n, r); }
  for (const [t, n] of [["مين بديل د هند", "سؤال"], ["لا تحط ريم بدل هند", "نفي"], ["ريم رفضت تغطي هند", "رفضت"], ["ريم كانت بدل هند امس", "أمس"], ["ريم بدل هند اليوم بس", "اليوم بس"]]) { await reset({ vac: [["h1", MON, THU]] }); await dm(t, []); eq([D("r1").tmp ?? null, D("r1").shifts.length], [null, 2], "ما يسوي بديل: " + n); }
  await reset(); const r7 = await dm("احمد القرني اجازه لين الخميس وبديله ريم بنفس الشفت", [{ type: "vacation", doctor_id: "a2", start_date: MON, end_date: THU }]); const w7 = WK.weekMap(D("r1")); eq([w7[1], w7[2], w7[4], w7[0]], ["[[960,1320]]", "[[960,1320]]", "[[960,1320]]", "[[570,750],[1080,1380]]"], "الغايب يداوم 3 أيام بس → البديلة تغطيها، وباقي أيامها على دوامها", r7);
  await reset(); await dm("هند اجازه من بكره لين الخميس وبديلها ريم", [{ type: "vacation", doctor_id: "h1", start_date: TUE, end_date: THU }]); eq([P().map(i => [i.doctorId, i.date, i.sch?.tmp?.back]), D("r1").tmp ?? null], [[["r1", TUE, "h1"]], null], "البديلة تبدأ مع إجازة الغايبة، مو اليوم");
  await reset(); await dm("ياسر نفس دوامه", [{ type: "schedule", doctor_id: "y1", mode: "all_days", shifts: [{ start_time: "09:00", end_time: "17:00" }] }]); eq(D("y1").shifts, [{ s: 840, e: 1320 }], "«نفس دوامه» لحالها = ما تغيّر شي"); }
/* ---------- سحب التقرير وكتب وقت جديد ---------- */
{ await reset(); const r = await dm("هند اليوم من 9 الصبح لين 5 العصر", [{ type: "status", doctor_id: "h1", kind: "starts_at", start_time: "09:00", end_time: "17:00" }]); eq([ST("h1")?.from, ST("h1")?.until], [540, 1020], "حفظ الوقت الأول");
  await dm("لا من 10 الصبح لين 6 المغرب", [{ type: "status", doctor_id: "h1", kind: "starts_at", start_time: "10:00", end_time: "18:00" }], { quoted: r }); eq([ST("h1")?.from, ST("h1")?.until], [600, 1080], "التصحيح ينحفظ بالوقت الجديد مو القديم"); }
/* ---------- كلام عادي أو طلب جديد ما يرجّع تغيير ---------- */
{ for (const t of ["مو غلط", "ما فيه غلط", "لا تتراجع", "لا ما ابي اتراجع", "لا ما عليك", "لا مو مشكله", "لا كذا تمام", "لا الله يعطيك العافيه", "لا خلاص", "لا انا بس حبيت اتاكد"]) { await reset(); await dm("هند غير متواجده اليوم", [ab("h1")]); await dm(t, []); eq(ST("h1")?.kind, "absent", `«${t}» ما ترجّع التغيير`); }
  await reset(); await dm("هند غير متواجده اليوم", [ab("h1")]); await dm("لا احد يدخل لدكتور ياسر الحين", [{ type: "status", doctor_id: "y1", kind: "stop" }]); eq([ST("h1")?.kind, ST("y1")?.kind], ["absent", "stop"], "«لا أحد يدخل لفلان» = طلب جديد");
  await reset(); const r = await dm("هند غير متواجده اليوم", [ab("h1")]); await dm("وبكره مو موجوده بعد", [{ ...ab("h1"), date: TUE }], { quoted: r }); eq([ST("h1")?.kind, P().map(i => i.date)], ["absent", [TUE]], "«وبكرة مو موجودة بعد» = زيادة مو تصحيح");
  // التصحيح الحقيقي يبقى شغال
  for (const [t, a] of [["لا بكره", { ...ab("h1"), date: TUE }], ["غلط، بكره مو اليوم", { ...ab("h1"), date: TUE }], ["لا قصدي ريم", ab("r1")], ["لا ريم", ab("r1")]]) { await reset(); await dm("هند غير متواجده اليوم", [ab("h1")]); await dm(t, [a]); eq(ST("h1") ?? null, null, `«${t}» ترجّع الغلط`); is(a.date ? P().some(i => i.doctorId === "h1" && i.date === TUE) : ST("r1")?.kind === "absent", `«${t}» وتحفظ الصح`); }
  // تقرير من القروب عن طبيب ثاني، وأنس يصحح كلامه هو
  await reset(); await dm("بدر غير متواجد بكره", [{ ...ab("g1"), date: TUE }]); const snap = await GD.snapshotFresh(["y1"]); await db.doc("board/bawadi_today").set({ ...db.peek("board/bawadi_today"), st: { y1: { kind: "stop", at: Date.now() } } }); GD.saveUndo("RZZ", { by: "أبو فيصل", text: "ياسر وقف", snap, what: "وقف" }); await tick(30);
  const U = Object.keys(GD._guard.state.undo).find(k => k.startsWith("U")); is(!!U && GD.corrTarget({ text: "لا بعد بكره", lastBot: "✅ أبو فيصل: ياسر وقف #RZZ" })?.code === U, "«لا بعد بكرة» بعد تقرير القروب → تصحيح كلامه هو، مو تغيير القروب"); is(GD.corrTarget({ text: "لا ياسر مو وقف", lastBot: "#RZZ" })?.code === "RZZ", "ذكر طبيب القروب → هو المقصود"); }
/* ---------- لمدة كم؟ ما تبلع طلب جديد ---------- */
{ await reset(); const q = await dm("ياسر من 5 العصر لين 9 بالليل", [{ type: "schedule", doctor_id: "y1", mode: "all_days", shifts: [{ start_time: "17:00", end_time: "21:00" }] }]); is(/لمدة كم/.test(q), "يسأل لمدة كم", q);
  await dm("هند اجازه من بكره لين الخميس", [{ type: "vacation", doctor_id: "h1", start_date: TUE, end_date: THU }]); eq([V(), D("y1").tmp ?? null], [[["h1", TUE, THU]], null], "طلب ثاني انحفظ، والسؤال ما انجاوب بالغلط"); 
  await reset(); await dm("سحر", []); await dm("هند دوامها ثابت من 9 لين 5", []); const q2 = await dm("ياسر من 5 العصر لين 9 بالليل", [{ type: "schedule", doctor_id: "y1", mode: "all_days", shifts: [{ start_time: "17:00", end_time: "21:00" }] }]); is(/لمدة كم/.test(q2) && D("y1").shifts[0].s === 840, "«ثابت» عن طبيب ثاني ما تخلي هذا دايم", q2); }
/* ---------- الإجازة: تقصير/إقفال/نهاية قبل البداية/الجاية ما تنلمس ---------- */
{ await reset({ vac: [["h1", MON, "2027-01-05"]] }); const r = await dm("هند اجازتها لين الخميس", [{ type: "vacation", doctor_id: "h1", start_date: MON, end_date: THU }]); eq(V(), [["h1", MON, THU]], "تقصير الإجازة ينحفظ فعلاً", r);
  await reset({ vac: [["h1", MON, ""]] }); await dm("هند اجازتها تخلص الخميس", [{ type: "vacation", doctor_id: "h1", start_date: MON, end_date: THU }]); eq(V(), [["h1", MON, THU]], "إجازة مفتوحة انعرفت نهايتها");
  await reset(); const r2 = await dm("هند اجازه", [{ type: "vacation", doctor_id: "h1", start_date: MON, end_date: "2026-01-03" }]); eq(V(), [], "نهاية قبل البداية ما تنحفظ"); is(/قبل بدايتها/.test(r2), "ويقول السبب", r2);
  await reset({ vac: [["h1", "2027-01-20", "2027-01-30"]] }); await dm("هند موجوده وماهي في اجازه", [{ type: "status", doctor_id: "h1", kind: "present" }]); eq(V().length, 1, "«ماهي في إجازة» ما تشيل إجازة بعد شهر");
  await reset({ vac: [["h1", MON, THU]] }); await dm("هند ماهي في اجازه", [{ type: "cancel_vacation", doctor_id: "h1" }]); eq(V().filter(v => !v[2] || v[2] >= MON), [], "والحالية تنشال"); }
/* ---------- أشيله من الجدول؟ ---------- */
{ const item = () => [{ code: "D7K", at: Date.now(), text: "د هند اخر دوام لها اليوم وريم تغطي مكانها", by: "أبو فيصل", evs: [], remove: { id: "h1", name: "هند الجهني", from: "" } }], Q = "👋 د. هند الجهني بيروح من الفرع؟  #D7K\nمن رسالة أبو فيصل: «د هند اخر دوام لها اليوم وريم تغطي مكانها»\n\nأشيله من الجدول؟ اسحب هذي الرسالة ورد «نعم» أو «لا».";
  for (const t of ["تمام خله", "اوكي لا تشيله", "نعم خله", "تمام مو الحين", "اوكي بعدين", "لا", "خليها", "تمام بس لا تشيله الحين خله لين اخر الشهر"]) { await reset({ clar: item() }); await dm(t, [{ type: "remove_doctor", doctor_id: "h1" }], { quoted: Q }); is(!!D("h1"), `«${t}» → يبقى في الجدول`); }
  for (const t of ["نعم", "تمام", "اوكي", "موافق", "ايوه شيله من الجدول", "نعم ما عاد يداوم"]) { await reset({ clar: item() }); await dm(t, [{ type: "remove_doctor", doctor_id: "r1" }], { quoted: Q }); is(!D("h1") && !!D("r1"), `«${t}» → ينشال اللي سأل عنه السؤال بس`); }
  await reset(); await dm("نعم", [{ type: "remove_doctor", doctor_id: "r1" }], { quoted: Q }); is(!!D("r1"), "سؤال قديم والذكاء سمّى طبيب ثاني → ما ينشال"); }
/* ---------- قواعد الوقت والسنة ---------- */
{ eq([RU.minutesInText("لين 12 بالليل").map(x => x.m), RU.minutesInText("من 12 الظهر").map(x => x.m), RU.minutesInText("لين 1 بالليل").map(x => x.m), RU.minutesInText("8 بالليل").map(x => x.m)], [[0], [720], [60], [1200]], "12 بالليل = نص الليل");
  await reset(); const s = PR.scanHours("د هند اليوم من ٥ الى ٩", Date.now())[0], s2 = PR.scanHours("د بدر بكره من 9 ل 5", Date.now())[0]; eq([s?.from, s?.until, s2?.from, s2?.until], [1020, 1260, 540, 1020], "«من ٥ إلى ٩» لطبيبة مسائية = ٥م–٩م");
  eq([WK.planOf("د هند بس من 5 الى 7", MON, 1, 12), !!WK.planOf("د هند هالاسبوع من 5 الى 7", MON, 1, 12)?.tmp], [null, true], "«بس من 5 إلى 7» مو أسبوع كامل");
  await reset(); await dm("هند اجازه من 28/12 لين 3/1", [{ type: "vacation", doctor_id: "h1", start_date: "28/12", end_date: "3/1" }]); eq(V(), [["h1", MON, "2027-01-03"]], "إجازة على راس السنة"); }
/* ---------- (3.8.6) الموافقة على اقتراح معروض: ينفّذ كامل، بالكود ---------- */
// 28/12: «تمام» على اقتراح فيه 4 → انحفظ واحد والباقي ضاع بسكات. و«نعم» على الحذف ترجّع نفس السؤال كل مرة (الذكاء ما قال إنها موافقة)
{ const ai = async (t, o, quoted = "") => { const at = sock.sent.length; let k = 0; _setAiMock(async () => { k++; return { understood: "", ...o }; }); await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "p" + ++n }, message: quoted ? { extendedTextMessage: { text: t, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: t } }, "0" + ADMIN, t); await tick(50); next = null; _setAiMock(async () => { calls++; return next || { understood: "", reply: "تمام", actions: [] }; }); return { r: sock.sent.slice(at).filter(x => x.jid === adminJid).map(txt).join("\n"), ai: k }; };
  const COV = { type: "schedule", doctor_id: "r1", mode: "all_days", shifts: sh, until_return_of: "h1" }, RM = { type: "remove_doctor", doctor_id: "y1", doctor_name: "ياسر" }, RB = { type: "remove_doctor", doctor_id: "g1", doctor_name: "بدر" }, say = "تمام، بشيل د. ياسر من الجدول نهائياً، والنظام بيسألك تأكيد قبل الحذف.";
  const st = () => [!!D("r1").tmp, !!D("y1")], both = async () => { await reset({ vac: [["h1", MON, THU]] }); return (await ai("ريم بديلة هند لين ترجع، و ياسر ينشال من الجدول نهائيا", { reply: "تمام", confirm_first: true, actions: [COV, RM] })).r; };
  const one = async () => { await reset(); return (await ai("شيل د ياسر من الجدول نهائيا", { reply: say, actions: [RM] })).r; };
  let q = await one(), a; is(/أطبّق؟ رد «نعم» أو «لا»/.test(q) && !/النظام/.test(q) && !!D("y1"), "الحذف: سؤال واضح بدون «النظام بيسألك»، وما انشال قبل الموافقة", q);
  for (const [t, quote] of [["نعم", 1], ["نعم", 0], ["ايوه طبق", 0], ["تمام", 1], ["👍", 0], ["اي نعم شيله", 1]]) { q = await one(); a = await ai(t, { reply: say, actions: [RM] }, quote ? q : ""); eq([!!D("y1"), a.ai], [false, 0], `«${t}»${quote ? " (سحب)" : ""} = ينشال من أول مرة وبدون الذكاء`, a.r); }
  q = await one(); a = await ai("نعم توكلنا على الله", { reply: say, actions: [RM] }, q); is(!D("y1"), "موافقة بكلام زايد والذكاء ما قال إنها موافقة = ينشال", a.r);
  for (const t of ["لا", "الغ", "❌"]) { q = await one(); a = await ai(t, { reply: say, use_proposal: true, actions: [] }); eq([!!D("y1"), a.ai], [true, 0], `«${t}» = ما ينشال`, a.r); a = await ai("نعم", { reply: "وش تقصد؟", actions: [] }, q); is(!!D("y1") && /اقتراح قديم/.test(a.r), `«نعم» على اقتراح انلغى بـ«${t}» ما تنفّذه`, a.r); }
  for (const t of ["تمام خله", "اوكي لا تشيله", "خلاص خله", "نعم بس مو الحين"]) for (const up of [true, false]) { await one(); a = await ai(t, { reply: "تمام", use_proposal: up, actions: up ? [] : [RM] }); is(!!D("y1"), `«${t}» ما تشيل الطبيب`, a.r); }
  for (const t of ["سلام", "كيف الزحمه اليوم", "وش صار على ياسر"]) { await one(); a = await ai(t, { reply: "هلا", use_proposal: true, actions: [] }); is(!!D("y1") && /أطبّق؟/.test(a.r), `«${t}» مو موافقة على الحذف حتى لو الذكاء قال إنها موافقة`, a.r); }
  await one(); a = await ai("خلاص طبقها", { reply: "تمام", use_proposal: true, actions: [] }); is(!D("y1"), "«خلاص طبقها» = موافقة", a.r);
  await one(); a = await ai("خلاص", { reply: "تمام", actions: [] }); eq([!!D("y1"), a.ai], [true, 1], "«خلاص» لحالها مو موافقة");
  await both(); a = await ai("تمام", { reply: "بطبّق", use_proposal: true, actions: [COV] }); eq([st(), a.ai, (a.r.match(/✅/g) || []).length], [[true, false], 0, 2], "اقتراح فيه تغييرين و«تمام» = الاثنين، وكل واحد عليه ✅", a.r);
  await both(); a = await ai("ايوه بس ريم الحين", { reply: "تمام", use_proposal: true, actions: [COV] }); eq(st(), [true, true], "موافقة على جزء = الجزء بس"); is(/⚠️ ما سويت هذا/.test(a.r) && /شيل د\. ياسر/.test(a.r), "والباقي ينكتب إنه ما انسوى", a.r);
  await both(); a = await ai("تمام خل ياسر", { reply: "تمام", use_proposal: true, actions: [] }); eq(st(), [true, true], "«تمام خل ياسر» = البديلة بس", a.r);
  q = await one(); await ai("شيل د بدر من الجدول نهائيا", { reply: "تمام", actions: [RB] }); a = await ai("نعم", { reply: "تمام", use_proposal: true, actions: [] }, q); eq([!!D("y1"), !!D("g1")], [true, true], "سحب اقتراح قديم عن طبيب ثاني ما ينفّذ الجديد", a.r);
  await one(); await ai("كيفك", { reply: "بخير", actions: [] }); a = await ai("تمام", { reply: "العفو", actions: [] }); eq([!!D("y1"), a.ai], [true, 1], "«تمام» بعد رسالة ثانية ما ترجع للاقتراح القديم");
  await reset({ vac: [["h1", MON, THU]] }); a = await ai("ريم بديلة هند، وياسر ينشال", { reply: "تمام، بطبّق:\n• د. ريم: بديلة د. هند\n• د. ياسر: ينشال من الجدول (بيسألك النظام تأكيد)", actions: [COV] }); is(/⚠️ ما سويت هذا[^\n]*\n• د\. ياسر: ينشال من الجدول$/m.test(a.r) && !/النظام/.test(a.r), "قال شي وما سواه → يكتبه بصراحة", a.r);
  await reset({ vac: [["h1", MON, THU]] }); a = await ai("ريم بديلة هند", { reply: "تمام، بطبّق:\n• د. ريم: بديلة د. هند", actions: [COV] }); is(!/ما سويت/.test(a.r), "كل اللي قاله انسوى → بدون تنبيه", a.r); }

void calls; console.log(`\n${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
