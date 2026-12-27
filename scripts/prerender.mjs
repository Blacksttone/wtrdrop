// After `vite build`: write real HTML for the home and policy pages into dist/ (see src/prerender/entry.tsx).
// Never fails the build: if anything goes wrong, the site works exactly as before (JavaScript only).
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, loadEnv } from "vite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

async function main() {
  if (process.env.WD_NO_PRERENDER) return console.log("prerender: skipped (app build)");
  const env = { ...loadEnv("production", root, "VITE_"), ...process.env };
  const url = (env.VITE_SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (env.VITE_SUPABASE_ANON_KEY || "").trim();
  if (!url || !key) return console.log("prerender: skipped (no Supabase settings)");
  const rpc = async (fn) => {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) throw new Error(`${fn}: HTTP ${r.status}`);
    return r.json();
  };
  const [info, plans] = await Promise.all([rpc("public_business_info"), rpc("public_plans")]);

  const out = join(root, "dist-prerender");
  await build({ root, logLevel: "warn", build: { ssr: "src/prerender/entry.tsx", outDir: out, emptyOutDir: true, rollupOptions: { output: { format: "es", entryFileNames: "entry.mjs" } } } });
  const { render, ROUTES } = await import(join(out, "entry.mjs"));
  const shell = await readFile(join(dist, "index.html"), "utf8");
  for (const path of ROUTES) {
    const html = render(path, { info, plans });
    if (!html || html.length < 500) throw new Error(`${path}: empty render`);
    const page = shell.replace('<div id="root"></div>', `<div id="root">${html}</div>`);
    const file = path === "/" ? join(dist, "index.html") : join(dist, path.slice(1), "index.html");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, page);
    console.log(`prerender: ${path} (${Math.round(html.length / 1024)} KB)`);
  }
  await rm(out, { recursive: true, force: true });
}

main().catch((e) => { console.warn("prerender: skipped,", e?.message ?? e); });
