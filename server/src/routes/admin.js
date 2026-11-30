import { createHash, randomInt } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import { authenticate, requireAdmin } from "../middleware/authenticate.js";
import { config } from "../config.js";
import Order from "../models/Order.js";
import Product, { normalizeSizeInventory } from "../models/Product.js";
import Review from "../models/Review.js";
import User from "../models/User.js";
import { buildEmailSenderConfig, createDeliveryOtpSender } from "../services/emailVerification.js";
import { passwordSchema } from "../utils/passwordValidation.js";

const router = Router();
router.use(authenticate, requireAdmin);
const sendDeliveryOtpEmail = createDeliveryOtpSender(buildEmailSenderConfig(config));

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

function formatAdminProduct(product) {
  const sizeInventory = normalizeSizeInventory(product);
  const availableSizes = sizeInventory.map((entry) => entry.size);
  const unavailableSizes = sizeInventory
    .filter((entry) => !entry.available || entry.stock <= 0)
    .map((entry) => entry.size);
  const totalStock = sizeInventory.reduce((sum, entry) => sum + entry.stock, 0);

  return {
    id: product._id.toString(),
    slug: product.slug,
    number: product.number,
    name: product.name,
    category: product.category || "Sneakers",
    colorway: product.colorway,
    description: product.description,
    image: product.image,
    demoPriceInr: product.demoPriceInr,
    accent: product.accent,
    active: product.active !== false,
    availableSizes,
    unavailableSizes,
    sizeInventory,
    totalStock,
    updatedAt: product.updatedAt,
  };
}

function formatAdminOrder(order) {
  const customer = order.userId && typeof order.userId === "object" ? order.userId : null;
  return {
    id: order._id.toString(),
    orderNumber: order._id.toString().slice(-8).toUpperCase(),
    customer: customer
      ? {
          id: customer._id?.toString() || "",
          fullName: customer.fullName || "Customer",
          email: customer.email || "",
          phone: customer.phone || "",
          emailVerified: Boolean(customer.emailVerified),
          phoneVerified: Boolean(customer.phoneVerified),
        }
      : {
          id: "",
          fullName: order.shippingAddress?.recipientName || "Unknown customer",
          email: "",
          phone: order.shippingAddress?.phone || "",
          emailVerified: false,
          phoneVerified: false,
        },
    items: order.items || [],
    shippingAddress: order.shippingAddress || null,
    subtotalInr: order.subtotalInr,
    codFeeInr: order.codFeeInr || 0,
    onlineDiscountInr: order.onlineDiscountInr || 0,
    totalInr: order.totalInr,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    deliveryStatus: order.deliveryStatus,
    providerOrderId: order.providerOrderId || null,
    providerPaymentId: order.providerPaymentId || null,
    paymentMode: order.paymentMode || null,
    paymentChannel: order.paymentChannel || null,
    amountPaidPaise: order.amountPaidPaise ?? null,
    paymentFailureReason: order.paymentFailureReason || null,
    paymentFailedAt: order.paymentFailedAt || null,
    cashCollectedAt: order.cashCollectedAt || null,
    paidAt: order.paidAt || null,
    shippedAt: order.shippedAt || null,
    deliveredAt: order.deliveredAt || null,
    cancelledAt: order.cancelledAt || null,
    expectedDeliveryDate: order.expectedDeliveryDate || null,
    assignedAgentId: order.assignedAgentId?._id?.toString() || (typeof order.assignedAgentId === "string" ? order.assignedAgentId : null),
    assignedAgentName: order.assignedAgentId?.fullName || null,
    assignedAgentPhone: order.assignedAgentId?.phone || null,
    deliveryOtpStatus: order.deliveryOtpVerifiedAt ? "verified" : order.deliveryOtpHash ? "generated" : "none",
    deliveryOtpGeneratedAt: order.deliveryOtpGeneratedAt || null,
    deliveryOtpVerifiedAt: order.deliveryOtpVerifiedAt || null,
    deliveredBy: order.deliveredBy || null,
    notificationStatus: order.notificationStatus || null,
    createdAt: order.createdAt,
  };
}

function formatAdminReview(review) {
  const product = review.productId && typeof review.productId === "object" ? review.productId : null;
  const user = review.userId && typeof review.userId === "object" ? review.userId : null;
  return {
    id: review._id.toString(),
    productId: product?._id?.toString() || "",
    productSlug: product?.slug || "",
    productName: product?.name || "Unknown product",
    customerName: user?.fullName || "LEGENDS Customer",
    customerEmail: user?.email || "",
    rating: review.rating,
    title: review.title,
    text: review.text,
    verifiedPurchase: Boolean(review.verifiedPurchase),
    isDemo: Boolean(review.isDemo),
    moderationStatus: review.moderationStatus || "approved",
    moderatedAt: review.moderatedAt || null,
    createdAt: review.createdAt,
  };
}

router.get("/dashboard", async (_request, response, next) => {
  try {
    const [
      totalCustomers,
      totalOrders,
      pendingOrders,
      deliveredOrders,
      products,
      totalReviews,
      hiddenReviewsCount,
      recentOrdersRaw,
      recentReviewsRaw,
    ] = await Promise.all([
      User.countDocuments({ role: { $ne: "admin" } }),
      Order.countDocuments(),
      Order.countDocuments({
        orderStatus: { $in: ["pending_payment", "placed", "paid"] },
        deliveryStatus: { $ne: "delivered" },
      }),
      Order.countDocuments({ deliveryStatus: "delivered" }),
      Product.find({ active: true }).sort({ number: 1 }).select("-__v").lean(),
      Review.countDocuments(),
      Review.countDocuments({ moderationStatus: "hidden" }),
      Order.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .populate({ path: "userId", select: "fullName email phone emailVerified phoneVerified" })
        .lean(),
      Review.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .populate({ path: "productId", select: "slug name" })
        .populate({ path: "userId", select: "fullName email" })
        .lean(),
    ]);

    const formattedProducts = products.map(formatAdminProduct);
    const inventoryAlerts = formattedProducts.flatMap((product) =>
      product.sizeInventory
        .filter((entry) => !entry.available || entry.stock <= 3)
        .map((entry) => ({
          productId: product.id,
          productSlug: product.slug,
          productName: product.name,
          size: entry.size,
          stock: entry.stock,
          available: entry.available,
        })),
    );

    return response.json({
      stats: {
        totalCustomers,
        totalOrders,
        pendingOrders,
        deliveredOrders,
        totalProducts: formattedProducts.length,
        unavailableSizesCount: inventoryAlerts.filter((item) => !item.available || item.stock === 0).length,
        lowStockAlertsCount: inventoryAlerts.length,
        totalReviews,
        hiddenReviewsCount,
      },
      recentOrders: recentOrdersRaw.map(formatAdminOrder),
      recentReviews: recentReviewsRaw.map(formatAdminReview),
      inventoryAlerts,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/orders", async (request, response, next) => {
  try {
    const { page, limit, skip } = parsePagination(request.query);
    const filter = {};

    const validDeliveryStatuses = [
      "not_dispatched",
      "processing",
      "confirmed",
      "shipped",
      "in_transit",
      "out_for_delivery",
      "delivered",
      "cancelled",
      "delivery_failed",
    ];
    const status = typeof request.query.status === "string" ? request.query.status.trim() : "";
    if (status === "cancelled") {
      filter.orderStatus = "cancelled";
    } else if (validDeliveryStatuses.includes(status)) {
      filter.deliveryStatus = status;
      filter.orderStatus = { $ne: "cancelled" };
    }

    const paymentStatus = typeof request.query.paymentStatus === "string" ? request.query.paymentStatus.trim() : "";
    if (["pending", "paid", "failed", "refunded"].includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
    }

    const search = typeof request.query.search === "string" ? request.query.search.trim() : "";
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      const matchingUsers = await User.find({
        $or: [{ fullName: regex }, { email: regex }],
      })
        .select("_id")
        .lean();
      const userIds = matchingUsers.map((u) => u._id);
      const orFilters = [
        { "shippingAddress.recipientName": regex },
        { "items.productName": regex },
        { providerOrderId: regex },
        { providerPaymentId: regex },
      ];
      if (userIds.length) orFilters.push({ userId: { $in: userIds } });
      if (mongoose.isValidObjectId(search)) orFilters.push({ _id: search });
      filter.$or = orFilters;
    }

    const [total, orders] = await Promise.all([
      Order.countDocuments(filter),
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({ path: "userId", select: "fullName email phone emailVerified phoneVerified" })
        .populate({ path: "assignedAgentId", select: "fullName phone email" })
        .lean(),
    ]);

    return response.json({
      orders: orders.map(formatAdminOrder),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/orders/:id/status", async (request, response, next) => {
  try {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(404).json({ error: "Order not found." });
    }

    const input = z
      .object({
        deliveryStatus: z
          .enum([
            "not_dispatched",
            "processing",
            "confirmed",
            "shipped",
            "in_transit",
            "out_for_delivery",
            "delivered",
            "cancelled",
            "delivery_failed",
          ])
          .optional(),
        orderStatus: z.enum(["cancelled", "placed", "paid"]).optional(),
        collectCod: z.boolean().optional(),
        expectedDeliveryDate: z.string().nullable().optional(),
        assignedAgentId: z.string().nullable().optional(),
        generateDeliveryOtp: z.boolean().optional(),
      })
      .strict()
      .refine(
        (data) =>
          Boolean(
            data.deliveryStatus ||
              data.orderStatus ||
              data.collectCod ||
              data.expectedDeliveryDate !== undefined ||
              data.assignedAgentId !== undefined ||
              data.generateDeliveryOtp,
          ),
        { message: "Supply a delivery status, cancellation, expected date, agent assignment, or action." },
      )
      .parse(request.body);

    const order = await Order.findById(request.params.id).populate({
      path: "userId",
      select: "fullName email phone emailVerified phoneVerified",
    });
    if (!order) return response.status(404).json({ error: "Order not found." });

    if (input.collectCod) {
      if (order.paymentMethod !== "COD") {
        return response.status(409).json({
          error: "Online Razorpay payments can only be marked paid through verified payment-provider confirmation.",
        });
      }
      if (order.orderStatus === "cancelled") {
        return response.status(409).json({ error: "Cannot collect cash for a cancelled order." });
      }
      if (order.paymentStatus !== "paid") {
        order.paymentStatus = "paid";
        order.orderStatus = "paid";
        order.cashCollectedAt = new Date();
        order.cashCollectedBy = request.user._id;
      }
    }

    if (input.orderStatus === "cancelled") {
      if (order.deliveryStatus === "delivered") {
        return response.status(409).json({ error: "Delivered orders cannot be cancelled." });
      }
      if (order.paymentMethod === "ONLINE" && order.paymentStatus === "paid") {
        return response.status(409).json({
          error: "Paid online orders cannot be cancelled without provider refund confirmation.",
        });
      }
      order.orderStatus = "cancelled";
      order.cancelledAt = order.cancelledAt || new Date();
    } else if (input.orderStatus) {
      order.orderStatus = input.orderStatus;
    }

    if (input.expectedDeliveryDate !== undefined) {
      if (!input.expectedDeliveryDate) {
        order.expectedDeliveryDate = null;
      } else {
        const parsedDate = new Date(input.expectedDeliveryDate);
        if (Number.isNaN(parsedDate.getTime())) {
          return response.status(400).json({ error: "Invalid expected delivery date." });
        }
        order.expectedDeliveryDate = parsedDate;
      }
    }

    if (input.assignedAgentId !== undefined) {
      if (!input.assignedAgentId) {
        order.assignedAgentId = null;
      } else {
        if (!mongoose.isValidObjectId(input.assignedAgentId)) {
          return response.status(400).json({ error: "Invalid delivery agent ID." });
        }
        const agent = await User.findOne({ _id: input.assignedAgentId, role: "deliveryAgent" });
        if (!agent) {
          return response.status(404).json({ error: "Delivery agent not found." });
        }
        order.assignedAgentId = agent._id;
      }
    }

    if (input.deliveryStatus) {
      if (order.orderStatus === "cancelled" && input.deliveryStatus !== "cancelled") {
        return response.status(409).json({ error: "Cancelled orders cannot change delivery status." });
      }
      if (order.paymentMethod === "ONLINE" && order.paymentStatus !== "paid" && ["in_transit", "out_for_delivery", "delivered"].includes(input.deliveryStatus)) {
        return response.status(409).json({
          error: "Online order delivery cannot advance before server-confirmed payment.",
        });
      }
      if (order.deliveryStatus === "delivered" && input.deliveryStatus !== "delivered") {
        return response.status(409).json({
          error: "A delivered order cannot move backward to processing or shipped.",
        });
      }
      order.deliveryStatus = input.deliveryStatus;
      if (["in_transit", "shipped", "out_for_delivery"].includes(input.deliveryStatus)) {
        order.shippedAt = order.shippedAt || new Date();
      }
      if (input.deliveryStatus === "delivered") {
        order.shippedAt = order.shippedAt || new Date();
        order.deliveredAt = order.deliveredAt || new Date();
      }
    }

    let generatedOtp;
    if (input.deliveryStatus === "out_for_delivery" || input.generateDeliveryOtp) {
      generatedOtp = String(randomInt(100000, 1000000));
      order.deliveryOtpHash = createHash("sha256").update(generatedOtp).digest("hex");
      order.deliveryOtpExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      order.deliveryOtpGeneratedAt = new Date();
      order.deliveryOtpAttempts = 0;
    }

    await order.save();
    await order.populate({ path: "assignedAgentId", select: "fullName phone email" });

    let otpEmailResult = null;
    if (generatedOtp && order.userId?.email) {
      otpEmailResult = await sendDeliveryOtpEmail({
        order,
        customerEmail: order.userId.email,
        otp: generatedOtp,
      }).catch(() => ({ sent: false, reason: "Email delivery failed." }));
    }

    return response.json({
      order: formatAdminOrder(order.toObject()),
      deliveryOtpEmailSent: Boolean(otpEmailResult?.sent),
      message: generatedOtp
        ? otpEmailResult?.sent
          ? "Order updated and delivery OTP emailed to the customer."
          : "Order updated and delivery OTP generated."
        : "Order updated successfully.",
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/delivery-agents", async (_request, response, next) => {
  try {
    const agents = await User.find({ role: "deliveryAgent" })
      .select("fullName email phone createdAt")
      .sort({ createdAt: -1 })
      .lean();
    return response.json({
      deliveryAgents: agents.map((agent) => ({
        id: agent._id.toString(),
        fullName: agent.fullName,
        email: agent.email,
        phone: agent.phone,
        createdAt: agent.createdAt,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/delivery-agents", async (request, response, next) => {
  try {
    const input = z
      .object({
        fullName: z.string().trim().min(2).max(100),
        email: z.string().email().max(254).transform((v) => v.toLowerCase().trim()),
        phone: z.string().regex(/^[6-9][0-9]{9}$/),
        password: passwordSchema,
      })
      .strict()
      .parse(request.body);

    if (await User.exists({ $or: [{ email: input.email }, { phone: input.phone }] })) {
      return response.status(409).json({ error: "An account with this email or phone number already exists." });
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const agent = await User.create({
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      role: "deliveryAgent",
      emailVerified: true,
      emailVerifiedAt: new Date(),
      phoneVerified: true,
      phoneVerifiedAt: new Date(),
      passwordHash,
    });

    return response.status(201).json({
      deliveryAgent: {
        id: agent._id.toString(),
        fullName: agent.fullName,
        email: agent.email,
        phone: agent.phone,
        createdAt: agent.createdAt,
      },
      message: "Delivery agent created successfully.",
    });
  } catch (error) {
    return next(error);
  }
});

const productImageSchema = z
  .string()
  .trim()
  .min(1, "Product image is required.")
  .max(2_800_000, "Product image payload is too large (max ~2 MB).")
  .refine(
    (val) =>
      val.startsWith("/images/") ||
      /^https?:\/\//i.test(val) ||
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val),
    "Image must be a valid PNG, JPG, or WebP upload or image URL.",
  );

const sizeInventoryEntrySchema = z
  .object({
    size: z.number().int().min(1).max(16),
    stock: z.number().int().min(0).max(100000),
    available: z.boolean(),
  })
  .strict();

function validateAndNormalizeSizeEntries(entries) {
  const seen = new Set();
  const normalized = [];
  for (const entry of entries) {
    if (seen.has(entry.size)) {
      throw Object.assign(new Error(`Duplicate shoe size UK ${entry.size} in payload.`), { status: 400 });
    }
    seen.add(entry.size);
    if (entry.available && entry.stock === 0) {
      throw Object.assign(
        new Error(`UK size ${entry.size} requires stock greater than 0 to be marked available.`),
        { status: 400 },
      );
    }
    normalized.push({
      size: entry.size,
      stock: entry.stock,
      available: entry.stock > 0 ? Boolean(entry.available) : false,
    });
  }
  return normalized.sort((a, b) => a.size - b.size);
}

router.get("/products", async (_request, response, next) => {
  try {
    const products = await Product.find()
      .sort({ number: 1, createdAt: 1 })
      .select("-__v")
      .lean();
    return response.json({ products: products.map(formatAdminProduct) });
  } catch (error) {
    return next(error);
  }
});

router.post("/products", async (request, response, next) => {
  try {
    const input = z
      .object({
        name: z.string().trim().min(2).max(120),
        slug: z
          .string()
          .trim()
          .toLowerCase()
          .min(2)
          .max(80)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug may only contain lowercase letters, numbers, and hyphens."),
        description: z.string().trim().min(5).max(1200),
        demoPriceInr: z.number().int().min(1).max(10000000),
        category: z.string().trim().min(2).max(60).optional().default("Sneakers"),
        colorway: z.string().trim().min(2).max(120).optional().default("Blaze Orange / Black"),
        accent: z
          .string()
          .trim()
          .regex(/^#[0-9a-fA-F]{6}$/, "Accent must be a 6-digit hex color.")
          .optional()
          .default("#ff6700"),
        number: z.string().trim().min(1).max(10).optional(),
        image: productImageSchema,
        active: z.boolean().optional().default(true),
        sizeInventory: z.array(sizeInventoryEntrySchema).min(1).max(20),
      })
      .strict()
      .parse(request.body);

    const existing = await Product.findOne({ slug: input.slug }).select("_id").lean();
    if (existing) {
      return response.status(409).json({ error: `A product with slug "${input.slug}" already exists.` });
    }

    const sizeInventory = validateAndNormalizeSizeEntries(input.sizeInventory);
    const availableSizes = sizeInventory.map((entry) => entry.size);
    const unavailableSizes = sizeInventory
      .filter((entry) => !entry.available || entry.stock <= 0)
      .map((entry) => entry.size);

    const count = await Product.countDocuments();
    const number = input.number || String(count + 1).padStart(2, "0");

    const created = await Product.create({
      slug: input.slug,
      number,
      name: input.name,
      category: input.category,
      colorway: input.colorway,
      description: input.description,
      image: input.image,
      demoPriceInr: input.demoPriceInr,
      accent: input.accent,
      active: input.active,
      availableSizes,
      unavailableSizes,
      sizeInventory,
    });

    return response.status(201).json({
      product: formatAdminProduct(created.toObject()),
      message: `${created.name} created successfully.`,
    });
  } catch (error) {
    if (error?.status === 400) {
      return response.status(400).json({ error: error.message });
    }
    return next(error);
  }
});

router.patch("/products/:id", async (request, response, next) => {
  try {
    const input = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        slug: z
          .string()
          .trim()
          .toLowerCase()
          .min(2)
          .max(80)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug may only contain lowercase letters, numbers, and hyphens.")
          .optional(),
        description: z.string().trim().min(5).max(1200).optional(),
        demoPriceInr: z.number().int().min(1).max(10000000).optional(),
        category: z.string().trim().min(2).max(60).optional(),
        colorway: z.string().trim().min(2).max(120).optional(),
        accent: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        image: productImageSchema.optional(),
        active: z.boolean().optional(),
      })
      .strict()
      .refine((data) => Object.keys(data).length > 0, {
        message: "Provide at least one product field to update.",
      })
      .parse(request.body);

    const filter = mongoose.isValidObjectId(request.params.id)
      ? { _id: request.params.id }
      : { slug: request.params.id.toLowerCase() };

    const product = await Product.findOne(filter);
    if (!product) return response.status(404).json({ error: "Product not found." });

    if (input.slug && input.slug !== product.slug) {
      const duplicate = await Product.findOne({ slug: input.slug, _id: { $ne: product._id } })
        .select("_id")
        .lean();
      if (duplicate) {
        return response.status(409).json({ error: `A product with slug "${input.slug}" already exists.` });
      }
      product.slug = input.slug;
    }

    for (const key of ["name", "description", "demoPriceInr", "category", "colorway", "accent", "image", "active"]) {
      if (input[key] !== undefined) {
        product[key] = input[key];
      }
    }

    await product.save();
    return response.json({
      product: formatAdminProduct(product.toObject()),
      message: `${product.name} updated.`,
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/products/:id", async (request, response, next) => {
  try {
    if (request.query.confirm !== "true") {
      return response.status(400).json({
        error: "Explicit confirmation (?confirm=true) is required to delete a product.",
      });
    }
    const filter = mongoose.isValidObjectId(request.params.id)
      ? { _id: request.params.id }
      : { slug: request.params.id.toLowerCase() };

    const deleted = await Product.findOneAndDelete(filter);
    if (!deleted) return response.status(404).json({ error: "Product not found." });

    return response.json({
      deleted: true,
      id: deleted._id.toString(),
      message: `${deleted.name} deleted.`,
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/products/:id/inventory", async (request, response, next) => {
  try {
    const input = z
      .object({
        sizes: z
          .array(
            z
              .object({
                size: z.number().int().min(1).max(16),
                stock: z.number().int().min(0).max(100000),
                available: z.boolean(),
              })
              .strict(),
          )
          .min(1)
          .max(20),
      })
      .strict()
      .parse(request.body);

    const seenSizes = new Set();
    for (const entry of input.sizes) {
      if (seenSizes.has(entry.size)) {
        return response.status(400).json({ error: `Duplicate shoe size UK ${entry.size} in update payload.` });
      }
      seenSizes.add(entry.size);
      if (entry.available && entry.stock === 0) {
        return response.status(400).json({
          error: `UK size ${entry.size} requires stock greater than 0 to be marked available.`,
        });
      }
    }

    const filter = mongoose.isValidObjectId(request.params.id)
      ? { _id: request.params.id }
      : { slug: request.params.id.toLowerCase() };

    const product = await Product.findOne(filter);
    if (!product) return response.status(404).json({ error: "Product not found." });

    const currentInventory = normalizeSizeInventory(product);
    const updatesBySize = new Map(
      input.sizes.map((entry) => [
        entry.size,
        {
          size: entry.size,
          stock: entry.stock,
          available: entry.stock > 0 ? Boolean(entry.available) : false,
        },
      ]),
    );

    const mergedSizes = new Set([
      ...currentInventory.map((entry) => entry.size),
      ...updatesBySize.keys(),
    ]);
    const nextSizeInventory = [...mergedSizes]
      .sort((a, b) => a - b)
      .map((size) => {
        if (updatesBySize.has(size)) return updatesBySize.get(size);
        return currentInventory.find((entry) => entry.size === size);
      });

    product.sizeInventory = nextSizeInventory;
    product.availableSizes = nextSizeInventory.map((entry) => entry.size);
    product.unavailableSizes = nextSizeInventory
      .filter((entry) => !entry.available || entry.stock <= 0)
      .map((entry) => entry.size);

    await product.save();

    return response.json({
      product: formatAdminProduct(product.toObject()),
      message: `Inventory updated for ${product.name}.`,
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/reviews", async (request, response, next) => {
  try {
    const { page, limit, skip } = parsePagination(request.query);
    const filter = {};

    const productSlug =
      typeof request.query.product === "string"
        ? request.query.product.trim().toLowerCase()
        : "";
    if (productSlug && productSlug !== "all") {
      const product = await Product.findOne({ slug: productSlug }).select("_id").lean();
      if (!product) {
        return response.json({
          reviews: [],
          pagination: { page, limit, total: 0, pages: 1 },
        });
      }
      filter.productId = product._id;
    }

    const moderationStatus =
      typeof request.query.moderationStatus === "string"
        ? request.query.moderationStatus.trim()
        : "";
    if (moderationStatus === "approved") {
      filter.moderationStatus = { $ne: "hidden" };
    } else if (moderationStatus === "hidden") {
      filter.moderationStatus = "hidden";
    }

    const [total, reviews] = await Promise.all([
      Review.countDocuments(filter),
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({ path: "productId", select: "slug name" })
        .populate({ path: "userId", select: "fullName email" })
        .lean(),
    ]);

    return response.json({
      reviews: reviews.map(formatAdminReview),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/reviews/:id", async (request, response, next) => {
  try {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(404).json({ error: "Review not found." });
    }
    const input = z
      .object({
        moderationStatus: z.enum(["approved", "hidden"]),
      })
      .strict()
      .parse(request.body);

    const review = await Review.findByIdAndUpdate(
      request.params.id,
      {
        $set: {
          moderationStatus: input.moderationStatus,
          moderatedAt: new Date(),
          moderatedBy: request.user._id,
        },
      },
      { new: true },
    )
      .populate({ path: "productId", select: "slug name" })
      .populate({ path: "userId", select: "fullName email" })
      .lean();

    if (!review) return response.status(404).json({ error: "Review not found." });
    return response.json({
      review: formatAdminReview(review),
      message: `Review marked as ${input.moderationStatus}.`,
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/reviews/:id", async (request, response, next) => {
  try {
    if (!mongoose.isValidObjectId(request.params.id)) {
      return response.status(404).json({ error: "Review not found." });
    }
    if (request.query.confirm !== "true") {
      return response.status(400).json({ error: "Explicit confirmation (?confirm=true) is required to permanently remove a review." });
    }
    const deleted = await Review.findByIdAndDelete(request.params.id);
    if (!deleted) return response.status(404).json({ error: "Review not found." });
    return response.json({ deleted: true, id: request.params.id });
  } catch (error) {
    return next(error);
  }
});

router.get("/customers", async (request, response, next) => {
  try {
    const { page, limit, skip } = parsePagination(request.query);
    const filter = { role: { $ne: "admin" } };

    const search = typeof request.query.search === "string" ? request.query.search.trim() : "";
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ fullName: regex }, { email: regex }];
    }

    const [total, customers] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select("fullName email phone emailVerified phoneVerified createdAt")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const customerIds = customers.map((customer) => customer._id);
    const orderCounts = customerIds.length
      ? await Order.aggregate([
          { $match: { userId: { $in: customerIds } } },
          { $group: { _id: "$userId", orderCount: { $sum: 1 } } },
        ])
      : [];
    const countsByCustomerId = new Map(
      orderCounts.map((entry) => [entry._id.toString(), entry.orderCount]),
    );

    return response.json({
      customers: customers.map((customer) => ({
        id: customer._id.toString(),
        fullName: customer.fullName || "Customer",
        email: customer.email,
        phone: customer.phone || "",
        emailVerified: Boolean(customer.emailVerified),
        phoneVerified: Boolean(customer.phoneVerified),
        createdAt: customer.createdAt,
        orderCount: countsByCustomerId.get(customer._id.toString()) || 0,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
