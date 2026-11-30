import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { copyAcrossDevices, moveEntry } from "../lib/files.js";

async function workspace() {
  return mkdtemp(join(tmpdir(), "dsh-idea-exdev-"));
}

test("a cross-device move uses the secret filter and will not delete a source tree that contains .git", async () => {
  const root = await workspace();
  try {
    await mkdir(join(root, "pkg", ".git"), { recursive: true });
    await mkdir(join(root, "pkg", "src"), { recursive: true });
    await mkdir(join(root, "dst"));
    await writeFile(join(root, "pkg", "src", "a.js"), "x");
    await writeFile(join(root, "pkg", ".git", "config"), "secret");

    let code = "";
    try {
      await copyAcrossDevices(join(root, "pkg"), join(root, "dst", "pkg"));
    } catch (err) {
      code = err && err.code ? err.code : String(err);
    }
    assert.equal(code, "secret-path");
    assert.equal(await readFile(join(root, "pkg", "src", "a.js"), "utf8"), "x");
    assert.equal(await readFile(join(root, "pkg", ".git", "config"), "utf8"), "secret");
    assert.equal((await readdir(join(root, "dst"))).includes("pkg"), false);

    await writeFile(join(root, "plain.txt"), "ok");
    await copyAcrossDevices(join(root, "plain.txt"), join(root, "dst", "plain.txt"));
    assert.equal(await readFile(join(root, "dst", "plain.txt"), "utf8"), "ok");
    await assert.rejects(() => readFile(join(root, "plain.txt")), { code: "ENOENT" });

    // same-filesystem rename still moves a tree that contains .git
    await writeFile(join(root, "other.txt"), "two");
    const moved = await moveEntry(root, "other.txt", "dst");
    assert.equal(moved.rel, "dst/other.txt");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
