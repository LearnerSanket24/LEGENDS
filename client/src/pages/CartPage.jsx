import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";

function formatPrice(amount) {
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function CartPage() {
  const { beginCartCheckout, cart, cartItems } = useStore();

  return (
    <div className="page-container section-wrap shop-page">
      <div className="shop-page__header">
        <div>
          <p className="eyebrow">LEGENDS / YOUR BAG · {cart.itemCount} ITEMS</p>
          <h1>Your cart.</h1>
        </div>
        <Link className="product-card__link" to="/collection">
          Continue shopping <span aria-hidden="true">↗</span>
        </Link>
      </div>

      {cart.error && (
        <p className="cart-message cart-message--error" role="alert">
          {cart.error}
        </p>
      )}

      {cartItems.length ? (
        <div className="cart-dialog__content cart-page__content">
          <ul className="cart-items cart-items--page">
            {cartItems.map(({ product, quantity, size }) => (
              <li className="cart-item" key={`${product.id}-${size}`}>
                <Link className="cart-item__image-link" to={`/product/${product.id}`}>
                  <img
                    alt={`${product.name} sneaker`}
                    decoding="async"
                    height="110"
                    loading="lazy"
                    src={product.image}
                    width="144"
                  />
                </Link>
                <div className="cart-item__details">
                  <h2>
                    <Link to={`/product/${product.id}`}>{product.name}</Link>
                  </h2>
                  <p>{product.colorway}</p>
                  <p>UK size {size}</p>
                  <div
                    className="cart-item__quantity"
                    aria-label={`Quantity for ${product.name}, UK size ${size}`}
                  >
                    <button
                      aria-label={`Decrease ${product.name} quantity`}
                      disabled={quantity <= 1}
                      onClick={() => cart.updateQuantity(product.id, size, quantity - 1)}
                      type="button"
                    >
                      −
                    </button>
                    <span aria-live="polite">{quantity}</span>
                    <button
                      aria-label={`Increase ${product.name} quantity`}
                      disabled={quantity >= 10}
                      onClick={() => cart.updateQuantity(product.id, size, quantity + 1)}
                      type="button"
                    >
                      +
                    </button>
                  </div>
                  <button
                    className="cart-item__remove"
                    onClick={() => cart.removeItem(product.id, size)}
                    type="button"
                  >
                    Remove item
                  </button>
                </div>
                <strong className="cart-item__price">
                  {formatPrice(product.demoPriceInr * quantity)}
                </strong>
              </li>
            ))}
          </ul>

          <aside className="cart-summary" aria-label="Estimated cart totals">
            <p>
              <span>Estimated item subtotal</span>
              <strong>{formatPrice(cart.subtotal)}</strong>
            </p>
            <p>
              <span>Delivery &amp; payment fees</span>
              <strong>Shown at checkout</strong>
            </p>
            <p className="cart-summary__total">
              <span>Estimated total</span>
              <strong>{formatPrice(cart.subtotal)}</strong>
            </p>
            <p className="cart-summary__note">
              Prices are development placeholders. The backend recalculates the total before an order is placed.
            </p>
            <button
              className="button button--primary"
              onClick={beginCartCheckout}
              type="button"
            >
              Continue to checkout
            </button>
            <Link className="cart-continue" to="/collection">
              Continue shopping <span aria-hidden="true">↗</span>
            </Link>
          </aside>
        </div>
      ) : (
        <div className="cart-empty cart-empty--page">
          <p>Your bag is empty.</p>
          <p>Choose an available shoe size in the collection to add a pair to your cart.</p>
          <Link className="button button--primary" to="/collection">
            Explore the collection <span aria-hidden="true">↗</span>
          </Link>
        </div>
      )}

      <p className="cart-demo-note">
        Cart items are saved in localStorage across pages and refreshes. Prices and size availability are development values; the server validates every order.
      </p>
    </div>
  );
}

export default CartPage;
