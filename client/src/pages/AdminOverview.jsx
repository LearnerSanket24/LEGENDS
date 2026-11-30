import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";

/**
 * AdminOverview – dashboard overview page.
 * Fetches summary stats from the protected backend admin endpoint.
 */
export default function AdminOverview() {
  const { account } = useStore();
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    async function fetchStats() {
      try {
        setError(null);
        const data = await account.request("/admin/dashboard");
        if (active) setDashboard(data);
      } catch (e) {
        if (active) setError(e.message || "Failed to load dashboard");
      }
    }

    if (account?.user?.role === "admin") {
      fetchStats();
    }

    return () => {
      active = false;
    };
  }, [account]);

  if (error) return <div className="admin-overview error">Error: {error}</div>;
  if (!dashboard) return <div className="admin-overview loading">Loading dashboard…</div>;

  const stats = dashboard.stats || {};
  const cards = [
    { label: "Total Orders", value: stats.totalOrders ?? 0 },
    { label: "Total Customers", value: stats.totalCustomers ?? 0 },
    { label: "Pending Orders", value: stats.pendingOrders ?? 0 },
    { label: "Delivered Orders", value: stats.deliveredOrders ?? 0 },
    { label: "Total Reviews", value: stats.totalReviews ?? 0 },
    { label: "Low Stock Alerts", value: stats.lowStockAlertsCount ?? 0 },
  ];

  return (
    <div className="admin-overview">
      <header className="admin-page-header">
        <div>
          <p className="admin-eyebrow">LEGENDS / ADMIN</p>
          <h1>Store Management Overview</h1>
        </div>
        <Link className="admin-btn admin-btn--primary" to="/admin/products">
          Manage Products &amp; Inventory →
        </Link>
      </header>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "16px",
          margin: "20px 0",
        }}
      >
        {cards.map((card) => (
          <div
            key={card.label}
            style={{
              background: "#151b1b",
              border: "1px solid rgba(255, 103, 0, 0.25)",
              borderRadius: "8px",
              padding: "16px",
            }}
          >
            <div style={{ fontSize: "0.85rem", opacity: 0.75 }}>{card.label}</div>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "#ff6700", marginTop: "6px" }}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      <h3>Recent Orders ({dashboard.recentOrders?.length ?? 0})</h3>
      {dashboard.recentOrders?.length ? (
        <ul>
          {dashboard.recentOrders.map((order) => (
            <li key={order.id}>
              #{order.orderNumber} — {order.customer?.fullName || "Customer"} — ₹{order.totalInr} ({order.paymentMethod}
              {order.paymentMode === "test" ? " [TEST]" : ""}: {order.paymentStatus} / {order.deliveryStatus})
            </li>
          ))}
        </ul>
      ) : (
        <p>No recent orders.</p>
      )}

      <h3>Recent Reviews ({dashboard.recentReviews?.length ?? 0})</h3>
      {dashboard.recentReviews?.length ? (
        <ul>
          {dashboard.recentReviews.map((review) => (
            <li key={review.id}>
              {review.productName} — {review.rating}/5 by {review.customerName}: {review.title}
            </li>
          ))}
        </ul>
      ) : (
        <p>No recent reviews.</p>
      )}
    </div>
  );
}
