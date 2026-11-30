import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AddressFields } from "../components/AccountDialog.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { openRazorpayCheckout } from "../utils/razorpayCheckout.js";

const emptyAddress = (user) => ({
  label: "Home",
  recipientName: user?.fullName || "",
  phone: user?.phone || "",
  houseFlat: "",
  street: "",
  locality: "",
  landmark: "",
  city: "",
  state: "",
  postalCode: "",
  latitude: null,
  longitude: null,
});

function formatPrice(amount) {
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function createIdempotencyKey(items) {
  const fingerprint = items
    .map((item) => `${item.product.id}:${item.size}:${item.quantity}`)
    .sort()
    .join("|");
  const storageKey = `legends-checkout-idempotency-v1:${encodeURIComponent(fingerprint)}`;
  try {
    const stored = sessionStorage.getItem(storageKey);
    if (stored) return { key: stored, storageKey };
    const created =
      globalThis.crypto?.randomUUID?.() ||
      `order-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(storageKey, created);
    return { key: created, storageKey };
  } catch {
    return {
      key:
        globalThis.crypto?.randomUUID?.() ||
        `order-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      storageKey,
    };
  }
}

function CheckoutPage() {
  const location = useLocation();
  const { account, buyNowItems, cartItems, clearBuyNow, completeCheckout } = useStore();

  const items = useMemo(() => {
    if (location.state?.mode === "cart") return cartItems;
    return buyNowItems?.length ? buyNowItems : cartItems;
  }, [buyNowItems, cartItems, location.state?.mode]);

  const idempotencyKey = useRef(null);
  const itemsSignature = useMemo(
    () =>
      items
        .map((item) => `${item.product.id}:${item.size}:${item.quantity}`)
        .sort()
        .join("|"),
    [items],
  );
  if (!idempotencyKey.current || idempotencyKey.current.signature !== itemsSignature) {
    idempotencyKey.current = {
      ...createIdempotencyKey(items),
      signature: itemsSignature,
    };
  }

  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [addressDraft, setAddressDraft] = useState(() => emptyAddress(account.user));
  const [usingNewAddress, setUsingNewAddress] = useState(false);
  const [saveAddress, setSaveAddress] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [createdOrder, setCreatedOrder] = useState(null);
  const [pendingOnlineOrderId, setPendingOnlineOrderId] = useState("");
  const [priceQuote, setPriceQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [quoteRefreshKey, setQuoteRefreshKey] = useState(0);

  const quoteItems = useMemo(
    () =>
      items.map(({ product, quantity: itemQuantity, size }) => ({
        productId: product.id,
        size: Number(size),
        quantity: itemQuantity,
      })),
    [items],
  );
  const quoteItemsSignature = JSON.stringify(quoteItems);
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const selectedAddress = account.addresses.find(
    (address) => address._id === selectedAddressId,
  );
  const activeQuote =
    priceQuote?.itemsSignature === quoteItemsSignature &&
    priceQuote.paymentMethod === paymentMethod
      ? priceQuote
      : null;
  const displayedPricing = createdOrder || activeQuote;

  useEffect(() => {
    if (selectedAddressId || !account.addresses.length) return;
    const initialAddress =
      account.addresses.find((address) => address.isDefault) || account.addresses[0];
    setSelectedAddressId(initialAddress._id);
  }, [account.addresses, selectedAddressId]);

  useEffect(() => {
    if (
      !items.length ||
      !account.isAuthenticated ||
      !account.user?.emailVerified ||
      createdOrder
    ) {
      setPriceQuote(null);
      setQuoteLoading(false);
      return undefined;
    }
    let active = true;
    setPriceQuote(null);
    setQuoteLoading(true);
    setQuoteError("");
    account
      .request("/orders/quote", {
        method: "POST",
        body: JSON.stringify({ items: quoteItems, paymentMethod }),
      })
      .then((result) => {
        if (active) setPriceQuote({ ...result, itemsSignature: quoteItemsSignature });
      })
      .catch((quoteRequestError) => {
        if (active) setQuoteError(quoteRequestError.message);
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    account.isAuthenticated,
    account.request,
    account.user?.emailVerified,
    createdOrder,
    items.length,
    paymentMethod,
    quoteItems,
    quoteItemsSignature,
    quoteRefreshKey,
  ]);

  useEffect(() => {
    setAddressDraft((current) => ({
      ...current,
      recipientName: current.recipientName || account.user?.fullName || "",
      phone: current.phone || account.user?.phone || "",
    }));
  }, [account.user]);

  async function populateLocation() {
    if (!navigator.geolocation) {
      setLocationError(
        "Location is unavailable in this browser. You can enter the address manually.",
      );
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const result = await account.request("/account/addresses/reverse-geocode", {
            method: "POST",
            body: JSON.stringify({
              latitude: coords.latitude,
              longitude: coords.longitude,
            }),
          });
          setAddressDraft((current) => ({ ...current, ...result.address }));
        } catch (requestError) {
          setLocationError(
            `${requestError.message} Enter the address manually if needed.`,
          );
        } finally {
          setLocating(false);
        }
      },
      (geoError) => {
        setLocationError(
          geoError.code === 1
            ? "Location permission was denied. You can enter the address manually."
            : geoError.code === 3
              ? "Location lookup timed out. Try again or enter the address manually."
              : "Current location is unavailable. You can enter the address manually.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function createOrder(addressId) {
    const orderItems = items.map(({ product, quantity: itemQuantity, size }) => ({
      productId: product.id,
      size: Number(size),
      quantity: itemQuantity,
    }));
    return account.request("/orders", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey.current.key },
      body: JSON.stringify({
        items: orderItems,
        paymentMethod,
        quoteToken: activeQuote?.quoteToken,
        ...(addressId ? { addressId } : { shippingAddress: addressDraft }),
      }),
    });
  }

  async function prepareAddress() {
    if (selectedAddress && !usingNewAddress) return selectedAddress._id;
    if (saveAddress) {
      const { address } = await account.updateAddresses("/account/addresses", "POST", {
        ...addressDraft,
        isDefault: account.addresses.length === 0,
      });
      setSelectedAddressId(address._id);
      setUsingNewAddress(false);
      return address._id;
    }
    return "";
  }

  async function startOnlinePayment(orderId) {
    const paymentSession = await account.request(`/orders/${orderId}/payment`, {
      method: "POST",
    });
    await openRazorpayCheckout({
      paymentSession,
      orderId,
      user: account.user,
      onSuccess: async (result) => {
        setBusy(true);
        setError("");
        try {
          const verified = await account.request(`/orders/${orderId}/verify-payment`, {
            method: "POST",
            body: JSON.stringify(result),
          });
          setCreatedOrder(verified.order);
          const modeLabel = verified.order.paymentMode === "test" ? " (Test Mode)" : "";
          setMessage(
            `Payment confirmed${modeLabel}. Payment ID: ${verified.order.providerPaymentId || result.razorpay_payment_id}`,
          );
          completeCheckout(items);
          sessionStorage.removeItem(idempotencyKey.current.storageKey);
          await account.refresh();
        } catch (verificationError) {
          setError(
            `${verificationError.message} The order remains unpaid until trusted confirmation.`,
          );
        } finally {
          setBusy(false);
        }
      },
      onDismiss: () =>
        setMessage(
          "Payment window closed. Your order remains pending; you can safely retry anytime.",
        ),
      onFailure: async (failure) => {
        const reason =
          failure?.error?.description ||
          "Payment did not complete. The order remains pending and can be retried.";
        setError(reason);
        try {
          const recorded = await account.request(`/orders/${orderId}/payment-failed`, {
            method: "POST",
            body: JSON.stringify({
              reason,
              code: failure?.error?.code,
              razorpay_order_id: failure?.error?.metadata?.order_id,
              razorpay_payment_id: failure?.error?.metadata?.payment_id,
            }),
          });
          if (recorded?.order) setCreatedOrder(recorded.order);
        } catch {
          // Keep checkout UI error visible even if failure-logging request fails
        }
      },
    });
  }

  async function retryOnlinePayment() {
    if (!pendingOnlineOrderId || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await startOnlinePayment(pendingOnlineOrderId);
    } catch (retryError) {
      setError(retryError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!account.isAuthenticated) {
      setError("Sign in to your account before placing an order.");
      return;
    }
    if (!account.user.emailVerified) {
      setError("Verify your account email address before placing an order.");
      return;
    }
    if (!activeQuote && !createdOrder) {
      setError(
        quoteError ||
          "Confirming current catalog prices. Please wait before placing your order.",
      );
      return;
    }
    if (!items.length) {
      setError("Your cart is empty. Return to the collection to choose a pair.");
      return;
    }
    if (!selectedAddress && !usingNewAddress) {
      setError("Select a saved address or choose Add New Address.");
      return;
    }
    if (usingNewAddress && !event.currentTarget.reportValidity()) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const addressId = await prepareAddress();
      const result =
        pendingOnlineOrderId && paymentMethod === "ONLINE"
          ? { order: createdOrder || { id: pendingOnlineOrderId } }
          : await createOrder(addressId);
      const order = result.order;
      if (paymentMethod === "COD") {
        setCreatedOrder(order);
        setMessage(
          `COD order ${order.id.slice(-8).toUpperCase()} placed. Pay ${formatPrice(order.totalInr)} when it arrives. Payment is still pending.`,
        );
        completeCheckout(items);
        sessionStorage.removeItem(idempotencyKey.current.storageKey);
        await account.refresh();
        return;
      }
      setPendingOnlineOrderId(order.id);
      if (!createdOrder) setCreatedOrder(order);
      await startOnlinePayment(order.id);
    } catch (submitError) {
      setError(submitError.message);
      if (
        submitError.status === 409 &&
        submitError.message.toLowerCase().includes("quote")
      ) {
        setPriceQuote(null);
        setQuoteError("");
        setQuoteRefreshKey((current) => current + 1);
        setMessage(
          "The catalog price changed. Review the refreshed server total before confirming again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const addressSummary =
    selectedAddress && !usingNewAddress
      ? `${selectedAddress.recipientName}, ${[selectedAddress.houseFlat, selectedAddress.street, selectedAddress.locality, selectedAddress.city, selectedAddress.state, selectedAddress.postalCode].filter(Boolean).join(", ")} · ${selectedAddress.phone}`
      : usingNewAddress
        ? `${addressDraft.recipientName || "New recipient"} · ${[addressDraft.houseFlat, addressDraft.street, addressDraft.locality, addressDraft.city, addressDraft.state, addressDraft.postalCode].filter(Boolean).join(", ")}`
        : "No address selected";

  return (
    <div className="page-container section-wrap shop-page">
      <div className="shop-page__header">
        <div>
          <p className="eyebrow">LEGENDS / SECURE CHECKOUT</p>
          <h1>Almost there.</h1>
          <p className="shop-page__subtitle">
            Confirm your delivery address and preferred way to pay.
          </p>
        </div>
        <div className="shop-page__header-actions">
          {buyNowItems?.length && cartItems.length > buyNowItems.length && !createdOrder && (
            <button className="account-text-button" onClick={clearBuyNow} type="button">
              Switch to full cart ({cartItems.length} items)
            </button>
          )}
          <Link className="product-card__link" to="/cart">
            Back to bag <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>

      {!items.length && !createdOrder ? (
        <div className="cart-empty cart-empty--page">
          <p>Nothing in checkout.</p>
          <p>Choose a sneaker size in the collection before proceeding to checkout.</p>
          <Link className="button button--primary" to="/collection">
            Explore the collection <span aria-hidden="true">↗</span>
          </Link>
        </div>
      ) : !account.user ? (
        <section className="checkout-auth-required checkout-auth-required--page">
          <h2>Sign in to continue</h2>
          <p>
            Order placement requires a verified customer account and saved or confirmed delivery address.
          </p>
          <Link className="button button--primary" to="/account">
            Open account <span aria-hidden="true">↗</span>
          </Link>
        </section>
      ) : (
        <form className="checkout-grid checkout-grid--page" onSubmit={submit}>
          <div className="checkout-form">
            <fieldset className="checkout-address-step" disabled={Boolean(createdOrder)}>
              <h2>Delivery address</h2>
              <p className="checkout-address-step__verified">
                Account contacts · {account.user.email} (
                {account.user.emailVerified ? "verified" : "not verified"}) ·{" "}
                {account.user.phone} (
                {account.user.phoneVerified ? "verified" : "not verified"})
              </p>
              {account.addresses.map((address) => (
                <label
                  className={`checkout-address-option${selectedAddressId === address._id && !usingNewAddress ? " checkout-address-option--selected" : ""}`}
                  key={address._id}
                >
                  <input
                    checked={selectedAddressId === address._id && !usingNewAddress}
                    name="delivery-address"
                    onChange={() => {
                      setSelectedAddressId(address._id);
                      setUsingNewAddress(false);
                    }}
                    type="radio"
                  />
                  <span>
                    <strong>
                      {address.recipientName} · {address.label}
                    </strong>
                    {address.isDefault && <em>Default</em>}
                    <small>
                      {[
                        address.houseFlat,
                        address.street,
                        address.locality,
                        address.city,
                        address.state,
                        address.postalCode,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </small>
                    <small>{address.phone}</small>
                  </span>
                </label>
              ))}
              <label
                className={`checkout-address-option${usingNewAddress ? " checkout-address-option--selected" : ""}`}
              >
                <input
                  checked={usingNewAddress}
                  name="delivery-address"
                  onChange={() => setUsingNewAddress(true)}
                  type="radio"
                />
                <span>
                  <strong>Add New Address</strong>
                  <small>Enter and confirm an address for this order.</small>
                </span>
              </label>
              {usingNewAddress && !createdOrder && (
                <>
                  <AddressFields
                    value={addressDraft}
                    onChange={setAddressDraft}
                    onLocate={populateLocation}
                    locating={locating}
                    locationError={locationError}
                  />
                  <label className="account-checkbox">
                    <input
                      checked={saveAddress}
                      onChange={(event) => setSaveAddress(event.target.checked)}
                      type="checkbox"
                    />{" "}
                    Save this address to my account
                  </label>
                </>
              )}
            </fieldset>

            <fieldset className="payment-methods" disabled={Boolean(createdOrder)}>
              <legend>Choose payment method</legend>
              <label
                className={`payment-method${paymentMethod === "COD" ? " payment-method--selected" : ""}`}
              >
                <input
                  checked={paymentMethod === "COD"}
                  name="payment-method"
                  onChange={() => setPaymentMethod("COD")}
                  type="radio"
                />
                <span>
                  <strong>Cash on Delivery</strong>
                  <small>Pay when your order arrives. Additional fee: ₹40.</small>
                </span>
              </label>
              <label
                className={`payment-method${paymentMethod === "ONLINE" ? " payment-method--selected" : ""}`}
              >
                <input
                  checked={paymentMethod === "ONLINE"}
                  name="payment-method"
                  onChange={() => setPaymentMethod("ONLINE")}
                  type="radio"
                />
                <span>
                  <strong>Online Payment</strong>
                  <small>
                    Pay securely through Razorpay. Save ₹30 on orders above ₹100.
                  </small>
                </span>
              </label>
            </fieldset>

            {quoteLoading && !createdOrder && (
              <p className="checkout-payment-note" role="status">
                Confirming current prices and availability with LEGENDS…
              </p>
            )}
            {quoteError && !createdOrder && (
              <p className="checkout-message checkout-message--error" role="alert">
                {quoteError}
              </p>
            )}
            {error && (
              <p className="checkout-message checkout-message--error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="checkout-message checkout-message--info" role="status">
                {message}
              </p>
            )}

            {!createdOrder && (
              <button
                className="button button--primary checkout-place-order"
                disabled={
                  busy ||
                  quoteLoading ||
                  !activeQuote ||
                  !account.user.emailVerified
                }
                type="submit"
              >
                {busy
                  ? "Preparing secure order…"
                  : paymentMethod === "COD"
                    ? "Place COD order"
                    : "Continue to secure payment"}
              </button>
            )}

            {createdOrder &&
              paymentMethod === "ONLINE" &&
              createdOrder.paymentStatus !== "paid" && (
                <button
                  className="button button--primary checkout-place-order"
                  disabled={busy}
                  onClick={retryOnlinePayment}
                  type="button"
                >
                  {busy ? "Preparing payment…" : "Retry online payment"}
                </button>
              )}

            {createdOrder && createdOrder.paymentStatus === "paid" && (
              <div className="checkout-payment-note" role="status">
                <strong>
                  Payment Verified{createdOrder.paymentMode === "test" ? " (Razorpay Test Mode)" : ""}
                </strong>
                {createdOrder.providerPaymentId && <> · Payment ID: <code>{createdOrder.providerPaymentId}</code></>}
                {createdOrder.paymentChannel && <> · Via: {createdOrder.paymentChannel.toUpperCase()}</>}
                {createdOrder.paidAt && <> · Paid on {new Date(createdOrder.paidAt).toLocaleString("en-IN")}</>}
              </div>
            )}

            {createdOrder && (
              <div className="checkout-post-actions">
                <Link className="button button--primary" to="/orders">
                  View order history <span aria-hidden="true">↗</span>
                </Link>
                <Link className="button button--outline" to="/collection">
                  Continue shopping <span aria-hidden="true">↗</span>
                </Link>
              </div>
            )}

            {!account.user.emailVerified && (
              <p className="checkout-payment-note">
                Verify your email in{" "}
                <Link className="inline-accent-link" to="/account">
                  Account
                </Link>{" "}
                before placing an order.
              </p>
            )}
          </div>

          <aside className="checkout-summary" aria-label="Order summary">
            <h2>Order summary</h2>
            <p className="checkout-summary__count">
              {quantity} item{quantity === 1 ? "" : "s"}
            </p>
            <ul>
              {createdOrder?.items || activeQuote?.items
                ? (createdOrder?.items || activeQuote.items).map((item) => (
                    <li key={item._id || `${item.productSlug}-${item.size}`}>
                      <span>
                        {item.productName} · UK {item.size} × {item.quantity}
                      </span>
                      <strong>
                        {formatPrice(item.unitPriceInr * item.quantity)}
                      </strong>
                    </li>
                  ))
                : items.map((item) => (
                    <li key={`${item.product.id}-${item.size}`}>
                      <span>
                        {item.product.name} · UK {item.size} × {item.quantity}
                      </span>
                      <strong>—</strong>
                    </li>
                  ))}
            </ul>
            <p>
              <span>Items subtotal</span>
              <strong>
                {displayedPricing ? formatPrice(displayedPricing.subtotalInr) : "—"}
              </strong>
            </p>
            {paymentMethod === "COD" && (
              <p>
                <span>COD fee</span>
                <strong>
                  {displayedPricing ? formatPrice(displayedPricing.codFeeInr) : "—"}
                </strong>
              </p>
            )}
            {paymentMethod === "ONLINE" && (
              <p>
                <span>Online payment discount</span>
                <strong>
                  {displayedPricing
                    ? `−${formatPrice(displayedPricing.onlineDiscountInr)}`
                    : "—"}
                </strong>
              </p>
            )}
            <p className="checkout-summary__total">
              <span>Final payable amount</span>
              <strong>
                {displayedPricing ? formatPrice(displayedPricing.totalInr) : "—"}
              </strong>
            </p>
            <div className="checkout-delivery-summary">
              <strong>
                Delivering to ·{" "}
                {createdOrder?.shippingAddress?.label ||
                  (usingNewAddress
                    ? "New address"
                    : selectedAddress?.label || "Choose an address")}
              </strong>
              <p>
                {createdOrder?.shippingAddress
                  ? `${createdOrder.shippingAddress.recipientName}, ${createdOrder.shippingAddress.address} · ${createdOrder.shippingAddress.phone}`
                  : addressSummary}
              </p>
            </div>
            <p className="checkout-summary__notice">
              {paymentMethod === "COD"
                ? "Payment stays pending until cash is collected by an authorized delivery workflow."
                : "Online payment is confirmed only after the backend verifies the provider signature and captured amount."}
            </p>
          </aside>
        </form>
      )}
    </div>
  );
}

export default CheckoutPage;
