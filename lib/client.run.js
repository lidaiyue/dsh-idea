// dsh-idea — Run panel (module-loader chunk). The panel is a bottom dock
// inside the editor page, below the Git dock, and the Host owns every
// process it shows. Nothing here creates an application: it starts, stops,
// restarts, and reads.
window.__ModuleLoader__.load({
  id: "@lidaiyue/dsh-idea",
  chunk: "client.run.js",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    let React = require("react");
    if (React === null || typeof React !== "object") throw new Error("dsh-idea: run client react is unavailable");
    if (React.useState === undefined && React.default !== undefined && typeof React.default === "object") React = React.default;

    let createRoot;
    try {
      const client = require("react-dom/client");
      if (client !== null && typeof client === "object") createRoot = client.createRoot;
    } catch {}
    if (typeof createRoot !== "function") {
      try {
        const dom = require("react-dom");
        if (dom !== null && typeof dom === "object" && typeof dom.render === "function") {
          createRoot = (element) => ({
            render: (node) => dom.render(node, element),
            unmount: () => { try { dom.unmountComponentAtNode(element); } catch {} }
          });
        }
      } catch {}
    }
    if (typeof createRoot !== "function") throw new Error("dsh-run: react-dom is unavailable");

    const h = React.createElement;
    const PLUGIN = "dsh-idea-run";
    const API = "/plugins/dsh-idea/run";
    // The dock lives below the editor's own body, as a sibling of the Git pane.
    const OPEN_ATTR = "dshRunDock";
    const OPEN_KEY = "dsh.dsh-run.open";
    // The bottom area has one height, and dsh-idea already remembers it for the
    // Git pane. This panel reads that value instead of keeping a second one.
    const BOTTOM_H_KEY = "dsh.code-editor.gith";
    const DEFAULT_H = 300;
    const MIN_H = 120;
    const MAX_H = 900;
    // One timer drives the list and the live output; the panel is the only reader.
    const POLL_MS = 700;
    const LIST_EVERY = 5;
    const MAX_TAIL = 200 * 1024;

    const I18N = {
      zh: {
        title: "运行",
        close: "收起运行面板",
        refresh: "重新读取配置（含自动发现）",
        start: "启动",
        stop: "停止",
        restart: "重新启动",
        startAll: "全部启动",
        stopAll: "全部停止",
        startAllHint: "启动所有未在运行的配置",
        stopAllHint: "停止所有正在运行的配置",
        noSession: "没有选中的会话，无法确定工作目录。",
        noConfigs: "这个工作区没有找到可运行的应用。",
        configHint: "支持 package.json scripts、Maven/Gradle 的 Spring Boot 启动类、docker compose；也可以在 .dsh/run.json 里显式声明。",
        discovered: "自动发现",
        badConfig: "配置无效",
        noOutput: "还没有输出。",
        stateIdle: "未启动",
        stateStarting: "启动中",
        stateReady: "已就绪",
        stateRunning: "运行中",
        stateExited: "已退出",
        stateStopped: "已停止",
        stateFailed: "失败",
        exitCode: "退出码",
        reasonPortInUse: "端口占用",
        reasonSandboxDenied: "沙箱拒绝",
        reasonCommandNotFound: "命令不存在",
        autoRestarting: "正在自动重启",
        autoRestartStopped: "自动重启已停止",
        logGap: "…（中间输出已丢弃）",
        clearLog: "清空",
        clearLogHint: "清空当前运行的可见日志，不影响进程",
        followOn: "自动滚动中",
        followPaused: "回到底部",
        copyLog: "复制",
        copied: "已复制",
        openUrl: "在浏览器打开",
        editConfig: "编辑 run.json",
        kindWeb: "前端",
        kindJava: "Java",
        kindCompose: "Compose",
        kindApp: "应用",
      },
      en: {
        title: "Run",
        close: "Collapse the run panel",
        refresh: "Reload configurations, discovery included",
        start: "Start",
        stop: "Stop",
        restart: "Restart",
        startAll: "Start all",
        stopAll: "Stop all",
        startAllHint: "Start every configuration that is not already running",
        stopAllHint: "Stop every configuration that is currently running",
        noSession: "No Session is selected, so the working directory is unknown.",
        noConfigs: "No runnable application was found in this workspace.",
        configHint: "Reads package.json scripts, Spring Boot applications in Maven and Gradle builds, and docker compose; .dsh/run.json declares entries explicitly.",
        discovered: "discovered",
        badConfig: "Invalid configuration",
        noOutput: "No output yet.",
        stateIdle: "not started",
        stateStarting: "starting",
        stateReady: "ready",
        stateRunning: "running",
        stateExited: "exited",
        stateStopped: "stopped",
        stateFailed: "failed",
        exitCode: "exit code",
        reasonPortInUse: "port in use",
        reasonSandboxDenied: "sandbox denied",
        reasonCommandNotFound: "command not found",
        autoRestarting: "auto-restarting",
        autoRestartStopped: "auto-restart stopped",
        logGap: "… (output skipped)",
        clearLog: "Clear",
        clearLogHint: "Clear the visible log for this run; the process is unchanged",
        followOn: "Following",
        followPaused: "Jump to bottom",
        copyLog: "Copy",
        copied: "Copied",
        openUrl: "Open in browser",
        editConfig: "Edit run.json",
        kindWeb: "Frontend",
        kindJava: "Java",
        kindCompose: "Compose",
        kindApp: "App",
      }
    };

    const STYLE = `
.drun-pane{display:none;flex:none;min-height:120px;max-height:72%;overflow:hidden;flex-direction:column;border-top:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.5}
html[data-dsh-run-dock="1"] .drun-pane{display:flex}
.drun-root{flex:auto;min-height:0;display:flex;flex-direction:column}
.drun-host{flex:auto;min-height:0;display:flex;flex-direction:column}
.drun-head{flex:none;display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.drun-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:11px}
.drun-btn{flex:none;display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer}
.drun-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.drun-btn[data-on="1"]{border-color:var(--dsw-alias-brand-primary,#3d6fd9);color:var(--dsw-alias-brand-primary,#3d6fd9)}
.drun-btn:disabled{opacity:.5;cursor:default}
.drun-path[data-link="1"]{cursor:pointer}
.drun-path[data-link="1"]:hover{color:var(--dsw-alias-label-primary);text-decoration:underline}
.drun-body{flex:auto;min-height:0;display:flex;flex-direction:row}
.drun-list{flex:none;width:252px;min-width:220px;max-width:300px;overflow-x:hidden;overflow-y:auto;border-right:1px solid var(--dsw-alias-border-l1)}
.drun-row{display:flex;align-items:center;gap:7px;padding:5px 8px;cursor:pointer;border-left:2px solid transparent}
.drun-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.drun-row[data-sel="1"]{background:var(--dsw-alias-interactive-bg-hover);border-left-color:var(--dsw-alias-brand-primary)}
.drun-dot{flex:none;width:6px;height:6px;border-radius:99px;background:var(--dsw-alias-label-tertiary);opacity:.45}
.drun-dot[data-s="running"]{background:#59b35a;opacity:1}
.drun-dot[data-s="starting"]{background:#e0b040;opacity:1;animation:drun-pulse 1.2s ease-in-out infinite}
.drun-dot[data-s="failed"]{background:#e07a5f;opacity:1}
@keyframes drun-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.drun-port{flex:none;font-size:10.5px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums}
.drun-outlink{appearance:none;border:0;background:transparent;color:var(--dsw-alias-brand-primary,#3d6fd9);font:inherit;font-size:11px;cursor:pointer;padding:0;text-decoration:underline;flex:none}
.drun-kind{flex:none;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-interactive-bg-hover)}
.drun-kind svg{display:block;width:12px;height:12px}
.drun-kind[data-k="web"]{color:#5b9bd5;background:rgba(91,155,213,.16)}
.drun-kind[data-k="java"]{color:#e8a060;background:rgba(232,160,96,.18)}
.drun-kind[data-k="compose"]{color:#59b35a;background:rgba(89,179,90,.16)}
.drun-name{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:1.3}
.drun-act{flex:none;box-sizing:border-box;width:18px;height:18px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;line-height:0}
.drun-act:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.drun-act:disabled{opacity:.5;cursor:default}
.drun-act svg{display:block;width:10px;height:10px}
.drun-acts{flex:none;display:flex;align-items:center;gap:3px;opacity:0}
.drun-row:hover .drun-acts,.drun-row[data-sel="1"] .drun-acts{opacity:1}
.drun-out{flex:auto;min-width:0;min-height:0;display:flex;flex-direction:column}
.drun-outhead{flex:none;display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;padding:4px 10px;color:var(--dsw-alias-label-tertiary);font-size:11px}
.drun-outcmd{flex:1 1 72px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.drun-outstatus{flex:none;max-width:36%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.drun-outtools{display:flex;align-items:center;gap:4px;flex:none;min-width:0}
.drun-pre{flex:auto;min-height:0;margin:0;padding:8px 10px;overflow:auto;background:var(--dsw-alias-markdown-code-block);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.45;white-space:pre-wrap;word-break:break-word}
.drun-empty{padding:16px 12px;color:var(--dsw-alias-label-tertiary);max-width:640px}
.drun-note{flex:none;margin:0;padding:6px 10px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-state-error-primary);font-size:11px;white-space:pre-wrap;word-break:break-word}
`;

    function runIcon(children) {
      return h("svg", { width: 10, height: 10, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }, ...children);
    }
    const IconPlay = () => runIcon([
      h("path", { d: "M5 3.2v9.6l8-4.8z", fill: "currentColor" })
    ]);
    const IconStop = () => runIcon([
      h("rect", { x: 4, y: 4, width: 8, height: 8, rx: 1, fill: "currentColor" })
    ]);
    const IconRestart = () => runIcon([
      h("path", { d: "M13 8a5 5 0 1 1-1.3-3.4", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" }),
      h("path", { d: "M13 3.2V6h-2.8", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" })
    ]);

    const FILE_READ = "/plugins/dsh-idea/read";

    /** `dev` / `start` / `serve` is the script, not the frontend project. */
    function isGenericRunName(name) {
      return /^(dev|start|serve|develop|preview|run)$/i.test(name);
    }

    function dirLabel(cwd) {
      const base = String(cwd || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
      return base || "";
    }

    /**
     * What the list shows. A discovered `dev` stays `dev` until this page reads
     * the project's package.json; the directory name fills that gap so two
     * frontends are not both labeled `dev`.
     */
    function displayName(row, labels) {
      if (!row) return "";
      if (!isGenericRunName(row.name)) return row.name;
      const cached = labels[row.cwd];
      if (typeof cached === "string" && cached !== "") return cached;
      const dir = dirLabel(row.cwd);
      return dir !== "" && !isGenericRunName(dir) ? dir : row.name;
    }

    /** Frontend, Java, Compose, or a declared app — from the discovery source, then the command. */
    function kindOf(row) {
      const source = typeof row.source === "string" ? row.source : "";
      const id = typeof row.id === "string" ? row.id : "";
      const command = typeof row.command === "string" ? row.command : "";
      if (source.includes("compose") || id.startsWith("compose:") || /\bdocker(?:\s+compose|-compose)\b/.test(command)) return "compose";
      if (source === "pom.xml" || source === "build.gradle" || id.startsWith("maven:") || id.startsWith("gradle:") || /\b(mvn|mvnw|gradle|gradlew|bootRun|spring-boot:run)\b/.test(command)) return "java";
      if (source === "package.json" || id.startsWith("script:") || /\b(npm|pnpm|yarn|vite|webpack)\b/.test(command)) return "web";
      return "app";
    }

    function KindIcon({ kind }) {
      const svg = (children) => h("svg", { width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }, ...children);
      if (kind === "web") return svg([
        h("rect", { x: 1.5, y: 2.5, width: 13, height: 11, rx: 1.5, stroke: "currentColor", strokeWidth: 1.3 }),
        h("path", { d: "M1.5 6h13", stroke: "currentColor", strokeWidth: 1.3 })
      ]);
      if (kind === "java") return svg([
        h("path", { d: "M3.8 6.6h6.6v4.1a2 2 0 0 1-2 2H5.8a2 2 0 0 1-2-2V6.6z", stroke: "currentColor", strokeWidth: 1.3 }),
        h("path", { d: "M10.4 7.4h1.2a1.5 1.5 0 0 1 0 3h-1.2", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" }),
        h("path", { d: "M6 4.4c.25.6.25 1 0 1.6M8.1 3.8c.25.6.25 1 0 1.6", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round" })
      ]);
      if (kind === "compose") return svg([
        h("path", { d: "M3 6 8 3.5 13 6 8 8.5 3 6z", stroke: "currentColor", strokeWidth: 1.3, strokeLinejoin: "round" }),
        h("path", { d: "M3 6v4.5L8 13l5-2.5V6", stroke: "currentColor", strokeWidth: 1.3, strokeLinejoin: "round" }),
        h("path", { d: "M8 8.5V13", stroke: "currentColor", strokeWidth: 1.3 })
      ]);
      return svg([
        h("rect", { x: 2.5, y: 2.5, width: 11, height: 11, rx: 2.5, stroke: "currentColor", strokeWidth: 1.3 })
      ]);
    }

    const KIND_LABEL = { web: "kindWeb", java: "kindJava", compose: "kindCompose", app: "kindApp" };

    /** The locale the page is drawn in, read from the Client locale service. */
    function langOf(ctx) {
      try {
        const locale = ctx.get("locale");
        const snapshot = locale && typeof locale.getSnapshot === "function" ? locale.getSnapshot() : undefined;
        const id = snapshot && (snapshot.id || snapshot.locale || snapshot.language);
        if (typeof id === "string" && id.indexOf("en") === 0) return "en";
        if (typeof id === "string" && id.indexOf("zh") === 0) return "zh";
      } catch {}
      try { if (String(window.navigator.language || "").indexOf("en") === 0) return "en"; } catch {}
      return "zh";
    }

    const EMPTY_LOG = { text: "", err: "", next: { stdout: 0, stderr: 0 }, state: "idle", phase: undefined, port: undefined, exitCode: null, startedAt: undefined };

    /** Keep the newest bytes of one accumulated stream. */
    const clip = (text) => (text.length > MAX_TAIL ? text.slice(text.length - MAX_TAIL) : text);

    /** Fold one `tail` frame into the accumulated view; returns the same object when nothing changed. */
    function mergeLog(before, data, gapNote) {
      const stdout = data.stdout !== null && typeof data.stdout === "object" && typeof data.stdout.text === "string" ? data.stdout : null;
      const stderr = data.stderr !== null && typeof data.stderr === "object" && typeof data.stderr.text === "string" ? data.stderr : null;
      const startedAt = typeof data.startedAt === "number" ? data.startedAt : before.startedAt;
      const gap = typeof gapNote === "string" && gapNote !== "" ? gapNote + "\n" : "";
      const next = {
        text: stdout === null ? before.text : clip(before.text + (stdout.lossy === true ? gap : "") + stdout.text),
        err: stderr === null ? before.err : clip(before.err + (stderr.lossy === true ? gap : "") + stderr.text),
        next: {
          stdout: stdout === null ? before.next.stdout : stdout.next,
          stderr: stderr === null ? before.next.stderr : stderr.next
        },
        state: typeof data.state === "string" ? data.state : before.state,
        phase: data.phase === undefined ? before.phase : data.phase,
        port: data.port === undefined ? before.port : data.port,
        exitCode: data.exitCode === undefined ? before.exitCode : data.exitCode,
        startedAt
      };
      if (
        next.text === before.text && next.err === before.err && next.state === before.state
        && next.phase === before.phase && next.port === before.port && next.exitCode === before.exitCode
        && next.startedAt === before.startedAt
      ) return before;
      return next;
    }

    const RE_LEFTOVER_SGR = /\[\??(?:\d{1,3}(?:;\d{1,3})*)?m/g;
    // The bright half is indexed past 8 so 30-37 and 90-97 share one table.
    const ANSI_BASIC = ["#000", "#c00", "#0a0", "#b80", "#04a", "#c1c", "#0aa", "#ccc",
      "#666", "#f66", "#4f4", "#fd4", "#59f", "#f6f", "#4ff", "#fff"];

    function xtermLevel(n) {
      if (!Number.isFinite(n)) return "inherit";
      const idx = Math.floor(n);
      // 0-15 are the basic + bright ANSI palette entries.
      if (idx < 16) return ANSI_BASIC[Math.min(15, Math.max(0, idx))];
      // 232-255 are the grey ramp: 8 + 10 per step, not a cube level.
      if (idx > 231) {
        const v = Math.min(255, 8 + (Math.min(255, idx) - 232) * 10).toString(16).padStart(2, "0");
        return "#" + v + v + v;
      }
      const rest = idx - 16;
      const to = (v) => Math.round((v * 255) / 5).toString(16).padStart(2, "0");
      return "#" + to(Math.floor(rest / 36)) + to(Math.floor(rest / 6) % 6) + to(rest % 6);
    }

    /**
     * Split a log into `{ text, style }` runs, honouring the SGR subset that
     * application loggers actually emit: bold/dim/reset, 30-37 and 90-97
     * foreground, 40-47 and 100-107 background (the 背景颜色 of a log line),
     * 256-colour and truecolour, and 39/49 to clear one attribute.
     */
    function ansiRuns(text) {
      if (typeof text !== "string" || text === "") return [];
      const runs = [];
      const style = {};
      const push = (chunk) => {
        if (chunk === "") return;
        const key = JSON.stringify(style);
        const last = runs.length > 0 ? runs[runs.length - 1] : null;
        if (last !== null && last.key === key) last.text += chunk;
        else runs.push({ text: chunk, key, style: { ...style } });
      };
      const apply = (params) => {
        const list = (params === "" ? "0" : params).split(";").map((part) => (part === "" ? 0 : Number(part)));
        for (let i = 0; i < list.length; i += 1) {
          const code = Number.isFinite(list[i]) ? list[i] : 0;
          if (code === 0) { for (const k of Object.keys(style)) delete style[k]; }
          else if (code === 1) style.bold = true;
          else if (code === 2) style.dim = true;
          else if (code === 7) style.inverse = true;
          else if (code === 22) { delete style.bold; delete style.dim; }
          else if (code === 27) delete style.inverse;
          else if (code >= 30 && code <= 37) style.color = ANSI_BASIC[code - 30];
          else if (code >= 90 && code <= 97) style.color = ANSI_BASIC[code - 90 + 8];
          else if (code === 39) delete style.color;
          else if (code >= 40 && code <= 47) style.background = ANSI_BASIC[code - 40];
          else if (code >= 100 && code <= 107) style.background = ANSI_BASIC[code - 100 + 8];
          else if (code === 49) delete style.background;
          else if (code === 38 || code === 48) {
            const key = code === 38 ? "color" : "background";
            if (list[i + 1] === 5 && i + 2 < list.length) { style[key] = xtermLevel(list[i + 2]); i += 2; }
            else if (list[i + 1] === 2 && i + 4 < list.length) {
              const r = Math.min(255, Math.max(0, Math.floor(Number(list[i + 2]) || 0)));
              const g = Math.min(255, Math.max(0, Math.floor(Number(list[i + 3]) || 0)));
              const b = Math.min(255, Math.max(0, Math.floor(Number(list[i + 4]) || 0)));
              style[key] = "rgb(" + r + "," + g + "," + b + ")";
              i += 4;
            }
            else { style[key] = "inherit"; i += 1; }
          }
        }
      };
      const re = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u009b[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]|\u001b\[([\x30-\x3f]*)[\x20-\x2f]*([\x40-\x7e])|\u001b[@-Z\\-_]/g;
      let at = 0;
      let match;
      while ((match = re.exec(text)) !== null) {
        push(text.slice(at, match.index));
        at = re.lastIndex;
        if (match[2] === "m") apply(match[1] === undefined ? "" : match[1]);
      }
      push(text.slice(at));
      return runs;
    }

    /** React style for one run; an inverse run swaps its two colours. */
    function runStyle(style) {
      let fg = style.color;
      let bg = style.background;
      if (style.inverse === true) { const swap = fg; fg = bg === undefined ? "var(--dsw-alias-markdown-code-block)" : bg; bg = swap === undefined ? "currentColor" : swap; }
      const out = {};
      if (fg !== undefined) out.color = fg;
      if (bg !== undefined) out.background = bg;
      if (style.bold === true) out.fontWeight = 600;
      if (style.dim === true) out.opacity = 0.75;
      if (out.color === undefined && out.background === undefined && out.fontWeight === undefined && out.opacity === undefined) return undefined;
      return out;
    }

    /**
     * Remove ANSI/CSI/OSC sequences, and leftover SGR like `[32m` when ESC
     * was lost. Application logs are full of bracket text, so a code only
     * counts as SGR when its parameters look like SGR: a spinner such as
     * `[\|/][-]` or a `[1/5]` counter survives.
     * Kept in sync with lib/ansi.js.
     */
    function stripAnsi(text) {
      if (typeof text !== "string" || text === "") return "";
      return text
        .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "")
        .replace(/\u009b[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]/g, "")
        .replace(/\u001b\[[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]/g, "")
        .replace(/\u001b[@-Z\\-_]/g, "")
        .replace(RE_LEFTOVER_SGR, "");
    }

    const REASON_KEYS = {
      "port-in-use": "reasonPortInUse",
      "sandbox-denied": "reasonSandboxDenied",
      "command-not-found": "reasonCommandNotFound"
    };

    const messageOf = (error) => (error && error.message ? String(error.message) : "failed");

    function apply(ctx) {
      const slots = ctx.get("slots") || ctx.slots;
      if (slots === undefined) return;
      const service = (serviceName) => { try { return ctx.get(serviceName); } catch { return undefined; } };

      let lang = langOf(ctx);
      const listeners = new Set();
      const t = (key) => ((I18N[lang] || I18N.zh)[key] ?? I18N.en[key] ?? key);
      const loc = service("locale");
      if (loc && typeof loc.subscribe === "function") {
        ctx.effect(() => loc.subscribe(() => {
          const next = langOf(ctx);
          if (next === lang) return;
          lang = next;
          for (const fn of listeners) { try { fn(); } catch {} }
        }));
      }
      const useLang = () => {
        const [, bump] = React.useState(0);
        React.useEffect(() => {
          const fn = () => bump((n) => n + 1);
          listeners.add(fn);
          return () => listeners.delete(fn);
        }, []);
        return lang;
      };

      const styleTag = document.createElement("style");
      styleTag.dataset.plugin = PLUGIN;
      styleTag.textContent = STYLE;
      document.head.appendChild(styleTag);
      ctx.effect(() => () => { if (styleTag.isConnected) styleTag.remove(); });

      const originOf = () => {
        try {
          const origin = window.location.origin;
          return origin !== undefined && origin !== "null" ? origin : "http://dsh.internal";
        } catch { return "http://dsh.internal"; }
      };
      const post = async (path, body) => {
        const response = await fetch(new URL(path, originOf()), {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          credentials: "include",
          body: JSON.stringify(body)
        });
        let data = null;
        try { data = await response.json(); } catch {}
        if (!response.ok) {
          const detail = data && data.message ? String(data.message) : data && data.error ? String(data.error) : "HTTP " + response.status;
          throw new Error(detail);
        }
        return data === null ? {} : data;
      };

      /** The Session on screen, whose directory is the workspace this panel acts on. */
      const currentSession = () => {
        let id;
        try {
          const uiSession = service("uiSession");
          const source = uiSession && uiSession.adapter ? uiSession.adapter.current : undefined;
          const key = source && source.getSnapshot ? source.getSnapshot()?.key : undefined;
          if (key !== undefined && key !== null && key !== "") id = key;
        } catch {}
        const sessions = service("sessions");
        const snapshot = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : undefined;
        if (id === undefined && snapshot && snapshot.byId) {
          for (const row of Object.values(snapshot.byId)) {
            if (row && row.retainedBy && row.retainedBy.mainView > 0) { id = row.id; break; }
          }
        }
        if (id === undefined || id === null || !snapshot || !snapshot.byId) return null;
        const entry = snapshot.byId[id];
        const cwd = entry && typeof entry.cwd === "string" ? entry.cwd : "";
        return cwd === "" ? null : { id, cwd };
      };

      // ── the dock under the editor ──────────────────────────────────────────
      // The editor page publishes the element it reserves for a bottom pane, and
      // the pane sits inside the same flex column as the editor body. Appending
      // one sibling after it docks this panel under the editor, sharing the
      // bottom area's height, and leaves the Git pane's own layout untouched.
      const isOpen = () => document.documentElement.dataset[OPEN_ATTR] === "1";
      const setOpen = (on) => {
        try { document.documentElement.dataset[OPEN_ATTR] = on ? "1" : "0"; } catch {}
        try { window.localStorage.setItem(OPEN_KEY, on ? "1" : "0"); } catch {}
        // The editor page's status bar owns the visible toggle, so the open
        // state has to reach it even when the change came from the chip or the
        // keyboard.
        try { window.dispatchEvent(new CustomEvent("dsh-run-dock", { detail: { open: on } })); } catch {}
      };
      /** The bottom area's height, as the editor remembers it. */
      const storedHeight = () => {
        let value = DEFAULT_H;
        try {
          const saved = Number(window.localStorage.getItem(BOTTOM_H_KEY));
          if (Number.isFinite(saved) && saved > 0) value = saved;
        } catch {}
        return Math.min(MAX_H, Math.max(MIN_H, Math.round(value)));
      };

      /** The editor page's flex column: the parent of the pane the editor reserves for a dock. */
      const editorBodyOf = () => {
        const panel = window.__dshEditorPanel;
        if (panel === undefined || panel === null || typeof panel.gitDock !== "function") return null;
        let pane;
        try { pane = panel.gitDock(); } catch { return null; }
        return pane === null || pane === undefined ? null : pane.parentElement;
      };

      let mount = null; // { body, pane, host, root }
      const teardown = () => {
        if (mount === null) return;
        const current = mount;
        mount = null;
        try { current.root.unmount(); } catch {}
        try { current.pane.remove(); } catch {}
      };

      const isDockVisible = () => {
        if (!isOpen() || document.hidden === true) return false;
        if (mount === null || mount.host.isConnected !== true) return false;
        return document.querySelector("[data-sidebar-right-open]") !== null;
      };

      const ensureDock = () => {
        const body = editorBodyOf();
        if (body === null) {
          if (mount !== null && mount.host.isConnected !== true) teardown();
          return false;
        }
        if (mount !== null) {
          if (mount.body === body && mount.pane.parentElement === body) return true;
          teardown();
        }
        const pane = document.createElement("div");
        pane.className = "drun-pane";
        pane.style.height = storedHeight() + "px";
        const host = document.createElement("div");
        host.className = "drun-host";
        pane.appendChild(host);
        body.appendChild(pane);
        const root = createRoot(host);
        root.render(h(RunDock, { onClose: closeDock }));

        mount = { body, pane, host, root };
        return true;
      };

      let ensureTimer;
      const scheduleEnsure = () => {
        window.clearInterval(ensureTimer);
        let tries = 0;
        ensureTimer = window.setInterval(() => {
          // Closing while the retry is still running must not remount a hidden
          // dock behind the user's back.
          if (!isOpen()) { window.clearInterval(ensureTimer); ensureTimer = undefined; return; }
          tries += 1;
          if (ensureDock() || tries > 12) { window.clearInterval(ensureTimer); ensureTimer = undefined; }
        }, 150);
      };

      function openDock() {
        const panel = window.__dshEditorPanel;
        if (panel !== undefined && panel !== null) {
          // The dock belongs to the editor page, so opening it opens that page
          // without touching a shape the user already chose.
          const show = typeof panel.reveal === "function" ? panel.reveal : panel.open;
          if (typeof show === "function") { try { show.call(panel); } catch {} }
        }
        stowGit();
        setOpen(true);
        if (!ensureDock()) scheduleEnsure();
      }
      /**
       * Close Git without toggling it back open. `toggle()` can reopen Git when
       * its dock flag is stale or the column is not yet on screen.
       */
      function stowGit() {
        try {
          const git = window.__dshGitPanel;
          if (git !== undefined && git !== null && typeof git.close === "function") {
            git.close();
            return;
          }
          if (document.documentElement.dataset.dshGitDock === "1"
            && git !== undefined && git !== null && typeof git.toggle === "function") {
            git.toggle();
          }
        } catch {}
      }
      function closeDock() {
        setOpen(false);
        window.clearInterval(ensureTimer);
        ensureTimer = undefined;
        // Unmount, not just hide: a hidden dock used to keep its 700ms polling
        // running for the rest of the page load. Reopening builds a fresh dock
        // and reloads its state, which is what a closed panel shows anyway.
        teardown();
      }
      const toggleDock = () => (isOpen() ? closeDock() : openDock());
      window.__dshRunPanel = { open: openDock, close: closeDock, toggle: toggleDock, isOpen };
      try { window.dispatchEvent(new CustomEvent("dsh-run-ready")); } catch {}

      // The editor page appears, disappears, and is re-created by its own tab;
      // both of its lifecycle events are signals to reconcile the dock.
      const onEditorEvent = () => {
        if (isOpen()) scheduleEnsure();
      };
      const applyStoredHeight = () => {
        if (mount === null || mount.pane === null) return;
        mount.pane.style.height = storedHeight() + "px";
      };
      const onDockHeight = () => { applyStoredHeight(); };
      window.addEventListener("dsh-editor-ready", onEditorEvent);
      window.addEventListener("dsh-editor-dock", onEditorEvent);
      window.addEventListener("dsh-bottom-dock-height", onDockHeight);
      ctx.effect(() => () => {
        window.removeEventListener("dsh-editor-ready", onEditorEvent);
        window.removeEventListener("dsh-editor-dock", onEditorEvent);
        window.removeEventListener("dsh-bottom-dock-height", onDockHeight);
        window.clearInterval(ensureTimer);
        teardown();
        try { delete window.__dshRunPanel; } catch { window.__dshRunPanel = undefined; }
        try { window.dispatchEvent(new CustomEvent("dsh-run-ready")); } catch {}
      });

      // A reload keeps the panel where the user left it. If Git also restored
      // itself open, close it so the two docks do not stack.
      try {
        if (window.localStorage.getItem(OPEN_KEY) === "1") {
          stowGit();
          setOpen(true);
        }
      } catch {}
      if (isOpen()) scheduleEnsure();

      function RunDock({ onClose }) {
        useLang();
        const [view, setView] = React.useState({ loading: true, cwd: "", file: "", error: "", note: "", runs: [], sources: [], declared: 0 });
        const [logs, setLogs] = React.useState({});
        const [selected, setSelected] = React.useState("");
        const [busy, setBusy] = React.useState("");
        const [bulk, setBulk] = React.useState(null);
        const [notice, setNotice] = React.useState(null);
        const [follow, setFollow] = React.useState(true);
        const [copied, setCopied] = React.useState(false);
        const copyTimer = React.useRef(0);
        const [labels, setLabels] = React.useState({});
        const preRef = React.useRef(null);
        const followRef = React.useRef(true);
        followRef.current = follow;
        const ignoreScroll = React.useRef(false);
        React.useEffect(() => () => { if (copyTimer.current) window.clearTimeout(copyTimer.current); }, []);

        const viewRef = React.useRef(view);
        viewRef.current = view;
        const logsRef = React.useRef(logs);
        logsRef.current = logs;
        const selectedRef = React.useRef(selected);
        selectedRef.current = selected;
        const cycles = React.useRef(0);

        React.useEffect(() => {
          const onKey = (event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            if (!isOpen() || mount === null || mount.host.isConnected !== true) return;
            if (document.documentElement.dataset.dshGitDock === "1") return;
            const focus = event.target;
            // Only claim arrows when focus is inside the Run dock. The global
            // listener must not steal scrolling from the editor or other panes.
            if (mount === null || (focus && !mount.host.contains(focus))) return;
            const tag = focus && focus.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            if (focus && focus.isContentEditable === true) return;
            if (event.isComposing === true) return;
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const runs = viewRef.current.runs;
            if (!Array.isArray(runs) || runs.length === 0) return;
            const dir = event.key === "ArrowDown" ? 1 : -1;
            let index = runs.findIndex((row) => row.id === selectedRef.current);
            if (index < 0) index = dir > 0 ? -1 : runs.length;
            const next = Math.max(0, Math.min(runs.length - 1, index + dir));
            const row = runs[next];
            event.preventDefault();
            event.stopPropagation();
            if (!row || row.id === selectedRef.current) return;
            setSelected(row.id);
            window.requestAnimationFrame(() => {
              const host = mount === null ? null : mount.host;
              const el = host === null ? null : host.querySelector('.drun-row[data-sel="1"]');
              if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
            });
          };
          window.addEventListener("keydown", onKey);
          return () => window.removeEventListener("keydown", onKey);
        }, []);

        const labelsFetchedRef = React.useRef({});
        const reloadSeqRef = React.useRef(0);
        const logEpochRef = React.useRef({});
        const lastCwdRef = React.useRef("");
        const alive = React.useRef(true);
        React.useEffect(() => () => { alive.current = false; }, []);
        React.useEffect(() => {
          const pending = view.runs.filter((row) => isGenericRunName(row.name) && row.cwd && labelsFetchedRef.current[row.cwd] === undefined);
          if (pending.length === 0) return undefined;
          for (const row of pending) labelsFetchedRef.current[row.cwd] = true;
          void (async () => {
            for (const row of pending) {
              if (!alive.current) return;
              let label = dirLabel(row.cwd);
              try {
                const data = await post(FILE_READ, { cwd: row.cwd, rel: "package.json" });
                const text = data && typeof data.text === "string" ? data.text : "";
                let pkg = null;
                try { pkg = JSON.parse(text); } catch {}
                const raw = pkg && typeof pkg.name === "string" ? pkg.name.trim() : "";
                const leaf = raw === "" ? "" : raw.split(/[\\/]/).pop();
                if (leaf !== "" && !isGenericRunName(leaf)) label = leaf;
              } catch {}
              if (!alive.current || label === "") continue;
              setLabels((prev) => prev[row.cwd] === label ? prev : { ...prev, [row.cwd]: label });
            }
          })();
          return undefined;
        }, [view.runs]);

        const reload = React.useCallback(async (fresh) => {
          const seq = ++reloadSeqRef.current;
          const session = currentSession();
          if (session === null) {
            if (!alive.current || seq !== reloadSeqRef.current) return;
            if (lastCwdRef.current !== "") {
              lastCwdRef.current = "";
              logsRef.current = {};
              setLogs({});
            }
            setView({ loading: false, cwd: "", file: "", error: "", note: "", runs: [], sources: [], declared: 0 });
            return;
          }
          try {
            const data = await post(API + "/list", fresh === true ? { cwd: session.cwd, fresh: true } : { cwd: session.cwd });
            if (!alive.current || seq !== reloadSeqRef.current) return;
            if (lastCwdRef.current !== session.cwd) {
              lastCwdRef.current = session.cwd;
              logsRef.current = {};
              setLogs({});
            }
            const runs = Array.isArray(data.runs) ? data.runs : [];
            const nextView = {
              loading: false,
              cwd: session.cwd,
              file: typeof data.file === "string" ? data.file : "",
              error: typeof data.error === "string" ? data.error : "",
              note: typeof data.message === "string" ? data.message : "",
              runs,
              sources: Array.isArray(data.sources) ? data.sources : [],
              declared: Number.isInteger(data.declared) ? data.declared : 0
            };
            setView((prev) => {
              if (prev.loading === false && prev.cwd === nextView.cwd && prev.file === nextView.file
                && prev.error === nextView.error && prev.note === nextView.note && prev.declared === nextView.declared
                && JSON.stringify(prev.runs) === JSON.stringify(nextView.runs)
                && JSON.stringify(prev.sources) === JSON.stringify(nextView.sources)) {
                return prev;
              }
              return nextView;
            });
            setSelected((previous) => {
              if (previous !== "" && runs.some((row) => row.id === previous)) return previous;
              return runs.length > 0 ? runs[0].id : "";
            });
          } catch (error) {
            if (!alive.current || seq !== reloadSeqRef.current) return;
            setView({ loading: false, cwd: session.cwd, file: "", error: "list-failed", note: messageOf(error), runs: [], sources: [], declared: 0 });
          }
        }, []);

        React.useEffect(() => {
          let stopped = false;
          let timer = 0;
          const schedule = () => {
            if (stopped) return;
            timer = window.setTimeout(() => { void step(); }, POLL_MS);
          };
          const step = async () => {
            if (stopped) return;
            try {
              if (!isDockVisible()) return;
              cycles.current += 1;
              const current = viewRef.current;
              const restarting = current.runs.some((row) => row.restartStatus === "scheduled" || row.restartStatus === "restarting");
              if (cycles.current === 1 || cycles.current % LIST_EVERY === 0 || restarting) {
                await reload(false);
                if (stopped) return;
              }
              const state = viewRef.current;
              if (state.cwd === "" || state.runs.length === 0) return;
              const stepCwd = state.cwd;
              const wanted = state.runs.filter((row) => {
                if (row.state === "running" || row.restartStatus === "scheduled" || row.restartStatus === "restarting") return true;
                if (row.id !== selectedRef.current) return false;
                const prev = logsRef.current[row.id];
                // Once an exited/stopped run has been tailed to its final state, avoid
                // re-polling /tail every 700ms until the run state or startedAt changes.
                return !prev || prev.state === "running" || (prev.next.stdout === 0 && prev.next.stderr === 0);
              });
              let dirtyLogs = false;
              let nextLogs = logsRef.current;
              for (const row of wanted) {
                if (stopped || viewRef.current.cwd !== stepCwd) return;
                const before = nextLogs[row.id] || EMPTY_LOG;
                const epoch = logEpochRef.current[row.id] || 0;
                try {
                  const data = await post(API + "/tail", { cwd: stepCwd, id: row.id, stdout: before.next.stdout, stderr: before.next.stderr });
                  if (stopped || viewRef.current.cwd !== stepCwd) return;
                  if ((logEpochRef.current[row.id] || 0) !== epoch) continue;
                  let frame = data;
                  // A new process resets Host offsets. Re-read from zero so the
                  // new output still appears in this same row, after the old log.
                  if (typeof data.startedAt === "number" && typeof before.startedAt === "number" && data.startedAt !== before.startedAt) {
                    frame = await post(API + "/tail", { cwd: stepCwd, id: row.id, stdout: 0, stderr: 0 });
                    if (stopped || viewRef.current.cwd !== stepCwd) return;
                    if ((logEpochRef.current[row.id] || 0) !== epoch) continue;
                    const base = { ...before, next: { stdout: 0, stderr: 0 }, startedAt: data.startedAt };
                    const next = mergeLog(base, frame, t("logGap"));
                    nextLogs = { ...nextLogs, [row.id]: next };
                    dirtyLogs = true;
                    continue;
                  }
                  const next = mergeLog(before, frame, t("logGap"));
                  if (next === before) continue;
                  nextLogs = { ...nextLogs, [row.id]: next };
                  dirtyLogs = true;
                } catch {}
              }
              if (dirtyLogs && !stopped && viewRef.current.cwd === stepCwd) {
                logsRef.current = nextLogs;
                setLogs(nextLogs);
              }
            } finally {
              schedule();
            }
          };
          void step();
          return () => { stopped = true; window.clearTimeout(timer); };
        }, [reload]);

        const selectedRow = view.runs.find((row) => row.id === selected) || null;
        const log = logs[selected] || EMPTY_LOG;
        // Both are memoized: every poll used to re-concatenate and re-strip the
        // whole retained log (up to 200KB), even when only the dock's open
        // state or the selected row had changed.
        const output = React.useMemo(() => (
          log.err === "" ? log.text : `${log.text}${log.text === "" || log.text.endsWith("\n") ? "" : "\n"}[stderr]\n${log.err}`
        ), [log.text, log.err]);
        // Only logs that actually carry SGR pay for ANSI runs; stripAnsi is
        // deferred to the plain-text path or Copy button instead of running 5
        // global regex passes over 200-400KB on every 700ms colored poll.
        const colored = output !== "" && (output.indexOf("\u001b[") >= 0 || output.indexOf("\u009b") >= 0);
        const plain = React.useMemo(() => (colored ? "" : stripAnsi(output)), [output, colored]);
        const runs = React.useMemo(() => {
          if (!colored) return null;
          // Past 64KB of ANSI-heavy output, render plain text for the older head
          // and keep colour on the active tail so 700ms updates do not mutate
          // thousands of <span> elements on every tick.
          const MAX_COLOR_TAIL = 65536;
          if (output.length > MAX_COLOR_TAIL) {
            const cut = output.indexOf("\n", output.length - MAX_COLOR_TAIL);
            const split = cut > 0 ? cut + 1 : output.length - MAX_COLOR_TAIL;
            return [{ text: stripAnsi(output.slice(0, split)), key: "{}", style: {} }].concat(ansiRuns(output.slice(split)));
          }
          return ansiRuns(output);
        }, [output, colored]);
        const logNode = React.useMemo(() => (
          runs === null ? plain : runs.map((run, index) => (run.key === "{}" ? run.text : h("span", { key: index, style: runStyle(run.style) }, run.text)))
        ), [runs, plain]);

        React.useEffect(() => {
          const pre = preRef.current;
          if (pre === null || !follow) return;
          ignoreScroll.current = true;
          pre.scrollTop = pre.scrollHeight;
          const release = () => { ignoreScroll.current = false; };
          if (typeof window.requestAnimationFrame === "function") {
            window.requestAnimationFrame(() => window.requestAnimationFrame(release));
          } else release();
        }, [output, follow]);

        const onPreScroll = () => {
          if (ignoreScroll.current) return;
          const pre = preRef.current;
          if (pre === null) return;
          const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight <= 16;
          if (atBottom !== followRef.current) setFollow(atBottom);
        };

        const clearLog = () => {
          const id = selectedRef.current;
          if (id === "") return;
          const before = logsRef.current[id] || EMPTY_LOG;
          // Keep tail offsets so later polls append new bytes and do not replay
          // the old log. The text goes back to empty: the coloured branch is
          // chosen from the ESC actually present in `output`, so a fake one
          // would only put a stray control character in front of the next line.
          const cleared = { ...before, text: "", err: "" };
          const merged = { ...logsRef.current, [id]: cleared };
          logsRef.current = merged;
          setLogs(merged);
        };

        const act = async (row, action) => {
          const targetCwd = viewRef.current.cwd;
          if (targetCwd === "") return;
          setBusy(row.id);
          setNotice(null);
          try {
            await post(API + "/" + action, { cwd: targetCwd, id: row.id });
            if (!alive.current || viewRef.current.cwd !== targetCwd) return;
            // A start or a restart replaces the process, so the old byte
            // offsets no longer address this run's output.
            logEpochRef.current[row.id] = (logEpochRef.current[row.id] || 0) + 1;
            const reset = { ...EMPTY_LOG, state: action === "stop" ? row.state : "running", phase: action === "stop" ? row.phase : "starting", port: row.port };
            const merged = { ...logsRef.current, [row.id]: reset };
            logsRef.current = merged;
            setLogs(merged);
            await reload(false);
          } catch (error) {
            if (alive.current) setNotice({ error: action + "-failed", note: messageOf(error) });
          } finally {
            if (alive.current) setBusy("");
          }
        };

        const actAll = async (action) => {
          const state = viewRef.current;
          const targetCwd = state.cwd;
          const targets = action === "stop"
            ? state.runs.filter((row) => row.state === "running")
            : state.runs.filter((row) => row.state !== "running");
          if (targetCwd === "" || targets.length === 0) return;
          setBusy("all");
          setNotice(null);
          setBulk({ action, done: 0, total: targets.length });
          const errors = [];
          try {
            for (let index = 0; index < targets.length; index += 1) {
              if (!alive.current) return;
              const row = targets[index];
              try {
                await post(API + "/" + action, { cwd: targetCwd, id: row.id });
                if (action !== "stop" && viewRef.current.cwd === targetCwd) {
                  logEpochRef.current[row.id] = (logEpochRef.current[row.id] || 0) + 1;
                  const reset = { ...EMPTY_LOG, state: "running", phase: "starting", port: row.port };
                  const merged = { ...logsRef.current, [row.id]: reset };
                  logsRef.current = merged;
                  setLogs(merged);
                }
              } catch (error) {
                errors.push(row.name + ": " + messageOf(error));
              }
              if (alive.current) setBulk({ action, done: index + 1, total: targets.length });
            }
            if (!alive.current) return;
            await reload(false);
            if (errors.length > 0 && alive.current) {
              setNotice({
                error: action === "stop" ? "stop-all-failed" : "start-all-failed",
                note: errors.join("\n")
              });
            }
          } finally {
            if (alive.current) {
              setBusy("");
              setBulk(null);
            }
          }
        };

        const label = (row) => {
          const rowState = typeof row.state === "string" && row.state !== "" ? row.state : "idle";
          let base;
          if (rowState === "running") {
            if (row.phase === "starting") base = t("stateStarting");
            else if (row.phase === "ready") base = t("stateReady");
            else base = t("stateRunning");
          } else {
            const key = "state" + rowState.charAt(0).toUpperCase() + rowState.slice(1);
            base = t(key);
          }
          const bits = [base];
          if (row.state !== "running" && row.exitCode !== null && row.exitCode !== undefined) {
            bits.push(t("exitCode") + " " + row.exitCode);
          }
          const reasonKey = typeof row.reason === "string" ? REASON_KEYS[row.reason] : undefined;
          if (reasonKey !== undefined) bits.push(t(reasonKey));
          else if (typeof row.error === "string" && row.error !== "") bits.push(row.error);
          if (row.restartStatus === "scheduled" || row.restartStatus === "restarting") {
            const n = row.restartAttempt !== undefined && row.restartAttempt > 0 ? String(row.restartAttempt) : "";
            const limit = row.restartLimit !== undefined ? "/" + row.restartLimit : "";
            bits.unshift(t("autoRestarting") + (n === "" ? "" : " " + n + limit));
          } else if (row.restartStatus === "stopped") {
            bits.push(t("autoRestartStopped"));
          }
          return bits.join(" · ");
        };
        const portText = (row) => (row.port === undefined || row.port === null ? "" : ` :${row.port}`);
        const dotState = (row) => {
          if (!row) return "idle";
          if (row.restartStatus === "scheduled" || row.restartStatus === "restarting") return "starting";
          if (row.state === "running") return row.phase === "starting" ? "starting" : "running";
          if (row.state === "failed" || (row.exitCode !== null && row.exitCode !== undefined && row.exitCode !== 0)) return "failed";
          return "idle";
        };
        const configRelPath = () => {
          if (!view.file || !view.cwd) return "";
          const normFile = String(view.file).replace(/\\/g, "/");
          const normCwd = String(view.cwd).replace(/\\/g, "/").replace(/\/+$/, "");
          if (normFile.startsWith(normCwd + "/")) return normFile.slice(normCwd.length + 1);
          return "";
        };
        const openConfigInEditor = () => {
          const rel = configRelPath();
          if (rel === "") return;
          const panel = window.__dshEditorPanel;
          if (panel && typeof panel.openFile === "function") panel.openFile(rel, 1);
        };
        const jumpToBottom = () => {
          setFollow(true);
          const pre = preRef.current;
          if (pre !== null) pre.scrollTop = pre.scrollHeight;
        };
        const copyVisibleLog = () => {
          const text = colored ? stripAnsi(output) : plain;
          if (text === "") return;
          const done = () => {
            setCopied(true);
            if (copyTimer.current) window.clearTimeout(copyTimer.current);
            copyTimer.current = window.setTimeout(() => setCopied(false), 1200);
          };
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(done).catch(() => {});
          }
        };

        const headLabel = () => {
          if (view.error !== "") return view.error;
          if (view.declared > 0) return view.file || view.cwd;
          if (view.sources.length > 0) return `${t("discovered")} · ${view.sources.join(", ")}`;
          return view.file || view.cwd;
        };

        const startable = view.runs.filter((row) => row.state !== "running");
        const stoppable = view.runs.filter((row) => row.state === "running");
        const locked = busy !== "";
        const canOpenConfig = view.declared > 0 && configRelPath() !== "";
        const head = h("div", { className: "drun-head" },
          h("button", {
            type: "button",
            className: "drun-btn",
            title: t("startAllHint"),
            disabled: startable.length === 0 || locked,
            onClick: () => { void actAll("start"); }
          }, t("startAll")),
          h("button", {
            type: "button",
            className: "drun-btn",
            title: t("stopAllHint"),
            disabled: stoppable.length === 0 || locked,
            onClick: () => { void actAll("stop"); }
          }, t("stopAll")),
          bulk === null ? null : h("span", { className: "drun-path", style: { flex: "none" } },
            t(bulk.action === "stop" ? "stopAll" : "startAll") + " " + bulk.done + "/" + bulk.total),
          h("span", {
            className: "drun-path",
            "data-link": canOpenConfig ? "1" : undefined,
            title: canOpenConfig ? t("editConfig") + ": " + view.file : (view.file || view.cwd),
            onClick: canOpenConfig ? openConfigInEditor : undefined
          }, headLabel()),
          h("button", {
            type: "button",
            className: "drun-btn",
            title: t("refresh"),
            disabled: locked,
            onClick: () => { setNotice(null); void reload(true); }
          }, "⟳"),
          h("button", {
            type: "button",
            className: "drun-btn",
            title: t("close"),
            "aria-label": t("close"),
            onClick: () => { if (typeof onClose === "function") onClose(); }
          }, "▾"));

        if (view.loading) return h("div", { className: "drun-root" }, head, h("div", { className: "drun-empty" }, "…"));
        if (view.cwd === "") return h("div", { className: "drun-root" }, head, h("div", { className: "drun-empty" }, t("noSession")));
        if (view.runs.length === 0) {
          return h("div", { className: "drun-root" }, head,
            h("div", { className: "drun-empty" },
              h("div", null, view.error === "" ? t("noConfigs") : `${t("badConfig")} (${view.error})`),
              h("div", { style: { marginTop: 6 } }, view.note === "" ? t("configHint") : view.note),
              configRelPath() !== "" && view.error !== "" ? h("button", {
                type: "button",
                className: "drun-btn",
                style: { marginTop: 10 },
                onClick: openConfigInEditor
              }, t("editConfig")) : null));
        }

        const rows = view.runs.map((row) => {
          const kind = kindOf(row);
          const name = displayName(row, labels);
          return h("div", {
            key: row.id,
            className: "drun-row",
            "data-sel": row.id === selected ? "1" : "0",
            onClick: () => setSelected(row.id),
            title: row.command
          },
          h("span", { className: "drun-dot", "data-s": dotState(row) }),
          h("span", { className: "drun-kind", "data-k": kind, title: t(KIND_LABEL[kind]), "aria-label": t(KIND_LABEL[kind]) }, h(KindIcon, { kind })),
          h("span", { className: "drun-name", title: name }, name),
          row.port !== undefined && row.port !== null ? h("span", { className: "drun-port" }, `:${row.port}`) : null,
        h("span", { className: "drun-acts" },
          row.state === "running"
            ? h("button", { type: "button", className: "drun-act", disabled: busy !== "", title: t("stop"), "aria-label": t("stop"), onClick: (event) => { event.stopPropagation(); void act(row, "stop"); } }, h(IconStop))
            : h("button", { type: "button", className: "drun-act", disabled: busy !== "", title: t("start"), "aria-label": t("start"), onClick: (event) => { event.stopPropagation(); void act(row, "start"); } }, h(IconPlay)),
          h("button", { type: "button", className: "drun-act", disabled: busy !== "", title: t("restart"), "aria-label": t("restart"), onClick: (event) => { event.stopPropagation(); void act(row, "restart"); } }, h(IconRestart))));
        });

        return h("div", { className: "drun-root" },
          head,
          h("div", { className: "drun-body" },
            h("div", { className: "drun-list" }, rows),
            h("div", { className: "drun-out" },
              h("div", { className: "drun-outhead" },
                h("span", { className: "drun-outcmd", title: selectedRow === null ? undefined : selectedRow.command }, selectedRow === null ? "" : selectedRow.command),
                h("span", { className: "drun-outstatus" }, selectedRow === null ? "" : label(selectedRow) + portText(selectedRow)),
                selectedRow !== null && selectedRow.state === "running" && selectedRow.port !== undefined && selectedRow.port !== null
                  ? h("button", {
                      type: "button",
                      className: "drun-outlink",
                      title: t("openUrl"),
                      onClick: () => { try { window.open("http://127.0.0.1:" + selectedRow.port, "_blank", "noopener"); } catch {} }
                    }, t("openUrl"))
                  : null,
                h("div", { className: "drun-outtools" },
                  h("button", {
                    type: "button",
                    className: "drun-btn",
                    "data-on": follow ? "1" : "0",
                    onClick: () => (follow ? setFollow(false) : jumpToBottom())
                  }, follow ? t("followOn") : t("followPaused")),
                  h("button", {
                    type: "button",
                    className: "drun-btn",
                    disabled: output === "",
                    onClick: copyVisibleLog
                  }, copied ? t("copied") : t("copyLog")),
                  h("button", {
                    type: "button",
                    className: "drun-btn",
                    title: t("clearLogHint"),
                    disabled: output === "",
                    onClick: () => clearLog()
                  }, t("clearLog")))),
              h("pre", { className: "drun-pre", ref: preRef, onScroll: onPreScroll }, output === "" ? t("noOutput") : logNode))),
          (notice === null && view.error === "" ? null : h("p", { className: "drun-note" },
            (notice !== null ? (notice.note === "" ? notice.error : notice.note) : (view.note === "" ? view.error : view.note)))));
      }

      // The Run panel remains available through its shortcut and command, not the session list.

      // `run.toggle` is registered in the editor catalog (dsh.idea.keys). This
      // chunk only listens for it, so the 快捷键 page stays the single owner.
      const matchDefaultChord = (event) => (
        !!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.code === "F12"
      );
      const runChordHeld = (event) => {
        try {
          const api = window.__dshIdeaKeys;
          if (api !== undefined && api !== null && typeof api.match === "function") {
            if (typeof api.has !== "function" || api.has("run.toggle") === true) {
              return api.match("run.toggle", event) === true;
            }
          }
        } catch {}
        return matchDefaultChord(event);
      };
      const onRunKey = (event) => {
        if (window.__dshShortcutCapture === true) return;
        if (event.isComposing === true || event.keyCode === 229) return;
        if (!runChordHeld(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
        toggleDock();
      };
      window.addEventListener("keydown", onRunKey, true);
      document.addEventListener("keydown", onRunKey, true);
      ctx.effect(() => () => {
        window.removeEventListener("keydown", onRunKey, true);
        document.removeEventListener("keydown", onRunKey, true);
      });
    }

    exports.apply = apply;
    exports.inject = ["slots"];
    return module.exports;
  }
});
