import { useCallback, useEffect, useMemo, useState } from "react";
import { products as defaultProducts } from "../data/products.js";

const storageKey = "legends-demo-cart-v1";

function readCart(productLookup) {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(stored)) throw new Error("Saved cart has an invalid format.");

    return {
      error: "",
      items: stored.filter((item) => {
        const product = productLookup.get(item.productId);
        return (
          product &&
          product.availableSizes.includes(Number(item.size)) &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          item.quantity <= 10
        );
      }),
    };
  } catch {
    return {
      error: "Saved cart data could not be read. A new demo cart has been started.",
      items: [],
    };
  }
}

export function useCart(catalogProducts = defaultProducts) {
  const productById = useMemo(
    () => new Map(catalogProducts.map((product) => [product.id, product])),
    [catalogProducts],
  );
  const [cart, setCart] = useState(() => readCart(productById));
  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.items.reduce((sum, item) => {
    const product = productById.get(item.productId);
    return sum + (product?.demoPriceInr || 0) * item.quantity;
  }, 0);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart.items));
    } catch {
      setCart((current) => ({
        ...current,
        error: "Cart changes cannot be saved in this browser session.",
      }));
    }
  }, [cart.items]);

  const addItem = useCallback((product, size, quantity = 1) => {
    const selectedSize = Number(size);
    const sizeEntry = (product?.sizeInventory || []).find(
      (entry) => Number(entry.size) === selectedSize,
    );
    const maxStock = sizeEntry ? Math.min(10, Math.max(0, Number(sizeEntry.stock) || 0)) : 10;

    if (
      !product ||
      !product.availableSizes.includes(selectedSize) ||
      product.unavailableSizes.includes(selectedSize) ||
      (sizeEntry && (!sizeEntry.available || sizeEntry.stock <= 0)) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > maxStock
    ) {
      setCart((current) => ({
        ...current,
        error:
          maxStock === 0
            ? `UK size ${selectedSize} is currently out of stock.`
            : `Choose an available shoe size and a quantity from 1 to ${maxStock}.`,
      }));
      return false;
    }

    setCart((current) => {
      const existing = current.items.findIndex(
        (item) => item.productId === product.id && item.size === selectedSize,
      );
      if (existing < 0) {
        return {
          error: "",
          items: [
            ...current.items,
            { productId: product.id, size: selectedSize, quantity },
          ],
        };
      }

      const items = [...current.items];
      items[existing] = {
        ...items[existing],
        quantity: Math.min(maxStock, items[existing].quantity + quantity),
      };
      return { error: "", items };
    });
    return true;
  }, []);

  const updateQuantity = useCallback((productId, size, quantity) => {
    const nextQuantity = Number(quantity);
    const product = productById.get(productId);
    const sizeEntry = (product?.sizeInventory || []).find(
      (entry) => Number(entry.size) === Number(size),
    );
    const maxStock = sizeEntry ? Math.min(10, Math.max(0, Number(sizeEntry.stock) || 0)) : 10;

    if (!Number.isInteger(nextQuantity) || nextQuantity < 1 || nextQuantity > maxStock) {
      setCart((current) => ({
        ...current,
        error:
          maxStock === 0
            ? "This shoe size is currently out of stock."
            : `Cart quantities for this size must be between 1 and ${maxStock}.`,
      }));
      return;
    }

    setCart((current) => ({
      error: "",
      items: current.items.map((item) =>
        item.productId === productId && item.size === Number(size)
          ? { ...item, quantity: nextQuantity }
          : item,
      ),
    }));
  }, [productById]);

  const removeItem = useCallback((productId, size) => {
    setCart((current) => ({
      error: "",
      items: current.items.filter(
        (item) => !(item.productId === productId && item.size === Number(size)),
      ),
    }));
  }, [productById]);

  return {
    error: cart.error,
    itemCount,
    items: cart.items,
    subtotal,
    addItem,
    removeItem,
    updateQuantity,
  };
}
