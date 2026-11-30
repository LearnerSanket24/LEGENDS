import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config.js";
import { authenticate } from "../middleware/authenticate.js";
import User from "../models/User.js";
import { passwordSchema } from "../utils/passwordValidation.js";
import {
  buildEmailSenderConfig,
  createEmailVerificationSender,
  createPasswordResetSender,
  EmailDeliveryError,
  EmailProviderNotConfiguredError,
  hashPurposeOtp,
  verifyPurposeOtp,
} from "../services/emailVerification.js";

const router = Router();
const emailSchema = z.string().email().max(254).transform((email) => email.toLowerCase().trim());
const credentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});
const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254).optional(),
  email: z.string().trim().min(1).max(254).optional(),
  password: passwordSchema,
}).refine((data) => Boolean(data.identifier || data.email), {
  message: "Email or username is required.",
  path: ["email"],
});
const phoneSchema = z.string().transform((value) => value.replace(/[\s()-]/g, "")).transform((value) => {
  const normalized = value.startsWith("+91") ? value.slice(3) : value.startsWith("91") && value.length === 12 ? value.slice(2) : value;
  return normalized;
}).refine((value) => /^[6-9][0-9]{9}$/.test(value), "Enter a valid Indian mobile number.");
const otpCooldownMs = 60_000;
const otpExpiryMs = 5 * 60_000;
const otpIpLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 25,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many OTP attempts from this IP. Please try again shortly." },
});
const emailSenderConfig = buildEmailSenderConfig(config);
const sendEmailVerificationCode = createEmailVerificationSender(emailSenderConfig);
const sendPasswordResetCode = createPasswordResetSender(emailSenderConfig);

function createToken(user) {
  const userId = typeof user === "object" && user._id ? user._id.toString() : String(user);
  const tokenVersion = typeof user === "object" ? (user.tokenVersion ?? 0) : 0;
  return jwt.sign({ sub: userId, tv: tokenVersion }, config.jwtSecret, {
    expiresIn: "15m",
    issuer: "legends-store-api",
    audience: "legends-store-client",
  });
}

function accountPayload(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    emailVerified: user.emailVerified,
    emailVerifiedAt: user.emailVerifiedAt || null,
    fullName: user.fullName,
    username: user.username || null,
    role: user.role || "customer",
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    phoneVerifiedAt: user.phoneVerifiedAt || null,
    addresses: user.addresses || [],
  };
}

router.post("/register", async (request, response, next) => {
  try {
    const schema = credentialsSchema.extend({
      fullName: z.string().trim().min(2).max(100),
      phone: phoneSchema,
    });
    const input = schema.parse(request.body);
    if (await User.exists({ $or: [{ email: input.email }, { phone: input.phone }] })) {
      return response.status(409).json({ error: "An account with this email or phone number already exists." });
    }
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await User.create({
      email: input.email,
      emailVerified: false,
      emailVerifiedAt: null,
      fullName: input.fullName,
      role: "customer",
      phone: input.phone,
      phoneVerified: false,
      phoneVerifiedAt: null,
      passwordHash,
    });

    let otpSent = false;
    const code = String(randomInt(100000, 1000000));
    try {
      await sendEmailVerificationCode(user.email, code);
      user.emailOtpHash = hashPurposeOtp({
        purpose: "email-verify",
        subjectId: user._id,
        email: user.email,
        code,
        secret: config.jwtSecret,
      });
      user.emailOtpExpiresAt = new Date(Date.now() + otpExpiryMs);
      user.emailOtpAttempts = 0;
      user.emailOtpRequestedAt = new Date();
      await user.save();
      otpSent = true;
    } catch {
      // Allow user to retry sending OTP from Account page if SMTP is temporarily unreachable
    }

    return response.status(201).json({
      token: createToken(user),
      user: accountPayload(user),
      otpSent,
      message: otpSent
        ? `Account created! Enter the 6-digit verification code sent to ${user.email} (valid for 5 minutes).`
        : "Account created. Request an email verification code below to activate checkout.",
      expiresIn: 900,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ error: "An account with this email or phone number already exists." });
    }
    return next(error);
  }
});

router.post("/login", async (request, response, next) => {
  try {
    const { identifier, email, password } = loginSchema.parse(request.body);
    const rawIdentifier = (identifier || email || "").trim().toLowerCase();
    const query = rawIdentifier.includes("@")
      ? { email: emailSchema.parse(rawIdentifier) }
      : { username: rawIdentifier };
    const user = await User.findOne(query).select("+passwordHash");
    const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !passwordMatches) {
      return response.status(401).json({ error: "Credentials are incorrect." });
    }
    return response.json({ token: createToken(user), user: accountPayload(user), expiresIn: 900 });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", authenticate, async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id);
    return response.json({ user: accountPayload(user) });
  } catch (error) {
    return next(error);
  }
});

router.patch("/me", authenticate, async (request, response, next) => {
  try {
    const input = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: emailSchema,
      phone: phoneSchema,
    }).strict().parse(request.body);
    const user = await User.findById(request.user._id);
    if (input.email !== user.email) {
      if (await User.exists({ email: input.email, _id: { $ne: user._id } })) {
        return response.status(409).json({ error: "That email is already in use." });
      }
      user.email = input.email;
      user.emailVerified = false;
      user.emailVerifiedAt = null;
      user.emailOtpHash = undefined;
      user.emailOtpExpiresAt = undefined;
      user.emailOtpAttempts = 0;
    }
    if (input.phone !== user.phone) {
      if (await User.exists({ phone: input.phone, _id: { $ne: user._id } })) {
        return response.status(409).json({ error: "That phone number is already in use." });
      }
      user.phone = input.phone;
      user.phoneVerified = false;
      user.phoneVerifiedAt = null;
      user.phoneOtpRequestedAt = undefined;
      user.phoneOtpAttempts = 0;
    }
    user.fullName = input.fullName;
    await user.save();
    return response.json({ user: accountPayload(user) });
  } catch (error) {
    return next(error);
  }
});

router.post("/phone/request-otp", authenticate, async (request, response, next) => {
  try {
    if (!config.twilioAccountSid || !config.twilioAuthToken || !config.twilioVerifyServiceSid) {
      return response.status(503).json({
        error: "Phone verification is unavailable: configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID.",
      });
    }
    const input = z.object({ phone: phoneSchema }).parse(request.body);
    const user = await User.findById(request.user._id).select("+phoneOtpRequestedAt +phoneOtpAttempts");
    if (await User.exists({ phone: input.phone, _id: { $ne: user._id } })) {
      return response.status(409).json({ error: "That phone number is already in use." });
    }
    if (user.phone !== input.phone) {
      user.phone = input.phone;
      user.phoneVerified = false;
      user.phoneVerifiedAt = null;
      user.phoneOtpRequestedAt = undefined;
      user.phoneOtpAttempts = 0;
    }
    if (user.phoneVerified) return response.json({ message: "Phone number is already verified." });
    if (user.phoneOtpRequestedAt && Date.now() - user.phoneOtpRequestedAt.getTime() < otpCooldownMs) {
      return response.status(429).json({ error: "Wait 60 seconds before requesting another phone code." });
    }
    const credentials = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString("base64");
    const body = new URLSearchParams({ To: `+91${user.phone}`, Channel: "sms" });
    let result;
    try {
      result = await fetch(
        `https://verify.twilio.com/v2/Services/${config.twilioVerifyServiceSid}/Verifications`,
        {
          method: "POST",
          headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded" },
          body,
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      return response.status(502).json({ error: "The SMS provider could not start verification." });
    }
    if (!result.ok) {
      console.error("Twilio verification request failed:", result.status);
      return response.status(502).json({ error: "The SMS provider could not start verification." });
    }
    user.phoneOtpRequestedAt = new Date();
    user.phoneOtpAttempts = 0;
    await user.save();
    return response.json({ message: "Phone verification request accepted by the SMS provider." });
  } catch (error) {
    return next(error);
  }
});

router.post("/phone/verify-otp", authenticate, async (request, response, next) => {
  try {
    if (!config.twilioAccountSid || !config.twilioAuthToken || !config.twilioVerifyServiceSid) {
      return response.status(503).json({
        error: "Phone verification is unavailable: configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID.",
      });
    }
    const { code } = z.object({ code: z.string().regex(/^[0-9]{4,10}$/) }).parse(request.body);
    const user = await User.findById(request.user._id).select("+phoneOtpRequestedAt +phoneOtpAttempts");
    if (user.phoneVerified) {
      return response.json({ user: accountPayload(user), message: "Phone number is already verified." });
    }
    if (!user.phoneOtpRequestedAt || Date.now() - user.phoneOtpRequestedAt.getTime() >= otpExpiryMs) {
      return response.status(410).json({ error: "Phone verification code expired. Request a new one." });
    }
    if (user.phoneOtpAttempts >= 5) {
      return response.status(429).json({ error: "Too many incorrect codes. Request a new code later." });
    }
    const credentials = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString("base64");
    const body = new URLSearchParams({ To: `+91${user.phone}`, Code: code });
    let result;
    let verification;
    try {
      result = await fetch(
        `https://verify.twilio.com/v2/Services/${config.twilioVerifyServiceSid}/VerificationCheck`,
        {
          method: "POST",
          headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded" },
          body,
          signal: AbortSignal.timeout(10_000),
        },
      );
      verification = await result.json();
    } catch {
      return response.status(502).json({ error: "The SMS provider could not verify the code." });
    }
    if (!result.ok) {
      console.error("Twilio verification check failed:", result.status);
      return response.status(502).json({ error: "The SMS provider could not verify the code." });
    }
    if (verification.status !== "approved") {
      user.phoneOtpAttempts += 1;
      await user.save();
      return response.status(400).json({ error: "The phone verification code is incorrect or expired." });
    }
    user.phoneVerified = true;
    user.phoneVerifiedAt = new Date();
    user.phoneOtpRequestedAt = undefined;
    user.phoneOtpAttempts = 0;
    await user.save();
    return response.json({ user: accountPayload(user), message: "Phone number verified." });
  } catch (error) {
    return next(error);
  }
});

router.post("/email/request-verification", otpIpLimiter, authenticate, async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id).select(
      "+emailOtpHash +emailOtpExpiresAt +emailOtpAttempts +emailOtpRequestedAt",
    );
    if (user.emailVerified) return response.json({ message: "Email is already verified." });
    if (user.emailOtpRequestedAt && Date.now() - user.emailOtpRequestedAt.getTime() < otpCooldownMs) {
      return response.status(429).json({ error: "Wait 60 seconds before requesting another email code." });
    }
    const code = String(randomInt(100000, 1000000));
    try {
      await sendEmailVerificationCode(user.email, code);
    } catch (error) {
      if (error instanceof EmailProviderNotConfiguredError) {
        return response.status(503).json({ error: error.message });
      }
      if (error instanceof EmailDeliveryError) {
        return response.status(502).json({ error: error.message });
      }
      throw error;
    }
    user.emailOtpHash = hashPurposeOtp({
      purpose: "email-verify",
      subjectId: user._id,
      email: user.email,
      code,
      secret: config.jwtSecret,
    });
    user.emailOtpExpiresAt = new Date(Date.now() + otpExpiryMs);
    user.emailOtpAttempts = 0;
    user.emailOtpRequestedAt = new Date();
    await user.save();
    return response.json({ message: `Email verification code sent to ${user.email}. Valid for 5 minutes.` });
  } catch (error) {
    return next(error);
  }
});

router.post("/email/verify", otpIpLimiter, authenticate, async (request, response, next) => {
  try {
    const { code } = z.object({ code: z.string().regex(/^[0-9]{6}$/) }).parse(request.body);
    const user = await User.findById(request.user._id).select(
      "+emailOtpHash +emailOtpExpiresAt +emailOtpAttempts +emailOtpRequestedAt",
    );
    if (user.emailVerified) {
      return response.json({ user: accountPayload(user), message: "Email address is already verified." });
    }
    if (!user.emailOtpHash || !user.emailOtpExpiresAt || user.emailOtpExpiresAt.getTime() <= Date.now()) {
      return response.status(410).json({ error: "Email verification code expired. Request a new one." });
    }
    if (user.emailOtpAttempts >= 5) {
      return response.status(429).json({ error: "Too many incorrect codes. Request a new code later." });
    }
    const matchesHmac = verifyPurposeOtp({
      purpose: "email-verify",
      subjectId: user._id,
      email: user.email,
      code,
      expectedHash: user.emailOtpHash,
      secret: config.jwtSecret,
    });
    if (!matchesHmac) {
      user.emailOtpAttempts += 1;
      await user.save();
      return response.status(400).json({ error: "Email verification code is incorrect." });
    }
    user.emailVerified = true;
    user.emailVerifiedAt = new Date();
    user.emailOtpHash = undefined;
    user.emailOtpExpiresAt = undefined;
    user.emailOtpAttempts = 0;
    user.emailOtpRequestedAt = undefined;
    await user.save();
    return response.json({ user: accountPayload(user), message: "Email address verified." });
  } catch (error) {
    return next(error);
  }
});

router.get("/config", (_request, response) => {
  return response.json({
    googleClientId: config.googleClientId,
  });
});

async function verifyGoogleIdToken(idToken) {
  if (!config.googleClientId) {
    const error = new Error("Google authentication is not configured on the server. Configure GOOGLE_CLIENT_ID.");
    error.status = 503;
    throw error;
  }
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch {
    const error = new Error("Unable to reach Google authentication services.");
    error.status = 502;
    throw error;
  }
  if (!res.ok) {
    const error = new Error("Google ID token verification failed.");
    error.status = 401;
    throw error;
  }
  const payload = await res.json();
  if (payload.aud !== config.googleClientId) {
    const error = new Error("Google token audience mismatch.");
    error.status = 401;
    throw error;
  }
  if (payload.iss !== "accounts.google.com" && payload.iss !== "https://accounts.google.com") {
    const error = new Error("Invalid Google token issuer.");
    error.status = 401;
    throw error;
  }
  if (!payload.exp || Number(payload.exp) * 1000 <= Date.now()) {
    const error = new Error("Google token has expired.");
    error.status = 401;
    throw error;
  }
  if (!payload.email) {
    const error = new Error("Google token does not contain an email address.");
    error.status = 401;
    throw error;
  }
  const emailVerified = payload.email_verified === "true" || payload.email_verified === true;
  if (!emailVerified) {
    const error = new Error("Google account email address is not verified.");
    error.status = 401;
    throw error;
  }
  return {
    sub: payload.sub,
    email: payload.email.toLowerCase().trim(),
    name: payload.name || "Customer",
    emailVerified,
  };
}

router.post("/google", async (request, response, next) => {
  try {
    const { idToken } = z.object({ idToken: z.string().min(1) }).strict().parse(request.body);
    const googleUser = await verifyGoogleIdToken(idToken);

    let user = await User.findOne({ googleId: googleUser.sub });
    if (!user) {
      user = await User.findOne({ email: googleUser.email });
      if (user) {
        user.googleId = googleUser.sub;
        if (googleUser.emailVerified && !user.emailVerified) {
          user.emailVerified = true;
          user.emailVerifiedAt = new Date();
        }
        await user.save();
      } else {
        const randomPassword = randomBytes(24).toString("hex");
        const passwordHash = await bcrypt.hash(randomPassword, 12);
        try {
          user = await User.create({
            email: googleUser.email,
            fullName: googleUser.name,
            googleId: googleUser.sub,
            emailVerified: googleUser.emailVerified,
            emailVerifiedAt: googleUser.emailVerified ? new Date() : null,
            role: "customer",
            passwordHash,
          });
        } catch (createError) {
          if (createError?.code === 11000) {
            user = await User.findOne({
              $or: [{ googleId: googleUser.sub }, { email: googleUser.email }],
            });
          }
          if (!user) throw createError;
        }
      }
    }

    return response.json({
      token: createToken(user),
      user: accountPayload(user),
      message: "Authenticated with Google.",
      expiresIn: 900,
    });
  } catch (error) {
    if (error?.status && error.status >= 400 && error.status < 600) {
      return response.status(error.status).json({ error: error.message });
    }
    return next(error);
  }
});

router.post("/forgot-password/request", otpIpLimiter, async (request, response, next) => {
  try {
    const { email } = z.object({ email: emailSchema }).strict().parse(request.body);
    const user = await User.findOne({ email }).select(
      "+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetOtpRequestedAt +passwordResetTokenJti",
    );
    if (!user || !user.emailVerified) {
      return response.json({ message: "If a verified account exists with this email, a reset code was sent." });
    }

    if (
      user.passwordResetOtpRequestedAt &&
      Date.now() - user.passwordResetOtpRequestedAt.getTime() < otpCooldownMs
    ) {
      return response.status(429).json({ error: "Wait 60 seconds before requesting another reset code." });
    }

    const code = String(randomInt(100000, 1000000));
    try {
      await sendPasswordResetCode(user.email, code);
    } catch (error) {
      if (error instanceof EmailProviderNotConfiguredError) {
        return response.status(503).json({ error: error.message });
      }
      if (error?.message?.includes("Password recovery requires genuine customer email delivery")) {
        return response.status(403).json({ error: error.message });
      }
      if (error instanceof EmailDeliveryError) {
        return response.status(502).json({ error: error.message });
      }
      throw error;
    }

    user.passwordResetOtpHash = hashPurposeOtp({
      purpose: "password-reset",
      subjectId: user._id,
      email: user.email,
      code,
      secret: config.jwtSecret,
    });
    user.passwordResetOtpExpiresAt = new Date(Date.now() + otpExpiryMs);
    user.passwordResetOtpAttempts = 0;
    user.passwordResetOtpRequestedAt = new Date();
    user.passwordResetTokenJti = undefined;
    await user.save();

    return response.json({ message: "If a verified account exists with this email, a reset code was sent." });
  } catch (error) {
    return next(error);
  }
});

function verifyResetOtpCode(user, code) {
  if (
    verifyPurposeOtp({
      purpose: "password-reset",
      subjectId: user._id,
      email: user.email,
      code,
      expectedHash: user.passwordResetOtpHash,
      secret: config.jwtSecret,
    })
  ) {
    return true;
  }
  const legacySupplied = Buffer.from(createHash("sha256").update(code).digest("hex"), "hex");
  const expected = Buffer.from(user.passwordResetOtpHash, "hex");
  return legacySupplied.length === expected.length && timingSafeEqual(legacySupplied, expected);
}

router.post("/forgot-password/verify-otp", otpIpLimiter, async (request, response, next) => {
  try {
    const { email, code } = z.object({
      email: emailSchema,
      code: z.string().regex(/^[0-9]{6}$/),
    }).strict().parse(request.body);

    const user = await User.findOne({ email }).select(
      "+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetTokenJti",
    );
    if (
      !user ||
      !user.passwordResetOtpHash ||
      !user.passwordResetOtpExpiresAt ||
      user.passwordResetOtpExpiresAt.getTime() <= Date.now()
    ) {
      return response.status(410).json({ error: "Password reset code expired or invalid. Request a new one." });
    }
    if (user.passwordResetOtpAttempts >= 5) {
      return response.status(429).json({ error: "Too many incorrect attempts. Request a new code later." });
    }

    if (!verifyResetOtpCode(user, code)) {
      user.passwordResetOtpAttempts += 1;
      await user.save();
      return response.status(400).json({ error: "Password reset code is incorrect." });
    }

    const jti = randomUUID();
    user.passwordResetTokenJti = jti;
    user.passwordResetOtpHash = undefined;
    user.passwordResetOtpExpiresAt = undefined;
    user.passwordResetOtpAttempts = 0;
    await user.save();

    const resetToken = jwt.sign(
      { sub: user._id.toString(), jti, purpose: "password-reset" },
      config.jwtSecret,
      { expiresIn: "5m", issuer: "legends-store-api", audience: "legends-password-reset" },
    );

    return response.json({
      resetToken,
      expiresIn: 300,
      message: "Reset code verified. Enter your new password within 5 minutes.",
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/forgot-password/verify", otpIpLimiter, async (request, response, next) => {
  try {
    const input = z.object({
      email: emailSchema,
      code: z.string().regex(/^[0-9]{6}$/).optional(),
      resetToken: z.string().min(1).optional(),
      newPassword: passwordSchema,
    }).strict().refine((data) => Boolean(data.code || data.resetToken), {
      message: "A 6-digit verification code or reset token is required.",
    }).parse(request.body);

    const user = await User.findOne({ email: input.email }).select(
      "+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetOtpRequestedAt +passwordResetTokenJti",
    );

    if (input.resetToken) {
      let decoded;
      try {
        decoded = jwt.verify(input.resetToken, config.jwtSecret, {
          issuer: "legends-store-api",
          audience: "legends-password-reset",
        });
      } catch {
        return response.status(410).json({ error: "Password reset authorization expired or invalid. Request a new code." });
      }
      if (
        !user ||
        typeof decoded !== "object" ||
        decoded.sub !== user._id.toString() ||
        decoded.purpose !== "password-reset" ||
        !user.passwordResetTokenJti ||
        decoded.jti !== user.passwordResetTokenJti
      ) {
        return response.status(410).json({ error: "Password reset authorization has already been used or is invalid." });
      }
    } else {
      if (
        !user ||
        !user.passwordResetOtpHash ||
        !user.passwordResetOtpExpiresAt ||
        user.passwordResetOtpExpiresAt.getTime() <= Date.now()
      ) {
        return response.status(410).json({ error: "Password reset code expired or invalid. Request a new one." });
      }
      if (user.passwordResetOtpAttempts >= 5) {
        return response.status(429).json({ error: "Too many incorrect attempts. Request a new code later." });
      }
      if (!verifyResetOtpCode(user, input.code)) {
        user.passwordResetOtpAttempts += 1;
        await user.save();
        return response.status(400).json({ error: "Password reset code is incorrect." });
      }
    }

    user.passwordHash = await bcrypt.hash(input.newPassword, 12);
    user.passwordResetOtpHash = undefined;
    user.passwordResetOtpExpiresAt = undefined;
    user.passwordResetOtpAttempts = 0;
    user.passwordResetOtpRequestedAt = undefined;
    user.passwordResetTokenJti = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    return response.json({ message: "Password updated successfully. Existing sessions were signed out; please sign in with your new password." });
  } catch (error) {
    return next(error);
  }
});

export default router;
