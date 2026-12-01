import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const clientDistIndex = fileURLToPath(new URL("../../client/dist/index.html", import.meta.url));

test("Single-service Express app serves SPA routes, 3D GLB/images, and preserves API 404s and webhooks", async () => {
  assert.ok(
    fs.existsSync(clientDistIndex),
    `Expected built frontend at ${clientDistIndex}. Run "npm --prefix client run build" first.`,
  );

  process.env.SERVE_CLIENT = "true";
  const { default: app } = await import(`./app.js?spaTest=${Date.now()}`);

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
    s.once("error", reject);
  });
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check endpoint
    const healthRes = await fetch(`${origin}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: "ok", service: "legends-store-api" });

    // 2. API 404 must return JSON 404, not SPA index.html
    const apiNotFound = await fetch(`${origin}/api/non-existent-endpoint`);
    assert.equal(apiNotFound.status, 404);
    assert.match(apiNotFound.headers.get("content-type") || "", /application\/json/);
    assert.deepEqual(await apiNotFound.json(), { error: "API endpoint not found." });

    // 3. Webhook route must remain handled by /api/webhooks (not SPA fallback or JSON 404)
    const webhookRes = await fetch(`${origin}/api/webhooks/razorpay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    assert.notEqual(webhookRes.status, 404);
    assert.match(webhookRes.headers.get("content-type") || "", /application\/json/);

    // 4. Same-origin POST request passes CORS even without CLIENT_ORIGIN configured
    const sameOriginPost = await fetch(`${origin}/api/auth/google`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal(sameOriginPost.status, 400);
    assert.equal(sameOriginPost.headers.get("access-control-allow-origin"), origin);

    // 5. SPA routes serve index.html with Google/Razorpay-compatible COOP & CSP headers
    for (const spaPath of ["/", "/home", "/collection", "/product/phoenix", "/admin/orders"]) {
      const res = await fetch(`${origin}${spaPath}`);
      assert.equal(res.status, 200, `Expected 200 for SPA route ${spaPath}`);
      assert.match(res.headers.get("content-type") || "", /text\/html/);
      assert.equal(res.headers.get("cross-origin-opener-policy"), "same-origin-allow-popups");
      const csp = res.headers.get("content-security-policy") || "";
      assert.match(csp, /https:\/\/accounts\.google\.com/);
      assert.match(csp, /https:\/\/checkout\.razorpay\.com/);
      const html = await res.text();
      assert.match(html, /LEGENDS/);
    }

    // 6. 3D GLB model and static images load with expected MIME types
    const glbRes = await fetch(`${origin}/models/legends-sneaker.glb`);
    assert.equal(glbRes.status, 200);
    assert.match(glbRes.headers.get("content-type") || "", /model\/gltf-binary|application\/octet-stream/);
    const glbBuf = await glbRes.arrayBuffer();
    assert.ok(glbBuf.byteLength > 1000, "Expected non-empty GLB binary");

    const imgRes = await fetch(`${origin}/images/products/01_phoenix.png`);
    assert.equal(imgRes.status, 200);
    assert.match(imgRes.headers.get("content-type") || "", /image\/png/);

    const svgRes = await fetch(`${origin}/images/legends-footer-logo.svg`);
    assert.equal(svgRes.status, 200);
    assert.match(svgRes.headers.get("content-type") || "", /image\/svg\+xml/);

    // 7. Missing static asset returns 404 rather than HTML
    const missingAsset = await fetch(`${origin}/models/does-not-exist.glb`);
    assert.equal(missingAsset.status, 404);
  } finally {
    delete process.env.SERVE_CLIENT;
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
