import { useCallback, useEffect, useState } from "react";
import { useStore } from "../context/StoreContext.jsx";

const DELIVERY_STATUSES = [
  { value: "all", label: "All Delivery Statuses" },
  { value: "processing", label: "Processing" },
  { value: "confirmed", label: "Confirmed" },
  { value: "shipped", label: "Shipped" },
  { value: "in_transit", label: "In Transit" },
  { value: "out_for_delivery", label: "Out for Delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "delivery_failed", label: "Delivery Failed" },
];

const PAYMENT_STATUSES = [
  { value: "all", label: "All Payment Statuses" },
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

export default function AdminOrdersPage() {
  const { account, showToast } = useStore();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deliveryFilter, setDeliveryFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");

  const [deliveryAgents, setDeliveryAgents] = useState([]);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [newAgent, setNewAgent] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [agentError, setAgentError] = useState("");

  const [editingOrderId, setEditingOrderId] = useState("");
  const [statusDrafts, setStatusDrafts] = useState({});
  const [savingOrderId, setSavingOrderId] = useState("");

  const fetchDeliveryAgents = useCallback(async () => {
    try {
      const res = await account.request("/admin/delivery-agents");
      setDeliveryAgents(res.deliveryAgents || []);
    } catch {
      // Ignored
    }
  }, [account]);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (deliveryFilter !== "all") params.set("status", deliveryFilter);
      if (paymentFilter !== "all") params.set("paymentStatus", paymentFilter);
      params.set("limit", "50");

      const query = params.toString() ? `?${params.toString()}` : "";
      const data = await account.request(`/admin/orders${query}`);
      setOrders(data.orders || []);

      const initialDrafts = {};
      (data.orders || []).forEach((order) => {
        initialDrafts[order.id] = {
          deliveryStatus: order.deliveryStatus || "processing",
          expectedDeliveryDate: order.expectedDeliveryDate ? order.expectedDeliveryDate.slice(0, 10) : "",
          assignedAgentId: order.assignedAgentId || "",
        };
      });
      setStatusDrafts(initialDrafts);
    } catch (err) {
      setError(err.message || "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [account, search, deliveryFilter, paymentFilter]);

  useEffect(() => {
    fetchOrders();
    fetchDeliveryAgents();
  }, [fetchOrders, fetchDeliveryAgents]);

  async function handleUpdateOrder(orderId) {
    const draft = statusDrafts[orderId];
    if (!draft) return;

    setSavingOrderId(orderId);
    try {
      const payload = {
        deliveryStatus: draft.deliveryStatus,
        expectedDeliveryDate: draft.expectedDeliveryDate || null,
        assignedAgentId: draft.assignedAgentId || null,
      };

      const result = await account.request(`/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      showToast?.("Order delivery details updated.");
      setOrders((prev) =>
        prev.map((ord) => (ord.id === orderId ? { ...ord, ...result.order } : ord)),
      );
      setEditingOrderId("");
    } catch (err) {
      alert(err.message || "Failed to update order.");
    } finally {
      setSavingOrderId("");
    }
  }

  async function handleCollectCod(orderId) {
    if (!window.confirm("Confirm that cash has been collected for this COD order?")) return;
    setSavingOrderId(orderId);
    try {
      const result = await account.request(`/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ collectCod: true }),
      });
      showToast?.("Cash collected. Order marked as Paid.");
      setOrders((prev) =>
        prev.map((ord) => (ord.id === orderId ? { ...ord, ...result.order } : ord)),
      );
    } catch (err) {
      alert(err.message || "Failed to collect COD payment.");
    } finally {
      setSavingOrderId("");
    }
  }

  async function handleCreateAgent(e) {
    e.preventDefault();
    setCreatingAgent(true);
    setAgentError("");
    try {
      const res = await account.request("/admin/delivery-agents", {
        method: "POST",
        body: JSON.stringify(newAgent),
      });
      showToast?.("Delivery agent created successfully.");
      setDeliveryAgents((prev) => [res.deliveryAgent, ...prev]);
      setNewAgent({ fullName: "", email: "", phone: "", password: "" });
      setShowAgentModal(false);
    } catch (err) {
      setAgentError(err.message || "Failed to create delivery agent.");
    } finally {
      setCreatingAgent(false);
    }
  }

  return (
    <div className="admin-main">
      <div className="admin-overview__header">
        <div>
          <span className="admin-overview__tag">LEGENDS / OPERATIONS</span>
          <h1>Orders &amp; Delivery Management</h1>
          <p className="admin-overview__subtitle">
            Track orders, assign delivery agents, schedule expected arrival dates, and monitor delivery verification.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <button
            className="button button--outline"
            onClick={() => setShowAgentModal(true)}
            type="button"
          >
            Manage Delivery Agents ({deliveryAgents.length})
          </button>
          <button
            className="button button--primary"
            onClick={fetchOrders}
            type="button"
          >
            Refresh Orders
          </button>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          gap: "1rem",
          margin: "1.5rem 0",
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          placeholder="Search by customer, email, product or order ID…"
          style={{
            flex: "1 1 260px",
            background: "#151b1b",
            border: "1px solid rgba(255, 103, 0, 0.25)",
            color: "#fff",
            padding: "0.65rem 1rem",
            borderRadius: "8px",
          }}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          style={{
            background: "#151b1b",
            border: "1px solid rgba(255, 103, 0, 0.25)",
            color: "#fff",
            padding: "0.65rem 1rem",
            borderRadius: "8px",
          }}
          value={deliveryFilter}
          onChange={(e) => setDeliveryFilter(e.target.value)}
        >
          {DELIVERY_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          style={{
            background: "#151b1b",
            border: "1px solid rgba(255, 103, 0, 0.25)",
            color: "#fff",
            padding: "0.65rem 1rem",
            borderRadius: "8px",
          }}
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
        >
          {PAYMENT_STATUSES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {loading && <p style={{ color: "#a4b0b0" }}>Loading store orders…</p>}
      {error && (
        <div className="checkout-message checkout-message--error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && orders.length === 0 && (
        <div style={{ textAlign: "center", padding: "3rem", background: "#151b1b", borderRadius: "12px" }}>
          <h3>No orders match your criteria.</h3>
          <p style={{ color: "#a4b0b0", marginTop: "0.5rem" }}>Orders placed by customers will appear here.</p>
        </div>
      )}

      {!loading && orders.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          {orders.map((order) => {
            const draft = statusDrafts[order.id] || {
              deliveryStatus: order.deliveryStatus,
              expectedDeliveryDate: "",
              assignedAgentId: "",
            };
            const isEditing = editingOrderId === order.id;
            const isSaving = savingOrderId === order.id;

            return (
              <div
                key={order.id}
                style={{
                  background: "#151b1b",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: "12px",
                  padding: "1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "1rem",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "0.5rem",
                    borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                    paddingBottom: "0.75rem",
                  }}
                >
                  <div>
                    <span style={{ fontSize: "0.78rem", color: "#ff6700", fontWeight: 700 }}>
                      ORDER #{order.id.slice(-6).toUpperCase()}
                    </span>
                    <span style={{ margin: "0 8px", color: "#555" }}>·</span>
                    <span style={{ fontSize: "0.82rem", color: "#a4b0b0" }}>
                      {new Date(order.createdAt).toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                    {order.paymentMode === "test" && (
                      <span
                        style={{
                          padding: "0.2rem 0.55rem",
                          borderRadius: "999px",
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          background: "rgba(56, 189, 248, 0.16)",
                          color: "#7dd3fc",
                          border: "1px solid rgba(56, 189, 248, 0.3)",
                        }}
                      >
                        TEST TXN
                      </span>
                    )}
                    <span
                      style={{
                        padding: "0.2rem 0.6rem",
                        borderRadius: "999px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        background:
                          order.paymentStatus === "paid"
                            ? "rgba(34, 197, 94, 0.18)"
                            : order.paymentStatus === "failed"
                              ? "rgba(239, 68, 68, 0.18)"
                              : "rgba(234, 179, 8, 0.18)",
                        color:
                          order.paymentStatus === "paid"
                            ? "#86efac"
                            : order.paymentStatus === "failed"
                              ? "#fca5a5"
                              : "#fde047",
                      }}
                    >
                      {order.paymentMethod}
                      {order.paymentChannel ? ` (${order.paymentChannel.toUpperCase()})` : ""} ·{" "}
                      {order.paymentStatus.toUpperCase()}
                    </span>

                    <span
                      style={{
                        padding: "0.2rem 0.6rem",
                        borderRadius: "999px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        background:
                          order.deliveryStatus === "delivered"
                            ? "rgba(34, 197, 94, 0.18)"
                            : order.deliveryStatus === "cancelled"
                              ? "rgba(239, 68, 68, 0.18)"
                              : "rgba(255, 103, 0, 0.18)",
                        color:
                          order.deliveryStatus === "delivered"
                            ? "#86efac"
                            : order.deliveryStatus === "cancelled"
                              ? "#fca5a5"
                              : "#ff8533",
                      }}
                    >
                      {order.deliveryStatus.replace(/_/g, " ").toUpperCase()}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                    gap: "1.25rem",
                  }}
                >
                  <div>
                    <h4 style={{ margin: "0 0 0.4rem", fontSize: "0.85rem", color: "#a4b0b0" }}>Customer</h4>
                    <p style={{ margin: "0 0 0.2rem", fontWeight: 600 }}>
                      {order.customer?.fullName || order.shippingAddress?.recipientName}
                    </p>
                    <p style={{ margin: "0 0 0.2rem", fontSize: "0.82rem", color: "#cfd6d6" }}>
                      {order.customer?.email}
                    </p>
                    <p style={{ margin: "0", fontSize: "0.82rem", color: "#cfd6d6" }}>
                      {order.shippingAddress?.phone}
                    </p>
                    <p style={{ margin: "0.4rem 0 0", fontSize: "0.8rem", color: "#888" }}>
                      {[
                        order.shippingAddress?.houseFlat,
                        order.shippingAddress?.street,
                        order.shippingAddress?.locality,
                        order.shippingAddress?.city,
                        order.shippingAddress?.state,
                        order.shippingAddress?.postalCode,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>

                  <div>
                    <h4 style={{ margin: "0 0 0.4rem", fontSize: "0.85rem", color: "#a4b0b0" }}>Order Items</h4>
                    <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem" }}>
                      {order.items.map((item, idx) => (
                        <li key={idx} style={{ marginBottom: "0.3rem" }}>
                          <strong>{item.productName}</strong> (UK {item.size}) × {item.quantity} —{" "}
                          {formatInr(item.unitPriceInr * item.quantity)}
                        </li>
                      ))}
                    </ul>
                    <p style={{ margin: "0.6rem 0 0", fontSize: "0.95rem", fontWeight: 700, color: "#ff6700" }}>
                      Total: {formatInr(order.totalInr)}
                    </p>
                    {order.paymentMethod === "ONLINE" && (
                      <div style={{ marginTop: "0.5rem", fontSize: "0.78rem", color: "#a4b0b0", lineHeight: 1.5 }}>
                        {order.providerOrderId && (
                          <div>RZP Order: <code>{order.providerOrderId}</code></div>
                        )}
                        {order.providerPaymentId && (
                          <div>RZP Payment: <code>{order.providerPaymentId}</code></div>
                        )}
                        {order.paidAt && (
                          <div style={{ color: "#86efac" }}>
                            Paid: {new Date(order.paidAt).toLocaleString("en-IN")}
                          </div>
                        )}
                        {order.paymentStatus === "failed" && order.paymentFailureReason && (
                          <div style={{ color: "#fca5a5" }}>
                            Failed: {order.paymentFailureReason}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ background: "#070d0d", padding: "0.9rem", borderRadius: "8px" }}>
                    <h4 style={{ margin: "0 0 0.5rem", fontSize: "0.85rem", color: "#ff6700" }}>
                      Delivery &amp; Verification
                    </h4>
                    <p style={{ margin: "0 0 0.3rem", fontSize: "0.82rem" }}>
                      <strong>Expected Delivery:</strong>{" "}
                      {order.expectedDeliveryDate
                        ? new Date(order.expectedDeliveryDate).toLocaleDateString("en-IN")
                        : "Not set"}
                    </p>
                    <p style={{ margin: "0 0 0.3rem", fontSize: "0.82rem" }}>
                      <strong>Assigned Agent:</strong>{" "}
                      {order.assignedAgentName
                        ? `${order.assignedAgentName} (${order.assignedAgentPhone || "No phone"})`
                        : "Unassigned"}
                    </p>
                    <p style={{ margin: "0 0 0.3rem", fontSize: "0.82rem" }}>
                      <strong>Delivery OTP:</strong>{" "}
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            order.deliveryOtpStatus === "verified"
                              ? "#86efac"
                              : order.deliveryOtpStatus === "generated"
                                ? "#ff8533"
                                : "#888",
                        }}
                      >
                        {order.deliveryOtpStatus === "verified"
                          ? "Verified ✓"
                          : order.deliveryOtpStatus === "generated"
                            ? "Generated & Protected (Active)"
                            : "None"}
                      </span>
                    </p>
                    {order.deliveredAt && (
                      <p style={{ margin: "0", fontSize: "0.78rem", color: "#86efac" }}>
                        Delivered on {new Date(order.deliveredAt).toLocaleString("en-IN")}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                    paddingTop: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    {!isEditing ? (
                      <button
                        className="button button--outline"
                        style={{ padding: "0.4rem 0.85rem", fontSize: "0.8rem" }}
                        onClick={() => setEditingOrderId(order.id)}
                        type="button"
                      >
                        Edit Delivery &amp; Agent
                      </button>
                    ) : (
                      <>
                        <select
                          style={{
                            background: "#070d0d",
                            color: "#fff",
                            border: "1px solid #ff6700",
                            padding: "0.4rem 0.6rem",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                          }}
                          value={draft.deliveryStatus}
                          onChange={(e) =>
                            setStatusDrafts({
                              ...statusDrafts,
                              [order.id]: { ...draft, deliveryStatus: e.target.value },
                            })
                          }
                        >
                          {DELIVERY_STATUSES.filter((s) => s.value !== "all").map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>

                        <input
                          style={{
                            background: "#070d0d",
                            color: "#fff",
                            border: "1px solid #ff6700",
                            padding: "0.4rem 0.6rem",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                          }}
                          type="date"
                          value={draft.expectedDeliveryDate}
                          onChange={(e) =>
                            setStatusDrafts({
                              ...statusDrafts,
                              [order.id]: { ...draft, expectedDeliveryDate: e.target.value },
                            })
                          }
                        />

                        <select
                          style={{
                            background: "#070d0d",
                            color: "#fff",
                            border: "1px solid #ff6700",
                            padding: "0.4rem 0.6rem",
                            borderRadius: "6px",
                            fontSize: "0.8rem",
                          }}
                          value={draft.assignedAgentId}
                          onChange={(e) =>
                            setStatusDrafts({
                              ...statusDrafts,
                              [order.id]: { ...draft, assignedAgentId: e.target.value },
                            })
                          }
                        >
                          <option value="">-- No Agent Assigned --</option>
                          {deliveryAgents.map((agent) => (
                            <option key={agent.id} value={agent.id}>
                              {agent.fullName} ({agent.phone})
                            </option>
                          ))}
                        </select>

                        <button
                          className="button button--primary"
                          disabled={isSaving}
                          style={{ padding: "0.4rem 0.85rem", fontSize: "0.8rem" }}
                          onClick={() => handleUpdateOrder(order.id)}
                          type="button"
                        >
                          {isSaving ? "Saving…" : "Save Changes"}
                        </button>
                        <button
                          className="button button--outline"
                          style={{ padding: "0.4rem 0.85rem", fontSize: "0.8rem" }}
                          onClick={() => setEditingOrderId("")}
                          type="button"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>

                  <div>
                    {order.paymentMethod === "COD" && order.paymentStatus !== "paid" && (
                      <button
                        className="button button--outline"
                        disabled={isSaving}
                        style={{
                          padding: "0.4rem 0.85rem",
                          fontSize: "0.8rem",
                          borderColor: "#86efac",
                          color: "#86efac",
                        }}
                        onClick={() => handleCollectCod(order.id)}
                        type="button"
                      >
                        Collect Cash (COD)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAgentModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.75)",
            display: "grid",
            placeItems: "center",
            padding: "1rem",
            zIndex: 100,
          }}
        >
          <div
            style={{
              background: "#151b1b",
              border: "1px solid rgba(255, 103, 0, 0.35)",
              borderRadius: "12px",
              padding: "2rem",
              width: "100%",
              maxWidth: "520px",
              color: "#fff",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.25rem", color: "#ff6700" }}>Manage Delivery Agents</h2>
              <button
                style={{ background: "none", border: "none", color: "#a4b0b0", cursor: "pointer", fontSize: "1.2rem" }}
                onClick={() => setShowAgentModal(false)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div style={{ maxHeight: "200px", overflowY: "auto", marginBottom: "1.5rem" }}>
              <p style={{ fontSize: "0.85rem", color: "#a4b0b0", margin: "0 0 0.5rem" }}>
                Active Delivery Agents ({deliveryAgents.length})
              </p>
              {deliveryAgents.length === 0 ? (
                <p style={{ fontSize: "0.82rem", color: "#777" }}>No delivery agents registered yet.</p>
              ) : (
                <ul style={{ paddingLeft: "1.2rem", margin: 0, fontSize: "0.85rem" }}>
                  {deliveryAgents.map((ag) => (
                    <li key={ag.id} style={{ marginBottom: "0.4rem" }}>
                      <strong>{ag.fullName}</strong> · {ag.phone} · <span style={{ color: "#888" }}>{ag.email}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <hr style={{ border: "none", borderTop: "1px solid rgba(255, 255, 255, 0.1)", margin: "1rem 0" }} />

            <h3 style={{ margin: "0 0 0.75rem", fontSize: "1rem" }}>Add New Delivery Agent</h3>
            {agentError && (
              <p className="checkout-message checkout-message--error" style={{ marginBottom: "0.75rem" }}>
                {agentError}
              </p>
            )}

            <form onSubmit={handleCreateAgent}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <label style={{ fontSize: "0.82rem" }}>
                  Full Name
                  <input
                    required
                    style={{ width: "100%", background: "#070d0d", border: "1px solid #444", color: "#fff", padding: "0.5rem", borderRadius: "6px" }}
                    value={newAgent.fullName}
                    onChange={(e) => setNewAgent({ ...newAgent, fullName: e.target.value })}
                  />
                </label>
                <label style={{ fontSize: "0.82rem" }}>
                  Email Address
                  <input
                    required
                    style={{ width: "100%", background: "#070d0d", border: "1px solid #444", color: "#fff", padding: "0.5rem", borderRadius: "6px" }}
                    type="email"
                    value={newAgent.email}
                    onChange={(e) => setNewAgent({ ...newAgent, email: e.target.value })}
                  />
                </label>
                <label style={{ fontSize: "0.82rem" }}>
                  10-Digit Indian Mobile Number
                  <input
                    pattern="[6-9][0-9]{9}"
                    placeholder="9876543210"
                    required
                    style={{ width: "100%", background: "#070d0d", border: "1px solid #444", color: "#fff", padding: "0.5rem", borderRadius: "6px" }}
                    value={newAgent.phone}
                    onChange={(e) => setNewAgent({ ...newAgent, phone: e.target.value })}
                  />
                </label>
                <label style={{ fontSize: "0.82rem" }}>
                  Password
                  <input
                    minLength={5}
                    required
                    style={{ width: "100%", background: "#070d0d", border: "1px solid #444", color: "#fff", padding: "0.5rem", borderRadius: "6px" }}
                    type="password"
                    value={newAgent.password}
                    onChange={(e) => setNewAgent({ ...newAgent, password: e.target.value })}
                  />
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.75rem" }}>
                  <button
                    className="button button--outline"
                    onClick={() => setShowAgentModal(false)}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="button button--primary"
                    disabled={creatingAgent}
                    type="submit"
                  >
                    {creatingAgent ? "Adding…" : "Add Agent"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
