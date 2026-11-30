import { useEffect, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import RequireAdmin from "./components/RequireAdmin.jsx";
import AdminLayout from "./components/AdminLayout.jsx";
import Footer from "./components/Footer.jsx";
import IntroLanding from "./components/IntroLanding.jsx";
import Navbar from "./components/Navbar.jsx";
import { useStore } from "./context/StoreContext.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import AdminCustomersPage from "./pages/AdminCustomersPage.jsx";
import AdminOrdersPage from "./pages/AdminOrdersPage.jsx";
import AdminOverview from "./pages/AdminOverview.jsx";
import AdminProductsPage from "./pages/AdminProductsPage.jsx";
import AdminReviewsPage from "./pages/AdminReviewsPage.jsx";
import CartPage from "./pages/CartPage.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import CollectionPage from "./pages/CollectionPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import OrdersPage from "./pages/OrdersPage.jsx";
import OurStoryPage from "./pages/OurStoryPage.jsx";
import ProductDetailPage from "./pages/ProductDetailPage.jsx";
import ShowcasePage from "./pages/ShowcasePage.jsx";

function App() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.pathname !== "/" || !location.hash) return;
    if (location.hash === "#collection") {
      navigate("/collection", { replace: true });
    } else if (location.hash === "#story") {
      navigate("/our-story", { replace: true });
    } else if (location.hash === "#showcase") {
      navigate("/home#showcase", { replace: true });
    } else if (location.hash === "#top") {
      navigate("/home", { replace: true });
    }
  }, [location.hash, location.pathname, navigate]);

  return (
    <Routes>
      <Route path="/" element={<IntroLanding />} />
      <Route path="/admin/*" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
        <Route index element={<AdminOverview />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="reviews" element={<AdminReviewsPage />} />
        <Route path="customers" element={<AdminCustomersPage />} />
      </Route>
      <Route path="/*" element={<Storefront />} />
    </Routes>
  );
}

function Storefront() {
  const location = useLocation();
  const { account, cart, searchQuery, setSearchQuery, toast } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (location.hash) {
      const target = document.querySelector(location.hash);
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.hash, location.pathname]);

  return (
    <div className="site-shell">
      <Navbar
        cartCount={cart.itemCount}
        isAuthenticated={account.isAuthenticated}
        menuOpen={menuOpen}
        onMenuClose={() => {
          setMenuOpen(false);
          setSearchOpen(false);
        }}
        onMenuToggle={() => {
          setSearchOpen(false);
          setMenuOpen((open) => !open);
        }}
        onSearchChange={setSearchQuery}
        onSearchToggle={() => {
          setMenuOpen(false);
          setSearchOpen((open) => !open);
        }}
        searchOpen={searchOpen}
        searchQuery={searchQuery}
        userName={account.user?.fullName}
      />
      <main>
        <Routes>
          <Route path="/home" element={<HomePage />} />
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/showcase" element={<ShowcasePage />} />
          <Route path="/our-story" element={<OurStoryPage />} />
          <Route path="/product/:slug" element={<ProductDetailPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <Footer />

      {toast && (
        <div className="store-toast" role="status" aria-live="polite">
          <span aria-hidden="true">✓</span>
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
