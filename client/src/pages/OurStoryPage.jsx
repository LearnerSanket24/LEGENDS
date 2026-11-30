import { Link } from "react-router-dom";
import { useStore } from "../context/StoreContext.jsx";

function OurStoryPage() {
  const { catalog } = useStore();

  return (
    <div className="page-container">
      <section className="brand-story brand-story--page" id="story" aria-labelledby="story-title">
        <div className="brand-story__mark" aria-hidden="true">
          L<span>.</span>
        </div>
        <div className="brand-story__content">
          <p className="eyebrow">The LEGENDS mindset</p>
          <h1 id="story-title">
            MADE FOR THE
            <br />
            <span>MOVE BEYOND.</span>
          </h1>
          <p>
            Progress has no finish line. LEGENDS is built around the people
            who keep moving, keep exploring, and set their own pace.
          </p>
          <div className="story-actions">
            <Link className="button button--primary" to="/collection">
              Explore the collection <span aria-hidden="true">↗</span>
            </Link>
            <Link className="button button--outline" to="/showcase">
              View the showcase <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
        <span className="brand-story__coordinates">EST. FORWARD / ALWAYS</span>
      </section>

      <section className="section-wrap story-series" aria-labelledby="story-series-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Series 001 — 005</p>
            <h2 id="story-series-title">
              FIVE <span>COLORWAYS</span>
            </h2>
          </div>
          <p className="section-heading__copy">
            Each model in the launch lineup pairs a distinct accent profile with
            clean dark-first proportions.
          </p>
        </div>
        <div className="story-series__grid">
          {catalog.products.map((product) => (
            <Link className="story-series__card" key={product.id} to={`/product/${product.id}`}>
              <span className="story-series__num">L / {product.number}</span>
              <h3>{product.name}</h3>
              <p className="story-series__color">{product.colorway}</p>
              <p className="story-series__desc">{product.description}</p>
              <span className="product-card__link">
                Open product page <span aria-hidden="true">↗</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export default OurStoryPage;
