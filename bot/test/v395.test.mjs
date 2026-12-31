// (3.9.5) جدول الأسبوع والمدة — من رسالة 31/12 («… ودكتورة فلانة تعود الى دوامها ⏎ السبت واحد واربعاء من ٤-١١ ⏎ …»): Firestore وواتساب وذكاء وهميين، وأسماء خيالية (ucases.js).
//   ١) «ودكتورة / والدكتور / ود.» (الواو لاصقة) = بداية طبيب جديد → جدول الأسبوع ينربط بصاحبته (كان البوت يعرض خيارات من أول وقت بس).
//   ٢) جدول أسبوع وما انربط بطبيب واحد → «الجدول حق مين؟» والجدول كامل.
//   ٣) ما انكتب «ثابت» ولا تاريخ نهاية → «ثابت ولا لتاريخ معين؟» (القروب والخاص). «ابتداء من السبت» لحالها = مو مكتوبة.
//   ٤) «٨-٤» ما تنقرا «8م – 4م»: الرقمين ينقرون كزوج.
// التشغيل: cd bot && node test/v395.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-395-"));
process.env.UNDERSTAND = "old"; process.env.GUARD_ASK_WAIT_MIN = "0"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock("2026-12-31T17:46:00+03:00");                                          // الخميس 31/12 العصر
const { board } = await import("../ucases.js");
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls, firePoll } = await import("../polls.js");
const G = await import("../group.js"), GD = await import("../guard.js"), W = await import("../week.js");
const { _shifts } = await import("../shifts.js");

const ADMIN = "500000001", GROUP = "120363000000000001@g.us", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const THU = "2026-12-31", SAT = "2027-01-02", J15 = "2027-01-15";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
await db.doc("board/bawadi").set(board()); await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);

let n = 0, fails = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { fails++; console.log("❌", name, typeof extra === "string" ? extra : JSON.stringify(extra)); } else if (process.env.V) console.log("✅", name); };
const eq = (a, b, name, extra = "") => ok(JSON.stringify(a) === JSON.stringify(b), name, `\n   طلع: ${JSON.stringify(a)}\n   المفروض: ${JSON.stringify(b)}${extra ? "\n   " + String(extra).slice(0, 900) : ""}`);
const txt = x => x.content?.text || (x.content?.poll ? "[تصويت] " + x.content.poll.name + " ⟦" + x.content.poll.values.join(" | ") + "⟧" : x.content?.react ? "[react " + x.content.react.text + "]" : "");
const toAdmin = (since = 0) => sock.sent.slice(since).filter(x => x.jid === adminJid).map(txt);
const polls = (since = 0) => sock.sent.slice(since).filter(x => x.content?.poll).map(x => ({ name: x.content.poll.name, values: x.content.poll.values, code: (/#(S[A-Z0-9]{2})/.exec(x.content.poll.name) || [])[1] }));
const B = () => db.peek("board/bawadi"), D = id => B().departments.flatMap(p => p.doctors).find(d => d.id === id), P = () => db.peek("board/bawadi_plan").items || [];
const pend = () => db.peek("bot/pending_clarify")?.items || [];
const planW = id => P().filter(i => i.doctorId === id && i.kind === "set_schedule").map(i => [i.date, (i.sch.days || []).join(""), (i.sch.shifts || []).map(x => x.s + "-" + x.e).join(","), (i.sch.alts || []).map(g => g.days.join("") + ":" + g.shifts.map(x => x.s + "-" + x.e).join(",")).join(" "), i.sch.tmp ? i.sch.tmp.until || "back:" + i.sch.tmp.back : ""]);
const WEEK3 = ["036", "960-1380", "12:540-1080 4:780-1320"];                     // السبت/الأحد/الأربعاء 4م–11م · الاثنين/الثلاثاء 9ص–6م · الخميس 1م–10م
let seq = 0;
const script = new Map(), dmScript = new Map();
const aiMock = async ({ contents, label }) => {
  const u = contents[contents.length - 1].parts.map(p => p.text || "").join("\n");
  if (label === "الخاص") { const k = [...dmScript.keys()].filter(k => u.endsWith(k)).sort((a, b) => b.length - a.length)[0]; return k ? dmScript.get(k) : { understood: "", reply: "تمام.", actions: [] }; }
  if (label !== "القروب") return null;
  const m = /الرسالة: «([\s\S]*?)»(\n|$)/.exec(u), key = m ? m[1] : "";
  return script.has(key) ? { events: script.get(key), unclear: false } : { events: [] };
};
_setAiMock(aiMock);
let pickMock = null;                                                             // المراجع (الحارس) لما ينسأل يختار
const strong = async q => (q.label === "المراجع الثاني" ? { verdict: "ok" } : q.label === "مراجعة الليل" ? { issues: [] } : q.label === "المراجع: اختيار" ? pickMock : null);
_setStrongMock(strong);
const send = async (text, evs, by = "Majed") => { script.set(text, evs); const at = sock.sent.length; await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "G" + (++seq), participant: "966511111111@s.whatsapp.net" }, pushName: by, messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: text } }); await tick(900); return at; };
const dm = async (text, actions, { quoted = "", reply = "تمام", wait = 700 } = {}) => { if (actions) dmScript.set(text, { understood: "", reply, actions }); const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + (++seq) }, message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } }, "0" + ADMIN, text); await tick(wait); return toAdmin(at).join("\n---\n"); };
const vote = async (code, label) => { const said = [], at = sock.sent.length; await firePoll("opt", label, { code }, { say: async x => { if (typeof x === "string") said.push(x); } }); await tick(500); return [...said, ...toAdmin(at)].join("\n---\n"); };
const reset = async (mut = null) => {
  const b = board(); if (mut) mut(b);
  await db.doc("board/bawadi").set({ ...b, updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: [] }); await db.doc("board/bawadi_today").set({ date: THU, st: {}, events: [], scheduled: [], extra: [] }); await db.doc("bot/pending_clarify").set({ items: [] });
  for (const k of Object.keys(GD._guard.state.undo)) delete GD._guard.state.undo[k];
  pickMock = null; await tick(40); for (let i = 0; i < 3; i++) await dm("سلام " + i, [], { wait: 30 });
  for (let i = 0; i < 12; i++) G._g.noteDm(`تنظيف سجل الخاص ${i} كلمات مختلفه عشوائيه رقم${i}`);   // الساعة مثبتة: رسالة خاص من اختبار سابق ما تنحسب «نفس اللي انكتب في الخاص قبل شوي»
};
const ROWS = "\nالسبت واحد واربعاء من ٤-١١ (٧ ساعات)\nوالاثنين والثلاثاء ٩-٦ ( ٩ ساعات)\nوالخميس من ١-١٠ ( ٩ ساعات )";
const REAL = k => `سابا ${k}\nابتداء من يوم السبت القادم  دكتورة ريم تباشر بنفس الدوام من ٨-٤\nودكتورة هند تعود الى دوامها` + ROWS;
const ev1 = { name: "ريم", kind: "schedule_change", from_time: "08:00", to_time: "16:00", start_date: SAT };
const evH = (days = [6, 3]) => ({ name: "هند", kind: "schedule_change", days, from_time: "16:00", to_time: "23:00", start_date: SAT });

/* ---------- القواعد لحالها (week.js) ---------- */
{ const T = REAL(1), pl = x => { const p = W.planOf(x, THU, 4, 17); return p ? (p.week ? p.week.groups.length + "g" : "") + (p.tmp ? "+tmp" : "") : "-"; };
  eq(pl(T), "-", "طبيبتين في الرسالة («ودكتورة») → مو جدول لطبيبة وحدة");
  eq(W.tableIn(T, THU, 4)?.groups.map(g => g.days.join("")), ["036", "12", "4"], "بس الجدول نفسه ينقرا كامل (٣ مجموعات، و«واحد» = الأحد)");
  eq(W.tableIn(T, THU, 4)?.start, SAT, "وبدايته السبت الجاي");
  eq(T.split("\n").map(l => (W.isWeekRow(l) ? 1 : 0)).join(""), "000111", "أسطر الجدول: الثلاثة الأخيرة بس («ابتداء من يوم السبت … من ٨-٤» مو سطر جدول)");
  for (const [x, w] of [["ودكتورة هند تعود", true], ["والدكتور ياسر يرجع", true], ["ود. ياسر يرجع", true], ["فالدكتورة هند", true], ["و د/هند ترجع", true], ["دكتوره هند", true], ["د هند", true],
    ["السبت والاحد ٤-١١", false], ["ودي اقول شي", false], ["دوامها الجديد", false], ["الدوام من ٨-٤", false]]) eq(W.hasTitle(x), w, "لقب طبيب: " + x);
  for (const x of ["د هند دوامها:\nالسبت والاحد ٤-١١\nوالاثنين ٩-٦", "دكتورة هند تعود الى دوامها" + ROWS]) eq(pl(x), x.includes("الخميس") ? "3g" : "2g", "طبيبة وحدة — مثل قبل: " + x.split("\n")[0]);
  for (const [x, w] of [["دوامها ثابت", true], ["بشكل دائم", true], ["دوامها الثابت", true], ["على طول", true], ["كل اسبوع", true], ["دايم", true], ["من اليوم وطالع", true],
    ["ابتداء من السبت القادم دوامها", false], ["تعود الى دوامها", false], ["من يوم السبت", false], ["تباشر بنفس الدوام", false], ["دوامها الجديد", false]]) eq(W.permSaid(x), w, "«ثابت» مكتوبة؟ " + x);
  for (const [x, w] of [["دوامها لين 15/1", J15], ["الى يوم ١٥/١", J15], ["لغاية 15/1/2027", J15], ["حتى تاريخ 15/1", J15], ["لحد 15 / 1", J15],
    ["من السبت لين الاربعاء ٤-١١", null], ["لين الخميس", null], ["من 15/1", null], ["لين 20/12", null], ["دوامها ٤-١١", null]]) eq(W.endDateIn(x, THU, 4), w, "نهاية بتاريخ مكتوب: " + x);
  const sch = W.weekSch(W.tableIn(T, THU, 4).groups); eq(W.weekSch(W.groupsOf(sch)), sch, "groupsOf عكس weekSch"); }

/* ---------- ١) القروب: نفس شكل رسالة 31/12 — مهما رجّع الذكاء ---------- */
{ let k = 0;
  for (const [nm, evs] of [["الذكاء رجّع الاثنتين (والثانية أول سطر بس)", [ev1, evH()]], ["الذكاء رجّع الثانية بس", [evH()]], ["الذكاء ما رجّع شي", []], ["الذكاء رجّع الأولى بس", [ev1]],
    ["الذكاء رجّع ثلاث تغييرات للثانية", [ev1, evH([6, 0, 3]), { name: "هند", kind: "schedule_change", days: [1, 2], from_time: "09:00", to_time: "18:00" }, { name: "هند", kind: "schedule_change", days: [4], from_time: "13:00", to_time: "22:00" }]]]) {
    await reset(); const at = await send(REAL(++k), evs), A = toAdmin(at).join("\n"), ps = polls(at), ph = ps.find(p => /هند/.test(p.name));
    ok(!!ph && /جدول الأسبوع ثابت ولا لتاريخ معين/.test(ph.name), nm + " → سؤال «ثابت ولا لتاريخ معين؟» لصاحبة الجدول", A);
    eq(ph?.values, ["ثابت (بشكل دائم)", "لتاريخ معين — بكتب التاريخ", "ولا شي — تجاهلها", "✍️ غلط — بكتب الصح"], nm + " → خيارات السؤال", A);
    ok(/د\. هند الجهني — جدول أسبوع من السبت 02\/01:\nالسبت والأحد والأربعاء: 4م – 11م · الإثنين والثلاثاء: 9ص – 6م · الخميس: 1م – 10م/.test(A), nm + " → الجدول كامل مكتوب في السؤال", A);
    ok(!/كل سبت وأربعاء|أيام دوامه صارت السبت، الأربعاء/.test(A), nm + " → ما فيه خيارات من أول سطر بس", A);
    ok(!ps.some(p => /ريم/.test(p.name) && p.values.some(v => /4م – 11م|9ص – 6م|1م – 10م/.test(v))), nm + " → أوقات الجدول ما تنعرض على الطبيبة الأولى", ps);
    eq([planW("h1"), D("h1").shifts], [[], [{ s: 780, e: 1260 }]], nm + " → وما انحفظ شي قبل الجواب");
  } }

{ // الجواب: ثابت
  await reset(); let at = await send(REAL(11), [ev1, evH()]), code = polls(at).find(p => /هند/.test(p.name)).code;
  let r = await vote(code, "ثابت (بشكل دائم)");
  ok(/✅ انحفظ في الجدول وتأكدت منه: د\. هند الجهني — جدول أسبوع من السبت 02\/01 \(ثابت\):\nالسبت والأحد والأربعاء: 4م – 11م/.test(r), "«ثابت» → ينحفظ والرد فيه الجدول", r);
  eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "ينزل في خطة السبت كدوام ثابت (بدون «مؤقت»)");
  ok(!pend().some(i => i.code === code), "والسؤال انقفل");
  // لتاريخ معين → يكتب التاريخ
  await reset(); at = await send(REAL(12), [ev1, evH()]); code = polls(at).find(p => /هند/.test(p.name)).code;
  r = await vote(code, "لتاريخ معين — بكتب التاريخ");
  ok(new RegExp("اكتب لي لين متى: لين 15/1 / أسبوعين / لين يرجع د\\. فلان  #" + code).test(r), "«لتاريخ معين» → يطلب التاريخ", r);
  ok(pend().some(i => i.code === code) && !planW("h1").length, "والسؤال يبقى مفتوح وما انحفظ شي");
  r = await dm("لين 15/1", null, { wait: 900 });
  ok(/✅ انحفظ وتأكدت منه في الموقع: د\. هند الجهني — دوام مؤقت من السبت 02\/01 لين الجمعة 15\/01:\n\s+السبت والأحد والأربعاء: 4م – 11م[\s\S]*وبعدها يرجع لدوامه/.test(r), "يكتب «لين 15/1» → مؤقت لين ذاك اليوم", r);
  eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), J15]], "ينزل في خطة السبت كدوام مؤقت لين 15/1 (جدول أسبوع كامل)");
  ok(!pend().some(i => i.code === code), "والسؤال انقفل بعد التاريخ");
  // يوم السبت: ينطبق ويحفظ الدوام الأصلي للرجوع
  fixClock("2027-01-02T08:00:00+03:00"); await G._g.applyPlans(); await tick(400);
  { const d = D("h1"); eq([d.workdays.slice().sort().join(""), d.shifts, (d.alts || []).length, d.tmp?.until, d.tmp?.base?.shifts, (d.tmp?.base?.workdays || []).slice().sort().join("")], ["012346", [{ s: 960, e: 1380 }], 2, J15, [{ s: 780, e: 1260 }], "012346"], "يوم السبت: الجدول المؤقت ينطبق والدوام الأصلي محفوظ للرجوع");
    eq([_shifts.tmpDue(d, J15), _shifts.tmpDue(d, "2027-01-16")], [false, true], "ويوم 16/1 يحين رجوعه لدوامه"); }
  fixClock("2026-12-31T17:46:00+03:00");
  // بدون ضغط: يكتب المدة على طول / «ثابت» / رقم
  await reset(); at = await send(REAL(13), [evH()]); code = polls(at).find(p => /هند/.test(p.name)).code;
  r = await dm("اسبوعين", null, { wait: 900 }); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), J15]], "يكتب «أسبوعين» بدون ضغط → مؤقت أسبوعين من السبت", r);
  await reset(); at = await send(REAL(14), [evH()]); code = polls(at).find(p => /هند/.test(p.name)).code;
  r = await dm("ثابت", null, { wait: 900 }); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "يكتب «ثابت» بدون ضغط → ثابت", r);
  ok(/✅/.test(r) && !/❌/.test(r), "والرد ✅", r);
  await reset(); at = await send(REAL(15), [evH()]); const q15 = toAdmin(at).find(x => /جدول أسبوع من/.test(x)); code = polls(at).find(p => /هند/.test(p.name)).code;
  r = await dm("1", null, { quoted: q15, wait: 900 }); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "يرد برقم «1» على السؤال → ثابت", r);
  await reset(); at = await send(REAL(16), [evH()]); code = polls(at).find(p => /هند/.test(p.name)).code;
  r = await vote(code, "ولا شي — تجاهلها"); ok(/تجاهلتها/.test(r) && !planW("h1").length && !pend().some(i => i.code === code), "«ولا شي» → ما ينحفظ شي والسؤال ينقفل", r); }

/* ---------- ٣) مكتوبة المدة → بدون سؤال ---------- */
{ await reset(); let at = await send("سابا 21\nابتداء من يوم السبت القادم دكتورة ريم تباشر بنفس الدوام من ٨-٤\nودكتورة هند تعود الى دوامها الثابت" + ROWS, [ev1, evH()]);
  ok(!polls(at).some(p => /هند/.test(p.name)), "«دوامها الثابت» مكتوبة → بدون سؤال", toAdmin(at));
  eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "وينحفظ ثابت من السبت");
  await reset(); at = await send("سابا 22\nابتداء من يوم السبت القادم دكتورة ريم تباشر بنفس الدوام من ٨-٤\nودكتورة هند دوامها لين 15/1" + ROWS, [ev1, evH()]);
  ok(!polls(at).some(p => /هند/.test(p.name)), "«لين 15/1» مكتوبة → بدون سؤال", toAdmin(at));
  eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), J15]], "وينحفظ مؤقت لين 15/1");
  await reset(); at = await send("دكتورة هند دوامها بشكل دائم من اليوم:" + ROWS, []);
  ok(!polls(at).length, "طبيبة وحدة + «بشكل دائم» → بدون سؤال", toAdmin(at));
  { const d = D("h1"); eq([d.workdays.slice().sort().join(""), d.shifts, (d.alts || []).length, !!d.tmp], ["012346", [{ s: 960, e: 1380 }], 2, false], "وينعدّل الجدول على طول (ثابت)"); }
  await reset(); at = await send("دكتورة هند دوامها الجديد:" + ROWS, []);
  ok(polls(at).some(p => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(p.name)), "طبيبة وحدة وما انكتبت المدة → ينسأل أنس (كان ينحفظ ثابت بدون سؤال)", toAdmin(at));
  eq([planW("h1"), D("h1").shifts, (D("h1").alts || []).length], [[], [{ s: 780, e: 1260 }], 0], "وما ينحفظ شي قبل الجواب");
  const code = polls(at).find(p => /هند/.test(p.name)).code, r = await vote(code, "لتاريخ معين — بكتب التاريخ"), r2 = await dm("لين 15/1", null, { wait: 900 });
  { const d = D("h1"); eq([d.shifts, (d.alts || []).length, d.tmp?.until, d.tmp?.base?.shifts], [[{ s: 960, e: 1380 }], 2, J15, [{ s: 780, e: 1260 }]], "بدون بداية + «لين 15/1» → مؤقت من اليوم والأصلي محفوظ", r + "\n" + r2); } }

/* ---------- ١ب) أسماء بدون «د.» ---------- */
{ await reset(); let at = await send("سابا 31\nابتداء من يوم السبت القادم ريم الشمري تباشر بنفس الدوام من ٨-٤\nوهند الجهني ترجع لدوامها" + ROWS, [ev1, evH()]);
  ok(polls(at).some(p => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(p.name)), "أسماء بدون لقب: الجدول لآخر وحدة انذكرت قبله", toAdmin(at));
  ok(!polls(at).some(p => /ريم/.test(p.name) && /جدول الأسبوع/.test(p.name)), "ومو للي قبلها");
  // الذكاء قال الجدول للأولى بالغلط → المكان يغلب
  await reset(); at = await send("سابا 32\nابتداء من يوم السبت القادم ريم الشمري تباشر بنفس الدوام من ٨-٤\nوهند الجهني ترجع لدوامها" + ROWS, [{ name: "ريم", kind: "schedule_change", days: [6, 3], from_time: "16:00", to_time: "23:00", start_date: SAT }]);
  ok(polls(at).some(p => /هند الجهني — جدول الأسبوع/.test(p.name)) && !polls(at).some(p => /ريم/.test(p.name) && /جدول الأسبوع/.test(p.name)), "الذكاء نسب الجدول للأولى → ينربط بصاحبته اللي فوقه", toAdmin(at)); }

/* ---------- ٢) ما انعرف الجدول حق مين ---------- */
{ const two = k => `سابا ${k}\nد هند الجهني بدل د ريم الشمري من السبت القادم` + ROWS;
  await reset(); let at = await send(two(41), [evH(), { name: "ريم", kind: "schedule_change", days: [6, 3], from_time: "16:00", to_time: "23:00", start_date: SAT }]), A = toAdmin(at).join("\n"), p = polls(at).find(x => /حق مين/.test(x.name));
  ok(!!p, "اسمين في سطر واحد قبل الجدول والذكاء رجّع الاثنتين → «جدول الأسبوع هذا حق مين؟»", A);
  eq(p?.values, ["د. هند الجهني", "د. ريم الشمري", "ولا شي — تجاهلها", "✍️ ولا واحد — بكتب الصح"], "وخياراته الطبيبتين", A);
  ok(/فيها جدول أسبوع من السبت 02\/01:\nالسبت والأحد والأربعاء: 4م – 11م · الإثنين والثلاثاء: 9ص – 6م · الخميس: 1م – 10م/.test(A) && !/كل أيامه|كل سبت وأربعاء/.test(A), "والجدول كامل معروض — بدون خيارات من أول سطر", A);
  eq(polls(at).length, 1, "وسؤال واحد بس", polls(at));
  let r = await vote(p.code, "د. هند الجهني"); const p2 = polls(at).find(x => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(x.name));
  ok(!!p2 && !planW("h1").length, "يختار الطبيبة → «ثابت ولا لتاريخ معين؟» (المدة مو مكتوبة)", r + "\n" + toAdmin(at).join("\n"));
  r = await vote(p2.code, "ثابت (بشكل دائم)"); eq([planW("h1"), planW("r1")], [[[SAT, "012346", ...WEEK3.slice(1), ""]], []], "ثم «ثابت» → ينحفظ لها هي بس", r);
  // نفسها والمدة مكتوبة → بعد اختيار الطبيبة ينحفظ على طول
  await reset(); at = await send(two(42) + "\nدوام ثابت", [evH(), { name: "ريم", kind: "schedule_change", days: [6, 3], from_time: "16:00", to_time: "23:00", start_date: SAT }]); p = polls(at).find(x => /حق مين/.test(x.name));
  r = await vote(p.code, "د. ريم الشمري"); eq([planW("r1"), planW("h1"), polls(at).length], [[[SAT, "012346", ...WEEK3.slice(1), ""]], [], 1], "«ثابت» مكتوبة → اختيار الطبيبة يكفي", r);
  // الذكاء رجّع تغيير لوحدة بس من الاسمين → ما نسأل «حق مين»
  await reset(); at = await send(two(43), [evH()]);
  ok(polls(at).some(x => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(x.name)) && !polls(at).some(x => /حق مين/.test(x.name)), "الذكاء حدد وحدة من الاسمين → الجدول لها (بدون «حق مين»)", toAdmin(at)); }

/* ---------- ٤) الوقت كزوج + خيار «لتاريخ معين» في استطلاع «وش المقصود؟» ---------- */
{ await reset(); let at = await send("د ريم الشمري دوامها صار من ٨-٤", [{ name: "ريم", kind: "schedule_change", from_time: "08:00", to_time: "16:00" }]), p = polls(at).find(x => /ريم/.test(x.name));
  ok(!!p && p.values.some(v => /8ص – 4م/.test(v)) && !p.values.some(v => /8م – 4م/.test(v)), "طبيبة دوامها مقسوم: «٨-٤» = 8ص – 4م (كانت 8م – 4م = 20 ساعة)", p);
  ok(p.values.includes("لتاريخ معين — بكتب التاريخ") && p.values.indexOf("لتاريخ معين — بكتب التاريخ") === p.values.indexOf("ولا شي — تجاهلها") - 1, "وفي الاستطلاع خيار «لتاريخ معين»", p);
  let r = await vote(p.code, "لتاريخ معين — بكتب التاريخ"); ok(/اكتب لي لين متى/.test(r) && pend().some(i => i.code === p.code), "«لتاريخ معين» → يطلب التاريخ والسؤال مفتوح", r);
  r = await dm("لين 15/1", null, { wait: 900 });
  { const d = D("r1"); eq([d.shifts, d.tmp?.until, d.tmp?.base?.shifts], [[{ s: 480, e: 960 }], J15, [{ s: 570, e: 750 }, { s: 1080, e: 1380 }]], "يكتب «لين 15/1» → 8ص–4م مؤقت لين 15/1 ويرجع لدوامه المقسوم", r); }
  await reset(); at = await send("د هند الجهني دوامها صار من ٨-٤", [{ name: "هند", kind: "schedule_change", from_time: "08:00", to_time: "16:00" }]); p = polls(at).find(x => /هند/.test(x.name));
  ok(!!p && p.values.some(v => /8ص – 4م/.test(v)) && !p.values.some(v => /8م/.test(v)), "طبيبة دوامها مسائي: «٨-٤» = 8ص – 4م", p);
  await reset(); at = await send("د هند الجهني دوامها صار من ٤-١١", [{ name: "هند", kind: "schedule_change", from_time: "16:00", to_time: "23:00" }]); p = polls(at).find(x => /هند/.test(x.name));
  ok(!!p && p.values.some(v => /كل أيامه .* صارت 4م – 11م/.test(v)), "وقت معقول يبقى مثل ما هو («٤-١١» = 4م – 11م)", p);
  r = await vote(p.code, p.values.find(v => /كل أيامه/.test(v))); eq([D("h1").shifts, !!D("h1").tmp], [[{ s: 960, e: 1380 }], false], "و«كل أيامه» تنحفظ ثابت مثل قبل", r); }

/* ---------- ٣ب) المراجع (الحارس) يختار بس لو المدة مكتوبة ---------- */
{ pickMock = null; await reset(); pickMock = { pick: 1, sure: true, why: "واضح" };
  let at = await send("د هند الجهني دوامها صار من ٤-١١ ", [{ name: "هند", kind: "schedule_change", from_time: "16:00", to_time: "23:00" }]);
  ok(polls(at).some(x => /هند/.test(x.name)) && D("h1").shifts[0].s === 780, "المدة مو مكتوبة → المراجع ما يختار، السؤال يوصل أنس", toAdmin(at));
  await reset(); pickMock = { pick: 1, sure: true, why: "مكتوب دائم" };
  at = await send("د هند الجهني دوامها الدائم صار من ٤-١١", [{ name: "هند", kind: "schedule_change", from_time: "16:00", to_time: "23:00" }]);
  ok(!polls(at).length && D("h1").shifts[0].s === 960, "«الدائم» مكتوبة → المراجع يختار مثل قبل", toAdmin(at));
  pickMock = null; }

/* ---------- ٣ج) الخاص: جدول أسبوع ---------- */
{ const wk = "\nالسبت والأحد والأربعاء من ٤ إلى ١١\nالاثنين والثلاثاء من ٩ إلى ٦\nالخميس من ١ إلى ١٠";
  await reset(); let r = await dm("د. هند دوامها الثابت ابتداء من السبت القادم:" + wk, []);
  ok(/✅ انحفظ وتأكدت منه في الموقع: د\. هند الجهني — دوام ثابت من السبت 02\/01:/.test(r) && !/⏳/.test(r), "الخاص: «دوامها الثابت ابتداء من السبت» → ينحفظ على طول (مثل قبل)", r);
  eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "ثابت من السبت");
  await reset(); r = await dm("د. هند دوامها ابتداء من السبت القادم:" + wk, []);
  ok(/⏳ ثابت ولا لتاريخ معين؟  #W\d\d/.test(r) && /السبت والأحد والأربعاء: 4م – 11م/.test(r) && /1️⃣ ثابت \(بشكل دائم\)/.test(r) && /أو اكتب لين متى: لين 15\/1/.test(r) && !/اليوم بس|بس\n/.test(r), "الخاص: ما انكتبت المدة → «⏳ ثابت ولا لتاريخ معين؟» والجدول كامل", r);
  eq(planW("h1"), [], "وما ينحفظ شي قبل الجواب");
  r = await dm("ثابت", null, { wait: 900 }); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "يرد «ثابت» → ثابت من السبت", r);
  await reset(); r = await dm("د. هند دوامها الجديد ابتداء من السبت القادم:" + wk, []); r = await dm("لين 15/1", null, { wait: 900 });
  ok(/دوام مؤقت من السبت 02\/01 لين الجمعة 15\/01/.test(r), "يرد «لين 15/1» → مؤقت", r); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), J15]], "مؤقت لين 15/1 في خطة السبت");
  await reset(); r = await dm("د. هند دوامها من السبت القادم:" + wk, []); r = await dm("1", null, { wait: 900 }); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "يرد «1» → ثابت", r);
  await reset(); r = await dm("د. هند دوامها لين 15/1 ابتداء من السبت القادم:" + wk, []);
  ok(!/⏳/.test(r) && /دوام مؤقت من السبت 02\/01 لين الجمعة 15\/01/.test(r), "الخاص: «لين 15/1» مكتوبة → مؤقت بدون سؤال", r); eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), J15]], "وينحفظ مؤقت");
  await reset(); r = await dm("د. هند دوامها من اليوم لين 15/1:" + wk, []);
  { const d = D("h1"); eq([d.shifts, (d.alts || []).length, d.tmp?.until, d.tmp?.base?.shifts], [[{ s: 960, e: 1380 }], 2, J15, [{ s: 780, e: 1260 }]], "الخاص: بدون بداية جاية → المؤقت ينطبق الحين والأصلي محفوظ", r); }
  // طبيب ثاني «ثابت» في سطره ما يخلي جدولها ثابت
  await reset(); r = await dm("د. هند دوامها ابتداء من السبت القادم:" + wk + "\nد ياسر دوامه ثابت مثل ما هو", []);
  ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && /هند الجهني/.test(r) && !planW("h1").length && !planW("y1").length, "«ثابت» في سطر طبيب ثاني ما تحسم جدولها (والجدول لها هي)", r);
  // نفس شكل رسالة 31/12 ملصوقة في الخاص: الجدول للثانية
  await reset(); r = await dm("ابتداء من يوم السبت القادم دكتورة ريم تباشر بنفس الدوام من ٨-٤\nودكتورة هند تعود الى دوامها الثابت" + ROWS, []);
  eq([planW("h1"), planW("r1")], [[[SAT, "012346", ...WEEK3.slice(1), ""]], []], "الخاص: رسالة الطبيبتين + «دوامها الثابت» → الجدول للثانية بس", r);
  await reset(); r = await dm("ابتداء من يوم السبت القادم دكتورة ريم تباشر بنفس الدوام من ٨-٤\nودكتورة هند تعود الى دوامها" + ROWS, []);
  ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && /د\. هند الجهني/.test(r) && /الخميس: 1م – 10م/.test(r) && !planW("h1").length && !planW("r1").length, "الخاص: نفسها بدون «ثابت» → ينسأل عن جدول الثانية", r);
  r = await dm("لين 15/1", null, { wait: 900 }); eq([planW("h1"), planW("r1")], [[[SAT, "012346", ...WEEK3.slice(1), J15]], []], "ثم «لين 15/1» → مؤقت للثانية بس", r);
  // الذكاء نسب الجدول للأولى (دوام من أول وقت) → المكان يغلب، وما ينحفظ للأولى شي من الجدول
  await reset(); r = await dm("من السبت القادم ريم الشمري تباشر\nوهند الجهني دوامها الثابت" + ROWS, [{ type: "schedule", doctor_id: "r1", mode: "only_days", days: [6, 0, 3], shifts: [{ start_time: "16:00", end_time: "23:00" }] }]);
  eq(planW("h1"), [[SAT, "012346", ...WEEK3.slice(1), ""]], "الخاص: أسماء بدون لقب — الجدول لصاحبته اللي فوقه", r);
  // اسمين في سطر واحد والذكاء رجّع للاثنتين → «الجدول حق مين؟» (ولا شي ينحفظ)
  await reset(); const at = sock.sent.length;
  r = await dm("د هند الجهني بدل د ريم الشمري من السبت القادم دوام ثابت" + ROWS, [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }, { type: "schedule", doctor_id: "r1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }]);
  const p = polls(at).find(x => /حق مين/.test(x.name));
  ok(!!p && /📋 في رسالتك جدول أسبوع من السبت 02\/01:  #S/.test(r) && /الخميس: 1م – 10م/.test(r) && !/كتب في القروب/.test(r), "الخاص: ما انعرف الجدول حق مين → «جدول الأسبوع هذا حق مين؟»", r);
  eq([planW("h1"), planW("r1"), D("h1").shifts, D("r1").shifts.length], [[], [], [{ s: 780, e: 1260 }], 2], "وما ينحفظ شي من أول وقت في الجدول");
  r = await vote(p.code, "د. هند الجهني"); eq([planW("h1"), planW("r1")], [[[SAT, "012346", ...WEEK3.slice(1), ""]], []], "يختار الطبيبة («ثابت» مكتوبة) → ينحفظ لها", r);
  ok(!/react/.test(r), "وبدون ✅ على رسالة قروب (السؤال من الخاص)", r); }

/* ---------- ٥) المدة المكتوبة بكل صيغها + بداية الجدول + جدول بسطر واحد ---------- */
{ const evN = { name: "هند", kind: "schedule_change", days: [6, 0, 3], from_time: "16:00", to_time: "23:00" }, onVac = b => b.vacations.push({ id: "vy1", doctorId: "y1", name: "ياسر الرشيدي", start: "2026-12-30", end: "2027-01-10" });
  const wk = "\nالسبت والأحد والأربعاء من ٤ إلى ١١\nالاثنين والثلاثاء من ٩ إلى ٦\nالخميس من ١ إلى ١٠", tmpOf = id => { const d = D(id); return [d.shifts, (d.alts || []).length, d.tmp?.until || d.tmp?.back || null, d.tmp?.base?.shifts || null]; };
  const NEW = [[{ s: 960, e: 1380 }], 2], OLD = [{ s: 780, e: 1260 }], ASK = /جدول الأسبوع ثابت ولا لتاريخ معين/;
  // بداية الجدول ما تنسحب من سطر طبيب ثاني («إجازة بكرة»)
  await reset(); let at = await send("د ياسر الرشيدي اجازه بكره\nود هند الجهني دوامها الجديد" + ROWS + "\n\nود ريم الشمري تتاخر اليوم ساعه", [{ name: "ياسر", kind: "vacation", start_date: "2027-01-01", end_date: "2027-01-01" }, evN, { name: "ريم", kind: "late", delay_minutes: 60 }]), A = toAdmin(at).join("\n");
  ok(/د\. هند الجهني — جدول أسبوع:\n/.test(A) && !/جدول أسبوع من/.test(A), "ثلاث أطباء: بداية جدول الوسطى ما تنسحب من «إجازة بكرة» حق الأول", A);
  ok(B().vacations.some(v => v.doctorId === "y1" && v.start === "2027-01-01") && polls(at).filter(p => ASK.test(p.name)).length === 1, "وإجازة الأول تنحفظ، والسؤال عن الجدول واحد");
  // جدول بسطر واحد بفواصل (كان كل الأيام تاخذ أول وقت كحالة يوم)
  await reset(); at = await send("د هند الجهني من السبت القادم دوامها السبت والاحد ٤-١١ ، الاثنين والثلاثاء ٩-٦ ، الخميس ١-١٠", [{ name: "هند", kind: "schedule_change", days: [6, 0], from_time: "16:00", to_time: "23:00" }]); A = toAdmin(at).join("\n");
  ok(/جدول أسبوع من السبت 02\/01:\nالسبت والأحد: 4م – 11م · الإثنين والثلاثاء: 9ص – 6م · الخميس: 1م – 10م/.test(A) && polls(at).some(p => ASK.test(p.name)), "جدول بسطر واحد بفواصل → ينقرا جدول كامل وينسأل عن مدته", A);
  eq(P().length, 0, "وما تنحفظ حالات يوم بأول وقت");
  // «لمدة أسبوعين» مكتوبة → مؤقت بدون سؤال
  await reset(); at = await send("د هند الجهني لمدة اسبوعين دوامها" + ROWS, [evN]);
  eq([polls(at).length, ...tmpOf("h1")], [0, ...NEW, "2027-01-13", OLD], "«لمدة أسبوعين» مكتوبة → مؤقت أسبوعين ويرجع لدوامه (كان ينحفظ يوم واحد)", toAdmin(at).join("\n"));
  await reset(); at = await send("د هند الجهني لمدة 10 ايام دوامها" + ROWS, [evN]);
  eq([polls(at).length, ...tmpOf("h1")], [0, ...NEW, "2027-01-09", OLD], "«لمدة 10 أيام» → مؤقت 10 أيام", toAdmin(at).join("\n"));
  // «هالأسبوع»: يوم الخميس نفسه → ينسأل · يوم الأحد → لين الخميس
  await reset(); at = await send("د هند الجهني هالاسبوع بس دوامها" + ROWS, [evN]);
  ok(polls(at).some(p => ASK.test(p.name)) && !D("h1").tmp && !P().length, "«هالأسبوع» والأسبوع خلص (اليوم الخميس) → ينسأل", toAdmin(at).join("\n"));
  fixClock("2027-01-03T10:00:00+03:00"); await reset(); await db.doc("board/bawadi_today").set({ date: "2027-01-03", st: {}, events: [], scheduled: [], extra: [] });
  at = await send("د هند الجهني هالاسبوع  بس دوامها" + ROWS, [evN]);
  eq([polls(at).length, ...tmpOf("h1")], [0, ...NEW, "2027-01-07", OLD], "«هالأسبوع» يوم الأحد → مؤقت لين الخميس ويرجع لدوامه", toAdmin(at).join("\n"));
  fixClock("2026-12-31T17:46:00+03:00");
  // «لين يرجع د. فلان»: فلان مجاز → مؤقت لين يرجع · مو مسجّل عليه إجازة → ينسأل (كان بيرجع لحاله بعد دقيقة)
  await reset(onVac); at = await send("د هند الجهني لين يرجع د ياسر دوامها" + ROWS, [evN]);
  eq([polls(at).length, ...tmpOf("h1")], [0, ...NEW, "y1", OLD], "«لين يرجع د. ياسر» وهو مجاز → مؤقت لين يرجع", toAdmin(at).join("\n"));
  await reset(onVac); at = await send("د هند الجهني الى ان يرجع د ياسر دوامها" + ROWS, []);
  eq([polls(at).length, ...tmpOf("h1")], [0, ...NEW, "y1", OLD], "«الى ان يرجع د. ياسر» والذكاء ما رجّع شي → نفسها (الجدول للأولى)", toAdmin(at).join("\n"));
  await reset(); at = await send("د هند الجهني لين يرجع د  ياسر دوامها" + ROWS, [evN]);
  ok(polls(at).some(p => ASK.test(p.name)) && !D("h1").tmp, "ياسر مو مسجّل عليه إجازة → ينسأل", toAdmin(at).join("\n"));
  const code = polls(at).find(p => ASK.test(p.name)).code; let r = await dm("لين يرجع د ياسر", null, { wait: 900 });
  ok(/مو مسجّل عليه إجازة/.test(r) && !D("h1").tmp && pend().some(i => i.code === code), "ويرد «لين يرجع د. ياسر» → يقول مو مسجّل عليه إجازة والسؤال يبقى", r);
  r = await dm("اسبوعين", null, { wait: 900 }); eq([...tmpOf("h1"), pend().some(i => i.code === code)], [...NEW, "2027-01-13", OLD, false], "ثم «أسبوعين» → مؤقت والسؤال ينقفل", r);
  // الخاص: نفس الصيغ
  await reset(); r = await dm("د. هند لمدة اسبوعين دوامها:" + wk, []);
  eq([/⏳/.test(r), ...tmpOf("h1")], [false, ...NEW, "2027-01-13", OLD], "الخاص: «لمدة أسبوعين» → مؤقت بدون سؤال", r);
  await reset(onVac); r = await dm("د. هند لين يرجع د. ياسر دوامها:" + wk, []);
  eq([/⏳/.test(r), ...tmpOf("h1"), tmpOf("y1")[2]], [false, ...NEW, "y1", OLD, null], "الخاص: «لين يرجع د. ياسر» وهو مجاز → مؤقت لين يرجع (والجدول للأولى)", r);
  await reset(); r = await dm("د. هند لين يرجع د.  ياسر دوامها:" + wk, []);
  ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && !D("h1").tmp, "الخاص: ياسر مو مجاز → ينسأل", r);
  await reset(); r = await dm("د. هند هالاسبوع دوامها:" + wk, []);
  ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && !D("h1").tmp, "الخاص: «هالأسبوع» يوم الخميس → ينسأل", r);
  await reset(); r = await dm("د. هند دوامها السبت والاحد ٤-١١ ، الاثنين والثلاثاء ٩-٦ ، الخميس ١-١٠ بشكل دائم", []);
  eq([D("h1").shifts, (D("h1").alts || []).length, !!D("h1").tmp], [[{ s: 960, e: 1380 }], 2, false], "الخاص: جدول بسطر واحد + «بشكل دائم» → ثابت", r); }

/* ---------- ٦) جدول توزيع بالأيام (كل يوم طبيب) مو جدول طبيب واحد + «اليوم» مع جدول ثابت + «ومن السبت» ---------- */
{ const sc = (name, days, f, t) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t }), ROSTER = "جدول الاسبوع\nالسبت: د هند الجهني ٤-١١\nالاحد: د ريم الشمري ٩-٦\nالاثنين: د ياسر الرشيدي ١-١٠";
  await reset(); let at = await send(ROSTER, [sc("هند", [6], "16:00", "23:00"), sc("ريم", [0], "09:00", "18:00"), sc("ياسر", [1], "13:00", "22:00")]);
  eq([polls(at).length, polls(at).some(p => /حق مين|جدول الأسبوع ثابت/.test(p.name))], [3, false], "جدول توزيع بالأيام → سؤال لكل طبيب مثل قبل (مو «الجدول حق مين؟»)", polls(at).map(p => p.name));
  ok(polls(at).find(p => /ريم/.test(p.name))?.values.some(v => /كل أحد 9ص – 6م/.test(v)), "و«٩-٦» لطبيبة دوامها مقسوم = 9ص – 6م (كانت 9م – 6م)", polls(at).find(p => /ريم/.test(p.name)));
  await reset(); at = sock.sent.length; let r = await dm(ROSTER, []);
  ok(!polls(at).length && !/جدول أسبوع/.test(r), "الخاص: نفسها → بدون «الجدول حق مين؟»", r);
  await reset(); at = await send("د هند الجهني اليوم دوامها ٥-٩\nومن السبت القادم دوامها الثابت\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦", [sc("هند", [6, 0], "16:00", "23:00")]);
  const st = db.peek("board/bawadi_today").st?.h1;
  eq([planW("h1"), P().length, st?.kind, polls(at).length], [[[SAT, "0126", "960-1380", "12:540-1080", ""]], 1, "starts", 0], "«اليوم دوامها ٥-٩ ⏎ ومن السبت القادم دوامها الثابت: …» → حالة اليوم + الجدول الثابت من السبت (كانت كل الأيام تاخذ ٥-٩)", toAdmin(at).join("\n"));
  eq(W.startOf("ومن السبت القادم دوامها", THU, 4), SAT, "«ومن السبت القادم» (بواو) = بداية"); }

/* ---------- ٧) ملاحظات المراجعة المستقلة (كل وحدة انعادت قبل الإصلاح وبعده) ---------- */
{ const sc = (name, days, f, t, x = {}) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t, ...x }), R2 = "\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦", R3 = "\nالسبت والاحد ٨-٤\nوالاثنين والثلاثاء ٩-٥";
  const ASK = /جدول الأسبوع ثابت ولا لتاريخ معين/, W2 = ["0126", "960-1380", "12:540-1080"], cur = id => { const d = D(id); return [d.shifts.map(x => x.s + "-" + x.e).join(","), (d.alts || []).map(g => g.days.join("") + ":" + g.shifts.map(x => x.s + "-" + x.e).join(",")).join(" "), !!d.tmp]; };
  const two = k => `سابا ${k}\nد هند الجهني بدل د ريم الشمري من السبت القادم` + ROWS, both = [sc("هند", [6, 3], "16:00", "23:00", { start_date: SAT }), sc("ريم", [6, 3], "16:00", "23:00", { start_date: SAT })];
  let at, r, p, A;
  // ١) ثلاث أطباء والوسطى بدون لقب: جدولها ما ينحفظ على الأولى
  await reset(); at = await send("د هند الجهني دوامها الثابت" + R2 + "\nريم الشمري دوامها الثابت" + R3 + "\nود ياسر الرشيدي يتاخر نص ساعه اليوم", [sc("هند", [6, 0], "16:00", "23:00"), sc("ريم", [6, 0], "08:00", "16:00"), { name: "ياسر", kind: "late", delay_minutes: 30 }]);
  eq([cur("h1"), cur("r1")], [["960-1380", "12:540-1080", false], ["480-960", "12:540-1020", false]], "طبيبة بدون لقب بين طبيبين بلقب → كل وحدة جدولها (كان جدول الثانية ينحفظ على الأولى)", toAdmin(at).join("\n"));
  // ٢) جواب مكتوب على «حق مين؟»
  await reset(); at = await send(two(71), both); p = polls(at).find(x => /حق مين/.test(x.name));
  eq(pend().find(i => i.code === p.code)?.doctorId, "", "سؤال «حق مين؟» بدون طبيب افتراضي");
  r = await dm("حق ريم لين 15/1", null, { wait: 900 });
  eq([planW("r1"), planW("h1"), pend().some(i => i.code === p.code)], [[[SAT, "012346", ...WEEK3.slice(1), J15]], [], false], "يكتب «حق ريم لين 15/1» → ينحفظ لريم (كان ينحفظ لأول مرشح)", r);
  await reset(); at = await send(two(72), both); p = polls(at).find(x => /حق مين/.test(x.name));
  r = await dm("لين 15/1", null, { wait: 900 }); ok(/الجدول لمين؟/.test(r) && !P().length && pend().some(i => i.code === p.code), "يكتب «لين 15/1» بدون اسم → يسأله لمين، وما ينحفظ شي", r);
  r = await dm("ريم", null, { wait: 900 }); ok(polls(at).some(x => /ريم الشمري — جدول الأسبوع ثابت ولا لتاريخ معين/.test(x.name)) && !P().length && !pend().some(i => i.code === p.code), "يكتب «ريم» بس → سؤال المدة لها وسؤال «حق مين؟» ينقفل", r);
  await reset(); at = await send(two(73), both); r = await dm("هند ثابت", null, { wait: 900 });
  eq([planW("h1"), planW("r1")], [[[SAT, "012346", ...WEEK3.slice(1), ""]], []], "يكتب «هند ثابت» → ثابت لهند", r);
  // ٣) الخاص: فعل الذكاء للطبيبة الثانية من أول سطر الجدول ما ينحفظ
  await reset(); r = await dm("من السبت القادم ريم الشمري تباشر \nوهند الجهني دوامها الثابت" + ROWS, [{ type: "schedule", doctor_id: "r1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }]);
  eq([planW("h1"), planW("r1"), cur("r1")[0]], [[[SAT, "012346", ...WEEK3.slice(1), ""]], [], "570-750,1080-1380"], "الخاص: الجدول لصاحبته، والثانية ما ينحفظ لها شي من أول سطر", r);
  // ٥) «ثابت» جواب سؤال سابق ما يحسم جدول طبيبة ثانية
  await reset(); await dm("د. هند دوامها من السبت القادم: " + R2, []); await dm("ثابت", null, { wait: 900 });
  r = await dm("د. ريم دوامها من السبت القادم: " + R3, []);
  ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && /ريم الشمري/.test(r) && !planW("r1").length && planW("h1").length === 1, "الخاص: «ثابت» اللي جاوب سؤال هند ما تحسم جدول ريم بعده", r);
  // ٦) تصحيح بالرد على سؤال البوت (نصه فيه كلمة «ثابت»)
  await reset(); at = await send("سابا 76\nد هند الجهني دوامها الجديد" + R2, [sc("هند", [6, 0], "16:00", "23:00")]); p = polls(at).find(x => ASK.test(x.name));
  r = await dm("لا الصح د. هند دوامها:\nالسبت والاحد ٥-١١\nوالاثنين والثلاثاء ٩-٦", [], { quoted: toAdmin(at).find(x => /جدول أسبوع/.test(x)) });
  ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && cur("h1")[0] === "780-1260", "تصحيح بالرد على سؤال البوت → ينسأل عن المدة (كلمة «ثابت» في نص السؤال ما تحسم)", r);
  r = await dm("ثابت", null, { wait: 900 }); eq([cur("h1"), pend().some(i => i.code === p.code)], [["1020-1380", "12:540-1080", false], false], "ثم «ثابت» → ينحفظ التصحيح، وسؤال القروب القديم ينقفل", r);
  // ٧) مدة الإجازة مو مدة الجدول
  await reset(); at = await send("د هند الجهني اجازه لين 15/1 وبعدها دوامها" + R2, [{ name: "هند", kind: "vacation", start_date: THU, end_date: J15 }, sc("هند", [6, 0], "16:00", "23:00")]); A = toAdmin(at).join("\n");
  ok(polls(at).some(x => ASK.test(x.name)) && /جدول أسبوع من السبت 16\/01/.test(A) && !D("h1").tmp && !planW("h1").length, "«إجازة لين 15/1 وبعدها دوامها: …» → ينسأل، والجدول من 16/1 (كان ينحفظ مؤقت لين 15/1 وقت الإجازة)", A);
  ok(B().vacations.some(v => v.doctorId === "h1" && v.end === J15), "والإجازة تنحفظ");
  await reset(); at = await send("د هند الجهني هالاسبوع اجازه\nومن السبت القادم دوامها" + R2, [sc("هند", [6, 0], "16:00", "23:00")]);
  ok(polls(at).some(x => ASK.test(x.name)) && !planW("h1").length, "«هالأسبوع إجازة ومن السبت دوامها: …» → ينسأل (مو مؤقت أسبوع)", toAdmin(at).join("\n"));
  await reset(); at = await send("سابا 77\nد ياسر الرشيدي اجازه لين 15/1\nد هند الجهني بدل د ريم الشمري من السبت القادم" + ROWS, [...both, { name: "ياسر", kind: "vacation", start_date: THU, end_date: J15 }]); p = polls(at).find(x => /حق مين/.test(x.name));
  eq(p?.values.slice(0, 2), ["د. هند الجهني", "د. ريم الشمري"], "مرشحين «حق مين؟» = اللي في سطر الجدول بس (مو طبيب الإجازة)", p);
  r = await vote(p.code, "د. هند الجهني"); ok(polls(at).some(x => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(x.name)) && !planW("h1").length, "واختيارها → سؤال المدة (نهاية إجازة طبيب ثاني ما تصير نهاية جدولها)", r);
  eq(W.planOf("د هند اجازه لين 15/1 وبعدها دوامها" + R2, THU, 4, 17)?.week?.start, "2027-01-16", "«لين 15/1 وبعدها» → بداية الجدول 16/1");
  // ٨) الخاص: ثابت بعد فترة مؤقتة يبقى ثابت
  fixClock("2027-01-03T10:00:00+03:00"); await reset(); await db.doc("board/bawadi_today").set({ date: "2027-01-03", st: {}, events: [], scheduled: [], extra: [] });
  r = await dm("د. هند هالاسبوع من بكره لين الخميس من ١ الى ٨\nومن الاسبوع الجاي دوامها" + R2, []);
  ok(JSON.stringify(planW("h1").map(x => [x[0], x[4]])) === JSON.stringify([["2027-01-04", "2027-01-07"]]) && /⏳ ثابت ولا لتاريخ معين؟/.test(r) && /من السبت 09\/01/.test(r), "الخاص: «هالأسبوع ١-٨ ومن الأسبوع الجاي دوامها: …» → المؤقت ينحفظ، والجدول اللي بعده ينسأل عن مدته («هالأسبوع» مو مدته)", r);
  r = await dm("ثابت", null, { wait: 900 }); eq(planW("h1").map(x => [x[0], x[4]]), [["2027-01-04", "2027-01-07"], ["2027-01-09", ""]], "ثم «ثابت» → مؤقت ثم ثابت من 9/1", r);
  await reset(); await db.doc("board/bawadi_today").set({ date: "2027-01-03", st: {}, events: [], scheduled: [], extra: [] });
  r = await dm("د. هند هالاسبوع من بكره لين الخميس من ١ الى ٨ \nومن الاسبوع الجاي لين 30/1 دوامها" + R2, []);
  eq(planW("h1").map(x => [x[0], x[4]]), [["2027-01-04", "2027-01-07"], ["2027-01-09", "2027-01-30"]], "الخاص: «… ومن الأسبوع الجاي لين 30/1 دوامها: …» → الجدول مؤقت لين 30/1 (مدته المكتوبة في جزئه)", r);
  // ٩) القروب: فترة مؤقتة + اسم ثاني مذكور بس
  await reset(); await db.doc("board/bawadi_today").set({ date: "2027-01-03", st: {}, events: [], scheduled: [], extra: [] });
  at = await send("هند هالاسبوع من بكره لين الخميس من ١ الى ٨ وريم مثل ما هي", [{ name: "هند", kind: "starts_at", at_time: "13:00", until_time: "20:00", date: "2027-01-04" }]);
  eq(P().filter(i => i.doctorId === "h1" && i.kind === "set_schedule").map(i => [i.date, i.sch.tmp?.until]), [["2027-01-04", "2027-01-07"]], "«فلانة هالأسبوع من بكرة لين الخميس ١-٨ وفلانة مثل ما هي» → مؤقت للفترة كلها مثل قبل", toAdmin(at).join("\n"));
  fixClock("2026-12-31T17:46:00+03:00");
  // ١٢) حالة يوم للاثنتين من سطور جدول ما انعرف صاحبه → «حق مين؟»
  await reset(); at = await send(two(82), [{ name: "هند", kind: "starts_at", at_time: "16:00", until_time: "23:00", date: SAT }, { name: "ريم", kind: "starts_at", at_time: "16:00", until_time: "23:00", date: SAT }]);
  ok(polls(at).some(x => /حق مين/.test(x.name)) && !P().length, "الذكاء رجّع «دوام يوم» للاثنتين من أول سطر الجدول → «حق مين؟» وما ينحفظ شي", toAdmin(at).join("\n"));
  // ١٣) استطلاع للطبيبة الثانية من أول سطر جدول غيرها
  await reset(); at = await send("من السبت القادم ريم الشمري تباشر  \nوهند الجهني دوامها الثابت" + ROWS, [sc("ريم", [6, 3], "16:00", "23:00")]);
  eq([planW("h1"), polls(at).length], [[[SAT, "012346", ...WEEK3.slice(1), ""]], 0], "الجدول لصاحبته، وبدون استطلاع للثانية من أول سطر فيه", toAdmin(at).join("\n"));
  await reset(); at = await send("من السبت القادم ريم الشمري دوامها ٤-١١\nوهند الجهني دوامها الثابت" + ROWS, [sc("ريم", null, "16:00", "23:00")]);
  ok(polls(at).some(x => /ريم/.test(x.name)), "بس لو وقتها مكتوب في سطرها هي → تغييرها يبقى", toAdmin(at).join("\n"));
  // ١٤) «مؤقتاً مو دائم»
  for (const [x, w] of [["دوامها مؤقتا مو دائم", false], ["غير ثابت", false], ["دوام مؤقت", false], ["مو دايم", false], ["دوامها الثابت", true], ["بشكل دائم", true]]) eq(W.permSaid(x), w, "«ثابت» مكتوبة؟ " + x);
  await reset(); at = await send("د هند الجهني دوامها مؤقتا مو دائم" + R2, [sc("هند", [6, 0], "16:00", "23:00")]);
  ok(polls(at).some(x => ASK.test(x.name)) && cur("h1")[0] === "780-1260", "«مؤقتاً مو دائم» → ينسأل (كانت تنحفظ ثابت)", toAdmin(at).join("\n")); }

/* ---------- ٧ب) باقي ملاحظات المراجعة: إعادة الذكاء، «نفّذ العرض»، تصويت الحارس، «مين تقصد؟» ---------- */
{ const sc = (name, days, f, t, x = {}) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t, ...x }), R2 = "\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦", ASK = /جدول الأسبوع ثابت ولا لتاريخ معين/;
  let at, r;
  // ٤) الخاص: الذكاء ينسأل مرة ثانية (فعل ناقص) ويرجّع نفس الأفعال المحذوفة → ما تنحفظ
  await reset(); at = sock.sent.length;
  { const T = "د هند الجهني بدل د ريم الشمري من السبت القادم دوام ثابت" + ROWS + "\nود ياسر الرشيدي يتاخر";
    const A1 = [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }, { type: "schedule", doctor_id: "r1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }, { type: "status", doctor_id: "y1", kind: "starts_at" }];
    const A2 = [A1[0], A1[1], { type: "status", doctor_id: "y1", kind: "late", delay_minutes: 30 }]; let calls = 0;
    _setAiMock(async q => { if (q.label !== "الخاص") return aiMock(q); const u = q.contents[q.contents.length - 1].parts.map(p => p.text || "").join("\n"); if (!u.includes("ياسر الرشيدي يتاخر") && !u.includes("[النظام]")) return { understood: "", reply: "تمام.", actions: [] }; calls++; return { understood: "", reply: "تمام", actions: calls === 1 ? A1 : A2 }; });
    r = await dm(T, null, { wait: 1500 }); _setAiMock(aiMock);
    ok(calls >= 2, "الذكاء انسأل مرة ثانية فعلاً", calls);
    eq([planW("h1"), planW("r1"), D("h1").shifts[0].s, D("r1").shifts[0].s], [[], [], 780, 570], "الخاص: إعادة الذكاء ترجّع الجدول للاثنتين من أول سطر → ما ينحفظ (كان ينحفظ 4م–11م للاثنتين)", r);
    eq(polls(at).filter(x => /حق مين/.test(x.name)).length, 1, "وسؤال «حق مين؟» مرة وحدة بس", r); }
  // ١٥) «نفّذ العرض» من الذكاء ما يتخطى سؤال المدة
  await reset(); { const T = "تمام د. هند دوامها من السبت القادم:" + R2; dmScript.set(T, { understood: "", reply: "تمام.", use_proposal: true, actions: [] });
    r = await dm(T, null, { wait: 1200 }); ok(/⏳ ثابت ولا لتاريخ معين؟/.test(r) && !planW("h1").length, "الخاص: use_proposal من الذكاء → ينسأل عن المدة برضو", r); }
  // ١٠) تصويت سؤال الحارس («بكرة» بعد 12 بالليل) → الطبيب تأكد، المدة لسى
  fixClock("2027-01-03T01:30:00+03:00"); await reset(); await db.doc("board/bawadi_today").set({ date: "2027-01-03", st: {}, events: [], scheduled: [], extra: [] });
  at = await send("د هند الجهني من بكره دوامها" + R2, [sc("هند", [6, 0], "16:00", "23:00")]);
  { const pl = sock.sent.slice(at).filter(x => x.content?.poll).map(x => x.content.poll).find(x => /#G[A-Z0-9]{3}/.test(x.name));
    ok(!!pl, "بعد 12 بالليل + «بكرة» → سؤال الحارس", toAdmin(at).join("\n"));
    if (pl) { const id = /#(G[A-Z0-9]{3})/.exec(pl.name)[1], a2 = sock.sent.length; await firePoll("gq", pl.values[0], { id }, { say: async () => {} }); await tick(900);
      ok(polls(a2).some(x => ASK.test(x.name)) && !planW("h1").length && D("h1").shifts[0].s === 780, "تصويت سؤال الحارس → «ثابت ولا لتاريخ معين؟» قبل الحفظ (كان ينحفظ ثابت على طول)", toAdmin(a2).join("\n")); } }
  fixClock("2026-12-31T17:46:00+03:00");
  // ١١) «مين تقصد؟» → اختيار الطبيب يبني الجدول كامل له
  await reset(); at = await send("د محمد دوامه الجديد" + R2, [sc("محمد", [6, 0], "16:00", "23:00")]); await tick(600);
  { const PJ = JSON.parse(fs.readFileSync(path.join(process.env.STORE_DIR, "polls.json"), "utf8")), w = Object.values(PJ).filter(x => x.kind === "who").pop();
    ok(!!w && w.opts.length >= 2, "اسم أول لأكثر من طبيب + جدول → «مين تقصد؟»", toAdmin(at).join("\n"));
    if (w) { const a2 = sock.sent.length, said = []; await firePoll("who", w.opts[1], w.ctx, { say: async x => { if (typeof x === "string") said.push(x); } }); await tick(900);
      const q = pend().find(i => i.week && i.doctorId), A = toAdmin(a2).join("\n");
      ok(polls(a2).some(x => ASK.test(x.name)) && q?.week?.groups?.length === 2 && !P().length && !said.some(x => /❌/.test(x)), "اختيار الطبيب → الجدول كامل له وسؤال المدة (كان ينحفظ أول سطر كدوام يوم)", A + "\n" + said.join("\n"));
      r = await vote(q.code, "ثابت (بشكل دائم)"); const d = D(q.doctorId);
      eq([d.shifts.map(x => x.s + "-" + x.e).join(","), (d.alts || []).map(g => g.days.join("") + ":" + g.shifts.map(x => x.s + "-" + x.e).join(",")).join(" ")], ["960-1380", "12:540-1080"], "ثم «ثابت» → ينحفظ الجدول كامل للطبيب المختار", r); } }
}

/* ---------- ٧ج) الذكاء ما طلّع شي + جدول لطبيبتين · وكل طبيب أيام سطره بس ---------- */
{ const sc = (name, days, f, t, x = {}) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t, ...x }), R2 = "\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦";
  const dayP = id => P().filter(i => i.doctorId === id && i.kind !== "set_schedule").map(i => i.date).sort();
  let at;
  // ١٢ب) الذكاء رجّع فاضي: طبيبتين + جدول → «حق مين؟» بدل السكوت · طبيبة وحدة → سؤال المدة · بدون أسماء → سكوت
  await reset(); at = await send("سابا 91\nد هند الجهني بدل د ريم الشمري من السبت القادم" + ROWS, []);
  eq([toAdmin(at).length, P().length], [0, 0], "الذكاء ما طلّع شي + جدول جنب طبيبتين → يسكت مثل الحي (السؤال هنا كان يطلع على رسايل مو عن دوام طبيب)", toAdmin(at).join("\n"));
  await reset(); at = await send("سابا 92\nد هند الجهني دوامها الجديد من السبت القادم" + R2, []);
  ok(polls(at).some(x => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(x.name)), "الذكاء ما طلّع شي + طبيبة وحدة → سؤال المدة لها", toAdmin(at).join("\n"));
  await reset(); at = await send("دوام العياده في رمضان" + R2, []);
  eq([toAdmin(at).length, P().length], [0, 0], "جدول بدون أي طبيب → ما ينسأل عنه");
  await reset(); at = await send("جدول المناوبات: \nالسبت د هند الجهني ٤-١١\nالاحد د ريم الشمري ٩-٦\nالاثنين د ياسر الرشيدي ١-١٠", []);
  ok(!polls(at).some(x => /حق مين/.test(x.name)), "توزيع بالأيام (كل يوم طبيب) → مو «حق مين؟»", toAdmin(at).join("\n"));
  // كل طبيب أيام سطره بس (كان كل طبيب ياخذ كل أيام الرسالة — موجود في الحي قبل 3.9.5)
  eq([dayP("h1"), dayP("r1"), dayP("y1")], [["2027-01-02"], ["2027-01-03"], ["2027-01-04"]], "«السبت د. فلانة ٤-١١ ⏎ الأحد د. فلانة ٩-٦ ⏎ الإثنين د. فلان ١-١٠» → كل واحد يومه بس");
  await reset(); at = await send("د هند الجهني السبت والاحد ٤-١١\nد ريم الشمري الاثنين والثلاثاء ٩-٦", [sc("هند", [6, 0], "16:00", "23:00"), sc("ريم", [1, 2], "09:00", "18:00")]);
  eq([dayP("h1"), dayP("r1")], [["2027-01-02", "2027-01-03"], ["2027-01-04", "2027-01-05"]], "«د. فلانة السبت والأحد ٤-١١ ⏎ د. فلانة الإثنين والثلاثاء ٩-٦» → كل وحدة أيامها", toAdmin(at).join("\n"));
  await reset(); at = await send("الاحد والاثنين\nد هند الجهني ٤-١١\nد ريم الشمري ٩-٦", []);
  eq([dayP("h1"), dayP("r1")], [["2027-01-03", "2027-01-04"], ["2027-01-03", "2027-01-04"]], "يوم في رأس الرسالة وتحته الأطباء → كل الأطباء ياخذونه مثل قبل", toAdmin(at).join("\n"));
  const SH = (await import("../prep.js")).scanHours, at0 = Date.parse("2026-12-31T17:46:00+03:00"), dd = x => SH(x, at0).map(r => r.id + ":" + r.date.slice(8)).sort().join(" ");
  eq(dd("السبت د هند الجهني ٤-١١\nد ريم الشمري ٩-٦"), "h1:02 r1:02", "سطر بدون يوم ياخذ يوم الرسالة");
  eq(dd("د هند الجهني السبت ٤-١١"), "h1:02", "طبيبة وحدة مثل قبل");
  eq(dd("بكره\nد هند الجهني ٤-١١\nد ريم الشمري السبت ٩-٦"), "h1:01 h1:02 r1:01 r1:02", "يوم في رأس الرسالة أو سطر بدون يوم → مثل قبل (كل الأطباء ياخذون أيام الرسالة)");
  eq(dd("دوام بكره الجمعه:\nد هند الجهني ٤-١١\nد ياسر الرشيدي ٥-١٠ بدل السبت"), "h1:01 h1:02 y1:01 y1:02", "«بدل السبت» في سطر طبيب ما تشيل يوم رأس الرسالة عنه");
}

/* ---------- ٨) المراجعة الثانية: قواعد الإصلاح الأول كانت أوسع من اللازم ---------- */
{ const sc = (name, days, f, t, x = {}) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t, ...x }), R2 = "\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦", ASK = /جدول الأسبوع ثابت ولا لتاريخ معين/, hd = sc("هند", [6, 0], "16:00", "23:00");
  const both = [sc("هند", [6, 3], "16:00", "23:00", { start_date: SAT }), sc("ريم", [6, 3], "16:00", "23:00", { start_date: SAT })];
  const whose = async (k, mut) => { await reset(mut); const at = await send(`سابا ${k}\nد هند الجهني بدل د ريم الشمري من السبت القادم` + ROWS, both); return polls(at).find(x => /حق مين/.test(x.name)); };
  const vac = id => (B().vacations || []).filter(v => v.doctorId === id).map(v => [v.start, v.end || ""]), open = c => pend().some(i => i.code === c), tmpOf = id => { const x = D(id).tmp; return x ? [x.from, x.until || "back:" + x.back] : null; };
  const SUN = "2027-01-03", clock = async iso => { fixClock(iso + "T10:00:00+03:00"); await reset(); await db.doc("board/bawadi_today").set({ date: iso, st: {}, events: [], scheduled: [], extra: [] }); };
  let at, r, p;
  // A1/A2: رسالة جديدة في الخاص وسؤال «حق مين؟» مفتوح → مو جواب عليه
  p = await whose(101); r = await dm("د. ريم الشمري دوامها الثابت من الاحد القادم:\nالسبت والاحد ٥-١٠\nوالاثنين والثلاثاء ١٠-٦", []);
  eq([planW("r1"), open(p.code)], [[[SUN, "0126", "1020-1320", "12:600-1080", ""]], false], "جدول مصحّح في الخاص بعد «حق مين؟» → ينحفظ المكتوب (كان ينحفظ جدول القروب)، والسؤال القديم ينقفل", r);
  p = await whose(102); r = await dm("د هند الجهني وقف", [{ type: "status", doctor_id: "h1", kind: "stop" }]);
  eq([db.peek("board/bawadi_today")?.st?.h1?.kind, P().length, open(p.code)], ["stop", 0, true], "«د. فلانة وقف» وسؤال «حق مين؟» مفتوح → تنحفظ الحالة، والسؤال يبقى", r);
  p = await whose(103); r = await dm("د. ريم الشمري اجازه من بكره لين 15/1", [{ type: "vacation", doctor_id: "r1", start_date: "2027-01-01", end_date: J15 }]);
  eq([vac("r1"), planW("r1")], [[["2027-01-01", J15]], []], "إجازة مرشحة والسؤال مفتوح → إجازة (كانت تنحفظ جدول مؤقت لين 15/1)", r);
  // B1–B3: اختيار الاسم من الجواب المكتوب
  p = await whose(104, b => { b.vacations = [...(b.vacations || []), { id: "v9", doctorId: "r1", start: "2026-12-30", end: "2027-01-20" }]; }); r = await dm("هند لين ترجع ريم", null, { wait: 900 });
  eq(planW("h1").map(x => x[4]), ["back:r1"], "«هند لين ترجع ريم» → لهند لين ترجع ريم (اللي بعد «ترجع» مو اختيار ثاني)", r);
  p = await whose(105); r = await dm("مو لهند ثابت", null, { wait: 900 }); eq([P().length, open(p.code)], [0, true], "«مو لهند ثابت» → ما ينحفظ لهند", r);
  p = await whose(106); r = await dm("الشمري ثابت", null, { wait: 900 }); eq([planW("r1").length, planW("h1").length], [1, 0], "الاسم الأخير لحاله «الشمري ثابت» → لريم", r);
  // B4/B6/C2: جواب «ثابت ولا لتاريخ معين؟» بالكتابة
  const ask1 = async k => { await reset(); const a = await send(`سابا ${k}\nد هند الجهني دوامها الجديد من السبت القادم` + R2, [hd]); return polls(a).find(x => ASK.test(x.name)); };
  p = await ask1(107); r = await dm("على طول", null, { wait: 900 }); eq(planW("h1").map(x => [x[0], x[4]]), [[SAT, ""]], "«على طول» على سؤال القروب → ثابت", r);
  await reset(); await dm("د. هند دوامها من السبت القادم :" + R2, []); r = await dm("على طول", null, { wait: 900 }); eq(planW("h1").map(x => [x[0], x[4]]), [[SAT, ""]], "«على طول» على سؤال الخاص → ثابت", r);
  p = await ask1(108); r = await dm("15/1", null, { wait: 900 }); eq(planW("h1").map(x => x[4]), [J15], "«15/1» لحالها → لين 15/1", r);
  p = await ask1(109); r = await dm("الى 15 يناير", null, { wait: 900 }); eq(planW("h1").map(x => x[4]), [J15], "«الى 15 يناير» → لين 15/1", r);
  p = await ask1(110); r = await dm("تجاهل", null, { wait: 900 }); eq([P().length, open(p.code)], [0, false], "«تجاهل» → ينقفل السؤال بدون حفظ", r);
  p = await ask1(111); r = await dm("د ياسر الرشيدي اجازه من بكره لين 15/1", [{ type: "vacation", doctor_id: "y1", start_date: "2027-01-01", end_date: J15 }]);
  eq([vac("y1"), planW("h1"), open(p.code)], [[["2027-01-01", J15]], [], true], "إجازة طبيب ثاني وسؤال المدة مفتوح → إجازة له، والجدول ما ينحفظ مؤقت لين 15/1", r);
  // B5: جدول أحدث انحفظ → السؤال القديم ينقفل
  await reset(); at = await send("سابا 112\nد هند الجهني دوامها الجديد" + R2, [hd]); p = polls(at).find(x => ASK.test(x.name));
  at = await send("تصحيح\nد هند الجهني دوامها الثابت\nالسبت والاحد ٥-١٠\nوالاثنين والثلاثاء ١٠-٦", [sc("هند", [6, 0], "17:00", "22:00")]);
  r = await vote(p.code, "ثابت (بشكل دائم)"); eq([D("h1").shifts[0].s, open(p.code)], [1020, false], "تصحيح في القروب انحفظ → تصويت متأخر على السؤال القديم ما يرجّع القديم", r);
  // A3: توزيع بالأيام
  await reset(); at = await send("السبت: د محمد ٤-١١\nالاحد: د هند الجهني ٩-٦", [{ name: "هند", kind: "starts_at", at_time: "09:00", until_time: "18:00", date: SUN }]);
  ok(P().some(i => i.doctorId === "h1" && i.date === SUN) && !polls(at).some(x => /حق مين/.test(x.name)), "توزيع بالأيام واسم ما انعرف → يوم الطبيبة ينحفظ، بدون «حق مين؟»", toAdmin(at).join("\n"));
  const SH = (await import("../prep.js")).scanHours, at0 = Date.parse("2026-12-31T17:46:00+03:00");
  eq(SH("السبت د هند الجهني ٤-١١\nود ريم الشمري ٩-٦\nالاحد د هند الجهني ٩-٦\nود ريم الشمري ٤-١١", at0).map(x => `${x.id}:${x.date.slice(8)}:${x.from}`).sort().join(" "), "h1:02:960 h1:03:540 r1:02:540 r1:03:960", "سطر بدون يوم تحت سطر بيومه ياخذ يوم اللي فوقه");
  // A4/C4: مؤقت + جدول، وسطر ثالث فيه اسمين
  await clock(SUN); at = await send("د هند الجهني هالاسبوع من بكره لين الخميس من ١ الى ٨\nومن الاسبوع الجاي دوامها الثابت" + R2 + "\nد ياسر الرشيدي اجازه بكره وبديله بدر العمري", [hd, { name: "ياسر", kind: "vacation", start_date: "2027-01-04", end_date: "2027-01-04" }]);
  eq(planW("h1").map(x => [x[0], x[4]]), [["2027-01-04", "2027-01-07"], ["2027-01-09", ""]], "مؤقت + جدول ثابت، وسطر ثالث فيه اسمين → المؤقت والجدول ينحفظون (كانوا يضيعون)", toAdmin(at).join("\n"));
  await clock(SUN); at = await send("د هند الجهني هالاسبوع من بكره لين الخميس من ١ الى ٨\nومن الاسبوع الجاي لين 30/1 دوامها" + R2, [hd]);
  eq(planW("h1").map(x => [x[0], x[4]]), [["2027-01-04", "2027-01-07"], ["2027-01-09", "2027-01-30"]], "القروب: «… ومن الأسبوع الجاي لين 30/1 دوامها: …» → الجدول مؤقت لين 30/1 (كان ثابت)", toAdmin(at).join("\n"));
  fixClock("2026-12-31T17:46:00+03:00");
  // A5/A7: المدة المكتوبة للجدول حتى لو فيه كلمة «إجازة»
  await reset(); at = await send("د هند الجهني دوامها لين 15/1:" + R2 + "\nوبعدها ترجع لدوامها العادي", [hd]); eq(tmpOf("h1"), [THU, J15], "«دوامها لين 15/1: … ⏎ وبعدها ترجع لدوامها» → مؤقت من اليوم لين 15/1 (مو يبدأ 16/1)", toAdmin(at).join("\n"));
  await reset(); at = await send("د هند الجهني رجعت من الاجازه ودوامها لين 15/1:" + R2, [hd]); eq(tmpOf("h1"), [THU, J15], "«رجعت من الإجازة ودوامها لين 15/1» → مؤقت لين 15/1 بدون سؤال");
  await reset(); at = await send("د هند الجهني تغطي اجازة زميلتها لمدة اسبوعين دوامها:" + R2, [hd]); eq(tmpOf("h1"), [THU, "2027-01-13"], "«تغطي إجازة زميلتها لمدة أسبوعين دوامها: …» → مؤقت أسبوعين");
  await reset(); at = await send("د هند الجهني اجازه بكره\nومن السبت دوامها لين 15/1:" + R2, [{ name: "هند", kind: "vacation", start_date: "2027-01-01" }, sc("هند", [6, 0], "16:00", "23:00", { start_date: SAT })]);
  eq([planW("h1").map(x => [x[0], x[4]]), vac("h1").some(v => v[1] === J15)], [[[SAT, J15]], false], "«إجازة بكرة ⏎ ومن السبت دوامها لين 15/1» → الجدول لين 15/1، والإجازة ما تاخذ نهاية الجدول", toAdmin(at).join("\n"));
  // A8/C5: الطبيب الثاني اللي كلامه يرجع لدوامها
  await reset(); at = await send("د هند الجهني دوامها الثابت" + R2 + "\nد ياسر الرشيدي يغطي عنها يوم السبت 2/1", [hd, { name: "ياسر", kind: "starts_at", at_time: "16:00", until_time: "23:00", date: SAT }]);
  ok(P().some(i => i.doctorId === "y1" && i.date === SAT) && D("h1").shifts[0].s === 960, "«د. فلان يغطي عنها يوم السبت» → تغطيته تنحفظ (كانت تنشال)", toAdmin(at).join("\n"));
  await reset(); at = await send("د هند الجهني دوامها الثابت " + R2 + "\nود ياسر الرشيدي نفس الدوام ثابت", [hd, sc("ياسر", [6, 0], "16:00", "23:00")]);
  ok(polls(at).some(x => /ياسر/.test(x.name)), "«ود. فلان نفس الدوام ثابت» → ينسأل عنه (ما ينشال بسكوت)", toAdmin(at).join("\n"));
  await reset(); r = await dm("د. هند الجهني دوامها الثابت:" + R2 + "\nود. ياسر الرشيدي يغطي عنها السبت 2/1 بس", [{ type: "schedule", doctor_id: "y1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }], start_date: SAT, end_date: SAT }]);
  eq([D("h1").shifts[0].s, planW("h1").length, planW("y1").map(x => [x[0], x[4]])], [960, 0, [[SAT, SAT]]], "الخاص: جدولها ينطبق الحين (بدايته مو من «السبت 2/1» حق الثاني)، وتغطيته يوم واحد", r);
  // A10: آخر اسم قبل الجدول مو دايم صاحبه
  await reset(); at = await send("دوام د ريم الشمري الجديد\n\nبالتنسيق مع د هند الجهني ود ياسر الرشيدي:" + R2, [sc("ريم", [6, 0], "16:00", "23:00")]); p = polls(at).find(x => /حق مين/.test(x.name));
  ok(p && p.values.some(v => /ريم/.test(v)) && !P().length && D("y1").shifts[0].s === 840, "«دوام د. فلانة الجديد ⏎ بالتنسيق مع د. … ود. …: جدول» → ما ينحفظ لآخر اسم: «حق مين؟» وفلانة من الخيارات", toAdmin(at).join("\n"));
  r = await dm("ريم ثابت", null, { wait: 900 }); eq(D("r1").shifts[0].s, 960, "ثم «ريم ثابت» → لريم", r);
  await reset(); at = await send("مرضى د هند الجهني ود ياسر الرشيدي يتحولون للطوارئ\nدوام الطوارئ:" + R2, []); eq(toAdmin(at).length, 0, "رسالة مو عن دوام طبيب والذكاء ما طلّع شي → بدون سؤال");
  // A11/C1: كلمات «ثابت»
  for (const [x, w] of [["دوامها الثابت:", true], ["بشكل دائم:", true], ["كان دوامها مؤقت والحين صار ثابت", true], ["دوامها الثابت والحين مؤقت", false], ["بشكل مؤقت مو ثابت", false]]) eq(W.permSaid(x), w, "«ثابت» مكتوبة؟ " + x);
  await reset(); at = await send("د هند الجهني دوامها الثابت:" + R2, [hd]); eq([D("h1").shifts[0].s, polls(at).length], [960, 0], "«دوامها الثابت:» بنقطتين → ثابت بدون سؤال");
  // C3: جدول ما انربط وما فيه «من السبت» → ما ينحفظ أول سطر كدوام يوم
  await reset(); at = await send("د هند الجهني بدل د ريم الشمري" + R2, [hd, sc("ريم", [6, 0], "16:00", "23:00")]);
  ok(polls(at).some(x => /حق مين/.test(x.name)) && !P().length, "«فلانة بدل فلانة ⏎ جدول» بدون بداية → «حق مين؟» (كان أول سطر ينحفظ دوام يوم للاثنتين)", toAdmin(at).join("\n"));
  eq(W.planOf("د هند دوامها لين 15/1:" + R2 + "\nوبعدها ترجع لدوامها العادي", THU, 4, 17)?.week?.start, "", "«وبعدها» بعد الجدول ما تحرّك بدايته");
}

/* ---------- ٩) المراجعة الثالثة: صاحب الجدول بالمكان مثل الحي، والجدول ما يضيع بسكات، والجواب المكتوب ---------- */
{ const sc = (name, days, f, t, x = {}) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t, ...x }), R2 = "\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦", ASK = /جدول الأسبوع ثابت ولا لتاريخ معين/, WHO = /حق مين/, hd = sc("هند", [6, 0], "16:00", "23:00");
  const vY = { name: "ياسر", kind: "vacation", start_date: "2027-01-01", end_date: "2027-01-01" }, FRI = "2027-01-01", SUN = "2027-01-03";
  const vac = id => (B().vacations || []).filter(v => v.doctorId === id).map(v => [v.start, v.end || ""]), open = c => pend().some(i => i.code === c);
  const clock = async iso => { fixClock(iso + "T10:00:00+03:00"); await reset(); await db.doc("board/bawadi_today").set({ date: iso, st: {}, events: [], scheduled: [], extra: [] }); };
  let at, r, p, k = 300;
  // الذكاء رجّع إجازة الطبيب الأول بس، وسطر صاحبة الجدول فيه كلام زيادة → الجدول لها (كان يضيع بسكات)
  for (const ln of ["د هند الجهني من السبت القادم", "د هند الجهني نساء وولاده", "تعديل د هند الجهني", "د هند الجهني عياده ٥ من السبت القادم", "جدول الدوام الجديد للدكتورة هند الجهني", "د هند الجهني بعد الاجازه", "د هند الجهني رجعت من الاجازه"]) {
    await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\n${ln}` + R2, [vY]); p = polls(at);
    ok(p.some(x => ASK.test(x.name) && /هند/.test(x.name)) && !p.some(x => WHO.test(x.name)) && vac("y1").length === 1 && !P().length, `«د. فلان إجازة بكرة ⏎ ${ln} ⏎ جدول» → الجدول لهند (ينسأل عن المدة) وإجازة ياسر تنحفظ`, toAdmin(at).join("\n"));
  }
  await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\nد هند الجهني ابتداء من الاسبوع القادم ثابت:` + R2, [vY]);
  eq([planW("h1").map(x => [x[0], x[4]]), polls(at).length, vac("y1").length], [[[SAT, ""]], 0, 1], "«… ابتداء من الأسبوع القادم ثابت:» → ثابت من السبت بدون سؤال", toAdmin(at).join("\n"));
  await reset(); at = await send(`سابا ${++k}\nياسر الرشيدي اجازه بكره\nهند الجهني الاسبوع القادم` + R2, [vY]); p = polls(at);
  ok(p.some(x => ASK.test(x.name) && /هند/.test(x.name)) && !p.some(x => /ياسر/.test(x.name)) && vac("y1").length === 1, "أسماء بدون «د.» → الجدول لهند مو لأول اسم، وإجازة ياسر ما تنشال", toAdmin(at).join("\n"));
  // اسم قبل الجدول بس مو صاحبه → «حق مين؟» حتى لو الذكاء ما رجّع تغيير دوام (ما يضيع وما ينحفظ لأحد)
  await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\nدوام العياده بالتنسيق مع د هند الجهني:` + R2, [vY]); p = polls(at);
  ok(p.some(x => WHO.test(x.name) && x.values.some(v => /هند/.test(v))) && !p.some(x => ASK.test(x.name)) && !P().length && D("h1").shifts[0].s === 780, "«… بالتنسيق مع د. فلانة: ⏎ جدول» → «حق مين؟» (مو لها مباشرة)", toAdmin(at).join("\n"));
  await reset(); at = await send(`سابا ${++k}\nد هند الجهني اجازه الاحد\nد ياسر الرشيدي اجازه بكره` + R2, [vY, { name: "هند", kind: "vacation", start_date: SUN, end_date: SUN }]); p = polls(at);
  ok(p.some(x => WHO.test(x.name)) && !P().length && vac("y1").length === 1 && vac("h1").length === 1 && D("y1").shifts[0].s === 840, "«د. فلان إجازة بكرة ⏎ جدول» (سطره عن إجازة) → «حق مين؟» والإجازات تنحفظ", toAdmin(at).join("\n"));
  await reset(); at = await send(`سابا ${++k}\nالدوام الجديد` + R2 + "\nد هند الجهني\nد ياسر الرشيدي اجازه بكره", [vY]); p = polls(at).find(x => WHO.test(x.name));
  eq([!!p, vac("y1").length, P().length], [false, 1, 0], "جدول عام فوق والأطباء تحته → ما ينسأل عنه (مثل الحي)، وإجازة ياسر تنحفظ", toAdmin(at).join("\n"));
  await reset(); at = await send("مرضى د هند الجهني ود ياسر الرشيدي يتحولون للطوارئ اليوم\nدوام الطوارئ:" + R2, []); eq(toAdmin(at).length, 0, "الذكاء ما طلّع شي → سكوت مثل الحي (الشبكة ما تسأل)");
  // فترة مؤقتة بدون جدول ما تمر على قاعدة صاحب الجدول
  await clock(SUN); at = await send("د هند الجهني هالاسبوع من بكره لين الخميس من ١ الى ٨\nد ياسر الرشيدي اجازه بكره", [{ name: "ياسر", kind: "vacation", start_date: "2027-01-04", end_date: "2027-01-04" }]);
  eq(planW("h1").map(x => [x[0], x[4]]), [["2027-01-04", "2027-01-07"]], "«د. فلانة هالأسبوع من بكرة لين الخميس ١-٨ ⏎ د. فلان إجازة» → دوام مؤقت للفترة كلها (كان يومين بس)", toAdmin(at).join("\n"));
  at = sock.sent.length; await clock(SUN); at = await send("د هند الجهني بدل دوامها الثابت هالاسبوع من بكره لين الخميس من ١ الى ٨\nومن الاسبوع الجاي دوامها:" + R2, [hd]);
  ok(polls(at).some(x => ASK.test(x.name)) && planW("h1").length === 1 && planW("h1")[0][4] === "2027-01-07", "«بدل دوامها الثابت هالأسبوع … ⏎ ومن الأسبوع الجاي دوامها:» → «الثابت» حق المؤقت، الجدول ينسأل عنه", toAdmin(at).join("\n"));
  fixClock("2026-12-31T17:46:00+03:00");
  // حدث الطبيب الثاني من جدولها ينشال حتى لو في سطره «وبديله» / «مكان»
  for (const ln of ["د ياسر الرشيدي اجازه بكره وبديله بدر العمري", "د ياسر الرشيدي انتقل مكان عيادته للدور الثاني"]) {
    await reset(); at = await send(`سابا ${++k}\nد هند الجهني دوامها الثابت:` + R2 + "\n" + ln, [hd, sc("ياسر", [6, 0], "16:00", "23:00"), ...(/اجازه/.test(ln) ? [vY] : [])]);
    ok(!polls(at).length && D("h1").shifts[0].s === 960 && D("y1").shifts[0].s === 840, `«${ln}» تحت جدولها → وقت جدولها ما ينسأل عنه لياسر`, toAdmin(at).join("\n"));
  }
  // بداية الجدول بعد إجازة لها بداية ونهاية
  await reset(); at = await send(`سابا ${++k}\nد هند الجهني اجازه من 3/1 لين 10/1 وبعدها دوامها الثابت:` + R2, [hd, { name: "هند", kind: "vacation", start_date: SUN, end_date: "2027-01-10" }]);
  eq([planW("h1").map(x => x[0]), vac("h1")], [["2027-01-11"], [[SUN, "2027-01-10"]]], "«إجازة من 3/1 لين 10/1 وبعدها دوامها الثابت» → الجدول من 11/1 (كان من 3/1)", toAdmin(at).join("\n"));
  eq(W.planOf("د هند اجازه لين 10/1 وبعدها من السبت 16/1 دوامها الثابت:" + R2, THU, 4, 17)?.week?.start, "2027-01-16", "بداية مكتوبة بعد «وبعدها» تغلب");
  await reset(); at = await send(`سابا ${++k}\nد هند الجهني دوامها لمدة شهر:` + R2, [hd]); eq([D("h1").tmp?.until, polls(at).length], ["2027-01-29", 0], "«دوامها لمدة شهر:» بنقطتين → مؤقت شهر بدون سؤال", toAdmin(at).join("\n"));
  // أيام الجدول ما تتوزع على سطر طبيب ثاني
  { const SH = (await import("../prep.js")).scanHours, at0 = Date.parse("2026-12-31T17:46:00+03:00"), dd = x => SH(x, at0).map(q => q.id + ":" + q.date.slice(8)).sort().join(" ");
    eq(dd("د ياسر الرشيدي من ٨ الى ٤\nودكتورة هند الجهني" + R2), "", "«د. فلان من ٨ الى ٤ ⏎ ودكتورة فلانة ⏎ جدول» → الأول ما ياخذ حالة يوم لكل أيام جدولها");
    eq(dd("د هند الجهني دوامها:" + R2 + "\nد ياسر الرشيدي بكره من ٤ الى ١١"), "y1:01", "سطر طبيب ثاني تحت الجدول فيه «بكرة» → بكرة بس");
    eq(dd("دوام الاحد والاثنين\nد هند الجهني ٤-١١\nد ياسر الرشيدي ٥-١٠"), "h1:03 h1:04 y1:03 y1:04", "رأس فيه الأيام وسطور أطباء (مو جدول أسبوع) → مثل قبل"); }
  eq([W.startOf("ابتداء من السبت 16/1", THU, 4), W.startOf("من يوم السبت الموافق 16/1", THU, 4), W.startOf("من السبت القادم", THU, 4), W.startOf("من السبت ٤-١١", THU, 4), W.startOf("من السبت 17/1", THU, 4)], ["2027-01-16", "2027-01-16", SAT, SAT, SAT], "«من السبت 16/1» → 16/1 (مو أقرب سبت) · بدون تاريخ مثل قبل · تاريخ ما يوافق اليوم المكتوب → مثل قبل");
  // الجواب المكتوب على «ثابت ولا لتاريخ معين؟»
  const ask1 = async () => { await reset(); const a = await send(`سابا ${++k}\nد هند الجهني دوامها الجديد من السبت القادم` + R2, [hd]); return polls(a).find(x => ASK.test(x.name)); };
  for (const [a, u] of [["لين الخميس", "2027-01-07"], ["خله ثابت", ""], ["ثابت ان شاء الله", ""], ["الاول", ""], ["رقم 1", ""], ["3 اسابيع", "2027-01-22"], ["لمدة ثلاث اسابيع", "2027-01-22"], ["شهرين", "2027-03-02"], ["نهاية الشهر", "2027-01-31"], ["لتاريخ 15/1", J15], ["ينتهي 15/1", J15], ["هند 15/1", J15]]) {
    p = await ask1(); r = await dm(a, null, { wait: 900 }); eq([planW("h1").map(x => [x[0], x[4]]), open(p.code)], [[[SAT, u]], false], `جواب «${a}» → ${u ? "مؤقت لين " + u : "ثابت"}`, r);
  }
  p = await ask1(); r = await dm("خلاص تجاهل", null, { wait: 900 }); eq([P().length, open(p.code)], [0, false], "«خلاص تجاهل» → ينقفل بدون حفظ", r);
  // مو جواب: رسالة جديدة تمشي طريقها والسؤال يبقى مفتوح
  p = await ask1(); r = await dm("ريم ثابت", null, { wait: 900 }); eq([P().length, open(p.code)], [0, true], "«ريم ثابت» على سؤال هند → ما ينحفظ لهند (كان ينحفظ)", r);
  p = await ask1(); r = await dm("د هند الجهني اجازتها لين 15/1", [{ type: "vacation", doctor_id: "h1", start_date: FRI, end_date: J15 }]);
  eq([vac("h1"), planW("h1").length, open(p.code)], [[[FRI, J15]], 0, true], "«د. فلانة اجازتها لين 15/1» والسؤال مفتوح → إجازة (كانت تنحفظ جدول مؤقت لين 15/1)", r);
  for (const a of ["هند بكره من 5 الى 10", "هند اليوم", "هند بكره ٥-١٠", "ريم لين 10"]) { p = await ask1(); r = await dm(a, null, { wait: 900 }); eq([planW("h1").length, open(p.code)], [0, true], `«${a}» مو مدة الجدول → السؤال يبقى وما ينحفظ شي`, r); }
  // «حق مين؟» بالكتابة
  const both = [sc("هند", [6, 3], "16:00", "23:00", { start_date: SAT }), sc("ريم", [6, 3], "16:00", "23:00", { start_date: SAT })];
  const whose = async () => { await reset(); const a = await send(`سابا ${++k}\nد هند الجهني بدل د ريم الشمري من السبت القادم` + ROWS, both); return polls(a).find(x => WHO.test(x.name)); };
  for (const [a, nm] of [["هند طبعا", "هند"], ["اكيد هند", "هند"], ["لا ريم", "ريم"], ["الثانيه", "ريم"], ["الاولى", "هند"]]) {
    p = await whose(); at = sock.sent.length; r = await dm(a, null, { wait: 900 });
    ok(polls(at).some(x => ASK.test(x.name) && x.name.includes(nm)) && !P().length, `«${a}» → ${nm} (يكمل بسؤال المدة)`, r + "\n" + toAdmin(at).join("\n"));
  }
  p = await whose(); r = await dm("ريم 15/1", null, { wait: 900 }); eq([planW("r1").map(x => x[4]), planW("h1").length], [[J15], 0], "«ريم 15/1» → لريم لين 15/1 (كان التاريخ يضيع وينسأل مرة ثانية)", r);
  p = await whose(); r = await dm("ياسر بكره من 4 الى 11", null, { wait: 900 });
  ok(open(p.code) && !P().some(i => i.kind === "set_schedule") && !/اكتب مع اسمه المدة/.test(r), "«ياسر بكره من 4 الى 11» وسؤال «حق مين؟» مفتوح → رسالة جديدة (كانت تنبلع برد «اكتب المدة»)", r);
  p = await whose(); r = await dm("ريم اجازتها لين 15/1", [{ type: "vacation", doctor_id: "r1", start_date: FRI, end_date: J15 }]);
  eq([vac("r1"), planW("r1").length, open(p.code)], [[[FRI, J15]], 0, true], "«ريم اجازتها لين 15/1» → إجازة، مو صاحبة الجدول", r);
  p = await ask1(); r = await dm("لين نهاية الشهر", null, { wait: 900 }); eq(planW("h1").map(x => x[4]), ["2027-01-31"], "«لين نهاية الشهر» → آخر يناير", r);
  await reset(); r = await dm("د. هند الجهني دوامها نهاية الاسبوع من ٤ الى ١١", [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }]);
  ok(/لمدة كم/.test(r) && D("h1").shifts[0].s === 780 && !P().length, "الخاص: «دوامها نهاية الأسبوع من ٤ الى ١١» → «نهاية الأسبوع» مو مدة، ينسأل «لمدة كم؟»", r);
  // سؤال الخاص «#W»: مدد جديدة
  await reset(); await dm("د. هند دوامها من السبت القادم :" + R2, []); r = await dm("3 اسابيع", null, { wait: 900 }); eq(planW("h1").map(x => [x[0], x[4]]), [[SAT, "2027-01-22"]], "الخاص: «3 اسابيع» → مؤقت ثلاث أسابيع", r);
}

/* ---------- ١٠) الفحص الرابع: قراءة المدة ما تتوسع لكل رسالة خاصة، والجواب المكتوب يوصل لسؤاله ---------- */
{ const sc = (name, days, f, t, x = {}) => ({ name, kind: "schedule_change", days, from_time: f, to_time: t, ...x }), R2 = "\nالسبت والاحد ٤-١١\nوالاثنين والثلاثاء ٩-٦", RY = "\nالسبت والاحد ٥-١٠\nوالاثنين والثلاثاء ١٠-٦", ASK = /جدول الأسبوع ثابت ولا لتاريخ معين/, WHO = /حق مين/, hd = sc("هند", [6, 0], "16:00", "23:00");
  const vY = { name: "ياسر", kind: "vacation", start_date: "2027-01-01", end_date: "2027-01-01" }, S = [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "16:00", end_time: "23:00" }] }];
  const vac = id => (B().vacations || []).filter(v => v.doctorId === id).map(v => [v.start, v.end || ""]), open = c => pend().some(i => i.code === c);
  let at, r, p, k = 400;
  // «لمدة كم؟» في الخاص: رسالة ثانية فيها «شهرين / 3 أسابيع / نهاية الشهر» مو مدة → ما تنحفظ (مثل الحي). الجواب الصافي ينقبل
  for (const a of ["رمضان باقي عليه شهرين", "ذكرني بعد 3 اسابيع اجدد العقد", "عقد العياده باقي له 6 اشهر", "كم باقي لنهاية الشهر"]) {
    await reset(); await dm("د. هند الجهني دوامها من ٤ الى ١١", S); r = await dm(a, null, { wait: 900 });
    eq([D("h1").shifts[0].s, !!D("h1").tmp, P().length], [780, false, 0], `سؤال «لمدة كم؟» مفتوح و«${a}» → مو مدة، ما ينحفظ شي`, r);
  }
  await reset(); await dm("د. هند الجهني دوامها من ٤ الى ١١", S); r = await dm("شهرين", null, { wait: 900 }); eq(D("h1").tmp?.until, "2027-02-28", "«شهرين» لحالها جواب على «لمدة كم؟» → مؤقت شهرين", r);
  await reset(); r = await dm("د. هند الجهني دوامها الثابت من ٤ الى ١١ وبعد شهرين نراجعه", S); eq([D("h1").shifts[0].s, !!D("h1").tmp], [960, false], "«دوامها الثابت … وبعد شهرين نراجعه» → ثابت (مو مؤقت شهرين)", r);
  await reset(); r = await dm("د. هند الجهني دوامها من ٤ الى ١١ لين نهاية الشهر الجاي", S); ok(/لمدة كم/.test(r) && !D("h1").tmp, "«لين نهاية الشهر الجاي» في رسالة الخاص → ما تنقرا آخر هالشهر (ينسأل)", r);
  // الجواب المكتوب على سؤال الجدول
  const ask1 = async () => { await reset(); const a = await send(`سابا ${++k}\nد هند الجهني دوامها الجديد من السبت القادم` + R2, [hd]); return polls(a).find(x => ASK.test(x.name)); };
  for (const [a, u] of [["لين 15-1", J15], ["15-1", J15], ["خله ثابت لين 15/1", J15], ["الجدول هذا ثابت لين 15/1", J15], ["ثابت من بكره", ""], ["شهر من بكره", "2027-01-31"]]) {
    p = await ask1(); r = await dm(a, null, { wait: 900 }); eq([planW("h1").map(x => [x[0], x[4]]), open(p.code)], [[[SAT, u]], false], `جواب «${a}» → ${u ? "مؤقت لين " + u : "ثابت"}`, r);
  }
  for (const a of ["لين نهاية الشهر الجاي", "لين نهاية الاسبوع القادم"]) { p = await ask1(); r = await dm(a, null, { wait: 900 }); eq([P().length, open(p.code)], [0, true], `«${a}» → ما تنحسب آخر هالشهر/الأسبوع (تروح للذكاء)`, r); }
  // السؤال وبعده تقرير حفظ (الرسالة فيها حفظ ثاني) → الجواب المكتوب لسى للسؤال
  const ask2 = async () => { await reset(); const a = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\nد هند الجهني دوامها الجديد` + R2, [vY]); return polls(a).find(x => ASK.test(x.name)); };
  p = await ask2(); ok(!!p && vac("y1").length === 1, "رسالة فيها إجازة تنحفظ + جدول ينسأل عنه"); r = await dm("ثابت", null, { wait: 900 }); eq([D("h1").shifts[0].s, open(p.code)], [960, false], "«ثابت» بعد السؤال والتقرير → للجدول (كانت تضيع)", r);
  p = await ask2(); r = await dm("لين 15/1", null, { wait: 900 }); eq([D("h1").tmp?.until, open(p.code)], [J15, false], "«لين 15/1» بعد السؤال والتقرير → مؤقت لين 15/1", r);
  p = await ask2(); await dm("د بدر العمري اليوم متاخر", [{ type: "status", doctor_id: "g1", kind: "late" }]); r = await dm("ثابت", null, { wait: 900 }); eq([D("h1").shifts[0].s, open(p.code)], [780, true], "كتب رسالة ثانية بعد السؤال ثم «ثابت» → ما تنربط بالسؤال القديم", r);
  await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\nد هند الجهني بدل د ريم الشمري` + R2, [vY]); p = polls(at).find(x => WHO.test(x.name));
  ok(!!p && vac("y1").length === 1, "«حق مين؟» من الشبكة + إجازة انحفظت", toAdmin(at).join("\n")); r = await dm("هند ثابت", null, { wait: 900 }); eq([D("h1").shifts[0].s, D("r1").shifts[0].s, open(p?.code)], [960, 570, false], "«هند ثابت» بعد «حق مين؟» والتقرير → لهند", r);
  // سؤالين مفتوحين: الجواب بالاسم يروح لسؤال صاحبه، وجوابين ورا بعض
  const two = async () => { await reset(); return send(`سابا ${++k}\nد هند الجهني دوامها الجديد:` + R2 + "\nد ياسر الرشيدي دوامه الجديد:" + RY, []); };
  at = await two(); eq(polls(at).filter(x => ASK.test(x.name)).length, 2, "جدولين لطبيبين → سؤالين"); r = await dm("هند ثابت", null, { wait: 900 });
  eq([D("h1").shifts[0].s, D("y1").shifts[0].s], [960, 840], "«هند ثابت» وسؤال ياسر هو الأخير → لهند (كان يضيع)", r); r = await dm("ياسر لين 15/1", null, { wait: 900 }); eq(D("y1").tmp?.until, J15, "ثم «ياسر لين 15/1» → لياسر", r);
  at = await two(); await dm("ثابت", null, { wait: 900 }); r = await dm("ثابت", null, { wait: 900 }); eq([D("h1").shifts[0].s, D("y1").shifts[0].s, pend().length], [960, 1020, 0], "«ثابت» ثم «ثابت» → الأحدث ثم الباقي", r);
  // رقم لحاله وفيه سؤالين وبعدهم تقرير → مو واضح لأي واحد
  await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\nابتداء من يوم السبت القادم  دكتورة ريم تباشر بنفس الدوام من ٨-٤\nودكتورة هند تعود الى دوامها` + ROWS, [vY, ev1]);
  eq(polls(at).length, 2, "رسالة أنس الأصلية + إجازة: سؤالين وتقرير", toAdmin(at).join("\n")); r = await dm("1", null, { wait: 900 }); eq([P().filter(i => i.kind === "set_schedule").length, pend().filter(i => i.opts).length, /أسئلة مفتوحة/.test(r)], [0, 2, true], "«1» لحالها وفيه سؤالين → ما تنطبق على الأحدث، يطلب يحدد", r + "\n" + JSON.stringify(pend().map(i => [i.code, i.doctorId || "", !!i.week, (i.opts || []).map(o => o.act?.type).join(","), Date.now() - i.at])));
  // سؤال جدول وبعده سؤال ثاني (مو جدول) لطبيب ثاني: آخر سؤال على الشاشة مو سؤال الجدول → الجواب المكتوب ما ينحفظ على الجدول الأقدم
  for (const a of ["ثابت", "1"]) {
    p = await ask1(); at = await send(`سابا ${++k}\nد ياسر الرشيدي دوامه من ٥ الى ١٠`, [sc("ياسر", null, "17:00", "22:00")]); ok(polls(at).length === 1 && !polls(at).some(x => ASK.test(x.name)), "سؤال ثاني عن طبيب ثاني بعد سؤال الجدول", toAdmin(at).join("\n"));
    r = await dm(a, null, { wait: 900 }); eq([planW("h1").length, D("h1").shifts[0].s, open(p.code)], [0, 780, true], `سؤال الجدول ثم سؤال ثاني ثم «${a}» → ما تنحفظ على الجدول الأقدم`, r);
  }
  // القروب
  { const SH = (await import("../prep.js")).scanHours, at0 = Date.parse("2026-12-31T17:46:00+03:00"), dd = x => SH(x, at0).map(q => q.id + ":" + q.date.slice(8)).sort().join(" ");
    eq(dd("دوام السبت ٩-٥\nدوام الاحد ١٠-٦\nد هند الجهني ٤-١١\nد ياسر الرشيدي ٥-١٠"), "h1:02 h1:03 y1:02 y1:03", "سطور يوم+وقت في رأس الرسالة قبل الأطباء → أيام للكل مثل الحي (كانت الرسالة تضيع)"); }
  await reset(); at = await send(`سابا ${++k}\nدوام العياده في رمضان:` + R2 + "\nد هند الجهني اجازه بكره\nد ياسر الرشيدي اجازه السبت", [{ name: "هند", kind: "vacation", start_date: "2027-01-01", end_date: "2027-01-01" }, { name: "ياسر", kind: "vacation", start_date: SAT, end_date: SAT }]);
  eq([polls(at).length, vac("h1").length, vac("y1").length], [0, 1, 1], "جدول عام للعيادة + إجازات → الإجازات تنحفظ بدون «حق مين؟»", toAdmin(at).join("\n"));
  await reset(); at = await send(`سابا ${++k}\nد هند الجهني دوامها الثابت:` + R2 + "\nود ياسر الرشيدي بديلها", [hd, sc("ياسر", null, "16:00", "23:00")]);
  ok(polls(at).some(x => /ياسر/.test(x.name)) && D("h1").shifts[0].s === 960, "«ود. فلان بديلها» → ينسأل عن دوامه (ما ينشال بسكوت)", toAdmin(at).join("\n"));
  for (const ln of ["تعديل من د هند الجهني على دوامها:", "د هند الجهني خلصت اجازتها", "المطلوب من الدكتوره هند الجهني:", "د هند الجهني مسافره ورجعتها السبت:"]) {
    await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\n${ln}` + R2, [vY]); p = polls(at);
    ok(p.some(x => ASK.test(x.name) && /هند/.test(x.name)) && !p.some(x => WHO.test(x.name)), `«${ln}» + جدول → لهند مباشرة (بدون «حق مين؟»)`, toAdmin(at).join("\n"));
  }
  await reset(); at = await send(`سابا ${++k}\nد ياسر الرشيدي اجازه بكره\nبطلب من د هند الجهني:` + R2, [vY]); ok(polls(at).some(x => WHO.test(x.name)) && !polls(at).some(x => ASK.test(x.name)), "«بطلب من د. فلانة:» + جدول → «حق مين؟»", toAdmin(at).join("\n"));
  await reset(); at = await send(`سابا ${++k}\nياسر الرشيدي اجازه بكره\nهند الجهني بدل ريم الشمري` + R2, [vY]); p = polls(at).find(x => WHO.test(x.name));
  ok(p && p.values.some(v => /هند/.test(v)) && p.values.some(v => /ريم/.test(v)) && vac("y1").length === 1 && !polls(at).some(x => ASK.test(x.name)), "أسماء بدون «د.» واسمين في سطر الجدول → «حق مين؟» بينهم (كان ينعرض لأول اسم وتنشال إجازته)", toAdmin(at).join("\n"));
  await reset(); at = await send(`سابا ${++k}\nد هند الجهني اجازه بكره\nد ياسر الرشيدي اجازه السبت\nالدوام الجديد:` + R2, [{ name: "هند", kind: "vacation", start_date: "2027-01-01", end_date: "2027-01-01" }, { name: "ياسر", kind: "vacation", start_date: SAT, end_date: SAT }]);
  ok(polls(at).some(x => WHO.test(x.name)) && !polls(at).some(x => ASK.test(x.name)) && vac("y1").length === 1 && vac("h1").length === 1, "«د. فلان إجازة السبت ⏎ الدوام الجديد: ⏎ جدول» → «حق مين؟» وإجازته تبقى", toAdmin(at).join("\n"));
  // البدايات والنهايات
  const pl = x => W.planOf(x, THU, 4, 17, { any: true });
  eq([pl("د هند اجازه من السبت 2/1 لين الخميس 7/1 وبعدها دوامها الثابت:" + R2)?.week?.start, pl("د هند اجازه من السبت 2/1 لين الخميس 7/1 وبعدها دوامها الثابت:" + R2)?.off], ["2027-01-08", []], "«إجازة من السبت 2/1 لين الخميس 7/1 وبعدها» → الجدول من 8/1، وأيام الإجازة مو راحة في الجدول");
  eq(pl("د هند اجازه لين 10/1 وبعدها من السبت دوامها الثابت:" + R2)?.week?.start, "2027-01-16", "«إجازة لين 10/1 وبعدها من السبت» → أول سبت بعد الإجازة");
  eq([pl("د هند دوامها لين الخميس 7/1:" + R2)?.week?.start, W.endDateIn("دوامها لين الخميس 7/1", THU, 4)], ["", "2027-01-07"], "«لين الخميس 7/1» نهاية مو بداية");
  eq(pl("د هند دوامها لين نهاية الاسبوع الجاي:" + R2)?.week?.start, "", "«لين نهاية الأسبوع الجاي» مو بداية");
  eq(pl("د هند دوامها الثابت:" + R2 + "\nالاربعاء اجازه")?.off, [3], "«الأربعاء إجازة» في الجدول يبقى يوم راحة");
}

console.log(`\n3.9.5: ${n - fails}/${n} ${fails ? "❌" : "✅"}`);
process.exit(fails ? 1 : 0);
