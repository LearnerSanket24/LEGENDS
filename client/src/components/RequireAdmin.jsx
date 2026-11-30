import { Link, Navigate } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";

/**
 * RequireAdmin – client‑side guard for admin routes.
 * Redirects unauthenticated visitors to /account and denies non-admin customers.
 * Security is also enforced server‑side via the `requireAdmin` middleware.
 */
export default function RequireAdmin({ children }) {
  const { account } = useStore();
  if (account?.loading) {
    return <div className="admin-overview loading">Verifying admin session…</div>;
  }

  if (!account?.isAuthenticated) {
    return <Navigate to="/account" replace />;
  }

  if (account?.user?.role !== "admin") {
    return (
      <div className="page-container section-wrap" style={{ padding: "4rem 1.5rem", textAlign: "center" }}>
        <p className="eyebrow">LEGENDS / ACCESS DENIED</p>
        <h1>Administrator access required.</h1>
        <p style={{ opacity: 0.78, margin: "0.75rem auto 1.5rem", maxWidth: "460px" }}>
          This area is restricted to verified store administrators.
        </p>
        <Link className="button button--primary" to="/home">
          Back to Store <span aria-hidden="true">↗</span>
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
