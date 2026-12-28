// (3.8.5) شيت الإدارة الجديد: «File Number» = رقم الملف، و«Patient ID» = رقم الهوية. وكل صورة تروح لصاحبها (ECG من القروب، بانوراما من جهاز الأشعة)
// أرقام وهويات وصور وهمية كلها. كل مراجع له لون، ونقرا اللون من الملف اللي يطلع
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { Readable } from "node:stream";
const ST = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-")); process.env.STORE_DIR = ST; process.env.PANO_KEY = "t";
const ExcelJS = (await import("exceljs")).default, JSZip = (await import("jszip")).default, { Jimp } = await import("jimp"), E = await import("../ecg.js");
let ok = 0, bad = 0; const eq = (n, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { ok++; if (process.env.V) console.log("✅ " + n); } else { bad++; console.log(`❌ ${n}\n   طلع: ${g}\n   المفروض: ${w}`); } };
async function sheet(rows) { const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("S"); for (const r of rows) ws.addRow(r); return Buffer.from(await wb.xlsx.writeBuffer()); }
const read = async rows => { const s = await E._readSheet(await sheet(rows)); return s && [s.rows.map(x => x.num), s.prows.map(x => x.num)]; };
const P = ["7000001", "7000002", "7000003", "7000004"], NAT = ["1070000021", "2170000030", "1070000040", "1070000010"], EC = "E.C.G", PX = "Panoramic X-Ray";   // الهويات جواها أرقام تشبه ملفات غيرهم

/* ---------- قراءة العناوين ---------- */
const two = (h, f) => [h, f(0, EC), f(1, PX)], W = [[P[0]], [P[1]]];
eq("الشكل الجديد", await read(two(["Invoice Date", "Patient ID", "Patient Name", "File Number", "Service Desc"], (i, d) => ["2026-12-27", NAT[i], "م", P[i], d])), W);
eq("الجديد والهوية بعد رقم الملف", await read(two(["Invoice Date", "File Number", "Patient ID", "Service Desc"], (i, d) => ["2026-12-27", P[i], NAT[i], d])), W);
for (const h of ["File No", "File No.", "FILE NUMBER", "File Num", "File #", "File_No", "رقم الملف", "رقم ملف المريض", "Patient File Number"]) eq(`عنوان «${h}»`, await read(two(["Date", "Patient ID", h, "Description"], (i, d) => ["2026-12-27", NAT[i], +P[i], d])), W);
eq("القديم: «Patient ID» لحاله = رقم الملف", await read(two(["Date", "Patient ID", "Description"], (i, d) => ["2026-12-27", P[i], d])), W);
eq("«File Name» مو رقم ملف", await read(two(["Date", "File Name", "Patient ID", "Description"], (i, d) => ["2026-12-27", "7000009", P[i], d])), W);
eq("عمود الملف فاضي والأرقام في Patient ID", await read(two(["Date", "File Number", "Patient ID", "Description"], (i, d) => ["2026-12-27", "", P[i], d])), W);
eq("سطر بدون رقم ملف ما ياخذ الهوية ولا رقم غيره", await read([["Date", "Patient ID", "File Number", "Description"], ["2026-12-27", "7000009", "", EC], ["2026-12-27", NAT[1], P[1], EC], ["2026-12-27", NAT[2], P[2], "Consultation"]]), [[P[1]], []]);
eq("الهوية لحالها (بدون رقم ملف) = ولا سطر", await read(two(["Date", "Patient ID", "Description"], (i, d) => ["2026-12-27", NAT[i], d])), [[], []]);
eq("كذا عمود خدمة: اللي فيه اسم الخدمة", await read(two(["Service Desc", "File Number", "Service Code", "Service Date"], (i, d) => [d, P[i], "X" + i, "2026-12-27"])), W);
eq("عنوان فوق الجدول", await read([["SABA1 — ECG Report"], [], ...two(["Date", "Patient ID", "File Number", "Description"], (i, d) => ["2026-12-27", NAT[i], P[i], d])]), W);
eq("مو شيت أشعة", await read([["Name", "Phone"], ["أ", "ب"]]), null);
{ const s = await E._readSheet(await sheet([["Invoice Date", "File Number", "Description", "Birth Date"], ["2026-12-27", P[0], EC, "1990-01-05"]])); eq("تاريخ الميلاد ما ينحسب تاريخ الفاتورة", new Date(s.rows[0].at).toISOString().slice(0, 10), "2026-12-27"); }

/* ---------- من الشيت لين الصور ---------- */
const now = Date.now(), day = n => new Date(now + 3 * 36e5 - n * 864e5).toISOString().slice(0, 10), mk = day(0).slice(0, 7), T = n => day(n) + " 09:00:00";
const D = {}, db = { doc: p => ({ get: async () => ({ exists: !!D[p], data: () => D[p] }), set: async v => { D[p] = JSON.parse(JSON.stringify(v)); }, delete: async () => { delete D[p]; } }) };
const sent = [], sock = { sendMessage: async (j, c) => { sent.push(c); return { key: { id: "x" } }; } }, log = { info() {}, warn: (o, t) => console.log("WARN", t, JSON.stringify(o).slice(0, 160)), error: (o, t) => console.log("ERR", t, JSON.stringify(o).slice(0, 300)) };
const img = c => new Jimp({ width: 900, height: 500, color: c }).getBuffer("image/jpeg", { quality: 95 }), ecgC = i => ((60 + i * 50) << 24 | 0xff) >>> 0, panC = (i, d) => ((d * 40) << 16 | (60 + i * 50) << 8 | 0xff) >>> 0;
fs.mkdirSync(`${ST}/ecg/${mk}`, { recursive: true }); D[`ecg/${mk}`] = { items: [] };
for (const i of [0, 1, 2]) { fs.writeFileSync(`${ST}/ecg/${mk}/e${i}.jpg`, await img(ecgC(i))); D[`ecg/${mk}`].items.push({ id: "e" + i, at: now, by: "x", who: "x", num: P[i], how: "caption", kind: "ecg", path: `ecg/${mk}/e${i}.jpg` }); }
let next = null; E.initEcg({ db, log, getSock: () => sock, models: [], team: { anas: { name: "أ", phone: "500000001" } }, download: async () => next });
await new Promise(r => setTimeout(r, 200));
const dm = async (rows, name) => { next = await sheet([["Invoice Date", "Patient ID", "Patient Name", "File Number", "Service Desc"], ...rows]); return E.onTeamDM({ key: { remoteJid: "966500000001@s.whatsapp.net", id: "m" + Math.random() }, message: { documentMessage: { fileName: name, mimetype: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } } }, "anas", ""); };
const http = async (method, url, body) => { const q = Readable.from(body ? [body] : []); Object.assign(q, { method, url, headers: { "x-pano-key": "t" } }); let o = ""; await E.panoHttp(q, { headersSent: false, writeHead() { this.headersSent = true; }, end(b) { o = b; } }); return o; };
const machine = { [P[0]]: [[day(1) + " 10:00", 0, 1]], [P[1]]: [[day(1) + " 11:00", 1, 1], [day(2) + " 11:00", 1, 2]], [P[2]]: [[day(4) + " 09:00", 2, 1]] };   // الرابع ما له صورة
async function look(c) {
  const z = await JSZip.loadAsync(c.document), o = [], wb = new ExcelJS.Workbook(), st = [];
  for (const [n, f] of Object.entries(z.files)) if (!f.dir && /jpg$/.test(n)) { const v = (await Jimp.read(await f.async("nodebuffer"))).getPixelColor(700, 400) >>> 0, R = v >>> 24, G = v >>> 16 & 255, B = v >>> 8 & 255; o.push(`${n}=${R > B ? "ecg" : "pano"}:${P[Math.round((Math.max(R, B) - 60) / 50)]}${R > B ? "" : ":" + Math.round(G / 40)}`); }
  await wb.xlsx.load(await z.files[Object.keys(z.files).find(n => /xlsx$/.test(n))].async("nodebuffer")); wb.worksheets[0].eachRow((r, i) => { if (i > 1) st.push(r.getCell(6).text.replace(/ \d.*/, "")); });
  return [o.sort(), st];
}
const docs = () => sent.filter(c => c.document), until = async f => { for (let i = 0; i < 150 && !f(); i++) await new Promise(r => setTimeout(r, 100)); };
await http("GET", "/pano/ping");
await dm([0, 1, 2].map(i => [T(0), NAT[i], "م", P[i], EC]), "E.xlsx"); await until(() => docs().length === 1);
eq("شيت ECG: كل صورة لصاحبها", await look(docs()[0]), [["ECG/7000001.jpg=ecg:7000001", "ECG/7000002.jpg=ecg:7000002", "ECG/7000003.jpg=ecg:7000003"], ["تم", "تم", "تم"]]);
await dm([[T(1), NAT[0], "م", P[0], PX], [T(1), NAT[1], "م", P[1], PX], [T(2), NAT[1], "م", P[1], PX], [T(1), NAT[2], "م", P[2], PX], [T(1), NAT[3], "م", P[3], PX]], "P.xlsx"); await until(() => D["bot/pano_job"]);
const job = JSON.parse(await http("GET", "/pano/poll"));
eq("جهاز الأشعة ينسأل برقم الملف مو الهوية", [...new Set(job.items.map(x => x.num))], P);
{ const z = new JSZip(), meta = []; let n = 0; for (const it of job.items.reverse()) { const files = []; for (const [at, i, d] of machine[it.num] || []) { const f = `p${n++}.jpg`; z.file(f, await img(panC(i, d))); files.push({ f, at }); } meta.push({ key: it.key, files }); } z.file("result.json", JSON.stringify(meta)); await http("POST", "/pano/result?id=" + job.id, await z.generateAsync({ type: "nodebuffer" })); }
await until(() => docs().length === 2);
eq("شيت البانوراما: كل صورة لصاحبها ويومها، واللي ما له صورة ينكتب", await look(docs()[1]), [["PANORAMIC/7000001.jpg=pano:7000001:1", "PANORAMIC/7000002_1.jpg=pano:7000002:1", "PANORAMIC/7000002_2.jpg=pano:7000002:2", "PANORAMIC/7000003.jpg=pano:7000003:1"], ["تم", "تم", "تم", "تم — صورة", "لا توجد صورة"]]);
fs.rmSync(ST, { recursive: true, force: true });
console.log(`${ok}/${ok + bad} ${bad ? "❌" : "✅"}`); process.exit(bad ? 1 : 0);
