# LEGENDS — MOVE BEYOND

## Project Overview

- **Project:** LEGENDS — MOVE BEYOND, a premium sneaker e-commerce website.
- **Frontend:** React 19, Vite 6.4, React Router (`react-router-dom` v7), GSAP.
- **Backend:** Node.js 25, Express 5, Mongoose 8; MongoDB via `MONGODB_URI`.
- **Database:** MongoDB (`Legends` database, `users` / `products` / `orders` / `reviews` collections).
- **Repository:** https://github.com/RushikeshNarote/E-Commerce-Website
- **Current Git branch:** `main`

## Design System

- **Blaze Orange:** `#FF6700`
- **Almost Black:** `#070D0D`
- **Charcoal:** `#151B1B`
- **White:** `#FFFFFF`
- Typography, responsive layout, and GSAP animations defined in `client/src/styles.css`, `color.md`, and `animation.md`.

---

## Completed Features

### Welcome / Intro Landing Page (`/`)

- `client/src/components/IntroLanding.jsx` + `IntroLanding.css`
- Cursor-responsive animated background: radial gradient mesh, three soft blurred floating light blobs, smooth `requestAnimationFrame` pointer-coordinate interpolation (`--legends-intro-cursor-xpct`, `--legends-intro-cursor-ypct`), ambient keyframe drift when cursor is stationary or on touch devices.
- LEGENDS brand logo (`legends-footer-logo.svg`), `MOVE BEYOND.` tagline, `EXPLORE` button with Blaze Orange gradient and hover animation, GSAP entrance choreography (respects `prefers-reduced-motion`).
- Clicking **EXPLORE** triggers smooth exit transition → navigates to `/home`.
- Standalone (no Navbar, Footer, or store chrome).
- Hash backward compatibility preserved on `/`: `/#collection` → `/collection`, `/#story` → `/our-story`, `/#showcase` → `/home#showcase`, `/#top` → `/home`.

### Customer Storefront (`/home`, Navbar, Footer)

- `client/src/pages/HomePage.jsx`: `HeroSection` + `ProductShowcase` with GSAP scroll-driven animations.
- `client/src/components/Navbar.jsx`: logo, Collection, The Showcase, Our Story, Account (icon), Search, Bag icon with live item count. No public Admin link — admin access via Account page only.
- `client/src/components/Footer.jsx`: LEGENDS branding, links, developer credits.
- `client/src/components/HeroSection.jsx`: hero with live first-product image (`01_phoenix.png`) from catalog.
- `client/src/components/ProductShowcase.jsx`: GSAP ScrollTrigger scroll-driven product showcase.

### Collection Page (`/collection`)

- `client/src/pages/CollectionPage.jsx`
- Fetches live products from `GET /api/products` (falls back to `client/src/data/products.js`).
- Search/filter, UK size selector, Add to Cart, Buy Now, links to `/product/:slug`.
- `client/src/components/ProductCard.jsx`, `ProductCollection.jsx`.

### Showcase Page (`/showcase`)

- `client/src/pages/ShowcasePage.jsx`
- Dedicated GSAP scroll-driven showcase with quick links to each product detail page.

### Our Story Page (`/our-story`)

- `client/src/pages/OurStoryPage.jsx`
- Brand story and sneaker series overview with links to `/collection` and product pages.

### Product Detail Pages (`/product/:slug`)

- `client/src/pages/ProductDetailPage.jsx`
- Handles `/product/phoenix`, `/product/nova`, `/product/stealth`, `/product/terra`, `/product/raptor`, and 404 for unknown slugs.
- Fetches live data from `GET /api/products/:slug` (falls back to `useCatalog()`).
- Two-column desktop layout, image zoom toggle, UK size selector, quantity selector (1–10), Add to Cart / Buy Now.
- Expandable specifications, "You May Also Like" section.
- Reviews section: fetches `GET /api/products/:slug/reviews`; falls back to labelled fictional demo reviews (`client/src/data/demoReviews.js`) when no verified reviews exist in MongoDB.
- Review submission UI intentionally disabled (pending: requires `paymentStatus === "paid"` and `deliveryStatus === "delivered"`).

### Product Images & Catalog

- All product images standardized to PNG: `01_phoenix.png`, `02_nova.png`, `03_stealth.png`, `04_terra.png`, `05_raptor.png` under `client/public/images/products/`.
- `client/src/hooks/useCatalog.js` normalizes `.webp` → `.png` for any MongoDB responses; no `.webp` references remain in `client/src/`.
- Product catalog seeded via `server/src/scripts/seedProducts.js` (`npm run seed`), upserting 5 sneakers by slug without overwriting existing users or orders.

### Account, Login & Registration (`/account`)

- `client/src/pages/AccountPage.jsx`
- **Unauthenticated view:** Centered cinematic design with `account-page__glow` (Blaze Orange–black radial gradient), centered `account-panel`, login/register tabs, GSAP mode-switch animation.
- **Authenticated customer view:** Cinematic wrapper preserved, shows account options. Full profile editing, email/phone OTP verification, saved delivery addresses (reverse-geocode lookup via OpenCage), and recent orders summary.
- **Authenticated admin view:** Shows **Open Admin Dashboard ↗** button when `role === "admin"`. No auto-redirect on login — admin clicks to navigate to `/admin`.
- Backend: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile`.

### Customer Authentication & JWT

- `server/src/middleware/authenticate.js`: JWT `Bearer` token verification via `Authorization` header; attaches `req.user` with `id`, `role`, `email`.
- `server/src/models/User.js`: stores `fullName`, `email`, `password` (bcrypt), `role` (`customer` / `admin`), `emailVerified`, `phoneVerified`, `savedAddresses`, `createdAt`.
- Short-lived JWT stored in browser (no session-refresh flow; known limitation).

### Shopping Cart (`/cart`)

- `client/src/pages/CartPage.jsx`, `client/src/hooks/useCart.js`.
- Persists in `localStorage` (`legends-demo-cart-v1`) across route changes and refreshes.
- Live `sizeInventory` stock limits respected (from `useCatalog()`).
- Item quantities, removal, estimated subtotal, checkout launch.
- `client/src/components/CartPreviewDialog.jsx`: bag preview overlay.

### Checkout (`/checkout`)

- `client/src/pages/CheckoutPage.jsx`
- Supports Cart and Buy Now (`sessionStorage` `legends-buy-now-v1`) flows.
- Calls `/api/orders/quote` (server-priced) and `POST /api/orders` with `Idempotency-Key`.
- **Cash on Delivery (COD):** Implemented and functional.
- **Razorpay:** Backend order/payment flow implemented (`POST /api/orders`, Razorpay key/secret via env); frontend Razorpay checkout integration present. Live payment confirmation requires real Razorpay credentials.
- Address selection from saved addresses.

### Orders & Order History (`/orders`)

- `client/src/pages/OrdersPage.jsx`
- Fetches `GET /api/orders/mine` for authenticated users.
- `server/src/routes/orders.js`: COD and Razorpay order flows, idempotency, server-side pricing, `server/src/services/orderPricing.js`.

### Admin Authentication & Role Protection

- `client/src/components/RequireAdmin.jsx`:
  - Waits for `account.loading` before redirecting (prevents spurious redirect on hard-refresh of `/admin`).
  - Unauthenticated → `/account`.
  - `role !== "admin"` → Access Denied screen with Back to Store.
- `server/src/middleware/authenticate.js`: `requireAdmin` middleware checks `req.user.role === "admin"` on all `/api/admin/*` routes.
- Admin user bootstrapped via `server/src/services/adminBootstrap.js` on server startup using `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_EMAIL` env vars.

### Admin Dashboard (`/admin`)

- `client/src/pages/AdminOverview.jsx`
- Fetches real statistics from `GET /api/admin/dashboard`: `totalOrders`, `totalCustomers`, `pendingOrders`, `deliveredOrders`, `totalReviews`, `lowStockAlertsCount`, `recentOrders`, and `recentReviews`.
- Uses `account.request("/admin/dashboard")` from `StoreContext` (not `process.env.VITE_API_URL`).
- Renders stats cards, recent orders table, and recent reviews list.

### Admin Layout & Navigation

- `client/src/components/AdminLayout.jsx` + `AdminLayout.css`
- Sidebar with active-route highlighting.
- Links: **Overview** (`/admin`), **Products & Inventory** (`/admin/products`), **Orders** (`/admin/orders`), **Reviews** (`/admin/reviews`), **Customers** (`/admin/customers`).
- **← Back to Store** (`/home`) on every admin page.
- LEGENDS color palette: `#070D0D` background, `#FF6700` accent.
- Uses React Router `<Outlet />` to render nested admin pages.

### Products & Inventory Management (`/admin/products`)

- `client/src/pages/AdminProductsPage.jsx`
- Fetches all Active and Draft products from `GET /api/admin/products`.
- **Search & filter:** by name, status (Active/Draft).
- **Loading, error, and empty states** with toast notifications.
- **Size-wise inventory controls:** UK 6–UK 11 (or all product sizes), toggle Available/Unavailable (auto-zeros stock when unavailable), edit stock quantities, save to MongoDB via `PATCH /api/admin/products/:id/inventory`.
- **Add New Product modal:** name, slug, description, price, category, colorway, image (file upload up to ~2 MB base64 or URL), per-size stock, Active/Draft status. Calls `POST /api/admin/products`.
- **Edit Details modal:** update name, slug, description, price, category, colorway, status. Calls `PATCH /api/admin/products/:id`.
- **Publish Active / Move to Draft** toggle.
- **Delete** with confirmation modal (`DELETE /api/admin/products/:id?confirm=true`).
- Catalog refresh (`catalog.refresh()`) synced immediately after inventory updates.

### Size Availability & Stock Management

- `server/src/models/Product.js`: `sizeInventory` map (`uk6`–`uk11`), `availableSizes` / `unavailableSizes` arrays.
- `PATCH /api/admin/products/:id/inventory`: size-wise stock and availability updates stored in MongoDB.
- `POST /api/orders/quote` and `POST /api/orders`: enforce size availability and stock limits — rejects unavailable sizes and over-stock quantities with `409 Conflict`.
- Customer-facing `ProductDetailPage.jsx` and `useCart.js` respect live `sizeInventory`.
- Draft products are hidden from `/api/products`; only Active products visible to customers.

### Footer & Developer Credits

- `client/src/components/Footer.jsx`: LEGENDS branding, page links, developer credits preserved.

---

## Admin Dashboard — Detail

### Admin Routes (Frontend)

| Route | Component | Status |
|-------|-----------|--------|
| `/admin` | `AdminOverview` | ✅ Fully implemented |
| `/admin/products` | `AdminProductsPage` | ✅ Fully implemented |
| `/admin/orders` | Placeholder `<div>` | ⚠️ TODO — backend exists |
| `/admin/reviews` | Placeholder `<div>` | ⚠️ TODO — backend exists |
| `/admin/customers` | Placeholder `<div>` | ⚠️ TODO — backend exists |

### Admin Backend Authorization

- All `/api/admin/*` routes protected by `requireAdmin` middleware (JWT + `role === "admin"` check).
- Admin bootstrap via `adminBootstrap.js` runs on server start; refuses weak default credentials in production.
- Strong credential requirements validated and tested.

### Admin API Endpoints (`server/src/routes/admin.js`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/admin/dashboard` | Stats: orders, customers, reviews, low-stock alerts, recent activity |
| `GET` | `/api/admin/products` | All products including Drafts |
| `POST` | `/api/admin/products` | Create product (Zod validation, duplicate slug prevention) |
| `PATCH` | `/api/admin/products/:id` | Update product details / status |
| `PATCH` | `/api/admin/products/:id/inventory` | Size-wise stock and availability |
| `DELETE` | `/api/admin/products/:id?confirm=true` | Confirmed product deletion |
| `GET` | `/api/admin/orders` | All orders |
| `PATCH` | `/api/admin/orders/:id/status` | Update order status |
| `GET` | `/api/admin/reviews` | All reviews |
| `PATCH` | `/api/admin/reviews/:id` | Update review |
| `DELETE` | `/api/admin/reviews/:id` | Delete review |
| `GET` | `/api/admin/customers` | All customers |

---

## Backend & Database

### MongoDB Models

| Model | File | Key Fields |
|-------|------|-----------|
| `User` | `server/src/models/User.js` | `fullName`, `email`, `password` (bcrypt), `role`, `emailVerified`, `phoneVerified`, `savedAddresses`, `createdAt` |
| `Product` | `server/src/models/Product.js` | `name`, `slug`, `description`, `price`, `category`, `colorway`, `image`, `sizeInventory`, `availableSizes`, `unavailableSizes`, `active` |
| `Order` | `server/src/models/Order.js` | `user`, `items`, `total`, `status`, `paymentStatus`, `paymentMethod`, `deliveryStatus`, `address`, `idempotencyKey` |
| `Review` | `server/src/models/Review.js` | `product`, `user`, `rating`, `body`, `createdAt` |

### API Routes

| Route File | Prefix | Description |
|-----------|--------|-------------|
| `auth.js` | `/api/auth` | Register, login, me, profile update |
| `products.js` | `/api/products` | Public catalog, single product, reviews |
| `orders.js` | `/api/orders` | Quote, create order, COD, Razorpay, order history |
| `reviews.js` | `/api/reviews` | Review submission (order-eligibility gated) |
| `addresses.js` | `/api/addresses` | Saved address CRUD |
| `admin.js` | `/api/admin` | Full admin CRUD (protected) |
| `webhooks.js` | `/api/webhooks` | Signed Razorpay payment, delivery, cash-collection webhooks |

### Authentication Middleware

- `server/src/middleware/authenticate.js`: verifies JWT `Bearer` token; exports `authenticate` (required) and `authenticateOptional` (skips if no token).
- `requireAdmin`: checks `req.user.role === "admin"`; returns `403` otherwise.

### Services

| Service | Description |
|---------|-------------|
| `adminBootstrap.js` | Creates admin user on startup from env vars; refuses weak credentials in production |
| `emailVerification.js` | Email OTP via Resend; requires `RESEND_API_KEY` and `EMAIL_FROM` |
| `orderPricing.js` | Server-side order pricing: online discount threshold, COD fee logic |
| `passwordValidation.js` | Minimum 5 chars, bcrypt byte limit enforcement |
| `webhookSignatures.js` | HMAC-SHA256 webhook signature verification |
| `seedProducts.js` (script) | Upserts 5 sneakers by slug; run via `npm run seed` in `server/` |

---

## Testing & Validation

### Latest Test Run (2026-11-28)

| Check | Result |
|-------|--------|
| `npm run build` (Vite) in `client/` | ✅ Passed — 78 modules transformed, `dist/` generated |
| `npm test` (node --test) in `server/` | ✅ Passed — 19/19 tests passed, 0 failures |
| Backend server startup | ✅ MongoDB connected (`Legends` database), API listening on `http://127.0.0.1:4000` |
| Vite dev server | ✅ Running on `http://localhost:5173` (force cache-cleared) |

### Backend Unit Tests (19/19 Passing)

- `requireAdmin` rejects unauthenticated / customer users with 403
- `requireAdmin` allows authenticated admin users
- Product `sizeInventory` derivation from `availableSizes` / `unavailableSizes`
- Size forced unavailable when stock is zero
- New user accounts start unverified
- Admin bootstrap: allows `admin/admin` only outside production
- Admin bootstrap: refuses weak default credentials in production
- Admin bootstrap: accepts strong credentials in production
- Email verification: refuses to send when provider settings missing
- Email verification: sends OTP via configured Resend client
- Email verification: handles provider rejection / network failures
- Order pricing: online discount uses pre-discount subtotal and strict threshold
- Order pricing: COD fee applies once; online discount never applies to COD
- Order pricing: rejects fractional, nonpositive, unsafe subtotals and invalid methods
- Password: accepts exactly 5-character password
- Password: rejects shorter than 5 characters
- Password: enforces bcrypt byte limit
- Webhook: accepts valid SHA-256 HMAC signature
- Webhook: rejects modified body, malformed signature, and missing secret

### End-to-End Verification (Previously Confirmed)

- `GET /api/products` returned all 5 active sneakers from MongoDB.
- `PATCH /api/admin/products/:id/inventory` updated Phoenix size stock in MongoDB; `GET /api/products/phoenix` reflected the change.
- `POST /api/orders/quote` rejected unavailable size with `409 Conflict`.
- `POST /api/orders/quote` rejected over-stock quantity with `409 Conflict`.
- Draft product hidden from `/api/products`; visible after publishing to Active.
- Admin authentication: JWT + `requireAdmin` middleware returned `403` for `customer` role and `200` for `admin` role.

---

## Pending Tasks & Known Issues

### Admin Dashboard (Frontend Only)

- `/admin/orders` page — backend `GET /api/admin/orders` and `PATCH /api/admin/orders/:id/status` exist; **frontend page not yet implemented** (placeholder `<div>`).
- `/admin/reviews` page — backend `GET /api/admin/reviews`, `PATCH`, `DELETE` exist; **frontend page not yet implemented**.
- `/admin/customers` page — backend `GET /api/admin/customers` exists; **frontend page not yet implemented**.

### Account Page

- After admin login, **no auto-redirect** to `/admin` (admin must click "Open Admin Dashboard ↗"). This is intentional per the last update request.
- Review submission UI is disabled (backend eligibility checks in place: `paymentStatus === "paid"` + `deliveryStatus === "delivered"`).

### Authentication

- No password-reset or JWT session-refresh flow; client stores short-lived JWTs in browser storage.

### Payments & External Services

- Razorpay Test Mode Standard Web Checkout is integrated and verified end-to-end (`rzp_test_*`); switching to live payments requires replacing `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `VITE_RAZORPAY_KEY_ID`, and configuring `RAZORPAY_WEBHOOK_SECRET` with a public HTTPS webhook endpoint.
- Email OTP (Resend) and SMS OTP (Twilio Verify) require real provider credentials and are not confirmed in production (`server/.env` leaves optional Resend/Twilio/Google keys blank until configured).
- Address reverse-geocoding uses OpenStreetMap Nominatim (no `OPENCAGE_API_KEY` needed).

### Deployment

- No `vercel.json` or SPA fallback rewrite rule — required before deploying static frontend to Vercel or similar hosts.
- Production CORS origins, HTTPS, secret management, and webhook endpoints not configured.

### Product Reviews

- Fictional demo reviews displayed from `client/src/data/demoReviews.js` when no verified MongoDB reviews exist. Replace before production.

### Other

- Product artwork is 2D PNG photography; no 3D GLB/GLTF model present.
- No frontend lint or automated UI test scripts defined.

---

## Git History

| Commit | Message |
|--------|---------|
| `780728c` | Add cinematic intro and update project progress |
| `55966ae` | Fix registration and email-phone verification |
| `31c6572` | Initial commit |

---

## Latest Development Update — 2026-11-28

### Summary of Changes Since Last Commit

The following major features were implemented after the last GitHub commit (`780728c`):

1. **Multi-page React Router storefront** — converted to full multi-page SPA with dedicated routes for `/home`, `/collection`, `/showcase`, `/our-story`, `/product/:slug`, `/account`, `/cart`, `/checkout`, `/orders`.

2. **Admin Dashboard** — complete admin section at `/admin/*` with:
   - `AdminOverview` with live MongoDB statistics.
   - `AdminProductsPage` with full product CRUD, inventory management, size-wise stock controls, Add New Product modal, Edit Details modal, Publish/Draft toggle, and Delete with confirmation.
   - `AdminLayout` sidebar with active-route highlighting and Back to Store.
   - `RequireAdmin` client-side guard (with `account.loading` check to prevent spurious redirects).
   - Admin access only via Account page (no public Admin link in Navbar).

3. **Backend admin API** (`server/src/routes/admin.js`) — all endpoints for dashboard stats, product CRUD, inventory updates, order management, review management, and customer listing.

4. **Product & inventory backend** — `category` field added to Product schema; `POST /api/admin/products` with Zod validation; `PATCH /api/admin/products/:id` for edits; `DELETE /api/admin/products/:id?confirm=true`; size-availability enforcement on quote and order APIs.

5. **Admin security** — `requireAdmin` middleware; `adminBootstrap.js` service; 19/19 backend tests passing including admin credential and authorization tests.

6. **PNG image standardization** — all product images use `.png`; `useCatalog.js` normalizes `.webp` → `.png` for any MongoDB responses.

7. **Admin Dashboard routing fix** — resolved `Uncaught ReferenceError: AdminOverview is not defined` and `useEffect is not defined` by restoring correct imports in `App.jsx`; fixed stale Vite cache with `--force` restart.

8. **Account page secure admin navigation** — removed public Admin link from Navbar; `AccountPage.jsx` shows "Open Admin Dashboard ↗" only for `role === "admin"` after login; `RequireAdmin` redirects unauthenticated users to `/account`.

### Verification Results

- Frontend build: ✅ `vite build` — 78 modules, 0 errors.
- Backend tests: ✅ `node --test` — 19/19 passed.
- Backend server: ✅ MongoDB connected, API on port 4000.
- Vite dev server: ✅ Running on port 5173 (cache cleared).

---

## Latest Development Update — 2026-11-29

### 1. OpenStreetMap Nominatim Reverse-Geocoding (Replaced OpenCage)

- Replaced OpenCage in `server/src/routes/addresses.js` with the free OpenStreetMap Nominatim API (`https://nominatim.openstreetmap.org/reverse`, `format=jsonv2`, `addressdetails=1`).
- Added identifying `User-Agent` header, serialized `>= 1100ms` request queue (<= 1 req/sec policy), and bounded 24h in-memory cache (`500` entries, `0.0001`° precision).
- Mapped Nominatim fields (`houseFlat`, `street`, `locality`, `city`, `state`, `postalCode`, `country`) and added OpenStreetMap attribution (`© OpenStreetMap contributors`) in `client/src/components/AccountDialog.jsx`.
- Removed `OPENCAGE_API_KEY` / `openCageApiKey` from `server/src/config.js`, `server/.env.example`, and `server/.env`.

### 2. Fixed-Recipient Email OTP Verification (Development / Free Testing Setup)

- Updated `server/src/services/emailVerification.js`, `server/src/config.js`, `server/src/routes/auth.js`, and `server/.env.example` to support `OTP_TEST_RECIPIENT` in non-production environments alongside `RESEND_API_KEY` and `EMAIL_FROM=LEGENDS <onboarding@resend.dev>`.
- In non-production testing mode, OTP emails are routed exclusively to the configured `OTP_TEST_RECIPIENT` (never to the customer's entered email address), while the customer's entered email remains stored on their MongoDB account and is noted in the email subject/body.
- Preserved SHA-256 OTP hashing, 10-minute expiry, 5-attempt limit, 60-second resend cooldown, and single-use invalidation. Added clear configuration error messages if Resend rejects the testing sender or recipient.

> **Development-Only Security Limitation:**
> This fixed-recipient mode delivers OTPs to a single administrator-controlled inbox (`OTP_TEST_RECIPIENT`), **not** to the customer's entered email address. Therefore, `emailVerified: true` in this mode represents successful completion of this controlled testing flow and **must not** be treated as proof of customer email ownership. In production (`NODE_ENV=production`), `OTP_TEST_RECIPIENT` is ignored and a verified custom sending domain is required.

### Verification Results (2026-11-29)

- **Backend Unit Tests (`npm test` in `server/`):** ✅ `26/26` passed, `0` failures (includes Nominatim mapping tests and Resend fixed-recipient/production-isolation/configuration-error tests).
- **Frontend Production Build (`npm run build` in `client/`):** ✅ Passed (`78` modules transformed).
- **Live Resend Email OTP E2E Test (two distinct registered customers):**
  - Both OTPs sent via live Resend API (`POST /api/auth/email/request-verification` → `200`) to the configured `OTP_TEST_RECIPIENT`.
  - Cross-customer OTP verification rejected (`400`).
  - Incorrect OTP rejected (`400`) and expired OTP rejected (`410`).
  - Resending OTP invalidated the previous OTP (`400` on old code).
  - Valid OTP verified only Customer A (`emailVerified: true`), leaving Customer B unverified (`emailVerified: false`) in MongoDB.

---

## Latest Development Update — Authentication, Delivery Management & Agent Portal (2026-11-29)

### Major Additions & Architectural Enhancements

#### 1. Optional Phone Verification (Phases 1 & 2)
- Inspect and update checkout quote (`/api/orders/quote`) and order placement (`POST /api/orders`) in `server/src/routes/orders.js`.
- Customers with `emailVerified = true` and `phoneVerified = false` can freely view checkout quotes, place Cash on Delivery (COD) orders, and place Razorpay online orders.
- Phone verification remains available in `/account` as an optional verification badge without blocking storefront operations.
- Updated `CheckoutPage.jsx` and `CheckoutDialog.jsx` to eliminate mandatory phone verification alerts.

#### 2. Google Identity Services Authentication on EXPLORE (Phase 3)
- Implemented Google Sign-In on the cinematic landing page (`/`):
  - When the user clicks **EXPLORE**, Google Identity Services (GIS) initializes and initiates OAuth authentication.
  - Backend endpoint `POST /api/auth/google` verifies Google ID tokens via Google tokeninfo validation (verifying audience against `GOOGLE_CLIENT_ID`, issuer, expiry, and email verification).
  - Safely links Google identities (`googleId`) to existing accounts or provisions new customer accounts without duplicate creation or collision with local password accounts.
  - On successful authentication, automatically establishes session and navigates to `/home`. If cancelled or failed, remains on `/` with clear status feedback.
  - Config endpoint `GET /api/auth/config` securely exposes `googleClientId` without exposing server secrets.

#### 3. Account Password Recovery / Forgot Password (Phase 4)
- Added secure password reset endpoints in `server/src/routes/auth.js`:
  - `POST /api/auth/forgot-password/request`: Accepts registered email, checks 60-second cooldown, generates a 6-digit OTP, stores SHA-256 hash with 10-minute expiry and attempt tracking.
  - `POST /api/auth/forgot-password/verify`: Verifies 6-digit OTP using constant-time comparison (`timingSafeEqual`), enforces a maximum of 5 attempts, updates password using `bcrypt` (12 rounds), and unsets the reset OTP hash.
  - Built recovery UI in `client/src/pages/AccountPage.jsx` with Step 1 (Request Code) and Step 2 (Enter OTP + New Password).
  - **Security Limitation in Test Mode:** When operating with `onboarding@resend.dev` and `OTP_TEST_RECIPIENT`, requesting password reset for arbitrary accounts is blocked (`403 Forbidden`). Password resets are strictly restricted to `OTP_TEST_RECIPIENT` to prevent administrative account takeover of customer accounts via the shared test inbox.

#### 4. Order Confirmation Notifications (Phase 5)
- Created `createOrderNotificationSender` in `server/src/services/emailVerification.js` and hooked into `POST /api/orders`:
  - Dispatches order confirmation emails with itemized tables, shipping address, and payment method summaries.
  - **Privacy Guard in Testing Mode:** In non-production with `onboarding@resend.dev`, emails containing sensitive customer order details are skipped unless the customer's email matches `OTP_TEST_RECIPIENT`. The order's `notificationStatus` field records whether the email was sent or skipped.

#### 5. Admin Order & Delivery Management (Phase 6)
- Created full-featured `AdminOrdersPage.jsx` mounted at `/admin/orders`:
  - Search by customer name, email, recipient, or order ID; filter by delivery status and payment status with server pagination.
  - View full customer contact details, ordered items, sizing, prices, and shipping address.
  - Update delivery status across expanded lifecycle: `Not Dispatched`, `Processing`, `Confirmed`, `Shipped`, `In Transit`, `Out for Delivery`, `Delivered`, `Cancelled`, `Delivery Failed`.
  - Schedule expected delivery date (`expectedDeliveryDate`).
  - Assign orders to registered delivery agents (`assignedAgentId`).
  - Modal to view active delivery agents and register new delivery agent accounts directly from the dashboard.

#### 6. Cryptographic Delivery OTP Verification (Phase 7)
- In `server/src/routes/admin.js`, transitioning an order to `out_for_delivery` generates a cryptographically secure 6-digit OTP:
  - Generates `deliveryOtpHash` (SHA-256), `deliveryOtpExpiresAt` (24 hours), and resets `deliveryOtpAttempts`.
  - In testing mode, the admin order view displays "Generated & Active (Customer holds OTP)".
  - Delivery agent must obtain this OTP from the customer at the doorstep to complete delivery.

#### 7. Delivery Agent Authentication & Portal (Phases 8 & 9)
- Extended `User` model with `role: "deliveryAgent"`.
- Created dedicated delivery agent API in `server/src/routes/delivery.js` (mounted at `/api/delivery`):
  - `GET /api/delivery/orders`: Returns only orders assigned to the authenticated delivery agent (strict agent isolation).
  - `POST /api/delivery/orders/:id/verify-otp`: Validates customer OTP using constant-time check. On success, updates `deliveryStatus` to `delivered`, records `deliveredAt`, `deliveredBy`, `deliveryOtpVerifiedAt`, and automatically marks COD orders as `paymentStatus: "paid"`.
- Built Delivery Agent Dashboard in `client/src/pages/AccountPage.jsx`:
  - When a delivery agent signs in via `/account`, the view automatically displays their assigned deliveries, customer address, contact phone, collect amount, and OTP verification input.
  - Preserved the signature LEGENDS dark card and Blaze Orange radial glow aesthetic.

### Verification Results (2026-11-29)

- **Backend Test Suite (`npm test` in `server/`):** ✅ `27/27` tests passed, `0` failures:
  - `Delivery Agent workflow: isolation, OTP verification, and status updates`
  - `Optional phone verification for checkout quote`
  - `Admin delivery agent creation and assignment`
  - `Auth config endpoint`
  - `Forgot password OTP validation and bcrypt updates`
  - `Resend testing recipient and isolation rules`
  - `Nominatim address mapping and OpenStreetMap attribution`
- **Frontend Production Build (`npm run build` in `client/`):** ✅ Passed (`79` modules transformed, `0` errors).

---

## Latest Development Update — Razorpay Test Mode Payment Gateway (2026-11-30)

### Changes Implemented

1. **Dependencies & Environment Configuration:**
   - Installed `razorpay` Node SDK in `server/` (`server/package.json`) along with `server/` and `client/` npm dependencies.
   - Configured `server/.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `MONGODB_URI`, `JWT_SECRET`, `ADMIN_*`) and `client/.env` (`VITE_API_URL`, `VITE_RAZORPAY_KEY_ID` only — no secret key in frontend). Both `.env` files are excluded via `.gitignore`.
2. **Backend Razorpay Service & Order Persistence:**
   - Created `server/src/services/razorpay.js` using the official `razorpay` SDK (`orders.create`, `payments.fetch`), `verifyRazorpayPaymentSignature` (HMAC-SHA256 + `timingSafeEqual`), `getRazorpayMode` (`test` vs `live`), >= 100 paise validation, and 401/500/502 error normalization.
   - Extended `server/src/models/Order.js` with `paymentMode` (`"test"` | `"live"` | `null`), `paymentChannel`, `amountPaidPaise`, `paymentFailureReason`, `paymentFailedAt`, and a unique partial index on `providerPaymentId` to prevent duplicate transaction attachment.
   - Updated `server/src/routes/orders.js`:
     - `POST /api/orders/:orderId/payment`: removed unnecessary `RAZORPAY_WEBHOOK_SECRET` blocker for Standard Checkout, validated `>= 100` paise, reused existing `providerOrderId` safely on retries, and tagged `paymentMode`.
     - `POST /api/orders/:orderId/verify-payment`: verifies HMAC-SHA256 signature, fetches payment from Razorpay API to confirm `captured` status, matching `order_id`, INR currency, and exact paise amount, and performs atomic idempotent settlement (`paid`, `providerPaymentId`, `paymentChannel`, `amountPaidPaise`, `paidAt`, `paymentMode`).
     - Added `POST /api/orders/:orderId/payment-failed` to persist failed payment attempts in MongoDB without affecting paid orders.
   - Updated `server/src/routes/webhooks.js` and `server/src/routes/admin.js` to store/expose `paymentMode`, `paymentChannel`, `providerOrderId`, `providerPaymentId`, `amountPaidPaise`, and failure fields, plus allow admin order search by Razorpay order/payment IDs.
3. **Frontend Checkout, Account & Admin UI:**
   - Created `client/src/utils/razorpayCheckout.js` shared helper for loading `https://checkout.razorpay.com/v1/checkout.js` and opening Razorpay Standard Checkout with `payment.failed` and `modal.ondismiss` handlers.
   - Updated `client/src/pages/CheckoutPage.jsx` and `client/src/components/CheckoutDialog.jsx` to reuse `openRazorpayCheckout`, log failures to `/api/orders/:orderId/payment-failed`, prevent double-click retries, and show verified Test Mode transaction details.
   - Updated `client/src/pages/OrdersPage.jsx`, `client/src/pages/AccountPage.jsx`, `client/src/pages/AdminOrdersPage.jsx`, and `client/src/pages/AdminOverview.jsx` to display `TEST MODE` / `TEST TXN` badges, payment channel, Razorpay order/payment IDs, transaction timestamps, and a Retry/Complete Payment button on unpaid online orders in `/orders`.
   - Fixed missing `useCallback` import in `client/src/pages/AccountPage.jsx`.

### Verification Results (2026-11-30)

- **Backend Test Suite (`npm --prefix server test`):** ✅ `35/35` tests passed, `0` failures:
  - Added 6 unit tests in `server/src/services/razorpay.test.js` (test/live key mode detection, >= 100 paise validation, SDK order creation, 401/5xx mapping, HMAC-SHA256 verification, SDK payment fetch).
  - Added E2E integration test in `server/src/routes/orders.razorpay.test.js` against live MongoDB (`127.0.0.1:27017`) and live Razorpay Test API (`rzp_test_U6T4zesKbSzMqD`): verified COD preservation, backend-priced INR paise quote, live Razorpay Test Order creation (`order_*`), duplicate payment-session idempotency, missing/tampered signature rejection (`400`), uncaptured payment rejection, `payment-failed` persistence & retry reset, `payment.captured` settlement & duplicate `verify-payment` idempotency, and visibility in `/api/orders/mine` and `/api/admin/orders`.
  - Added Google OAuth integration test in `server/src/routes/auth.google.test.js`: verified `GET /api/auth/config` exposes `googleClientId` without secrets, rejected missing/invalid/wrong-audience/unverified tokens with `400`/`401`, provisioned new customer in MongoDB, prevented duplicate accounts on repeat logins, and safely linked `googleId` to existing email-registered users.
- **Frontend Production Build (`npm --prefix client run build`):** ✅ Passed (`83` modules transformed, `0` errors).
- **Home Black-Screen Fix & Complete Storefront / Admin Parity (2026-11-30):**
  - Root cause of `/home` rendering completely black after Google authentication: MongoDB `products` collection was empty (`0` documents), causing `GET /api/products` to return `[]`, which triggered an uncaught `TypeError` (`copy[0].children`) in `client/src/components/ProductShowcase.jsx` and unmounted the React tree.
  - Seeded all 5 LEGENDS sneakers into MongoDB (`npm --prefix server run seed`) and added safe automatic catalog seeding in `server/src/server.js` when `Product.countDocuments() === 0`.
  - Hardened `client/src/components/ProductShowcase.jsx` against empty product lists, added `window.google?.accounts?.id?.cancel?.()` cleanup + instant navigation when already authenticated in `client/src/components/IntroLanding.jsx`, and wrapped the app in `client/src/components/ErrorBoundary.jsx` (`client/src/main.jsx`).
  - Completed the remaining admin dashboard pages (`client/src/pages/AdminReviewsPage.jsx` and `client/src/pages/AdminCustomersPage.jsx`) and wired them into `client/src/App.jsx`, replacing the placeholder `TODO` routes.
  - Enabled verified buyer review submission (`POST /api/products/:slug/reviews`) in `client/src/pages/ProductDetailPage.jsx` for signed-in customers with paid & delivered orders.
  - Verified live local API & Vite smoke checks (`/api/health`, `/api/auth/config`, `/api/products` returning 5 sneakers, `/api/auth/login` + `/api/admin/dashboard`, and `/home` returning HTTP 200).
- **Google Identity Services (`EXPLORE`) Configuration (2026-11-30):**
  - Configured `GOOGLE_CLIENT_ID` in `server/.env` (no `client_secret` needed for GIS ID-token popup/One-Tap flow; Authorized JavaScript Origins: `http://localhost`, `http://localhost:5173`).
  - Updated `server/src/routes/auth.js` (`POST /api/auth/google`) to require `email_verified`, return proper `401`/`502`/`503` HTTP status codes instead of `500`, and guard concurrent user creation against `11000` duplicates.
  - Fixed `client/src/components/IntroLanding.jsx` effect dependencies (`[account.request]` and `[googleClientId]`) so GIS is not re-initialized on state changes, and ensured `isAuthenticating` resets cleanly when the Google prompt is dismissed, skipped, or unavailable.
- **Remaining Notes:**
  - Interactive browser modal completion (Google Sign-In account chooser on `/`, Three.js WebGL rendering on `/home`, and Razorpay's hosted Card/UPI iframe on `/checkout`) requires running the local servers and testing in a browser session.

---

## Latest Development Update — Gmail SMTP, Auth Hardening & Three.js 3D Scroll Showcase (2026-12-01)

### Phase 1–6: Gmail SMTP, OTP Security, Order & Delivery Notifications

- **Dependencies & Configuration:**
  - Installed `nodemailer` in `server/` (`server/package.json`) and `three` in `client/` (`client/package.json`).
  - Configured `EMAIL_PROVIDER=gmail`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASS`, and `EMAIL_FROM_NAME=LEGENDS` in `server/.env` (and documented in `server/.env.example`, `server/src/config.js`), while keeping Resend optional.
  - Verified live Gmail SMTP connection (`verifyEmailTransport`) and sent a test verification email to `sanketpalwe2021@gmail.com`.
- **Centralized Email & Purpose-Bound HMAC OTP (`server/src/services/emailVerification.js`):**
  - Integrated Nodemailer Gmail SMTP alongside Resend fallback with branded LEGENDS HTML + plain-text templates for Registration OTP, Password Reset OTP, Order Confirmation, and Delivery OTP (`createDeliveryOtpSender`).
  - Added `hashPurposeOtp` and `verifyPurposeOtp` (HMAC-SHA256 bound to `purpose`, `userId`, `email`, and server secret with constant-time comparison).
- **Registration, Login & Forgot Password (`server/src/routes/auth.js`, `server/src/models/User.js`, `server/src/middleware/authenticate.js`):**
  - Updated OTP expiry to **5 minutes**, enforced max **5** attempts, **60-second** resend cooldown, IP rate limiting (`otpIpLimiter`), and automatic OTP dispatch on `POST /api/auth/register`.
  - Updated `POST /api/auth/forgot-password/request` to require verified email addresses with uniform anti-enumeration `200` responses, added `POST /api/auth/forgot-password/verify-otp` for single-use 5-minute `resetToken` issuance (`passwordResetTokenJti`), and incremented `user.tokenVersion` on password reset to immediately invalidate all existing JWT sessions in `authenticate.js`.
- **Order Confirmation & Delivery OTP Emails (`server/src/routes/orders.js`, `server/src/routes/webhooks.js`, `server/src/routes/admin.js`):**
  - COD orders dispatch confirmation emails on placement (`POST /api/orders`); Razorpay online orders dispatch confirmation emails only after verified/captured payment (`POST /api/orders/:orderId/verify-payment` or `/api/webhooks/razorpay`) with duplicate-send protection (`notificationStatus.emailSent`).
  - Updating an order to `out_for_delivery` (or `generateDeliveryOtp`) in `/api/admin/orders/:id/status` emails the generated 6-digit delivery OTP to the customer's verified email via Gmail SMTP.

### Three.js Real 3D Sneaker Model Upgrade (`client/public/models/legends-sneaker.glb`, `client/src/components/ThreeSneakerStage.jsx`, `client/src/pages/HomePage.jsx`)

- Integrated the uploaded 3D sneaker `.glb` model (`client/public/models/legends-sneaker.glb`, 14.95 MB, `NikeShoe` PBR material, verified `200 OK` from `http://localhost:5173/models/legends-sneaker.glb`) via `GLTFLoader`, replacing the 2D framed sneaker display in `ThreeSneakerStage.jsx`.
- Centered and normalized the 3D geometry via `Box3`, added `RoomEnvironment` PBR reflections, dynamic colorway rim light + subtle glowing orbital halo + soft contact glow, direct canvas drag-to-spin (`legends-hero-drag-zone`), drag handle with momentum coasting, quarter-turn arrows, and preloaded `/models/legends-sneaker.glb` in `client/index.html`.
- Improved OTP UX & rate-limit headroom: raised general `/api/auth` rate limit in `server/src/app.js` from `20` to `120` (while keeping `otpIpLimiter` at `25` on OTP endpoints) and clarified Gmail Email OTP instructions and optional Phone verification in `client/src/pages/AccountPage.jsx`.

### Verification Results (2026-12-01 — MongoDB Atlas M0 Live Verification)

- **Backend Test Suite Against Live MongoDB Atlas (`npm --prefix server test`):** ✅ `41/41` tests passed, `0` failures (`node --test`, `9364.6ms`):
  - Executed directly against live MongoDB Atlas cluster `legends` (`ac-wyaxniu-shard-00-*.7ltrhge.mongodb.net`, database `legends`).
  - Covers admin authorization (`requireAdmin`), product inventory/size modeling, user contact verification state, Nominatim GPS address mapping, Google OAuth ID-token verification (`1623.1ms`), delivery agent OTP isolation & workflow (`5027.9ms`), purpose-bound HMAC email OTP lifecycle & Nodemailer Gmail SMTP templates (`5063.4ms`), Razorpay Test Mode E2E order creation/signature verification/webhook & payment persistence (`3643.1ms`), production admin bootstrap protections, Resend & **Brevo HTTPS REST API** OTP delivery (`EMAIL_PROVIDER=brevo`), checkout pricing, password policy, and HMAC webhook signatures.
- **Atlas Product Load, Registration, Order & Payment Persistence Probe:** ✅ Verified live HTTP round-trips against Atlas:
  - `GET /api/health` returned `200 OK` (`status: "ok"`).
  - `GET /api/products` loaded all `5` migrated sneakers (`phoenix`, `nova`, `stealth`, `terra`, `raptor`) from Atlas preserving ObjectIds (`6b0dbcc19b34699ceb2b9be2`–`6b0dbcc19b34699ceb2b9be6`), `demoPriceInr`, `image` paths, and `sizeInventory`.
  - `POST /api/auth/register` + `POST /api/auth/login` persisted and authenticated customer account in Atlas `users`.
  - `POST /api/orders/quote` + `POST /api/orders` persisted order in Atlas `orders`.
  - `POST /api/orders/:orderId/payment` created live Razorpay Test order (`paymentMode: "test"`, `amount: 546900` paise) and persisted `providerOrderId` in Atlas `orders` (temporary probe docs removed and stock restored afterwards).
- **Atlas Data Explorer Snapshot (`legends` DB):** ✅ `products` (`5` documents), `users`, `orders`, `reviews`, `deliverywebhookevents` collections initialized cleanly. Local MongoDB (`127.0.0.1:27017/legends`) kept intact (`5` products, `6` users, `4` orders, `8` deliverywebhookevents).
- **Live Gmail SMTP Registration Probe:** ✅ `POST http://127.0.0.1:4000/api/auth/register` returned `201` with `otpSent: true` via live Gmail SMTP (`smtp.gmail.com:465`).
- **Frontend Production Build (`npm --prefix client run build`):** ✅ Passed (`vite v6.4.4`, `91` modules transformed in `5.51s`, `0` errors; outputs `dist/index.html`, `dist/assets/index-*.css`, `dist/assets/index-*.js`).
- **3D Model Asset Check:** ✅ `client/dist/models/legends-sneaker.glb` verified present in production Vite output at `14,954,276` bytes (~14.95 MB, under GitHub's 100 MB file limit — no Git LFS required — and under Vercel static CDN asset limits).
- **Syntax & Secret Hygiene Scan:** ✅ `node --check` passed on `server/src/server.js`, `server/src/config.js`, and `server/src/app.js`; zero credentials or real API secrets exposed outside `.env`.

### MongoDB Atlas M0 Connection & Product Migration (`server/.env`, `server/src/config.js`)

- Updated `MONGODB_URI` in `server/.env` (untracked) to point to the MongoDB Atlas M0 `Legends` cluster (`mongodb+srv://<username>:<password>@legends.7ltrhge.mongodb.net/legends?retryWrites=true&w=majority`), explicitly targeting the `legends` database.
- **Windows SRV DNS Loopback Safeguard (`server/src/config.js`):** Resolved `querySrv ECONNREFUSED` caused when Node.js c-ares DNS defaults to `['127.0.0.1']` on Windows by setting `dns.setServers(['8.8.8.8', '1.1.1.1'])` **only** when `MONGODB_URI` starts with `mongodb+srv://` and `dns.getServers()` only contains loopback addresses (`127.0.0.1` / `::1`), leaving cloud container DNS (Render/Linux) untouched.
- Migrated all 5 local sneaker documents (`phoenix` `₹5,499`, `nova` `₹5,799`, `stealth` `₹4,999`, `terra` `₹6,299`, `raptor` `₹5,999`) from `127.0.0.1:27017/legends.products` to Atlas `legends.products`, preserving exact `_id`, `slug`, `demoPriceInr`, `image`, `availableSizes`, and `sizeInventory` fields without deleting or resetting the local database.

---

## Latest Development Update — Cloud Deployment Preparation: Vercel, Render Free & MongoDB Atlas M0 (2026-12-01)

Prepared the entire codebase for cloud hosting across **Vercel** (frontend), **Render Free** (backend), and **MongoDB Atlas M0** (database) while preserving all existing storefront, 3D WebGL, Google OAuth, Razorpay Test Mode, GPS, Email OTP, Admin, and Delivery features intact.

### 1. Environment-Driven API Base URL (Frontend)
- Created `client/src/utils/apiBase.js`:
  - Exports `API_BASE_URL` resolved from `import.meta.env.VITE_API_URL` (with trailing slashes stripped).
  - Falls back to `http://localhost:4000/api` **only** when `!import.meta.env.PROD` (local Vite development). In production builds, logs an explicit console error if `VITE_API_URL` was omitted so silent misrouting is caught immediately.
- Replaced hardcoded `http://localhost:4000/api` fallbacks in `client/src/hooks/useAccount.js` and `client/src/hooks/useCatalog.js`, and removed hardcoded `http://localhost:4000` troubleshooting text in `client/src/components/IntroLanding.jsx` with `API_BASE_URL` references.

### 2. Standalone Server Packaging (Render Root Directory = `server`)
- Extracted `DEFAULT_PRODUCTS` (all 5 sneakers: `phoenix`, `nova`, `stealth`, `terra`, `raptor`) into `server/src/data/defaultProducts.js`.
- Updated `server/src/server.js` and `server/src/scripts/seedProducts.js` to import from `../data/defaultProducts.js` instead of `../../client/src/data/products.js`, eliminating any cross-directory dependency on `client/` during isolated Render builds.

### 3. Express Binding, Reverse Proxy & Production CORS (`server/src/config.js`, `server/src/app.js`, `server/src/server.js`)
- `server/src/config.js`:
  - Added `host: (process.env.HOST || "0.0.0.0").trim()` alongside `port: parsePort(process.env.PORT, 4000)`.
  - Parsed comma-separated `CLIENT_ORIGIN` values into normalized origin list `clientOrigins`, defaulting to `""` (no `localhost` fallback) whenever `NODE_ENV=production`.
  - Added Brevo HTTPS API keys (`brevoApiKey`, `brevoSenderEmail`).
  - Confirmed `adminUsername` and `adminPassword` default to `""` when `isProduction === true` (and `server/src/services/adminBootstrap.js` rejects default `admin`, common weak passwords, or `< 12` character passwords in production).
- `server/src/app.js`:
  - Added `app.set("trust proxy", 1)` so `express-rate-limit` uses client IPs accurately behind Render's reverse proxy (`X-Forwarded-For`).
  - Configured production CORS against `config.clientOrigins` (allowing `http://localhost:5173` and `http://127.0.0.1:5173` only when `!config.isProduction`), including `OPTIONS` method and `X-Razorpay-Event-Id` header alongside `Content-Type`, `Authorization`, and `X-Webhook-Signature`.
- `server/src/server.js`:
  - Configured `mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 })` for reliable MongoDB Atlas M0 handshake feedback.
  - Bound Express via `app.listen(config.port, config.host, ...)` and verified `"start": "node src/server.js"` in `server/package.json`.

### 4. Render Free Outbound SMTP Workaround — HTTPS Email APIs (`server/src/services/emailVerification.js`, `server/src/routes/*.js`)
- Because **Render Free** restricts outbound SMTP ports (`465` / `587`) used by Gmail SMTP, added native **Brevo HTTPS REST API** support (`POST https://api.brevo.com/v3/smtp/email` over TLS port `443`, free tier ~300 emails/day, supports single verified Gmail sender without buying a custom domain):
  - Activated via `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and `EMAIL_FROM_NAME`.
  - Retained full support for **Resend HTTPS REST API** (`EMAIL_PROVIDER=resend` over port `443`, requires verified domain in `NODE_ENV=production`) and **Gmail SMTP** (`EMAIL_PROVIDER=gmail` for local dev / paid hosts).
  - Extracted shared `buildEmailSenderConfig(config)` helper and updated `server/src/routes/auth.js`, `orders.js`, `webhooks.js`, and `admin.js` to eliminate duplicated email-config object literals across routes.

### 5. Vercel SPA Routing, Asset Caching & Git Secret Exclusion
- Created `client/vercel.json`:
  - Rewrite rule `/(.*)` -> `/index.html` so direct page loads and browser refreshes on `/home`, `/collection`, `/product/:slug`, `/checkout`, `/orders`, `/account`, and `/admin/*` work under React Router without 404 errors.
  - Long-lived `Cache-Control` headers for `/models/(.*)` (`max-age=31536000, immutable`, optimizing repeat loads of the 14.95 MB `.glb` sneaker model) and `/images/(.*)` (`max-age=604800, stale-while-revalidate=86400`).
- Updated `.gitignore` rules across root `.gitignore`, `client/.gitignore`, and `server/.gitignore` to exclude `.env`, `.env.*`, `node_modules/`, `dist/`, `.vite/`, and `coverage/` while keeping `!.env.example`.
- Created `client/.env.example` and updated `server/.env.example` with complete placeholder variables (zero live keys committed).

### 6. Deployment Checklist & Exact Configuration Reference (Not Yet Deployed)

- **MongoDB Atlas M0:** Create M0 cluster + DB user -> add Network Access `0.0.0.0/0` -> set `MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/legends?retryWrites=true&w=majority`.
- **Render Free (`server/`):**
  - Root Directory: `server` | Build: `npm install` | Start: `npm start` | Health Check: `/api/health`
  - Required env vars: `NODE_ENV=production`, `HOST=0.0.0.0`, `CLIENT_ORIGIN=https://<your-app>.vercel.app`, `MONGODB_URI`, `JWT_SECRET` (32+ chars), `ADMIN_USERNAME`, `ADMIN_PASSWORD` (12+ chars, not `admin`), `ADMIN_EMAIL`, `EMAIL_PROVIDER=brevo` (or `resend`), `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `EMAIL_FROM_NAME=LEGENDS`, `GOOGLE_CLIENT_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `DELIVERY_WEBHOOK_SECRET`, `CASH_COLLECTION_WEBHOOK_SECRET`.
- **Vercel (`client/`):**
  - Framework: `Vite` | Root Directory: `client` | Build: `npm run build` | Output: `dist`
  - Required env vars: `VITE_API_URL=https://<your-render-service>.onrender.com/api`, `VITE_RAZORPAY_KEY_ID`, `VITE_GOOGLE_CLIENT_ID`.
- **Google Cloud Console & Razorpay:** Add `https://<your-app>.vercel.app` (alongside `http://localhost:5173`) to Google OAuth Authorized JavaScript Origins; optionally point Razorpay Test Mode webhook to `https://<your-render-service>.onrender.com/api/webhooks/razorpay`.
