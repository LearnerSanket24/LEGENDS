import { useCallback, useEffect, useState } from "react";
import { products as fallbackProducts } from "../data/products.js";
import { API_BASE_URL, fetchWithColdStartRetry } from "../utils/apiBase.js";

const apiBase = API_BASE_URL;
const fallbackBySlug = new Map(fallbackProducts.map((item) => [item.id, item]));

function toPngAssetPath(path) {
  if (typeof path !== "string" || !path) return "";
  return path.replace(/\.webp(\?.*)?$/i, ".png$1");
}

export function normalizeCatalogProduct(raw) {
  if (!raw) return null;
  const id = String(raw.slug || raw.id || "").toLowerCase();
  const local = fallbackBySlug.get(id);
  const rawImage = toPngAssetPath(raw.image);
  const image = rawImage || local?.image || "";
  const availableSizes = Array.isArray(raw.availableSizes)
    ? raw.availableSizes
    : local?.availableSizes || [];
  const unavailableSizes = Array.isArray(raw.unavailableSizes)
    ? raw.unavailableSizes
    : local?.unavailableSizes || [];
  const sizeInventory = Array.isArray(raw.sizeInventory) && raw.sizeInventory.length
    ? raw.sizeInventory
    : availableSizes.map((size) => ({
        size,
        stock: unavailableSizes.includes(size) ? 0 : 10,
        available: !unavailableSizes.includes(size),
      }));

  return {
    _id: raw._id || local?._id || id,
    id,
    slug: id,
    number: raw.number || local?.number || "00",
    name: raw.name || local?.name || id,
    category: raw.category || local?.category || "Sneakers",
    colorway: raw.colorway || local?.colorway || "",
    description: raw.description || local?.description || "",
    image,
    accent: raw.accent || local?.accent || "#ff6700",
    demoPriceInr: Number(raw.demoPriceInr ?? local?.demoPriceInr ?? 0),
    availableSizes,
    unavailableSizes,
    sizeInventory,
    active: raw.active !== false,
  };
}

export function useCatalog() {
  const [products, setProducts] = useState(() =>
    fallbackProducts.map((item) => normalizeCatalogProduct(item)),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [source, setSource] = useState("fallback");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetchWithColdStartRetry(`${apiBase}/products`);
      const contentType = response.headers.get("content-type") || "";
      const payload = await response.json().catch(() => ({}));
      if (response.ok && contentType.includes("text/html")) {
        throw new Error(
          "Backend API returned HTML instead of JSON. Verify /api routes are served before the SPA fallback.",
        );
      }
      if (!response.ok) {
        throw new Error(payload.error || "Unable to load product catalog.");
      }
      if (Array.isArray(payload.products)) {
        setProducts(payload.products.map(normalizeCatalogProduct).filter(Boolean));
        setSource("api");
      } else {
        setSource("fallback");
      }
    } catch (fetchError) {
      setError(fetchError.message);
      setSource("fallback");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    apiBase,
    error,
    loading,
    products,
    refresh,
    source,
  };
}
