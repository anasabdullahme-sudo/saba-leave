// (3.2.0) «منصه»: أنس يرسل بيانات مراجع (فرع، اسم، جوال، هوية) → نبحث في صحة. لو أكثر من مراجع كل واحد لحاله
const latin = s => String(s || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
export const MANASA_RE = /منص[هة]/;
export const BR_WORDS = [[/سابا\s*(١|1)(?![\d٠-٩])|البوادي|بوادي/, "bawadi"], [/الحرمين|حرمين/, "haramain"], [/السليمانيه|السليمانية|سليمانيه|سليمانية/, "sulaimaniyah"], [/الزهراء|تاله|تالة|تالا/, "tala"], [/وطنك|(^|\s)صفا(\s|$)|الصفا/, "watanak"]];
const brOf = line => (BR_WORDS.find(([re]) => re.test(line)) || [])[1] || "";
export function parseManasa(text) {
  const lines = String(text || "").split(/\r?\n/).map(l => l.trim());
  // كتل: سطر فاضي يفصل، ولو كتلة فيها أكثر من هوية نقسمها عند سطر الفرع
  let blocks = []; let cur = [];
  for (const l of lines) { if (!l) { if (cur.length) blocks.push(cur); cur = []; } else cur.push(l); }
  if (cur.length) blocks.push(cur);
  const ids = ls => ls.join(" ").match(/(?<![\d٠-٩])[12١٢][\d٠-٩]{9}(?![\d٠-٩])/g) || [];
  blocks = blocks.flatMap(b => {
    if (ids(b).length <= 1) return [b];
    const out = []; let c2 = [];
    for (const l of b) { if (brOf(l) && c2.some(x => /\d|[٠-٩]/.test(x))) { out.push(c2); c2 = []; } c2.push(l); }
    if (c2.length) out.push(c2);
    return out;
  });
  const one = blocks.length === 1;
  return blocks.map(b => {
    const t = latin(b.join("\n"));
    const id = (t.match(/(?<!\d)[12]\d{9}(?!\d)/) || [])[0] || "";
    const pm = t.match(/(?<!\d)(?:\+?966\s?|0)(5\d{8})(?!\d)/), phone = pm ? "0" + pm[1] : "";
    const branch = b.map(brOf).find(Boolean) || "";
    const name = b.find(l => /[؀-ۿ]/.test(l) && !brOf(l) && !MANASA_RE.test(l) && !/^سابا\s*[\d٠-٩]*$/.test(l) && l.split(/\s+/).length <= 5 && !/\d|[٠-٩]/.test(l)) || "";
    return { id, phone, branch, name, want: MANASA_RE.test(b.join(" ")) || (one && MANASA_RE.test(text)), raw: b.join(" · ").slice(0, 120) };
  }).filter(x => x.id || x.phone);
}
