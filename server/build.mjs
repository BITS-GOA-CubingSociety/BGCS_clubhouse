import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicRoot = join(root, "public");
const output = join(root, "dist");
const assets = {};

async function collect(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    const route = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) await collect(path, route);
    if (entry.isFile()) assets[route] = (await readFile(path)).toString("base64");
  }
}

await collect(publicRoot);
if (!assets["/index.html"]) throw new Error("Missing public/index.html");

// Emit the single-file Worker ESM format that the Sites packager expects.
const modules = await Promise.all(["examples.mjs", "http.mjs", "google-auth.mjs", "activity.mjs", "api.mjs"].map(async (name) => {
  const source = await readFile(new URL(name, import.meta.url), "utf8");
  return source.replace(/^import .* from "\.\/[^"]+";\n/gmu, "").replace(/^export /gmu, "");
}));
const worker = await readFile(new URL("worker.mjs", import.meta.url), "utf8");
await mkdir(join(output, "server"), { recursive: true });
await mkdir(join(output, ".openai"), { recursive: true });
await writeFile(join(output, "server", "index.js"), [
  ...modules,
  `const assets = ${JSON.stringify(assets)};`,
  worker,
].join("\n"));
await copyFile(join(root, ".openai", "hosting.json"), join(output, ".openai", "hosting.json"));
console.log(`Built the Clubhouse Worker with ${Object.keys(assets).length} public assets.`);
