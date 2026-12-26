// (3.7.3) شكل الطلب اللي يروح لـ Claude — بدون اتصال حقيقي (fetch وهمي).
// السبب: المراجع الثاني (Sonnet 5.6) كان يرجع 400 دايم لأن الطلب فيه tool_choice إجباري، والاختبارات كانت تستعمل ذكاء وهمي فما بان.
// التشغيل:  cd bot && node test/ai.shape.test.mjs
import fs from "fs"; import os from "os"; import path from "path";
process.env.STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "saba-ai-"));
process.env.ANTHROPIC_API_KEY = "test-key-not-real"; delete process.env.GEMINI_API_KEY; delete process.env.REVIEW;
const sent = []; let reply = null;
globalThis.fetch = async (url, o) => { const body = JSON.parse(o.body); sent.push({ url, body, headers: o.headers }); const r = reply(body); return { ok: r.status === 200, status: r.status, json: async () => r.json, text: async () => JSON.stringify(r.json) }; };
const { ai, aiStrong } = await import("../ai.js");
let n = 0, fails = 0; const ok = (c, name, extra = "") => { n++; if (!c) { fails++; console.log("❌", name, extra); } else console.log("✅", name); };
const SCHEMA = { type: "OBJECT", properties: { verdict: { type: "STRING", enum: ["ok", "wrong", "unsure"] }, why: { type: "STRING" } }, required: ["verdict"] };
const FORBID = ["temperature", "top_p", "top_k", "thinking", "output_format"];

// ١) المراجع: نفس قواعد Sonnet 5.6 — أي إجبار للأداة أو حرارة = 400
reply = b => (b.tool_choice && b.tool_choice.type !== "auto") || FORBID.some(k => k in b) || b.messages.at(-1).role !== "user"
  ? { status: 400, json: { error: { message: "tool_choice: type \"tool\" and \"any\" are not supported for this model" } } }
  : { status: 200, json: { model: b.model, usage: { input_tokens: 100, output_tokens: 50 }, content: [{ type: "thinking", thinking: "…" }, { type: "tool_use", name: "answer", input: { verdict: "ok", why: "" } }] } };
sent.length = 0;
const r1 = await aiStrong({ system: "راجع", parts: [{ text: "الرسالة: «د. فلان غير متواجد»" }], schema: SCHEMA, maxTokens: 400, timeout: 12000, label: "المراجع الثاني", check: o => ["ok", "wrong", "unsure"].includes(o?.verdict) });
const b1 = sent[0]?.body || {};
ok(r1?.verdict === "ok", "المراجع: يرجع الجواب (ما عاد 400)", JSON.stringify(r1));
ok(b1.model === "claude-sonnet-5-6" && b1.tool_choice?.type === "auto" && b1.tools?.[0]?.name === "answer", "المراجع: tool_choice = auto (بدون إجبار)", JSON.stringify(b1.tool_choice));
ok(!FORBID.some(k => k in b1), "المراجع: بدون temperature/thinking/أي حقل يرفضه الموديل", Object.keys(b1).join(","));
ok(b1.max_tokens >= 2400, "المراجع: مساحة كافية للتفكير + الجواب", String(b1.max_tokens));
ok(typeof b1.system === "string" && /answer/.test(b1.system), "المراجع: التعليمات تقول استعمل الأداة");
// ٢) جاوب نص فيه JSON بدل الأداة → ينقرا
reply = b => ({ status: 200, json: { model: b.model, usage: {}, content: [{ type: "thinking", thinking: "…" }, { type: "text", text: "الحكم:\n{\"verdict\":\"wrong\",\"why\":\"طبيب ثاني\"}" }] } });
const r2 = await aiStrong({ system: "راجع", parts: [{ text: "x" }], schema: SCHEMA, label: "المراجع الثاني", check: o => ["ok", "wrong", "unsure"].includes(o?.verdict) });
ok(r2?.verdict === "wrong", "المراجع: جواب نصي فيه JSON ينقبل", JSON.stringify(r2));
// ٣) خلص max_tokens قبل الأداة → null (الحارس يكمل بفحص الكود)
reply = b => ({ status: 200, json: { model: b.model, usage: {}, stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "…" }] } });
const r3 = await aiStrong({ system: "راجع", parts: [{ text: "x" }], schema: SCHEMA, label: "المراجع الثاني" });
ok(r3 === null, "المراجع: بدون جواب → null (ما يوقف شي)");
// ٤) الفهم العادي (Haiku): ما تغيّر — الأداة إجبارية زي ما هو شغال الحين
reply = b => ({ status: 200, json: { model: b.model, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "tool_use", name: "answer", input: { verdict: "ok" } }] } });
sent.length = 0;
const r4 = await ai({ system: "s", parts: [{ text: "x" }], schema: SCHEMA, maxTokens: 500, label: "الخاص" }).catch(e => ({ err: String(e) }));
const b4 = sent[0]?.body || {};
ok(r4?.verdict === "ok" && b4.model === "claude-haiku-5-5" && b4.tool_choice?.type === "tool" && b4.max_tokens === 500 && Array.isArray(b4.system), "الفهم العادي (Haiku): نفس الطلب القديم بالضبط", JSON.stringify({ r4, tc: b4.tool_choice, mt: b4.max_tokens, m: b4.model }));
console.log(`\n${n - fails}/${n} نجح${fails ? " — ❌ " + fails + " فشل" : " ✅"}`);
fs.rmSync(process.env.STORE_DIR, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
