// استفسارات المراجعين اللي مو عن الإجازات (موافقة تأمين، موعد، دوام طبيب، أسعار…):
// البوت يحوّلها للمسؤول على الخاص، والمسؤول يرد على رسالة البوت (سحب/رد) → البوت يرسل الرد للمراجع.
let db, log, getSock, admins = [], onSent = null, onCmd = null;
const DAY = 864e5, OPEN_MS = 3 * 3600e3;
const ref = () => db.doc("bot/relay");                       // مستند خاص (القواعد ما تسمح لأحد يقراه غير البوت)
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
const code4 = () => "P" + Array.from({ length: 3 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const adminJids = new Map();

export function initRelay(o) {
  ({ db, log, getSock } = o); onSent = o.onSent || null; onCmd = o.onCmd || null;
  admins = String(o.admin || "").split(/[,\s]+/).map(p => latin(p).replace(/\D/g, "").replace(/^(00)?966/, "").replace(/^0/, "")).filter(p => /^5\d{8}$/.test(p));
}
export const relayOn = () => admins.length > 0;
export const isAdminPhone = phone => admins.includes(String(phone || "").replace(/^0/, ""));

async function adminJidList() {
  const sock = getSock(), out = [];
  for (const p of admins) {
    let j = adminJids.get(p);
    if (!j) { try { const [r] = await sock.onWhatsApp("966" + p); j = r?.exists ? r.jid : ""; } catch { j = ""; } if (j) adminJids.set(p, j); }
    if (j) out.push(j);
  }
  return out;
}
async function load() { return ((await ref().get()).data()?.items || []).filter(i => Date.now() - i.at < 7 * DAY); }
async function save(items) { await ref().set({ items: items.slice(-150) }); }

// كلام مو عن الإجازات (بدون ذكاء اصطناعي) — الواضح بس
const LEAVE = /(اجاز|إجاز|أجاز|سكليف|سك ليف|sick|تقرير|مشهد|صحتي|صحه|صحة|منصة|منصه|SB-?\s?[A-Z0-9]{5}|اعتماد|اعتياديه|اعتيادية|مرضيه|مرضية|مرافق|حضور)/i;
const OTHER = /(موافق|موافقة|موافقه|تامين|تأمين|التامين|موعد|مواعيد|احجز|حجز|دوام\s*(الدكتور|الدكتوره|د\b)|متى\s*يداوم|يداوم|الدكتور\s+\S+\s+(موجود|متواجد)|سعر|اسعار|أسعار|بكم|كم\s*(سعر|الكشف|الكشفيه)|كشفيه|كشفية|عرض|عروض|باقه|باقة|تحاليل|تحليل|نتيجه|نتيجة|نتائج|اشعه|أشعة|اشعة|تحويل|خصم|فاتوره|فاتورة|استرجاع|مبلغ|دفعت)/i;
export const looksLeave = text => LEAVE.test(text || "");
export const looksOther = text => !!text && OTHER.test(text) && !LEAVE.test(text);

// المراجع عنده محادثة مفتوحة مع المسؤول؟ (آخر 3 ساعات)
export async function openFor(jid) { return (await load()).find(i => i.jid === jid && Date.now() - Math.max(i.at, i.lastAdminAt || 0, i.lastPatientAt || 0) < OPEN_MS) || null; }

// نحوّل رسالة المراجع للمسؤول. يرجع true لو انرسلت
/* (3.2.0) أوامر أنس بالرد على رسالة الاستفسار — ما تنرسل للمراجع:
   «ابحث في صحتي» (وأشكالها) → نبحث في صحة · «صورة» → ملف الإجازة من صحة */
const nAr = s => latin(String(s || "")).replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[.!؟?،,:;\-_*~"'«»()\[\]]/g, " ").replace(/\s+/g, " ").trim();
export function relayCmd(text) {
  const t = nAr(text);
  if (!t || t.length > 40) return "";
  if (/^(صوره|الصوره|ارسل الصوره|ابي الصوره|ابغى الصوره|ابغا الصوره|pdf|بي دي اف|ملف الاجازه|الملف)$/.test(t)) return "pdf";
  const V = "(ابحث|ابحثي|بحث|دور|دوري|شيك|تشيك|افحص|فتش|تاكد|شوف|طالع|check)(لي|لنا|له|لها)?";
  const verb = new RegExp(`(^| )${V}( |$)`).test(t);
  const seha = /(صحتي|صحه|منصه|المنصه|سكليف)/.test(t);
  if ((verb && seha && t.split(" ").length <= 6) || /^(صحتي|منصه|المنصه)$/.test(t) || new RegExp(`^${V}( (لي|له|لها|لنا))?$`).test(t)) return "seha";
  return "";
}
/* (3.5.0) رسايل المراجع تتجمّع: المراجع يكتب ٥ رسايل ورا بعض → توصل أنس رسالة وحدة (مو ٥).
   ننتظر لين يسكت QUIET ثانية (وبالكثير MAXW من أول رسالة). حالة الطلب تنكتب أول مرة، وبعدها بس لو تغيّرت. */
const QUIET = +process.env.RELAY_QUIET_MS || 40000, MAXW = +process.env.RELAY_MAX_MS || 120000;
const BUF = new Map();                                        // jid → { parts, first, timer, phone, name, reqId, code, isNew }
let chain = Promise.resolve();
const locked = fn => (chain = chain.then(fn, fn));
const isOpen = (i, jid) => i.jid === jid && Date.now() - Math.max(i.at, i.lastAdminAt || 0, i.lastPatientAt || 0) < OPEN_MS;
export const noteKey = n => latin(String(n || "")).replace(/(قبل|له|لها|من)\s+\d+\s+\S+/g, "$1").replace(/\s+/g, " ").trim();   // «وصلت قبل 23 ساعة» تتغير كل ساعة — مو تغيير حقيقي
export function relayText({ isNew, code, name, phone, note, showNote, texts, nMedia }) {
  const body = [...texts.map(t => `«${String(t).slice(0, 600)}»`), nMedia ? `📎 ${nMedia === 1 ? "ملف/صورة" : nMedia + " ملفات/صور"} ⬇️` : ""].filter(Boolean).join("\n") || "«📎 ملف/صورة»";
  return isNew
    ? `📨 استفسار مراجع  #${code}\n${name ? name + " — " : ""}${phone || "رقم مخفي"}${showNote && note ? "\n" + note : ""}\n\n${body}`
    : `📨 #${code} ${name || phone || ""}:${showNote && note ? "\n" + note : ""}\n${body}`;
}
export async function relayToAdmin({ m, jid, phone, name, text, media, note = "", reqId = "" }) {
  if (!relayOn()) return false;
  if (!getSock()) return false;
  let b = BUF.get(jid);
  if (!b) {
    const it = (await load()).find(i => isOpen(i, jid));
    b = BUF.get(jid) || { parts: [], first: Date.now(), timer: null, phone: phone || "", name: name || "", reqId: "", code: it?.code || code4(), isNew: !it };
    BUF.set(jid, b);
  }
  b.parts.push({ m, text: String(text || "").trim(), media: !!media, note });
  if (reqId) b.reqId = reqId; if (name) b.name = name; if (phone) b.phone = phone;
  clearTimeout(b.timer);
  b.timer = setTimeout(() => flushOne(jid).catch(e => log.warn({ err: String(e?.message || e) }, "تحويل للمسؤول")), Math.max(0, Math.min(QUIET, b.first + MAXW - Date.now())));
  return { isNew: b.isNew && b.parts.length === 1, code: b.code };
}
async function flushOne(jid) {
  const b = BUF.get(jid); if (!b) return;
  BUF.delete(jid); clearTimeout(b.timer);
  return locked(async () => {
    const sock = getSock(); if (!sock) return;
    const jids = await adminJidList(); if (!jids.length) return;
    const items = await load(); let it = items.find(i => isOpen(i, jid));
    const isNew = !it;
    if (!it) { it = { code: b.code, jid, phone: b.phone, name: b.name, at: Date.now(), msgIds: [] }; items.push(it); }
    it.lastPatientAt = Date.now();
    if (b.reqId) it.reqId = b.reqId;
    const note = b.parts.map(x => x.note).filter(Boolean).pop() || "", nk = noteKey(note);
    const showNote = !!note && (isNew || nk !== it.noteKey);
    if (note) it.noteKey = nk;
    const head = relayText({ isNew, code: it.code, name: it.name, phone: it.phone, note, showNote, texts: b.parts.map(x => x.text).filter(Boolean), nMedia: b.parts.filter(x => x.media).length });
    for (const aj of jids) {
      try {
        const s1 = await sock.sendMessage(aj, { text: head }); if (s1?.key?.id) it.msgIds.push(s1.key.id);
        for (const x of b.parts) if (x.media) { const s2 = await sock.sendMessage(aj, { forward: x.m }); if (s2?.key?.id) it.msgIds.push(s2.key.id); }
      } catch (e) { log.warn({ err: String(e?.message || e) }, "تحويل للمسؤول"); }
    }
    it.msgIds = it.msgIds.slice(-40);
    await save(items);
    log.info({ code: it.code, isNew, n: b.parts.length }, "استفسار للمسؤول");
  });
}
/** قبل ما يطفي البوت (تحديث): نرسل اللي متجمّع عشان ما تضيع رسالة مراجع */
export async function flushRelay() { for (const jid of [...BUF.keys()]) await flushOne(jid).catch(() => {}); }

// رد المسؤول: لازم يكون ردّ (سحب) على رسالة استفسار، أو كتب الرمز «P7KQ ...» أول الرسالة
export async function handleAdminRelay(m, phone, text) {
  if (!isAdminPhone(phone)) return false;
  const msg = m.message || {};
  const ctx = msg.extendedTextMessage?.contextInfo || msg.imageMessage?.contextInfo || msg.documentMessage?.contextInfo || msg.audioMessage?.contextInfo || null;
  const qid = ctx?.stanzaId || "";
  const q = ctx?.quotedMessage; const qt = q?.conversation || q?.extendedTextMessage?.text || "";
  const items = await load();
  let it = qid ? items.find(i => (i.msgIds || []).includes(qid)) : null;
  if (!it) { const c = (/#(P[A-Z0-9]{3})\b/.exec(qt) || [])[1]; if (c) it = items.find(i => i.code === c); }
  let body = text || "";
  if (!it) { const c = /^#?(P[A-Z0-9]{3})\s+([\s\S]+)/i.exec(latin(body).trim()); if (c) { it = items.find(i => i.code === c[1].toUpperCase()); if (it) body = c[2]; } }
  if (!it) return false;
  const sock = getSock(); if (!sock) return true;
  // (3.2.0) «ابحث في صحتي» / «صورة» = أمر للبوت، مو رد للمراجع
  const cmd = !msg.imageMessage && !msg.documentMessage && !msg.audioMessage && !msg.videoMessage ? relayCmd(body) : "";
  if (cmd && onCmd) {
    await sock.sendMessage(m.key.remoteJid, { react: { text: "🔎", key: m.key } }).catch(() => {});
    try { await onCmd(cmd, { ...it }, m); }
    catch (e) { log.warn({ err: String(e?.stack || e) }, "أمر صحة من الاستفسار"); await sock.sendMessage(m.key.remoteJid, { text: "❌ " + String(e?.message || e).slice(0, 150) }, { quoted: m }).catch(() => {}); }
    return true;
  }
  const hasMedia = !!(msg.imageMessage || msg.documentMessage || msg.audioMessage || msg.videoMessage);
  try {
    if (hasMedia) await sock.sendMessage(it.jid, { forward: m });
    else if (body.trim()) await sock.sendMessage(it.jid, { text: body.trim() });
    else return true;
    it.lastAdminAt = Date.now(); await save(items);
    try { onSent?.(it.jid, it.phone, hasMedia ? "(الموظف أرسل ملف/صورة)" : "(الموظف) " + body.trim()); } catch {}
    await sock.sendMessage(m.key.remoteJid, { react: { text: "✅", key: m.key } }).catch(() => {});    // ✅ على رد المسؤول = انرسل
    log.info({ code: it.code }, "رد المسؤول انرسل للمراجع");
  } catch (e) {
    log.warn({ err: String(e?.message || e) }, "رد المسؤول للمراجع");
    for (const aj of await adminJidList()) await sock.sendMessage(aj, { text: `⚠ ما قدرت أرسل ردك لـ #${it.code} — جرّب مرة ثانية.` }).catch(() => {});
  }
  return true;
}
