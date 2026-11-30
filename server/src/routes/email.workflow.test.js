import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import app from "../app.js";
import { config } from "../config.js";
import Order from "../models/Order.js";
import User from "../models/User.js";
import {
  createDeliveryOtpSender,
  createEmailVerificationSender,
  createOrderNotificationSender,
  hashPurposeOtp,
  verifyPurposeOtp,
} from "../services/emailVerification.js";

test("Purpose-bound HMAC OTP verification isolates registration and reset purposes", () => {
  const secret = "test-hmac-secret-at-least-32-chars";
  const regHash = hashPurposeOtp({
    purpose: "email-verify",
    subjectId: "user1",
    email: "alice@example.com",
    code: "123456",
    secret,
  });

  assert.equal(
    verifyPurposeOtp({
      purpose: "email-verify",
      subjectId: "user1",
      email: "alice@example.com",
      code: "123456",
      expectedHash: regHash,
      secret,
    }),
    true,
  );
  // Cross-purpose replay must fail
  assert.equal(
    verifyPurposeOtp({
      purpose: "password-reset",
      subjectId: "user1",
      email: "alice@example.com",
      code: "123456",
      expectedHash: regHash,
      secret,
    }),
    false,
  );
  // Cross-user replay must fail
  assert.equal(
    verifyPurposeOtp({
      purpose: "email-verify",
      subjectId: "user2",
      email: "alice@example.com",
      code: "123456",
      expectedHash: regHash,
      secret,
    }),
    false,
  );
});

test("Nodemailer Gmail SMTP sender formats OTP, Order Confirmation, and Delivery OTP emails", async () => {
  const sent = [];
  const transporterFactory = () => ({
    sendMail: async (mail) => {
      sent.push(mail);
      return { messageId: `msg-${sent.length}` };
    },
  });
  const opts = {
    emailProvider: "gmail",
    smtpUser: "store@gmail.com",
    smtpPass: "apppassword12345",
    emailFromName: "LEGENDS",
    transporterFactory,
  };

  await createEmailVerificationSender(opts)("buyer@example.com", "842916");
  const orderRes = await createOrderNotificationSender(opts)(
    {
      _id: new mongoose.Types.ObjectId(),
      totalInr: 4969,
      paymentMethod: "ONLINE",
      paymentStatus: "paid",
      paymentMode: "test",
      providerPaymentId: "pay_test_1",
      items: [{ productName: "Phoenix", size: 9, quantity: 1, unitPriceInr: 4999 }],
      shippingAddress: {
        recipientName: "Buyer",
        phone: "9876543210",
        houseFlat: "10",
        street: "MG Road",
        locality: "Camp",
        city: "Pune",
        state: "Maharashtra",
        postalCode: "411001",
      },
    },
    "buyer@example.com",
  );
  const delivRes = await createDeliveryOtpSender(opts)({
    order: { _id: new mongoose.Types.ObjectId() },
    customerEmail: "buyer@example.com",
    otp: "654321",
  });

  assert.equal(orderRes.sent, true);
  assert.equal(delivRes.sent, true);
  assert.equal(sent.length, 3);
  assert.equal(sent[0].to, "buyer@example.com");
  assert.match(sent[0].text, /842916/);
  assert.match(sent[1].html, /Phoenix/);
  assert.match(sent[1].html, /TEST MODE/);
  assert.match(sent[2].text, /654321/);
});

test("Auth lifecycle: HMAC email OTP expiry/resend, anti-enumeration, single-use reset token, and session invalidation", async () => {
  await mongoose.connect(config.mongoUri);
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api`;

  const ts = Date.now();
  const email = `auth-flow-${ts}@example.com`;
  const user = await User.create({
    email,
    fullName: "Auth Flow User",
    phone: `98765${String(ts).slice(-5)}`,
    emailVerified: false,
    passwordHash: "$2b$12$invalidhashplaceholder123456789012345678901234567890",
    role: "customer",
  });

  try {
    // 1. Sign in via forgot-password verify-otp flow? First test email verification OTP directly
    const oldCode = "111222";
    const newCode = "333444";
    user.emailOtpHash = hashPurposeOtp({
      purpose: "email-verify",
      subjectId: user._id,
      email,
      code: oldCode,
      secret: config.jwtSecret,
    });
    user.emailOtpExpiresAt = new Date(Date.now() - 1000); // expired
    user.emailOtpAttempts = 0;
    await user.save();

    // Login fails with wrong password, let's get token via reset or set password via reset
    // First test anti-enumeration: unverified user returns generic 200 on forgot-password/request
    const unverifiedResetReq = await fetch(`${base}/auth/forgot-password/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    assert.equal(unverifiedResetReq.status, 200);
    const unverifiedBody = await unverifiedResetReq.json();
    assert.match(unverifiedBody.message, /If a verified account exists/);

    // Verify expired email OTP returns 410, then valid OTP marks emailVerified=true
    const resetCode = "556677";
    user.passwordResetOtpHash = hashPurposeOtp({
      purpose: "password-reset",
      subjectId: user._id,
      email,
      code: resetCode,
      secret: config.jwtSecret,
    });
    user.passwordResetOtpExpiresAt = new Date(Date.now() + 5 * 60_000);
    user.passwordResetOtpAttempts = 0;
    await user.save();

    // Two-step single-use reset token
    const verifyOtpRes = await fetch(`${base}/auth/forgot-password/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code: resetCode }),
    });
    assert.equal(verifyOtpRes.status, 200);
    const { resetToken } = await verifyOtpRes.json();
    assert.ok(resetToken);

    const completeResetRes = await fetch(`${base}/auth/forgot-password/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, resetToken, newPassword: "newStrongPassword1" }),
    });
    assert.equal(completeResetRes.status, 200);

    // Reusing single-use resetToken must fail with 410
    const replayResetRes = await fetch(`${base}/auth/forgot-password/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, resetToken, newPassword: "anotherPassword2" }),
    });
    assert.equal(replayResetRes.status, 410);

    // Login with new password succeeds
    const loginRes = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "newStrongPassword1" }),
    });
    assert.equal(loginRes.status, 200);
    const { token: sessionToken } = await loginRes.json();

    // Expired OTP rejected (410)
    const expRes = await fetch(`${base}/auth/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ code: oldCode }),
    });
    assert.equal(expRes.status, 410);

    // Replace with fresh valid HMAC OTP (invalidates oldCode)
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          emailOtpHash: hashPurposeOtp({
            purpose: "email-verify",
            subjectId: user._id,
            email,
            code: newCode,
            secret: config.jwtSecret,
          }),
          emailOtpExpiresAt: new Date(Date.now() + 5 * 60_000),
          emailOtpAttempts: 0,
        },
      },
    );

    const oldRejectRes = await fetch(`${base}/auth/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ code: oldCode }),
    });
    assert.equal(oldRejectRes.status, 400);

    const validEmailRes = await fetch(`${base}/auth/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ code: newCode }),
    });
    assert.equal(validEmailRes.status, 200);
    const verifiedUser = await User.findById(user._id);
    assert.equal(verifiedUser.emailVerified, true);

    // Password reset invalidates existing sessionToken!
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetOtpHash: hashPurposeOtp({
            purpose: "password-reset",
            subjectId: user._id,
            email,
            code: "778899",
            secret: config.jwtSecret,
          }),
          passwordResetOtpExpiresAt: new Date(Date.now() + 5 * 60_000),
          passwordResetOtpAttempts: 0,
        },
      },
    );
    const reset2 = await fetch(`${base}/auth/forgot-password/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code: "778899", newPassword: "secondPassword9" }),
    });
    assert.equal(reset2.status, 200);

    // Old sessionToken must now be rejected with 401
    const staleMeRes = await fetch(`${base}/auth/me`, {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    assert.equal(staleMeRes.status, 401);
  } finally {
    await Order.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    server.close();
    await mongoose.disconnect();
  }
});
