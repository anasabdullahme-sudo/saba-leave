// (3.8.1) صباح ولا مساء؟ — «من ٨ إلى ٤» لطبيب مسائي كانت تنحفظ ٨ بالليل لين ٤ الفجر. جدول وأسماء خيالية (ucases.js).
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hrs-")); process.env.UNDERSTAND = "old"; delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
const R = await import("../rules.js"), { understand, sigOf } = await import("../understand.js"), { board } = await import("../ucases.js");
let ok = 0, bad = 0; const eq = (n, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { ok++; if (process.env.V) console.log("✅ " + n); } else { bad++; console.log(`❌ ${n}\n   طلع: ${g}\n   المفروض: ${w}`); } };
const S = (...x) => x.map(([a, b]) => ({ s: a * 60, e: b * 60 })), EVE = S([16, 22]), DAY = S([9, 17]), TWO = S([9, 12], [17, 22]), GP = S([1, 9]), LATE = S([17, 1]), AFT = S([14, 22]);
const fit = (sh, text, now = null) => { const r = R.fitHours(sh, R.hourRanges(text)[0], { now }); return r ? [r.f / 60, r.t / 60] : null; };
for (const [n, sh, t, want, now] of [
  ["مسائي 8–4", EVE, "من ٨ الى ٤", [8, 16]], ["مسائي 8–4 بالليل ما تنقلب", EVE, "من ٨ الى ٤", [8, 16], 21 * 60], ["9–5", EVE, "من 9 الى 5", [9, 17]], ["5–9", EVE, "من ٥ الى ٩", [17, 21]], ["1–9", EVE, "من 1 لين 9", [13, 21]], ["10–2", AFT, "من 10 الى 2", [10, 14]], ["6–12", EVE, "من 6 الى 12", [18, 24]], ["4–12", EVE, "من ٤-١٢", [16, 24]], ["7–11", EVE, "من 7 الى 11", [19, 23]],
  ["9:30–5:30", DAY, "من ٩:٣٠ إلى ٥:٣٠", [9.5, 17.5]], ["9 ونص–5 ونص", DAY, "من ٩ ونص الى ٥ ونص", [9.5, 17.5]], ["فترتين 9–11 الصبح", TWO, "من 9 الى 11", [9, 11], 8 * 60], ["فترتين 9–11 والساعة 8 بالليل", TWO, "من 9 الى 11", [21, 23], 20 * 60],
  ["عام يعدّي الليل 5–1", LATE, "٥-١", [17, 25]], ["مسائي 5–1 = بعد نص الليل بساعة", EVE, "من ٥ الى ١", [17, 25]], ["طبيب الفجر 1–9", GP, "من ١ الى ٩", [1, 9]],
  ["صريح: صباح/مساء", EVE, "من ٨ صباح الى ٤ مساء", [8, 16]], ["صريح: ص/م", EVE, "من ٨ص الى ٤م", [8, 16]], ["صريح: مساء–فجر", EVE, "من ٨ مساء الى ٤ الفجر", [20, 28]], ["صريح: النهاية فجر بس", EVE, "من ٨ الى ٤ الفجر", [20, 28]], ["صريح: 1–5 الفجر", EVE, "من ١ الى ٥ الفجر", [1, 5]], ["العصر–بالليل", EVE, "من 5 العصر لين 12 بالليل", [17, 24]], ["الساعه … الى الساعه …", EVE, "من الساعه ٨ صباحا الى الساعه ٤ مساءً", [8, 16]],
  ["ما فيه مدى معقول → سؤال", EVE, "من 6 الى 3", null],
]) eq(n, fit(sh, t, now), want);
eq("التاريخ مو وقت", R.hourRanges("اجازه من 28/12 الى 5/1"), []);
eq("«٨ من» مو مساء", R.hourMarks("الساعه ٨ من اليوم"), [{ m: 480, ap: "" }]);
eq("يعارض المكتوب", [R.markClash(1200, "من ٨ صباح الى ٤ مساء"), R.markClash(480, "من ٨ صباح الى ٤ مساء"), R.markClash(1200, "من ٨ الى ٤"), R.markClash(0, "لين 12 بالليل")], [true, false, false, false]);

/* من رسالة القروب لين الجدول، بأربع ساعات مختلفة من اليوم */
const { fakeDb, fakeSock, quietLog, tick } = await import("./fake.mjs"), RD = Date; let off = 0;
globalThis.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(RD.now() + off); } static now() { return RD.now() + off; } };
const setT = iso => { off = RD.parse(iso) - RD.now(); }; setT("2026-12-28T07:30:00+03:00");
{ const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st(f, ms >= 500 && ms < 3000 ? ms / 40 : ms, ...a); }
const { _setAiMock, _setStrongMock } = await import("../ai.js"), { initPolls } = await import("../polls.js"), G = await import("../group.js"), ADMIN = "500000001", GROUP = "120363000000000001@g.us";
const db = fakeDb(), sock = fakeSock(); sock.groupMetadata = async () => ({ subject: "For information saba 1" });
await db.doc("board/bawadi").set({ ...board(), updatedAt: Date.now() }); await db.doc("board/bawadi_plan").set({ items: [] });
initPolls({ log: quietLog, getSock: () => sock }); G.initGroup({ db, log: quietLog, admin: "0" + ADMIN, majed: "", getSock: () => sock, gemini: "", models: [] }); await tick(80);
let next; _setAiMock(async () => next); _setStrongMock(async () => null); let n = 0;
const ev = (at, un, x = {}) => ({ events: [{ kind: "starts_at", doctor_id: "a2", name: "احمد القرني", at_time: at, until_time: un, date: "", delay_minutes: 0, waiting: 0, ...x }] });
for (const h of ["07:30", "10:20", "16:30", "21:00"]) {
  setT(`2026-12-28T${h}:00+03:00`);
  for (const [t, o, want] of [["د احمد القرني اليوم من ٨ الى ٤", ev("08:00", "16:00"), [480, 960]], ["د احمد القرني اليوم من ٨ الى ٤", ev("20:00", "04:00"), [480, 960]], ["دكتور احمد القرني اليوم دوامه من ٨ صباح الى ٤ مساء", ev("08:00", "16:00"), [480, 960]], ["احمد القرني اليوم دوامه من الساعه ٨ صباح لين الساعه ٤ العصر", ev("08:00", "16:00"), [480, 960]], ["د احمد القرني اليوم من ٥ الى ٩", ev("05:00", "21:00"), [1020, 1260]]]) {
    await db.doc("board/bawadi_today").set({ date: "2026-12-28", st: {}, events: [], scheduled: [], extra: [] });
    next = o; await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "h" + ++n, participant: "966522222222@s.whatsapp.net" }, pushName: "س", message: { conversation: t } }); await tick(40);
    const s = db.peek("board/bawadi_today").st?.a2; eq(`الساعة ${h} · «${t}» (الذكاء ${o.events[0].at_time})`, s ? [s.from, s.until] : null, want);
  } }
setT("2026-12-28T10:20:00+03:00"); await db.doc("board/bawadi_plan").set({ items: [] });
next = ev("08:00", "16:00", { date: "2026-12-29" }); await G.handleGroupMessage({ key: { remoteJid: GROUP, id: "h" + ++n, participant: "966522222222@s.whatsapp.net" }, pushName: "س", message: { conversation: "احمد القرني بكره دوامه من ٨ لين ٤" } }); await tick(40);
{ const p = (db.peek("board/bawadi_plan").items || [])[0]; eq("خطة بكرة", p ? [p.date, p.at_min, p.until_min] : null, ["2026-12-29", 480, 960]); }

/* القارئ الجديد: «صباح» مكتوبة وانقرت مساء → قراءة ثانية، وما ينحفظ الغلط */
const run = async (text, r1, r2) => { const f = x => ({ events: [{ who: "احمد القرني", kind: "hours", quote: "", ...x }] }); return understand({ text, by: "س", state: { board: board(), today: null, iso: "2026-12-28", m: 620 } }, async (s, u, strong) => f(strong ? r2 : r1)); };
const T = "دكتور احمد القرني اليوم دوامه من ٨ صباح الى ٤ مساء", N1 = { at: "20:00", until: "04:00" }, OK1 = { at: "08:00", until: "16:00" };
{ let r = await run(T, N1, OK1); eq("القارئ الجديد: الثانية صححتها", [r.evs.map(sigOf), r.asks.length], [["starts_at|a2||480|960|"], 0]); r = await run(T, N1, N1); eq("القارئ الجديد: الاثنين غلط → سؤال", [r.evs.length, r.asks.length], [0, 1]); r = await run("د احمد القرني اليوم من ٨ الى ٤", OK1, OK1); eq("القارئ الجديد: 8–4 بدون سؤال", [r.evs.map(sigOf), r.asks.length], [["starts_at|a2||480|960|"], 0]); }

console.log(`\n${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
