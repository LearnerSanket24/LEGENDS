import assert from "node:assert/strict";
import test from "node:test";
import { fetchWithColdStartRetry, resolveApiBaseUrl } from "./apiBase.js";

test("appends /api when VITE_API_URL is set to the Render root URL without /api", () => {
  assert.equal(
    resolveApiBaseUrl("https://legends-api-4v9i.onrender.com", true),
    "https://legends-api-4v9i.onrender.com/api",
  );
  assert.equal(
    resolveApiBaseUrl("https://legends-api-4v9i.onrender.com/", true),
    "https://legends-api-4v9i.onrender.com/api",
  );
});

test("preserves /api suffix and removes accidental duplicate /api segments", () => {
  assert.equal(
    resolveApiBaseUrl("https://legends-api-4v9i.onrender.com/api", true),
    "https://legends-api-4v9i.onrender.com/api",
  );
  assert.equal(
    resolveApiBaseUrl("https://legends-api-4v9i.onrender.com/api/", true),
    "https://legends-api-4v9i.onrender.com/api",
  );
  assert.equal(
    resolveApiBaseUrl("https://legends-api-4v9i.onrender.com/api/api/", true),
    "https://legends-api-4v9i.onrender.com/api",
  );
});

test("falls back to localhost in development and /api in production when unset", () => {
  assert.equal(resolveApiBaseUrl("", false), "http://localhost:4000/api");
  assert.equal(resolveApiBaseUrl("", true), "/api");
});

test("fetchWithColdStartRetry recovers from Render cold-start 503 and network errors", async () => {
  let calls = 0;
  let retryCount = 0;

  const response = await fetchWithColdStartRetry(
    "https://legends-api-4v9i.onrender.com/api/auth/config",
    { method: "GET" },
    {
      retries: 2,
      retryDelayMs: 1,
      timeoutMs: 1000,
      onRetry: () => {
        retryCount += 1;
      },
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) throw new TypeError("Failed to fetch");
        if (calls === 2) return { status: 503, ok: false };
        return { status: 200, ok: true };
      },
    },
  );

  assert.equal(calls, 3);
  assert.equal(retryCount, 2);
  assert.equal(response.status, 200);
});

test("fetchWithColdStartRetry does not retry non-idempotent POST requests by default", async () => {
  let calls = 0;

  await assert.rejects(
    fetchWithColdStartRetry(
      "https://legends-api-4v9i.onrender.com/api/orders",
      { method: "POST" },
      {
        retries: 2,
        retryDelayMs: 1,
        fetchImpl: async () => {
          calls += 1;
          throw new TypeError("Failed to fetch");
        },
      },
    ),
    TypeError,
  );

  assert.equal(calls, 1);
});
