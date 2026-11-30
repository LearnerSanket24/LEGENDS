import { useCallback, useEffect, useState } from "react";
import { useStore } from "../context/StoreContext.jsx";

export default function AdminCustomersPage() {
  const { account } = useStore();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      params.set("limit", "50");
      const data = await account.request(`/admin/customers?${params.toString()}`);
      setCustomers(data.customers || []);
    } catch (err) {
      setError(err.message || "Failed to load customers.");
    } finally {
      setLoading(false);
    }
  }, [account, search]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  return (
    <div className="admin-main">
      <div className="admin-overview__header">
        <div>
          <span className="admin-overview__tag">LEGENDS / DIRECTORY</span>
          <h1>Customers</h1>
          <p className="admin-overview__subtitle">
            View registered customer accounts, verification status, and order totals.
          </p>
        </div>
        <button className="button button--primary" onClick={fetchCustomers} type="button">
          Refresh
        </button>
      </div>

      <div style={{ margin: "1.25rem 0" }}>
        <input
          placeholder="Search by customer name or email…"
          style={{
            width: "100%",
            maxWidth: "420px",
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
      </div>

      {loading && <p style={{ color: "#a4b0b0" }}>Loading customers…</p>}
      {error && (
        <div className="checkout-message checkout-message--error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && customers.length === 0 && (
        <div style={{ textAlign: "center", padding: "3rem", background: "#151b1b", borderRadius: "12px" }}>
          <h3>No customers found.</h3>
          <p style={{ color: "#a4b0b0", marginTop: "0.5rem" }}>
            Registered customer accounts will appear here.
          </p>
        </div>
      )}

      {!loading && customers.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
          {customers.map((customer) => (
            <article
              key={customer.id}
              style={{
                background: "#151b1b",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderRadius: "12px",
                padding: "1.25rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.45rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                <strong style={{ fontSize: "1.02rem" }}>{customer.fullName}</strong>
                <span
                  style={{
                    padding: "0.18rem 0.55rem",
                    borderRadius: "999px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    background: "rgba(255, 103, 0, 0.18)",
                    color: "#ff8533",
                  }}
                >
                  {customer.orderCount} order{customer.orderCount === 1 ? "" : "s"}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "#cfd6d6" }}>{customer.email}</p>
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#a4b0b0" }}>
                Phone: {customer.phone || "Not added"}
              </p>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
                <span
                  style={{
                    padding: "0.15rem 0.5rem",
                    borderRadius: "999px",
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    background: customer.emailVerified ? "rgba(34, 197, 94, 0.18)" : "rgba(234, 179, 8, 0.18)",
                    color: customer.emailVerified ? "#86efac" : "#fde047",
                  }}
                >
                  Email {customer.emailVerified ? "Verified" : "Unverified"}
                </span>
                <span
                  style={{
                    padding: "0.15rem 0.5rem",
                    borderRadius: "999px",
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    background: customer.phoneVerified ? "rgba(34, 197, 94, 0.18)" : "rgba(164, 176, 176, 0.14)",
                    color: customer.phoneVerified ? "#86efac" : "#a4b0b0",
                  }}
                >
                  Phone {customer.phoneVerified ? "Verified" : "Optional"}
                </span>
              </div>
              <p style={{ margin: "0.3rem 0 0", fontSize: "0.76rem", color: "#888" }}>
                Joined {new Date(customer.createdAt).toLocaleDateString("en-IN")}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
