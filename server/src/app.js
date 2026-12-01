import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import authRoutes from "./routes/auth.js";
import addressRoutes from "./routes/addresses.js";
import adminRoutes from "./routes/admin.js";
import orderRoutes from "./routes/orders.js";
import productRoutes from "./routes/products.js";
import reviewRoutes from "./routes/reviews.js";
import webhookRoutes from "./routes/webhooks.js";
import deliveryRoutes from "./routes/delivery.js";
import { config } from "./config.js";
import { createCorsOriginChecker } from "./utils/corsOrigins.js";

const app = express();
const rawConfiguredOrigins =
  config.clientOrigins && config.clientOrigins.length
    ? config.clientOrigins
    : [config.clientOrigin];
const isOriginAllowed = createCorsOriginChecker(rawConfiguredOrigins, {
  isProduction: config.isProduction,
});

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "https://accounts.google.com",
          "https://checkout.razorpay.com",
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://fonts.googleapis.com",
          "https://accounts.google.com",
        ],
        fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: [
          "'self'",
          "blob:",
          "data:",
          "https://accounts.google.com",
          "https://oauth2.googleapis.com",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://lumberjack.razorpay.com",
          "https://*.razorpay.com",
        ],
        frameSrc: [
          "'self'",
          "https://accounts.google.com",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://*.razorpay.com",
        ],
        formAction: [
          "'self'",
          "https://api.razorpay.com",
          "https://checkout.razorpay.com",
          "https://*.razorpay.com",
        ],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: null,
      },
    },
  }),
);
app.use(
  cors((request, callback) => {
    const origin = request.get("origin");
    const host = request.get("host");
    const isSameOrigin =
      Boolean(origin && host) &&
      (origin === `https://${host}` || origin === `http://${host}`);

    if (isSameOrigin || isOriginAllowed(origin)) {
      return callback(null, {
        origin: true,
        methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: [
          "Content-Type",
          "Authorization",
          "Idempotency-Key",
          "X-Razorpay-Signature",
          "X-Razorpay-Event-Id",
          "X-Legends-Signature",
        ],
      });
    }
    return callback(null, { origin: false });
  }),
);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/admin/products", express.json({ limit: "3mb" }));
app.use(express.json({ limit: "20kb" }));
app.use(
  "/api/auth",
  rateLimit({
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);
app.use("/api/auth", authRoutes);
app.use(
  "/api/account",
  rateLimit({
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);
app.use("/api/account/addresses", addressRoutes);
app.use("/api/account", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/products", reviewRoutes);
app.use("/api/delivery", deliveryRoutes);
app.use("/api/admin", adminRoutes);

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok", service: "legends-store-api" });
});

app.use("/api", (_request, response) => {
  response.status(404).json({ error: "API endpoint not found." });
});

const clientDistDir = fileURLToPath(new URL("../../client/dist", import.meta.url));
const clientDistIndex = path.join(clientDistDir, "index.html");
const shouldServeClient = config.isProduction || process.env.SERVE_CLIENT === "true";

if (shouldServeClient) {
  if (fs.existsSync(clientDistIndex)) {
    app.use(
      express.static(clientDistDir, {
        index: false,
        setHeaders(response, filePath) {
          const normalizedPath = filePath.replace(/\\/g, "/");
          if (normalizedPath.endsWith("/index.html")) {
            response.setHeader("Cache-Control", "no-cache");
          } else if (
            normalizedPath.includes("/assets/") ||
            normalizedPath.includes("/models/") ||
            normalizedPath.endsWith(".glb")
          ) {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else if (normalizedPath.includes("/images/")) {
            response.setHeader("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400");
          }
        },
      }),
    );

    // Express 5 named wildcard fallback for client-side routes (never matches /api/*)
    app.get("/{*splat}", (request, response, next) => {
      if (request.path === "/api" || request.path.startsWith("/api/")) {
        return next();
      }
      if (
        /^\/(assets|models|images)\//i.test(request.path) ||
        /\.(?:js|mjs|css|map|glb|gltf|png|jpe?g|webp|svg|ico|woff2?|ttf|json)$/i.test(
          request.path,
        )
      ) {
        return response.status(404).end();
      }
      response.setHeader("Cache-Control", "no-cache");
      return response.sendFile(clientDistIndex);
    });
  } else {
    console.warn(
      `Production client build not found at ${clientDistIndex}. Run "npm run build" before starting.`,
    );
  }
}

app.use((_request, response) => {
  response.status(404).json({ error: "API endpoint not found." });
});

app.use((error, _request, response, _next) => {
  if (error?.name === "ZodError") {
    return response.status(400).json({
      error: "Request validation failed.",
      details: error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return response.status(400).json({ error: "The supplied data is invalid." });
  }
  if (error?.code === 11000) {
    return response.status(409).json({ error: "This action has already been recorded." });
  }

  console.error("API request failed:", error);
  return response.status(500).json({ error: "An unexpected server error occurred." });
});

export default app;
