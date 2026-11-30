const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

/**
 * Loads the official Razorpay Standard Checkout script once and resolves when window.Razorpay is ready.
 */
export async function loadRazorpay() {
  if (window.Razorpay) return true;
  const existingScript = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
  if (existingScript) {
    await new Promise((resolve, reject) => {
      existingScript.addEventListener("load", resolve, { once: true });
      existingScript.addEventListener("error", reject, { once: true });
    });
    return Boolean(window.Razorpay);
  }
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = resolve;
    script.onerror = reject;
    document.body.appendChild(script);
  });
  return Boolean(window.Razorpay);
}

/**
 * Opens the Razorpay Standard Checkout modal for an existing backend-created payment session.
 */
export async function openRazorpayCheckout({
  paymentSession,
  orderId,
  user,
  onSuccess,
  onDismiss,
  onFailure,
}) {
  const loaded = await loadRazorpay().catch(() => false);
  if (!loaded || !window.Razorpay) {
    throw new Error(
      "Razorpay Checkout could not be loaded. Your order is still pending; you can safely retry.",
    );
  }

  const key = paymentSession.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID;
  const isTestMode = paymentSession.paymentMode === "test" || key?.startsWith("rzp_test_");

  const checkout = new window.Razorpay({
    key,
    amount: paymentSession.amount,
    currency: paymentSession.currency || "INR",
    name: isTestMode ? "LEGENDS — MOVE BEYOND (TEST)" : "LEGENDS — MOVE BEYOND",
    description: `Order ${orderId.slice(-8).toUpperCase()}${isTestMode ? " · Test Mode" : ""}`,
    order_id: paymentSession.providerOrderId || paymentSession.order_id,
    prefill: {
      name: user?.fullName || "",
      email: user?.email || "",
      contact: user?.phone || "",
    },
    notes: {
      legendsOrderId: orderId,
      mode: isTestMode ? "test" : "live",
    },
    theme: { color: "#FF6700" },
    handler: onSuccess,
    modal: {
      ondismiss: onDismiss,
    },
  });

  if (onFailure) {
    checkout.on("payment.failed", onFailure);
  }

  checkout.open();
}
