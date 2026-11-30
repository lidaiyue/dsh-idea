import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";

import { apply } from "../lib/index.js";
import { createWorkspaceGate } from "../lib/trust.js";
import { resolveInWorkspace, importEntry, listDir } from "../lib/files.js";
import { loadDiff } from "../lib/git/git.js";
import { groupRemoteBranches } from "../lib/git/branch-tree.js";
import { openSqlFile } from "../lib/database/sqlfile.js";
import {
  looksLikeSelect,
  stripSqlNoise,
  splitSql,
  destructiveStatements,
  boundedSelect,
  wherePk,
  writableTarget,
} from "../lib/database/sql.js";
import { commandBlocked } from "../lib/database/engines/redis.js";
import { loadRuns } from "../lib/run/config.js";
import { discover } from "../lib/run/discover.js";
import { languageOf, renderMarkdown } from "../lib/highlight.js";
import { MessageDecoder, encodeMessage } from "../lib/lsp/jsonrpc.js";
import { parseJson, makeFence } from "../lib/http.js";
import { apply as applyDatabase } from "../lib/database/index.js";
import { liveEpoch, rememberLive, dropLive, closeAllLive, peekLive, forgetLive } from "../lib/database/live.js";
import { resolveJavaHome } from "../lib/run/runner.js";

async function withTmpAsync(fn) {
  const dir = mkdtempSync(join(tmpdir(), "dsh-idea-review-"));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("trust gate fails closed when a session provider exists but has zero roots", async () => {
  await withTmpAsync(async (dir) => {
    const ctx = {
      get(key) {
        if (key === "sessions") return { list: () => [] };
        return undefined;
      },
    };
    const gate = createWorkspaceGate(ctx);
    const res = await gate.check(dir);
    assert.equal(res.ok, false);
    assert.equal(res.error, "cwd-not-workspace");
  });
});

test("files.js blocks .git in resolveInWorkspace, listDir, and symlinked importEntry", async () => {
  await withTmpAsync(async (root) => {
    mkdirSync(join(root, ".git", "hooks"), { recursive: true });
    writeFileSync(join(root, ".git", "config"), "[core]\n");
    writeFileSync(join(root, "app.js"), "console.log(1);\n");
    symlinkSync(join(root, ".git"), join(root, "gitlink"));

    await assert.rejects(() => resolveInWorkspace(root, ".git/config"), (e) => e && e.code === "secret-path");
    await assert.rejects(
      () => importEntry(root, "gitlink", "hooks/pre-commit", Buffer.from("#!/bin/sh\n"), false),
      (e) => e && (e.code === "secret-path" || e.code === "outside"),
    );

    const listing = await listDir(root, "");
    const names = listing.entries.map((e) => e.name);
    assert.equal(names.includes(".git"), false);
    assert.equal(names.includes("app.js"), true);
  });
});

test("/read rejects arbitrary body.abs not granted by LSP", async () => {
  await withTmpAsync(async (root) => {
    const outside = mkdtempSync(join(tmpdir(), "dsh-idea-ext-"));
    const cleanups = [];
    try {
      const secret = join(outside, "note.txt");
      writeFileSync(secret, "top-secret");

      const handlers = new Map();
      const ctx = {
        get(key) {
          if (key === "connection") return { requestRejection: () => undefined };
          if (key === "sessions") return { list: () => [{ cwd: root }] };
          if (key === "webServer") {
            return {
              register(spec) {
                handlers.set(spec.path, spec.handler);
                return () => handlers.delete(spec.path);
              },
            };
          }
          return undefined;
        },
        effect(fn) {
          const drop = fn();
          if (typeof drop === "function") cleanups.push(drop);
        },
        inject(deps, cb) {
          if (deps.includes("webServer")) {
            cb({
              webServer: this.get("webServer"),
              effect: (fn) => this.effect(fn),
            });
          }
        },
      };

      apply(ctx);
      const readHandler = handlers.get("/plugins/dsh-idea/read");
      assert.equal(typeof readHandler, "function");

      const req = new EventEmitter();
      req.method = "POST";
      req.url = "/plugins/dsh-idea/read";
      req.headers = {
        host: "127.0.0.1:8080",
        origin: "http://127.0.0.1:8080",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      };
      req.socket = { remoteAddress: "127.0.0.1" };
      let status = 0;
      let body = "";
      const res = {
        writeHead(code) { status = code; },
        end(chunk) { body += chunk ? String(chunk) : ""; },
      };

      const done = readHandler(req, res);
      req.emit("data", Buffer.from(JSON.stringify({ cwd: root, abs: secret })));
      req.emit("end");
      await done;

      assert.equal(status, 403);
      assert.equal(JSON.parse(body).error, "external-not-allowed");
    } finally {
      for (const drop of cleanups) { try { drop(); } catch {} }
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

test("git loadDiff refuses symlink escape and pathspec magic", async () => {
  await withTmpAsync(async (repo) => {
    const outside = mkdtempSync(join(tmpdir(), "dsh-idea-gitext-"));
    try {
      execFileSync("git", ["init"], { cwd: repo, stdio: "ignore" });
      writeFileSync(join(outside, "leak.txt"), "secret-data\n");
      symlinkSync(join(outside, "leak.txt"), join(repo, "leak-link.txt"));

      const escaped = await loadDiff(repo, "WORKING", "leak-link.txt");
      assert.equal(escaped.ok, true);
      assert.equal(escaped.diff, "");

      const magic = await loadDiff(repo, "WORKING", ":(icase)leak-link.txt");
      assert.equal(magic.ok, false);
      assert.equal(magic.error, "invalid-path");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

test("openSqlFile refuses symlinks pointing to .git or secret files", async () => {
  await withTmpAsync(async (root) => {
    mkdirSync(join(root, ".git"), { recursive: true });
    writeFileSync(join(root, ".git", "config"), "[core]\n");
    writeFileSync(join(root, ".env"), "SECRET=1\n");
    symlinkSync(join(root, ".git", "config"), join(root, "git.sql"));
    symlinkSync(join(root, ".env"), join(root, "env.sql"));

    await assert.rejects(() => openSqlFile(root, "git.sql"), (e) => e && e.code === "secret-path");
    await assert.rejects(() => openSqlFile(root, "env.sql"), (e) => e && e.code === "secret-path");
  });
});

test("sql.js handles MySQL # comments, executable comments, PG dollar-quotes, nested comments, multi-CTE, boundedSelect, wherePk, and writableTarget", () => {
  // MySQL # comment
  assert.equal(looksLikeSelect("# header\nSELECT 1"), true);
  assert.deepEqual(splitSql("SELECT 1 # ; not a split\n; SELECT 2", "mysql"), ["SELECT 1 # ; not a split", "SELECT 2"]);

  // MySQL executable comment with inner -- line comment hiding DROP
  assert.equal(destructiveStatements(["/*!50000 -- hide\nDROP TABLE users */"], "mysql").length, 1);

  // PostgreSQL DO $$ ... DROP ... $$ block
  const pgDo = "DO $$ BEGIN DROP TABLE users; END $$;";
  assert.deepEqual(splitSql(pgDo, "postgres"), ["DO $$ BEGIN DROP TABLE users; END $$"]);
  assert.equal(destructiveStatements([pgDo], "postgres").length, 1);

  // PostgreSQL nested block comments
  const nested = "/* outer /* inner */ still comment */ SELECT 1";
  assert.equal(stripSqlNoise(nested, "postgres").trim(), "SELECT 1");
  assert.equal(looksLikeSelect(nested), true);

  // Multi-CTE with DML main query must NOT classify as SELECT
  assert.equal(looksLikeSelect("WITH a AS (SELECT 1), b AS (SELECT 2) DELETE FROM t"), false);
  assert.equal(looksLikeSelect("WITH a AS (SELECT 1), b AS (SELECT 2) SELECT * FROM a, b"), true);

  // Trailing line comment in boundedSelect must not comment out closing paren / LIMIT
  const pgBounded = boundedSelect("postgres", "SELECT * FROM t -- comment", 50);
  assert.match(pgBounded, /-- comment\n\) "ddb_q" LIMIT 51$/);
  const oraBounded = boundedSelect("oracle", "SELECT * FROM t -- comment", 50);
  assert.match(oraBounded, /-- comment\n\)/);

  // wherePk rejects missing keys and prototype keys
  assert.throws(() => wherePk("postgres", ["id"], {}, []), /missing-primary-key-value/);
  assert.throws(() => wherePk("postgres", ["toString"], {}, []), /missing-primary-key-value/);
  assert.throws(() => wherePk("postgres", ["__proto__"], {}, []), /missing-primary-key-value/);

  // writableTarget folds unquoted identifiers per dialect
  const oraTarget = writableTarget({ type: "oracle" }, "SELECT * FROM my_table", "APP");
  assert.equal(oraTarget?.table, "MY_TABLE");
  const pgTarget = writableTarget({ type: "postgres" }, "SELECT * FROM My_Table", "public");
  assert.equal(pgTarget?.table, "my_table");
});

test("redis engine blocks state-mutating and pubsub/session commands", () => {
  for (const cmd of ["SELECT", "MULTI", "EXEC", "DISCARD", "SUBSCRIBE", "PSUBSCRIBE", "MONITOR", "CLIENT", "AUTH", "QUIT", "SWAPDB", "CLUSTER"]) {
    assert.equal(commandBlocked(cmd), true, `${cmd} should be blocked`);
  }
  assert.equal(commandBlocked("GET"), false);
});

test("run config and discover reject symlink and traversal escapes", async () => {
  await withTmpAsync(async (root) => {
    const outside = mkdtempSync(join(tmpdir(), "dsh-idea-runext-"));
    try {
      symlinkSync(outside, join(root, "escape"));
      mkdirSync(join(root, ".dsh"), { recursive: true });
      writeFileSync(
        join(root, ".dsh", "run.json"),
        JSON.stringify({
          runs: [
            { id: "bad", name: "Bad", command: "echo hi", cwd: "escape" },
          ],
        }),
      );
      await assert.rejects(() => loadRuns(root), (e) => e && e.code === "config-entry-cwd");

      // Gradle include with traversal must be skipped
      writeFileSync(join(root, "settings.gradle"), "include ':..:..:outside'\n");
      const found = await discover(root, true);
      const runs = Array.isArray(found) ? found : (found.runs || []);
      assert.equal(runs.some((r) => String(r.cwd || "").includes(outside)), false);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

test("highlight.js guards prototype keys, tab-indented lists, and deep blockquotes", () => {
  assert.equal(languageOf("file.constructor").id, "plain");
  assert.equal(languageOf("file.toString").id, "plain");

  const listHtml = renderMarkdown("- parent\n\t- child\n");
  assert.match(listHtml, /<ul[^>]*>[\s\S]*<ul[^>]*>/);

  const deep = "> ".repeat(60) + "leaf";
  const deepHtml = renderMarkdown(deep);
  assert.equal(typeof deepHtml, "string");
  assert.match(deepHtml, /leaf/);
});

test("jsonrpc decoder recovers from colon banner lines and rejects non-numeric Content-Length", () => {
  const decoder = new MessageDecoder();
  const valid = encodeMessage({ jsonrpc: "2.0", id: 1, result: "ok" });

  // Banner with colon before valid frame
  const m1 = decoder.feed(Buffer.concat([Buffer.from("INFO: starting server\n"), valid]));
  assert.equal(m1.length, 1);
  assert.equal(m1[0].id, 1);

  // Non-numeric Content-Length followed by valid frame
  const m2 = decoder.feed(Buffer.concat([Buffer.from("Content-Length: 10xyz\r\n\r\n"), valid]));
  assert.equal(m2.length, 1);
  assert.equal(m2[0].result, "ok");
});

test("groupRemoteBranches handles prototype-like remote names safely", () => {
  const tree = groupRemoteBranches([
    { name: "constructor/main" },
    { name: "__proto__/dev" },
    { name: "origin/main" },
  ]);
  assert.equal(tree.length, 3);
  assert.deepEqual(tree.map((g) => g.name).sort(), ["__proto__", "constructor", "origin"]);
});

test("frontend critical fixes stay present in client chunks", () => {
  const gitClient = readFileSync(new URL("../lib/client.git.js", import.meta.url), "utf8");
  assert.match(gitClient, /if \(a\[k\] !== b\[k\]\) return false;/);
  assert.equal(/\bsameNames\(cur\.local, local\)/.test(gitClient), false);

  const dbClient = readFileSync(new URL("../lib/client.database.js", import.meta.url), "utf8");
  assert.match(dbClient, /function sameValue\(a, b\)\s*\{\s*if \(a === b\) return true;\s*if \(a === null \|\| a === undefined\) return b === null \|\| b === undefined;/);
  assert.equal(dbClient.includes("__dshSqlFile"), false);
});

test("shared http.js parseJson handles custom fence, contentTypeError, too-large, and premature close", async () => {
  const send = async (method, headers, chunks, opts) => {
    const req = new EventEmitter();
    req.method = method;
    req.headers = headers;
    req.destroy = () => {};
    let status = 0;
    let body = "";
    const res = {
      writableEnded: false,
      writeHead(code) { status = code; },
      end(chunk) { this.writableEnded = true; body += chunk ? String(chunk) : ""; },
    };
    const work = parseJson(req, res, opts);
    if (chunks === "abort") {
      req.emit("close");
    } else {
      for (const c of chunks) req.emit("data", Buffer.from(c));
      req.emit("end");
    }
    const parsed = await work;
    return { status, body: body ? JSON.parse(body) : null, parsed };
  };

  // Custom contentTypeError
  const r1 = await send("POST", { "content-type": "text/plain" }, ["{}"], { contentTypeError: "content-type-required" });
  assert.equal(r1.status, 415);
  assert.equal(r1.body.error, "content-type-required");

  // Custom fence rejection
  const fence = makeFence({ get: () => undefined });
  const r2 = await send("POST", { "content-type": "application/json" }, ["{}"], { fence });
  assert.equal(r2.status, 403);
  assert.equal(r2.body.error, "request-not-trusted");

  // Too large -> 413
  const r3 = await send("POST", { "content-type": "application/json" }, ["x".repeat(64)], { limit: 16 });
  assert.equal(r3.status, 413);
  assert.equal(r3.body.error, "too-large");

  // Premature close -> 400 request-aborted
  const r4 = await send("POST", { "content-type": "application/json" }, "abort", {});
  assert.equal(r4.status, 400);
  assert.equal(r4.body.error, "request-aborted");
});

test("database POST /sqlfile returns JSON for trusted workspace file and blocks secrets", async () => {
  await withTmpAsync(async (root) => {
    writeFileSync(join(root, "q.sql"), "-- datasource: prod\nSELECT 1;\n");
    writeFileSync(join(root, ".env"), "KEY=secret\n");
    symlinkSync(join(root, ".env"), join(root, "leak.sql"));

    let handler;
    const cleanups = [];
    const ctx = {
      get(key) {
        if (key === "connection") return { requestRejection: () => undefined };
        if (key === "sessions") return { list: () => [{ cwd: root }] };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes("webServer")) {
          cb({
            webServer: {
              register(spec) {
                if (spec.path === "/plugins/dsh-idea/database") handler = spec.handler;
                return () => {};
              },
            },
            effect(fn) {
              const drop = fn();
              if (typeof drop === "function") cleanups.push(drop);
            },
          });
        }
      },
    };
    const gate = createWorkspaceGate(ctx);
    applyDatabase(ctx, gate);
    assert.equal(typeof handler, "function");

    const post = async (payload) => {
      const req = new EventEmitter();
      req.method = "POST";
      req.url = "/plugins/dsh-idea/database/sqlfile";
      req.headers = { "content-type": "application/json" };
      let status = 0;
      let body = "";
      const res = {
        writableEnded: false,
        writeHead(code) { status = code; },
        end(chunk) { this.writableEnded = true; body += chunk ? String(chunk) : ""; },
      };
      const done = handler(req, res);
      req.emit("data", Buffer.from(JSON.stringify(payload)));
      req.emit("end");
      await done;
      return { status, data: JSON.parse(body) };
    };

    try {
      const ok = await post({ cwd: root, rel: "q.sql" });
      assert.equal(ok.status, 200);
      assert.equal(ok.data.ok, true);
      assert.equal(ok.data.datasource, "prod");
      assert.match(ok.data.text, /SELECT 1/);

      const blocked = await post({ cwd: root, rel: "leak.sql" });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.data.ok, false);
      assert.equal(blocked.data.error, "secret-path");
    } finally {
      for (const drop of cleanups) { try { drop(); } catch {} }
    }
  });
});

test("database live.js rejects stale-epoch registration after dropLive/closeAllLive and closes orphan handle", async () => {
  const connId = "test-conn-" + Date.now();
  const key = connId + "::postgres::db";
  const epoch1 = liveEpoch(connId);
  await dropLive(connId);

  let closed1 = false;
  await assert.rejects(
    () => rememberLive(key, { close: async () => { closed1 = true; } }, false, epoch1),
    /connection-reset/,
  );
  assert.equal(closed1, true);
  assert.equal(peekLive(key), undefined);

  // Also check closeAllLive bumps global epoch and closes live handles
  const epoch2 = liveEpoch(connId);
  let closed2 = false;
  const h = await rememberLive(key, { close: async () => { closed2 = true; } }, false, epoch2);
  assert.equal(peekLive(key), h);
  await closeAllLive();
  assert.equal(closed2, true);
  assert.equal(peekLive(key), undefined);

  // Forget checks identity
  let closed3 = false;
  const h3 = await rememberLive(key, { close: async () => { closed3 = true; } }, false, liveEpoch(connId));
  assert.equal(forgetLive(key, { close: async () => {} }), false);
  assert.equal(peekLive(key), h3);
  assert.equal(forgetLive(key, h3), true);
  assert.equal(peekLive(key), undefined);
  assert.equal(closed3, false);
});

test("runner resolveJavaHome resolves asynchronously without throwing", async () => {
  const home = await resolveJavaHome();
  assert.equal(home === undefined || typeof home === "string", true);
});

