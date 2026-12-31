// (3.8.0) القارئ الجديد من رسالة القروب لين الجدول: Firestore وواتساب وذكاء وهميين، وجدول بأسماء خيالية.
// التشغيل: cd bot && node test/group.new.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-new-"));
process.env.UNDERSTAND = "new"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock(process.env.AT || "2026-12-28T18:00:00+03:00");
const { board } = await import("../ucases.js");
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls, firePoll } = await import("../polls.js");
const G = await import("../group.js"), GD = await import("../guard.js"), UM = await import("../umode.js"), SH = await import("../shifts.js");
const ADMIN = "500000001", GROUP = "120363000000000001@g.us", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
let ok = 0, bad = 0; const is = (c, n, x = "") => { if (c) { ok++; if (process.env.V) console.log("✅ " + n); } else { bad++; console.log("❌ " + n, typeof x === "string" ? x : JSON.stringify(x)); } };
const eq = (a, b, n) => is(JSON.stringify(a) === JSON.stringify(b), n, `\n   طلع: ${JSON.stringify(a)}\n   المفروض: ${JSON.stringify(b)}`);

// الساعة: اليوم الحقيقي بالرياض (الأحداث تنحسب منه)
const R = ms => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return { iso: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute }; };
const plus = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }, wd = iso => new Date(iso + "T12:00:00Z").getUTCDay(), dmy = iso => `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}`;
const T0 = R(Date.now()).iso, TM = plus(T0, 1), E3 = plus(T0, 3);
await db.doc("board/bawadi").set(board()); await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);

const weak = new Map(), strong = new Map(), isNew = q => /تقرأ رسايل قروب واتساب لموظفي استقبال/.test(q.system); let nWeak = 0, nStrong = 0, slow = 0;
const msgOf = q => /\nالرسالة: «([\s\S]*)»$/.exec(q.contents[0].parts.map(p => p.text || "").join(""))?.[1] || "";
_setAiMock(async q => { if (!isNew(q)) return { events: [] }; nWeak++; const t = msgOf(q); if (t.includes("بطيئة")) await tick(120); return weak.has(t) ? weak.get(t) : { events: [] }; });
_setStrongMock(async q => { if (!isNew(q)) return { verdict: "ok", issues: [], items: [] }; nStrong++; const t = msgOf(q); return strong.has(t) ? strong.get(t) : weak.get(t) || { events: [] }; });
const E = (who, kind, x = {}) => ({ who, kind, quote: "", ...x }), txt = x => x.content?.text || (x.content?.poll ? `[تصويت] ${x.content.poll.name} :: ${x.content.poll.values.join(" | ")}` : x.content?.react ? "[رد] " + x.content.react.text : "");
let nId = 0;
const mk = (t, o = {}) => ({ key: { remoteJid: GROUP, id: "g" + ++nId, participant: "966522222222@s.whatsapp.net" }, pushName: o.by || "أبو فيصل", ...(o.at ? { messageTimestamp: Math.floor(o.at / 1000) } : {}), message: o.quoted ? { extendedTextMessage: { text: t, contextInfo: { quotedMessage: { conversation: o.quoted } } } } : { conversation: t } });
const send = async (t, evs, o = {}) => { if (evs) weak.set(t, { events: evs }); if (o.strong) strong.set(t, { events: o.strong }); const at = sock.sent.length; await G.handleGroupMessage(mk(t, o)); await tick(40); return sock.sent.slice(at); };
const dm = async (t, quoted) => { const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "a" + ++nId }, message: quoted ? { extendedTextMessage: { text: t, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: t } }, "0" + ADMIN, t); await tick(40); return sock.sent.slice(at); };
const reset = async (o = {}) => { const b = board(); (o.vac || []).forEach(([id, s, e]) => b.vacations.push({ id: "v" + id + s, doctorId: id, name: id, start: s, end: e })); await db.doc("board/bawadi").set({ ...b, updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: o.plan || [] }); await db.doc("board/bawadi_today").set({ date: T0, st: {}, events: [], scheduled: [], extra: [] }); for (const p of Object.values(GD._guard.state.pend)) p.done = 1; await tick(40); };
const B = () => db.peek("board/bawadi"), D = id => B().departments.flatMap(p => p.doctors).find(d => d.id === id), P = () => db.peek("board/bawadi_plan").items, ST = id => db.peek("board/bawadi_today").st?.[id];
const ticked = s => s.some(x => x.jid === GROUP && x.content?.react?.text === "✅"), toOwner = s => s.filter(x => x.jid === adminJid).map(txt).join("\n"), polls = s => s.filter(x => x.content?.poll), others = s => s.filter(x => x.jid !== adminJid && x.jid !== GROUP);

/* ---------- البديل المؤقت كامل ---------- */
{ await reset(); const t = `د هند اجازه من اليوم لين ${dmy(E3)} وسيكون بديلها د ريم بنفس الشفت`;
  const s = await send(t, [E("هند", "vacation", { start: T0, end: E3 }), E("ريم", "cover", { for_who: "هند" })]);
  eq(B().vacations.map(v => [v.doctorId, v.start, v.end]), [["h1", T0, E3]], "البديل: إجازة الغايبة انحفظت");
  const r = D("r1"); eq([r.shifts, r.tmp?.back, r.tmp?.until, r.tmp?.base?.shifts], [[{ s: 780, e: 1260 }], "h1", "", [{ s: 570, e: 750 }, { s: 1080, e: 1380 }]], "البديل: أخذت دوام الغايبة، ودوامها الأصلي محفوظ");
  is(ticked(s) && !polls(s).length, "البديل: ✅ وبدون سؤال"); is(/بديل د\. هند/.test(toOwner(s)) && /المحفوظ الآن/.test(toOwner(s)), "البديل: التقرير يقول بديل مين", toOwner(s));
  // التراجع يرجّع الثنتين
  const code = /#(R[A-Z0-9]{2})/.exec(toOwner(s))[1]; await dm("تراجع", `✅ #${code}`); eq([B().vacations.length, D("r1").tmp ?? null, D("r1").shifts.length], [0, null, 2], "«تراجع» يرجّع الإجازة والبديلة");
  // مكررة
  await send(t); const n = db.stats.writes, s2 = await send(t); is(ticked(s2) && !toOwner(s2), "نفس الرسالة مرة ثانية → ✅ بدون تقرير ولا تكرار", toOwner(s2)); eq(B().vacations.length, 1, "الإجازة ما تكررت"); void n; }
{ await reset(); const s = await send("د هند اجازه من بكره وبديلها ريم " + dmy(E3), [E("هند", "vacation", { start: TM, end: E3 }), E("ريم", "cover", { for_who: "هند" })]);
  eq([D("r1").tmp ?? null, P().map(i => [i.doctorId, i.date, i.kind, i.sch.tmp.back])], [null, [["r1", TM, "set_schedule", "h1"]]], "البديل من بكرة → محفوظ في الخطة، واليوم على دوامها"); is(ticked(s), "وعليها ✅"); }
{ await reset(); await send("هند ما بتيجي اليوم وريم مكانها", [E("هند", "absent"), E("ريم", "cover", { for_who: "هند" })]);
  eq([ST("h1")?.kind, ST("r1")?.kind, ST("r1")?.from, ST("r1")?.until, D("r1").tmp ?? null], ["absent", "starts", 780, 1260, null], "بديلة اليوم بس → حالة اليوم، والجدول الثابت ما تغيّر"); }
/* ---------- البديل يرجع لدوامه مع رجوع الغايب (shifts.js) ---------- */
{ const base = { shifts: [{ s: 570, e: 750 }], workdays: [0, 1] };
  const due = async (vac, from) => { await reset({ vac }); const b = B(); const d = b.departments.flatMap(p => p.doctors).find(x => x.id === "r1"); d.tmp = { from, until: "", back: "h1", base }; await db.doc("board/bawadi").set(b); await tick(60); return SH._shifts.tmpDue(G.boardDocs().find(x => x.id === "r1"), T0); };
  eq([await due([["h1", plus(T0, -5), plus(T0, -1)]], plus(T0, -5)), await due([["h1", plus(T0, -5), T0]], plus(T0, -5)), await due([["h1", plus(T0, -5), plus(T0, -1)], ["h1", T0, E3]], plus(T0, -5)), await due([["h1", plus(T0, -5), plus(T0, -1)], ["h1", plus(T0, 40), plus(T0, 50)]], plus(T0, -5))], [true, false, false, true], "البديل يرجع أول ما يرجع الغايب: خلصت أمس/لسى/تمديد/إجازة ثانية بعد شهر"); }
/* ---------- الاسم ---------- */
{ await reset(); let s = await send("محمد جراحه وقف", [E("محمد", "stop", { spec: "جراحه", id: "b2" })]); eq([ST("b1")?.kind, ST("b2") ?? null], ["stop", null], "«محمد جراحه» = الجراحة حتى لو الذكاء عطى رمز غيره"); is(ticked(s), "✅");
  s = await send("د محمد وقف", [E("محمد", "stop")]); is(!others(s).length && !ticked(s) && polls(s).length === 1, "اسم يحتمل كذا طبيب → سؤال لأنس بس (لا الكاتب ولا القروب)", s.map(x => x.jid + txt(x)));
  const q = polls(s)[0]?.content.poll; is(q?.values.some(v => /الغامدي/.test(v)) && q.values.some(v => /الشهري/.test(v)), "الخيارات بأسماء الأطباء", q?.values);
  const s2 = await dm("الشهري"); is(ST("b2")?.kind === "stop" && s2.some(x => x.content?.react?.text === "✅"), "أنس كتب «الشهري» بدل الضغط → انحفظ على الشهري", toOwner(s2)); }
{ await reset(); const s = await send("احمد اسنان وقف، وهند فاضيه", [E("احمد", "stop", { spec: "اسنان" }), E("هند", "free")], { at: Date.now() }); is(ST("h1")?.kind === "free", "الواضح ينحفظ، والمشكوك فيه ينسأل عنه لحاله", toOwner(s)); }
/* ---------- الأوقات ---------- */
{ await reset(); await send("ساره موجوده لين 12 بالليل", [E("ساره", "present", { until: "00:00" })]); eq([ST("s1")?.until], [1440], "«لين 12 بالليل» = نص الليل مو الظهر");
  await reset(); await send("هند اليوم بس من 5 الى 7", [E("هند", "hours", { at: "17:00", until: "19:00" })]); eq([ST("h1")?.from, ST("h1")?.until, D("h1").tmp ?? null], [1020, 1140, null], "«بس من 5 الى 7» = اليوم بس، مو أسبوع");
  await reset(); await send(`بدر بكره من 10 ل 2`, [E("بدر", "hours", { at: "10:00", until: "14:00", day: TM })]); eq(P().map(i => [i.doctorId, i.date, i.at_min, i.until_min]), [["g1", TM, 600, 840]], "دوام بكرة بنفس الأوقات"); }
/* ---------- فرع ثاني · مو في إجازة · تمديد ---------- */
{ await reset(); const s = await send("بدر بكره في فرع الصفا", [E("بدر", "other_branch", { branch: "الصفا", day: TM })]); eq(B().awayDays.map(x => [x.doctorId, x.date, x.branch]), [["g1", TM, "الصفا"]], "يوم في فرع ثاني انحفظ فعلاً"); is(ticked(s) && /فرع الصفا/.test(toOwner(s)), "والتقرير يقوله", toOwner(s)); await dm("تراجع", `✅ #${/#(R[A-Z0-9]{2})/.exec(toOwner(s))[1]}`); eq(B().awayDays.length, 0, "«تراجع» يشيل يوم الفرع الثاني");
  await reset({ vac: [["h1", plus(T0, -2), E3], ["h1", plus(T0, 20), plus(T0, 25)]] }); await send("موجوده هند وماهي في اجازه", [E("هند", "not_on_vacation")]); eq(B().vacations.map(v => [v.start, v.end]), [[plus(T0, -2), plus(T0, -1)], [plus(T0, 20), plus(T0, 25)]], "«ماهي في إجازة» → الحالية تنقفل، والجاية ما تنلمس");
  await reset({ vac: [["h1", plus(T0, -2), TM]] }); await send(`مددوا اجازه هند لين ${dmy(E3)}`, [E("هند", "vacation", { end: E3 })]); eq(B().vacations.map(v => [v.start, v.end]), [[plus(T0, -2), E3]], "تمديد الإجازة ينحفظ على نفسها");
  await reset({ vac: [["h1", plus(T0, -2), E3]] }); const s3 = await send("هند اجازه لين بكره", [E("هند", "vacation", { end: TM })]); is(B().vacations[0].end === E3 && polls(s3).length === 1, "المسجّلة أطول → ما تتقصّر لحالها، سؤال", toOwner(s3));
  const pl = polls(s3)[0].content.poll; await firePoll("gq", pl.values[0], { id: /#(G\w{3})/.exec(pl.name)[1] }, { say: async () => {} }); await tick(40); eq(B().vacations[0].end, TM, "أنس وافق → تتقصّر"); }
/* ---------- قراءة ثانية ---------- */
{ await reset(); nStrong = 0; await send("هند وقف", [E("هند", "stop")]); eq(nStrong, 0, "رسالة واضحة: قراءة وحدة بس");
  const s = await send("محمد الجراح وقف الحين", [E("محمد الشهري", "stop", { id: "b2" })], { strong: [E("محمد", "stop", { spec: "الجراح" })] }); eq([nStrong, ST("b1")?.kind, ST("b2") ?? null, ticked(s)], [1, "stop", null, true], "الذكاء ألّف اسم → الأقوى يصححه بدون سؤال"); }
/* ---------- الترتيب والقديم ---------- */
{ await reset(); weak.set("هند وقف بطيئة", { events: [E("هند", "stop")] }); weak.set("هند فاضيه", { events: [E("هند", "free")] }); await Promise.all([G.handleGroupMessage(mk("هند وقف بطيئة")), G.handleGroupMessage(mk("هند فاضيه"))]); await tick(40); eq(ST("h1")?.kind, "free", "رسالتين ورا بعض: الأحدث هي اللي تبقى حتى لو الأولى أبطأ");
  await reset(); const s = await send("هند وقف امس", [E("هند", "stop")], { at: Date.now() - 26 * 3600e3 }); is(!ST("h1") && !ticked(s), "رسالة من أمس وصلت متأخرة → ما تنطبق على اليوم"); }
/* ---------- الذكاء ما رد → الطريقة القديمة تكمل ---------- */
{ await reset(); _setAiMock(async () => null); await send("د. هند الجهني غير متواجدة اليوم"); eq(ST("h1")?.kind, "absent", "الذكاء طافي → القديم يكمل"); _setAiMock(async q => { if (!isNew(q)) return { events: [{ doctor_id: "h1", name: "هند", kind: "stop" }] }; nWeak++; return weak.get(msgOf(q)) || { events: [] }; }); }
/* ---------- مراقب: يقرا ويسجّل وما يحفظ ---------- */
{ await reset(); await dm("الفهم الجديد مراقب"); eq(UM.uMode(), "shadow", "أمر «مراقب»"); weak.set("هند وقف وبدر فاضي", { events: [E("هند", "stop"), E("بدر", "free")] });
  const s = await send("هند وقف وبدر فاضي"); await tick(60); eq([ST("h1")?.kind, ST("g1") ?? null], ["stop", null], "مراقب: الحالي هو اللي يحفظ"); const d = UM._umode.state.diffs.at(-1); is(d && /بدر/.test(d.nw) && !/بدر/.test(d.old), "والفرق انسجّل", d); is(!/بدر/.test(toOwner(s).split("المحفوظ الآن")[1] || "") && !polls(s).length, "وما أزعج أنس", toOwner(s));
  weak.set("هند وقف", { events: [E("هند", "stop")] }); await send("هند وقف"); await tick(60); is(UM._umode.state.days[T0].same === 1, "نفس الفهم → «نفس الحالي»", UM._umode.state.days);
  _setStrongMock(async q => /أنت حكم/.test(q.system) ? { items: [{ n: 1, better: /أ: [^\n]*بدر/.test(q.contents[0].parts[0].text) ? "أ" : "ب", why: "ما نسى بدر" }] } : null); const j = await UM.judge(T0); is(/الجديد أصح 1/.test(j) && /قرا 2 رسالة/.test(j), "ملخص الصبح: مين الأصح", j);
  is(/مراقب/.test(toOwner(await dm("الفهم الجديد"))), "أمر الحالة"); await dm("شغل الفهم الجديد"); eq(UM.uMode(), "new", "أمر التشغيل"); await dm("وقف الفهم الجديد"); eq(UM.uMode(), "old", "أمر الإيقاف"); }
/* ---------- (3.9.5) جدول أسبوع: «ثابت ولا لتاريخ معين؟» حتى مع القارئ الجديد ---------- */
{ const rows = [E("هند", "schedule", { days: [6, 0], at: "16:00", until: "22:00" }), E("هند", "schedule", { days: [1, 2], at: "09:00", until: "17:00" })];
  await reset(); await dm("شغل الفهم الجديد"); eq(UM.uMode(), "new", "القارئ الجديد شغال");
  let s = await send("د هند الجهني دوامها السبت والاحد من 4 لين 10\nوالاثنين والثلاثاء من 9 لين 5", rows);
  is(polls(s).some(p => /هند الجهني — جدول الأسبوع ثابت ولا لتاريخ معين/.test(p.content.poll.name)), "جدول أسبوع وما انكتبت مدته → ينسأل أنس", toOwner(s));
  eq([(D("h1").alts || []).length, D("h1").shifts, P().length, ticked(s)], [0, [{ s: 780, e: 1260 }], 0, false], "وما ينحفظ شي ولا ✅ قبل الجواب");
  await reset(); s = await send("د هند الجهني دوامها الثابت السبت والاحد من 4 لين 10\nوالاثنين والثلاثاء من 9 لين 5", rows);
  is(!polls(s).length && (D("h1").alts || []).length === 1 && ticked(s), "«دوامها الثابت» مكتوبة → ينحفظ على طول مثل قبل", toOwner(s));
  await reset(); s = await send("هند كل خميس من 9 لين 5", [E("هند", "schedule", { days: [4], at: "09:00", until: "17:00" })]);
  is(!polls(s).some(p => /جدول الأسبوع/.test(p.content.poll.name)), "«كل خميس من 9 لين 5» مو جدول أسبوع → بدون السؤال الجديد", toOwner(s)); }

console.log(`\n${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
