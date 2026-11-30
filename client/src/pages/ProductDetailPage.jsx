import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { gsap } from "gsap";
import StarRating from "../components/StarRating.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { normalizeCatalogProduct } from "../hooks/useCatalog.js";
import { getProductReviews } from "../utils/reviews.js";

function ProductDetailPage() {
  const { slug } = useParams();
  const normalizedSlug = String(slug || "").toLowerCase();
  const pageRef = useRef(null);
  const reviewsRef = useRef(null);
  const { account, addToCart, buyNow, catalog, showToast } = useStore();

  const catalogMatch = useMemo(
    () => catalog.products.find((item) => item.id === normalizedSlug) || null,
    [catalog.products, normalizedSlug],
  );

  const [product, setProduct] = useState(catalogMatch);
  const [productLoading, setProductLoading] = useState(!catalogMatch);
  const [productError, setProductError] = useState("");
  const [selectedSize, setSelectedSize] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [zoomed, setZoomed] = useState(false);
  const [activeAssetIndex, setActiveAssetIndex] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [ratingFilter, setRatingFilter] = useState(0);
  const [liveReviews, setLiveReviews] = useState(null);
  const [eligibleItems, setEligibleItems] = useState([]);
  const [selectedOrderKey, setSelectedOrderKey] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewText, setReviewText] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");

  const refreshLiveReviews = useCallback(async () => {
    if (!normalizedSlug) return;
    try {
      const reviewsRes = await fetch(
        `${catalog.apiBase}/products/${encodeURIComponent(normalizedSlug)}/reviews`,
      );
      if (reviewsRes.ok) {
        const reviewPayload = await reviewsRes.json().catch(() => null);
        if (reviewPayload?.summary && reviewPayload.summary.total > 0) {
          setLiveReviews(reviewPayload);
        } else {
          setLiveReviews(null);
        }
      }
    } catch {
      // Keep demo review preview if backend is unavailable
    }
  }, [catalog.apiBase, normalizedSlug]);

  useEffect(() => {
    if (!account.isAuthenticated || !normalizedSlug) {
      setEligibleItems([]);
      setSelectedOrderKey("");
      return undefined;
    }
    let active = true;
    account
      .request("/orders/mine")
      .then(({ orders }) => {
        if (!active) return;
        const candidates = [];
        for (const order of orders || []) {
          if (order.paymentStatus !== "paid" || order.deliveryStatus !== "delivered") continue;
          for (const item of order.items || []) {
            if (String(item.productSlug || "").toLowerCase() === normalizedSlug) {
              candidates.push({
                key: `${order._id}:${item._id}`,
                orderId: order._id,
                orderItemId: item._id,
                size: item.size,
                deliveredAt: order.deliveredAt || order.updatedAt || order.createdAt,
              });
            }
          }
        }
        setEligibleItems(candidates);
        setSelectedOrderKey((prev) =>
          candidates.some((c) => c.key === prev) ? prev : candidates[0]?.key || "",
        );
      })
      .catch(() => {
        if (active) setEligibleItems([]);
      });
    return () => {
      active = false;
    };
  }, [account.isAuthenticated, account.request, normalizedSlug]);

  async function handleReviewSubmit(event) {
    event.preventDefault();
    const target = eligibleItems.find((entry) => entry.key === selectedOrderKey) || eligibleItems[0];
    if (!target) {
      setReviewError("A paid and delivered order for this sneaker is required before submitting a review.");
      return;
    }
    setReviewBusy(true);
    setReviewError("");
    setReviewNotice("");
    try {
      await account.request(`/products/${encodeURIComponent(normalizedSlug)}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          orderId: target.orderId,
          orderItemId: target.orderItemId,
          rating: Number(reviewRating),
          title: reviewTitle.trim(),
          text: reviewText.trim(),
        }),
      });
      setReviewTitle("");
      setReviewText("");
      setReviewNotice("Thank you! Your verified buyer review has been published.");
      showToast?.("Verified review published.");
      await refreshLiveReviews();
    } catch (err) {
      setReviewError(err.message || "Could not submit review.");
    } finally {
      setReviewBusy(false);
    }
  }

  useEffect(() => {
    setProduct(catalogMatch);
    setProductError("");
    setProductLoading(!catalogMatch);
    setZoomed(false);
    setActiveAssetIndex(0);
    setImageFailed(false);
    setRatingFilter(0);
    setQuantity(1);
    setLiveReviews(null);
  }, [catalogMatch, normalizedSlug]);

  useEffect(() => {
    let active = true;
    async function loadProductAndReviews() {
      try {
        const productRes = await fetch(
          `${catalog.apiBase}/products/${encodeURIComponent(normalizedSlug)}`,
        );
        if (productRes.ok) {
          const payload = await productRes.json().catch(() => ({}));
          if (active && payload.product) {
            setProduct(normalizeCatalogProduct(payload.product));
            setProductError("");
          }
        } else if (productRes.status === 404 && !catalogMatch) {
          if (active) {
            setProduct(null);
            setProductError("The requested sneaker could not be found.");
          }
        }
      } catch {
        if (active && !catalogMatch) {
          setProductError("Unable to reach the product catalog right now.");
        }
      } finally {
        if (active) setProductLoading(false);
      }

      try {
        const reviewsRes = await fetch(
          `${catalog.apiBase}/products/${encodeURIComponent(normalizedSlug)}/reviews`,
        );
        if (reviewsRes.ok) {
          const reviewPayload = await reviewsRes.json().catch(() => null);
          if (active && reviewPayload?.summary && reviewPayload.summary.total > 0) {
            setLiveReviews(reviewPayload);
          }
        }
      } catch {
        // Keep demo review preview if backend is unavailable
      }
    }

    if (normalizedSlug) loadProductAndReviews();
    return () => {
      active = false;
    };
  }, [catalog.apiBase, catalogMatch, normalizedSlug]);

  useEffect(() => {
    if (!product) {
      setSelectedSize(null);
      return;
    }
    const firstAvailable = product.availableSizes.find(
      (size) => !product.unavailableSizes.includes(size),
    );
    setSelectedSize(firstAvailable ?? null);
  }, [product]);

  useEffect(() => {
    if (!product || !selectedSize) return;
    const entry = (product.sizeInventory || []).find(
      (item) => Number(item.size) === Number(selectedSize),
    );
    if (entry && entry.stock > 0) {
      setQuantity((q) => Math.min(Math.max(1, q), Math.min(10, entry.stock)));
    }
  }, [product, selectedSize]);

  useLayoutEffect(() => {
    if (!product || !pageRef.current) return undefined;
    const media = gsap.matchMedia();
    const context = gsap.context(() => {
      media.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          ".product-detail__visual-frame",
          { autoAlpha: 0, scale: 0.94, y: 18 },
          { autoAlpha: 1, duration: 0.55, ease: "power2.out", scale: 1, y: 0 },
        );
        gsap.fromTo(
          ".product-detail__info > *",
          { autoAlpha: 0, y: 16 },
          {
            autoAlpha: 1,
            duration: 0.45,
            ease: "power2.out",
            stagger: 0.05,
            y: 0,
          },
        );
      });
    }, pageRef);

    return () => {
      media.revert();
      context.revert();
    };
  }, [product?.id]);

  const usingLiveReviews = Boolean(liveReviews && liveReviews.summary.total > 0);
  const activeReviewSummary = useMemo(() => {
    if (usingLiveReviews) {
      const filtered = ratingFilter
        ? liveReviews.reviews.filter((review) => review.rating === ratingFilter)
        : liveReviews.reviews;
      return {
        average: liveReviews.summary.average,
        counts: liveReviews.summary.counts,
        total: liveReviews.summary.total,
        reviews: filtered,
      };
    }
    return getProductReviews(normalizedSlug, ratingFilter);
  }, [liveReviews, normalizedSlug, ratingFilter, usingLiveReviews]);

  const galleryAssets = useMemo(() => {
    if (!product?.image) return [];
    return [{ label: "Studio PNG", src: product.image }];
  }, [product]);

  const relatedProducts = useMemo(
    () => catalog.products.filter((item) => item.id !== normalizedSlug),
    [catalog.products, normalizedSlug],
  );

  if (productLoading) {
    return (
      <div className="page-container section-wrap product-detail-state" role="status">
        <p className="eyebrow">LEGENDS / PRODUCT DETAILS</p>
        <h1>Loading sneaker details…</h1>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="page-container section-wrap product-detail-state">
        <p className="eyebrow">LEGENDS / 404</p>
        <h1>Sneaker not found.</h1>
        <p className="product-detail-state__copy">
          {productError || "We could not find that model in the current LEGENDS catalog."}
        </p>
        <Link className="button button--primary" to="/collection">
          Back to collection <span aria-hidden="true">↗</span>
        </Link>
      </div>
    );
  }

  const currentAsset = galleryAssets[activeAssetIndex] || galleryAssets[0];
  const availableCount = product.availableSizes.filter(
    (size) => !product.unavailableSizes.includes(size),
  ).length;
  const selectedSizeEntry = (product.sizeInventory || []).find(
    (entry) => Number(entry.size) === Number(selectedSize),
  );
  const maxSelectableQty = selectedSizeEntry?.stock
    ? Math.min(10, selectedSizeEntry.stock)
    : 10;

  const specSections = [
    {
      title: "Product description",
      body: `${product.description} Part of LEGENDS Series ${product.number} in the ${product.colorway} colorway.`,
    },
    {
      title: "Materials",
      body: "Detailed material composition specifications are not recorded in the current catalog schema. Listed colorway: " + product.colorway + ".",
    },
    {
      title: "Design and features",
      body: `Series identifier L / ${product.number} (${product.name}) with accent tone ${product.accent}. Displayed using static 2D product photography (no 3D GLB/GLTF model is currently present).`,
    },
    {
      title: "Available sizes",
      body: `UK sizes ${product.availableSizes.join(", ")} listed in catalog (${availableCount} currently selectable; UK ${product.unavailableSizes.join(", ") || "none"} marked unavailable).`,
    },
    {
      title: "Care instructions",
      body: "Specific care instructions have not yet been published in the product catalog.",
    },
    {
      title: "Delivery information",
      body: "Supports Cash on Delivery (₹40 COD fee) and Online Payment via Razorpay (₹30 discount on orders above ₹100). Order delivery status is tracked by the server.",
    },
    {
      title: "Return policy",
      body: "No commercial return or exchange policy is finalized in this development storefront.",
    },
  ];

  function scrollToReviews() {
    reviewsRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div
      className="page-container product-detail-page"
      ref={pageRef}
      style={{ "--product-accent": product.accent }}
    >
      <div className="section-wrap">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link to="/home">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/collection">Collection</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{product.name}</span>
        </nav>

        <section className="product-detail__hero" aria-labelledby="product-detail-title">
          <div className="product-detail__gallery">
            <div
              className={`product-detail__visual-frame${zoomed ? " product-detail__visual-frame--zoomed" : ""}`}
            >
              <span className="product-detail__halo" aria-hidden="true" />
              <span className="product-detail__index" aria-hidden="true">
                {product.number}
              </span>
              {!imageFailed && currentAsset?.src ? (
                <button
                  aria-label={zoomed ? "Reset product image zoom" : "Zoom in on product image"}
                  className="product-detail__image-button"
                  onClick={() => setZoomed((current) => !current)}
                  type="button"
                >
                  <img
                    alt={`${product.name} sneaker in ${product.colorway}`}
                    className="product-detail__image"
                    decoding="async"
                    fetchPriority="high"
                    height="414"
                    onError={() => setImageFailed(true)}
                    src={currentAsset.src}
                    width="540"
                  />
                </button>
              ) : (
                <div className="product-image-fallback" role="img" aria-label={`${product.name} image unavailable`}>
                  {product.name}
                  <span>Product image unavailable</span>
                </div>
              )}
              <div className="product-detail__visual-bar">
                <span className="product-detail__media-note">
                  2D PRODUCT PHOTOGRAPHY · NO 3D MODEL
                </span>
                <button
                  className="product-detail__zoom-btn"
                  onClick={() => setZoomed((current) => !current)}
                  type="button"
                >
                  {zoomed ? "Reset zoom" : "Zoom image"}
                </button>
              </div>
            </div>

            {galleryAssets.length > 1 && (
              <div className="product-detail__thumbs" role="group" aria-label="Product image views">
                {galleryAssets.map((asset, index) => (
                  <button
                    aria-pressed={activeAssetIndex === index}
                    className={`product-detail__thumb${activeAssetIndex === index ? " product-detail__thumb--active" : ""}`}
                    key={asset.src}
                    onClick={() => {
                      setActiveAssetIndex(index);
                      setImageFailed(false);
                    }}
                    type="button"
                  >
                    <img alt={`${product.name} — ${asset.label}`} src={asset.src} />
                    <span>{asset.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="product-detail__info">
            <p className="eyebrow">LEGENDS / SERIES {product.number}</p>
            <h1 id="product-detail-title">{product.name}</h1>

            <div className="product-detail__price-row">
              <strong className="product-detail__price">
                ₹{product.demoPriceInr.toLocaleString("en-IN")}
              </strong>
              <span className="demo-badge">DEMO PRICE · NOT VERIFIED PRICING</span>
            </div>

            <button
              className="product-detail__rating-link"
              onClick={scrollToReviews}
              type="button"
            >
              <StarRating
                label={`${usingLiveReviews ? "Verified" : "Demo"} rating ${activeReviewSummary.average.toFixed(1)} out of 5 stars`}
                rating={activeReviewSummary.average}
              />
              <span>
                {activeReviewSummary.average.toFixed(1)} | {activeReviewSummary.total}{" "}
                {usingLiveReviews ? "Reviews" : "Demo Reviews"}
              </span>
              <span aria-hidden="true" className="product-detail__rating-arrow">
                ↓
              </span>
            </button>

            <p className="product-detail__colorway">
              <span>Colorway</span>
              <strong>{product.colorway}</strong>
            </p>

            <p className="product-detail__description">{product.description}</p>

            <fieldset className="size-picker product-detail__sizes">
              <legend>Select shoe size (UK)</legend>
              <div className="size-picker__options">
                {product.availableSizes.map((size) => {
                  const unavailable = product.unavailableSizes.includes(size);
                  return (
                    <button
                      aria-label={`UK size ${size}${unavailable ? ", unavailable" : ""}`}
                      aria-pressed={selectedSize === size}
                      className={`size-option${selectedSize === size ? " size-option--selected" : ""}`}
                      disabled={unavailable}
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      title={unavailable ? `UK ${size} unavailable` : `Select UK ${size}`}
                      type="button"
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
              <span className="size-picker__hint">
                {selectedSize
                  ? `UK ${selectedSize} available${selectedSizeEntry ? ` (${selectedSizeEntry.stock} in stock)` : ""}. Unavailable sizes are sold out.`
                  : "All sizes are currently sold out / unavailable."}
              </span>
            </fieldset>

            <div className="product-detail__quantity">
              <span>Quantity</span>
              <div className="cart-item__quantity" aria-label="Select quantity">
                <button
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1 || !selectedSize}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  type="button"
                >
                  −
                </button>
                <span aria-live="polite">{selectedSize ? quantity : 0}</span>
                <button
                  aria-label="Increase quantity"
                  disabled={!selectedSize || quantity >= maxSelectableQty}
                  onClick={() => setQuantity((q) => Math.min(maxSelectableQty, q + 1))}
                  type="button"
                >
                  +
                </button>
              </div>
            </div>

            <div className="product-detail__actions">
              <button
                className="button button--primary"
                disabled={!selectedSize}
                onClick={() => addToCart(product, selectedSize, quantity)}
                type="button"
              >
                Add to cart
              </button>
              <button
                className="button button--outline"
                disabled={!selectedSize}
                onClick={() => buyNow(product, selectedSize, quantity)}
                type="button"
              >
                Buy now <span aria-hidden="true">↗</span>
              </button>
            </div>
          </div>
        </section>

        <section className="product-specs" aria-labelledby="specs-title">
          <div className="product-specs__header">
            <p className="eyebrow">Catalog details</p>
            <h2 id="specs-title">Specifications &amp; information</h2>
          </div>
          <div className="product-specs__list">
            {specSections.map((section, idx) => (
              <details className="spec-item" key={section.title} open={idx < 2}>
                <summary>{section.title}</summary>
                <p>{section.body}</p>
              </details>
            ))}
          </div>
        </section>

        <section
          className="product-reviews product-reviews--page"
          id="reviews-section"
          ref={reviewsRef}
          aria-labelledby="reviews-title"
        >
          <div className="product-reviews__heading">
            <div>
              <p className="eyebrow">
                {usingLiveReviews ? "Verified customer feedback" : "Development sample data"}
              </p>
              <h2 id="reviews-title">Customer reviews &amp; ratings</h2>
            </div>
            <span className="demo-badge">
              {usingLiveReviews ? "VERIFIED PURCHASES" : "DEMO REVIEWS · NOT TESTIMONIALS"}
            </span>
          </div>

          <div className="review-summary">
            <div className="review-summary__score">
              <strong>{activeReviewSummary.average.toFixed(1)}</strong>
              <StarRating rating={activeReviewSummary.average} />
              <span>
                {activeReviewSummary.total}{" "}
                {usingLiveReviews ? "verified reviews" : "sample demo reviews"}
              </span>
            </div>
            <div className="review-summary__distribution" aria-label="Rating distribution filters">
              {activeReviewSummary.counts.map(({ rating, count }) => {
                const percentage = activeReviewSummary.total
                  ? (count / activeReviewSummary.total) * 100
                  : 0;
                return (
                  <button
                    aria-pressed={ratingFilter === rating}
                    className={`rating-filter${ratingFilter === rating ? " rating-filter--active" : ""}`}
                    key={rating}
                    onClick={() => setRatingFilter(ratingFilter === rating ? 0 : rating)}
                    type="button"
                  >
                    <span>{rating} star{rating === 1 ? "" : "s"}</span>
                    <span className="rating-filter__track" aria-hidden="true">
                      <span style={{ width: `${percentage}%` }} />
                    </span>
                    <span>{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {!usingLiveReviews && (
            <p className="review-demo-warning">
              No verified buyer reviews have been submitted in MongoDB for {product.name} yet.
              The entries below are fictional demo data for UI testing and are not genuine customer testimonials.
            </p>
          )}

          <div className="review-list">
            {activeReviewSummary.reviews.length ? (
              activeReviewSummary.reviews.map((review) => (
                <article className="review-item" key={review.id}>
                  <div className="review-item__top">
                    <div>
                      <h3>{review.title}</h3>
                      <p>{review.reviewer}</p>
                    </div>
                    <time dateTime={String(review.date)}>
                      {new Date(
                        typeof review.date === "string" && !review.date.includes("T")
                          ? `${review.date}T12:00:00`
                          : review.date,
                      ).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                  </div>
                  <StarRating
                    label={`${review.rating} out of 5 stars`}
                    rating={review.rating}
                    size="small"
                  />
                  <p className="review-item__text">{review.text}</p>
                  {review.verifiedPurchase && !review.isDemo && (
                    <span className="verified-purchase">Verified purchase</span>
                  )}
                  {review.isDemo && <span className="review-item__demo">Demo data</span>}
                </article>
              ))
            ) : (
              <p className="collection-empty" role="status">
                No reviews match this star rating filter.
              </p>
            )}
          </div>

          <form className="review-form" onSubmit={handleReviewSubmit}>
            <h3>Write a review</h3>
            {!account.isAuthenticated ? (
              <p className="review-form__disabled-note" role="status">
                <Link className="inline-accent-link" to="/account">
                  Sign in
                </Link>{" "}
                with a verified buyer account that has a paid and delivered order of {product.name} to leave a review.
              </p>
            ) : eligibleItems.length === 0 ? (
              <p className="review-form__disabled-note" role="status">
                Verified reviews unlock automatically once you have a paid and delivered order for {product.name}.
              </p>
            ) : (
              <>
                <p>Sharing a verified purchase review for {product.name}.</p>
                {reviewError && (
                  <p className="checkout-message checkout-message--error" role="alert">
                    {reviewError}
                  </p>
                )}
                {reviewNotice && (
                  <p className="checkout-message checkout-message--info" role="status">
                    {reviewNotice}
                  </p>
                )}
                <fieldset disabled={reviewBusy}>
                  {eligibleItems.length > 1 && (
                    <label>
                      Purchased item
                      <select
                        value={selectedOrderKey}
                        onChange={(e) => setSelectedOrderKey(e.target.value)}
                      >
                        {eligibleItems.map((entry) => (
                          <option key={entry.key} value={entry.key}>
                            Order #{entry.orderId.slice(-6).toUpperCase()} · UK {entry.size}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Rating
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                    >
                      {[5, 4, 3, 2, 1].map((rating) => (
                        <option key={rating} value={rating}>
                          {rating} star{rating === 1 ? "" : "s"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Review title
                    <input
                      maxLength={100}
                      minLength={3}
                      placeholder="A short summary"
                      required
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    Your review
                    <textarea
                      maxLength={2000}
                      minLength={10}
                      placeholder="Share your experience"
                      required
                      rows="3"
                      value={reviewText}
                      onChange={(e) => setReviewText(e.target.value)}
                    />
                  </label>
                  <button className="button button--primary" disabled={reviewBusy} type="submit">
                    {reviewBusy ? "Publishing…" : "Submit review"}
                  </button>
                </fieldset>
              </>
            )}
          </form>
        </section>

        <section className="related-products" aria-labelledby="related-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Explore the rest of the lineup</p>
              <h2 id="related-title">
                YOU MAY ALSO <span>LIKE</span>
              </h2>
            </div>
            <Link className="product-card__link" to="/collection">
              View all five <span aria-hidden="true">↗</span>
            </Link>
          </div>
          <div className="related-products__grid">
            {relatedProducts.map((other) => (
              <Link
                className="related-card"
                key={other.id}
                to={`/product/${other.id}`}
              >
                <div className="related-card__visual">
                  <img
                    alt={`${other.name} sneaker in ${other.colorway}`}
                    decoding="async"
                    height="169"
                    loading="lazy"
                    src={other.image}
                    width="220"
                  />
                  <span className="product-card__number">L / {other.number}</span>
                </div>
                <div className="related-card__body">
                  <div className="product-card__topline">
                    <h3>{other.name}</h3>
                    <span className="product-card__price">
                      ₹{other.demoPriceInr.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="product-card__colorway">{other.colorway}</p>
                  <span className="product-card__link">
                    Inspect pair <span aria-hidden="true">↗</span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default ProductDetailPage;
