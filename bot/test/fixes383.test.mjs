// (3.8.3) أربع إصلاحات من أخطاء 26–27/12 — Firestore وواتساب وذكاء وهميين، وجدول بأسماء خيالية (ucases.js).
//   ١) «يباشر يوم كذا» وإجازته المسجّلة خلصت: تتمدد لين يوم قبل المباشرة، والبوت ما يقول «انحفظ» وهو ما حفظ.
//   ٢) «مشيت / مشت / مشى / غادر / انصرف» = خلص دوامه الحين.
//   ٣) سؤال «أشيله من الجدول؟» بدون رد يتكرر كل ليلة.
//   ٤) «المحفوظ الآن» بعد حذف طبيب يكتب اسمه، مو رقمه الخام.
// التشغيل: cd bot && node test/fixes383.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-383-"));
process.env.UNDERSTAND = "old"; process.env.GUARD_ASK_WAIT_MIN = "0"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock("2026-12-26T15:00:00+03:00");                                          // السبت 26/12 الساعة 3 العصر
const { board } = await import("../ucases.js");
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls } = await import("../polls.js");
const G = await import("../group.js"), GD = await import("../guard.js");

const ADMIN = "500000001", GROUP = "120363000000000001@g.us", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
await db.doc("board/bawadi").set(board()); await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);

let n = 0, fails = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { fails++; console.log("❌", name, typeof extra === "string" ? extra : JSON.stringify(extra)); } else if (process.env.V) console.log("✅", name); };
const D = name => G.boardDocs().find(d => d.name.includes(name));
const txt = x => x.content?.text || (x.content?.poll ? "[تصويت] " + x.content.poll.name : x.content?.react ? "[react " + x.content.react.text + "]" : "");
const toAdmin = (since = 0) => sock.sent.slice(since).filter(x => x.jid === adminJid).map(txt);
const vacs = id => (db.peek("board/bawadi").vacations || []).filter(v => v.doctorId === id);
const setVacs = async list => { const b = db.peek("board/bawadi"); await db.doc("board/bawadi").set({ ...b, vacations: list, updatedAt: Date.now() }); await tick(60); };
let seq = 0;
const script = new Map(), dmScript = new Map();
_setAiMock(async ({ contents, label }) => {
  const u = contents[contents.length - 1].parts.map(p => p.text || "").join("\n");
  if (label === "الخاص") { const k = [...dmScript.keys()].filter(k => u.endsWith(k)).sort((a, b) => b.length - a.length)[0]; return k ? dmScript.get(k) : { understood: "", reply: "تمام.", actions: [] }; }
  if (label !== "القروب") return null;
  const m = /الرسالة: «([\s\S]*?)»(\n|$)/.exec(u), key = m ? m[1] : "";
  return script.has(key) ? { events: script.get(key), unclear: false } : { events: [] };
});
_setStrongMock(async q => (q.label === "المراجع الثاني" ? { verdict: "ok" } : q.label === "مراجعة الليل" ? { issues: [] } : null));
const send = async (text, by = "Reem") => { const at = sock.sent.length; await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "G" + (++seq), participant: "966511111111@s.whatsapp.net" }, pushName: by, messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: text } }); await tick(900); return toAdmin(at).join("\n---\n"); };
const dm = async (text, quoted = "") => { const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + (++seq) }, message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } }, "0" + ADMIN, text); await tick(900); return toAdmin(at).join("\n---\n"); };
const AT = hhmm => Date.parse(`2026-12-26T${hhmm}:00+03:00`);

/* ---------- ٢) «مشيت» ---------- */
{
  const sara = D("سارة الحازمي");                                                // دوامها 12م–8م كل يوم
  const q = (text, at, evs = [{ doctor_id: sara.id, name: "سارة", kind: "leaves_at", at_time: "" }]) => G._g.quietFix(evs, text, "", AT(at));
  for (const t of ["دكتورة سارة مشيت", "د. سارة مشت", "د سارة مشى", "دكتورة سارة غادرت", "د. سارة انصرفت", "د. سارة انتهى دوامها"]) {
    const r = q(t, "15:00"), e = r.find(x => x.doctor_id === sara.id);
    ok(r.length === 1 && e?.kind === "starts_at" && e.until_min === 900 && e.at_min === 720 && e.__exact, `«${t}» الساعة 3 = خلص دوامه الحين (12م–3م)`, r);
  }
  const r1 = q("دكتورة سارة مشيت", "15:00", []);
  ok(r1.length === 1 && r1[0].until_min === 900, "«مشيت» والذكاء ما طلّع شي → القاعدة تكمّل", r1);
  const late = q("دكتورة سارة مشيت", "20:30");
  ok(late.length === 0 && /خلص دوامه اليوم/.test(late.quiet || ""), "«مشيت» بعد نهاية دوامها = تذكير بس، ما يتغيّر شي", { late, quiet: late.quiet });
  for (const t of ["د. سارة ما مشت", "د. سارة لسى ما مشت", "د. سارة مشت؟", "د. سارة باقي ما مشت"]) {
    const r = q(t, "15:00");
    ok(r.length === 1 && r[0].kind === "leaves_at" && !r[0].__exact, `«${t}» (نفي/سؤال) ما تنحسب إنها مشت`, r);
  }
  const dig = q("د. سارة مشت الساعة 5", "15:00");
  ok(dig.length === 1 && dig[0].kind === "leaves_at" && !dig[0].__exact, "«مشت الساعة 5» فيها وقت → تبقى على قراءة الذكاء", dig);
  const none = G._g.quietFix([], "ماشي تمام", "", AT("15:00"));
  ok(none.length === 0, "«ماشي تمام» مو «مشى»", none);
}

/* ---------- ١) «يباشر يوم كذا»: وش يصير للإجازة ---------- */
{
  const d = { id: "x1", code: "77" }, P = (v, day, today = "2026-12-26") => { const r = G._g.backPlan(v, d, day, today); return [r.act, r.end, r.from || ""].join("|"); };
  const V = (start, end, x = {}) => ({ doctorId: "x1", start, ...(end ? { end } : {}), ...x });
  ok(P([V("2026-12-20", "2026-12-25")], "2026-12-29") === "ext|2026-12-28|2026-12-25", "إجازة خلصت أمس و«يباشر الثلاثاء» → تتمدد لين الإثنين", P([V("2026-12-20", "2026-12-25")], "2026-12-29"));
  ok(P([V("2026-12-20", "2026-12-31")], "2026-12-29") === "cut|2026-12-28|", "إجازة أطول من يوم المباشرة → تتقصّر (القديم)");
  ok(P([V("2026-12-20")], "2026-12-29") === "cut|2026-12-28|", "إجازة مفتوحة → تتقفل يوم قبل المباشرة");
  ok(P([V("2026-12-20", "2026-12-28")], "2026-12-29") === "same|2026-12-28|", "إجازة تخلص يوم قبل المباشرة بالضبط → ولا شي");
  ok(P([V("2026-12-01", "2026-12-10")], "2026-12-29") === "none|2026-12-28|", "إجازة قديمة (قبل أكثر من أسبوع) → ما تتمدد");
  ok(P([], "2026-12-29") === "none|2026-12-28|", "ما له إجازة → ما ينحفظ شي");
  ok(P([V("2026-12-20", "2026-12-25")], "2026-12-26") === "same|2026-12-25|", "«يباشر اليوم» وإجازته خلصت أمس → ولا شي");
  ok(P([V("2026-12-20", "2026-12-25")], "2026-12-25") === "cut|2026-12-24|", "يباشر قبل نهاية إجازته → تتقصّر");
  ok(P([{ code: 77, start: "2026-12-20", end: "2026-12-25" }], "2026-12-29") === "ext|2026-12-28|2026-12-25", "الإجازة مسجّلة بكود الطبيب → نفس الشي");
  ok(P([{ doctorId: "zz", start: "2026-12-20", end: "2026-12-25" }], "2026-12-29") === "none|2026-12-28|", "إجازة طبيب ثاني ما تنلمس");
  ok(P([V("2026-12-10", "2026-12-15"), V("2026-12-20", "2026-12-25")], "2026-12-29") === "ext|2026-12-28|2026-12-25", "أكثر من إجازة → آخر وحدة هي اللي تتمدد");
}
{ // endVacations على القاعدة
  const sara = D("سارة الحازمي"), hind = D("هند الجهني");
  await setVacs([{ id: "v1", doctorId: sara.id, start: "2026-12-20", end: "2026-12-25", type: "إجازة" }, { id: "v2", doctorId: hind.id, start: "2026-12-20", end: "2026-12-31", type: "إجازة" }]);
  const r = await G._g.endVacations([{ d: sara, day: "2026-12-29" }, { d: hind, day: "2026-12-29" }], { by: "اختبار" }); await tick(60);
  ok(r[0]?.act === "ext" && r[0].from === "2026-12-25" && r[1]?.act === "cut", "endVacations ترجّع وش صار لكل طبيب", r);
  ok(vacs(sara.id)[0]?.end === "2026-12-28" && vacs(hind.id)[0]?.end === "2026-12-28", "والقاعدة: الأولى تمددت والثانية تقصّرت لين 28/12", db.peek("board/bawadi").vacations);
  ok(db.peek("board/bawadi_prev")?.vacations?.find(v => v.id === "v1")?.end === "2026-12-25", "والنسخة السابقة محفوظة للتراجع");
  const r2 = await G._g.endVacations([{ d: D("لمى الثقفي"), day: "2026-12-29" }], { by: "اختبار" });
  ok(r2[0]?.act === "none", "طبيب بدون إجازة → none وما ينكتب شي", r2);
}
{ // القروب: «تباشر الثلاثاء» وإجازتها خلصت أمس
  const hind = D("هند الجهني"), lama = D("لمى الثقفي");
  await setVacs([{ id: "v3", doctorId: hind.id, start: "2026-12-20", end: "2026-12-25", type: "إجازة" }]);
  const T = "د. هند تباشر الثلاثاء";
  script.set(T, [{ doctor_id: hind.id, name: "هند", kind: "returns", start_date: "2026-12-29" }]);
  const out = await send(T);
  ok(vacs(hind.id)[0]?.end === "2026-12-28", "القروب: الإجازة تمددت لين 28/12", vacs(hind.id));
  ok(/مدّدتها لين 28\/12/.test(out) && /كانت لين 25\/12/.test(out), "القروب: التقرير يقول إنها تمددت (ومن كم لكم)", out);
  const T2 = "د. لمى الثقفي تباشر الثلاثاء";
  script.set(T2, [{ doctor_id: lama.id, name: "لمى الثقفي", kind: "returns", start_date: "2026-12-29" }]);
  const before = JSON.stringify(db.peek("board/bawadi").vacations), out2 = await send(T2);
  ok(JSON.stringify(db.peek("board/bawadi").vacations) === before, "القروب: طبيبة بدون إجازة → الجدول ما تغيّر");
  ok(/ما له إجازة مسجّلة/.test(out2) && /ما غيّرت شي/.test(out2), "القروب: والتقرير يقول «ما غيّرت شي» ويعطي الجملة الصح", out2);
  ok(!/إجازته تخلص/.test(out2), "القروب: وما يكتب «إجازته تخلص…» وهو ما حفظ", out2);
}
{ // الخاص: نفس الجملة من أنس
  const sara = D("سارة الحازمي"), badr = D("بدر العمري");
  await setVacs([{ id: "v4", doctorId: sara.id, start: "2026-12-20", end: "2026-12-25", type: "إجازة" }]);
  const T = "د. سارة الحازمي تباشر الثلاثاء";
  dmScript.set(T, { understood: "سارة تباشر الثلاثاء", reply: "تمام.", actions: [{ type: "end_vacation", doctor_id: sara.id, doctor_name: "سارة الحازمي", return_date: "2026-12-29" }] });
  const out = await dm(T);
  ok(vacs(sara.id)[0]?.end === "2026-12-28", "الخاص: الإجازة تمددت لين 28/12", vacs(sara.id));
  ok(/✅/.test(out) && /مدّدتها لين 28\/12/.test(out), "الخاص: الرد ✅ ومعه «مدّدتها لين 28/12»", out);
  const T2 = "د. بدر العمري يباشر الثلاثاء";
  dmScript.set(T2, { understood: "بدر يباشر الثلاثاء", reply: "تمام.", actions: [{ type: "end_vacation", doctor_id: badr.id, doctor_name: "بدر العمري", return_date: "2026-12-29" }] });
  const before = JSON.stringify(db.peek("board/bawadi").vacations), out2 = await dm(T2);
  ok(JSON.stringify(db.peek("board/bawadi").vacations) === before, "الخاص: طبيب بدون إجازة → الجدول ما تغيّر");
  ok(/❌ ما انحفظ/.test(out2) && /ما له إجازة مسجّلة/.test(out2) && !/✅ انحفظ/.test(out2), "الخاص: والرد «❌ ما انحفظ» مو «✅ انحفظ»", out2);
}

/* ---------- ٣) سؤال الشيل يتكرر بالليل ---------- */
{
  const fahd = D("فهد البقمي"), st = () => GD._guard.state.rmq || {};
  const at0 = sock.sent.length;
  await G._g.askRemove(fahd, { start_date: "" }, { by: "ماجد", text: "د. فهد البقمي رجع لفرع الحرمين" }); await tick(60);
  const q0 = toAdmin(at0).join("\n"), code = (/#(D[A-Z0-9]{2})/.exec(q0) || [])[1];
  ok(!!code && /أشيله من الجدول/.test(q0), "السؤال الأول ينرسل برمزه", q0);
  ok(st()[code]?.id === fahd.id && st()[code].n === 0, "وينتسجّل عند الحارس", st());
  ok((await GD.removeDaily(true)).length === 0, "سؤال توّه انسأل → ما فيه تذكير نفس الساعة");
  st()[code].at -= 30 * 3600e3;                                                  // مرّ عليه يوم وزيادة بدون رد
  await db.doc("bot/pending_clarify").set({ items: [] });                        // والسؤال انتهى من قائمة الانتظار (مثل ما كان يصير)
  const at1 = sock.sent.length, sent = await GD.removeDaily(true); await tick(60);
  const rem = toAdmin(at1).join("\n");
  ok(sent.join() === code && new RegExp("تذكير: د\\. فهد البقمي[\\s\\S]*#" + code).test(rem) && /أشيله من الجدول\؟/.test(rem), "بالليل: السؤال ينرسل من جديد بنفس الرمز", rem);
  ok(st()[code].n === 1 && (db.peek("bot/pending_clarify").items || []).some(i => i.code === code && i.remove?.id === fahd.id), "ويرجع لقائمة الانتظار عشان الرد عليه يشتغل");
  ok((await GD.removeDaily(true)).length === 0, "نفس الليلة مرة وحدة بس");
  const ans = await dm("نعم", rem);
  ok(!D("فهد البقمي") && /شلت د\. فهد البقمي/.test(ans), "الرد «نعم» على التذكير يشيل الطبيب", ans);
  ok(!st()[code], "والسؤال ينقفل");
  // «لا» يقفل السؤال والطبيب يبقى
  const talal = D("طلال العنزي"), at2 = sock.sent.length;
  await G._g.askRemove(talal, { start_date: "" }, { by: "ماجد", text: "د. طلال آخر يوم له الخميس" }); await tick(60);
  const c2 = (/#(D[A-Z0-9]{2})/.exec(toAdmin(at2).join("\n")) || [])[1];
  st()[c2].at -= 30 * 3600e3; const at3 = sock.sent.length; await GD.removeDaily(true); await tick(60);
  const ans2 = await dm("لا", toAdmin(at3).join("\n"));
  ok(!!D("طلال العنزي") && /باقي في الجدول/.test(ans2) && !st()[c2], "الرد «لا» يقفل السؤال والطبيب باقي", ans2);
  // الطبيب انشال بطريقة ثانية → السؤال ينتهي بدون تذكير
  const yaser = D("ياسر الرشيدي"), at4 = sock.sent.length;
  await G._g.askRemove(yaser, { start_date: "" }, { by: "ماجد", text: "د. ياسر نقل" }); await tick(60);
  const c3 = (/#(D[A-Z0-9]{2})/.exec(toAdmin(at4).join("\n")) || [])[1]; st()[c3].at -= 30 * 3600e3;
  const b = db.peek("board/bawadi"); await db.doc("board/bawadi").set({ ...b, departments: b.departments.map(p => ({ ...p, doctors: p.doctors.filter(x => x.id !== yaser.id) })) }); await tick(80);
  const at5 = sock.sent.length, s3 = await GD.removeDaily(true);
  ok(s3.length === 0 && !st()[c3] && toAdmin(at5).length === 0, "الطبيب انشال من الصفحة → ما فيه تذكير والسؤال ينحذف");
  // سؤال ثاني لنفس الطبيب يبدّل الأول، والحد 7 تذكيرات
  const reem = D("ريم الشمري");
  await G._g.askRemove(reem, { start_date: "" }, { by: "ماجد", text: "ريم بتروح" }); await tick(40);
  await G._g.askRemove(reem, { start_date: "" }, { by: "ماجد", text: "ريم بتروح نهاية الشهر" }); await tick(40);
  const mine = Object.values(st()).filter(x => x.id === reem.id);
  ok(mine.length === 1 && /نهاية الشهر/.test(mine[0].text), "سؤالين لنفس الطبيب → يبقى الأخير بس", mine);
  mine[0].at -= 30 * 3600e3; mine[0].n = 6; const at6 = sock.sent.length; await GD.removeDaily(true); await tick(60);
  ok(/آخر تذكير/.test(toAdmin(at6).join("\n")) && st()[mine[0].code]?.n === 7, "التذكير السابع مكتوب عليه «آخر تذكير»", toAdmin(at6).join("\n"));
  mine[0].last = ""; const at7 = sock.sent.length; await GD.removeDaily(true);
  ok(toAdmin(at7).length === 0 && !st()[mine[0].code], "وبعده ما ينسأل");
}

/* ---------- ٤) «المحفوظ الآن» بعد حذف طبيب ---------- */
{
  const f2 = D("فهد السلمي");
  GD.snapshot([f2.id]);                                                          // نسخة التراجع تنأخذ قبل أي تغيير
  const b = db.peek("board/bawadi"); await db.doc("board/bawadi").set({ ...b, departments: b.departments.map(p => ({ ...p, doctors: p.doctors.filter(x => x.id !== f2.id) })) }); await tick(80);
  const L = GD.savedLines([f2.id], { b: db.peek("board/bawadi") });
  ok(L.length === 1 && /د\. فهد السلمي — انشال من الجدول/.test(L[0]) && !L[0].includes(f2.id), "بعد الحذف: الاسم، مو الرقم الخام", L);
  const L2 = GD.savedLines(["zz9"], { b: db.peek("board/bawadi") }, [{ doctor_id: "zz9", name: "د. فلان الفلاني", kind: "schedule_change" }]);
  ok(/د\. فلان الفلاني — انشال من الجدول/.test(L2[0]) && !L2[0].includes("zz9"), "اسم من الحدث لو ما نعرفه", L2);
  const L3 = GD.savedLines(["qq7"], { b: db.peek("board/bawadi") });
  ok(/طبيب انشال من الجدول/.test(L3[0]) && !L3[0].includes("qq7"), "وما نعرف اسمه أبداً → بدون رقم خام برضه", L3);
  const L4 = GD.savedLines([D("سارة الحازمي").id], { b: db.peek("board/bawadi") });
  ok(/^• د\. سارة الحازمي — /.test(L4[0]) && !/انشال/.test(L4[0]), "طبيب موجود: السطر مثل ما هو", L4);
}

console.log(`\n${n - fails}/${n} ${fails ? "❌" : "نجح ✅"}`);
process.exit(fails ? 1 : 0);
