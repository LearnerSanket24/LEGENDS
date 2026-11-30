import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import app from "../app.js";
import { config } from "../config.js";
import User from "../models/User.js";

test("Google OAuth config and ID token verification flow", async () => {
  assert.ok(config.googleClientId, "GOOGLE_CLIENT_ID must be configured in server/.env");

  await mongoose.connect(config.mongoUri);
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api`;

  const ts = Date.now();
  const newGoogleEmail = `google-new-${ts}@example.com`;
  const existingEmail = `google-link-${ts}@example.com`;
  const existingLocalUser = await User.create({
    email: existingEmail,
    fullName: "Existing Local Customer",
    phone: "9876543299",
    emailVerified: false,
    passwordHash: "hash123",
    role: "customer",
  });

  const realFetch = globalThis.fetch;

  try {
    // 1. GET /api/auth/config exposes only googleClientId (no secrets)
    const cfgRes = await realFetch(`${base}/auth/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.googleClientId, config.googleClientId);
    assert.equal("googleClientSecret" in cfg, false);
    assert.equal("razorpayKeySecret" in cfg, false);

    // 2. Missing idToken returns 400
    const missingRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(missingRes.status, 400);

    // 3. Invalid Google token returns 401 (never 500)
    const badRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "invalid.token.value" }),
    });
    assert.equal(badRes.status, 401);

    // Stub globalThis.fetch only for oauth2.googleapis.com/tokeninfo calls
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input?.url || "";
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        const parsed = new URL(url);
        const token = parsed.searchParams.get("id_token");
        const futureExp = String(Math.floor(Date.now() / 1000) + 3600);

        if (token === "wrong_aud") {
          return new Response(
            JSON.stringify({
              aud: "wrong-client-id.apps.googleusercontent.com",
              iss: "https://accounts.google.com",
              exp: futureExp,
              sub: "sub_wrong",
              email: newGoogleEmail,
              email_verified: "true",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (token === "unverified_email") {
          return new Response(
            JSON.stringify({
              aud: config.googleClientId,
              iss: "https://accounts.google.com",
              exp: futureExp,
              sub: "sub_unverified",
              email: newGoogleEmail,
              email_verified: "false",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (token === "valid_new_user") {
          return new Response(
            JSON.stringify({
              aud: config.googleClientId,
              iss: "https://accounts.google.com",
              exp: futureExp,
              sub: `google-sub-new-${ts}`,
              email: newGoogleEmail,
              name: "Google New User",
              email_verified: "true",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (token === "valid_existing_email") {
          return new Response(
            JSON.stringify({
              aud: config.googleClientId,
              iss: "https://accounts.google.com",
              exp: futureExp,
              sub: `google-sub-link-${ts}`,
              email: existingEmail,
              name: "Existing Local Customer",
              email_verified: "true",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
      }
      return realFetch(input, init);
    };

    // 4. Reject audience mismatch and unverified email with 401
    const audRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "wrong_aud" }),
    });
    assert.equal(audRes.status, 401);

    const unverRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "unverified_email" }),
    });
    assert.equal(unverRes.status, 401);

    // 5. First sign-in provisions new MongoDB customer
    const firstRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "valid_new_user" }),
    });
    assert.equal(firstRes.status, 200);
    const firstBody = await firstRes.json();
    assert.ok(firstBody.token);
    assert.equal(firstBody.user.email, newGoogleEmail);
    assert.equal(firstBody.user.emailVerified, true);
    assert.equal(firstBody.user.role, "customer");

    // 6. Second sign-in retrieves same customer without creating duplicate
    const secondRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "valid_new_user" }),
    });
    assert.equal(secondRes.status, 200);
    const secondBody = await secondRes.json();
    assert.equal(secondBody.user.id, firstBody.user.id);
    assert.equal(await User.countDocuments({ email: newGoogleEmail }), 1);

    // 7. Sign-in with existing local account email links googleId without duplicate
    const linkRes = await realFetch(`${base}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: "valid_existing_email" }),
    });
    assert.equal(linkRes.status, 200);
    const linkBody = await linkRes.json();
    assert.equal(linkBody.user.id, existingLocalUser._id.toString());
    assert.equal(linkBody.user.emailVerified, true);
    assert.equal(await User.countDocuments({ email: existingEmail }), 1);
  } finally {
    globalThis.fetch = realFetch;
    await User.deleteMany({ email: { $in: [newGoogleEmail, existingEmail] } });
    server.close();
    await mongoose.disconnect();
  }
});
