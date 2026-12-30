// أثير (saba.athir.net): لما الموظف يختار طبيب في «كشف جديد» يطلع جنب خانة الطبيب: الدور، العيادة، التحويلة، وحالته الحين
(() => {
  if (window.top !== window && !document.querySelector("select")) return;
  const URL_BASE = "https://firestore.googleapis.com/v1/projects/saba-leave-backup/databases/(default)/documents/board/";
  const WD = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const FLOOR_DEF = { B: "عيادة التجميل (بيوتي)", G: "الدور الأرضي", 1: "الدور الأول", 2: "الدور الثاني", 3: "الدور الثالث", 4: "الدور الرابع", 5: "الدور الخامس" };
  let board = null, today = null, lastFetch = 0, host = null, box = null, field = null, lastSig = "";

  /* ---------- البيانات (جدول البوادي — قراءة عامة) ---------- */
  const dec = v => v == null ? null : "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "doubleValue" in v ? v.doubleValue
    : "booleanValue" in v ? v.booleanValue : "nullValue" in v ? null : "arrayValue" in v ? (v.arrayValue.values || []).map(dec)
    : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : "timestampValue" in v ? Date.parse(v.timestampValue) : null;
  const getDoc = async name => { const r = await fetch(URL_BASE + name); if (!r.ok) return null; const j = await r.json(); return dec({ mapValue: { fields: j.fields || {} } }); };
  // نقرأ من قاعدة البيانات بس لما تنفتح خانة الطبيب، ونشارك النسخة بين التبويبات (الجدول كل 10 دقائق، حالات اليوم كل دقيقتين)
  let busy = false;
  async function load() {
    if (busy || Date.now() - lastFetch < 20000) return; busy = true; lastFetch = Date.now();
    try {
      const { sabaBoardCache: c = {} } = await chrome.storage.local.get("sabaBoardCache");
      const needB = !c.board || Date.now() - (c.at || 0) > 10 * 60000, needT = Date.now() - (c.tAt || 0) > 2 * 60000;
      const [b, t] = await Promise.all([needB ? getDoc("bawadi") : c.board, needT ? getDoc("bawadi_today") : c.today]);
      if (b?.departments) board = b; today = t || null;
      if (needB || needT) chrome.storage.local.set({ sabaBoardCache: { board: board || c.board, at: needB ? Date.now() : c.at, today, tAt: needT ? Date.now() : c.tAt } });
    } catch { /* بدون نت — نكمل بالنسخة المحفوظة */ }
    busy = false; lastSig = ""; tick();
  }

  /* ---------- مطابقة اسم أثير (الاسم الكامل | التخصص) مع جدول البوادي ---------- */
  const norm = s => String(s || "").replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ء/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const deAl = t => t.length > 4 && t.startsWith("ال") ? t.slice(2) : t;
  const toks = s => norm(s).split(" ").filter(t => t.length > 1 && !["د", "دكتور", "دكتوره", "اخصائي", "اخصائيه", "استشاري", "استشاريه"].includes(t)).map(deAl);
  // حرف زايد/ناقص/مختلف مسموح في الأسماء: نرمين ≈ نيرمين
  const lev1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } return e + (a.length - i) + (b.length - j) <= 1; };
  const near = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && lev1(a, b)) || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)));
  const docs = () => (board?.departments || []).flatMap(p => (p.doctors || []).map(d => ({ ...d, dep: p, fl: d.floor || p.floor })));
  // التخصص: «الطب الباطني» في أثير = «الباطنية» في الجدول. null = ما عرفناه (ما نحكم به)
  const SPEC = [["teeth", /اسنان|تقويم|لثه|جذور/], ["int", /باطن/], ["surg", /جراح/], ["obgyn", /نساء|ولاده/], ["peds", /اطفال/], ["cardio", /قلب/], ["ent", /انف|اذن|حنجره/],
    ["eye", /عيون|رمد/], ["psych", /نفسي/], ["uro", /مسالك|بولي/], ["ortho", /عظام/], ["pt", /علاج طبيعي|طبيعي/], ["diet", /تغذيه/], ["derm", /جلد/], ["family", /اسره/], ["gp", /عام/]];
  const specOf = s => { const x = norm(s); for (const [k, re] of SPEC) if (re.test(x)) return k; return null; };
  function matchAthir(text) {
    const [nm, sp = ""] = String(text).split("|"), full = toks(nm), spec = specOf(sp);
    if (!full.length) return null;
    const scored = docs().map(d => {
      const bt = toks(String(d.name).split(/\s*[–-]\s*/)[0]); let hit = bt.filter(t => full.some(f => near(f, t))).length, n = bt.length, first = bt[0] && near(bt[0], full[0]);
      // قوي = كل كلمات اسم الجدول موجودة في أثير بنفس الحروف (ايهاب المتولي ⊂ ايهاب محمد محمود المتولي)
      let strong = hit === n && bt.every(t => full.includes(t));
      for (const fn of [d.fullName, ...(d.aliases || [])].filter(Boolean)) {   // الاسم الكامل / أسماء ثانية: أثير يكتب أجزاء منه (وائل محمد الهجين ⊂ وائل محمد عبدالله الهجين)
        const ft = toks(fn), fh = full.filter(f => ft.some(t => near(f, t))).length, fx = full.filter(f => ft.includes(f)).length;
        if (ft[0] && near(ft[0], full[0]) && fh >= Math.min(3, full.length, ft.length) && (fh > hit || (fh === hit && !strong))) { hit = fh; n = full.length; first = true; strong = fx === full.length || fx >= 3; }
      }
      // تطابق ضعيف (حرف مختلف أو كلمة ناقصة) مع تخصص مختلف = دكتور ثاني: أشرف عوض أمين (جراحة) ≠ أشرف الأمير (طب أسرة)
      const ds = specOf(d.dep?.name), clash = spec && ds && spec !== ds;
      return [d, hit + (strong ? .5 : 0) + (spec && ds === spec ? .25 : 0), n, first && !(clash && !strong), hit];
    })
      .filter(([, , n, first, hit]) => first && (hit >= 2 || (n === 1 && hit === 1))).sort((a, b) => b[1] - a[1]);
    return scored.length && (scored.length === 1 || scored[0][1] > scored[1][1]) ? scored[0][0] : null;
  }

  /* ---------- حالة الطبيب الحين (نفس منطق صفحة الأطباء) ---------- */
  let nowC = null, nowAt = 0;
  function nowR() {
    if (nowC && Date.now() - nowAt < 1000) return nowC;
    nowAt = Date.now(); return (nowC = nowR0());
  }
  function nowR0() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date()).map(x => [x.type, x.value]));
    return { m: +p.hour * 60 + +p.minute, wd: { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday], iso: `${p.year}-${p.month}-${p.day}` };
  }
  const hm = m => { const h = Math.floor(m / 60) % 24, mi = m % 60; return `${h % 12 || 12}${mi ? ":" + String(mi).padStart(2, "0") : ""}${h < 12 ? "ص" : "م"}`; };
  const shiftsFor = (d, wd) => { const g = (d.alts?.length ? d.alts : d.alt?.days?.length ? [d.alt] : []).find(g => g?.days?.includes(wd)); return g ? g.shifts || [] : d.shifts || []; };
  function active(d, t) {
    if ((d.workdays || []).includes(t.wd)) for (const s of shiftsFor(d, t.wd)) if (s.e > s.s ? (t.m >= s.s && t.m < s.e) : t.m >= s.s) return s;
    const y = (t.wd + 6) % 7; if ((d.workdays || []).includes(y)) for (const s of shiftsFor(d, y)) if (s.e <= s.s && t.m < s.e) return s;
    return null;
  }
  // «بعد ساعة و20 دقيقة»
  const left = mins => { mins = Math.max(1, Math.round(mins)); const h = Math.floor(mins / 60), m = mins % 60;
    const H = h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${h} ساعات` : `${h} ساعة`, M = m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m <= 10 ? `${m} دقائق` : `${m} دقيقة`;
    return h && m ? `${H} و${M}` : h ? H : M; };
  const isoAdd = (iso, n) => { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  // أقرب بداية دوام (اليوم أو الأيام الجاية، ونتخطى أيام الإجازة)
  // (1.13.3) «موجود» بدون وقت: نهاية الشفت الحالي أو الجاي اليوم؛ "done" = خلصت شفتاته اليوم؛ null = ما له دوام اليوم (موجود بس)
  function presentEnd(d, t, a) {
    if (a) return a.e;
    const sh = (d.workdays || []).includes(t.wd) ? shiftsFor(d, t.wd) : [];
    if (!sh.length) return null;
    const nx = sh.filter(x => (x.e > x.s ? x.e : x.e + 1440) > t.m).sort((x, y) => x.s - y.s)[0];
    return nx ? nx.e : "done";
  }
  function nextStart(d, t) {
    for (let i = 0; i < 8; i++) {
      const wd = (t.wd + i) % 7, iso = isoAdd(t.iso, i);
      if (!(d.workdays || []).includes(wd)) continue;
      if ((board.vacations || []).some(v => v.doctorId === d.id && v.start <= iso && (!v.end || v.end >= iso))) continue;
      const st = shiftsFor(d, wd).map(x => x.s).filter(x => i > 0 || x > t.m).sort((a, b) => a - b)[0];
      if (st != null) return { day: i, wd, s: st, mins: i * 1440 + st - t.m };
    }
    return null;
  }
  function whenTxt(n) {
    if (!n) return "خارج الدوام";
    if (n.day === 0) return `دوامه يبدأ ${hm(n.s)}`;   // (1.14.0) بدون عدّ تنازلي
    return `دوامه ${n.day === 1 ? "بكرة" : WD[n.wd]} ${hm(n.s)}`;
  }
  // إجازة جاية خلال أسبوع: عدّ تنازلي بالأيام («إجازة بعد 3 أيام — من السبت 7/11»)
  function soonVac(d) {
    const t = nowR();
    const v = (board.vacations || []).filter(v => v.doctorId === d.id && v.start > t.iso).sort((a, b) => a.start < b.start ? -1 : 1)[0];
    if (!v) return "";
    const days = Math.round((Date.parse(v.start + "T12:00:00Z") - Date.parse(t.iso + "T12:00:00Z")) / 864e5);
    if (days < 1 || days > 7) return "";
    const wd = WD[new Date(v.start + "T12:00:00Z").getUTCDay()], dm = v.start.slice(8, 10) + "/" + v.start.slice(5, 7);
    return `🏖 إجازة ${days === 1 ? "بكرة" : days === 2 ? "بعد يومين" : `بعد ${days} أيام`} — من ${wd} ${dm}${v.end ? " لين " + v.end.slice(8, 10) + "/" + v.end.slice(5, 7) : ""}`;
  }
  function status(d) {
    const t = nowR();
    const vac = (board.vacations || []).find(v => v.doctorId === d.id && v.start <= t.iso && (!v.end || v.end >= t.iso));
    if (vac) { const n = vac.end ? nextStart(d, t) : null; return ["vac", `في إجازة${vac.end ? " لين " + vac.end.split("-").reverse().slice(0, 2).join("/") : ""}${n && n.day > 0 ? " · يرجع " + (n.day === 1 ? "بكرة" : WD[n.wd]) + " " + hm(n.s) : ""}`]; }
    const s = today?.date === t.iso ? today.st?.[d.id] : null, a = active(d, t);
    if (s?.kind === "stop") return ["red", "⛔ وقف استقبال الحالات"];
    if (s?.kind === "absent" && s.off) return ["gray", "خلص دوامه اليوم"];               // دوام اليوم المعدّل خلص (أو طلع بدري)
    if (s?.kind === "absent") return ["red", "غير متواجد اليوم"];
    if (s?.kind === "appt") {                                              // مواعيد فقط + متى يخلص دوامه
      const end = s.until ?? (a ? a.e : null);
      if (s.until != null && t.m >= s.until) return ["gray", "خلص دوامه اليوم"];
      return ["amber", `مواعيد فقط${end != null ? " — لين " + hm(end) : ""}`];
    }
    if (s?.kind === "absent" && s.off) return ["gray", "خلص دوامه اليوم"];
    if (s?.kind === "absent") return ["red", "غير متواجد اليوم"];
    const walkTxt = () => s.apptFrom != null ? (t.m < s.apptFrom ? ` · انتظار لين ${hm(s.apptFrom)}` : " · مواعيد فقط") : "";
    if (s?.kind === "late" && t.m < s.from) return ["amber", `متأخر — يوصل ${hm(s.from)}${s.apptFrom != null ? ` · انتظار لين ${hm(s.apptFrom)}` : ""}`];
    if (s?.kind === "late" && s.apptFrom != null) return [t.m >= s.apptFrom ? "amber" : "green", `✓ متواجد الحين${a ? " — لين " + hm(a.e) : ""}${walkTxt()}`];
    if (s?.kind === "busy") return ["amber", `زحمة${s.count ? " — " + s.count + " بالانتظار" : ""}`];
    // دوام اليوم بس (من القروب): «اليوم من 2م إلى 7م» + «انتظار لين 5م»
    if (s?.kind === "starts" && s.from != null) {
      const end = s.until ?? null;
      if (t.m < s.from) return ["amber", `اليوم يبدأ ${hm(s.from)}`];
      if (end != null && t.m >= end) return ["gray", "خلص دوامه اليوم"];
      const walk = s.apptFrom != null ? (t.m < s.apptFrom ? ` · انتظار لين ${hm(s.apptFrom)}` : " · مواعيد فقط") : "";
      return [s.apptFrom != null && t.m >= s.apptFrom ? "amber" : "green", `✓ متواجد الحين${end != null ? " — لين " + hm(end) : ""}${walk}`];
    }
    if (s?.kind === "appt_at") return ["amber", t.m < s.from ? `انتظار لين ${hm(s.from)} · بعدها مواعيد فقط` : "مواعيد فقط"];
    if (s?.kind === "leaves" && s.until != null) return t.m >= s.until ? ["gray", "خلص دوامه اليوم"] : ["green", `✓ متواجد الحين — اليوم لين ${hm(s.until)}`];
    if ((s?.kind === "free" || s?.kind === "present") && s.until != null) return t.m >= s.until ? ["gray", "خلص دوامه اليوم"] : ["green", `✓ متواجد الحين — لين ${hm(s.until)}`];
    if (s?.kind === "free" || s?.kind === "present") { const e = presentEnd(d, t, a); return e === "done" ? ["gray", "خلص دوامه اليوم"] : ["green", `✓ متواجد الحين${e != null ? " — لين " + hm(e) : ""}`]; }   // (1.13.3) «موجود» بدون «لين» → نهاية شفته من الجدول
    if (a) return ["green", `✓ متواجد الحين — لين ${hm(a.e)}`];
    const n = nextStart(d, t);
    return [n && n.day === 0 && n.mins <= 60 ? "amber" : "gray", whenTxt(n)];
  }

  /* ---------- (1.9.9) خط أحمر على الطبيب اللي ما يستقبل الحين ---------- */
  // إجازة، غير متواجد، وقف استقبال، زحمة، مواعيد فقط، خلص دوامه، اليوم مو من أيامه، أو دوامه يبدأ بعد أكثر من ساعة.
  // يرجّع السبب (أو "" = عادي). الموظف يقدر يختاره عادي — الخط تنبيه بس.
  const dmy = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  function strike(d) {
    const t = nowR();
    const vac = (board.vacations || []).find(v => v.doctorId === d.id && v.start <= t.iso && (!v.end || v.end >= t.iso));
    if (vac) return `إجازة${vac.end ? " لين " + dmy(vac.end) : ""}`;
    const aw = awayToday(d, t); if (aw) return `في فرع ${aw} اليوم`;
    const s = today?.date === t.iso ? today.st?.[d.id] : null, a = active(d, t);
    if (s) {
      if (s.kind === "stop" || (s.kind === "stop_at" && s.from != null && t.m >= s.from)) return "وقف استقبال";
      if (s.kind === "absent") return s.off ? "خلص دوامه اليوم" : "غير متواجد اليوم";
      if (s.kind === "busy") return "زحمة — عنده انتظار";
      if (s.kind === "appt") return s.until != null && t.m >= s.until ? "خلص دوامه اليوم" : "مواعيد فقط";
      if (s.kind === "appt_at" && s.from != null && t.m >= s.from) return "مواعيد فقط";
      if (s.apptFrom != null && t.m >= s.apptFrom) return "مواعيد فقط";
      if (s.kind === "late" && s.from != null && s.from - t.m > 60) return `متأخر — يوصل ${hm(s.from)}`;
      if (s.kind === "starts" && s.from != null) return s.from - t.m > 60 ? `دوامه اليوم يبدأ ${hm(s.from)}` : s.until != null && t.m >= s.until ? "خلص دوامه اليوم" : "";
      if (["leaves", "free", "present"].includes(s.kind) && s.until != null && t.m >= s.until) return "خلص دوامه اليوم";
      if (["free", "present"].includes(s.kind) && s.until == null && presentEnd(d, t, a) === "done") return "خلص دوامه اليوم";
      if (["free", "present", "late", "leaves", "appt_at", "stop_at"].includes(s.kind)) return "";
    }
    if (a) return "";
    if (!(d.workdays || []).includes(t.wd)) return "اليوم مو من أيام دوامه";
    const n = nextStart(d, t);
    if (n && n.day === 0) return n.mins > 60 ? `دوامه يبدأ ${hm(n.s)}` : "";
    return (shiftsFor(d, t.wd) || []).length ? "خلص دوامه اليوم" : "اليوم مو من أيام دوامه";
  }
  // في فرع ثاني اليوم (كل أسبوع أو يوم واحد) — نفس صفحة الأطباء
  function awayToday(d, t) {
    const one = (board.awayDays || []).find(x => x.doctorId === d.id && x.date === t.iso);
    return String(one?.branch || d.away?.[t.wd] || d.away?.[String(t.wd)] || "").replace(/^(فرع|سابا)\s+/, "");
  }
  // متواجد الحين فعلاً: ما عليه خط، ودوامه شغّال الحين (اللي بيبدأ بعد شوي ما ينحسب)
  function hereNow(d) {
    if (strike(d)) return false;
    const t = nowR(), s = today?.date === t.iso ? today.st?.[d.id] : null;
    if (s) {
      if ((s.kind === "starts" || s.kind === "late") && s.from != null) return t.m >= s.from;
      if (["present", "free", "leaves"].includes(s.kind)) return true;
    }
    return !!active(d, t);
  }
  const whyCache = new Map(); let whyKey = "";
  function whyOf(text) {
    const t = nowR(), k = t.iso + t.m + (today?.date || "") + JSON.stringify(today?.st || {}).length + (board?.updatedAt || "");
    if (k !== whyKey) { whyCache.clear(); whyKey = k; }
    if (!whyCache.has(text)) { const d = board ? matchAthir(text) : null; whyCache.set(text, d ? strike(d) : ""); }
    return whyCache.get(text);
  }
  function paint(el, why) {
    if (!el) return;
    if ((el.dataset.sabaWhy || "") === why) return;
    el.dataset.sabaWhy = why;
    const st = el.style;
    if (why) { st.textDecoration = "line-through"; st.textDecorationColor = "#D92D20"; st.textDecorationThickness = "2px"; st.color = "#8A94A6"; el.title = "⛔ " + why; }
    else { st.textDecoration = ""; st.textDecorationColor = ""; st.textDecorationThickness = ""; st.color = ""; if (/^⛔ /.test(el.title || "")) el.title = ""; }
  }
  // الاسم في الخانة بعد ما ينختار (select2 / chosen / select عادي)
  function paintSelected(why) {
    const nx = field.nextElementSibling;
    const shown = nx?.querySelector?.(".select2-selection__rendered, .chosen-single > span") || null;
    paint(shown || field, why);
  }
  // (1.12.2) رقم العيادة جنب كل طبيب في القائمة
  const roomMemo = new Map();
  function roomTag(li, txt) {
    if (roomMemo.board !== board) { roomMemo.clear(); roomMemo.board = board; }
    if (!roomMemo.has(txt)) roomMemo.set(txt, matchAthir(txt));
    const d = roomMemo.get(txt), room = d ? String(d.room || "").trim() : "";
    const label = room ? `🚪 عيادة ${room}` : "";                            // (1.14.0) «(أسنان أطفال)» انشالت بطلب أنس
    let sp = li.querySelector(":scope > .saba-room");
    if ((sp?.textContent || "") === label) return;
    if (!label) { sp?.remove(); return; }
    if (!sp) { sp = document.createElement("span"); sp.className = "saba-room"; sp.style.cssText = "display:inline-block;text-decoration:none;color:#0C1A2B;font-size:11.5px;font-weight:600;margin-inline-start:8px;background:#EDF4FD;border-radius:6px;padding:0 6px"; li.append(sp); }
    sp.textContent = label;
  }
  // القائمة لما تنفتح: كل اسم عليه خط + السبب صغير جنبه
  function paintList() {
    if (!board) return;
    for (const li of document.querySelectorAll(".select2-results__option, .chosen-results li, .select2-results li")) {
      const tag = li.querySelector(":scope > .saba-why"), txt = [...li.childNodes].filter(n => !(n.nodeType === 1 && /saba-(why|room)/.test(n.className || ""))).map(n => n.textContent).join("").trim();
      if (!/\|/.test(txt)) continue;
      roomTag(li, txt);
      const why = whyOf(txt);
      if ((li.dataset.sabaWhy || "") === why && (!why || tag)) continue;
      paint(li, why);
      tag?.remove();
      if (why) { const sp = document.createElement("span"); sp.className = "saba-why"; sp.textContent = "  ⛔ " + why; sp.style.cssText = "display:inline-block;text-decoration:none;color:#B42318;font-size:11.5px;font-weight:600;margin-inline-start:8px;background:#FCEBE9;border-radius:6px;padding:0 6px"; li.append(sp); }
    }
    if (field) for (const o of field.options) { if (!/\|/.test(o.text)) continue; const why = whyOf(o.text.trim()), rm = matchAthir(o.text.trim())?.room; o.style.color = why ? "#B4232A" : ""; o.title = [why ? "⛔ " + why : "", rm ? `عيادة ${rm}` : ""].filter(Boolean).join(" · "); }
  }

  /* ---------- البطاقة جنب خانة الطبيب ---------- */
  function ensureBox() {
    if (host && document.documentElement.contains(host)) return;
    document.getElementById("saba-athir-doc")?.remove();
    host = document.createElement("div"); host.id = "saba-athir-doc";
    try { globalThis.sabaFont?.(); } catch {}                                       // (1.17.0) خط الأداة
    host.style.cssText = "all:initial;position:fixed;z-index:1030;display:none";   // (1.9.9) تحت نوافذ أثير (الطباعة/المعاينة)
    const root = host.attachShadow({ mode: "open" });
    const CSS = `.b{color-scheme:light;--bg:#FFFFFF;--table:#E7ECF1;--ink:#0C1A2B;--mut:#55657A;--mut2:#41566F;--line:#E4E9EF;--edge:#CBD4DE;--faint:#728092;--fill:#0A63CE;--fill2:#0955B2;--acc:#0A63CE;--acc2:#0A56B4;--tint:#EDF4FD;--hov:#F5F8FB;--ok:#0B7048;--okt:#E4F4EC;--dot:#12A06A;--warn:#A34A00;--wt:#FDF1E3;--red:#B42318;--rt:#FCEBE9;--dang:#B42318;--gone:#E6EBF1;--step:#B9C5D2;--paper:none}.b[data-mode=dark]{color-scheme:dark;--bg:#11171E;--table:#080B0F;--ink:#E9EFF5;--mut:#9CAAB9;--mut2:#B3C0CD;--line:#26303B;--edge:#3E4B5A;--faint:#8494A5;--fill:#1C6BD6;--fill2:#2E7BE4;--acc:#72B3FF;--acc2:#8AC1FF;--tint:#182A40;--hov:#18212B;--ok:#62CF9C;--okt:#143227;--dot:#33C28A;--warn:#F3AB6B;--wt:#33230F;--red:#FF9C92;--rt:#3B1C1A;--dang:#C73A2E;--gone:#212B35;--step:#4A596A;--paper:brightness(.92)}
      .b{direction:rtl;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif;background:var(--bg);color:var(--ink);border-radius:14px;padding:11px 16px;box-shadow:0 0 0 1px var(--edge),0 16px 36px -16px rgba(8,18,32,.45);display:grid;gap:4px;min-width:230px;max-width:340px;text-align:right}
      .r1{display:flex;gap:4px 14px;align-items:baseline;font-size:15px;font-weight:600;flex-wrap:wrap}
      .r1 span+span{padding-inline-start:14px;border-inline-start:1px solid var(--edge)}
      .r2{font-size:14px;font-weight:500}.r3{font-size:13px;color:var(--warn);background:var(--wt);border-radius:8px;padding:4px 9px;margin-top:3px}.green{color:var(--ok)}.red{color:var(--red)}.amber,.vac{color:var(--warn)}.gray{color:var(--mut)}
      .no{font-size:13.5px;color:var(--mut)}
      .cash{font-size:13.5px;font-weight:600;color:var(--red);background:var(--rt);border-radius:8px;padding:5px 10px;margin-top:3px}`;
    try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; root.innerHTML = '<div class="b"></div>'; } catch { root.innerHTML = `<style>${CSS}</style><div class="b"></div>`; }
    box = root.querySelector(".b"); globalThis.sabaMode?.(box);
    document.documentElement.append(host);
  }
  // (1.15.0) طبيب ما يقبل التأمين/الخصم الحكومي (من «تعديل طبيب» في صفحة الأطباء) → سطر أحمر آخر البطاقة. اللي يقبلون ما يطلع لهم شي
  const cashLine = d => d.noIns && d.noGov ? "⛔ كاش فقط — لا يقبل التأمين ولا الخصومات الحكومية" : d.noIns ? "⛔ لا يقبل التأمين" : d.noGov ? "⛔ لا يقبل الخصومات الحكومية" : "";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function place() {
    if (!host || host.style.display === "none" || !field) return;
    const vis = field.offsetParent ? field : (field.nextElementSibling?.classList?.contains("select2") || field.nextElementSibling?.className?.includes?.("chosen") ? field.nextElementSibling : field.parentElement);
    const r = (vis || field).getBoundingClientRect();
    if (!r.width) { host.style.display = "none"; return; }
    host.style.visibility = covered(vis || field) ? "hidden" : "visible";
    const w = host.offsetWidth || 260;
    host.style.top = Math.max(4, r.top + r.height / 2 - (host.offsetHeight || 50) / 2) + "px";
    host.style.left = Math.max(4, r.left - w - 12) + "px";               // يسار الخانة (الصفحة عربية)
  }

  // خانة الطبيب: select عنوانها «الطبيب» أو خياراتها «الاسم | التخصص»
  function findField() {
    const sels = [...document.querySelectorAll("select")];
    const byOpts = sels.filter(s => [...s.options].filter(o => /\|/.test(o.text)).length >= 2);
    return byOpts[0] || null;
  }
  function tick() {
    try { availTick(); } catch { /* الصندوق ما يوقف البطاقة */ }
    field = findField();
    if (!field) { if (host) host.style.display = "none"; return; }
    if (!board) load();
    try { paintList(); } catch { /* شكل قائمة غريب — البطاقة تكمل */ }
    const o = field.options[field.selectedIndex], txt = o && o.value && !/اختر/.test(o.text) ? o.text.trim() : "";
    try { paintSelected(txt && board ? whyOf(txt) : ""); } catch {}
    if (!txt) { if (host) host.style.display = "none"; lastSig = ""; return; }
    if (!board) return;
    const t = nowR(), sig = txt + "|" + t.m + "|" + (today?.date || "") + (board?.updatedAt || "");
    if (sig !== lastSig) {
      lastSig = sig; ensureBox();
      const d = matchAthir(txt);
      if (!d) box.innerHTML = `<div class="no">د. ${esc(txt.split("|")[0].trim())} — مو موجود في جدول البوادي</div>`;
      else {
        const fl = board.floorNames?.[d.fl] || FLOOR_DEF[d.fl] || "الدور " + d.fl, [cls, st] = status(d);
        box.innerHTML = `<div class="r1"><span>${esc(fl)}</span>${d.room ? `<span>عيادة ${esc(d.room)}</span>` : ""}${d.ext ? `<span>تحويلة ${esc(d.ext)}</span>` : ""}</div><div class="r2 ${cls}">${esc(st)}</div>${(() => { const sv = soonVac(d); return sv ? `<div class="r3">${esc(sv)}</div>` : ""; })()}${cashLine(d) ? `<div class="cash">${esc(cashLine(d))}</div>` : ""}`;
      }
      host.style.display = "block";
    }
    place();
  }
  /* ---------- (1.9.9) نافذة فوق الصفحة (طباعة، معاينة، رسالة) → البطاقة والصندوق يختفون ---------- */
  const POPUP = ".modal, .bootbox, .swal2-container, .sweet-alert, .ui-dialog, [role=dialog], .fancybox-container, .jconfirm";
  function popupOpen() {
    for (const m of document.querySelectorAll(POPUP)) {
      const r = m.getBoundingClientRect(); if (r.width < innerWidth * .3 || r.height < innerHeight * .3) continue;   // نافذة كبيرة بس (مو المحادثات الصغيرة تحت)
      const cs = getComputedStyle(m); if (cs.display === "none" || cs.visibility === "hidden" || (cs.opacity !== "" && +cs.opacity === 0)) continue;
      return true;
    }
    return false;
  }
  function covered(el) {
    if (popupOpen()) return true;
    if (!el) return false;
    const r = el.getBoundingClientRect(); if (!r.width) return false;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;   // برا الشاشة (سكرول) — مو مغطّى
    const top = document.elementFromPoint(x, y);
    if (!top || el === top || el.contains(top) || top.contains(el)) return false;
    return !top.closest?.(".select2-container, .select2-dropdown, .chosen-container, .chosen-drop, #saba-athir-doc, #saba-athir-avail");
  }
  try { const ps = document.createElement("style"); ps.textContent = "@media print{#saba-athir-doc,#saba-athir-avail{display:none!important}}"; (document.head || document.documentElement).append(ps); } catch {}

  /* ---------- (1.9.9) «المتواجدين الحين» جنب «موعد ☑» في كشف جديد (للمعلومة بس — ما يعبّي شي) ---------- */
  const isExam = () => /[?&]c=exam\b/.test(location.search) && /[?&]a=add\b/.test(location.search);
  const SKIP_DEP = /جلد|طبيعي|تغذي|بيوتي|تجميل/;
  let av = null, avBox = null, avOpen = "", avSig = "", avAnchor = null;
  const short = n => String(n || "").split(/\s*[–-]\s*/)[0].trim();
  // (1.10.1) مكانه: فوق زر «فواتير ملغاة» (سطر عنوان «كشف جديد») — سطر واحد، بعيد عن الأزرار
  function findAnchor() {
    if (avAnchor && document.documentElement.contains(avAnchor) && avAnchor.getBoundingClientRect().width) return avAnchor;
    avAnchor = null;
    for (const el of document.querySelectorAll("a, button, .btn, li, span"))
      if (norm(el.textContent) === "فواتير ملغاه" && el.getBoundingClientRect().width < 260) { avAnchor = el.closest("a, button, .btn") || el; break; }
    return avAnchor;
  }
  const SHORT_DEP = [[/انف|اذن|حنجر/, "الأنف والأذن"], [/نساء|ولاده/, "النساء"], [/مسالك/, "المسالك"], [/اسره|عائل/, "طب الأسرة"], [/طبيب العام|طب عام/, "الطبيب العام"]];
  const depLabel = n => { const k = norm(n); const hit = SHORT_DEP.find(([re]) => re.test(k)); return hit ? hit[1] : short(n); };
  function ensureAv() {
    if (av && document.documentElement.contains(av)) return;
    document.getElementById("saba-athir-avail")?.remove();
    av = document.createElement("div"); av.id = "saba-athir-avail";
    try { globalThis.sabaFont?.(); } catch {}
    av.style.cssText = "all:initial;position:fixed;z-index:1030;display:none";
    const root = av.attachShadow({ mode: "open" });
    const CSS = `.w{color-scheme:light;--bg:#FFFFFF;--table:#E7ECF1;--ink:#0C1A2B;--mut:#55657A;--mut2:#41566F;--line:#E4E9EF;--edge:#CBD4DE;--faint:#728092;--fill:#0A63CE;--fill2:#0955B2;--acc:#0A63CE;--acc2:#0A56B4;--tint:#EDF4FD;--hov:#F5F8FB;--ok:#0B7048;--okt:#E4F4EC;--dot:#12A06A;--warn:#A34A00;--wt:#FDF1E3;--red:#B42318;--rt:#FCEBE9;--dang:#B42318;--gone:#E6EBF1;--step:#B9C5D2;--paper:none}.w[data-mode=dark]{color-scheme:dark;--bg:#11171E;--table:#080B0F;--ink:#E9EFF5;--mut:#9CAAB9;--mut2:#B3C0CD;--line:#26303B;--edge:#3E4B5A;--faint:#8494A5;--fill:#1C6BD6;--fill2:#2E7BE4;--acc:#72B3FF;--acc2:#8AC1FF;--tint:#182A40;--hov:#18212B;--ok:#62CF9C;--okt:#143227;--dot:#33C28A;--warn:#F3AB6B;--wt:#33230F;--red:#FF9C92;--rt:#3B1C1A;--dang:#C73A2E;--gone:#212B35;--step:#4A596A;--paper:brightness(.92)}.w{direction:rtl;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif;text-align:right;position:relative}
      .chips{display:flex;flex-wrap:nowrap;gap:4px;align-items:center;white-space:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding:1px 0}
      .chips::-webkit-scrollbar{display:none}
      .t{font-size:12.5px;font-weight:500;color:var(--mut2);margin-inline-end:3px;flex:none}
      .c{flex:none;font:500 12.5px inherit;font-family:inherit;border:0;box-shadow:inset 0 0 0 1px var(--edge);border-radius:8px;padding:3px 10px;background:var(--bg);color:var(--ink);cursor:pointer}
      .c:hover{background:var(--hov)}.c.on{background:var(--fill);color:#fff;box-shadow:none}
      .list{position:absolute;top:calc(100% + 5px);min-width:240px;max-width:330px;background:var(--bg);border-radius:12px;box-shadow:0 0 0 1px var(--edge),0 16px 36px -16px rgba(8,18,32,.45);padding:4px 13px}
      .r{display:flex;justify-content:space-between;gap:10px;font-size:13.5px;padding:7px 0;border-bottom:1px solid var(--line)}.r:last-child{border:0}
      .r b{font-weight:600;color:var(--ink)}.r span{color:var(--mut);white-space:nowrap;font-variant-numeric:tabular-nums}.r i{font-style:normal;font-weight:600;color:var(--ink)}
      .none{font-size:12.5px;color:var(--mut)}`;
    try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; root.innerHTML = '<div class="w"></div>'; } catch { root.innerHTML = `<style>${CSS}</style><div class="w"></div>`; }
    avBox = root.querySelector(".w"); globalThis.sabaMode?.(avBox);
    avBox.addEventListener("click", e => { const b = e.target.closest?.("[data-dep]"); if (!b) return; avOpen = avOpen === b.dataset.dep ? "" : b.dataset.dep; avSig = ""; availTick(); });
    avBox.addEventListener("wheel", e => { const c = avBox.querySelector(".chips"); if (!c || c.scrollWidth <= c.clientWidth) return; c.scrollLeft += (e.deltaY || e.deltaX); e.preventDefault(); avSig = avSig.replace(/\|L.*$/, ""); placeList(); }, { passive: false });
    document.documentElement.append(av);
  }
  addEventListener("click", e => { if (avOpen && av && !e.composedPath().includes(av)) { avOpen = ""; avSig = ""; availTick(); } }, true);
  // القائمة تحت التخصص المفتوح (داخل حدود الصندوق)
  function placeList() {
    const L = avBox?.querySelector(".list"), b = avBox?.querySelector(".c.on"); if (!L || !b) return;
    const wr = avBox.getBoundingClientRect(), br = b.getBoundingClientRect();
    L.style.right = Math.max(0, Math.min(wr.right - br.right, wr.width - L.offsetWidth)) + "px";
  }
  // (1.21.0) «عيادة 5 · 1025»: التلفون ثابت مع رقم العيادة (board.phones)، ومن ماله عيادة على تلفونه هو
  const telOfDoc = d => String((d.room && board?.phones?.[String(d.room).trim()]) || d.ext || "").trim();
  function availTick() {
    if (!isExam() || !board) { if (av) av.style.display = "none"; return; }
    const a = findAnchor(); if (!a) { if (av) av.style.display = "none"; return; }
    const ar = a.getBoundingClientRect();
    if (!ar.width || covered(null)) { if (av) av.style.display = "none"; return; }
    // المساحة: من طرف «فواتير ملغاة» اليمين لين بداية الصندوق اللي فيه الصفحة (بعد علامتي التصغير/الإغلاق)
    const box = a.closest(".portlet, .panel, .box, .card, .x_panel, .ibox, section") || null, bl = box ? box.getBoundingClientRect().left : 0;
    const leftLimit = Math.max(4, bl + 60), width = Math.min(900, ar.right - leftLimit);
    const H = 24, top = ar.top - H - 8;
    if (width < 180 || top < 2) { if (av) av.style.display = "none"; return; }   // ما فيه مكان → نختفي ولا نغطي الأزرار
    ensureAv();
    const t = nowR(), groups = [];
    for (const dep of board.departments || []) {
      if (SKIP_DEP.test(norm(dep.name)) || dep.floor === "B") continue;
      const here = (dep.doctors || []).map(d => ({ ...d, dep, fl: d.floor || dep.floor })).filter(hereNow);
      if (here.length) groups.push({ id: dep.id || dep.name, name: dep.name, here });
    }
    if (avOpen && !groups.some(g => g.id === avOpen)) avOpen = "";
    const sig = t.m + "|" + avOpen + "|" + groups.map(g => g.id + ":" + g.here.map(d => d.id + (g.id === avOpen ? "/" + (d.room || "") + "/" + telOfDoc(d) : "")).join(",")).join(";");
    if (sig !== avSig) {
      const keep = avBox.querySelector(".chips")?.scrollLeft || 0;
      avSig = sig;
      const open = groups.find(g => g.id === avOpen);
      avBox.innerHTML = `<div class="chips"><span class="t">المتواجدين الحين</span>${groups.length ? groups.map(g => `<button class="c${g.id === avOpen ? " on" : ""}" data-dep="${esc(g.id)}">${esc(depLabel(g.name))}${g.id === avOpen ? " ▾" : ""}</button>`).join("") : '<span class="none">ما فيه أحد متواجد الحين</span>'}</div>`
        + (open ? `<div class="list">${open.here.map(d => `<div class="r"><b>د. ${esc(short(d.name))}</b><span>${[d.room ? "عيادة " + esc(d.room) : "", telOfDoc(d) ? `<i>${esc(telOfDoc(d))}</i>` : ""].filter(Boolean).join(" · ")}</span></div>`).join("")}</div>` : "");
      const c = avBox.querySelector(".chips"); if (c) c.scrollLeft = keep;
    }
    av.style.display = "block";
    avBox.style.width = width + "px";
    av.style.left = (ar.right - width) + "px"; av.style.top = top + "px";
    placeList();
  }

  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const iv = setInterval(() => { if (!alive()) { clearInterval(iv); return; } if (document.visibilityState === "visible") tick(); }, 500);       // select2 ما يطلق change عادي، فنراقب القيمة
  addEventListener("scroll", () => { place(); try { availTick(); } catch {} }, true); addEventListener("resize", () => { place(); try { availTick(); } catch {} });
  setInterval(() => { if ((field || isExam()) && document.visibilityState === "visible") load(); }, 60000);
  // الخلفية تشيك كل 30 ثانية: أي تعديل (من القروب أو صفحة الأطباء أو زر الطبيب) يتحدث في البطاقة على طول بدون ما تعيد اختيار الطبيب
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      const c = area === "local" && ch.sabaBoardCache?.newValue; if (!c || !alive()) return;
      if (c.board?.departments) board = c.board;
      if (c.today !== undefined) today = c.today || null;
      lastSig = ""; tick();
    });
  } catch { /* سياق الإضافة انتهى */ }
})();

// (1.14.0) نشاط الجهاز: أي ضغطة/كتابة/تحريك في أي صفحة → اللوحة تعرف إن الكمبيوتر مستخدم (اللوحات اللي محد يستخدم جهازها توقف قراءاتها)
(() => { let t = 0; const mark = () => { const n = Date.now(); if (n - t < 15000) return; t = n; try { chrome.storage.local.set({ sabaActiveAt: n }); } catch { /* الأداة تحدّثت */ } };
  for (const e of ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"]) addEventListener(e, mark, { capture: true, passive: true }); })();
