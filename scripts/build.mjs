import { build } from "esbuild";
import { execFileSync } from "child_process";
import { mkdir, readFile, rm, writeFile } from "fs/promises";

const entryPoint = "src/lib/index.ts";
const banner = {
  js: "/*! lionxstorage | MIT | https://github.com/vivekmengu016/lionxstorage */",
};

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

const shared = {
  entryPoints: [entryPoint],
  bundle: true,
  platform: "neutral",
  target: ["es2020"],
  banner,
  legalComments: "none",
  logLevel: "info",
};

await build({
  ...shared,
  format: "esm",
  outfile: "dist/index.mjs",
});

await build({
  ...shared,
  format: "esm",
  outfile: "dist/index.esm.js",
});

await build({
  ...shared,
  format: "cjs",
  outfile: "dist/index.cjs.js",
  footer: {
    js: "module.exports = Object.assign(module.exports.default, module.exports);",
  },
});

await build({
  ...shared,
  format: "iife",
  platform: "browser",
  globalName: "lionxStorage",
  minify: true,
  outfile: "dist/lionxstorage.js",
  footer: {
    js: "if (lionxStorage && lionxStorage.default) lionxStorage = lionxStorage.default;",
  },
});

execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["tsc", "-p", "tsconfig.lib.json"], {
  stdio: "inherit",
});

const dts = await readFile("dist/index.d.ts", "utf8");
await writeFile("dist/index.d.mts", dts.replaceAll('from "./types"', 'from "./types.js"'));
