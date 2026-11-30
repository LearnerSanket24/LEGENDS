import { Link } from "react-router-dom";
import ProductShowcase from "../components/ProductShowcase.jsx";
import { useStore } from "../context/StoreContext.jsx";

function ShowcasePage() {
  const { catalog } = useStore();

  return (
    <div className="page-container">
      <section className="page-banner section-wrap" aria-labelledby="showcase-page-title">
        <p className="eyebrow">LEGENDS / SERIES 001—005</p>
        <div className="page-banner__row">
          <h1 id="showcase-page-title">
            THE <span>SHOWCASE</span>
          </h1>
          <div className="page-banner__actions">
            <Link className="button button--primary" to="/collection">
              Shop the collection <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
        <nav aria-label="Jump to sneaker details" className="showcase-quick-links">
          {catalog.products.map((product) => (
            <Link className="showcase-quick-link" key={product.id} to={`/product/${product.id}`}>
              <span>{product.number}</span>
              <strong>{product.name}</strong>
              <small>{product.colorway}</small>
            </Link>
          ))}
        </nav>
      </section>
      <ProductShowcase products={catalog.products} />
    </div>
  );
}

export default ShowcasePage;
