import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function walkJs(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(ROOT, full);
    if (rel.startsWith("lib/database/vendor")) continue;
    const st = statSync(full);
    if (st.isDirectory()) walkJs(full, out);
    else if (name.endsWith(".js") || name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

function extractMarked(text, start, end) {
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < 0 || b <= a) return null;
  return text.slice(a, b + end.length);
}

const failures = [];
const files = [
  ...walkJs(join(ROOT, "lib")),
  ...walkJs(join(ROOT, "scripts")),
];
const testDir = join(ROOT, "test");
if (existsSync(testDir)) files.push(...walkJs(testDir));

// 1. Node syntax check for every JS/MJS file (including browser UMD chunks).
for (const file of files) {
  const res = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (res.status !== 0) {
    failures.push(`syntax error in ${relative(ROOT, file)}:\n${res.stderr || res.stdout}`);
  }
}

// 2. Shared browser/node mirror blocks must stay byte-identical.
const pairs = [
  ["lib/highlight.js", "lib/client.js", "/* @highlight-start */", "/* @highlight-end */"],
  ["lib/git/branch-tree.js", "lib/client.git.js", "/* @branch-tree-start */", "/* @branch-tree-end */"],
  ["lib/database/log-to-sql.js", "lib/client.database.js", "/* @log-to-sql-start */", "/* @log-to-sql-end */"],
];
for (const [src, copy, start, end] of pairs) {
  const a = extractMarked(readFileSync(join(ROOT, src), "utf8"), start, end);
  const b = extractMarked(readFileSync(join(ROOT, copy), "utf8"), start, end);
  if (a === null || b === null || a !== b) {
    failures.push(`mirrored block ${start} out of sync between ${src} and ${copy}`);
  }
}

// 3. Guard against regressions of cleaned-up patterns.
const dbClient = readFileSync(join(ROOT, "lib/client.database.js"), "utf8");
if (dbClient.includes("__dshSqlFile")) {
  failures.push("lib/client.database.js still references legacy JSONP callback __dshSqlFile");
}

if (failures.length > 0) {
  for (const msg of failures) console.error("FAIL:", msg);
  process.exit(1);
}
console.log(`check OK (${files.length} files syntax-checked, mirror blocks synced)`);
