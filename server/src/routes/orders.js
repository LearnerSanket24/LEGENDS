import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { z } from "zod";
import { config } from "../config.js";
import { authenticate } from "../middleware/authenticate.js";
import Order from "../models/Order.js";
import Product, { normalizeSizeInventory } from "../models/Product.js";
import User from "../models/User.js";
import { calculateOrderPricing } from "../utils/orderPricing.js";
import { buildEmailSenderConfig, createOrderNotificationSender } from "../services/emailVerification.js";
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayMode,
  RazorpayProviderError,
  RazorpayValidationError,
  verifyRazorpayPaymentSignature,
} from "../services/razorpay.js";

const router = Router();
const sendOrderConfirmationEmail = createOrderNotificationSender(buildEmailSenderConfig(config));

function dispatchOrderConfirmationOnce(order, customerEmail) {
  if (!order || !customerEmail || order.notificationStatus?.emailSent) return;
  sendOrderConfirmationEmail(order, customerEmail)
    .then(async (result) => {
      const statusUpdate = result.sent
        ? { emailSent: true, emailSentAt: result.sentAt || new Date(), reason: "" }
        : { emailSent: false, emailSentAt: null, reason: result.reason || "Skipped" };
      await Order.updateOne(
        { _id: order._id, "notificationStatus.emailSent": { $ne: true } },
        { $set: { notificationStatus: statusUpdate } },
      ).catch(() => {});
    })
    .catch(() => {});
}
const createOrderSchema = z.object({
  items: z.array(z.object({
    productId: z.string().min(1).max(80),
    size: z.number().int().min(1).max(16),
    quantity: z.number().int().min(1).max(10),
  }).strict()).min(1).max(20),
  paymentMethod: z.enum(["COD", "ONLINE"]),
  quoteToken: z.string().min(1),
  addressId: z.string().refine(mongoose.isValidObjectId, "A valid saved address is required.").optional(),
  shippingAddress: z.object({
    label: z.enum(["Home", "Work", "Other"]),
    recipientName: z.string().trim().min(2).max(100),
    phone: z.string().regex(/^[6-9][0-9]{9}$/),
    houseFlat: z.string().trim().min(1).max(100),
    street: z.string().trim().min(2).max(160),
    locality: z.string().trim().min(2).max(120),
    landmark: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    postalCode: z.string().regex(/^[1-9][0-9]{5}$/),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
  }).strict().optional(),
}).strict();

function orderResponse(order) {
  return {
    id: order._id.toString(),
    userId: order.userId?.toString?.() || "",
    status: order.orderStatus,
    paymentStatus: order.paymentStatus,
    deliveryStatus: order.deliveryStatus,
    paymentMethod: order.paymentMethod,
    paymentMode: order.paymentMode || null,
    paymentChannel: order.paymentChannel || null,
    providerOrderId: order.providerOrderId || null,
    providerPaymentId: order.providerPaymentId || null,
    amountPaidPaise: order.amountPaidPaise ?? null,
    paidAt: order.paidAt || null,
    paymentFailureReason: order.paymentFailureReason || null,
    paymentFailedAt: order.paymentFailedAt || null,
    items: order.items,
    shippingAddress: order.shippingAddress,
    subtotalInr: order.subtotalInr,
    codFeeInr: order.codFeeInr,
    onlineDiscountInr: order.onlineDiscountInr,
    totalInr: order.totalInr,
    expectedDeliveryDate: order.expectedDeliveryDate || null,
    notificationStatus: order.notificationStatus || null,
    createdAt: order.createdAt,
  };
}

router.use(authenticate);

router.post("/quote", async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id);
    if (!user.emailVerified) {
      return response.status(403).json({ error: "Verify your email address to view a checkout quote." });
    }
    const input = z.object({
      items: z.array(z.object({
        productId: z.string().min(1).max(80),
        size: z.number().int().min(1).max(16),
        quantity: z.number().int().min(1).max(10),
      }).strict()).min(1).max(20),
      paymentMethod: z.enum(["COD", "ONLINE"]),
    }).strict().parse(request.body);
    let subtotalInr = 0;
    const pricedItems = [];
    for (const requested of input.items) {
      const product = await Product.findOne({ slug: requested.productId, active: true });
      if (!product) return response.status(404).json({ error: `Product "${requested.productId}" is unavailable.` });
      const sizeInventory = normalizeSizeInventory(product);
      const sizeEntry = sizeInventory.find((entry) => entry.size === requested.size);
      if (
        !product.availableSizes.includes(requested.size) ||
        product.unavailableSizes.includes(requested.size) ||
        !sizeEntry ||
        !sizeEntry.available ||
        sizeEntry.stock <= 0
      ) {
        return response.status(409).json({ error: `UK size ${requested.size} is unavailable for ${product.name}.` });
      }
      if (sizeEntry.stock < requested.quantity) {
        return response.status(409).json({
          error: `Only ${sizeEntry.stock} pair(s) of ${product.name} in UK size ${requested.size} are currently available.`,
        });
      }
      subtotalInr += product.demoPriceInr * requested.quantity;
      if (!Number.isSafeInteger(subtotalInr)) {
        return response.status(400).json({ error: "Order subtotal is outside the supported range." });
      }
      pricedItems.push({
        productId: product._id.toString(),
        productSlug: product.slug,
        productName: product.name,
        unitPriceInr: product.demoPriceInr,
        size: requested.size,
        quantity: requested.quantity,
      });
    }
    const pricing = calculateOrderPricing(subtotalInr, input.paymentMethod);
    const itemsDigest = createHash("sha256").update(JSON.stringify(input.items)).digest("hex");
    const quoteToken = jwt.sign({
      itemsDigest,
      paymentMethod: input.paymentMethod,
      subtotalInr,
      ...pricing,
    }, config.jwtSecret, {
      expiresIn: "5m",
      issuer: "legends-store-api",
      audience: "legends-checkout-quote",
      subject: user._id.toString(),
    });
    return response.json({
      quoteToken,
      paymentMethod: input.paymentMethod,
      items: pricedItems,
      subtotalInr,
      ...pricing,
      expiresIn: 300,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/", async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id);
    if (!user.emailVerified) {
      return response.status(403).json({
        error: "Verify your email address before placing an order.",
        phoneVerified: user.phoneVerified,
        emailVerified: user.emailVerified,
      });
    }

    const idempotencyKey = request.get("idempotency-key");
    if (!idempotencyKey || !/^[a-zA-Z0-9._:-]{8,128}$/.test(idempotencyKey)) {
      return response.status(400).json({ error: "A valid Idempotency-Key header is required." });
    }
    const priorOrder = await Order.findOne({ userId: user._id, idempotencyKey });
    if (priorOrder) return response.status(200).json({ order: orderResponse(priorOrder), reused: true });

    const input = createOrderSchema.parse(request.body);
    let quote;
    try {
      quote = jwt.verify(input.quoteToken, config.jwtSecret, {
        issuer: "legends-store-api",
        audience: "legends-checkout-quote",
      });
    } catch {
      return response.status(409).json({ error: "Checkout price confirmation expired. Refresh the quote and review the total." });
    }
    const digest = createHash("sha256").update(JSON.stringify(input.items)).digest("hex");
    if (
      typeof quote !== "object" ||
      quote.sub !== user._id.toString() ||
      quote.itemsDigest !== digest ||
      quote.paymentMethod !== input.paymentMethod
    ) {
      return response.status(409).json({ error: "Checkout quote does not match your account, items, or payment method. Refresh the quote." });
    }
    if (Boolean(input.addressId) === Boolean(input.shippingAddress)) {
      return response.status(400).json({ error: "Select one saved address or provide a new shipping address." });
    }
    const savedAddress = input.addressId ? user.addresses.id(input.addressId) : null;
    if (input.addressId && !savedAddress) {
      return response.status(404).json({ error: "The selected saved address was not found." });
    }
    const address = savedAddress || input.shippingAddress;

    const orderItems = [];
    const stockReservations = [];
    let subtotalInr = 0;
    for (const requested of input.items) {
      const product = await Product.findOne({ slug: requested.productId, active: true });
      if (!product) {
        return response.status(404).json({ error: `Product "${requested.productId}" is unavailable.` });
      }
      const sizeInventory = normalizeSizeInventory(product);
      const sizeEntry = sizeInventory.find((entry) => entry.size === requested.size);
      if (
        !product.availableSizes.includes(requested.size) ||
        product.unavailableSizes.includes(requested.size) ||
        !sizeEntry ||
        !sizeEntry.available ||
        sizeEntry.stock <= 0
      ) {
        return response.status(409).json({
          error: `UK size ${requested.size} is unavailable for ${product.name}.`,
        });
      }
      if (sizeEntry.stock < requested.quantity) {
        return response.status(409).json({
          error: `Only ${sizeEntry.stock} pair(s) of ${product.name} in UK size ${requested.size} are currently available.`,
        });
      }
      subtotalInr += product.demoPriceInr * requested.quantity;
      if (!Number.isSafeInteger(subtotalInr)) {
        return response.status(400).json({ error: "Order subtotal is outside the supported range." });
      }
      stockReservations.push({
        productDocId: product._id,
        productName: product.name,
        hasStoredInventory: Array.isArray(product.sizeInventory) && product.sizeInventory.length > 0,
        normalizedInventory: sizeInventory,
        size: requested.size,
        quantity: requested.quantity,
      });
      orderItems.push({
        productId: product._id,
        productSlug: product.slug,
        productName: product.name,
        unitPriceInr: product.demoPriceInr,
        size: requested.size,
        quantity: requested.quantity,
      });
    }

    const pricing = calculateOrderPricing(subtotalInr, input.paymentMethod);
    if (
      quote.subtotalInr !== subtotalInr ||
      quote.codFeeInr !== pricing.codFeeInr ||
      quote.onlineDiscountInr !== pricing.onlineDiscountInr ||
      quote.totalInr !== pricing.totalInr
    ) {
      return response.status(409).json({ error: "Catalog pricing changed. Refresh the server quote and confirm the updated total." });
    }

    const committedReservations = [];
    try {
      for (const reservation of stockReservations) {
        if (!reservation.hasStoredInventory) {
          await Product.updateOne(
            {
              _id: reservation.productDocId,
              $or: [
                { sizeInventory: { $exists: false } },
                { sizeInventory: { $size: 0 } },
              ],
            },
            { $set: { sizeInventory: reservation.normalizedInventory } },
          );
        }

        const updatedProduct = await Product.findOneAndUpdate(
          {
            _id: reservation.productDocId,
            sizeInventory: {
              $elemMatch: {
                size: reservation.size,
                available: true,
                stock: { $gte: reservation.quantity },
              },
            },
          },
          { $inc: { "sizeInventory.$.stock": -reservation.quantity } },
          { new: true },
        );

        if (!updatedProduct) {
          throw Object.assign(
            new Error(`UK size ${reservation.size} for ${reservation.productName} is no longer available in that quantity.`),
            { statusCode: 409 },
          );
        }

        committedReservations.push(reservation);
        const updatedEntry = updatedProduct.sizeInventory.find((entry) => entry.size === reservation.size);
        if (updatedEntry && updatedEntry.stock <= 0) {
          await Product.updateOne(
            { _id: reservation.productDocId, "sizeInventory.size": reservation.size },
            {
              $set: { "sizeInventory.$.available": false },
              $addToSet: { unavailableSizes: reservation.size },
            },
          );
        }
      }

      const addressSnapshot = {
        label: address.label,
        recipientName: address.recipientName,
        phone: address.phone,
        houseFlat: address.houseFlat,
        street: address.street,
        locality: address.locality,
        landmark: address.landmark || "",
        address: [
          address.houseFlat,
          address.street,
          address.locality,
          address.landmark,
          address.city,
          address.state,
          address.postalCode,
        ].filter(Boolean).join(", "),
        city: address.city,
        state: address.state,
        postalCode: address.postalCode,
        latitude: address.latitude ?? null,
        longitude: address.longitude ?? null,
      };

      const order = await Order.create({
        userId: user._id,
        items: orderItems,
        shippingAddress: addressSnapshot,
        subtotalInr,
        ...pricing,
        paymentMethod: input.paymentMethod,
        paymentMode: input.paymentMethod === "ONLINE" ? getRazorpayMode(config.razorpayKeyId) : null,
        idempotencyKey,
        orderStatus: input.paymentMethod === "COD" ? "placed" : "pending_payment",
        paymentStatus: "pending",
        deliveryStatus: "processing",
      });

      if (input.paymentMethod === "COD") {
        dispatchOrderConfirmationOnce(order, user.email);
      }

      return response.status(201).json({
        order: orderResponse(order),
        message: input.paymentMethod === "COD"
          ? "COD order placed. Payment remains pending until cash is collected."
          : "Online payment order created. Payment remains pending until confirmed.",
      });
    } catch (reservationError) {
      for (const committed of committedReservations) {
        await Product.updateOne(
          { _id: committed.productDocId, "sizeInventory.size": committed.size },
          {
            $inc: { "sizeInventory.$.stock": committed.quantity },
            $set: { "sizeInventory.$.available": true },
            $pull: { unavailableSizes: committed.size },
          },
        ).catch(() => { });
      }
      if (reservationError.statusCode === 409) {
        return response.status(409).json({ error: reservationError.message });
      }
      throw reservationError;
    }
  } catch (error) {
    if (error?.code === 11000) {
      const idempotencyKey = request.get("idempotency-key");
      const order = await Order.findOne({ userId: request.user._id, idempotencyKey });
      if (order) return response.status(200).json({ order: orderResponse(order), reused: true });
    }
    return next(error);
  }
});

router.post("/:orderId/payment", async (request, response, next) => {
  let reservation;
  try {
    if (!config.razorpayKeyId || !config.razorpayKeySecret) {
      return response.status(503).json({
        error: "Online payment is unavailable: Razorpay API credentials are required.",
      });
    }
    if (!mongoose.isValidObjectId(request.params.orderId)) {
      return response.status(404).json({ error: "Online order was not found." });
    }
    const existing = await Order.findOne({
      _id: request.params.orderId,
      userId: request.user._id,
      paymentMethod: "ONLINE",
    });
    if (!existing) return response.status(404).json({ error: "Online order was not found." });
    if (existing.paymentStatus === "paid") {
      return response.status(409).json({ error: "This order is already paid." });
    }
    if (existing.orderStatus === "cancelled") {
      return response.status(409).json({ error: "Cancelled orders cannot be paid." });
    }

    const amountPaise = Math.round(existing.totalInr * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
      return response.status(400).json({ error: "Minimum online payment amount is ₹1 (100 paise)." });
    }
    const paymentMode = getRazorpayMode(config.razorpayKeyId);

    if (existing.paymentStatus === "failed") {
      existing.paymentStatus = "pending";
      existing.orderStatus = "pending_payment";
      existing.paymentFailureReason = null;
      existing.paymentFailedAt = null;
      existing.paymentMode = paymentMode;
      await existing.save();
    }
    if (existing.providerOrderId) {
      if (existing.providerOrderId.startsWith("creating:")) {
        return response.status(409).json({ error: "Payment initialization is already in progress. Try again shortly." });
      }
      return response.json({
        order_id: existing.providerOrderId,
        providerOrderId: existing.providerOrderId,
        amount: amountPaise,
        currency: "INR",
        keyId: config.razorpayKeyId,
        paymentMode,
        orderId: existing._id.toString(),
      });
    }

    reservation = `creating:${randomUUID()}`;
    const order = await Order.findOneAndUpdate(
      {
        _id: existing._id,
        userId: request.user._id,
        paymentMethod: "ONLINE",
        paymentStatus: "pending",
        ...(existing.providerOrderId
          ? { providerOrderId: existing.providerOrderId }
          : { providerOrderId: { $in: [null] } }),
      },
      { $set: { providerOrderId: reservation, paymentMode } },
      { new: true },
    );
    if (!order) return response.status(409).json({ error: "Payment initialization is already in progress. Try again shortly." });

    let providerOrder;
    try {
      providerOrder = await createRazorpayOrder({
        keyId: config.razorpayKeyId,
        keySecret: config.razorpayKeySecret,
        amountPaise,
        currency: "INR",
        receipt: order._id.toString(),
        notes: {
          orderId: order._id.toString(),
          userId: request.user._id.toString(),
          mode: paymentMode || "unknown",
        },
      });
    } catch (providerError) {
      console.error("Razorpay order creation failed:", providerError.code || providerError.statusCode || providerError.message);
      await Order.updateOne(
        { _id: order._id, providerOrderId: reservation },
        { $unset: { providerOrderId: 1 } },
      );
      reservation = undefined;
      if (providerError instanceof RazorpayValidationError || providerError instanceof RazorpayProviderError) {
        return response.status(providerError.statusCode).json({ error: providerError.message });
      }
      return response.status(500).json({ error: "The payment provider could not prepare online payment." });
    }

    const updated = await Order.findOneAndUpdate(
      { _id: order._id, providerOrderId: reservation },
      { $set: { providerOrderId: providerOrder.id, paymentMode } },
      { new: true },
    );
    if (!updated) return response.status(409).json({ error: "Payment reservation was lost; contact support before retrying." });
    reservation = undefined;
    return response.status(201).json({
      order_id: providerOrder.id,
      providerOrderId: providerOrder.id,
      amount: providerOrder.amount,
      currency: providerOrder.currency,
      keyId: config.razorpayKeyId,
      paymentMode,
      orderId: updated._id.toString(),
    });
  } catch (error) {
    if (reservation) {
      await Order.updateOne(
        { _id: request.params.orderId, userId: request.user._id, providerOrderId: reservation },
        { $unset: { providerOrderId: 1 } },
      );
    }
    return next(error);
  }
});

router.post("/:orderId/verify-payment", async (request, response, next) => {
  try {
    if (!config.razorpayKeyId || !config.razorpayKeySecret) {
      return response.status(503).json({ error: "Online payment verification is not configured." });
    }
    if (!mongoose.isValidObjectId(request.params.orderId)) {
      return response.status(404).json({ error: "Online order was not found." });
    }
    const input = z.object({
      razorpay_order_id: z.string().min(1),
      razorpay_payment_id: z.string().min(1),
      razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i),
    }).strict().parse(request.body);
    const order = await Order.findOne({
      _id: request.params.orderId,
      userId: request.user._id,
      paymentMethod: "ONLINE",
    });
    if (!order) return response.status(404).json({ error: "Online order was not found." });
    if (order.paymentStatus === "paid") {
      if (order.providerPaymentId === input.razorpay_payment_id) {
        return response.json({
          order: orderResponse(order),
          duplicate: true,
          message: "Payment already confirmed by the payment provider.",
        });
      }
      return response.status(409).json({ error: "This order is already paid." });
    }
    if (input.razorpay_order_id !== order.providerOrderId) {
      return response.status(400).json({ error: "Payment order does not match this order." });
    }
    const signatureValid = verifyRazorpayPaymentSignature({
      orderId: input.razorpay_order_id,
      paymentId: input.razorpay_payment_id,
      signature: input.razorpay_signature,
      keySecret: config.razorpayKeySecret,
    });
    if (!signatureValid) {
      return response.status(400).json({ error: "Payment signature is invalid." });
    }

    let payment;
    try {
      payment = await fetchRazorpayPayment({
        keyId: config.razorpayKeyId,
        keySecret: config.razorpayKeySecret,
        paymentId: input.razorpay_payment_id,
      });
    } catch (providerError) {
      if (providerError instanceof RazorpayProviderError || providerError instanceof RazorpayValidationError) {
        return response.status(providerError.statusCode).json({ error: providerError.message });
      }
      return response.status(502).json({ error: "Could not verify payment status with Razorpay." });
    }

    if (
      !payment ||
      payment.order_id !== order.providerOrderId ||
      payment.amount !== order.totalInr * 100 ||
      payment.currency !== "INR" ||
      payment.status !== "captured"
    ) {
      return response.status(409).json({ error: "The provider has not confirmed a captured payment for this order yet." });
    }

    const paymentMode = getRazorpayMode(config.razorpayKeyId);
    const paidAt = payment.created_at ? new Date(payment.created_at * 1000) : new Date();
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $ne: "paid" } },
      {
        $set: {
          paymentStatus: "paid",
          orderStatus: "paid",
          providerPaymentId: payment.id,
          paymentMode,
          paymentChannel: typeof payment.method === "string" ? payment.method : null,
          amountPaidPaise: payment.amount,
          paidAt,
          paymentFailureReason: null,
          paymentFailedAt: null,
        },
      },
      { new: true },
    );

    if (!updated) {
      const latest = await Order.findById(order._id);
      if (latest && latest.paymentStatus === "paid") {
        return response.json({
          order: orderResponse(latest),
          duplicate: true,
          message: "Payment already confirmed by the payment provider.",
        });
      }
      return response.status(409).json({ error: "Could not update order payment status." });
    }

    const customer = await User.findById(request.user._id).select("email").lean();
    if (customer?.email) {
      dispatchOrderConfirmationOnce(updated, customer.email);
    }

    return response.json({ order: orderResponse(updated), message: "Payment confirmed by the payment provider." });
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ error: "This payment transaction has already been applied to an order." });
    }
    return next(error);
  }
});

router.post("/:orderId/payment-failed", async (request, response, next) => {
  try {
    if (!mongoose.isValidObjectId(request.params.orderId)) {
      return response.status(404).json({ error: "Online order was not found." });
    }
    const input = z.object({
      reason: z.string().trim().max(500).optional(),
      code: z.string().trim().max(120).optional(),
      razorpay_order_id: z.string().trim().max(120).optional(),
      razorpay_payment_id: z.string().trim().max(120).optional(),
    }).strict().parse(request.body || {});

    const order = await Order.findOne({
      _id: request.params.orderId,
      userId: request.user._id,
      paymentMethod: "ONLINE",
    });
    if (!order) return response.status(404).json({ error: "Online order was not found." });
    if (order.paymentStatus === "paid") {
      return response.status(409).json({ error: "Paid orders cannot be marked as failed." });
    }
    if (input.razorpay_order_id && order.providerOrderId && input.razorpay_order_id !== order.providerOrderId) {
      return response.status(400).json({ error: "Payment order does not match this order." });
    }

    const reasonParts = [input.reason, input.code ? `(${input.code})` : ""].filter(Boolean);
    order.paymentStatus = "failed";
    order.orderStatus = "payment_failed";
    order.paymentFailureReason = reasonParts.join(" ") || "Payment failed or could not be completed.";
    order.paymentFailedAt = new Date();
    order.paymentMode = getRazorpayMode(config.razorpayKeyId);
    await order.save();

    return response.json({
      order: orderResponse(order),
      message: "Payment failure recorded. You can safely retry online payment.",
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/mine", async (request, response, next) => {
  try {
    const orders = await Order.find({ userId: request.user._id })
      .sort({ createdAt: -1 })
      .lean();
    return response.json({ orders });
  } catch (error) {
    return next(error);
  }
});

export default router;
