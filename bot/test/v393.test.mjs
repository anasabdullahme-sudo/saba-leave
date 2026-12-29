// (3.9.3) خمس نقاط من أخطاء 29/12 — Firestore وواتساب وذكاء وهميين، وجدول بأسماء خيالية (ucases.js).
//   ١) «مفتوحة» ما تنحط لها نهاية أبداً (الذكاء حط 31/12 من عنده).
//   ٢) تغيير بداية إجازة مسجّلة ينحفظ فعلاً، وفحص «✅ تأكدت» يقارن البداية والنهاية.
//   ٣) «آخر يوم له يوم كذا» = اليوم المذكور دوام، واللي بعده من اليوم التالي. ما ينحذف إلا بكلمة صريحة.
//   ٤) «دوامه … إلى يوم الخميس» = من الحين لين الخميس · «4-1 البوادي ⏎ 9-4 الحرمين» = ساعات البوادي بس.
//   ٥) «اعتمد 2» على تقرير المراجعة: ينعرض أول، وما ينحفظ شي بدون «نعم».
// التشغيل: cd bot && node test/v393.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-393-"));
process.env.UNDERSTAND = "old"; process.env.GUARD_ASK_WAIT_MIN = "0"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock("2026-12-29T10:00:00+03:00");                                          // الثلاثاء 29/12 الساعة 10 الصبح
const { board } = await import("../ucases.js");
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls } = await import("../polls.js");
const G = await import("../group.js"), GD = await import("../guard.js"), R = await import("../rules.js");

const ADMIN = "500000001", GROUP = "120363000000000001@g.us", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const TUE = "2026-12-29", WED = "2026-12-30", THU = "2026-12-31", FRI = "2027-01-01", SAT = "2027-01-02";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
await db.doc("board/bawadi").set(board()); await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);

let n = 0, fails = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { fails++; console.log("❌", name, typeof extra === "string" ? extra : JSON.stringify(extra)); } else if (process.env.V) console.log("✅", name); };
const eq = (a, b, name, extra = "") => ok(JSON.stringify(a) === JSON.stringify(b), name, `\n   طلع: ${JSON.stringify(a)}\n   المفروض: ${JSON.stringify(b)}${extra ? "\n   " + String(extra).slice(0, 700) : ""}`);
const txt = x => x.content?.text || (x.content?.poll ? "[تصويت] " + x.content.poll.name : x.content?.react ? "[react " + x.content.react.text + "]" : "");
const toAdmin = (since = 0) => sock.sent.slice(since).filter(x => x.jid === adminJid).map(txt);
const B = () => db.peek("board/bawadi"), V = (id = "h1") => (B().vacations || []).filter(v => v.doctorId === id).map(v => [v.start, v.end || "", v.type || ""]);
const D = id => B().departments.flatMap(p => p.doctors).find(d => d.id === id), P = () => db.peek("board/bawadi_plan").items || [], TD = () => db.peek("board/bawadi_today") || {};
let seq = 0;
const script = new Map(), dmScript = new Map(); let lastDmUser = "";
_setAiMock(async ({ contents, label }) => {
  const u = contents[contents.length - 1].parts.map(p => p.text || "").join("\n");
  if (label === "الخاص") { lastDmUser = u; const k = [...dmScript.keys()].filter(k => u.endsWith(k)).sort((a, b) => b.length - a.length)[0]; return k ? dmScript.get(k) : { understood: "", reply: "تمام.", actions: [] }; }
  if (label !== "القروب") return null;
  const m = /الرسالة: «([\s\S]*?)»(\n|$)/.exec(u), key = m ? m[1] : "";
  return script.has(key) ? { events: script.get(key), unclear: false } : { events: [] };
});
_setStrongMock(async q => (q.label === "المراجع الثاني" ? { verdict: "ok" } : q.label === "مراجعة الليل" ? { issues: [] } : null));
const send = async (text, evs, by = "Reem") => { script.set(text, evs); const at = sock.sent.length; await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "G" + (++seq), participant: "966511111111@s.whatsapp.net" }, pushName: by, messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: text } }); await tick(900); return sock.sent.slice(at).map(txt).join("\n---\n"); };
const dm = async (text, actions, { quoted = "", reply = "تمام", wait = 600 } = {}) => { if (actions) dmScript.set(text, { understood: "", reply, actions }); const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + (++seq) }, message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } }, "0" + ADMIN, text); await tick(wait); return toAdmin(at).join("\n---\n"); };
const reset = async (vac = []) => {
  const b = board(); for (const [id, s, e] of vac) b.vacations.push({ id: "v" + id + s, doctorId: id, name: b.departments.flatMap(p => p.doctors).find(d => d.id === id).name, start: s, end: e, type: "إجازة" });
  await db.doc("board/bawadi").set({ ...b, updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: [] }); await db.doc("board/bawadi_today").set({ date: TUE, st: {}, events: [], scheduled: [], extra: [] }); await db.doc("bot/pending_clarify").set({ items: [] });
  for (const k of Object.keys(GD._guard.state.undo)) delete GD._guard.state.undo[k];
  await tick(40); for (let i = 0; i < 3; i++) await dm("سلام " + i, [], { wait: 30 });
};
const vac = (start_date, end_date) => ({ type: "vacation", doctor_id: "h1", start_date, ...(end_date ? { end_date } : {}) });

/* ---------- القواعد لحالها ---------- */
{ const L = x => { const r = R.lastDayIn(x, TUE); return r ? r.day + ">" + r.after : "-"; };
  for (const [x, w] of [["د. هند اخر يوم لها الخميس", `${THU}>${FRI}`], ["آخر يوم عمل للدكتورة هند الجهني يوم الخميس ومن بعدها اجازه", `${THU}>${FRI}`], ["الخميس آخر يوم لها عندنا", `${THU}>${FRI}`], ["اليوم آخر دوام لها وبعدها إجازة", `${TUE}>${WED}`],
    ["بكره اخر يوم لها", `${WED}>${THU}`], ["آخر يوم لها بكرة", `${WED}>${THU}`], ["يوم السبت القادم هو آخر يوم عمل لها", `${SAT}>2027-01-03`], ["اخر دوام لها 31/12 وبعدها غير متواجده في البوادي", `${THU}>${FRI}`], ["اخر يوم لها ٣١/١٢", `${THU}>${FRI}`],
    ["آخر يوم إجازة لها الخميس", "-"], ["اجازتها اخر يوم الخميس", "-"], ["د هند اخر يوم لها", "-"], ["اخر يوم لها الثلاثاء", `${TUE}>${WED}`], ["اخر يوم لها الثلاثاء القادم", "2027-01-05>2027-01-06"], ["انتهى عقدها وآخر يوم لها يوم الخميس 31/12", `${THU}>${FRI}`],
    ["د هند فاضيه", "-"], ["د هند اجازه لين الخميس", "-"], ["آخر مريض لها الساعة 5", "-"],
    ["د هند اجازتها لين الخميس اخر يوم", "-"], ["د هند اجازتها الخميس اخر يوم", "-"], ["د هند اخر يوم لها في الاجازه الخميس", "-"], ["د هند اخر يوم لاجازتها الخميس", "-"], ["دوام د هند لين الخميس اخر يوم", "-"],
    ["د هند اجازه من الاحد واخر يوم دوام لها السبت", `${SAT}>2027-01-03`], ["د هند اخر شفت لها الخميس", `${THU}>${FRI}`], ["د هند اخر دوام لها من 1-4 يوم الخميس", `${THU}>${FRI}`], ["اخر يوم لها 31-12", `${THU}>${FRI}`], ["اخر يوم لها 3-1", "-"],
    ["اخر يوم دوام للدكتوره هند الجهني في فرع البوادي سيكون يوم الخميس", `${THU}>${FRI}`], ["د. هند اخر يوم عمل لها بالبوادي يوم الخميس الموافق 31/12", `${THU}>${FRI}`]]) eq(L(x), w, "آخر يوم: " + x);
  eq(["اخر يوم لها الخميس وبعدها تغطي في فرع الحرمين", "اخر يوم لها الخميس وبعدها في الصفا", "اخر يوم لها الخميس وبعدها بالحرمين"].map(x => R.afterLastDay(x).label), ["في فرع الحرمين", "في فرع الصفا", "في فرع الحرمين"], "اسم الفرع ينكتب مثل ما هو");
  eq(["دوامها من الاحد الى الخميس من 9 الى 5", "دوامها من السبت لين الخميس", "تأجل دوامها الى يوم الخميس من 1 الى 9", "نقل دوامها الى الخميس", "دوامها من 3/1 الى 5/1 من 9 الى 5", "دوامها من بكره الى الخميس من 9 الى 5", "دوامها من اليوم الى الخميس من 9 الى 5", "تغير دوامها من 1-9 الى يوم الخميس", "د هند دوامها من 9-5 لين 31-12", "دوامها من 1 الى 9 لنهاية الاسبوع"].map(x => R.untilDayIn(x, TUE) || "-"),
    ["-", "-", "-", "-", "-", "-", THU, THU, THU, "-"], "«إلى يوم كذا»: أيام الأسبوع / التأجيل / مدى له بداية ثانية ما تنحسب");
  eq(["اجازتها المفتوحة تبدأ من 1/1 يوم الجمعة", "اجازه مفتوحه لمدة غير محددة", "اجازه مفتوحه 15 يوم", "اجازه مفتوحه من 5 يوم الخميس", "اجازه مفتوحه ثلاث ايام", "اجازه مفتوحه من الشهر الجاي", "اجازة مفتوحة حتى اشعار اخر من 1/1"].map(x => R.saidVacEnd(x) ? 1 : 0), [0, 0, 1, 0, 1, 0, 0], "نهاية مكتوبة: «1/1 يوم الجمعة» و«لمدة غير محددة» مو نهاية");
  eq(["اخر يوم لها الخميس وبعدها اجازه", "اخر يوم لها الخميس وبعدها غير متواجده في البوادي", "اخر يوم لها الخميس وبعدها تغطي في الحرمين", "اخر يوم لها الخميس", "انتهى عقدها اخر يوم لها الخميس احذفها", "اخر يوم لها في فرع البوادي الخميس"].map(x => R.afterLastDay(x).kind), ["vacation", "away", "branch", "away", "remove", "away"], "وش بعد آخر يوم");
  eq(["دكتورة هند حترجع دوامها من الساعة 1-9 الى* يوم الخميس*", "دوامها من 1 الى 9 لين الخميس", "اجازه لين الخميس", "دوامها من 1 الى 9", "دوامها لغاية يوم الاربعاء من 1 الى 4", "دوامها من 1 الى 4 لين 31/12", "من ٩ الى ٥"].map(x => R.untilDayIn(x, TUE) || "-"), [THU, THU, "-", "-", WED, THU, "-"], "«إلى يوم كذا»");
  const BH = x => { const r = R.bawadiHours(x); return r ? r.a / 60 + "-" + r.b / 60 : "-"; };
  eq(["حترجع دوامها من الساعة 1-9 الى* يوم الخميس*\n4-1 البوادي\n9-4 الحرمين", "4-1 البوادي\n9-4 الحرمين", "دوامها من 1 الى 9\n1-4 البوادي\n4-9 الحرمين", "من 1 الى 4 في البوادي ومن 4 الى 9 في الحرمين", "من ١ الى ٤ بالبوادي، ومن ٤ الى ٩ في الصفا", "دوامها 1-9 في البوادي", "دوامها من 1 الى 9", "9-1 البوادي\n4-9 الصفا"].map(BH), ["1-4", "1-4", "1-4", "1-4", "1-4", "-", "-", "9-1"], "ساعات البوادي من دوام مقسوم");
  eq([R.bawadiFit({ a: 60, b: 240 }, 780, 1260), R.bawadiFit({ a: 60, b: 240 }, 780, 960), R.bawadiFit({ a: 60, b: 240 }, 540, 720)], [{ f: 780, t: 960 }, null, null], "ساعات البوادي داخل اللي فهمه الذكاء (ولو هي نفسها أو برا المدى → ما نغيّر)");
  eq(["اجازتها المفتوحة تبدأ من الجمعة 1/1", "اجازه من 29/12 - (مفتوحه)", "اجازه مفتوحه لين اشعار اخر", "اجازه مفتوحه لين الخميس", "اجازه من 1/1 الى 5/1 وبعدها مفتوحه", "مفتوحه ويرجع السبت", "اجازه مفتوحه المده", "اجازه لمدة اسبوعين"].map(x => R.saidVacEnd(x) ? 1 : 0), [0, 0, 0, 1, 1, 1, 0, 1], "نهاية مكتوبة صريح؟"); }

const MAJ = "دكتورة هند حترجع دوامها من الساعة 1-9 الى* يوم الخميس*\n4-1 البوادي\n9-4 الحرمين";
/* ---------- القروب أول (قبل ما ينكتب نفس الكلام في الخاص: البوت ما يكرر رسالة قروب كتبها أنس له في الخاص قبل شوي) ---------- */
{
  await reset(); let r = await send(MAJ, [{ name: "هند", kind: "starts_at", at_time: "13:00", until_time: "21:00", date: THU }], "Majed");
  const pl = P().filter(i => i.doctorId === "h1").map(i => [i.date, i.from ?? i.at ?? i.sch?.from ?? "", i.until ?? ""]).sort();
  eq(P().filter(i => i.doctorId === "h1").map(i => [i.at_min, i.until_min]), [[780, 960], [780, 960]], "وساعات الأيام الجاية 1م–4م (مو 1–9)", P());
  eq([TD().st?.h1?.from, TD().st?.h1?.until, pl.map(x => x[0])], [780, 960, [WED, THU]], "28/12 بالضبط (القروب): اليوم 1م–4م، ومحفوظ للأربعاء والخميس (مو الخميس بس، ومو 1–9)", [r, TD().st?.h1, P()]);
  await reset(); r = await send("د هند يوم الخميس من 5 الى 10", [{ name: "هند", kind: "starts_at", at_time: "17:00", until_time: "22:00", date: THU }]);
  eq([TD().st?.h1 ?? null, P().filter(i => i.doctorId === "h1").map(i => i.date)], [null, [THU]], "«يوم الخميس من 5 إلى 10» (بدون «إلى يوم») → الخميس بس مثل قبل", [r, P()]); }

/* ---------- ٣ب) «آخر يوم» في القروب ---------- */
{ await reset(); let r = await send("د. هند الجهني آخر يوم لها الخميس وبعدها إجازة", [{ name: "هند الجهني", kind: "vacation", start_date: THU, end_date: "" }]);
  eq(V(), [[FRI, "", "إجازة"]], "القروب: «آخر يوم الخميس وبعدها إجازة» → من الجمعة", r);
  await reset(); const at = sock.sent.length; r = await send("د. هند الجهني آخر يوم لها يوم الخميس", [{ name: "هند الجهني", kind: "leaves_branch", start_date: THU }]);
  eq([V(), !!D("h1")], [[[FRI, "", "غير متواجد"]], true], "القروب: «آخر يوم لها الخميس» والذكاء قال «بتروح من الفرع» → غير متواجدة من الجمعة، بدون سؤال عن الشيل", r);
  ok(!toAdmin(at).some(x => /أشيله|اشيله|شيل.*نهائي/.test(x)), "وما انسأل أنس عن الحذف", toAdmin(at));
  const E = G._g.fixEvents([{ name: "هند الجهني", kind: "leaves_branch", start_date: THU }], "د. هند الجهني استقالت وآخر يوم لها الخميس", "", "Reem");
  eq(E.map(e => [e.kind, e.start_date]), [["leaves_branch", FRI]], "القروب: «استقالت وآخر يوم الخميس» → يبقى «بتروح من الفرع» (يسأل أنس مثل قبل) بس من الجمعة مو الخميس");
  const E2 = G._g.fixEvents([{ name: "هند الجهني", kind: "absent_today", date: THU }], "د. هند الجهني آخر يوم دوام لها الخميس وبعدها غير متواجدة", "", "Reem");
  eq(E2.map(e => [e.kind, e.start_date || e.date || "", e.vtype || ""]), [["vacation", FRI, "غير متواجد"]], "القروب: الذكاء حط «غير متواجدة الخميس» → تنشال وتصير غير متواجدة من الجمعة");
  const E3 = G._g.fixEvents([{ name: "هند الجهني", kind: "vacation", start_date: TUE, end_date: THU }], "د. هند الجهني اجازتها لين الخميس اخر يوم", "", "Reem");
  ok(E3.length === 1 && E3.every(e => !e.__last && !e.vtype), "القروب: «إجازتها لين الخميس آخر يوم» → قاعدة «آخر يوم» الجديدة ما تتدخل (تبقى على القراءة القديمة)", E3);
  const E4 = G._g.fixEvents([{ name: "هند", kind: "starts_at", at_time: "09:00", until_time: "17:00" }], "د هند دوامها من الاحد الى الخميس من 9 الى 5", "", "Reem");
  ok(E4.every(e => !e.__until), "القروب: «من الأحد إلى الخميس» ما تتوزع أيام", E4);
  await reset([["h1", "2026-12-27", ""]]); r = await send("د. هند الجهني آخر يوم لها يوم الخميس القادم", [{ name: "هند الجهني", kind: "vacation", start_date: "2026-12-27", end_date: THU }]);
  ok(!V().some(v => v[2] === "غير متواجد") && V().length === 1, "القروب: في إجازة شغّالة و«آخر يوم» → القاعدة ما تتدخل", [r, V()]); }

/* ---------- ١) «مفتوحة» بدون نهاية ---------- */
{ await reset();
  let r = await dm("د هند إجازتها المفتوحة تبدأ من الجمعة 1/1", [vac(FRI, "2027-12-31")], { reply: "سجلت إجازة د. هند من 1/1 لين 31/12." });
  eq(V(), [[FRI, "", "إجازة"]], "29/12 بالضبط: «المفتوحة تبدأ من 1/1» والذكاء حط نهاية 31/12 → بدون نهاية", r); ok(!/لين 31\/12/.test(r), "ورد الذكاء اللي فيه النهاية الغلط ما ينعرض", r); ok(/من 01\/01 مفتوحة/.test(r) && !/لين 31\/12/.test(r), "والرد يقول مفتوحة", r);
  await reset(); r = await dm("🗓 تغيّر في الثابت اليوم (1):\n🏖 د. هند الجهني اجازه من 29/12 - (مفتوحه)", [vac(TUE, THU)]);
  eq(V(), [[TUE, "", "إجازة"]], "28/12 بالضبط: «اجازه من 29/12 - (مفتوحه)» والذكاء حط 31/12 → بدون نهاية", r);
  await reset(); r = await dm("د هند اجازه مفتوحه من بكره لين اشعار اخر", [vac(WED, "2027-01-31")]); eq(V(), [[WED, "", "إجازة"]], "«لين إشعار آخر» مو نهاية", r);
  await reset(); r = await dm("د هند اجازه من 1/1 الى 5/1 وبعدها مفتوحه", [vac(FRI, "2027-01-05")]); eq(V(), [[FRI, "2027-01-05", "إجازة"]], "كتب نهاية صريحة مع «مفتوحة» → نهايته تبقى", r);
  await reset(); r = await dm("د هند اجازه من 1/1 الى 5/1", [vac(FRI, "2027-01-05")]); eq(V(), [[FRI, "2027-01-05", "إجازة"]], "إجازة عادية بتواريخ → ما تتأثر", r);
  await reset(); r = await send("د. هند الجهني إجازة مفتوحة من يوم الخميس وسيتم إبلاغكم", [{ name: "هند الجهني", kind: "vacation", start_date: THU, end_date: "2027-12-31" }]);
  eq(V(), [[THU, "", "إجازة"]], "القروب: «مفتوحة» والذكاء حط نهاية → بدون نهاية", r); }

/* ---------- ٢) تغيير بداية إجازة مسجّلة ---------- */
{ await reset([["h1", THU, ""]]);
  let r = await dm("د هند إجازتها المفتوحة تبدأ من الجمعة 1/1", [vac(FRI, "2027-12-31")]);
  eq(V(), [[FRI, "", "إجازة"]], "29/12 بالضبط: مسجّلة من الخميس 31/12 و«تبدأ من الجمعة 1/1» → البداية تتحرك (كانت تبقى 31/12)", r);
  ok(/✅/.test(r) && !/31\/12 → 31\/12|لين 31\/12/.test(r) && /01\/01/.test(r), "والتقرير يطابق المحفوظ", r);
  await reset([["h1", "2027-01-05", "2027-01-10"]]); r = await dm("د هند اجازتها من 3/1 لين 10/1", [vac("2027-01-03", "2027-01-10")]);
  eq(V(), [["2027-01-03", "2027-01-10", "إجازة"]], "إجازة جاية وكتب بداية أبكر → تتحرك", r);
  await reset([["h1", "2027-01-05", "2027-01-10"]]); r = await dm("د هند اجازتها من 6/1 لين 12/1", [vac("2027-01-06", "2027-01-12")]);
  eq(V(), [["2027-01-06", "2027-01-12", "إجازة"]], "إجازة جاية وكتب بداية ونهاية جديدة → الاثنين ينحفظون", r);
  await reset([["h1", "2026-12-27", THU]]); r = await dm("د هند اجازه من اليوم لين 5/1", [vac(TUE, "2027-01-05")]);
  eq(V(), [["2026-12-27", "2027-01-05", "إجازة"]], "إجازة بدأت من قبل وكلامه تمديد → البداية القديمة تبقى والنهاية تتمدد", r); ok(/✅/.test(r) && !/ما طبّقت|⚠️/.test(r), "وينقال ✅ (مو «ما انحفظ»)", r);
  await reset([["h1", "2026-12-27", ""]]); r = await dm("د هند اجازتها تبدأ من 1/1", [vac(FRI, "")]);
  eq(V(), [[FRI, "", "إجازة"]], "إجازة بدأت وقال «تبدأ من 1/1» صريح → تتحرك", r); }

/* ---------- ٣) «آخر يوم له يوم كذا» (الخاص) ---------- */
{ await reset();
  let r = await dm("د هند آخر يوم لها الخميس وبعدها إجازة", [vac(THU, "")]);
  eq(V(), [[FRI, "", "إجازة"]], "«آخر يوم الخميس وبعدها إجازة» والذكاء حطها من الخميس → من الجمعة، والخميس دوام", r); ok(/آخر دوام له الخميس 31\/12/.test(r) && /✅/.test(r), "الرد يذكر آخر دوام", r);
  await reset(); r = await dm("د هند آخر يوم لها الخميس", []);
  eq(V(), [[FRI, "", "غير متواجد"]], "«آخر يوم لها الخميس» والذكاء ما رجّع شي → غير متواجد من الجمعة لين إشعار آخر", r);
  eq([!!D("h1"), P().filter(i => i.kind === "remove_doctor").length], [true, 0], "وما انحذفت ولا انجدول حذف");
  await reset(); r = await dm("د هند آخر يوم عمل لها يوم الخميس وبعدها غير متواجدة في البوادي", [{ type: "status", doctor_id: "h1", kind: "absent_today", date: THU }]);
  eq([V(), P().filter(i => i.doctorId === "h1" && i.date === THU).length, TD().st?.h1?.kind || ""], [[[FRI, "", "غير متواجد"]], 0, ""], "الذكاء حط «غير متواجد يوم الخميس» → ينشال، والخميس دوام، وغير متواجد من الجمعة", r);
  await reset(); r = await dm("د هند آخر يوم لها الخميس وبعدها تغطي في فرع الحرمين", [{ type: "branch_day", doctor_id: "h1", branch: "الحرمين", days: [6, 0, 1, 2, 3, 4] }]);
  eq([V(), (B().awayDays || []).length], [[[FRI, "", "في فرع الحرمين"]], 0], "«وبعدها تغطي في الحرمين» → الخميس دوام، ومن الجمعة «في فرع الحرمين» (مو كل الأيام من الحين)", r);
  await reset(); r = await dm("د هند انتهى عقدها وآخر يوم لها الخميس", [{ type: "remove_doctor", doctor_id: "h1", start_date: THU }]);
  eq([!!D("h1"), P().filter(i => i.kind === "remove_doctor").length, V()], [true, 0, [[FRI, "", "غير متواجد"]]], "«انتهى عقدها وآخر يوم الخميس» بدون «احذفها» → ما تنحذف ولا ينجدول حذف، غير متواجدة من الجمعة", r);
  ok(/ما حذفته من الجدول/.test(r) && !/أطبّق؟/.test(r), "ويقول كيف يحذفها لو يبي، بدون سؤال", r);
  await reset(); r = await dm("د هند انتهى عقدها وآخر يوم لها الخميس، احذفها من الجدول", [{ type: "remove_doctor", doctor_id: "h1", start_date: THU }]);
  ok(/أطبّق؟/.test(r) && /يوم 01\/01/.test(r), "كتب «احذفها» صريح → يعرض: الحذف يوم 01/01 (بعد آخر دوام) وينتظر «نعم»", r); eq([V(), P().length], [[], 0], "وما انحفظ شي قبل «نعم»");
  r = await dm("نعم", null, { wait: 900 });
  eq([!!D("h1"), P().filter(i => i.kind === "remove_doctor").map(i => [i.doctorId, i.date]), V()], [true, [["h1", FRI]], [[FRI, "", "غير متواجد"]]], "بعد «نعم»: موعد الحذف الجمعة (التصويت يجي بعد دوام الخميس)، وغير متواجدة من الجمعة، والخميس دوام", r);
  await reset(); r = await dm("د هند آخر يوم لها الخميس .", [{ type: "remove_doctor", doctor_id: "h1" }]);
  eq([!!D("h1"), P().length, V()], [true, 0, [[FRI, "", "غير متواجد"]]], "الذكاء رجّع حذف والكلام «آخر يوم» بس → بدون حذف", r); ok(!/⚠️|ما طبّقت|شيل نهائي/.test(r) && /ما حذفته من الجدول/.test(r), "وبدون تحذير ولا سؤال عن الشيل", r);
  await reset([["h1", "2026-12-27", THU]]); r = await dm("د هند اجازه لين 5/1 وبدل منها د ياسر", [vac(TUE, "2027-01-05")]);
  eq(V(), [["2026-12-27", "2027-01-05", "إجازة"]], "«بدل منها» مو كلمة بداية → إجازة شغّالة تتمدد وبدايتها تبقى", r);
  await reset(); r = await dm("اليوم آخر يوم للدكتورة هند وبعدها اجازه", [vac(TUE, "")]); eq(V(), [[WED, "", "إجازة"]], "«اليوم آخر يوم» → من بكرة", r);
  await reset(); r = await dm("د هند آخر يوم لها الخميس وبعدها اجازه لمدة اسبوعين", [vac(THU, "2027-01-14")]); eq(V(), [[FRI, "2027-01-14", "إجازة"]], "معها مدة مكتوبة → النهاية تبقى", r);
  await reset([["h1", THU, ""]]); r = await dm("د هند آخر يوم لها الخميس", []);
  eq(V(), [[FRI, "", "غير متواجد"]], "كانت مسجّلة إجازة من الخميس → تتحرك للجمعة (الخميس صار دوام)", r);
  await reset([["h1", "2026-12-27", ""]]); r = await dm("د هند آخر يوم لها الخميس", [vac(TUE, THU)]);
  eq(V(), [["2026-12-27", "", "إجازة"]], "هي في إجازة شغّالة و«آخر يوم لها الخميس» = معنيين → ما ينحفظ شي", r); ok(/لها معنيين/.test(r) && !/✅/.test(r), "ويسأل أنس أيهم", r);
  await reset([["h1", "2026-12-27", ""]]); r = await dm("د هند آخر يوم لها الخميس ", []);
  eq(V(), [["2026-12-27", "", "إجازة"]], "ونفسها لو الذكاء ما رجّع شي", r); ok(/لها معنيين/.test(r), "ويسأل برضه", r);
  await reset(); r = await dm("د هند دوامها من الاحد الى الخميس من 9 الى 5 ثابت", [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "09:00", end_time: "17:00" }] }]);
  eq([D("h1").shifts, D("h1").tmp ?? null], [[{ s: 540, e: 1020 }], null], "«من الأحد إلى الخميس» = أيام الأسبوع → ما يصير مؤقت لين الخميس", r);
  await reset(); r = await dm("د هند آخر يوم إجازة لها الخميس", [vac(TUE, THU)]); eq(V(), [[TUE, THU, "إجازة"]], "«آخر يوم إجازة» مو منها → تنحفظ مثل ما هي", r);
  await reset(); r = await dm("د هند اجازه من الخميس مفتوحه", [vac(THU, "")], { quoted: "✅ انحفظ وتأكدت منه في الموقع: د. هند الجهني — آخر دوام له الخميس 31/12، وبعده إجازة من 01/01 مفتوحة (حتى إشعار آخر)" });
  eq(V(), [[THU, "", "إجازة"]], "سحب تقرير البوت اللي فيه «آخر دوام له» وكتب بداية ثانية → كلامه هو اللي يمشي", r);
  await reset(); r = await dm("د هند آخر يوم لها الخميس وبعدها اجازه\nود ياسر اجازه بكره", [vac(THU, ""), { type: "vacation", doctor_id: "y1", start_date: WED, end_date: WED }]);
  eq([V("h1"), V("y1")], [[[FRI, "", "إجازة"]], [[WED, WED, "إجازة"]]], "طبيبين في رسالة: القاعدة على صاحبة الجملة بس", r); }

/* ---------- ٤) «إلى يوم الخميس» والدوام المقسوم ---------- */
{ await reset();
  let r = await dm(MAJ, [{ type: "status", doctor_id: "h1", kind: "starts_at", date: THU, from: "13:00", until: "21:00" }]);
  eq([D("h1").shifts, D("h1").tmp?.until || ""], [[{ s: 780, e: 960 }], THU], "28/12 بالضبط (في الخاص): الذكاء قراها «الخميس بس 1–9» → دوام مؤقت 1م–4م من الحين لين الخميس", r);
  ok(!/لمدة كم/.test(r) && /✅/.test(r), "بدون سؤال «لمدة كم»", r);
  await reset(); r = await dm(MAJ + " ", [{ type: "status", doctor_id: "h1", kind: "starts_at", date: THU, from: "13:00", until: "21:00" }, { type: "branch_day", doctor_id: "h1", branch: "الحرمين", date: THU }]);
  ok(D("h1").tmp?.until === THU && JSON.stringify(D("h1").shifts) === JSON.stringify([{ s: 780, e: 960 }]), "ولو الذكاء زاد «يوم في فرع الحرمين» → دوام البوادي ينحفظ صح", [r, D("h1")]);
  eq([(B().awayDays || []).length, P().filter(i => /branch/.test(i.kind || "")).length, /يوم في فرع|في فرع (?:ال)?حرمين/.test(r)], [0, 0, false], "وما ينحط لها «يوم في فرع ثاني»", r);
  const E5 = G._g.fixEvents([{ name: "هند", kind: "starts_at", at_time: "13:00", until_time: "21:00", date: THU }, { name: "هند", kind: "moved", branch: "الحرمين" }], MAJ, "", "Majed");
  ok(E5.length === 3 && E5.every(e => e.kind === "starts_at" && e.at_time === "13:00" && e.until_time === "16:00"), "القروب: ونفس الشي — «انتقل للحرمين» ينشال ويبقى دوام البوادي", E5);
  await reset(); r = await dm("د هند دوامها من 1 الى 9 لين الخميس", [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "13:00", end_time: "21:00" }] }]);
  eq([D("h1").shifts, D("h1").tmp?.until || ""], [[{ s: 780, e: 1260 }], THU], "«دوامها من 1 إلى 9 لين الخميس» → مؤقت لين الخميس (ما يسأل لمدة كم)", r);
  await reset(); r = await dm("د هند دوامها الثابت صار من 1 العصر إلى 4 العصر", [{ type: "schedule", doctor_id: "h1", mode: "all_days", shifts: [{ start_time: "13:00", end_time: "16:00" }] }]);
  eq([D("h1").shifts, D("h1").tmp ?? null], [[{ s: 780, e: 960 }], null], "دوام ثابت عادي → ما يتأثر", r);
  await reset(); r = await dm("د هند اليوم من 1 الى 9\n1-4 البوادي\n4-9 الحرمين", [{ type: "status", doctor_id: "h1", kind: "starts_at", from: "13:00", until: "21:00" }]);
  eq([TD().st?.h1?.from, TD().st?.h1?.until], [780, 960], "دوام اليوم مقسوم بين فرعين → ينحفظ ساعات البوادي بس", [r, TD().st?.h1]); }

/* ---------- ٥) «اعتمد 2» على تقرير المراجعة ---------- */
const REP = `🔎 المراجع الثاني (مراقب بس — ما وقف شي) أمس الإثنين 28/12: راجع 12 تغيير، وافق على 10، واعترض على 2:

1) أنس: «🗓 تغيّر في الثابت اليوم (1): ⏎ 🏖 د. ياسر الرشيدي اجازه من 29/12 - (مفتوحه)»
   انحفظ: • د. ياسر الرشيدي — إجازة من 29/12 لين 31/12
   رأيه: الرسالة تقول الإجازة مفتوحة. — الأقرب: د. ياسر الرشيدي إجازة من الثلاثاء 29/12 مفتوحة بدون تاريخ نهاية  #UKRP

2) Majed: «دكتورة هند حترجع دوامها من الساعة 1-9 الى* يوم الخميس* ⏎ 4-1 البوادي ⏎ 9-4 الحرمين»
   انحفظ: • د. هند الجهني: تغيير دوام ثابت
   رأيه: مو واضح إنه دوام ثابت.  #RDE

لو واحد منها فعلاً غلط: اسحب تقريره واكتب «تراجع» أو اكتب الصح.

🌙 مراجعة رسايل أمس (الإثنين 28/12): 14 رسالة — 11 تمام، و3 أشك فيها:

1) أنس (الخاص): «🗓 تغيّر في الثابت اليوم (1): ⏎ 🏖 د. ياسر الرشيدي اجازه من 29/12 - (مفتوحه)»
   سويت: ✅ انحفظ وتأكدت منه في الموقع: د. ياسر الرشيدي — إجازة من 29/12 لين 31/12
   الشك: الرسالة تقول مفتوحة، والبوت حفظها منتهية يوم 31/12.
   الأقرب: إجازة من 29/12 مفتوحة.

2) Majed: «دكتورة هند حترجع دوامها من الساعة 1-9 الى* يوم الخميس* ⏎ 4-1 البوادي ⏎ 9-4 الحرمين»
   سويت: ✅ 🗓 د. هند الجهني — الخميس 31/12: دوامه من 1م إلى 9م
   الشك: البوت سجّل الدوام ليوم الخميس بس.
   الأقرب: دوامها من الحين لين الخميس 31/12، وفي البوادي 1م–4م فقط.

3) أنس (الخاص): «لا حيكون اجازه مفتوحه المده»
   سويت: ✅ انحفظ: د. هند الجهني — إجازة من 31/12 مفتوحة (حتى إشعار آخر)
   الشك: الإجازة ألغت دوام الخميس.

ما غيّرت شي لحالي — لو فيها غلط اكتب لي الصح.`;
{ const I = GD.reviewItems(REP);
  eq([I.night.map(x => x.n), I.shadow.map(x => x.n), I.night[1].by, I.night[1].right, I.night[2].right, I.shadow[0].right, I.shadow[1].right], [[1, 2, 3], [1, 2], "Majed", "دوامها من الحين لين الخميس 31/12، وفي البوادي 1م–4م فقط.", "", "د. ياسر الرشيدي إجازة من الثلاثاء 29/12 مفتوحة بدون تاريخ نهاية", ""], "قراءة نقاط التقرير");
  ok(I.night[1].text.includes("\n4-1 البوادي\n9-4 الحرمين") && /الخميس 31\/12: دوامه من 1م إلى 9م/.test(I.night[1].res), "الرسالة الأصلية ترجع بسطورها، ومعها اللي انحفظ", I.night[1]);
  eq([GD.adoptOf("اعتمد 2", ""), GD.adoptOf("اعتمد", REP), GD.adoptOf("تمام اعتمد اللي قلته", REP), GD.adoptOf("د هند فاضيه", REP)], [null, null, null, null], "مو أمر اعتماد: بدون تقرير · بدون رقم · كلام ثاني");
  ok(/3 نقاط بس/.test(GD.adoptOf("اعتمد 9", REP)?.msg || "") && /ما فيها «الأقرب»/.test(GD.adoptOf("اعتمد 3", REP)?.msg || ""), "رقم برا التقرير / نقطة بدون «الأقرب» → يقول له", [GD.adoptOf("اعتمد 9", REP), GD.adoptOf("اعتمد 3", REP)]);
  eq([GD.adoptOf("اعتمد ٢", REP)?.nums, GD.adoptOf("اعتمد النقطة الثانية", REP)?.nums, GD.adoptOf("طبق 1 و2", REP)?.nums, GD.adoptOf("اعتمد 1، 2", REP)?.nums], [[2], [2], [1, 2], [1, 2]], "صيغ الأمر: أرقام عربية · «النقطة الثانية» · أكثر من نقطة");
  await reset([["y1", TUE, THU]]);
  const KEY = "لا تضيف شي مو مكتوب في «الصحيح».";
  dmScript.set(KEY, { understood: "", reply: "بعدّل إجازة د. ياسر وأخليها مفتوحة.", actions: [{ type: "vacation", doctor_id: "y1", start_date: TUE, end_date: "2027-12-31" }] });
  let r = await dm("اعتمد 1", null, { quoted: REP });
  ok(/📌 اعتماد النقطة 1 من مراجعة رسايل أمس\n• أنس \(الخاص\): «/.test(r) && /أطبّق؟ رد «نعم» أو «لا»/.test(r) && /مفتوحة/.test(r), "«اعتمد 1» → يعرض اللي بيحفظه وينتظر", r);
  eq(V("y1"), [[TUE, THU, "إجازة"]], "وما انحفظ شي قبل «نعم»");
  ok(lastDmUser.includes("الصحيح اللي لازم يكون محفوظ: إجازة من 29/12 مفتوحة.") && lastDmUser.includes("د. ياسر الرشيدي اجازه من 29/12") && !lastDmUser.includes("#UKRP"), "الذكاء ياخذ: الرسالة الأصلية + اللي انحفظ + «الأقرب» (بدون التقرير كله)", lastDmUser.slice(-500));
  r = await dm("نعم", null, { wait: 900 }); eq(V("y1"), [[TUE, "", "إجازة"]], "بعد «نعم» ينحفظ «الأقرب»: مفتوحة بدون نهاية", r);
  await reset([["y1", TUE, THU]]); r = await dm("اعتمد 1", null, { quoted: REP }); r = await dm("لا", null); eq(V("y1"), [[TUE, THU, "إجازة"]], "«لا» → ما يتغيّر شي", r);
  await reset(); dmScript.set(KEY, { understood: "", reply: "تمام", actions: [{ type: "status", doctor_id: "h1", kind: "starts_at", date: THU, from: "13:00", until: "21:00" }] });
  r = await dm("اعتمد 2", null, { quoted: REP }); ok(/أطبّق؟/.test(r) && /1م – 4م|1م–4م|من 1م/.test(r) && /لين الخميس 31\/12/.test(r), "«اعتمد 2» (رسالة الدوام المقسوم): المعروض = مؤقت 1م–4م لين الخميس حتى لو الذكاء رجّع «الخميس بس 1–9»", r);
  r = await dm("نعم", null, { wait: 900 }); eq([D("h1").shifts, D("h1").tmp?.until || ""], [[{ s: 780, e: 960 }], THU], "وبعد «نعم» ينحفظ كذا", r);
  await reset(); dmScript.set(KEY, { understood: "", reply: "ما فهمت المطلوب", actions: [] }); r = await dm("اعتمد 1", null, { quoted: REP }); ok(/ما حفظت شي/.test(r) && !/أطبّق؟/.test(r), "الذكاء ما طلّع تغيير → يقول ما حفظت شي", r);
  dmScript.delete(KEY);
  // تقرير يطلعه البوت نفسه (مراجعة الليل) → «اعتمد 1» بدون سحب، والرسالة الأصلية كاملة من المحفوظ (التقرير يقصها عند 140 حرف)
  await reset([["y1", TUE, THU]]);
  const LONG = "السلام عليكم ورحمة الله وبركاته، للإحاطة يا شباب وبنات الاستقبال الكرام وفقكم الله جميعاً وبارك في جهودكم ونفع بكم: د. ياسر الرشيدي إجازة من يوم الثلاثاء 29/12 مفتوحة لحين إشعار آخر";
  GD._guard.log.length = 0; GD._guard.log.push({ at: Date.now() - 864e5, day: "2026-12-28", by: "Reem", text: LONG, res: "✅ 🏖 د. ياسر الرشيدي — إجازة من 29/12 لين 31/12", k: "applied", code: "R1A" }, { at: Date.now() - 864e5 + 5, day: "2026-12-28", by: "Reem", text: "د. هند فاضية", res: "✅", k: "applied", code: "R1B" });
  _setStrongMock(async q => (q.label === "المراجع الثاني" ? { verdict: "ok" } : q.label === "مراجعة الليل" ? { issues: [{ n: 1, problem: "الرسالة تقول مفتوحة والمحفوظ له نهاية.", right: "د. ياسر الرشيدي إجازة من 29/12 مفتوحة بدون نهاية." }, { n: 2, problem: "مو واضح.", right: "" }] } : null));
  const nr = await GD.nightly(true);
  ok(nr?.issues === 2 && /رد على هالرسالة «اعتمد 1»/.test(nr.send) && /ما أحفظ إلا بعد «نعم»/.test(nr.send), "تقرير الليل فيه سطر «اعتمد 1» (أول نقطة فيها «الأقرب»)", nr?.send);
  ok(!nr.send.includes("29/12 مفتوحة لحين إشعار آخر»"), "والتقرير يقص الرسالة الطويلة (عشان كذا نحفظها كاملة)", nr.send);
  const at8 = sock.sent.length; await GD.nightly(); await tick(60);
  ok(toAdmin(at8).some(x => /مراجعة رسايل أمس/.test(x)), "الساعة 8+ التقرير يوصل أنس", toAdmin(at8));
  dmScript.set(KEY, { understood: "", reply: "تمام", actions: [{ type: "vacation", doctor_id: "y1", start_date: TUE, end_date: THU }] });
  r = await dm("اعتمد ١", null);
  ok(/📌 اعتماد النقطة 1 من مراجعة رسايل أمس/.test(r) && /أطبّق؟/.test(r) && /من 29\/12 مفتوحة/.test(r), "«اعتمد ١» بدون سحب التقرير → يعرض", r);
  ok(lastDmUser.includes("مفتوحة لحين إشعار آخر»") && lastDmUser.includes("أمس الإثنين 28/12"), "والذكاء ياخذ الرسالة الأصلية كاملة + يوم كتابتها", lastDmUser.slice(-700));
  r = await dm("نعم", null, { wait: 900 }); eq(V("y1"), [[TUE, "", "إجازة"]], "وبعد «نعم» تنحفظ مفتوحة", r);
  r = await dm("اعتمد 2", null); ok(/النقطة 2 ما فيها «الأقرب»/.test(r), "نقطة بدون «الأقرب» → يقول له يكتب الصح", r);
  _setStrongMock(async q => (q.label === "المراجع الثاني" ? { verdict: "ok" } : q.label === "مراجعة الليل" ? { issues: [] } : null));
  dmScript.delete(KEY); }

console.log(`\n3.9.3: ${n - fails}/${n} ${fails ? "❌" : "✅"}`);
process.exit(fails ? 1 : 0);
