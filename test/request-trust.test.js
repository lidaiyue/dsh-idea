import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTrustDecision,
  canonicalizeHostname,
  loopbackRequest,
  originMatchesHost,
  requestTrustDecision
} from "../lib/request-trust.js";
import { safeMessage } from "../lib/http.js";

function req(headers, extra = {}) {
  return { headers, ...extra };
}

test("loopbackRequest requires Origin to match Host host and port", () => {
  assert.equal(loopbackRequest(req({ host: "127.0.0.1:3000" })), false);
  assert.equal(loopbackRequest(req({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" })), true);
  assert.equal(loopbackRequest(req({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:9999" })), false);
  assert.equal(loopbackRequest(req({ host: "127.0.0.1:3000", origin: "http://localhost:3000" })), false);
  assert.equal(loopbackRequest(req({ host: "127.0.0.1:3000", origin: "null" })), false);
});

test("missing Sec-Fetch-Site is not enough; same-site and cross-site are rejected", () => {
  const headers = { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" };
  assert.equal(loopbackRequest(req(headers)), true);
  assert.equal(loopbackRequest(req({ ...headers, "sec-fetch-site": "same-origin" })), true);
  assert.equal(loopbackRequest(req({ ...headers, "sec-fetch-site": "none" })), true);
  assert.equal(loopbackRequest(req({ ...headers, "sec-fetch-site": "same-site" })), false);
  assert.equal(loopbackRequest(req({ ...headers, "sec-fetch-site": "cross-site" })), false);
  assert.equal(loopbackRequest(req({ ...headers, "sec-fetch-site": "cross-site, same-origin" })), false);
});

test("IPv6 Host and Origin compare equal with or without brackets", () => {
  assert.equal(canonicalizeHostname("[::1]"), "::1");
  assert.equal(canonicalizeHostname("::1"), "::1");
  assert.equal(originMatchesHost("http://[::1]:3000", "[::1]:3000"), true);
  assert.equal(loopbackRequest(req({ host: "[::1]:3000", origin: "http://[::1]:3000" })), true);
  assert.equal(loopbackRequest(req({ host: "[::1]:3000", origin: "http://127.0.0.1:3000" })), false);
});

test("a non-loopback remoteAddress is refused even when Origin matches", () => {
  assert.equal(loopbackRequest(req(
    { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
    { socket: { remoteAddress: "203.0.113.4" } }
  )), false);
  assert.equal(loopbackRequest(req(
    { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
    { socket: { remoteAddress: "::ffff:127.0.0.1" } }
  )), true);
});

test("connection.requestRejection wins over the loopback fallback", () => {
  const trusted = req({ host: "example.com", origin: "https://example.com" });
  const ctxAllow = { get: (name) => name === "connection" ? { requestRejection: () => undefined } : undefined };
  const ctxDeny = { get: (name) => name === "connection" ? { requestRejection: () => 403 } : undefined };
  assert.equal(requestTrustDecision(trusted, ctxAllow), true);
  assert.deepEqual(requestTrustDecision(trusted, ctxDeny), { status: 403 });
  assert.equal(loopbackRequest(trusted), false);
});

test("applyTrustDecision writes 403 when no connection fence and the request is untrusted", () => {
  let status = 0;
  let body = "";
  const res = { writeHead(code) { status = code; }, end(chunk) { body = chunk ? String(chunk) : ""; } };
  const json = (w, code, payload) => {
    const text = JSON.stringify(payload);
    w.writeHead(code);
    w.end(text);
  };
  assert.equal(applyTrustDecision(req({ host: "127.0.0.1:3000" }), res, { get: () => undefined }, json), false);
  assert.equal(status, 403);
  assert.equal(JSON.parse(body).error, "request-not-trusted");
});

test("safeMessage redacts userinfo, bearer tokens, and secret pairs", () => {
  const err = new Error("clone failed https://user:hunter2@example.com/repo.git Bearer abcdef password=super-secret");
  const text = safeMessage(err);
  assert.match(text, /https:\/\/\[redacted\]@example.com/);
  assert.match(text, /Bearer \[redacted\]/);
  assert.match(text, /password=\[redacted\]/);
  assert.equal(text.includes("hunter2"), false);
  assert.equal(text.includes("abcdef"), false);
  assert.equal(text.includes("super-secret"), false);
});
