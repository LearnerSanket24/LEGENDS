import assert from "node:assert/strict";
import test from "node:test";
import { createCorsOriginChecker } from "./corsOrigins.js";

test("allows exact configured production origins and normalizes trailing slashes", () => {
  const isAllowed = createCorsOriginChecker(
    ["https://legends-lemon.vercel.app/", "https://legends-2698k75ii-learnersanket24s-projects.vercel.app"],
    { isProduction: true },
  );

  assert.equal(isAllowed("https://legends-lemon.vercel.app"), true);
  assert.equal(isAllowed("https://legends-2698k75ii-learnersanket24s-projects.vercel.app"), true);
  assert.equal(isAllowed("http://localhost:5173"), false);
  assert.equal(isAllowed("https://evil.example.com"), false);
});

test("supports project-scoped Vercel preview wildcard patterns while rejecting bare wildcard", () => {
  const isAllowed = createCorsOriginChecker(
    ["*", "https://legends-lemon.vercel.app", "https://*-learnersanket24s-projects.vercel.app"],
    { isProduction: true },
  );

  assert.equal(isAllowed("https://legends-lemon.vercel.app"), true);
  assert.equal(isAllowed("https://legends-abc123-learnersanket24s-projects.vercel.app"), true);
  assert.equal(isAllowed("https://other-team.vercel.app"), false);
  assert.equal(isAllowed("https://sub.domain-learnersanket24s-projects.vercel.app"), false);
});

test("allows localhost origins only outside production", () => {
  const isAllowedDev = createCorsOriginChecker([], { isProduction: false });
  assert.equal(isAllowedDev("http://localhost:5173"), true);
  assert.equal(isAllowedDev("http://127.0.0.1:5173"), true);
});
