/**
 * Callers of an overriding method are often recorded on the method it implements,
 * not on the override. A click on the implementation then sees only itself.
 * This asks the language server for the base method and returns its call sites,
 * or the base declaration when nothing calls it.
 */

const METHOD_KIND = 6;
const FUNCTION_KIND = 12;
const MAX_SUPERTYPES = 8;
const MAX_LOCATIONS = 50;

/**
 * @param {import("./client.js").LspClient} client
 * @param {string} uri
 * @param {number} line
 * @param {number} character
 * @returns {Promise<object[]>} LSP locations, `{ uri, range }`
 */
export async function baseLocations(client, uri, line, character) {
  const symbols = await request(client, "textDocument/documentSymbol", {
    textDocument: { uri }
  });
  const here = methodAt(symbols, line, character);
  if (here === null) return [];
  const signature = sigKey(here.symbol);
  if (signature === "") return [];

  const prepared = await request(client, "textDocument/prepareTypeHierarchy", {
    textDocument: { uri },
    position: { line, character }
  });
  const origin = Array.isArray(prepared) ? prepared[0] : null;
  if (origin === null || origin === undefined) return [];

  const supers = await request(client, "typeHierarchy/supertypes", { item: origin });
  if (!Array.isArray(supers) || supers.length === 0) return [];

  const calls = [];
  const declarations = [];
  const seen = new Set();
  let looked = 0;
  for (const sup of supers) {
    if (looked >= MAX_SUPERTYPES) break;
    if (!sup || typeof sup.uri !== "string" || sup.uri === "" || isObjectType(sup)) continue;
    looked += 1;
    const members = await request(client, "textDocument/documentSymbol", {
      textDocument: { uri: sup.uri }
    });
    for (const member of methodsNamed(members, signature, sup.name)) {
      const range = nameRange(member);
      const memberUri = symbolUri(member, sup.uri);
      if (range === null || memberUri === null) continue;
      const declared = { uri: memberUri, range };
      if (sameSpot(declared, uri, line, character) || sameStart(declared, here.uri, here.range)) continue;
      let refs = [];
      try {
        refs = await client.references(memberUri, range.start.line, range.start.character, true);
      } catch (err) {
        if (unsupported(err)) continue;
        throw err;
      }
      let callCount = 0;
      for (const loc of refs) {
        if (!loc || !loc.uri || !loc.range) continue;
        if (sameStart(loc, memberUri, range) || sameSpot(loc, uri, line, character)) continue;
        pushUnique(calls, seen, loc);
        callCount += 1;
      }
      if (callCount === 0) pushUnique(declarations, seen, declared);
      if (calls.length >= MAX_LOCATIONS) break;
    }
    if (calls.length >= MAX_LOCATIONS) break;
  }
  const picked = calls.length > 0 ? calls : declarations;
  return picked.slice(0, MAX_LOCATIONS);
}

async function request(client, method, params) {
  try {
    return await client.request(method, params);
  } catch (err) {
    if (unsupported(err)) return null;
    throw err;
  }
}

function unsupported(err) {
  return !!err && (err.code === -32601 || err.code === -32602);
}

function isObjectType(item) {
  if (item.data === "java/lang/Object") return true;
  return item.name === "Object" && item.detail === "java.lang";
}

/** Method whose name range contains the caret. Smallest range wins. */
function methodAt(list, line, character) {
  let best = null;
  let bestSize = Infinity;
  for (const symbol of flatten(list)) {
    if (!isMethod(symbol)) continue;
    const range = nameRange(symbol);
    const uri = symbolUri(symbol, null);
    if (range === null || !contains(range, line, character)) continue;
    const size = spanSize(range);
    if (size < bestSize) {
      best = { symbol, range, uri };
      bestSize = size;
    }
  }
  return best;
}

function methodsNamed(list, signature, typeName) {
  const out = [];
  for (const symbol of flatten(list)) {
    if (!isMethod(symbol) || !sameSig(sigKey(symbol), signature)) continue;
    const container = typeof symbol.containerName === "string" ? symbol.containerName : "";
    if (container !== "" && typeName && container !== typeName && !container.endsWith("." + typeName)) continue;
    out.push(symbol);
  }
  return out;
}

function flatten(list, out = []) {
  if (!Array.isArray(list)) return out;
  for (const symbol of list) {
    if (symbol === null || symbol === undefined || typeof symbol !== "object") continue;
    out.push(symbol);
    if (Array.isArray(symbol.children)) flatten(symbol.children, out);
  }
  return out;
}

function isMethod(symbol) {
  return symbol.kind === METHOD_KIND || symbol.kind === FUNCTION_KIND;
}

function sigKey(symbol) {
  const name = typeof symbol.name === "string" ? symbol.name : "";
  const detail = typeof symbol.detail === "string" ? symbol.detail : "";
  const raw = name.includes("(") ? name : (detail.includes("(") ? name + detail : name);
  return raw.replace(/\s+/g, "");
}

function sameSig(a, b) {
  if (a === "" || b === "") return false;
  if (a === b) return true;
  const an = a.slice(0, a.indexOf("(") < 0 ? a.length : a.indexOf("("));
  const bn = b.slice(0, b.indexOf("(") < 0 ? b.length : b.indexOf("("));
  if (an === "" || an !== bn) return false;
  return !a.includes("(") || !b.includes("(");
}

function nameRange(symbol) {
  if (symbol.selectionRange && symbol.selectionRange.start && symbol.selectionRange.end) {
    return symbol.selectionRange;
  }
  const range = symbol.location && symbol.location.range ? symbol.location.range : symbol.range;
  if (!range || !range.start || !range.end) return null;
  // A DocumentSymbol `range` covers the whole body. Only a one-line range is a name.
  if (!symbol.location && !symbol.selectionRange && range.start.line !== range.end.line) return null;
  return range;
}

function symbolUri(symbol, fallback) {
  if (symbol.location && typeof symbol.location.uri === "string" && symbol.location.uri !== "") {
    return symbol.location.uri;
  }
  return fallback;
}

function contains(range, line, character) {
  if (compare(line, character, range.start.line, range.start.character) < 0) return false;
  if (compare(line, character, range.end.line, range.end.character) > 0) return false;
  return true;
}

function spanSize(range) {
  return (range.end.line - range.start.line) * 100000 + (range.end.character - range.start.character);
}

function compare(line, character, otherLine, otherCharacter) {
  if (line !== otherLine) return line - otherLine;
  return character - otherCharacter;
}

function sameStart(loc, uri, range) {
  if (!loc || !loc.range || !loc.range.start || !range || !range.start) return false;
  return uriKey(loc.uri) === uriKey(uri)
    && loc.range.start.line === range.start.line
    && loc.range.start.character === range.start.character;
}

function sameSpot(loc, uri, line, character) {
  if (!loc || !loc.range || !contains(loc.range, line, character)) return false;
  return uriKey(loc.uri) === uriKey(uri);
}

function uriKey(uri) {
  if (typeof uri !== "string") return "";
  try {
    const parsed = new URL(uri);
    let path = decodeURIComponent(parsed.pathname);
    if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
    return path;
  } catch {
    return uri;
  }
}

function pushUnique(out, seen, loc) {
  if (out.length >= MAX_LOCATIONS) return;
  const start = loc.range.start;
  const key = uriKey(loc.uri) + ":" + start.line + ":" + start.character;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ uri: loc.uri, range: loc.range });
}
