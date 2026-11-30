import { Link, NavLink, Outlet } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";
import "./AdminLayout.css";

/**
 * AdminLayout – layout wrapper for all admin pages.
 * Renders sidebar navigation (Overview, Products & Inventory, Orders, Reviews, Customers,
 * and Back to Store) and <Outlet />.
 */
export default function AdminLayout() {
  const { account, toast } = useStore();
  const isAdmin = account?.user?.role === "admin";

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="admin-container">
      <aside className="admin-sidebar">
        <div className="admin-sidebar__brand">
          <span className="admin-sidebar__tag">LEGENDS / ADMIN</span>
          <h2>Store Control</h2>
          <p className="admin-sidebar__user">
            Signed in as <strong>{account.user?.fullName || "Admin"}</strong>
          </p>
        </div>

        <nav aria-label="Admin sections">
          <ul>
            <li>
              <NavLink to="/admin" end>
                Overview
              </NavLink>
            </li>
            <li>
              <NavLink to="/admin/products">Products &amp; Inventory</NavLink>
            </li>
            <li>
              <NavLink to="/admin/orders">Orders</NavLink>
            </li>
            <li>
              <NavLink to="/admin/reviews">Reviews</NavLink>
            </li>
            <li>
              <NavLink to="/admin/customers">Customers</NavLink>
            </li>
          </ul>
        </nav>

        <div className="admin-sidebar__footer">
          <Link className="admin-btn admin-btn--ghost admin-sidebar__store-btn" to="/home">
            ← Back to Store
          </Link>
        </div>
      </aside>

      <section className="admin-content">
        <Outlet />
      </section>

      {toast && (
        <div className="store-toast" role="status" aria-live="polite">
          <span aria-hidden="true">✓</span>
          {toast}
        </div>
      )}
    </div>
  );
}
