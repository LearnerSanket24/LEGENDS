import ProductCard from "./ProductCard.jsx";

function ProductCollection({
  catalogLoading,
  catalogSource,
  onAddToCart,
  onBuyNow,
  onClearSearch,
  products,
  reviewSummaries,
  searchQuery,
}) {
  return (
    <section className="collection section-wrap" id="collection" aria-labelledby="collection-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Five forms. One direction.</p>
          <h1 className="collection-page__title" id="collection-title">
            THE <span>COLLECTION</span>
          </h1>
        </div>
        <div className="collection-heading__aside">
          <p className="section-heading__copy">
            Find your colorway. Select a pair to inspect specifications, reviews, and sizing.
          </p>
          {searchQuery.trim() && (
            <div className="collection-filter-bar" role="status">
              <span>Filtering by “{searchQuery.trim()}”</span>
              <button className="account-text-button" onClick={onClearSearch} type="button">
                Clear search
              </button>
            </div>
          )}
        </div>
      </div>

      {catalogLoading && products.length === 0 ? (
        <p className="collection-empty" role="status">
          Loading LEGENDS sneaker catalog…
        </p>
      ) : products.length ? (
        <div className="product-grid">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              onAddToCart={onAddToCart}
              onBuyNow={onBuyNow}
              product={product}
              reviewSummary={
                reviewSummaries[product.id] || { average: 0, total: 0, counts: [], reviews: [] }
              }
            />
          ))}
        </div>
      ) : (
        <div className="collection-empty" role="status">
          <p>No colorways match “{searchQuery}”. Try a product name or color.</p>
          {searchQuery.trim() && (
            <button className="button button--outline" onClick={onClearSearch} type="button">
              Show all sneakers
            </button>
          )}
        </div>
      )}
      <p className="collection-demo-note">
        Catalog source: {catalogSource === "api" ? "MongoDB catalog API (/api/products)" : "Storefront fallback catalog"}. Prices and sample customer reviews shown here are clearly labelled demo data; they are not verified business prices or customer testimonials.
      </p>
    </section>
  );
}

export default ProductCollection;
