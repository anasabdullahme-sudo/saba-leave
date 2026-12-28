// اختبار «الحارس» بدون أي اتصال حقيقي: Firestore وهمي + واتساب وهمي + ذكاء وهمي (نكتب له وش يرجّع).
// التشغيل:  cd bot && node test/guard.test.mjs
import fs from "fs";
import os from "os";
import path from "path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "saba-guard-"));
process.env.STORE_DIR = TMP; process.env.GUARD_ASK_WAIT_MIN = "0";
process.env.REVIEW = "on";                                                    // الأقسام ١–١٠: المراجع يوقف قبل الحفظ (الوضع الكامل). الأقسام ١١+ تجرّب الافتراضي الجديد «مراقب بس»
process.env.UNDERSTAND = "old";                                               // هذا اختبار الطريقة الحالية — القارئ الجديد له test/group.new.test.mjs
delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;

const { fakeDb, fakeSock, quietLog, tick, fixClock } = await import("./fake.mjs");
fixClock(new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10) + "T18:00:00+03:00");   // (3.8.4) الساعة 6 المغرب دايماً: بين 11 و4 العصر وحدة بس من الـ«رشا» متواجدة، والبوت (صح) يختارها، فكان الاختبار يفشل حسب وقت تشغيله
const { _setAiMock, _setStrongMock } = await import("../ai.js");
const { initPolls, firePoll } = await import("../polls.js");
const G = await import("../group.js");
const GD = await import("../guard.js");
const UM = await import("../umode.js");

const ADMIN = "500000001", GROUP = "120363000000000001@g.us";
const db = fakeDb(), sock = fakeSock();
sock.groupMetadata = async () => ({ subject: "For information saba 1" });
const seed = JSON.parse(fs.readFileSync(new URL("../board-seed.json", import.meta.url), "utf8"));
await db.doc("board/bawadi").set(seed);
await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock });
G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] });
await tick(80);

const docs = () => G.boardDocs(), D = name => docs().find(d => d.name.includes(name));
const today = () => db.peek("board/bawadi_today") || {};
const st = name => today().st?.[D(name).id] || null;
const adminJid = "966" + ADMIN + "@s.whatsapp.net";
const toAdmin = (since = 0) => sock.sent.slice(since).filter(x => x.jid === adminJid);
const txt = x => x.content?.text || (x.content?.poll ? "[تصويت] " + x.content.poll.name + " :: " + x.content.poll.values.join(" | ") : x.content?.react ? "[react " + x.content.react.text + "]" : "");
let n = 0, fails = 0;
const ok = (c, name, extra = "") => { n++; if (!c) { fails++; console.log("❌", name, extra); } else console.log("✅", name); };
let seq = 0;
const gmsg = (text, { by = "Reem", phone = "511111111", quoted = "" } = {}) => ({ key: { remoteJid: GROUP, id: "G" + (++seq) + Math.random().toString(36).slice(2, 6), participant: "966" + phone + "@s.whatsapp.net" }, pushName: by, messageTimestamp: Math.floor(Date.now() / 1000),
  message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } });
// الذكاء الوهمي: كل رسالة لها أحداث نكتبها هنا (نفس اللي ممكن يرجّعه Haiku — ومنها الغلط)
const script = new Map(), dmScript = new Map();
let dmRetry = null; const dmRetryCalls = [], corrNotes = []; const dmAi = { n: 0 };
_setAiMock(async ({ contents, label }) => {
  const u = contents[contents.length - 1].parts.map(p => p.text || "").join("\n");
  if (label === "الخاص") {
    dmAi.n++;
    if (dmAi.fix && /رد مع actions كاملة|لسى ناقص/.test(u)) return dmAi.fix;                    // الذكاء يصرّ على نفس الفعل الناقص
    if (/\[النظام\] الأفعال مرفوضة/.test(u)) { dmRetryCalls.push(u); return dmRetry ? dmRetry(u) : { understood: "", reply: "تمام.", actions: [] }; }
    const u0 = u.split("\n[النظام] كلام أنس هذا تصحيح")[0]; if (u0 !== u) corrNotes.push(u.slice(u0.length));
    const k = [...dmScript.keys()].filter(k => u0.endsWith(k)).sort((a, b) => b.length - a.length)[0]; if (process.env.DBG && !k) console.log("NO-KEY «" + u.slice(-260) + "»"); return k ? dmScript.get(k) : { understood: "", reply: "تمام.", actions: [] };
  }
  if (label !== "القروب") return null;
  const m = /الرسالة: «([\s\S]*?)»(\n|$)/.exec(u), key = m ? m[1] : "";
  return script.has(key) ? { events: script.get(key), unclear: false } : { events: [] };
});
let reviewer = async () => ({ verdict: "ok" }), chooser = async () => ({ pick: 0, sure: false }), reviewCalls = [];
_setStrongMock(async q => { reviewCalls.push(q); if (q.label === "المراجع الثاني") return reviewer(q); if (q.label === "المراجع: اختيار") return chooser(q); if (q.label === "مراجعة الليل") return { issues: [] }; return null; });
const userOf = q => q.contents[0].parts.map(p => p.text).join("\n");
const send = async (text, o) => { const m = gmsg(text, o); const at = sock.sent.length; await G.handleGroupMessage(m); await tick(60); return { m, at }; };

/* ---------- ١) كشف الأسماء ---------- */
{
  const named = t => GD.namedDoctors(t).map(d => d.name.split(/\s*[–-]\s*/)[0]);
  ok(named("دكتورة ساره غير متواجده").includes("سارة الجارحي"), "اسم: ساره = سارة");
  ok(named("دخلوا لسحر").includes("سحر محمد"), "اسم: لسحر");
  ok(named("وسارة موجوده").includes("سارة الجارحي"), "اسم: وسارة");
  ok(named("اكرامي متاخر نص ساعه").includes("أكرامي الشرقاوي"), "اسم: اكرامي");
  ok(named("كرامي وقف").includes("أكرامي الشرقاوي"), "اسم: كرامي (حرف ناقص)");
  ok(named("السجيدي موجود").includes("أشرف السنجيدي"), "اسم: السجيدي (غلطة إملائية)");
  ok(named("د عبد الصمد فاضي").includes("عبدالصمد العشيري"), "اسم: عبد الصمد = عبدالصمد");
  ok(named("د. محمد والي وقف").join() === "محمد والي", "اسم: محمد والي بس (مو كل من في اسمه محمد)", named("د. محمد والي وقف").join());
  ok(!named("د. وائل وقف").includes("ولاء منصور"), "اسم: وائل مو ولاء");
  ok(named("يا شباب لا تنسون التقارير ولا واحد يتأخر").length === 0, "سوالف بدون أي طبيب", named("يا شباب لا تنسون التقارير ولا واحد يتأخر").join());
  ok(named("Dr Magdy stop").includes("مجدي نصيف") && !named("Dr Magdy stop").includes("أمجد كامل"), "اسم بالإنجليزي: Dr Magdy = مجدي (مو أمجد)", named("Dr Magdy stop").join());
  ok(named("please stop all today").length === 0, "إنجليزي بدون اسم طبيب", named("please stop all today").join());
  const C = GD.ctxOf("دكتور العيون وقف");
  ok(GD.saidIn(D("وائل عبدالله"), C) && !GD.saidIn(D("خالد علام"), C), "قسم: «دكتور العيون» = وائل، مو خالد");
  ok(GD.saidIn(D("كريم شديد"), GD.ctxOf("دكتور التقويم ما يقبل تامين")), "تخصص: دكتور التقويم");
}

/* ---------- ٢) الخطأ اللي صار: الذكاء نسخ رمز طبيب ثاني ---------- */
{
  const T = "د. سارة غير متواجدة اليوم";
  script.set(T, [{ doctor_id: D("خالد علام").id, name: "سارة", kind: "absent_today" }]);
  const { at } = await send(T);
  ok(st("سارة الجارحي")?.kind === "absent", "رمز غلط من الذكاء → انحفظ على سارة (من الاسم المكتوب)", JSON.stringify(today().st));
  ok(!st("خالد علام"), "خالد علام ما انلمس");
  const rep = toAdmin(at).map(txt).join("\n---\n");
  ok(/المحفوظ الآن/.test(rep) && /سارة الجارحي — اليوم: غير متواجد/.test(rep) && /تراجع/.test(rep), "تقرير أنس: الرسالة + المحفوظ من الجدول + تراجع", rep);
  ok(sock.sent.slice(at).some(x => x.jid === GROUP && x.content?.react?.text === "✅"), "✅ على رسالة القروب");
  // تراجع بسحب التقرير
  const r = toAdmin(at).find(x => /#R/.test(txt(x)));
  const at2 = sock.sent.length;
  await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A1" }, message: { extendedTextMessage: { text: "تراجع", contextInfo: { quotedMessage: { conversation: txt(r) } } } } }, "0" + ADMIN, "تراجع");
  await tick(60);
  ok(!st("سارة الجارحي"), "«تراجع» → حالة سارة رجعت مثل ما كانت", JSON.stringify(today().st));
  ok(/تراجعت/.test(toAdmin(at2).map(txt).join("\n")), "رد التراجع وصل أنس", toAdmin(at2).map(txt).join("\n"));
}

/* ---------- ٣أ) (3.8.0، أنس 28/12) كل الأسئلة لأنس بس، لين يقول غير كذا ---------- */
{
  const T = "خلاص وقفوا عنده الحالات الحين";
  script.set(T, [{ doctor_id: D("وائل عبدالله").id, name: "", kind: "stop" }]);
  const { at } = await send(T, { by: "Noura", phone: "522222222" });
  ok(!sock.sent.slice(at).some(x => x.jid !== adminJid), "كاتبة الرسالة ما وصلها شي، ولا القروب", sock.sent.slice(at).map(x => x.jid).join(" "));
  const q = toAdmin(at).map(txt).join("\n"); ok(/ما سجّلتها/.test(q) && /\[تصويت\]/.test(q), "السؤال وصل أنس ومعه تصويت", q);
  const at2 = sock.sent.length; for (const p of Object.values(GD._guard.state.pend)) p.at -= 2 * 3600e3;
  await GD.sweep(); await GD.sweep(); await tick(40);
  const h = +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hourCycle: "h23" }).format(new Date());
  ok(toAdmin(at2).filter(x => /باقي سؤال ما جاوبت/.test(txt(x))).length === (h >= 8 ? 1 : 0), "ما جاوب من ساعة → تذكير واحد بس (وما فيه إزعاج قبل 8 الصبح)", toAdmin(at2).map(txt).join("\n"));
  const at3 = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "Q1" }, message: { conversation: "الأسئلة لكاتب الرسالة" } }, "0" + ADMIN, "الأسئلة لكاتب الرسالة"); await tick(40);
  ok(UM.askWriter() && /يسأل كاتب رسالة القروب/.test(toAdmin(at3).map(txt).join("")), "أمر أنس يرجّع السؤال لكاتب الرسالة");
  for (const p of Object.values(GD._guard.state.pend)) p.done = 1;
}

/* ---------- ٣) (لو أنس شغّلها) تغيير على طبيب ما انذكر أبداً → ينمنع وينسأل كاتب الرسالة ---------- */
{
  const T = "خلاص وقفوا عنده الحالات";
  script.set(T, [{ doctor_id: D("وائل عبدالله").id, name: "", kind: "stop" }]);
  const { at } = await send(T, { by: "Noura", phone: "522222222" });
  ok(!st("وائل عبدالله"), "طبيب ما انذكر → ما انحفظ عليه شي", JSON.stringify(today().st));
  const toAuthor = sock.sent.slice(at).filter(x => x.jid === "966522222222@s.whatsapp.net");
  ok(toAuthor.some(x => x.content?.poll) && toAuthor.some(x => /رسالتك في القروب/.test(txt(x))), "السؤال راح لكاتبة الرسالة بالخاص (نص + تصويت)", toAuthor.map(txt).join(" / "));
  ok(toAdmin(at).length === 0, "أنس ما وصله سؤال", toAdmin(at).map(txt).join(" / "));
  ok(!sock.sent.slice(at).some(x => x.jid === GROUP), "ولا شي انكتب في القروب");
  // ما ردت → بعد المهلة توصل أنس مرة وحدة
  const at2 = sock.sent.length; await GD.sweep(); await tick(40);
  const esc = toAdmin(at2).map(txt).join("\n");
  ok(/سألته عن قصده وما رد/.test(esc) && /\[تصويت\]/.test(esc), "ما ردت → وصلت أنس للعلم ومعها التصويت", esc);
  const at3 = sock.sent.length; await GD.sweep(); await tick(40);
  ok(toAdmin(at3).length === 0, "التصعيد ما يتكرر");
}

/* ---------- ٤) المراجع الثاني ما اتفق (نوع غلط) → ما ينحفظ، والكاتب يختار ---------- */
{
  const T = "د. وائل العيون فاضي دخلوا له";
  script.set(T, [{ doctor_id: D("وائل عبدالله").id, name: "وائل", kind: "stop" }]);
  script.set("د. وائل عبدالله فاضي", [{ doctor_id: D("وائل عبدالله").id, name: "وائل عبدالله", kind: "free" }]);
  reviewer = async q => /وقف استقبال/.test(userOf(q)) ? { verdict: "wrong", why: "الرسالة تقول فاضي مو وقف", right: "د. وائل عبدالله فاضي" } : { verdict: "ok" };
  const { m, at } = await send(T, { by: "Huda", phone: "533333333" });
  ok(!st("وائل عبدالله"), "الفحصين ما اتفقوا → ما انحفظ شي");
  const poll = sock.sent.slice(at).find(x => x.jid === "966533333333@s.whatsapp.net" && x.content?.poll);
  ok(!!poll && poll.content.poll.values.length === 4, "تصويت للكاتبة: قراءة البوت + قراءة المراجع + أكتب + تجاهل", poll ? poll.content.poll.values.join(" | ") : "");
  ok(/وقف استقبال/.test(poll.content.poll.values[0]) && /فاضي/.test(poll.content.poll.values[1]), "الخيارين صح");
  const pid = /#(G[A-Z0-9]{3})/.exec(poll.content.poll.name)[1];
  const at2 = sock.sent.length, said = [];
  await firePoll("gq", poll.content.poll.values[1], { id: pid }, { say: async t => said.push(t) }); await tick(60);
  ok(st("وائل عبدالله")?.kind === "free", "اختارت «فاضي» → انحفظ فاضي", JSON.stringify(st("وائل عبدالله")));
  ok(/تم/.test(said.join(" ")), "رد عليها: تم");
  const rep = toAdmin(at2).map(txt).join("\n");
  ok(/أكّد قصده بنفسه/.test(rep) && /المحفوظ الآن/.test(rep) && /فاضي/.test(rep), "أنس انبلّغ: الكاتبة أكدت + المحفوظ", rep);
  ok(sock.sent.slice(at2).some(x => x.jid === GROUP && x.content?.react?.key?.id === m.key.id), "✅ على رسالتها الأصلية في القروب");
  reviewer = async () => ({ verdict: "ok" });
}

/* ---------- ٥) اسم أول لأكثر من طبيب (رشا) والمراجع مو متأكد → خيار لكل وحدة ---------- */
{
  const T = "د. رشا وقف";
  script.set(T, [{ doctor_id: D("رشا الوزيري").id, name: "رشا", kind: "stop" }]);
  reviewer = async q => /ينطبق على أكثر من طبيب/.test(userOf(q)) ? { verdict: "unsure", why: "فيه رشا الوزيري ورشا الفيشاوي" } : { verdict: "ok" };
  const { at } = await send(T, { by: "Huda", phone: "533333333" });
  const poll = sock.sent.slice(at).find(x => x.content?.poll);
  ok(!st("رشا الوزيري") && !st("رشا الفيشاوي"), "اسم مشترك → ما انحفظ على أحد");
  ok(!!poll && /الوزيري/.test(poll.content.poll.values.join()) && /الفيشاوي/.test(poll.content.poll.values.join()), "الخيارات: رشا الوزيري / رشا الفيشاوي", poll ? poll.content.poll.values.join(" | ") : "");
  // كتبت بدل ما تضغط: «الفيشاوي الجلدية»
  script.set("الفيشاوي حقت الجلدية", [{ doctor_id: D("رشا الفيشاوي").id, name: "رشا الفيشاوي", kind: "stop" }]);
  reviewer = async () => ({ verdict: "ok" });
  const at2 = sock.sent.length;
  const took = await GD.guardDm({ key: { remoteJid: "966533333333@s.whatsapp.net", id: "D1" } }, "966533333333@s.whatsapp.net", "الفيشاوي حقت الجلدية", "0533333333"); await tick(80);
  ok(took && st("رشا الفيشاوي")?.kind === "stop" && !st("رشا الوزيري"), "كتبت توضيح بالخاص → انحفظ على الفيشاوي بس", JSON.stringify(today().st));
  ok(/وضّح قصده بنفسه/.test(toAdmin(at2).map(txt).join("\n")), "أنس انبلّغ إن الكاتبة وضّحت");
  ok(!(await GD.guardDm({ key: { remoteJid: "966599999999@s.whatsapp.net", id: "D2" } }, "966599999999@s.whatsapp.net", "السلام عليكم", "0599999999")), "رسالة خاص من شخص ما له سؤال مفتوح → مو للحارس (تروح مسارها العادي)");
}

/* ---------- ٦) تغيير دائم: المراجع يختار من نص الرسالة — وأنس ينبلّغ بس ---------- */
{
  const T = "د. وائل دوامه ثابت كل يوم من 4 م الى 9 م";
  script.set(T, [{ doctor_id: D("وائل عبدالله").id, name: "وائل", kind: "schedule_change", from_time: "16:00", to_time: "21:00" }]);
  chooser = async q => { const u = userOf(q), k = (/(\d+)\) كل أيامه/.exec(u) || [])[1]; return { pick: +k || 0, sure: !!k, why: "كتب ثابت كل يوم" }; };
  const before = JSON.stringify(D("وائل عبدالله").shifts);
  const { at } = await send(T, { by: "Huda", phone: "533333333" });
  await tick(1500);
  const sh = D("وائل عبدالله").shifts;
  ok(sh.length === 1 && sh[0].s === 960 && sh[0].e === 1260, "دائم واضح → المراجع اختار «كل أيامه» وانحفظ 4م–9م", JSON.stringify(sh));
  const rep = toAdmin(at).map(txt).join("\n");
  ok(/اخترت: «كل أيامه/.test(rep) && /تراجع/.test(rep) && !/\[تصويت\]/.test(rep), "أنس: تقرير بالاختيار بدون أي تصويت/سؤال", rep);
  const code = /#(U[A-Z0-9]{3})/.exec(rep)?.[1];
  const r = await GD.undo(code); await tick(80);
  ok(r.ok && JSON.stringify(D("وائل عبدالله").shifts) === before, "تراجع عن الدوام الثابت → رجع الدوام القديم", JSON.stringify(D("وائل عبدالله").shifts));
  // نفس الرسالة بدون كلمة تحسم → للكاتبة مو لأنس
  const T2 = "د. وائل دوامه من 4 م الى 9 م";
  script.set(T2, [{ doctor_id: D("وائل عبدالله").id, name: "وائل", kind: "schedule_change", from_time: "16:00", to_time: "21:00" }]);
  chooser = async () => ({ pick: 0, sure: false });
  const s2 = await send(T2, { by: "Huda", phone: "533333333" });
  ok(sock.sent.slice(s2.at).some(x => x.jid === "966533333333@s.whatsapp.net" && x.content?.poll) && toAdmin(s2.at).length === 0, "دائم مو محسوم → التصويت للكاتبة، وأنس ما وصله شي", sock.sent.slice(s2.at).map(x => x.jid + ": " + txt(x)).join(" / "));
  ok(JSON.stringify(D("وائل عبدالله").shifts) === before, "وما تغيّر الجدول لين تختار");
}

/* ---------- ٧) المراجع مو متاح → فحص الكود لحاله يكفي للحالات اليومية ---------- */
{
  _setStrongMock(async () => null);
  const T = "د. حسين عبدالحميد متاخر نص ساعه";
  script.set(T, [{ doctor_id: D("حسين عبدالحميد").id, name: "حسين عبدالحميد", kind: "late", delay_minutes: 30 }]);
  await send(T);
  ok(st("حسين عبدالحميد")?.kind === "late", "بدون مراجع: حالة يومية واضحة تنحفظ عادي");
  const T2 = "الدكتور وقف";
  script.set(T2, [{ doctor_id: D("أسامة يوسف").id, name: "", kind: "stop" }]);
  await send(T2, { by: "Noura", phone: "522222222" });
  ok(!st("أسامة يوسف"), "بدون مراجع: طبيب ما انذكر برضه ينمنع (فحص الكود ما يحتاج المراجع)");
  _setStrongMock(async q => { reviewCalls.push(q); if (q.label === "المراجع الثاني") return reviewer(q); if (q.label === "المراجع: اختيار") return chooser(q); if (q.label === "مراجعة الليل") return nightOut; return null; });
}

/* ---------- ٧-ب) خاص أنس: نفس الفحصين ---------- */
{
  const isoPlus = (iso, k) => new Date(Date.parse(iso + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10), tdy = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), tmr = isoPlus(tdy, 1);
  const dm = async text => { const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + (++seq) }, message: { conversation: text } }, "0" + ADMIN, text); await tick(900); return toAdmin(at).map(txt).join("\n---\n"); };
  const plan = () => (db.peek("board/bawadi_plan")?.items || []);
  // (أ) الخطأ نفسه في الخاص: أنس كتب «أسامة» والذكاء نسخ رمز خالد علام
  dmScript.set("د. اسامه يوسف غير متواجد بكرة", { understood: "أسامة يوسف غير متواجد بكرة", reply: "بحط د. أسامة غير متواجد بكرة.", actions: [{ type: "status", doctor_id: D("خالد علام").id, doctor_name: "اسامه يوسف", kind: "absent_today", date: tmr }] });
  const r1 = await dm("د. اسامه يوسف غير متواجد بكرة");
  ok(plan().some(i => i.doctorId === D("أسامة يوسف").id && i.date === tmr) && !plan().some(i => i.doctorId === D("خالد علام").id), "الخاص: رمز غلط → انحفظ على أسامة (الاسم اللي كتبه أنس)", JSON.stringify(plan()));
  ok(/المحفوظ الآن في الجدول/.test(r1) && /أسامة يوسف/.test(r1) && /غير متواجد/.test(r1) && /تراجع/.test(r1), "الخاص: الرد فيه المحفوظ من الجدول + تراجع", r1);
  // «تراجع» بدون سحب = آخر تغيير
  const r1u = await dm("تراجع");
  ok(/تراجعت/.test(r1u) && !plan().some(i => i.doctorId === D("أسامة يوسف").id), "الخاص: «تراجع» لحالها ترجّع آخر تغيير", r1u + JSON.stringify(plan()));
  // (ب) طبيب ما انذكر في كلام أنس أبداً → ينرفض
  dmScript.set("حطه اجازه من بكره لين الخميس", { understood: "إجازة", reply: "بحط الإجازة.", actions: [{ type: "vacation", doctor_id: D("مدحت عبدالحكيم").id, start_date: tmr, end_date: isoPlus(tmr, 3) }] });
  await db.doc("bot/pending_clarify").set({ items: [] });
  GD._guard.state.undo = {};
  const before = JSON.stringify(db.peek("board/bawadi").vacations || []);
  // نفضّي آخر كلام عشان ما فيه سياق يذكر طبيب
  fs.writeFileSync(path.join(TMP, "x"), "");
  const r2 = await dm("حطه اجازه من بكره لين الخميس");
  ok(JSON.stringify(db.peek("board/bawadi").vacations || []) === before, "الخاص: تغيير على طبيب ما انذكر → ما انحفظ", JSON.stringify(db.peek("board/bawadi").vacations));
  ok(/ما انذكر في كلامك/.test(r2), "الخاص: قال له ليش ما طبّق", r2);
  // (ج) المراجع ما اتفق → اقتراح ينتظر «ايوه»، وما انحفظ شي
  reviewer = async () => ({ verdict: "wrong", why: "كتبت 5 والمحفوظ 5 الفجر", right: "د. منال من 5 العصر" });
  dmScript.set("د. منال دويدار اليوم من 5 الى 9", { understood: "منال اليوم 5-9", reply: "بحط دوام د. منال اليوم.", actions: [{ type: "status", doctor_id: D("منال دويدار").id, doctor_name: "منال دويدار", kind: "starts_at", date: tdy, start_time: "05:00", end_time: "09:00" }] });
  const r3 = await dm("د. منال دويدار اليوم من 5 الى 9");
  ok(/ما حفظت لسى/.test(r3) && /أطبّق؟/.test(r3) && !st("منال دويدار"), "الخاص: المراجع ما اتفق → ما انحفظ وطلع له اقتراح", r3);
  reviewer = async () => ({ verdict: "ok" });
}

/* ---------- ٨) «وقف الحارس» يرجّع السلوك القديم، و«شغل الحارس» يرجّعه ---------- */
let nightOut = { issues: [] };
{
  ok(/وقفت الحارس/.test(GD.guardCmd("وقف الحارس")) && !GD.guardOn(), "«وقف الحارس»");
  const T = "د. نشوى غير متواجده اليوم";
  script.set(T, [{ doctor_id: D("أمجد كامل").id, name: "نشوى", kind: "absent_today" }]);
  const { at } = await send(T);
  ok(st("أمجد كامل")?.kind === "absent", "الحارس موقّف = السلوك القديم (ياخذ رمز الذكاء زي ما هو)");
  ok(!/المحفوظ الآن/.test(toAdmin(at).map(txt).join("\n")), "والتقرير القديم بدون «المحفوظ الآن»");
  ok(/شغّلت الحارس/.test(GD.guardCmd("شغل الحارس")) && GD.guardOn(), "«شغل الحارس»");
  ok(/الحارس: شغال/.test(GD.guardCmd("حالة الحارس")), "«حالة الحارس»", GD.guardCmd("حالة الحارس"));
  ok(GD.guardCmd("د. وائل وقف") === "" && GD.guardCmd("تراجع") === "", "الكلام العادي مو أمر للحارس");
}

/* ---------- ٩) مراجعة الليل + الأرقام ---------- */
{
  for (const x of GD._guard.log) x.day = G.boardDocs() && new Date(Date.now() + 3 * 3600e3 - 864e5).toISOString().slice(0, 10);   // نخليها «أمس»
  nightOut = { issues: [{ n: 1, problem: "الطبيب مو المذكور", right: "د. سارة غير متواجدة" }] };
  const r = await GD.nightly(true);
  ok(r && r.n >= 4 && r.issues === 1 && /أشك فيها/.test(r.send), "مراجعة الليل: طلّعت اللي فيها شك في رسالة وحدة", JSON.stringify(r).slice(0, 200));
  const h = GD.guardHealth();
  ok(h.on && h.blocked >= 2 && h.toAuthor >= 3 && h.undone >= 2 && h.rv.ok >= 1 && h.rv.wrong >= 1, "أرقام الحارس لليوم (بدون أسماء)", JSON.stringify(h));
  ok(!JSON.stringify(h).match(/سارة|وائل|رشا/), "أرقام الصحة ما فيها أسماء");
}

/* ---------- ١٠) الاختبار الذاتي بعد الرفع ---------- */
{
  reviewer = async q => { const u = userOf(q), m = /الرسالة: «د\. (\S+)/.exec(u), l = /اللي ناوي البوت يسويه:\n• د\. (\S+)[^:]*: (.+)/.exec(u); return m && l && m[1] === l[1] && !(/فاضي/.test(u.split("اللي ناوي")[0].split("الرسالة:")[1]) && /وقف/.test(l[2])) ? { verdict: "ok" } : { verdict: "wrong", why: "x" }; };
  const r = await GD.guardSelfTest("9.9.9");
  ok(r && r.gate === true && r.n === 3 && r.pass === 3, "الاختبار الذاتي: فحص الكود على الجدول الحي + المراجع يفرّق (صح/طبيب غلط/نوع غلط)", JSON.stringify(r));
  ok(GD.guardHealth().self?.pass === 3, "والنتيجة تطلع في أرقام الصحة");
}


/* =====================================================================================
   (3.7.1) الخاص: الخطأ اللي صار 25/12 + التصحيح + المراجع «مراقب بس» + سطر الثابت
   ===================================================================================== */
const isoPlus2 = (iso, k) => new Date(Date.parse(iso + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
const TDY = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), TMR = isoPlus2(TDY, 1), TM2 = isoPlus2(TDY, 2), TM5 = isoPlus2(TDY, 5);
const dmQ = async (text, quoted = "") => { const at = sock.sent.length; await G.handleAdminMessage({ key: { remoteJid: adminJid, id: "A" + (++seq) }, message: quoted ? { extendedTextMessage: { text, contextInfo: { quotedMessage: { conversation: quoted } } } } : { conversation: text } }, "0" + ADMIN, text); await tick(900); return toAdmin(at).map(txt).join("\n---\n"); };
const planNow = () => (db.peek("board/bawadi_plan")?.items || []);
const vacsOf = name => (db.peek("board/bawadi").vacations || []).filter(v => v.doctorId === D(name).id);
const rawOf = name => { for (const p of db.peek("board/bawadi").departments) for (const d of p.doctors) if (d.id === D(name).id) return d; return null; };
const codeIn = r => (/#(U[A-Z0-9]{3})/.exec(r) || [])[1] || "";
reviewer = async () => ({ verdict: "ok" });

/* ---------- ١١) خطأ 25/12 بالضبط: فهم «منال + وجدان» وحفظ على طبيبين ما انذكروا ---------- */
{
  GD._guard.state.undo = {};
  const T = "تذكير\nدكتورة منال إجازة الاسبوع القادم\n\nودكتورة وجدان حتغطي نفس فترة الاجازة بدوام 8 صباحا وحتى 4 مساءً";
  const WRONG = { understood: "د. منال دويدار إجازة، ود. وجدان باجبع تغطي 8ص–4م", reply: "تمام، بسجّل:\n• د. منال دويدار: إجازة\n• د. وجدان باجبع: دوام مؤقت 8ص – 4م",
    actions: [{ type: "vacation", doctor_id: D("وفاء محمد").id, doctor_name: "وفاء محمد", start_date: TMR, end_date: TM5 },
      { type: "schedule", doctor_id: D("أبو الفضل").id, doctor_name: "أحمد أبو الفضل", mode: "all_days", shifts: [{ start_time: "08:00", end_time: "16:00" }], start_date: TMR, end_date: TM5 }] };
  const RIGHT = { ...WRONG, actions: [{ ...WRONG.actions[0], doctor_id: D("منال دويدار").id, doctor_name: "منال" }, { ...WRONG.actions[1], doctor_id: D("وجدان باجبع").id, doctor_name: "وجدان" }] };
  dmScript.set(T, WRONG);
  const v0 = JSON.stringify(vacsOf("وفاء محمد")), f0 = JSON.stringify(rawOf("أبو الفضل")), p0 = planNow().filter(i => i.doctorId === D("أبو الفضل").id).length;
  // (أ) الذكاء أصرّ على الرموز الغلط (حتى بعد ما رجّعناها له) → ما ينحفظ شي على أحد
  dmRetry = null; dmRetryCalls.length = 0;
  const rA = await dmQ(T);
  ok(JSON.stringify(vacsOf("وفاء محمد")) === v0 && JSON.stringify(rawOf("أبو الفضل")) === f0 && planNow().filter(i => i.doctorId === D("أبو الفضل").id).length === p0, "25/12: ولا شي انحفظ على الطبيبين اللي ما انذكروا", rA);
  ok(dmRetryCalls.length === 1 && /منال/.test(dmRetryCalls[0]) && /وجدان/.test(dmRetryCalls[0]) && dmRetryCalls[0].includes(D("منال دويدار").id) && dmRetryCalls[0].includes(D("وجدان باجبع").id), "25/12: رجّعها للذكاء مرة وحدة ومعها أسماء المذكورين ورموزهم", dmRetryCalls[0]);
  ok(/ما انذكر في كلامك|مو اللي في كلامي/.test(rA) && !/المحفوظ الآن/.test(rA), "25/12: قال بوضوح إنه ما حفظ (بدون ✅ كاذبة)", rA);
  // (ب) لما يرجّعها له، الذكاء يصلّح الرموز → ينحفظ على منال ووجدان بس
  dmRetry = () => RIGHT; dmRetryCalls.length = 0;
  const w0 = JSON.stringify(rawOf("وجدان باجبع")), wp0 = planNow().filter(i => i.doctorId === D("وجدان باجبع").id).length;
  const rB = await dmQ(T);
  ok(vacsOf("منال دويدار").some(v => v.start === TMR && v.end === TM5), "25/12: الإجازة انحفظت على منال (الاسم اللي كتبه)", JSON.stringify(vacsOf("منال دويدار")));
  ok(JSON.stringify(rawOf("وجدان باجبع")) !== w0 || planNow().filter(i => i.doctorId === D("وجدان باجبع").id).length > wp0, "25/12: والدوام المؤقت انحفظ على وجدان", JSON.stringify(planNow()).slice(0, 300));
  ok(JSON.stringify(vacsOf("وفاء محمد")) === v0 && JSON.stringify(rawOf("أبو الفضل")) === f0 && planNow().filter(i => i.doctorId === D("أبو الفضل").id).length === p0, "25/12: والطبيبين الغلط ما انلمسوا");
  ok(/المحفوظ الآن في الجدول/.test(rB) && /منال دويدار/.test(rB.split("المحفوظ الآن")[1]) && /وجدان باجبع/.test(rB.split("المحفوظ الآن")[1]) && !/وفاء|أبو الفضل/.test(rB.split("المحفوظ الآن")[1]), "25/12: «المحفوظ الآن» يطابق اللي قاله (منال ووجدان)", rB);
  ok(GD.guardHealth().retry >= 2, "25/12: العدّاد يسجّل الإعادة (أرقام بس)");
  dmRetry = null;
  await dmQ("تراجع");                                                               // ننظّف
}

/* ---------- ١٢) «اللي قاله ≠ اللي بيحفظه» حتى لو الطبيب الغلط مذكور في رسالة مسحوبة ---------- */
{
  GD._guard.state.undo = {};
  const Q = "جدول بكرة:\nد. خالد علام غير متواجد\nد. سارة الجارحي موجودة";
  const T = "طبق اللي يخص خالد بس";
  dmScript.set(T, { understood: "د. خالد علام غير متواجد بكرة", reply: "بحط د. خالد علام غير متواجد بكرة.", actions: [{ type: "status", doctor_id: D("سارة الجارحي").id, doctor_name: "سارة", kind: "absent_today", date: TMR }] });
  const before = planNow().filter(i => i.doctorId === D("سارة الجارحي").id).length;
  const r = await dmQ(T, Q);
  ok(planNow().filter(i => i.doctorId === D("سارة الجارحي").id).length === before, "قال «خالد» والفعل على «سارة» (مذكورة في المسحوبة) → ما انحفظ", JSON.stringify(planNow()).slice(0, 200));
  ok(/مو اللي في كلامي/.test(r), "وقال له ليش", r);
  ok(GD.guardHealth().saydo >= 1, "والعدّاد يسجّل التعارض");
  // الطبيعي: ذكر الاثنين ولكل واحد فعله → ما ينمنع شي
  const T2 = "د. خالد علام غير متواجد بكرة ود. سارة الجارحي غير متواجدة بكرة";
  dmScript.set(T2, { understood: "خالد وسارة غير متواجدين بكرة", reply: "بحط د. خالد علام غير متواجد بكرة.", actions: [{ type: "status", doctor_id: D("خالد علام").id, doctor_name: "خالد علام", kind: "absent_today", date: TMR }, { type: "status", doctor_id: D("سارة الجارحي").id, doctor_name: "سارة الجارحي", kind: "absent_today", date: TMR }] });
  const r2 = await dmQ(T2);
  ok(planNow().some(i => i.doctorId === D("خالد علام").id && i.date === TMR) && planNow().some(i => i.doctorId === D("سارة الجارحي").id && i.date === TMR), "رد البوت نسي يذكر طبيب له فعل صحيح → ينحفظ عادي (مو تبديل)", r2);
  await dmQ("تراجع");
  // رد البوت ذكر طبيب ثاني كملاحظة بس، والفعل على الطبيب اللي كتبه أنس → مو تبديل
  const T3 = "د. اسامه يوسف غير متواجد بكره";
  dmScript.set(T3, { understood: "أسامة غير متواجد بكرة", reply: "تمام. (للعلم د. خالد علام عليه إجازة هالأيام)", actions: [{ type: "status", doctor_id: D("أسامة يوسف").id, doctor_name: "اسامه يوسف", kind: "absent_today", date: TMR }] });
  const r3 = await dmQ(T3);
  ok(planNow().some(i => i.doctorId === D("أسامة يوسف").id && i.date === TMR) && !/مو اللي في كلامي/.test(r3), "الرد ذكر طبيب ثاني كملاحظة والفعل على اللي كتبه أنس → ينحفظ عادي", r3);
  await dmQ("تراجع");
}

/* ---------- ١٣) التصحيح = تراجع عن الغلط أول ثم تطبيق الصح ---------- */
{
  GD._guard.state.undo = {};
  const O = D("أسامة يوسف").id, M = D("منال دويدار").id;
  const oP = d => planNow().filter(i => i.doctorId === O && i.date === d).length;
  // حالة اليوم: تصحيح «وقف» إلى «زحمة» — شاشات الموظفين ما يبقى فيها إشعار «↩️ تراجع» (يكفي إشعار الحالة الصح)
  { const N = D("نشوى السقا").id;
    dmScript.set("د. نشوى السقا وقف", { understood: "نشوى وقف", reply: "بحط د. نشوى السقا وقف استقبال.", actions: [{ type: "status", doctor_id: N, doctor_name: "نشوى السقا", kind: "stop", date: TDY }] });
    const a1 = await dmQ("د. نشوى السقا وقف");
    dmScript.set("لا زحمه مو وقف", { understood: "نشوى زحمة", reply: "بحط د. نشوى السقا زحمة.", actions: [{ type: "status", doctor_id: N, doctor_name: "نشوى السقا", kind: "busy", date: TDY }] });
    const a2 = await dmQ("لا زحمه مو وقف"), evs = (today().events || []).filter(e => e.doctorId === N);
    ok(st("نشوى السقا")?.kind === "busy" && /رجّعت التغيير السابق أول/.test(a2) && !evs.some(e => e.kind === "undo"), "تصحيح حالة اليوم: صارت «زحمة» وما بقي إشعار تراجع على الشاشات", JSON.stringify(st("نشوى السقا")) + a1.slice(0, 0) + JSON.stringify(evs.map(e => e.kind + ":" + e.title)));
    await dmQ("تراجع"); }
  // (أ) صحّح مباشرة بعد تقرير الحفظ بدون سحب: «لا بعد بكرة»
  dmScript.set("د. اسامه يوسف غير متواجد بكره", { understood: "أسامة يوسف غير متواجد بكرة", reply: "بحط د. أسامة يوسف غير متواجد بكرة.", actions: [{ type: "status", doctor_id: O, doctor_name: "اسامه يوسف", kind: "absent_today", date: TMR }] });
  const r1 = await dmQ("د. اسامه يوسف غير متواجد بكره");
  ok(oP(TMR) === 1 && codeIn(r1), "تصحيح: التغيير الأول انحفظ ومعه رمز", r1);
  dmScript.set("لا بعد بكره", { understood: "أسامة يوسف غير متواجد بعد بكرة", reply: "بحط د. أسامة يوسف غير متواجد بعد بكرة.", actions: [{ type: "status", doctor_id: O, doctor_name: "أسامة يوسف", kind: "absent_today", date: TM2 }] });
  corrNotes.length = 0;
  const r2 = await dmQ("لا بعد بكره");
  ok(oP(TMR) === 0 && oP(TM2) === 1, "تصحيح: الغلط (بكرة) انشال والصح (بعد بكرة) انحفظ — ما بقي الاثنين", JSON.stringify(planNow().filter(i => i.doctorId === O)));
  ok(/^↩️ رجّعت التغيير السابق أول/.test(r2) && r2.includes("#" + codeIn(r1)) && /المحفوظ الآن/.test(r2), "تصحيح: الرد يقول إنه رجّع القديم أول ويعرض المحفوظ", r2);
  ok(corrNotes.length === 1 && /الرسالة الأصلية: «د\. اسامه يوسف غير متواجد بكره»/.test(corrNotes[0]), "تصحيح: الذكاء وصلته الرسالة الأصلية وإن الجدول بعد التراجع", corrNotes[0]);
  // (ب) «غلط» لحالها بعد التقرير = تراجع بس، ويعرض الجدول
  const r3 = await dmQ("غلط");
  ok(oP(TM2) === 0 && oP(TMR) === 0 && /رجّعت التغيير السابق/.test(r3) && /الجدول الحين \(بعد التراجع\)/.test(r3) && /اكتب لي الصح/.test(r3), "تصحيح: «غلط» لحالها = رجع مثل ما كان (والغلط الأول ما يرجع يطلع) ويطلب الصح", r3 + JSON.stringify(planNow().filter(i => i.doctorId === O)));
  // (ج) تغيير فيه طبيبين، وسحب التقرير وصحّح واحد بس → الثاني ما ينلمس
  const T2 = "د. منال دويدار اجازه بكره ود. اسامه يوسف غير متواجد بكره";
  dmScript.set(T2, { understood: "منال إجازة بكرة، أسامة غير متواجد بكرة", reply: "بسجّل إجازة د. منال دويدار بكرة، ود. أسامة يوسف غير متواجد بكرة.", actions: [{ type: "vacation", doctor_id: M, doctor_name: "منال دويدار", start_date: TMR, end_date: TMR }, { type: "status", doctor_id: O, doctor_name: "اسامه يوسف", kind: "absent_today", date: TMR }] });
  const r4 = await dmQ(T2);
  ok(vacsOf("منال دويدار").some(v => v.start === TMR && v.end === TMR) && oP(TMR) === 1, "تصحيح جزئي: التغيير بطبيبين انحفظ", r4);
  dmScript.set("اسامه بعد بكره مو بكره", { understood: "أسامة غير متواجد بعد بكرة", reply: "بحط د. أسامة يوسف غير متواجد بعد بكرة.", actions: [{ type: "status", doctor_id: O, doctor_name: "اسامه", kind: "absent_today", date: TM2 }] });
  const r5 = await dmQ("اسامه بعد بكره مو بكره", r4);
  ok(oP(TMR) === 0 && oP(TM2) === 1 && vacsOf("منال دويدار").some(v => v.start === TMR && v.end === TMR), "تصحيح جزئي: أسامة تصحّح ومنال ما انلمست", JSON.stringify(planNow().filter(i => i.doctorId === O)) + JSON.stringify(vacsOf("منال دويدار")));
  ok(/رجّعت التغيير السابق أول/.test(r5) && /أسامة/.test(r5.split("\n")[0]) && !/منال/.test(r5.split("\n")[0]), "تصحيح جزئي: رجّع أسامة بس", r5.split("\n")[0]);
  await dmQ("تراجع"); await dmQ("تراجع", r4);
  ok(oP(TM2) === 0 && !vacsOf("منال دويدار").some(v => v.start === TMR && v.end === TMR), "وبعدها «تراجع» على التقرير الأصلي يرجّع الباقي (منال)", JSON.stringify(vacsOf("منال دويدار")));
  // (د) تصحيح عام (ما ذكر طبيب) والذكاء طبّق جزء بس → اللي ما يخصه التصحيح يرجع زي ما انحفظ
  GD._guard.state.undo = {};
  const r6 = await dmQ(T2);
  dmScript.set("لا الاجازه لين بعد بكره", { understood: "إجازة منال من بكرة لين بعد بكرة", reply: "بسجّل إجازة د. منال دويدار من بكرة لين بعد بكرة.", actions: [{ type: "vacation", doctor_id: M, doctor_name: "منال دويدار", start_date: TMR, end_date: TM2 }] });
  const r7 = await dmQ("لا الاجازه لين بعد بكره");
  ok(vacsOf("منال دويدار").some(v => v.start === TMR && v.end === TM2) && !vacsOf("منال دويدار").some(v => v.start === TMR && v.end === TMR), "تصحيح عام: إجازة منال تبدّلت (القديمة راحت)", JSON.stringify(vacsOf("منال دويدار")));
  ok(oP(TMR) === 1, "تصحيح عام: أسامة (ما يخصه التصحيح) بقي زي ما انحفظ", JSON.stringify(planNow().filter(i => i.doctorId === O)));
  ok(/خلّيته زي ما انحفظ/.test(r7) && /أسامة يوسف/.test(r7.split("المحفوظ الآن")[1] || ""), "تصحيح عام: الرد يوضّح ويعرض الاثنين", r7);
  await dmQ("تراجع"); await dmQ("تراجع", r6);
  // (هـ) متى ما ينحسب تصحيح
  const c0 = "ZZ9"; GD._guard.state.undo[c0] = { at: Date.now(), by: "أنس", text: "د. اسامه يوسف غير متواجد بكره", what: "x", snap: GD.snapshot([O]), undone: 0 };
  const CT = (text, o = {}) => GD.corrTarget({ text, lastBot: "📋 المحفوظ الآن…  #" + c0, ...o });
  GD._guard.state.undo["U" + c0] = GD._guard.state.undo[c0]; delete GD._guard.state.undo[c0]; const c1 = "U" + c0, LB = "📋 المحفوظ الآن في الجدول:\n• …\n↩️ غلط؟ اكتب «تراجع»  #" + c1;
  ok(GD.corrTarget({ text: "لا بعد بكره", lastBot: LB })?.code === c1, "ينحسب: «لا…» مباشرة بعد تقرير الحفظ");
  ok(GD.corrTarget({ text: "لا", lastBot: LB, hasProposal: true }) === null, "ما ينحسب: «لا» وفيه اقتراح ينتظر جوابه (رفض للاقتراح مو للمحفوظ)");
  ok(GD.corrTarget({ text: "لا تجاهلها", lastBot: "🤔 ريم كتبت في القروب… وش المقصود؟" }) === null, "ما ينحسب: آخر رد للبوت سؤال ثاني مو تقرير الحفظ");
  ok(GD.corrTarget({ text: "د. منال دويدار اليوم من 5 الى 9", lastBot: LB }) === null, "ما ينحسب: طلب جديد بدون كلمة تصحيح");
  ok(GD.corrTarget({ text: "رشا مش جايه النهارده", lastBot: LB }) === null, "ما ينحسب: «مش» في طلب جديد عن طبيب ثاني (بدون سحب التقرير)");
  ok(GD.corrTarget({ text: "ليش حطيتها كذا؟", quoted: LB }) === null, "ما ينحسب: سؤال");
  ok(GD.corrTarget({ text: "تمام 👍", quoted: LB }) === null && GD.corrTarget({ text: "وكمان د. خالد علام غير متواجد بكره", quoted: LB }) === null, "ما ينحسب: «تمام» أو إضافة فوق التقرير");
  ok(GD.corrTarget({ text: "بعد بكره مو بكره", quoted: LB })?.code === c1 && GD.corrTarget({ text: "مو اسامه، قصدي خالد علام", quoted: LB })?.neg?.[0] === O, "ينحسب مع سحب التقرير: «… مو …» و«مو فلان»");
  ok(GD.corrTarget({ text: "قصدي بعد بكره", lastBot: LB })?.all === true && GD.corrTarget({ text: "خطأ، غلطت في اليوم", lastBot: LB })?.code === c1, "ينحسب: «قصدي…» / «خطأ…»");
  // صياغات كثيرة — بدون سحب (مباشرة بعد تقرير الحفظ)
  const yes = ["لاا غلط", "لأ من الاحد", "خطأ", "خطا", "غلط", "مو كذا", "مش كده يا بوت", "مو صح", "صححها الاجازه من الاحد", "قصدي بعد بكره", "أقصد يوم الاحد", "المقصود بعد بكره", "غلطان", "لا، من 9 مو من 8", "لا اسامه بعد بكره", "ما قلت بكره", "مو اسامه"];
  const no = ["لا", "لاء", "لا خلاص تمام", "لا عادي", "لا تمام", "لا مشكله", "لا شكرا", "لا تنسى د. خالد علام اجازه بكره", "لا صح كذا", "لازم تعدل دوام منال", "د. لانا وقف", "تمام", "شكرا", "يعطيك العافيه", "وش صار على خالد", "كمان د. خالد علام غير متواجد بكره", "ليش حطيت اسامه؟", "طيب", "👍"];
  const yBad = yes.filter(t => GD.corrTarget({ text: t, lastBot: LB })?.code !== c1), nBad = no.filter(t => GD.corrTarget({ text: t, lastBot: LB }) !== null);
  ok(!yBad.length, `تصحيح: ${yes.length} صياغة تنحسب تصحيح`, yBad.join(" | "));
  ok(!nBad.length, `تصحيح: ${no.length} صياغة عادية ما تنحسب (منها «لا» لحالها = «لا، مو غلط»)`, nBad.join(" | "));
  delete GD._guard.state.undo[c1];
}

/* ---------- ١٤) المراجع «مراقب بس» (الافتراضي): ما يوقف شي، ورأيه ينسجّل ---------- */
{
  delete process.env.REVIEW;
  ok(GD.reviewMode() === "shadow", "الافتراضي: المراجع مراقب بس");
  reviewer = async () => ({ verdict: "wrong", why: "أشوف إنه يقصد وقف مو غير متواجد", right: "د. نشوى السقا وقف" });
  reviewCalls.length = 0;
  const T = "د. نشوى السقا غير متواجده اليوم";
  script.set(T, [{ doctor_id: D("نشوى السقا").id, name: "نشوى السقا", kind: "absent_today" }]);
  const polls0 = sock.sent.filter(x => x.content?.poll).length;
  const { at } = await send(T); await tick(200);
  ok(st("نشوى السقا")?.kind === "absent", "مراقب: المراجع اعترض ومع كذا التغيير انحفظ (ما وقف شي)", JSON.stringify(st("نشوى السقا")));
  ok(sock.sent.filter(x => x.content?.poll).length === polls0 && !sock.sent.slice(at).some(x => x.jid !== adminJid && x.content?.text), "مراقب: ولا سؤال راح لأحد");
  ok(reviewCalls.some(q => q.label === "المراجع الثاني") && GD._guard.state.shadow.length === 1 && GD._guard.state.shadow[0].v === "wrong", "مراقب: رأيه انسجّل", JSON.stringify(GD._guard.state.shadow));
  ok(GD.guardHealth().shadow.wrong === 1 && GD.guardHealth().mode === "shadow" && !JSON.stringify(GD.guardHealth()).includes("نشوى"), "مراقب: الأرقام في الصحة بدون أسماء");
  // الخاص كمان
  dmScript.set("د. نشوى السقا متاخره ساعه", { understood: "نشوى متأخرة ساعة", reply: "بحط د. نشوى السقا متأخرة ساعة.", actions: [{ type: "status", doctor_id: D("نشوى السقا").id, doctor_name: "نشوى السقا", kind: "late", date: TDY, delay_minutes: 60 }] });
  const rD = await dmQ("د. نشوى السقا متاخره ساعه"); await tick(200);
  ok(/المحفوظ الآن/.test(rD) && !/ما حفظت لسى/.test(rD) && GD._guard.state.shadow.length === 2, "مراقب (الخاص): انحفظ بدون «أطبّق؟» ورأي المراجع انسجّل", rD);
  // اسم لأكثر من طبيب: لازم ينحسم قبل الحفظ حتى في وضع المراقبة
  reviewer = async () => ({ verdict: "unsure", why: "رشا اسم لطبيبتين" });
  const T2 = "رشا مو جايه اليوم";
  script.set(T2, [{ doctor_id: D("رشا الوزيري").id, name: "رشا", kind: "absent_today" }]);
  const rs0 = JSON.stringify([st("رشا الوزيري"), st("رشا الفيشاوي")]);
  const { at: at2 } = await send(T2, { by: "Noura", phone: "522222222" });
  ok(JSON.stringify([st("رشا الوزيري"), st("رشا الفيشاوي")]) === rs0 && sock.sent.slice(at2).some(x => x.content?.poll), "مراقب: «رشا» (طبيبتين) ما ينحفظ تخمين — ينسأل كاتب الرسالة", sock.sent.slice(at2).map(txt).join(" | ").slice(0, 300));
  // ملخص الصبح
  for (const x of GD._guard.state.shadow) x.day = isoPlus2(TDY, -1);
  GD._guard.state.stats.prev = { day: isoPlus2(TDY, -1), sh_ok: 5, sh_wrong: 2 };
  reviewer = async () => ({ verdict: "ok" });
  const nr = await GD.nightly(true);
  ok(/مراقب بس — ما وقف شي/.test(nr.send) && /اعترض على 2/.test(nr.send) && /نشوى السقا غير متواجده/.test(nr.send), "مراقب: ملخص 8 الصبح فيه اعتراضات المراجع", nr.send);
  // أوامر الوضع من الخاص
  ok(/يراجع قبل الحفظ/.test(GD.guardCmd("شغل المراجع")) && GD.reviewMode() === "on", "«شغل المراجع» → يوقف قبل الحفظ");
  ok(/مراقب بس/.test(GD.guardCmd("المراجع مراقب")) && GD.reviewMode() === "shadow", "«المراجع مراقب» → يرجع مراقب");
  ok(/وقفت المراجع/.test(GD.guardCmd("وقف المراجع")) && GD.reviewMode() === "off", "«وقف المراجع»");
  reviewCalls.length = 0;
  const T3 = "د. نشوى السقا فاضيه دخلوا لها"; script.set(T3, [{ doctor_id: D("نشوى السقا").id, name: "نشوى السقا", kind: "free" }]);
  await send(T3); await tick(150);
  ok(st("نشوى السقا")?.kind === "free" && reviewCalls.length === 0, "المراجع موقّف: ينحفظ بقفل الاسم وبدون أي نداء للموديل القوي");
  GD.guardCmd("المراجع مراقب");
  ok(/مراقب بس/.test(GD.guardCmd("حالة الحارس")), "«حالة الحارس» تبيّن وضع المراجع", GD.guardCmd("حالة الحارس"));
}

/* ---------- ١٥) سطر «وش تغيّر في الثابت اليوم» ---------- */
{
  GD._guard.state.perm = null;
  const a0 = sock.sent.length;
  ok((await GD.permDaily(true)) === null && GD._guard.state.perm?.snap && toAdmin(a0).length === 0, "الثابت: أول مرة نسخة أساس بدون رسالة");
  ok((await GD.permDaily(true)).length === 0 && toAdmin(a0).length === 0, "الثابت: ما تغيّر شي → ولا رسالة");
  dmScript.set("د. خالد علام اجازه من بكره لين بعد بكره", { understood: "خالد علام إجازة", reply: "بسجّل إجازة د. خالد علام.", actions: [{ type: "vacation", doctor_id: D("خالد علام").id, doctor_name: "خالد علام", start_date: TMR, end_date: TM2 }] });
  await dmQ("د. خالد علام اجازه من بكره لين بعد بكره");
  const a1 = sock.sent.length, lines = await GD.permDaily(true), msg = toAdmin(a1).map(txt).join("\n");
  ok(lines.length === 1 && /خالد علام — إجازة جديدة/.test(lines[0]) && /تغيّر في الثابت اليوم \(1\)/.test(msg), "الثابت: إجازة جديدة تطلع في سطر الليل", msg);
  const b = db.peek("board/bawadi"), dd = b.departments.flatMap(p => p.doctors).find(d => d.id === D("أسامة يوسف").id); dd.shifts = [{ s: 600, e: 900 }];
  await db.doc("board/bawadi").set(b); await tick(120);
  const l2 = await GD.permDaily(true);
  ok(l2.length === 1 && /أسامة يوسف — الدوام الثابت صار/.test(l2[0]) && /كان:/.test(l2[0]), "الثابت: تغيير الدوام الثابت يطلع ومعه «كان»", l2.join(" | "));
  const P0 = { docs: { a: { n: "أ", dep: "x", t: "1", k: "1" } }, vacs: { v: { d: "a", s: "2026-12-26", e: "2026-12-31" } }, plan: {} }, P1 = { docs: {}, vacs: {}, plan: {} };
  const t = GD.permDiff(P0, P1, "2026-12-28");
  ok(t.some(x => /انشال من الجدول/.test(x)) && t.some(x => /انشالت إجازة 26\/12 → 31\/12/.test(x)), "الثابت: الحذف يطلع (طبيب وإجازة)", t.join(" | "));
  ok(!GD.permDiff(P0, P1, "2027-01-05").some(x => /انشالت إجازة/.test(x)), "الثابت: إجازة خلصت وانشالت لحالها ما تنحسب تغيير");
  // (3.7.5) 27/12: طلعت 30 سطر «الدوام صار… (كان…)» والدوام نفسه — Firestore رجّع خانات الدوام بترتيب ثاني ({s,e} ↔ {e,s}) بعد حفظ الجدول
  await GD.permDaily(true);                                                          // أساس جديد على الوضع الحالي
  const flip = o => Array.isArray(o) ? o.map(flip) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).reverse().map(k => [k, flip(o[k])])) : o;
  const b2 = db.peek("board/bawadi"); for (const pp of b2.departments) pp.doctors = pp.doctors.map(d => ({ ...d, shifts: flip(d.shifts), alts: d.alts ? flip(d.alts) : d.alts, ...(d.tmp ? { tmp: flip(d.tmp) } : {}) }));
  const before = JSON.stringify(db.peek("board/bawadi").departments.flatMap(pp => pp.doctors).map(d => d.shifts));
  await db.doc("board/bawadi").set(b2); await tick(120);
  ok(before !== JSON.stringify(b2.departments.flatMap(pp => pp.doctors).map(d => d.shifts)), "الثابت: (تجهيز) ترتيب خانات الدوام انقلب فعلاً");
  const l3 = await GD.permDaily(true);
  ok(l3.length === 0, "الثابت: نفس الدوام بترتيب خانات مختلف → ولا سطر", l3.slice(0, 3).join(" | "));
  ok(GD.stableJ({ s: 540, e: 1020, x: [{ b: 1, a: 2 }] }) === GD.stableJ({ x: [{ a: 2, b: 1 }], e: 1020, s: 540 }) && GD.stableJ([1, 2]) !== GD.stableJ([2, 1]), "الثابت: المقارنة تتجاهل ترتيب الخانات وتحترم ترتيب القوائم");
  const O0 = { docs: { a: { n: "أ", dep: "x", t: "9ص–5م", k: '[[0],[{"s":540,"e":1020}],[],null]' } }, vacs: {}, plan: {} };          // نسخة محفوظة من 3.7.4 (بدون ver)
  const N0 = { ver: 2, docs: { a: { n: "أ", dep: "x", t: "9ص–5م", k: GD.stableJ([[0], [{ s: 540, e: 1020 }], [], null]) } }, vacs: {}, plan: {} };
  ok(GD.permDiff(O0, N0, "2026-12-28").length === 0, "الثابت: أول ليلة بعد التحديث (نسخة قديمة) ما تطلع سطور دوام غلط", GD.permDiff(O0, N0, "2026-12-28").join(" | "));
  const N1 = { ver: 2, docs: { a: { ...N0.docs.a, k: GD.stableJ([[0], [{ s: 540, e: 1020 }], [{ days: [4], shifts: [{ s: 600, e: 900 }] }], null]) } }, vacs: {}, plan: {} };
  const l4 = GD.permDiff(N0, N1, "2026-12-28");
  ok(l4.length === 1 && /تعديل في تفاصيل الدوام/.test(l4[0]) && !/كان:/.test(l4[0]), "الثابت: تغيير حقيقي ما يبان في النص → سطر واضح بدون «كان» مكرر", l4.join(" | "));
  await dmQ("تراجع");
}

/* ---------- ١٦) تجربة 25/12 (٦٥٠٠ صيغة): نفس الاسم الأول، التخصص، الغلطات الإملائية، الكلمات اليومية ---------- */
{
  // نضيف أطباء الجدول الحي اللي مو في ملف البذرة (عشان «محمد» يصير لأكثر من طبيب)
  const b = db.peek("board/bawadi"), dep = nm => b.departments.find(p => p.name === nm), mk = (id, name) => ({ id, name, room: "", ext: "", fee: 0, workdays: [6, 0, 1, 2, 3, 4], shifts: [{ s: 540, e: 1020 }], alts: [], aliases: [] });
  dep("الباطنية").doctors.push(mk("xtqtsi9", "محمد صقر – استشاري")); dep("المسالك البولية").doctors.push(mk("yns1101", "محمد خالد يونس – أخصائي")); dep("الجراحة").doctors.push(mk("09hskas", "محمد محمود إبراهيم")); dep("الأسنان").doctors.push(mk("eismmvs", "تامر حسن"));
  await db.doc("board/bawadi").set(b); await tick(150);
  const named = t => GD.namedDoctors(t).map(d => d.name.split(/\s*[–-]\s*/)[0]).sort().join("،");
  const allowed = t => { const C = GD.ctxOf(t); return docs().filter(d => GD.saidIn(d, C)).map(d => d.name.split(/\s*[–-]\s*/)[0]).sort().join("،"); };
  const gate = (t, ev) => { const g = GD.gateEvents([{ kind: "stop", ...ev }], { text: t }); return g.evs[0] ? docs().find(d => d.id === g.evs[0].doctor_id).name.split(/\s*[–-]\s*/)[0] : "ممنوع"; };
  ok(named("د. محمد صقر وقف") === "محمد صقر", "الاسم الكامل يحدد واحد بس (مو كل «محمد»)", named("د. محمد صقر وقف"));
  ok(gate("د. محمد صقر وقف", { doctor_id: D("محمد والي").id, name: "محمد والي" }) === "ممنوع", "الذكاء حط «محمد» ثاني واسمه → ينمنع (كانت تعدّي قبل 3.7.1)");
  ok(gate("د. محمد صقر وقف", { doctor_id: D("محمد والي").id, name: "محمد صقر" }) === "محمد صقر", "الذكاء حط «محمد» ثاني والاسم المكتوب صح → يتصلّح للمكتوب");
  ok(gate("د. محمد صقر وقف", { doctor_id: D("سحر محمد").id, name: "سحر محمد" }) === "ممنوع", "طبيب اسمه الأخير «محمد» → ينمنع");
  ok(named("محمد باطنه اجازه") === "محمد صقر" && named("محمد باطني وقف") === "محمد صقر", "«محمد باطنه» = محمد صقر (التخصص يحصر)", named("محمد باطنه اجازه"));
  ok(named("محمد مسالك وقف") === "محمد خالد يونس" && named("محمد انف واذن وقف") === "محمد والي", "«محمد مسالك» / «محمد انف واذن»", named("محمد مسالك وقف") + " | " + named("محمد انف واذن وقف"));
  ok(named("احمد اسنان وقف") === ["أحمد إبراهيم أبو الفضل", "أحمد معتوق"].sort().join("،"), "«احمد اسنان» = أحمدين الأسنان بس (بدون أحمد كشاف)", named("احمد اسنان وقف"));
  ok(named("رشا باطنه وقف") === "رشا الوزيري" && named("رشا جلديه وقف") === "رشا الفيشاوي", "«رشا باطنه» / «رشا جلديه»");
  ok(named("محمد محمود ابراهيم وقف") === "محمد محمود إبراهيم" && named("محممد محمود إبراهيم اجازه") === "محمد محمود إبراهيم", "كلمتين من الاسم ورا بعض = هو (و«محمود» ما تنحسب لمحمود أنس)", named("محممد محمود إبراهيم اجازه"));
  ok(gate("مجد كامل متاخر", { doctor_id: D("أمجد كامل").id, name: "مجد كامل" }) === "أمجد كامل", "«مجد كامل» = أمجد كامل (مو مجد العدواني)");
  ok(named("دكتور القلب فاضي") === "" && allowed("دكتور القلب فاضي") === "ولاء منصور", "«دكتور القلب» = تخصص (مو غلطة في «قطب»)", named("دكتور القلب فاضي") + " / " + allowed("دكتور القلب فاضي"));
  ok(named("د يوسف وقف") === "أسامة يوسف", "اسم شائع ما هو إلا عند طبيب واحد («د. يوسف»)", named("د يوسف وقف"));
  ok(named("د. منل وقف") === "منال دويدار" && named("دكتوره وجدن فاضيه") === "وجدان باجبع", "غلطة حرف بعد اللقب في اسم قصير", named("د. منل وقف"));
  ok(named("د. ايمن وقف") === "" && named("د. امد وقف") === "", "غلطة تشبه اسمين («أيمن»، «أمد») → ما تنحسب لأحد", named("د. ايمن وقف") + "|" + named("د. امد وقف"));
  const chat = ["المريض تعبان مره", "يا جماعه القلب تعبان اليوم", "اسعار التحاليل تغيرت", "نزل منشور جديد من الاداره", "اسامي الاطباء في الجدول", "الخميس الجاي اجازه رسميه", "صباح الخير جميعا"].filter(t => named(t) !== "");
  ok(!chat.length, "كلمات يومية تشبه أسماء (تعبان، منشور، أسعار، أسامي، الخميس) ما تنحسب اسم", chat.join(" | "));
}

/* ---------- ١٧) (3.7.2) أخطاء 26/12 بالضبط: «نعم» على سؤال الشيل انحفظت «في فرع فرع» · «مو في إجازة» خلّت الإجازة من بكرة ---------- */
{
  GD._guard.state.undo = {};
  const inBoard = name => !!docs().find(d => d.name.includes(name));
  const away = name => (db.peek("board/bawadi").awayDays || []).filter(x => x.doctorId === (D(name)?.id || "?"));
  const awayAll = () => JSON.stringify(db.peek("board/bawadi").awayDays || []);
  const setVac = async (name, start, end) => { const b = db.peek("board/bawadi"), d = D(name); b.vacations = (b.vacations || []).filter(v => v.doctorId !== d.id).concat(start ? [{ id: "tv" + (++seq), doctorId: d.id, code: d.code || "", name: d.name, start, end, type: "إجازة" }] : []); await db.doc("board/bawadi").set(b); await tick(120); };
  const liveVac = name => vacsOf(name).filter(v => !v.end || v.end >= TDY);
  const YDY = isoPlus2(TDY, -1), Y3 = isoPlus2(TDY, -3);

  // ---- رامي: نفس الرسايل بالحرف ----
  const adel = "دكتور رامي انتهاء عقده وغير متواجد معانا";
  script.set(adel, [{ doctor_id: D("رامي الكيلاني").id, name: "رامي", kind: "leaves_branch" }]);
  const s1 = await send(adel, { by: "Adel Ahmad", phone: "522222222" });
  const ask = toAdmin(s1.at).map(txt).find(x => /أشيله من الجدول/.test(x)) || "";
  ok(/#D[A-Z0-9]{2}/.test(ask) && inBoard("رامي الكيلاني"), "26/12 رامي: البوت سأل أنس «أشيله من الجدول؟» وما شاله لحاله", ask);
  // اللي رجّعه الذكاء الحي ذاك اليوم: remove_doctor + قفل الطلب، ورده «بشيله نهائياً»
  const LIVE = { understood: "أنس وافق على شيل د. رامي", reply: "تمام، بشيل د. رامي الكيلاني من جدول البوادي نهائياً لأن عقده انتهى. وبقفل طلب.", actions: [{ type: "remove_doctor", doctor_id: D("رامي الكيلاني").id, doctor_name: "رامي الكيلاني" }] };
  dmScript.set("نعم", LIVE);
  const a0 = dmAi.n, aw0 = awayAll();
  const r1 = await dmQ("نعم", ask);
  ok(!inBoard("رامي الكيلاني"), "26/12 رامي: «نعم» على سؤال الشيل → انشال من الجدول فعلاً", r1);
  ok(awayAll() === aw0 && !/في فرع/.test(r1), "26/12 رامي: ما انحفظ «في فرع فرع»", r1 + " " + awayAll());
  ok(dmAi.n === a0, "26/12 رامي: «نعم» نفّذها الكود مباشرة — ما مرّت على الذكاء", String(dmAi.n - a0));
  ok(/شلت د\. رامي الكيلاني من الجدول/.test(r1) && /رجّع د\. رامي الكيلاني للجدول/.test(r1), "26/12 رامي: الرد يقول اللي صار بالضبط + طريقة الترجيع", r1);
  ok(!(db.peek("bot/pending_clarify")?.items || []).some(i => i.remove?.id === "345f74i"), "26/12 رامي: الطلب انقفل");

  // ---- نفس السؤال بس الطلب قديم/انمسح → يروح للذكاء: «نعم» تبقى شيل (ما تتحول ليوم في فرع) ----
  const askOld = "👋 د. علياء الوريث بيروح من الفرع؟  #DZ9\nمن رسالة Adel Ahmad: «دكتورة علياء انتهاء عقدها وغير متواجده معانا»\n\nأشيله من الجدول؟ اسحب هذي الرسالة ورد «نعم» أو «لا».";
  dmScript.set("نعم", { understood: "", reply: "تمام، بشيل د. علياء الوريث من الجدول نهائياً.", actions: [{ type: "remove_doctor", doctor_id: D("علياء الوريث").id, doctor_name: "علياء الوريث" }] });
  const aw1 = awayAll(), r2 = await dmQ("نعم", askOld);
  ok(!inBoard("علياء الوريث") && awayAll() === aw1, "طلب قديم + «نعم» (عن طريق الذكاء): شيل فعلي، مو «في فرع»", r2);
  // «لا» والذكاء غلط ورجّع شيل → ما ينشال
  const askNo = askOld.replace("علياء الوريث", "كريم شديد").replace("#DZ9", "#DZ8");
  dmScript.set("لا خله", { understood: "", reply: "تمام، بشيل د. كريم شديد من الجدول نهائياً.", actions: [{ type: "remove_doctor", doctor_id: D("كريم شديد").id, doctor_name: "كريم شديد" }] });
  const r3 = await dmQ("لا خله", askNo);
  ok(inBoard("كريم شديد"), "«لا» على سؤال الشيل → يبقى في الجدول حتى لو الذكاء رجّع شيل", r3);

  // ---- «قال بيشيله» وما فيه فعل شيل → ما ينحفظ الفعل البديل ----
  dmScript.set("د. أكرامي الشرقاوي خلاص", { understood: "", reply: "تمام، بشيل د. أكرامي الشرقاوي من الجدول نهائياً.", actions: [{ type: "status", doctor_id: D("أكرامي الشرقاوي").id, doctor_name: "أكرامي الشرقاوي", kind: "absent_today", date: TDY }] });
  const st0 = JSON.stringify(st("أكرامي الشرقاوي")), r4 = await dmQ("د. أكرامي الشرقاوي خلاص");
  ok(JSON.stringify(st("أكرامي الشرقاوي")) === st0 && inBoard("أكرامي الشرقاوي") && /قلت إني بشيل/.test(r4), "قال «بشيله من الجدول» والفعل شي ثاني → ما انحفظ شي وقال السبب", r4);
  ok(GD.sayKind([{ type: "status", doctor_id: D("أكرامي الشرقاوي").id, kind: "present" }], "تمام، د. أكرامي موجود اليوم. ما بشيله من الجدول.").off.length === 0, "«ما بشيله من الجدول» (نفي) ما يوقف الحفظ");
  ok(GD.sayKind([{ type: "status", doctor_id: D("أكرامي الشرقاوي").id, kind: "present" }], "تمام. لو تبغاني أشيله من الجدول نهائياً قلّي.").off.length === 0, "«لو تبغاني أشيله…» (عرض) ما يوقف الحفظ");

  ok(GD.sayKind([{ type: "cancel_plan", doctor_id: D("أكرامي الشرقاوي").id }], "تمام، بشيل الدوام المؤقت لد. أكرامي الشرقاوي من الجدول.").off.length === 0, "«بشيل الدوام المؤقت… من الجدول» مو شيل طبيب → ما يوقف الحفظ");
  ok(GD.sayKind([{ type: "branch_day", doctor_id: D("أكرامي الشرقاوي").id, branch: "فرع" }], "تمام، بشيل د. أكرامي الشرقاوي من جدول البوادي نهائياً لأن عقده انتهى. وبقفل طلب #DTA.").off.length === 1, "رد 26/12 بالحرف + فعل «في فرع» → ينوقف");
  // ---- «فرع» لحالها مو اسم فرع؛ والفرع الحقيقي يشتغل زي أول ----
  dmScript.set("د. كريم شديد بيروح من الفرع بكرة", { understood: "", reply: "تمام، د. كريم شديد في فرع ثاني بكرة.", actions: [{ type: "branch_day", doctor_id: D("كريم شديد").id, doctor_name: "كريم شديد", branch: "فرع", date: TMR }] });
  dmAi.fix = dmScript.get("د. كريم شديد بيروح من الفرع بكرة");
  const aw2 = awayAll(), r5 = await dmQ("د. كريم شديد بيروح من الفرع بكرة"); dmAi.fix = null;
  ok(awayAll() === aw2 && /أي فرع/.test(r5) && !/^✅/m.test(r5), "«في فرع فرع» ما تنحفظ — يسأل أي فرع", r5);
  dmScript.set("د. كريم شديد في الصفا بكرة", { understood: "", reply: "تمام، د. كريم شديد في فرع الصفا بكرة.", actions: [{ type: "remove_doctor", doctor_id: D("كريم شديد").id, doctor_name: "كريم شديد" }] });
  const r6 = await dmQ("د. كريم شديد في الصفا بكرة");
  ok(inBoard("كريم شديد") && away("كريم شديد").some(x => /صفا/.test(x.branch) && x.date === TDY || /صفا/.test(x.branch)), "«في الصفا» (فرع حقيقي) → يوم في فرع، والطبيب باقي (القاعدة القديمة سليمة)", r6 + " " + JSON.stringify(away("كريم شديد")));

  // ---- هيام: «موجودة وماهي في إجازة» — الإجازة تبدأ اليوم ----
  const HN = "نيرمين البشبيشي", hid = D(HN).id;
  await setVac(HN, TDY, TM5);
  const rep = "🕛 السبت\n\n✅ طبّقت الحين:\n• د. خالد علام: موجود\n\n📅 يبدأ/يخلص اليوم لحاله:\n• د. نيرمين البشبيشي: تبدأ إجازته اليوم";
  const T1 = "د نيرمين موجوده وماهي في اجازه";
  dmScript.set(T1, { understood: "", reply: "تمام، د. نيرمين البشبيشي موجودة اليوم بدوامها الطبيعي. بشيل عنها حالة الإجازة لليوم.", actions: [{ type: "status", doctor_id: hid, doctor_name: "نيرمين", kind: "clear", date: TDY }, { type: "vacation", doctor_id: hid, doctor_name: "نيرمين", start_date: TDY, end_date: TDY }] });
  const h1 = await dmQ(T1, rep);
  ok(liveVac(HN).length === 0, "26/12 هيام: «موجودة وماهي في إجازة» → الإجازة انلغت كلها (مو يوم واحد ولا من بكرة)", JSON.stringify(vacsOf(HN)) + "\n" + h1);
  ok(/إلغاء إجازته كاملة/.test(h1) && h1.includes(TM5.split("-").reverse().slice(0, 2).join("/")), "26/12 هيام: الرد يقول إنه لغى الإجازة ويذكر تاريخها", h1);
  const uc = codeIn(h1);
  if (uc) { await dmQ("تراجع", h1.split("\n---\n").find(x => x.includes(uc)) || h1); ok(liveVac(HN).some(v => v.start === TDY && v.end === TM5), "26/12 هيام: «تراجع» يرجّع الإجازة زي ما كانت", JSON.stringify(vacsOf(HN))); }
  else ok(false, "26/12 هيام: فيه رمز تراجع في الرد", h1);
  // الرسالة الثانية بالحرف: «ليس اجازه» والذكاء رجّع «موجود + يباشر اليوم»
  await setVac(HN, TDY, TM5);
  const T2x = "د نيرمين ليس اجازه";
  dmScript.set(T2x, { understood: "", reply: "تمام، د. نيرمين البشبيشي ما هي في إجازة، بوقف الإجازة المسجّلة عنها اليوم وتكون موجودة بدوامها الطبيعي.", actions: [{ type: "status", doctor_id: hid, doctor_name: "نيرمين", kind: "present", date: TDY, end_time: "21:00" }, { type: "end_vacation", doctor_id: hid, doctor_name: "نيرمين", return_date: TDY }] });
  const h2 = await dmQ(T2x, h1);
  ok(liveVac(HN).length === 0, "26/12 هيام: «ليس إجازة» (الذكاء رجّع موجود + يباشر) → ما بقت إجازة من بكرة", JSON.stringify(vacsOf(HN)) + "\n" + h2);
  // إجازة بدأت قبل أيام → تخلص أمس (السجل يبقى)
  await setVac(HN, Y3, TM5);
  dmScript.set("نيرمين مو في إجازة", { understood: "", reply: "تمام، د. نيرمين البشبيشي مو في إجازة.", actions: [{ type: "end_vacation", doctor_id: hid, doctor_name: "نيرمين", return_date: TDY }] });
  await dmQ("نيرمين مو في إجازة");
  ok(liveVac(HN).length === 0 && vacsOf(HN).some(v => v.start === Y3 && v.end === YDY), "إجازة بدأت قبل أيام + «مو في إجازة» → تخلص أمس وسجلها يبقى", JSON.stringify(vacsOf(HN)));
  // يوم محدد = مو إلغاء كامل (السلوك القديم: تتأخر لبكرة)
  await setVac(HN, TDY, TM5);
  dmScript.set("نيرمين اليوم مو اجازه موجوده", { understood: "", reply: "تمام، د. نيرمين البشبيشي موجودة اليوم.", actions: [{ type: "status", doctor_id: hid, doctor_name: "نيرمين", kind: "present", date: TDY }] });
  await dmQ("نيرمين اليوم مو اجازه موجوده");
  ok(liveVac(HN).some(v => v.start === TMR && v.end === TM5), "«اليوم مو إجازة» (يوم محدد) → اليوم بس؛ الإجازة تكمل من بكرة", JSON.stringify(vacsOf(HN)));
  // سؤال = ما يتغير شي
  await setVac(HN, TDY, TM5);
  dmScript.set("نيرمين مو في إجازة؟", { understood: "", reply: "إلا، د. نيرمين إجازتها تبدأ اليوم.", actions: [] });
  await dmQ("نيرمين مو في إجازة؟");
  ok(liveVac(HN).some(v => v.start === TDY && v.end === TM5), "سؤال «مو في إجازة؟» ما يلغي شي", JSON.stringify(vacsOf(HN)));
  // ما عليها إجازة والذكاء حط إجازة من كلام ينفيها → ما تنحفظ
  await setVac(HN, "", "");
  dmScript.set("نيرمين ما عليها اجازه", { understood: "", reply: "تمام.", actions: [{ type: "vacation", doctor_id: hid, doctor_name: "نيرمين", start_date: TDY, end_date: TDY }] });
  const h6 = await dmQ("نيرمين ما عليها اجازه");
  ok(vacsOf(HN).filter(v => v.end >= TDY).length === 0, "كلام ينفي الإجازة ما ينحفظ منه إجازة جديدة", h6);
  // رسالة فيها طبيبين (واحد ينفي وواحد إجازة) → القاعدة ما تتدخل، وإجازة الثاني تنحفظ عادي
  await setVac(HN, TDY, TM5); await setVac("حسين عبدالحميد", "", "");
  const TT = "نيرمين مو اجازه حسين عبدالحميد هو الاجازه";
  dmScript.set(TT, { understood: "", reply: "تمام، د. نيرمين البشبيشي مو إجازة، ود. حسين عبدالحميد إجازة.", actions: [{ type: "end_vacation", doctor_id: hid, doctor_name: "نيرمين", return_date: TDY }, { type: "vacation", doctor_id: D("حسين عبدالحميد").id, doctor_name: "حسين عبدالحميد", start_date: TDY, end_date: TM2 }] });
  const h7 = await dmQ(TT);
  ok(vacsOf("حسين عبدالحميد").some(v => v.start === TDY && v.end === TM2), "طبيبين في رسالة وحدة: إجازة الطبيب الثاني تنحفظ (النفي ما ينسحب عليه)", h7);
  await setVac("حسين عبدالحميد", "", "");
  // القروب: «موجودة ومو إجازة» → تنلغي كلها
  await setVac(HN, TDY, TM5);
  const GT = "د نيرمين البشبيشي موجوده ومو اجازه";
  script.set(GT, [{ doctor_id: hid, name: "نيرمين البشبيشي", kind: "present" }]);
  await send(GT, { by: "Adel Ahmad", phone: "522222222" }); await tick(300);
  ok(liveVac(HN).length === 0, "القروب: «موجودة ومو إجازة» → الإجازة انلغت كلها", JSON.stringify(vacsOf(HN)));
  await setVac(HN, TDY, TM5);
  const GT2 = "د نيرمين البشبيشي موجوده";
  script.set(GT2, [{ doctor_id: hid, name: "نيرمين البشبيشي", kind: "present" }]);
  await send(GT2, { by: "Adel Ahmad", phone: "522222222" }); await tick(300);
  ok(liveVac(HN).some(v => v.start === TMR), "القروب: «موجودة» بس (بدون نفي) → السلوك القديم (تتأخر لبكرة)", JSON.stringify(vacsOf(HN)));
  await setVac(HN, "", "");
}

console.log(`\n${n - fails}/${n} نجح${fails ? " — ❌ " + fails + " فشل" : " ✅"}`);
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
