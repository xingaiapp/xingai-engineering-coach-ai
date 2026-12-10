import test from "node:test";
import assert from "node:assert/strict";
import { createDailyLimiter, parseLimit, getClientIp } from "./daily-limit.ts";

const at = (iso) => () => new Date(iso);

test("blocks a client after its daily limit", () => {
  const l = createDailyLimiter({ perClient: 2, global: 0, now: at("2026-12-09T10:00:00Z") });
  assert.equal(l.consume("a").ok, true);
  assert.equal(l.consume("a").ok, true);
  const r = l.consume("a");
  assert.equal(r.ok, false);
  assert.equal(r.scope, "client");
  assert.equal(r.resetAt, "2026-12-09T24:00:00Z");
  assert.equal(l.consume("b").ok, true);
});

test("global cap blocks every client", () => {
  const l = createDailyLimiter({ perClient: 0, global: 2, now: at("2026-12-09T10:00:00Z") });
  assert.equal(l.consume("a").ok, true);
  assert.equal(l.consume("b").ok, true);
  const r = l.consume("c");
  assert.equal(r.ok, false);
  assert.equal(r.scope, "global");
});

test("counters reset on a new UTC day", () => {
  let now = new Date("2026-12-09T23:59:00Z");
  const l = createDailyLimiter({ perClient: 1, global: 1, now: () => now });
  assert.equal(l.consume("a").ok, true);
  assert.equal(l.consume("a").ok, false);
  now = new Date("2026-12-10T00:01:00Z");
  assert.equal(l.consume("a").ok, true);
});

test("a limit of 0 disables that counter", () => {
  const l = createDailyLimiter({ perClient: 0, global: 0, now: at("2026-12-09T10:00:00Z") });
  for (let i = 0; i < 50; i++) assert.equal(l.consume("a").ok, true);
});

test("blocked calls are not counted", () => {
  const l = createDailyLimiter({ perClient: 1, global: 2, now: at("2026-12-09T10:00:00Z") });
  assert.equal(l.consume("a").ok, true);
  for (let i = 0; i < 5; i++) assert.equal(l.consume("a").ok, false);
  assert.equal(l.consume("b").ok, true); // global used 2 of 2 only by real calls
  assert.equal(l.consume("c").ok, false);
});

test("parseLimit falls back on bad input", () => {
  assert.equal(parseLimit(undefined, 7), 7);
  assert.equal(parseLimit("", 7), 7);
  assert.equal(parseLimit("abc", 7), 7);
  assert.equal(parseLimit("-3", 7), 7);
  assert.equal(parseLimit("0", 7), 0);
  assert.equal(parseLimit("12", 7), 12);
});

test("getClientIp prefers the first forwarded address", () => {
  const req = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } });
  assert.equal(getClientIp(req), "1.2.3.4");
  assert.equal(getClientIp(new Request("http://x")), "unknown");
});
