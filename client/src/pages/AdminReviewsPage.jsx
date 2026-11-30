import { useCallback, useEffect, useState } from "react";
import { useStore } from "../context/StoreContext.jsx";

export default function AdminReviewsPage() {
  const { account, showToast } = useStore();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [moderationFilter, setModerationFilter] = useState("all");
  const [busyId, setBusyId] = useState("");

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (moderationFilter !== "all") params.set("moderationStatus", moderationFilter);
      params.set("limit", "50");
      const data = await account.request(`/admin/reviews?${params.toString()}`);
      setReviews(data.reviews || []);
    } catch (err) {
      setError(err.message || "Failed to load reviews.");
    } finally {
      setLoading(false);
    }
  }, [account, moderationFilter]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  async function handleModeration(reviewId, nextStatus) {
    setBusyId(reviewId);
    try {
      const data = await account.request(`/admin/reviews/${reviewId}`, {
        method: "PATCH",
        body: JSON.stringify({ moderationStatus: nextStatus }),
      });
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? data.review : r)));
      showToast?.(`Review marked as ${nextStatus}.`);
    } catch (err) {
      alert(err.message || "Failed to update review.");
    } finally {
      setBusyId("");
    }
  }

  async function handleDelete(reviewId) {
    if (!window.confirm("Permanently delete this customer review?")) return;
    setBusyId(reviewId);
    try {
      await account.request(`/admin/reviews/${reviewId}?confirm=true`, {
        method: "DELETE",
      });
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      showToast?.("Review deleted.");
    } catch (err) {
      alert(err.message || "Failed to delete review.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="admin-main">
      <div className="admin-overview__header">
        <div>
          <span className="admin-overview__tag">LEGENDS / MODERATION</span>
          <h1>Customer Reviews</h1>
          <p className="admin-overview__subtitle">
            Moderate verified buyer reviews submitted after paid, delivered orders.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
          <select
            style={{
              background: "#151b1b",
              border: "1px solid rgba(255, 103, 0, 0.25)",
              color: "#fff",
              padding: "0.65rem 1rem",
              borderRadius: "8px",
            }}
            value={moderationFilter}
            onChange={(e) => setModerationFilter(e.target.value)}
          >
            <option value="all">All Reviews</option>
            <option value="approved">Approved</option>
            <option value="hidden">Hidden</option>
          </select>
          <button className="button button--primary" onClick={fetchReviews} type="button">
            Refresh
          </button>
        </div>
      </div>

      {loading && <p style={{ color: "#a4b0b0", marginTop: "1rem" }}>Loading reviews…</p>}
      {error && (
        <div className="checkout-message checkout-message--error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && reviews.length === 0 && (
        <div style={{ textAlign: "center", padding: "3rem", background: "#151b1b", borderRadius: "12px", marginTop: "1rem" }}>
          <h3>No customer reviews found.</h3>
          <p style={{ color: "#a4b0b0", marginTop: "0.5rem" }}>
            Verified reviews appear here once customers review paid and delivered items.
          </p>
        </div>
      )}

      {!loading && reviews.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginTop: "1.25rem" }}>
          {reviews.map((review) => (
            <article
              key={review.id}
              style={{
                background: "#151b1b",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderRadius: "12px",
                padding: "1.25rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <span style={{ color: "#ff6700", fontWeight: 700, fontSize: "0.8rem" }}>
                    {review.productName}
                  </span>
                  <span style={{ margin: "0 8px", color: "#555" }}>·</span>
                  <strong>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</strong>
                  <span style={{ margin: "0 8px", color: "#555" }}>·</span>
                  <span style={{ fontSize: "0.82rem", color: "#a4b0b0" }}>
                    {review.customerName} ({review.customerEmail || "customer"})
                  </span>
                </div>
                <span
                  style={{
                    padding: "0.2rem 0.6rem",
                    borderRadius: "999px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    background:
                      review.moderationStatus === "hidden"
                        ? "rgba(239, 68, 68, 0.18)"
                        : "rgba(34, 197, 94, 0.18)",
                    color: review.moderationStatus === "hidden" ? "#fca5a5" : "#86efac",
                  }}
                >
                  {(review.moderationStatus || "approved").toUpperCase()}
                </span>
              </div>

              <h3 style={{ margin: "0.6rem 0 0.3rem", fontSize: "1.02rem" }}>{review.title}</h3>
              <p style={{ margin: "0 0 0.75rem", color: "#cfd6d6", fontSize: "0.9rem" }}>{review.text}</p>

              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "0.78rem", color: "#888" }}>
                  {new Date(review.createdAt).toLocaleString("en-IN")}
                </span>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  {review.moderationStatus !== "approved" && (
                    <button
                      className="button button--outline"
                      disabled={busyId === review.id}
                      onClick={() => handleModeration(review.id, "approved")}
                      style={{ padding: "0.35rem 0.75rem", fontSize: "0.8rem" }}
                      type="button"
                    >
                      Approve
                    </button>
                  )}
                  {review.moderationStatus !== "hidden" && (
                    <button
                      className="button button--outline"
                      disabled={busyId === review.id}
                      onClick={() => handleModeration(review.id, "hidden")}
                      style={{ padding: "0.35rem 0.75rem", fontSize: "0.8rem" }}
                      type="button"
                    >
                      Hide
                    </button>
                  )}
                  <button
                    className="button button--outline"
                    disabled={busyId === review.id}
                    onClick={() => handleDelete(review.id)}
                    style={{
                      padding: "0.35rem 0.75rem",
                      fontSize: "0.8rem",
                      borderColor: "rgba(239, 68, 68, 0.5)",
                      color: "#fca5a5",
                    }}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
