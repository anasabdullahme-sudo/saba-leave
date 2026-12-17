// يبني seha-extension/direct.js من direct.src.js (مكتبة Firebase داخل الأداة — كروم ما يسمح تحميلها من النت)
// npm i firebase esbuild   ثم   node tools/direct/build.mjs   (TEST=1 = نسخة تجربة على محاكي Firebase)
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const test = process.env.TEST === "1";
await build({
  entryPoints: [path.join(here, "direct.src.js")],
  outfile: process.env.OUT || path.join(here, "../../seha-extension/direct.js"),
  bundle: true, format: "esm", target: "chrome116", minify: !test, legalComments: "none",
  nodePaths: [process.env.NODE_MODULES || path.join(here, "node_modules")],
  define: { DIRECT_TEST: test ? "true" : "false" },
  logLevel: "info",
});
