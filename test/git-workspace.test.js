import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { discoverRepos, gitRoot } from "../lib/git/git.js";
import { apply } from "../lib/git/index.js";
import { createWorkspaceGate } from "../lib/trust.js";

const execFileAsync = promisify(execFile);

async function dir(prefix) {
  return realpath(await mkdtemp(join(tmpdir(), prefix)));
}

async function gitInit(cwd) {
  await execFileAsync("git", ["-c", "init.defaultBranch=main", "init"], { cwd });
}

function mount(gate) {
  const handlers = {};
  const ctx = {
    inject(_deps, callback) {
      const child = {
        llm: null,
        webServer: {
          register(route) {
            handlers[route.path] = route.handler;
            return () => {};
          }
        },
        effect(fn) {
          const dispose = fn();
          return typeof dispose === "function" ? dispose : () => {};
        },
        logger: { warn() {} },
        get: (name) => ctx.get(name)
      };
      callback(child);
    },
    get(name) {
      if (name === "connection") return { requestRejection: () => undefined };
      return undefined;
    }
  };
  apply(ctx, gate);
  return handlers;
}

async function postJson(handler, body) {
  const req = new EventEmitter();
  req.method = "POST";
  req.headers = { "content-type": "application/json", host: "127.0.0.1:3080", origin: "http://127.0.0.1:3080" };
  req.destroy = () => {};
  let status = 0;
  let raw = "";
  const res = {
    writableEnded: false,
    writeHead(code) { status = code; },
    end(chunk) { this.writableEnded = true; raw += chunk ? String(chunk) : ""; }
  };
  const work = handler(req, res);
  req.emit("data", Buffer.from(JSON.stringify(body)));
  req.emit("end");
  await work;
  return { status, body: raw ? JSON.parse(raw) : null };
}

test("discoverRepos does not list an enclosing repository outside the workspace", async () => {
  const parent = await dir("dsh-git-parent-");
  const workspace = join(parent, "app");
  await mkdir(workspace);
  await gitInit(parent);
  try {
    const found = await discoverRepos(workspace);
    assert.equal(found.ok, true);
    assert.equal(found.repos.some((row) => row.path === parent), false);
    assert.equal((await gitRoot(workspace)), parent);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("git routes refuse a cwd whose resolved repository root is outside the workspace", async () => {
  const parent = await dir("dsh-git-outside-");
  const workspace = join(parent, "app");
  await mkdir(workspace);
  await writeFile(join(workspace, "README.md"), "hi\n");
  await gitInit(parent);
  const gate = createWorkspaceGate({
    get(name) {
      if (name === "sessions") return { list: () => [{ cwd: workspace }] };
      return undefined;
    }
  });
  assert.equal((await gate.check(workspace)).ok, true);
  assert.equal((await gate.check(parent)).ok, false);
  const handlers = mount(gate);
  try {
    const result = await postJson(handlers["/plugins/dsh-idea/git/state"], { cwd: workspace });
    assert.equal(result.status, 403);
    assert.equal(result.body.error, "repo-outside-workspace");

    const repos = await postJson(handlers["/plugins/dsh-idea/git/repos"], { cwd: workspace });
    assert.equal(repos.status, 200);
    assert.equal(repos.body.ok, true);
    assert.equal(repos.body.repos.some((row) => row.path === parent), false);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
