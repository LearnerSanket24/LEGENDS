import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ThreeSneakerStage from "../components/ThreeSneakerStage.jsx";
import { useStore } from "../context/StoreContext.jsx";
import { products as fallbackProducts } from "../data/products.js";
import "./HomePage.css";

const SECTION_IDS = ["hero", "s2", "s3", "s4"];

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function getAvailableSizes(product) {
  if (!product) return [];
  const inventory = product.sizeInventory || [];
  if (inventory.length) {
    return inventory.map((entry) => ({
      size: Number(entry.size),
      available: Boolean(entry.available && entry.stock > 0),
      stock: Number(entry.stock || 0),
    }));
  }
  const unavailable = new Set((product.unavailableSizes || []).map(Number));
  return (product.availableSizes || []).map((s) => ({
    size: Number(s),
    available: !unavailable.has(Number(s)),
    stock: unavailable.has(Number(s)) ? 0 : 10,
  }));
}

function HomePage() {
  const { addToCart, buyNow, catalog } = useStore();
  const products = catalog.products?.length ? catalog.products : fallbackProducts;

  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [webglFailed, setWebglFailed] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [visibleSections, setVisibleSections] = useState({
    s2: false,
    s3: false,
    s4: false,
  });

  const spinControlRef = useRef(null);
  const dragStateRef = useRef({ active: false, lastX: 0 });
  const textPathRef = useRef(null);

  const handleModelReady = useCallback(() => setModelReady(true), []);
  const handleWebGLError = useCallback(() => setWebglFailed(true), []);

  const activeProduct = products[activeIndex % products.length] || products[0];
  const sizeEntries = useMemo(() => getAvailableSizes(activeProduct), [activeProduct]);

  useEffect(() => {
    const firstAvailable = sizeEntries.find((entry) => entry.available);
    setSelectedSize(firstAvailable ? firstAvailable.size : null);
    setQuantity(1);
  }, [activeProduct?.id, sizeEntries]);

  const selectedSizeStock = useMemo(() => {
    const match = sizeEntries.find((entry) => entry.size === selectedSize);
    return match?.stock || 10;
  }, [selectedSize, sizeEntries]);

  // Continuous curved SVG ribbon marquee animation
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const textPath = textPathRef.current;
    if (reducedMotion || !textPath) return undefined;

    let rafId = 0;
    let last = performance.now();
    let offset = 0;
    let cycleLength = 520;

    const measure = () => {
      try {
        const textNode = textPath.parentElement;
        if (textNode?.getComputedTextLength) {
          const total = textNode.getComputedTextLength();
          if (total > 0) cycleLength = total / 5;
        }
      } catch {
        // Fallback cycle length
      }
    };
    measure();
    if (document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }

    function step(now) {
      rafId = window.requestAnimationFrame(step);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      offset -= 70 * dt;
      if (offset <= -cycleLength) offset += cycleLength;
      textPath.setAttribute("startOffset", `${offset.toFixed(1)}px`);
    }
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Scroll-triggered reveal for sections 2-4
  useEffect(() => {
    const targets = ["s2", "s3", "s4"]
      .map((id) => ({ id, el: document.querySelector(`#${id} .legends-story-copy`) }))
      .filter((entry) => entry.el);

    if (!targets.length || typeof IntersectionObserver === "undefined") {
      setVisibleSections({ s2: true, s3: true, s4: true });
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const key = entry.target.dataset.sectionKey;
            if (key) {
              setVisibleSections((prev) => ({ ...prev, [key]: true }));
              observer.unobserve(entry.target);
            }
          }
        });
      },
      { threshold: 0.35 },
    );

    targets.forEach(({ id, el }) => {
      el.dataset.sectionKey = id;
      observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  function handleSelectProduct(index) {
    setActiveIndex(index);
    spinControlRef.current?.nudge(Math.PI / 2);
  }

  function handleArrow(direction) {
    const step = direction > 0 ? Math.PI / 2 : -Math.PI / 2;
    spinControlRef.current?.nudge(step);
    setActiveIndex((prev) => (prev + direction + products.length) % products.length);
  }

  function handleDragStart(event) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragStateRef.current = { active: true, lastX: event.clientX };
  }

  function handleDragMove(event) {
    if (!dragStateRef.current.active) return;
    const dx = event.clientX - dragStateRef.current.lastX;
    dragStateRef.current.lastX = event.clientX;
    spinControlRef.current?.setDragDelta(dx);
  }

  function handleDragEnd() {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    spinControlRef.current?.endDrag();
  }

  const maxQty = Math.max(1, Math.min(9, selectedSizeStock));

  return (
    <div
      className="legends-home"
      style={{ "--product-accent": activeProduct?.accent || "#ff6700" }}
    >
      {!webglFailed ? (
        <ThreeSneakerStage
          onModelReady={handleModelReady}
          onWebGLError={handleWebGLError}
          product={activeProduct}
          sectionIds={SECTION_IDS}
          spinControlRef={spinControlRef}
        />
      ) : (
        <div aria-hidden="true" className="legends-fallback-stage">
          <img alt={activeProduct?.name || "LEGENDS sneaker"} src={activeProduct?.image} />
        </div>
      )}

      {/* SECTION 1: HERO 3D TURNTABLE & QUICK SHOP */}
      <section
        aria-labelledby="home-hero-title"
        className="legends-home-section legends-home-section--clipped"
        id="hero"
      >
        <div aria-hidden="true" className="legends-home-bg legends-home-bg--hero" />

        <div
          aria-label="Drag left or right to rotate 3D sneaker"
          className="legends-hero-drag-zone"
          onPointerCancel={handleDragEnd}
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          role="slider"
          aria-valuetext="Interactive 3D sneaker view"
        />

        {!modelReady && !webglFailed && (
          <div className="legends-model-loading" role="status">
            Loading 3D sneaker…
          </div>
        )}

        <h1 className="legends-hero-headline" id="home-hero-title">
          MOVE
          <br />
          <span>BEYOND.</span>
        </h1>

        <div aria-hidden="true" className="legends-hero-badge legends-hero-badge--tl">
          SERIES {activeProduct?.number || "01"} / 05
        </div>
        <div aria-hidden="true" className="legends-hero-badge legends-hero-badge--tr">
          {activeProduct?.name} · {activeProduct?.colorway}
        </div>
        <div aria-hidden="true" className="legends-hero-badge legends-hero-badge--br">
          3D INTERACTIVE · DRAG TO SPIN
        </div>

        <svg
          aria-hidden="true"
          className="legends-orbit-ring"
          viewBox="0 0 900 130"
        >
          <ellipse
            cx="450"
            cy="65"
            fill="none"
            rx="446"
            ry="60"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        <button
          aria-label="Drag left or right to spin the 3D sneaker display"
          className="legends-drag-handle"
          onPointerCancel={handleDragEnd}
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          title="Drag to spin 3D display"
          type="button"
        >
          <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
            <path d="M7.5 5.5 3 10l4.5 4.5zM12.5 5.5 17 10l-4.5 4.5z" fill="currentColor" />
          </svg>
        </button>

        {/* Bottom-left: Colorway Thumbnails + Highlight */}
        <div aria-label="Choose sneaker model" className="legends-thumbs" role="group">
          {products.slice(0, 5).map((item, idx) => (
            <button
              aria-label={`Select ${item.name}`}
              aria-pressed={activeIndex % products.length === idx}
              className={`legends-thumb${activeIndex % products.length === idx ? " legends-thumb--active" : ""}`}
              key={item.id}
              onClick={() => handleSelectProduct(idx)}
              type="button"
            >
              <img alt={item.name} src={item.image} />
            </button>
          ))}
        </div>

        <p className="legends-hero-review">
          <strong>{activeProduct?.name} · {activeProduct?.colorway}</strong>
          “{activeProduct?.description}”
        </p>

        {/* Bottom-center: Live Price & Quantity Stepper */}
        <div className="legends-hero-center">
          <p className="legends-hero-price">{formatInr(activeProduct?.demoPriceInr)}</p>
          <div aria-label="Select quantity" className="legends-stepper">
            <button
              aria-label="Decrease quantity"
              disabled={quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              type="button"
            >
              −
            </button>
            <span aria-live="polite">{quantity}</span>
            <button
              aria-label="Increase quantity"
              disabled={quantity >= maxQty}
              onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
              type="button"
            >
              +
            </button>
          </div>
        </div>

        {/* Bottom-right: Quarter-Turn Arrows, UK Size Chips, Add to Bag / Buy Now */}
        <div className="legends-hero-right">
          <div className="legends-arrows">
            <button
              aria-label="Previous sneaker and spin left"
              className="legends-arrow-btn legends-arrow-btn--outline"
              onClick={() => handleArrow(-1)}
              type="button"
            >
              <svg aria-hidden="true" height="20" viewBox="0 0 24 24" width="20">
                <path
                  d="M19 12H5m6 6-6-6 6-6"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.2"
                />
              </svg>
            </button>
            <button
              aria-label="Next sneaker and spin right"
              className="legends-arrow-btn legends-arrow-btn--solid"
              onClick={() => handleArrow(1)}
              type="button"
            >
              <svg aria-hidden="true" height="20" viewBox="0 0 24 24" width="20">
                <path
                  d="M5 12h14m-6-6 6 6-6 6"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2.2"
                />
              </svg>
            </button>
          </div>

          <div aria-label="Select UK shoe size" className="legends-size-chips" role="group">
            {sizeEntries.map((entry) => (
              <button
                aria-pressed={selectedSize === entry.size}
                className={`legends-size-chip${selectedSize === entry.size ? " legends-size-chip--active" : ""}`}
                disabled={!entry.available}
                key={entry.size}
                onClick={() => setSelectedSize(entry.size)}
                type="button"
              >
                UK {entry.size}
              </button>
            ))}
          </div>

          <div className="legends-hero-ctas">
            <button
              className="legends-pill-cta legends-pill-cta--secondary"
              disabled={!selectedSize}
              onClick={() => addToCart(activeProduct, selectedSize, quantity)}
              type="button"
            >
              Add to bag
            </button>
            <button
              className="legends-pill-cta legends-pill-cta--primary"
              disabled={!selectedSize}
              onClick={() => buyNow(activeProduct, selectedSize, quantity)}
              type="button"
            >
              Buy now <span aria-hidden="true">↗</span>
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 2: RIBBON MARQUEE & CRAFT STORY */}
      <section
        aria-labelledby="s2-title"
        className="legends-home-section legends-home-section--open"
        id="s2"
      >
        <div aria-hidden="true" className="legends-home-bg legends-home-bg--s2" />

        <div aria-hidden="true" className="legends-ribbon">
          <svg preserveAspectRatio="none" viewBox="0 0 1440 260">
            <path
              d="M-260 70 C 120 30, 380 210, 760 190 S 1300 40, 1700 70"
              fill="none"
              id="legends-ribbon-path"
              stroke="#F4EFE4"
              strokeWidth="128"
            />
            <text
              dy="26"
              fill="#070D0D"
              fontFamily="'Barlow Condensed', sans-serif"
              fontSize="74"
              fontWeight="900"
              letterSpacing="4"
            >
              <textPath href="#legends-ribbon-path" ref={textPathRef}>
                MOVE BEYOND WITH LEGENDS — MOVE BEYOND WITH LEGENDS — MOVE BEYOND WITH LEGENDS — MOVE BEYOND WITH LEGENDS — MOVE BEYOND WITH LEGENDS —
              </textPath>
            </text>
          </svg>
        </div>

        <div
          className={`legends-story-copy legends-story-copy--left${visibleSections.s2 ? " legends-story-copy--visible" : ""}`}
        >
          <p className="legends-story-eyebrow">LEGENDS / PRECISION CRAFT</p>
          <h2 id="s2-title">
            Discover the
            <br />
            stride in <span>every</span>
            <br />
            detail.
          </h2>
          <p>
            Sculpted dark-first silhouettes engineered in small drops. From the
            Blaze Orange Phoenix to the stealth-matte Raptor, every pair pairs
            responsive cushioning with relentless presence.
          </p>
          <Link className="legends-pill-cta legends-pill-cta--primary" to="/collection">
            Discover collection <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>

      {/* SECTION 3: ENGINEERED GRIP & WAVE BOUNDARY */}
      <section
        aria-labelledby="s3-title"
        className="legends-home-section legends-home-section--open"
        id="s3"
      >
        <div aria-hidden="true" className="legends-home-bg legends-home-bg--s3" />

        <div
          className={`legends-story-copy legends-story-copy--right${visibleSections.s3 ? " legends-story-copy--visible" : ""}`}
        >
          <p className="legends-story-eyebrow">LEGENDS / PERFORMANCE ARCHITECTURE</p>
          <h2 id="s3-title">
            A silhouette
            <br />
            that <span>moves</span>
            <br />
            differently.
          </h2>
          <p>
            Breathable multi-zone uppers, locked-in UK sizing from 6 to 11, and
            live stock verification backed by instant Razorpay checkout or Cash
            on Delivery across India.
          </p>
          <Link
            className="legends-pill-cta legends-pill-cta--primary"
            to={`/product/${activeProduct?.id || "phoenix"}`}
          >
            Inspect {activeProduct?.name || "Phoenix"} <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div aria-hidden="true" className="legends-wave">
          <svg preserveAspectRatio="none" viewBox="0 0 1440 300">
            <path
              d="M-80 150 C 140 60, 330 40, 560 110 S 980 250, 1180 170 S 1420 40, 1540 80"
              fill="none"
              stroke="#F4EFE4"
              strokeLinecap="round"
              strokeWidth="120"
            />
          </svg>
        </div>
      </section>

      {/* SECTION 4: COLLECTOR'S VAULT */}
      <section
        aria-labelledby="s4-title"
        className="legends-home-section legends-home-section--clipped"
        id="s4"
      >
        <div aria-hidden="true" className="legends-home-bg legends-home-bg--s4" />

        <div
          className={`legends-story-copy legends-story-copy--s4${visibleSections.s4 ? " legends-story-copy--visible" : ""}`}
        >
          <p className="legends-story-eyebrow">LEGENDS / SERIES 001—005</p>
          <h2 id="s4-title">
            Designed to
            <br />
            be seen. <span>Built</span>
            <br />
            to outlast.
          </h2>
          <p>
            Every pair ships in a serialized LEGENDS collector presentation
            with OTP-verified doorstep delivery tracking and verified buyer
            reviews.
          </p>
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <a className="legends-pill-cta legends-pill-cta--primary" href="#hero">
              Explore 3D showcase ↑
            </a>
            <Link className="legends-pill-cta legends-pill-cta--secondary" to="/showcase">
              Full series story ↗
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default HomePage;
