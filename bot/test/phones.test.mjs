// (3.9.4) تلفون العيادة ثابت مع رقم العيادة، مو مع الطبيب. كل شي وهمي والأسماء خيالية.
//   ١) الربط نفسه (phones.js): أول مرة، نقل، طبيب جديد، تغيير الرقم، تراجع، عيادة بدون رقم  ٢) فهم كلام أنس عن التلفونات (وأخطاء الكتابة)
//   ٣) البوت كامل: الخاص، القروب، الطبيب الجديد، التراجع  ٤) الموقع والبوت نفس الملف بالحرف
// التشغيل: cd bot && node test/phones.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-394-"));
process.env.UNDERSTAND = "old"; process.env.GUARD_ASK_WAIT_MIN = "0"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock("2026-12-30T12:00:00+03:00");
{ const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, ms >= 500 && ms < 3000 ? ms / 25 : ms, ...a); }
const { board } = await import("../ucases.js");
const { linkPhones, normRoom, telOf, setTel, noTel } = await import("../phones.js");
const { parseTel, seedTels } = await import("../clinictel.js");
const { missing, extrasIn } = await import("../newdoc.js");
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls } = await import("../polls.js");
const G = await import("../group.js");
let n = 0, fails = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { fails++; console.log("❌", name, typeof extra === "string" ? extra : JSON.stringify(extra)); } else if (process.env.V) console.log("✅", name); };
const eq = (a, b, name, extra = "") => ok(JSON.stringify(a) === JSON.stringify(b), name, `\n   طلع: ${JSON.stringify(a)}\n   المفروض: ${JSON.stringify(b)}${extra ? "\n   " + String(extra).slice(0, 900) : ""}`);

/* ---------- ٤) نفس الملف في المكانين ---------- */
eq(fs.readFileSync(new URL("../phones.js", import.meta.url), "utf8") === fs.readFileSync(new URL("../../phones.js", import.meta.url), "utf8"), true, "phones.js حق الموقع = حق البوت بالحرف");

/* ---------- ١) الربط ---------- */
const SET = { h1: ["5", "1025"], r1: ["5", "1025"], l1: ["9", "1036"], l2: ["17", ""], t1: ["17", "1024"], y1: ["26", ""], a1: ["28", "1058"], a2: ["28", ""], f2: ["", "1032"], s1: ["", "1032"], k1: ["٣", "١٠٣٣"] };
const mk = () => { const b = board(); for (const p of b.departments) for (const d of p.doctors) { const x = SET[d.id]; if (x) { if (x[0]) d.room = x[0]; if (x[1]) d.ext = x[1]; } } return b; };
const all = b => b.departments.flatMap(p => p.doctors), D = (b, id) => all(b).find(d => d.id === id), RE = (b, id) => [D(b, id).room || "", D(b, id).ext || ""];
const seeded = () => { const b = mk(); return linkPhones(structuredClone(b), b); };
const step = (cur, fn) => { const nx = structuredClone(cur); fn(nx); return linkPhones(nx, cur); };
for (const [a, w] of [["5", "5"], ["05", "5"], ["٥", "5"], [5, "5"], ["عيادة 5", "5"], ["غرفة رقم 12", "12"], ["", ""], [null, ""], ["بيوتي", ""], ["5-6", ""]]) eq(normRoom(a), w, `رقم العيادة «${a}»`);
{ const b = seeded();
  eq(b.phones, { 3: "1033", 5: "1025", 9: "1036", 17: "1024", 28: "1058" }, "أول ربط: الخريطة من الأطباء الموجودين");
  eq([RE(b, "l2"), RE(b, "a2"), RE(b, "y1"), RE(b, "f2"), RE(b, "k1")], [["17", "1024"], ["28", "1058"], ["26", ""], ["", "1032"], ["٣", "1033"]], "اللي ناقص رقمه ياخذ رقم عيادته، والعام يبقى على رقمه");
  eq(noTel(b).map(x => x.room), ["26"], "العيادات بدون تلفون");
  eq(linkPhones(structuredClone(b), b), b, "مرة ثانية بدون تغيير = نفس الشي");
  let c = step(b, x => { D(x, "h1").room = "9"; }); eq([RE(c, "h1"), RE(c, "r1"), RE(c, "l1"), c.phones[5]], [["9", "1036"], ["5", "1025"], ["9", "1036"], "1025"], "انتقلت لعيادة 9 → 1036، وعيادة 5 باقية 1025");
  c = step(c, x => { D(x, "h1").room = "5"; }); eq(RE(c, "h1"), ["5", "1025"], "رجعت لعيادة 5 → 1025");
  c = step(b, x => { D(x, "h1").room = "26"; }); eq([RE(c, "h1"), c.phones[26]], [["26", ""], undefined], "انتقلت لعيادة ما نعرف رقمها → ما تاخذ رقمها القديم معها");
  c = step(b, x => { D(x, "h1").ext = "1099"; }); eq([RE(c, "h1"), RE(c, "r1"), c.phones[5]], [["5", "1099"], ["5", "1099"], "1099"], "تغيّر رقم طبيب في نفس عيادته → رقم العيادة وزميله");
  c = step(b, x => { D(x, "h1").ext = ""; }); eq(RE(c, "h1"), ["5", "1025"], "خانة الرقم انمسحت بالغلط → يرجع رقم العيادة");
  c = step(b, x => x.departments[0].doctors.push({ id: "n1", name: "ليلى الفهد", room: "9" })); eq(RE(c, "n1"), ["9", "1036"], "طبيب جديد في عيادة معروفة → رقمها لحاله");
  c = step(b, x => x.departments[0].doctors.push({ id: "n1", name: "ليلى الفهد", room: "9", ext: "1077" })); eq([RE(c, "n1"), c.phones[9]], [["9", "1036"], "1036"], "طبيب جديد ومكتوب له رقم ثاني → رقم العيادة ما يتغيّر");
  c = step(b, x => x.departments[0].doctors.push({ id: "n1", name: "ليلى الفهد", room: "40", ext: "1077" })); eq([RE(c, "n1"), c.phones[40]], [["40", "1077"], "1077"], "طبيب جديد في عيادة جديدة ومعه رقم → العيادة تتعلّمه");
  c = step(b, x => { D(x, "y1").ext = "1061"; }); eq([RE(c, "y1"), c.phones[26]], [["26", "1061"], "1061"], "عيادة بدون رقم وانكتب لطبيبها → صار رقمها");
  const e = step(c, x => { D(x, "y1").room = "9"; }); eq([RE(e, "y1"), e.phones[26]], [["9", "1036"], "1061"], "طلع منها → رقمها باقي لها");
  c = step(b, x => setTel(x, "26", "1061")); eq([RE(c, "y1"), c.phones[26]], [["26", "1061"], "1061"], "تلفون عيادة صريح → على طبيبها");
  c = step(b, x => setTel(x, 5, "1099")); eq([RE(c, "h1"), RE(c, "r1")], [["5", "1099"], ["5", "1099"]], "تلفون عيادة صريح → على كل أطبائها");
  c = step(b, x => setTel(x, 5, "")); eq([RE(c, "h1"), c.phones[5]], [["5", ""], undefined], "شيل تلفون عيادة"); eq(RE(step(c, x => { D(x, "h1").fee = "100"; }), "h1"), ["5", ""], "وبعدها أي تعديل ثاني ما يرجّعه");
  c = step(b, x => { D(x, "f2").room = "26"; }); eq([RE(c, "f2"), c.phones[26]], [["26", "1032"], undefined], "طبيب عام برقم مشترك انحط في عيادة → العيادة ما تتعلّم الرقم المشترك");
  c = step(b, x => { D(x, "f2").room = "9"; }); eq(RE(c, "f2"), ["9", "1036"], "طبيب عام انحط في عيادة معروفة → رقمها");
  c = step(b, x => { x.departments.forEach(p => { p.doctors = p.doctors.filter(d => d.id !== "l1"); }); }); eq(c.phones[9], "1036", "انشال الطبيب → رقم العيادة باقي"); c = step(c, x => x.departments[0].doctors.push({ id: "z", name: "بديل", room: "9" })); eq(RE(c, "z"), ["9", "1036"], "وجا بداله واحد → نفس الرقم");
  // نسخة سابقة (تراجع كامل)
  const s1 = step(b, x => setTel(x, 5, "1099")), back = linkPhones(structuredClone(b), s1); eq([back.phones[5], RE(back, "h1")], ["1025", ["5", "1025"]], "رجوع للنسخة السابقة → رقم العيادة يرجع معها");
  const old0 = mk(), back0 = linkPhones(structuredClone(old0), b); eq([back0.phones, RE(back0, "l2")], [b.phones, ["17", "1024"]], "نسخة سابقة من قبل الربط → الخريطة ما تضيع");
  const s2 = step(b, x => setTel(x, 26, "1061")), b2 = linkPhones(structuredClone(b), s2); eq([b2.phones[26], RE(b2, "y1")], [undefined, ["26", ""]], "تراجع عن أول رقم لعيادة → ينشال");
  const two = mk(); D(two, "r1").ext = "1099"; D(two, "f1").room = "5"; D(two, "f1").ext = "1025"; eq(linkPhones(structuredClone(two), two).phones[5], "1025", "رقمين مختلفين لنفس العيادة أول مرة → الأكثر");
}

/* ---------- ٢) الفهم ---------- */
const P = (t, o) => { const r = parseTel(t, o); return r && (r.set ? r.set.map(x => `${x.room}=${x.tel}`).join(" ") : r.del ? "شيل " + r.del : r.ask ? "سؤال " + r.ask : "?"); };
for (const [t, w] of [
  ["تلفون عيادة 26 1061", "26=1061"], ["تليفون عياده ٢٦ ١٠٦١", "26=1061"], ["عيادة 26 تلفونها 1061", "26=1061"], ["التلفيون حق عيادة 26 هو 1061", "26=1061"], ["عيادة 26: 1061", "26=1061"], ["عيادة26 1061", "26=1061"], ["1061 تلفون عيادة 26", "26=1061"],
  ["تحويلة عيادة 5 صارت 1030", "5=1030"], ["رقم عيادة 5 صار 1030", "5=1030"], ["رقم تلفون عيادة 5 تغير الى 1030", "5=1030"], ["غير تلفون عيادة 5 من 1025 الى 1030", "5=1030"], ["تلفون عيادة 5 1030 مو 1025", "5=1030"], ["تلفون عيادة 5 كان 1025 وصار 1030", "5=1030"], ["عدل تلفون العياده 5 خليه 1030", "5=1030"],
  ["تلفونات العيادات:\n1: 1061\n20: 1062\n21: 1063", "1=1061 20=1062 21=1063"], ["عيادة 1 1061 وعيادة 20 1062 وعيادة 21 1063", "1=1061 20=1062 21=1063"], ["عياده ١ = ١٠٦١\nعياده ٢٠ = ١٠٦٢", "1=1061 20=1062"], ["تلفون عيادة 20 و 21 1062", "20=1062 21=1062"], ["1061 عيادة 1\n1062 عيادة 20", "1=1061 20=1062"],
  ["تلفوون عيادة 26 1061", "26=1061"], ["تلفن عيادة 26 1061", "26=1061"], ["تيلفون العيادة 26 1061", "26=1061"], ["تحويله العياده رقم 26 1061", "26=1061"], ["غرفة 26 تلفونها 1061", "26=1061"], ["عياده ٢٦ رقم التلفون ١٠٦١", "26=1061"], ["رقم التليفون لعيادة 26 هو ١٠٦١", "26=1061"], ["التليفون الثابت للعياده 26 رقم 1061", "26=1061"], ["العياده ١ التلفون ١٠٦١", "1=1061"], ["عيادة 1 = 1061، عيادة 20 = 1062، 21 = 1063", "1=1061 20=1062 21=1063"], ["تلفون عياده ١ هو 1061 و عياده ٢٠ 1062 و ٢١ 1063", "1=1061 20=1062 21=1063"], ["عيادة 5 كان تلفونها 1025 والحين 1030", "5=1030"], ["غيرت تلفون عيادة 5 الى 1030", "5=1030"], ["رقم عيادة 26 الجديد 1061", "26=1061"], ["عيادة 27 1062 تلفونها", "27=1062"], ["تلفون عيادة 27 1000", "27=1000"], ["تلفون عيادة 27 1111", "27=1111"], ["لا تلفون عيادة 5 1030", "5=1030"], ["تلفون عيادة 5 مو 1025 صار 1030", "5=1030"], ["بدل 1025 حط 1030 لعيادة 5", "5=1030"], ["سجل عندك تلفون عيادة 26 رقمه 1061 الله يعطيك العافية", "26=1061"], ["عيادة 05 تلفونها 1030", "5=1030"],
  ["كم تلفون عيادة 5؟", "سؤال 5"], ["وش رقم عيادة 5", "سؤال 5"], ["تلفون عيادة 5", "سؤال 5"], ["كم رقم التلفيون الثابت حق عيادة ٥", "سؤال 5"], ["تلفون عيادة 5 هو 1025؟", "سؤال 5"], ["تلفونات العيادات", "سؤال all"], ["عطني ارقام العيادات", "سؤال all"], ["ارسل لي قائمة تلفونات العيادات كلها", "سؤال all"], ["العيادات اللي بدون تلفون", "سؤال lack"], ["وش العيادات اللي ناقص تلفونها؟", "سؤال lack"],
  ["شيل تلفون عيادة 26", "شيل 26"], ["احذف رقم تلفون عيادة 26", "شيل 26"],
  ["تلفون عيادة 1 1061 1062", "?"], ["تلفون عيادة 20 21 1061 1062", "?"], ["تلفون العيادة 1061", "?"],
]) eq(P(t), w, `فهم «${t.replace(/\n/g, " ⏎ ")}»`);
for (const t of ["د نشوى عيادة 5 تحويلة 1030", "تلفون د هند 1030", "كم تلفون الدكتورة هند", "د هند انتقلت لعيادة 9", "مين في عيادة 5", "عيادة 5", "عيادة 5 مقفلة", "تلفون المريض 0551234567", "عيادة 9 من 10 الى 6", "هند وقف", "نعم غرفة 12 تحويلة 1040 كشفية 100", "تراجع", "ابدا", "1061", "دوام عيادة 5 من 1 الى 9", "كشفية عيادة 5 150", "عيادة الاسنان تلفونها 1061", "تلفون عيادة 5 خربان", "اجتماع الساعة 1030", "عيادة 5 د هند", "عيادة 5 فاضية مافيها احد", "عيادة 9 من 1000 الى 1800", "عيادة 9 من 10:00 الى 18:00", "عيادة 12 نقلوها الدور الثاني"]) eq(P(t), null, `مو لنا «${t}» → للذكاء`);
const Q1 = "☎️ عيادة 26: تلفونها مو مسجّل عندي — د. ياسر.\nاكتب لي الرقم وأحفظه.", Q2 = "🆕 طبيب مو موجود في الجدول  #ABC\nناقص: الغرفة، الكشفية\nأضيفه للجدول؟ رد «نعم» أو «لا»";
eq(P("1061", { lastBot: Q1 }), "26=1061", "رد قصير على «عيادة 26 مو مسجّل»"); eq(P("لا 1062", { lastBot: "☎️ انحفظ وتأكدت منه:\n• عيادة 26: 1061 — د. ياسر" }), "26=1062", "«لا 1062» بعد الحفظ"); eq(P("1061", { lastBot: "☎️ العيادات اللي ما عندي تلفونها:\n• عيادة 26\n• عيادة 27" }), "?", "رقم لحاله والعيادات كثير → يسأل أي عيادة");
eq(P("26 1061\n27 1062", { lastBot: "☎️ العيادات اللي ما عندي تلفونها:\n• عيادة 26\n• عيادة 27" }), "26=1061 27=1062", "قائمة بدون كلمة عيادة بعد سؤالنا");
eq(P("غرفة 12 تحويلة 1040", { lastBot: Q2 }), null, "«غرفة 12 تحويلة 1040» بعد سؤال طبيب جديد = بيانات الطبيب"); eq(P("غرفة 12 تحويلة 1040", { quoted: Q2 }), null, "ونفسها بالسحب"); eq(P("تلفون عيادة 12 1040", { lastBot: Q2 }), "12=1040", "بس «تلفون عيادة 12 1040» واضحة دايم");
eq(extrasIn("نعم غرفة 12 تلفون 1040"), { room: "12", ext: "1040", fee: "" }, "«تلفون» = «تحويلة»");
{ const b = seeded(); eq([missing({ room: "9" }, b), missing({ room: "26" }, b), missing({}, b), missing({ room: "26", ext: "1", fee: "1" }, b)], ["الكشفية", "تلفون عيادة 26، الكشفية", "الغرفة، الكشفية", ""], "الناقص: ما يسأل عن التلفون لو العيادة معروفة"); }

/* ---------- ٣) البوت كامل ---------- */
const ADMIN = "500000001", GROUP = "120363000000000001@g.us", adminJid = "966" + ADMIN + "@s.whatsapp.net";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
await db.doc("board/bawadi_plan").set({ items: [] }); db._data.set("board/bawadi", mk());
{ const w0 = db.stats.writes, k = await seedTels(db, quietLog), b = db.peek("board/bawadi"); eq([k, db.stats.writes - w0, b.phones[17], RE(b, "l2"), !!db.peek("board/bawadi_prev")], [5, 1, "1024", ["17", "1024"], false], "أول تشغيل: كتابة وحدة، والناقصين انعبّوا، و«النسخة السابقة» ما انلمست"); eq([await seedTels(db, quietLog), db.stats.writes - w0], [0, 1], "التشغيل اللي بعده ما يكتب شي"); }
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);
let grp = [], act = null, dmCalls = 0;
_setAiMock(async ({ label }) => { if (label === "الخاص") { dmCalls++; return act || { understood: "", reply: "تمام.", actions: [] }; } if (label === "القروب" || /فهم القروب/.test(label)) return { events: grp, unclear: false }; return null; });
_setStrongMock(async q => /فهم القروب/.test(q.label) ? { events: grp } : { verdict: "ok" });
const txt = x => x.content?.text || (x.content?.poll ? "[تصويت] " + x.content.poll.name : ""); let seq = 0;
const send = async (text, evs = []) => { grp = evs; const at = sock.sent.length; await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "G" + ++seq, participant: "966511111111@s.whatsapp.net" }, pushName: "Reem", messageTimestamp: Math.floor(Date.now() / 1000), message: { conversation: text } }); await tick(150); return sock.sent.slice(at).filter(x => x.jid === adminJid).map(txt).join("\n---\n"); };
const dm = async (text, { quoted = "", actions = null } = {}) => { act = actions ? { understood: "", reply: "تمام.", actions } : null; const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + ++seq }, message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } }, "0" + ADMIN, text); await tick(120); return sock.sent.slice(at).filter(x => x.jid === adminJid).map(txt).join("\n---\n"); };
const B = () => db.peek("board/bawadi"), reset = async () => { const b = seeded(); await db.doc("board/bawadi").set({ ...b, updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: [] }); await db.doc("bot/pending_doctors").set({ items: [] }); await tick(60); };
await reset();
{ let c0 = dmCalls, s = await dm("تلفون عيادة 26 1061"); eq([B().phones[26], RE(B(), "y1"), dmCalls - c0], ["1061", ["26", "1061"], 0], "الخاص: «تلفون عيادة 26 1061» → انحفظ على العيادة وطبيبها بدون ذكاء", s); ok(/^☎️ انحفظ وتأكدت منه/.test(s) && /عيادة 26: 1061 — د\. ياسر الرشيدي/.test(s), "الرد يقول العيادة والرقم والطبيب", s);
  s = await dm("كم تلفون عيادة ٢٦"); ok(/عيادة 26: 1061/.test(s), "سؤال عن رقمها", s); s = await dm("تراجع"); eq([B().phones[26], RE(B(), "y1")], [undefined, ["26", ""]], "«تراجع» → رجعت بدون رقم", s);
  s = await dm("العيادات اللي بدون تلفون"); ok(/عيادة 26/.test(s) && !/عيادة 5/.test(s), "الناقصة بس", s); s = await dm("1061"); eq(B().phones[26], "1061", "«1061» لحالها بعد سؤال عن عيادة وحدة", s); s = await dm("لا 1062"); eq(B().phones[26], "1062", "«لا 1062» تصحيح", s);
  s = await dm("تلفون عيادة 5 1030"); eq([RE(B(), "h1"), RE(B(), "r1")], [["5", "1030"], ["5", "1030"]], "تغيير رقم عيادة فيها اثنين", s); ok(/كان 1025/.test(s), "يقول كان كم", s); s = await dm("تلفون عيادة 5 1030"); ok(/ما تغيّر شي/.test(s), "نفس الرقم مرة ثانية", s);
  s = await dm("تلفونات العيادات"); ok(/عيادة 5: 1030/.test(s) && /عيادة 9: 1036/.test(s), "القائمة كاملة", s); }
await reset();
{ let s = await dm("د هند انتقلت لعيادة 9", { actions: [{ type: "info", doctor_id: "h1", doctor_name: "هند", room: "9" }] }); eq([RE(B(), "h1"), RE(B(), "r1")], [["9", "1036"], ["5", "1025"]], "الخاص: نقل لعيادة 9 → 1036 لحاله", s); ok(/تلفون عيادة 9: 1036/.test(s) && /✅/.test(s), "والرد يقول رقمها", s);
  s = await dm("تراجع"); eq([RE(B(), "h1"), B().phones[9], B().phones[5]], [["5", "1025"], "1036", "1025"], "«تراجع» عن النقل → عيادة 5 ورقمها، وأرقام العيادات ما تغيّرت", s);
  s = await dm("د هند صارت في عيادة 26", { actions: [{ type: "info", doctor_id: "h1", doctor_name: "هند", room: "26" }] }); eq(RE(B(), "h1"), ["26", ""], "نقل لعيادة بدون رقم", s); ok(/تلفون عيادة 26 مو مسجّل عندي/.test(s), "يقول إن رقمها ناقص", s);
  s = await dm("1061"); eq(B().phones[26] || "", "", "رقم لحاله ورسالة البوت مو رسالة تلفونات → ما ينحط بالتخمين", s); await reset();
  s = await dm("تحويلة د هند 1099", { actions: [{ type: "info", doctor_id: "h1", doctor_name: "هند", ext: "1099" }] }); eq([RE(B(), "h1"), RE(B(), "r1"), B().phones[5]], [["5", "1099"], ["5", "1099"], "1099"], "الخاص: تحويلة طبيب = رقم عيادته", s); ok(/صار تلفون عيادة 5: 1099 \(كان 1025\)/.test(s) && /ريم/.test(s), "ويوضّح إنه للعيادة ومين معه", s);
  s = await dm("تراجع"); eq([RE(B(), "h1"), RE(B(), "r1"), B().phones[5]], [["5", "1025"], ["5", "1025"], "1025"], "«تراجع» عن الرقم → يرجع للعيادة وزميلتها", s);
  s = await dm("كشفية د هند 200", { actions: [{ type: "info", doctor_id: "h1", doctor_name: "هند", fee: "200" }] }); await dm("تلفون عيادة 5 1030"); s = await dm("تراجع"); eq([B().phones[5], D(B(), "h1").fee], ["1025", "200"], "كشفية ثم تلفون ثم «تراجع» → التلفون بس", s); await dm("تلفون عيادة 5 1030"); await reset();
  await dm("كشفية د هند 200", { actions: [{ type: "info", doctor_id: "h1", doctor_name: "هند", fee: "200" }] }); const U = B(); setTel(U, 5, "1030"); await db.doc("board/bawadi").set({ ...U, updatedAt: Date.now() }); await tick(60); eq(RE(B(), "h1"), ["5", "1030"], "(تلفون تغيّر من الموقع)"); s = await dm("تراجع"); eq([D(B(), "h1").fee || "", RE(B(), "h1"), B().phones[5]], ["", ["5", "1030"], "1030"], "تراجع عن الكشفية ما يرجّع التلفون القديم", s); }
await reset();
{ let s = await dm("عيادة خمسة تلفونها صار 1030", { actions: [{ type: "clinic_tel", room: "5", ext: "1030" }] }); eq([B().phones[5], RE(B(), "r1")], ["1030", ["5", "1030"]], "رقم العيادة بالكلام → الذكاء (clinic_tel)", s); s = await dm("تراجع"); eq(B().phones[5], "1025", "ويتراجع عنه", s); }
await reset();
{ let s = await send("د هند صارت عيادة 9", [{ kind: "info_change", doctor_id: "h1", name: "هند", room: "9" }]); eq(RE(B(), "h1"), ["9", "1036"], "القروب: نقل عيادة → رقمها لحاله", s); await reset();
  s = await send("د هند عيادة 5 تحويلة 1099", [{ kind: "info_change", doctor_id: "h1", name: "هند", room: "5", ext: "1099" }]); eq([RE(B(), "h1"), B().phones[5]], [["5", "1025"], "1025"], "القروب كاتب رقم غير المسجّل → رقم العيادة ثابت", s); ok(/مكتوب تحويلة 1099، وتلفون عيادة 5 المسجّل 1025/.test(s) && /«تلفون عيادة 5 1099»/.test(s), "وأنس يوصله خبر وكيف يغيّره", s);
  s = await send("د هند تحويلة 1025", [{ kind: "info_change", doctor_id: "h1", name: "هند", ext: "1025" }]); ok(!/مكتوب تحويلة/.test(s), "نفس الرقم → ما فيه إزعاج", s);
  s = await send("د ياسر الرشيدي تحويلة 1061", [{ kind: "info_change", doctor_id: "y1", name: "ياسر الرشيدي", ext: "1061" }]); eq(B().phones[26], "1061", "القروب كتب رقم لعيادة ما لها رقم → انحفظ لها", s);
  s = await send("د سارة الحازمي تحويلة 1047", [{ kind: "info_change", doctor_id: "s1", name: "سارة الحازمي", ext: "1047" }]); eq([RE(B(), "s1"), RE(B(), "f2")], [["", "1047"], ["", "1032"]], "طبيب بدون عيادة → رقمه هو بس", s); }
await reset();
{ const T = "ابتداء من يوم الخميس سوف يباشر الدكتور ياسر الحمدان اخصائي طب اسنان الاسرة عيادة 9\nدوام الطبيب من الساعة 1 مساءً الى الساعه ٩ مساءً", NEW = { doctor_id: "", name: "ياسر الحمدان", dept: "الأسنان", kind: "new_doctor", from_time: "13:00", to_time: "21:00", room: "9" };
  let s = await send(T, [NEW]); ok(/التلفون: 1036/.test(s) && /ناقص: الكشفية/.test(s) && !/التحويلة/.test(s), "طبيب جديد في عيادة 9: التلفون جاهز وما يسأل عنه", s);
  s = await dm("نعم", { quoted: s.split("\n---\n").find(x => /أضيفه للجدول؟/.test(x)) }); const pl = B() && db.peek("board/bawadi_plan").items.find(i => i.kind === "add_doctor"); eq([pl?.doc.room, pl?.doc.ext], ["9", "1036"], "«نعم» → انحفظ برقم العيادة", s); ok(/ناقص: الكشفية/.test(s) && !/تلفون عيادة/.test(s), "والرد ما يطلب التلفون", s);
  await reset(); s = await send(T.replace("عيادة 9", "عيادة 9 تحويلة 1077"), [{ ...NEW, ext: "1077" }]); ok(/التلفون: 1036/.test(s) && /مكتوب تحويلة 1077/.test(s), "الإعلان كاتب رقم غلط → المسجّل، مع تنبيه", s);
  await reset(); s = await send(T.replace("عيادة 9", ""), [{ ...NEW, room: "" }]); ok(/ناقص: الغرفة، الكشفية/.test(s) && /التلفون يجي لحاله/.test(s), "بدون عيادة: يطلب الغرفة بس", s); const q = s.split("\n---\n").find(x => /أضيفه للجدول؟/.test(x));
  s = await dm("نعم غرفة 17", { quoted: q }); eq(db.peek("board/bawadi_plan").items.find(i => i.kind === "add_doctor")?.doc.ext, "1024", "«نعم غرفة 17» → 1024 لحاله", s);
  await reset(); await send(T.replace("عيادة 9", ""), [{ ...NEW, room: "" }]); const q2 = sock.sent.map(txt).filter(x => /أضيفه للجدول؟/.test(x)).pop(); s = await dm("نعم غرفة 26", { quoted: q2 }); ok(/ناقص: تلفون عيادة 26/.test(s), "عيادة بدون رقم → يقول «تلفون عيادة 26» ناقص", s); }
{ // المعاملة تمر على الربط حتى لو الكاتب ما يعرف عنه (قائمة، موارد بشرية، بديل…)
  await reset(); await db.runTransaction(async tx => { const ref = db.doc("board/bawadi"), c = (await tx.get(ref)).data(); D(c, "h1").room = "17"; tx.set(ref, c); }); eq(RE(B(), "h1"), ["17", "1024"], "أي كتابة للجدول من أي مكان تنربط");
  await db.doc("board/bawadi").set({ x: 1 }, { merge: true }); eq(B().phones[17], "1024", "كتابة دمج ما تتأثر"); }
{ // كتابة من صفحة قديمة ما تعرف الربط (تكتب في القاعدة مباشرة) → البوت يصلّحها لحاله، مرة وحدة
  const raw = async fn => { const b = structuredClone(B()); fn(b); b.updatedAt = Date.now() + ++seq; const w = db.stats.writes; await db.doc("x/raw").set({}); db._data.set("board/bawadi", b); await db.doc("board/bawadi").set({ z: seq }, { merge: true }); await tick(150); return db.stats.writes - w - 3; };   // ناقص: x/raw + الكتابة نفسها + علامة boardAt المعتادة
  await reset(); let w = await raw(b => { D(b, "h1").room = "9"; }); eq([RE(B(), "h1"), w], [["9", "1036"], 2], "صفحة قديمة نقلت الطبيب بدون الرقم → انصلح مرة وحدة (الجدول + علامته)");
  w = await raw(b => { D(b, "r1").ext = "1088"; }); eq([RE(B(), "r1"), B().phones[5], w], [["5", "1088"], "1088", 2], "صفحة قديمة غيّرت رقم الطبيب → صار رقم العيادة");
  w = await raw(b => { D(b, "r1").fee = "50"; }); eq([D(B(), "r1").fee, w], ["50", 0], "تعديل ما يخص الأرقام → ولا كتابة زايدة");
  w = await raw(b => { delete b.phones; }); eq([B().phones[5], B().phones[9], w], ["1088", "1036", 2], "رجوع لنسخة من قبل الربط → الخريطة ترجع"); }
console.log(`التلفونات: ${n - fails}/${n} ${fails ? "❌" : "✅"}`); process.exit(fails ? 1 : 0);
