import { Link, NavLink, useNavigate } from "react-router-dom";

const navItems = [
  { label: "Collection", to: "/collection" },
  { label: "The showcase", to: "/showcase" },
  { label: "Our story", to: "/our-story" },
];

function Navbar({
  cartCount,
  isAuthenticated,
  menuOpen,
  onMenuClose,
  onMenuToggle,
  onSearchChange,
  onSearchToggle,
  searchOpen,
  searchQuery,
  userName,
}) {
  const navigate = useNavigate();

  return (
    <header className="site-header" id="top">
      <Link className="site-logo" to="/home" aria-label="LEGENDS, home" onClick={onMenuClose}>
        <img
          alt="LEGENDS"
          decoding="async"
          height="52"
          src="/images/Brand%20logo%20with%20orange%20border.png"
          width="52"
        />
      </Link>

      <button
        aria-expanded={menuOpen}
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        className="menu-toggle"
        onClick={onMenuToggle}
        type="button"
      >
        <span />
        <span />
      </button>

      <nav
        className={`primary-nav${menuOpen ? " primary-nav--open" : ""}`}
        aria-label="Main navigation"
      >
        {navItems.map((item) => (
          <NavLink
            className={({ isActive }) => (isActive ? "primary-nav__link--active" : undefined)}
            key={item.label}
            onClick={onMenuClose}
            to={item.to}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="header-actions">
        <NavLink
          aria-label="Open account"
          className={({ isActive }) =>
            `account-button${isActive ? " account-button--active" : ""}`
          }
          onClick={onMenuClose}
          to="/account"
        >
          {isAuthenticated && userName ? userName.split(" ")[0] : "Account"}
        </NavLink>
        <button
          aria-expanded={searchOpen}
          aria-label={searchOpen ? "Close product search" : "Search products"}
          className="icon-button"
          onClick={onSearchToggle}
          type="button"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 4.3 4.3" />
          </svg>
        </button>
        <NavLink
          aria-label={`Open cart, ${cartCount} items`}
          className={({ isActive }) =>
            `cart-button${isActive ? " cart-button--active" : ""}`
          }
          onClick={onMenuClose}
          to="/cart"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M4 8h16l-1.2 12H5.2L4 8Z" />
            <path d="M9 9V6a3 3 0 0 1 6 0v3" />
          </svg>
          <span>Bag</span>
          <span className="cart-count">{String(cartCount).padStart(2, "0")}</span>
        </NavLink>
      </div>

      {searchOpen && (
        <form
          className="search-panel"
          onSubmit={(event) => {
            event.preventDefault();
            navigate("/collection");
            onMenuClose();
          }}
          role="search"
        >
          <label className="sr-only" htmlFor="product-search">
            Search collection by model or color
          </label>
          <input
            autoFocus
            id="product-search"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search models or colorways"
            type="search"
            value={searchQuery}
          />
          <button className="search-submit" type="submit">
            Search <span aria-hidden="true">↗</span>
          </button>
        </form>
      )}
    </header>
  );
}

export default Navbar;
