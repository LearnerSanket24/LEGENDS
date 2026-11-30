import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import app from "../app.js";
import { config } from "../config.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import User from "../models/User.js";

function createToken(userId) {
  return jwt.sign({ sub: userId.toString() }, config.jwtSecret, {
    expiresIn: "15m",
    issuer: "legends-store-api",
    audience: "legends-store-client",
  });
}

test("Razorpay Test Mode E2E: order creation, duplicate/failure safety, COD preservation, and MongoDB persistence", async () => {
  assert.ok(config.razorpayKeyId.startsWith("rzp_test_"), "Expected Razorpay Test Key ID in .env");
  assert.ok(config.razorpayKeySecret, "Expected Razorpay Test Key Secret in .env");

  await mongoose.connect(config.mongoUri);
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api`;

  const ts = Date.now();
  const customer = await User.create({
    email: `rzp-cust-${ts}@example.com`,
    fullName: "Razorpay Test Customer",
    phone: "9876543211",
    emailVerified: true,
    passwordHash: "hash123",
    role: "customer",
  });
  const admin = await User.create({
    email: `rzp-admin-${ts}@example.com`,
    fullName: "Razorpay Test Admin",
    phone: "9876543212",
    emailVerified: true,
    passwordHash: "hash123",
    role: "admin",
  });
  const product = await Product.create({
    number: `R${ts.toString().slice(-5)}`,
    slug: `test-rzp-${ts}`,
    name: "Razorpay Test Sneaker",
    category: "Sneakers",
    demoPriceInr: 4999,
    mrpInr: 5999,
    accent: "#ff6700",
    colorway: "Black/Orange",
    description: "Test product for Razorpay checkout verification",
    image: "/images/products/01_phoenix.png",
    sizeInventory: [{ size: 9, stock: 10, available: true }],
    availableSizes: [9],
    unavailableSizes: [],
    active: true,
  });

  const customerToken = createToken(customer._id);
  const adminToken = createToken(admin._id);
  const shippingAddress = {
    label: "Home",
    recipientName: "Razorpay Test Customer",
    phone: "9876543211",
    houseFlat: "42",
    street: "MG Road",
    locality: "Camp",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
  };

  let onlineOrderId;
  let codOrderId;

  try {
    // 1. Preserve COD order flow
    const codQuoteRes = await fetch(`${base}/orders/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ items: [{ productId: product.slug, size: 9, quantity: 1 }], paymentMethod: "COD" }),
    });
    assert.equal(codQuoteRes.status, 200);
    const codQuote = await codQuoteRes.json();
    assert.equal(codQuote.codFeeInr, 40);
    assert.equal(codQuote.totalInr, 5039);

    const codOrderRes = await fetch(`${base}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customerToken}`,
        "Idempotency-Key": `cod-key-${ts}`,
      },
      body: JSON.stringify({
        items: [{ productId: product.slug, size: 9, quantity: 1 }],
        paymentMethod: "COD",
        quoteToken: codQuote.quoteToken,
        shippingAddress,
      }),
    });
    assert.equal(codOrderRes.status, 201);
    const codOrderBody = await codOrderRes.json();
    codOrderId = codOrderBody.order.id;
    assert.equal(codOrderBody.order.paymentMethod, "COD");
    assert.equal(codOrderBody.order.status, "placed");
    assert.equal(codOrderBody.order.paymentStatus, "pending");
    assert.equal(codOrderBody.order.paymentMode, null);

    // 2. ONLINE quote & order creation
    const onlineQuoteRes = await fetch(`${base}/orders/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ items: [{ productId: product.slug, size: 9, quantity: 1 }], paymentMethod: "ONLINE" }),
    });
    assert.equal(onlineQuoteRes.status, 200);
    const onlineQuote = await onlineQuoteRes.json();
    assert.equal(onlineQuote.onlineDiscountInr, 30);
    assert.equal(onlineQuote.totalInr, 4969);

    const onlineOrderRes = await fetch(`${base}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customerToken}`,
        "Idempotency-Key": `online-key-${ts}`,
      },
      body: JSON.stringify({
        items: [{ productId: product.slug, size: 9, quantity: 1 }],
        paymentMethod: "ONLINE",
        quoteToken: onlineQuote.quoteToken,
        shippingAddress,
      }),
    });
    assert.equal(onlineOrderRes.status, 201);
    const onlineOrderBody = await onlineOrderRes.json();
    onlineOrderId = onlineOrderBody.order.id;
    assert.equal(onlineOrderBody.order.paymentMode, "test");
    assert.equal(onlineOrderBody.order.paymentStatus, "pending");

    // 3. Create live Razorpay Test Mode order via backend
    const rzpSessionRes = await fetch(`${base}/orders/${onlineOrderId}/payment`, {
      method: "POST",
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(rzpSessionRes.status, 201);
    const rzpSession = await rzpSessionRes.json();
    assert.match(rzpSession.providerOrderId, /^order_/);
    assert.equal(rzpSession.order_id, rzpSession.providerOrderId);
    assert.equal(rzpSession.amount, 496900);
    assert.equal(rzpSession.currency, "INR");
    assert.equal(rzpSession.keyId, config.razorpayKeyId);
    assert.equal(rzpSession.paymentMode, "test");

    // 4. Duplicate payment initialization returns the same providerOrderId safely
    const rzpSessionRetryRes = await fetch(`${base}/orders/${onlineOrderId}/payment`, {
      method: "POST",
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(rzpSessionRetryRes.status, 200);
    const rzpSessionRetry = await rzpSessionRetryRes.json();
    assert.equal(rzpSessionRetry.providerOrderId, rzpSession.providerOrderId);

    // 5. Verify rejects missing fields (400) and invalid signature (400) without marking paid
    const missingFieldsRes = await fetch(`${base}/orders/${onlineOrderId}/verify-payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({ razorpay_order_id: rzpSession.providerOrderId }),
    });
    assert.equal(missingFieldsRes.status, 400);

    const badSigRes = await fetch(`${base}/orders/${onlineOrderId}/verify-payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        razorpay_order_id: rzpSession.providerOrderId,
        razorpay_payment_id: "pay_fake123",
        razorpay_signature: "a".repeat(64),
      }),
    });
    assert.equal(badSigRes.status, 400);

    // Even a valid HMAC signature with a fake/uncaptured payment ID must NOT mark order as paid
    const fakePayId = `pay_fake_${ts}`;
    const validSigForFakePay = createHmac("sha256", config.razorpayKeySecret)
      .update(`${rzpSession.providerOrderId}|${fakePayId}`)
      .digest("hex");
    const uncapturedRes = await fetch(`${base}/orders/${onlineOrderId}/verify-payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        razorpay_order_id: rzpSession.providerOrderId,
        razorpay_payment_id: fakePayId,
        razorpay_signature: validSigForFakePay,
      }),
    });
    assert.ok(uncapturedRes.status >= 400);

    let storedOrder = await Order.findById(onlineOrderId);
    assert.equal(storedOrder.paymentStatus, "pending");

    // 6. Record failed payment safely in MongoDB
    const failRes = await fetch(`${base}/orders/${onlineOrderId}/payment-failed`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        reason: "Payment failed using failure@razorpay",
        code: "BAD_REQUEST_ERROR",
        razorpay_order_id: rzpSession.providerOrderId,
      }),
    });
    assert.equal(failRes.status, 200);
    storedOrder = await Order.findById(onlineOrderId);
    assert.equal(storedOrder.paymentStatus, "failed");
    assert.equal(storedOrder.orderStatus, "payment_failed");
    assert.match(storedOrder.paymentFailureReason, /failure@razorpay/);

    // 7. Retrying payment resets failed -> pending and preserves providerOrderId
    const retryAfterFailRes = await fetch(`${base}/orders/${onlineOrderId}/payment`, {
      method: "POST",
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(retryAfterFailRes.status, 200);
    storedOrder = await Order.findById(onlineOrderId);
    assert.equal(storedOrder.paymentStatus, "pending");
    assert.equal(storedOrder.orderStatus, "pending_payment");

    // 8. Customer /orders/mine and Admin /admin/orders both reflect paymentMode and providerOrderId
    const mineRes = await fetch(`${base}/orders/mine`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    }).then((r) => r.json());
    const mineOnline = mineRes.orders.find((o) => o._id === onlineOrderId);
    assert.ok(mineOnline);
    assert.equal(mineOnline.providerOrderId, rzpSession.providerOrderId);
    assert.equal(mineOnline.paymentMode, "test");

    const adminRes = await fetch(`${base}/admin/orders?search=${rzpSession.providerOrderId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(adminRes.orders.length, 1);
    assert.equal(adminRes.orders[0].providerOrderId, rzpSession.providerOrderId);
    assert.equal(adminRes.orders[0].paymentMode, "test");

    // 9. Captured payment settlement & duplicate verification idempotency
    const prevWebhookSecret = config.razorpayWebhookSecret;
    config.razorpayWebhookSecret = "test_webhook_secret_123";
    try {
      const capturedPayId = `pay_captured_${ts}`;
      const webhookPayload = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: capturedPayId,
              order_id: rzpSession.providerOrderId,
              amount: 496900,
              currency: "INR",
              status: "captured",
              method: "upi",
              created_at: Math.floor(Date.now() / 1000),
            },
          },
        },
      });
      const webhookSig = createHmac("sha256", config.razorpayWebhookSecret)
        .update(webhookPayload)
        .digest("hex");
      const whRes = await fetch(`${base}/webhooks/razorpay`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": webhookSig,
          "x-razorpay-event-id": `evt_${ts}`,
        },
        body: webhookPayload,
      });
      assert.equal(whRes.status, 200);

      storedOrder = await Order.findById(onlineOrderId);
      assert.equal(storedOrder.paymentStatus, "paid");
      assert.equal(storedOrder.orderStatus, "paid");
      assert.equal(storedOrder.providerPaymentId, capturedPayId);
      assert.equal(storedOrder.paymentChannel, "upi");
      assert.equal(storedOrder.amountPaidPaise, 496900);
      assert.equal(storedOrder.paymentMode, "test");
      assert.ok(storedOrder.paidAt);

      // Duplicate verify-payment with same payment ID returns idempotently without re-charging
      const validSig = createHmac("sha256", config.razorpayKeySecret)
        .update(`${rzpSession.providerOrderId}|${capturedPayId}`)
        .digest("hex");
      const dupVerifyRes = await fetch(`${base}/orders/${onlineOrderId}/verify-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${customerToken}` },
        body: JSON.stringify({
          razorpay_order_id: rzpSession.providerOrderId,
          razorpay_payment_id: capturedPayId,
          razorpay_signature: validSig,
        }),
      });
      assert.equal(dupVerifyRes.status, 200);
      const dupBody = await dupVerifyRes.json();
      assert.equal(dupBody.duplicate, true);
      assert.equal(dupBody.order.paymentStatus, "paid");
    } finally {
      config.razorpayWebhookSecret = prevWebhookSecret;
    }
  } finally {
    await Order.deleteMany({ _id: { $in: [onlineOrderId, codOrderId].filter(Boolean) } });
    await Product.deleteOne({ _id: product._id });
    await User.deleteMany({ _id: { $in: [customer._id, admin._id] } });
    server.close();
    await mongoose.disconnect();
  }
});
