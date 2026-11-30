import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSizeInventory } from "./Product.js";

test("derives sizeInventory from availableSizes and unavailableSizes when absent", () => {
  const derived = normalizeSizeInventory({
    availableSizes: [6, 7, 8],
    unavailableSizes: [8],
  });
  assert.deepEqual(derived, [
    { size: 6, stock: 10, available: true },
    { size: 7, stock: 10, available: true },
    { size: 8, stock: 0, available: false },
  ]);
});

test("forces size unavailable when stock is zero", () => {
  const normalized = normalizeSizeInventory({
    availableSizes: [6, 7],
    unavailableSizes: [],
    sizeInventory: [
      { size: 6, stock: 5, available: true },
      { size: 7, stock: 0, available: true },
    ],
  });
  assert.deepEqual(normalized, [
    { size: 6, stock: 5, available: true },
    { size: 7, stock: 0, available: false },
  ]);
});
