import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import { openRazorpayCheckout } from "../utils/razorpayCheckout.js";

function formatPrice(amount) {
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function OrdersPage() {
  const { account } = useStore();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");
  const [payingOrderId, setPayingOrderId] = useState("");

  const fetchOrders = useCallback(async () => {
    if (!account.user) {
      setOrders([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { orders: result } = await account.request("/orders/mine");
      setOrders(result || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [account.request, account.user]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  async function handleRetryPayment(orderId) {
    if (payingOrderId) return;
    setPayingOrderId(orderId);
    setError("");
    setPaymentMessage("");
    try {
      const paymentSession = await account.request(`/orders/${orderId}/payment`, {
        method: "POST",
      });
      await openRazorpayCheckout({
        paymentSession,
        orderId,
        user: account.user,
        onSuccess: async (result) => {
          try {
            const verified = await account.request(`/orders/${orderId}/verify-payment`, {
              method: "POST",
              body: JSON.stringify(result),
            });
            const modeLabel = verified.order.paymentMode === "test" ? " (Test Mode)" : "";
            setPaymentMessage(
              `Payment confirmed${modeLabel} for Order ${orderId.slice(-8).toUpperCase()}.`,
            );
            await fetchOrders();
          } catch (verificationError) {
            setError(verificationError.message);
          } finally {
            setPayingOrderId("");
          }
        },
        onDismiss: () => {
          setPaymentMessage("Payment window closed. Order remains pending.");
          setPayingOrderId("");
        },
        onFailure: async (failure) => {
          const reason =
            failure?.error?.description || "Payment did not complete. You can retry anytime.";
          setError(reason);
          try {
            await account.request(`/orders/${orderId}/payment-failed`, {
              method: "POST",
              body: JSON.stringify({
                reason,
                code: failure?.error?.code,
                razorpay_order_id: failure?.error?.metadata?.order_id,
                razorpay_payment_id: failure?.error?.metadata?.payment_id,
              }),
            });
            await fetchOrders();
          } catch {
            // Preserve visible error
          } finally {
            setPayingOrderId("");
          }
        },
      });
    } catch (payError) {
      setError(payError.message);
      setPayingOrderId("");
    }
  }

  return (
    <div className="page-container section-wrap shop-page">
      <div className="shop-page__header">
        <div>
          <p className="eyebrow">LEGENDS / ORDER TRACKING</p>
          <h1>Your orders.</h1>
        </div>
        <div className="shop-page__header-actions">
          <Link className="button button--outline" to="/account">
            Account settings <span aria-hidden="true">↗</span>
          </Link>
          <Link className="product-card__link" to="/collection">
            Browse collection <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>

      {account.loading ? (
        <p role="status">Restoring your secure session…</p>
      ) : !account.user ? (
        <section className="checkout-auth-required checkout-auth-required--page">
          <h2>Sign in to view your orders</h2>
          <p>Order history is tied to your authenticated LEGENDS customer account.</p>
          <Link className="button button--primary" to="/account">
            Sign in or register <span aria-hidden="true">↗</span>
          </Link>
        </section>
      ) : loading ? (
        <p role="status">Loading your order history…</p>
      ) : (
        <>
          {error && (
            <p className="checkout-message checkout-message--error" role="alert">
              {error}
            </p>
          )}
          {paymentMessage && (
            <p className="checkout-message checkout-message--info" role="status">
              {paymentMessage}
            </p>
          )}
          {orders.length ? (
            <div className="orders-list">
              {orders.map((order) => (
                <article className="account-order orders-list__card" key={order._id}>
                  <header>
                    <strong>
                      Order {order._id.slice(-8).toUpperCase()}
                      {order.paymentMode === "test" && (
                        <span
                          style={{
                            marginLeft: "0.5rem",
                            padding: "0.1rem 0.45rem",
                            fontSize: "0.68rem",
                            borderRadius: "999px",
                            background: "rgba(255, 103, 0, 0.18)",
                            color: "#ff8533",
                            fontWeight: 700,
                          }}
                        >
                          TEST MODE
                        </span>
                      )}
                    </strong>
                    <span>{new Date(order.createdAt).toLocaleDateString("en-IN")}</span>
                  </header>
                  <div className="orders-list__items">
                    {order.items.map((item) => (
                      <Link
                        className="orders-list__item-link"
                        key={item._id || `${item.productSlug}-${item.size}`}
                        to={`/product/${item.productSlug}`}
                      >
                        {item.productName} · UK {item.size} × {item.quantity} (
                        {formatPrice(item.unitPriceInr * item.quantity)})
                      </Link>
                    ))}
                  </div>
                  <p>
                    Method: <strong>{order.paymentMethod}</strong>
                    {order.paymentChannel ? ` (${order.paymentChannel.toUpperCase()})` : ""} · Order:{" "}
                    <strong>{order.orderStatus}</strong> · Payment:{" "}
                    <strong>{order.paymentStatus}</strong> · Delivery:{" "}
                    <strong>{order.deliveryStatus}</strong>
                  </p>
                  <p>
                    Subtotal {formatPrice(order.subtotalInr)} · COD fee{" "}
                    {formatPrice(order.codFeeInr || 0)} · Online discount −
                    {formatPrice(order.onlineDiscountInr || 0)} ·{" "}
                    <strong>Total {formatPrice(order.totalInr)}</strong>
                  </p>
                  {(order.providerOrderId || order.providerPaymentId || order.paidAt) && (
                    <p style={{ fontSize: "0.82rem", color: "#a4b0b0" }}>
                      {order.providerOrderId && (
                        <>Razorpay Order: <code>{order.providerOrderId}</code></>
                      )}
                      {order.providerPaymentId && (
                        <> · Payment ID: <code>{order.providerPaymentId}</code></>
                      )}
                      {order.paidAt && (
                        <> · Paid on {new Date(order.paidAt).toLocaleString("en-IN")}</>
                      )}
                    </p>
                  )}
                  {order.paymentStatus === "failed" && order.paymentFailureReason && (
                    <p className="checkout-message checkout-message--error" style={{ margin: "0.25rem 0" }}>
                      Payment failure: {order.paymentFailureReason}
                    </p>
                  )}
                  <p>{order.shippingAddress?.address}</p>
                  {order.paymentMethod === "ONLINE" &&
                    order.orderStatus !== "cancelled" &&
                    order.paymentStatus !== "paid" && (
                      <div style={{ marginTop: "0.5rem" }}>
                        <button
                          className="button button--primary"
                          disabled={payingOrderId === order._id}
                          onClick={() => handleRetryPayment(order._id)}
                          type="button"
                        >
                          {payingOrderId === order._id
                            ? "Opening Razorpay…"
                            : order.paymentStatus === "failed"
                              ? "Retry online payment"
                              : "Complete online payment"}
                        </button>
                      </div>
                    )}
                </article>
              ))}
            </div>
          ) : !error ? (
            <div className="cart-empty cart-empty--page">
              <p>No orders yet.</p>
              <p>When you place an order through checkout, it will appear here.</p>
              <Link className="button button--primary" to="/collection">
                Explore the collection <span aria-hidden="true">↗</span>
              </Link>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export default OrdersPage;
