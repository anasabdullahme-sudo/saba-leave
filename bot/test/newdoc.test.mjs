// (3.8.4) الطبيب الجديد من الإعلان لين ينزل في الجدول + اللي له بديل = «غير متواجد». كل شي وهمي، والأسماء خيالية.
//   ١) قراءة الإعلان: الاسم، التخصص، القسم، يوم المباشرة، الدوام  ٢) سؤال أنس بدون بيانات زميله، وبدون ✅ قبل الإضافة
//   ٣) «نعم» → ينحفظ وينزل يوم مباشرته الساعة 12 بالليل  ٤) التعديل والإلغاء قبل ما ينزل  ٥) البديل ليوم واحد
// التشغيل: cd bot && node test/newdoc.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-384-"));
process.env.GUARD_ASK_WAIT_MIN = "0"; process.env.UNDERSTAND = "old"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock("2026-12-28T15:00:00+03:00");                                          // الإثنين 28/12 الساعة 3 العصر
{ const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, ms >= 500 && ms < 3000 ? ms / 25 : ms, ...a); }
const { board, MON, TUE, THU } = await import("../ucases.js"), WED = "2026-12-30";
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls, firePoll } = await import("../polls.js");
const { announce, startIn, depFor, extrasIn, cleanName } = await import("../newdoc.js");
const { coverRest } = await import("../rules.js");
const { _umode } = await import("../umode.js");
const G = await import("../group.js");
const ADMIN = "500000001", GROUP = "120363000000000001@g.us", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
let ok = 0, bad = 0; const is = (c, n, x = "") => { if (c) { ok++; if (process.env.V) console.log("✅ " + n); } else { bad++; console.log("❌ " + n, typeof x === "string" ? x : JSON.stringify(x)); } };
const eq = (a, b, n) => is(JSON.stringify(a) === JSON.stringify(b), n, `\n   طلع: ${JSON.stringify(a)}\n   المفروض: ${JSON.stringify(b)}`);

/* ---------- ١) قراءة الإعلان (بدون ذكاء) ---------- */
const BD = board(), known = n => /هند|بدر|طلال|ياسر الرشيدي/.test(n), A = t => announce(t, { today: MON, known }), short = a => a && [a.name, a.spec, a.start, a.shifts.map(x => [x.s, x.e]).flat(), a.strong];
for (const [t, want] of [
  ["سابا 1\nابتداء من يوم الاربعاء سوف يباشر الدكتور ياسر الحمدان اخصائي طب اسنان الاسرة\nالخدمات الذي يقوم بها :\nعلاج الجذور\nعلاج التسوس\n\nدوام الطبيب من الساعة 1 مساءً الى الساعه ٩ مساءً", ["ياسر الحمدان", "أخصائي طب أسنان الأسرة", WED, [780, 1260], true]],
  ["نرحب بالدكتورة ليلى الفهد استشارية نساء وولادة تنضم لفريق العمل من بكره", ["ليلى الفهد", "استشارية نساء وولادة", TUE, [], true]],
  ["د. مازن السعدي اخصائي جلديه يباشر معنا الاحد 3/1 دوامه من 2 الى 10", ["مازن السعدي", "أخصائي جلدية", "2027-01-03", [840, 1320], true]],
  ["سيباشر الدكتور/ ماجد السالم - أخصائي أسنان أطفال - يوم الأربعاء الموافق 30/12/2026 ودوامه من الأحد إلى الخميس من ١ م الى ٩ م", ["ماجد السالم", "أخصائي أسنان أطفال", WED, [780, 1260], true]],
  ["طبيب جديد د سامر الخطيب عظام من يوم السبت دوامه من 9 ص الى 5 م", ["سامر الخطيب", "عظام", "2027-01-02", [540, 1020], true]],
  ["د. خالد يباشر الاربعاء", ["خالد", "", WED, [], false]], ["د. منصور تبدا من 5 الى 9", ["منصور", "", "", [1020, 1260], false]],                       // بدون تخصص ولا دوام = مو أكيد إنه جديد
]) eq(short(A(t)), want, `إعلان: «${t.replace(/\n/g, " ").slice(0, 60)}»`);
for (const t of ["د هند تباشر الاربعاء", "د. ماجد يباشر بعد الاجازه الاحد", "متى يباشر الدكتور ياسر الحمدان؟", "الدكتور ياسر الحمدان ما راح يباشر الاربعاء", "ينضم الينا الدكتور ياسر الحمدان والدكتور مازن السعدي من الاحد", "د هند وقف", "السلام عليكم", "الدكتورة هند الاسبوع هذا فقط سوف يتم تغير دوامها من ١ الى ٨ والاسبوع القادم يبدا التغير وبيكون ثابت"]) eq(A(t), null, `مو إعلان: «${t}»`);
for (const [s, want] of [["أخصائي طب أسنان الأسرة", "p1"], ["أخصائي أسنان أطفال", "p1"], ["طب أسرة", "p5"], ["استشاري جراحة عظام", "p11"], ["أخصائي", undefined]]) eq(depFor(s, BD.departments)?.id, want, `قسم «${s}»`);
eq(startIn("دوامه من الاحد الى الخميس", MON), "", "«من الأحد إلى الخميس» أيام دوام، مو يوم مباشرة");
eq(startIn("يباشر بعد بكره", MON), WED, "بعد بكرة"); eq(startIn("ابتداء من 5/1", MON), "2027-01-05", "5/1 آخر السنة = السنة الجاية");
eq(extrasIn("نعم غرفته 12 وتحويلته ١٠٤٠ وكشفيته 150"), { room: "12", ext: "1040", fee: "150" }, "الغرفة والتحويلة والكشفية");
eq(cleanName("د. ياسر الحمدان – أخصائي أسنان"), { name: "ياسر الحمدان", spec: "أخصائي أسنان" }, "الاسم بدون التخصص");
for (const [s, c, w, n] of [[[[720, 1200]], [[720, 1200]], "all", "كل الشفت"], [[[720, 1200]], [[960, 1200]], { s: 720, e: 960 }, "آخر الشفت"], [[[720, 1200]], [[720, 900]], { s: 900, e: 1200 }, "أول الشفت"], [[[720, 1200]], [[840, 960]], null, "نص الشفت"], [[[540, 720], [1020, 1320]], [[1020, 1320]], { s: 540, e: 720 }, "فترة من فترتين"], [[[1320, 360]], [[1320, 360]], "all", "شفت ليلي"], [[[540, 720]], [[1020, 1200]], null, "وقت ما يداومه"]]) eq(coverRest(s.map(([a, b]) => ({ s: a, e: b })), c.map(([a, b]) => ({ s: a, e: b }))), w, "باقي دوام المُغطّى: " + n);

/* ---------- البوت كامل ---------- */
await db.doc("board/bawadi").set(BD); await db.doc("board/bawadi_plan").set({ items: [] }); initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);
let grp = [], act = null, dmCalls = 0;
_setAiMock(async ({ label }) => { if (label === "الخاص") { dmCalls++; return act || { understood: "", reply: "تمام.", actions: [] }; } if (label === "القروب" || /فهم القروب/.test(label)) return { events: grp, unclear: false }; return null; });
_setStrongMock(async q => /فهم القروب/.test(q.label) ? { events: grp } : { verdict: "ok" });
const txt = x => x.content?.text || (x.content?.poll ? `[تصويت] ${x.content.poll.name} || ${x.content.poll.values.join(" | ")}` : ""), react = l => l.filter(x => x.content?.react?.text === "✅" && x.jid === GROUP); let n = 0;
const T = "ابتداء من يوم الاربعاء سوف يباشر الدكتور ياسر الحمدان اخصائي طب اسنان الاسرة\nدوام الطبيب من الساعة 1 مساءً الى الساعه ٩ مساءً";
const send = async (text, evs = []) => { grp = evs; const at = sock.sent.length; await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "G" + ++n, participant: "966511111111@s.whatsapp.net" }, pushName: "Reem", messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: text } }); await tick(120); return sock.sent.slice(at); };
const dm = async (text, { quoted = "", actions = null } = {}) => { act = actions ? { understood: "", reply: "تمام.", actions } : null; const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + ++n }, message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } }, "0" + ADMIN, text); await tick(120); return sock.sent.slice(at); };
const reset = async () => { await db.doc("board/bawadi").set({ ...board(), updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: [] }); await db.doc("board/bawadi_today").set({ date: MON, st: {}, events: [], scheduled: [], extra: [] }); await db.doc("bot/pending_doctors").set({ items: [] }); await tick(40); };
const DOC = k => db.peek("board/bawadi").departments.flatMap(p => p.doctors.map(d => ({ ...d, dep: p.id }))).find(d => d.name.includes(k)), PL = () => db.peek("board/bawadi_plan").items.filter(i => i.kind === "add_doctor"), PD = () => db.peek("bot/pending_doctors")?.items || [], ST = id => db.peek("board/bawadi_today").st?.[id];
const all = l => l.map(txt).join("\n---\n"), toOwner = l => l.filter(x => txt(x)).every(x => x.jid === adminJid);

/* ---------- ٢) السؤال: نفس النتيجة مهما قراها الذكاء ---------- */
const NEW = { doctor_id: "", name: "ياسر الحمدان", dept: "الأسنان", kind: "new_doctor", from_time: "13:00", to_time: "21:00" };
for (const [nm, evs] of [["طبيب جديد", [NEW]], ["قسم غلط (طب أسرة)", [{ ...NEW, dept: "طب اسرة" }]], ["قراها رجوع من إجازة", [{ ...NEW, kind: "returns", start_date: WED }]], ["ما طلّع شي", []], ["حطها على ياسر الثاني", [{ doctor_id: "y1", name: "ياسر الرشيدي", kind: "returns", start_date: WED }]], ["بغرفة وكشفية مو مكتوبة", [{ ...NEW, room: "15", ext: "1038", fee: "45" }]]]) {
  await reset(); const s = await send(T, evs), q = all(s), it = PD()[0] || {};
  is(/أضيفه للجدول؟/.test(q) && /د\. ياسر الحمدان – أخصائي طب أسنان الأسرة/.test(q) && /القسم: الأسنان/.test(q) && /يباشر: الأربعاء 30\/12/.test(q), `«${nm}» → سؤال «أضيفه؟» بيوم المباشرة والتخصص`, q);
  eq([it.start, it.depId, it.shifts, it.room, it.ext, it.fee], [WED, "p1", [{ s: 780, e: 1260 }], "", "", ""], `«${nm}» → الناقص يبقى ناقص (ما ينسخ من زميله)`);
  is(/ناقص: الغرفة، التحويلة، الكشفية/.test(q) && /بنفس الاسم الأول: د\. ياسر الرشيدي/.test(q), `«${nm}» → يقول الناقص، وينبّه على نفس الاسم الأول`, q);
  is(!react(s).length && toOwner(s) && !DOC("الحمدان"), `«${nm}» → بدون ✅ قبل الإضافة، والسؤال لأنس بس`, s.map(x => [x.jid, txt(x) || x.content]));
}

/* ---------- ٣) «نعم» → ينزل يوم مباشرته ---------- */
{ await reset(); const q = txt((await send(T, [NEW])).find(x => /أضيفه للجدول؟/.test(txt(x)))), c0 = dmCalls, s = await dm("نعم غرفة 12 تحويلة 1040", { quoted: q });
  eq([PL().map(i => [i.date, i.doc.name, i.doc.depId, i.doc.room, i.doc.ext, i.doc.fee]), PD().length, dmCalls - c0], [[[WED, "ياسر الحمدان", "p1", "12", "1040", ""]], 0, 0], "«نعم غرفة 12 تحويلة 1040» → انحفظ ليوم مباشرته بالغرفة والتحويلة، بدون ذكاء");
  is(!DOC("الحمدان") && !react(s).length, "ما ينزل في الجدول اليوم، ولا ✅ في القروب للحين"); is(/ينزل في الجدول الأربعاء 30\/12/.test(all(s)) && /ناقص: الكشفية/.test(all(s)), "الرد: ينزل متى ووش الناقص", all(s));
  const again = await send(T, [NEW]); is(!/أضيفه للجدول؟/.test(all(again)) && !PD().length && PL().length === 1 && !react(again).length, "نفس الإعلان مرة ثانية → بدون سؤال جديد وبدون ✅", all(again));
  await G._g.applyPlans(); await tick(60); is(!DOC("الحمدان") && PL().length === 1, "قبل يومه ما ينزل");
  // ليلة الأربعاء
  const at = sock.sent.length; { const R = globalThis.Date; fixClock("2026-12-30T00:01:00+03:00"); await G._g.applyPlans(); await tick(150); globalThis.Date = R; }
  const d = DOC("الحمدان") || {}, s2 = sock.sent.slice(at); eq([d.name, d.dep, d.shifts, d.room, d.ext, d.fee || "", PL().length], ["ياسر الحمدان – أخصائي طب أسنان الأسرة", "p1", [{ s: 780, e: 1260 }], "12", "1040", "", 0], "ليلة الأربعاء نزل في الجدول بتخصصه ودوامه");
  is(react(s2).length === 1, "✅ على رسالة القروب بعد ما نزل فعلاً", s2.map(x => x.content)); is(/نزل في الجدول/.test(all(s2)) && /ناقص: الكشفية/.test(all(s2)) && toOwner(s2), "أنس انبلّغ إنه نزل ووش الناقص", all(s2)); }
{ await reset(); const q = txt((await send(T, [NEW])).find(x => /أضيفه للجدول؟/.test(txt(x)))); await dm("لا", { quoted: q }); eq([PL().length, PD().length], [0, 0], "«لا» → ما ينضاف"); }
{ await reset(); const s = await send("الدكتور ياسر الحمدان اخصائي اسنان يباشر اليوم دوامه من 1 م الى 9 م", [NEW]), q = txt(s.find(x => /أضيفه للجدول؟/.test(txt(x))) || {}), s2 = await dm("نعم", { quoted: q });
  is(!!DOC("الحمدان") && !PL().length && react(s2).length === 1, "يباشر اليوم → ينضاف الحين و✅ بعدها", [all(s), all(s2)]); }
{ await reset(); const old = { code: "K7M", at: Date.now(), name: "ياسر الحمدان", dept: "الأسنان", depId: "p1", days: [], shifts: [{ s: 780, e: 1260 }], room: "15", ext: "1038", fee: "45", by: "Reem", text: T }; await db.doc("bot/pending_doctors").set({ items: [old] }); await tick(30);
  await dm("نعم", { quoted: "🆕 طبيب مو موجود في الجدول  #K7M\nأضيفه للجدول؟ رد «نعم» أو «لا»" }); eq(PL().map(i => [i.date, i.doc.spec, i.doc.room, i.doc.ext, i.doc.fee]), [[WED, "أخصائي طب أسنان الأسرة", "", "", ""]], "سؤال قديم (قبل 3.8.4): يومه وتخصصه من النص، والمنسوخ من زميله ينمسح"); }

/* ---------- ٤) من الخاص + التعديل والإلغاء ---------- */
{ await reset(); let s = await dm(T, { actions: [{ type: "add_doctor", name: "ياسر الحمدان", dept: "طب اسرة", start_time: "13:00", end_time: "21:00", room: "33", fee: "150" }] });
  eq([PL().map(i => [i.date, i.doc.dept, i.doc.spec, i.doc.room, i.doc.fee]), !!DOC("الحمدان")], [[[WED, "الأسنان", "أخصائي طب أسنان الأسرة", "", ""]], false], "الخاص: ينزل يوم مباشرته، والقسم من التخصص المكتوب، وبدون أرقام من عنده");
  s = await dm("د ياسر الحمدان غرفته 14 وكشفيته 100", { actions: [{ type: "add_doctor", name: "ياسر الحمدان", room: "14", fee: "100" }] }); eq(PL().map(i => [i.date, i.doc.room, i.doc.fee, i.doc.shifts, i.doc.dept]), [[WED, "14", "100", [{ s: 780, e: 1260 }], "الأسنان"]], "تعديل قبل ما ينزل → يتغيّر المكتوب بس");
  const id = PL()[0].doctorId; await dm("د ياسر الحمدان تحويلته 1050", { actions: [{ type: "info", doctor_id: id, ext: "1050" }] }); eq(PL().map(i => [i.doc.ext, i.doc.room]), [["1050", "14"]], "«تحويلته 1050» برمزه في الخطة → ينحفظ معها");
  await dm("تراجع"); eq(PL().map(i => [i.doc.ext, i.doc.room]), [["", "14"]], "«تراجع» بعد تعديل → ترجع بياناته قبل التعديل");
  const c0 = dmCalls; s = await dm("الغ إضافة د. ياسر الحمدان"); eq([PL().length, dmCalls - c0], [0, 0], "«الغ إضافة د. …» → انلغت بدون ذكاء"); is(/لغيت إضافة/.test(all(s)), "الرد على الإلغاء", all(s)); }
{ await reset(); await dm(T, { actions: [{ type: "add_doctor", name: "ياسر الحمدان", start_time: "13:00", end_time: "21:00" }] }); const id = PL()[0]?.doctorId; await dm("الغ خطة د ياسر الحمدان", { actions: [{ type: "cancel_plan", doctor_id: id }] }); eq(PL().length, 0, "إلغاء من الذكاء (cancel_plan) → انلغت");
  await dm(T, { actions: [{ type: "add_doctor", name: "ياسر الحمدان", start_time: "13:00", end_time: "21:00" }] }); const s = await dm("د ياسر الحمدان اجازه بكره", { actions: [{ type: "status", doctor_id: PL()[0].doctorId, kind: "absent_today", date: TUE }] }); is(/لسى ما نزل في الجدول/.test(all(s)) && PL().length === 1, "حالة على طبيب لسى ما نزل → كلام واضح", all(s)); }

{ await reset(); await dm("مرحبا\n" + T, { actions: [{ type: "add_doctor", name: "ياسر الحمدان", start_time: "13:00", end_time: "21:00" }] }); const s = await send("مرحبا\n" + T, [NEW]); is(!s.length && PL().length === 1, "أنس كتبها في الخاص قبل القروب → بدون سؤال ثاني، وبدون ✅ لين ينزل", all(s)); }

{ await reset(); await dm("د هند غير متواجده اليوم", { actions: [{ type: "status", doctor_id: "h1", kind: "absent_today" }] }); await tick(30); const had = ST("h1")?.kind; await dm("ثانية\n" + T, { actions: [{ type: "add_doctor", name: "ياسر الحمدان", start_time: "13:00", end_time: "21:00" }] }); const k = PL().length, s = await dm("تراجع"); is(k === 1 && !PL().length && /لغيت إضافة/.test(all(s)) && had === "absent" && ST("h1")?.kind === "absent", "«تراجع» بعد الإضافة على طول → تلغي الإضافة نفسها، والتغيير اللي قبلها يبقى", all(s)); await dm("تراجع"); is(!ST("h1"), "«تراجع» الثانية → التغيير اللي قبلها"); }

/* ---------- خيار «طبيب جديد» ---------- */
{ await reset(); const s = await send("د. منصور يباشر الاربعاء", [{ doctor_id: "", name: "منصور", kind: "returns", start_date: WED }]), p = s.find(x => x.content?.poll); is(!!p && p.jid === adminJid && p.content.poll.values.some(v => /🆕 طبيب جديد: د\. منصور/.test(v)) && !react(s).length, "اسم مو في الجدول → خيار «🆕 طبيب جديد»", all(s));
  if (p) { const at = sock.sent.length; await firePoll("gq", p.content.poll.values.find(v => /طبيب جديد/.test(v)), { id: /#(G\w{3})/.exec(p.content.poll.name)?.[1] }, { say: async t => sock.sent.push({ jid: adminJid, content: { text: t } }) }); await tick(150); const s2 = sock.sent.slice(at); is(/أضيفه للجدول؟/.test(all(s2)) && !/انحفظت/.test(all(s2)) && !react(s2).length && PD()[0]?.start === WED, "اختاره → سؤال «أضيفه؟»، وما يقول انحفظت ولا يحط ✅", all(s2)); } }

/* ---------- القارئ الجديد ---------- */
_umode.reset({ mode: "new" });
{ const R = (who, kind, x = {}) => ({ who, kind, quote: "", ...x });
  for (const [nm, evs] of [["جديد", [R("ياسر الحمدان", "new_doctor", { spec: "اسنان" })]], ["رجوع", [R("ياسر الحمدان", "returns", { start: WED })]], ["ولا شي", []], ["على ياسر", [R("ياسر", "returns", { start: WED })]]]) { await reset(); const s = await send("نرحب بالدكتور ياسر الحمدان اخصائي اسنان ينضم لفريق العيادات يوم الاربعاء من 1 م لين 9 م", evs); is(/أضيفه للجدول؟/.test(all(s)) && PD()[0]?.start === WED && PD()[0]?.depId === "p1" && !react(s).length && toOwner(s), `الفهم الجديد قراها «${nm}» → نفس السؤال بدون ✅`, all(s)); }
  await reset(); let s = await send("ريم بدل هند اليوم بس", [R("ريم", "cover", { for_who: "هند", day: MON, quote: "ريم بدل هند اليوم بس" })]); eq([ST("r1")?.kind, ST("h1")?.kind], ["starts", "absent"], "«ريم بدل هند اليوم بس» → ريم بشفتها وهند غير متواجد"); is(react(s).length === 1, "وبعد الحفظ ✅");
  await reset(); s = await send("ريم بدل هند اليوم من 5 لين 9", [R("ريم", "cover", { for_who: "هند", day: MON, at: "17:00", until: "21:00" })]); eq([ST("h1")?.kind, ST("h1")?.from, ST("h1")?.until], ["starts", 780, 1020], "نص الشفت → هند يبقى لها الباقي (1م–5م)"); }
_umode.reset({ mode: "old" });

/* ---------- ٥) الطريقة الحالية والخاص: اللي له بديل = غير متواجد ---------- */
{ const SUB = { doctor_id: "r1", name: "ريم", kind: "starts_at", at_time: "13:00", until_time: "21:00" };
  await reset(); await send("ريم بدل هند اليوم من 1 الى 9", [SUB]); eq([ST("r1")?.kind, ST("h1")?.kind], ["starts", "absent"], "القروب (الحالي): هند غير متواجد");
  await reset(); await send("ريم مو بدل هند اليوم، دوامها من 1 الى 9", [SUB]); eq(ST("h1")?.kind, undefined, "نفي → ما نغيّر على هند");
  const S2 = { type: "status", doctor_id: "r1", kind: "starts_at", start_time: "13:00", end_time: "21:00" };
  await reset(); await dm("ريم بدل هند اليوم من 1 الى 9", { actions: [S2] }); eq([ST("r1")?.kind, ST("h1")?.kind], ["starts", "absent"], "الخاص: هند غير متواجد");
  await reset(); await dm("ريم دوامها اليوم من 1 الى 9", { actions: [S2] }); eq(ST("h1")?.kind, undefined, "بدون كلمة بديل → هند ما تتغيّر"); }

console.log(`\n${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
