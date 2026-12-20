// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(repoRoot, "docs");
const publicDir = path.join(docsDir, "public");
fs.mkdirSync(publicDir, { recursive: true });

function collectMarkdown(dir, relBase = "") {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith(".") || ent.name === "public") continue;
    const full = path.join(dir, ent.name);
    const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...collectMarkdown(full, rel));
    else if (ent.isFile() && ent.name.endsWith(".md")) out.push(rel);
  }
  return out.sort();
}

const files = collectMarkdown(docsDir);
const indexLines = [
  "# OpenFalcon SDK Documentation",
  "",
  "> TypeScript SDK, Strip-UI (`#000000` Material 3, `240spx`), QuickJS BC5 bundler, and Browser/Device CLI for Youdao Dictionary Pen OpenFalcon MiniApps.",
  "",
  "## Pages",
  "",
];
const fullParts = [
  "# OpenFalcon SDK Complete Documentation (llms-full.txt)",
  "",
];

for (const rel of files) {
  const content = fs.readFileSync(path.join(docsDir, rel), "utf8").trim();
  const titleMatch = /^#\s+(.+)$/m.exec(content);
  const title = titleMatch ? titleMatch[1].trim() : rel;
  const route = "/" + rel.replace(/index\.md$/, "").replace(/\.md$/, "");
  indexLines.push(`- [${title}](${route}): \`${rel}\``);
  fullParts.push(`================ ${rel} ================`, "", content, "");
}

fs.writeFileSync(path.join(publicDir, "llms.txt"), indexLines.join("\n") + "\n", "utf8");
fs.writeFileSync(path.join(publicDir, "llms-full.txt"), fullParts.join("\n") + "\n", "utf8");
console.log(`[docs:gen-llms] Generated llms.txt & llms-full.txt (${files.length} pages)`);
