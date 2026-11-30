import { useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import ProductCollection from "../components/ProductCollection.jsx";
import { useStore } from "../context/StoreContext.jsx";

function CollectionPage() {
  const pageRef = useRef(null);
  const {
    addToCart,
    buyNow,
    catalog,
    filteredProducts,
    reviewSummaries,
    searchQuery,
    setSearchQuery,
  } = useStore();

  useLayoutEffect(() => {
    const media = gsap.matchMedia();
    const context = gsap.context(() => {
      media.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          ".product-card",
          { autoAlpha: 0, y: 20 },
          {
            autoAlpha: 1,
            duration: 0.45,
            ease: "power2.out",
            stagger: 0.06,
            y: 0,
          },
        );
      });
    }, pageRef);

    return () => {
      media.revert();
      context.revert();
    };
  }, []);

  return (
    <div className="page-container" ref={pageRef}>
      <ProductCollection
        catalogLoading={catalog.loading}
        catalogSource={catalog.source}
        onAddToCart={addToCart}
        onBuyNow={buyNow}
        onClearSearch={() => setSearchQuery("")}
        products={filteredProducts}
        reviewSummaries={reviewSummaries}
        searchQuery={searchQuery}
      />
    </div>
  );
}

export default CollectionPage;
