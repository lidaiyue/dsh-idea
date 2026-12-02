import { dirname } from "node:path";
import { copyEntry, createEntry, deleteEntry, FsError, importEntry, insideRoot, listDir, MAX_IMPORT_BYTES, moveEntry, readExternalText, readImage, readPdf, readWorkbook, readText, renameEntry, resolveExternalFile, resolveQueryFile, writeText } from "./files.js";
import { apply as applyGit } from "./git/index.js";
import { json, makeFence, parseJson, safeMessage } from "./http.js";
import { apply as applyRun } from "./run/index.js";
import { LspService } from "./lsp/index.js";
import { apply as applyNav } from "./nav/index.js";
import { apply as applyDatabase } from "./database/index.js";
import { attachLineText, locationsInside } from "./symbol.js";
import { createWorkspaceGate } from "./trust.js";

const name = "dsh-idea";
const PREFIX = "/plugins/dsh-idea";

const OPS = new Set(["goToDefinition", "findReferences", "goToImplementation", "goToBase", "warmup"]);

function apply(ctx) {
  // One gate per instance: every route that takes a `cwd` from the request body
  // asks it first, so a caller cannot name a directory this host never opened.
  const gate = createWorkspaceGate(ctx, (message) => {
    try { ctx.logger?.warn?.(`dsh-idea: ${message}`); } catch {}
  });
  applyNav(ctx, gate);
  applyGit(ctx, gate);
  applyRun(ctx, gate);
  applyDatabase(ctx, gate);

  // Create LSP service (internal use only, not exposed to context)
  const lspService = new LspService();
  // External absolute paths previously returned by LSP for this instance.
  // `/read` and `/symbol` only accept out-of-workspace `abs` paths that LSP
  // actually jumped to, preventing arbitrary filesystem reads or external LSP spawns.
  const MAX_KNOWN_EXTERNAL = 512;
  const knownExternal = new Set();
  const rememberExternal = (absPath) => {
    if (typeof absPath !== "string" || absPath === "") return;
    if (knownExternal.has(absPath)) {
      knownExternal.delete(absPath);
    } else if (knownExternal.size >= MAX_KNOWN_EXTERNAL) {
      const oldest = knownExternal.values().next().value;
      if (oldest !== undefined) knownExternal.delete(oldest);
    }
    knownExternal.add(absPath);
  };
  ctx.effect(() => {
    return () => {
      knownExternal.clear();
      lspService.stop();
    };
  }, "dsh-idea: lsp service");

  ctx.inject(["webServer"], (webCtx) => {
    const fence = makeFence(ctx);
    const fail = (res, err) => {
      if (err instanceof FsError) {
        const status = err.code === "cwd-required" || err.code === "bad-path" || err.code === "bad-text" || err.code === "bad-eol" ? 400 : err.code === "conflict" ? 409 : 422;
        json(res, status, { error: err.code });
        return;
      }
      json(res, 500, { error: err ? safeMessage(err) : "failed" });
    };
    /**
     * Refuse a `cwd` this host never opened. Answers the response itself and
     * returns false, so every handler starts with the same two lines.
     */
    const gateCwd = async (res, cwd) => {
      const verdict = await gate.check(cwd);
      if (verdict.ok) return true;
      json(res, verdict.error === "cwd-required" ? 400 : 403, { error: verdict.error });
      return false;
    };
    const listHandler = async (req, res) => {
      if (!fence(req, res)) return;
      const body = await parseJson(req, res);
      if (body === null) return;
      if (!(await gateCwd(res, body.cwd))) return;
      try {
        json(res, 200, await listDir(body.cwd, typeof body.rel === "string" ? body.rel : ""));
      } catch (err) { fail(res, err); }
    };
    const readHandler = async (req, res) => {
      if (!fence(req, res)) return;
      const body = await parseJson(req, res);
      if (body === null) return;
      if (!(await gateCwd(res, body.cwd))) return;
      try {
        if (typeof body.abs === "string" && body.abs !== "") {
          const real = await resolveExternalFile(body.abs);
          if (!knownExternal.has(real)) {
            const verdict = await gate.check(dirname(real));
            if (!verdict.ok) {
              json(res, 403, { error: "external-not-allowed" });
              return;
            }
          }
          json(res, 200, await readExternalText(real));
        } else {
          json(res, 200, await readText(body.cwd, body.rel));
        }
      } catch (err) { fail(res, err); }
    };
    const symbolHandler = async (req, res) => {
      if (!fence(req, res)) return;
      const body = await parseJson(req, res);
      if (body === null) return;
      if (!OPS.has(body.operation)) {
        json(res, 400, { error: "bad-operation" });
        return;
      }
      if (!(await gateCwd(res, body.cwd))) return;
      if (!Number.isInteger(body.line) || body.line < 0 || !Number.isInteger(body.character) || body.character < 0) {
        json(res, 400, { error: "bad-position" });
        return;
      }
      let located;
      try {
        located = await resolveQueryFile(body.cwd, body.rel, body.abs);
      } catch (err) {
        fail(res, err);
        return;
      }
      if (typeof body.abs === "string" && body.abs !== "" && !insideRoot(located.root, located.abs) && !knownExternal.has(located.abs)) {
        json(res, 403, { error: "external-not-allowed" });
        return;
      }
      try {
        if (body.operation === "warmup") {
          // Fire-and-forget: start the language server so the first real
          // jump does not pay the cold-start cost. Missing servers are fine.
          const ok = await lspService.warm(located.abs, located.root);
          json(res, 200, ok ? { ok: true } : { ok: false, error: "lsp-unavailable" });
          return;
        }
        const result = await lspService.query({
          operation: body.operation,
          filePath: located.abs,
          workspaceRoot: located.root,
          position: { line: body.line, character: body.character },
          text: typeof body.text === "string" ? body.text : undefined
        });
        const locations = await attachLineText(located.root, locationsInside(located.root, result));
        for (const loc of locations) {
          if (loc && loc.outside === true && typeof loc.abs === "string" && loc.abs !== "") {
            try { rememberExternal(await resolveExternalFile(loc.abs)); } catch {}
          }
        }
        json(res, 200, { locations });
      } catch (err) {
        if (err && err.code === "LSP_UNAVAILABLE") {
          json(res, 200, { locations: [], error: "lsp-unavailable", message: err.message });
          return;
        }
        const message = err && err.message ? String(err.message).slice(0, 300) : "";
        json(res, 502, { error: "lsp-failed", message });
      }
    };
    const mutate = (fn) => async (req, res) => {
      if (!fence(req, res)) return;
      const body = await parseJson(req, res);
      if (body === null) return;
      if (!(await gateCwd(res, body.cwd))) return;
      try {
        const result = await fn(body);
        json(res, 200, result && typeof result === "object" ? { ok: true, ...result } : { ok: true });
      } catch (err) { fail(res, err); }
    };
    // A base64 payload is a third larger than the file it carries.
    const IMPORT_BODY_LIMIT = Math.ceil(MAX_IMPORT_BYTES * 4 / 3) + 64 * 1024;
    const importHandler = async (req, res) => {
      if (!fence(req, res)) return;
      const body = await parseJson(req, res, IMPORT_BODY_LIMIT);
      if (body === null) return;
      if (!(await gateCwd(res, body.cwd))) return;
      try {
        const result = await importEntry(body.cwd, typeof body.dir === "string" ? body.dir : "", body.rel, body.data, body.isDir === true);
        json(res, 200, { ok: true, rel: result.rel });
      } catch (err) { fail(res, err); }
    };
    const writeHandler = async (req, res) => {
      if (!fence(req, res)) return;
      const body = await parseJson(req, res);
      if (body === null) return;
      if (!(await gateCwd(res, body.cwd))) return;
      try {
        await writeText(body.cwd, body.rel, body.text, body.eol, body.bom === true, typeof body.base === "string" ? body.base : undefined);
        json(res, 200, { ok: true });
      } catch (err) { fail(res, err); }
    };
    webCtx.effect(() => {
      const dispose = [
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/list", handler: listHandler }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/read", handler: readHandler }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/image", handler: async (req, res) => {
          if (!fence(req, res)) return;
          const body = await parseJson(req, res);
          if (body === null) return;
          if (!(await gateCwd(res, body.cwd))) return;
          try {
            json(res, 200, await readImage(body.cwd, body.rel));
          } catch (err) { fail(res, err); }
        } }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/pdf", handler: async (req, res) => {
          if (!fence(req, res)) return;
          const body = await parseJson(req, res);
          if (body === null) return;
          if (!(await gateCwd(res, body.cwd))) return;
          try {
            json(res, 200, await readPdf(body.cwd, body.rel));
          } catch (err) { fail(res, err); }
        } }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/workbook", handler: async (req, res) => {
          if (!fence(req, res)) return;
          const body = await parseJson(req, res);
          if (body === null) return;
          if (!(await gateCwd(res, body.cwd))) return;
          try {
            json(res, 200, await readWorkbook(body.cwd, body.rel));
          } catch (err) { fail(res, err); }
        } }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/write", handler: writeHandler }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/symbol", handler: symbolHandler }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/create", handler: mutate((body) => createEntry(body.cwd, body.rel, body.dir === true)) }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/rename", handler: mutate((body) => renameEntry(body.cwd, body.rel, body.to)) }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/copy", handler: mutate((body) => copyEntry(body.cwd, body.rel, typeof body.dir === "string" ? body.dir : "")) }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/move", handler: mutate((body) => moveEntry(body.cwd, body.rel, typeof body.dir === "string" ? body.dir : "")) }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/import", handler: importHandler }),
        webCtx.webServer.register({ kind: "exact", path: PREFIX + "/delete", handler: mutate((body) => deleteEntry(body.cwd, body.rel)) })
      ];
      return () => {
        for (let i = 0; i < dispose.length; i++) {
          try { dispose[i](); } catch {}
        }
      };
    }, "dsh-idea: file routes");
  });
}

export { apply, name };
