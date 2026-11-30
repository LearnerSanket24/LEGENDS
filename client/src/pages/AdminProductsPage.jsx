import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "../context/StoreContext.jsx";

const STANDARD_UK_SIZES = [6, 7, 8, 9, 10, 11];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function slugifyName(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function buildDefaultSizes() {
  return STANDARD_UK_SIZES.map((size) => ({
    size,
    selected: true,
    stock: 10,
    available: true,
  }));
}

function buildEmptyForm() {
  return {
    name: "",
    slug: "",
    slugEdited: false,
    description: "",
    demoPriceInr: "",
    category: "Sneakers",
    colorway: "Blaze Orange / Black",
    accent: "#ff6700",
    image: "",
    active: true,
    sizes: buildDefaultSizes(),
  };
}

export default function AdminProductsPage() {
  const { account, catalog, showToast } = useStore();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Per-product inventory drafts: { [productId]: Array<{ size, stock, available }> }
  const [inventoryDrafts, setInventoryDrafts] = useState({});
  const [savingInventoryId, setSavingInventoryId] = useState("");
  const [togglingId, setTogglingId] = useState("");

  // Add / Edit product modal state
  const [modalMode, setModalMode] = useState(null); // "create" | "edit" | null
  const [editingProductId, setEditingProductId] = useState("");
  const [form, setForm] = useState(buildEmptyForm);
  const [formError, setFormError] = useState("");
  const [submittingForm, setSubmittingForm] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const syncDraftsFromProducts = useCallback((list) => {
    const next = {};
    for (const product of list) {
      next[product.id] = (product.sizeInventory || []).map((entry) => ({
        size: Number(entry.size),
        stock: Number(entry.stock),
        available: Boolean(entry.available) && Number(entry.stock) > 0,
      }));
    }
    setInventoryDrafts(next);
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await account.request("/admin/products");
      const list = Array.isArray(data.products) ? data.products : [];
      setProducts(list);
      syncDraftsFromProducts(list);
    } catch (err) {
      setError(err.message || "Failed to load products from MongoDB.");
    } finally {
      setLoading(false);
    }
  }, [account, syncDraftsFromProducts]);

  useEffect(() => {
    if (account?.user?.role === "admin") {
      loadProducts();
    }
  }, [account?.user?.role, loadProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((product) => {
      if (statusFilter === "active" && !product.active) return false;
      if (statusFilter === "draft" && product.active) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.slug.toLowerCase().includes(q) ||
        (product.category || "").toLowerCase().includes(q) ||
        (product.colorway || "").toLowerCase().includes(q)
      );
    });
  }, [products, search, statusFilter]);

  function updateSizeDraft(productId, size, updater) {
    setInventoryDrafts((prev) => {
      const current = prev[productId] || [];
      return {
        ...prev,
        [productId]: current.map((entry) =>
          entry.size === size ? updater(entry) : entry,
        ),
      };
    });
  }

  function handleToggleSizeAvailability(productId, size) {
    updateSizeDraft(productId, size, (entry) => {
      if (entry.available) {
        return { ...entry, available: false, stock: 0 };
      }
      return {
        ...entry,
        available: true,
        stock: entry.stock > 0 ? entry.stock : 1,
      };
    });
  }

  function handleStockInputChange(productId, size, rawValue) {
    const parsed = rawValue === "" ? 0 : Math.max(0, Number.parseInt(rawValue, 10) || 0);
    updateSizeDraft(productId, size, (entry) => ({
      ...entry,
      stock: parsed,
      available: parsed > 0 ? true : false,
    }));
  }

  async function handleSaveInventory(product) {
    const draft = inventoryDrafts[product.id];
    if (!draft?.length) return;
    setSavingInventoryId(product.id);
    try {
      const payload = {
        sizes: draft.map((entry) => ({
          size: Number(entry.size),
          stock: Math.max(0, Number.parseInt(entry.stock, 10) || 0),
          available: Boolean(entry.available) && Number(entry.stock) > 0,
        })),
      };
      const result = await account.request(`/admin/products/${product.id}/inventory`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (result.product) {
        setProducts((prev) =>
          prev.map((item) => (item.id === product.id ? result.product : item)),
        );
        setInventoryDrafts((prev) => ({
          ...prev,
          [product.id]: result.product.sizeInventory.map((entry) => ({ ...entry })),
        }));
      }
      await catalog.refresh();
      showToast(result.message || `Inventory saved for ${product.name}.`);
    } catch (err) {
      showToast(err.message || "Could not save inventory.");
    } finally {
      setSavingInventoryId("");
    }
  }

  async function handleToggleProductStatus(product) {
    setTogglingId(product.id);
    try {
      const result = await account.request(`/admin/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !product.active }),
      });
      if (result.product) {
        setProducts((prev) =>
          prev.map((item) => (item.id === product.id ? result.product : item)),
        );
      }
      await catalog.refresh();
      showToast(
        `${product.name} is now ${result.product?.active ? "Active (visible in store)" : "Draft (hidden from store)"}.`,
      );
    } catch (err) {
      showToast(err.message || "Failed to update product status.");
    } finally {
      setTogglingId("");
    }
  }

  function openCreateModal() {
    setModalMode("create");
    setEditingProductId("");
    setForm(buildEmptyForm());
    setFormError("");
  }

  function openEditModal(product) {
    setModalMode("edit");
    setEditingProductId(product.id);
    setForm({
      name: product.name || "",
      slug: product.slug || "",
      slugEdited: true,
      description: product.description || "",
      demoPriceInr: String(product.demoPriceInr || ""),
      category: product.category || "Sneakers",
      colorway: product.colorway || "Blaze Orange / Black",
      accent: product.accent || "#ff6700",
      image: product.image || "",
      active: product.active !== false,
      sizes: (product.sizeInventory || []).map((entry) => ({
        size: Number(entry.size),
        selected: true,
        stock: Number(entry.stock),
        available: Boolean(entry.available),
      })),
    });
    setFormError("");
  }

  function handleImageFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setFormError("Please upload a PNG, JPG, or WebP image file.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFormError("Image file must be 2 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm((prev) => ({ ...prev, image: reader.result }));
        setFormError("");
      }
    };
    reader.onerror = () => {
      setFormError("Failed to read the selected image file.");
    };
    reader.readAsDataURL(file);
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    setFormError("");

    const trimmedName = form.name.trim();
    const trimmedSlug = form.slug.trim().toLowerCase();
    const trimmedDescription = form.description.trim();
    const price = Number.parseInt(form.demoPriceInr, 10);

    if (trimmedName.length < 2) {
      setFormError("Exact product name is required (at least 2 characters).");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmedSlug)) {
      setFormError("Product slug must be lowercase letters, numbers, and hyphens only (e.g. apex-runner).");
      return;
    }
    if (trimmedDescription.length < 5) {
      setFormError("Product description must be at least 5 characters.");
      return;
    }
    if (!Number.isInteger(price) || price < 1) {
      setFormError("Price must be a positive whole number in INR.");
      return;
    }
    if (!form.image.trim()) {
      setFormError("Please upload a product image or provide a valid image path/URL.");
      return;
    }

    setSubmittingForm(true);
    try {
      if (modalMode === "create") {
        const selectedSizes = form.sizes.filter((entry) => entry.selected);
        if (!selectedSizes.length) {
          setFormError("Select at least one shoe size.");
          setSubmittingForm(false);
          return;
        }
        const sizeInventory = selectedSizes.map((entry) => {
          const stock = Math.max(0, Number.parseInt(entry.stock, 10) || 0);
          return {
            size: entry.size,
            stock,
            available: stock > 0,
          };
        });

        const result = await account.request("/admin/products", {
          method: "POST",
          body: JSON.stringify({
            name: trimmedName,
            slug: trimmedSlug,
            description: trimmedDescription,
            demoPriceInr: price,
            category: form.category.trim() || "Sneakers",
            colorway: form.colorway.trim() || "Blaze Orange / Black",
            accent: form.accent || "#ff6700",
            image: form.image.trim(),
            active: Boolean(form.active),
            sizeInventory,
          }),
        });
        if (result.product) {
          setProducts((prev) => [...prev, result.product]);
          setInventoryDrafts((prev) => ({
            ...prev,
            [result.product.id]: result.product.sizeInventory.map((entry) => ({ ...entry })),
          }));
        }
        await catalog.refresh();
        showToast(result.message || `${trimmedName} added to catalog.`);
        setModalMode(null);
      } else if (modalMode === "edit" && editingProductId) {
        const result = await account.request(`/admin/products/${editingProductId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: trimmedName,
            slug: trimmedSlug,
            description: trimmedDescription,
            demoPriceInr: price,
            category: form.category.trim() || "Sneakers",
            colorway: form.colorway.trim() || "Blaze Orange / Black",
            accent: form.accent || "#ff6700",
            image: form.image.trim(),
            active: Boolean(form.active),
          }),
        });
        if (result.product) {
          setProducts((prev) =>
            prev.map((item) => (item.id === editingProductId ? result.product : item)),
          );
        }
        await catalog.refresh();
        showToast(result.message || `${trimmedName} updated.`);
        setModalMode(null);
      }
    } catch (err) {
      setFormError(err.message || "Could not save product.");
    } finally {
      setSubmittingForm(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await account.request(`/admin/products/${deleteTarget.id}?confirm=true`, {
        method: "DELETE",
      });
      setProducts((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      await catalog.refresh();
      showToast(result.message || `${deleteTarget.name} deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      showToast(err.message || "Failed to delete product.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="admin-products">
      <header className="admin-page-header">
        <div>
          <p className="admin-eyebrow">LEGENDS / CATALOG &amp; STOCK</p>
          <h1>Products &amp; Inventory</h1>
          <p className="admin-subtitle">
            Live MongoDB catalog ({products.length} total · {products.filter((p) => p.active).length} Active ·{" "}
            {products.filter((p) => !p.active).length} Draft)
          </p>
        </div>
        <button className="admin-btn admin-btn--primary" onClick={openCreateModal} type="button">
          + Add New Product
        </button>
      </header>

      <div className="admin-toolbar">
        <input
          aria-label="Search products"
          className="admin-input"
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by exact name, slug, category, or colorway…"
          type="search"
          value={search}
        />
        <select
          aria-label="Filter by product status"
          className="admin-select"
          onChange={(e) => setStatusFilter(e.target.value)}
          value={statusFilter}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="draft">Draft Only</option>
        </select>
        <button className="admin-btn admin-btn--ghost" onClick={loadProducts} type="button">
          Refresh
        </button>
      </div>

      {loading && (
        <div className="admin-state-box" role="status">
          Loading products from MongoDB…
        </div>
      )}

      {!loading && error && (
        <div className="admin-state-box admin-state-box--error" role="alert">
          <p>{error}</p>
          <button className="admin-btn admin-btn--primary" onClick={loadProducts} type="button">
            Retry
          </button>
        </div>
      )}

      {!loading && !error && filteredProducts.length === 0 && (
        <div className="admin-state-box">
          <p>
            {products.length === 0
              ? "No products found in MongoDB. Click “+ Add New Product” to create one."
              : "No products match your search or status filter."}
          </p>
        </div>
      )}

      {!loading && !error && filteredProducts.length > 0 && (
        <div className="admin-product-list">
          {filteredProducts.map((product) => {
            const draftSizes = inventoryDrafts[product.id] || product.sizeInventory || [];
            const totalDraftStock = draftSizes.reduce((sum, entry) => sum + (Number(entry.stock) || 0), 0);
            const hasInventoryChanges =
              JSON.stringify(
                draftSizes.map((s) => ({ size: s.size, stock: Number(s.stock) || 0, available: Boolean(s.available) })),
              ) !==
              JSON.stringify(
                (product.sizeInventory || []).map((s) => ({
                  size: s.size,
                  stock: Number(s.stock) || 0,
                  available: Boolean(s.available),
                })),
              );

            return (
              <article className="admin-product-card" key={product.id}>
                <div className="admin-product-card__top">
                  <div className="admin-product-card__identity">
                    <img
                      alt={product.name}
                      className="admin-product-card__img"
                      src={product.image}
                    />
                    <div>
                      <div className="admin-product-card__badges">
                        <span className={`admin-badge ${product.active ? "admin-badge--active" : "admin-badge--draft"}`}>
                          {product.active ? "Active" : "Draft"}
                        </span>
                        <span className="admin-badge admin-badge--neutral">
                          {product.category || "Sneakers"}
                        </span>
                        <span className="admin-slug-tag">/{product.slug}</span>
                      </div>
                      <h2>{product.name}</h2>
                      <p className="admin-product-card__meta">
                        <strong>{formatInr(product.demoPriceInr)}</strong> · {product.colorway} · Total Stock:{" "}
                        <strong>{totalDraftStock}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="admin-product-card__actions">
                    <button
                      className="admin-btn admin-btn--ghost"
                      disabled={togglingId === product.id}
                      onClick={() => handleToggleProductStatus(product)}
                      type="button"
                    >
                      {togglingId === product.id
                        ? "Updating…"
                        : product.active
                          ? "Move to Draft"
                          : "Publish Active"}
                    </button>
                    <button
                      className="admin-btn admin-btn--ghost"
                      onClick={() => openEditModal(product)}
                      type="button"
                    >
                      Edit Details
                    </button>
                    <button
                      className="admin-btn admin-btn--danger"
                      onClick={() => setDeleteTarget(product)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="admin-inventory-section">
                  <div className="admin-inventory-section__header">
                    <span>Size-wise Inventory (UK)</span>
                    <button
                      className="admin-btn admin-btn--primary admin-btn--sm"
                      disabled={!hasInventoryChanges || savingInventoryId === product.id}
                      onClick={() => handleSaveInventory(product)}
                      type="button"
                    >
                      {savingInventoryId === product.id
                        ? "Saving…"
                        : hasInventoryChanges
                          ? "Save Inventory Changes"
                          : "Inventory Saved"}
                    </button>
                  </div>

                  <div className="admin-size-grid">
                    {draftSizes.map((entry) => {
                      const isAvailable = Boolean(entry.available) && Number(entry.stock) > 0;
                      return (
                        <div
                          className={`admin-size-cell ${isAvailable ? "admin-size-cell--available" : "admin-size-cell--unavailable"}`}
                          key={entry.size}
                        >
                          <div className="admin-size-cell__top">
                            <strong>UK {entry.size}</strong>
                            <button
                              className={`admin-status-pill ${isAvailable ? "is-available" : "is-unavailable"}`}
                              onClick={() => handleToggleSizeAvailability(product.id, entry.size)}
                              type="button"
                            >
                              {isAvailable ? "Available" : "Unavailable"}
                            </button>
                          </div>
                          <label className="admin-size-cell__stock">
                            <span>Stock</span>
                            <input
                              aria-label={`${product.name} UK ${entry.size} stock`}
                              min="0"
                              max="100000"
                              onChange={(e) => handleStockInputChange(product.id, entry.size, e.target.value)}
                              type="number"
                              value={entry.stock}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalMode && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="admin-product-modal-title">
          <div className="admin-modal">
            <div className="admin-modal__header">
              <h2 id="admin-product-modal-title">
                {modalMode === "create" ? "Add New Product" : "Edit Product Details"}
              </h2>
              <button
                aria-label="Close modal"
                className="admin-btn admin-btn--ghost admin-btn--sm"
                onClick={() => setModalMode(null)}
                type="button"
              >
                ✕
              </button>
            </div>

            <form className="admin-form" onSubmit={handleFormSubmit}>
              {formError && (
                <div className="admin-state-box admin-state-box--error" role="alert">
                  {formError}
                </div>
              )}

              <div className="admin-form-grid">
                <label className="admin-field">
                  <span>Exact Product Name *</span>
                  <input
                    className="admin-input"
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: prev.slugEdited ? prev.slug : slugifyName(nextName),
                      }));
                    }}
                    placeholder="e.g. LEGENDS APEX"
                    required
                    type="text"
                    value={form.name}
                  />
                </label>

                <label className="admin-field">
                  <span>Product Slug *</span>
                  <input
                    className="admin-input"
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        slug: e.target.value.toLowerCase(),
                        slugEdited: true,
                      }))
                    }
                    placeholder="e.g. legends-apex"
                    required
                    type="text"
                    value={form.slug}
                  />
                </label>

                <label className="admin-field">
                  <span>Price (INR) *</span>
                  <input
                    className="admin-input"
                    min="1"
                    onChange={(e) => setForm((prev) => ({ ...prev, demoPriceInr: e.target.value }))}
                    placeholder="e.g. 6499"
                    required
                    type="number"
                    value={form.demoPriceInr}
                  />
                </label>

                <label className="admin-field">
                  <span>Category *</span>
                  <input
                    className="admin-input"
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    placeholder="e.g. Sneakers, Running, Limited Edition"
                    required
                    type="text"
                    value={form.category}
                  />
                </label>

                <label className="admin-field">
                  <span>Colorway</span>
                  <input
                    className="admin-input"
                    onChange={(e) => setForm((prev) => ({ ...prev, colorway: e.target.value }))}
                    placeholder="e.g. Black / Blaze Orange"
                    type="text"
                    value={form.colorway}
                  />
                </label>

                <label className="admin-field">
                  <span>Product Status *</span>
                  <select
                    className="admin-select"
                    onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.value === "active" }))}
                    value={form.active ? "active" : "draft"}
                  >
                    <option value="active">Active (Visible in Storefront)</option>
                    <option value="draft">Draft (Hidden from Customers)</option>
                  </select>
                </label>
              </div>

              <label className="admin-field">
                <span>Product Description *</span>
                <textarea
                  className="admin-input"
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Describe cushioning, upper materials, and silhouette details…"
                  required
                  rows={3}
                  value={form.description}
                />
              </label>

              <div className="admin-form-grid">
                <label className="admin-field">
                  <span>Upload Product Image (PNG, JPG, WebP · max 2 MB) *</span>
                  <input
                    accept="image/png,image/jpeg,image/webp"
                    className="admin-input"
                    onChange={handleImageFileChange}
                    type="file"
                  />
                </label>

                <label className="admin-field">
                  <span>Or Image Path / URL</span>
                  <input
                    className="admin-input"
                    onChange={(e) => setForm((prev) => ({ ...prev, image: e.target.value }))}
                    placeholder="/images/products/01_phoenix.png"
                    type="text"
                    value={form.image.startsWith("data:") ? "" : form.image}
                  />
                </label>
              </div>

              {form.image && (
                <div className="admin-image-preview">
                  <img alt="Product preview" src={form.image} />
                  <span>{form.image.startsWith("data:") ? "Uploaded image ready" : form.image}</span>
                </div>
              )}

              {modalMode === "create" && (
                <div className="admin-field">
                  <span>Available Shoe Sizes &amp; Initial Stock (UK)</span>
                  <div className="admin-size-grid">
                    {form.sizes.map((entry) => (
                      <div
                        className={`admin-size-cell ${entry.selected && entry.stock > 0 ? "admin-size-cell--available" : "admin-size-cell--unavailable"}`}
                        key={entry.size}
                      >
                        <label className="admin-size-cell__top">
                          <input
                            checked={entry.selected}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                sizes: prev.sizes.map((item) =>
                                  item.size === entry.size
                                    ? { ...item, selected: e.target.checked }
                                    : item,
                                ),
                              }))
                            }
                            type="checkbox"
                          />
                          <strong>UK {entry.size}</strong>
                        </label>
                        {entry.selected && (
                          <label className="admin-size-cell__stock">
                            <span>Stock</span>
                            <input
                              min="0"
                              max="100000"
                              onChange={(e) => {
                                const val = Math.max(0, Number.parseInt(e.target.value, 10) || 0);
                                setForm((prev) => ({
                                  ...prev,
                                  sizes: prev.sizes.map((item) =>
                                    item.size === entry.size ? { ...item, stock: val } : item,
                                  ),
                                }));
                              }}
                              type="number"
                              value={entry.stock}
                            />
                          </label>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="admin-modal__footer">
                <button
                  className="admin-btn admin-btn--ghost"
                  onClick={() => setModalMode(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="admin-btn admin-btn--primary"
                  disabled={submittingForm}
                  type="submit"
                >
                  {submittingForm
                    ? "Saving…"
                    : modalMode === "create"
                      ? "Create Product"
                      : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title">
          <div className="admin-modal admin-modal--sm">
            <h2 id="delete-confirm-title">Delete {deleteTarget.name}?</h2>
            <p className="admin-subtitle">
              This will permanently remove <strong>{deleteTarget.name}</strong> (/{deleteTarget.slug}) from MongoDB.
            </p>
            <div className="admin-modal__footer">
              <button
                className="admin-btn admin-btn--ghost"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="admin-btn admin-btn--danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
                type="button"
              >
                {deleting ? "Deleting…" : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
