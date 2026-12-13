// (3.0.1) ساعة البوت + سياق التشغيل (للمقارنة بس)
// المقارنة تشغّل رسايل قديمة بتاريخها الأصلي («بكرة» = بكرة ذاك اليوم) وبمزوّد محدد (Claude أو Gemini)
// بدون ما تأثر على الشغل الحي: السياق يمشي مع الطلب نفسه (AsyncLocalStorage)، وبرّاه كل شي عادي.
import { AsyncLocalStorage } from "node:async_hooks";

export const runCtx = new AsyncLocalStorage();
export const nowMs = () => runCtx.getStore()?.now ?? Date.now();
export const forcedProvider = () => runCtx.getStore()?.provider || "";
export const inCompare = () => !!runCtx.getStore();
