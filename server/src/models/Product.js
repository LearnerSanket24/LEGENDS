import mongoose from "mongoose";

const sizeInventorySchema = new mongoose.Schema(
  {
    size: { type: Number, required: true, min: 1, max: 16 },
    stock: { type: Number, required: true, min: 0, default: 10, validate: Number.isInteger },
    available: { type: Boolean, required: true, default: true },
  },
  { _id: false },
);

const productSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true },
    number: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "Sneakers" },
    colorway: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    image: { type: String, required: true },
    demoPriceInr: { type: Number, required: true, min: 1 },
    availableSizes: [{ type: Number, min: 1, max: 16 }],
    unavailableSizes: [{ type: Number, min: 1, max: 16 }],
    sizeInventory: { type: [sizeInventorySchema], default: [] },
    accent: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

productSchema.index({ active: 1, slug: 1 });

export function normalizeSizeInventory(product) {
  const existing = new Map(
    (product?.sizeInventory || []).map((entry) => [Number(entry.size), entry]),
  );
  const unavailableSet = new Set((product?.unavailableSizes || []).map(Number));
  const baseSizes = Array.isArray(product?.availableSizes) && product.availableSizes.length
    ? [...new Set(product.availableSizes.map(Number))].sort((a, b) => a - b)
    : [...existing.keys()].sort((a, b) => a - b);

  return baseSizes.map((size) => {
    const stored = existing.get(size);
    if (stored) {
      const stock = Math.max(0, Number.isInteger(stored.stock) ? stored.stock : 0);
      const available = Boolean(stored.available) && stock > 0;
      return { size, stock, available };
    }
    const isUnavailable = unavailableSet.has(size);
    return {
      size,
      stock: isUnavailable ? 0 : 10,
      available: !isUnavailable,
    };
  });
}

export default mongoose.model("Product", productSchema);
