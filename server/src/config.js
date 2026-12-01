import dns from "node:dns";
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";

loadEnv({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

if (
  (process.env.MONGODB_URI || "").startsWith("mongodb+srv://") &&
  dns.getServers().every((server) => server === "127.0.0.1" || server === "::1")
) {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
}

const jwtSecret = process.env.JWT_SECRET || "";

if (jwtSecret.length < 32 || jwtSecret.startsWith("replace-with-")) {
  throw new Error("JWT_SECRET must be configured with at least 32 random characters.");
}

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI must be configured before starting the API.");
}

const isProduction = process.env.NODE_ENV === "production";
const rawClientOrigins = [
  ...(process.env.CLIENT_ORIGIN || (isProduction ? "" : "http://localhost:5173")).split(","),
  ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
]
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

export const config = {
  isProduction,
  nodeEnv: process.env.NODE_ENV || "development",
  host: (process.env.HOST || "0.0.0.0").trim(),
  adminUsername: (process.env.ADMIN_USERNAME || (isProduction ? "" : "admin")).trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || (isProduction ? "" : "admin"),
  adminEmail: (process.env.ADMIN_EMAIL || "admin@legends.local").trim().toLowerCase(),
  clientOrigin: rawClientOrigins[0] || "",
  clientOrigins: rawClientOrigins,
  cashCollectionWebhookSecret: process.env.CASH_COLLECTION_WEBHOOK_SECRET || "",
  deliveryWebhookSecret: process.env.DELIVERY_WEBHOOK_SECRET || "",
  emailProvider: (process.env.EMAIL_PROVIDER || "").trim().toLowerCase(),
  emailFrom: process.env.EMAIL_FROM?.trim() || "",
  emailFromName: process.env.EMAIL_FROM_NAME?.trim() || "LEGENDS",
  brevoApiKey: process.env.BREVO_API_KEY?.trim() || "",
  brevoSenderEmail: process.env.BREVO_SENDER_EMAIL?.trim() || "",
  smtpHost: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
  smtpPort: Number(process.env.SMTP_PORT || 465),
  smtpSecure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE.trim().toLowerCase() !== "false" : true,
  smtpUser: process.env.SMTP_USER?.trim() || "",
  smtpPass: (process.env.SMTP_PASS || "").replace(/\s+/g, "").trim(),
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || "",
  otpTestRecipient: process.env.OTP_TEST_RECIPIENT?.trim() || "",
  resendApiKey: process.env.RESEND_API_KEY?.trim() || "",
  jwtSecret,
  mongoUri: process.env.MONGODB_URI,
  port: Number(process.env.PORT || 4000),
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || "",
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || "",
  twilioVerifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID || "",
};
