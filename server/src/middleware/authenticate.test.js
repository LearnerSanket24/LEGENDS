import assert from "node:assert/strict";
import test from "node:test";
import { requireAdmin } from "./authenticate.js";

function mockResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("requireAdmin rejects unauthenticated or customer users with 403", () => {
  const res1 = mockResponse();
  let called1 = false;
  requireAdmin({ user: null }, res1, () => {
    called1 = true;
  });
  assert.equal(called1, false);
  assert.equal(res1.statusCode, 403);

  const res2 = mockResponse();
  let called2 = false;
  requireAdmin({ user: { role: "customer" } }, res2, () => {
    called2 = true;
  });
  assert.equal(called2, false);
  assert.equal(res2.statusCode, 403);
});

test("requireAdmin allows authenticated admin users", () => {
  const res = mockResponse();
  let called = false;
  requireAdmin({ user: { role: "admin" } }, res, () => {
    called = true;
  });
  assert.equal(called, true);
});
