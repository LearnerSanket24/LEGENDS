import { createHmac, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import { Resend } from "resend";

export class EmailProviderNotConfiguredError extends Error {
  constructor(message = "Email service is unavailable: configure Gmail SMTP or Resend credentials.") {
    super(message);
    this.name = "EmailProviderNotConfiguredError";
  }
}

export class EmailDeliveryError extends Error {
  constructor(message = "The email provider could not send a verification code.") {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export function hashPurposeOtp({ purpose, subjectId, email = "", code, secret }) {
  return createHmac("sha256", String(secret))
    .update(`${purpose}:${String(subjectId)}:${String(email).toLowerCase().trim()}:${String(code)}`)
    .digest("hex");
}

export function verifyPurposeOtp({ purpose, subjectId, email = "", code, expectedHash, secret }) {
  if (!expectedHash || typeof code !== "string" || !secret) return false;
  const computedHex = hashPurposeOtp({ purpose, subjectId, email, code, secret });
  const supplied = Buffer.from(computedHex, "hex");
  let expected;
  try {
    expected = Buffer.from(expectedHash, "hex");
  } catch {
    return false;
  }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function isResendTestingRestriction(providerError) {
  const message = String(providerError?.message || "").toLowerCase();
  return (
    message.includes("testing emails") ||
    message.includes("verify a domain") ||
    message.includes("onboarding@resend.dev") ||
    message.includes("own email address")
  );
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildEmailSenderConfig(appConfig) {
  return {
    emailProvider: appConfig.emailProvider,
    brevoApiKey: appConfig.brevoApiKey,
    brevoSenderEmail: appConfig.brevoSenderEmail,
    smtpHost: appConfig.smtpHost,
    smtpPort: appConfig.smtpPort,
    smtpSecure: appConfig.smtpSecure,
    smtpUser: appConfig.smtpUser,
    smtpPass: appConfig.smtpPass,
    emailFromName: appConfig.emailFromName,
    apiKey: appConfig.resendApiKey,
    from: appConfig.emailFrom,
    testRecipient: appConfig.otpTestRecipient,
    isProduction: appConfig.isProduction,
  };
}

function resolveProvider({
  emailProvider,
  brevoApiKey,
  brevoSenderEmail,
  smtpUser,
  smtpPass,
  apiKey,
  from,
  clientFactory,
}) {
  const explicit = (emailProvider || "").toLowerCase();
  if (explicit === "brevo") {
    return brevoApiKey && (brevoSenderEmail || smtpUser) ? "brevo" : "unconfigured";
  }
  if (explicit === "gmail" || explicit === "smtp") {
    return smtpUser && smtpPass ? "smtp" : "unconfigured";
  }
  if (explicit === "resend") {
    return apiKey && from ? "resend" : "unconfigured";
  }
  if (clientFactory && apiKey && from) return "resend";
  if (brevoApiKey && (brevoSenderEmail || smtpUser)) return "brevo";
  if (smtpUser && smtpPass) return "smtp";
  if (apiKey && from) return "resend";
  return "unconfigured";
}

function createSmtpTransporter({
  smtpHost = "smtp.gmail.com",
  smtpPort = 465,
  smtpSecure = true,
  smtpUser,
  smtpPass,
  transporterFactory,
}) {
  if (transporterFactory) {
    return transporterFactory({ smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass });
  }
  return nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });
}

export async function verifyEmailTransport(options = {}) {
  const provider = resolveProvider(options);
  if (provider === "unconfigured") {
    throw new EmailProviderNotConfiguredError();
  }
  if (provider === "smtp") {
    const transporter = createSmtpTransporter(options);
    await transporter.verify();
    return { provider: "smtp", verified: true, user: options.smtpUser };
  }
  return { provider, verified: true };
}

function buildBrandedOtpHtml({ heading, intro, code, footerNote }) {
  return `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:auto;padding:32px 24px;background:#070D0D;color:#FFFFFF;border-top:4px solid #FF6700;border-radius:8px;">
    <div style="letter-spacing:4px;font-size:22px;font-weight:800;color:#FFFFFF;margin-bottom:4px;">LEGENDS</div>
    <div style="letter-spacing:6px;font-size:11px;color:#FF6700;margin-bottom:24px;">MOVE BEYOND</div>
    <h2 style="margin:0 0 12px;font-size:20px;color:#FFFFFF;">${escapeHtml(heading)}</h2>
    <p style="margin:0 0 20px;color:#CFD6D6;line-height:1.5;">${escapeHtml(intro)}</p>
    <div style="background:#151B1B;border:1px solid rgba(255,103,0,0.45);border-radius:8px;padding:18px;text-align:center;margin:20px 0;">
      <span style="font-size:30px;font-weight:800;letter-spacing:8px;color:#FF6700;">${escapeHtml(code)}</span>
    </div>
    <p style="color:#9AA5A5;font-size:13px;line-height:1.5;margin:16px 0 0;">${escapeHtml(footerNote)}</p>
    <hr style="border:none;border-top:1px solid #1E2727;margin:24px 0 14px;" />
    <p style="color:#6E7878;font-size:12px;margin:0;">&copy; ${new Date().getFullYear()} LEGENDS &mdash; MOVE BEYOND</p>
  </div>`;
}

async function dispatchEmail({
  provider,
  options,
  to,
  subject,
  text,
  html,
}) {
  if (provider === "brevo") {
    const senderEmail = options.brevoSenderEmail || options.smtpUser;
    const senderName = options.emailFromName || "LEGENDS";
    const fetchFn = options.fetchImpl || globalThis.fetch;
    const res = await fetchFn("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": options.brevoApiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      throw new EmailDeliveryError("The Brevo HTTPS email API could not deliver the message.");
    }
    const payload = typeof res.json === "function" ? await res.json().catch(() => ({})) : {};
    return { ok: true, messageId: payload?.messageId || null };
  }

  if (provider === "smtp") {
    const transporter = createSmtpTransporter(options);
    const fromName = options.emailFromName || "LEGENDS";
    const info = await transporter.sendMail({
      from: `"${fromName}" <${options.smtpUser}>`,
      to,
      subject,
      text,
      html,
    });
    return { ok: true, messageId: info?.messageId || null };
  }

  const client = options.clientFactory
    ? options.clientFactory(options.apiKey)
    : new Resend(options.apiKey);
  const result = await client.emails.send({
    from: options.from,
    to: [to],
    subject,
    text,
    html,
  });
  if (!result || result.error) {
    if (isResendTestingRestriction(result?.error)) {
      throw new EmailDeliveryError(
        "Resend rejected the testing sender or recipient. Set EMAIL_FROM=LEGENDS <onboarding@resend.dev> and OTP_TEST_RECIPIENT to your verified Resend account email.",
      );
    }
    throw new EmailDeliveryError();
  }
  return { ok: true, messageId: result?.data?.id || null };
}

export function createEmailVerificationSender(options = {}) {
  const {
    apiKey = "",
    from = "",
    testRecipient = "",
    isProduction = false,
  } = options;

  return async function sendEmailVerificationCode(email, code) {
    const provider = resolveProvider(options);
    if (provider === "unconfigured") {
      throw new EmailProviderNotConfiguredError(
        "Email verification is unavailable: configure Gmail SMTP (SMTP_USER/SMTP_PASS) or Resend credentials.",
      );
    }

    let recipient = email;
    let subject = "LEGENDS - Email Verification";
    let customerNotice = "";

    if (provider === "resend") {
      const usingTestingSender = from.toLowerCase().includes("onboarding@resend.dev");
      const fixedRecipient = !isProduction ? testRecipient.trim() : "";
      if (!isProduction && usingTestingSender && !fixedRecipient) {
        throw new EmailProviderNotConfiguredError(
          "Email verification testing mode requires OTP_TEST_RECIPIENT to be configured with your verified Resend account email.",
        );
      }
      recipient = fixedRecipient || email;
      if (fixedRecipient) {
        subject = `Verify LEGENDS email (${email})`;
        customerNotice = ` (Testing mode: requested for customer email ${email})`;
      }
    }

    const text = `Your LEGENDS verification code is ${code}.${customerNotice} It expires in 5 minutes. Never share your verification code with anyone.`;
    const html =
      provider === "resend" && !isProduction && testRecipient.trim() && from.toLowerCase().includes("onboarding@resend.dev")
        ? `<p>Your LEGENDS verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:6px">${escapeHtml(code)}</p><p><strong>Testing mode:</strong> Requested for pending customer email <code>${escapeHtml(email)}</code>.</p><p>It expires in 5 minutes. If you did not request this, ignore this email.</p>`
        : buildBrandedOtpHtml({
            heading: "Verify your email address",
            intro: "Welcome to LEGENDS! Enter the 6-digit verification code below to activate your account.",
            code,
            footerNote: "This code expires in 5 minutes. Never share your verification code with anyone.",
          });

    try {
      await dispatchEmail({ provider, options, to: recipient, subject, text, html });
    } catch (error) {
      if (error instanceof EmailDeliveryError || error instanceof EmailProviderNotConfiguredError) {
        throw error;
      }
      throw new EmailDeliveryError("The email provider could not send a verification code.");
    }
  };
}

export function createPasswordResetSender(options = {}) {
  const { from = "", testRecipient = "", isProduction = false } = options;

  return async function sendPasswordResetCode(email, code) {
    const provider = resolveProvider(options);
    if (provider === "unconfigured") {
      throw new EmailProviderNotConfiguredError();
    }

    if (provider === "resend") {
      const usingTestingSender = from.toLowerCase().includes("onboarding@resend.dev");
      const fixedRecipient = !isProduction ? testRecipient.trim() : "";
      if (!isProduction && usingTestingSender) {
        if (!fixedRecipient || email.toLowerCase() !== fixedRecipient.toLowerCase()) {
          throw new Error(
            "Password recovery requires genuine customer email delivery with a verified domain. In testing mode, reset codes are restricted to the verified test recipient.",
          );
        }
      }
    }

    const text = `Your LEGENDS password reset code is ${code}. It expires in 5 minutes. If you did not request this, ignore this email.`;
    const html = buildBrandedOtpHtml({
      heading: "Reset your password",
      intro: "We received a password recovery request for your LEGENDS account. Enter this 6-digit code to proceed:",
      code,
      footerNote: "This code expires in 5 minutes and works once. If you did not request a reset, ignore this email.",
    });

    try {
      await dispatchEmail({
        provider,
        options,
        to: email,
        subject: "LEGENDS - Password Reset Verification",
        text,
        html,
      });
    } catch (error) {
      if (error instanceof EmailDeliveryError || error instanceof EmailProviderNotConfiguredError) {
        throw error;
      }
      throw new EmailDeliveryError("The email provider could not send the password reset code.");
    }
  };
}

export function createDeliveryOtpSender(options = {}) {
  return async function sendDeliveryOtpEmail({ order, customerEmail, otp }) {
    const provider = resolveProvider(options);
    if (provider === "unconfigured") {
      return { sent: false, reason: "Email provider not configured." };
    }
    if (!customerEmail) {
      return { sent: false, reason: "Customer email address missing." };
    }

    const orderTag = order._id.toString().slice(-6).toUpperCase();
    const text = `Your LEGENDS order #${orderTag} is Out for Delivery! Share this 6-digit delivery OTP with the delivery agent at your doorstep: ${otp}.`;
    const html = buildBrandedOtpHtml({
      heading: `Order #${orderTag} is Out for Delivery`,
      intro: "Your sneakers are arriving soon. Share this 6-digit delivery verification code only with the assigned LEGENDS delivery agent when receiving your package:",
      code: otp,
      footerNote: "This delivery OTP is valid for 24 hours. Keep it private until the package reaches you.",
    });

    try {
      await dispatchEmail({
        provider,
        options,
        to: customerEmail,
        subject: `LEGENDS Delivery OTP for Order #${orderTag}`,
        text,
        html,
      });
      return { sent: true, sentAt: new Date() };
    } catch (err) {
      return { sent: false, reason: err?.message || "Failed to send delivery OTP email." };
    }
  };
}

export function createOrderNotificationSender(options = {}) {
  const { from = "", testRecipient = "", isProduction = false } = options;

  return async function sendOrderConfirmationEmail(order, customerEmail) {
    const provider = resolveProvider(options);
    if (provider === "unconfigured") {
      return { sent: false, reason: "Email provider not configured." };
    }

    if (provider === "resend") {
      const usingTestingSender = from.toLowerCase().includes("onboarding@resend.dev");
      if (!isProduction && usingTestingSender) {
        const isTestRecipient =
          testRecipient && customerEmail.toLowerCase() === testRecipient.toLowerCase();
        if (!isTestRecipient) {
          return {
            sent: false,
            reason:
              "Order confirmation email requires a verified custom sending domain (skipped in testing mode to protect customer privacy).",
          };
        }
      }
    }

    try {
      const itemsHtml = order.items
        .map(
          (item) => `<tr>
            <td style="padding:8px 0;border-bottom:1px solid #222;">${escapeHtml(item.productName)} (UK ${item.size})</td>
            <td style="padding:8px;border-bottom:1px solid #222;text-align:center;">${item.quantity}</td>
            <td style="padding:8px 0;border-bottom:1px solid #222;text-align:right;">₹${(item.unitPriceInr * item.quantity).toLocaleString("en-IN")}</td>
          </tr>`,
        )
        .join("");

      const addr = order.shippingAddress;
      const formattedAddr = [
        addr?.houseFlat,
        addr?.street,
        addr?.locality,
        addr?.city,
        addr?.state,
        addr?.postalCode,
      ]
        .filter(Boolean)
        .join(", ");

      const orderTag = order._id.toString().slice(-6).toUpperCase();
      const modeBadge = order.paymentMode === "test" ? " [TEST MODE]" : "";
      const text = `Your LEGENDS order #${orderTag} (${order._id}) is confirmed. Total: ₹${order.totalInr}. Payment: ${order.paymentMethod} (${order.paymentStatus})${modeBadge}. Shipping to: ${addr?.recipientName}, ${formattedAddr}.`;
      const html = `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:auto;padding:32px 24px;background:#070D0D;color:#FFFFFF;border-top:4px solid #FF6700;border-radius:8px;">
        <h1 style="color:#FF6700;margin:0 0 8px;font-size:24px;letter-spacing:2px;">LEGENDS — MOVE BEYOND</h1>
        <p style="color:#aaa;margin-top:0;">Order Confirmed · <strong>#${orderTag}</strong> <span style="font-size:12px;color:#777;">(${order._id})</span></p>
        <p>Thank you for your order! Here is your summary:</p>
        <table style="width:100%;margin:20px 0;border-collapse:collapse;color:#fff;">
          <thead>
            <tr style="border-bottom:2px solid #FF6700;text-align:left;color:#FF6700;font-size:12px;">
              <th style="padding:6px 0;">ITEM</th>
              <th style="padding:6px;text-align:center;">QTY</th>
              <th style="padding:6px 0;text-align:right;">PRICE</th>
            </tr>
          </thead>
          <tbody>${itemsHtml}</tbody>
        </table>
        <p style="text-align:right;font-size:18px;margin:16px 0;"><strong>Total: ₹${order.totalInr.toLocaleString("en-IN")}</strong></p>
        <hr style="border:none;border-top:1px solid #222;margin:24px 0;" />
        <p style="margin:4px 0;"><strong>Payment Method:</strong> ${escapeHtml(order.paymentMethod)} (${escapeHtml(order.paymentStatus)})${escapeHtml(modeBadge)}</p>
        ${order.providerPaymentId ? `<p style="margin:4px 0;"><strong>Transaction ID:</strong> <code>${escapeHtml(order.providerPaymentId)}</code></p>` : ""}
        ${order.expectedDeliveryDate ? `<p style="margin:4px 0;"><strong>Expected Delivery:</strong> ${new Date(order.expectedDeliveryDate).toLocaleDateString("en-IN")}</p>` : ""}
        <p style="margin:4px 0;"><strong>Shipping To:</strong> ${escapeHtml(addr?.recipientName)} (${escapeHtml(addr?.phone)})</p>
        <p style="margin:4px 0;color:#aaa;">${escapeHtml(formattedAddr)}</p>
      </div>`;

      await dispatchEmail({
        provider,
        options,
        to: customerEmail,
        subject: `LEGENDS Order Confirmation #${orderTag}`,
        text,
        html,
      });
      return { sent: true, sentAt: new Date() };
    } catch (err) {
      return { sent: false, reason: err?.message || "Email transmission failure." };
    }
  };
}
