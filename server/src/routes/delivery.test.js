import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { config } from "../config.js";
import User from "../models/User.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import app from "../app.js";
import jwt from "jsonwebtoken";
import { createHash } from "node:crypto";

function createAgentToken(userId) {
  return jwt.sign({ sub: userId.toString() }, config.jwtSecret, {
    expiresIn: "15m",
    issuer: "legends-store-api",
    audience: "legends-store-client",
  });
}

test("Delivery Agent workflow: isolation, OTP verification, and status updates", async () => {
  await mongoose.connect(config.mongoUri);
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api`;

  const ts = Date.now();
  const customer = await User.create({
    email: `cust-deliv-${ts}@example.com`,
    fullName: "Delivery Customer",
    phone: "9876543201",
    emailVerified: true,
    passwordHash: "hash123",
    role: "customer",
  });

  const agent1 = await User.create({
    email: `agent1-${ts}@example.com`,
    fullName: "Agent One",
    phone: "9876543202",
    emailVerified: true,
    passwordHash: "hash123",
    role: "deliveryAgent",
  });

  const agent2 = await User.create({
    email: `agent2-${ts}@example.com`,
    fullName: "Agent Two",
    phone: "9876543203",
    emailVerified: true,
    passwordHash: "hash123",
    role: "deliveryAgent",
  });

  const admin = await User.create({
    email: `admin-${ts}@example.com`,
    fullName: "Admin User",
    phone: "9876543204",
    emailVerified: true,
    passwordHash: "hash123",
    role: "admin",
  });

  const testProduct = await Product.create({
    number: `DEL${ts.toString().slice(-4)}`,
    slug: `test-del-${ts}`,
    name: "Delivery Test Sneaker",
    category: "Sneakers",
    demoPriceInr: 9999,
    mrpInr: 10999,
    accent: "#ff6700",
    colorway: "Orange/Black",
    description: "Test",
    image: "https://example.com/del.jpg",
    sizeInventory: [{ size: 9, stock: 10, available: true }],
    availableSizes: [9],
    unavailableSizes: [],
    images: [{ url: "https://example.com/del.jpg", alt: "Test" }],
    active: true,
  });

  const rawOtp = "654321";
  const otpHash = createHash("sha256").update(rawOtp).digest("hex");

  const order = await Order.create({
    userId: customer._id,
    items: [
      {
        productId: new mongoose.Types.ObjectId(),
        productSlug: "phoenix",
        productName: "Phoenix Sneaker",
        unitPriceInr: 9999,
        size: 9,
        quantity: 1,
      },
    ],
    shippingAddress: {
      label: "Home",
      recipientName: "Delivery Customer",
      phone: "9876543201",
      houseFlat: "101",
      street: "Main St",
      locality: "Downtown",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
      address: "101, Main St, Downtown, Pune, Maharashtra 411001",
    },
    subtotalInr: 9999,
    totalInr: 9999,
    paymentMethod: "COD",
    orderStatus: "placed",
    paymentStatus: "pending",
    deliveryStatus: "out_for_delivery",
    assignedAgentId: agent1._id,
    deliveryOtpHash: otpHash,
    deliveryOtpExpiresAt: new Date(Date.now() + 60_000),
    deliveryOtpGeneratedAt: new Date(),
  });

  try {
    const tokenAgent1 = createAgentToken(agent1._id);
    const tokenAgent2 = createAgentToken(agent2._id);
    const tokenCustomer = createAgentToken(customer._id);

    // 1. Customer cannot access delivery API (403)
    const custRes = await fetch(`${base}/delivery/orders`, {
      headers: { Authorization: `Bearer ${tokenCustomer}` },
    });
    assert.equal(custRes.status, 403);

    // 2. Agent 2 sees zero assigned orders
    const agent2Orders = await fetch(`${base}/delivery/orders`, {
      headers: { Authorization: `Bearer ${tokenAgent2}` },
    }).then((r) => r.json());
    assert.equal(agent2Orders.orders.length, 0);

    // 3. Agent 1 sees 1 assigned order
    const agent1Orders = await fetch(`${base}/delivery/orders`, {
      headers: { Authorization: `Bearer ${tokenAgent1}` },
    }).then((r) => r.json());
    assert.equal(agent1Orders.orders.length, 1);
    assert.equal(agent1Orders.orders[0].id, order._id.toString());

    // 4. Agent 2 cannot verify OTP on unassigned order (404)
    const agent2Verify = await fetch(`${base}/delivery/orders/${order._id}/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenAgent2}` },
      body: JSON.stringify({ otp: rawOtp }),
    });
    assert.equal(agent2Verify.status, 404);

    // 5. Agent 1 enters wrong OTP (400)
    const wrongOtpRes = await fetch(`${base}/delivery/orders/${order._id}/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenAgent1}` },
      body: JSON.stringify({ otp: "000000" }),
    });
    assert.equal(wrongOtpRes.status, 400);

    // 6. Agent 1 enters correct OTP (200) -> marked delivered and COD marked paid
    const correctOtpRes = await fetch(`${base}/delivery/orders/${order._id}/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenAgent1}` },
      body: JSON.stringify({ otp: rawOtp }),
    });
    assert.equal(correctOtpRes.status, 200);

    const updatedOrder = await Order.findById(order._id);
    assert.equal(updatedOrder.deliveryStatus, "delivered");
    assert.equal(updatedOrder.paymentStatus, "paid");
    assert.equal(updatedOrder.deliveredBy.toString(), agent1._id.toString());
    assert.ok(updatedOrder.deliveredAt);
    assert.ok(updatedOrder.deliveryOtpVerifiedAt);

    // 7. Auth config endpoint returns googleClientId
    const configRes = await fetch(`${base}/auth/config`).then((r) => r.json());
    assert.ok("googleClientId" in configRes);

    // 8. Optional Phone Verification: customer with phoneVerified=false can request order quote
    const quoteRes = await fetch(`${base}/orders/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenCustomer}` },
      body: JSON.stringify({
        items: [{ productId: testProduct.slug, size: 9, quantity: 1 }],
        paymentMethod: "COD",
      }),
    });
    assert.equal(quoteRes.status, 200);
    const quoteData = await quoteRes.json();
    assert.ok(quoteData.totalInr > 0);

    // 9. Admin can list delivery agents
    const tokenAdmin = createAgentToken(admin._id);
    const agentsRes = await fetch(`${base}/admin/delivery-agents`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
    }).then((r) => r.json());
    assert.ok(Array.isArray(agentsRes.deliveryAgents));
    assert.ok(agentsRes.deliveryAgents.some((a) => a.id === agent1._id.toString()));

    // 10. Forgot password verification flow
    const resetCode = "998877";
    customer.passwordResetOtpHash = createHash("sha256").update(resetCode).digest("hex");
    customer.passwordResetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    customer.passwordResetOtpAttempts = 0;
    await customer.save();

    const badVerify = await fetch(`${base}/auth/forgot-password/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: customer.email,
        code: "000000",
        newPassword: "freshpassword123",
      }),
    });
    assert.equal(badVerify.status, 400);

    const goodVerify = await fetch(`${base}/auth/forgot-password/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: customer.email,
        code: resetCode,
        newPassword: "freshpassword123",
      }),
    });
    assert.equal(goodVerify.status, 200);

    const verifiedCustomer = await User.findById(customer._id).select("+passwordHash +passwordResetOtpHash");
    assert.ok(!verifiedCustomer.passwordResetOtpHash);
    const passOk = await bcrypt.compare("freshpassword123", verifiedCustomer.passwordHash);
    assert.equal(passOk, true);
  } finally {
    await Order.deleteOne({ _id: order._id });
    await Product.deleteOne({ _id: testProduct._id });
    await User.deleteMany({ _id: { $in: [customer._id, agent1._id, agent2._id, admin._id] } });
    server.close();
    await mongoose.disconnect();
  }
});
