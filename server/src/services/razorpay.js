import Razorpay from "razorpay";
import { verifyHmacSignature } from "../utils/webhookSignatures.js";

export class RazorpayValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "RazorpayValidationError";
    this.statusCode = statusCode;
  }
}

export class RazorpayProviderError extends Error {
  constructor(message, statusCode = 502, code = "RAZORPAY_ERROR") {
    super(message);
    this.name = "RazorpayProviderError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function getRazorpayMode(keyId) {
  if (typeof keyId !== "string") return null;
  if (keyId.startsWith("rzp_test_")) return "test";
  if (keyId.startsWith("rzp_live_")) return "live";
  return null;
}

export function createRazorpayClient({ keyId, keySecret }) {
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

function normalizeProviderError(error, fallbackMessage) {
  const rawStatus = Number(error?.statusCode || error?.status || 0);
  const providerCode = error?.error?.code || error?.code || "RAZORPAY_ERROR";
  if (rawStatus === 401 || providerCode === "BAD_REQUEST_ERROR" && /auth/i.test(error?.error?.description || "")) {
    return new RazorpayProviderError(
      "Razorpay authentication failed. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
      401,
      providerCode,
    );
  }
  const statusCode = rawStatus >= 500 ? 502 : 500;
  return new RazorpayProviderError(fallbackMessage, statusCode, providerCode);
}

export async function createRazorpayOrder({
  keyId,
  keySecret,
  amountPaise,
  currency = "INR",
  receipt,
  notes,
  clientFactory = createRazorpayClient,
}) {
  if (!keyId || !keySecret) {
    throw new RazorpayValidationError("Razorpay credentials are not configured.", 503);
  }
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
    throw new RazorpayValidationError("Minimum online payment amount is ₹1 (100 paise).", 400);
  }

  const client = clientFactory({ keyId, keySecret });
  try {
    const order = await client.orders.create({
      amount: amountPaise,
      currency,
      receipt: String(receipt),
      ...(notes ? { notes } : {}),
    });
    if (
      !order ||
      typeof order.id !== "string" ||
      order.amount !== amountPaise ||
      order.currency !== currency
    ) {
      throw new RazorpayProviderError("The payment provider returned an invalid order response.", 502);
    }
    return order;
  } catch (error) {
    if (error instanceof RazorpayProviderError || error instanceof RazorpayValidationError) {
      throw error;
    }
    throw normalizeProviderError(error, "The payment provider could not prepare online payment.");
  }
}

export async function fetchRazorpayPayment({
  keyId,
  keySecret,
  paymentId,
  clientFactory = createRazorpayClient,
}) {
  if (!keyId || !keySecret) {
    throw new RazorpayValidationError("Razorpay credentials are not configured.", 503);
  }
  if (typeof paymentId !== "string" || !paymentId.trim()) {
    throw new RazorpayValidationError("A valid payment ID is required.", 400);
  }

  const client = clientFactory({ keyId, keySecret });
  try {
    return await client.payments.fetch(paymentId);
  } catch (error) {
    throw normalizeProviderError(error, "Could not fetch payment details from Razorpay.");
  }
}

export function verifyRazorpaySignature({
  orderId,
  paymentId,
  signature,
  keySecret,
}) {
  if (
    typeof orderId !== "string" ||
    !orderId ||
    typeof paymentId !== "string" ||
    !paymentId ||
    typeof signature !== "string" ||
    !/^[a-f0-9]{64}$/i.test(signature) ||
    typeof keySecret !== "string" ||
    !keySecret
  ) {
    return false;
  }
  return verifyHmacSignature(
    Buffer.from(`${orderId}|${paymentId}`, "utf8"),
    signature,
    keySecret,
  );
}

export const verifyRazorpayPaymentSignature = verifyRazorpaySignature;
