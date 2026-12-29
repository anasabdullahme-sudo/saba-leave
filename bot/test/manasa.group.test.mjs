// (3.9.2) قروب الشكاوي: البوت يرد على شيئين بس — «تراخيص» و«منصه». هنا نجرّب توصيلة assist.js نفسها بواتساب وهمي.
// كل الأسماء والأرقام وهمية.   التشغيل: node test/manasa.group.test.mjs
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-man-"));
delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY; delete process.env.GROUP_COMPLAINTS;
const { initAssist, isAssistGroup, onAssistGroup } = await import("../assist.js");
const { manasaAsk } = await import("../manasa.js");
const { can } = await import("../perms.js");

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : "  ← " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const GROUP = "120363000000000009@g.us", CALL = "120363000000000008@g.us", OTHER = "120363000000000007@g.us";
const sent = [], asked = []; let boom = false;
const sock = { groupMetadata: async jid => ({ subject: jid === GROUP ? "قروب الشكاوي — سابا" : jid === CALL ? "الكول سنتر سابا" : "قروب ثاني" }), sendMessage: async (jid, content, opt) => { sent.push({ jid, content, q: opt?.quoted?.key?.id }); return { key: { id: "out" + sent.length } }; } };
const quiet = { info() {}, warn() {} };
initAssist({ log: quiet, getSock: () => sock, teamOf: () => "", models: [], licText: () => "📄 قائمة التراخيص (تجربة)", manasaAsk,
  manasa: async (m, asks) => { if (boom) throw new Error("خطأ تجربة"); asked.push({ id: m.key.id, asks }); } });
let n = 0;
const msg = (text, o = {}) => ({ key: { id: "g" + (++n), remoteJid: o.jid || GROUP, fromMe: !!o.me, participant: "966500000001@s.whatsapp.net" }, pushName: "موظفة تجربة", messageTimestamp: Math.floor(Date.now() / 1000), message: o.message || { conversation: text } });
const send = async (text, o) => { const m = msg(text, o); await onAssistGroup(m); await wait(20); return m; };

ok("الخانة الافتراضية لقروب الشكاوي فيها «تراخيص» و«منصه» بس", can("GROUP_COMPLAINTS", "licenses") && can("GROUP_COMPLAINTS", "manasa") && !can("GROUP_COMPLAINTS", "complaints") && !can("GROUP_COMPLAINTS", "apply") && !can("GROUP_COMPLAINTS", "tasks"));
ok("قروب الكول سنتر مو قروب الشكاوي (ما ينقرا من هنا)", (await isAssistGroup(CALL)) === false && (await isAssistGroup(OTHER)) === false);
ok("قروب الشكاوي ينعرف من اسمه", (await isAssistGroup(GROUP)) === true && (await isAssistGroup(CALL)) === false);

let m = await send("سابا ١\nخالد تجربة\n1000000001\n0500000001\nمنصه");
ok("رسالة «منصه» بهوية → تروح لمسار المنصه برسالتها (عشان الرد يكون عليها)", asked.length === 1 && asked[0].id === m.key.id && asked[0].asks[0].id === "1000000001" && asked[0].asks[0].phone === "0500000001", asked);
ok("والتوصيلة نفسها ما تكتب شي في القروب (الرد من المسار بس)", sent.length === 0, sent);
m = await send("0500000002\nسكليف ع صحتي");
ok("جوال + «صحتي» → طلب", asked.length === 2 && asked[1].asks[0].phone === "0500000002", asked);

await send("تراخيص");
ok("«تراخيص» → القائمة في القروب مثل قبل، ومو طلب منصه", sent.length === 1 && sent[0].jid === GROUP && /قائمة التراخيص/.test(sent[0].content.text) && asked.length === 2, [sent, asked.length]);
const before = sent.length;
await send("المراجع يشتكي من تأخير الموعد وطلب يكلمه المشرف");
await send("1000000003");
await send("د. أحمد تجربة إجازة بكرة");
await send("متى تنزل المنصه؟");
ok("أي رسالة ثانية (شكوى · رقم بدون كلمة · كلام عن الأطباء · سؤال بدون رقم) → ولا رد ولا طلب", sent.length === before && asked.length === 2, [sent.length, asked.length]);
await send("سابا ١\nخالد تجربة\n1000000001\nمنصه", { me: true });
ok("رسالة البوت نفسه → تتجاهل", asked.length === 2);
await send("🏥 مراجع تجربة · 1000000090 · حساب البوادي\nحالة صحة: *غير موجودة في صحتي* — 🔍");
ok("رد البوت لو أحد أعاد إرساله → ما ينرد عليه", asked.length === 2 && sent.length === before);
await send("", { message: { extendedTextMessage: { text: "سابا ١\nسارة تجربة\n1000000004\nمنصه", contextInfo: { stanzaId: "old1", quotedMessage: { conversation: "رسالة قبل" } } } } });
ok("طلب مكتوب كرد على رسالة ثانية → ينقبل (فيه رقمه وكلمته)", asked.length === 3 && asked[2].asks[0].id === "1000000004", asked.at(-1));
m = msg("سابا ١\nخالد تجربة\n1000000005\nمنصه"); await onAssistGroup(m); await onAssistGroup(m); await wait(20);
ok("نفس الرسالة توصل مرتين → طلب واحد", asked.length === 4, asked.length);

boom = true;
await send("1000000006 منصه");
ok("خطأ داخل المسار ما يطيّح قراءة القروب", true);
boom = false;
await send("تراخيص");
ok("والقروب يكمل بعدها عادي", sent.at(-1)?.content?.text?.includes("قائمة التراخيص"));

process.env.GROUP_COMPLAINTS = "licenses";
const a0 = asked.length;
await send("1000000007 منصه");
ok("الخانة في Railway بدون manasa → ما يرد على «منصه» (والتراخيص تبقى)", asked.length === a0 && can("GROUP_COMPLAINTS", "licenses") && !can("GROUP_COMPLAINTS", "manasa"));
process.env.GROUP_COMPLAINTS = "licenses,manasa";
await send("1000000007 منصه");
ok("ومع manasa يرد", asked.length === a0 + 1);
process.env.GROUP_COMPLAINTS = "off";
await send("1000000008 منصه");
ok("off → ولا شي", asked.length === a0 + 1);
delete process.env.GROUP_COMPLAINTS;

await wait(1800);                                                            // الحفظ على القرص يتأخر ثانية ونص
const store = fs.existsSync(path.join(process.env.STORE_DIR, "assist.json")) ? fs.readFileSync(path.join(process.env.STORE_DIR, "assist.json"), "utf8") : "";
ok("رسايل «منصه» ما تنحفظ في سجل القروب (فيها هوية وجوال) — والرسايل العادية تنحفظ مثل قبل", !/1000000001|0500000001|0500000002|1000000004|1000000005/.test(store) && /يشتكي من تأخير الموعد/.test(store), store.slice(0, 300));

console.log(`\nمنصه (القروب): ${pass}/${pass + fail} ${fail ? "❌" : "✅"}`);
process.exit(fail ? 1 : 0);
