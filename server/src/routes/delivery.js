import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate.js";
import Order from "../models/Order.js";

const router = Router();

function requireDeliveryAgent(request, response, next) {
  if (!request.user || request.user.role !== "deliveryAgent") {
    return response.status(403).json({ error: "Access denied. Delivery agent account required." });
  }
  return next();
}

router.use(authenticate, requireDeliveryAgent);

function formatDeliveryOrder(order) {
  const customer = order.userId && typeof order.userId === "object" ? order.userId : null;
  return {
    id: order._id.toString(),
    customerName: customer?.fullName || order.shippingAddress?.recipientName || "Customer",
    customerPhone: customer?.phone || order.shippingAddress?.phone || "",
    customerEmail: customer?.email || "",
    shippingAddress: order.shippingAddress,
    items: order.items,
    totalInr: order.totalInr,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    deliveryStatus: order.deliveryStatus,
    expectedDeliveryDate: order.expectedDeliveryDate || null,
    deliveryOtpStatus: order.deliveryOtpVerifiedAt ? "verified" : order.deliveryOtpHash ? "generated" : "none",
    deliveryOtpGeneratedAt: order.deliveryOtpGeneratedAt || null,
    deliveryOtpVerifiedAt: order.deliveryOtpVerifiedAt || null,
    deliveredAt: order.deliveredAt || null,
    createdAt: order.createdAt,
  };
}

router.get("/orders", async (request, response, next) => {
  try {
    const orders = await Order.find({ assignedAgentId: request.user._id })
      .sort({ createdAt: -1 })
      .populate({ path: "userId", select: "fullName email phone" })
      .lean();

    return response.json({
      orders: orders.map(formatDeliveryOrder),
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/orders/:id/verify-otp", async (request, response, next) => {
  try {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(404).json({ error: "Order not found." });
    }

    const { otp } = z
      .object({ otp: z.string().regex(/^[0-9]{6}$/, "Delivery OTP must be 6 digits.") })
      .strict()
      .parse(request.body);

    const order = await Order.findOne({
      _id: request.params.id,
      assignedAgentId: request.user._id,
    })
      .select("+deliveryOtpHash +deliveryOtpAttempts")
      .populate({ path: "userId", select: "fullName email phone" });

    if (!order) {
      return response.status(404).json({ error: "Assigned order not found." });
    }

    if (order.deliveryStatus === "delivered") {
      return response.status(409).json({ error: "This order has already been marked as delivered." });
    }

    if (order.orderStatus === "cancelled") {
      return response.status(409).json({ error: "Cannot deliver a cancelled order." });
    }

    if (
      !order.deliveryOtpHash ||
      !order.deliveryOtpExpiresAt ||
      order.deliveryOtpExpiresAt.getTime() <= Date.now()
    ) {
      return response.status(410).json({
        error: "Delivery OTP has expired or was not generated. Contact store dispatch to generate a code.",
      });
    }

    if (order.deliveryOtpAttempts >= 5) {
      return response.status(429).json({
        error: "Too many incorrect delivery OTP attempts. Contact dispatch to re-issue the code.",
      });
    }

    const supplied = Buffer.from(createHash("sha256").update(otp).digest("hex"), "hex");
    const expected = Buffer.from(order.deliveryOtpHash, "hex");

    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      order.deliveryOtpAttempts += 1;
      await order.save();
      return response.status(400).json({ error: "Incorrect delivery OTP. Please verify with customer." });
    }

    order.deliveryStatus = "delivered";
    order.deliveredAt = new Date();
    order.deliveredBy = request.user._id;
    order.deliveryOtpVerifiedAt = new Date();
    order.deliveryOtpHash = undefined;
    order.deliveryOtpExpiresAt = undefined;
    order.deliveryOtpAttempts = 0;

    if (order.paymentMethod === "COD" && order.paymentStatus !== "paid") {
      order.paymentStatus = "paid";
      order.orderStatus = "paid";
      order.cashCollectedAt = new Date();
      order.cashCollectedBy = request.user._id;
    }

    await order.save();

    return response.json({
      message: "Delivery successfully verified and marked as delivered.",
      order: formatDeliveryOrder(order.toObject()),
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
