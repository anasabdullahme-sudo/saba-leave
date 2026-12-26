// (3.0.0) طبقة الذكاء الموحّدة لكل البوت
// Claude Haiku 5.5 أولاً (لو ANTHROPIC_API_KEY موجود في Railway)، وإذا فشل أو ما فيه مفتاح → Gemini بنفس الطلب.
// كل الأماكن (القروب، خاص أنس، المرضى، ECG، التراخيص، إجازات HR، المساعد) تمر من هنا — مكان واحد للفهم.
const AKEY = process.env.ANTHROPIC_API_KEY || "";
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const GKEY = process.env.GEMINI_API_KEY || "";
export const GEMINI_MODELS = (process.env.GEMINI_MODELS || "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite").split(",").map(x => x.trim()).filter(Boolean);
let log = { warn() {}, info() {} };
// (3.0.0) سقف الصرف الشهري على Claude (أنس حدد 30 ريال ≈ 8$): لو وصلناه نكمل الشهر على Gemini المجاني
import fs from "node:fs";
import { runCtx, forcedProvider, inCompare } from "./clock.js";
import nodePath from "node:path";
const CAP = +(process.env.AI_MONTHLY_CAP_USD || 7.5);
const PRICE = { in: 0.10 / 1e6, out: 0.50 / 1e6, cache: 0.01 / 1e6, cacheW: 0.125 / 1e6 };   // Haiku 5.5 (طلب أقل من 100 ألف توكن)
// (3.7.0) «المراجع الثاني»: موديل أقوى يراجع قبل الحفظ — له سقف صرف لحاله (ما ياكل من سقف Haiku)
const STRONG_MODEL = process.env.REVIEW_MODEL || "claude-sonnet-5-6";
const STRONG_PRICES = { "claude-sonnet-5-6": { in: 2 / 1e6, out: 10 / 1e6, cache: 0.10 / 1e6, cacheW: 2.5 / 1e6 }, "claude-opus-5-6": { in: 4 / 1e6, out: 20 / 1e6, cache: 0.20 / 1e6, cacheW: 5 / 1e6 } };
const RCAP = +(process.env.REVIEW_MONTHLY_CAP_USD || 6);
const USE_FILE = nodePath.join(process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store"), "ai-usage.json");
const month = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 7);
let use = (() => { try { return JSON.parse(fs.readFileSync(USE_FILE, "utf8")); } catch { return {}; } })();
const cost = (u, P = PRICE) => (u.input_tokens || 0) * P.in + (u.output_tokens || 0) * P.out + (u.cache_read_input_tokens || 0) * P.cache + (u.cache_creation_input_tokens || 0) * P.cacheW;
function addCost(u, strong = false) {
  const c = cost(u, strong ? (STRONG_PRICES[STRONG_MODEL] || STRONG_PRICES["claude-sonnet-5-6"]) : PRICE);
  if (use.month !== month()) use = { month: month(), usd: 0, calls: 0, rusd: 0, rcalls: 0 };
  if (strong) { use.rusd = (use.rusd || 0) + c; use.rcalls = (use.rcalls || 0) + 1; } else { use.usd += c; use.calls++; }
  try { fs.mkdirSync(nodePath.dirname(USE_FILE), { recursive: true }); fs.writeFileSync(USE_FILE, JSON.stringify(use)); } catch {}
  return c;
}
const overCap = () => use.month === month() && use.usd >= CAP;
const overRCap = () => use.month === month() && (use.rusd || 0) >= RCAP;
const stats = { claude: 0, gemini: 0, fail: 0, inTok: 0, outTok: 0, cacheTok: 0, review: 0, reviewFail: 0, rIn: 0, rOut: 0, since: Date.now() };

export function initAI(l) { if (l) log = l; }
let aiMock = null;
export const _setAiMock = fn => { aiMock = fn; };                              // للاختبار بس
export const aiReady = () => !!(AKEY || GKEY || aiMock);
export const providers = () => ({ claude: !!AKEY, gemini: !!GKEY, model: CLAUDE_MODEL, gModels: GEMINI_MODELS });
export const aiStats = () => ({ ...stats, claudeOn: !!AKEY && !overCap(), model: AKEY && !overCap() ? CLAUDE_MODEL : GEMINI_MODELS[0], monthUsd: +(use.month === month() ? use.usd : 0).toFixed(3), capUsd: CAP,
  reviewOn: strongReady(), reviewModel: STRONG_MODEL, reviewUsd: +(use.month === month() ? (use.rusd || 0) : 0).toFixed(3), reviewCapUsd: RCAP, reviewCalls: use.month === month() ? (use.rcalls || 0) : 0 });
/** (3.7.0) المراجع الثاني جاهز؟ (فيه مفتاح Claude، وما وصل سقفه الشهري، ومو موقّف بـ REVIEW=off) */
export const strongReady = () => !!strongMock || !!AKEY && !overRCap() && String(process.env.REVIEW || "on").toLowerCase() !== "off";
let strongMock = null;
export const _setStrongMock = fn => { strongMock = fn; };                    // للاختبار بس
/** طلب واحد للموديل الأقوى (بدون بديل: لو فشل يرجّع null والحارس يكمل بفحص الكود لحاله) */
export async function aiStrong({ system = "", contents, parts, schema = null, maxTokens = 600, timeout = 25000, label = "المراجع", check } = {}) {
  contents = contents || [{ role: "user", parts: parts || [] }];
  if (strongMock) { try { const o = await strongMock({ system, contents, schema, label }); return o != null && (!check || check(o)) ? o : null; } catch { return null; } }
  if (inCompare() || !strongReady()) return null;
  const out = await claude({ system, contents, schema, maxTokens, timeout, label, strong: true });
  if (out != null && (!check || check(out))) return out;
  stats.reviewFail++;
  return null;
}

/* ---------- تحويل مخطط Gemini (OBJECT/STRING…) إلى JSON Schema عادي لـ Claude ---------- */
export function toJsonSchema(s) {
  if (!s || typeof s !== "object") return s;
  const o = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "propertyOrdering" || k === "nullable") continue;
    if (k === "type") o.type = String(v).toLowerCase();
    else if (k === "properties") o.properties = Object.fromEntries(Object.entries(v).map(([p, x]) => [p, toJsonSchema(x)]));
    else if (k === "items") o.items = toJsonSchema(v);
    else o[k] = v;
  }
  return o;
}

/* ---------- أجزاء Gemini → محتوى Claude ---------- */
function partToClaude(p) {
  if (p == null) return null;
  if (typeof p === "string") return { type: "text", text: p };
  if (p.text != null) return p.text ? { type: "text", text: String(p.text) } : null;
  const d = p.inlineData || (p.inline_data && { mimeType: p.inline_data.mime_type, data: p.inline_data.data });
  if (d?.data) {
    const mt = String(d.mimeType || "").toLowerCase();
    if (/^image\/(jpeg|png|gif|webp)$/.test(mt)) return { type: "image", source: { type: "base64", media_type: mt, data: d.data } };
    if (mt === "application/pdf") return { type: "document", source: { type: "base64", media_type: mt, data: d.data } };
    return undefined;                                   // صوت/فيديو: Claude ما يقراه → نخليه لـ Gemini
  }
  return null;
}
function contentsToClaude(contents) {
  const msgs = [];
  for (const c of contents) {
    const role = c.role === "model" || c.role === "assistant" ? "assistant" : "user";
    const parts = (c.parts || []).map(partToClaude);
    if (parts.some(x => x === undefined)) return null;
    const content = parts.filter(Boolean);
    if (!content.length) continue;
    const last = msgs[msgs.length - 1];
    if (last && last.role === role) last.content.push(...content); else msgs.push({ role, content });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  return msgs.length ? msgs : null;
}

async function claude({ system, contents, schema, temp, maxTokens, timeout, label, strong = false }) {
  const messages = contentsToClaude(contents);
  if (!messages) return undefined;
  const MODEL = strong ? STRONG_MODEL : CLAUDE_MODEL;
  // (3.7.3) الموديل الأقوى (Sonnet 5.6): التفكير شغال دايم وينحسب من max_tokens → نزيد له مساحة ووقت، وما يقبل إجبار الأداة (400) → tool_choice = auto
  if (strong) { maxTokens = maxTokens + 2000; timeout = Math.max(timeout || 0, 40000); }
  const body = { model: MODEL, max_tokens: Math.min(maxTokens, 8192), messages };   // (3.0.3) Haiku 5.5 يرفض temperature («deprecated for this model») — كان كل طلب Claude يفشل 400
  if (strong && schema) system = [system, "مهم: جاوب باستدعاء الأداة «answer» مرة وحدة بالحقول المطلوبة — بدون أي نص خارج الأداة."].filter(Boolean).join("\n\n");
  if (system) body.system = strong ? system : [{ type: "text", text: system, cache_control: { type: "ephemeral" } }];   // المراجع: طلبات متباعدة — الكاش يزيد التكلفة بدون فايدة
  if (schema) {
    body.tools = [{ name: "answer", description: "أرجع الجواب بهذا الشكل بالضبط", input_schema: toJsonSchema(schema) }];
    body.tool_choice = strong ? { type: "auto" } : { type: "tool", name: "answer" };   // (3.7.3) Sonnet 5.6 يرفض type tool/any — كان المراجع يرجع 400 دايم («none»)
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-api-key": AKEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
      clearTimeout(tm);
      if (res.status === 429 || res.status >= 500) { log.warn({ label, status: res.status }, "Claude: إعادة"); await new Promise(r => setTimeout(r, 1500)); continue; }
      if (!res.ok) { log.warn({ label, status: res.status, err: (await res.text().catch(() => "")).slice(0, 300) }, "Claude"); return null; }
      const j = await res.json();
      const u = j.usage || {}; const spent = addCost(u, strong);
      if (strong) { stats.review++; stats.rIn += u.input_tokens || 0; stats.rOut += u.output_tokens || 0; }
      else { stats.inTok += u.input_tokens || 0; stats.outTok += u.output_tokens || 0; stats.cacheTok += u.cache_read_input_tokens || 0; }
      { const r = runCtx.getStore(); if (r) { r.usd = (r.usd || 0) + spent; r.model = j.model || MODEL; } }
      if (schema) {
        const t = (j.content || []).find(c => c.type === "tool_use");
        if (t?.input) { if (!strong) stats.claude++; return t.input; }
        if (strong) {                                                              // (3.7.3) مع auto ممكن يجاوب نص بدل الأداة → ناخذ JSON من النص لو فيه
          const raw = (j.content || []).filter(c => c.type === "text").map(c => c.text).join("\n"), m = /\{[\s\S]*\}/.exec(raw);
          if (m) { try { return JSON.parse(m[0]); } catch {} }
          log.warn({ label, stop: j.stop_reason, types: (j.content || []).map(c => c.type).join(",") }, "Claude (المراجع): ما رجّع الأداة");
        }
        return null;
      }
      const txt = (j.content || []).filter(c => c.type === "text").map(c => c.text).join("").trim();
      if (!txt) return null;
      if (!strong) stats.claude++; return txt;
    } catch (e) { clearTimeout(tm); log.warn({ label, err: String(e?.message || e) }, "Claude"); }
  }
  return null;
}

async function gemini({ system, contents, schema, temp, maxTokens, timeout, label, models }) {
  for (const model of models) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": GKEY },
        body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents,
          generationConfig: { temperature: temp, maxOutputTokens: maxTokens, ...(schema ? { responseMimeType: "application/json", responseSchema: schema } : {}) } }) });
      clearTimeout(tm);
      if (!res.ok) { log.warn({ label, model, status: res.status }, "Gemini"); continue; }
      const j = await res.json(), txt = (j?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("").trim();
      if (!txt) continue;
      stats.gemini++;
      { const r = runCtx.getStore(); if (r) r.model = model; }
      if (!schema) return txt;
      try { return JSON.parse(txt); } catch { continue; }
    } catch (e) { clearTimeout(tm); log.warn({ label, model, err: String(e?.message || e) }, "Gemini"); }
  }
  return null;
}

/**
 * طلب واحد للذكاء. contents بصيغة Gemini ([{role, parts}]) أو parts لرسالة وحدة.
 * schema (صيغة Gemini) → يرجّع Object؛ بدونه → نص. يرجّع null لو كل شي فشل.
 * check(out) اختياري: لو رجّع false نجرب المزوّد الثاني.
 */
export async function ai({ system = "", contents, parts, schema = null, temp = 0.2, maxTokens = 4096, timeout = 60000, label = "ai", models, check } = {}) {
  contents = contents || [{ role: "user", parts: parts || [] }];
  if (aiMock) { try { const o = await aiMock({ system, contents, schema, label }); return o != null && (!check || check(o)) ? o : null; } catch { return null; } }
  const req = { system, contents, schema, temp, maxTokens, timeout, label, models: models?.length ? models : GEMINI_MODELS };
  const only = forcedProvider();                                     // (3.0.1) المقارنة: مزوّد واحد بس، بدون بديل
  if (only === "claude") { if (!AKEY) return null; const out = await claude(req); return out != null && (!check || check(out)) ? out : null; }
  if (only === "gemini") { if (!GKEY) return null; const out = await gemini(req); return out != null && (!check || check(out)) ? out : null; }
  if (AKEY && !overCap()) {
    const out = await claude(req);
    if (out != null && (!check || check(out))) { if (out && typeof out === "object") Object.defineProperty(out, "__model", { value: CLAUDE_MODEL, enumerable: false }); return out; }
  }
  if (GKEY) {
    const out = await gemini(req);
    if (out != null && (!check || check(out))) { if (out && typeof out === "object") Object.defineProperty(out, "__model", { value: "gemini", enumerable: false }); return out; }
  }
  stats.fail++;
  return null;
}
