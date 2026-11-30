import assert from "node:assert/strict";
import test from "node:test";
import {
  buildEmailSenderConfig,
  createEmailVerificationSender,
  EmailDeliveryError,
  EmailProviderNotConfiguredError,
} from "./emailVerification.js";

test("refuses to send when provider settings are missing", async () => {
  const send = createEmailVerificationSender({ apiKey: "", from: "" });
  await assert.rejects(send("customer@example.com", "123456"), EmailProviderNotConfiguredError);
});

test("sends the verification code through the configured Resend client", async () => {
  let sentMessage;
  const send = createEmailVerificationSender({
    apiKey: "test-key",
    from: "LEGENDS <verify@example.com>",
    clientFactory: () => ({
      emails: {
        send: async (message) => {
          sentMessage = message;
          return { data: { id: "email-id" }, error: null };
        },
      },
    }),
  });

  await send("customer@example.com", "123456");

  assert.equal(sentMessage.from, "LEGENDS <verify@example.com>");
  assert.deepEqual(sentMessage.to, ["customer@example.com"]);
  assert.match(sentMessage.text, /123456/);
  assert.match(sentMessage.html, /123456/);
});

test("reports provider rejection and network failures without provider details", async () => {
  const rejectedSend = createEmailVerificationSender({
    apiKey: "test-key",
    from: "verify@example.com",
    clientFactory: () => ({
      emails: { send: async () => ({ data: null, error: { message: "private provider detail" } }) },
    }),
  });
  const networkFailedSend = createEmailVerificationSender({
    apiKey: "test-key",
    from: "verify@example.com",
    clientFactory: () => ({
      emails: { send: async () => { throw new Error("private provider detail"); } },
    }),
  });
  const initializationFailedSend = createEmailVerificationSender({
    apiKey: "test-key",
    from: "verify@example.com",
    clientFactory: () => { throw new Error("private provider detail"); },
  });

  await assert.rejects(rejectedSend("customer@example.com", "123456"), (error) => {
    assert.ok(error instanceof EmailDeliveryError);
    assert.equal(error.message, "The email provider could not send a verification code.");
    assert.equal(error.message.includes("private provider detail"), false);
    return true;
  });
  await assert.rejects(networkFailedSend("customer@example.com", "123456"), EmailDeliveryError);
  await assert.rejects(initializationFailedSend("customer@example.com", "123456"), EmailDeliveryError);
});

test("routes OTP to OTP_TEST_RECIPIENT instead of customer email in non-production", async () => {
  let sentMessage;
  const send = createEmailVerificationSender({
    apiKey: "test-key",
    from: "LEGENDS <onboarding@resend.dev>",
    testRecipient: "admin-test@example.com",
    isProduction: false,
    clientFactory: () => ({
      emails: {
        send: async (message) => {
          sentMessage = message;
          return { data: { id: "email-id" }, error: null };
        },
      },
    }),
  });

  await send("customer-a@example.com", "654321");

  assert.deepEqual(sentMessage.to, ["admin-test@example.com"]);
  assert.equal(sentMessage.to.includes("customer-a@example.com"), false);
  assert.match(sentMessage.subject, /customer-a@example\.com/);
  assert.match(sentMessage.text, /654321/);
});

test("requires OTP_TEST_RECIPIENT when using onboarding@resend.dev outside production", async () => {
  const send = createEmailVerificationSender({
    apiKey: "test-key",
    from: "LEGENDS <onboarding@resend.dev>",
    testRecipient: "",
    isProduction: false,
  });

  await assert.rejects(send("customer@example.com", "123456"), EmailProviderNotConfiguredError);
});

test("ignores testRecipient in production mode", async () => {
  let sentMessage;
  const send = createEmailVerificationSender({
    apiKey: "test-key",
    from: "LEGENDS <verify@legends.example>",
    testRecipient: "admin-test@example.com",
    isProduction: true,
    clientFactory: () => ({
      emails: {
        send: async (message) => {
          sentMessage = message;
          return { data: { id: "email-id" }, error: null };
        },
      },
    }),
  });

  await send("real-customer@example.com", "112233");

  assert.deepEqual(sentMessage.to, ["real-customer@example.com"]);
});

test("returns helpful configuration error when Resend rejects testing sender or recipient", async () => {
  const send = createEmailVerificationSender({
    apiKey: "test-key",
    from: "LEGENDS <onboarding@resend.dev>",
    testRecipient: "wrong@example.com",
    isProduction: false,
    clientFactory: () => ({
      emails: {
        send: async () => ({
          data: null,
          error: { message: "You can only send testing emails to your own email address." },
        }),
      },
    }),
  });

  await assert.rejects(send("customer@example.com", "123456"), (error) => {
    assert.ok(error instanceof EmailDeliveryError);
    assert.match(error.message, /OTP_TEST_RECIPIENT/);
    assert.match(error.message, /onboarding@resend\.dev/);
    return true;
  });
});

test("sends OTP emails via Brevo HTTPS API when EMAIL_PROVIDER=brevo", async () => {
  let capturedUrl = "";
  let capturedOptions = null;

  const send = createEmailVerificationSender({
    emailProvider: "brevo",
    brevoApiKey: "xkeysib-test-key",
    brevoSenderEmail: "sender@example.com",
    emailFromName: "LEGENDS",
    fetchImpl: async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: "<msg-123@brevo>" }),
      };
    },
  });

  await send("customer@example.com", "654321");

  assert.equal(capturedUrl, "https://api.brevo.com/v3/smtp/email");
  assert.equal(capturedOptions.method, "POST");
  assert.equal(capturedOptions.headers["api-key"], "xkeysib-test-key");
  const parsedBody = JSON.parse(capturedOptions.body);
  assert.equal(parsedBody.sender.email, "sender@example.com");
  assert.deepEqual(parsedBody.to, [{ email: "customer@example.com" }]);
  assert.match(parsedBody.textContent, /654321/);
});

test("throws EmailDeliveryError when Brevo HTTPS API rejects a request", async () => {
  const send = createEmailVerificationSender({
    emailProvider: "brevo",
    brevoApiKey: "xkeysib-test-key",
    brevoSenderEmail: "sender@example.com",
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: "Key not found" }),
    }),
  });

  await assert.rejects(send("customer@example.com", "654321"), (error) => {
    assert.ok(error instanceof EmailDeliveryError);
    assert.match(error.message, /The Brevo HTTPS email API could not deliver the message\./);
    return true;
  });
});

test("buildEmailSenderConfig forwards Brevo and Resend deployment settings", () => {
  const mapped = buildEmailSenderConfig({
    emailProvider: "brevo",
    brevoApiKey: "xkeysib-123",
    brevoSenderEmail: "alerts@example.com",
    resendApiKey: "re_123",
    emailFrom: "LEGENDS <alerts@example.com>",
    isProduction: true,
  });

  assert.equal(mapped.emailProvider, "brevo");
  assert.equal(mapped.brevoApiKey, "xkeysib-123");
  assert.equal(mapped.brevoSenderEmail, "alerts@example.com");
  assert.equal(mapped.isProduction, true);
});
