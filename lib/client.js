// dsh-idea — browser half. One loader factory, same constraint as
// dsh-database: the page can require react, nothing else. The marked region is
// the tokenizer from lib/highlight.js; the test checks the bytes match.
window.__ModuleLoader__.load({
  id: "@lidaiyue/dsh-idea",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    // Support marker: proves which client build a page is running. Bumped with
    // behaviour changes so a stale page is one console line away.
    window.__dshIdeaBuild = "2026-12-08.perf8";

    let React = require("react");
    if (React === null || typeof React !== "object") throw new Error("dsh-idea: react is unavailable");
    if (React.useState === undefined && React.default !== undefined && typeof React.default === "object") React = React.default;

    let ui = null;
    try { ui = require("@deepseek-ai/dsh-client-ui-primitives"); } catch {}
    if (ui !== null && ui.FileTypeIcon === undefined && ui.default !== undefined) ui = ui.default;

    let createRoot;
    try {
      const rdc = require("react-dom/client");
      if (rdc !== null && typeof rdc === "object") createRoot = rdc.createRoot;
    } catch {}
    try {
      const rd = require("react-dom");
      if (rd !== null && typeof rd === "object" && typeof createRoot !== "function") {
        createRoot = (el) => ({
          render: (node) => rd.render(node, el),
          unmount: () => { try { rd.unmountComponentAtNode(el); } catch {} }
        });
      }
    } catch {}

    const h = React.createElement;
    const PLUGIN = "dsh-idea";
    // The page kind this plugin claims in the host's tab system. The type id is
    // the package name, so a body and a title register under it.
    const EDITOR_KIND = "editor";
    const API = "/plugins/dsh-idea";
    const TREE_W_KEY = "dsh.code-editor.treew";
    const GIT_H_KEY = "dsh.code-editor.gith";
    // Shared with dsh-database: "fullscreen" pins the column over the
    // conversation when the editor opens, "push" keeps the ordinary split
    // width. Default fullscreen = the behavior before this preference existed.
    const OPEN_MODE_KEY = "dsh.rightcolumn.openmode";
    const TREE_CLOSED_KEY = "dsh.code-editor.treeclosed";
    // "preview" (default) or "edit": how a .md tab opens. One preference for
    // every tab, so flipping one Markdown file teaches the rest of them.
    const MD_VIEW_KEY = "dsh.code-editor.mdview";
    // The dock is a companion to the editor, not a workspace of its own: Git
    // lives under the editor now, so its state rides on a document attribute
    // the Git panel owns.
    const GIT_DOCK_ATTR = "dshGitDock";
    // The Run panel docks in this same bottom strip, beside the Git one.
    const RUN_DOCK_ATTR = "dshRunDock";
    // Query results / table previews share this same bottom strip, beside Git and Run.
    const DB_DOCK_ATTR = "dshDbDock";
    const LEFT_TOOL_KEY = "dsh.idea.lefttool";
    const DB_TAB_PREFIX = "dsh-db:";
    const MAX_DIFF_TABS = 8;
    // Eager LSP warmup is skipped for servers that import the project's whole
    // model the moment they start (clangd, gopls, rust-analyzer). Opening one
    // C or Rust file used to put the machine into a multi-minute index for a
    // jump the reader might never make; navigation still starts them on demand.
    // Java uses java-index, which is light enough to warm on open.
    // Client language ids (`languageOf`): C, C++, Rust and Go.
    const WARM_SKIP_LANGS = { c: true, cpp: true, rs: true, go: true, sql: true };
    // A very large document is not worth a cold server either: its first jump is
    // rare and the upload is the file itself.
    const WARM_MAX_TEXT = 256 * 1024;
    // Let the reader settle in a file before spending a server start on it.
    const WARM_DELAY_MS = 1200;
    // Highlighting puts only the visible viewport window (+ overscan) into
    // CSS.highlights, so tokenizing can cover dense SQL files up to 40k tokens
    // while Chromium only ever paints ~200-400 ranges at a time.
    const SYNTAX_RANGE_MAX = 40000;
    const SYNTAX_WINDOW_MAX = 4000;
    // Documents past this size skip tokenizing altogether (one text node), which
    // is the same escape hatch the old 400k cap used, at the point where the
    // per-keystroke repaint starts to be felt.
    const PAINT_TEXT_MAX = 200000;
    // A fast session switch mounts and unmounts this page. Listing the workspace
    // in that same turn contends with the session open, so wait until the switch
    // has actually settled on this page.
    const TREE_LOAD_DELAY_MS = 160;
    // One dropped file travels as base64 inside a JSON body; the server refuses
    // anything past this, so say so before the round trip.
    const MAX_IMPORT_BYTES = 16 * 1024 * 1024;

    const detectMac = () => {
      try {
        if (window.navigator.userAgentData !== undefined && window.navigator.userAgentData.platform === "macOS") return true;
      } catch {}
      try { return /Macintosh|Mac OS X/i.test(window.navigator.userAgent); } catch {}
      return false;
    };
    const IS_MAC = detectMac();
    const chord = (mods) => ({
      ctrl: !!mods.ctrl, alt: !!mods.alt, shift: !!mods.shift, meta: !!mods.meta, code: mods.code
    });
    // ⌘1 / Ctrl+1 opens the editor; ⌘2 remains the database workspace.
    const TOGGLE_DIGIT = "1";
    const TOGGLE = chord(IS_MAC ? { meta: true, code: "Digit" + TOGGLE_DIGIT } : { ctrl: true, code: "Digit" + TOGGLE_DIGIT });
    // Web, not desktop. The browser claims ⌘B, so the host's Web left sidebar
    // is ⌥⌘B / Ctrl+Alt+B and the right sidebar is ⌘⇧B / Ctrl+Shift+B.
    // Definition used to sit on the left-sidebar chord, so that toggle died
    // whenever the editor tab was active and focus was not in another field.
    const DEFINITION = chord(IS_MAC ? { meta: true, alt: true, shift: true, code: "KeyB" } : { ctrl: true, alt: true, shift: true, code: "KeyB" });
    const REFERENCES = chord({ alt: true, code: "F7" });
    // ⌘[ / ⌘] mirror IDEA's navigate back/forward. ⌥← stays as a legacy
    // alias for back.
    const BACK = chord(IS_MAC ? { meta: true, code: "BracketLeft" } : { ctrl: true, code: "BracketLeft" });
    const FORWARD = chord(IS_MAC ? { meta: true, code: "BracketRight" } : { ctrl: true, code: "BracketRight" });
    // ⌘⇧B is the host's Web right-sidebar chord. Implementation moves to
    // ⌥⇧⌘I so it no longer swallows that toggle. See hostSidebarChord.
    const IMPLEMENTATION = chord(IS_MAC ? { meta: true, alt: true, shift: true, code: "KeyI" } : { ctrl: true, alt: true, shift: true, code: "KeyI" });
    const LEGACY_BACK = chord({ alt: true, code: "ArrowLeft" });
    const RUN_TOGGLE = chord({ alt: true, code: "F12" });
    // The SQL console's own chord (`database.runSql`). The Run-file action is
    // registered once, by the database half, so this is only the fallback the
    // editor shows before that half has booted.
    const SQL_RUN_CHORD = chord(IS_MAC
      ? { meta: true, code: "Enter" }
      : { ctrl: true, code: "Enter" });
    // Whole-script run. Shift keeps it off the statement chord.
    const SQL_RUN_ALL_CHORD = chord(IS_MAC
      ? { meta: true, shift: true, code: "Enter" }
      : { ctrl: true, shift: true, code: "Enter" });
    // Tree copy/paste. The native clipboard chords are what the reader already
    // reaches for, so they are the defaults; the tree's own handler runs only
    // while the tree holds the focus, so they never steal from the editor.
    const COPY_CHORD = chord(IS_MAC ? { meta: true, code: "KeyC" } : { ctrl: true, code: "KeyC" });
    const CUT_CHORD = chord(IS_MAC ? { meta: true, code: "KeyX" } : { ctrl: true, code: "KeyX" });
    const PASTE_CHORD = chord(IS_MAC ? { meta: true, code: "KeyV" } : { ctrl: true, code: "KeyV" });
    // Previous defaults that were superseded. A stored copy of any of these is
    // rewritten to the current default once; a rebound chord is left alone.
    const RETIRED_CHORDS = {
      // Move the previous editor default to ⌘1 / Ctrl+1.
      "editor.toggle": chord(IS_MAC ? { meta: true, code: "Digit3" } : { ctrl: true, code: "Digit3" }),
      "editor.definition": chord(IS_MAC ? { meta: true, alt: true, code: "KeyB" } : { ctrl: true, alt: true, code: "KeyB" }),
      "editor.implementation": chord(IS_MAC ? { meta: true, shift: true, code: "KeyB" } : { ctrl: true, shift: true, code: "KeyB" }),
      "files.searchContent": chord(IS_MAC ? { meta: true, shift: true, code: "KeyF" } : { ctrl: true, shift: true, code: "KeyF" }),
      // Commit used to be ⌘⇧K / Ctrl+Shift+K; it is ⌘K again.
      "git.commit": chord(IS_MAC ? { meta: true, shift: true, code: "KeyK" } : { ctrl: true, shift: true, code: "KeyK" })
    };
    // primary+alt+B is the Web left sidebar; primary+shift+B is the right.
    // A capture listener that preventDefault's either makes the host pass.
    const hostSidebarChord = (event) => {
      if (event.code !== "KeyB") return false;
      const primary = IS_MAC
        ? event.metaKey === true && event.ctrlKey !== true
        : event.ctrlKey === true && event.metaKey !== true;
      if (!primary) return false;
      if (event.altKey === true && event.shiftKey !== true) return true;
      if (event.shiftKey === true && event.altKey !== true) return true;
      return false;
    };
    const sameChord = (a, b) => {
      if (a === null || a === undefined || b === null || b === undefined) return false;
      return !!a.ctrl === !!b.ctrl && !!a.alt === !!b.alt && !!a.shift === !!b.shift && !!a.meta === !!b.meta && a.code === b.code;
    };
    const COMMANDS = [
      {
        id: "editor.toggle",
        group: "editor",
        order: 5,
        labels: { zh: "进入全屏/收起右栏", en: "Fullscreen, or collapse the right column" },
        default: TOGGLE
      },
      {
        id: "editor.definition",
        group: "editor",
        order: 10,
        labels: { zh: "跳转到定义", en: "Go to definition" },
        default: DEFINITION
      },
      {
        id: "editor.references",
        group: "editor",
        order: 20,
        labels: { zh: "查找引用", en: "Find references" },
        default: REFERENCES
      },
      {
        id: "editor.back",
        group: "editor",
        order: 30,
        labels: { zh: "后退到跳转前的位置", en: "Back to the previous location" },
        default: BACK
      },
      {
        id: "editor.forward",
        group: "editor",
        order: 31,
        labels: { zh: "前进到下一个位置", en: "Forward to the next location" },
        default: FORWARD
      },
      {
        id: "editor.implementation",
        group: "editor",
        order: 25,
        labels: { zh: "跳转到实现", en: "Go to implementation" },
        default: IMPLEMENTATION
      },
      {
        id: "run.toggle",
        group: "run",
        order: 10,
        global: true,
        labels: { zh: "打开运行面板", en: "Show or hide the Run panel" },
        default: RUN_TOGGLE
      },
      // Tree-only: each handler runs only while a row in the tree has focus, so
      // these never take ⌘C/⌘V away from the editor or another field.
      {
        id: "files.copy",
        group: "files",
        order: 10,
        labels: { zh: "复制文件或文件夹", en: "Copy the file or folder" },
        default: COPY_CHORD
      },
      {
        id: "files.cut",
        group: "files",
        order: 11,
        labels: { zh: "剪切文件或文件夹", en: "Cut the file or folder" },
        default: CUT_CHORD
      },
      {
        id: "files.paste",
        group: "files",
        order: 12,
        labels: { zh: "粘贴到选中的文件夹", en: "Paste into the selected folder" },
        default: PASTE_CHORD
      }
    ];

    // Own catalog. nav and git register into the same store; nothing here reads
    // dsh-keyboard-shortcuts. A missing own record is copied once from that
    // plugin's old blob so a rebound chord survives the split.
    const IDEA_KEYS_KEY = "dsh.idea.keys";
    const LEGACY_KEYS_KEY = "dsh.keyboard-shortcuts.keys";
    // Rebound chords from the standalone dsh-database plugin.
    const DATABASE_KEYS_KEY = "dsh.database.keys";
    const cloneKeySpec = (spec) => {
      if (spec === null || spec === undefined) return null;
      if (typeof spec.code !== "string" || spec.code === "") return null;
      return { ctrl: !!spec.ctrl, alt: !!spec.alt, shift: !!spec.shift, meta: !!spec.meta, code: spec.code };
    };
    const readKeyObject = (key) => {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw === null || raw === "") return null;
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
        return parsed;
      } catch { return null; }
    };
    const storedKeySpec = (value) => {
      if (value === null) return null;
      if (value !== null && typeof value === "object" && typeof value.code === "string") return cloneKeySpec(value);
      return undefined;
    };
    const createIdeaKeys = () => {
      const providers = new Map();
      const listeners = new Set();
      let nextToken = 1;
      let commands = [];
      let bindings = {};
      const persist = () => {
        try { window.localStorage.setItem(IDEA_KEYS_KEY, JSON.stringify(bindings)); } catch {}
        // Keep the standalone plugin's key in step so a later switch back (or
        // a dual install) still sees the same database chords.
        try {
          const prev = readKeyObject(DATABASE_KEYS_KEY) || {};
          const next = { ...prev };
          let changed = false;
          for (const id of Object.keys(bindings)) {
            if (id.indexOf("database.") !== 0) continue;
            next[id] = bindings[id];
            changed = true;
          }
          if (changed) window.localStorage.setItem(DATABASE_KEYS_KEY, JSON.stringify(next));
        } catch {}
      };
      const notify = () => {
        for (const fn of listeners) { try { fn(); } catch {} }
      };
      const rebuild = () => {
        const merged = [];
        for (const provider of providers.values()) {
          for (const cmd of provider.commands) {
            if (merged.some((row) => row.id === cmd.id)) continue;
            merged.push(cmd);
          }
        }
        merged.sort((a, b) => a.order - b.order);
        commands = merged;
        const own = readKeyObject(IDEA_KEYS_KEY) || {};
        const legacy = readKeyObject(LEGACY_KEYS_KEY) || {};
        const fromDatabaseStore = readKeyObject(DATABASE_KEYS_KEY) || {};
        const next = {};
        let dirty = false;
        for (const cmd of commands) {
          if (Object.prototype.hasOwnProperty.call(bindings, cmd.id)) {
            next[cmd.id] = bindings[cmd.id];
            continue;
          }
          // A stored copy of a chord that now belongs to the host sidebar is
          // rewritten to the current default. A rebound chord, including an
          // unbound row, is kept.
          const adopt = (spec) => {
            const retired = RETIRED_CHORDS[cmd.id];
            if (spec !== null && retired !== undefined && sameChord(spec, retired)) {
              dirty = true;
              return cloneKeySpec(cmd.default);
            }
            return spec;
          };
          const fromOwn = Object.prototype.hasOwnProperty.call(own, cmd.id) ? storedKeySpec(own[cmd.id]) : undefined;
          if (fromOwn !== undefined) { next[cmd.id] = adopt(fromOwn); continue; }
          const fromDatabase = Object.prototype.hasOwnProperty.call(fromDatabaseStore, cmd.id) ? storedKeySpec(fromDatabaseStore[cmd.id]) : undefined;
          if (fromDatabase !== undefined) { next[cmd.id] = adopt(fromDatabase); dirty = true; continue; }
          const fromLegacy = Object.prototype.hasOwnProperty.call(legacy, cmd.id) ? storedKeySpec(legacy[cmd.id]) : undefined;
          if (fromLegacy !== undefined) { next[cmd.id] = adopt(fromLegacy); dirty = true; continue; }
          next[cmd.id] = cloneKeySpec(cmd.default);
          dirty = true;
        }
        bindings = next;
        if (dirty) persist();
      };
      const api = {
        commands: () => commands.slice(),
        has: (id) => commands.some((cmd) => cmd.id === id),
        binding: (id) => (commands.some((cmd) => cmd.id === id) ? bindings[id] : undefined),
        set: (id, spec) => {
          if (!commands.some((cmd) => cmd.id === id)) return;
          bindings = { ...bindings, [id]: spec === null ? null : cloneKeySpec(spec) };
          persist();
          notify();
        },
        reset: (id) => {
          const cmd = commands.find((row) => row.id === id);
          if (cmd === undefined) return;
          bindings = { ...bindings, [id]: cloneKeySpec(cmd.default) };
          persist();
          notify();
        },
        match: (id, event, codes) => {
          const spec = bindings[id];
          if (spec === null || spec === undefined || typeof spec.code !== "string") return false;
          const aliases = Array.isArray(codes) ? codes : [];
          if (spec.code !== event.code && (aliases.indexOf(event.code) < 0 || aliases.indexOf(spec.code) < 0)) return false;
          return !!spec.ctrl === !!event.ctrlKey && !!spec.alt === !!event.altKey && !!spec.shift === !!event.shiftKey && !!spec.meta === !!event.metaKey;
        },
        subscribe: (fn) => {
          listeners.add(fn);
          return () => { listeners.delete(fn); };
        },
        register: (provider) => {
          if (provider === null || typeof provider !== "object") return () => {};
          const list = Array.isArray(provider.commands) ? provider.commands : [];
          const normalized = [];
          for (const cmd of list) {
            if (cmd === null || typeof cmd !== "object" || typeof cmd.id !== "string" || cmd.id === "") continue;
            normalized.push({
              id: cmd.id,
              group: typeof cmd.group === "string" && cmd.group !== "" ? cmd.group : "editor",
              order: typeof cmd.order === "number" ? cmd.order : 1000,
              labels: cmd.labels !== null && typeof cmd.labels === "object" ? cmd.labels : null,
              default: cloneKeySpec(cmd.default)
            });
          }
          if (normalized.length === 0) return () => {};
          const token = nextToken;
          nextToken += 1;
          providers.set(token, { commands: normalized });
          rebuild();
          notify();
          return () => {
            if (providers.get(token) === undefined) return;
            providers.delete(token);
            const drop = {};
            for (const cmd of normalized) drop[cmd.id] = true;
            for (const other of providers.values()) {
              for (const cmd of other.commands) delete drop[cmd.id];
            }
            const kept = {};
            for (const id of Object.keys(bindings)) {
              if (drop[id] !== true) kept[id] = bindings[id];
            }
            bindings = kept;
            rebuild();
            notify();
          };
        }
      };
      return api;
    };
    const ideaKeys = createIdeaKeys();
    window.__dshIdeaKeys = ideaKeys;
    ideaKeys.register({ owner: "dsh-idea", commands: COMMANDS });
    try { window.dispatchEvent(new CustomEvent("dsh-idea-keys-ready")); } catch {}

      // The database half's Run entry point, or null while it has not booted.
      const sqlRunApi = () => {
        const db = window.__dshDatabaseHotkeys;
        return db !== undefined && db !== null && typeof db.runFile === "function" ? db : null;
      };
    const chordMatches = (spec, event, codes) => {
      if (spec === null || spec === undefined) return false;
      if (spec.code !== event.code) {
        if (codes.indexOf(event.code) < 0 || codes.indexOf(spec.code) < 0) return false;
      }
      if (!!spec.ctrl !== !!event.ctrlKey) return false;
      if (!!spec.alt !== !!event.altKey) return false;
      if (!!spec.shift !== !!event.shiftKey) return false;
      if (!!spec.meta !== !!event.metaKey) return false;
      return true;
    };
    // A digit chord can arrive on the top row or the numeric keypad, so both
    // physical codes of one digit are interchangeable. Reading them off the
    // bound code keeps a user rebind (⌘4, ⌃7, …) working the same way.
    const digitFamily = (code) => {
      if (typeof code !== "string") return undefined;
      const match = /^(?:Digit|Numpad)([0-9])$/.exec(code);
      if (match === null) return undefined;
      return { codes: ["Digit" + match[1], "Numpad" + match[1]], key: match[1] };
    };
    const toggleSpec = () => {
      try {
        if (ideaKeys.has("editor.toggle")) {
          const bound = ideaKeys.binding("editor.toggle");
          if (bound !== undefined) return bound;
        }
      } catch {}
      return TOGGLE;
    };
    const chordHeld = (event) => {
      const spec = toggleSpec();
      const family = spec === null || spec === undefined ? undefined : digitFamily(spec.code);
      const codes = family === undefined ? [] : family.codes;
      try {
        if (ideaKeys.has("editor.toggle")) return ideaKeys.match("editor.toggle", event, codes) === true;
      } catch {}
      return chordMatches(TOGGLE, event, codes);
    };
    // A browser keeps ⌘<n> for "switch to tab n", so the page often only hears
    // the keyup. While the binding is still a digit, also accept the other of
    // Ctrl/⌘ (⌃3 on macOS). Same contract as the database plugin's ⌘2 / ⌃2.
    const isDigitEvent = (event, family) => {
      if (family === undefined) return false;
      if (family.codes.indexOf(event.code) >= 0) return true;
      return event.key === family.key;
    };
    // ⌥⌘Enter / Ctrl+Alt+Enter is the column's own fullscreen chord, not a
    // second chord for opening the editor: the database workspace claims the
    // same key for its panel. Answering it here would toggle this workspace
    // while the database is on screen, so the editor only reacts when it is the
    // visible workspace — see the forwarding handler in apply().
    const enterAliasHeld = (event) => {
      if (event.shiftKey) return false;
      if (event.code !== "Enter" && event.code !== "NumpadEnter" && event.key !== "Enter") return false;
      return IS_MAC
        ? event.metaKey && event.altKey && !event.ctrlKey
        : event.ctrlKey && event.altKey && !event.metaKey;
    };
    const toggleHeld = (event) => {
      if (chordHeld(event)) return true;
      if (event.altKey || event.shiftKey || event.repeat === true) return false;
      if (event.metaKey === event.ctrlKey) return false;
      const spec = toggleSpec();
      if (spec === null || spec === undefined) return false;
      const family = digitFamily(spec.code);
      if (family === undefined) return false;
      if (!isDigitEvent(event, family)) return false;
      if (spec.alt || spec.shift) return false;
      return !!spec.ctrl !== !!spec.meta;
    };
    const codeName = (code) => {
      if (typeof code !== "string" || code === "") return "";
      if (code === "Escape") return "Esc";
      if (code === "BracketLeft") return "[";
      if (code === "BracketRight") return "]";
      if (code === "Enter" || code === "NumpadEnter") return "Enter";
      if (code.indexOf("Key") === 0 && code.length === 4) return code.slice(3);
      if (code.indexOf("Digit") === 0) return code.slice(5);
      return code;
    };
    const chordText = (spec) => {
      if (spec === null || spec === undefined) return "";
      const parts = [];
      if (IS_MAC) {
        if (spec.ctrl) parts.push("⌃");
        if (spec.alt) parts.push("⌥");
        if (spec.shift) parts.push("⇧");
        if (spec.meta) parts.push("⌘");
      } else {
        if (spec.ctrl) parts.push("Ctrl");
        if (spec.alt) parts.push("Alt");
        if (spec.shift) parts.push("Shift");
        if (spec.meta) parts.push("Win");
      }
      const key = codeName(spec.code);
      if (key !== "") parts.push(key);
      return parts.join(IS_MAC ? "" : "+");
    };
    const boundText = (id, fallback) => {
      let spec = fallback;
      try {
        if (ideaKeys.has(id)) {
          const bound = ideaKeys.binding(id);
          if (bound !== undefined) spec = bound;
        }
      } catch {}
      return chordText(spec);
    };
    const withKey = (label, key) => (key ? label + " (" + key + ")" : label);
    const shortcutApi = () => ideaKeys;
    const isModifierCode = (code) => (
      code === "ShiftLeft" || code === "ShiftRight" ||
      code === "ControlLeft" || code === "ControlRight" ||
      code === "AltLeft" || code === "AltRight" ||
      code === "MetaLeft" || code === "MetaRight"
    );
    // Same rule as the shortcuts page: a bare typing key is refused, and so are
    // the chords the browser keeps (close tab, new tab, new window, address bar).
    const recordableShortcut = (event) => {
      if (typeof event.key === "string" && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) return "bare";
      if ((event.ctrlKey || event.metaKey) && (event.code === "KeyW" || event.code === "KeyT" || event.code === "KeyN" || event.code === "KeyL")) return "reserved";
      return "";
    };
    const KEY_GROUPS = ["files", "editor", "git", "run", "database"];

    const I18N = {
      zh: {
        files: "文件", editor: "IDEA", save: "保存", refresh: "刷新",
        empty: "从左侧选择文件", emptyDir: "空目录", loading: "正在读取…",
        noWorkspace: "当前会话没有工作区",
        discard: "放弃未保存的修改？", binary: "这是二进制文件，不能当文本编辑",
        "not-utf8": "不是 UTF-8，为避免写坏文件已拒绝打开", "too-large": "文件超过 1.5 MB",
        "image-too-large": "图片超过 8 MB", "pdf-too-large": "PDF 超过 40 MB", image: "图片",
        previewFailed: "无法预览这个文件", officeUnavailable: "官方 Office 预览不可用",
        previewTooLarge: "文件太大，无法预览", previewInvalid: "文件可能已损坏、受密码保护或扩展名不正确",
        previewUnsupported: "不支持这种格式的预览", previewTimeout: "预览超时", previewBusy: "预览服务正忙，请稍后重试",
        previewChanged: "文件已变化，请重新打开", excelUnavailable: "官方 Excel 预览组件不可用",
        "is-directory": "这是目录", "not-found": "找不到文件", outside: "路径超出工作区",
        "bad-path": "路径不合法", "cwd-required": "当前会话没有工作区",
        line: "行", col: "列", chars: "字符", find: "查找", findNone: "无匹配", findPrev: "上一个 (⇧⏎)", findNext: "下一个 (⏎)", findCase: "区分大小写", findClose: "关闭查找 (Esc)", utf8: "UTF-8",
        saved: "已保存", noSymbol: "没有找到定义或引用", noImpl: "没有找到实现",
        locate: "在文件树中定位", newFile: "新建文件", newDir: "新建文件夹", rename: "重命名", remove: "删除",
        namePrompt: "名称", confirmDelete: "删除 {name}？", exists: "已经存在",
        closeTab: "关闭", closeOthers: "关闭其他", closeAll: "全部关闭",
        cancel: "取消", confirm: "确定", discardBtn: "放弃修改", deleteBtn: "删除",
        badName: "名称不能为空，且不能包含 / 或 . / ..",
        resizeDock: "拖动调整底部面板高度",
        newDbConn: "新建数据库连接", refreshDbTree: "刷新数据库树",
        goToDef: "跳转到定义", findRefs: "查找引用", goToImpl: "跳转到实现", mentionChat: "@ 引用到对话",
        dirNotFound: "找不到目录", outsideWorkspace: "文件不属于当前工作区", externalReadOnly: "该文件在工作区外，已只读打开", fileNotFound: "找不到该文件",
        resultCount: "{n} 个结果",
        "lsp-unavailable": "没有可用的语言服务器", "lsp-failed": "语言服务器查询失败",
        jumpCode: "跳到代码", diffTab: "变更", noDiff: "这个文件没有可显示的差异",
        conflict: "文件已在磁盘上被修改，已取消覆盖；关闭标签重新打开可看最新内容",
        readOnly: "只读", gitDock: "Git 面板", runDock: "运行面板", databaseTool: "数据库", dbDock: "结果面板",
        runSql: "运行", runSqlHint: "运行光标所在语句；有选区时只运行选中的语句",
        runSqlAll: "全部", runSqlAllHint: "按顺序运行文件里的全部语句",
        chunkError: "有一半插件没加载成功，相关功能不可用（详情见控制台）",
        sqlHalfLoading: "数据库工具窗口还在加载",
        preview: "预览", edit: "编辑", mdPreview: "预览 Markdown", mdSource: "编辑 Markdown 源码",
        copy: "复制", copied: "已复制", copyFailed: "复制失败，请手动选中代码",
        cutEntry: "剪切", pasteEntry: "粘贴", copyEntry: "复制",
        copiedEntry: "已复制「{name}」", cutEntryDone: "已剪切「{name}」", movedEntry: "已移动「{name}」",
        pastedEntry: "已粘贴「{name}」", copyNothing: "剪贴板是空的",
        "inside-self": "不能放进它自己里面", "not-a-directory": "目标不是文件夹", "bad-data": "文件内容读取失败",
        importDrop: "松开即导入到此文件夹", importBusy: "正在导入 {name}…",
        importedCount: "已导入 {n} 项", importSkipped: "已跳过 {n} 项（同名已存在）",
        importEmpty: "没有可导入的文件", importTooLarge: "{name} 超过 16 MB",
        openModeFullscreen: "默认全屏打开", openModePush: "默认分栏打开",
        openModeHint: "打开编辑器或数据库时，右栏默认全屏还是保持分栏。点此切换，马上生效。",
        collapseTree: "收起文件树", expandTree: "展开文件树",
        eol: "换行符",
        keys: "快捷键",
        keysHint: "点击按键录制，Esc 取消。清除后该命令不再响应。",
        keysEmpty: "没有可改的快捷键。",
        keysRecording: "按下快捷键…",
        keysClear: "清除快捷键",
        keysReset: "恢复默认",
        keysBare: "请加上 Ctrl、⌘ 或 Alt",
        keysReserved: "这个组合被浏览器占用",
        keysConflict: "与「{name}」冲突",
        keysGroupSession: "对话与会话", keysGroupWorkspace: "工作区", keysGroupFiles: "文件",
        keysGroupEditor: "编辑器", keysGroupGit: "Git", keysGroupRun: "运行", keysGroupDatabase: "数据库", keysGroupOther: "其他"
      },
      en: {
        files: "Files", editor: "IDEA", save: "Save", refresh: "Refresh",
        empty: "Choose a file on the left", emptyDir: "Empty directory", loading: "Loading…",
        noWorkspace: "This conversation has no workspace",
        discard: "Discard unsaved changes?", binary: "Binary file, not opened as text",
        "not-utf8": "Not UTF-8, left unopened so it cannot be corrupted", "too-large": "File is larger than 1.5 MB",
        "image-too-large": "Image is larger than 8 MB", "pdf-too-large": "PDF is larger than 40 MB", image: "Image",
        previewFailed: "This file cannot be previewed", officeUnavailable: "Official Office preview is not available",
        previewTooLarge: "This file is too large to preview", previewInvalid: "This file may be damaged, password-protected, or have the wrong extension",
        previewUnsupported: "This format cannot be previewed", previewTimeout: "Preview timed out", previewBusy: "The preview service is busy, try again shortly",
        previewChanged: "The file changed, open it again", excelUnavailable: "The official Excel preview component is not available",
        "is-directory": "This is a directory", "not-found": "File not found", outside: "Path is outside the workspace",
        "bad-path": "Invalid path", "cwd-required": "This conversation has no workspace",
        line: "Ln", col: "Col", chars: "chars", find: "Find", findNone: "No matches", findPrev: "Previous (⇧⏎)", findNext: "Next (⏎)", findCase: "Case sensitive", findClose: "Close find (Esc)", utf8: "UTF-8",
        saved: "Saved", noSymbol: "No definition or reference", noImpl: "No implementation",
        locate: "Scroll to this file", newFile: "New file", newDir: "New folder", rename: "Rename", remove: "Delete",
        namePrompt: "Name", confirmDelete: "Delete {name}?", exists: "Already exists",
        closeTab: "Close", closeOthers: "Close others", closeAll: "Close all",
        cancel: "Cancel", confirm: "Confirm", discardBtn: "Discard", deleteBtn: "Delete",
        badName: "Name cannot be empty or contain / or . / ..",
        resizeDock: "Drag to resize bottom panel",
        newDbConn: "New database connection", refreshDbTree: "Refresh database tree",
        goToDef: "Go to definition", findRefs: "Find references", goToImpl: "Go to implementation", mentionChat: "Mention in chat",
        dirNotFound: "Directory not found", outsideWorkspace: "File is not in this workspace", externalReadOnly: "This file is outside the workspace and is opened read-only", fileNotFound: "File not found",
        resultCount: "{n} results",
        "lsp-unavailable": "No language server for this file", "lsp-failed": "Language server query failed",
        jumpCode: "Go to code", diffTab: "Changes", noDiff: "Nothing to show for this file",
        conflict: "Changed on disk; overwrite cancelled. Close and reopen the tab to load the latest content",
        readOnly: "read-only", gitDock: "Git panel", runDock: "Run panel", databaseTool: "Database", dbDock: "Results panel",
        runSql: "Run", runSqlHint: "Run the statement at the caret; a selection runs only that",
        runSqlAll: "All", runSqlAllHint: "Run every statement in the file, in order",
        chunkError: "Half of the plugin failed to load; some features are unavailable (see the console)",
        sqlHalfLoading: "The database tool window is still loading",
        preview: "Preview", edit: "Edit", mdPreview: "Preview the rendered Markdown", mdSource: "Edit the Markdown source",
        copy: "Copy", copied: "Copied", copyFailed: "Copy failed; select the code manually",
        cutEntry: "Cut", pasteEntry: "Paste", copyEntry: "Copy",
        copiedEntry: "Copied “{name}”", cutEntryDone: "Cut “{name}”", movedEntry: "Moved “{name}”",
        pastedEntry: "Pasted “{name}”", copyNothing: "The clipboard is empty",
        "inside-self": "Cannot go inside itself", "not-a-directory": "The target is not a folder", "bad-data": "Could not read the file",
        importDrop: "Drop to import into this folder", importBusy: "Importing {name}…",
        importedCount: "Imported {n} items", importSkipped: "Skipped {n} (already there)",
        importEmpty: "Nothing to import", importTooLarge: "{name} is larger than 16 MB",
        openModeFullscreen: "Fullscreen by default", openModePush: "Split by default",
        openModeHint: "Default width when the editor or database opens: fullscreen, or the split column. Click to switch; it applies now.",
        collapseTree: "Collapse the file tree", expandTree: "Expand the file tree",
        eol: "Line ending",
        keys: "Shortcuts",
        keysHint: "Click a binding to record it. Esc cancels. Clear unbinds the command.",
        keysEmpty: "No shortcuts to edit.",
        keysRecording: "Press a shortcut…",
        keysClear: "Clear shortcut",
        keysReset: "Restore default",
        keysBare: "Add Ctrl, ⌘, or Alt",
        keysReserved: "The browser reserves that chord",
        keysConflict: "Conflicts with “{name}”",
        keysGroupSession: "Conversations", keysGroupWorkspace: "Workspace", keysGroupFiles: "Files",
        keysGroupEditor: "Editor", keysGroupGit: "Git", keysGroupRun: "Run", keysGroupDatabase: "Database", keysGroupOther: "Other"
      }
    };

    // Matches dsh-database's tab chip: same blue, same 16px optical size, so the
    // two page tabs read as one set.
    function EditorGlyph() {
      return h("svg", { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true },
        h("path", { d: "M5.7 4.3L2.4 8l3.3 3.7", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { d: "M10.3 4.3L13.6 8l-3.3 3.7", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }),
      );
    }

    // One stroke weight and one box for the four tree-bar tools. Text glyphs
    // («, +) and the host refresh icon do not share an optical size.
    function ToolIcon({ name }) {
      const svg = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true };
      const pen = { stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round" };
      if (name === "locate") {
        return h("svg", svg,
          h("circle", { cx: "8", cy: "8", r: "2.5", stroke: "currentColor", strokeWidth: "1.4" }),
          h("path", { d: "M8 1.8v2.3M8 11.9v2.3M1.8 8h2.3M11.9 8h2.3", ...pen }));
      }
      if (name === "collapse") return h("svg", svg, h("path", { d: "M10.2 3.4L5.6 8l4.6 4.6", ...pen }));
      if (name === "plus") return h("svg", svg, h("path", { d: "M8 3.2v9.6M3.2 8h9.6", ...pen }));
      if (name === "newDir") {
        return h("svg", svg,
          h("path", { d: "M2.2 4.2a1 1 0 0 1 1-1h3l1.3 1.5h5.3a1 1 0 0 1 1 1v6.1a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1z", ...pen }),
          h("path", { d: "M8 7v3.6M6.2 8.8h3.6", ...pen }));
      }
      return h("svg", svg,
        h("path", { d: "M13 8a5 5 0 1 1-1.2-3.3", ...pen }),
        h("path", { d: "M13 3.1V6.2H9.9", ...pen }));
    }

    const STYLE = [
      // The editor is an ordinary tab body now: the host owns the panel, the tab
      // strip, the background and the pointer events, so nothing here reaches
      // outside `.dce-root` and nothing competes for a layer above the dock.
      // Editor area on top, Git dock below. The dock is a sibling of the
      // editor body rather than another workspace mode, so a change list and
      // the file it describes can be on screen at the same time.
      ".dce-body{flex:auto;min-height:0;min-width:0;display:flex;flex-direction:column}",
      ".dce-gitsplit{display:none;flex:none;height:6px;cursor:ns-resize;background:transparent;border-top:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-gitsplit:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}",
      ".dce-gitpane{display:none;flex:none;height:var(--dce-git-h,300px);min-height:120px;max-height:72%;overflow:hidden;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary)}",
      "html[data-dsh-git-dock=\"1\"] .dce-gitsplit{display:block}",
      "html[data-dsh-run-dock=\"1\"] .dce-gitsplit{display:block}",
      "html[data-dsh-db-dock=\"1\"] .dce-gitsplit{display:block}",
      "html[data-dsh-git-dock=\"1\"] .dce-gitpane{display:flex;flex-direction:column}",
      ".dce-dbpane{display:none;flex:none;height:var(--dce-git-h,300px);min-height:120px;max-height:72%;overflow:hidden;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary)}",
      "html[data-dsh-db-dock=\"1\"] .dce-dbpane{display:flex;flex-direction:column}",
      // The commit window (tree + diff + message) needs the column, not the
      // list's height; the Git chunk raises this while it is open. It is a
      // default, not a lock: `!important` here would outrank the inline height
      // a splitter drag writes, so the divider would do nothing while the
      // commit window was up. Once the user sizes the pane themselves the
      // element carries `data-sized` and the default steps aside.
      "html[data-dsh-git-tall=\"1\"] .dce-gitpane:not([data-sized=\"1\"]){height:68%!important}",
      ".dce-gitpane:empty{display:none!important}",
      ".dce-root{flex:auto;min-height:0;min-width:0;display:flex;height:100%;overflow:hidden;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary)}",
      ".dce-tabico{display:inline-flex;align-items:center;margin-right:6px;color:#3d6fd9}",
      ".dce-tree{flex:none;min-height:0;min-width:0;display:flex;flex-direction:column;border-right:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.5}",
      ".dce-treebar{box-sizing:border-box;border-bottom:.5px solid var(--dsw-alias-border-l3);flex:none;align-items:center;gap:4px;height:38px;padding:0 6px 0 10px;display:flex}",
      ".dce-toolswitch{flex:none;display:inline-flex;align-items:center;margin-right:6px;border:.5px solid var(--dsw-alias-border-l3);border-radius:7px;overflow:hidden;height:22px}",
      ".dce-toolswitch button{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);height:22px;padding:0 8px;font:inherit;font-size:11px;cursor:pointer;line-height:22px}",
      ".dce-toolswitch button.dce-on{background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-module-platform,#eef3f8));color:var(--dsw-alias-label-primary)}",
      ".dce-treename{flex:auto;min-width:0;margin-right:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dce-dbtree{flex:auto;min-height:0;min-width:0;display:flex;flex-direction:column;overflow:hidden}",
      ".dce-dbwork{flex:auto;min-height:0;min-width:0;display:flex;flex-direction:column;overflow:hidden}",
      ".dce-db-tabs{flex:none;display:inline-flex;align-items:center;gap:2px;min-width:0}",
      ".dce-tabs .ddb-header{flex:none;height:auto;padding:0;border:0;background:transparent;gap:2px}",
      ".dce-tabs .ddb-worktabs{flex:none;min-width:0}",
      ".dce-tabs .ddb-worktab{height:24px;max-width:180px;border-radius:7px;background:transparent}",
      ".dce-tabs .ddb-worktab.ddb-on{background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-module-platform,#eef3f8));color:var(--dsw-alias-label-primary)}",
      ".dce-filework{flex:auto;min-height:0;min-width:0;display:flex;flex-direction:column;overflow:hidden}",
      ".dce-doc[data-dce-dbactive=\"1\"] > :not(.dce-tabs):not(.dce-dbwork){display:none!important}",
      ".dce-doc:not([data-dce-dbactive=\"1\"]) > .dce-dbwork{display:none!important}",
      ".dce-tool{width:22px;height:22px;color:var(--dsw-alias-label-secondary);border-radius:var(--dsw-radius-sm);cursor:pointer;background:transparent;border:0;flex:none;justify-content:center;align-items:center;padding:0;line-height:0;display:inline-flex}",
      ".dce-tool svg{width:14px;height:14px;display:block}",
      ".dce-tool:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}",
      ".dce-tool:disabled{opacity:.4;cursor:default;background:transparent}",
      ".dce-iconbtn{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);height:24px;padding:0 6px;border-radius:6px;font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
      ".dce-iconbtn svg{width:14px;height:14px}",
      ".dce-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-iconbtn:disabled{opacity:.4;cursor:default}",
      ".dce-scroll{scrollbar-gutter:stable;flex:auto;min-height:0;margin-right:2px;padding:8px 0 8px 8px;overflow:auto}",
      ".dce-level{margin:0;padding:0;list-style:none}",
      ".dce-level .dce-level{padding-left:18px}",
      ".dce-item{margin:0;padding:0}",
      ".dce-row{width:100%;min-width:0;color:inherit;font:inherit;text-align:left;border-radius:var(--dsw-radius-md);cursor:pointer;background:transparent;border:0;align-items:center;gap:6px;padding:5px 10px;display:flex}",
      ".dce-row:hover,.dce-row.dce-on,.dce-row.dce-focus{background:var(--dsw-alias-interactive-bg-hover)}",
      ".dce-row:focus-visible{outline:1.5px solid var(--dsw-alias-link,#3d6fd9);outline-offset:-1.5px}",
      ".dce-icon{color:var(--dsw-alias-label-tertiary);flex:none}",
      ".dce-fileicon{flex:none}",
      ".dce-name{white-space:nowrap;text-overflow:ellipsis;min-width:0;overflow:hidden}",
      ".dce-note{color:var(--dsw-alias-label-tertiary);margin:0;padding:3px 10px;font-size:12px}",
      ".dce-split{flex:none;width:4px;cursor:col-resize}",
      // The 16px rail left behind by a collapsed tree; its button is the only
      // way back, so it must stay clickable at any column width.
      ".dce-treefold{flex:none;width:16px;display:flex;align-items:flex-start;justify-content:center;border-right:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base,#fff)}",
      ".dce-foldbtn{appearance:none;border:0;background:transparent;cursor:pointer;padding:10px 2px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1}",
      ".dce-foldbtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-doc{flex:auto;min-width:0;min-height:0;display:flex;flex-direction:column}",
      ".dce-docbar{flex:none;height:32px;display:flex;align-items:center;gap:8px;padding:0 8px 0 12px;border-bottom:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-sqlpick{flex:none;display:flex;align-items:center;min-width:0;max-width:46%}",
      ".dce-path{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}",
      ".dce-dirty{flex:none;width:7px;height:7px;border-radius:99px;background:#e0b040}",
      ".dce-find{flex:none;display:flex;align-items:center;gap:4px;padding:4px 8px;border-bottom:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-find input{flex:auto;min-width:0;height:24px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l4,rgba(0,0,0,.14));border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit;font-size:12px;padding:0 8px;outline:none}",
      ".dce-find input:focus{border-color:var(--dsw-alias-link,#3d6fd9)}",
      ".dce-findcount{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;padding:0 4px}",
      ".dce-findbtn{appearance:none;flex:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);height:22px;min-width:22px;padding:0 5px;border-radius:5px;font:inherit;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
      ".dce-findbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-findbtn[data-on=\"true\"]{background:rgba(61,111,217,.16);color:var(--dsw-alias-link,#3d6fd9)}",
      ".dce-findbtn:disabled{opacity:.4;cursor:default}",
      // Find hits, IDEA style: every hit tinted, the one Enter landed on a
      // shade stronger. Alpha rather than a solid fill so the syntax colours
      // painted above still read.
      ".dce-hit{background:rgba(86,190,120,.30);border-radius:2px}",
      ".dce-hit[data-cur=\"1\"]{background:rgba(46,170,84,.52)}",
      "body[data-ds-dark-theme] .dce-hit{background:rgba(86,190,120,.18)}",
      "body[data-ds-dark-theme] .dce-hit[data-cur=\"1\"]{background:rgba(120,214,142,.34)}",
      ".dce-editor{flex:auto;min-height:0;min-width:0;display:flex}",
      ".dce-gutter{flex:none;overflow:hidden;margin:0;padding:6px 8px 16px;border-right:.5px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-tertiary);text-align:right;user-select:none;contain:layout style paint}",
      // Run marks sit on the statement's first line, in a 16px column that
      // scrolls with the line numbers. Green check, red cross.
      ".dce-runmarks{flex:none;width:16px;overflow:hidden;position:relative}",
      ".dce-runmark{position:absolute;left:0;width:16px;height:1.45em;display:flex;align-items:center;justify-content:center;color:#2f8f45}",
      ".dce-runmark.dce-bad{color:#c41a16}",
      "body[data-ds-dark-theme] .dce-runmark{color:#8fd48f}",
      "body[data-ds-dark-theme] .dce-runmark.dce-bad{color:#e07a5f}",
      ".dce-scroller{position:relative;flex:auto;min-width:0;overflow:auto;contain:layout style paint}",
      ".dce-flashline{position:absolute;left:0;right:0;pointer-events:none;background:rgba(255,205,60,.26);animation:dce-flash 1.6s ease-out forwards}",
      "@keyframes dce-flash{0%{opacity:1}100%{opacity:0}}",
      ".dce-gutter,.dce-runmarks,.dce-paint,.dce-input{font-family:var(--dsh-font-family-code,ui-monospace),ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:calc(var(--dsh-code-font-size,12px) - 1px);line-height:1.45;tab-size:4}",
      ".dce-tabs{flex:none;display:flex;align-items:center;gap:2px;height:32px;padding:0 6px;overflow-x:auto;overflow-y:hidden;border-bottom:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-tabs-sep{flex:none;width:1px;height:14px;background:var(--dsw-alias-border-l3);margin:0 4px}",
      ".dce-tab{flex:none;display:inline-flex;align-items:center;gap:5px;max-width:196px;height:24px;padding:0 5px 0 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;user-select:none}",
      ".dce-tab:hover,.dce-tab.dce-on{background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-module-platform,#eef3f8))}",
      ".dce-tab.dce-on{color:var(--dsw-alias-label-primary)}",
      ".dce-tabname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dce-tabx{flex:none;width:15px;height:15px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:15px;padding:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;opacity:0}",
      ".dce-tab:hover .dce-tabx,.dce-tab.dce-on .dce-tabx,.dce-tabx:focus-visible{opacity:1}",
      ".dce-tabx:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-diffbadge{flex:none;font-size:10px;font-weight:700;color:#3d6fd9;line-height:1}",
      "body[data-ds-dark-theme] .dce-diffbadge{color:#7ba7f0}",
      ".dce-diffhash{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,Menlo,monospace}",
      // A diff tab is read-only: one row per diff line, aligned numbers on the
      // left, the new-side number when there is one.
      ".dce-diffview{flex:auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}",
      ".dce-diffscroll{flex:auto;min-height:0;overflow:auto;padding:6px 0}",
      ".dce-diffpre{margin:0;font-family:var(--dsh-font-family-code,ui-monospace),ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:calc(var(--dsh-code-font-size,12px) - 1px);line-height:1.5;white-space:pre;min-width:100%}",
      ".dce-diffplain{padding:0 12px}",
      ".dce-dlrow{display:flex;gap:0;white-space:pre;padding:0 12px 0 0}",
      ".dce-dlnum{flex:none;width:52px;padding-right:10px;text-align:right;color:var(--dsw-alias-label-tertiary);user-select:none}",
      ".dce-dltxt{flex:auto;min-width:0;white-space:pre}",
      ".dce-dlrow[data-k=\"+\"]{background:rgba(89,179,90,.12)}",
      ".dce-dlrow[data-k=\"+\"] .dce-dltxt{color:#2f8f45}",
      ".dce-dlrow[data-k=\"-\"]{background:rgba(224,122,95,.14)}",
      ".dce-dlrow[data-k=\"-\"] .dce-dltxt{color:#c0655f}",
      ".dce-dlrow[data-k=\"@\"] .dce-dltxt{color:#5b9bd5}",
      ".dce-dlrow[data-k=\"h\"] .dce-dltxt{color:var(--dsw-alias-label-tertiary)}",
      "body[data-ds-dark-theme] .dce-dlrow[data-k=\"+\"] .dce-dltxt{color:#8fd48f}",
      "body[data-ds-dark-theme] .dce-dlrow[data-k=\"-\"] .dce-dltxt{color:#e07a5f}",
      ".dce-menu{position:fixed;z-index:260;min-width:152px;padding:4px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base,#fff);box-shadow:0 8px 24px rgba(0,0,0,.16)}",
      ".dce-menu button{display:block;width:100%;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;text-align:left;padding:5px 8px;border-radius:6px;cursor:pointer}",
      ".dce-menu button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
      ".dce-menu button:disabled{opacity:.45;cursor:default}",
      ".dce-menu .dce-msep{height:1px;margin:4px;background:var(--dsw-alias-border-l3)}",
      // A drag from the desktop lands on the folder row it is over; the note
      // repeats that target in words, because the row highlight alone is easy
      // to miss on a long tree.
      ".dce-scroll[data-dce-drop]{position:relative;outline:1.5px dashed var(--dsw-alias-link,#3d6fd9);outline-offset:-3px;border-radius:8px}",
      ".dce-row[data-dce-dropon]{background:rgba(61,111,217,.18);outline:1.5px solid var(--dsw-alias-link,#3d6fd9);outline-offset:-1.5px}",
      // A cut row stays visible but reads as pending: it leaves on paste.
      ".dce-row.dce-cut{opacity:.55}",
      ".dce-dropnote{position:sticky;bottom:0;margin:6px 0 0;padding:6px 10px;border-radius:7px;background:var(--dsw-alias-link,#3d6fd9);color:#fff;font-size:12px;line-height:1.4;box-shadow:0 6px 18px rgba(0,0,0,.18)}",
      ".dce-modal{position:fixed;inset:0;z-index:280;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(16,18,22,.32)}",
      ".dce-mcard{width:min(380px,92vw);border-radius:12px;overflow:hidden;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary);box-shadow:0 18px 48px rgba(0,0,0,.24)}",
      ".dce-mhead{padding:10px 14px 6px;font-size:13px;font-weight:600}",
      ".dce-mbody{padding:4px 14px 10px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}",
      ".dce-minput{width:100%;height:30px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l4,rgba(0,0,0,.16));border-radius:7px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:0 9px;outline:none}",
      ".dce-minput:focus{border-color:var(--dsw-alias-link,#3d6fd9)}",
      ".dce-merr{margin:0;font-size:11.5px;color:#c41a16}",
      ".dce-macts{display:flex;justify-content:flex-end;gap:8px;padding:8px 14px 12px;border-top:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-mbtn{appearance:none;border:0;height:28px;padding:0 12px;border-radius:7px;font:inherit;font-size:12.5px;cursor:pointer;background:transparent;color:var(--dsw-alias-label-secondary)}",
      ".dce-mbtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-mbtn[data-k=\"primary\"]{background:var(--dsw-alias-link,#3d6fd9);color:#fff}",
      ".dce-mbtn[data-k=\"danger\"]{background:#c41a16;color:#fff}",
      ".dce-paint,.dce-input{margin:0;padding:6px 12px 16px;border:0;white-space:pre;min-width:100%}",
      ".dce-paint{pointer-events:none;color:var(--dsw-alias-label-primary);contain:layout style}",
      // Uses of the double-clicked symbol. The tint goes behind the glyphs, so
      // the syntax colour still reads; the occurrence the reader named is a shade
      // stronger, the way IDEA marks it. Alpha rather than a solid colour: a
      // solid yellow would swallow the string/comment colours painted on top of it.
      ".dce-occ{background:rgba(255,214,79,.45);border-radius:2px}",
      ".dce-occ[data-cur=\"1\"]{background:rgba(255,193,7,.68)}",
      "body[data-ds-dark-theme] .dce-occ{background:rgba(255,214,79,.20)}",
      "body[data-ds-dark-theme] .dce-occ[data-cur=\"1\"]{background:rgba(255,214,79,.34)}",
      // The same two tints for the Custom Highlight API path, which paints from
      // the stylesheet instead of wrapping the text in spans. Only the
      // background is set, so the syntax colours underneath still read.
      // Stay on `.dce-paint`. An unscoped highlight pseudo matches every element,
      // and Chromium then resolves highlight styles for the whole conversation
      // on each session switch — about 70ms a switch with the right column
      // closed and no editor mounted. The ranges only ever sit on that pre's text.
      ".dce-paint::highlight(dce-occ){background-color:rgba(255,214,79,.45)}",
      ".dce-paint::highlight(dce-occ-cur){background-color:rgba(255,193,7,.68)}",
      "body[data-ds-dark-theme] .dce-paint::highlight(dce-occ){background-color:rgba(255,214,79,.20)}",
      "body[data-ds-dark-theme] .dce-paint::highlight(dce-occ-cur){background-color:rgba(255,214,79,.34)}",
      ".dce-paint::highlight(dce-hit){background-color:rgba(86,190,120,.30)}",
      ".dce-paint::highlight(dce-hit-cur){background-color:rgba(46,170,84,.52)}",
      "body[data-ds-dark-theme] .dce-paint::highlight(dce-hit){background-color:rgba(86,190,120,.18)}",
      "body[data-ds-dark-theme] .dce-paint::highlight(dce-hit-cur){background-color:rgba(120,214,142,.34)}",
      ".dce-input{position:absolute;top:0;left:0;overflow:hidden;resize:none;color:transparent;caret-color:var(--dsw-alias-label-primary);background:transparent;outline:none;contain:layout style}",
      ".dce-input[data-dce-direct=\"1\"]{color:var(--dsw-alias-label-primary)}",
      // CodeMirror 6 view for .sql files (viewport-virtualized, reuses bundled vendor).
      ".dce-sqlcm{flex:auto;min-height:0;min-width:0;display:flex;position:relative;overflow:hidden;contain:layout style paint;--dce-cm-kw:#9b2393;--dce-cm-str:#c41a16;--dce-cm-com:#007400;--dce-cm-num:#1c00cf;--dce-cm-fn:#326d74;--dce-cm-type:#326d74;--dce-cm-punct:var(--dsw-alias-label-secondary)}",
      "body[data-ds-dark-theme] .dce-sqlcm{--dce-cm-kw:#fc5fa3;--dce-cm-str:#fc6a5d;--dce-cm-com:#8b9bab;--dce-cm-num:#d0bf69;--dce-cm-fn:#67b7a4;--dce-cm-type:#67b7a4;--dce-cm-punct:var(--dsw-alias-label-secondary)}",
      ".dce-sqlcm .cm-editor{flex:auto;min-height:0;min-width:0;width:100%;height:100%;background:transparent;color:var(--dsw-alias-label-primary);font-family:var(--dsh-font-family-code,ui-monospace),ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:calc(var(--dsh-code-font-size,12px) - 1px);line-height:1.45}",
      ".dce-sqlcm .cm-editor.cm-focused{outline:none}",
      ".dce-sqlcm .cm-scroller{overflow:auto;font-family:inherit;line-height:1.45}",
      ".dce-sqlcm .cm-content{padding:6px 12px 16px 6px;caret-color:var(--dsw-alias-label-primary)}",
      ".dce-sqlcm .cm-line{padding:0 2px 0 6px}",
      ".dce-sqlcm .cm-gutters,.dce-sqlcm .cm-editor.cm-dark .cm-gutters{background:transparent;border-right:.5px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-tertiary);user-select:none}",
      ".dce-sqlcm .cm-lineNumbers .cm-gutterElement{position:relative;min-width:34px;padding:0 8px 0 16px}",
      ".dce-sqlcm .cm-activeLine{background:rgba(61,111,217,.06)}",
      "body[data-ds-dark-theme] .dce-sqlcm .cm-activeLine{background:rgba(255,255,255,.04)}",
      ".dce-sqlcm .cm-activeLineGutter{background:transparent;color:var(--dsw-alias-label-primary)}",
      ".dce-sqlcm .cm-editor.cm-focused .cm-selectionBackground,.dce-sqlcm .cm-selectionBackground{background:rgba(60,110,220,.28)}",
      "body[data-ds-dark-theme] .dce-sqlcm .cm-editor.cm-focused .cm-selectionBackground{background:rgba(88,133,235,.42)}",
      ".dce-sqlcm .cm-lineNumbers .cm-gutterElement.dce-sql-ok::before,.dce-sqlcm .cm-lineNumbers .cm-gutterElement.dce-sql-bad::before{content:'';position:absolute;left:2px;top:3px;width:12px;height:12px;-webkit-mask-position:center;-webkit-mask-size:contain;-webkit-mask-repeat:no-repeat;mask-position:center;mask-size:contain;mask-repeat:no-repeat}",
      ".dce-sqlcm .cm-lineNumbers .cm-gutterElement.dce-sql-ok::before{background:#2f8f45;-webkit-mask-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.2 8.4l3.2 3.2 6.4-7.2' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\");mask-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.2 8.4l3.2 3.2 6.4-7.2' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")}",
      ".dce-sqlcm .cm-lineNumbers .cm-gutterElement.dce-sql-bad::before{background:#c41a16;-webkit-mask-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6' fill='none' stroke='%23000' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E\");mask-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6' fill='none' stroke='%23000' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E\")}",
      "body[data-ds-dark-theme] .dce-sqlcm .cm-lineNumbers .cm-gutterElement.dce-sql-ok::before{background:#8fd48f}",
      "body[data-ds-dark-theme] .dce-sqlcm .cm-lineNumbers .cm-gutterElement.dce-sql-bad::before{background:#ff7b72}",
      ".dce-sqlcm .cm-tooltip.cm-tooltip-autocomplete{border:.5px solid var(--dsw-alias-border-l3);border-radius:7px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary);box-shadow:0 8px 24px rgba(0,0,0,.16);font-size:12px}",
      ".dce-sqlcm .cm-tooltip-autocomplete ul li[aria-selected]{background:var(--dsw-alias-link,#3d6fd9);color:#fff}",
      ".dce-input[data-dce-mod=\"1\"]{cursor:pointer}",
      ".dce-input::selection{background:rgba(60,110,220,.28)}",
      ".dce-k{color:#9b2393}.dce-s{color:#c41a16}.dce-c{color:#007400}.dce-n{color:#1c00cf}.dce-f{color:#326d74}",
      // Same colours for the Highlight API path. That path keeps the file as
      // one text node; a span per token is what makes arrow keys lay the file out.
      ".dce-paint::highlight(dce-k){color:#9b2393}.dce-paint::highlight(dce-s){color:#c41a16}.dce-paint::highlight(dce-c){color:#007400}.dce-paint::highlight(dce-n){color:#1c00cf}.dce-paint::highlight(dce-f){color:#326d74}",
      "body[data-ds-dark-theme] .dce-k{color:#fc5fa3}body[data-ds-dark-theme] .dce-s{color:#fc6a5d}body[data-ds-dark-theme] .dce-c{color:#8b9bab}body[data-ds-dark-theme] .dce-n{color:#d0bf69}body[data-ds-dark-theme] .dce-f{color:#67b7a4}",
      "body[data-ds-dark-theme] .dce-paint::highlight(dce-k){color:#fc5fa3}body[data-ds-dark-theme] .dce-paint::highlight(dce-s){color:#fc6a5d}body[data-ds-dark-theme] .dce-paint::highlight(dce-c){color:#8b9bab}body[data-ds-dark-theme] .dce-paint::highlight(dce-n){color:#d0bf69}body[data-ds-dark-theme] .dce-paint::highlight(dce-f){color:#67b7a4}",
      ".dce-blank{flex:auto;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary);font-size:13px;padding:24px;text-align:center}",
      ".dce-imgscroll{flex:auto;min-height:0;overflow:auto;display:flex;align-items:flex-start;justify-content:center;padding:24px;background:var(--dsw-alias-bg-base,#fff)}",
      ".dce-img{max-width:100%;height:auto;display:block}",
      ".dce-pdfscroll{flex:auto;min-height:0;overflow:hidden;display:flex;background:var(--dsw-alias-bg-base,#fff)}",
      ".dce-pdf{flex:auto;width:100%;height:100%;border:0;background:#fff}",
      ".dce-excel{flex:auto;min-height:0;overflow:hidden;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff)}",
      ".dce-excel>section,.dce-excel>div{flex:auto;min-height:0;height:100%;width:100%}",
      // Markdown preview. Same surface and text colour as the editor so the
      // toggle does not look like a change of context.
      ".dce-mdscroll{flex:auto;min-height:0;overflow:auto;background:var(--dsw-alias-bg-base,#fff)}",
      ".dce-md{max-width:820px;margin:0 auto;padding:16px 24px 48px;color:var(--dsw-alias-label-primary);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.75;word-break:break-word}",
      ".dce-md-h{margin:1.2em 0 .5em;font-weight:600;line-height:1.35}",
      ".dce-md h1{font-size:1.6em;padding-bottom:.25em;border-bottom:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-md h2{font-size:1.35em}.dce-md h3{font-size:1.16em}.dce-md h4,.dce-md h5,.dce-md h6{font-size:1em}",
      ".dce-md-p{margin:.6em 0}",
      ".dce-md-a{color:var(--dsw-alias-link,#3d6fd9);text-decoration:none}",
      ".dce-md-a:hover{text-decoration:underline}",
      ".dce-md-ic{padding:1px 5px;border-radius:4px;background:var(--dsw-alias-bg-layer-2,#eef1f5);font-family:var(--dsh-font-family-code,ui-monospace),monospace;font-size:.92em}",
      ".dce-md-pre{margin:.7em 0;padding:10px 12px;border-radius:8px;overflow:auto;background:var(--dsw-alias-bg-layer-2,#eef1f5);font-family:var(--dsh-font-family-code,ui-monospace),ui-monospace,Menlo,monospace;font-size:calc(var(--dsh-code-font-size,12px) - 1px);line-height:1.5;white-space:pre}",
      ".dce-md-code{margin:.7em 0}",
      ".dce-md-codebar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 6px 3px 12px;border-radius:8px 8px 0 0;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2,#eef1f5));border-bottom:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-md-codelang{font-family:var(--dsh-font-family-code,ui-monospace),ui-monospace,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-tertiary);text-transform:lowercase;user-select:none}",
      ".dce-md-codelang:empty{display:none}",
      ".dce-md-copy{flex:none;padding:1px 8px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;cursor:pointer;opacity:.55}",
      ".dce-md-code:hover .dce-md-copy,.dce-md-copy:focus-visible{opacity:1}",
      ".dce-md-copy:hover{background:var(--dsw-alias-bg-layer-1,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary)}",
      ".dce-md-copy[data-copied=\"true\"]{opacity:1;color:var(--dsw-alias-label-primary)}",
      ".dce-md-code>.dce-md-pre{margin:0;border-radius:0 0 8px 8px}",
      ".dce-md-list{margin:.5em 0;padding-left:1.5em}",
      ".dce-md-list li{margin:.15em 0}",
      ".dce-md-quote{margin:.7em 0;padding:.1em 0 .1em 12px;border-left:3px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary)}",
      ".dce-md-table{margin:.8em 0;border-collapse:collapse;display:block;overflow:auto;font-size:.96em}",
      ".dce-md-table th,.dce-md-table td{border:.5px solid var(--dsw-alias-border-l3);padding:5px 10px}",
      ".dce-md-table th{background:var(--dsw-alias-bg-layer-2,#eef1f5);font-weight:600}",
      ".dce-md-hr{margin:1.1em 0;border:0;border-top:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-md-img{max-width:100%;border-radius:6px}",
      ".dce-md-imgref,.dce-md-ref{color:var(--dsw-alias-label-tertiary)}",
      ".dce-md-check{margin-right:6px;color:var(--dsw-alias-label-secondary)}",
      ".dce-md-fm{margin:0 0 14px;padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#eef1f5);font-size:12px;line-height:1.6}",
      ".dce-md-fmrow{display:flex;gap:8px}",
      ".dce-md-fmkey{flex:none;min-width:88px;color:var(--dsw-alias-label-tertiary)}",
      ".dce-md-fmval{min-width:0;overflow-wrap:anywhere}",
      ".dce-status{flex:none;height:26px;display:flex;align-items:center;gap:12px;padding:0 10px;border-top:.5px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary);font-size:11px;contain:layout style}",
      ".dce-status button{appearance:none;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;padding:0}",
      // Git lives in the dock below, so its toggle sits here instead of as a
      // workspace tab in the strip at the top.
      ".dce-status .dce-modebtn{flex:none;height:18px;padding:0 8px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l4,rgba(0,0,0,.2));background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;font-weight:600;line-height:18px;cursor:pointer}",
      ".dce-status .dce-modebtn:hover{background:var(--dsw-alias-interactive-bg-hover)}",
      // The SQL Run action in the file's toolbar, quiet until the console half
      // is up; the chord hint in its title is where the Enter shortcut lives.
      ".dce-docbar .dce-runbtn{color:var(--dsw-alias-link,#3d6fd9);font-weight:600}",
      ".dce-docbar .dce-runbtn[data-ready=\"false\"]{color:var(--dsw-alias-label-tertiary)}",
      ".dce-status .dce-keysbtn{flex:none;width:18px;height:18px;padding:0;border-radius:999px;border:.5px solid var(--dsw-alias-border-l4,rgba(0,0,0,.2));background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
      ".dce-status .dce-keysbtn svg{width:12px;height:12px;display:block}",
      ".dce-status .dce-keysbtn:hover,.dce-status .dce-keysbtn[data-on=\"true\"]{background:var(--dsw-alias-interactive-bg-hover)}",
      ".dce-keys{position:fixed;z-index:80;width:min(360px,calc(100vw - 16px));max-height:min(420px,calc(100vh - 24px));display:flex;flex-direction:column;border-radius:10px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary);box-shadow:0 12px 32px rgba(0,0,0,.18);overflow:hidden}",
      ".dce-keyshead{flex:none;display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:.5px solid var(--dsw-alias-border-l3)}",
      ".dce-keyshead strong{flex:none;font-size:13px;font-weight:600}",
      ".dce-keyshead input{flex:auto;min-width:0;height:24px;border:1px solid var(--dsw-alias-border-l4,rgba(0,0,0,.14));border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12px;padding:0 8px;outline:none}",
      ".dce-keyshint{flex:none;margin:0;padding:6px 12px 2px;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary)}",
      ".dce-keyslist{flex:auto;min-height:0;overflow:auto;padding:2px 0 8px}",
      ".dce-keysgroup{padding:8px 12px 2px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary)}",
      ".dce-keysrow{display:flex;align-items:center;gap:6px;min-height:28px;padding:2px 8px 2px 12px}",
      ".dce-keysrow:hover{background:var(--dsw-alias-interactive-bg-hover)}",
      ".dce-keysname{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;text-align:left;cursor:pointer;padding:0}",
      ".dce-keysbind{flex:none;max-width:140px;height:22px;padding:0 8px;border:0;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#eef1f5);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dce-keysbind[data-on=\"true\"]{color:var(--dsw-alias-label-primary);outline:1px solid var(--dsw-alias-border-l4,rgba(0,0,0,.28))}",
      ".dce-keysmini{flex:none;height:22px;padding:0 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11px;cursor:pointer}",
      ".dce-keysmini:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-keysnote{flex:none;margin:0;padding:0 12px 8px;font-size:11px;color:#c41a16}",
      ".dce-keysempty{margin:0;padding:16px 12px;font-size:12px;color:var(--dsw-alias-label-tertiary)}",
      ".dce-gitbtn{display:inline-flex;align-items:center;height:18px;padding:0 7px;border-radius:5px;font-size:11px;color:var(--dsw-alias-label-secondary)}",
      ".dce-gitbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary)}",
      ".dce-gitbtn[data-on=\"true\"]{color:var(--dsw-alias-link,#3d6fd9);font-weight:600}",
      ".dce-gap{flex:auto}",
      ".dce-err{color:#c41a16}",
      ".dce-popup{position:fixed;z-index:90;min-width:280px;max-width:min(560px,calc(100vw - 24px));max-height:min(420px,60vh);overflow:auto;padding:6px 4px 8px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base,#fff);box-shadow:0 8px 24px rgba(0,0,0,.16)}",
      ".dce-pophead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 6px 6px 8px}",
      ".dce-poptitle{font-size:11px;font-weight:500;color:var(--dsw-alias-label-tertiary)}",
      ".dce-popclose{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);width:20px;height:20px;border-radius:5px;cursor:pointer;font:inherit;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center}",
      ".dce-popclose:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
      ".dce-popfile{padding:6px 8px 2px}",
      ".dce-popitem+.dce-popfile{margin-top:4px;border-top:.5px solid var(--dsw-alias-border-l3);padding-top:8px}",
      ".dce-popname{font-size:12px;font-weight:600;line-height:1.3}",
      ".dce-poppath{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}",
      ".dce-popitem{display:flex;width:100%;align-items:baseline;gap:8px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:4px 8px;border-radius:6px;cursor:pointer}",
      ".dce-popitem:hover,.dce-popitem.dce-on{background:var(--dsw-alias-interactive-bg-hover)}",
      ".dce-popline{flex:none;min-width:2.75em;text-align:right;font-variant-numeric:tabular-nums;font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.5}",
      ".dce-popsnip{min-width:0;flex:1;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.5;white-space:pre;overflow:hidden;text-overflow:ellipsis}"
    ].join("");

    /* @highlight-start */
function escapeHtml(s) {
  return String(s).replace(/[&<>]/g, (ch) => (ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : "&gt;"));
}

function wordSet(text) {
  return new Set(text.split(" "));
}

const JS_KW = wordSet("async await break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while with yield");
const PY_KW = wordSet("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield");
const GO_KW = wordSet("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var");
const JAVA_KW = wordSet("abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while");
const C_KW = wordSet("auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while");
const RS_KW = wordSet("as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while");
const SH_KW = wordSet("if then else elif fi for while do done case esac function in");
const SQL_KW = wordSet("select from where and or insert into values update set delete create table drop alter join left right inner outer on group by order limit offset as null not is in like between distinct union all having primary key");
const JSON_KW = wordSet("true false null");

const SPECS = {
  js: { line: "//", block: ["/*", "*/"], quotes: ["'", "\"", "`"], keywords: JS_KW },
  c: { line: "//", block: ["/*", "*/"], quotes: ["'", "\""], keywords: C_KW },
  java: { line: "//", block: ["/*", "*/"], quotes: ["\""], keywords: JAVA_KW },
  go: { line: "//", block: ["/*", "*/"], quotes: ["\"", "`"], keywords: GO_KW },
  rs: { line: "//", block: ["/*", "*/"], quotes: ["\""], keywords: RS_KW },
  py: { line: "#", quotes: ["'", "\""], keywords: PY_KW, triples: true },
  sh: { line: "#", quotes: ["'", "\""], keywords: SH_KW },
  yml: { line: "#", quotes: ["'", "\""], keywords: null },
  css: { block: ["/*", "*/"], quotes: ["'", "\""], keywords: null },
  // `fold`: SQL keywords are case-insensitive. The other languages are not.
  sql: { line: "--", block: ["/*", "*/"], quotes: ["'"], keywords: SQL_KW, fold: true },
  json: { quotes: ["\""], keywords: JSON_KW },
  html: { kind: "html" },
  md: { kind: "md" },
  plain: { kind: "plain" }
};

const EXT = {
  js: ["js", "JavaScript"], jsx: ["js", "JSX"], mjs: ["js", "JavaScript"], cjs: ["js", "JavaScript"],
  ts: ["js", "TypeScript"], tsx: ["js", "TSX"], mts: ["js", "TypeScript"], cts: ["js", "TypeScript"],
  json: ["json", "JSON"], md: ["md", "Markdown"], markdown: ["md", "Markdown"],
  py: ["py", "Python"], go: ["go", "Go"], rs: ["rs", "Rust"],
  java: ["java", "Java"], kt: ["java", "Kotlin"], kts: ["java", "Kotlin"],
  c: ["c", "C"], h: ["c", "C"], cc: ["c", "C++"], cpp: ["c", "C++"], hpp: ["c", "C++"],
  cs: ["c", "C#"], swift: ["c", "Swift"],
  css: ["css", "CSS"], scss: ["css", "SCSS"],
  html: ["html", "HTML"], htm: ["html", "HTML"], xml: ["html", "XML"], svg: ["html", "SVG"],
  sql: ["sql", "SQL"], sh: ["sh", "Shell"], bash: ["sh", "Shell"], zsh: ["sh", "Shell"],
  yml: ["yml", "YAML"], yaml: ["yml", "YAML"], toml: ["yml", "TOML"], rb: ["py", "Ruby"]
};

function languageOf(name) {
  const base = String(name || "").toLowerCase();
  const dot = base.lastIndexOf(".");
  const ext = dot < 0 ? "" : base.slice(dot + 1);
  const hit = Object.prototype.hasOwnProperty.call(EXT, ext) ? EXT[ext] : undefined;
  if (hit) return { id: hit[0], label: hit[1] };
  return { id: "plain", label: "Plain Text" };
}

function span(cls, text) {
  const esc = escapeHtml(text);
  if (!cls || text === "") return esc;
  return '<span class="' + cls + '">' + esc + "</span>";
}

function scanString(line, from, quote) {
  let i = from;
  while (i < line.length) {
    if (line.startsWith(quote, i)) {
      if (countSlash(line, i) % 2 === 1) { i += 1; continue; }
      return i + quote.length;
    }
    i += 1;
  }
  return -1;
}

function paintLine(line, spec, state, quote, skipHtml) {
  let i = 0;
  let html = "";
  let at = 0;
  // `tokens` are line-local. The editor paints them with the Highlight API
  // instead of a span per token: a span tree is what makes arrow keys lay
  // out the whole file.
  const tokens = [];
  const flush = (cls, to) => {
    if (cls && to > at) tokens.push({ cls, from: at, to });
    if (!skipHtml) html += span(cls, line.slice(at, to));
    at = to;
  };
  const finish = (stateOut, quoteOut) => ({ html, state: stateOut, quote: quoteOut, tokens });
  const whole = (cls, stateOut, quoteOut) => ({
    html: skipHtml ? "" : span(cls, line),
    state: stateOut,
    quote: quoteOut,
    tokens: line.length === 0 ? [] : [{ cls, from: 0, to: line.length }]
  });
  if (state === "block") {
    const end = spec.block ? line.indexOf(spec.block[1]) : -1;
    if (end < 0) return whole("dce-c", "block", "");
    flush("dce-c", end + spec.block[1].length);
    i = at;
    state = "code";
  } else if (state === "str") {
    const closed = scanString(line, 0, quote);
    if (closed < 0) return whole("dce-s", "str", quote);
    flush("dce-s", closed);
    i = at;
    state = "code";
    quote = "";
  }
  while (i < line.length) {
    if (spec.line && line.startsWith(spec.line, i)) {
      flush(null, i);
      flush("dce-c", line.length);
      return finish("code", "");
    }
    if (spec.block && line.startsWith(spec.block[0], i)) {
      flush(null, i);
      const end = line.indexOf(spec.block[1], i + spec.block[0].length);
      if (end < 0) {
        flush("dce-c", line.length);
        return finish("block", "");
      }
      flush("dce-c", end + spec.block[1].length);
      i = at;
      continue;
    }
    const q = quoteAt(line, i, spec);
    if (q !== "") {
      flush(null, i);
      const closed = scanString(line, i + q.length, q);
      if (closed < 0) {
        flush("dce-s", line.length);
        return finish("str", q);
      }
      flush("dce-s", closed);
      i = at;
      continue;
    }
    const ch = line[i];
    if ((ch >= "0" && ch <= "9") || (ch === "." && line[i + 1] >= "0" && line[i + 1] <= "9")) {
      let j = i + 1;
      // Hex letters continue a number only behind a 0x prefix; without that
      // gate "1abc" paints as one number.
      let digits = /[0-9._]/;
      if (ch === "0") {
        const mark = line[j];
        if (mark === "x" || mark === "X") { digits = /[0-9a-fA-F._]/; j += 1; }
        else if (mark === "b" || mark === "B" || mark === "o" || mark === "O") j += 1;
      }
      while (j < line.length && digits.test(line[j])) j += 1;
      flush(null, i);
      flush("dce-n", j);
      i = at;
      continue;
    }
    if (isWord(ch)) {
      let j = i + 1;
      while (j < line.length && isWord(line[j])) j += 1;
      flush(null, i);
      const word = line.slice(i, j);
      const key = spec.fold ? word.toLowerCase() : word;
      flush(spec.keywords && spec.keywords.has(key) ? "dce-k" : null, j);
      i = at;
      continue;
    }
    i += 1;
  }
  flush(null, line.length);
  return finish("code", "");
}

function countSlash(line, i) {
  let n = 0;
  let k = i - 1;
  while (k >= 0 && line[k] === "\\") { n += 1; k -= 1; }
  return n;
}

function quoteAt(line, i, spec) {
  if (!spec.quotes) return "";
  if (spec.triples) {
    if (line.startsWith('"""', i)) return '"""';
    if (line.startsWith("'''", i)) return "'''";
  }
  const ch = line[i];
  if (spec.quotes.indexOf(ch) < 0) return "";
  if (countSlash(line, i) % 2 === 1) return "";
  return ch;
}

function isWord(ch) {
  return (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_" || ch === "$";
}

function paintHtml(text) {
  const lines = String(text).split("\n");
  let comment = false;
  const out = [];
  const ranges = [];
  let base = 0;
  const push = (cls, from, to) => {
    if (to > from) ranges.push({ cls, start: base + from, end: base + to });
  };
  for (let n = 0; n < lines.length; n++) {
    const original = lines[n];
    let line = original;
    let offset = 0;
    let html = "";
    if (comment) {
      const end = line.indexOf("-->");
      if (end < 0) {
        push("dce-c", 0, line.length);
        out.push(span("dce-c", line));
        base += original.length + 1;
        continue;
      }
      html += span("dce-c", line.slice(0, end + 3));
      push("dce-c", 0, end + 3);
      offset = end + 3;
      line = line.slice(offset);
      comment = false;
    }
    let i = 0;
    while (i < line.length) {
      const open = line.indexOf("<!--", i);
      const tag = line.indexOf("<", i);
      if (open >= 0 && (tag < 0 || open <= tag)) {
        html += escapeHtml(line.slice(i, open));
        const end = line.indexOf("-->", open + 4);
        if (end < 0) {
          html += span("dce-c", line.slice(open));
          push("dce-c", offset + open, offset + line.length);
          comment = true;
          i = line.length;
          break;
        }
        html += span("dce-c", line.slice(open, end + 3));
        push("dce-c", offset + open, offset + end + 3);
        i = end + 3;
        continue;
      }
      if (tag < 0) { html += escapeHtml(line.slice(i)); break; }
      html += escapeHtml(line.slice(i, tag));
      const close = line.indexOf(">", tag + 1);
      if (close < 0) {
        html += span("dce-f", line.slice(tag));
        push("dce-f", offset + tag, offset + line.length);
        i = line.length;
        break;
      }
      html += span("dce-f", line.slice(tag, close + 1));
      push("dce-f", offset + tag, offset + close + 1);
      i = close + 1;
    }
    out.push(html);
    base += original.length + 1;
  }
  return { html: out.join("\n"), cache: null, ranges };
}

function paintMd(text) {
  const lines = String(text).split("\n");
  let fence = false;
  const ranges = [];
  let base = 0;
  const out = lines.map((line) => {
    let cls = "";
    if (line.startsWith("```")) { fence = !fence; cls = "dce-c"; }
    else if (fence) cls = "dce-s";
    else if (/^#{1,6}( |$)/.test(line)) cls = "dce-k";
    if (cls !== "" && line.length > 0) ranges.push({ cls, start: base, end: base + line.length });
    base += line.length + 1;
    return cls === "" ? escapeHtml(line) : span(cls, line);
  });
  return { html: out.join("\n"), cache: null, ranges };
}

function paintDocument(text, lang, cache, skipHtml, maxRanges) {
  const spec = Object.prototype.hasOwnProperty.call(SPECS, lang) ? SPECS[lang] : SPECS.plain;
  if (spec.kind === "plain") return { html: skipHtml ? "" : escapeHtml(text), cache: null, ranges: [] };
  if (spec.kind === "html") return paintHtml(text);
  if (spec.kind === "md") return paintMd(text);
  const lines = String(text).split("\n");
  const reuse = cache && cache.lang === lang && !!cache.skipHtml === !!skipHtml ? cache.lines : null;
  const next = new Array(lines.length);
  const parts = skipHtml ? null : new Array(lines.length);
  const ranges = [];
  let state = "code";
  let quote = "";
  let base = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = reuse ? reuse[i] : undefined;
    if (prev && prev.tokens && prev.line === line && prev.stateIn === state && prev.quoteIn === quote) next[i] = prev;
    else {
      const painted = paintLine(line, spec, state, quote, skipHtml);
      next[i] = { line, html: painted.html, tokens: painted.tokens, stateIn: state, quoteIn: quote, stateOut: painted.state, quoteOut: painted.quote };
    }
    const local = next[i].tokens;
    for (let t = 0; t < local.length; t++) {
      const token = local[t];
      ranges.push({ cls: token.cls, start: base + token.from, end: base + token.to });
    }
    if (maxRanges > 0 && ranges.length > maxRanges) {
      return { html: "", cache: null, ranges };
    }
    state = next[i].stateOut;
    quote = next[i].quoteOut;
    if (parts !== null) parts[i] = next[i].html;
    base += line.length + 1;
  }
  return { html: parts !== null ? parts.join("\n") : "", cache: { lang, skipHtml: !!skipHtml, lines: next }, ranges };
}

/*
 * Markdown preview. Rendering is local on purpose: no dependency, no sanitizer
 * pass, no raw HTML. Every tag below is one this file writes, and all document
 * text goes through escapeHtml first, so a .md file cannot inject markup —
 * HTML written in the source shows up as text.
 */
const MD_FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`~]*)/;
const MD_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const MD_SAFE_URL = /^(?:https?:\/\/|mailto:)/i;

function escapeAttr(s) {
  return String(s).replace(/[&<>"']/g, (ch) =>
    ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === "\"" ? "&quot;" : "&#39;");
}

function mdIndent(line) {
  let width = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charAt(i);
    if (ch === " ") width += 1;
    else if (ch === "\t") width += 2;
    else break;
  }
  return width;
}

function mdStripIndent(line, cols) {
  let width = 0;
  let i = 0;
  while (i < line.length && width < cols) {
    const ch = line.charAt(i);
    if (ch === " ") { width += 1; i += 1; }
    else if (ch === "\t") { width += 2; i += 1; }
    else break;
  }
  return line.slice(i);
}

function mdEmphasis(raw) {
  let s = escapeHtml(raw);
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>");
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");
  s = s.replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\*)/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, "$1<em>$2</em>");
  return s;
}

/** One line (or one table cell) of inline markup. */
function mdInline(raw) {
  const s = String(raw);
  const out = [];
  let buf = "";
  let i = 0;
  const flush = () => { if (buf !== "") { out.push(mdEmphasis(buf)); buf = ""; } };
  while (i < s.length) {
    const ch = s.charAt(i);
    if (ch === "\\" && i + 1 < s.length && "\\`*_{}[]()#+-.!>~|".indexOf(s.charAt(i + 1)) >= 0) {
      buf += s.charAt(i + 1);
      i += 2;
      continue;
    }
    if (ch === "`") {
      let run = 1;
      while (s.charAt(i + run) === "`") run += 1;
      const fence = s.slice(i, i + run);
      const close = s.indexOf(fence, i + run);
      if (close < 0) { buf += fence; i += run; continue; }
      flush();
      out.push('<code class="dce-md-ic">' + escapeHtml(s.slice(i + run, close).replace(/^ (.+) $/, "$1")) + "</code>");
      i = close + run;
      continue;
    }
    if (ch === "!" && s.charAt(i + 1) === "[") {
      const m = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/.exec(s.slice(i));
      if (m !== null) {
        flush();
        // Only remote images load. A workspace-relative path would need the
        // host's file route, so its alt text stands in instead of a broken box.
        if (MD_SAFE_URL.test(m[2])) {
          out.push('<img class="dce-md-img" src="' + escapeAttr(m[2]) + '" alt="' + escapeAttr(m[1]) + '" loading="lazy" referrerpolicy="no-referrer">');
        } else {
          out.push('<span class="dce-md-imgref">' + escapeHtml(m[1] !== "" ? m[1] : m[2]) + "</span>");
        }
        i += m[0].length;
        continue;
      }
    }
    if (ch === "[") {
      const m = /^\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/.exec(s.slice(i));
      if (m !== null) {
        flush();
        if (MD_SAFE_URL.test(m[2])) {
          out.push('<a class="dce-md-a" href="' + escapeAttr(m[2]) + '" target="_blank" rel="noreferrer noopener">' + mdInline(m[1]) + "</a>");
        } else {
          out.push('<span class="dce-md-ref">' + mdInline(m[1]) + "</span>");
        }
        i += m[0].length;
        continue;
      }
    }
    if (ch === "<") {
      const m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/.exec(s.slice(i));
      if (m !== null) {
        flush();
        out.push('<a class="dce-md-a" href="' + escapeAttr(m[1]) + '" target="_blank" rel="noreferrer noopener">' + escapeHtml(m[1]) + "</a>");
        i += m[0].length;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out.join("");
}

function mdCells(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let buf = "";
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed.charAt(i);
    if (ch === "\\" && trimmed.charAt(i + 1) === "|") { buf += "|"; i += 1; continue; }
    if (ch === "|") { cells.push(buf.trim()); buf = ""; continue; }
    buf += ch;
  }
  cells.push(buf.trim());
  return cells;
}

function mdTable(lines, start) {
  const rule = lines[start + 1];
  if (rule === undefined || rule.indexOf("|") < 0 || !/^[\s:|-]*-[\s:|-]*$/.test(rule)) return null;
  const head = mdCells(lines[start]);
  const spec = mdCells(rule).map((cell) => {
    const left = cell.charAt(0) === ":";
    const right = cell.charAt(cell.length - 1) === ":";
    return left && right ? "center" : right ? "right" : left ? "left" : "";
  });
  const rows = [];
  let i = start + 2;
  while (i < lines.length && !/^\s*$/.test(lines[i]) && lines[i].indexOf("|") >= 0) {
    rows.push(mdCells(lines[i]));
    i += 1;
  }
  const cell = (tag, text, at) => {
    const align = spec[at] || "";
    return "<" + tag + (align === "" ? "" : ' style="text-align:' + align + '"') + ">" + mdInline(text) + "</" + tag + ">";
  };
  const body = rows.length === 0 ? "" : "<tbody>" + rows.map((row) => "<tr>" + row.map((text, at) => cell("td", text, at)).join("") + "</tr>").join("") + "</tbody>";
  return {
    html: '<table class="dce-md-table"><thead><tr>' + head.map((text, at) => cell("th", text, at)).join("") + "</tr></thead>" + body + "</table>",
    next: i
  };
}

/** A list at `start`, including its indented continuations. */
function mdList(lines, start, copyLabel, depth) {
  const levelDepth = typeof depth === "number" ? depth : 0;
  const first = MD_ITEM.exec(lines[start]);
  const base = mdIndent(lines[start]);
  const ordered = /^\d/.test(first[2]);
  // A list ends where its marker kind changes: "1." after "- " is a second
  // list, not more of the first one.
  const keeps = (text) => {
    const hit = MD_ITEM.exec(text);
    return hit !== null && /^\d/.test(hit[2]) === ordered;
  };
  const items = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      let k = i + 1;
      while (k < lines.length && /^\s*$/.test(lines[k])) k += 1;
      if (k >= lines.length) { i = k; break; }
      if (mdIndent(lines[k]) <= base && keeps(lines[k]) === false) { i = k; break; }
      if (mdIndent(lines[k]) < base) { i = k; break; }
      i = k;
      continue;
    }
    const item = MD_ITEM.exec(line);
    const indent = mdIndent(line);
    if (indent < base) break;
    if (item !== null && indent <= base + 1) {
      if (indent === base && /^\d/.test(item[2]) !== ordered) break;
      items.push({ text: item[3].replace(/\s+$/, ""), rest: [] });
      i += 1;
      continue;
    }
    if (items.length === 0) break;
    // Anything indented past the marker belongs to the item above: a nested
    // list, a fenced block, a table. Dedent by its own margin and let the
    // recursive pass read it as a block of its own.
    const chunk = [];
    while (i < lines.length) {
      const inner = lines[i];
      if (/^\s*$/.test(inner)) {
        const next = lines[i + 1];
        if (next !== undefined && mdIndent(next) > base) { chunk.push(""); i += 1; continue; }
        break;
      }
      if (mdIndent(inner) <= base) break;
      chunk.push(inner);
      i += 1;
    }
    let cut = Infinity;
    chunk.forEach((inner) => { if (!/^\s*$/.test(inner)) cut = Math.min(cut, mdIndent(inner)); });
    // Nothing indented followed, so the list is over; without this the outer
    // loop would retry the same line forever.
    if (chunk.length === 0) break;
    if (!Number.isFinite(cut)) cut = 0;
    const text = chunk.map((inner) => (/^\s*$/.test(inner) ? "" : mdStripIndent(inner, cut))).join("\n").replace(/^\n+|\n+$/g, "");
    if (text !== "") items[items.length - 1].rest.push(text);
  }
  const body = items.map((item) => {
    let text = item.text;
    let box = "";
    const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
    if (task !== null) {
      box = '<span class="dce-md-check">' + (task[1] === " " ? "☐" : "☑") + "</span>";
      text = task[2];
    }
    return "<li>" + box + mdInline(text) + item.rest.map((rest) => renderMarkdown(rest, copyLabel, levelDepth + 1)).join("") + "</li>";
  }).join("");
  const tag = ordered ? "ol" : "ul";
  return { html: "<" + tag + ' class="dce-md-list">' + body + "</" + tag + ">", next: i };
}

function mdFrontmatter(lines) {
  if (lines.length === 0 || !/^---\s*$/.test(lines[0])) return null;
  let end = -1;
  for (let i = 1; i < lines.length && i <= 200; i += 1) {
    if (/^(---|\.\.\.)\s*$/.test(lines[i])) { end = i; break; }
  }
  if (end < 0) return null;
  const rows = [];
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    if (/^\s*$/.test(line)) continue;
    const at = line.indexOf(":");
    if (at <= 0 || /^\s/.test(line)) continue;
    rows.push('<div class="dce-md-fmrow"><span class="dce-md-fmkey">' + escapeHtml(line.slice(0, at).trim()) + '</span><span class="dce-md-fmval">' + escapeHtml(line.slice(at + 1).trim()) + "</span></div>");
  }
  if (rows.length === 0) return { html: "", next: end + 1 };
  return { html: '<div class="dce-md-fm">' + rows.join("") + "</div>", next: end + 1 };
}

/** Markdown source to HTML for the preview pane. */
function renderMarkdown(src, copyLabel, depth) {
  const levelDepth = typeof depth === "number" ? depth : 0;
  const copyText = typeof copyLabel === "string" && copyLabel !== "" ? copyLabel : "Copy";
  const lines = String(src).replace(/\r\n?/g, "\n").split("\n");
  if (levelDepth > 16) return '<p class="dce-md-p">' + lines.map((line) => mdInline(line)).join("<br>") + "</p>";
  const out = [];
  let i = 0;
  const fm = levelDepth === 0 ? mdFrontmatter(lines) : null;
  if (fm !== null) { if (fm.html !== "") out.push(fm.html); i = fm.next; }
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) { i += 1; continue; }
    const fence = MD_FENCE.exec(line);
    if (fence !== null) {
      const close = new RegExp("^\\s{0,3}" + (fence[1].charAt(0) === "`" ? "`" : "~") + "{3,}\\s*$");
      const body = [];
      i += 1;
      while (i < lines.length && !close.test(lines[i])) { body.push(lines[i]); i += 1; }
      i += 1;
      // A known fence language gets the same painter as the editor; anything
      // else stays escaped plain text inside the block.
      const name = String(fence[2] || "").toLowerCase();
      const spec = Object.prototype.hasOwnProperty.call(EXT, name) ? EXT[name] : undefined;
      const code = spec === undefined
        ? escapeHtml(body.join("\n"))
        : paintDocument(body.join("\n"), spec[0], null).html;
      // The copy button reads the rendered <code> textContent, so the block
      // never carries a second escaped copy of the source. Highlighting only
      // wraps characters in spans, so textContent is the original code.
      out.push('<div class="dce-md-code"><div class="dce-md-codebar">'
        + '<span class="dce-md-codelang">' + escapeHtml(spec === undefined ? name : spec[1]) + "</span>"
        + '<button type="button" class="dce-md-copy">' + escapeHtml(copyText) + "</button>"
        + '</div><pre class="dce-md-pre"><code>' + code + "</code></pre></div>");
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading !== null) {
      const level = heading[1].length;
      out.push("<h" + level + ' class="dce-md-h">' + mdInline(heading[2]) + "</h" + level + ">");
      i += 1;
      continue;
    }
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) { out.push('<hr class="dce-md-hr">'); i += 1; continue; }
    if (/^\s{0,3}>/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s{0,3}>\s?/, ""));
        i += 1;
      }
      out.push('<blockquote class="dce-md-quote">' + renderMarkdown(quoted.join("\n"), copyLabel, levelDepth + 1) + "</blockquote>");
      continue;
    }
    const table = mdTable(lines, i);
    if (table !== null) { out.push(table.html); i = table.next; continue; }
    if (MD_ITEM.test(line)) {
      const list = mdList(lines, i, copyLabel, levelDepth);
      out.push(list.html);
      i = list.next;
      continue;
    }
    const para = [];
    while (i < lines.length) {
      const current = lines[i];
      if (/^\s*$/.test(current)) break;
      if (para.length > 0 && (MD_FENCE.test(current) || MD_ITEM.test(current) || /^\s{0,3}(#{1,6})\s+/.test(current) || /^\s{0,3}>/.test(current) || /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(current))) break;
      para.push(current.replace(/^ {0,3}/, "").replace(/\\$/, ""));
      i += 1;
    }
    out.push('<p class="dce-md-p">' + para.map((text) => mdInline(text)).join("<br>") + "</p>");
  }
  return out.join("");
}
/* @highlight-end */

    /** A File's bytes as bare base64, the shape /import expects. */
    const fileToBase64 = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("bad-data"));
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const comma = result.indexOf(",");
        resolve(comma < 0 ? "" : result.slice(comma + 1));
      };
      reader.readAsDataURL(file);
    });

    const IMAGE_MIME = {
      png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
      webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon"
    };
    // A dump packs thousands of literals onto one line, and each value becomes
    // a span. Laying that tree out stalls the open. A formatted statement
    // never has a line this long, so it keeps its colour past 24KB.
    function sqlDump(text) {
      if (text.length <= 24000) return false;
      let line = 0;
      let worst = 0;
      for (let i = 0; i < text.length; i++) {
        if (text.charCodeAt(i) === 10) {
          if (line > worst) worst = line;
          if (worst > 4000) return true;
          line = 0;
        } else line += 1;
      }
      return line > 4000;
    }

    function imageMimeOf(rel) {
      const base = String(rel || "").toLowerCase();
      const dot = base.lastIndexOf(".");
      if (dot < 0) return "";
      const ext = base.slice(dot + 1);
      return Object.prototype.hasOwnProperty.call(IMAGE_MIME, ext) ? IMAGE_MIME[ext] : "";
    }

    const positionOf = (text, offset) => {
      const cut = String(text).slice(0, offset);
      return { line: cut.split("\n").length - 1, character: offset - cut.lastIndexOf("\n") - 1 };
    };
    const offsetOf = (text, line, character) => {
      let at = 0;
      for (let n = 0; n < line; n++) {
        const nl = text.indexOf("\n", at);
        if (nl < 0) return text.length;
        at = nl + 1;
      }
      return Math.min(text.length, at + Math.max(0, character));
    };

    /**
     * Pixel width of `text` in the font the editor paints with. Used to bring a
     * find hit on a long line into view sideways: the textarea cannot scroll
     * itself to an unfocused selection, and the paint block and the textarea
     * share one font, so a canvas measure lands on the same column the glyphs
     * occupy.
     */
    function lineStartsOf(text) {
      const starts = [0];
      let i = 0;
      while (i < text.length) {
        const nl = text.indexOf("\n", i);
        if (nl < 0) break;
        starts.push(nl + 1);
        i = nl + 1;
      }
      return starts;
    }

    function lineIndexAt(starts, pos) {
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= pos) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    }

    // Keep identical to `shiftSqlMarks` in lib/database/sql.js. The page cannot
    // import that module; the node test covers the copy there.
    function shiftSqlMarks(marks, oldText, newText) {
      const list = Array.isArray(marks) ? marks : [];
      const oldStr = String(oldText || "");
      const next = String(newText || "");
      if (oldStr === next) return list;
      let prefix = 0;
      const minLen = Math.min(oldStr.length, next.length);
      while (prefix < minLen && oldStr.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix += 1;
      let suffix = 0;
      const maxSuffix = Math.min(oldStr.length - prefix, next.length - prefix);
      while (
        suffix < maxSuffix
        && oldStr.charCodeAt(oldStr.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
      ) suffix += 1;
      const delta = next.length - oldStr.length;
      const editEnd = oldStr.length - suffix;
      const out = [];
      let changed = false;
      for (let i = 0; i < list.length; i += 1) {
        const mark = list[i];
        if (!mark) { changed = true; continue; }
        if (mark.to <= prefix) { out.push(mark); continue; }
        if (mark.from >= editEnd) {
          out.push({ ...mark, from: mark.from + delta, to: mark.to + delta });
          changed = true;
          continue;
        }
        changed = true;
      }
      return changed ? out : list;
    }

    function sqlRunGlyph(ok) {
      return h("svg", {
        width: 12, height: 12, viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true",
      }, ok
        ? h("path", { d: "M3.2 8.4l3.2 3.2 6.4-7.2", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" })
        : h("path", { d: "M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" }));
    }

    let measureCtx = null;
    // Font and line box of the paint block, weakly keyed per element so detached
    // DOM nodes can be garbage collected.
    const metricsCache = new WeakMap();
    const editorMetrics = (el) => {
      const hit = metricsCache.get(el);
      if (hit !== undefined) return hit.box;
      const style = window.getComputedStyle(el);
      const lh = parseFloat(style.lineHeight);
      const pad = parseFloat(style.paddingTop);
      const font = style.fontStyle + " " + style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
      let ch = 8;
      try {
        if (measureCtx === null) measureCtx = document.createElement("canvas").getContext("2d");
        if (measureCtx !== null) {
          measureCtx.font = font;
          const width = measureCtx.measureText("0000000000").width / 10;
          if (width > 0) ch = width;
        }
      } catch {}
      const box = {
        lh: Number.isFinite(lh) && lh > 0 ? lh : 18,
        pad: Number.isFinite(pad) ? pad : 6,
        ch
      };
      metricsCache.set(el, { font, box });
      return box;
    };
    const measureWidth = (el, text) => {
      if (text === "") return 0;
      try {
        if (measureCtx === null) measureCtx = document.createElement("canvas").getContext("2d");
        if (measureCtx === null) return 0;
        if (!metricsCache.has(el)) editorMetrics(el);
        const entry = metricsCache.get(el);
        measureCtx.font = entry ? entry.font : "";
        // The paint expands a tab to the next stop; four spaces per tab is
        // close enough at these sizes and never shorter than the real thing.
        return measureCtx.measureText(text.indexOf("\t") < 0 ? text : text.replace(/\t/g, "    ")).width;
      } catch { return 0; }
    };

    /*
     * Ranges tinted inside the painted block: the uses of the symbol at the
     * caret, and the hits of the find bar.
     *
     * The marks are wrapped inside the painted block instead of being drawn as
     * an overlay: the browser then keeps them aligned for free — no character
     * measuring, nothing to realign while scrolling — and the syntax spans keep
     * their colours because a mark only adds a background behind them. A mark
     * is a span of the caller's class (dce-occ / dce-hit) inside the paint, so
     * it is wiped by the next innerHTML swap and re-applied by the layout
     * effect that draws it.
     */
    const USAGE_MAX = 400;
    const USAGE_TEXT_MAX = 400000;

    const isWordChar = (ch) => ch !== "" && /[A-Za-z0-9_$]/.test(ch);

    /** The identifier the caret touches, or the selection when it is one word. */
    const symbolAt = (text, from, to) => {
      if (to > from) {
        const picked = text.slice(from, to);
        return /^[A-Za-z0-9_$]+$/.test(picked) && /[A-Za-z_$]/.test(picked)
          ? { word: picked, at: from }
          : null;
      }
      // A caret sits between two characters; prefer the one it is in front of,
      // and fall back to the one it just passed so the word being typed stays
      // lit until the caret leaves it.
      let i = from;
      if (!isWordChar(i < text.length ? text.charAt(i) : "")) {
        if (!(i > 0 && isWordChar(text.charAt(i - 1)))) return null;
        i -= 1;
      }
      let start = i;
      while (start > 0 && isWordChar(text.charAt(start - 1))) start -= 1;
      let end = i + 1;
      while (end < text.length && isWordChar(text.charAt(end))) end += 1;
      const word = text.slice(start, end);
      // Numbers are not symbols; tinting every "1" is noise, not help.
      if (/^[0-9]+$/.test(word)) return null;
      return { word, at: start };
    };

    /** Whole-word hits for `word`, in document order. */
    const usageRanges = (text, word) => {
      const out = [];
      const len = word.length;
      if (len === 0) return out;
      let i = 0;
      while (i <= text.length - len) {
        const hit = text.indexOf(word, i);
        if (hit < 0) break;
        if (!isWordChar(hit === 0 ? "" : text.charAt(hit - 1)) && !isWordChar(text.charAt(hit + len))) {
          out.push({ start: hit, end: hit + len });
          if (out.length >= USAGE_MAX) break;
        }
        i = hit + 1;
      }
      return out;
    };

    // Case-fold without moving indexes. `toLowerCase()` can change the length
    // (Turkish İ), and a drifted index would tint or select the wrong span.
    // When that happens, fold ASCII only — still length-stable.
    const caseFold = (text) => {
      const raw = String(text || "");
      const lower = raw.toLowerCase();
      if (lower.length === raw.length) return lower;
      return raw.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32));
    };

    /**
     * Every hit of a find query, in document order. Plain substring matching,
     * case-folded — the same rule the stepping in `jump` follows, so what the
     * paint tints and what Enter walks are always the same set.
     */
    const findRanges = (text, query, caseSensitive) => {
      const out = [];
      const needle = caseSensitive === true ? String(query || "") : caseFold(query);
      const len = needle.length;
      if (len === 0) return out;
      const hay = caseSensitive === true ? String(text || "") : caseFold(text);
      let i = 0;
      while (i <= hay.length - len) {
        const hit = hay.indexOf(needle, i);
        if (hit < 0) break;
        out.push({ start: hit, end: hit + len });
        if (out.length >= USAGE_MAX) break;
        i = hit + len;
      }
      return out;
    };

    /*
     * Text segments of the painted block, in document order, with the offset
     * each one starts at. Shared by both tinting paths below.
     */
    const paintedSegs = (root) => {
      const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, null);
      const segs = [];
      let at = 0;
      let node = walker.nextNode();
      while (node !== null) {
        const len = node.nodeValue.length;
        if (len > 0) segs.push({ node, start: at, end: at + len });
        at += len;
        node = walker.nextNode();
      }
      return segs;
    };

    // The first segment that can contain offset `from`. Hits arrive in document
    // order, and the span path scans backwards, so without this a range near the
    // end of a long file walked the whole segment list on every caret move.
    const firstSegment = (segs, from) => {
      let lo = 0;
      let hi = segs.length - 1;
      let hit = segs.length;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (segs[mid].end > from) { hit = mid; hi = mid - 1; } else lo = mid + 1;
      }
      return hit;
    };

    /*
     * Tinting, two ways.
     *
     * Chromium 105+ and Safari 17.2+ have the CSS Custom Highlight API: ranges
     * are handed to the browser as Range objects and painted from the stylesheet,
     * so a re-tint never touches the DOM. The span path below is the fallback,
     * and it is measurably worse: it splits text nodes and wraps them, which
     * invalidates the layout of the whole painted block — ~20ms per caret move in
     * an 8k-line file against ~2ms for the API.
     */
    const HIGHLIGHT_API = (() => {
      try {
        return typeof Highlight === "function" && typeof CSS !== "undefined" && CSS !== null && CSS.highlights !== undefined;
      } catch { return false; }
    })();

    const HIGHLIGHT_NAMES = ["dce-occ", "dce-occ-cur", "dce-hit", "dce-hit-cur"];
    const SYNTAX_NAMES = ["dce-k", "dce-s", "dce-c", "dce-n", "dce-f"];

    const clearHighlights = () => {
      try {
        for (const name of HIGHLIGHT_NAMES) CSS.highlights.delete(name);
      } catch {}
    };

    const makeHighlightRange = (doc, node, start, end) => {
      if (typeof StaticRange === "function") {
        return new StaticRange({ startContainer: node, startOffset: start, endContainer: node, endOffset: end });
      }
      const piece = doc.createRange();
      piece.setStart(node, start);
      piece.setEnd(node, end);
      return piece;
    };

    const highlightMarks = (root, ranges, current, name) => {
      const doc = root.ownerDocument;
      const segs = paintedSegs(root);
      const all = [];
      const cur = [];
      let s = 0;
      for (let k = 0; k < ranges.length; k++) {
        const range = ranges[k];
        // Both lists ascend, so the segment pointer never rewinds.
        while (s < segs.length && segs[s].end <= range.start) s += 1;
        for (let i = s; i < segs.length; i++) {
          const seg = segs[i];
          if (seg.start >= range.end) break;
          const piece = makeHighlightRange(
            doc,
            seg.node,
            Math.max(range.start, seg.start) - seg.start,
            Math.min(range.end, seg.end) - seg.start
          );
          if (range.start === current) cur.push(piece);
          else all.push(piece);
        }
      }
      // One tint at a time. Leaving the other name registered paints find hits
      // and symbol uses on top of each other after the reader switches.
      for (const other of HIGHLIGHT_NAMES) {
        if (other === name || other === name + "-cur") continue;
        try { CSS.highlights.delete(other); } catch {}
      }
      CSS.highlights.set(name, new Highlight(...all));
      CSS.highlights.set(name + "-cur", new Highlight(...cur));
    };

    const clearMarks = (root, className) => {
      const marks = root.querySelectorAll("span." + className);
      if (marks.length === 0) return;
      for (let i = 0; i < marks.length; i++) {
        const mark = marks[i];
        const parent = mark.parentNode;
        if (parent === null) continue;
        while (mark.firstChild !== null) parent.insertBefore(mark.firstChild, mark);
        parent.removeChild(mark);
      }
      // The unwrap leaves the syntax spans split in two; merging them back
      // keeps the mark/clear cycle from fragmenting the tree run after run.
      root.normalize();
    };

    const markRanges = (root, ranges, current, className) => {
      const doc = root.ownerDocument;
      const segs = paintedSegs(root);
      // Descending order: splitting a node only shifts what comes after it, so
      // the offsets already recorded for the lower ranges stay correct.
      for (let k = ranges.length - 1; k >= 0; k--) {
        const range = ranges[k];
        for (let s = firstSegment(segs, range.start); s < segs.length; s++) {
          const seg = segs[s];
          if (seg.end <= range.start) continue;
          if (seg.start >= range.end) break;
          let piece = seg.node;
          const localFrom = Math.max(range.start, seg.start) - seg.start;
          const localTo = Math.min(range.end, seg.end) - seg.start;
          if (localFrom > 0) piece = piece.splitText(localFrom);
          if (localTo - localFrom < piece.nodeValue.length) piece.splitText(localTo - localFrom);
          const mark = doc.createElement("span");
          mark.className = className;
          if (range.start === current) mark.dataset.cur = "1";
          if (piece.parentNode === null) continue;
          piece.parentNode.insertBefore(mark, piece);
          mark.appendChild(piece);
        }
      }
    };

    /**
     * Draw (or wipe) the end state: `ranges` is null when nothing should be
     * tinted, `current` is the start of the range drawn a shade stronger, and
     * `name` is the highlight name or span class both paths key off.
     */
    const paintMarks = (root, ranges, current, name) => {
      if (HIGHLIGHT_API) {
        if (ranges === null) clearHighlights();
        else highlightMarks(root, ranges, current, name);
        return;
      }
      clearMarks(root, "dce-occ");
      clearMarks(root, "dce-hit");
      if (ranges !== null) markRanges(root, ranges, current, name);
    };

    const held = (id, fallback, event) => {
      try {
        if (ideaKeys.has(id)) return ideaKeys.match(id, event) === true;
      } catch {}
      return chordMatches(fallback, event, []);
    };

    const readNum = (key, fallback) => {
      try {
        const n = Number(window.localStorage.getItem(key));
        return Number.isFinite(n) ? n : fallback;
      } catch { return fallback; }
    };
    const readMdView = () => {
      try { return window.localStorage.getItem(MD_VIEW_KEY) === "edit" ? "edit" : "preview"; } catch { return "preview"; }
    };

    /**
     * The right column's view (files / editor / database / git) belongs to the
     * Session the column is drawing, not to the page. One singleton still owns
     * the bus — whichever plugin mounts first publishes it — but every mode and
     * pause it holds is keyed by that Session, so switching Sessions repaints
     * with the arriving Session's own view instead of inheriting the one the
     * user left. The owner injects how to read the on-screen Session through
     * `bindSession` and calls `refresh` when the Session changes.
     */
    const CM_VENDOR_SRC = "/plugins/dsh-database/vendor/codemirror.js";
    let sqlCmLoad = null;
    const loadSqlCodeMirror = () => {
      if (window.__ddbCodeMirror) return Promise.resolve(window.__ddbCodeMirror);
      if (sqlCmLoad) return sqlCmLoad;
      sqlCmLoad = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = CM_VENDOR_SRC;
        script.async = true;
        script.onload = () => {
          if (window.__ddbCodeMirror) resolve(window.__ddbCodeMirror);
          else { try { script.remove(); } catch {} reject(new Error("codemirror: global missing")); }
        };
        script.onerror = () => {
          try { script.remove(); } catch {}
          reject(new Error("codemirror: load failed"));
        };
        document.head.appendChild(script);
      });
      sqlCmLoad.catch(() => { sqlCmLoad = null; });
      return sqlCmLoad;
    };
    const sqlCmStyleCache = new WeakMap();
    const cachedSqlCmStyles = (cm) => {
      let entry = sqlCmStyleCache.get(cm);
      if (entry) return entry;
      const { HighlightStyle, tags, EditorView } = cm;
      entry = {
        highlight: HighlightStyle.define([
          { tag: tags.keyword, color: "var(--dce-cm-kw)" },
          { tag: tags.string, color: "var(--dce-cm-str)" },
          { tag: [tags.lineComment, tags.blockComment], color: "var(--dce-cm-com)", fontStyle: "italic" },
          { tag: [tags.number, tags.bool, tags.null], color: "var(--dce-cm-num)" },
          { tag: [tags.standard(tags.name), tags.typeName], color: "var(--dce-cm-type)" },
          { tag: [tags.operator, tags.punctuation, tags.paren, tags.brace, tags.squareBracket], color: "var(--dce-cm-punct)" },
        ]),
        lightTheme: EditorView.theme({}, { dark: false }),
        darkTheme: EditorView.theme({}, { dark: true }),
      };
      sqlCmStyleCache.set(cm, entry);
      return entry;
    };
    const isDarkDoc = () => !!(document.body && document.body.hasAttribute("data-ds-dark-theme"));

    function SqlCodeMirror({
      cm, docKey, text, readOnly, sqlMarks, viewRef, docKeyRef,
      onDirty, onSyncText, onCaret, onCloseKey, onContextMenu, seekRef
    }) {
      const hostRef = React.useRef(null);
      const localViewRef = React.useRef(null);
      const themeCompRef = React.useRef(null);
      const syncedTextRef = React.useRef(text);
      const dirtyLocalRef = React.useRef(false);
      const syncTimerRef = React.useRef(0);
      const applyingExternalRef = React.useRef(false);
      const onDirtyRef = React.useRef(onDirty);
      onDirtyRef.current = onDirty;
      const onSyncTextRef = React.useRef(onSyncText);
      onSyncTextRef.current = onSyncText;
      const onCaretRef = React.useRef(onCaret);
      onCaretRef.current = onCaret;
      const onCloseKeyRef = React.useRef(onCloseKey);
      onCloseKeyRef.current = onCloseKey;
      const sqlMarksRef = React.useRef(sqlMarks);
      sqlMarksRef.current = sqlMarks;
      const hadMarksRef = React.useRef(false);
      const paintMarksRef = React.useRef(() => {});
      const [ready, setReady] = React.useState(false);

      React.useEffect(() => {
        const host = hostRef.current;
        if (!host || !cm) return undefined;
        const { EditorView, EditorState, Compartment, Prec } = cm;
        const styles = cachedSqlCmStyles(cm);
        const themeCompartment = new Compartment();
        themeCompRef.current = themeCompartment;
        syncedTextRef.current = text;
        dirtyLocalRef.current = false;

        const isCloseKey = (event) => {
          if (event.code !== "KeyW" || event.altKey || event.shiftKey || event.repeat === true) return false;
          if (IS_MAC) return event.metaKey === true && event.ctrlKey !== true;
          return event.ctrlKey === true && event.metaKey !== true;
        };

        const extensions = [
          cm.lineNumbers(),
          cm.highlightActiveLineGutter(),
          cm.highlightSpecialChars(),
          cm.history(),
          cm.drawSelection(),
          cm.highlightActiveLine(),
          cm.bracketMatching(),
          cm.indentOnInput(),
          cm.rectangularSelection(),
          cm.crosshairCursor(),
          cm.indentUnit.of("  "),
          cm.syntaxHighlighting(styles.highlight),
          cm.sql({ dialect: cm.StandardSQL }),
          cm.autocompletion({ activateOnTyping: true, icons: false }),
          EditorState.readOnly.of(readOnly === true),
          EditorView.editable.of(readOnly !== true),
          Prec.highest(EditorView.domEventHandlers({
            keydown: (event) => {
              if (event.isComposing === true || event.keyCode === 229) return false;
              if (isCloseKey(event)) {
                event.preventDefault();
                event.stopPropagation();
                if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
                onCloseKeyRef.current();
                return true;
              }
              return false;
            },
          })),
          cm.keymap.of([...cm.completionKeymap, ...cm.defaultKeymap, ...cm.historyKeymap, cm.indentWithTab]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !applyingExternalRef.current) {
              dirtyLocalRef.current = true;
              onDirtyRef.current();
              if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
              syncTimerRef.current = window.setTimeout(() => {
                syncTimerRef.current = 0;
                const v = localViewRef.current;
                if (!v) return;
                const next = v.state.doc.toString();
                syncedTextRef.current = next;
                dirtyLocalRef.current = false;
                onSyncTextRef.current(docKey, next);
              }, 300);
            }
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const ln = update.state.doc.lineAt(head);
              onCaretRef.current(ln.number, head - ln.from + 1);
            }
            if (update.docChanged || update.viewportChanged) {
              paintMarksRef.current();
            }
          }),
          themeCompartment.of(isDarkDoc() ? styles.darkTheme : styles.lightTheme),
        ];

        const view = new EditorView({
          state: EditorState.create({ doc: text, extensions }),
          parent: host,
        });
        localViewRef.current = view;
        viewRef.current = view;
        docKeyRef.current = docKey;
        setReady(true);

        if (seekRef && seekRef.current !== null) {
          const target = seekRef.current;
          const rel = docKey.slice(docKey.indexOf("\0") + 1);
          if (target.rel === undefined || target.rel === null || target.rel === rel) {
            seekRef.current = null;
            const lineNo = Math.max(1, Math.min((Number(target.line) || 0) + 1, view.state.doc.lines));
            const ln = view.state.doc.line(lineNo);
            const pos = Math.min(ln.to, ln.from + Math.max(0, Number(target.character) || 0));
            view.dispatch({
              selection: { anchor: pos },
              effects: EditorView.scrollIntoView(pos, { y: "center" }),
            });
            try { view.focus(); } catch {}
          }
        }

        let themeObs = null;
        if (typeof MutationObserver === "function" && document.body) {
          themeObs = new MutationObserver(() => {
            const v = localViewRef.current;
            const comp = themeCompRef.current;
            if (!v || !comp) return;
            const st = cachedSqlCmStyles(cm);
            v.dispatch({ effects: comp.reconfigure(isDarkDoc() ? st.darkTheme : st.lightTheme) });
          });
          themeObs.observe(document.body, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
        }

        return () => {
          if (themeObs) themeObs.disconnect();
          if (syncTimerRef.current) {
            window.clearTimeout(syncTimerRef.current);
            syncTimerRef.current = 0;
          }
          if (dirtyLocalRef.current && localViewRef.current) {
            const latest = localViewRef.current.state.doc.toString();
            if (latest !== syncedTextRef.current) {
              syncedTextRef.current = latest;
              onSyncTextRef.current(docKey, latest);
            }
          }
          if (viewRef.current === view) {
            viewRef.current = null;
            docKeyRef.current = "";
          }
          localViewRef.current = null;
          view.destroy();
        };
      }, [cm, docKey, readOnly]);

      React.useEffect(() => {
        const view = localViewRef.current;
        if (!view || !ready) return;
        if (text === syncedTextRef.current) return;
        const cur = view.state.doc.toString();
        syncedTextRef.current = text;
        if (cur === text) return;
        applyingExternalRef.current = true;
        try {
          const anchor = Math.min(view.state.selection.main.anchor, text.length);
          const head = Math.min(view.state.selection.main.head, text.length);
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: text },
            selection: { anchor, head },
          });
        } finally {
          applyingExternalRef.current = false;
        }
      }, [text, ready]);

      React.useEffect(() => {
        if (!ready) return undefined;
        let frame = 0;
        const lineNoOf = (el) => {
          for (let node = el.firstChild; node; node = node.nextSibling) {
            if (node.nodeType !== 3) continue;
            const num = parseInt(node.nodeValue, 10);
            if (num > 0) return num;
          }
          return 0;
        };
        const draw = () => {
          const view = localViewRef.current;
          const host = hostRef.current;
          if (!view || !host) return;
          const list = Array.isArray(sqlMarksRef.current) && sqlMarksRef.current.length > 0 ? sqlMarksRef.current : null;
          if (!list && !hadMarksRef.current) return;
          hadMarksRef.current = list !== null;
          const byLine = new Map();
          if (list) {
            const docLen = view.state.doc.length;
            for (let i = 0; i < list.length; i += 1) {
              const mark = list[i];
              const pos = Math.max(0, Math.min(Number(mark.from) || 0, docLen));
              const lineNo = view.state.doc.lineAt(pos).number;
              if (!byLine.has(lineNo)) byLine.set(lineNo, mark);
            }
          }
          const els = host.querySelectorAll(".cm-lineNumbers .cm-gutterElement");
          for (let i = 0; i < els.length; i += 1) {
            const el = els[i];
            if (el.style.visibility === "hidden") {
              el.classList.remove("dce-sql-ok", "dce-sql-bad");
              continue;
            }
            const mark = byLine.get(lineNoOf(el));
            const ok = !!(mark && mark.ok);
            const bad = !!(mark && !mark.ok);
            if (el.classList.contains("dce-sql-ok") !== ok) el.classList.toggle("dce-sql-ok", ok);
            if (el.classList.contains("dce-sql-bad") !== bad) el.classList.toggle("dce-sql-bad", bad);
            const title = mark && mark.message ? mark.message : "";
            if ((el.title || "") !== title) el.title = title;
          }
        };
        const schedule = () => {
          if (frame) cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => { frame = 0; draw(); });
        };
        paintMarksRef.current = schedule;
        draw();
        const view = localViewRef.current;
        const scroller = view && view.scrollDOM;
        if (scroller) scroller.addEventListener("scroll", schedule);
        let guttersObs = null;
        const gutters = hostRef.current && hostRef.current.querySelector(".cm-gutters");
        if (gutters && typeof MutationObserver === "function") {
          guttersObs = new MutationObserver(schedule);
          guttersObs.observe(gutters, { childList: true, subtree: true, characterData: true });
        }
        return () => {
          if (frame) cancelAnimationFrame(frame);
          paintMarksRef.current = () => {};
          if (scroller) scroller.removeEventListener("scroll", schedule);
          if (guttersObs) guttersObs.disconnect();
        };
      }, [ready]);

      React.useEffect(() => {
        paintMarksRef.current();
      }, [sqlMarks]);

      return h("div", { className: "dce-sqlcm", ref: hostRef, onContextMenu });
    }

    function apply(ctx) {
      const slots = ctx.get("slots") || ctx.slots;
      if (slots === undefined) return;
      const service = (serviceName) => { try { return ctx.get(serviceName); } catch { return undefined; } };
      const langOf = () => {
        try {
          const loc = service("locale");
          const snap = loc && loc.getSnapshot ? loc.getSnapshot() : undefined;
          const id = snap && (snap.id || snap.locale || snap.language);
          // A resolved locale wins outright. Falling through on anything that was
          // not `en` sent a "zh-CN" page to `navigator.language`, so an English
          // browser rendered this plugin in English next to a Chinese database
          // page — two tabs, two languages.
          if (typeof id === "string" && id.indexOf("zh") === 0) return "zh";
          if (typeof id === "string" && id.indexOf("en") === 0) return "en";
        } catch {}
        try { if (String(window.navigator.language || "").indexOf("zh") === 0) return "zh"; } catch {}
        return "zh";
      };
      let lang = langOf();
      const langListeners = new Set();
      const setLang = (next) => {
        if (next === lang) return;
        lang = next;
        for (const fn of langListeners) { try { fn(); } catch {} }
      };
      const loc = service("locale");
      if (loc && typeof loc.subscribe === "function") ctx.effect(() => loc.subscribe(() => setLang(langOf())));
      const t = (key) => (I18N[lang] || I18N.zh)[key] ?? I18N.en[key] ?? key;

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
          const msg = data && data.message ? String(data.message) : (data && data.error ? String(data.error) : "HTTP " + response.status);
          throw new Error(msg);
        }
        return data;
      };
      const currentSession = () => {
        let id;
        try {
          const ui = service("uiSession");
          const source = ui && ui.adapter ? ui.adapter.current : undefined;
          const key = source && source.getSnapshot ? source.getSnapshot()?.key : undefined;
          if (key !== undefined && key !== null && key !== "") id = key;
        } catch {}
        const sessions = service("sessions");
        const snap = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : undefined;
        if (id === undefined && snap && snap.byId) {
          const rows = Object.values(snap.byId);
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (row && row.retainedBy && row.retainedBy.mainView > 0) { id = row.id; break; }
          }
        }
        if (id === undefined || id === null || !snap || !snap.byId) return null;
        const entry = snap.byId[id];
        const cwd = entry && typeof entry.cwd === "string" ? entry.cwd : "";
        return { id, cwd };
      };
      const sidebarOf = () => service("sidebarRight");
      // Official document-preview types that this editor cannot open as text.
      // Live `documentPreviews` binary suffixes win when that registry is
      // present; otherwise the built-in Office / Excel / PDF set is used.
      // Images stay in this editor — it already has its own preview.
      const HOST_DOC_PREVIEW_EXT = new Set(["doc", "docx", "ppt", "pptx", "xlsx", "xls", "pdf"]);
      const officialBinaryPreview = (rel) => {
        if (typeof rel !== "string" || rel === "") return false;
        if (imageMimeOf(rel) !== "") return false;
        const name = rel.replace(/\\/g, "/").split("/").pop() || "";
        try {
          const registry = ctx.get("documentPreviews");
          if (registry && typeof registry.candidates === "function") {
            const cands = registry.candidates(rel);
            if (Array.isArray(cands) && cands.length) {
              const lower = name.toLowerCase();
              return cands.some((def) => {
                const bins = def && def.binaryExtensions;
                if (!Array.isArray(bins)) return false;
                return bins.some((item) => {
                  const suffix = String(item || "").toLowerCase().replace(/^\./, "");
                  return suffix !== "" && lower.endsWith("." + suffix);
                });
              });
            }
          }
        } catch {}
        const dot = name.lastIndexOf(".");
        if (dot < 0) return false;
        return HOST_DOC_PREVIEW_EXT.has(name.slice(dot + 1).toLowerCase());
      };
      // Official remotes. Word/PPT conversion must wait for officeKit (the
      // official Office tab injects the same services first). Excel reads
      // prefer authorized workspaceFiles bytes, not officeKit.render.
      let hostFilesRemote = null;
      let officeKitRemote = null;
      try {
        ctx.inject(["remote", "remote.workspaceFiles"], (scope) => {
          hostFilesRemote = scope.remote;
          return () => { if (hostFilesRemote === scope.remote) hostFilesRemote = null; };
        });
      } catch {}
      try {
        ctx.inject(["remote", "remote.officeKit", "remote.workspaceFiles"], (scope) => {
          officeKitRemote = scope.remote;
          return () => { if (officeKitRemote === scope.remote) officeKitRemote = null; };
        });
      } catch {}
      const FILE_RESOURCE_PREFIX = "dsh-resource://file/";
      const EXCEL_PREVIEW_ID = "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/excel";
      const EXCEL_CHUNK_ID = "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client.excel.js";
      const PREVIEW_PKG_ID = "@deepseek-ai/dsh-client-ui-sidebar-documentpreview";
      const EXCEL_LIMITS = { maxBytes: 16 * 1024 * 1024, maxCells: 250000, timeoutMs: 15000 };
      const OFFICE_RENDER_MS = 25000;
      const BYTES_MS = 20000;
      const EXCEL_BODY_MS = 20000;
      const encodeFileSegment = (segment) => encodeURIComponent(segment).replace(/%3A/gi, ":");
      const encodeFilePath = (path) => String(path || "").replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").split("/").map(encodeFileSegment).join("/");
      const fileAddressFor = (sessionId, rel) => FILE_RESOURCE_PREFIX + "session/" + encodeFileSegment(sessionId) + "/" + encodeFilePath(rel);
      const fileExtOf = (rel) => {
        if (typeof rel !== "string") return "";
        const name = rel.replace(/\\/g, "/").split("/").pop() || "";
        const dot = name.lastIndexOf(".");
        return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
      };
      const remoteOf = () => officeKitRemote || hostFilesRemote || (function () {
        try { return ctx.get("remote"); } catch { return undefined; }
      }());
      const previewErrorKey = (code) => {
        if (code === "officeUnavailable" || code === "unavailable") return "officeUnavailable";
        if (code === "excelUnavailable") return "excelUnavailable";
        if (code === "input-too-large" || code === "output-too-large" || code === "previewTooLarge") return "previewTooLarge";
        if (code === "pdf-too-large" || code === "too-large") return "pdf-too-large";
        if (code === "tooLarge") return "previewTooLarge";
        if (code === "invalid-document" || code === "invalid-output" || code === "invalid" || code === "encoding") return "previewInvalid";
        if (code === "unsupported-format") return "previewUnsupported";
        if (code === "gateway/invocation-unavailable" || code === "gateway/service-unavailable") return "officeUnavailable";
        if (code === "timeout" || code === "AbortError") return "previewTimeout";
        if (code === "busy") return "previewBusy";
        if (code === "source-changed") return "previewChanged";
        if (code === "secret-path" || code === "bad-path" || code === "outsideWorkspace" || code === "cwd-required" || code === "outside") return code;
        return "previewFailed";
      };
      const raceTimeout = (promise, ms, code) => new Promise((resolve, reject) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error(code));
        }, ms);
        promise.then((value) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(value);
        }, (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          reject(err);
        });
      });
      const abortAfter = (ms) => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => { try { controller.abort(); } catch {} }, ms);
        return { signal: controller.signal, stop: () => window.clearTimeout(timer) };
      };
      const bytesOf = (data) => {
        if (data instanceof Uint8Array) return new Uint8Array(data);
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (Array.isArray(data)) return new Uint8Array(data);
        if (data && data.type === "Buffer" && Array.isArray(data.data)) return new Uint8Array(data.data);
        if (typeof data === "string" && data !== "") {
          const bin = atob(data);
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out;
        }
        return null;
      };
      const pdfObjectUrl = (data) => {
        const bytes = bytesOf(data);
        if (!bytes || bytes.length === 0) throw new Error("previewFailed");
        return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      };
      const revokePreviewUrl = (url) => {
        if (typeof url === "string" && url.indexOf("blob:") === 0) {
          try { URL.revokeObjectURL(url); } catch {}
        }
      };
      const readWorkspaceBytes = async (rel, signal) => {
        const session = currentSession();
        const remote = remoteOf();
        const files = remote && remote.workspaceFiles;
        if (!session || !session.id || !files || typeof files.readBytes !== "function") return null;
        const result = await files.readBytes(session.id, rel, {}, signal);
        if (signal && signal.aborted) throw new Error("timeout");
        if (!result || result.ok !== true) {
          const err = result && result.error;
          const code = err && err.code;
          const reason = err && err.details && err.details.reason;
          if (code === "workspace-file/too-large") throw new Error("previewTooLarge");
          throw new Error(reason || code || "previewFailed");
        }
        const bytes = bytesOf(result.value && result.value.data);
        if (!bytes || bytes.length === 0) throw new Error("previewFailed");
        return bytes;
      };
      const readFencedBytes = async (path, rel, root) => {
        const data = await post(API + path, { cwd: root, rel });
        const bytes = bytesOf(data && data.data);
        if (!bytes || bytes.length === 0) throw new Error("previewFailed");
        return bytes;
      };
      const excelTranslate = (key, vars) => {
        try {
          const locale = ctx.get("locale") || ctx.locale;
          if (locale && typeof locale.bind === "function") {
            const tr = locale.bind("sidebarExcel");
            const out = typeof tr === "function" ? tr(key, vars) : "";
            if (out && out !== key) return out;
          }
        } catch {}
        if (key === "loading") return t("loading");
        if (key === "title") return t("preview");
        if (key === "retry") return t("refresh");
        if (key === "language") return t("preview") === "Preview" ? "en" : "zh";
        return t(previewErrorKey(key));
      };
      const chunkUrlFor = (row, fileName, rev) => {
        if (!row || typeof row.url !== "string" || typeof rev !== "string") return "";
        const url = /[?&]rev=[^&#]*/.test(row.url) ? row.url.replace(/([?&]rev=)[^&#]*/, "$1" + encodeURIComponent(rev)) : "";
        if (url === "") return "";
        const marker = "/??";
        const resourceStart = url.indexOf(marker);
        const revisionStart = url.indexOf("&rev=", resourceStart + marker.length);
        const resource = resourceStart < 0 || revisionStart < 0 ? "" : url.slice(resourceStart + marker.length, revisionStart);
        if (resource !== PREVIEW_PKG_ID + "/client.js") return "";
        return url.slice(0, resourceStart) + "/" + PREVIEW_PKG_ID + "/" + fileName + "?" + url.slice(revisionStart + 1);
      };
      const loadScriptOnce = (url) => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
          try { script.remove(); } catch {}
          reject(new Error("excelUnavailable"));
        };
        document.head.appendChild(script);
      });
      let excelBodyPending = null;
      const loadExcelBody = () => {
        if (excelBodyPending) return excelBodyPending;
        excelBodyPending = (async () => {
          try {
            const slots = ctx.get("slots") || ctx.slots;
            const list = slots && typeof slots.entries === "function" ? slots.entries("sidebar.right.tab.document") : [];
            if (Array.isArray(list)) {
              for (let i = 0; i < list.length; i++) {
                const row = list[i];
                const key = (row && row.options && (row.options.key || row.options.id)) || (row && row.key) || "";
                if (String(key) === EXCEL_PREVIEW_ID && row.component) return row.component;
              }
            }
          } catch {}
          const modules = (function () { try { return ctx.get("modules") || ctx.modules; } catch { return undefined; } }());
          if (modules && typeof modules.import === "function") {
            try {
              const exp = await modules.import(EXCEL_CHUNK_ID);
              if (exp && exp.ExcelBody) return exp.ExcelBody;
            } catch {}
            try {
              const manifest = modules.manifest;
              const rows = manifest && Array.isArray(manifest.modules) ? manifest.modules : [];
              let row;
              for (let i = 0; i < rows.length; i++) {
                const id = String(rows[i] && rows[i].id || "");
                if (id === PREVIEW_PKG_ID || id === PREVIEW_PKG_ID + "/client") { row = rows[i]; break; }
              }
              const url = chunkUrlFor(row, "client.excel.js", row && row.rev);
              if (url) {
                await loadScriptOnce(url);
                const exp = await modules.import(EXCEL_CHUNK_ID);
                if (exp && exp.ExcelBody) return exp.ExcelBody;
              }
            } catch {}
          }
          throw new Error("excelUnavailable");
        })().catch((err) => {
          excelBodyPending = null;
          throw err;
        });
        return excelBodyPending;
      };
      const loadInEditorPreview = async (rel, root) => {
        const ext = fileExtOf(rel);
        if (ext === "pdf") {
          const clock = abortAfter(BYTES_MS);
          try {
            let bytes = null;
            try { bytes = await raceTimeout(readWorkspaceBytes(rel, clock.signal), BYTES_MS, "timeout"); } catch {}
            if (!bytes) bytes = await raceTimeout(readFencedBytes("/pdf", rel, root), BYTES_MS, "timeout");
            return { kind: "pdf", preview: pdfObjectUrl(bytes) };
          } finally { clock.stop(); }
        }
        if (ext === "xlsx" || ext === "xls") {
          const clock = abortAfter(BYTES_MS);
          try {
            const bodyP = raceTimeout(loadExcelBody(), EXCEL_BODY_MS, "excelUnavailable");
            let bytes = null;
            try { bytes = await raceTimeout(readWorkspaceBytes(rel, clock.signal), BYTES_MS, "timeout"); } catch {}
            if (!bytes) bytes = await raceTimeout(readFencedBytes("/workbook", rel, root), BYTES_MS, "timeout");
            if (bytes.length > EXCEL_LIMITS.maxBytes) throw new Error("previewTooLarge");
            const component = await bodyP;
            const session = currentSession();
            const address = fileAddressFor((session && session.id) || "local", rel);
            return {
              kind: "excel",
              excel: {
                component,
                props: {
                  content: { kind: "bytes", data: bytes },
                  format: ext,
                  limits: EXCEL_LIMITS,
                  t: excelTranslate,
                  loading: h("div", { className: "dce-blank" }, t("loading")),
                  resourceAddress: address,
                  addResource: () => {},
                  setResources: () => {},
                  wrap: false,
                  scrollportRef: () => {}
                }
              }
            };
          } finally { clock.stop(); }
        }
        if (ext === "doc" || ext === "docx" || ext === "ppt" || ext === "pptx") {
          const session = currentSession();
          const remote = officeKitRemote || remoteOf();
          const kit = remote && remote.officeKit;
          if (!session || !session.id || !kit || typeof kit.render !== "function") {
            throw new Error("officeUnavailable");
          }
          const clock = abortAfter(OFFICE_RENDER_MS);
          try {
            const result = await raceTimeout(kit.render(session.id, rel, "foreground", clock.signal), OFFICE_RENDER_MS, "timeout");
            if (!result || result.ok !== true) {
              const err = result && result.error;
              const code = err && err.code;
              const reason = err && err.details && err.details.reason;
              if (code === "gateway/invocation-unavailable" || code === "gateway/service-unavailable") {
                throw new Error("officeUnavailable");
              }
              throw new Error(reason || code || "previewFailed");
            }
            return { kind: "pdf", preview: pdfObjectUrl(result.value && result.value.data) };
          } finally { clock.stop(); }
        }
        throw new Error("previewUnsupported");
      };
      const columnSeat = () => {
        const sidebar = sidebarOf();
        if (!sidebar || sidebar.mounted === undefined || typeof sidebar.mounted.getSnapshot !== "function") return undefined;
        let sessionId;
        try { sessionId = sidebar.mounted.getSnapshot(); } catch { return undefined; }
        if (sessionId === undefined || sessionId === null) return undefined;
        let store;
        try {
          store = sidebar.adopted && typeof sidebar.adopted.get === "function" ? sidebar.adopted.get(sessionId).store : undefined;
        } catch { return undefined; }
        if (!store || !store.actions) return undefined;
        return { sessionId, actions: store.actions, store };
      };
      const showColumnFullscreen = () => {
        const seat = columnSeat();
        if (seat === undefined) return;
        try { if (typeof seat.actions.setExpanded === "function") seat.actions.setExpanded(seat.sessionId, true); } catch {}
        try { if (typeof seat.actions.setMode === "function") seat.actions.setMode(seat.sessionId, "fullscreen"); } catch {}
      };
      const storedColumnFullscreen = () => {
        const seat = columnSeat();
        if (seat === undefined || typeof seat.store.getSnapshot !== "function") return false;
        try { return seat.store.getSnapshot().bySession[seat.sessionId].layout.mode === "fullscreen"; } catch { return false; }
      };
      // User preference shared with dsh-database: fullscreen pins the column
      // over the conversation, push keeps the chat beside it. Push also writes
      // the mode explicitly, so a fullscreen left behind by Git or the chrome
      // button drops back to the ordinary width on this open.
      const openMode = () => {
        try { return window.localStorage.getItem(OPEN_MODE_KEY) === "push" ? "push" : "fullscreen"; } catch { return "fullscreen"; }
      };
      const showColumnOpen = () => {
        if (openMode() !== "push") { showColumnFullscreen(); return; }
        const seat = columnSeat();
        if (seat === undefined) return;
        try { if (typeof seat.actions.setMode === "function") seat.actions.setMode(seat.sessionId, "push"); } catch {}
        try { if (typeof seat.actions.setExpanded === "function") seat.actions.setExpanded(seat.sessionId, true); } catch {}
      };
      // The editor is a tab of the host's column now. Every Session keeps its
      // own, the tab strip is the entry point, and "visible" means the host's
      // active tab is this one — no second view switch to keep in step.
      const editorTabRecord = () => {
        const sidebar = sidebarOf();
        if (!sidebar || typeof sidebar.active !== "function") return undefined;
        try {
          const record = sidebar.active();
          return record !== undefined && record !== null && record.kind === EDITOR_KIND ? record : undefined;
        } catch { return undefined; }
      };
      const editorVisible = () => editorTabRecord() !== undefined;
      const openEditorPanel = () => {
        const sidebar = sidebarOf();
        if (!sidebar || typeof sidebar.openTab !== "function") return false;
        try { sidebar.openTab(EDITOR_KIND); } catch { return false; }
        showColumnOpen();
        return true;
      };
      /**
       * Bring the page up for content that picked itself: a file from search, a
       * diff from Git, the Git dock, a line reference from the conversation.
       *
       * This never touches the shape of the column. `openTab` expands a collapsed
       * one on its own, and the host already keeps the user's presentation
       * (fullscreen / split, and the splitter width). Inferring "is this a fresh
       * open?" from `isExpanded()` was wrong — that flag tracks `layout.expanded`,
       * which is not what fullscreen sets — so a heuristic here silently dropped
       * an expanded fullscreen column back to the split width. The explicit opens
       * (⌘3 / ⌘2) are the ones that apply the preference.
       */
      const revealEditorTab = () => {
        const sidebar = sidebarOf();
        if (!sidebar || typeof sidebar.openTab !== "function") return false;
        let wasFullscreen = false;
        try { wasFullscreen = storedColumnFullscreen(); } catch {}
        try { sidebar.openTab(EDITOR_KIND); } catch { return false; }
        // `openTab` owns expansion, and a tab it has to mint can come back with a
        // freshly seeded layout. Put the presentation back the way the user had
        // it: opening content is not a request to resize the column.
        if (wasFullscreen && !storedColumnFullscreen()) {
          const seat = columnSeat();
          if (seat !== undefined) {
            try { if (typeof seat.actions.setMode === "function") seat.actions.setMode(seat.sessionId, "fullscreen"); } catch {}
          }
        }
        return true;
      };
      // Collapse only. The stored shape is the user's (chrome button, ⌥⌘Enter,
      // splitter); folding the column away is not a request to change it.
      const leaveEditorPanel = () => {
        const seat = columnSeat();
        if (seat !== undefined) {
          try { if (typeof seat.actions.setExpanded === "function") seat.actions.setExpanded(seat.sessionId, false); } catch {}
        }
      };
      const toggleEditorPanel = () => {
        // Fullscreen mode: already fullscreen leaves; open but not fullscreen
        // is not "open" — the next press fullscreens it. Push mode: an expanded
        // column on this page is "open", so the next press collapses. The tab
        // stays either way, which is why the check is on expansion, not on the
        // tab's existence.
        const sidebar = sidebarOf();
        const expanded = sidebar !== undefined && sidebar !== null
          && typeof sidebar.isExpanded === "function" && sidebar.isExpanded() === true;
        if (editorVisible() && expanded && (openMode() === "push" || storedColumnFullscreen())) { leaveEditorPanel(); return false; }
        openEditorPanel();
        return true;
      };
      // Close the page outright, leaving the column to whatever sits beside it.
      const closeEditorPanel = () => {
        const record = editorTabRecord();
        const sidebar = sidebarOf();
        if (record === undefined || !sidebar || typeof sidebar.close !== "function") return false;
        try { sidebar.close(record.id); } catch { return false; }
        return true;
      };
      let queuedRel = "";
      let queuedDiff = null;
      let pendingSeek = null;
      const openEditorFile = (rel, line) => {
        if (typeof rel !== "string" || rel === "") return;
        pendingSeek = typeof line === "number" && line > 0 ? { line: line - 1, character: 0, rel } : null;
        queuedRel = rel;
        revealEditorTab();
        // The body may be between mounts here (a closed tab, a fresh Session), so
        // the call is best-effort: `queuedRel` above is what actually lands it.
        try { if (typeof docApi.openRel === "function") docApi.openRel(rel); } catch {}
      };
      /**
       * Show a diff handed over by the Git panel.
       *
       * The panel keeps its own dock at the bottom of this column, so the diff
       * lands here — in the editor area — instead of inside the change list.
       * `queuedDiff` covers the one call that can arrive before this overlay
       * has ever mounted.
       */
      const openEditorDiff = (meta) => {
        if (meta === null || typeof meta !== "object") return;
        if (!editorVisible()) revealEditorTab();
        try {
          if (typeof docApi.openDiff === "function") docApi.openDiff(meta);
          else queuedDiff = meta;
        } catch { queuedDiff = meta; }
      };
      window.__dshEditorPanel = {
        toggle: toggleEditorPanel,
        open: openEditorPanel,
        reveal: revealEditorTab,
        close: closeEditorPanel,
        isOpen: () => editorVisible(),
        openFile: openEditorFile,
        openDiff: openEditorDiff,
        activeDiff: () => (typeof docApi.activeDiff === "function" ? docApi.activeDiff() : null),
        diffLine: () => (typeof docApi.diffLine === "function" ? docApi.diffLine() : 0),
        gitDock: () => (typeof docApi.gitDock === "function" ? docApi.gitDock() : null),
        databaseDockHost: () => (typeof docApi.databaseDockHost === "function" ? docApi.databaseDockHost() : null),
        showLeftTool: (tool) => { if (typeof docApi.showLeftTool === "function") docApi.showLeftTool(tool); },
        leftTool: () => (typeof docApi.leftTool === "function" ? docApi.leftTool() : "files"),
        treeOpen: () => (typeof docApi.treeOpen === "function" ? docApi.treeOpen() : true),
        databaseTreeHost: () => (typeof docApi.databaseTreeHost === "function" ? docApi.databaseTreeHost() : null),
        databaseWorkHost: () => (typeof docApi.databaseWorkHost === "function" ? docApi.databaseWorkHost() : null),
        databaseTabsHost: () => (typeof docApi.databaseTabsHost === "function" ? docApi.databaseTabsHost() : null),
        activateDatabaseTab: (id) => { if (typeof docApi.activateDatabaseTab === "function") docApi.activateDatabaseTab(id); },
        clearDatabaseTab: () => { if (typeof docApi.clearDatabaseTab === "function") docApi.clearDatabaseTab(); },
        activeDatabaseTab: () => (typeof docApi.activeDatabaseTab === "function" ? docApi.activeDatabaseTab() : ""),
        // The open file, for the SQL Run action. The database half used to look
        // here and find nothing — `currentFile` lived only on the hotkey bag —
        // so the file's Run button returned without opening a console.
        currentFile: () => (typeof docApi.currentFile === "function" ? docApi.currentFile() : null),
        // Editor buffer plus the selection, for running SQL from the file.
        sqlTarget: () => (typeof docApi.sqlTarget === "function" ? docApi.sqlTarget() : null),
        // Empty until a .sql file is on screen. The database half portals the
        // connection and schema pickers into it.
        sqlPickHost: () => (typeof docApi.sqlPickHost === "function" ? docApi.sqlPickHost() : null),
        // The workspace root the open file belongs to, for callers that act on
        // it from the host (the SQL console's Run).
        cwd: () => (typeof docApi.cwd === "function" ? docApi.cwd() : ""),
        // @-mention flow: after the mention lands the user keeps typing in
        // the chat. In fullscreen the editor still covers the conversation,
        // so step out; in split mode the chat is already visible next to the
        // editor — leave the editor open.
        backToChat: () => { if (storedColumnFullscreen()) leaveEditorPanel(); }
      };
      try { window.dispatchEvent(new CustomEvent("dsh-editor-ready")); } catch {}

      // ── the host's tab system ──────────────────────────────────────────────
      // The page is a tab now, so the type only describes itself; the body
      // renders every tab of this kind, in every pane and every Session, with
      // the layout the host already keeps per Session.
      const editorDefinition = () => ({
        id: PLUGIN,
        kind: EDITOR_KIND,
        priority: "extension",
        title: () => t("editor"),
      });
      let registered = false;
      const registerType = () => {
        let tabs;
        try { tabs = ctx.get("sidebarRightTabs") || ctx.sidebarRightTabs; } catch { tabs = undefined; }
        if (registered || !tabs || typeof tabs.register !== "function") return false;
        registered = true;
        ctx.effect(() => tabs.register(editorDefinition()), "dsh-idea: editor type");
        ctx.effect(() => slots.inject("sidebar.right.pane.tab", () => slots.register({
          name: "sidebar.right.pane.tab",
          key: PLUGIN,
        }, EditorApp)), "dsh-idea: editor body");
        ctx.effect(() => slots.inject("sidebar.right.pane.tab.title", () => slots.register({
          name: "sidebar.right.pane.tab.title",
          key: PLUGIN,
        }, EditorTitle)), "dsh-idea: editor title");
        return true;
      };
      if (!registerType()) {
        let regTries = 0;
        const timer = window.setInterval(() => {
          regTries += 1;
          if (registerType() || regTries >= 120) window.clearInterval(timer);
        }, 250);
        ctx.effect(() => () => window.clearInterval(timer));
      }

      let sawToggleDown = false;
      const onToggleKeyDown = (event) => {
        if (window.__dshShortcutCapture === true) return;
        if (event.isComposing === true || event.keyCode === 229 || event.repeat === true) return;
        if (!toggleHeld(event)) return;
        sawToggleDown = true;
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
        toggleEditorPanel();
      };
      const onToggleKeyUp = (event) => {
        if (!toggleHeld(event)) return;
        if (sawToggleDown) { sawToggleDown = false; return; }
        toggleEditorPanel();
      };
      window.addEventListener("keydown", onToggleKeyDown, true);
      window.addEventListener("keyup", onToggleKeyUp, true);
      ctx.effect(() => () => {
        window.removeEventListener("keydown", onToggleKeyDown, true);
        window.removeEventListener("keyup", onToggleKeyUp, true);
      });


      // The column's fullscreen chord (⌥⌘Enter) is `pane.fullscreen.toggle` in
      // the host, and the host only resolves it when focus sits inside a
      // `[data-dockkit-pane]`. The editor keeps focus in its own DOM, so the
      // chord never reached the host from here and the editor could not go
      // fullscreen from the keyboard. The database workspace solves this the
      // same way: hand focus to the pane, re-dispatch the chord, put the caret
      // back. Scope is deliberate — only while this workspace is the one on
      // screen, so the database panel keeps the chord for itself when it is
      // visible.
      let forwardingFullscreen = false;
      const forwardFullscreenChord = () => {
        const root = document.querySelector(".dce-root");
        const pane = (root && typeof root.closest === "function" ? root.closest("[data-dockkit-pane]") : null)
          || document.querySelector("[data-sidebar-right-panel] [data-dockkit-pane]");
        if (pane === null) return false;
        const active = document.activeElement;
        if (pane === active) return false;
        try {
          if (pane.getAttribute("tabindex") === null) pane.setAttribute("tabindex", "-1");
          pane.focus({ preventScroll: true });
        } catch { return false; }
        forwardingFullscreen = true;
        try {
          const forwarded = new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            metaKey: IS_MAC,
            ctrlKey: !IS_MAC,
            altKey: true,
            bubbles: true,
            cancelable: true,
            composed: true
          });
          forwarded.__dshForwardedFullscreen = true;
          pane.dispatchEvent(forwarded);
        } catch { return false; } finally {
          forwardingFullscreen = false;
        }
        if (active !== null && active !== undefined && typeof active.focus === "function") {
          window.setTimeout(() => { try { active.focus({ preventScroll: true }); } catch {} }, 0);
        }
        return true;
      };
      // The host's active tab IS the page on screen; a collapsed column still has
      // one, which is exactly the case the chord must keep working in.
      const editorOnScreen = () => editorVisible();
      const onFullscreenKeyDown = (event) => {
        if (forwardingFullscreen || event.__dshForwardedFullscreen === true) return;
        if (window.__dshShortcutCapture === true) return;
        if (event.isComposing === true || event.keyCode === 229) return;
        if (!enterAliasHeld(event)) return;
        // When the keystroke already targets a pane, let the host's own
        // `pane.fullscreen.toggle` handle it directly (avoids re-dispatching
        // and preserves split-pane focus).
        const targetEl = event.target instanceof Element ? event.target : document.activeElement;
        if (targetEl && typeof targetEl.closest === "function" && targetEl.closest("[data-dockkit-pane]") !== null) return;
        // The editor owns this chord whenever it is the tab on screen, including
        // when the database tree or a SQL console is hosted inside this page.
        if (!editorOnScreen()) return;
        if (!forwardFullscreenChord()) return;
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
      };
      window.addEventListener("keydown", onFullscreenKeyDown, true);
      ctx.effect(() => () => window.removeEventListener("keydown", onFullscreenKeyDown, true));
      const docApi = { closeDoc: () => {}, save: () => {}, find: () => {} };
      const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      const orderCache = new WeakMap();
      function useLang() {
        const [, bump] = React.useState(0);
        React.useEffect(() => {
          const fn = () => bump((n) => n + 1);
          langListeners.add(fn);
          return () => langListeners.delete(fn);
        }, []);
        // The current locale, so callers can rebuild strings that are baked
        // into HTML (the Markdown preview) when the user switches language.
        return lang;
      }

      function EditorTitle({ useTabInfo }) {
        const info = typeof useTabInfo === "function" ? useTabInfo() : undefined;
        const title = info && info.tab && info.tab.title ? info.tab.title : t("editor");
        return h(React.Fragment, null,
          h("span", { className: "dce-tabico" }, h(EditorGlyph)),
          title);
      }

      function EditorApp(props) {
        // This body belongs to one session's tab. The host keeps the active tab
        // mounted while the column is collapsed — the panel is only translated
        // off-screen — so a session switch used to build this whole tree and
        // then read its scroll height, laying out the conversation as well.
        // Paint once the tab has actually been on screen. After that, keep the
        // tree: the host's collapse slide needs the same nodes it opened with.
        const tabInfo = props.useTabInfo();
        const editorShown = tabInfo.tab.visible === true;
        const paintedOnce = React.useRef(false);
        if (editorShown) paintedOnce.current = true;
        const paintEditor = editorShown || paintedOnce.current;
        const ownSessionId = typeof props.sessionId === "string" ? props.sessionId : "";
        const uiLang = useLang();
        // The open preference (fullscreen vs split) used to live in the strip.
        // The strip is the host's now, so the switch moved to the status bar.
        const [openModeState, setOpenModeState] = React.useState(openMode());
        React.useEffect(() => {
          const sync = (event) => {
            const detail = event && event.detail;
            setOpenModeState(detail === "push" || detail === "fullscreen" ? detail : openMode());
          };
          const onStorage = (event) => {
            if (event.key && event.key !== OPEN_MODE_KEY) return;
            setOpenModeState(openMode());
          };
          window.addEventListener("dsh-open-mode", sync);
          window.addEventListener("storage", onStorage);
          return () => {
            window.removeEventListener("dsh-open-mode", sync);
            window.removeEventListener("storage", onStorage);
          };
        }, []);
        const [keysOpen, setKeysOpen] = React.useState(false);
        const [keysTick, setKeysTick] = React.useState(0);
        const [recordingId, setRecordingId] = React.useState(null);
        const [keysQuery, setKeysQuery] = React.useState("");
        const [keysNote, setKeysNote] = React.useState("");
        const keysBtnRef = React.useRef(null);
        const keysPanelRef = React.useRef(null);
        // `keysTick` re-renders when a binding changes: every chord label in this
        // view (the toolbar's Run included) is derived from the live bindings.
        React.useEffect(() => {
          const api = shortcutApi();
          if (api === null || typeof api.subscribe !== "function") return undefined;
          return api.subscribe(() => setKeysTick((n) => n + 1));
        }, []);
        React.useEffect(() => {
          window.__dshShortcutCapture = recordingId !== null;
          if (recordingId === null) return undefined;
          const onKey = (event) => {
            if (event.isComposing === true || event.keyCode === 229) return;
            if (isModifierCode(event.code)) return;
            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
            if (event.code === "Escape") { setRecordingId(null); setKeysNote(""); return; }
            const refused = recordableShortcut(event);
            if (refused !== "") {
              setKeysNote(t(refused === "bare" ? "keysBare" : "keysReserved"));
              return;
            }
            const api = shortcutApi();
            if (api !== null) {
              api.set(recordingId, {
                ctrl: event.ctrlKey === true,
                alt: event.altKey === true,
                shift: event.shiftKey === true,
                meta: event.metaKey === true,
                code: event.code
              });
            }
            setRecordingId(null);
            setKeysNote("");
          };
          window.addEventListener("keydown", onKey, true);
          return () => {
            window.__dshShortcutCapture = false;
            window.removeEventListener("keydown", onKey, true);
          };
        }, [recordingId]);
        React.useEffect(() => {
          if (!keysOpen) return undefined;
          const onPointer = (event) => {
            const panel = keysPanelRef.current;
            const btn = keysBtnRef.current;
            if (panel !== null && panel.contains(event.target)) return;
            if (btn !== null && btn.contains(event.target)) return;
            setKeysOpen(false);
            setRecordingId(null);
            setKeysNote("");
          };
          const onKey = (event) => {
            if (event.key !== "Escape" || recordingId !== null) return;
            setKeysOpen(false);
          };
          document.addEventListener("pointerdown", onPointer, true);
          window.addEventListener("keydown", onKey);
          return () => {
            document.removeEventListener("pointerdown", onPointer, true);
            window.removeEventListener("keydown", onKey);
          };
        }, [keysOpen, recordingId]);
        const [cwd, setCwd] = React.useState("");
        const [nodes, setNodes] = React.useState({});
        const [expanded, setExpanded] = React.useState({ "": true });
        const [treeW, setTreeW] = React.useState(() => Math.min(480, Math.max(160, readNum(TREE_W_KEY, 220))));
        // Hidden tree persists across reloads; "0"/absent means shown.
        const [treeOpen, setTreeOpen] = React.useState(() => {
          try { return window.localStorage.getItem(TREE_CLOSED_KEY) !== "1"; } catch { return true; }
        });
        const setTreeVisible = (open) => {
          setTreeOpen(open);
          try { window.localStorage.setItem(TREE_CLOSED_KEY, open ? "0" : "1"); } catch {}
        };
        const [leftTool, setLeftToolState] = React.useState(() => {
          try { return window.localStorage.getItem(LEFT_TOOL_KEY) === "database" ? "database" : "files"; } catch { return "files"; }
        });
        const applyLeftTool = (tool, opts) => {
          const next = tool === "database" ? "database" : "files";
          setLeftToolState(next);
          try { window.localStorage.setItem(LEFT_TOOL_KEY, next); } catch {}
          if (next === "database" && !(opts && opts.keepFolded)) setTreeVisible(true);
          try { window.dispatchEvent(new CustomEvent("dsh-idea-left-tool", { detail: next })); } catch {}
          try { window.dispatchEvent(new CustomEvent("dsh-editor-dock")); } catch {}
        };
        React.useEffect(() => {
          const sync = (event) => {
            const next = event && event.detail === "database" ? "database" : (event && event.detail === "files" ? "files" : null);
            if (next === null) return;
            setLeftToolState(next);
            try { window.localStorage.setItem(LEFT_TOOL_KEY, next); } catch {}
            if (next === "database") {
              setTreeVisible(true);
              // The database half boots on idle; a click before that idle slot
              // must not wait for it.
              try { window.__dshIdeaLoadDatabase?.(); } catch {}
            }
          };
          window.addEventListener("dsh-idea-left-tool", sync);
          return () => window.removeEventListener("dsh-idea-left-tool", sync);
        }, []);
        const [dbStrip, setDbStrip] = React.useState(() => window.__dshDatabaseHotkeys !== undefined && window.__dshDatabaseHotkeys !== null);
        const dbTreeRef = React.useRef(null);
        const dbWorkRef = React.useRef(null);
        const dbTabsRef = React.useRef(null);
        const sqlPickRef = React.useRef(null);
        const [gitH, setGitH] = React.useState(() => Math.min(900, Math.max(120, readNum(GIT_H_KEY, 300))));
        const [tabs, setTabs] = React.useState([]);
        // Diff tabs are file-shaped tabs whose content is a unified diff handed
        // over by the Git panel. `active` holds either a file rel or a diff
        // key, so both kinds share one strip and one "which tab is on screen".
        const [diffs, setDiffs] = React.useState([]);
        const [active, setActive] = React.useState("");
        const [menu, setMenu] = React.useState(null);
        const [tabMenu, setTabMenu] = React.useState(null);
        const [edMenu, setEdMenu] = React.useState(null);
        const [treeDialog, setTreeDialog] = React.useState(null);
        const [treeFocusRel, setTreeFocusRel] = React.useState("");
        // The tree's own clipboard: one entry, with the folder it came from.
        // A cut entry is removed from the source on paste; a copied one is not.
        const [clipEntry, setClipEntry] = React.useState(null);
        // The row a drag from the desktop is currently over, and how many of
        // its files have landed so far. Both only drive the drop overlay.
        const [dropRel, setDropRel] = React.useState(null);
        const [importing, setImporting] = React.useState(null);
        // The paste key is decided in a key handler, so the timer it arms has
        // to be cancellable by the paste event that may arrive instead.
        const pasteTimer = React.useRef(null);
        const treeRef = React.useRef(null);
        const editorShownRef = React.useRef(editorShown);
        editorShownRef.current = editorShown;
        const lastSavedTabsRef = React.useRef({ key: "", value: null });
        const menuRef = React.useRef(null);
        const tabMenuRef = React.useRef(null);
        const edMenuRef = React.useRef(null);
        const popupRef = React.useRef(null);
        const dialogInputRef = React.useRef(null);
        const restoredCwdRef = React.useRef("");
        const activeDiff = diffs.find((row) => row.key === active) || null;
        const doc = activeDiff === null ? (tabs.find((row) => row.rel === active && row.cwd === cwd) || null) : null;
        // The status bar's line/column, kept out of React: see syncCaret.
        const caretAt = React.useRef({ line: 1, col: 1 });
        // Newline offsets for the open document. Rebuilt when `doc` changes,
        // so a click does not rescan the file to learn its line number.
        const lineStartsRef = React.useRef({ doc: null, starts: [0] });
        const caretLineRef = React.useRef(null);
        const caretColRef = React.useRef(null);
        // The identifier whose uses are tinted: { word, at, rel }, set by a
        // double-click. The rel keeps a pin made in one file from lighting up
        // whatever matches in the next one. A later click in the editor, or
        // leaving the editor, clears it so the tint does not linger.
        const [usagePin, setUsagePin] = React.useState(null);
        // `at` is the offset of the hit the last Enter landed on, -1 while the
        // query has not been stepped through yet. It is the only state the
        // find bar and the paint have to agree on.
        const [find, setFind] = React.useState({ open: false, query: "", at: -1, caseSensitive: false });
        const [popup, setPopup] = React.useState(null);
        // A half of the plugin that failed to load (see `reportChunkFailure`).
        // Shown once here, in the status bar, where the missing button would
        // have been: silently losing Run or Git reads as "no such feature".
        const [chunkError, setChunkError] = React.useState(() => {
          const errors = window.__dshIdeaChunkErrors || {};
          const first = Object.keys(errors)[0];
          return first === undefined ? null : String(errors[first]).slice(0, 200);
        });
        React.useEffect(() => {
          const show = (event) => {
            const detail = event && event.detail ? event.detail : null;
            if (detail && detail.message) setChunkError(String(detail.message).slice(0, 200));
          };
          window.addEventListener("dsh-idea-chunk-error", show);
          return () => window.removeEventListener("dsh-idea-chunk-error", show);
        }, []);
        // Jump-target flash: { id, top, height } painted over the scroller.
        const [flash, setFlash] = React.useState(null);
        // Gutter checks from the last SQL run in a file: { rel, marks }.
        const [sqlMarks, setSqlMarks] = React.useState(null);
        const flashSeq = React.useRef(0);
        const popupAt = React.useRef({ x: 80, y: 80 });
        const [status, setStatus] = React.useState("");
        // Status carries its own tone: "saved" is neutral, everything else is
        // an error. Comparing the translated string (as this used to do) breaks
        // the moment the wording or the language changes.
        const [statusOk, setStatusOk] = React.useState(false);
        const showStatus = (text, ok) => {
          setStatus(text);
          setStatusOk(ok === true);
        };
        // A short-lived notice from another half (the SQL console reports a
        // failed run this way) shows up in this panel's status bar, which is
        // the only place it can say something without a dialog.
        React.useEffect(() => {
          const show = (event) => {
            const detail = event && event.detail ? event.detail : null;
            if (detail && detail.text) showStatus(String(detail.text), detail.tone !== "error");
          };
          window.addEventListener("dsh-idea-notice", show);
          return () => window.removeEventListener("dsh-idea-notice", show);
        }, []);
        // The Git dock's on/off state, so the status bar can offer the toggle
        // without the top strip growing a Git tab again.
        const [dockOn, setDockOn] = React.useState(() => document.documentElement.dataset[GIT_DOCK_ATTR] === "1");
        const [gitReady, setGitReady] = React.useState(() => window.__dshGitPanel !== undefined && window.__dshGitPanel !== null);
        // The run panel is its own dock beside Git's, so the status bar offers
        // both toggles; each reflects the plugin that owns it.
        const [runOn, setRunOn] = React.useState(() => document.documentElement.dataset[RUN_DOCK_ATTR] === "1");
        const [runReady, setRunReady] = React.useState(() => window.__dshRunPanel !== undefined && window.__dshRunPanel !== null);
        const [dbDockOn, setDbDockOn] = React.useState(() => document.documentElement.dataset[DB_DOCK_ATTR] === "1");
        const [dbDockReady, setDbDockReady] = React.useState(() => window.__dshDatabaseDock !== undefined && window.__dshDatabaseDock !== null);
        // Whether the database half can run a .sql file. It boots as its own
        // async chunk, so on the first paint it is usually absent; the status
        // bar reads this instead of the live global so Run appears (or hides)
        // once that chunk lands, without a reload.
        const [sqlRunReady, setSqlRunReady] = React.useState(() => sqlRunApi() !== null);
        React.useEffect(() => {
          const syncDock = () => setDockOn(document.documentElement.dataset[GIT_DOCK_ATTR] === "1");
          const syncGit = () => setGitReady(window.__dshGitPanel !== undefined && window.__dshGitPanel !== null);
          const syncRunDock = () => setRunOn(document.documentElement.dataset[RUN_DOCK_ATTR] === "1");
          const syncRun = () => setRunReady(window.__dshRunPanel !== undefined && window.__dshRunPanel !== null);
          const syncDbDock = () => setDbDockOn(document.documentElement.dataset[DB_DOCK_ATTR] === "1");
          const syncDbDockReady = () => setDbDockReady(window.__dshDatabaseDock !== undefined && window.__dshDatabaseDock !== null);
          const syncDb = () => {
            const ready = window.__dshDatabaseHotkeys !== undefined && window.__dshDatabaseHotkeys !== null;
            setDbStrip((prev) => prev || ready);
          };
          const syncDbWork = (event) => {
            const detail = event && event.detail;
            const consoles = detail && Array.isArray(detail.consoles) ? detail.consoles.length : 0;
            const tables = detail && Array.isArray(detail.tables) ? detail.tables.length : 0;
            setDbStrip(consoles + tables > 0);
          };
          window.addEventListener("dsh-git-dock", syncDock);
          window.addEventListener("dsh-git-ready", syncGit);
          window.addEventListener("dsh-run-dock", syncRunDock);
          window.addEventListener("dsh-run-ready", syncRun);
          window.addEventListener("dsh-db-dock", syncDbDock);
          window.addEventListener("dsh-database-ready", syncDb);
          window.addEventListener("dsh-database-ready", syncDbDockReady);
          window.addEventListener("dsh-database-work", syncDbWork);
          const syncSqlRun = () => setSqlRunReady(sqlRunApi() !== null);
          window.addEventListener("dsh-database-ready", syncSqlRun);
          syncDock();
          syncGit();
          syncRunDock();
          syncRun();
          syncDb();
          syncDbDock();
          syncDbDockReady();
          return () => {
            window.removeEventListener("dsh-git-dock", syncDock);
            window.removeEventListener("dsh-git-ready", syncGit);
            window.removeEventListener("dsh-run-dock", syncRunDock);
            window.removeEventListener("dsh-run-ready", syncRun);
            window.removeEventListener("dsh-db-dock", syncDbDock);
            window.removeEventListener("dsh-database-ready", syncDb);
            window.removeEventListener("dsh-database-ready", syncDbDockReady);
            window.removeEventListener("dsh-database-work", syncDbWork);
            window.removeEventListener("dsh-database-ready", syncSqlRun);
          };
        }, []);
        const docRef = React.useRef(null);
        const tabsRef = React.useRef([]);
        const inputRef = React.useRef(null);
        const cmViewRef = React.useRef(null);
        const cmDocKeyRef = React.useRef("");
        const [sqlCmMod, setSqlCmMod] = React.useState(() => window.__ddbCodeMirror || null);
        const [cmDirty, setCmDirty] = React.useState(false);
        const cmDirtyRef = React.useRef(false);
        cmDirtyRef.current = cmDirty;
        const paintRef = React.useRef(null);
        const scrollerRef = React.useRef(null);
        const gutterRef = React.useRef(null);
        const runMarkRef = React.useRef(null);
        const caretRef = React.useRef(null);
        const seekRef = React.useRef(null);
        const backRef = React.useRef([]);
        const fwdRef = React.useRef([]);
        const cacheRef = React.useRef(null);
        const findRef = React.useRef(null);
        // What the paint is currently tinted with: { el, doc, key }. Lets the
        // tint effect skip a redraw that would produce the same pixels.
        const markRef = React.useRef({ el: null, doc: null, key: "" });
        const mdScrollRef = React.useRef(null);
        const diffRef = React.useRef(null);
        const diffsRef = React.useRef([]);
        const diffScrollRef = React.useRef(null);
        const gitPaneRef = React.useRef(null);
        const dbPaneRef = React.useRef(null);
        const activeRef = React.useRef("");
        const savingRef = React.useRef(false);
        // Generation of the last /read issued by openRel. Clicking A then B while
        // A is still in flight used to land A last, so the tab that opened was
        // whatever the network finished last rather than what was clicked.
        const openSeqRef = React.useRef(0);
        // Teardown of the window pointer listeners an active drag installed;
        // unmounting mid-drag must not leave them on window for good.
        const dragCleanupRef = React.useRef(null);
        React.useEffect(() => () => {
          if (dragCleanupRef.current !== null) dragCleanupRef.current();
        }, []);
        docRef.current = doc;
        activeRef.current = active;
        diffRef.current = activeDiff;
        diffsRef.current = diffs;

        // The Git chunk mounts its panel into `.dce-gitpane`. That element is
        // absent while this page is parked off-screen, and it appears when the
        // column opens, so the signal has to follow `paintEditor` — a mount-only
        // effect would fire while the pane was still missing and never again.
        React.useEffect(() => {
          if (!paintEditor) return undefined;
          try { window.dispatchEvent(new CustomEvent("dsh-editor-dock")); } catch {}
          return () => {
            try { window.dispatchEvent(new CustomEvent("dsh-editor-dock")); } catch {}
          };
        }, [paintEditor]);
        // The database half reports each file run. Marks are offsets in the
        // buffer that ran; if the user has typed since, shift them onto now.
        React.useEffect(() => {
          const onMarks = (event) => {
            const detail = event && event.detail;
            if (!detail || typeof detail.rel !== "string" || !Array.isArray(detail.marks)) return;
            const current = docRef.current;
            let marks = detail.marks;
            if (current && current.rel === detail.rel && typeof detail.text === "string" && current.text !== detail.text) {
              marks = shiftSqlMarks(marks, detail.text, current.text);
            }
            setSqlMarks({ rel: detail.rel, marks });
          };
          window.addEventListener("dsh-sql-run-marks", onMarks);
          return () => window.removeEventListener("dsh-sql-run-marks", onMarks);
        }, []);
        const sqlTextRef = React.useRef(null);
        React.useEffect(() => {
          if (!doc || doc.binary) {
            sqlTextRef.current = null;
            return;
          }
          const prev = sqlTextRef.current;
          sqlTextRef.current = { rel: doc.rel, text: doc.text };
          if (!prev || prev.rel !== doc.rel || prev.text === doc.text) return;
          setSqlMarks((cur) => {
            if (!cur || cur.rel !== doc.rel || !cur.marks || !cur.marks.length) return cur;
            const marks = shiftSqlMarks(cur.marks, prev.text, doc.text);
            return marks === cur.marks ? cur : { rel: cur.rel, marks };
          });
        }, [doc]);
        React.useLayoutEffect(() => {
          const scroller = scrollerRef.current;
          const marks = runMarkRef.current;
          if (scroller && marks) marks.scrollTop = scroller.scrollTop;
        }, [sqlMarks, doc]);
        // The commit window claims 68% through `data-dsh-git-tall`, and a pane
        // the user has already dragged carries `data-sized` to opt out of that
        // default. Drop the opt-out on every fresh raise, so reopening the
        // window gives the tall layout back instead of inheriting the last
        // dragged height.
        React.useEffect(() => {
          const root = document.documentElement;
          const settle = () => {
            const pane = gitPaneRef.current;
            if (pane === null) return;
            if (root.dataset.dshGitTall === "1") delete pane.dataset.sized;
          };
          const observer = new MutationObserver(settle);
          observer.observe(root, { attributes: true, attributeFilter: ["data-dsh-git-tall"] });
          return () => observer.disconnect();
        }, []);
        tabsRef.current = tabs;
        const setDoc = (next) => {
          if (typeof next === "function") {
            // Tabs are keyed by rel+cwd: two conversations can hold the same
            // rel, so matching rel alone would edit the other session's tab.
            const current = docRef.current;
            const rel = current && current.rel;
            const root = current && current.cwd;
            setTabs((prev) => prev.map((row) => {
              if (row.rel !== rel || row.cwd !== root) return row;
              const value = next(row);
              if (value && value.rel === row.rel) {
                if (row.preview && row.preview !== value.preview) revokePreviewUrl(row.preview);
                return value;
              }
              return row;
            }));
            return;
          }
          if (next === null) return;
          setTabs((prev) => {
            const at = prev.findIndex((row) => row.rel === next.rel && row.cwd === next.cwd);
            if (at < 0) {
              const appended = prev.concat([next]);
              // Cap clean tabs so opening dozens of files/PDFs/images does not retain
              // unbounded buffers for the page lifetime; dirty tabs are never evicted.
              if (appended.length > 24) {
                const evict = appended.findIndex((row) => (
                  row !== next
                  && row.rel !== activeRef.current
                  && (row.binary || row.stub || (row.text === row.saved && row.eol === row.savedEol))
                ));
                if (evict >= 0) {
                  revokePreviewUrl(appended[evict] && appended[evict].preview);
                  appended.splice(evict, 1);
                }
              }
              return appended;
            }
            const prevRow = prev[at];
            if (prevRow && prevRow.preview && prevRow.preview !== next.preview) revokePreviewUrl(prevRow.preview);
            const copy = prev.slice();
            copy[at] = next;
            return copy;
          });
          setActive(next.rel);
        };
        const cwdRef = React.useRef("");
        cwdRef.current = cwd;
        // A listing that returns after this page has unmounted must not setState.
        const pageAlive = React.useRef(true);
        React.useEffect(() => () => {
          pageAlive.current = false;
          tabsRef.current.forEach((row) => revokePreviewUrl(row && row.preview));
        }, []);

        const isSqlFile = doc !== null && !doc.binary && doc.lang && doc.lang.id === "sql";
        const useSqlCm = isSqlFile && sqlCmMod !== null;
        const sqlDocKey = doc !== null ? (doc.cwd + "\0" + doc.rel) : "";
        React.useEffect(() => {
          if (!isSqlFile || sqlCmMod !== null) return undefined;
          let alive = true;
          loadSqlCodeMirror().then((mod) => { if (alive && mod) setSqlCmMod(mod); }).catch(() => {});
          return () => { alive = false; };
        }, [isSqlFile, sqlCmMod]);
        React.useEffect(() => {
          setCmDirty(false);
        }, [sqlDocKey]);

        const liveTextOf = (current) => {
          if (current === null || current.binary) return "";
          const cmView = cmViewRef.current;
          if (cmView && cmDocKeyRef.current === (current.cwd + "\0" + current.rel)) {
            return cmView.state.doc.toString();
          }
          return String(current.text || "");
        };
        const isTabDirty = (row) => {
          if (!row || row.binary || row.stub) return false;
          if (row.text !== row.saved || row.eol !== row.savedEol) return true;
          return cmDirtyRef.current && cmDocKeyRef.current === (row.cwd + "\0" + row.rel);
        };
        const focusActiveEditor = () => {
          try {
            if (cmViewRef.current) { cmViewRef.current.focus(); return; }
            if (inputRef.current) inputRef.current.focus();
          } catch {}
        };
        const setCaretLabels = (line, col) => {
          const prev = caretAt.current;
          if (prev.line === line && prev.col === col) return;
          caretAt.current = { line, col };
          if (caretLineRef.current !== null) caretLineRef.current.textContent = t("line") + " " + line;
          if (caretColRef.current !== null) caretColRef.current.textContent = t("col") + " " + col;
        };
        const syncCmTextToTab = (key, nextText) => {
          const sep = key.indexOf("\0");
          if (sep < 0) return;
          const root = key.slice(0, sep);
          const rel = key.slice(sep + 1);
          setTabs((prev) => prev.map((row) => (
            row.cwd === root && row.rel === rel && row.text !== nextText
              ? { ...row, text: nextText, stub: false }
              : row
          )));
        };

        if (useSqlCm) {
          lineStartsRef.current = { doc, starts: [0] };
        } else if (lineStartsRef.current.doc !== doc) {
          lineStartsRef.current = {
            doc,
            starts: doc !== null && !doc.binary ? lineStartsOf(doc.text) : [0]
          };
        }
        const dirty = doc !== null && !doc.binary && (
          (useSqlCm && cmDirty) || doc.text !== doc.saved || doc.eol !== doc.savedEol
        );
        const paint = React.useMemo(() => {
          if (useSqlCm || doc === null || doc.binary) {
            cacheRef.current = null;
            return { html: "", ranges: [] };
          }
          const text = String(doc.text || "");
          const dump = doc.lang && doc.lang.id === "sql" && sqlDump(text);
          if (dump || text.length > PAINT_TEXT_MAX) {
            cacheRef.current = null;
            return { html: HIGHLIGHT_API ? "" : escapeHtml(text), ranges: [] };
          }
          try {
            const result = paintDocument(text, doc.lang.id, cacheRef.current, HIGHLIGHT_API, HIGHLIGHT_API ? SYNTAX_RANGE_MAX : 0);
            cacheRef.current = result.cache;
            return { html: result.html, ranges: result.ranges || [] };
          } catch {
            cacheRef.current = null;
            return { html: HIGHLIGHT_API ? "" : escapeHtml(text), ranges: [] };
          }
        }, [doc, useSqlCm]);
        const painted = paint.html;
        const syntaxRanges = paint.ranges;
        // Every hit of the query, recomputed with the text: the paint tints all
        // of them and marks the one `at`, and the bar counts them. Skipped on
        // the same size budget as the usage marks — a one-character query in a
        // huge file would otherwise cost a range per character per keystroke.
        const findHits = React.useMemo(() => {
          if (!find.open || find.query === "" || doc === null || doc.binary) return [];
          const text = liveTextOf(doc);
          if (text.length > USAGE_TEXT_MAX) return [];
          return findRanges(text, find.query, find.caseSensitive === true);
        }, [find.open, find.query, find.caseSensitive, doc]);
        // Markdown opens rendered. The switch is a preference, not per-tab
        // state: a reader who prefers source keeps every .md file in source
        // until they say otherwise, and the choice survives a reload.
        const [mdView, setMdView] = React.useState(readMdView);
        const isMd = doc !== null && !doc.binary && doc.lang.id === "md";
        const mdPreview = isMd && mdView === "preview";
        const mdPreviewRef = React.useRef(false);
        mdPreviewRef.current = mdPreview;
        const mdHtml = React.useMemo(() => {
          if (!mdPreview || doc === null) return "";
          try { return renderMarkdown(doc.text, t("copy")); } catch { return '<pre class="dce-md-pre"><code>' + escapeHtml(doc.text) + "</code></pre>"; }
        }, [mdPreview, doc === null ? "" : doc.text, uiLang]);
        const setMdMode = (next) => {
          setMdView(next);
          try { window.localStorage.setItem(MD_VIEW_KEY, next); } catch {}
        };
        const toggleMdView = () => {
          const next = mdPreview ? "edit" : "preview";
          setMdMode(next);
          if (next === "edit") {
            window.setTimeout(() => { try { if (inputRef.current) inputRef.current.focus(); } catch {} }, 0);
          }
        };
        // Copy buttons are written by renderMarkdown, so one delegated click on
        // the scroll pane serves every block: no per-block handler, no second
        // copy of the source in the markup.
        const copyCode = (event) => {
          const target = event.target;
          if (target === null || typeof target.closest !== "function") return;
          const button = target.closest(".dce-md-copy");
          if (button === null) return;
          const block = button.closest(".dce-md-code");
          const code = block === null ? null : block.querySelector("code");
          if (code === null) return;
          const text = code.textContent || "";
          const done = () => {
            button.dataset.copied = "true";
            button.textContent = t("copied");
            window.setTimeout(() => {
              try { button.dataset.copied = "false"; button.textContent = t("copy"); } catch {}
            }, 1200);
          };
          const legacy = () => {
            try {
              const area = document.createElement("textarea");
              area.value = text;
              area.setAttribute("readonly", "");
              area.style.position = "fixed";
              area.style.top = "-1000px";
              document.body.appendChild(area);
              area.select();
              const ok = document.execCommand("copy");
              document.body.removeChild(area);
              if (ok) done();
              else showStatus(t("copyFailed"), false);
            } catch { showStatus(t("copyFailed"), false); }
          };
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(done, legacy);
          } else legacy();
        };

        /**
         * Keep `pos` inside the scroller.
         *
         * The textarea is an overlay pinned at scroll 0: its own scroll would
         * slide the caret off the glyphs. Chromium reveals a caret by scrolling
         * that overlay, and once the reveal is undone it stops repeating the
         * arrow — the caret freezes on the clipped edge. Scroll the scroller
         * instead. `key` biases one step ahead so the next repeat still has a
         * cell in view; without it the browser refuses the move.
         */
        const placeCaret = (el, key) => {
          const scroller = scrollerRef.current;
          const current = docRef.current;
          if (scroller === null || el === null || current === null || current.binary) return;
          const text = current.text;
          if (typeof text !== "string") return;
          const raw = el.selectionDirection === "backward" ? (el.selectionStart || 0) : (el.selectionEnd || 0);
          const at = Math.max(0, Math.min(raw, text.length));
          const starts = lineStartsRef.current.doc === current ? lineStartsRef.current.starts : lineStartsOf(text);
          const index = lineIndexAt(starts, at);
          const sample = paintRef.current || el;
          const box = editorMetrics(sample);
          let top = box.pad + index * box.lh;
          let left = 12 + measureWidth(sample, text.slice(starts[index], at));
          // Bias only when that step exists. Holding Down on the last line
          // would otherwise walk the scroller into the padding forever.
          if (key === "ArrowDown" && index < starts.length - 1) top += box.lh;
          else if (key === "ArrowUp" && index > 0) top -= box.lh;
          else if (key === "ArrowRight" && at < text.length) left += box.ch;
          else if (key === "ArrowLeft" && at > 0) left -= box.ch;
          const viewTop = scroller.scrollTop;
          const viewBottom = viewTop + scroller.clientHeight;
          if (top < viewTop) scroller.scrollTop = Math.max(0, top);
          else if (top + box.lh > viewBottom) scroller.scrollTop = Math.max(0, top + box.lh - scroller.clientHeight);
          const viewLeft = scroller.scrollLeft;
          const viewRight = viewLeft + scroller.clientWidth;
          if (left < viewLeft + 12) scroller.scrollLeft = Math.max(0, left - 12);
          else if (left + box.ch > viewRight - 16) scroller.scrollLeft = Math.max(0, left + box.ch - scroller.clientWidth + 16);
        };
        /**
         * Line and column of the caret, written straight into the status bar.
         *
         * These two numbers used to be React state, which meant every click,
         * arrow key and drag re-rendered the whole panel — the file tree, the
         * tabs, the painted block — for a text change in two spans. They change
         * on every pointer move, so they are the last thing that should be
         * driving a render: the value is compared here and only the two label
         * nodes are touched.
         */
        const caretRafRef = React.useRef(0);
        const syncCaretNow = () => {
          const el = inputRef.current;
          const current = docRef.current;
          if (!el || current === null) return;
          const text = current.text;
          const pos = Math.min(el.selectionDirection === "backward" ? (el.selectionStart || 0) : (el.selectionEnd || 0), text.length);
          const starts = lineStartsRef.current.starts;
          const index = lineIndexAt(starts, pos);
          const line = index + 1;
          const col = pos - starts[index] + 1;
          const prev = caretAt.current;
          if (prev.line !== line || prev.col !== col) {
            caretAt.current = { line, col };
            if (caretLineRef.current !== null) caretLineRef.current.textContent = t("line") + " " + line;
            if (caretColRef.current !== null) caretColRef.current.textContent = t("col") + " " + col;
          }
          placeCaret(el);
        };
        const syncCaret = () => {
          if (typeof window.requestAnimationFrame !== "function") { syncCaretNow(); return; }
          if (caretRafRef.current !== 0) return;
          caretRafRef.current = window.requestAnimationFrame(() => {
            caretRafRef.current = 0;
            syncCaretNow();
          });
        };
        React.useEffect(() => () => {
          if (caretRafRef.current !== 0) {
            window.cancelAnimationFrame(caretRafRef.current);
            caretRafRef.current = 0;
          }
        }, []);
        const resetCaret = () => {
          caretAt.current = { line: 1, col: 1 };
          if (caretLineRef.current !== null) caretLineRef.current.textContent = t("line") + " 1";
          if (caretColRef.current !== null) caretColRef.current.textContent = t("col") + " 1";
        };
        const loadDir = (rel) => {
          const root = cwdRef.current;
          if (root === "") return Promise.resolve();
          return post(API + "/list", { cwd: root, rel }).then((data) => {
            if (!pageAlive.current || cwdRef.current !== root) return;
            setNodes((prev) => ({ ...prev, [rel]: { entries: data.entries || [], error: "" } }));
          }).catch((err) => {
            if (!pageAlive.current || cwdRef.current !== root) return;
            setNodes((prev) => ({ ...prev, [rel]: { entries: [], error: String(err.message || err) } }));
          });
        };
        React.useEffect(() => {
          // Follow this tab's session, not whichever session just became current.
          // The list notifies for every retain during a switch; reading the main
          // stage here used to point a page that was about to unmount at the
          // arriving workspace and reload it on the way out.
          let alive = true;
          const pull = () => {
            if (!alive) return;
            let next = "";
            if (ownSessionId !== "") {
              const sessions = service("sessions");
              const snap = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : undefined;
              const entry = snap && snap.byId ? snap.byId[ownSessionId] : undefined;
              next = entry && typeof entry.cwd === "string" ? entry.cwd : "";
            } else {
              const session = currentSession();
              next = session && session.cwd ? session.cwd : "";
            }
            setCwd((prev) => (prev === next ? prev : next));
          };
          pull();
          const sessions = service("sessions");
          if (!sessions || !sessions.list || typeof sessions.list.subscribe !== "function") {
            return () => { alive = false; };
          }
          const stop = sessions.list.subscribe(pull);
          return () => {
            alive = false;
            if (typeof stop === "function") stop();
          };
        }, [ownSessionId]);
        React.useEffect(() => {
          tabsRef.current.forEach((row) => revokePreviewUrl(row && row.preview));
          cacheRef.current = null;
          setTabs([]);
          setDiffs([]);
          setActive("");
          setPopup(null);
          setMenu(null);
          setTabMenu(null);
          setEdMenu(null);
          setTreeDialog(null);
          setTreeFocusRel("");
          setNodes({});
          setExpanded({ "": true });
          showStatus("");
        }, [cwd]);
        React.useEffect(() => {
          if (cwd === "" || !editorShown) return undefined;
          let cancel = false;
          const timer = window.setTimeout(() => {
            if (cancel) return;
            loadDir("");
            if (restoredCwdRef.current === cwd) return;
            restoredCwdRef.current = cwd;
            if (tabsRef.current.some((row) => row.cwd === cwd) || queuedRel !== "") return;
            try {
              const raw = window.localStorage.getItem("dsh.code-editor.tabs." + cwd);
              if (!raw) return;
              const saved = JSON.parse(raw);
              const rels = Array.isArray(saved && saved.rels) ? saved.rels.filter((r) => typeof r === "string" && r !== "").slice(0, 20) : [];
              if (rels.length === 0) return;
              const target = typeof saved.active === "string" && rels.indexOf(saved.active) >= 0 ? saved.active : rels[0];
              setTabs(rels.map((rel) => ({
                cwd, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: languageOf(rel), binary: false, note: "", stub: true
              })));
              setActive(target);
              openRel(target);
            } catch {}
          }, TREE_LOAD_DELAY_MS);
          return () => {
            cancel = true;
            window.clearTimeout(timer);
          };
        }, [cwd, editorShown]);
        React.useEffect(() => {
          if (cwd === "" || restoredCwdRef.current !== cwd) return;
          const list = tabs.filter((row) => row.cwd === cwd && !row.external).slice(-20).map((row) => row.rel);
          const key = "dsh.code-editor.tabs." + cwd;
          const payload = list.length === 0
            ? ""
            : JSON.stringify({
                rels: list,
                active: list.indexOf(active) >= 0 ? active : list[list.length - 1]
              });
          if (lastSavedTabsRef.current.key === key && lastSavedTabsRef.current.value === payload) return;
          lastSavedTabsRef.current = { key, value: payload };
          try {
            if (payload === "") window.localStorage.removeItem(key);
            else window.localStorage.setItem(key, payload);
          } catch {}
        }, [tabs, active, cwd]);
        React.useEffect(() => {
          if (menu === null && tabMenu === null && edMenu === null && popup === null) return undefined;
          const onPointerDown = (event) => {
            const target = event.target;
            if (menu !== null && menuRef.current !== null && menuRef.current.contains(target)) return;
            if (tabMenu !== null && tabMenuRef.current !== null && tabMenuRef.current.contains(target)) return;
            if (edMenu !== null && edMenuRef.current !== null && edMenuRef.current.contains(target)) return;
            if (popup !== null && popupRef.current !== null && popupRef.current.contains(target)) return;
            if (menu !== null) setMenu(null);
            if (tabMenu !== null) setTabMenu(null);
            if (edMenu !== null) setEdMenu(null);
            if (popup !== null) setPopup(null);
          };
          const onEsc = (event) => {
            if (event.key !== "Escape") return;
            if (menu !== null) { setMenu(null); event.stopPropagation(); }
            if (tabMenu !== null) { setTabMenu(null); event.stopPropagation(); }
            if (edMenu !== null) { setEdMenu(null); event.stopPropagation(); }
          };
          window.addEventListener("pointerdown", onPointerDown, true);
          window.addEventListener("keydown", onEsc, true);
          return () => {
            window.removeEventListener("pointerdown", onPointerDown, true);
            window.removeEventListener("keydown", onEsc, true);
          };
        }, [menu, tabMenu, edMenu, popup]);
        React.useEffect(() => {
          if (treeDialog === null) return undefined;
          window.setTimeout(() => {
            const el = dialogInputRef.current;
            if (el) {
              try { el.focus(); if (treeDialog.kind === "rename") el.select(); } catch {}
            }
          }, 0);
          const onKey = (event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setTreeDialog(null);
            }
          };
          window.addEventListener("keydown", onKey, true);
          return () => window.removeEventListener("keydown", onKey, true);
        }, [treeDialog !== null]);
        React.useEffect(() => {
          const syncMod = (next) => {
            const el = inputRef.current;
            if (el === null) return;
            if (next) {
              if (el.getAttribute("data-dce-mod") !== "1") el.setAttribute("data-dce-mod", "1");
            } else if (el.hasAttribute("data-dce-mod")) {
              el.removeAttribute("data-dce-mod");
            }
          };
          const checkMod = (event) => {
            if (!editorShownRef.current) { syncMod(false); return; }
            const current = docRef.current;
            if (current === null || current.binary) { syncMod(false); return; }
            const primary = IS_MAC
              ? event.metaKey === true && event.ctrlKey !== true
              : event.ctrlKey === true && event.metaKey !== true;
            // ⌘/Ctrl is definition. Option/Alt is implementation. Either one
            // turns the caret into a link; Shift stays a selection gesture.
            const next = event.shiftKey !== true && (event.altKey === true || primary);
            syncMod(next);
          };
          const clearMod = () => syncMod(false);
          window.addEventListener("keydown", checkMod, true);
          window.addEventListener("keyup", checkMod, true);
          window.addEventListener("blur", clearMod);
          return () => {
            window.removeEventListener("keydown", checkMod, true);
            window.removeEventListener("keyup", checkMod, true);
            window.removeEventListener("blur", clearMod);
            syncMod(false);
          };
        }, []);
        React.useEffect(() => {
          if (popup === null) return undefined;
          const onKey = (event) => {
            if (event.key === "Escape") { setPopup(null); return; }
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter") return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === "Enter") {
              const item = popup.items[popup.selected] || popup.items[0];
              setPopup(null);
              if (item) land(item);
              return;
            }
            const delta = event.key === "ArrowDown" ? 1 : -1;
            setPopup((prev) => prev === null ? prev : {
              ...prev,
              selected: (prev.selected + delta + prev.items.length) % prev.items.length
            });
          };
          window.addEventListener("keydown", onKey, true);
          return () => window.removeEventListener("keydown", onKey, true);
        }, [popup]);
        React.useEffect(() => {
          if (popup === null) return;
          const el = document.querySelector(".dce-popitem.dce-on");
          if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
        }, [popup]);
        React.useLayoutEffect(() => {
          const pre = paintRef.current;
          const input = inputRef.current;
          const scroller = scrollerRef.current;
          if (!pre || !input || !scroller) return;
          // Preview does not mount the textarea. Leaving it must size the box
          // even when the document itself did not change, or the input stays
          // at its default couple of rows and clicks on the source miss it.
          // Measuring scrollHeight lays out every span. A large SQL paint does
          // that for long enough that the file looks like it never opened.
          const lines = lineStartsRef.current.starts.length;
          const heavy = lines > 2500 || (doc !== null && String(doc.text || "").length > 24000);
          if (heavy) {
            const est = lines * 18 + 22;
            const nextH = (est >= 1600 ? est : Math.max(est, scroller.clientHeight)) + "px";
            if (input.style.height !== nextH) input.style.height = nextH;
            if (input.style.width !== "100%") input.style.width = "100%";
          } else {
            const nextH = Math.max(pre.scrollHeight, scroller.clientHeight) + "px";
            const nextW = Math.max(pre.scrollWidth, scroller.clientWidth) + "px";
            if (input.style.height !== nextH) input.style.height = nextH;
            if (input.style.width !== nextW) input.style.width = nextW;
          }
          if (caretRef.current !== null) {
            const pos = caretRef.current;
            caretRef.current = null;
            try {
              const s = typeof pos === "object" ? pos.start : pos;
              const e = typeof pos === "object" ? pos.end : pos;
              if (input.selectionStart !== s || input.selectionEnd !== e) {
                input.setSelectionRange(s, e);
              }
            } catch {}
          }
          if (seekRef.current !== null && doc !== null && !doc.binary) {
            const target = seekRef.current;
            seekRef.current = null;
            // A seek that names a file only lands on that file; otherwise one
            // left over from an earlier request would jump whatever opens next.
            if (target.rel !== undefined && target.rel !== null && target.rel !== doc.rel) return;
            const pos = offsetOf(doc.text, target.line, target.character);
            try { input.focus(); input.setSelectionRange(pos, pos); } catch {}
            const sample = paintRef.current || input;
            const lh = parseFloat(window.getComputedStyle(sample).lineHeight);
            if (Number.isFinite(lh)) scroller.scrollTop = Math.max(0, target.line * lh - scroller.clientHeight / 2);
            flashLine(target.line);
          }
        }, [painted, doc, mdPreview]);
        // Syntax colour lives in the Highlight registry, over one text node,
        // scoped to the visible viewport window (+ overscan) so Blink's
        // PrePaint/Paint only ever touches ~200-400 ranges instead of thousands.
        const syntaxRangesRef = React.useRef(syntaxRanges);
        syntaxRangesRef.current = syntaxRanges;
        const hlWinRef = React.useRef({ doc: null, ranges: null, topLine: -99999, raf: 0 });
        const clearSyntaxHighlights = () => {
          hlWinRef.current.topLine = -99999;
          hlWinRef.current.doc = null;
          hlWinRef.current.ranges = null;
          try {
            for (let i = 0; i < SYNTAX_NAMES.length; i++) CSS.highlights.delete(SYNTAX_NAMES[i]);
          } catch {}
        };
        const paintSyntaxWindow = (force) => {
          if (!HIGHLIGHT_API) return;
          const curDoc = docRef.current;
          const list = syntaxRangesRef.current;
          if (!editorShownRef.current || mdPreviewRef.current || curDoc === null || curDoc.binary || !list || list.length === 0 || list.length > SYNTAX_RANGE_MAX) {
            clearSyntaxHighlights();
            return;
          }
          const pre = paintRef.current;
          const scroller = scrollerRef.current;
          const node = pre === null ? null : pre.firstChild;
          if (node === null || node.nodeType !== 3 || pre.childNodes.length !== 1) {
            clearSyntaxHighlights();
            return;
          }
          const len = node.nodeValue.length;
          const starts = lineStartsRef.current.starts;
          const box = editorMetrics(pre);
          const lh = box.lh || 18;
          const scrollTop = scroller ? scroller.scrollTop : 0;
          const viewH = scroller ? (scroller.clientHeight || 800) : 800;
          const topLine = Math.max(0, Math.floor((scrollTop - box.pad) / lh));
          const win = hlWinRef.current;
          if (!force && win.doc === curDoc && win.ranges === list && Math.abs(topLine - win.topLine) < 15) return;
          const viewLines = Math.max(25, Math.ceil(viewH / lh));
          const fromLine = Math.max(0, topLine - 20);
          const toLine = Math.min(starts.length - 1, topLine + viewLines + 25);
          const minOff = starts[fromLine] || 0;
          const maxOff = toLine + 1 < starts.length ? starts[toLine + 1] : len;
          // Binary search for the first token whose `end > minOff`.
          let lo = 0;
          let hi = list.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (list[mid].end <= minOff) lo = mid + 1;
            else hi = mid;
          }
          const buckets = { "dce-k": [], "dce-s": [], "dce-c": [], "dce-n": [], "dce-f": [] };
          const owner = pre.ownerDocument;
          let count = 0;
          for (let i = lo; i < list.length && count < SYNTAX_WINDOW_MAX; i++) {
            const token = list[i];
            if (token.start >= maxOff) break;
            const bucket = buckets[token.cls];
            if (bucket === undefined || token.start < 0 || token.end > len || token.start >= token.end) continue;
            bucket.push(makeHighlightRange(owner, node, token.start, token.end));
            count += 1;
          }
          for (let n = 0; n < SYNTAX_NAMES.length; n++) {
            const name = SYNTAX_NAMES[n];
            const pieces = buckets[name];
            if (pieces.length === 0) {
              try { CSS.highlights.delete(name); } catch {}
              continue;
            }
            const hl = new Highlight();
            for (let i = 0; i < pieces.length; i++) hl.add(pieces[i]);
            CSS.highlights.set(name, hl);
          }
          win.doc = curDoc;
          win.ranges = list;
          win.topLine = topLine;
        };
        const scheduleSyntaxWindow = () => {
          if (!HIGHLIGHT_API || hlWinRef.current.raf !== 0) return;
          const list = syntaxRangesRef.current;
          if (!list || list.length === 0) return;
          if (typeof window.requestAnimationFrame !== "function") { paintSyntaxWindow(false); return; }
          hlWinRef.current.raf = window.requestAnimationFrame(() => {
            hlWinRef.current.raf = 0;
            paintSyntaxWindow(false);
          });
        };
        React.useLayoutEffect(() => {
          if (!HIGHLIGHT_API) return undefined;
          paintSyntaxWindow(true);
          return () => {
            if (hlWinRef.current.raf !== 0) {
              window.cancelAnimationFrame(hlWinRef.current.raf);
              hlWinRef.current.raf = 0;
            }
            clearSyntaxHighlights();
          };
        }, [editorShown, syntaxRanges, mdPreview, doc]);
        // Redraw the tinted ranges after every commit. Both sources are explicit:
        // the find bar, and the identifier named by a double-click. Deliberately
        // not the caret — following the caret meant repainting the block on every
        // click, which is what made clicking feel slow. What is on screen is
        // compared before anything is redrawn.
        React.useLayoutEffect(() => {
          const dropMarks = () => {
            clearHighlights();
            markRef.current = { el: null, doc: null, key: "" };
          };
          if (!editorShown) { dropMarks(); return dropMarks; }
          const pre = paintRef.current;
          if (pre === null) return dropMarks;
          const input = inputRef.current;
          const text = doc === null || doc.binary ? "" : doc.text;
          const live = input !== null && !mdPreview && text !== "" && text.length <= USAGE_TEXT_MAX;
          // Find wins while it is open: tinting every hit and every use of the
          // double-clicked word at once is two answers to one question, and the
          // reader is asking the find one.
          let ranges = null;
          let current = -1;
          let name = "";
          let key = "off";
          if (live && findHits.length > 0) {
            ranges = findHits;
            current = find.at;
            name = "dce-hit";
            key = "find\0" + find.query + "\0" + (find.caseSensitive ? "1" : "0") + "\0" + findHits.length + "\0" + find.at;
          } else if (live && usagePin !== null && usagePin.rel === doc.rel) {
            const found = usageRanges(text, usagePin.word);
            // A single hit is the word itself; nothing to compare it against.
            if (found.length > 1) {
              ranges = found;
              current = usagePin.at;
              name = "dce-occ";
              key = "use\0" + usagePin.word + "\0" + usagePin.at;
            }
          }
          // Comparing the element as well catches the paint block being
          // unmounted and rebuilt by the preview toggle: the new node carries no
          // marks, so a key that matches is still a stale screen.
          const seen = markRef.current;
          if (seen.el === pre && seen.doc === doc && seen.key === key) return dropMarks;
          markRef.current = { el: pre, doc, key };
          paintMarks(pre, ranges, current, name);
          // Highlights are document-global. Every exit — including an unchanged
          // key and an unmount — drops them, and forgets the key so the next
          // pass cannot skip a repaint against a screen that no longer has them.
          return dropMarks;
        }, [editorShown, painted, mdPreview, doc, findHits, find.at, usagePin]);
        React.useEffect(() => {
          const onLeave = (event) => {
            if (tabsRef.current.some((row) => isTabDirty(row))) {
              event.preventDefault();
              event.returnValue = "";
            }
          };
          window.addEventListener("beforeunload", onLeave);
          return () => window.removeEventListener("beforeunload", onLeave);
        }, []);
        // Pre-warm the language server for the open file so the first jump
        // does not pay the cold start. Fire and forget: the response is
        // ignored and failures (e.g. no server for the language) are fine.
        // Skipped for project-model servers and very large files, and delayed
        // so flipping through tabs does not start a server per glance; the
        // first definition/reference query starts one anyway.
        React.useEffect(() => {
          if (doc === null || doc.binary || doc.external) return undefined;
          const text = String(doc.text || "");
          if (text.length > WARM_MAX_TEXT) return undefined;
          if (WARM_SKIP_LANGS[doc.lang.id] === true) return undefined;
          const rel = doc.rel;
          const root = doc.cwd;
          const timer = window.setTimeout(() => {
            post(API + "/symbol", { cwd: root, rel, operation: "warmup", line: 0, character: 0 }).catch(() => {});
          }, WARM_DELAY_MS);
          return () => window.clearTimeout(timer);
        }, [doc && doc.rel, doc && doc.cwd]);

        const openAbs = (loc) => {
          const abs = loc.abs || loc.rel;
          const rel = loc.rel || abs;
          if (!abs) {
            showStatus(t("outsideWorkspace"));
            return;
          }
          if (pendingSeek !== null) {
            seekRef.current = pendingSeek;
            pendingSeek = null;
          }
          // A seek names a line, and lines only exist in the source view.
          // Keep parity with openRel: an external .md jump must leave preview.
          if (seekRef.current !== null && languageOf(rel).id === "md") setMdMode("edit");
          const held = tabsRef.current.find((row) => (row.abs && row.abs === abs) || (row.external && row.rel === rel));
          if (held) {
            setActive(held.rel);
            const target = seekRef.current;
            if (target && docRef.current && (docRef.current.abs === abs || docRef.current.rel === rel)) {
              seekRef.current = null;
              window.setTimeout(() => {
                const el = inputRef.current;
                if (!el) return;
                const pos = offsetOf(held.text, target.line, target.character);
                try { el.focus(); el.setSelectionRange(pos, pos); } catch {}
                const scroller = scrollerRef.current;
                const sample = paintRef.current || el;
                const lh = sample ? parseFloat(window.getComputedStyle(sample).lineHeight) : 18;
                if (scroller && Number.isFinite(lh)) {
                  scroller.scrollTop = Math.max(0, target.line * lh - scroller.clientHeight / 2);
                }
                flashLine(target.line);
              }, 0);
            }
            return;
          }
          const root = cwdRef.current;
          const seq = openSeqRef.current + 1;
          openSeqRef.current = seq;
          post(API + "/read", { cwd: root, abs }).then((data) => {
            if (cwdRef.current !== root || openSeqRef.current !== seq) return;
            cacheRef.current = null;
            setDoc({
              cwd: root, rel, abs, external: true,
              text: data.text, saved: data.text,
              eol: data.eol, savedEol: data.eol, bom: data.bom === true,
              lang: languageOf(rel), binary: false, note: ""
            });
            resetCaret();
            setUsagePin(null);
            showStatus(t("externalReadOnly"), true);
            window.setTimeout(focusActiveEditor, 0);
          }).catch((err) => {
            if (cwdRef.current !== root || openSeqRef.current !== seq) return;
            const code = String(err.message || err);
            if (code === "binary" || code === "not-utf8" || code === "too-large") {
              setDoc({
                cwd: root, rel, abs, external: true, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: languageOf(rel), binary: true, note: t(code)
              });
              showStatus("");
              return;
            }
            if (code === "outside" || code === "bad-path") {
              showStatus(t("outsideWorkspace"));
              return;
            }
            showStatus(t(code));
          });
        };
        const openRel = (rel) => {
          if (pendingSeek !== null) {
            seekRef.current = pendingSeek;
            pendingSeek = null;
          }
          // A seek names a line, and lines only exist in the source view:
          // jumping into a rendered .md file returns to the editor first.
          if (seekRef.current !== null && languageOf(rel).id === "md") setMdMode("edit");
          const held = tabsRef.current.find((row) => row.rel === rel && row.cwd === cwdRef.current);
          const readyPreview = officialBinaryPreview(rel) && held && (held.preview || held.excel) && !held.note;
          if (held && held.stub !== true && (readyPreview || !officialBinaryPreview(rel))) {
            setActive(rel);
            const target = seekRef.current;
            if (target && docRef.current && docRef.current.rel === rel) {
              seekRef.current = null;
              // The tab is already on screen, so no load will re-run the seek
              // effect: centre the line here, the way `place` does. Jumping
              // twice inside one file (two hunks of a diff) depends on it.
              window.setTimeout(() => {
                const el = inputRef.current;
                if (!el) return;
                const pos = offsetOf(held.text, target.line, target.character);
                try { el.focus(); el.setSelectionRange(pos, pos); } catch {}
                const scroller = scrollerRef.current;
                const sample = paintRef.current || el;
                const lh = sample ? parseFloat(window.getComputedStyle(sample).lineHeight) : 18;
                if (scroller && Number.isFinite(lh)) {
                  scroller.scrollTop = Math.max(0, target.line * lh - scroller.clientHeight / 2);
                }
                flashLine(target.line);
              }, 0);
            }
            return;
          }
          if (held && held.stub === true) setActive(rel);
          const imageMime = imageMimeOf(rel);
          if (imageMime !== "") {
            const root = cwdRef.current;
            const seq = openSeqRef.current + 1;
            openSeqRef.current = seq;
            post(API + "/image", { cwd: root, rel }).then((data) => {
              if (cwdRef.current !== root || openSeqRef.current !== seq) return;
              const mime = typeof data.mime === "string" && data.mime !== "" ? data.mime : imageMime;
              const payload = typeof data.data === "string" ? data.data : "";
              setDoc({
                cwd: root, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: { id: "image", label: t("image") }, binary: true, note: "",
                image: "data:" + mime + ";base64," + payload
              });
              showStatus("");
            }).catch((err) => {
              if (cwdRef.current !== root || openSeqRef.current !== seq) return;
              const code = String(err.message || err);
              setDoc({
                cwd: root, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: { id: "image", label: t("image") }, binary: true, note: t(code), image: ""
              });
              showStatus("");
            });
            return;
          }
          if (officialBinaryPreview(rel)) {
            const root = cwdRef.current;
            const seq = openSeqRef.current + 1;
            openSeqRef.current = seq;
            const prevUrl = held && held.preview;
            setDoc({
              cwd: root, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
              lang: { id: "preview", label: t("preview") }, binary: true, note: t("loading"),
              preview: "", excel: null
            });
            if (prevUrl) revokePreviewUrl(prevUrl);
            showStatus("");
            loadInEditorPreview(rel, root).then((result) => {
              if (cwdRef.current !== root || openSeqRef.current !== seq) {
                if (result && result.preview) revokePreviewUrl(result.preview);
                return;
              }
              if (!tabsRef.current.some((row) => row.rel === rel && row.cwd === root)) {
                if (result && result.preview) revokePreviewUrl(result.preview);
                return;
              }
              setDoc({
                cwd: root, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: { id: "preview", label: t("preview") }, binary: true, note: "",
                preview: result.kind === "pdf" ? result.preview : "",
                excel: result.kind === "excel" ? result.excel : null
              });
              showStatus("");
            }).catch((err) => {
              if (cwdRef.current !== root || openSeqRef.current !== seq) return;
              if (!tabsRef.current.some((row) => row.rel === rel && row.cwd === root)) return;
              const raw = err && (err.name === "AbortError" ? "timeout" : (err.message || err));
              setDoc({
                cwd: root, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: { id: "preview", label: t("preview") }, binary: true, note: t(previewErrorKey(String(raw))),
                preview: "", excel: null
              });
              showStatus("");
            });
            return;
          }
          const root = cwdRef.current;
          const seq = openSeqRef.current + 1;
          openSeqRef.current = seq;
          post(API + "/read", { cwd: root, rel }).then((data) => {
            if (cwdRef.current !== root || openSeqRef.current !== seq) return;
            cacheRef.current = null;
            setDoc({
              cwd: root, rel, text: data.text, saved: data.text,
              eol: data.eol, savedEol: data.eol, bom: data.bom === true,
              lang: languageOf(rel), binary: false, note: ""
            });
            resetCaret();
            // The pin names a word in the file that just closed; carrying it
            // over would tint whatever happens to match in the next one.
            setUsagePin(null);
            showStatus("");
            window.setTimeout(focusActiveEditor, 0);
          }).catch((err) => {
            if (cwdRef.current !== root || openSeqRef.current !== seq) return;
            const code = String(err.message || err);
            if (code === "binary" || code === "not-utf8" || code === "too-large") {
              setDoc({
                cwd: root, rel, text: "", saved: "", eol: "lf", savedEol: "lf", bom: false,
                lang: languageOf(rel), binary: true, note: t(code)
              });
              showStatus("");
              return;
            }
            showStatus(t(code));
          });
        };
        const save = () => {
          const current = docRef.current;
          if (current === null || current.binary) return;
          if (current.external) { showStatus(t("externalReadOnly")); return; }
          const liveText = liveTextOf(current);
          if (liveText === current.saved && current.eol === current.savedEol) {
            if (cmDirtyRef.current) setCmDirty(false);
            return;
          }
          if (savingRef.current) return;
          savingRef.current = true;
          // `base` is a SHA-256 of the text this tab last loaded or wrote. The
          // server hashes what is on disk and refuses the overwrite when
          // someone else (an agent, another editor) changed the file in the
          // meantime, instead of silently clobbering their work. Hashing needs
          // crypto.subtle (secure context only); without it the check is
          // skipped and saving behaves as before.
          const shaOf = async (value) => {
            const subtle = window.crypto && window.crypto.subtle;
            if (!subtle) return undefined;
            try {
              const digest = await subtle.digest("SHA-256", new TextEncoder().encode(value));
              return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
            } catch { return undefined; }
          };
          // A .sql file the console has bound to a connection is written with
          // the `-- @dsh-connection` line (and, the first time, its
          // `-- datasource:` header) added. The console owns that binding, so it
          // is applied here, synchronously with the save: a header added by the
          // console after the write would be overwritten by this buffer.
          const hook = /\.sql$/i.test(current.rel) ? savedTextHook(current.rel) : undefined;
          // The bound text is what gets written, but the buffer is only
          // rewritten once the write lands: a failed save must not leave
          // `current` mutated behind React's back.
          let text = liveText;
          if (hook && typeof hook.bind === "function") {
            try { text = hook.bind(text); } catch {}
          }
          Promise.resolve(shaOf(current.saved)).then((base) => post(API + "/write", {
            cwd: current.cwd, rel: current.rel, text, eol: current.eol, bom: current.bom,
            base
          })).then(() => {
            if (hook && typeof hook.onSaved === "function") {
              try { hook.onSaved(text); } catch {}
            }
            const curLive = liveTextOf(current);
            const untouched = curLive === liveText;
            if (untouched && cmDocKeyRef.current === (current.cwd + "\0" + current.rel)) {
              setCmDirty(false);
            }
            setTabs((prev) => prev.map((row) => {
              if (row.rel !== current.rel || row.cwd !== current.cwd) return row;
              // Typing during the write leaves the newer text alone; only the
              // saved baseline moves (and the buffer follows when it did not).
              return untouched
                ? { ...row, text, saved: text, savedEol: current.eol, stub: false }
                : { ...row, saved: text, savedEol: current.eol, stub: false };
            }));
            showStatus(t("saved"), true);
          }).catch((err) => {
            showStatus(t(String(err.message || err)));
          }).finally(() => { savingRef.current = false; });
        };
        const forceCloseFileTab = (rel, targetCwd) => {
          const root = targetCwd || cwdRef.current;
          const gone = tabsRef.current.find((row) => row.rel === rel && row.cwd === root);
          if (gone) revokePreviewUrl(gone.preview);
          const rest = tabsRef.current.filter((row) => !(row.rel === rel && row.cwd === root));
          setTabs(rest);
          if (activeRef.current === rel) {
            const sameCwd = rest.filter((row) => row.cwd === cwdRef.current);
            setActive(sameCwd.length ? sameCwd[sameCwd.length - 1].rel : (diffsRef.current.length ? diffsRef.current[diffsRef.current.length - 1].key : ""));
            showStatus("");
            setPopup(null);
          }
        };
        const closeFileTab = (rel) => {
          const target = tabsRef.current.find((row) => row.rel === rel && row.cwd === cwdRef.current);
          if (!target) return;
          if (isTabDirty(target)) {
            setTreeDialog({ kind: "discard", rel: target.rel, cwd: target.cwd, name: target.rel.split("/").pop() });
            return;
          }
          forceCloseFileTab(target.rel, target.cwd);
        };
        const closeDiffTab = (key) => {
          const rest = diffsRef.current.filter((row) => row.key !== key);
          setDiffs(rest);
          if (activeRef.current === key) {
            const files = tabsRef.current.filter((row) => row.cwd === cwdRef.current);
            setActive(files.length ? files[files.length - 1].rel : (rest.length ? rest[rest.length - 1].key : ""));
            showStatus("");
            setPopup(null);
          }
        };
        const closeOtherTabs = (keepId, isDiff) => {
          const files = tabsRef.current.filter((row) => row.cwd === cwdRef.current);
          const dirtyFiles = files.filter((row) => (isDiff || row.rel !== keepId) && isTabDirty(row));
          const keptFiles = isDiff ? [] : files.filter((row) => row.rel === keepId);
          const stay = new Set(keptFiles.concat(dirtyFiles));
          files.forEach((row) => { if (!stay.has(row)) revokePreviewUrl(row.preview); });
          setTabs((prev) => prev.filter((row) => row.cwd !== cwdRef.current).concat(keptFiles).concat(dirtyFiles));
          setDiffs((prev) => (isDiff ? prev.filter((row) => row.key === keepId) : []));
          setActive(keepId);
          setPopup(null);
        };
        const closeAllEditorTabs = () => {
          const dirtyFiles = tabsRef.current.filter((row) => row.cwd === cwdRef.current && isTabDirty(row));
          const stay = new Set(dirtyFiles);
          tabsRef.current.forEach((row) => {
            if (row.cwd === cwdRef.current && !stay.has(row)) revokePreviewUrl(row.preview);
          });
          setTabs((prev) => prev.filter((row) => row.cwd !== cwdRef.current).concat(dirtyFiles));
          setDiffs([]);
          setActive(dirtyFiles.length ? dirtyFiles[0].rel : "");
          setPopup(null);
          showStatus("");
        };
        const closeDoc = () => {
          const shown = diffRef.current;
          if (shown !== null) {
            closeDiffTab(shown.key);
            return;
          }
          const current = docRef.current;
          if (current === null) return;
          closeFileTab(current.rel);
        };

        /**
         * Show a unified diff in the editor area.
         *
         * The Git panel owns the diff — it knows the revision and the working
         * tree — and hands over the text plus one row per line. This only
         * renders it, so no Git knowledge leaks into the editor.
         *
         * A diff opened while another diff is on screen replaces it: stepping
         * through a change list with ↑/↓ should move one preview, not leave a
         * tab behind for every file visited.
         */
        const openDiff = (meta) => {
          if (meta === null || typeof meta !== "object") return;
          const key = String(meta.key || "");
          if (key === "") return;
          const path = String(meta.path || "");
          const row = {
            key,
            path,
            hash: String(meta.hash || ""),
            title: String(meta.title || (path === "" ? t("diffTab") : path.split("/").pop())),
            line: Number(meta.line) > 0 ? Math.floor(Number(meta.line)) : 0,
            text: String(meta.text || ""),
            rows: Array.isArray(meta.rows) ? meta.rows : []
          };
          setDiffs((prev) => {
            const at = prev.findIndex((item) => item.key === key);
            if (at >= 0) {
              const copy = prev.slice();
              copy[at] = row;
              return copy;
            }
            const shown = prev.findIndex((item) => item.key === activeRef.current);
            if (shown >= 0 && meta.replace !== false) {
              const copy = prev.slice();
              copy[shown] = row;
              return copy;
            }
            const next = prev.concat([row]);
            return next.length > MAX_DIFF_TABS ? next.slice(next.length - MAX_DIFF_TABS) : next;
          });
          showStatus("");
          setPopup(null);
          setActive(key);
        };
        const openFind = () => {
          // Find works on the textarea, which the preview does not mount.
          // Rather than fail silently, ⌘F on a rendered Markdown file drops
          // back to the source — that is what the reader was about to do.
          if (mdPreviewRef.current) setMdMode("edit");
          setFind((prev) => ({ open: true, query: prev.query, at: -1, caseSensitive: prev.caseSensitive === true }));
          window.setTimeout(() => { try { findRef.current && findRef.current.focus(); findRef.current && findRef.current.select(); } catch {} }, 0);
        };
        // Blink a highlight band over the landed line. The caret alone is a
        // 1px sliver that is easy to miss in a long file after a jump.
        const flashLine = (line) => {
          const sample = paintRef.current || inputRef.current;
          const lh = sample ? parseFloat(window.getComputedStyle(sample).lineHeight) : 18;
          if (!Number.isFinite(lh) || lh <= 0) return;
          flashSeq.current += 1;
          // The paint block pads 6px above line 0.
          setFlash({ id: flashSeq.current, top: 6 + line * lh, height: lh });
        };
        const place = (line, character) => {
          // The caret lives in the textarea, which the preview does not mount.
          // Switch first, then land once the editor is on screen.
          if (mdPreviewRef.current) {
            mdPreviewRef.current = false;
            setMdMode("edit");
            window.setTimeout(() => place(line, character), 0);
            return;
          }
          const cmView = cmViewRef.current;
          const current = docRef.current;
          if (current === null || current.binary) return;
          if (cmView && cmDocKeyRef.current === (current.cwd + "\0" + current.rel)) {
            const lineNo = Math.max(1, Math.min((Number(line) || 0) + 1, cmView.state.doc.lines));
            const ln = cmView.state.doc.line(lineNo);
            const pos = Math.min(ln.to, ln.from + Math.max(0, Number(character) || 0));
            const EditorView = window.__ddbCodeMirror && window.__ddbCodeMirror.EditorView;
            cmView.dispatch({
              selection: { anchor: pos },
              ...(EditorView ? { effects: EditorView.scrollIntoView(pos, { y: "center" }) } : {}),
            });
            try { cmView.focus(); } catch {}
            setCaretLabels(lineNo, pos - ln.from + 1);
            return;
          }
          const el = inputRef.current;
          if (!el) return;
          const pos = offsetOf(current.text, line, character);
          try { el.focus(); el.setSelectionRange(pos, pos); } catch {}
          const scroller = scrollerRef.current;
          const sample = paintRef.current || el;
          const lh = sample ? parseFloat(window.getComputedStyle(sample).lineHeight) : 18;
          if (scroller && Number.isFinite(lh)) scroller.scrollTop = Math.max(0, line * lh - scroller.clientHeight / 2);
          flashLine(line);
          syncCaret();
        };
        const remember = () => {
          const current = docRef.current;
          const el = inputRef.current;
          if (current === null || current.binary || !el) return;
          const at = positionOf(current.text, el.selectionStart || 0);
          backRef.current.push({ rel: current.rel, line: at.line, character: at.character, abs: current.abs, outside: current.external === true });
          if (backRef.current.length > 40) backRef.current.shift();
          // A fresh jump closes every forward branch that started from an
          // older position, the way browsers and IDEA do.
          fwdRef.current.length = 0;
        };
        const sameOpenFile = (current, loc) => {
          if (current === null || current.binary || !loc) return false;
          if (loc.abs && current.abs && loc.abs === current.abs) return true;
          return current.rel === loc.rel && current.cwd === cwdRef.current;
        };
        const land = (loc) => {
          remember();
          setPopup(null);
          const current = docRef.current;
          if (sameOpenFile(current, loc)) {
            place(loc.line, loc.character);
            return;
          }
          seekRef.current = { line: loc.line, character: loc.character, rel: loc.rel, abs: loc.abs };
          if (loc.outside || loc.abs) openAbs(loc);
          else openRel(loc.rel);
        };
        const symbolSeqRef = React.useRef(0);
        const gotoSymbol = (operation) => {
          const current = docRef.current;
          const el = inputRef.current;
          if (current === null || current.binary || !el) return;
          const seq = ++symbolSeqRef.current;
          const stillHere = () => pageAlive.current && symbolSeqRef.current === seq
            && docRef.current !== null && docRef.current.cwd === current.cwd && docRef.current.rel === current.rel;
          const at = positionOf(current.text, el.selectionStart || 0);
          showStatus("");
          setPopup(null);
          const payload = {
            cwd: current.cwd, rel: current.rel, line: at.line, character: at.character,
            text: current.text
          };
          if (current.abs) payload.abs = current.abs;
          const landList = (locations, emptyKey) => {
            if (!stillHere()) return;
            if (locations.length === 0) { showStatus(t(emptyKey || "noSymbol")); return; }
            if (locations.length === 1) { land(locations[0]); return; }
            setPopup({ x: popupAt.current.x, y: popupAt.current.y + 6, items: locations, selected: 0 });
          };
          // A result that is this declaration. Callers of an override are
          // stored on the interface method, so the declaration's own reference
          // list is only itself and has to be dropped.
          const hereLine = (loc) => loc.line === at.line && (
            (loc.abs && current.abs && loc.abs === current.abs) || loc.rel === current.rel
          );
          const readLocations = (data) => data && Array.isArray(data.locations) ? data.locations : [];
          const ask = (name) => post(API + "/symbol", { ...payload, operation: name });
          post(API + "/symbol", { ...payload, operation }).then((data) => {
            if (!stillHere()) return;
            if (data && data.error === "lsp-unavailable") {
              showStatus(t("lsp-unavailable"));
              return;
            }
            const locations = readLocations(data);
            const selfOnly = locations.length === 1 && hereLine(locations[0]);
            // On a declaration goToDefinition returns nothing or the
            // declaration itself. IDEA-style: offer its references instead,
            // so clicking the method name leads back to the usage. An
            // implementation method's callers resolve to the interface, so
            // when that list is empty, ask for the base method's callers.
            if (operation === "goToDefinition" && (locations.length === 0 || selfOnly)) {
              ask("findReferences").then((data2) => {
                if (!stillHere()) return;
                if (data2 && data2.error === "lsp-unavailable") {
                  showStatus(t("lsp-unavailable"));
                  return;
                }
                const refs = readLocations(data2).filter((loc) => !hereLine(loc));
                if (refs.length > 0 || !selfOnly) { landList(refs); return; }
                ask("goToBase").then((data3) => {
                  if (!stillHere()) return;
                  if (data3 && data3.error === "lsp-unavailable") {
                    showStatus(t("lsp-unavailable"));
                    return;
                  }
                  landList(readLocations(data3).filter((loc) => !hereLine(loc)));
                }).catch((err) => { if (stillHere()) showStatus(t(String(err.message || err))); });
              }).catch((err) => { if (stillHere()) showStatus(t(String(err.message || err))); });
              return;
            }
            landList(locations, operation === "goToImplementation" ? "noImpl" : "noSymbol");
          }).catch((err) => { if (stillHere()) showStatus(t(String(err.message || err))); });
        };
        // Move the caret to a position, opening the file if needed. Shared by
        // back/forward: neither writes a history entry of its own.
        const seek = (target) => {
          const current = docRef.current;
          if (sameOpenFile(current, target)) { place(target.line, target.character); return; }
          seekRef.current = { line: target.line, character: target.character, rel: target.rel, abs: target.abs };
          if (target.abs || target.outside) openAbs(target);
          else openRel(target.rel);
        };
        const snapshot = () => {
          const current = docRef.current;
          const el = inputRef.current;
          if (current === null || current.binary || !el) return null;
          const at = positionOf(current.text, el.selectionStart || 0);
          return { rel: current.rel, line: at.line, character: at.character, abs: current.abs, outside: current.external === true };
        };
        const goBack = () => {
          const prev = backRef.current.pop();
          if (prev === undefined) return;
          const now = snapshot();
          if (now !== null) fwdRef.current.push(now);
          seek(prev);
        };
        const goForward = () => {
          const next = fwdRef.current.pop();
          if (next === undefined) return;
          const now = snapshot();
          if (now !== null) backRef.current.push(now);
          seek(next);
        };
        const caretPopupPos = () => {
          const el = inputRef.current;
          const pre = paintRef.current;
          const current = docRef.current;
          if (el === null || pre === null || current === null || current.binary) return popupAt.current;
          const rect = pre.getBoundingClientRect();
          const pos = Math.min(el.selectionStart || 0, current.text.length);
          const starts = lineStartsRef.current.doc === current ? lineStartsRef.current.starts : lineStartsOf(current.text);
          const index = lineIndexAt(starts, pos);
          const box = editorMetrics(pre);
          const x = rect.left + 12 + measureWidth(pre, current.text.slice(starts[index], pos));
          const y = rect.top + box.pad + (index + 1) * box.lh;
          return {
            x: Math.max(12, Math.min(x, (window.innerWidth || 800) - 320)),
            y: Math.max(12, Math.min(y, (window.innerHeight || 600) - 180))
          };
        };
      // Put the console's binding into `text`: `-- @dsh-connection` first, then
      // a `-- datasource:` header when one was asked for and the text has none.
      const bindSqlText = (text, connId, header) => {
        const source = String(text || "");
        const body = source.replace(/^--\s*@dsh-connection[^\n]*\n/, "");
        let out = typeof connId === "string" && connId !== "" ? "-- @dsh-connection " + connId + "\n" + body : body;
        if (header !== "" && !/^--\s*(?:datasource|data\s*source|数据源)\s*[:：]/im.test(out)) {
          const rest = out.replace(/^-- @dsh-connection [^\n]*\n/, "");
          out = (connId !== "" ? "-- @dsh-connection " + connId + "\n" : "") + "-- datasource: " + header + "\n" + rest;
        }
        return out;
      };
      /**
       * What a save writes for one .sql file, decided by the plugin that owns
       * its connection binding (the SQL console): a `bind` that returns the
       * text to write, or undefined when this file has no binding and the buffer
       * is saved as it is.
       */
      const savedTextHook = (rel) => {
        const api = window.__dshDatabaseHotkeys;
        if (api === undefined || api === null || typeof api.sqlFileBinding !== "function") return undefined;
        let bound = null;
        try { bound = api.sqlFileBinding(rel); } catch { return undefined; }
        if (bound === null) return undefined;
        const connId = typeof bound.connId === "string" ? bound.connId : "";
        let header = "";
        try { header = typeof api.sqlFileHeader === "function" ? String(api.sqlFileHeader(rel) || "") : ""; } catch {}
        return {
          bind: (body) => bindSqlText(body, connId, header),
          onSaved: (written) => {
            if (header !== "" && /^--\s*datasource\s*[:：]/im.test(written) && typeof api.clearSqlFileHeader === "function") {
              try { api.clearSqlFileHeader(rel); } catch {}
            }
          }
        };
      };

      // Only the visible EditorApp instance owns the shared `docApi` and
      // `__dshIdeaRoot` so an off-screen mounted tab cannot hijack them (while
      // the first mounted instance still initializes them immediately).
      if (editorShown || typeof docApi.gitDock !== "function") {
        docApi.closeDoc = closeDoc;
        docApi.save = save;
        docApi.find = openFind;
        docApi.goto = (operation, fromClick) => {
          if (fromClick !== true) popupAt.current = caretPopupPos();
          gotoSymbol(operation);
        };
        docApi.back = goBack;
        docApi.forward = goForward;
        docApi.revealLine = (line) => {
          const n = Number(line);
          if (!Number.isFinite(n) || n < 1) return;
          const current = docRef.current;
          if (current !== null && !current.binary) { place(n - 1, 0); return; }
        };
        docApi.cwd = () => cwdRef.current;
        // The SQL console resolves a `.sql` file against this root when it runs
        // one; it is the session's cwd, exactly what this editor reads with.
        window.__dshIdeaRoot = () => cwdRef.current;
        docApi.currentRel = () => {
          const current = docRef.current;
          return current !== null && !current.binary ? String(current.rel || "") : "";
        };
        docApi.currentFile = () => {
          const current = docRef.current;
          if (current === null || current.binary) return null;
          const cmView = cmViewRef.current;
          if (cmView && cmDocKeyRef.current === (current.cwd + "\0" + current.rel)) {
            const sel = cmView.state.selection.main;
            const start = cmView.state.doc.lineAt(sel.from).number;
            const end = cmView.state.doc.lineAt(sel.to).number;
            return { rel: current.rel, start, end, collapsed: sel.empty };
          }
          const el = inputRef.current;
          if (!el) return { rel: current.rel, start: 1, end: 1, collapsed: true };
          const a = positionOf(current.text, el.selectionStart || 0);
          const b = positionOf(current.text, el.selectionEnd || 0);
          return {
            rel: current.rel,
            start: a.line + 1,
            end: b.line + 1,
            collapsed: el.selectionStart === el.selectionEnd
          };
        };
        // Buffer and selection offsets. Run uses these instead of the saved file.
        docApi.sqlTarget = () => {
          const current = docRef.current;
          if (current === null || current.binary) return null;
          const cmView = cmViewRef.current;
          if (cmView && cmDocKeyRef.current === (current.cwd + "\0" + current.rel)) {
            const sel = cmView.state.selection.main;
            return { rel: current.rel, text: cmView.state.doc.toString(), from: sel.from, to: sel.to };
          }
          const el = inputRef.current;
          const text = current.text || "";
          if (!el) return { rel: current.rel, text, from: 0, to: 0 };
          const a = el.selectionStart || 0;
          const b = el.selectionEnd || 0;
          return { rel: current.rel, text, from: Math.min(a, b), to: Math.max(a, b) };
        };
        docApi.openRel = (rel) => {
          if (cwdRef.current === "") return;
          queuedRel = "";
          openRel(rel);
        };
        docApi.openDiff = (meta) => {
          queuedDiff = null;
          openDiff(meta);
        };
        docApi.activeDiff = () => {
          const shown = diffRef.current;
          return shown === null ? null : { key: shown.key, path: shown.path, hash: shown.hash };
        };
        docApi.diffLine = () => {
          const shown = diffRef.current;
          if (shown === null) return 0;
          const fallback = shown.line > 0 ? shown.line : 0;
          const el = diffScrollRef.current;
          const rows = shown.rows;
          if (el === null || !Array.isArray(rows) || rows.length === 0) return fallback;
          const block = typeof el.querySelector === "function" ? el.querySelector(".dce-diffpre") : null;
          const lh = parseFloat(window.getComputedStyle(block === null ? el : block).lineHeight);
          if (!Number.isFinite(lh) || lh <= 0) return fallback;
          const at = Math.max(0, Math.min(rows.length - 1, Math.floor((el.scrollTop + el.clientHeight / 2 - 6) / lh)));
          const isChange = (row) => row.newLine > 0 && (row.kind === "+" || row.kind === "-");
          for (let i = at; i < rows.length; i++) if (isChange(rows[i])) return rows[i].newLine;
          for (let i = at - 1; i >= 0; i--) if (isChange(rows[i])) return rows[i].newLine;
          return fallback;
        };
        docApi.gitDock = () => gitPaneRef.current;
        docApi.databaseDockHost = () => dbPaneRef.current;
        docApi.showLeftTool = (tool) => applyLeftTool(tool);
        docApi.leftTool = () => leftTool;
        docApi.treeOpen = () => treeOpen;
        docApi.databaseTreeHost = () => dbTreeRef.current;
        docApi.databaseWorkHost = () => dbWorkRef.current;
        docApi.databaseTabsHost = () => dbTabsRef.current;
        docApi.sqlPickHost = () => sqlPickRef.current;
        docApi.activateDatabaseTab = (id) => {
          if (typeof id !== "string" || id === "" || id === "explorer") return;
          setActive(DB_TAB_PREFIX + id);
        };
        docApi.clearDatabaseTab = () => {
          setActive((prev) => {
            if (typeof prev !== "string" || prev.indexOf(DB_TAB_PREFIX) !== 0) return prev;
            const files = tabsRef.current.filter((row) => row.cwd === cwdRef.current);
            if (files.length) return files[files.length - 1].rel;
            const diffsNow = diffsRef.current;
            if (diffsNow.length) return diffsNow[diffsNow.length - 1].key;
            return "";
          });
        };
        docApi.activeDatabaseTab = () => {
          if (typeof active !== "string" || active.indexOf(DB_TAB_PREFIX) !== 0) return "";
          return active.slice(DB_TAB_PREFIX.length);
        };
      }
        React.useEffect(() => {
          if (!editorShown) return;
          const db = typeof active === "string" && active.indexOf(DB_TAB_PREFIX) === 0;
          try { window.dispatchEvent(new CustomEvent("dsh-idea-work-focus", { detail: db ? "database" : "files" })); } catch {}
        }, [active, editorShown]);
        React.useEffect(() => {
          if (!paintEditor || !editorShown) return undefined;
          try { window.dispatchEvent(new CustomEvent("dsh-editor-dock")); } catch {}
        }, [paintEditor, editorShown, leftTool, treeOpen, active]);
        // A .sql file grows the connection and schema pickers. Boot the database
        // half now (it otherwise waits for idle) and tell it the host is up.
        const sqlPickRel = doc !== null && doc.binary !== true && doc.lang && doc.lang.id === "sql" ? doc.rel : "";
        React.useEffect(() => {
          if (sqlPickRel === "") return undefined;
          try { if (typeof window.__dshIdeaLoadDatabase === "function") window.__dshIdeaLoadDatabase(); } catch {}
          try { window.dispatchEvent(new CustomEvent("dsh-editor-dock")); } catch {}
          return undefined;
        }, [sqlPickRel]);
        React.useEffect(() => {
          if (!editorShown || queuedRel === "") return;
          if (cwdRef.current === "") return;
          const rel = queuedRel;
          queuedRel = "";
          openRel(rel);
        });
        React.useEffect(() => {
          if (!editorShown || queuedDiff === null) return;
          const meta = queuedDiff;
          queuedDiff = null;
          openDiff(meta);
        });

        /** Scroll the editor until the range [from, to) is on screen. */
        const revealRange = (from, to) => {
          const scroller = scrollerRef.current;
          const current = docRef.current;
          const sample = paintRef.current || inputRef.current;
          if (scroller === null || current === null || sample === null) return;
          const line = current.text.slice(0, from).split("\n").length - 1;
          const lh = parseFloat(window.getComputedStyle(sample).lineHeight);
          const step = Number.isFinite(lh) && lh > 0 ? lh : 18;
          scroller.scrollTop = Math.max(0, line * step - scroller.clientHeight / 2);
          // Sideways too: a hit on a long line is off screen even once its line
          // is in view. 12px is the paint block's left padding.
          const rowStart = current.text.lastIndexOf("\n", from - 1) + 1;
          const x = 12 + measureWidth(sample, current.text.slice(rowStart, from));
          const wide = measureWidth(sample, current.text.slice(from, to));
          const left = scroller.scrollLeft;
          if (x < left || x + wide > left + scroller.clientWidth - 16) {
            scroller.scrollLeft = Math.max(0, x - Math.floor(scroller.clientWidth / 3));
          }
        };
        /**
         * Step to the next (or previous) hit and land the caret on it.
         *
         * The find field keeps the focus on purpose. Handing it to the textarea
         * turned the second Enter into a newline in the file instead of the
         * next hit — the one thing the box exists for. What the caret would
         * have shown, the paint shows instead: every hit is tinted, the current
         * one marks itself, and the scroll follows, so no focus ring is needed
         * to see where the search went.
         */
        const jump = (back) => {
          const current = docRef.current;
          if (current === null || find.query === "") return;
          const cmView = cmViewRef.current && cmDocKeyRef.current === (current.cwd + "\0" + current.rel) ? cmViewRef.current : null;
          const el = inputRef.current;
          if (!cmView && !el) return;
          const text = cmView ? cmView.state.doc.toString() : current.text;
          const cs = find.caseSensitive === true;
          const needle = cs ? find.query : caseFold(find.query);
          const hay = cs ? text : caseFold(text);
          const selStart = cmView ? cmView.state.selection.main.from : (el.selectionStart || 0);
          const selEnd = cmView ? cmView.state.selection.main.to : (el.selectionEnd || 0);
          let from = selStart;
          const slice = text.slice(selStart, selEnd);
          if (!back && (cs ? slice : caseFold(slice)) === needle) from = selEnd;
          let at = back ? (from <= 0 ? -1 : hay.lastIndexOf(needle, from - 1)) : hay.indexOf(needle, from);
          // Wrapping is what turns a repeated Enter into a sweep of the file
          // rather than a walk that stops dead at the last hit.
          if (at < 0) at = back ? hay.lastIndexOf(needle) : hay.indexOf(needle);
          if (at < 0) { setFind((prev) => ({ ...prev, open: true, at: -1 })); return; }
          if (cmView) {
            const EditorView = window.__ddbCodeMirror && window.__ddbCodeMirror.EditorView;
            cmView.dispatch({
              selection: { anchor: at, head: at + needle.length },
              ...(EditorView ? { effects: EditorView.scrollIntoView(at, { y: "center" }) } : {}),
            });
            const ln = cmView.state.doc.lineAt(at);
            setCaretLabels(ln.number, at - ln.from + 1);
            setFind((prev) => ({ ...prev, open: true, at }));
            return;
          }
          // The selection is set without the focus so the caret is already in
          // place the moment the reader clicks or Escapes back into the text.
          try { el.setSelectionRange(at, at + needle.length); } catch {}
          revealRange(at, at + needle.length);
          setFind((prev) => ({ ...prev, open: true, at }));
          syncCaret();
        };
        /**
         * "3/17" beside the box. No hits says so instead of showing "0/0": a
         * query that matches nothing and a hit that is merely off screen look
         * alike in the editor, and only one of them wants another keystroke.
         */
        const renderFindCount = () => {
          if (findHits.length === 0) return h("span", { className: "dce-findcount dce-err" }, t("findNone"));
          const at = findHits.findIndex((range) => range.start === find.at);
          return h("span", { className: "dce-findcount" }, at < 0 ? String(findHits.length) : (at + 1) + "/" + findHits.length);
        };
        const onTreeDrag = (event) => {
          const startX = event.clientX;
          const startW = treeW;
          const move = (ev) => setTreeW(Math.min(480, Math.max(160, startW + ev.clientX - startX)));
          const stop = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
            dragCleanupRef.current = null;
          };
          // pointercancel (touch gestures, overlay taken down mid-drag) must
          // tear the listeners down too, or they leak onto window for good.
          const up = (ev) => {
            stop();
            try { window.localStorage.setItem(TREE_W_KEY, String(Math.min(480, Math.max(160, startW + ev.clientX - startX)))); } catch {}
          };
          if (dragCleanupRef.current !== null) dragCleanupRef.current();
          dragCleanupRef.current = stop;
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
          window.addEventListener("pointercancel", up);
        };
        const toggleDir = (rel) => {
          setExpanded((prev) => ({ ...prev, [rel]: !prev[rel] }));
          if (!expanded[rel] && nodes[rel] === undefined) loadDir(rel);
        };
        const orderEntries = (node) => {
          const hit = orderCache.get(node);
          if (hit !== undefined) return hit;
          const list = Array.isArray(node.entries) ? node.entries : [];
          const sorted = list.slice().sort((a, b) => (a.dir === b.dir ? byName.compare(a.name, b.name) : a.dir ? -1 : 1));
          orderCache.set(node, sorted);
          return sorted;
        };
        const folderIcon = (open) => {
          const Icon = ui && (open ? ui.IconFolderOpenRegular : ui.IconFolderCloseRegular);
          return typeof Icon === "function" ? h(Icon, { className: "dce-icon" }) : null;
        };
        const fileIcon = (name) => {
          if (!ui || typeof ui.FileTypeIcon !== "function") return null;
          const kind = typeof ui.classifyFileType === "function" ? ui.classifyFileType(name) : "other";
          return h(ui.FileTypeIcon, { kind, size: 16, className: "dce-fileicon" });
        };
        const renderLevel = (rel) => {
          const node = nodes[rel];
          if (node === undefined) return h("li", { className: "dce-note" }, t("loading"));
          if (node.error) return h("li", { className: "dce-note" }, node.error === "not-found" || node.error === "not-a-directory" ? t("dirNotFound") : t(node.error));
          const entries = orderEntries(node);
          if (entries.length === 0) return h("li", { className: "dce-note" }, t("emptyDir"));
          return entries.map((entry) => {
            const open = entry.dir && expanded[entry.rel] === true;
            const activeRow = !entry.dir && doc && doc.rel === entry.rel;
            const focusedRow = treeFocusRel === entry.rel;
            const cutEntry = clipEntry !== null && clipEntry.cut === true && clipEntry.rel === entry.rel;
            return h("li", { key: entry.rel, className: "dce-item" },
              h("button", {
                type: "button",
                className: "dce-row" + (activeRow ? " dce-on" : (focusedRow ? " dce-focus" : "")) + (cutEntry ? " dce-cut" : ""),
                title: entry.rel,
                "data-dce-rel": entry.rel,
                "data-dce-dir": entry.dir ? "1" : "0",
                "data-dce-name": entry.name,
                "aria-expanded": entry.dir ? open : undefined,
                // Pointer-drag also targets the row, so a drop on a folder and
                // a drop on the pane background name the same destination.
                "data-dce-dropon": dropRel === entry.rel ? "1" : undefined,
                onClick: () => {
                  setTreeFocusRel(entry.rel);
                  if (entry.dir) toggleDir(entry.rel);
                  else openRel(entry.rel);
                },
                onContextMenu: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setTreeFocusRel(entry.rel);
                  // The row keeps the focus, so a paste chosen from this menu
                  // lands in the folder the menu was opened on.
                  try { event.currentTarget.focus({ preventScroll: true }); } catch {}
                  setMenu({ x: event.clientX, y: event.clientY, rel: entry.rel, dir: entry.dir, name: entry.name });
                }
              },
                entry.dir ? folderIcon(open) : fileIcon(entry.name),
                h("span", { className: "dce-name" }, entry.name)),
              open ? h("ul", { className: "dce-level" }, renderLevel(entry.rel)) : null);
          });
        };
        const parentOf = (rel) => {
          const cut = String(rel || "").lastIndexOf("/");
          return cut < 0 ? "" : rel.slice(0, cut);
        };
        const refreshParent = (rel) => loadDir(parentOf(rel));
        const cleanEntryName = (raw) => {
          const trimmed = String(raw || "").trim().replace(/\\/g, "/");
          if (trimmed === "" || trimmed.indexOf("/") >= 0 || trimmed === "." || trimmed === "..") return "";
          return trimmed;
        };
        const createAt = (dirRel, dir) => {
          setTreeDialog({ kind: "create", dirRel, dir: dir === true, value: "", error: "" });
        };
        const renameAt = (rel, name) => {
          setTreeDialog({ kind: "rename", rel, name, value: name, error: "" });
        };
        const deleteAt = (rel, name) => {
          setTreeDialog({ kind: "delete", rel, name, error: "" });
        };
        // Which folder a paste lands in: the focused row when it is a folder,
        // otherwise that row's parent. Nothing focused means the workspace root.
        const pasteDir = (host) => {
          const scope = host && typeof host.querySelector === "function" ? host : document;
          const active = document.activeElement;
          let row = null;
          if (active !== null && typeof active.closest === "function" && scope.contains(active)) {
            row = active.closest(".dce-row");
          }
          if (row === null) {
            const rel = treeFocusRel;
            if (rel === "") return "";
            row = scope.querySelector('[data-dce-rel="' + (window.CSS && CSS.escape ? CSS.escape(rel) : rel) + '"]');
          }
          if (row === null) return "";
          const rel = row.getAttribute("data-dce-rel") || "";
          return row.getAttribute("data-dce-dir") === "1" ? rel : parentOf(rel);
        };
        const copyToClip = (rel, name, cut) => {
          setClipEntry({ rel, name, cut: cut === true });
          showStatus(t(cut === true ? "cutEntryDone" : "copiedEntry").replace("{name}", name), true);
        };
        const pasteClip = (dirArg) => {
          const entry = clipEntry;
          if (entry === null) { showStatus(t("copyNothing")); return; }
          const picked = typeof dirArg === "string" ? dirArg : pasteDir();
          // Pasting onto the entry itself means "beside it", the way the Finder
          // duplicates. A folder below it stays as chosen and the server
          // refuses it with a clear reason, instead of a silent no-op.
          const dir = picked === entry.rel ? parentOf(entry.rel) : picked;
          const path = entry.cut ? API + "/move" : API + "/copy";
          const root = cwdRef.current;
          post(path, { cwd: root, rel: entry.rel, dir }).then((data) => {
            if (!pageAlive.current) return;
            const landed = data && typeof data.rel === "string" ? data.rel : entry.name;
            if (cwdRef.current === root) {
              setExpanded((prev) => ({ ...prev, [dir]: true }));
              loadDir(dir);
            }
            if (entry.cut) {
              if (cwdRef.current === root) refreshParent(entry.rel);
              const rest = [];
              for (const row of tabsRef.current) {
                if (row.cwd === root && (row.rel === entry.rel || row.rel.indexOf(entry.rel + "/") === 0)) {
                  revokePreviewUrl(row.preview);
                } else rest.push(row);
              }
              setTabs(rest);
              setClipEntry(null);
              if (cwdRef.current === root) {
                if (!rest.some((row) => row.rel === activeRef.current)) setActive(rest.length ? rest[rest.length - 1].rel : "");
                setTreeFocusRel(landed);
                showStatus(t("movedEntry").replace("{name}", entry.name), true);
              }
            } else if (cwdRef.current === root) {
              setTreeFocusRel(landed);
              showStatus(t("pastedEntry").replace("{name}", landed.split("/").pop() || entry.name), true);
            }
          }).catch((err) => { if (pageAlive.current) showStatus(t(String(err.message || err))); });
        };
        // A drop from the desktop. Directories arrive with their contents, so
        // each entry carries the path it should take under the target folder.
        const uploadDropped = (targetRel, entries) => {
          if (entries.length === 0) return;
          const root = cwdRef.current;
          let landed = 0;
          let skipped = 0;
          let failed = "";
          const step = (at) => {
            if (at >= entries.length) {
              setImporting(null);
              loadDir(targetRel);
              if (targetRel !== "") setExpanded((prev) => ({ ...prev, [targetRel]: true }));
              if (landed > 0) showStatus(t("importedCount").replace("{n}", landed) + (skipped > 0 ? " · " + t("importSkipped").replace("{n}", skipped) : ""), true);
              else if (failed !== "") showStatus(failed);
              else showStatus(t("importSkipped").replace("{n}", skipped));
              return;
            }
            const entry = entries[at];
            const body = entry.dir === true
              ? { cwd: root, dir: targetRel, rel: entry.rel, isDir: true }
              : { cwd: root, dir: targetRel, rel: entry.rel, data: entry.data };
            post(API + "/import", body).then(() => {
              landed += 1;
            }).catch((err) => {
              const code = String(err.message || err);
              if (code === "exists") skipped += 1;
              else failed = t(code);
            }).then(() => step(at + 1));
          };
          // Folders before their contents, so a nested file finds its parent.
          entries.sort((a, b) => (a.rel.length - b.rel.length) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
          step(0);
        };
        const readDroppedEntries = (transfer) => {
          const items = [];
          let top = [];
          try {
            const list = transfer.items ? Array.from(transfer.items) : [];
            for (const item of list) {
              if (item.kind !== "file") continue;
              const entry = typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null;
              if (entry !== null) top.push(entry);
              else {
                const file = typeof item.getAsFile === "function" ? item.getAsFile() : null;
                if (file !== null) items.push({ kind: "file", file, rel: file.name });
              }
            }
          } catch {}
          // `files` repeats whatever `items` already yielded, so it is only the
          // fallback for transfers that expose no items at all.
          if (top.length === 0 && items.length === 0) {
            try {
              const files = transfer.files ? Array.from(transfer.files) : [];
              for (const file of files) items.push({ kind: "file", file, rel: file.name });
            } catch {}
          }
          return { top, items };
        };
        const entryToFiles = (entry, prefix, out) => new Promise((resolve) => {
          if (entry === null || entry === undefined) { resolve(); return; }
          if (entry.isFile === true) {
            entry.file((file) => {
              out.push({ kind: "file", file, rel: prefix + entry.name });
              resolve();
            }, () => resolve());
            return;
          }
          if (entry.isDirectory !== true) { resolve(); return; }
          const rel = prefix + entry.name;
          out.push({ kind: "dir", rel });
          const reader = entry.createReader();
          const all = [];
          const batch = () => {
            reader.readEntries((entries) => {
              if (entries.length === 0) {
                // Depth first, one folder at a time: the SDK's reader hands
                // back batches and never a whole tree.
                let at = 0;
                const next = () => {
                  if (at >= all.length) { resolve(); return; }
                  const child = all[at];
                  at += 1;
                  entryToFiles(child, rel + "/", out).then(next, next);
                };
                next();
                return;
              }
              for (const child of entries) all.push(child);
              batch();
            }, () => resolve());
          };
          batch();
        });
        const collectDropped = async (transfer) => {
          const { top, items } = readDroppedEntries(transfer);
          for (const entry of top) await entryToFiles(entry, "", items);
          const out = [];
          for (const row of items) {
            if (row.kind === "dir") { out.push({ rel: row.rel, dir: true }); continue; }
            const file = row.file;
            if (file === null || file === undefined || !row.rel) continue;
            if (file.size > MAX_IMPORT_BYTES) { out.push({ rel: row.rel, tooLarge: true }); continue; }
            try {
              out.push({ rel: row.rel, data: await fileToBase64(file) });
            } catch {}
          }
          return out;
        };
        const importDropAt = (targetRel, transfer) => {
          if (transfer === null || transfer === undefined) return;
          if (importing !== null) return;
          setImporting({ name: "" });
          collectDropped(transfer).then((rows) => {
            const tooLarge = rows.filter((row) => row.tooLarge === true);
            const usable = rows.filter((row) => row.tooLarge !== true);
            if (usable.length === 0) {
              setImporting(null);
              showStatus(tooLarge.length > 0 ? t("importTooLarge").replace("{name}", tooLarge[0].rel) : t("importEmpty"));
              return;
            }
            setImporting({ name: usable[0].rel.split("/").pop() || "" });
            uploadDropped(targetRel, usable);
          }).catch(() => { setImporting(null); });
        };
        const submitTreeDialog = () => {
          if (treeDialog === null) return;
          if (treeDialog.kind === "discard") {
            const targetRel = treeDialog.rel;
            const targetCwd = treeDialog.cwd;
            setTreeDialog(null);
            forceCloseFileTab(targetRel, targetCwd);
            return;
          }
          if (treeDialog.kind === "delete") {
            const { rel } = treeDialog;
            const root = cwdRef.current;
            setTreeDialog(null);
            post(API + "/delete", { cwd: root, rel }).then(() => {
              if (!pageAlive.current) return;
              if (cwdRef.current === root) refreshParent(rel);
              const rest = [];
              for (const row of tabsRef.current) {
                if (row.cwd === root && (row.rel === rel || row.rel.indexOf(rel + "/") === 0)) {
                  revokePreviewUrl(row.preview);
                } else rest.push(row);
              }
              setTabs(rest);
              if (cwdRef.current === root && !rest.some((row) => row.rel === activeRef.current)) setActive(rest.length ? rest[rest.length - 1].rel : "");
            }).catch((err) => { if (pageAlive.current) showStatus(t(String(err.message || err))); });
            return;
          }
          const name = cleanEntryName(treeDialog.value);
          if (name === "") {
            setTreeDialog((prev) => prev === null ? prev : { ...prev, error: t("badName") });
            return;
          }
          if (treeDialog.kind === "create") {
            const { dirRel, dir } = treeDialog;
            const rel = dirRel === "" ? name : dirRel + "/" + name;
            const root = cwdRef.current;
            setTreeDialog(null);
            post(API + "/create", { cwd: root, rel, dir }).then(() => {
              if (!pageAlive.current || cwdRef.current !== root) return;
              setExpanded((prev) => ({ ...prev, [dirRel]: true }));
              loadDir(dirRel);
              setTreeFocusRel(rel);
              if (!dir) openRel(rel);
            }).catch((err) => { if (pageAlive.current) showStatus(t(String(err.message || err))); });
            return;
          }
          if (treeDialog.kind === "rename") {
            const { rel, name: oldName } = treeDialog;
            const root = cwdRef.current;
            setTreeDialog(null);
            if (name === oldName) return;
            const dest = parentOf(rel) === "" ? name : parentOf(rel) + "/" + name;
            const prefix = rel + "/";
            post(API + "/rename", { cwd: root, rel, to: dest }).then(() => {
              if (!pageAlive.current) return;
              if (cwdRef.current === root) refreshParent(rel);
              setTabs((prev) => prev.map((row) => {
                if (row.cwd !== root) return row;
                if (row.rel === rel) return { ...row, rel: dest, lang: languageOf(dest) };
                if (row.rel.indexOf(prefix) === 0) {
                  const nextRel = dest + row.rel.slice(rel.length);
                  return { ...row, rel: nextRel, lang: languageOf(nextRel) };
                }
                return row;
              }));
              if (cwdRef.current === root) {
                const curActive = activeRef.current;
                if (curActive === rel) setActive(dest);
                else if (typeof curActive === "string" && curActive.indexOf(prefix) === 0) setActive(dest + curActive.slice(rel.length));
                setTreeFocusRel(dest);
              }
            }).catch((err) => { if (pageAlive.current) showStatus(t(String(err.message || err))); });
          }
        };
        const renderTreeDialog = () => {
          if (treeDialog === null) return null;
          const isInput = treeDialog.kind === "create" || treeDialog.kind === "rename";
          const title = treeDialog.kind === "create"
            ? t(treeDialog.dir ? "newDir" : "newFile")
            : treeDialog.kind === "rename"
              ? t("rename")
              : treeDialog.kind === "delete"
                ? t("remove")
                : t("closeTab");
          const promptText = treeDialog.kind === "delete"
            ? t("confirmDelete").replace("{name}", treeDialog.name || "")
            : treeDialog.kind === "discard"
              ? t("discard") + (treeDialog.name ? " (" + treeDialog.name + ")" : "")
              : (treeDialog.kind === "create" && treeDialog.dirRel ? treeDialog.dirRel + "/" : "");
          return h("div", {
            className: "dce-modal",
            onMouseDown: (event) => { if (event.target === event.currentTarget) setTreeDialog(null); }
          },
            h("div", { className: "dce-mcard", role: "dialog", "aria-label": title },
              h("div", { className: "dce-mhead" }, title),
              h("div", { className: "dce-mbody" },
                promptText ? h("div", null, promptText) : null,
                isInput ? h("input", {
                  ref: dialogInputRef,
                  className: "dce-minput",
                  value: treeDialog.value,
                  placeholder: treeDialog.kind === "create" ? (treeDialog.dir ? "folder" : "untitled.txt") : t("namePrompt"),
                  spellCheck: false,
                  onChange: (event) => setTreeDialog((prev) => prev === null ? prev : { ...prev, value: event.target.value, error: "" }),
                  onKeyDown: (event) => {
                    if (event.isComposing === true || event.keyCode === 229) return;
                    if (event.key === "Enter") { event.preventDefault(); submitTreeDialog(); }
                  }
                }) : null,
                treeDialog.error ? h("p", { className: "dce-merr" }, treeDialog.error) : null),
              h("div", { className: "dce-macts" },
                h("button", { type: "button", className: "dce-mbtn", onClick: () => setTreeDialog(null) }, t("cancel")),
                h("button", {
                  type: "button",
                  className: "dce-mbtn",
                  "data-k": treeDialog.kind === "delete" || treeDialog.kind === "discard" ? "danger" : "primary",
                  onClick: submitTreeDialog
                }, treeDialog.kind === "delete" ? t("deleteBtn") : (treeDialog.kind === "discard" ? t("discardBtn") : t("confirm"))))));
        };
        const onTreePaste = (event) => {
          if (leftTool !== "files" || treeDialog !== null) return;
          // A paste arriving after this tree's own chord is the same request:
          // cancel the timer below and answer it once, here.
          if (pasteTimer.current !== null) {
            window.clearTimeout(pasteTimer.current);
            pasteTimer.current = null;
          }
          const data = event.clipboardData;
          if (data === null || data === undefined) return;
          let hasFiles = false;
          try {
            hasFiles = data.files !== undefined && data.files !== null && data.files.length > 0;
            if (!hasFiles && data.items !== undefined && data.items !== null) {
              for (const item of Array.from(data.items)) {
                if (item.kind === "file") { hasFiles = true; break; }
              }
            }
          } catch {}
          if (hasFiles) {
            event.preventDefault();
            event.stopPropagation();
            importDropAt(pasteDir(event.currentTarget), data);
            return;
          }
          // No files on the system clipboard means the copy came from this
          // tree, where the entry waits in `clipEntry`.
          if (clipEntry === null) return;
          event.preventDefault();
          event.stopPropagation();
          pasteClip();
        };
        // What a paste key does once the `paste` event stays silent: the tree's
        // own copy is the only thing it could have meant. The delay is what
        // separates "the browser will not tell me" from "the event is coming".
        const armPasteFallback = () => {
          if (pasteTimer.current !== null) window.clearTimeout(pasteTimer.current);
          pasteTimer.current = window.setTimeout(() => {
            pasteTimer.current = null;
            const host = treeRef.current;
            const active = document.activeElement;
            if (host === null || active === null || !host.contains(active)) return;
            if (clipEntry === null) { showStatus(t("copyNothing")); return; }
            pasteClip(pasteDir(host));
          }, 260);
        };
        const onTreeKeyDown = (event) => {
          if (leftTool !== "files" || treeDialog !== null || menu !== null) return;
          if (event.isComposing === true) return;
          // Clipboard chords come first: they are the only modified chords this
          // handler claims, and only while the event originates in the tree.
          if (!event.altKey && (event.ctrlKey || event.metaKey)) {
            const rows0 = Array.from(event.currentTarget.querySelectorAll(".dce-row[data-dce-rel]"));
            // The row that actually holds the focus wins over the remembered
            // one: a click moves both, but Tab and a programmatic focus only
            // move the focus, and the chord must act on what the reader sees.
            const active = document.activeElement;
            const activeRow = active !== null && typeof active.closest === "function" && event.currentTarget.contains(active)
              ? active.closest(".dce-row")
              : null;
            const focusedRow = activeRow !== null && activeRow !== undefined && event.currentTarget.contains(activeRow)
              ? activeRow
              : (treeFocusRel === "" ? null : rows0.find((el) => el.getAttribute("data-dce-rel") === treeFocusRel) || null);
            const focusedRel = focusedRow === null ? "" : (focusedRow.getAttribute("data-dce-rel") || "");
            const focusedName = focusedRow === null ? "" : (focusedRow.getAttribute("data-dce-name") || "");
            if (held("files.copy", COPY_CHORD, event)) {
              if (focusedRow === null) return;
              event.preventDefault();
              event.stopPropagation();
              copyToClip(focusedRel, focusedName, false);
              return;
            }
            if (held("files.cut", CUT_CHORD, event)) {
              if (focusedRow === null) return;
              event.preventDefault();
              event.stopPropagation();
              copyToClip(focusedRel, focusedName, true);
              return;
            }
            if (held("files.paste", PASTE_CHORD, event)) {
              // Not claimed: the `paste` event is the only place the browser
              // says whether the clipboard carries files copied from the
              // desktop, and it never fires when the key is swallowed here.
              // Nothing editable has the focus, so letting the default run is
              // harmless; the fallback below covers browsers whose paste event
              // needs an editable target (this tree copy is all they can get).
              armPasteFallback();
              return;
            }
            return;
          }
          if (event.altKey) return;
          const rows = Array.from(event.currentTarget.querySelectorAll(".dce-row[data-dce-rel]"));
          if (rows.length === 0) return;
          const curRel = treeFocusRel || (doc && doc.rel) || "";
          let idx = rows.findIndex((el) => el.getAttribute("data-dce-rel") === curRel);
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            const dir = event.key === "ArrowDown" ? 1 : -1;
            const next = idx < 0 ? (dir > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, idx + dir));
            const row = rows[next];
            if (!row) return;
            const rel = row.getAttribute("data-dce-rel") || "";
            setTreeFocusRel(rel);
            try { row.focus({ preventScroll: true }); row.scrollIntoView({ block: "nearest" }); } catch {}
            return;
          }
          if (idx < 0) return;
          const curEl = rows[idx];
          const rel = curEl.getAttribute("data-dce-rel") || "";
          const isDir = curEl.getAttribute("data-dce-dir") === "1";
          const name = curEl.getAttribute("data-dce-name") || rel.split("/").pop() || "";
          if (event.key === "ArrowRight") {
            event.preventDefault();
            if (isDir && expanded[rel] !== true) { toggleDir(rel); return; }
            if (isDir && idx + 1 < rows.length) {
              const child = rows[idx + 1];
              const childRel = child.getAttribute("data-dce-rel") || "";
              if (childRel.indexOf(rel + "/") === 0) {
                setTreeFocusRel(childRel);
                try { child.focus({ preventScroll: true }); child.scrollIntoView({ block: "nearest" }); } catch {}
              }
            }
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            if (isDir && expanded[rel] === true) { toggleDir(rel); return; }
            const parent = parentOf(rel);
            if (parent !== "") {
              const pRow = rows.find((el) => el.getAttribute("data-dce-rel") === parent);
              if (pRow) {
                setTreeFocusRel(parent);
                try { pRow.focus({ preventScroll: true }); pRow.scrollIntoView({ block: "nearest" }); } catch {}
              }
            }
          } else if (event.key === "F2") {
            event.preventDefault();
            renameAt(rel, name);
          } else if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            deleteAt(rel, name);
          }
        };
        const revealInTree = (explicitRel) => {
          const current = docRef.current;
          const targetRel = typeof explicitRel === "string" && explicitRel !== "" ? explicitRel : (current ? current.rel : "");
          if (targetRel === "") return;
          // Locate implies showing the tree first.
          if (!treeOpen) setTreeVisible(true);
          if ((explicitRel === undefined && current !== null && (current.external || (current.cwd && current.cwd !== cwdRef.current)))
            || targetRel.startsWith("/") || targetRel.indexOf("..") >= 0) {
            showStatus(t("outsideWorkspace"));
            return;
          }
          const parts = targetRel.split("/").filter((part) => part !== "");
          const dirs = [""];
          let acc = "";
          for (let i = 0; i < parts.length - 1; i++) {
            acc = acc === "" ? parts[i] : acc + "/" + parts[i];
            dirs.push(acc);
          }
          setExpanded((prev) => {
            const next = { ...prev, "": true };
            dirs.forEach((rel) => { next[rel] = true; });
            return next;
          });
          Promise.all(dirs.map((rel) => loadDir(rel))).then(() => {
            window.setTimeout(() => {
              const row = document.querySelector('[data-dce-rel="' + (window.CSS && CSS.escape ? CSS.escape(targetRel) : targetRel) + '"]');
              if (row && typeof row.scrollIntoView === "function") row.scrollIntoView({ block: "center" });
              else showStatus(t("fileNotFound"));
            }, 40);
          });
        };
        // The header is ~150px wide. The host's PathLabel keeps the tail but drops
        // the head silently, which reads as a truncated string; two segments plus
        // an explicit ellipsis says "there is more to the left" on purpose.
        const shortCwd = (value) => {
          const parts = String(value || "").replace(/[/\\]+$/, "").split(/[/\\]/).filter((item) => item !== "");
          if (parts.length <= 2) return value;
          return "…/" + parts.slice(-2).join("/");
        };
        const fileTabs = tabs.filter((tab) => tab.cwd === cwd);
        // Rebuilt only when the document changes: a caret move re-renders this
        // component, and regenerating a number per line on every click is work
        // that cannot change the output.
        // Large uncoloured files (e.g. >200KB SQL scripts or dumps) have zero
        // syntax highlights. When find/usage highlights are also off, let the
        // textarea paint text directly instead of keeping a duplicate 300KB-1MB
        // <pre> text node that doubles Chromium layout & paint on every edit.
        const plainDirect = !useSqlCm && HIGHLIGHT_API && doc !== null && !doc.binary && !mdPreview
          && (syntaxRanges.length === 0 || syntaxRanges.length > SYNTAX_RANGE_MAX)
          && !find.open && usagePin === null && doc.text.length > 24000;
        const lineCount = useSqlCm || doc === null || doc.binary ? 0 : lineStartsRef.current.starts.length;
        const gutter = React.useMemo(() => {
          if (lineCount === 0) return { lines: 1, text: "" };
          return { lines: lineCount, text: Array.from({ length: lineCount }, (_, i) => String(i + 1)).join("\n") };
        }, [lineCount]);
        let runMarkColumn = null;
        if (doc !== null && !doc.binary && sqlMarks && sqlMarks.rel === doc.rel && sqlMarks.marks && sqlMarks.marks.length) {
          const starts = lineStartsRef.current.doc === doc ? lineStartsRef.current.starts : lineStartsOf(doc.text);
          runMarkColumn = h("div", { ref: runMarkRef, className: "dce-runmarks" }, sqlMarks.marks.map((mark, index) => {
            const line = lineIndexAt(starts, Math.max(0, Math.min(Number(mark.from) || 0, doc.text.length)));
            return h("span", {
              key: index,
              className: "dce-runmark" + (mark.ok ? "" : " dce-bad"),
              style: { top: "calc(6px + " + line + " * 1.45em)" },
              title: mark.message || "",
            }, sqlRunGlyph(!!mark.ok));
          }));
        }
        const eolLabel = doc === null ? "" : doc.eol === "crlf" ? "CRLF" : doc.eol === "cr" ? "CR" : "LF";
        const cycleEol = () => {
          if (doc === null || doc.binary) return;
          const next = doc.eol === "lf" ? "crlf" : doc.eol === "crlf" ? "cr" : "lf";
          setDoc({ ...doc, eol: next });
        };
        /**
         * Hand the change on screen back to the Git panel, which owns the
         * repo-relative path and knows how to land the working-tree file on a
         * line. The editor only knows "this diff, this line".
         */
        const jumpDiff = () => {
          const shown = diffRef.current;
          if (shown === null) return;
          const bridge = window.__dshGitDiff;
          if (bridge === undefined || bridge === null || typeof bridge.jump !== "function") return;
          try { bridge.jump(shown.path, typeof docApi.diffLine === "function" ? docApi.diffLine() : 0); } catch (err) {
            console.error("dsh-idea jumpDiff:", err);
          }
        };
        /** Rows of the open diff, one per text line, coloured by their marker. */
        const renderDiff = (tab) => {
          const body = tab.text === "" ? [] : tab.text.replace(/\n$/, "").split("\n");
          if (body.length === 0 || tab.rows.length === 0) return h("div", { className: "dce-blank" }, t("noDiff"));
          const scroll = (children) => h("div", { className: "dce-diffview" },
            h("div", { className: "dce-diffscroll", ref: diffScrollRef }, children));
          // Thousands of rows are not worth thousands of vnodes; the plain
          // branch still scrolls, and the jump line still resolves from `rows`.
          if (body.length > 1500) {
            return scroll(h("div", { className: "dce-diffpre dce-diffplain" }, tab.text));
          }
          return scroll(h("div", { className: "dce-diffpre" }, body.map((line, i) => {
            const row = tab.rows[i] || { kind: " ", newLine: 0, oldLine: 0 };
            const num = row.newLine > 0 ? row.newLine : row.oldLine > 0 ? String(row.oldLine) : "";
            return h("div", { key: i, className: "dce-dlrow", "data-k": row.kind },
              h("span", { className: "dce-dlnum" }, String(num)),
              h("span", { className: "dce-dltxt" }, line === "" ? " " : line));
          })));
        };
        const groupLabel = (id) => {
          if (id === "session") return t("keysGroupSession");
          if (id === "workspace") return t("keysGroupWorkspace");
          if (id === "files") return t("keysGroupFiles");
          if (id === "editor") return t("keysGroupEditor");
          if (id === "git") return t("keysGroupGit");
          if (id === "run") return t("keysGroupRun");
          if (id === "database") return t("keysGroupDatabase");
          return t("keysGroupOther");
        };
        const commandName = (api, cmd) => {
          if (typeof api.labelText === "function") return api.labelText(cmd.id);
          const labels = cmd.labels;
          if (labels) return labels[uiLang] || labels.en || labels.zh || cmd.id;
          return cmd.label || cmd.id;
        };
        const renderKeys = () => {
          if (!keysOpen) return null;
          const api = shortcutApi();
          const btn = keysBtnRef.current;
          const rect = btn === null ? null : btn.getBoundingClientRect();
          const style = rect === null
            ? { right: 12, bottom: 40 }
            : { right: Math.max(8, window.innerWidth - rect.right), bottom: Math.max(8, window.innerHeight - rect.top + 6) };
          let body;
          if (api === null) body = h("p", { className: "dce-keysempty" }, t("keysEmpty"));
          else {
            const query = keysQuery.trim().toLowerCase();
            const labelOf = (cmd) => {
              const spec = api.binding(cmd.id);
              return spec === undefined ? chordText(cmd.default) : chordText(spec);
            };
            const rows = api.commands().filter((cmd) => {
              if (query === "") return true;
              const name = commandName(api, cmd).toLowerCase();
              const key = labelOf(cmd).toLowerCase();
              return name.indexOf(query) >= 0 || key.indexOf(query) >= 0 || cmd.id.toLowerCase().indexOf(query) >= 0;
            });
            if (rows.length === 0) body = h("p", { className: "dce-keysempty" }, t("keysEmpty"));
            else {
              const seen = {};
              const blocks = [];
              rows.forEach((cmd) => {
                const group = KEY_GROUPS.indexOf(cmd.group) >= 0 ? cmd.group : "__other";
                if (!seen[group]) { seen[group] = []; blocks.push(group); }
                seen[group].push(cmd);
              });
              const ordered = KEY_GROUPS.filter((id) => seen[id]).concat(seen.__other ? ["__other"] : []);
              body = h("div", { className: "dce-keyslist" }, ordered.map((group) => h("div", { key: group },
                h("div", { className: "dce-keysgroup" }, groupLabel(group === "__other" ? "" : group)),
                seen[group].map((cmd) => {
                  const bound = labelOf(cmd);
                  const fallback = chordText(cmd.default);
                  const recording = recordingId === cmd.id;
                  const conflict = bound === "" ? "" : (() => {
                    const other = api.commands().find((row) => row.id !== cmd.id && labelOf(row) === bound);
                    return other === undefined ? "" : commandName(api, other);
                  })();
                  return h("div", { key: cmd.id, className: "dce-keysrow" },
                    h("button", {
                      type: "button",
                      className: "dce-keysname",
                      title: conflict === "" ? commandName(api, cmd) : t("keysConflict").replace("{name}", conflict),
                      onClick: () => { setRecordingId(cmd.id); setKeysNote(""); }
                    }, commandName(api, cmd)),
                    h("button", {
                      type: "button",
                      className: "dce-keysbind",
                      "data-on": recording ? "true" : "false",
                      title: t("keysHint"),
                      onClick: () => { setRecordingId(cmd.id); setKeysNote(""); }
                    }, recording ? t("keysRecording") : (bound || "—")),
                    bound !== "" ? h("button", {
                      type: "button",
                      className: "dce-keysmini",
                      title: t("keysClear"),
                      "aria-label": t("keysClear"),
                      onClick: () => { api.set(cmd.id, null); setRecordingId(null); }
                    }, "×") : null,
                    bound !== fallback && typeof api.reset === "function" ? h("button", {
                      type: "button",
                      className: "dce-keysmini",
                      title: t("keysReset"),
                      onClick: () => { api.reset(cmd.id); setRecordingId(null); }
                    }, "↺") : null);
                })
              )));
            }
          }
          void keysTick;
          return h("div", {
            className: "dce-keys",
            ref: keysPanelRef,
            style: style,
            role: "dialog",
            "aria-label": t("keys")
          },
            h("div", { className: "dce-keyshead" },
              h("strong", null, t("keys")),
              h("input", {
                value: keysQuery,
                placeholder: t("find"),
                onChange: (event) => setKeysQuery(event.target.value)
              })),
            h("p", { className: "dce-keyshint" }, t("keysHint")),
            keysNote !== "" ? h("p", { className: "dce-keysnote" }, keysNote) : null,
            body);
        };
        const saveTip = withKey(t("save"), IS_MAC ? "⌘S" : "Ctrl+S");
        const gitTip = withKey(t("gitDock"), boundText("git.toggle", { ctrl: !IS_MAC, meta: IS_MAC, code: "Digit9" }));
        const runTip = withKey(t("runDock"), boundText("run.toggle", { alt: true, code: "F12" }));
        const onGitDrag = (event) => {
          const pane = gitPaneRef.current;
          const box = pane !== null ? pane.parentElement : null;
          if (pane === null || box === null) return;
          event.preventDefault();
          // Claim the height: the CSS default for the commit window loses to
          // the inline height from here on, otherwise the divider is a no-op.
          pane.dataset.sized = "1";
          const runPane = box.querySelector(".drun-pane");
          const dbPane = box.querySelector(".dce-dbpane");
          const runOpen = document.documentElement.dataset.dshRunDock === "1";
          const dbOpen = document.documentElement.dataset.dshDbDock === "1";
          // The Git pane is `display:none` while Run or results is the dock on
          // screen, so its box height would be 0. Measure the visible dock
          // instead. All three share `dsh.code-editor.gith`.
          const measured = runOpen && runPane !== null
            ? runPane.getBoundingClientRect().height
            : (dbOpen && dbPane !== null
              ? dbPane.getBoundingClientRect().height
              : pane.getBoundingClientRect().height);
          const startY = event.clientY;
          const startH = measured > 0 ? measured : 300;
          // `max-height:72%` on the pane resolves against `.dce-body`, not the
          // window, so the ceiling has to use the same box — clamping against
          // `innerHeight` let the pointer run past the visible limit and stored
          // a height the layout never showed.
          const boxH = box.getBoundingClientRect().height;
          const ceiling = Math.max(120, Math.round(boxH * 0.72));
          const applyHeight = (next) => {
            pane.style.height = next + "px";
            if (runPane !== null) runPane.style.height = next + "px";
            if (dbPane !== null) dbPane.style.height = next + "px";
          };
          const move = (ev) => {
            applyHeight(Math.min(ceiling, Math.max(120, startH - (ev.clientY - startY))));
          };
          const stop = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
            dragCleanupRef.current = null;
          };
          const up = () => {
            stop();
            const source = runOpen && runPane !== null
              ? runPane
              : (dbOpen && dbPane !== null ? dbPane : pane);
            const height = Math.round(source.getBoundingClientRect().height);
            try { window.localStorage.setItem(GIT_H_KEY, String(height)); } catch {}
            setGitH(height);
            try { window.dispatchEvent(new CustomEvent("dsh-bottom-dock-height", { detail: { height } })); } catch {}
          };
          if (dragCleanupRef.current !== null) dragCleanupRef.current();
          dragCleanupRef.current = stop;
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
          window.addEventListener("pointercancel", up);
        };
        const dbActive = typeof active === "string" && active.indexOf(DB_TAB_PREFIX) === 0;
        const showTabs = fileTabs.length > 0 || diffs.length > 0 || dbStrip || leftTool === "database" || dbActive;
        // Off-screen: the hooks above still ran (a later expand reuses this
        // instance), but none of the editor DOM is committed, so the switch
        // does not lay it out. The shell keeps the tab body's box.
        if (!paintEditor) return h("div", { className: "dce-body", "data-dce-idle": "1" });
        return h("div", { className: "dce-body" },
          h("div", { className: "dce-root" },
          treeOpen ? h("aside", { className: "dce-tree", style: { width: treeW } },
            h("div", { className: "dce-treebar" },
              h("div", { className: "dce-toolswitch", role: "tablist", "aria-label": t("files") + " / " + t("databaseTool") },
                h("button", {
                  type: "button", role: "tab", "aria-selected": leftTool === "files" ? "true" : "false",
                  className: leftTool === "files" ? "dce-on" : "",
                  title: t("files"),
                  onClick: () => applyLeftTool("files")
                }, t("files")),
                h("button", {
                  type: "button", role: "tab", "aria-selected": leftTool === "database" ? "true" : "false",
                  className: leftTool === "database" ? "dce-on" : "",
                  title: t("databaseTool"),
                  onClick: () => applyLeftTool("database")
                }, t("databaseTool"))),
              // The name slot doubles as the flex spacer that keeps the tool
              // buttons right-aligned. In database mode the active tab already
              // says "数据库", so the slot stays empty rather than repeating it.
              h("span", { className: "dce-treename", title: leftTool === "database" ? undefined : cwd },
                leftTool === "database" ? "" : (cwd === "" ? t("files") : shortCwd(cwd))),
              leftTool === "files" ? h("button", {
                type: "button", className: "dce-tool", title: t("locate"), "aria-label": t("locate"),
                disabled: doc === null, onClick: revealInTree
              }, h(ToolIcon, { name: "locate" })) : null,
              h("button", {
                type: "button", className: "dce-tool", title: t("collapseTree"), "aria-label": t("collapseTree"),
                onClick: () => setTreeVisible(false)
              }, h(ToolIcon, { name: "collapse" })),
              leftTool === "files" ? h("button", {
                type: "button", className: "dce-tool", title: t("newFile"), "aria-label": t("newFile"),
                onClick: () => createAt("", false)
              }, h(ToolIcon, { name: "plus" })) : null,
              leftTool === "files" ? h("button", {
                type: "button", className: "dce-tool", title: t("newDir"), "aria-label": t("newDir"),
                onClick: () => createAt("", true)
              }, h(ToolIcon, { name: "newDir" })) : null,
              leftTool === "files" ? h("button", {
                type: "button", className: "dce-tool", title: t("refresh"), "aria-label": t("refresh"),
                onClick: () => { Object.keys(expanded).forEach((rel) => { if (expanded[rel]) loadDir(rel); }); }
              }, h(ToolIcon, { name: "refresh" })) : null,
              leftTool === "database" ? h("button", {
                type: "button", className: "dce-tool", title: t("newDbConn"), "aria-label": t("newDbConn"),
                onClick: () => { const api = window.__dshDatabaseHotkeys; if (api && typeof api.addConnection === "function") api.addConnection(); }
              }, h(ToolIcon, { name: "plus" })) : null,
              leftTool === "database" ? h("button", {
                type: "button", className: "dce-tool", title: t("refreshDbTree"), "aria-label": t("refreshDbTree"),
                onClick: () => { const api = window.__dshDatabaseHotkeys; if (api && typeof api.refreshTree === "function") api.refreshTree(); }
              }, h(ToolIcon, { name: "refresh" })) : null),
            leftTool === "database"
              ? h("div", { className: "dce-dbtree", "data-dce-dbtree": "1", ref: dbTreeRef })
              : h("div", {
                className: "dce-scroll",
                "data-dce-drop": dropRel === null ? undefined : "1",
                ref: treeRef,
                onKeyDown: onTreeKeyDown,
                onPaste: onTreePaste,
                onDragOver: (event) => {
                  if (cwd === "") return;
                  const types = event.dataTransfer === null || event.dataTransfer === undefined ? null : event.dataTransfer.types;
                  if (types === null || types === undefined) return;
                  let files = false;
                  try { files = Array.from(types).indexOf("Files") >= 0; } catch { files = false; }
                  if (!files) return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
                  const row = event.target && typeof event.target.closest === "function"
                    ? event.target.closest(".dce-row")
                    : null;
                  const next = row === null
                    ? ""
                    : (row.getAttribute("data-dce-dir") === "1" ? (row.getAttribute("data-dce-rel") || "") : parentOf(row.getAttribute("data-dce-rel") || ""));
                  if (next !== dropRel) setDropRel(next);
                },
                onDragLeave: (event) => {
                  if (event.currentTarget && event.currentTarget.contains(event.relatedTarget)) return;
                  if (dropRel !== null) setDropRel(null);
                },
                onDrop: (event) => {
                  if (cwd === "") return;
                  const transfer = event.dataTransfer;
                  if (transfer === null || transfer === undefined) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const row = event.target && typeof event.target.closest === "function"
                    ? event.target.closest(".dce-row")
                    : null;
                  const target = row === null
                    ? ""
                    : (row.getAttribute("data-dce-dir") === "1" ? (row.getAttribute("data-dce-rel") || "") : parentOf(row.getAttribute("data-dce-rel") || ""));
                  setDropRel(null);
                  importDropAt(target, transfer);
                },
                onContextMenu: (event) => {
                  if (cwd === "") return;
                  if (event.target && typeof event.target.closest === "function" && event.target.closest(".dce-row")) return;
                  event.preventDefault();
                  setTreeFocusRel("");
                  setMenu({ x: event.clientX, y: event.clientY, rel: "", dir: true, name: "", rootOnly: true });
                }
              },
                cwd === ""
                  ? h("div", { className: "dce-note" }, t("noWorkspace"))
                  : h("ul", { className: "dce-level" }, renderLevel("")),
                dropRel === null && importing === null ? null : h("div", { className: "dce-dropnote" },
                  importing !== null
                    ? t("importBusy").replace("{name}", importing.name)
                    : t("importDrop") + (dropRel === "" ? "" : ": " + dropRel))),
            leftTool === "files" && menu ? h("div", {
              ref: menuRef,
              className: "dce-menu",
              style: {
                left: Math.max(8, Math.min(menu.x, (window.innerWidth || 800) - 180)),
                top: Math.max(8, Math.min(menu.y, (window.innerHeight || 600) - 160))
              }
            },
              h("button", { type: "button", title: t("newFile"), onClick: () => { setMenu(null); createAt(menu.dir ? menu.rel : parentOf(menu.rel), false); } }, t("newFile")),
              h("button", { type: "button", title: t("newDir"), onClick: () => { setMenu(null); createAt(menu.dir ? menu.rel : parentOf(menu.rel), true); } }, t("newDir")),
              menu.rootOnly ? null : h("button", { type: "button", title: t("copyEntry"), onClick: () => { const item = menu; setMenu(null); copyToClip(item.rel, item.name, false); } }, t("copyEntry")),
              menu.rootOnly ? null : h("button", { type: "button", title: t("cutEntry"), onClick: () => { const item = menu; setMenu(null); copyToClip(item.rel, item.name, true); } }, t("cutEntry")),
              h("button", { type: "button", title: withKey(t("pasteEntry"), boundText("files.paste", PASTE_CHORD)), onClick: () => { const item = menu; setMenu(null); pasteClip(item.dir ? item.rel : parentOf(item.rel)); } }, t("pasteEntry")),
              menu.rootOnly ? null : h("div", { className: "dce-msep" }),
              menu.rootOnly ? null : h("button", { type: "button", title: t("rename"), onClick: () => { const item = menu; setMenu(null); renameAt(item.rel, item.name); } }, t("rename")),
              menu.rootOnly ? null : h("button", { type: "button", title: t("remove"), onClick: () => { const item = menu; setMenu(null); deleteAt(item.rel, item.name); } }, t("remove"))) : null)
          : h("div", { className: "dce-treefold" },
            h("button", { type: "button", className: "dce-foldbtn", title: t("expandTree"), onClick: () => setTreeVisible(true) }, "»")),
          treeOpen ? h("div", { className: "dce-split", onPointerDown: onTreeDrag }) : null,
          h("section", { className: "dce-doc", "data-dce-dbactive": dbActive ? "1" : undefined },
            showTabs ? h("div", {
              className: "dce-tabs",
              onWheel: (event) => {
                const el = event.currentTarget;
                if (el.scrollWidth <= el.clientWidth) return;
                if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) el.scrollLeft += event.deltaY;
              }
            },
              fileTabs.map((tab) => h("div", {
                key: tab.rel,
                role: "tab",
                tabIndex: 0,
                "aria-selected": tab.rel === active ? "true" : "false",
                className: "dce-tab" + (tab.rel === active ? " dce-on" : ""),
                title: tab.rel,
                onClick: () => openRel(tab.rel),
                onMouseDown: (event) => { if (event.button === 1) event.preventDefault(); },
                onAuxClick: (event) => { if (event.button === 1) { event.preventDefault(); event.stopPropagation(); closeFileTab(tab.rel); } },
                onContextMenu: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setTabMenu({ x: event.clientX, y: event.clientY, kind: "file", rel: tab.rel, external: tab.external === true });
                },
                onKeyDown: (event) => {
                  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openRel(tab.rel); }
                }
              },
                !tab.stub && tab.text !== tab.saved ? h("span", { className: "dce-dirty" }) : null,
                h("span", { className: "dce-tabname" }, tab.rel.split("/").pop()),
                h("button", {
                  type: "button",
                  className: "dce-tabx",
                  title: t("closeTab"),
                  "aria-label": t("closeTab"),
                  onClick: (event) => { event.stopPropagation(); closeFileTab(tab.rel); }
                }, "×"))),
              diffs.map((row) => h("div", {
                key: row.key,
                role: "tab",
                tabIndex: 0,
                "aria-selected": row.key === active ? "true" : "false",
                className: "dce-tab dce-difftab" + (row.key === active ? " dce-on" : ""),
                title: row.path + (row.hash === "WORKING" ? "" : "  " + row.hash.slice(0, 7)),
                onClick: () => setActive(row.key),
                onMouseDown: (event) => { if (event.button === 1) event.preventDefault(); },
                onAuxClick: (event) => { if (event.button === 1) { event.preventDefault(); event.stopPropagation(); closeDiffTab(row.key); } },
                onContextMenu: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setTabMenu({ x: event.clientX, y: event.clientY, kind: "diff", key: row.key, path: row.path });
                },
                onKeyDown: (event) => {
                  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActive(row.key); }
                }
              },
                h("span", { className: "dce-diffbadge" }, "Δ"),
                h("span", { className: "dce-tabname" }, row.title),
                h("button", {
                  type: "button",
                  className: "dce-tabx",
                  title: t("closeTab"),
                  "aria-label": t("closeTab"),
                  onClick: (event) => { event.stopPropagation(); closeDiffTab(row.key); }
                }, "×"))),
              (fileTabs.length > 0 || diffs.length > 0) && (dbStrip || leftTool === "database" || dbActive) ? h("span", { className: "dce-tabs-sep" }) : null,
              h("div", { className: "dce-db-tabs", "data-dce-dbtabs": "1", ref: dbTabsRef })) : null,
            dbActive ? null : h(React.Fragment, { key: "dce-filework" },
            activeDiff !== null
              ? h("div", { className: "dce-docbar" },
                h("span", { className: "dce-path", title: activeDiff.path }, activeDiff.path),
                h("span", { className: "dce-diffhash" }, activeDiff.hash === "WORKING" ? t("diffTab") : activeDiff.hash.slice(0, 7)),
                h("button", {
                  type: "button", className: "dce-iconbtn", title: withKey(t("jumpCode"), boundText("git.jumpToSource", { code: "F4" })), onClick: jumpDiff
                }, t("jumpCode")))
              : h("div", { className: "dce-docbar" },
                doc !== null && doc.lang.id === "sql" ? h("div", {
                  className: "dce-sqlpick",
                  "data-dce-sqlpick": "1",
                  "data-rel": doc.rel,
                  ref: sqlPickRef,
                }) : null,
                dirty ? h("span", { className: "dce-dirty" }) : null,
                h("span", { className: "dce-path", title: doc === null ? "" : doc.rel }, doc === null ? "" : doc.rel),
                isMd ? h("button", {
                  type: "button", className: "dce-iconbtn", "data-mdview": mdPreview ? "preview" : "edit",
                  title: mdPreview ? t("mdSource") : t("mdPreview"), onClick: toggleMdView
                }, mdPreview ? t("edit") : t("preview")) : null,
                treeOpen ? null : h("button", {
                  type: "button", className: "dce-iconbtn", title: t("locate"), "aria-label": t("locate"),
                  disabled: doc === null, onClick: revealInTree
                }, h(ToolIcon, { name: "locate" })),
                // Execute, like IDEA: the selection, or the statement at the
                // caret. "全部" is the whole script. ⌘⏎ and ⌘⇧⏎ do the same.
                doc !== null && doc.lang.id === "sql" ? h("button", {
                  type: "button", className: "dce-iconbtn dce-runbtn",
                  "data-ready": sqlRunReady ? "true" : "false",
                  disabled: !sqlRunReady,
                  // `keysTick` is read so a rebound chord shows here at once.
                  title: sqlRunReady
                    ? withKey(t("runSqlHint"), keysTick >= 0 ? boundText("database.runFile", SQL_RUN_CHORD) : "")
                    : t("sqlHalfLoading"),
                  "aria-label": sqlRunReady ? t("runSql") : t("sqlHalfLoading"),
                  onClick: () => { if (sqlRunReady) runOpenSql("statement"); }
                }, t("runSql")) : null,
                doc !== null && doc.lang.id === "sql" ? h("button", {
                  type: "button", className: "dce-iconbtn",
                  "data-ready": sqlRunReady ? "true" : "false",
                  disabled: !sqlRunReady,
                  title: sqlRunReady
                    ? withKey(t("runSqlAllHint"), keysTick >= 0 ? boundText("database.runFileScript", SQL_RUN_ALL_CHORD) : "")
                    : t("sqlHalfLoading"),
                  "aria-label": sqlRunReady ? t("runSqlAll") : t("sqlHalfLoading"),
                  onClick: () => { if (sqlRunReady) runOpenSql("script"); }
                }, t("runSqlAll")) : null,
                h("button", {
                  type: "button", className: "dce-iconbtn", disabled: !dirty,
                  title: saveTip, "aria-label": saveTip, onClick: save
                }, t("save"))),
            find.open && activeDiff === null && !mdPreview ? h("div", { className: "dce-find" },
              h("input", {
                ref: findRef, value: find.query, placeholder: t("find"),
                // A new query retires the hit the old one landed on; the paint
                // then tints the new hits without claiming a current one until
                // Enter picks it.
                onChange: (event) => setFind((prev) => ({ ...prev, open: true, query: event.target.value, at: -1 })),
                onKeyDown: (event) => {
                  if (event.key === "Escape") {
                    setFind((prev) => ({ ...prev, open: false }));
                    // Closing the box means the reader wants the text back, so
                    // the caret returns to it — the selection landed by the
                    // last Enter is still there. Deferred, because the box is
                    // unmounted by this update and taking the focus with it.
                    window.setTimeout(focusActiveEditor, 0);
                    return;
                  }
                  if (event.key === "Enter") { event.preventDefault(); jump(event.shiftKey === true); }
                }
              }),
              find.query === "" ? null : renderFindCount(),
              h("button", {
                type: "button",
                className: "dce-findbtn",
                "data-on": find.caseSensitive ? "true" : "false",
                title: t("findCase"),
                "aria-label": t("findCase"),
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => setFind((prev) => ({ ...prev, caseSensitive: !prev.caseSensitive, at: -1 }))
              }, "Aa"),
              h("button", {
                type: "button",
                className: "dce-findbtn",
                disabled: findHits.length === 0,
                title: t("findPrev"),
                "aria-label": t("findPrev"),
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => jump(true)
              }, "↑"),
              h("button", {
                type: "button",
                className: "dce-findbtn",
                disabled: findHits.length === 0,
                title: t("findNext"),
                "aria-label": t("findNext"),
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => jump(false)
              }, "↓"),
              h("button", {
                type: "button",
                className: "dce-findbtn",
                title: t("findClose"),
                "aria-label": t("findClose"),
                onClick: () => {
                  setFind((prev) => ({ ...prev, open: false }));
                  window.setTimeout(focusActiveEditor, 0);
                }
              }, "×")) : null,
            activeDiff !== null
              ? renderDiff(activeDiff)
              : doc !== null && doc.image
                ? h("div", { className: "dce-imgscroll" },
                  h("img", { className: "dce-img", src: doc.image, alt: doc.rel }))
              : doc !== null && doc.excel && doc.excel.component
                ? h("div", { className: "dce-excel" },
                  h(doc.excel.component, doc.excel.props))
              : doc !== null && doc.preview
                ? h("div", { className: "dce-pdfscroll" },
                  h("iframe", { className: "dce-pdf", src: doc.preview, title: doc.rel }))
              : doc === null || doc.binary
                ? h("div", { className: "dce-blank" }, doc === null ? t("empty") : doc.note)
                : mdPreview
                ? h("div", { className: "dce-mdscroll", ref: mdScrollRef, onClick: copyCode },
                  h("div", { className: "dce-md", dangerouslySetInnerHTML: { __html: mdHtml } }))
                : useSqlCm
                ? h(SqlCodeMirror, {
                    key: sqlDocKey,
                    cm: sqlCmMod,
                    docKey: sqlDocKey,
                    text: doc.text,
                    readOnly: doc.external === true,
                    sqlMarks: sqlMarks && sqlMarks.rel === doc.rel ? sqlMarks.marks : null,
                    viewRef: cmViewRef,
                    docKeyRef: cmDocKeyRef,
                    onDirty: () => {
                      if (status !== "") showStatus("");
                      if (!cmDirtyRef.current) setCmDirty(true);
                    },
                    onSyncText: syncCmTextToTab,
                    onCaret: setCaretLabels,
                    onCloseKey: closeDoc,
                    seekRef,
                    onContextMenu: (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      popupAt.current = { x: event.clientX, y: event.clientY };
                      setEdMenu({ x: event.clientX, y: event.clientY });
                    },
                  })
                : h("div", { className: "dce-editor" },
                runMarkColumn,
                h("pre", { ref: gutterRef, className: "dce-gutter", style: { width: Math.max(36, String(gutter.lines).length * 8 + 16) } }, gutter.text),
                h("div", {
                  className: "dce-scroller", ref: scrollerRef,
                  onScroll: () => {
                    const scroller = scrollerRef.current;
                    if (!scroller) return;
                    if (gutterRef.current) gutterRef.current.scrollTop = scroller.scrollTop;
                    if (runMarkRef.current) runMarkRef.current.scrollTop = scroller.scrollTop;
                    scheduleSyntaxWindow();
                  }
                },
                  HIGHLIGHT_API
                    ? h("pre", {
                        ref: paintRef,
                        className: "dce-paint notranslate",
                        translate: "no",
                        style: plainDirect ? { height: Math.max(lineCount * 18 + 22, 0) + "px" } : undefined
                      }, plainDirect ? "" : (doc.text.length === 0 ? "\n" : doc.text))
                    : h("pre", { ref: paintRef, className: "dce-paint notranslate", translate: "no", dangerouslySetInnerHTML: { __html: painted === "" ? "\n" : painted } }),
                  flash !== null ? h("div", { key: flash.id, className: "dce-flashline", style: { top: flash.top + "px", height: flash.height + "px" } }) : null,
                  h("textarea", {
                    ref: inputRef, className: "dce-input notranslate", value: doc.text, spellCheck: false,
                    autoComplete: "off", autoCapitalize: "off", autoCorrect: "off", wrap: "off",
                    translate: "no", "data-ms-editor": "false",
                    "data-gramm": "false", "data-gramm_editor": "false", "data-enable-grammarly": "false",
                    readOnly: doc.external === true,
                    "data-dce-direct": plainDirect ? "1" : undefined,
                    onChange: (event) => {
                      if (doc.external) return;
                      const pos = event.target.selectionStart;
                      caretRef.current = pos;
                      if (status !== "") showStatus("");
                      setDoc({ ...doc, text: event.target.value, stub: false });
                    },
                    onKeyDown: (event) => {
                      if (event.isComposing === true || event.keyCode === 229) return;
                      // ⌘W / Ctrl+W is the browser's close-tab chord. Claim it
                      // on the caret itself so a window handler that bails
                      // cannot leave the browser to close the page.
                      if (isClose(event)) {
                        event.preventDefault();
                        event.stopPropagation();
                        if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
                        closeDoc();
                        return;
                      }
                      if (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey) {
                        if (doc.external) { event.preventDefault(); return; }
                        event.preventDefault();
                        const el = event.target;
                        const start = el.selectionStart || 0;
                        const end = el.selectionEnd || 0;
                        const insertWithUndo = (from, to, textVal, nextStart, nextEnd) => {
                          try {
                            el.setSelectionRange(from, to);
                            if (document.execCommand("insertText", false, textVal)) {
                              el.setSelectionRange(nextStart, nextEnd);
                              caretRef.current = { start: nextStart, end: nextEnd };
                              return;
                            }
                          } catch {}
                          const next = doc.text.slice(0, from) + textVal + doc.text.slice(to);
                          caretRef.current = { start: nextStart, end: nextEnd };
                          setDoc({ ...doc, text: next, stub: false });
                        };
                        if (!event.shiftKey && start === end) {
                          insertWithUndo(start, end, "\t", start + 1, start + 1);
                          return;
                        }
                        const lineStart = doc.text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
                        const lineEndRaw = doc.text.indexOf("\n", end > start && doc.text[end - 1] === "\n" ? end - 1 : end);
                        const lineEnd = lineEndRaw < 0 ? doc.text.length : lineEndRaw;
                        const block = doc.text.slice(lineStart, lineEnd);
                        const lines = block.split("\n");
                        let changed = false;
                        const updated = lines.map((ln) => {
                          if (!event.shiftKey) { changed = true; return "\t" + ln; }
                          if (ln.startsWith("\t")) { changed = true; return ln.slice(1); }
                          const m = /^ {1,4}/.exec(ln);
                          if (m) { changed = true; return ln.slice(m[0].length); }
                          return ln;
                        });
                        if (!changed) return;
                        const replacement = updated.join("\n");
                        insertWithUndo(lineStart, lineEnd, replacement, lineStart, lineStart + replacement.length);
                        return;
                      }
                      if (event.key === "Enter" && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
                        if (doc.external) return;
                        const el = event.target;
                        const start = el.selectionStart || 0;
                        const end = el.selectionEnd || 0;
                        const lineStart = doc.text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
                        const indentMatch = /^[ \t]+/.exec(doc.text.slice(lineStart, start));
                        if (indentMatch) {
                          event.preventDefault();
                          const ins = "\n" + indentMatch[0];
                          try {
                            el.setSelectionRange(start, end);
                            if (document.execCommand("insertText", false, ins)) {
                              syncCaret();
                              return;
                            }
                          } catch {}
                          const next = doc.text.slice(0, start) + ins + doc.text.slice(end);
                          caretRef.current = start + ins.length;
                          setDoc({ ...doc, text: next });
                          return;
                        }
                      }
                      // Before the browser handles the repeat. Once the caret is
                      // on the clipped edge it stops moving, so the room has to
                      // exist first. Modified arrows jump; the select handler
                      // follows those after the caret has landed.
                      if (event.altKey || event.metaKey || event.ctrlKey) return;
                      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "ArrowLeft" || event.key === "ArrowRight") {
                        placeCaret(event.target, event.key);
                      }
                    },
                    onKeyUp: syncCaret, onSelect: syncCaret,
                    onScroll: (event) => {
                      const el = event.currentTarget;
                      // Zeroing scroll re-enters this handler. The second pass
                      // must not run: placeCaret would see a caret the browser
                      // is still trying to reveal and the two would chase.
                      if (el.dataset.dcePin === "1") return;
                      if (el.scrollTop === 0 && el.scrollLeft === 0) return;
                      el.dataset.dcePin = "1";
                      el.scrollTop = 0;
                      el.scrollLeft = 0;
                      el.dataset.dcePin = "";
                      placeCaret(el);
                    },
                    // The same-name tint is asked for by a gesture, not by the
                    // caret: a double-click names one identifier. A later
                    // click elsewhere (detail !== 2) drops it; the click that
                    // precedes onDoubleClick is left alone so the new pin can
                    // replace the old one instead of being cleared first.
                    onDoubleClick: () => {
                      const el = inputRef.current;
                      const current = docRef.current;
                      if (el === null || current === null || current.binary) return;
                      const hit = symbolAt(current.text, el.selectionStart || 0, el.selectionEnd || 0);
                      setUsagePin(hit === null ? null : { word: hit.word, at: hit.at, rel: current.rel });
                    },
                    // Leaving the editor drops the tint: it marks a word the
                    // reader was working on, and once the focus is elsewhere it
                    // is just colour left behind on the screen.
                    onBlur: () => setUsagePin(null),
                    onContextMenu: (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      popupAt.current = { x: event.clientX, y: event.clientY };
                      setEdMenu({ x: event.clientX, y: event.clientY });
                    },
                    onClick: (event) => {
                      syncCaret();
                      if (event.detail !== 2) setUsagePin(null);
                      if (event.shiftKey || (typeof event.button === "number" && event.button !== 0)) return;
                      const primary = IS_MAC
                        ? event.metaKey === true && event.ctrlKey !== true
                        : event.ctrlKey === true && event.metaKey !== true;
                      // Option/Alt+click jumps to the implementation.
                      // ⌘/Ctrl+click stays on the definition.
                      if (!event.altKey && !primary) return;
                      event.preventDefault();
                      popupAt.current = { x: event.clientX, y: event.clientY };
                      docApi.goto(event.altKey ? "goToImplementation" : "goToDefinition", true);
                    }
                  }))),
            popup ? h("div", {
              ref: popupRef,
              className: "dce-popup",
              style: {
                left: Math.max(8, Math.min(popup.x, (window.innerWidth || 800) - 360)),
                top: Math.max(8, Math.min(popup.y, (window.innerHeight || 600) - 180))
              }
            }, (function () {
              const nodes = [h("div", { key: "title", className: "dce-pophead" },
                h("span", { className: "dce-poptitle" }, t("resultCount").replace("{n}", String(popup.items.length))),
                h("button", { type: "button", className: "dce-popclose", title: t("closeTab"), onClick: () => setPopup(null) }, "×"))];
              let lastRel = null;
              popup.items.forEach((loc, i) => {
                const rel = loc.rel || "";
                if (rel !== lastRel) {
                  lastRel = rel;
                  const slash = rel.lastIndexOf("/");
                  const name = slash < 0 ? rel : rel.slice(slash + 1);
                  const dir = slash < 0 ? "" : rel.slice(0, slash);
                  const shown = dir.length <= 56 ? dir : "…" + dir.slice(dir.length - 55);
                  nodes.push(h("div", { key: "g:" + rel, className: "dce-popfile" },
                    h("div", { className: "dce-popname" }, name || rel),
                    dir ? h("div", { className: "dce-poppath", title: rel }, shown) : null
                  ));
                }
                const lineNo = loc.line + 1;
                const where = rel + ":" + lineNo;
                nodes.push(h("button", {
                  key: rel + ":" + loc.line + ":" + i,
                  type: "button",
                  className: "dce-popitem" + (i === popup.selected ? " dce-on" : ""),
                  title: where,
                  onClick: () => { setPopup(null); land(loc); }
                },
                  h("span", { className: "dce-popline" }, String(lineNo)),
                  h("span", { className: "dce-popsnip" }, loc.text || where)
                ));
              });
              return nodes;
            })()) : null),
            h("div", { className: "dce-dbwork", "data-dce-dbwork": "1", ref: dbWorkRef }))),
          h("div", { className: "dce-status" },
            activeDiff !== null
              ? h("span", null, t("diffTab"))
              : doc !== null && doc.image
                ? h("span", null, t("image"))
              : doc !== null && (doc.preview || doc.excel)
                ? h("span", null, t("preview"))
              : mdPreview
                ? h("span", null, t("preview"))
                : h("span", { ref: caretLineRef }, t("line") + " " + caretAt.current.line),
            activeDiff !== null || mdPreview || (doc !== null && (doc.image || doc.preview || doc.excel)) ? null : h("span", { ref: caretColRef }, t("col") + " " + caretAt.current.col),
            doc !== null && !doc.binary ? h("span", null, doc.text.length + " " + t("chars")) : null,
            status !== "" ? h("span", { className: statusOk ? "" : "dce-err" }, status) : null,
            chunkError !== null && status === "" ? h("span", { className: "dce-err", title: chunkError }, t("chunkError")) : null,
            h("span", { className: "dce-gap" }),
            h("button", {
              type: "button",
              className: "dce-keysbtn",
              ref: keysBtnRef,
              "data-on": keysOpen ? "true" : "false",
              title: t("keys"),
              "aria-label": t("keys"),
              "aria-expanded": keysOpen ? "true" : "false",
              onClick: () => {
                setKeysOpen((open) => !open);
                setRecordingId(null);
                setKeysNote("");
              }
            }, h("svg", { viewBox: "0 0 16 16", fill: "none", "aria-hidden": true },
              h("rect", { x: "1.6", y: "3.2", width: "12.8", height: "9.6", rx: "1.6", stroke: "currentColor", strokeWidth: "1.3" }),
              h("path", { d: "M4 8.2h2.2M7 8.2h2M10 8.2h2M5 10.4h6", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round" }))),
            gitReady ? h("button", {
              type: "button",
              className: "dce-gitbtn",
              "data-on": dockOn ? "true" : "false",
              title: gitTip,
              "aria-label": gitTip,
              onClick: () => {
                const api = window.__dshGitPanel;
                if (api !== undefined && api !== null && typeof api.toggle === "function") api.toggle();
              }
            }, "Git") : null,
            runReady ? h("button", {
              type: "button",
              className: "dce-gitbtn",
              "data-on": runOn ? "true" : "false",
              title: runTip,
              "aria-label": runTip,
              onClick: () => {
                const api = window.__dshRunPanel;
                if (api !== undefined && api !== null && typeof api.toggle === "function") api.toggle();
              }
            }, t("runDock")) : null,
            dbDockReady ? h("button", {
              type: "button",
              className: "dce-gitbtn",
              "data-on": dbDockOn ? "true" : "false",
              title: t("dbDock"),
              "aria-label": t("dbDock"),
              onClick: () => {
                const api = window.__dshDatabaseDock;
                if (api !== undefined && api !== null && typeof api.toggle === "function") api.toggle();
              }
            }, t("dbDock")) : null,
            activeDiff !== null ? h("span", null, t("readOnly")) : null,
            doc !== null && !doc.binary ? h("button", { type: "button", title: t("eol"), "aria-label": t("eol") + " " + eolLabel, onClick: cycleEol }, eolLabel) : null,
            doc !== null && !doc.image && !doc.preview && !doc.excel ? h("span", null, t("utf8")) : null,
            doc !== null ? h("span", null, doc.lang.label) : null,
            h("button", {
              type: "button",
              className: "dce-modebtn",
              title: t("openModeHint"),
              "aria-label": (openModeState === "push" ? t("openModePush") : t("openModeFullscreen")) + ". " + t("openModeHint"),
              onClick: () => {
                const next = openModeState === "push" ? "fullscreen" : "push";
                try { window.localStorage.setItem(OPEN_MODE_KEY, next); } catch {}
                try { window.dispatchEvent(new CustomEvent("dsh-open-mode", { detail: next })); } catch {}
                setOpenModeState(next);
                const seat = columnSeat();
                if (seat === undefined) return;
                try { if (typeof seat.actions.setMode === "function") seat.actions.setMode(seat.sessionId, next); } catch {}
                try { if (typeof seat.actions.setExpanded === "function") seat.actions.setExpanded(seat.sessionId, true); } catch {}
              }
            }, openModeState === "push" ? t("openModePush") : t("openModeFullscreen"))),
          renderKeys(),
          tabMenu ? h("div", {
            ref: tabMenuRef,
            className: "dce-menu",
            style: {
              left: Math.max(8, Math.min(tabMenu.x, (window.innerWidth || 800) - 180)),
              top: Math.max(8, Math.min(tabMenu.y, (window.innerHeight || 600) - 160))
            }
          },
            h("button", { type: "button", onClick: () => { const m = tabMenu; setTabMenu(null); if (m.kind === "diff") closeDiffTab(m.key); else closeFileTab(m.rel); } }, t("closeTab")),
            h("button", { type: "button", onClick: () => { const m = tabMenu; setTabMenu(null); closeOtherTabs(m.kind === "diff" ? m.key : m.rel, m.kind === "diff"); } }, t("closeOthers")),
            h("button", { type: "button", onClick: () => { setTabMenu(null); closeAllEditorTabs(); } }, t("closeAll")),
            tabMenu.kind === "file" && !tabMenu.external ? h("div", { className: "dce-msep" }) : null,
            tabMenu.kind === "file" && !tabMenu.external ? h("button", { type: "button", onClick: () => { const rel = tabMenu.rel; setTabMenu(null); openRel(rel); revealInTree(rel); } }, t("locate")) : null,
            tabMenu.kind === "diff" ? h("div", { className: "dce-msep" }) : null,
            tabMenu.kind === "diff" ? h("button", { type: "button", onClick: () => { setTabMenu(null); jumpDiff(); } }, t("jumpCode")) : null) : null,
          edMenu ? h("div", {
            ref: edMenuRef,
            className: "dce-menu",
            style: {
              left: Math.max(8, Math.min(edMenu.x, (window.innerWidth || 800) - 180)),
              top: Math.max(8, Math.min(edMenu.y, (window.innerHeight || 600) - 190))
            }
          },
            h("button", { type: "button", disabled: doc === null || doc.binary, onClick: () => { setEdMenu(null); docApi.goto("goToDefinition", true); } }, t("goToDef")),
            h("button", { type: "button", disabled: doc === null || doc.binary, onClick: () => { setEdMenu(null); docApi.goto("findReferences", true); } }, t("findRefs")),
            h("button", { type: "button", disabled: doc === null || doc.binary, onClick: () => { setEdMenu(null); docApi.goto("goToImplementation", true); } }, t("goToImpl")),
            h("div", { className: "dce-msep" }),
            h("button", { type: "button", disabled: doc === null || doc.binary, onClick: () => { setEdMenu(null); openFind(); } }, t("find")),
            h("button", { type: "button", disabled: doc === null || doc.binary || doc.external || !dirty, onClick: () => { setEdMenu(null); save(); } }, t("save")),
            h("button", { type: "button", disabled: doc === null, onClick: () => { setEdMenu(null); const nav = window.__dshFilesNavigator; if (nav && typeof nav.mentionFile === "function") nav.mentionFile(); } }, t("mentionChat"))) : null,
          renderTreeDialog(),
          h("div", { className: "dce-gitsplit", onPointerDown: onGitDrag, title: runOn ? runTip : (dbDockOn ? t("dbDock") : (dockOn ? gitTip : t("resizeDock"))) }),
          h("div", { className: "dce-gitpane", ref: gitPaneRef, style: { height: gitH } }),
          h("div", { className: "dce-dbpane", ref: dbPaneRef, style: { height: gitH } }));
      }

      const isSave = (event) => {
        if (event.code !== "KeyS" || event.altKey || event.shiftKey || event.repeat === true) return false;
        if (IS_MAC) return event.metaKey === true && event.ctrlKey !== true;
        return event.ctrlKey === true && event.metaKey !== true;
      };
      const isFind = (event) => {
        if (event.code !== "KeyF" || event.altKey || event.shiftKey || event.repeat === true) return false;
        if (IS_MAC) return event.metaKey === true && event.ctrlKey !== true;
        return event.ctrlKey === true && event.metaKey !== true;
      };
      const isClose = (event) => {
        if (event.code !== "KeyW" || event.altKey || event.shiftKey || event.repeat === true) return false;
        if (IS_MAC) return event.metaKey === true && event.ctrlKey !== true;
        return event.ctrlKey === true && event.metaKey !== true;
      };
      const foreignField = () => {
        const el = document.activeElement;
        if (el === null || el === undefined) return false;
        if (typeof el.closest === "function") {
          if (el.closest(".dce-sqlcm") !== null) return false;
          if (el.closest(".dce-dbwork, .dce-dbtree, .dce-db-tabs, .dce-dbpane, .ddb-sql-page, .ddb-dock, .ddb-menu, .ddb-overlay, .cm-editor, .ddb-sql-host") !== null) return true;
          if (el.closest(".dce-root") !== null) return false;
        }
        const tag = el.tagName;
        return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable === true;
      };
      // The center editor (file, diff, preview, find, SQL console). The file
      // tree and the bottom docks sit outside this box.
      const editorDocNode = (event) => {
        const nodes = [event && event.target, document.activeElement];
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          if (node !== null && node !== undefined && typeof node.closest === "function" && node.closest(".dce-doc") !== null) return node;
        }
        return null;
      };
      const editorDocIsConsole = (node) => node !== null && typeof node.closest === "function"
        && node.closest(".dce-sqlcm") === null
        && node.closest(".dce-dbwork, .cm-editor, .ddb-sql-page, .ddb-sql-host") !== null;
      // Run SQL in the open file. ⌘⏎ is the selection, or the statement at the
      // caret. ⌘⇧⏎ is the whole script. The console's own editor answers the
      // same chord first when focus is in it.
      const isSqlFileDoc = () => {
        const rel = typeof docApi.currentRel === "function" ? docApi.currentRel() : "";
        return /\.sql$/i.test(rel);
      };
      // One action, one id: the database half registers `database.runFile`, so
      // the shortcut list has a single row and a rebind here is the rebind
      // there too. Until that half boots the default chord is what answers.
      const runSqlHeld = (event) => {
        const spec = ideaKeys.has("database.runFile") ? ideaKeys.binding("database.runFile") : undefined;
        // Unbound on purpose: nothing to match, not "fall back to the default".
        if (spec === null) return false;
        if (!chordMatches(spec === undefined ? SQL_RUN_CHORD : spec, event, ["Enter", "NumpadEnter"])) return false;
        return isSqlFileDoc();
      };
      const runSqlAllHeld = (event) => {
        const spec = ideaKeys.has("database.runFileScript") ? ideaKeys.binding("database.runFileScript") : undefined;
        if (spec === null) return false;
        if (!chordMatches(spec === undefined ? SQL_RUN_ALL_CHORD : spec, event, ["Enter", "NumpadEnter"])) return false;
        return isSqlFileDoc();
      };
      const runOpenSql = (scope) => {
        const db = sqlRunApi();
        if (db === null) { showStatus(t("sqlHalfLoading")); return false; }
        try { return db.runFile(scope) !== false; } catch { return false; }
      };
      const onEditKey = (event) => {
        if (window.__dshShortcutCapture === true) return;
        if (!editorVisible() || event.isComposing === true) return;
        // Before anything else: the editor has no editable surface of its own
        // (the caret lives in a hidden input), so the console's ⌘⏎ / Ctrl+⏎ is
        // free to mean "run this file" here.
        if (!foreignField() && runSqlAllHeld(event)) {
          if (runOpenSql("script")) {
            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
          }
          return;
        }
        if (!foreignField() && runSqlHeld(event)) {
          if (runOpenSql("statement")) {
            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
          }
          return;
        }
        // Host Web sidebar chords. Consuming them here makes the toggle look
        // dead whenever this tab is active and focus is not in another field.
        if (hostSidebarChord(event)) return;
        if (isSave(event) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.save();
          return;
        }
        if (isFind(event) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.find();
          return;
        }
        if (held("editor.definition", DEFINITION, event) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.goto("goToDefinition");
          return;
        }
        if (held("editor.references", REFERENCES, event) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.goto("findReferences");
          return;
        }
        if (held("editor.implementation", IMPLEMENTATION, event) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.goto("goToImplementation");
          return;
        }
        if ((held("editor.back", BACK, event) || chordMatches(LEGACY_BACK, event, [])) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.back();
          return;
        }
        if (held("editor.forward", FORWARD, event) && !foreignField()) {
          event.preventDefault();
          event.stopPropagation();
          docApi.forward();
          return;
        }
        // Focus in the editor area. Cancel before any later handler can bail
        // and leave ⌘W / Ctrl+W to the browser. A SQL console still closes
        // through the database chord; a file or diff closes itself.
        const docNode = editorDocNode(event);
        if (isClose(event) && docNode !== null && editorVisible()) {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
          // A SQL console is the current tab even when focus sits on its
          // chrome (the tab strip) rather than the caret. A file or diff
          // closes itself and does not let an open result dock take ⌘W.
          const dbTab = typeof docApi.activeDatabaseTab === "function" && docApi.activeDatabaseTab() !== "";
          if (dbTab || editorDocIsConsole(docNode)) {
            const db = window.__dshDatabaseHotkeys;
            if (db !== undefined && db !== null && typeof db.closeTab === "function") {
              try { if (db.closeTab(event) === true) return; } catch {}
            }
          }
          docApi.closeDoc();
          return;
        }
        if (isClose(event) && window.__dshFilesCloseOwned !== true) {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
          const db = window.__dshDatabaseHotkeys;
          if (db !== undefined && db !== null && typeof db.closeTab === "function") {
            try { if (db.closeTab(event) === true) return; } catch {}
          }
          docApi.closeDoc();
        }
      };
      window.addEventListener("keydown", onEditKey, true);
      window.__dshEditorHotkeys = {
        closeDoc: () => docApi.closeDoc(),
        save: () => docApi.save(),
        goto: (operation) => { if (typeof docApi.goto === "function") docApi.goto(operation); },
        back: () => { if (typeof docApi.back === "function") docApi.back(); },
        forward: () => { if (typeof docApi.forward === "function") docApi.forward(); },
        revealLine: (line) => { if (typeof docApi.revealLine === "function") docApi.revealLine(line); },
        currentFile: () => (typeof docApi.currentFile === "function" ? docApi.currentFile() : null)
      };
      // One half failing must not take the others with it — a broken
      // client.database.js would otherwise cost the file tree, Git and Run too —
      // but it must not be silent either: the failed half is marked on the page
      // (`__dshIdeaChunkErrors`, and a notice) instead of only a console line
      // nobody scrolls back to.
      const reportChunkFailure = (file, err) => {
        console.error("dsh-idea: " + file, err);
        try {
          window.__dshIdeaChunkErrors = window.__dshIdeaChunkErrors || {};
          window.__dshIdeaChunkErrors[file] = String((err && err.message) || err);
          window.dispatchEvent(new CustomEvent("dsh-idea-chunk-error", { detail: { file, message: window.__dshIdeaChunkErrors[file] } }));
        } catch {}
      };
      let disposed = false;
      const bootChunk = async (file) => {
        try {
          const mod = await require.async("./" + file);
          if (disposed) return;
          if (mod !== null && mod !== undefined && typeof mod.apply === "function") mod.apply(ctx);
        } catch (err) {
          if (!disposed) reportChunkFailure(file, err);
        }
      };
      bootChunk("client.nav.js");
      bootChunk("client.git.js");
      bootChunk("client.run.js");
      // The database half is the largest chunk (≈350 KB of editor, console and
      // result grid) and most sessions never open it. Boot it on idle — or the
      // moment the user asks for it — instead of on the critical path. The
      // `dsh-database-ready` event already flips the toolbar, the SQL-run entry
      // and the left-tool strip, so a late boot looks the same as an early one.
      let databaseBooted = false;
      const bootDatabase = () => {
        if (disposed || databaseBooted) return;
        databaseBooted = true;
        bootChunk("client.database.js");
      };
      window.__dshIdeaLoadDatabase = bootDatabase;
      try {
        // A session that left the database panel open boots it immediately.
        if (window.localStorage.getItem(LEFT_TOOL_KEY) === "database") bootDatabase();
      } catch {}
      let idleHandle = null;
      let idleIsRic = false;
      if (!databaseBooted) {
        if (typeof window.requestIdleCallback === "function") {
          idleIsRic = true;
          idleHandle = window.requestIdleCallback(bootDatabase, { timeout: 3000 });
        } else {
          idleHandle = window.setTimeout(bootDatabase, 1200);
        }
      }

      ctx.effect(() => () => {
        disposed = true;
        if (idleHandle !== null) {
          if (idleIsRic && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleHandle);
          else window.clearTimeout(idleHandle);
          idleHandle = null;
        }
        window.removeEventListener("keydown", onEditKey, true);
        try { delete window.__dshEditorPanel; delete window.__dshEditorHotkeys; } catch {}
        try { delete window.__dshIdeaRoot; } catch { window.__dshIdeaRoot = undefined; }
        if (window.__dshIdeaLoadDatabase === bootDatabase) {
          try { delete window.__dshIdeaLoadDatabase; } catch { window.__dshIdeaLoadDatabase = undefined; }
        }
        if (window.__dshIdeaKeys === ideaKeys) {
          try { delete window.__dshIdeaKeys; } catch { window.__dshIdeaKeys = undefined; }
        }
      });
    }

    exports.apply = apply;
    exports.inject = ["slots"];
    exports.name = "dsh-idea-client";
    return module.exports;
  }
});
