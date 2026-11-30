import { Link } from "react-router-dom";

function NotFoundPage() {
  return (
    <div className="page-container section-wrap product-detail-state">
      <p className="eyebrow">LEGENDS / 404</p>
      <h1>Page not found.</h1>
      <p className="product-detail-state__copy">
        The route you visited does not exist in the LEGENDS storefront.
      </p>
      <div className="story-actions">
        <Link className="button button--primary" to="/home">
          Return home <span aria-hidden="true">↗</span>
        </Link>
        <Link className="button button--outline" to="/collection">
          Open collection <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </div>
  );
}

export default NotFoundPage;
