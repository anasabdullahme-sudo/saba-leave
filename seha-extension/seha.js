/* ==========================================================================
   موظفين ← صحة : لوحة عائمة داخل منصة صحة تعبّي نموذج الإجازة من طلب سابا
   - ما يضغط "تحقق" ولا "حفظ" أبداً (كل طلب يخصم نقاط) — الموظف يضغطها بنفسه
   - يعبّي الخانات الفاضية بس، وما يكتب فوق شي عدّله الموظف
   ========================================================================== */
(() => {
  if (window.__sabaSeha) return; window.__sabaSeha = true;
  // صحة ممكن تفتح نموذج الإجازة داخل إطار (iframe): اللوحة في الصفحة الرئيسية، والتعبئة تشتغل في كل إطار
  const TOP = window === window.top;
  // بعد التحديث التلقائي النسخة القديمة من السكربت «تنقطع» — نوقفها عشان ما تشتغل نسختين
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const FID = Math.random().toString(36).slice(2, 8);

  // ---------- إعدادات يمكن تعديلها ----------
  // شكل التاريخ في صحة: الخطوة 1 (الهوية والميلاد) بـ "/" ، وبيانات الإجازة (الخطوة 2) بـ "-"
  const DATE_FMT = "YYYY-MM-DD";           // الخطوة 2: 2026-10-14 و 1448-05-03
  const DATE_FMT_STEP1 = "DD/MM/YYYY";     // الخطوة 1: 28/05/1999
  const HIJRI_FILL = false;                // خانات الهجري ما نعبيها (صحة تحسبها من الميلادي)
  const TYPE_LABEL = {                      // نوع الإجازة في صحة لكل نوع طلب في سابا
    sick: "إجازة مرضية اعتيادية",
    companion: "إجازة مرضية اعتيادية/إجازة مرافق",   // (مو «إجازة مرافق» لحالها)
    attendance: "مشهد مراجعة",
  };
  const ID_TYPE = { "1": "مواطن", "2": "مقيم" };

  // ---------- أدوات ----------
  const norm = s => String(s || "")
    .replace(/[ً-ْـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/[ىیئ]/g, "ي").replace(/ک/g, "ك").replace(/ؤ/g, "و").replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[*:：]/g, " ").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
  const fmtDate = (dmy, f = DATE_FMT) => {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || ""); if (!m) return dmy || "";
    return f.replace("DD", m[1]).replace("MM", m[2]).replace("YYYY", m[3]);
  };
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  // بحث يدخل داخل Shadow DOM (بعض صفحات صحة مبنية بمكوّنات معزولة)
  const shadowOf = el => el.shadowRoot || (chrome.dom?.openOrClosedShadowRoot ? (() => { try { return chrome.dom.openOrClosedShadowRoot(el); } catch { return null; } })() : null);
  let shadowHosts = [];
  function deepAll(sel) {
    const out = [], hosts = [];
    const walk = r => {
      out.push(...r.querySelectorAll(sel));
      for (const el of r.querySelectorAll("*")) { if (el.id === "saba-seha-host") continue; const sr = shadowOf(el); if (sr) { hosts.push(el); walk(sr); } }
    };
    walk(document); shadowHosts = hosts;
    return out.filter(el => !el.closest("#saba-seha-host"));
  }
  // النص الظاهر فقط (بدون سكربتات أو عناصر مخفية)
  const deepText = () => deepAll("*").filter(el => !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(el.tagName) && ownText(el) && visible(el)).map(ownText).join(" ");
  const ownText = el => { let t = ""; for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent; return t.trim(); };
  const CONTROL = "input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=button]):not([type=submit]), select, textarea";

  // ---------- التاريخ الهجري (أم القرى — نفس تقويم صحة) ----------
  const HIJRI = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC" });
  function toHijriDmy(dmy) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || ""); if (!m) return "";
    const p = HIJRI.formatToParts(new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)));
    const g = t => (p.find(x => x.type === t) || {}).value || "";
    return `${g("day").padStart(2, "0")}/${g("month").padStart(2, "0")}/${g("year")}`;
  }

  // ---------- خريطة الخانات (عنوان الخانة في صحة ← قيمة من الطلب) ----------
  // كل regex على النص بعد التطبيع: بدون همزات، ة→ه، والشرطة المائلة بدون مسافات
  const G = (k, f) => r => fmtDate(r[k], f);                    // ميلادي
  const H = (k, f) => r => fmtDate(toHijriDmy(r[k]), f);        // هجري
  const startOf = r => r.type === "attendance" ? (r.visitDate || r.leaveStart) : r.leaveStart;
  // تاريخ الدخول/الخروج: لو رفع الطلب بنفس يوم الإجازة أو بعدها → يوم الإجازة نفسه، ولو رفعه قبلها → يوم الرفع
  const dkey = d => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || ""); return m ? +(m[3] + m[2] + m[1]) : 0; };
  // ولو رفعه قبلها بأكثر من يوم → يوم واحد قبل الإجازة (أقصى شي)
  const dayBefore = d => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || ""); if (!m) return d; const x = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1] - 1)); return `${String(x.getUTCDate()).padStart(2, "0")}/${String(x.getUTCMonth() + 1).padStart(2, "0")}/${x.getUTCFullYear()}`; };
  const entryOf = r => { const st = startOf(r), sub = r.submitDate; if (!sub || !dkey(sub)) return st; if (!dkey(st)) return sub; if (dkey(sub) >= dkey(st)) return st; const pre = dayBefore(st); return dkey(sub) >= dkey(pre) ? sub : pre; };
  const notAtt = r => r.type === "attendance", onlyAtt = r => r.type !== "attendance", onlyComp = r => r.type !== "companion";
  const RULES = [
    // الخطوة 1
    { key: "companionId", re: /هويه المرافق|اقامه المرافق/, skipIf: onlyComp },
    { key: "idNumber",    re: /رقم (ال)?هويه|رقم (ال)?اقامه|الهويه\/الاقامه/, not: /^(?!.*المريض).*المرافق/ },
    { key: "dob",         re: /الميلاد\/?\s*ميلادي/, not: /المرافق/, val: G("dob", DATE_FMT_STEP1) },
    { key: "dob",         re: /الميلاد\/?\s*هجري/, not: /المرافق/, val: H("dob", DATE_FMT_STEP1), hijri: true },
    // الخطوة 2 — معلومات مقدم الطلب
    { key: "fileNo",      re: /رقم السجل الطبي|رقم الملف الطبي/ },
    { key: "phone",       re: /(رقم )?(الجوال|الهاتف|المحمول)/, val: (r, el) => {
        const p = String(r.phone || "").replace(/\D/g, "").replace(/^966/, "").replace(/^0/, "");
        const has966 = /966/.test(el.parentElement?.textContent || "") || /966/.test(el.closest("div")?.parentElement?.textContent || "");
        return has966 || el.maxLength === 9 ? p : "0" + p; } },
    // تاريخ الدخول = يوم إرسال المراجع للطلب (احتياط: بداية الإجازة لو الطلب قديم)
    { key: "entryDate",   re: /تاريخ الدخول ميلادي/, val: r => fmtDate(entryOf(r)) },
    { key: "entryDate",   re: /تاريخ الدخول هجري/, val: r => fmtDate(toHijriDmy(entryOf(r))), hijri: true },
    // تاريخ الخروج = نفس تاريخ الدخول دايماً
    { key: "exitDate",    re: /تاريخ الخروج ميلادي/, val: r => fmtDate(entryOf(r)) },
    { key: "exitDate",    re: /تاريخ الخروج هجري/, val: r => fmtDate(toHijriDmy(entryOf(r))), hijri: true },
    { key: "visitDate",   re: /^تاريخ المراجعه ميلادي|تاريخ (الزياره|الحضور)/, val: G("visitDate"), skipIf: onlyAtt },
    { key: "visitDate",   re: /^تاريخ المراجعه هجري/, val: H("visitDate"), hijri: true, skipIf: onlyAtt },
    // (1.9.8) مشهد الحضور: نوع الزيارة = عيادات (الموظف يغيّرها لو احتاج)
    { key: "visitType",   re: /^نوع الزياره/, selectOnly: true, val: () => "عيادات", skipIf: onlyAtt },
    // الخطوة 2 — التوصيات
    { key: "leaveDays",   re: /منحه اجازه( مرضيه)? لمده|(مده|عدد ايام) الاجازه|عدد الايام/, skipIf: notAtt },
    { key: "leaveStart",  re: /^من تاريخ ميلادي|(تاريخ )?(بدايه|بدء) الاجازه/, val: G("leaveStart"), skipIf: notAtt },
    { key: "leaveStart",  re: /^من تاريخ هجري/, val: H("leaveStart"), hijri: true, skipIf: notAtt },
    { key: "leaveEnd",    re: /(تاريخ )?(نهايه|انتهاء) الاجازه/, val: G("leaveEnd"), skipIf: notAtt },
    // المرافق
    { key: "companionName", re: /اسم المرافق/, skipIf: onlyComp },
    { key: "companionDob",  re: /ميلاد المرافق.*ميلادي|ميلاد المرافق$/, val: G("companionDob", DATE_FMT_STEP1), skipIf: onlyComp },
    { key: "companionDob",  re: /ميلاد المرافق.*هجري/, val: H("companionDob", DATE_FMT_STEP1), hijri: true, skipIf: onlyComp },
    { key: "relationship",  re: /صله القرابه|القرابه/, skipIf: onlyComp },
    // نموذج «إجازة مرافق» في صحة: نفس العناوين تتكرر — الأولى للمريض، والثانية (تحت «طبيعة المرافق») للمرافق
    { key: "companionId",   re: /رقم (ال)?هويه|رقم (ال)?اقامه|الهويه\/الاقامه/, not: /المريض/, nth: 1, skipIf: onlyComp },
    { key: "companionDob",  re: /الميلاد\/?\s*ميلادي/, not: /المريض/, nth: 1, val: G("companionDob", DATE_FMT_STEP1), skipIf: onlyComp },
    { key: "companionDob",  re: /الميلاد\/?\s*هجري/, not: /المريض/, nth: 1, val: H("companionDob", DATE_FMT_STEP1), hijri: true, skipIf: onlyComp },
    { key: "relationship",  re: /طبيعه المرافق/, selectOnly: true, skipIf: onlyComp },
    // الصفحة الثانية في «مرضية اعتيادية/مرافق»: قسم المرافقة بعد التوصيات (نفس العناوين مرة ثانية)
    { key: "leaveDays",     re: /مرافقه لمده/, skipIf: onlyComp },
    { key: "leaveStart",    re: /^من تاريخ ميلادي/, nth: 1, val: G("leaveStart"), skipIf: onlyComp },
    { key: "leaveStart",    re: /^من تاريخ هجري/, nth: 1, val: H("leaveStart"), hijri: true, skipIf: onlyComp },
    { key: "phone",         re: /^رقم الجوال/, nth: 1, skipIf: onlyComp, val: (r, el) => {
        const p = String(r.phone || "").replace(/\D/g, "").replace(/^966/, "").replace(/^0/, "");
        const has966 = /966/.test(el.parentElement?.textContent || "") || /966/.test(el.closest("div")?.parentElement?.textContent || "");
        return has966 || el.maxLength === 9 ? p : "0" + p; } },
  ];
  const FIELD_LABELS = {
    idNumber: "رقم الهوية", fileNo: "رقم الملف", dob: "تاريخ الميلاد", patientName: "اسم المريض", patientNameEn: "الاسم بالإنجليزي", phone: "الجوال",
    leaveStart: "بداية الإجازة", entryDate: "تاريخ الدخول", visitType: "نوع الزيارة", entryTime: "وقت الدخول", exitTime: "وقت الخروج", exitDate: "تاريخ الخروج", leaveEnd: "نهاية الإجازة", leaveDays: "عدد الأيام", visitDate: "تاريخ الحضور",
    companionName: "اسم المرافق", companionId: "هوية المرافق", companionDob: "ميلاد المرافق", relationship: "صلة القرابة",
    doctorName: "الطبيب", doctorAr: "الطبيب المرخّص", stampDoctor: "ختم الطبيب", reason: "السبب", nationality: "الجنسية", gender: "الجنس", ref: "رقم الطلب",
  };

  // ---------- إيجاد الخانة من عنوانها ----------
  // أي عنصر فيه نص مباشر (مو بس label) — صحة تحط النجمة والأيقونات داخل العنوان
  const SKIP_TAG = /^(SCRIPT|STYLE|NOSCRIPT|OPTION|SELECT|TEXTAREA|BUTTON|svg|path)$/i;
  function labelCandidates() {
    const out = [];
    for (const el of deepAll("*")) {
      if (SKIP_TAG.test(el.tagName) || el.closest("#saba-seha-host")) continue;
      const own = ownText(el); if (!own) continue;
      if (!visible(el)) continue;
      let t = norm(el.textContent); if (t.length > 60) t = norm(own);
      if (t && t.length <= 60) out.push({ el, t });
    }
    return out;
  }
  // الخانة اللي تحت العنوان مباشرة على الشاشة (أدق طريقة لتصميم صحة: العنوان فوق والخانة تحته)
  function controlBelow(labelEl) {
    const L = labelEl.getBoundingClientRect(); if (!L.width) return null;
    let best = null, bestD = 1e9;
    for (const c of deepAll(CONTROL)) {
      if (c.closest("#saba-seha-host") || !visible(c)) continue;
      const R = c.getBoundingClientRect();
      const dy = R.top - L.bottom;
      if (dy < -6 || dy > 70) continue;
      const overlap = Math.min(L.right, R.right) - Math.max(L.left, R.left);
      if (overlap < Math.min(L.width, R.width) * 0.3) continue;
      const d = dy + Math.abs(R.right - L.right) * 0.05;   // RTL: العنوان على يمين الخانة
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }
  function controlFor(labelEl) {
    if (labelEl.htmlFor) { const c = document.getElementById(labelEl.htmlFor); if (c && c.matches(CONTROL)) return c; }
    const geo = controlBelow(labelEl); if (geo) return geo;
    let node = labelEl;
    for (let i = 0; i < 4 && node; i++) {
      node = node.parentElement; if (!node) break;
      const list = [...node.querySelectorAll(CONTROL)].filter(c => visible(c) && !c.disabled);
      if (!list.length) continue;
      // أول خانة بعد العنوان في ترتيب الصفحة
      const after = list.find(c => labelEl.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
      return after || list[0];
    }
    return null;
  }
  function setValue(el, v) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, v);
    ["input", "change", "keyup", "blur"].forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
  }
  function pickOption(select, text) {
    const want = norm(text);
    const opt = [...select.options].find(o => norm(o.textContent) === want) || [...select.options].find(o => norm(o.textContent).includes(want));
    if (!opt) return false;
    setValue(select, opt.value); return true;
  }
  function clickRadioByText(text) {
    const want = norm(text);
    const RADIO = "input[type=radio], [role=radio], mat-radio-button, .mat-radio-button, .mat-mdc-radio-button, p-radiobutton";
    const cands = deepAll("*")
      .filter(el => ownText(el) && visible(el) && !el.closest("#saba-seha-host"))
      .filter(el => { const t = norm(el.textContent); return t === want || (t.includes(want) && t.length <= want.length + 4); });
    for (const el of cands) {
      let r = el.querySelector("input[type=radio]") || (el.htmlFor && document.getElementById(el.htmlFor))
        || (el.previousElementSibling?.matches?.(RADIO) && el.previousElementSibling)
        || (el.nextElementSibling?.matches?.(RADIO) && el.nextElementSibling)
        || el.closest(RADIO);
      for (let n = el.parentElement, i = 0; !r && n && i < 3; n = n.parentElement, i++) {
        const rs = n.querySelectorAll(RADIO); if (rs.length === 1) r = rs[0]; else if (rs.length > 1) break;
      }
      if (!r) continue;
      const inp = r.matches("input") ? r : r.querySelector("input[type=radio]");
      if (inp?.checked || r.getAttribute("aria-checked") === "true" || /checked/.test(String(r.className))) return true;
      (inp || r).click();
      if (inp && !inp.checked) el.click();
      return true;
    }
    return false;
  }
  // احتياط: خانة عليها placeholder / aria-label يطابق
  function controlByHint(re, not) {
    return deepAll(CONTROL).find(c => {
      if (c.closest("#saba-seha-host") || !visible(c)) return false;
      const h = norm([c.placeholder, c.getAttribute("aria-label"), c.title].filter(Boolean).join(" "));
      return h && re.test(h) && !(not && not.test(h));
    }) || null;
  }

  // ---------- التعبئة ----------
  const filledEls = new WeakSet();
  let lastReport = {};
  // (1.10.4) «تم الرفع» يطلع بس بعد ما تتعبى خانة تاريخ البداية في نموذج الإجازة (مرضية/مرافق: بداية الإجازة، حضور: الدخول/الزيارة)
  //  الهوية والميلاد في صفحة البحث ما تحسب. التعبئة داخل الإطار (iframe) تبلّغ اللوحة لحالها (sabaAutoRep_)
  let filledIds = {};
  const START_KEYS = r => r?.type === "attendance" ? ["entryDate", "visitDate"] : ["leaveStart"];
  const startFilled = () => !!req && START_KEYS(req).some(k => lastReport[k] === "ok" || lastReport[k] === "check");
  const canDone = () => !!req && (startFilled() || !!filledIds[req.id]);
  function markFilled() {
    if (!req || !startFilled() || filledIds[req.id]) return false;
    filledIds[req.id] = Date.now();
    for (const [k, t] of Object.entries(filledIds)) if (Date.now() - t > 3 * 864e5) delete filledIds[k];
    try { chrome.storage.local.set({ sabaFilled2: filledIds }); } catch { /* */ }
    return true;
  }
  const wroteVals = new WeakMap();                                                   // الخانة ← القيمة اللي كتبناها (عشان نعرف لو الموظف غيّرها)
  function fillPass(req, labs, report, hijriPass, explicit) {
    for (const rule of RULES) {
      if (!!rule.hijri !== hijriPass || rule.skipIf?.(req)) continue;
      let c = null;
      if (rule.nth) {                                    // الخانة رقم n من الخانات اللي لها نفس العنوان (بترتيب الصفحة)
        const ctrls = [];
        for (const x of labs) if (rule.re.test(x.t) && !(rule.not && rule.not.test(x.t))) { const cc = controlFor(x.el); if (cc && !ctrls.includes(cc)) ctrls.push(cc); }
        c = ctrls[rule.nth] || null;
      } else {
        const lab = labs.find(x => rule.re.test(x.t) && !(rule.not && rule.not.test(x.t)));
        c = (lab && controlFor(lab.el)) || controlByHint(rule.re, rule.not);
      }
      if (!c || c.disabled) continue;
      if (rule.selectOnly && !(c instanceof HTMLSelectElement)) continue;   // «طبيعة المرافق» قائمة اختيار بس — ما نكتب في خانة نص بالغلط
      const val = rule.val ? rule.val(req, c) : String(req[rule.key] || "");
      if (!val) continue;
      if (c.value) {
        // (1.9.4) الموقع هو الأساس: لو القيمة اللي في الخانة هي اللي كتبناها إحنا والطلب تعدّل في اللوحة → نكتب الجديدة.
        // لو الموظف كتب بيده في صحة ما نلمسها
        const mine = wroteVals.get(c);
        if (mine == null || norm(c.value) !== norm(mine) || norm(mine) === norm(val)) { if (!hijriPass) report[rule.key] = report[rule.key] || "ok"; continue; }
        if (c instanceof HTMLSelectElement) { if (!pickOption(c, val)) continue; } else setValue(c, val);
        wroteVals.set(c, c.value); flash(c); if (!hijriPass) report[rule.key] = norm(c.value) === norm(val) ? "ok" : "check"; continue;
      }
      if (filledEls.has(c) && !explicit) continue;
      if (c instanceof HTMLSelectElement) { if (!pickOption(c, val)) continue; }
      else setValue(c, val);
      filledEls.add(c); wroteVals.set(c, c.value); flash(c);
      if (!hijriPass) report[rule.key] = norm(c.value) === norm(val) ? "ok" : "check";
    }
  }
  // ---------- مراقبة تحديثات صحة: خانة إلزامية جديدة ما نعرفها → تنبيه ----------
  // أول 3 أيام نتعلّم الخانات الموجودة بهدوء، وبعدها أي خانة إلزامية جديدة تطلع تنبيه (مرة وحدة لكل خانة)
  const HANDLED = [/نوع الاجازه/, /نوع الهويه/, /الطبيب|الممارس/, /الجنس|الجنسيه|التشخيص|الملاحظات|سبب/, /وقت (الدخول|الخروج)|فتره الانتظار/];
  let healthAt = 0;
  async function healthCheck() {
    if (Date.now() - healthAt < 15000) return; healthAt = Date.now();
    if (!isFormPage(norm(deepText()))) return;
    const reqLabs = labelCandidates().filter(x => /\*/.test(x.el.textContent || "") && x.t.length > 2 && x.t.length < 45).map(x => x.t);
    const labs = [...new Set(reqLabs)];
    if (!labs.length) return;
    const { sabaKnown: k } = await chrome.storage.local.get("sabaKnown");
    const known = k || { since: Date.now(), list: [] };
    const fresh = labs.filter(t => !known.list.includes(t));
    if (!fresh.length && k) return;
    const learning = Date.now() - known.since < 3 * 86400000;
    const unknown = fresh.filter(t => !RULES.some(r => r.re.test(t)) && !HANDLED.some(re => re.test(t)));
    known.list = [...new Set([...known.list, ...fresh])].slice(-300);
    await chrome.storage.local.set({ sabaKnown: known });
    if (!learning && unknown.length) chrome.storage.local.set({ sabaAlert: { at: Date.now(), labels: unknown.slice(0, 5), url: location.href.slice(0, 120) } });
  }
  // صفحة البحث (فيها زر «إضافة إجازة مرضية») مو النموذج — ما نعبّي فيها شي
  const isSearchPage = t => /بحث عن اجازه مرضيه|نتائج البحث/.test(t);
  const isFormPage = t => !isSearchPage(t) && (/نوع الاجازه/.test(t) || /معلومات مقدم طلب|التوصيات/.test(t));
  function fill(req, { explicit = false } = {}) {
    if (!req || req.dateLock || !isFormPage(norm(deepText()))) return {};
    const report = {};
    // 1) نوع الإجازة
    const typeText = TYPE_LABEL[req.type];
    if (typeText && norm(deepText()).includes("نوع الاجازه")) {
      if (clickRadioByText(typeText)) report.type = "ok";
    }
    // 2) نوع الهوية
    const idt = ID_TYPE[String(req.idNumber || "")[0]];
    if (idt) {
      const lab = labelCandidates().find(x => /^نوع الهويه/.test(x.t));
      if (lab) {
        const c = controlFor(lab.el);
        if (c instanceof HTMLSelectElement) { if (c.value || pickOption(c, idt)) report.idType = "ok"; }
        else if (clickRadioByText(idt)) report.idType = "ok";
      }
    }
    // 3) الميلادي والنصوص بس — الهجري ما نكتبه أبداً (التحويل ممكن يختلف يوم عن صحة، وصحة تحسبه لحالها من الميلادي)
    if (HIJRI_FILL) setTimeout(() => fillPass(req, labelCandidates(), {}, true, explicit), 700);
    fillPass(req, labelCandidates(), report, false, explicit);
    // 4) الطبيب المعالج
    const d = pickDoctor(req, explicit);
    if (d) report.doctorAr = d;
    if (req.type === "attendance") fillTimes(req, explicit);                        // (1.9.8) وقت الدخول/الخروج (نافذة الساعة)
    lastReport = { ...lastReport, ...report };
    if (!TOP) reportUp();
    return report;
  }
  let upSent = "";
  function reportUp() {                                                              // (1.10.4) الإطار → اللوحة: وش اللي تعبّى
    if (!req) return; const v = JSON.stringify(lastReport); if (v === upSent || v === "{}") return; upSent = v;
    try { chrome.storage.local.set({ ["sabaAutoRep_" + FID]: { id: req.id, r: lastReport, at: Date.now() } }); } catch { /* */ }
  }

  // ---------- (1.9.8) وقت الدخول/الخروج في مشهد الحضور ----------
  // خانة صحة «08:59 PM» ما تقبل الكتابة فيها مباشرة: نضغطها فتطلع نافذة (ساعة | دقيقة | AM/PM) → نكتب الساعة ثم الدقيقة ونضبط AM/PM
  const to12 = v => { const m = /^(\d{2}):(\d{2})$/.exec(v || ""); if (!m) return ""; const h = +m[1]; return `${String(h % 12 || 12).padStart(2, "0")}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };
  const sleepMs = ms => new Promise(r => setTimeout(r, ms));
  const timeTried = new Map(), timeWrote = new WeakMap();
  let timeBusy = false;
  async function fillTimes(req, explicit) {
    if (timeBusy) return; timeBusy = true;
    try {
      for (const [key, re] of [["entryTime", /^وقت الدخول/], ["exitTime", /^وقت الخروج/]]) {
        const want = to12(req[key]); if (!want) continue;
        const lab = labelCandidates().find(x => re.test(x.t)), c = lab && controlFor(lab.el); if (!c || c.disabled) continue;
        const has = String(c.value || "").replace(/\s+/g, " ").trim().toUpperCase();
        if (has === want) { lastReport[key] = "ok"; continue; }
        const mine = timeWrote.get(c);
        if (mine && has && has !== mine && !explicit) continue;                    // الموظف غيّره بيده — ما نلمسه
        const tk = req.id + "|" + key + "|" + want;
        if (!explicit && (timeTried.get(tk) || 0) >= 2) continue;                  // جرّبنا مرتين — الباقي على الموظف
        timeTried.set(tk, (timeTried.get(tk) || 0) + 1);
        const ok = await setTimePicker(c, req[key], lab.el);
        timeWrote.set(c, String(c.value || "").replace(/\s+/g, " ").trim().toUpperCase());
        lastReport[key] = ok ? "ok" : "check";
      }
    } catch { /* */ } finally { timeBusy = false; try { updateDots(); } catch {} }
  }
  async function setTimePicker(c, v, labEl) {
    const [H, M] = v.split(":").map(Number), hh = String(H % 12 || 12), mm = String(M).padStart(2, "0"), pm = H >= 12;
    const before = new Set(deepAll("input").filter(visible));
    realClick(c); try { c.focus(); } catch {}
    let pop = [];
    for (let i = 0; i < 8 && pop.length < 2; i++) {
      await sleepMs(150);
      pop = deepAll("input").filter(x => x !== c && visible(x) && !before.has(x) && !x.closest("#saba-seha-host"));
      if (pop.length < 2) { const box = deepAll("ngb-timepicker, .ngb-tp, [class*=timepicker], [class*=time-picker], [class*=timePicker]").find(visible); if (box) pop = [...box.querySelectorAll("input")].filter(visible); }
    }
    if (pop.length < 2) return false;
    pop.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);   // بالترتيب على الشاشة: ساعة | دقيقة
    const typeIn = (el, val) => { try { el.focus(); el.select?.(); } catch {} setValue(el, val); };
    typeIn(pop[0], hh); await sleepMs(120); typeIn(pop[1], mm); await sleepMs(120);
    // AM/PM: زر بجنب الدقايق — نضغطه لو مو على المطلوب
    const r1 = pop[1].getBoundingClientRect();
    const mer = deepAll("button, span, div, a, input").filter(el => visible(el) && !el.closest("#saba-seha-host") && /^(AM|PM)$/i.test(String(el.tagName === "INPUT" ? el.value : ownText(el) || el.textContent).trim()))
      .sort((a, b) => { const d = el => { const r = el.getBoundingClientRect(); return Math.hypot(r.left - r1.left, r.top - r1.top); }; return d(a) - d(b); })[0];
    if (mer) { const cur = /PM/i.test(String(mer.tagName === "INPUT" ? mer.value : mer.textContent)); if (cur !== pm) { realClick(mer); await sleepMs(150); } }
    try { pop[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); } catch {}
    await sleepMs(150);
    ["mousedown", "mouseup", "click"].forEach(t => document.body.dispatchEvent(new MouseEvent(t, { bubbles: true, view: window })));   // نقفل النافذة (ضغطة برا)
    await sleepMs(250);
    const got = String(c.value || "").replace(/\s+/g, " ").trim().toUpperCase();
    return got === to12(v);
  }

  // ---------- الطبيب المعالج ----------
  // (1.9.2) «أبو الفضل» = «ابوالفضل» = «ابو فضل»، و«عبد الرحمن» = «عبدالرحمن»: نوحّد الأسماء المركّبة قبل المقارنة
  const docTokens = s => norm(s).toLowerCase().replace(/\b(dr|doctor)\b\.?|(^|\s)(د|دكتور|دكتوره)(\.|\s|$)/g, " ").replace(/(^|\s)(ال|al|el)[- ]?/g, " ")
    .replace(/(^|\s)(ابو|عبد|ابن|بن|بو)\s+/g, "$1$2").split(/[\s\-\/.]+/).map(t => t.replace(/^(ابو|عبد|ابن|بن|بو)ال(?=..)/, "$1")).filter(t => t.length > 1);
  const doneDocEls = new WeakMap();                                                 // قائمة البحث: نعبّيها مرة وحدة لكل طلب
  // الاسم الأول والاسم المميز هم اللي يحددون الطبيب — «محمد/علي/محمود» لحالها ما تكفي (أمين محمد علي محمود ≠ سحر محمد محمود علي)
  // يرجّع رقم الخيار، أو null لو ما فيه تطابق أكيد (الموظف يختار بنفسه)
  const DOC_COMMON = new Set(["محمد", "احمد", "عبدالله", "عبد", "علي", "حسن", "حسين", "محمود", "ابراهيم", "عبدالرحمن", "خالد", "عمر", "مصطفي", "سيد", "صالح",
    "mohamed", "mohammed", "muhammad", "mohammad", "ahmed", "ahmad", "ali", "abdullah", "abdel", "abdul", "hassan", "hussein", "mahmoud", "ibrahim", "khaled", "khalid", "omar", "mostafa", "mustafa", "saleh"]);
  // (1.9.3) اسم الطبيب في الإجازة إنجليزي (Dr. Magdy Nassif) وقائمة صحة عربي (مجدي نصيف سكلا) → نقارن «هيكل» الاسم بالحروف الساكنة:
  // مجدي = Magdy = mgd ، امجد = Amjad/Amgad = amgd ، نصيف = Nassif = nsf ، كامل = Kamel = kml (الحرف الأول لو حرف علة نحطه a عشان امجد ≠ مجدي)
  const AR_SK = { "ب": "b", "ت": "t", "ط": "t", "ث": "s", "ج": "g", "ح": "h", "ه": "h", "ة": "h", "خ": "k", "د": "d", "ض": "d", "ذ": "z", "ز": "z", "ظ": "z", "ر": "r", "س": "s", "ص": "s", "ش": "s",
    "غ": "g", "ف": "f", "ق": "k", "ك": "k", "ل": "l", "م": "m", "ن": "n" };
  function skel(tok) {
    let t = String(tok || "").toLowerCase(), lead = "";
    if (/[a-z]/.test(t)) {
      t = t.replace(/^(abou|abo)(?=.)/, "abu").replace(/^(abd|abu|bin|ibn)[-]?(el|al|ul|ol)(?=..)/, "$1");
      lead = /^[aeiou]/.test(t) ? "a" : "";
      t = t.replace(/kh/g, "k").replace(/sh/g, "s").replace(/gh/g, "g").replace(/ph/g, "f").replace(/th/g, "s").replace(/ch/g, "s")
        .replace(/[aeiouyw]/g, "").replace(/[cq]/g, "k").replace(/j/g, "g").replace(/x/g, "ks").replace(/v/g, "f").replace(/[^a-z]/g, "");
    } else {
      lead = /^[اأإآعء]/.test(t) ? "a" : "";
      t = [...t].map(c => AR_SK[c] ?? "").join("");
    }
    return lead + t.replace(/(.)\1+/g, "$1");
  }
  const SK_COMMON = new Set(["mhmd", "ahmd", "abdlh", "ab", "abd", "al", "hsn", "mhmd", "abrhm", "abdrhmn", "kld", "amr", "mstf", "sd", "slh"]);
  // كلمات الاسم: العربي نفس docTokens، والإنجليزي: نشيل Dr و al-/el- (بس من الكلمات الطويلة: Alwareeth → wareeth، و Aliya تظل Aliya)
  const skTokens = n => /[a-z]/i.test(n)
    ? String(n).toLowerCase().replace(/\b(dr|doctor|prof|consultant|specialist)\b\.?/g, " ")
      .replace(/\b(abu|abou|abo)\b/g, "abu").replace(/\b(abu|abd|bin|ibn)[\s-]+(?:(el|al|ul)[\s-]+)?(?=[a-z])/g, "$1")   // Abu El Kheir = Abukheir ، Abdel Hamid = Abdhamid
      .split(/[\s\-\/.,]+/).filter(t => t.length > 1).map(t => t.length >= 6 ? t.replace(/^(al|el)(?=...)/, "") : t)
    : docTokens(n);
  function bestDoctorOptionSk(names, opts) {                                       // نفس قواعد المطابقة بس على «الهيكل»
    const lists = names.map(n => skTokens(n).map(skel)).filter(l => l.length >= 2 && l[0].length >= 2);   // لازم اسم أول + اسم ثاني
    if (!lists.length) return null;
    const firsts = new Set(lists.map(l => l[0])), want = new Set(lists.flat().filter(x => x.length >= 2));
    for (const l of lists) for (let i = 0; i < l.length - 1; i++) want.add(l[i] + l[i + 1]);
    let best = null, bestScore = 0, second = 0;
    opts.forEach((txt, idx) => {
      const ot = skTokens(txt).map(skel).filter(x => x.length >= 2); if (!ot.length) return;
      const otAll = new Set(ot); for (let i = 0; i < ot.length - 1; i++) otAll.add(ot[i] + ot[i + 1]);
      const hits = [...want].filter(t => otAll.has(t));
      const f = firsts.has(ot[0]) ? (SK_COMMON.has(ot[0]) ? 1 : 3) : 0;
      const rare = hits.filter(t => !SK_COMMON.has(t) && t.length >= 3 && t !== ot[0]).length;
      const common = hits.filter(t => SK_COMMON.has(t) && t !== ot[0]).length;
      if (f < 3 && !rare) return;
      const sc = f + rare * 2 + common * 0.5;
      if (sc > bestScore) { second = bestScore; best = idx; bestScore = sc; } else if (sc > second) second = sc;
    });
    return best != null && bestScore >= 3 && bestScore - second >= 1.5 ? best : null;   // أشد من المطابقة العادية (فرق أكبر عن ثاني أقرب اسم)
  }
  function bestDoctorOption(names, opts) {
    const direct = bestDoctorOption0(names, opts);
    if (direct != null) return direct;
    const sk = bestDoctorOptionSk(names, opts);
    if (sk != null) return sk;
    // (1.9.5) احتياط 1.8.8: اسم مميز (مو شائع، 4 حروف+) موجود في خيار واحد بس → هو الطبيب
    const rare = [...new Set(names.flatMap(docTokens))].filter(t => t.length >= 4 && !DOC_COMMON.has(t));
    const toks = opts.map(o => docTokens(o));
    for (const t of rare) { const hits = toks.map((ot, i) => ot.includes(t) ? i : -1).filter(i => i >= 0); if (hits.length === 1) return hits[0]; }
    // (1.9.6) اسم واحد بس («Dr. Hayam» / «د. هيام») والاسم الأول مو شائع → لو خيار واحد بس يبدأ فيه (بالهيكل عشان الإنجليزي) هو الطبيب
    const singles = [...new Set(names.map(n => skTokens(n)).filter(l => l.length === 1 && !DOC_COMMON.has(l[0])).map(l => skel(l[0])))].filter(k => k.length >= 2 && !SK_COMMON.has(k));
    for (const k of singles) { const hits = opts.map((o, i) => skel(skTokens(o)[0] || "") === k ? i : -1).filter(i => i >= 0); if (hits.length === 1) return hits[0]; }
    return null;
  }
  function bestDoctorOption0(names, opts) {
    const lists = names.map(docTokens).filter(l => l.length);
    const firsts = new Set(lists.map(l => l[0]));
    const want = new Set(lists.flat());
    for (const l of lists) for (let i = 0; i < l.length - 1; i++) want.add(l[i] + l[i + 1]);   // «محمد علي» = «محمدعلي»
    let best = null, bestScore = 0, second = 0;
    opts.forEach((txt, idx) => {
      const ot = docTokens(txt); if (!ot.length) return;
      const otAll = new Set(ot); for (let i = 0; i < ot.length - 1; i++) otAll.add(ot[i] + ot[i + 1]);
      const hits = [...want].filter(t => otAll.has(t));
      const f = firsts.has(ot[0]) ? (DOC_COMMON.has(ot[0]) ? 1 : 3) : 0;            // الاسم الأول نفسه
      const rare = hits.filter(t => !DOC_COMMON.has(t) && t.length >= 3 && t !== ot[0]).length;
      const common = hits.filter(t => DOC_COMMON.has(t) && t !== ot[0]).length;
      if (f < 3 && !rare) return;                                                   // ما فيه اسم أول مميز ولا اسم عائلة مميز = مو هو
      const sc = f + rare * 2 + common * 0.5;
      if (sc > bestScore) { second = bestScore; best = idx; bestScore = sc; } else if (sc > second) second = sc;
    });
    return best != null && bestScore >= 2.5 && bestScore - second >= 1 ? best : null;
  }
  // (1.9.7) اسم كل طبيب في صحة (من قوائم الممارسين لكل فرع — 7/11): [اسم صحة، [أسماءه عندنا: الجدول/الأسماء الثانية/الإنجليزي]]
  // نعرف الطبيب من أسماءه عندنا، وبعدين نختار خيار صحة اللي فيه اسمه الكامل — كذا «أحمد إبراهيم أبو الفضل» ما يروح لـ«احمد ابراهيم الجزيري»
  // أبو الفضل ما عنده ترخيص → إجازاته باسم د. عادل احمد الوداني
  const SEHA_DOCS = [["مجدي نصيف سكلا", ["مجدي نصيف", "مجدي نصيف سكلا", "Magdy Nassif", "Magdy Nasif"]], ["ساره فؤاد الشوربجي الجارحي", ["سارة الجارحي", "ساره فؤاد الشوربجي الجارحي", "سارة الشوربجي", "Sara Elgarhi", "Sara Elshorbagy", "Sara Fouad"]], ["اشرف محمد السنجيدي", ["أشرف السنجيدي", "اشرف محمد السنجيدي", "Ashraf Elsengedy", "Ashraf Sengedy"]], ["اكرامي عبدالسلام الشرقاوي", ["أكرامي الشرقاوي", "اكرامي عبدالسلام الشرقاوي", "إكرامي الشرقاوي", "Ekramy Elsharkawy", "Ikramy Elsharkawy"]], ["حسين عبد الحميد حسن", ["حسين عبدالحميد", "حسين عبد الحميد حسن", "حسن عبدالحميد حسن", "Hussein Abdelhamid"]], ["اسامة يوسف ربيع", ["أسامة يوسف", "اسامة يوسف ربيع", "Osama Youssef", "Osama Yousef"]], ["نشوى عبد الكافي السقا", ["نشوى السقا", "نشوى عبد الكافي السقا", "Nashwa Elsakka", "Nashwa Sakka"]], ["امجد حامد محمد", ["أمجد كامل", "امجد حامد محمد", "Amgad Kamel", "Amjad Kamel", "Amgad Hamed"]], ["رشا الوزيرى على", ["رشا الوزيري", "رشا الوزيرى على", "رشا الوزيري محمد", "Rasha Elwaziry"]], ["عبدالحليم قطب قطب", ["عبدالحليم قطب", "عبدالحليم قطب قطب", "Abdelhalim Kotb"]], ["نرمين ابراهيم البشبيشي", ["نيرمين البشبيشي", "نرمين ابراهيم البشبيشي", "Nermeen Elbeshbishy", "Nermin Beshbishy"]], ["هيام محمد حلمي", ["هيام حلمي", "هيام محمد حلمي", "Hayam Helmy", "Hayam Hilmy"]], ["ولاء عبد الستار منصور", ["ولاء منصور", "ولاء عبد الستار منصور", "Walaa Mansour"]], ["احمد اسماعيل كشاف", ["أحمد كشاف", "احمد اسماعيل كشاف", "Ahmed Kashaf"]], ["شريف فتحي الأتربي", ["شريف الأتربي", "شريف فتحي الأتربي", "Sherif Elatreby"]], ["محمد محمد والي", ["محمد والي", "محمد محمد والي", "Mohamed Wali", "Mohamed Waly"]], ["كريم احمد شديد", ["كريم شديد", "كريم احمد شديد", "Karim Shedid", "Kareem Shadid"]], ["احمد عبد الحميد محمد", ["أحمد معتوق", "احمد عبد الحميد محمد", "Ahmed Maatouk", "Ahmed Matouk"]], ["منال نعيم دويدار", ["منال دويدار", "منال نعيم دويدار", "Manal Dowidar"]], ["الهام جمال الدين ابراهيم شاهين", ["إلهام شاهين", "الهام جمال الدين ابراهيم شاهين", "Elham Shaheen"]], ["رامى زين العابدين الكيلانى", ["رامي الكيلاني", "رامى زين العابدين الكيلانى", "Rami Elkilany", "Ramy Kilany"]], ["عليا ابراهيم احمد الوريث", ["علياء الوريث", "عليا ابراهيم احمد الوريث", "علياء الورع", "Alyaa Alwareeth"]], ["ندى محمد التركي", ["ندى الخميسي", "ندى محمد التركي", "Nada Elkhamisy", "Nada Elturki"]], ["عادل احمد الوداني", ["أحمد إبراهيم أبو الفضل", "أحمد أبو الفضل", "أحمد خالد إبراهيم", "Ahmed Abu Elfadl", "Ahmed Abo Elfadl", "Ahmed Khaled Ibrahim"]], ["وجدان ناصر باجبع", ["وجدان باجبع", "وجدان ناصر باجبع", "Wejdan Bajubaa"]], ["رائد شعبان على", ["رائد شعبان", "رائد شعبان على", "Raed Shaaban", "Raed Shaban"]], ["وائل محمد الهجين", ["وائل الهجين", "وائل محمد الهجين", "Wael Elhegeen"]], ["مجد معيوف العدواني", ["مجد العدواني", "مجد معيوف العدواني", "Majd Aladwani"]], ["خالد سعد علام", ["خالد علام", "خالد سعد علام", "Khaled Allam"]], ["محمد خالد يونس", ["محمد خالد يونس", "محمد خالد يونس", "Mohamed Khaled Younis"]], ["عمرو عبدالله ابوالخير", ["عمرو أبو الخير", "عمرو عبدالله ابوالخير", "Amr Abolkheir", "Amr Abu Elkheir"]], ["ايهاب محمد محمود المتولي", ["إيهاب المتولي", "ايهاب محمد محمود المتولي", "Ehab Elmetwally"]], ["عبدالصمد انور العشيري", ["عبدالصمد العشيري", "عبدالصمد انور العشيري", "Abdelsamad Elashiry"]], ["سحر محمد محمود علي", ["سحر محمد", "سحر محمد محمود علي", "Sahar Mohamed"]], ["حسام الدين محمد محمد", ["حسام الدين محمد", "حسام الدين محمد محمد", "حسام الدين حميد", "Hossam Eldin Mohamed", "Hussam Aldin Hameed"]], ["اسرار احمد احمد", ["أسرار أحمد", "اسرار احمد احمد", "Asrar Ahmed"]], ["هبه عادل باخريبه", ["هبة باخريبة", "هبه عادل باخريبه", "Heba Bakhuraiba"]], ["رشا محمود الفيشاوي", ["رشا الفيشاوي", "رشا محمود الفيشاوي", "Rasha Elfishawy"]], ["ايمان جمال منصور", ["إيمان منصور", "ايمان جمال منصور", "Eman Mansour", "Iman Mansour"]], ["اشرف عبدالقيوم امير", ["اشرف الامير", "اشرف عبدالقيوم امير", "Ashraf Elamir", "Ashraf Amir"]], ["امين محمدعلي محمود", ["أمين محمد علي محمود", "امين محمدعلي محمود", "أمين كيماوي", "Amin Kemawi", "Amin Mohamed Ali Mahmoud"]], ["محمد عبدالله السقاف", ["محمد السقاف", "محمد عبدالله السقاف", "Mohamed Alsaqqaf", "Mohammed Assaggaf"]], ["نوره عبدالعزيز المغربي", ["نورة اليامي", "نوره عبدالعزيز المغربي", "Noura Alyami", "Noura Elmaghrabi"]], ["امينه صدقي الحلواني", ["أمينة الحلواني", "امينه صدقي الحلواني", "Amina Elhalawany"]]];
  function nameScore(names, txt) {                                                  // نفس قواعد المطابقة (عربي مباشر + هيكل للإنجليزي) → درجة
    let best = 0;
    for (const [tok, skl, COMMON] of [[docTokens, x => x, DOC_COMMON], [skTokens, skel, SK_COMMON]]) {
      const ot = tok(txt).map(skl).filter(x => x.length >= 2); if (!ot.length) continue;
      const otAll = new Set(ot); for (let i = 0; i < ot.length - 1; i++) otAll.add(ot[i] + ot[i + 1]);
      for (const n of names) {
        const l = tok(n).map(skl).filter(x => x.length >= 2); if (!l.length) continue;
        const want = new Set(l); for (let i = 0; i < l.length - 1; i++) want.add(l[i] + l[i + 1]);
        const hits = [...want].filter(t => otAll.has(t));
        const f = l[0] === ot[0] ? (COMMON.has(ot[0]) ? 1 : 3) : 0;
        const rare = hits.filter(t => !COMMON.has(t) && t.length >= 3 && t !== ot[0]).length;
        const common = hits.filter(t => COMMON.has(t) && t !== ot[0]).length;
        if (f < 3 && !rare) continue;
        best = Math.max(best, f + rare * 2 + common * 0.5);
      }
    }
    return best;
  }
  // الطبيب عندنا → اسمه في صحة (أو null لو مو أكيد)
  function sehaTarget(req, names) {
    if (req.doctorSeha) return req.doctorSeha;
    const sc = SEHA_DOCS.map(([seha, keys]) => [seha, Math.max(...keys.map(k => nameScore(names, k)))]).sort((a, b) => b[1] - a[1]);
    return sc[0] && sc[0][1] >= 3 && sc[0][1] - (sc[1]?.[1] || 0) >= 1.5 ? sc[0][0] : null;
  }
  // خيار صحة اللي فيه كل أجزاء الاسم (ى = ي، أبو الخير = ابوالخير) — لو واحد بس
  function optForSeha(seha, texts) {
    const want = docTokens(seha);
    const full = texts.map((t, i) => [i, docTokens(t)]).filter(([, ot]) => want.every(w => ot.includes(w)));
    if (full.length === 1) return full[0][0];
    return bestDoctorOption0([seha], texts);
  }
  // (1.9.2) «تعلّم»: لو الأداة ما عرفت الطبيب واختاره الموظف بيده، نحفظ اختياره ونستخدمه المرة الجاية —
  // في chrome.storage.sync: يوصل لكل أجهزة الاستقبال (نفس حساب جوجل) بدون قاعدة البيانات
  let docLearn = {};
  const docKey = req => norm(req.doctorAr || req.doctorName || "").replace(/\s+/g, " ");
  try { chrome.storage.sync.get("sabaDocMap", d => { docLearn = d?.sabaDocMap || {}; }); chrome.storage.onChanged.addListener((ch, area) => { if (area === "sync" && ch.sabaDocMap) docLearn = ch.sabaDocMap.newValue || {}; }); } catch {}
  function learnDoctor(req, optText) {
    const k = docKey(req), v = norm(optText || "").trim(); if (!k || !v || v.length < 4 || docLearn[k] === v) return;
    docLearn = { ...docLearn, [k]: v };
    const keys = Object.keys(docLearn); if (keys.length > 300) delete docLearn[keys[0]];
    try { chrome.storage.sync.set({ sabaDocMap: docLearn }); } catch {}
  }
  const learnedIdx = (req, opts) => { const v = docLearn[docKey(req)]; if (!v) return null; const i = opts.findIndex(t => norm(t).trim() === v); return i >= 0 ? i : null; };
  const docMiss = (req, opts, seha) => { try { chrome.storage.local.set({ sabaDocMiss: { at: Date.now(), names: [req.doctorAr, req.doctorEn, req.stampDoctor, req.doctorName].filter(Boolean), seha: seha || "", opts: opts.slice(0, 60) } }); } catch {} };
  function doctorBox() {
    const lab = labelCandidates().find(x => /^(اسم\s+)?(الطبيب|الممارس)(\s+الصحي)?(\s+المعالج)?(\s|$)/.test(x.t) && !/ترخيص|رقم/.test(x.t));
    if (!lab) return null;
    let box = lab.el;
    for (let i = 0; i < 4 && box; i++) { box = box.parentElement; if (box?.querySelector("select, [role=combobox], .ng-select, .select2, .mat-select, input")) break; }
    return box || null;
  }
  // الموظف اختار الطبيب بيده → نتعلّم (بس ضغطاته الحقيقية، مو تعبئتنا)
  addEventListener("change", e => { if (!e.isTrusted || !req || !(e.target instanceof HTMLSelectElement)) return; const box = doctorBox(); if (box?.contains(e.target) && e.target.selectedIndex > 0) learnDoctor(req, e.target.options[e.target.selectedIndex].textContent); }, true);
  addEventListener("click", e => { if (!e.isTrusted || !req) return; const o = e.target.closest?.(".ng-option, .select2-results__option, [role=option], .mat-option, mat-option"); if (o && doneDocEls.get(doctorBox() || {}) === req.id) learnDoctor(req, o.textContent); }, true);
  const visibleOpts = () => deepAll(".ng-option, .select2-results__option, [role=option], .mat-option, mat-option").filter(o => visible(o) && !o.closest("#saba-seha-host") && !/aria-disabled="true"/.test(o.outerHTML.slice(0, 200)));
  function pickDoctor(req, explicit) {
    // الختم يختلف عن المطبوع → طبيب الختم أول (اللوحة تحطه في doctorName)
    const names = [req.doctorAr, req.doctorEn, req.stampDoctor, req.doctorName].filter(Boolean);
    if (!names.length) return "";
    const seha = sehaTarget(req, names);
    const choose = texts => seha ? optForSeha(seha, texts) ?? learnedIdx(req, texts) : learnedIdx(req, texts) ?? bestDoctorOption(names, texts);   // نعرف اسمه في صحة → ما نخمّن بأسماء ثانية
    const box = doctorBox(); if (!box) return "";
    const sel = box.querySelector("select");
    if (sel && !sel.disabled) {
      const ours = sel.value && wroteVals.get(sel) === sel.value;                   // (1.9.4) الطبيب اللي اخترناه إحنا — لو تعدّل في اللوحة نغيّره
      if (sel.value && sel.selectedIndex > 0 && !ours) return "ok";
      const opts = [...sel.options].filter(o => o.value), texts = opts.map(o => o.textContent);
      if (!opts.length) return "check";                                             // القائمة لسى ما تحمّلت — نعيد مع التحديث الجاي
      const best = choose(texts);
      if (best != null) { if (sel.value !== opts[best].value) { setValue(sel, opts[best].value); flash(sel); } wroteVals.set(sel, sel.value); return "ok"; }
      if (ours) return "ok";
      docMiss(req, texts, seha); return "check";
    }
    // (1.9.2) قائمة بحث (مو select): نفتحها ونكتب اسم الطبيب، ولو طلع خيار أكيد نختاره لحالنا — مرة وحدة لكل طلب
    if (doneDocEls.get(box) === req.id) return "check";
    doneDocEls.set(box, req.id);
    const opener = box.querySelector(".ng-select-container, .select2-selection, [role=combobox], .mat-select-trigger, .dropdown-toggle") || box.querySelector("input");
    opener?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); opener?.click();
    setTimeout(() => {
      const inp = box.querySelector("input[type=text], input:not([type])") || document.querySelector(".select2-search__field, .ng-dropdown-panel input");
      const learned = docLearn[docKey(req)];
      const first = seha ? norm(seha).split(" ").slice(0, 2).join(" ") : learned ? learned.split(" ").slice(0, 3).join(" ") : docTokens(req.doctorAr || names[0]).slice(0, 2).join(" ");
      if (inp && first) setValue(inp, first);
      let n = 0;
      const tick = () => {                                                          // نستنى الخيارات تطلع (لين 4 ثواني)
        const os = visibleOpts(), texts = os.map(o => o.textContent);
        if (os.length) {
          const best = choose(texts);
          if (best != null) { os[best].dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); os[best].click(); lastReport = { ...lastReport, doctorAr: "ok" }; updateDots?.(); return; }
          if (n > 4) { docMiss(req, texts, seha); return; }
        }
        if (++n < 16) setTimeout(tick, 250);
      };
      setTimeout(tick, 300);
    }, 250);
    return "check";
  }
  function flash(el) {
    const o = el.style.outline, s = el.style.boxShadow;
    el.style.outline = "2px solid #00A6E2"; el.style.boxShadow = "0 0 0 4px rgba(0,166,226,.18)";
    setTimeout(() => { el.style.outline = o; el.style.boxShadow = s; }, 1600);
  }

  // ---------- الحساب الصحيح في صحة ----------
  function currentAccountText() {
    return [...document.querySelectorAll("body *")]
      .filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host"))
      .map(el => ({ el, r: el.getBoundingClientRect(), t: el.textContent.trim() }))
      .filter(x => x.r.top >= 0 && x.r.top < 110 && x.t.length < 120 && /مجمع|شركة|عيادات/.test(x.t) && !/منشأة|منشاه/.test(x.t) && !/منشأة/.test(x.el.parentElement?.textContent || ""))
      .map(x => x.t).join(" | ");
  }
  function accountState(req) {
    const acc = req?.account; if (!acc) return { state: "unknown" };
    const onPicker = /حسابات صحة طبي/.test(document.body.innerText);
    if (onPicker) return { state: "picker" };
    const cur = currentAccountText();
    if (!cur) return { state: "unknown" };
    return { state: norm(cur).includes(norm(acc.key)) ? "ok" : "wrong", cur };
  }
  // (1.15.0) الأداة «نايمة» لين تسجّل دخول صحتي وتدخل حساب فرع — قبلها ما تعبّي ولا تضغط ولا تبدّل الحساب
  // (كانت تعبّي في صفحة الدخول وتلخبطها وتضطر تسجّل دخول أكثر من مرة)
  let gateFrame = true;                                                    // الإطارات الداخلية تاخذ الحالة من الصفحة الرئيسية
  function gateOk() {
    if (!TOP) return gateFrame;
    if (/Account\/Login|login/i.test(location.hash + location.pathname)) return false;
    const t = document.body?.innerText || "";
    if (/حسابات صحة طبي|تسجيل الدخول|كلمة المرور|رمز التحقق/.test(t) && !currentAccountText()) return false;
    return !!currentAccountText();
  }
  let lastGate = null;
  function gateCheck() {
    if (!TOP) return;
    const g = gateOk(); if (g === lastGate) return g;
    lastGate = g;
    try { chrome.storage.local.set({ sabaGate: { ok: g, at: Date.now() } }); } catch { /* */ }
    render();
    if (g && req && auto && fillActive()) setTimeout(() => { fill(req); updateDots(); openAddForm(); }, 600);   // دخلت الحين → نبدأ
    return g;
  }
  if (!TOP) { try { chrome.storage.local.get("sabaGate", d => { if (d?.sabaGate && Date.now() - d.sabaGate.at < 12 * 3600e3) gateFrame = d.sabaGate.ok !== false; }); chrome.storage.onChanged.addListener((ch, a) => { if (a === "local" && ch.sabaGate?.newValue) gateFrame = ch.sabaGate.newValue.ok !== false; }); } catch { /* */ } }
  const GATE_TXT = "🔒 سجّل دخول صحتي واختر الفرع — أبدأ بعدها";
  // ---------- تبديل الحساب تلقائياً من قائمة المنشآت (أعلى الصفحة) ----------
  const accLabel = acc => `${acc.key} — ${acc.role}`;
  function accountItems() {
    return deepAll("*").filter(el => visible(el) && /^منشا(ه|ة)/.test(norm(ownText(el))))
      .map(el => { const box = el.closest("a, li, button, [role=menuitem], .dropdown-item") || el.parentElement?.parentElement || el; return { el, box, t: norm(box.textContent) }; });
  }
  function pickAccountItem(acc) {
    const key = norm(acc.key), want = norm(acc.role);
    const items = accountItems().filter(x => x.t.includes(key));
    return items.find(x => x.t.includes(want)) || items.find(x => /اجازات المرضيه/.test(x.t) && /مدخل/.test(x.t)) || items.find(x => /اجازات المرضيه/.test(x.t)) || null;
  }
  let swRef = "", swTries = 0, swNext = 0;
  async function switchAccount(force) {
    const acc = req?.account; if (!TOP || !acc || !gateOk()) return;
    if (swRef !== req.ref) { swRef = req.ref; swTries = 0; swNext = 0; }
    if (!force && (swTries >= 1 || Date.now() < swNext)) return;
    swTries++; swNext = Date.now() + 5000;
    // التبديل التلقائي مرة وحدة بس لكل طلب — لو بدّلت أنت بعدها لعيادة ثانية ما نرجّعك
    if (!force) { const { sabaSwFor } = await chrome.storage.local.get("sabaSwFor"); if (sabaSwFor === req.ref) return; }
    await chrome.storage.local.set({ sabaSwFor: req.ref });
    const wait = ms => new Promise(r => setTimeout(r, ms));
    let item = pickAccountItem(acc);
    if (!item) {   // نفتح قائمة الحسابات (اسم المنشأة فوق)
      const head = [...document.querySelectorAll("body *")].filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host") && visible(el))
        .find(el => { const r = el.getBoundingClientRect(); const t = el.textContent.trim(); return r.top >= 0 && r.top < 110 && /مجمع|شركة|عيادات/.test(t) && !/منشأة/.test(t); });
      if (!head) return;
      realClick(head);
      for (let i = 0; i < 12 && !item; i++) { await wait(250); item = pickAccountItem(acc); }
    }
    if (!item) { toastLocal(`ما لقيت حساب «${accLabel(acc)}» في قائمتك — بدّله يدوياً`); return; }
    if (req?.account !== acc) return;                                            // انقفل الطلب أثناء البحث
    toastLocal(`أبدّل الحساب إلى: ${accLabel(acc)}`);
    try { item.box.scrollIntoView({ block: "nearest" }); } catch {}   // القائمة فيها تمرير
    await wait(150);
    realClick(item.el);
    navUntil = Date.now() + 120000;
  }
  function highlightPicker(req) {
    const acc = req?.account; if (!acc) return;
    document.querySelectorAll("[data-saba-hl]").forEach(el => { el.style.outline = ""; el.removeAttribute("data-saba-hl"); });
    const all = [...document.querySelectorAll("body *")].filter(el => el.childElementCount === 0 && visible(el) && !el.closest("#saba-seha-host"));
    const group = all.find(el => norm(el.textContent) === norm(acc.group));
    const roles = all.filter(el => norm(el.textContent).includes(norm(acc.role)) && norm(el.textContent).includes(norm(acc.key)));
    const mark = (el, color) => { if (!el) return; el.setAttribute("data-saba-hl", "1"); el.style.outline = `3px solid ${color}`; el.style.outlineOffset = "6px"; el.style.borderRadius = "6px"; };
    mark(group, "#00A6E2"); roles.forEach(r => mark(r, "#0E9F6E"));
  }

  // ---------- رقم الإجازة PSL ----------
  const PSL_RE = /PSL\d{8,14}/g;
  const seenPsl = new Set((document.body.innerText.match(PSL_RE) || []));
  let newestPsl = "";
  function scanPsl() {
    const txt = document.body.innerText, found = txt.match(PSL_RE) || [];
    const onSearch = isSearchPage(norm(txt));   // جدول نتائج البحث فيه أرقام قديمة — نتجاهلها
    for (const p of found) if (!seenPsl.has(p)) { seenPsl.add(p); if (!onSearch) newestPsl = p; }
  }

  // ---------- اللوحة العائمة (Shadow DOM حتى ما تتأثر بتصميم صحة) ----------
  if (TOP) document.getElementById("saba-seha-host")?.remove();            // نسخة قديمة من الأداة قبل التحديث التلقائي
  if (TOP) { try { globalThis.sabaFont?.(); } catch {} }                       // (1.17.0) خط الأداة — لو ما تحمّل تبقى خطوط الجهاز
  const host = document.createElement("div"); host.id = "saba-seha-host";
  host.style.cssText = "position:fixed;left:12px;top:56px;z-index:2147483646";                 // (1.15.0) فوق يسار (تحت شريط صحة) — كانت تحت يسار وتغطي زر الوصول
  const root = host.attachShadow({ mode: "open" });
  // تنبيهات الأطباء تطلع تحت يسار: اللوحة تنزاح فوقها (ما تنغطى ولا تغطيها)، وترجع مكانها لما تروح
  let alertArea = null;
  function dodge() {
    if (!TOP) return;
    const p = root.getElementById ? root.getElementById("p") : root.querySelector("#p"); if (!p) return;
    if (!alertArea) { p.style.maxHeight = ""; return; }
    const r = host.getBoundingClientRect();
    const hitX = r.left < alertArea.right + 8 && r.right > alertArea.left - 8;
    p.style.maxHeight = hitX && alertArea.top > r.top ? `${Math.max(160, Math.round(alertArea.top - 12 - r.top))}px` : "";   // (1.15.0) اللوحة فوق: تقصر لين فوق التنبيه بدل ما تتحرك
  }
  window.addEventListener("saba-alert-area", e => { try { alertArea = JSON.parse(e.detail); } catch { alertArea = null; } dodge(); });
  try { new ResizeObserver(() => alertArea && dodge()).observe(host); } catch {}
  root.innerHTML = `
  <style>
    /* (1.19.0) الشكل «ناصع»: أبيض وخطوط رفيعة وأزرق #0A63CE، وزر القمر/الشمس يقلب الأداة غامق (تحفظه في هالجهاز). خط IBM Plex Sans Arabic من ملفات الأداة */
    :host{all:initial}
    [hidden]{display:none!important}                          /* الفوتر الفاضي ما يطلع كشريط أبيض تحت قائمة الطلبات */
    *{box-sizing:border-box;font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif}
    .k0{color-scheme:light;--bg:#FFFFFF;--table:#E7ECF1;--ink:#0C1A2B;--mut:#55657A;--mut2:#41566F;--line:#E4E9EF;--edge:#CBD4DE;--faint:#728092;--fill:#0A63CE;--fill2:#0955B2;--acc:#0A63CE;--acc2:#0A56B4;--tint:#EDF4FD;--hov:#F5F8FB;--ok:#0B7048;--okt:#E4F4EC;--dot:#12A06A;--warn:#A34A00;--wt:#FDF1E3;--red:#B42318;--rt:#FCEBE9;--dang:#B42318;--gone:#E6EBF1;--step:#B9C5D2;--paper:none}
    .k0[data-mode=dark]{color-scheme:dark;--bg:#11171E;--table:#080B0F;--ink:#E9EFF5;--mut:#9CAAB9;--mut2:#B3C0CD;--line:#26303B;--edge:#3E4B5A;--faint:#8494A5;--fill:#1C6BD6;--fill2:#2E7BE4;--acc:#72B3FF;--acc2:#8AC1FF;--tint:#182A40;--hov:#18212B;--ok:#62CF9C;--okt:#143227;--dot:#33C28A;--warn:#F3AB6B;--wt:#33230F;--red:#FF9C92;--rt:#3B1C1A;--dang:#C73A2E;--gone:#212B35;--step:#4A596A;--paper:brightness(.92)}
    .p{direction:rtl;width:360px;max-height:calc(100vh - 130px);display:flex;flex-direction:column;background:var(--bg);color:var(--ink);border-radius:16px;box-shadow:0 0 0 1px var(--edge),0 26px 60px -18px rgba(8,18,32,.5);overflow:hidden;line-height:1.5}
    .h{display:flex;align-items:center;gap:8px;min-height:58px;padding:7px 8px 7px 6px;border-bottom:1px solid var(--line);cursor:grab;user-select:none;touch-action:none}
    .h.drag{cursor:grabbing}
    .h .grip{color:var(--faint);display:grid;margin-inline-end:-4px}
    .h .logo{flex:none;display:block}.h .logo g{fill:var(--acc)}.h .logo circle{fill:var(--bg)}
    .h b{font-size:15.5px;font-weight:600;flex:1 0 auto;display:flex;flex-direction:column;line-height:1.35;white-space:nowrap}
    .h .ver{font-size:12.5px;font-weight:400;color:var(--mut)}
    .h .hacc{flex:0 1 auto;min-width:0;max-width:112px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ok);font-size:13px;font-weight:500}
    .p.min .ver,.p.min .hacc,.p.min #flip{display:none}
    .h button{all:unset;cursor:pointer;flex:none;width:32px;height:38px;border-radius:9px;display:grid;place-items:center;color:var(--ink);font-size:19px;line-height:1}
    .h button:hover{background:var(--hov)}.h button:focus-visible{outline:2px solid var(--acc)}
    .k0:not([data-mode=dark]) .i-sun,.k0[data-mode=dark] .i-moon{display:none}
    .b{padding:14px 18px 10px;overflow:auto;display:grid;gap:10px;scrollbar-width:thin}
    .ft{display:grid;gap:4px;padding:4px 18px 10px}
    #nextBox{display:grid;margin-top:6px}
    .nxl{display:grid}
    @media (max-height:899px){.nxl .qi:nth-child(n+2){display:none}}
    @media (max-height:759px){#nextBox{display:none}}
    .qi.nx{grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;min-height:42px;padding:5px 0;cursor:default}
    .qi.nx:hover{background:none}
    .qi.nx b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .qi.nx .lkb{margin:0}
    .min .ft{display:none}
    .links{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px 12px;font-size:14px}
    .lnk{all:unset;cursor:pointer;color:var(--acc);font-weight:500;min-height:30px;display:inline-flex;align-items:center}
    .lnk:hover{text-decoration:underline;text-underline-offset:4px}.lnk:focus-visible{outline:2px solid var(--acc);border-radius:5px}
    .acc .lnk{color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:4px}
    .fxbox{border-radius:14px;padding:14px;display:grid;gap:9px;background:var(--hov)}
    .fxbox .chips{display:flex;flex-wrap:wrap;gap:6px}
    .fxbox label{display:inline-flex;align-items:center;gap:6px;min-height:34px;font-size:13.5px;background:var(--bg);box-shadow:inset 0 0 0 1px var(--edge);border-radius:9px;padding:0 10px;cursor:pointer}
    .fxbox label:has(input:checked){background:var(--tint);color:var(--acc2);box-shadow:inset 0 0 0 1.5px var(--acc)}
    .fxbox textarea{border:0;box-shadow:inset 0 0 0 1px var(--edge);min-height:42px}
    input[type=checkbox],input[type=radio]{accent-color:var(--fill);width:17px;height:17px;margin:0}
    details.data summary{display:none}                       /* البيانات ظاهرة دايماً داخل البطاقة */
    .card{display:grid;gap:8px}
    .ch{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
    .chn{min-width:0}
    .chip{flex:none;background:var(--tint);color:var(--acc2);border-radius:8px;font-size:13px;font-weight:500;padding:3px 9px;white-space:nowrap;margin-top:4px}
    .card.withimg{display:flex;gap:10px;align-items:flex-start}
    .thumb{all:unset;display:none!important}
    .nm{font-weight:600;font-size:22px;line-height:1.45;overflow-wrap:anywhere;display:flex;align-items:center;gap:6px}
    .nm .s{flex:none;width:8px;height:8px;border-radius:50%;background:var(--step)}.nm .s.ok{background:var(--dot)}.nm .s.check{background:#E08A12}
    .nm .cp,.meta .cp{flex:none;width:26px;height:26px}
    .meta{font-size:14px;color:var(--mut);display:flex;flex-wrap:wrap;align-items:center;gap:0 5px}
    .meta .ltr{direction:ltr}
    .acc{font-size:14px;font-weight:500;padding:9px 13px;border-radius:12px;line-height:1.7;background:var(--tint);color:var(--ink)}
    .acc.ok{color:var(--acc2)}
    .acc.wrong{background:var(--rt);color:var(--red);font-weight:600}
    .acc.wrong.w{background:var(--wt);color:var(--warn)}
    .row{display:flex;gap:8px}
    .btn{all:unset;box-sizing:border-box;cursor:pointer;flex:1 1 0;min-width:0;text-align:center;height:46px;line-height:46px;border-radius:12px;font-weight:500;font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ink);box-shadow:inset 0 0 0 1px var(--edge)}
    .btn:hover{background:var(--hov)}
    .pri,.fxbox .btn.fx{background:var(--fill);color:#fff;font-weight:600;box-shadow:none}.pri:hover,.fxbox .btn.fx:hover{background:var(--fill2)}
    .pri.w{background:var(--warn);color:var(--bg)}.pri.w:hover{background:var(--warn);filter:brightness(1.08)}
    .ok2{background:var(--okt);color:var(--ok);box-shadow:none}.ok2:hover{background:var(--okt);filter:brightness(.97)}
    #done{height:50px;line-height:50px;font-size:17px;font-weight:600}
    .gate{font-size:14px;font-weight:500;line-height:1.7;padding:9px 13px;border-radius:12px;background:var(--wt);color:var(--warn)}
    .btn:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
    .tg{display:flex;align-items:center;gap:8px;min-height:34px;color:var(--ink);cursor:pointer}
    .fl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px;border-top:1px solid var(--line)}
    .f{display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"s k k" "v v cp";align-items:center;gap:0 6px;padding:7px 0 5px;border-bottom:1px solid var(--line)}
    .f.wide{grid-column:1/-1}
    .f .k{grid-area:k;color:var(--mut);font-size:13px}
    .f .v{grid-area:v;font-weight:600;font-size:16px;overflow-wrap:anywhere;line-height:1.45;font-variant-numeric:tabular-nums}                       /* (1.15.0) الاسم الطويل (الطبيب) يطلع كامل على سطرين */
    .f .v.ltr{direction:ltr;text-align:right}
    .f .s{grid-area:s;width:7px;height:7px;border-radius:50%;background:var(--step)}
    .f .s.ok{background:var(--dot)}.f .s.check{background:#E08A12}
    .cp{all:unset;grid-area:cp;cursor:pointer;width:26px;height:26px;border-radius:7px;display:grid;place-items:center;color:var(--faint)}
    .cp:hover,.cp:focus-visible{background:var(--hov);color:var(--acc)}
    .rep{display:flex;align-items:center;justify-content:center;gap:9px;line-height:1}
    .rep svg{flex:none;color:var(--acc)}
    .empty{font-size:14.5px;color:var(--mut);line-height:1.8;padding:12px 0}
    textarea{width:100%;min-height:46px;border:1px dashed var(--acc);border-radius:11px;padding:9px 11px;font-size:14px;resize:none;direction:rtl;background:var(--bg);color:var(--ink);outline:0}
    textarea::placeholder{color:var(--mut)}
    input.psl{all:unset;box-sizing:border-box;width:100%;height:42px;box-shadow:inset 0 0 0 1px var(--edge);border-radius:11px;padding:0 11px;direction:ltr;text-align:right;font-size:14px}
    input.psl:focus{box-shadow:inset 0 0 0 2px var(--acc)}
    .lbl{font-size:13.5px;color:var(--mut);margin-bottom:4px}
    .min .b{display:none}
    .p.min{width:auto;border-radius:14px}
    .p.min .h{min-height:46px;padding:4px 6px;border-bottom:0}
    .h .cnt{background:var(--tint);color:var(--acc2);border-radius:9px;font-size:13px;font-weight:600;padding:1px 7px;margin-inline-start:6px}
    .qh{font-weight:500;font-size:13.5px;color:var(--mut)}
    .ql{display:grid;max-height:46vh;overflow:auto;scrollbar-width:thin;margin:0 -18px}
    .qi{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:0;padding:10px 18px;font-size:15.5px;line-height:1.55;border-top:1px solid var(--line)}
    .qi b{font-weight:600}
    .qi:hover,.qi:focus-visible{background:var(--hov)}
    .qi span{font-size:13.5px;color:var(--mut)}
    .qi.here{background:var(--tint)}
    .qi.lk{cursor:default}.qi.lk b{color:var(--mut)}
    .lkb{display:inline-block;font-style:normal;font-size:12.5px;font-weight:500;line-height:1.5;color:var(--mut2);background:var(--gone);border-radius:6px;padding:1px 7px;margin-inline-start:4px}
    .lkb.b2{background:var(--tint);color:var(--acc2)}.qi.here .lkb.b2{background:var(--bg)}.lkb.w{background:var(--wt);color:var(--warn)}.lkb.r{background:var(--rt);color:var(--red)}
    .tiny{font-size:13px;color:var(--mut)}
    .tiny.w{text-align:center;padding:9px 12px;color:var(--warn);background:var(--wt);border-radius:11px}
    details summary{cursor:pointer;font-size:14px;color:var(--acc);padding:4px 0}
    .note{font-size:13.5px;line-height:1.65;color:var(--mut2);background:var(--tint);border-radius:11px;padding:9px 13px}
    .note.w{background:var(--wt);color:var(--warn);font-weight:500}
    #t{position:absolute;top:66px;left:12px;right:12px;z-index:3;background:var(--ink);color:var(--bg);padding:11px 14px;border-radius:11px;font-size:14px;line-height:1.6;direction:rtl;box-shadow:0 10px 24px -10px rgba(0,0,0,.5)}
  </style>
  <div class="p k0" id="p">
    <div class="h" id="hd" title="اسحب لتحريك اللوحة — اضغط للتصغير"><span class="grip"><svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 6v.01M9 12v.01M9 18v.01M15 6v.01M15 12v.01M15 18v.01"/></svg></span><svg class="logo" width="25" height="25" viewBox="0 0 40 40" aria-hidden="true"><g><rect x="17" y="3" width="6" height="34" rx="3"/><rect x="17" y="3" width="6" height="34" rx="3" transform="rotate(60 20 20)"/><rect x="17" y="3" width="6" height="34" rx="3" transform="rotate(-60 20 20)"/></g><circle cx="20" cy="20" r="4.2"/></svg><b><span>موظفين ← صحة<span class="cnt" id="cnt" hidden></span></span><small class="ver" id="ver"></small></b><span class="hacc" id="hAcc" hidden></span><button id="flip" title="فاتح / غامق" aria-label="الوضع الغامق"><svg class="i-moon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg><svg class="i-sun" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg></button><button id="min" title="تصغير">–</button></div>
    <div class="b" id="body"></div>
    <div class="ft" id="foot" hidden></div>
  </div>`;
  try { const vv = root.querySelector("#ver"), vt = "الإصدار " + chrome.runtime.getManifest().version; vv.textContent = vt;
    chrome.storage.local.get("sabaDevId", d => { if (d?.sabaDevId) vv.textContent = vt + " · جهاز " + String(d.sabaDevId).slice(0, 5); }); } catch {}   // (1.20.0) رمز الجهاز: نفس اللي يطلع في تقارير الاتصال المباشر
  if (TOP) { const p0 = root.querySelector("#p"), fb = root.querySelector("#flip"); globalThis.sabaMode?.(p0);                     // (1.19.0) فاتح/غامق
    for (const ev of ["pointerdown", "pointerup", "dblclick"]) fb.addEventListener(ev, e => e.stopPropagation());                   // ما يصغّر اللوحة ولا يسحبها
    fb.onclick = () => globalThis.sabaFlip?.(); }
  const $ = s => root.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const COPY = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';

  let reqImg = null;                       // صورة التقرير للطلب المفتوح (تجي من لوحة الموظفين)
  let req = null, auto = true, minimized = false, queue = [], queueAt = 0, queueSrc = "", hidden = {}, showFields = false, fixOpen = false, sehaAlert = null, fxType = null, fxChecked = [], fxNoteVal = "";
  const FIX_FIELDS = [
    { k: "patientName", ar: "الاسم" }, { k: "idNumber", ar: "الهوية" }, { k: "dob", ar: "الميلاد" }, { k: "phone", ar: "الجوال" },
    // تواريخ الإجازة ما يعدّلها المريض — الموظف يتأكد منها من صورة التقرير
    { k: "companionName", ar: "اسم المرافق", types: ["companion"] }, { k: "companionId", ar: "هوية المرافق", types: ["companion"] },
    { k: "companionDob", ar: "ميلاد المرافق", types: ["companion"] }, { k: "relationship", ar: "القرابة", types: ["companion"] },
    { k: "photo", ar: "صورة التقرير" },
  ];
  // الطلب «نشط» لما يكون انرسل من لوحة الموظفين قريب — غير كذا الإضافة ما تتحرك لحالها (عشان لو دخلت صحة بس تتأكد من سكليف)
  const reqAge = () => req ? Date.now() - (req.sentAt || 0) : Infinity;
  const navActive = () => !!req && reqAge() < 5 * 60000;
  const fillActive = () => !!req && reqAge() < 60 * 60000;
  // طلب ضغطت عليه «تم الرفع» أو «طلب تعديل» يختفي من القائمة — لين اللوحة ترجعه (مثلاً المراجع عدّل أو رجّعته للانتظار)
  // «تم الرفع» اللي للحين ما تأكد من اللوحة (sabaDone_<وقت>) → الطلب يظل مخفي لين تأكد (مو 20 ثانية وبس)
  let unacked = new Set();
  const loadUnacked = () => chrome.storage.local.get(null, all => { const n = new Set(Object.entries(all).filter(([k, v]) => k.startsWith("sabaDone_") && v?.id).map(([, v]) => v.id)); const ch = n.size !== unacked.size || [...n].some(x => !unacked.has(x)); unacked = n; if (ch && TOP) { updateCount(); if (!req && !minimized) render(); } });
  // (1.9.2) سجل المرفوع: طلب انرفع من هالجهاز ما يرجع يطلع أبداً (حتى لو وصلت قائمة قديمة من تبويب نايم) —
  // إلا لو رجع للانتظار فعلاً: عدّاد reopenN في الطلب يزيد لما أحد يسوي «تراجع»
  let doneLog = {};
  const logDone = (id, n) => { const now = Date.now(); doneLog = Object.fromEntries(Object.entries({ ...doneLog, [id]: { at: now, n: Math.max(n || 0, doneLog[id]?.n || 0) } }).filter(([, v]) => now - (v?.at || 0) < 3 * 864e5)); return doneLog; };
  const loggedDone = id => { const d = doneLog[id]; if (!d) return false; const q = queue.find(x => x.id === id); return !q || (q.reopenN || 0) <= (d.n || 0); };
  const isHidden = id => { if (unacked.has(id) || loggedDone(id)) return true; const t = hidden[id]; return !!t && queueAt < t + 20000; };
  const pendingQ = () => queue.filter(q => !isHidden(q.id) && q.id !== req?.id);   // (1.9.5) القائمة القديمة تنعرض مع تنبيه (مثل 1.8.8) بدل ما تختفي   // قائمة قديمة → ما نعرض منها شي (ممكن فيها طلبات انرفعت من جهاز ثاني)
  const hideId = id => { const now = Date.now(); hidden = Object.fromEntries(Object.entries({ ...hidden, [id]: now }).filter(([, t]) => now - t < 3 * 864e5)); return hidden; };
  // القائمة لازم تكون جديدة: اللوحة ترسلها كل 15 ثانية، فلو مر 45 ثانية بدونها (اللوحة نايمة/مقفلة) ما نعرضها.
  // ولما يرجع الموظف لصحة نطلب قائمة جديدة على طول، ولين توصل ما نعرض القديمة
  let wantAt = 0;
  const queueStale = () => !queueAt || Date.now() - queueAt > 45000 || (!!wantAt && queueAt < wantAt - 5000);
  const askQueue = quiet => {
    if (!TOP || !alive()) return; const ask = Date.now(); if (!quiet || !wantAt || queueAt >= wantAt - 5000) wantAt = ask;   // نبضة هادية ما تخلي القائمة «قديمة» لحالها
    chrome.storage.local.set({ sabaWantQueue: ask });
    setTimeout(() => { if (queueAt < ask - 1000) try { chrome.runtime.sendMessage({ type: "SABA_NEED_BOARD" }); } catch {} ; if (!req && !minimized) render(); else updateCount(); }, 4000);
  };
  if (TOP) { document.addEventListener("visibilitychange", () => { if (!document.hidden) askQueue(); }); addEventListener("focus", askQueue); setTimeout(askQueue, 1500); }
  function bindDup() { const d = $("#dupOk"); if (d) d.onclick = () => { dupInfo = null; chrome.storage.local.remove("sabaDup"); render(); }; }
  function setMin(v) { minimized = v; $("#p").classList.toggle("min", v); $("#min").textContent = v ? "+" : "–"; }
  function updateCount() { const c = $("#cnt"), n = pendingQ().filter(q => !q.lockedBy).length; c.hidden = !n; c.textContent = n; renderNext(); }
  let lockWarned = null;
  // (1.9.2) القفل: اللوحة تبلّغنا لو انتهى وقتك أو أخذه جهاز ثاني (sabaLock)، وإحنا نبلّغها بأي حركة هنا (sabaAct) عشان يتجدد
  let lockInfo = null, actAt = 0;
  chrome.storage.local.get("sabaLock", d => { lockInfo = d.sabaLock || null; });
  const reportAct = () => {
    if (!alive() || !req?.id || Date.now() - actAt < 20000) return; actAt = Date.now();
    chrome.storage.local.set({ sabaAct: { id: req.id, at: actAt } });
  };
  ["input", "change", "keydown", "pointerdown"].forEach(ev => addEventListener(ev, e => { if (e.isTrusted) reportAct(); }, { capture: true, passive: true }));
  // القائمة: الأداة تطلبها بنفسها كل 15 ثانية وهي ظاهرة (تبويب اللوحة بالخلفية كروم يبطّئه — كانت القائمة «تقدم»)
  if (TOP) setInterval(() => { if (alive() && !document.hidden && !req) askQueue(true); }, 15000);
  function openReq(q) { chrome.storage.local.set({ sabaReq: { ...q, sentAt: Date.now() }, sabaNavFor: "", sabaAddFor: "", sabaSwFor: "" }); }
  // قبل ما نفتح طلب من القائمة: نسأل صفحة الموظفين تتأكد من قاعدة البيانات إنه ما انرفع (من جهاز ثاني) — عشان ما ينرفع مرتين
  let checking = null;
  // (1.9.8) «افتح الطلب للتأكيد»: نفتح الطلب نفسه في لوحة الموظفين (التبويب المفتوح، أو تبويب جديد)
  function openOnBoard(id) {
    try { chrome.runtime.sendMessage({ type: "SABA_OPEN_REQ", id }); toastLocal("فتحت الطلب في لوحة الموظفين — أكّد التاريخ وارجع هنا"); }
    catch { toastLocal("حدّث الصفحة (F5) وجرّب"); }
  }
  function useReq(q) {
    if (checking) return;
    const at = Date.now(); checking = { id: q.id, at }; toastLocal("⏳ أتأكد إن الطلب ما انرفع…");
    const done = r => {
      chrome.storage.onChanged.removeListener(l); clearTimeout(tm); checking = null;
      // (1.9.5) مثل 1.8.8: ما نوقف الموظف أبداً — لو اللوحة/السيرفر ما ردّ نفتح الطلب مع تنبيه
      if (!r || r.unverified) { toastLocal("⚠ ما قدرت أتأكد من السيرفر — فتحت الطلب، تأكد إنه ما انرفع من جهاز ثاني"); openReq(q); return; }
      if (r.status === "done") {
        dupInfo = { id: q.id, ref: q.ref || "", by: r.by || "", doneAt: r.doneAt || 0, name: q.patientName || "", at: Date.now() };
        hidden = hideId(q.id); chrome.storage.local.set({ sabaHidden: hidden, sabaDup: dupInfo, sabaDoneLog: logDone(q.id, q.reopenN) }); setMin(false); render(); return;
      }
      if (r.status === "gone") { toastLocal("هذا الطلب انحذف أو انتقل"); hidden = hideId(q.id); chrome.storage.local.set({ sabaHidden: hidden }); render(); return; }
      if (r.status === "locked") { toastLocal(`🔒 ${r.by || "جهاز ثاني"} أخذ هالمراجع قبلك بلحظة — اختر غيره`); askQueue(); render(); return; }
      openReq(q);
    };
    const l = (ch, area) => { const v = area === "local" && ch.sabaCheckRes?.newValue; if (v && v.at === at) done(v); };
    chrome.storage.onChanged.addListener(l);
    const tm = setTimeout(() => done(null), 10000);                                // الجهاز مزحوم ممكن ياخذ ثواني
    chrome.storage.local.set({ sabaCheck: { id: q.id, at } });
  }
  const TYPE_AR = { sick: "إجازة مرضية", companion: "إجازة مرافق", attendance: "مشهد حضور" };
  // (1.17.1) شكل اللوحة مثل الرسمة المعتمدة — رسم فقط: البيانات شبكة عمودين داخل البطاقة، زر صورة التقرير، و«التالي في الانتظار» تحت «تم الرفع». التعبئة والمنطق ما تغيّروا.
  const WIDE = new Set(["patientNameEn", "companionName", "stampDoctor"]);   // خانات طويلة تاخذ السطر كامل
  const DOC_IC = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/></svg>';
  function setHeadAcc(key) { const h = $("#hAcc"); if (!h) return; h.hidden = !key; h.textContent = key ? "✓ " + key : ""; h.title = key ? "أنت في الحساب الصحيح: " + key : ""; }
  // «التالي في الانتظار» تحت الطلب المفتوح: للعرض فقط (فتح طلب ثاني يبقى من «إغلاق الطلب» مثل ما هو)
  function renderNext() {
    const el = $("#nextBox"); if (!el) return;
    const nq = req && !queueStale() ? pendingQ() : [];
    el.hidden = !nq.length;
    el.innerHTML = nq.length ? `<div class="qh">التالي في الانتظار · ${nq.length}</div><div class="nxl">${nq.slice(0, 2).map(q => `<button class="qi nx ${q.lockedBy ? "lk" : ""}"><b>${esc(q.patientName || "—")}</b>${q.lockedBy ? `<i class="lkb">عند ${esc(q.lockedBy)}</i>` : `<span>${esc(TYPE_AR[q.type] || q.type)}</span>`}</button>`).join("")}</div>` : "";
    el.querySelectorAll(".qi").forEach(b => b.onclick = () => toastLocal("خلّص الطلب المفتوح أو اضغط «إغلاق الطلب» أول، وبعدها اختر التالي"));
  }
  const LTR = new Set(["fileNo", "idNumber", "companionId", "dob", "companionDob", "phone", "leaveStart", "leaveEnd", "visitDate", "ref", "leaveDays", "patientNameEn", "entryTime", "exitTime"]);

  function diagText() {
    const labs = labelCandidates().filter(x => x.t.length < 45).slice(0, 90);
    const d = el => el ? `${el.tagName.toLowerCase()}[${["type","id","name","formcontrolname","placeholder","readonly","disabled"].map(a => el.getAttribute(a) != null ? a + "=" + el.getAttribute(a) : "").filter(Boolean).join(" ")}] .${String(el.className).slice(0, 60)}` : "-";
    const out = labs.map(x => { const c = controlFor(x.el), g = controlBelow(x.el); return `${x.el.tagName.toLowerCase()} «${x.t}» → ${d(c)}${g && g !== c ? " | geo:" + d(g) : ""}`; });
    const ctrls = deepAll(CONTROL + ", input[type=radio], [role=radio], [role=combobox], [contenteditable=true]").filter(c => !c.closest("#saba-seha-host")).slice(0, 70)
      .map(c => { const r = c.getBoundingClientRect(); return `${c.tagName.toLowerCase()} ${c.type || c.getAttribute("role") || ""} id=${c.id} name=${c.name || ""} fcn=${c.getAttribute("formcontrolname")} ph=${c.placeholder || ""} cls=${String(c.className).slice(0, 50)} vis=${visible(c)} ro=${c.readOnly} @${Math.round(r.left)},${Math.round(r.top)}`; });
    const sh = shadowHosts.map(h => h.tagName.toLowerCase()); const tags = [...new Set(deepAll("*").map(e => e.tagName.toLowerCase()).filter(t => t.includes("-")))].slice(0, 40);
    return location.href + `\nshadow=${sh.length} [${[...new Set(sh)].slice(0, 15).join(",")}] custom=[${tags.join(",")}] ctrlsTotal=${document.querySelectorAll("input,select,textarea").length}` + "\n--labels--\n" + out.join("\n") + "\n--controls--\n" + ctrls.join("\n");
  }
  // نرسل أمر لكل الإطارات ونجمع ردودها
  async function askFrames(cmdKey, repPrefix) {
    const at = Date.now();
    await chrome.storage.local.set({ [cmdKey]: { at } });
    await new Promise(r => setTimeout(r, 1200));
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter(k => k.startsWith(repPrefix));
    const got = keys.map(k => all[k]).filter(v => v && v.at === at);
    if (keys.length) chrome.storage.local.remove(keys);
    return got;
  }
  // «تم رفعه مسبقاً» (من لوحة الموظفين): تنبيه أحمر فوق لين الموظف يضغط «فهمت»
  let dupInfo = null;
  const dupHtml = () => {
    if (!dupInfo || Date.now() - dupInfo.at > 30 * 60000) return "";
    const t = dupInfo.doneAt ? new Date(dupInfo.doneAt).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" }) : "";
    return `<div class="acc wrong">⚠ ${dupInfo.name ? "«" + esc(dupInfo.name) + "» " : "هذا الطلب "}تم رفعه مسبقاً${dupInfo.by ? " — رفعه " + esc(dupInfo.by) : ""}${t ? " الساعة " + esc(t) : ""}<br><span style="font-weight:500">لا ترفعه مرة ثانية في صحة. لو رفعته الحين بالغلط، احذف المكرر من صحة.</span> <button class="lnk" id="dupOk">فهمت</button></div>`;
  };
  function render() {
    if (!TOP) return;
    const b = $("#body");
    updateCount();
    if (!req) {
      $("#foot").hidden = true; fixOpen = false; setHeadAcc("");
      const cur = norm(currentAccountText()), pend = pendingQ();
      const here = q => q.account && cur && cur.includes(norm(q.account.key));
      pend.sort((a, b) => (!!a.lockedBy - !!b.lockedBy) || (here(b) - here(a)));     // اللي عند موظف ثاني تنزل تحت
      const free = pend.filter(q => !q.lockedBy && !q.dateLock);
      const hh = queueAt ? new Date(queueAt).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" }) : "";
      const sameId = q => q.idNumber && queue.some(o => o.id !== q.id && o.idNumber === q.idNumber && !isHidden(o.id));
      // (1.20.0) القائمة مو مؤكدة (ما وصلت / قديمة): تنبيه واضح + زر يفتح لوحة الإجازات — وما نكتب «ما فيه طلبات» إلا والقائمة مؤكدة
      const stale = queueStale(), upd = stale && !!wantAt && Date.now() - wantAt < 2500;
      const warn = !stale ? "" : upd ? `<div class="note">⏳ يحدّث القائمة…</div>`
        : `<div class="note w">⚠️ القائمة مو محدّثة${hh ? ` (آخر تحديث ${hh})` : ""} — ممكن فيه طلبات جديدة ما تبان هنا.${pend.length ? " الأداة تتأكد من كل طلب قبل ما تفتحه." : ""}</div><button class="btn" id="openBoard" style="flex:none">افتح لوحة الإجازات عشان تتحدّث</button>`;
      b.innerHTML = `${dupHtml()}${warn}${gateOk() ? `<div class="note">⏸ متوقفة — ما تعبّي ولا تبدّل العيادة لين تختار طلب</div>` : `<div class="gate">${GATE_TXT}</div>`}
        ${free.length ? `<button class="btn pri" id="nextReq" style="flex:none">▶ الطلب التالي: ${esc(free[0].patientName || "")}</button>` : ""}
        <div class="qh">الطلبات اللي تنتظر الرفع (${pend.length})</div>
        <div class="ql">${pend.map(q => `<button class="qi ${q.lockedBy ? "lk" : here(q) ? "here" : ""}" data-id="${esc(q.id)}"><b>${esc(q.patientName || "—")}${q.lockedBy ? ` <i class="lkb">مفتوح عند ${esc(q.lockedBy)}</i>` : ""}${sameId(q) ? ` <i class="lkb b2">نفس المراجع — طلب ثاني</i>` : ""}${q.dateLock ? ` <i class="lkb w">تعديل تاريخ — أكّده في اللوحة</i>` : q.dateFlag ? ` <i class="lkb r">${/🙋/.test(q.dateFlag) ? "🙋 تعديل تاريخ" : "⚠ تاريخ"}</i>` : ""}</b><span>${esc(TYPE_AR[q.type] || q.type)} · ${esc(q.account?.key || q.branch || "")}${here(q) ? " · حسابك الحالي" : ""}</span></button>`).join("")
          || `<div class="empty">${!stale ? "ما فيه طلبات تنتظر ✓" : upd ? "⏳ يحدّث القائمة…" : "ما أقدر أتأكد الحين إذا فيه طلبات تنتظر."}</div>`}</div>
        ${!stale && hh ? `<div class="tiny">${queueSrc === "direct" ? "آخر تحديث (مباشر ⚡)" : "آخر تحديث من لوحة الموظفين"}: ${hh}</div>` : ""}
        <details><summary>لصق طلب يدوي</summary><textarea id="paste" placeholder="الصق هنا (Ctrl+V)"></textarea></details>`;
      const nx = $("#nextReq"); if (nx) nx.onclick = () => useReq(free[0]);
      const ob = $("#openBoard"); if (ob) ob.onclick = () => { try { chrome.runtime.sendMessage({ type: "SABA_OPEN_BOARD" }); } catch { /* الأداة تحدّثت */ } ob.textContent = "⏳ يفتح اللوحة…"; ob.disabled = true; setTimeout(() => askQueue(), 3000); };
      root.querySelectorAll(".qi").forEach(el => el.onclick = () => {
        const q = queue.find(x => x.id === el.dataset.id); if (!q) return;
        if (q.lockedBy) return toastLocal(`🔒 هالمراجع عند ${q.lockedBy} — ينفك لحاله لو ما اشتغل عليه 5 دقايق`);   // (1.9.2) قفل: ما يفتحه إلا واحد
        if (q.dateLock) return openOnBoard(q.id);                                     // (1.9.8) تعديل تاريخ: يتأكد في اللوحة أول
        useReq(q);
      });
      bindDup(); bindPaste(); return;
    }
    const acc = accountState(req);
    const accTxt = !req.account ? "فرع بدون حساب صحة محدد — تأكد من الحساب يدوياً"
      : acc.state === "ok" ? `✓ أنت في الحساب الصحيح: ${esc(req.account.key)}`
      : acc.state === "wrong" ? `⚠ أنت في حساب ثاني — الطلب لـ <b>${esc(accLabel(req.account))}</b> <button class="btn sec" id="swAcc" style="height:38px;line-height:38px;font-size:14px;margin-top:6px;display:block">بدّل الحساب</button>`
      : acc.state === "picker" ? `اختر الحساب المحدد: <b>${esc(req.account.group)}</b> ← ${esc(req.account.role)}`
      : `الحساب المطلوب: <b>${esc(req.account.group)}</b> ← ${esc(req.account.role)}`;
    setHeadAcc(req.account && acc.state === "ok" ? req.account.key : "");
    const keys = ["idNumber", "dob", "patientName", "phone",
      ...(req.type === "attendance" ? ["visitDate", "entryTime", "exitTime"] : ["leaveStart", "leaveEnd", "leaveDays"]),
      ...(req.type === "companion" ? ["companionName", "companionId", "companionDob", "relationship"] : []),
      "fileNo", "doctorAr", "doctorName", "stampDoctor", "ref"].filter(k => req[k]);
    const okN = keys.filter(k => lastReport[k] === "ok").length;
    const alertHtml = sehaAlert ? `<div class="acc wrong" style="font-weight:600">⚠ صحة أضافت خانة جديدة: ${esc(sehaAlert.labels.join("، "))}<br><span style="font-weight:400">اضغط «تقرير فني» وأرسله لـ Claude عشان أحدّث الإضافة.</span> <button class="lnk" id="alertOk">تمام</button></div>` : "";
    if (!fxType) fxType = req.type;
    const fxFields = FIX_FIELDS.filter(f => !f.types || f.types.includes(fxType));
    const need = fxType === req.type ? [] : fxType === "companion" ? ["companionName", "companionId", "companionDob", "relationship"] : [];
    const lockedNow = queue.find(q => q.id === req.id)?.lockedBy;
    const lk = lockInfo && lockInfo.id === req.id && !lockInfo.ok ? lockInfo : null;
    const lkTxt = lk?.reason === "taken" || (lockedNow && !lk) ? `🔒 هالمراجع صار عند <b>${esc(lk?.by || lockedNow)}</b> — لا ترفعه. لو رفعته فعلاً اضغط «تم الرفع» عشان ما يرفعه مرة ثانية`
      : lk?.reason === "idle" ? "⏱ انتهى وقتك على هالمراجع (5 دقايق بدون حركة) وصار متاح لغيرك — لو تكمّل الحين يرجع لك تلقائياً إذا ما أخذه أحد" : "";
    b.innerHTML = `${gateOk() ? "" : `<div class="gate">${GATE_TXT}<br><span style="font-weight:500">بعد ما تدخل الحساب تبدأ التعبئة لحالها.</span></div>`}${dupInfo && req && dupInfo.id === req.id ? dupHtml() : ""}${lkTxt ? `<div class="acc wrong" style="font-weight:600">${lkTxt}</div>` : ""}
      <div class="card">
        <div class="ch"><div class="chn"><div class="nm"><span class="s ${lastReport.patientName || ""}" data-s="patientName"></span><span>${esc(req.patientName)}</span><button class="cp" data-k="patientName" title="نسخ الاسم">${COPY}</button></div>
        <div class="meta">${req.ref ? `<span class="ltr">${esc(req.ref)}</span><button class="cp" data-k="ref" title="نسخ رقم الطلب">${COPY}</button>` : ""}<span>${esc(TYPE_AR[req.type] || req.type)}</span></div></div>${lkTxt ? "" : `<span class="chip">مفتوح عندك</span>`}</div>
        <details class="data" id="data" open><summary>البيانات (${keys.length})${okN ? ` — ✓ ${okN} تعبّت` : ""}</summary>
        <div class="fl">${keys.filter(k => k !== "patientName" && k !== "ref").map(k => `<div class="f ${WIDE.has(k) ? "wide" : ""}"><span class="s ${lastReport[k] || ""}" data-s="${k}"></span><span class="k">${FIELD_LABELS[k] || k}</span><span class="v ${LTR.has(k) ? "ltr" : ""}" title="${esc(req[k])}">${esc(/Time$/.test(k) ? to12(req[k]) : req[k])}</span><button class="cp" data-k="${k}" title="نسخ">${COPY}</button></div>`).join("")}</div></details>
      </div>
      ${reqImg?.id === req.id ? `<button class="thumb" id="viewImg" title="افتح صورة التقرير">${reqImg.pdf ? '<span class="pdf">PDF</span>' : '<img alt="">'}<i>🔍</i></button><button class="btn sec rep" id="viewImg2">${DOC_IC}<span>صورة التقرير — كبّرها</span></button>` : `<div class="tiny">صورة التقرير تطلع هنا لما تكون لوحة الموظفين مفتوحة</div>`}
      ${alertHtml}
      ${req.dateLock ? `<div class="acc wrong w">🔒 <b>المراجع قال التاريخ غلط</b>${req.dateFix ? ` — كتب: <span class="ltr">${esc(req.dateFix)}</span>` : ""}<br><span style="font-weight:500">ما تقدر تعبّي لين تأكّد التاريخ من صورة التقرير في لوحة الموظفين.</span></div>` : ""}
      ${req.dateFlag && !req.dateLock ? `<div class="acc wrong">${/🙋/.test(req.dateFlag) ? "🙋 <b>المراجع يقول التاريخ غلط</b>" : "⚠ <b>انتبه للتاريخ</b>"}<br><span style="font-weight:500">${esc(req.dateFlag.replace(/^🙋 المراجع يقول التاريخ غلط( — )?/, ""))}</span><br><span style="font-weight:400;font-size:12px">تأكد من التاريخ من صورة التقرير قبل الرفع</span></div>` : ""}
      ${acc.state === "ok" ? "" : `<div class="acc ${acc.state}">${accTxt}</div>`}
      <div class="row">${req.dateLock ? `<button class="btn pri w" id="toBoard">افتح الطلب للتأكيد</button>` : `<button class="btn pri" id="fill">تعبئة الخانات</button>${fixOpen ? "" : `<button class="btn fx" id="fxOpen" title="البوت يرسل للمريض واتساب يعدّل الناقص">طلب تعديل</button>`}`}</div>
      <div class="links"><label class="tg"><input type="checkbox" id="auto" ${auto ? "checked" : ""}> تعبئة تلقائية</label><button class="lnk" id="closeReq" title="ترجع لقائمة الطلبات بدون رفع">إغلاق الطلب</button><button class="lnk" id="diag">تقرير فني</button></div>
      ${fixOpen ? `<div class="fxbox" id="fxbox"><b style="font-size:13px">نوع الطلب الصحيح</b>
          <div class="chips" id="fxTypes">${["sick", "companion", "attendance"].map(t => `<label><input type="radio" name="fxt" value="${t}" ${t === fxType ? "checked" : ""}>${TYPE_AR[t]}</label>`).join("")}</div>
          ${fxType !== req.type ? `<div class="tiny" style="color:var(--acc2)">بيتحوّل إلى «${TYPE_AR[fxType]}» بعد ما يكمّل المريض البيانات</div>` : ""}
          <b style="font-size:13px">وش الغلط أو الناقص؟ (البوت يرسل للمريض واتساب)</b>
          <div class="chips">${fxFields.map(f => `<label><input type="checkbox" value="${f.k}" ${need.includes(f.k) || fxChecked.includes(f.k) ? "checked" : ""}>${f.ar}</label>`).join("")}</div>
          <textarea id="fxNote" maxlength="200" placeholder="ملاحظة للمريض (اختياري)">${esc(fxNoteVal)}</textarea>
          <div class="row"><button class="btn fx" id="fxSend">أرسل للمريض</button><button class="btn sec" id="fxCancel">إلغاء</button></div></div>` : ""}
      <div class="tiny">الإضافة ما تضغط «تحقق» ولا «حفظ» — راجع واضغطها بنفسك.</div>
      <div id="pasteWrap" hidden><div class="lbl">الصق الطلب هنا (Ctrl+V)</div><textarea id="paste"></textarea></div>`;
    const foot = $("#foot"); foot.hidden = false;
    markFilled();
    foot.innerHTML = `${canDone() ? `<button class="btn ok2" id="done" style="flex:none" title="يحدّث الطلب في لوحة الموظفين">تم الرفع</button>` : `<div class="tiny w" id="noDone">زر «تم الرفع» يطلع أول ما تتعبى خانة ${req?.type === "attendance" ? "تاريخ الدخول" : "بداية الإجازة"} في نموذج صحة</div>`}<div id="nextBox" hidden></div>`;
    renderNext();
    $("#data").ontoggle = e => { showFields = e.target.open; chrome.storage.local.set({ sabaShowFields: showFields }); };
    bindDup();
    const ao = $("#alertOk"); if (ao) ao.onclick = () => { sehaAlert = null; chrome.storage.local.remove("sabaAlert"); render(); };
    const fo = $("#fxOpen"); if (fo) fo.onclick = () => { fixOpen = true; fxType = req.type; fxChecked = []; fxNoteVal = ""; render(); };
    if (fixOpen) {
      setTimeout(() => $("#fxSend")?.scrollIntoView({ block: "nearest" }), 30);
      $("#fxTypes").onchange = e => { fxNoteVal = $("#fxNote").value; fxChecked = [...root.querySelectorAll("#fxbox .chips:not(#fxTypes) input:checked")].map(i => i.value); fxType = e.target.value; render(); };
      $("#fxCancel").onclick = () => { fixOpen = false; fxType = null; fxChecked = []; render(); };
      $("#fxSend").onclick = async () => {
        const fields = [...root.querySelectorAll("#fxbox .chips:not(#fxTypes) input:checked")].map(i => i.value);
        if (!fields.length) return toastLocal("اختر الخانة الغلط");
        const btn = $("#fxSend"); btn.disabled = true; btn.textContent = "يرسل…";
        const r0 = req, body = { id: req.id, ref: req.ref, fields, newType: fxType !== req.type ? fxType : "", note: $("#fxNote").value.trim() };
        const ask = async ms => {
          const at = Date.now();
          await chrome.storage.local.set({ sabaFixReq: { ...body, at } });
          return new Promise(resolve => {
            const tm = setTimeout(() => { chrome.storage.onChanged.removeListener(l); resolve(null); }, ms);
            const l = (ch, area) => { const v = ch.sabaFixRes?.newValue; if (area === "local" && v && v.at === at) { clearTimeout(tm); chrome.storage.onChanged.removeListener(l); resolve(v); } };
            chrome.storage.onChanged.addListener(l);
          });
        };
        let res = await ask(7000);
        if (!res) {
          // (1.15.1) اللوحة مفتوحة بس ما ردّت (تبويبها نايم، أو بعد تحديث الأداة الجسر فيها انقطع) → نصحّيها ونعيد مرة
          btn.textContent = "أصحّي اللوحة…";
          const st = await new Promise(r => { try { chrome.runtime.sendMessage({ type: "SABA_WAKE_BOARD" }, x => r(chrome.runtime.lastError ? null : x)); } catch { r(null); } });
          await new Promise(r => setTimeout(r, st?.reloaded ? 9000 : 2500));
          btn.textContent = "يرسل…";
          res = await ask(st?.reloaded ? 15000 : 9000);
          if (!res) { btn.disabled = false; btn.textContent = "أرسل للمريض"; return toastLocal(st?.tabs ? "لوحة الموظفين مفتوحة بس ما ردّت — حدّثها (F5) وجرّب مرة ثانية" : "لوحة الموظفين مو مفتوحة — افتحها في تبويب ثاني"); }
        }
        if (!res.ok) { btn.disabled = false; btn.textContent = "أرسل للمريض"; return toastLocal(res.msg || "ما انرسل"); }
        fixOpen = false;
        toastLocal(res.auto ? "✓ البوت بيرسل للمريض — الطلب صار «معلّق»" : "البوت مو متصل — أرسلها من لوحة الموظفين");
        if (!res.auto && res.wa) window.open(res.wa, "_blank");
        chrome.storage.local.set({ sabaHidden: hideId(r0.id) }, () => chrome.storage.local.remove("sabaReq"));
      };
    }
    const tb = $("#toBoard"); if (tb) tb.onclick = () => openOnBoard(req.id);
    if ($("#fill")) $("#fill").onclick = async () => {
      if (!gateOk()) return toastLocal(GATE_TXT);
      if (isSearchPage(norm(deepText()))) { openAddForm(true); return; }
      const r = fill(req, { explicit: true });
      const fr = await askFrames("sabaFillCmd", "sabaRep_");
      fr.forEach(x => Object.assign(r, x.r)); lastReport = { ...lastReport, ...r };
      render(); const n = Object.values(r).filter(v => v === "ok").length;
      toastLocal(n ? `تعبّت ${n} خانة` : "ما لقيت خانات — اضغط «نسخ تقرير فني» وأرسله");
    };
    $("#auto").onchange = e => { auto = e.target.checked; chrome.storage.local.set({ sabaAuto: auto }); };
    $("#diag").onclick = async () => {
      const fr = await askFrames("sabaDiagCmd", "sabaDiag_");
      const frames = [...document.querySelectorAll("iframe, frame")].map(f => { const r = f.getBoundingClientRect(); return `iframe src=${String(f.src).slice(0, 140)} id=${f.id} @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
      const { sabaDocMiss: dm } = await chrome.storage.local.get("sabaDocMiss");     // آخر مرة ما عرفت الطبيب: الاسم اللي عندنا + خيارات صحة
      const docTxt = dm ? `\n--doctor-miss ${new Date(dm.at).toLocaleTimeString("en-GB")}--\nwant: ${dm.names.join(" | ")}\nseha: ${dm.seha || "-"}\nopts: ${dm.opts.map(o => String(o).trim().slice(0, 60)).join(" | ")}\nlearned: ${docLearn[docKey(req)] || "-"}` : "";
      const txt = "SABA-DIAG v" + chrome.runtime.getManifest().version + "\n--frames--\n" + (frames.join("\n") || "none") + "\n" + diagText() + docTxt + fr.map(x => "\n==== FRAME ====\n" + x.txt).join("");
      try { await navigator.clipboard.writeText(txt); } catch { const t = document.createElement("textarea"); t.value = txt; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
      toastLocal(`انسخ التقرير (${fr.length} إطار) — الصقه لـ Claude`);
    };
    $("#closeReq").onclick = () => chrome.storage.local.remove("sabaReq");
    if (reqImg?.id === req.id) {
      const open = () => { try { chrome.runtime.sendMessage({ type: "SABA_OPEN_IMG" }); } catch { toastLocal("حدّث الصفحة (F5) وجرّب"); } };
      $("#viewImg").onclick = open; $("#viewImg2").onclick = open;
      const im = root.querySelector("#viewImg img");
      if (im) { im.onerror = () => { im.remove(); }; im.src = reqImg.url; }          // لو صحة منعت عرض الصورة هنا، الزر يفتحها في تبويب
    }
    if ($("#done")) $("#done").onclick = () => {
      if (!req || !canDone()) return;                                              // ضغطتين ورا بعض / ما تعبّى
      const psl = newestPsl || "";               // رقم PSL يُلتقط تلقائياً من صفحة صحة (بدون خانة)
      // كل «تم الرفع» في خانة لحاله (sabaDone_<وقت>) لين اللوحة تأكد إنها حفظته — كذا ضغطتين ورا بعض ما تمسح وحدة الثانية
      const at = Date.now(), d = { id: req.id, ref: req.ref, psl, at };
      chrome.storage.local.set({ ["sabaDone_" + at]: d, sabaDone: d, sabaHidden: hideId(req.id), sabaDoneLog: logDone(req.id, req.reopenN) }, () => {
        chrome.storage.local.remove("sabaReq");
        toastLocal("تم ✓ — بيتحدث الطلب في لوحة الموظفين");
      });
    };
    root.querySelectorAll(".cp").forEach(btn => btn.onclick = async () => {
      const v = String(req[btn.dataset.k] || "");
      try { await navigator.clipboard.writeText(v); } catch { const t = document.createElement("textarea"); t.value = v; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
      btn.style.color = "var(--ok)"; setTimeout(() => btn.style.color = "", 900);
    });
    bindPaste();
    if (acc.state === "picker") highlightPicker(req);
    const sw = $("#swAcc"); if (sw) sw.onclick = () => switchAccount(true);
  }
  function updateDots() {
    root.querySelectorAll("[data-s]").forEach(d => { d.className = "s " + (lastReport[d.dataset.s] || ""); });
    if (req && $("#noDone") && (markFilled() || canDone())) render();             // تعبّت خانتين → يطلع «تم الرفع»
  }
  function bindPaste() {
    const ta = $("#paste"); if (!ta) return;
    ta.addEventListener("paste", e => {
      const t = (e.clipboardData || window.clipboardData).getData("text");
      const m = /SABA_SEHA:(\{[\s\S]*\})/.exec(t || "");
      e.preventDefault();
      if (!m) return toastLocal("هذا مو طلب من لوحة الموظفين");
      try { useReq(JSON.parse(m[1])); } catch { toastLocal("ما قدرت أقرأ الطلب"); }
    });
  }
  let tt;
  function toastLocal(msg) {
    if (!TOP) return;
    let t = $("#t"); if (!t) { t = document.createElement("div"); t.id = "t"; t.className = "k0"; globalThis.sabaMode?.(t); $("#p").parentNode.append(t); }   // (1.15.1) فوق داخل اللوحة — تحت كانت تغطي زر الوصول
    t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, Math.max(2600, msg.length * 70));
  }
  // سحب اللوحة من رأسها لأي مكان (وتنحفظ)، والضغط بدون سحب = تصغير/تكبير
  const clampPos = (x, y) => [Math.max(4, Math.min(innerWidth - 60, x)), Math.max(4, Math.min(innerHeight - 40, y))];
  function placeAt(x, y) { [x, y] = clampPos(x, y); host.style.left = x + "px"; host.style.top = y + "px"; host.style.bottom = "auto"; }
  const dragStart = () => {}, dragEnd = () => dodge();
  {
    const hd = $("#hd"); let st = null;
    hd.addEventListener("pointerdown", e => { if (e.button !== 0) return; const r = host.getBoundingClientRect(); st = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, moved: false }; hd.setPointerCapture(e.pointerId); });
    hd.addEventListener("pointermove", e => {
      if (!st) return; const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) < 5) return;
      if (!st.moved) dragStart();
      st.moved = true; hd.classList.add("drag"); placeAt(st.l + dx, st.t + dy);
    });
    hd.addEventListener("pointerup", () => {
      if (!st) return; const moved = st.moved; st = null; hd.classList.remove("drag");
      if (moved) { const r = host.getBoundingClientRect(); chrome.storage.local.set({ sabaPos2: { x: r.left, y: r.top } }); dragEnd(); return; }
      setMin(!minimized); if (!minimized) render();
    });
    hd.addEventListener("dblclick", () => { host.style.left = "12px"; host.style.top = "56px"; host.style.bottom = "auto"; chrome.storage.local.remove("sabaPos2"); dodge(); });
    addEventListener("resize", () => { if (host.style.top && host.style.top !== "auto") placeAt(parseFloat(host.style.left), parseFloat(host.style.top)); });
  }

  // ---------- استلام الطلب عن طريق اسم النافذة (احتياط لو الجسر ما اشتغل) ----------
  try {
    if (String(window.name).startsWith("SABA_SEHA:")) {
      const payload = JSON.parse(window.name.slice(10)); window.name = "";
      chrome.storage.local.set({ sabaReq: payload, sabaNavFor: "", sabaAddFor: "", sabaSwFor: "" });
    }
  } catch (e) { console.warn("saba name", e); }

  // ---------- فتح نموذج «إضافة إجازة مرضية» تلقائياً ----------
  // (فتح النموذج ما يخصم نقاط — الخصم يكون عند «تحقق/حفظ» واللي ما نضغطها أبداً)
  const textEls = t => {
    const all = deepAll("a, button, span, li, div, p")
      .filter(el => !el.closest("#saba-seha-host") && el.childElementCount <= 2 && norm(el.textContent) === norm(t));
    const out = all.filter(el => !all.some(o => o !== el && el.contains(o)));   // الأعمق فقط
    if (out.length) return out;
    // (1.9.8) احتياط: العنوان داخل عنصر فيه أيقونات كثيرة (ما كان يلقاه و«افتح النموذج» ما يسوي شي)
    return deepAll("a, button, span, li, div, p, [role=menuitem], [role=button]").filter(el => !el.closest("#saba-seha-host") && norm(ownText(el)) === norm(t));
  };
  const clickable = el => el.closest("a, button, [role=button], [role=menuitem]") || el;
  const evAt = el => { const r = el.getBoundingClientRect(); return { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
  const realClick = el => { el = clickable(el); const o = evAt(el);
    [["pointerdown", PointerEvent], ["mousedown", MouseEvent], ["pointerup", PointerEvent], ["mouseup", MouseEvent], ["click", MouseEvent]].forEach(([t, C]) => el.dispatchEvent(new C(t, o))); };
  // قائمة «الخدمات» في صحة تنفتح بمرور الماوس (مو بالضغط)
  const hover = el => { for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) { const o = evAt(el);
    [["pointerover", PointerEvent], ["mouseover", MouseEvent], ["mousemove", MouseEvent]].forEach(([t, C]) => n.dispatchEvent(new C(t, o)));
    [["pointerenter", PointerEvent], ["mouseenter", MouseEvent]].forEach(([t, C]) => n.dispatchEvent(new C(t, { ...o, bubbles: false }))); } };
  let navBusy = false, navRef = "", navTries = 0, navNext = 0, navUntil = Date.now() + 120000;
  async function openAddForm(force) {
    if (!TOP || !req || req.dateLock) return;
    if (!gateOk()) { if (force) toastLocal(GATE_TXT); return; }
    if (navBusy) { if (force) toastLocal("لحظة… أفتح النموذج"); return; }
    const t = norm(deepText());
    if (isFormPage(t)) { if (force) toastLocal("النموذج مفتوح ✓"); return; }     // النموذج مفتوح
    if (force) { navTries = 0; navNext = 0; }
    if (/حسابات صحه طبي|تسجيل الدخول/.test(t) && !/مرحبا بك/.test(t)) return;   // لسى ما دخل / يختار الحساب
    if (accountState(req).state === "wrong") { if (auto || force) await switchAccount(force); return; }   // الحساب غلط → نبدّله أول
    if (navRef !== req.ref) { navRef = req.ref; navTries = 0; navNext = 0; }
    if (!force && Date.now() < navNext) return;
    navBusy = true;
    try {
      const st = await chrome.storage.local.get(["sabaNavFor", "sabaAddFor"]);
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const find = async (txt, tries) => { for (let i = 0; i < tries; i++) { const el = textEls(txt).find(visible); if (el) return el; await wait(250); } return null; };
      const r0 = req;
      const clickAdd = async add => { if (req !== r0) return; await chrome.storage.local.set({ sabaAddFor: req.ref }); realClick(add); toastLocal("فتحت نموذج إضافة الإجازة"); };
      // 1) صفحة البحث مفتوحة وفيها زر الإضافة → نضغطه (مرة لكل طلب، أو دايماً لو ضغط الموظف «افتح النموذج»)
      let add = textEls("إضافة إجازة مرضية").find(visible);
      if (add) { if (force || st.sabaAddFor !== req.ref) await clickAdd(add); return; }
      // 2) من الصفحة الرئيسية: الخدمات ← الإجازات المرضية (نعيد المحاولة لين تحمّل القائمة)
      if (!force && navTries >= 6) return;
      navTries++; navNext = Date.now() + 2500;
      let link = textEls("الإجازات المرضية").find(visible);
      if (!link) {
        const svc = await find("الخدمات", 12); if (!svc) return;
        hover(svc); link = await find("الإجازات المرضية", 6);                       // تنفتح بالمرور
        if (!link) { realClick(svc); hover(svc); link = await find("الإجازات المرضية", 8); }
        if (!link) link = textEls("الإجازات المرضية")[0] || null;                   // موجودة بس مخفية → نضغطها مباشرة
      }
      if (req !== r0) return;                                                     // انقفل الطلب أثناء التنقل
      if (!link) { if (navTries >= 6 || force) toastLocal("افتح: الخدمات ← الإجازات المرضية ← إضافة"); return; }
      await chrome.storage.local.set({ sabaNavFor: req.ref });
      hover(link); realClick(link);
      add = await find("إضافة إجازة مرضية", 60);                                  // نستنى صفحة البحث لين 15 ثانية
      if (add && (force || st.sabaAddFor !== req.ref)) await clickAdd(add);
    } finally { navBusy = false; }
  }
  // الصفحة الرئيسية أحياناً تحمّل بدون تغييرات نلقطها — نحاول كل ثانيتين لمدة دقيقتين بعد وصول الطلب
  setInterval(() => { if (alive() && TOP && auto && navActive() && !document.hidden) openAddForm(); }, 2000);

  // القائمة تتحدث كل دقيقة من اللوحة — لو وقفت نبيّن تنبيه
  let lastStale = null;
  setInterval(() => { if (!alive() || !TOP || req || minimized) return; const st = queueStale(); if (st !== lastStale) { lastStale = st; render(); } }, 20000);

  // ---------- تشغيل ----------
  chrome.storage.local.get("sabaReqImg", d => { reqImg = d.sabaReqImg || null; if (reqImg && req?.id === reqImg.id) render(); });
  chrome.storage.local.get(["sabaReq", "sabaAuto", "sabaQueue", "sabaHidden", "sabaPos2", "sabaShowFields", "sabaAlert", "sabaDup", "sabaDoneLog", "sabaFilled2"], d => {
    doneLog = d.sabaDoneLog || {}; filledIds = d.sabaFilled2 || {}; chrome.storage.local.remove("sabaFilled");
    dupInfo = d.sabaDup && Date.now() - d.sabaDup.at < 30 * 60000 ? d.sabaDup : null;
    loadUnacked();
    req = d.sabaReq || null; auto = d.sabaAuto !== false; showFields = !!d.sabaShowFields; sehaAlert = d.sabaAlert || null;
    if (TOP && d.sabaPos2) placeAt(d.sabaPos2.x, d.sabaPos2.y);
    queue = d.sabaQueue?.items || []; queueAt = d.sabaQueue?.at || 0; queueSrc = d.sabaQueue?.src || ""; hidden = d.sabaHidden || {}; chrome.storage.local.remove("sabaDoneIds");
    if (req && !fillActive()) { req = null; if (TOP) chrome.storage.local.remove("sabaReq"); }   // طلب قديم → نتجاهله
    setMin(!req);                                                                             // بدون طلب: اللوحة مصغّرة وما تزعج
    if (TOP) document.documentElement.append(host);
    render();
    if (req && auto) setTimeout(() => { if (!gateOk()) return; fill(req); render(); if (navActive()) openAddForm(); }, 900);
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (TOP && req) for (const [k, c] of Object.entries(ch)) if (k.startsWith("sabaAutoRep_") && c.newValue?.id === req.id) { lastReport = { ...lastReport, ...c.newValue.r }; updateDots(); }
    if (!TOP && ch.sabaFillCmd?.newValue && req && gateOk()) { const r = fill(req, { explicit: true }); chrome.storage.local.set({ ["sabaRep_" + FID]: { at: ch.sabaFillCmd.newValue.at, r } }); }
    if (!TOP && ch.sabaDiagCmd?.newValue) chrome.storage.local.set({ ["sabaDiag_" + FID]: { at: ch.sabaDiagCmd.newValue.at, txt: diagText() } });
    if (ch.sabaAuto) auto = ch.sabaAuto.newValue !== false;
    if (ch.sabaLock && TOP) {
      lockInfo = ch.sabaLock.newValue || null;
      if (req && lockInfo?.id === req.id) {
        if (!lockInfo.ok) { setMin(false); toastLocal(lockInfo.reason === "taken" ? `🔒 المراجع صار عند ${lockInfo.by}` : "⏱ انتهى وقتك على المراجع — صار متاح لغيرك"); actAt = 0; }
        render();
      }
    }
    if (ch.sabaDup && TOP) {
      dupInfo = ch.sabaDup.newValue || null;
      if (dupInfo) {
        hidden = hideId(dupInfo.id); chrome.storage.local.set({ sabaHidden: hidden, sabaDoneLog: logDone(dupInfo.id, queue.find(q => q.id === dupInfo.id)?.reopenN) });   // نشيله من قائمة الطلبات (وما يرجع)
        setMin(false); toastLocal("⚠ هذا الطلب تم رفعه مسبقاً");
      }
      render();
    }
    if (ch.sabaAlert && TOP) { sehaAlert = ch.sabaAlert.newValue || null; if (sehaAlert) { setMin(false); toastLocal("⚠ صحة أضافت خانة جديدة"); } render(); }
    if (ch.sabaQueue) {
      const sig = () => JSON.stringify(pendingQ().map(q => [q.id, q.type, q.branch, q.patientName, q.lockedBy || ""]));
      const lk = () => req ? queue.find(q => q.id === req.id)?.lockedBy || "" : "";
      const before = sig(), wasStale = queueStale(), lkBefore = lk();
      queue = ch.sabaQueue.newValue?.items || []; queueAt = ch.sabaQueue.newValue?.at || 0; queueSrc = ch.sabaQueue.newValue?.src || "";
      if (req) { updateCount(); if (lk() !== lkBefore) render(); }               // تنبيه «فلان فاتح نفس الطلب»
      else if (before === sig() && wasStale === queueStale()) updateCount();  // نبضة كل دقيقة بدون تغيير → لا نعيد الرسم
      else if (!minimized) render(); else updateCount();
    }
    if (ch.sabaHidden) hidden = ch.sabaHidden.newValue || {};
    if (ch.sabaDoneLog) { doneLog = ch.sabaDoneLog.newValue || {}; if (TOP) { updateCount(); if (!req && !minimized) render(); } }
    if (Object.keys(ch).some(k => k.startsWith("sabaDone_"))) loadUnacked();
    if (ch.sabaReqImg && TOP) { reqImg = ch.sabaReqImg.newValue || null; if (req && (!reqImg || reqImg.id === req.id)) render(); }
    // (1.9.4) نفس الطلب وتعدّلت بياناته في اللوحة → نحدّث ونعبّي الخانات اللي تغيّرت بس (مو طلب جديد)
    if (ch.sabaReq && ch.sabaReq.oldValue?.id && ch.sabaReq.oldValue.id === ch.sabaReq.newValue?.id) {
      const o = ch.sabaReq.oldValue, n = ch.sabaReq.newValue;
      req = n;
      if (TOP) {
        const changed = Object.keys(FIELD_LABELS).filter(k => String(o[k] ?? "") !== String(n[k] ?? "")).map(k => FIELD_LABELS[k]);
        if (changed.length) toastLocal("✎ تعدّل من اللوحة: " + changed.slice(0, 3).join("، "));
        render();
      }
      if (auto && fillActive()) setTimeout(() => { if (!gateOk()) return; fill(req); if (TOP) render(); }, 200);
      return;
    }
    if (ch.sabaReq) {
      req = ch.sabaReq.newValue || null; lastReport = {}; newestPsl = ""; fixOpen = false; upSent = "";
      if (TOP) chrome.storage.local.get(null, all => { const ks = Object.keys(all).filter(k => k.startsWith("sabaAutoRep_") && all[k]?.id !== req?.id); if (ks.length) chrome.storage.local.remove(ks); });
      if (req) { setMin(false); render(); if (auto) setTimeout(() => { if (!gateOk()) return toastLocal(GATE_TXT); fill(req); render(); openAddForm(); }, 300); toastLocal("وصل طلب جديد من لوحة الموظفين"); }
      else { setMin(false); render(); }                                 // (1.9.7) بعد «تم الرفع»: الأداة تظل مفتوحة على «▶ الطلب التالي» (زي 1.8.8) — ما تتصغّر
    }
    if (!TOP && ch.sabaReq) return;
  });

  // صحة تطبيق صفحة واحدة: نراقب تغيّر الصفحة وظهور خانات جديدة
  let deb;
  const mo = new MutationObserver(muts => {
    if (!alive()) { mo.disconnect(); return; }
    if (muts.every(m => host.contains(m.target) || m.target === host)) return;
    clearTimeout(deb);
    deb = setTimeout(() => {
      scanPsl(); healthCheck(); gateCheck();
      if (auto && fillActive() && gateOk()) { fill(req); updateDots(); if (navActive()) openAddForm(); }
      const pslIn = $("#psl"); if (pslIn && newestPsl && !pslIn.value) pslIn.value = newestPsl;
      const acc = $(".acc"); if (req && acc) { const st = accountState(req).state; if (!acc.classList.contains(st)) render(); }
      if (req && /حسابات صحة طبي/.test(document.body.innerText)) highlightPicker(req);
    }, 450);
  });
  mo.observe(document.body, { childList: true, subtree: true });
  setInterval(() => { if (alive() && auto && fillActive() && shadowHosts.length && !document.hidden && gateOk()) { fill(req); updateDots(); } }, 2000);
  if (TOP) setInterval(() => { if (alive() && !document.hidden) gateCheck(); }, 3000);
  addEventListener("hashchange", () => setTimeout(() => render(), 500));

  /* ---------- (1.11.0) «🔍 افتح في صحة» من استفسارات اللوحة ----------
     في نفس تبويب صحة (بدون تحديث ولا صفحة جديدة): نبدّل لحساب الفرع ← الإجازات المرضية ← نكتب الهوية ← بحث */
  const SR_MAX = 90000;
  let srBusy = false;
  const srWait = ms => new Promise(r => setTimeout(r, ms));
  const srFresh = c => !!c && c.at && Date.now() - c.at < SR_MAX && !c.done;
  const srSt = (c, step) => chrome.storage.local.set({ sabaSearchSt: { at: c.at, step, t: Date.now() } });
  // (1.12.3) نبض صحة: الصفحة مفتوحة ومسجّلة دخول؟ (كمبيوتر البيت يقول للبوت إنه جاهز يفحص الاستفسارات)
  if (TOP && /(^|\.)seha\.sa$/i.test(location.hostname) && !/sickleave/i.test(location.hostname)) {
    const beat = () => { try { if (chrome.runtime?.id) chrome.storage.local.set({ sabaSehaAlive: { at: Date.now(), acct: String(currentAccountText() || "").slice(0, 120), login: /Account\/Login/i.test(location.hash) } }); } catch { /* الأداة انعادت */ } };
    setTimeout(beat, 4000); setInterval(beat, 60000);
  }
  // (1.12.0) وضع «حالة» (فحص صحة للواتساب من كمبيوتر البيت): النتيجة ترجع للوحة بدل ما نوقف للموظف
  const srRes = (c, o) => c?.mode === "status" ? chrome.storage.local.set({ sabaSearchRes: { at: c.at, ...o, t: Date.now() } }) : null;
  const srClean = el => String(el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim();
  function srRead() {
    for (const tb of deepAll("table").filter(visible)) {
      const trs = [...tb.querySelectorAll("tbody tr")].filter(tr => tr.children.length > 1 && srClean(tr));
      const rows = trs.map(tr => [...tr.children].map(srClean));
      if (rows.length) { let H = [...tb.querySelectorAll("thead th, thead td")].map(srClean); if (!H.length) H = [...tb.querySelectorAll("tr th")].map(srClean); return { headers: H, rows, els: trs }; }
    }
    const CELL = "[role=cell], [role=gridcell], mat-cell, .mat-cell, .mat-mdc-cell";
    const rws = deepAll("[role=row], mat-row, .mat-row, .mat-mdc-row").filter(r => visible(r) && r.querySelector(CELL));
    if (rws.length) return { headers: deepAll("[role=columnheader], mat-header-cell, .mat-header-cell, .mat-mdc-header-cell").filter(visible).map(srClean), rows: rws.map(r => [...r.querySelectorAll(CELL)].map(srClean)), els: rws };
    return null;
  }
  const srLoading = () => deepAll("mat-spinner, mat-progress-spinner, .spinner, .loader, .loading, [role=progressbar], ngx-spinner, .ngx-spinner-overlay, .dataTables_processing").some(visible);
  async function srResults(g) {
    // (1.12.1) ما نقبل إلا صفوف فيها نفس الهوية — قبل كانت الجدول القديم (كل الطلبات) يُقرأ قبل ما توصل نتيجة البحث
    const id = String(g.id), t0 = Date.now();
    await srWait(1500);
    let r = null, empty = 0;
    while (Date.now() - t0 < 40000) {
      r = srRead();
      if (!srLoading()) {
        if (r && r.rows.some(x => x.join(" ").includes(id))) break;
        if (!r && (deepAll(".dataTables_empty").some(visible) || /لم يعثر على|لا توجد|لا يوجد|no data|no records|لم يتم العثور|لا يوجد نتائج/i.test(deepText()))) { if (++empty >= 3) break; } else empty = 0;   // صحة: «لم يعثر على أية سجلات»
      }
      await srWait(500);
    }
    const mine = r ? r.rows.filter(x => x.join(" ").includes(id)) : [];
    srSt(g, `f:rows ${r ? r.rows.length : "-"} mine ${mine.length} ${Math.round((Date.now() - t0) / 1000)}s`);
    const out = { headers: r ? r.headers : [], rows: mine, ...(mine.length || !r ? {} : { note: "other-rows" }) };
    return out;
  }
  /* (1.12.3) نفتح «👁» لكل صف (أحدث 3) ونقرأ التفاصيل (تواريخ الإجازة الحقيقية) ثم نرجع — ما نضغط غير العين */
  // (1.12.4) زر الرجوع من صفحة تفاصيل الإجازة (👁 يفتح صفحة داخل الإطار، مو نافذة)
  const srBackBtn = () => deepAll("button, a, [role=button], input[type=button]").filter(visible)
    .find(b => { const t = norm(b.value || b.textContent || ""); return t.length < 25 && /(^|\s)(رجوع|الرجوع|عوده|العوده|اغلاق|الغاء الرجوع)(\s|$)/.test(t); });
  const srModal = () => deepAll("[role=dialog], mat-dialog-container, .modal.show, .modal.in, .p-dialog, .cdk-overlay-pane, .swal2-popup").filter(visible).pop() || null;
  function srEye(tr) {
    // (1.12.9) صحة: <a title="عرض" onclick="Show(..)"><i class="fa fa-eye"> — ولا نلمس «تعديل» (Create) أو «طباعة» (Print) أبد
    const exact = tr.querySelector('a[onclick^="Show"], a[title="عرض"]') || tr.querySelector("i.fa-eye")?.closest("a, button");
    if (exact) return exact;
    const cands = [...tr.querySelectorAll("button, a, [role=button], i, svg, img, span, mat-icon")].filter(visible);
    const sig = el => `${el.className?.baseVal ?? el.className ?? ""} ${el.getAttribute?.("title") || ""} ${el.getAttribute?.("aria-label") || ""} ${el.getAttribute?.("mattooltip") || ""} ${el.getAttribute?.("src") || ""} ${el.tagName === "MAT-ICON" ? el.textContent : ""}`;
    let el = cands.find(e => /eye|view|visibility|عرض|تفاصيل|preview|show/i.test(sig(e)));
    if (!el) el = cands.filter(e => (/^(BUTTON|A)$/.test(e.tagName) || e.getAttribute?.("role") === "button") && !/تعديل|طباعه|طباعة|print|pencil|edit|Create|Print/i.test(sig(e) + " " + (e.getAttribute?.("onclick") || ""))).pop();
    return el ? (el.closest("button, a, [role=button]") || el) : null;
  }
  // (1.12.8) صفحة التفاصيل كلها خانات (القيم مو نص) → نقرأ العنوان وجنبه [القيمة]
  function srPageText() {
    const out = [];
    const walk = n => {
      if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, " ").trim(); if (t) out.push(t); return; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|SVG)$/i.test(n.tagName) || n.id === "saba-seha-host") return;
      if (n.tagName === "INPUT" || n.tagName === "TEXTAREA") { if (!/^(hidden|checkbox|radio|button|submit)$/i.test(n.type || "")) out.push(`[${String(n.value || "").trim()}]`); return; }
      if (n.tagName === "SELECT") { out.push(`[${n.selectedOptions?.[0]?.text?.trim() || ""}]`); return; }
      if (n.shadowRoot) walk(n.shadowRoot);
      for (const c of n.childNodes) walk(c);
    };
    try { walk(document.body); } catch { /* */ }
    return out.join(" ");
  }
  const srDet = (g, k, o) => chrome.storage.local.set({ sabaDetailRes: { at: g.at, idx: k, how: o.how || "", err: o.err || "", text: String(o.text || "").replace(/\s+/g, " ").slice(0, 3500), t: Date.now() }, sabaDetail: { at: g.at, idx: k, done: true, t: Date.now() } });
  async function srDetailOne(g, k) {
    const id = String(g.id), r = srRead(), trs = r ? r.els.filter(tr => srClean(tr).includes(id)) : [];
    const tr = trs[k]; if (!tr) return srDet(g, k, { err: "no-row" });
    const eye = srEye(tr); if (!eye) return srDet(g, k, { err: "no-eye" });
    const txt0 = deepText(), t0 = Date.now();
    realClick(eye);
    while (Date.now() - t0 < 15000) {                                           // نفس الصفحة (نافذة/تغيّر داخلي) — لو انفتحت صفحة جديدة هالسكربت يموت والجديد يكمل
      await srWait(500);
      if (srLoading()) continue;
      const m = srModal();
      if (m && srClean(m).length > 30) { await srWait(800); return srDet(g, k, { text: srPageText(), how: "modal" }); }
      const t = deepText(); if (t !== txt0 && Math.abs(t.length - txt0.length) > 80) { await srWait(1200); return srDet(g, k, { text: srPageText(), how: "inline" }); }
    }
    return srDet(g, k, { err: "no-change" });
  }
  /* (1.15.0) ملف الإجازة من صحة (نفس زر «طباعة» في صفحة الإجازة) — بس للمكتملة. نطلب الملف من ورا الشاشة بدون ما نضغط شي */
  const blobB64 = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = rej; fr.readAsDataURL(b); });
  const isPdf = async b => !!b && b.size > 500 && (await b.slice(0, 4).text()) === "%PDF";
  async function srPdf(g) {
    const r = srRead(), id = String(g.id);
    const trs = r ? r.els.filter(tr => srClean(tr).includes(id)) : [];
    if (!trs.length) return { pdfErr: "no-row" };
    const H = r.headers || [];
    let si = H.findIndex(h => /حالة الطلب|^الحالة/.test(h)); if (si < 0) si = H.findIndex(h => /حال/.test(h) && !/الدفع/.test(h));
    const stOf = tr => si >= 0 && tr.children[si] ? srClean(tr.children[si]) : srClean(tr);
    const psl = String(g.psl || "").trim().toUpperCase();
    let k = psl ? trs.findIndex(tr => srClean(tr).toUpperCase().includes(psl)) : -1;
    if (k < 0) k = trs.findIndex(tr => /مكتمل/.test(stOf(tr)));                     // أحدث إجازة مكتملة
    if (k < 0) return { pdfErr: "not-complete", pdfSt: stOf(trs[0]) };
    const tr = trs[k], st = stOf(tr);
    if (!/مكتمل/.test(st)) return { pdfErr: "not-complete", pdfSt: st };
    const html = tr.outerHTML, m = html.match(/Print\D{0,8}(\d{5,})/i) || html.match(/Show\D{0,8}(\d{5,})/i);
    if (!m) return { pdfErr: "no-print", pdfSt: st };
    const base = location.origin;
    const tokOf = d => d.querySelector('input[name="__RequestVerificationToken"]')?.value || "";
    const getPdf = async (sid, idn, cid, tok) => {
      const fd = new FormData(); fd.append("SickLeaveId", sid); fd.append("IdNumber", idn); fd.append("CompanionId", cid || ""); if (tok) fd.append("__RequestVerificationToken", tok);
      const res = await fetch(base + "/Signature/GetSickleavePdf", { method: "POST", body: fd, credentials: "include" });
      return res.ok ? res.blob() : null;
    };
    let b = await getPdf(m[1], id, g.cid || "", tokOf(document));
    if (!(await isPdf(b))) {                                                            // احتياط: نفتح صفحة الطباعة (مثل الأيقونة) وناخذ بياناتها منها
      const fd = new FormData(); const t0 = tokOf(document); if (t0) fd.append("__RequestVerificationToken", t0);
      const pr = await fetch(base + "/ar/SickLeave/Print/" + m[1], { method: "POST", body: fd, credentials: "include" });
      const txt = pr.ok ? await pr.text() : "", d = new DOMParser().parseFromString(txt, "text/html");
      const v = re => (txt.match(re) || [])[1] || "";
      const sid = v(/\bId\s*=\s*['"]?(\d{5,})/) || m[1], idn = v(/PatientId\s*=\s*['"]?(\d{10})/) || id, cid = d.querySelector("#CompanionIdNumber")?.value || g.cid || "";
      b = await getPdf(sid, idn, cid, tokOf(d));
    }
    if (!(await isPdf(b))) return { pdfErr: "not-pdf", pdfSt: st };
    if (b.size > 2.5 * 1024 * 1024) return { pdfErr: "too-big", pdfSt: st };
    return { pdf: { b64: await blobB64(b), size: b.size }, pdfSt: st, pdfRow: k };
  }
  // صفحة التفاصيل انفتحت كصفحة جديدة داخل الإطار → نقرأها هنا
  if (!TOP && /sickleave/i.test(location.hostname)) setTimeout(() => { try { chrome.storage.local.get("sabaDetail", async d => {
    const j = d?.sabaDetail; if (!j || j.done || Date.now() - j.t > 40000) return;
    const t0 = Date.now(); let t = "";
    while (Date.now() - t0 < 15000) { await srWait(600); if (srLoading()) continue; t = deepText(); if (t.length > 300) { for (let k = 0; k < 10 && !/\[\d{4}-\d{2}-\d{2}\]|\[\d{2}[-\/]\d{2}[-\/]\d{4}\]/.test(srPageText()); k++) await srWait(500); t = srPageText(); break; } }
    srDet({ at: j.at }, j.idx, t ? { text: t, how: "page" } : { err: "empty" });
  }); } catch { /* الأداة انعادت */ } }, 300);
  // (1.12.9) نفس المنشأة لها دورين (مدخل/مدقق) — صفحة البحث تبع «مدخل الإجازات المرضية»
  const currentRoleText = () => [...document.querySelectorAll("body *")]
    .filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host"))
    .map(el => ({ el, r: el.getBoundingClientRect(), t: el.textContent.trim() }))
    .filter(x => x.r.top >= 0 && x.r.top < 110 && x.r.width > 0 && /^(مدخل|مدقق)/.test(x.t) && !/منشأة|منشاه/.test(x.el.parentElement?.textContent || ""))
    .map(x => x.t).join(" | ");
  const accHas = acc => { if (!acc || !norm(currentAccountText() || "").includes(norm(acc.key))) return false; const r = norm(currentRoleText()); return !acc.role || !r || r.includes(norm(acc.role).split(" ")[0]); };
  async function switchAcc(acc) {
    let item = pickAccountItem(acc);
    if (!item) {
      const head = [...document.querySelectorAll("body *")].filter(el => el.childElementCount === 0 && !el.closest("#saba-seha-host") && visible(el))
        .find(el => { const r = el.getBoundingClientRect(); const t = el.textContent.trim(); return r.top >= 0 && r.top < 110 && /مجمع|شركة|عيادات/.test(t) && !/منشأة/.test(t); });
      if (!head) return false;
      realClick(head);
      for (let i = 0; i < 16 && !item; i++) { await srWait(250); item = pickAccountItem(acc); }
    }
    if (!item) return false;
    try { item.box.scrollIntoView({ block: "nearest" }); } catch {}
    await srWait(150); realClick(item.el); return true;
  }
  // معرّف التبويب يبقى بعد إعادة التحميل (صحة تعيد تحميل الصفحة بعد تبديل الحساب — لازم نكمل حنا نفسنا)
  const SR_ME = (() => { try { return sessionStorage.sabaMe ||= Math.random().toString(36).slice(2); } catch { return Math.random().toString(36).slice(2); } })();
  async function srTop(c) {
    if (srBusy || !srFresh(c)) return; srBusy = true;
    try {
      // (1.12.9) أكثر من تبويب صحة مفتوح → واحد بس يشتغل
      await srWait(Math.random() * 400);
      const lk = (await chrome.storage.local.get("sabaSearchLock")).sabaSearchLock;
      if (lk && lk.at === c.at && lk.me !== SR_ME) return;
      await chrome.storage.local.set({ sabaSearchLock: { at: c.at, me: SR_ME } }); await srWait(300);
      if ((await chrome.storage.local.get("sabaSearchLock")).sabaSearchLock?.me !== SR_ME) return;
      await chrome.storage.local.set({ sabaSearchAck: { at: c.at } });
      try { chrome.runtime.sendMessage({ type: "SABA_FOCUS_ME" }); } catch {}
      for (let i = 0; i < 20 && !currentAccountText(); i++) await srWait(500);
      if (!currentAccountText()) { toastLocal("سجّل دخولك في صحة واختر الحساب، وبعدها اضغط «افتح في صحة» مرة ثانية"); srRes(c, { error: "login" }); return srSt(c, "login"); }
      if (c.account && !accHas(c.account)) {
        toastLocal(`أبدّل الحساب إلى: ${c.account.key}…`);
        if (!(await switchAcc(c.account))) { toastLocal(`ما لقيت حساب «${c.account.key}» في قائمتك — بدّله يدوياً واضغط مرة ثانية`); srRes(c, { error: "account" }); return srSt(c, "account"); }
        for (let i = 0; i < 40 && !accHas(c.account); i++) await srWait(300);
        if (!accHas(c.account)) { toastLocal("الحساب ما تبدّل — جرّب مرة ثانية"); srRes(c, { error: "account" }); return srSt(c, "account"); }
        await srWait(1200);
      }
      // الإجازات المرضية ← الهوية ← بحث، ونتأكد إنها تمّت (بعد تبديل الحساب صحة أحياناً تنقل للرئيسية متأخر وتشيل الصفحة)
      const deadline = c.at + (c.mode === "status" ? (c.detail ? 240e3 : 120e3) : 90e3);
      // (1.13.1) عنصر القائمة الجانبية (مو مسار الصفحة فوق «breadcrumb» — هذاك ما يسوي شي)
      const sideLink = () => [...document.querySelectorAll('[role=menuitem], .ant-menu-item')].find(el => visible(el) && el.textContent.trim() === "الإجازات المرضية")
        || textEls("الإجازات المرضية").find(el => visible(el) && !el.closest(".breadcrumb, .breadcrumb-item, nz-breadcrumb")) || null;
      // (1.12.7) نرجع لقائمة الإجازات بالضغط على «الإجازات المرضية» (يطلع من صفحة 👁) — وضع «حالة» بس (كمبيوتر البيت)
      const toList = async () => { const l = sideLink(); if (!l) return; hover(l); realClick(l); await srWait(3000); };
      const go = async (detIdx) => {
        let last = "";
        for (let attempt = 1; attempt <= 3 && Date.now() < deadline; attempt++) {
          if (/لا تملك الصلاحيات/.test(document.body.innerText)) { const home = textEls("الصفحة الرئيسية").find(visible); if (home) { realClick(home); await srWait(2000); } }
          if (!document.querySelector('iframe[src*="sickleave"]')) {               // مو في صفحة الإجازات المرضية → الخدمات ← الإجازات المرضية
            const find = async (txt, tries) => { for (let i = 0; i < tries; i++) { const el = textEls(txt).find(visible); if (el) return el; await srWait(250); } return null; };
            let link = sideLink();
            if (!link) { const svc = await find("الخدمات", 40); if (svc) { hover(svc); link = await find("الإجازات المرضية", 6); if (!link) { realClick(svc); hover(svc); link = await find("الإجازات المرضية", 8); } } }
            if (!link) link = textEls("الإجازات المرضية")[0] || null;
            if (!link) return "nav";
            hover(link); realClick(link);
          } else if (c.mode === "status" && attempt === 1 && detIdx === 0) await toList();   // ممكن الإطار واقف على صفحة تفاصيل من فحص قبل
          srSt(c, `search ${attempt}${detIdx ? " #" + detIdx : ""}`);
          await chrome.storage.local.set({ sabaSearchGo: { at: c.at, id: c.id, n: attempt, mode: c.mode || "", detail: !!c.detail, detIdx, psl: c.psl || "", ...(c.pdf ? { pdf: true, cid: c.cid || "" } : {}) } });
          if (attempt === 1 && !detIdx) toastLocal(`أدوّر على ${c.name || "المراجع"} في الإجازات المرضية…`);
          let st = "";
          for (let i = 0; i < (c.mode === "status" ? 160 : 50) && Date.now() < deadline && !/^(done|nofield|form-open|noperm)/.test(st); i++) { await srWait(400); const x = (await chrome.storage.local.get("sabaSearchSt")).sabaSearchSt || {}; st = x.at === c.at ? x.step || "" : ""; }
          if (st === "noperm" && attempt < 3) {                                    // صفحة «لا تملك الصلاحيات» → الرئيسية ونعيد من الخدمات
            toastLocal("صحة قالت «لا تملك الصلاحيات» — أرجع للرئيسية وأعيد…");
            const home = textEls("الصفحة الرئيسية").find(visible);
            if (home) realClick(home); else location.hash = "#/Dashboard";
            for (let k = 0; k < 20 && document.querySelector('iframe[src*="sickleave"]'); k++) await srWait(300);
            await srWait(2500); continue;
          }
          if (/^(done|nofield|form-open|noperm)/.test(st)) return st;
          last = st;
          await srWait(1500);                                                       // ما خلص — نعيد (الصفحة اتغيّرت تحتنا)
        }
        return "timeout " + (last || "");
      };
      let st = await go(0);
      if (st === "nav") { toastLocal("افتح: الخدمات ← الإجازات المرضية، وبعدها اضغط مرة ثانية"); srRes(c, { error: "nav" }); return srSt(c, "nav"); }
      if (st !== "done") { srRes(c, { error: st }); return st.startsWith("timeout") ? srSt(c, "nofield timeout") : undefined; }
      if (c.mode === "status" && c.detail) {
        // (1.12.7) 👁 ممكن تفتح صفحة جديدة داخل الإطار (السكربت القديم يموت) → السكربت الجديد يقرأ التفاصيل، وإحنا نرجع للقائمة ونعيد للصف اللي بعده
        const part = (await chrome.storage.local.get("sabaSearchPart")).sabaSearchPart || {};
        const res = part.at === c.at ? { headers: part.headers || [], rows: part.rows || [], ...(part.note ? { note: part.note } : {}) } : { headers: [], rows: [] };
        const psl = String(c.psl || "").trim().toUpperCase();
        const pslRow = psl ? res.rows.findIndex(r => r.some(v => String(v).trim().toUpperCase() === psl)) : -1;
        if (pslRow >= 0) res.pslRow = pslRow;                                     // (1.12.9) رمز الخدمة حقنا موجود في الجدول → هي نفسها، ما نحتاج نفتح 👁
        const n = pslRow >= 0 ? 0 : Math.min(3, res.rows.length), details = [];
        for (let i = 0; i < n; i++) {
          if (i > 0) { await toList(); const s2 = await go(i); if (s2 !== "done") { details.push({ err: s2 }); break; } }
          let d = null;
          for (let k = 0; k < 50 && !d && Date.now() < deadline; k++) { await srWait(500); const x = (await chrome.storage.local.get("sabaDetailRes")).sabaDetailRes; if (x && x.at === c.at && x.idx === i) d = x; }
          details.push(d ? { text: d.text || "", how: d.how || d.err || "" } : { err: "no-detail" });
          srSt(c, `f:detail ${i + 1}/${n} ${d ? (d.how || d.err) + " " + String(d.text || "").length : "none"}`);
        }
        await toList();
        srRes(c, { ...res, details });
      }
      return;
    } finally { srBusy = false; }
  }
  async function srFrame(g) {
    if (srBusy || !g || Date.now() - g.at > SR_MAX || g.done || !/sickleave/i.test(location.hostname)) return; srBusy = true;
    try {
      let diag = "";
      for (let i = 0; i < 50; i++) {
        const t = norm(deepText());
        // فيه إجازة مفتوحة (ممكن موظف في نصها) → ما نضغط «رجوع» ونضيّع شغله
        if (isFormPage(t)) { srSt(g, "form-open"); await chrome.storage.local.set({ sabaSearchGo: { ...g, done: true } }); return; }
        // (1.12.5) «لا تملك الصلاحيات لإتمام العملية» داخل الإطار (يصير بعد تبديل الحساب) → الإطار العلوي يرجع للرئيسية ويعيد
        if (/لا تملك الصلاحيات/.test(t)) { if (i >= 4) { srSt(g, "noperm"); return; } await srWait(500); continue; }
        const btn = textEls("بحث").map(clickable).find(el => visible(el) && /^(BUTTON|A|INPUT)$/.test(el.tagName))
          || deepAll("button, input[type=submit], input[type=button], a, [role=button]").find(b => visible(b) && norm(b.value || b.textContent) === "بحث");
        // خانة الهوية: من العنوان («رقم هوية / إقامة المريض /المرافق»)، ولو ما لقيناه: أول خانة نص في نموذج البحث (هي أول خانة فوق يمين)
        // العنوان نفسه (الأعمق) — مو الصندوق اللي فيه العنوان والخانة (كان يختار الخانة اللي تحته: تاريخ هجري)
        const labs = deepAll("label, span, div, p, h6, small").filter(el => el.childElementCount <= 2 && visible(el) && /رقم هويه/.test(norm(el.textContent)) && /المريض/.test(norm(el.textContent)) && norm(el.textContent).length < 60);
        const lab = labs.find(el => !labs.some(o => o !== el && el.contains(o)));
        const isDate = x => !!x && /date|calendar|datepicker|hijri|تاريخ/i.test([x.className, x.placeholder, x.name, x.id, x.parentElement?.className, x.parentElement?.parentElement?.className].join(" "));
        let inp = lab && (controlFor(lab) || controlBelow(lab));
        if (inp && (!/^(INPUT|TEXTAREA)$/.test(inp.tagName) || isDate(inp))) inp = null;
        if (!inp && btn) {
          let box = btn.parentElement; for (let k = 0; k < 8 && box && !box.querySelector("input"); k++) box = box.parentElement;
          inp = box ? [...box.querySelectorAll("input")].find(x => visible(x) && !x.disabled && !x.readOnly && /^(text|search|number|tel|)$/.test(x.type) && !isDate(x)) : null;
        }
        diag = `${lab ? "L" : "-"}${inp ? "I" : "-"}${btn ? "B" : "-"} in=${deepAll("input").filter(visible).length} bt=${deepAll("button").filter(visible).length} ${location.hash.slice(0, 30)} [${deepAll("button, a[role=button]").filter(visible).slice(0, 6).map(b => norm(b.textContent).slice(0, 15)).join("|")}] ${location.pathname.slice(0, 40)}`;
        if (!inp && i >= 3 && (g.backs || 0) < 2) { const bk = srBackBtn(); if (bk) { realClick(bk); g.backs = (g.backs || 0) + 1; await srWait(2500); continue; } }   // (1.12.4) عالقين في صفحة تفاصيل → رجوع للقائمة
        if (inp && (btn || i >= 15)) {                                               // ما لقينا زر «بحث» → Enter في الخانة
          // نفضّي فلاتر البحث القديمة أول («إعادة تعيين») عشان ما يدوّر بتاريخ أو حالة من قبل
          const reset = textEls("إعادة تعيين").map(clickable).find(visible) || deepAll("button").find(b => visible(b) && /اعاده تعيين/.test(norm(b.textContent)));
          if (reset && !g.reset) { realClick(reset); g.reset = true; await srWait(700); continue; }
          try { inp.focus(); } catch {}
          setValue(inp, String(g.id)); await srWait(300);
          if (btn) realClick(btn);
          else { for (const type of ["keydown", "keypress", "keyup"]) inp.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true })); try { inp.form?.requestSubmit?.(); } catch {} }
          await chrome.storage.local.set({ sabaSearchGo: { ...g, done: true } });
          if (g.mode === "status") {
            srSt(g, "f:clicked " + diag);
            const out = await srResults(g);
            if (g.pdf) { srSt(g, "f:pdf"); Object.assign(out, await srPdf(g).catch(e => ({ pdfErr: "err " + String(e?.message || e).slice(0, 60) }))); }
            if (!g.detail) await srRes(g, out);
            else {
              await chrome.storage.local.set({ sabaSearchPart: { at: g.at, ...out } });
              const k = g.detIdx || 0;
              const psl = String(g.psl || "").trim().toUpperCase();
              const hasPsl = psl && out.rows.some(r => r.some(v => String(v).trim().toUpperCase() === psl));
              if (out.rows.length > k && !hasPsl) { await chrome.storage.local.set({ sabaDetail: { at: g.at, idx: k, t: Date.now() } }); srSt(g, "done"); await srDetailOne(g, k); return; }
            }
          }
          return srSt(g, "done");
        }
        await srWait(400);
      }
      srSt(g, "nofield " + diag);
    } finally { srBusy = false; }
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !alive()) return;
    if (TOP && ch.sabaSearch?.newValue && ch.sabaSearch.newValue.at !== ch.sabaSearch.oldValue?.at) srTop(ch.sabaSearch.newValue);
    if (!TOP && ch.sabaSearchGo?.newValue) srFrame(ch.sabaSearchGo.newValue);
    if (TOP && ch.sabaSearchSt?.newValue) {                                          // حالة البحث (من الإطار الداخلي) → تنبيه للموظف
      const st = ch.sabaSearchSt.newValue.step || ""; document.documentElement.dataset.sabaSearch = st;
      if (st === "done") toastLocal("✓ كتبت الهوية وضغطت بحث");
      else if (st.startsWith("nofield")) toastLocal("ما لقيت خانة الهوية في صفحة البحث — اكتبها يدوي");
      else if (st === "form-open") toastLocal("فيه إجازة مفتوحة في صحة — خلّصها أو اضغط «رجوع»، وبعدها اضغط 🔍 مرة ثانية");
    }
  });
  chrome.storage.local.get(["sabaSearch", "sabaSearchAck", "sabaSearchGo"], st => {      // تبويب صحة انفتح بعد الضغطة
    // صحة تعيد تحميل الصفحة بعد تبديل الحساب → نكمل من وين وقفنا (لين ٣ محاولات، ولو البحث ما انرسل للحين)
    if (TOP && srFresh(st.sabaSearch) && st.sabaSearchGo?.at !== st.sabaSearch.at) {
      const c = st.sabaSearch, n = (c.tries || 0) + 1;
      if (n <= 3) chrome.storage.local.set({ sabaSearch: { ...c, tries: n } }, () => setTimeout(() => srTop({ ...c, tries: n }), 2500));
    }
    if (!TOP && st.sabaSearchGo && !st.sabaSearchGo.done) setTimeout(() => srFrame(st.sabaSearchGo), 1500);
  });
})();

// (1.14.0) نشاط الجهاز: أي ضغطة/كتابة/تحريك في أي صفحة → اللوحة تعرف إن الكمبيوتر مستخدم (اللوحات اللي محد يستخدم جهازها توقف قراءاتها)
(() => { let t = 0; const mark = () => { const n = Date.now(); if (n - t < 15000) return; t = n; try { chrome.storage.local.set({ sabaActiveAt: n }); } catch { /* الأداة تحدّثت */ } };
  for (const e of ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"]) addEventListener(e, mark, { capture: true, passive: true }); })();
