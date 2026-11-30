const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/**
 * Ensures Razorpay's official Checkout.js SDK is loaded in the browser.
 */
export async function loadRazorpay() {
  if (window.Razorpay) return true;
  const existingScript = document.querySelector(`script[src="${RAZORPAY_SCRIPT_SRC}"]`);
  if (existingScript) {
    await new Promise((resolve, reject) => {
      existingScript.addEventListener("load", resolve, { once: true });
      existingScript.addEventListener("error", reject, { once: true });
    });
    return Boolean(window.Razorpay);
  }
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = resolve;
    script.onerror = reject;
    document.body.appendChild(script);
  });
  return Boolean(window.Razorpay);
}

/**
 * Initiates a backend-created Razorpay order and opens the official Razorpay Checkout modal.
 */
export async function launchRazorpayOrderPayment({
  account,
  orderId,
  onBusyChange,
  onError,
  onMessage,
  onVerified,
  onFailedRecorded,
}) {
  const paymentSession = await account.request(`/orders/${orderId}/payment`, {
    method: "POST",
  });
  const loaded = await loadRazorpay().catch(() => false);
  if (!loaded || !window.Razorpay) {
    throw new Error(
      "Razorpay Checkout could not be loaded. Your order is still pending; you can safely retry.",
    );
  }

  const keyId = paymentSession.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID;
  const isTestMode =
    paymentSession.paymentMode === "test" ||
    (typeof keyId === "string" && keyId.startsWith("rzp_test_"));

  const checkout = new window.Razorpay({
    key: keyId,
    amount: paymentSession.amount,
    currency: paymentSession.currency,
    name: isTestMode ? "LEGENDS — MOVE BEYOND (TEST)" : "LEGENDS — MOVE BEYOND",
    description: `Order ${orderId.slice(-8).toUpperCase()}${isTestMode ? " · Test Mode" : ""}`,
    order_id: paymentSession.providerOrderId || paymentSession.order_id,
    prefill: {
      name: account.user?.fullName || "",
      email: account.user?.email || "",
      contact: account.user?.phone || "",
    },
    notes: {
      legendsOrderId: orderId,
      mode: isTestMode ? "test" : "live",
    },
    theme: { color: "#FF6700" },
    handler: async (result) => {
      onBusyChange?.(true);
      onError?.("");
      try {
        const verified = await account.request(`/orders/${orderId}/verify-payment`, {
          method: "POST",
          body: JSON.stringify(result),
        });
        await onVerified?.(verified);
      } catch (verificationError) {
        onError?.(
          `${verificationError.message} The order remains unpaid until trusted confirmation.`,
        );
      } finally {
        onBusyChange?.(false);
      }
    },
    modal: {
      ondismiss: () => {
        onBusyChange?.(false);
        onMessage?.(
          "Payment cancelled (window closed). Your order remains pending and can be retried anytime.",
        );
      },
    },
  });

  checkout.on("payment.failed", async (failure) => {
    const description =
      failure?.error?.description ||
      "Payment did not complete. The order remains pending and can be retried.";
    onError?.(description);
    try {
      const failedRes = await account.request(`/orders/${orderId}/payment-failed`, {
        method: "POST",
        body: JSON.stringify({
          reason: description,
          code: failure?.error?.code || failure?.error?.reason || "",
          razorpay_order_id: failure?.error?.metadata?.order_id || paymentSession.providerOrderId,
          razorpay_payment_id: failure?.error?.metadata?.payment_id || "",
        }),
      });
      if (failedRes?.order) {
        onFailedRecorded?.(failedRes.order);
      }
    } catch {
      // Keep UI failure message even if recording fails
    } finally {
      onBusyChange?.(false);
    }
  });

  checkout.open();
  return paymentSession;
}
