// (2.25.0) تصويت واتساب (اختيار بالضغط بدل الأرقام) — البوت يرسل التصويت، وأنس يضغط خيار → نفك تشفير الصوت وننفّذ
// Baileys 7rc ما يفك أصوات التصويت لحاله: نحفظ مفتاح التصويت (messageSecret) ونفكّه بأنفسنا
import crypto from "node:crypto";
import fs from "node:fs";
import nodePath from "node:path";
import { decryptPollVote, jidNormalizedUser } from "baileys";

const STORE = process.env.STORE_DIR || (fs.existsSync("/data") ? "/data/store" : "./store");
const FILE = nodePath.join(STORE, "polls.json");
const KEEP = 3 * 864e5;                                   // التصويت يشتغل 3 أيام
let C = null, P = {}, saveT = 0;
const handlers = new Map(), seenVotes = new Set();

export function setPollCc(cc, pre) { if (C) { C.cc = cc; C.pre = pre; } else pendingCc = { cc, pre }; }
let pendingCc = null;
export function initPolls(ctx) {
  C = ctx; if (pendingCc && !C.cc) { C.cc = pendingCc.cc; C.pre = pendingCc.pre; }
  try { P = JSON.parse(fs.readFileSync(FILE, "utf8")) || {}; } catch { P = {}; }
}
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const now = Date.now();
    for (const [k, v] of Object.entries(P)) if (now - (v.at || 0) > KEEP) delete P[k];
    try { fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(P)); fs.renameSync(FILE + ".tmp", FILE); }
    catch (e) { C?.log.warn({ err: String(e?.message || e) }, "التصويت: الحفظ"); }
  }, 300);
}
/** kind → async (option, ctx, { jid, say, poll }) */
export function onPoll(kind, fn) { handlers.set(kind, fn); }
/** (3.7.0) الحارس يختار بدل الضغط: ينفّذ نفس اللي ينفّذه الضغط على الخيار. يرجّع false لو النوع ما له منفّذ */
export async function firePoll(kind, option, ctx = {}, io = {}) {
  const fn = handlers.get(kind); if (!fn) return false;
  await fn(option, ctx, { jid: io.jid || "", say: io.say || (async () => {}), poll: "" });
  return true;
}

/** يرسل تصويت (اختيار واحد). opts: نصوص الخيارات (2–12) */
export async function sendPoll(jid, name, opts, kind, ctx = {}, quoted) {
  const values = [...new Set(opts.map(o => String(o).slice(0, 100)).filter(Boolean))].slice(0, 12);
  if (values.length < 2) throw new Error("التصويت يحتاج خيارين على الأقل");
  const secret = crypto.randomBytes(32);
  const sent = await C.getSock().sendMessage(jid, { poll: { name: String(name).slice(0, 250), values, selectableCount: 1, messageSecret: secret } }, quoted ? { quoted } : undefined);
  if (!sent?.key?.id) throw new Error("ما انرسل التصويت");
  P[sent.key.id] = { secret: secret.toString("base64"), opts: values, at: Date.now(), kind, ctx, jid };
  save();
  return sent;
}

const hashOf = s => crypto.createHash("sha256").update(Buffer.from(s)).digest("hex");
/** رسالة فيها pollUpdateMessage → true لو هي صوت على تصويت من تصويتاتنا */
export async function onPollVote(m) {
  const pu = m?.message?.pollUpdateMessage;
  const id = pu?.pollCreationMessageKey?.id, p = id && P[id];
  if (!p) return false;
  const vk = m.key?.id || "";
  if (vk && seenVotes.has(vk)) return true;
  if (vk) { seenVotes.add(vk); if (seenVotes.size > 500) seenVotes.delete(seenVotes.values().next().value); }
  const sock = C.getSock(), me = sock?.user || {};
  const norm = j => { try { return jidNormalizedUser(j); } catch { return ""; } };
  const creators = [...new Set([me.id, me.lid].filter(Boolean).map(norm).filter(Boolean))];
  const voters = [...new Set([m.key?.participant, m.key?.participantAlt, m.key?.remoteJid, m.key?.remoteJidAlt].filter(Boolean).map(norm).filter(Boolean))];
  let vote = null;
  // التشفير مربوط بمعرّف المرسل والمصوّت (رقم أو LID) — نجرب الاحتمالات لين ينفك (GCM يرفض المفتاح الغلط)
  for (const c of creators) for (const v of voters) {
    if (vote) break;
    try { vote = decryptPollVote(pu.vote, { pollEncKey: Buffer.from(p.secret, "base64"), pollCreatorJid: c, pollMsgId: id, voterJid: v }); } catch { /* نجرب التالي */ }
  }
  if (!vote) { C.log.warn({ id, creators, voters }, "التصويت: ما قدرت أفك الصوت"); return true; }
  const got = new Set((vote.selectedOptions || []).map(b => Buffer.from(b).toString("hex")));
  const pick = p.opts.find(o => got.has(hashOf(o)));
  if (!pick) return true;                                         // شال اختياره
  const fn = handlers.get(p.kind);
  if (!fn) return true;
  const jid = p.jid || m.key.remoteJid;
  const say = t => {
    if (!t) return null;
    if (p.ctx?.__cc && typeof t === "string") { try { C.cc?.(t, p); } catch { /* */ } }   // (3.7.0) تصويت انرسل لكاتب الرسالة → النتيجة تنقال لأنس كمان
    return sock.sendMessage(jid, typeof t === "string" ? { text: t } : t).catch(e => C.log.warn({ err: String(e?.message || e) }, "التصويت: رد"));
  };
  if (p.ctx?.__cc) { try { C.pre?.(p); } catch { /* */ } }                       // (3.7.0) نسخة قبل التنفيذ (للتراجع)
  try { await fn(pick, p.ctx || {}, { jid, say, poll: id }); }
  catch (e) { C.log.warn({ err: String(e?.stack || e) }, "التصويت: تنفيذ"); await say("❌ " + String(e?.message || e).slice(0, 150)); }
  return true;
}
