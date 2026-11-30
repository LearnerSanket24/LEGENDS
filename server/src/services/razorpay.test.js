import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayMode,
  RazorpayProviderError,
  RazorpayValidationError,
  verifyRazorpaySignature,
} from "./razorpay.js";

test("getRazorpayMode distinguishes test and live keys", () => {
  assert.equal(getRazorpayMode("rzp_test_12345"), "test");
  assert.equal(getRazorpayMode("rzp_live_12345"), "live");
  assert.equal(getRazorpayMode("other_12345"), null);
  assert.equal(getRazorpayMode(""), null);
});

test("createRazorpayOrder validates credentials and minimum 100 paise amount", async () => {
  await assert.rejects(
    createRazorpayOrder({ keyId: "", keySecret: "", amountPaise: 5000, receipt: "ord_1" }),
    (err) => err instanceof RazorpayValidationError && err.statusCode === 503,
  );
  await assert.rejects(
    createRazorpayOrder({ keyId: "rzp_test_1", keySecret: "secret", amountPaise: 99, receipt: "ord_1" }),
    (err) => err instanceof RazorpayValidationError && err.statusCode === 400,
  );
});

test("createRazorpayOrder creates an order through the Razorpay SDK client", async () => {
  let payload;
  const order = await createRazorpayOrder({
    keyId: "rzp_test_1",
    keySecret: "secret",
    amountPaise: 497000,
    currency: "INR",
    receipt: "ord_123",
    notes: { mode: "test" },
    clientFactory: () => ({
      orders: {
        create: async (args) => {
          payload = args;
          return { id: "order_test_123", amount: args.amount, currency: args.currency };
        },
      },
    }),
  });

  assert.equal(order.id, "order_test_123");
  assert.equal(payload.amount, 497000);
  assert.equal(payload.currency, "INR");
  assert.equal(payload.receipt, "ord_123");
});

test("createRazorpayOrder maps 401 auth errors and 5xx errors cleanly", async () => {
  await assert.rejects(
    createRazorpayOrder({
      keyId: "rzp_test_bad",
      keySecret: "bad",
      amountPaise: 5000,
      receipt: "ord_1",
      clientFactory: () => ({
        orders: {
          create: async () => {
            throw { statusCode: 401, error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } };
          },
        },
      }),
    }),
    (err) => err instanceof RazorpayProviderError && err.statusCode === 401,
  );

  await assert.rejects(
    createRazorpayOrder({
      keyId: "rzp_test_1",
      keySecret: "secret",
      amountPaise: 5000,
      receipt: "ord_1",
      clientFactory: () => ({
        orders: {
          create: async () => {
            throw { statusCode: 500, error: { code: "SERVER_ERROR" } };
          },
        },
      }),
    }),
    (err) => err instanceof RazorpayProviderError && err.statusCode === 502,
  );
});

test("verifyRazorpaySignature validates HMAC-SHA256 signatures strictly", () => {
  const secret = "test_secret_key";
  const orderId = "order_abc";
  const paymentId = "pay_xyz";
  const signature = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");

  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature, keySecret: secret }), true);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: "0".repeat(64), keySecret: secret }), false);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId: "pay_tampered", signature, keySecret: secret }), false);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: "short", keySecret: secret }), false);
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature, keySecret: "" }), false);
});

test("fetchRazorpayPayment retrieves payment entity through SDK client", async () => {
  const payment = await fetchRazorpayPayment({
    keyId: "rzp_test_1",
    keySecret: "secret",
    paymentId: "pay_123",
    clientFactory: () => ({
      payments: {
        fetch: async (id) => ({ id, status: "captured", method: "upi", amount: 50000 }),
      },
    }),
  });
  assert.equal(payment.id, "pay_123");
  assert.equal(payment.status, "captured");
});
