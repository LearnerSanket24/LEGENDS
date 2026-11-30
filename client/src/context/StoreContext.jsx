import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAccount } from "../hooks/useAccount.js";
import { useCart } from "../hooks/useCart.js";
import { useCatalog } from "../hooks/useCatalog.js";
import { getProductReviews } from "../utils/reviews.js";

const buyNowStorageKey = "legends-buy-now-v1";
const StoreContext = createContext(null);

function readBuyNowSelection() {
  try {
    const raw = sessionStorage.getItem(buyNowStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }) {
  const navigate = useNavigate();
  const catalog = useCatalog();
  const cart = useCart(catalog.products);
  const account = useAccount();
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState("");
  const [buyNowItems, setBuyNowItems] = useState(readBuyNowSelection);

  const reviewSummaries = useMemo(
    () =>
      Object.fromEntries(
        catalog.products.map((product) => [product.id, getProductReviews(product.id)]),
      ),
    [catalog.products],
  );

  const cartItems = useMemo(
    () =>
      cart.items.flatMap((item) => {
        const product = catalog.products.find((entry) => entry.id === item.productId);
        return product ? [{ ...item, product }] : [];
      }),
    [cart.items, catalog.products],
  );

  const resolvedBuyNowItems = useMemo(() => {
    if (!buyNowItems?.length) return null;
    const mapped = buyNowItems.flatMap((item) => {
      const product = catalog.products.find((entry) => entry.id === item.productId);
      return product ? [{ ...item, product }] : [];
    });
    return mapped.length ? mapped : null;
  }, [buyNowItems, catalog.products]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return catalog.products;
    return catalog.products.filter((product) =>
      `${product.name} ${product.colorway}`.toLowerCase().includes(query),
    );
  }, [catalog.products, searchQuery]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((message) => {
    setToast(message);
  }, []);

  const clearBuyNow = useCallback(() => {
    setBuyNowItems(null);
    try {
      sessionStorage.removeItem(buyNowStorageKey);
    } catch {
      // Ignore unavailable sessionStorage
    }
  }, []);

  const addToCart = useCallback(
    (product, size, quantity = 1) => {
      const added = cart.addItem(product, size, quantity);
      setToast(
        added
          ? `${product.name}, UK size ${size} (qty ${quantity}), added to your bag.`
          : "Choose an available shoe size and valid quantity before adding to bag.",
      );
      return added;
    },
    [cart],
  );

  const buyNow = useCallback(
    (product, size, quantity = 1) => {
      const selectedSize = Number(size);
      if (!addToCart(product, selectedSize, quantity)) return false;
      const selection = [{ productId: product.id, size: selectedSize, quantity }];
      setBuyNowItems(selection);
      try {
        sessionStorage.setItem(buyNowStorageKey, JSON.stringify(selection));
      } catch {
        // Ignore unavailable sessionStorage
      }
      navigate("/checkout", { state: { mode: "buy-now" } });
      return true;
    },
    [addToCart, navigate],
  );

  const beginCartCheckout = useCallback(() => {
    clearBuyNow();
    navigate("/checkout", { state: { mode: "cart" } });
  }, [clearBuyNow, navigate]);

  const completeCheckout = useCallback(
    (items) => {
      items.forEach((item) => cart.removeItem(item.product.id, item.size));
      clearBuyNow();
      setToast("Order status updated by the checkout flow.");
    },
    [cart, clearBuyNow],
  );

  const value = {
    account,
    addToCart,
    beginCartCheckout,
    buyNow,
    buyNowItems: resolvedBuyNowItems,
    cart,
    cartItems,
    catalog,
    clearBuyNow,
    completeCheckout,
    filteredProducts,
    reviewSummaries,
    searchQuery,
    setSearchQuery,
    showToast,
    toast,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider.");
  return ctx;
}
