import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { gsap } from "gsap";
import { AddressFields } from "../components/AccountDialog.jsx";
import { useStore } from "../context/StoreContext.jsx";

const emptyAddress = {
  label: "Home",
  recipientName: "",
  phone: "",
  houseFlat: "",
  street: "",
  locality: "",
  landmark: "",
  city: "",
  state: "",
  postalCode: "",
  latitude: null,
  longitude: null,
  isDefault: false,
};

function formatPrice(amount) {
  return `₹${Number(amount).toLocaleString("en-IN")}`;
}

function AccountPage() {
  const navigate = useNavigate();
  const { account } = useStore();
  const submitLockRef = useRef(false);
  const authFormRef = useRef(null);
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [credentials, setCredentials] = useState({
    email: "",
    password: "",
    fullName: "",
    phone: "",
  });
  const [profile, setProfile] = useState({ fullName: "", email: "", phone: "" });
  const [phoneCode, setPhoneCode] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [addressDraft, setAddressDraft] = useState(null);
  const [editingAddressId, setEditingAddressId] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [orders, setOrders] = useState([]);
  const [ordersError, setOrdersError] = useState("");

  // Forgot password states
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotCode, setForgotCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotBusy, setForgotBusy] = useState(false);

  // Delivery agent states
  const [deliveryOrders, setDeliveryOrders] = useState([]);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [otpInputs, setOtpInputs] = useState({});
  const [verifyingOrderId, setVerifyingOrderId] = useState("");

  const fetchDeliveryOrders = useCallback(async () => {
    if (account.user?.role !== "deliveryAgent") return;
    setDeliveryLoading(true);
    try {
      const res = await account.request("/delivery/orders");
      setDeliveryOrders(res.orders || []);
    } catch (err) {
      setError(err.message || "Failed to load assigned deliveries.");
    } finally {
      setDeliveryLoading(false);
    }
  }, [account]);

  useEffect(() => {
    if (account.user?.role === "deliveryAgent") {
      fetchDeliveryOrders();
    }
  }, [account.user?.role, fetchDeliveryOrders]);

  async function handleVerifyOtp(orderId) {
    const otp = otpInputs[orderId];
    if (!otp || otp.length !== 6) {
      alert("Please enter the 6-digit delivery OTP provided by the customer.");
      return;
    }
    setVerifyingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const res = await account.request(`/delivery/orders/${orderId}/verify-otp`, {
        method: "POST",
        body: JSON.stringify({ otp }),
      });
      setNotice(res.message || "Delivery verified successfully.");
      setOtpInputs((prev) => ({ ...prev, [orderId]: "" }));
      fetchDeliveryOrders();
    } catch (err) {
      setError(err.message || "Failed to verify delivery OTP.");
    } finally {
      setVerifyingOrderId("");
    }
  }

  useEffect(() => {
    if (!account.user) return;
    setProfile({
      fullName: account.user.fullName || "",
      email: account.user.email || "",
      phone: account.user.phone || "",
    });
    account
      .request("/orders/mine")
      .then(({ orders: result }) => {
        setOrders(result || []);
        setOrdersError("");
      })
      .catch((requestError) => setOrdersError(requestError.message));
  }, [account.user, account.request]);

  useLayoutEffect(() => {
    if (account.user || account.loading || !authFormRef.current) return undefined;
    const media = gsap.matchMedia();
    const context = gsap.context(() => {
      media.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          authFormRef.current,
          { autoAlpha: 0, y: 10 },
          { autoAlpha: 1, duration: 0.28, ease: "power2.out", y: 0 },
        );
      });
    }, authFormRef);

    return () => {
      media.revert();
      context.revert();
    };
  }, [account.loading, account.user, mode]);

  async function submit(action) {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  }

  async function updateLocation(onAddress) {
    if (!navigator.geolocation) {
      setLocationError(
        "Location is unavailable in this browser. You can enter the address manually.",
      );
      return;
    }
    setLocationBusy(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const result = await account.request("/account/addresses/reverse-geocode", {
            method: "POST",
            body: JSON.stringify({
              latitude: coords.latitude,
              longitude: coords.longitude,
            }),
          });
          onAddress((current) => ({ ...current, ...result.address }));
        } catch (requestError) {
          setLocationError(
            `${requestError.message} Enter the address manually if needed.`,
          );
        } finally {
          setLocationBusy(false);
        }
      },
      (geoError) => {
        const message =
          geoError.code === 1
            ? "Location permission was denied. You can enter the address manually."
            : geoError.code === 3
              ? "Location lookup timed out. Try again or enter the address manually."
              : "Current location is unavailable. You can enter the address manually.";
        setLocationError(message);
        setLocationBusy(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function saveProfile(event) {
    event.preventDefault();
    await submit(async () => {
      const response = await account.request("/account/me", {
        method: "PATCH",
        body: JSON.stringify(profile),
      });
      account.setUser(response.user);
      setNotice("Profile saved. Changed contact details need fresh verification.");
    });
  }

  async function saveAddress(event) {
    event.preventDefault();
    await submit(async () => {
      const path = editingAddressId
        ? `/account/addresses/${editingAddressId}`
        : "/account/addresses";
      const result = await account.updateAddresses(
        path,
        editingAddressId ? "PATCH" : "POST",
        addressDraft,
      );
      if (result.user) account.setUser(result.user);
      setAddressDraft(null);
      setEditingAddressId("");
      setNotice("Saved delivery address updated.");
    });
  }

  if (!account.user) {
    return (
      <div className="page-container account-page account-page--auth">
        <div className="account-page__glow" aria-hidden="true" />
        <div className="account-panel-frame">
          <section className="account-panel" aria-labelledby="account-auth-title">
            <header className="account-panel__header">
              <p className="eyebrow">LEGENDS / CUSTOMER ACCOUNT</p>
              <h1 id="account-auth-title">
                {mode === "forgot-password"
                  ? "Reset Password."
                  : mode === "register"
                    ? "Join LEGENDS."
                    : "Welcome back."}
              </h1>
              <p className="account-panel__subtitle">
                {mode === "forgot-password"
                  ? "Recover your account credentials using your verified email address."
                  : mode === "register"
                    ? "Create your account to save delivery addresses, verify your contacts, and place orders."
                    : "Sign in to manage your saved addresses, contact verification, and order history."}
              </p>
            </header>

            {error && (
              <p className="checkout-message checkout-message--error account-panel__alert" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="checkout-message checkout-message--info account-panel__alert" role="status">
                {notice}
              </p>
            )}
            {mode === "login" && account.sessionError && !account.loading && (
              <p className="checkout-message checkout-message--error account-panel__alert" role="alert">
                {account.sessionError}
              </p>
            )}

            {account.loading ? (
              <p className="account-panel__loading" role="status">
                Restoring your secure session…
              </p>
            ) : mode === "forgot-password" ? (
              <div className="checkout-form account-panel__form" style={{ marginTop: "1rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                  <h3 style={{ margin: 0, fontSize: "1.1rem", color: "#ff6700" }}>Account Recovery</h3>
                  <button
                    className="account-text-button"
                    onClick={() => {
                      setMode("login");
                      setError("");
                      setNotice("");
                    }}
                    style={{ background: "none", border: "none", color: "#a4b0b0", cursor: "pointer", fontSize: "0.82rem" }}
                    type="button"
                  >
                    ← Back to Sign in
                  </button>
                </div>

                {forgotStep === 1 ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setForgotBusy(true);
                      setError("");
                      setNotice("");
                      try {
                        const res = await account.request(
                          "/auth/forgot-password/request",
                          {
                            method: "POST",
                            body: JSON.stringify({ email: forgotEmail }),
                          },
                          false,
                        );
                        setForgotStep(2);
                        setNotice(res.message || "Reset code sent to your email. Check your inbox.");
                      } catch (err) {
                        setError(err.message || "Failed to request password reset code.");
                      } finally {
                        setForgotBusy(false);
                      }
                    }}
                  >
                    <p className="account-muted" style={{ marginBottom: "1rem" }}>
                      Enter your registered email address. We will send a 6-digit verification code to reset your password.
                    </p>
                    <label>
                      Email address
                      <input
                        placeholder="you@example.com"
                        required
                        type="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                      />
                    </label>
                    <button
                      className="button button--primary account-panel__submit"
                      disabled={forgotBusy}
                      style={{ marginTop: "1rem" }}
                      type="submit"
                    >
                      {forgotBusy ? "Sending code…" : "Send Reset Code"}
                    </button>
                  </form>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (newPassword !== confirmPassword) {
                        setError("Passwords do not match.");
                        return;
                      }
                      if (newPassword.length < 5) {
                        setError("Password must be at least 5 characters.");
                        return;
                      }
                      setForgotBusy(true);
                      setError("");
                      setNotice("");
                      try {
                        const res = await account.request(
                          "/auth/forgot-password/verify",
                          {
                            method: "POST",
                            body: JSON.stringify({
                              email: forgotEmail,
                              code: forgotCode,
                              newPassword,
                            }),
                          },
                          false,
                        );
                        setMode("login");
                        setForgotStep(1);
                        setForgotCode("");
                        setNewPassword("");
                        setConfirmPassword("");
                        setNotice(res.message || "Password updated successfully. Please sign in.");
                      } catch (err) {
                        setError(err.message || "Failed to reset password.");
                      } finally {
                        setForgotBusy(false);
                      }
                    }}
                  >
                    <p className="account-muted" style={{ marginBottom: "1rem" }}>
                      Enter the 6-digit code sent for <strong>{forgotEmail}</strong> and your new password.
                    </p>
                    <label>
                      6-digit reset code
                      <input
                        inputMode="numeric"
                        maxLength={6}
                        pattern="[0-9]{6}"
                        placeholder="123456"
                        required
                        value={forgotCode}
                        onChange={(e) => setForgotCode(e.target.value)}
                      />
                    </label>
                    <label>
                      New Password
                      <input
                        minLength={5}
                        maxLength={128}
                        placeholder="Minimum 5 characters"
                        required
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </label>
                    <label>
                      Confirm New Password
                      <input
                        minLength={5}
                        maxLength={128}
                        placeholder="Re-enter new password"
                        required
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </label>
                    <button
                      className="button button--primary account-panel__submit"
                      disabled={forgotBusy}
                      style={{ marginTop: "1rem" }}
                      type="submit"
                    >
                      {forgotBusy ? "Updating password…" : "Update Password & Sign In"}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <>
                <div className="account-tabs account-tabs--panel" role="tablist" aria-label="Account action">
                  <button
                    aria-pressed={mode === "login"}
                    onClick={() => {
                      setMode("login");
                      setError("");
                      setNotice("");
                    }}
                    type="button"
                  >
                    Sign in
                  </button>
                  <button
                    aria-pressed={mode === "register"}
                    onClick={() => {
                      setMode("register");
                      setError("");
                      setNotice("");
                      account.clearSessionError();
                    }}
                    type="button"
                  >
                    Create account
                  </button>
                </div>

                <form
                  className="checkout-form account-panel__form"
                  ref={authFormRef}
                  onSubmit={(event) => {
                    event.preventDefault();
                    submit(async () => {
                      const password = credentials.password;
                      if (password.length < 5)
                        throw new Error("Password must be at least 5 characters.");
                      if (password.length > 128)
                        throw new Error("Password must not exceed 128 characters.");
                      if (new TextEncoder().encode(password).length > 72) {
                        throw new Error("Password must not exceed 72 UTF-8 bytes.");
                      }
                      const path =
                        mode === "register" ? "/auth/register" : "/auth/login";
                      if (mode === "register") account.clearSessionError();
                      const payload =
                        mode === "register"
                          ? credentials
                          : {
                              identifier: credentials.email.trim(),
                              password: credentials.password,
                            };
                      const loggedInUser = await account.authenticate(path, payload);
                      if (loggedInUser?.role === "admin") {
                        navigate("/admin", { replace: true });
                        return;
                      }
                      setNotice(
                        mode === "register"
                          ? "Account created! Enter the 6-digit verification code sent to your email (valid for 5 minutes)."
                          : "You are signed in.",
                      );
                    });
                  }}
                >
                  {mode === "register" && (
                    <>
                      <label>
                        Full name
                        <input
                          autoComplete="name"
                          maxLength="100"
                          placeholder="Enter your full name"
                          required
                          value={credentials.fullName}
                          onChange={(event) =>
                            setCredentials({
                              ...credentials,
                              fullName: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        Indian mobile number
                        <input
                          autoComplete="tel"
                          inputMode="tel"
                          placeholder="10-digit mobile number"
                          required
                          value={credentials.phone}
                          onChange={(event) =>
                            setCredentials({
                              ...credentials,
                              phone: event.target.value,
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                  <label>
                    {mode === "register" ? "Email address" : "Email or username"}
                    <input
                      autoComplete={mode === "register" ? "email" : "username"}
                      placeholder={
                        mode === "register"
                          ? "you@example.com"
                          : "you@example.com or admin"
                      }
                      required
                      type={mode === "register" ? "email" : "text"}
                      value={credentials.email}
                      onChange={(event) =>
                        setCredentials({
                          ...credentials,
                          email: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Password
                    <input
                      autoComplete={
                        mode === "register" ? "new-password" : "current-password"
                      }
                      minLength={5}
                      maxLength={128}
                      placeholder="Minimum 5 characters"
                      required
                      type="password"
                      value={credentials.password}
                      onChange={(event) =>
                        setCredentials({
                          ...credentials,
                          password: event.target.value,
                        })
                      }
                    />
                  </label>
                  {mode === "login" && (
                    <div style={{ display: "flex", justifyContent: "flex-end", margin: "-6px 0 10px" }}>
                      <button
                        className="account-text-button"
                        onClick={() => {
                          setMode("forgot-password");
                          setForgotStep(1);
                          setError("");
                          setNotice("");
                        }}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#ff8533",
                          cursor: "pointer",
                          fontSize: "0.82rem",
                          padding: 0,
                          textDecoration: "underline",
                        }}
                        type="button"
                      >
                        Forgot Password?
                      </button>
                    </div>
                  )}
                  <p className="account-muted">
                    Use at least 5 characters (maximum 128 characters and 72 UTF-8 bytes).
                  </p>
                  <button
                    className="button button--primary account-panel__submit"
                    disabled={busy}
                    type="submit"
                  >
                    {busy
                      ? "Please wait…"
                      : mode === "register"
                        ? "Create account"
                        : "Sign in"}
                  </button>
                </form>

                <footer className="account-panel__footer">
                  <p className="account-muted">
                    A valid account session is required for saved addresses and checkout.
                  </p>
                  <Link className="product-card__link" to="/collection">
                    Browse collection <span aria-hidden="true">↗</span>
                  </Link>
                </footer>
              </>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container account-page account-page--dashboard">
      <div className="account-page__glow" aria-hidden="true" />
      <div className="section-wrap shop-page account-dashboard">
        <div className="shop-page__header">
          <div>
            <p className="eyebrow">
              {account.user.role === "deliveryAgent"
                ? "LEGENDS / DELIVERY AGENT PORTAL"
                : account.user.role === "admin"
                  ? "LEGENDS / ADMINISTRATOR"
                  : "LEGENDS / CUSTOMER ACCOUNT"}
            </p>
            <h1>
              {account.user.role === "deliveryAgent"
                ? "Assigned deliveries."
                : "Your account."}
            </h1>
            <p className="shop-page__subtitle">
              Signed in as {account.user.fullName || account.user.email} ({account.user.role}).
            </p>
          </div>
          <div className="shop-page__header-actions">
            {account.user.role === "admin" && (
              <Link className="button button--primary" to="/admin">
                Open Admin Dashboard <span aria-hidden="true">↗</span>
              </Link>
            )}
            {account.user.role === "customer" && (
              <Link className="button button--outline" to="/orders">
                View all orders <span aria-hidden="true">↗</span>
              </Link>
            )}
            <Link className="product-card__link" to="/collection">
              Browse collection <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>

        {error && (
          <p className="checkout-message checkout-message--error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="checkout-message checkout-message--info" role="status">
            {notice}
          </p>
        )}

        {account.user.role === "deliveryAgent" ? (
          <div className="account-content account-content--page">
            <section className="account-section account-section--card">
              <div className="account-section__heading">
                <div>
                  <h2 style={{ color: "#ff6700" }}>Active Deliveries ({deliveryOrders.length})</h2>
                  <p className="account-muted">
                    Deliver orders and confirm customer handoff using the 6-digit delivery OTP.
                  </p>
                </div>
                <button
                  className="account-signout"
                  onClick={() => {
                    account.signOut();
                    setNotice("You have signed out.");
                  }}
                  type="button"
                >
                  Sign out
                </button>
              </div>

              {deliveryLoading && <p className="account-muted">Loading assigned orders…</p>}
              {!deliveryLoading && deliveryOrders.length === 0 && (
                <div style={{ textAlign: "center", padding: "2.5rem", color: "#a4b0b0" }}>
                  <p>You currently have no active deliveries assigned.</p>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", marginTop: "1rem" }}>
                {deliveryOrders.map((ord) => {
                  const isDelivered = ord.deliveryStatus === "delivered";
                  const isVerifying = verifyingOrderId === ord.id;
                  const otpVal = otpInputs[ord.id] || "";

                  return (
                    <div
                      key={ord.id}
                      style={{
                        background: "#070d0d",
                        border: "1px solid rgba(255, 103, 0, 0.25)",
                        borderRadius: "10px",
                        padding: "1.25rem",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: "0.5rem",
                          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                          paddingBottom: "0.5rem",
                          marginBottom: "0.75rem",
                        }}
                      >
                        <div>
                          <strong style={{ color: "#ff6700" }}>ORDER #{ord.id.slice(-6).toUpperCase()}</strong>
                          <span style={{ margin: "0 6px", color: "#666" }}>·</span>
                          <span style={{ fontSize: "0.82rem", color: "#aaa" }}>
                            {new Date(ord.createdAt).toLocaleDateString("en-IN")}
                          </span>
                        </div>
                        <span
                          style={{
                            padding: "0.2rem 0.6rem",
                            borderRadius: "999px",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            background: isDelivered ? "rgba(34, 197, 94, 0.2)" : "rgba(255, 103, 0, 0.2)",
                            color: isDelivered ? "#86efac" : "#ff8533",
                          }}
                        >
                          {ord.deliveryStatus.replace(/_/g, " ").toUpperCase()}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                          gap: "1rem",
                        }}
                      >
                        <div>
                          <p style={{ margin: "0 0 0.2rem", fontWeight: 600 }}>{ord.customerName}</p>
                          <p style={{ margin: "0 0 0.2rem", fontSize: "0.85rem", color: "#cfd6d6" }}>
                            📞 {ord.customerPhone}
                          </p>
                          <p style={{ margin: "0.3rem 0 0", fontSize: "0.8rem", color: "#888" }}>
                            📍 {[
                              ord.shippingAddress?.houseFlat,
                              ord.shippingAddress?.street,
                              ord.shippingAddress?.locality,
                              ord.shippingAddress?.city,
                              ord.shippingAddress?.postalCode,
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        </div>

                        <div>
                          <p style={{ margin: "0 0 0.2rem", fontSize: "0.85rem", color: "#aaa" }}>
                            Payment: <strong>{ord.paymentMethod}</strong> ({ord.paymentStatus})
                          </p>
                          <p
                            style={{
                              margin: "0 0 0.4rem",
                              fontSize: "0.95rem",
                              fontWeight: 700,
                              color: "#ff6700",
                            }}
                          >
                            Collect Amount: {formatPrice(ord.totalInr)}
                          </p>
                          <p style={{ margin: "0", fontSize: "0.8rem", color: "#888" }}>
                            {ord.items.map((i) => `${i.productName} (UK ${i.size}) × ${i.quantity}`).join(", ")}
                          </p>
                        </div>
                      </div>

                      <div
                        style={{
                          marginTop: "1rem",
                          borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                          paddingTop: "0.75rem",
                        }}
                      >
                        {isDelivered ? (
                          <p style={{ margin: 0, color: "#86efac", fontSize: "0.85rem", fontWeight: 600 }}>
                            ✓ Delivered on {new Date(ord.deliveredAt).toLocaleString("en-IN")} (OTP Verified)
                          </p>
                        ) : (
                          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
                            <input
                              type="text"
                              maxLength="6"
                              pattern="[0-9]{6}"
                              placeholder="Customer Delivery OTP"
                              value={otpVal}
                              onChange={(e) =>
                                setOtpInputs({ ...otpInputs, [ord.id]: e.target.value.replace(/[^0-9]/g, "") })
                              }
                              style={{
                                background: "#151b1b",
                                border: "1px solid #ff6700",
                                color: "#fff",
                                padding: "0.45rem 0.8rem",
                                borderRadius: "6px",
                                width: "170px",
                                fontSize: "0.9rem",
                                letterSpacing: "2px",
                              }}
                            />
                            <button
                              className="button button--primary"
                              disabled={isVerifying || otpVal.length !== 6}
                              onClick={() => handleVerifyOtp(ord.id)}
                              type="button"
                              style={{ padding: "0.45rem 1rem", fontSize: "0.82rem" }}
                            >
                              {isVerifying ? "Verifying…" : "Verify OTP & Mark Delivered"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          <div className="account-content account-content--page">
          <section className="account-section account-section--card">
            <div className="account-section__heading">
              <h2>Profile &amp; contact verification</h2>
              <button
                className="account-signout"
                onClick={() => {
                  account.signOut();
                  setNotice("You have signed out.");
                }}
                type="button"
              >
                Sign out
              </button>
            </div>
            <form className="checkout-form account-panel__form" onSubmit={saveProfile}>
              <label>
                Full name
                <input
                  autoComplete="name"
                  maxLength="100"
                  required
                  value={profile.fullName}
                  onChange={(event) =>
                    setProfile({ ...profile, fullName: event.target.value })
                  }
                />
              </label>
              <div className="checkout-form__row">
                <label>
                  Email address
                  <input
                    autoComplete="email"
                    required
                    type="email"
                    value={profile.email}
                    onChange={(event) =>
                      setProfile({ ...profile, email: event.target.value })
                    }
                  />
                </label>
                <label>
                  Indian mobile number
                  <input
                    autoComplete="tel"
                    inputMode="tel"
                    required
                    value={profile.phone}
                    onChange={(event) =>
                      setProfile({ ...profile, phone: event.target.value })
                    }
                  />
                </label>
              </div>
              <button className="button button--outline" disabled={busy} type="submit">
                Save profile
              </button>
            </form>
            <div className="account-verification">
              <section>
                <p>
                  Email status:{" "}
                  <strong>
                    {account.user.emailVerified ? "Verified" : "Not verified"}
                  </strong>
                </p>
                {!account.user.emailVerified && (
                  <>
                    <p className="account-muted" style={{ margin: "0.25rem 0 0.75rem", fontSize: "0.84rem" }}>
                      Enter the 6-digit code sent to <strong>{account.user.email}</strong> (valid for 5 minutes; check Inbox or Spam), or resend after 60s.
                    </p>
                    <button
                      className="button button--outline"
                      disabled={busy}
                      onClick={() =>
                        submit(async () => {
                          const result = await account.request(
                            "/account/email/request-verification",
                            { method: "POST" },
                          );
                          setNotice(result.message);
                        })
                      }
                      type="button"
                    >
                      Resend email code
                    </button>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        submit(async () => {
                          const result = await account.request("/account/email/verify", {
                            method: "POST",
                            body: JSON.stringify({ code: emailCode }),
                          });
                          account.setUser(result.user);
                          setEmailCode("");
                          setNotice(result.message);
                        });
                      }}
                    >
                      <label>
                        Email code
                        <input
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          maxLength="6"
                          placeholder="6-digit OTP"
                          required
                          value={emailCode}
                          onChange={(event) => setEmailCode(event.target.value)}
                        />
                      </label>
                      <button
                        className="button button--primary"
                        disabled={busy}
                        type="submit"
                      >
                        Verify email
                      </button>
                    </form>
                  </>
                )}
              </section>
              <section>
                <p>
                  Phone status:{" "}
                  <strong>
                    {account.user.phoneVerified ? "Verified" : "Optional (Not required for checkout)"}
                  </strong>
                </p>
                {!account.user.phoneVerified && (
                  <>
                    <button
                      className="button button--outline"
                      disabled={busy}
                      onClick={() =>
                        submit(async () => {
                          const result = await account.request(
                            "/account/phone/request-otp",
                            {
                              method: "POST",
                              body: JSON.stringify({ phone: profile.phone }),
                            },
                          );
                          setNotice(result.message);
                          await account.refresh();
                        })
                      }
                      type="button"
                    >
                      Send phone code
                    </button>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        submit(async () => {
                          const result = await account.request(
                            "/account/phone/verify-otp",
                            {
                              method: "POST",
                              body: JSON.stringify({ code: phoneCode }),
                            },
                          );
                          account.setUser(result.user);
                          setPhoneCode("");
                          setNotice(result.message);
                        });
                      }}
                    >
                      <label>
                        SMS code
                        <input
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          maxLength="10"
                          required
                          value={phoneCode}
                          onChange={(event) => setPhoneCode(event.target.value)}
                        />
                      </label>
                      <button
                        className="button button--primary"
                        disabled={busy}
                        type="submit"
                      >
                        Verify phone
                      </button>
                    </form>
                  </>
                )}
              </section>
            </div>
          </section>

          <section className="account-section account-section--card">
            <div className="account-section__heading">
              <h2>Saved delivery addresses</h2>
              {!addressDraft && (
                <button
                  className="button button--outline"
                  onClick={() => {
                    setAddressDraft({
                      ...emptyAddress,
                      recipientName: profile.fullName,
                      phone: profile.phone,
                    });
                    setEditingAddressId("");
                  }}
                  type="button"
                >
                  Add address
                </button>
              )}
            </div>
            {addressDraft && (
              <form className="checkout-form account-panel__form" onSubmit={saveAddress}>
                <AddressFields
                  value={addressDraft}
                  onChange={setAddressDraft}
                  onLocate={() => updateLocation(setAddressDraft)}
                  locating={locationBusy}
                  locationError={locationError}
                />
                <label className="account-checkbox">
                  <input
                    checked={addressDraft.isDefault}
                    onChange={(event) =>
                      setAddressDraft({
                        ...addressDraft,
                        isDefault: event.target.checked,
                      })
                    }
                    type="checkbox"
                  />{" "}
                  Set as default address
                </label>
                <div className="account-actions">
                  <button
                    className="button button--primary"
                    disabled={busy}
                    type="submit"
                  >
                    Save address
                  </button>
                  <button
                    className="button button--outline"
                    onClick={() => setAddressDraft(null)}
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            <div className="account-address-list">
              {account.addresses.map((address) => (
                <article className="account-address-card" key={address._id}>
                  <div>
                    <strong>{address.recipientName}</strong> · {address.label}{" "}
                    {address.isDefault && (
                      <span className="account-default">DEFAULT</span>
                    )}
                  </div>
                  <p>
                    {[
                      address.houseFlat,
                      address.street,
                      address.locality,
                      address.landmark,
                      address.city,
                      address.state,
                      address.postalCode,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  <p>{address.phone}</p>
                  <div className="account-actions">
                    {!address.isDefault && (
                      <button
                        className="account-text-button"
                        onClick={() =>
                          submit(async () => {
                            const result = await account.updateAddresses(
                              `/account/addresses/${address._id}/default`,
                              "POST",
                            );
                            account.setAddresses(result.addresses);
                          })
                        }
                        type="button"
                      >
                        Set default
                      </button>
                    )}
                    <button
                      className="account-text-button"
                      onClick={() => {
                        const fields = Object.fromEntries(
                          Object.keys(emptyAddress).map((key) => [
                            key,
                            address[key] ?? emptyAddress[key],
                          ]),
                        );
                        setEditingAddressId(address._id);
                        setAddressDraft({ ...emptyAddress, ...fields });
                        setLocationError("");
                      }}
                      type="button"
                    >
                      Edit
                    </button>
                    <button
                      className="account-text-button account-text-button--danger"
                      onClick={() =>
                        submit(async () => {
                          const result = await account.updateAddresses(
                            `/account/addresses/${address._id}`,
                            "DELETE",
                          );
                          account.setAddresses(result.addresses);
                        })
                      }
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
              {!account.addresses.length && !addressDraft && (
                <p className="account-muted">
                  Add an address to make checkout quicker.
                </p>
              )}
            </div>
          </section>

          <section className="account-section account-section--card">
            <div className="account-section__heading">
              <h2>Recent orders</h2>
              <Link className="product-card__link" to="/orders">
                Open Orders page <span aria-hidden="true">↗</span>
              </Link>
            </div>
            {ordersError && (
              <p className="checkout-message checkout-message--error" role="alert">
                {ordersError}
              </p>
            )}
            {orders.length ? (
              orders.slice(0, 3).map((order) => (
                <article className="account-order" key={order._id}>
                  <header>
                    <strong>
                      Order {order._id.slice(-8).toUpperCase()}
                      {order.paymentMode === "test" && (
                        <span
                          style={{
                            marginLeft: "0.45rem",
                            padding: "0.1rem 0.4rem",
                            fontSize: "0.66rem",
                            borderRadius: "999px",
                            background: "rgba(255, 103, 0, 0.18)",
                            color: "#ff8533",
                            fontWeight: 700,
                          }}
                        >
                          TEST MODE
                        </span>
                      )}
                    </strong>
                    <span>{new Date(order.createdAt).toLocaleDateString()}</span>
                  </header>
                  <p>
                    {order.items
                      .map((item) => `${item.productName} · UK ${item.size} × ${item.quantity}`)
                      .join(" / ")}
                  </p>
                  <p>
                    {order.paymentMethod}
                    {order.paymentChannel ? ` (${order.paymentChannel.toUpperCase()})` : ""} · Order:{" "}
                    {order.orderStatus} · Payment: {order.paymentStatus} · Delivery:{" "}
                    {order.deliveryStatus}
                  </p>
                  <p>
                    Subtotal {formatPrice(order.subtotalInr)} · COD fee{" "}
                    {formatPrice(order.codFeeInr || 0)} · Online discount −
                    {formatPrice(order.onlineDiscountInr || 0)} ·{" "}
                    <strong>{formatPrice(order.totalInr)}</strong>
                  </p>
                  {(order.providerPaymentId || order.paidAt) && (
                    <p style={{ fontSize: "0.8rem", color: "#a4b0b0" }}>
                      {order.providerPaymentId && <>Payment ID: <code>{order.providerPaymentId}</code></>}
                      {order.paidAt && <> · Paid on {new Date(order.paidAt).toLocaleString("en-IN")}</>}
                    </p>
                  )}
                  <p>{order.shippingAddress?.address}</p>
                </article>
              ))
            ) : (
              !ordersError && <p className="account-muted">No orders yet.</p>
            )}
          </section>
        </div>
      )}
      </div>
    </div>
  );
}

export default AccountPage;
