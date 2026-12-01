import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { gsap } from "gsap";
import { useStore } from "../context/StoreContext.jsx";
import "./IntroLanding.css";

function IntroLanding() {
  const navigate = useNavigate();
  const { account } = useStore();
  const landingRef = useRef(null);
  const frameRef = useRef(0);
  const exitTimerRef = useRef(0);
  const googleBtnContainerRef = useRef(null);
  const [isExiting, setIsExiting] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isCheckingBackend, setIsCheckingBackend] = useState(true);
  const [isBackendWaking, setIsBackendWaking] = useState(false);
  const [authError, setAuthError] = useState("");
  const [backendOffline, setBackendOffline] = useState(false);
  const [configError, setConfigError] = useState("");
  const [googleClientId, setGoogleClientId] = useState(
    () => import.meta.env.VITE_GOOGLE_CLIENT_ID || "",
  );

  const accountRef = useRef(account);
  accountRef.current = account;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function fetchBackendAuthConfig({ interactive = false } = {}) {
    if (mountedRef.current) {
      setIsCheckingBackend(true);
      if (interactive) {
        setAuthError("");
      }
    }
    try {
      const cfg = await accountRef.current.request(
        "/auth/config",
        {},
        false,
        {
          retries: 2,
          timeoutMs: 22000,
          onRetry: () => {
            if (mountedRef.current) {
              setIsBackendWaking(true);
            }
          },
        },
      );
      if (!mountedRef.current) return { ok: false, clientId: "" };
      setBackendOffline(false);
      setConfigError("");
      setIsBackendWaking(false);
      const resolvedId = cfg?.googleClientId || googleClientId || "";
      if (cfg?.googleClientId) {
        setGoogleClientId(cfg.googleClientId);
      }
      return { ok: true, clientId: resolvedId };
    } catch (err) {
      if (!mountedRef.current) return { ok: false, clientId: "" };
      setIsBackendWaking(false);
      if (!err?.status) {
        setBackendOffline(true);
        return {
          ok: false,
          clientId: googleClientId,
          offline: true,
          error:
            "Unable to reach the backend API server. Render free tier may still be waking up — try again in a moment.",
        };
      }
      if (err.status === 404 || err.status >= 500) {
        const message =
          err.message ||
          "Backend auth configuration endpoint could not be reached.";
        setConfigError(message);
        return { ok: false, clientId: googleClientId, error: message };
      }
      return { ok: false, clientId: googleClientId, error: err.message || "" };
    } finally {
      if (mountedRef.current) {
        setIsCheckingBackend(false);
      }
    }
  }

  useEffect(() => {
    fetchBackendAuthConfig();
  }, [account.request]);

  useEffect(() => {
    if (!googleClientId) return undefined;

    let active = true;
    function initGoogle() {
      if (!active || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response.credential) {
            setAuthError("Google authentication did not return credentials. Try again.");
            setIsAuthenticating(false);
            return;
          }
          setIsAuthenticating(true);
          setAuthError("");
          try {
            await accountRef.current.authenticate("/auth/google", { idToken: response.credential });
            triggerExit();
          } catch (err) {
            setAuthError(err.message || "Google authentication failed.");
            setIsAuthenticating(false);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      });

      if (googleBtnContainerRef.current) {
        googleBtnContainerRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(googleBtnContainerRef.current, {
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text: "continue_with",
        });
      }
    }

    if (window.google?.accounts?.id) {
      initGoogle();
      return () => {
        active = false;
      };
    }

    const existingScript = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existingScript) {
      existingScript.addEventListener("load", initGoogle, { once: true });
      return () => {
        active = false;
      };
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    script.onerror = () => {
      if (active) {
        setAuthError("Could not load Google authentication services. Check your network connection.");
      }
    };
    document.body.appendChild(script);

    return () => {
      active = false;
    };
  }, [googleClientId]);

  function triggerExit() {
    window.google?.accounts?.id?.cancel?.();
    setIsExiting(true);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    exitTimerRef.current = window.setTimeout(
      () => navigate("/home"),
      reducedMotion ? 0 : 540,
    );
  }

  async function handleExplore() {
    if (isExiting || isAuthenticating || isCheckingBackend) return;
    setAuthError("");

    if (account.isAuthenticated) {
      triggerExit();
      return;
    }

    let resolvedClientId = googleClientId;
    if (backendOffline || !resolvedClientId) {
      const result = await fetchBackendAuthConfig({ interactive: true });
      if (!result.ok && result.offline) {
        setAuthError(result.error);
        return;
      }
      resolvedClientId = result.clientId || "";
      if (!resolvedClientId) {
        setAuthError(
          result.error ||
            configError ||
            "Google authentication is not configured. Set GOOGLE_CLIENT_ID in the backend environment to enable Explore sign-in.",
        );
        return;
      }
    }

    setIsAuthenticating(true);

    if (window.google?.accounts?.id) {
      try {
        window.google.accounts.id.prompt((notification) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            setIsAuthenticating(false);
            const btn = googleBtnContainerRef.current?.querySelector('div[role="button"]');
            if (btn) {
              btn.click();
            } else {
              setAuthError(
                "Google sign-in prompt was unavailable. Please click the Continue with Google button below.",
              );
            }
          } else if (
            notification.isDismissedMoment() &&
            notification.getDismissedReason() !== "credential_returned"
          ) {
            setIsAuthenticating(false);
            setAuthError("Google sign-in was cancelled. Sign in with Google to continue.");
          }
        });
      } catch {
        setIsAuthenticating(false);
        const btn = googleBtnContainerRef.current?.querySelector('div[role="button"]');
        if (btn) btn.click();
      }
    } else {
      setAuthError("Loading Google authentication services… please try again in a moment.");
      setIsAuthenticating(false);
    }
  }

  useLayoutEffect(() => {
    const landing = landingRef.current;
    if (!landing) return undefined;

    const media = gsap.matchMedia();
    const context = gsap.context(() => {
      media.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          ".legends-intro__logo",
          { autoAlpha: 0, scale: 0.93, y: 18 },
          { autoAlpha: 1, duration: 0.95, ease: "power3.out", scale: 1, y: 0 },
        );
        gsap.fromTo(
          [
            ".legends-intro__tagline",
            ".legends-intro__statement",
            ".legends-intro__explore",
          ],
          { autoAlpha: 0, y: 18 },
          {
            autoAlpha: 1,
            delay: 0.25,
            duration: 0.72,
            ease: "power2.out",
            stagger: 0.12,
            y: 0,
          },
        );
        gsap.fromTo(
          ".legends-intro__caption",
          { autoAlpha: 0, y: 10 },
          { autoAlpha: 1, delay: 0.65, duration: 0.6, ease: "power2.out", y: 0 },
        );
      });
    }, landing);

    return () => {
      media.revert();
      context.revert();
    };
  }, []);

  useEffect(() => {
    const landing = landingRef.current;
    if (!landing) return undefined;

    const motionPreference = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );

    const bounds = landing.getBoundingClientRect();
    const state = {
      targetX: bounds.width * 0.5,
      targetY: bounds.height * 0.45,
      currentX: bounds.width * 0.5,
      currentY: bounds.height * 0.45,
      width: Math.max(bounds.width, 1),
      height: Math.max(bounds.height, 1),
    };

    function applyVars() {
      const px = (state.currentX / state.width) * 100;
      const py = (state.currentY / state.height) * 100;
      const nx = (state.currentX / state.width - 0.5) * 2;
      const ny = (state.currentY / state.height - 0.5) * 2;

      landing.style.setProperty("--legends-intro-pointer-x", `${state.currentX.toFixed(1)}px`);
      landing.style.setProperty("--legends-intro-pointer-y", `${state.currentY.toFixed(1)}px`);
      landing.style.setProperty("--legends-intro-cursor-xpct", `${px.toFixed(2)}%`);
      landing.style.setProperty("--legends-intro-cursor-ypct", `${py.toFixed(2)}%`);
      landing.style.setProperty("--legends-intro-parallax-x", nx.toFixed(4));
      landing.style.setProperty("--legends-intro-parallax-y", ny.toFixed(4));
    }

    function stepInterpolation() {
      frameRef.current = 0;
      state.currentX += (state.targetX - state.currentX) * 0.085;
      state.currentY += (state.targetY - state.currentY) * 0.085;
      applyVars();

      if (
        Math.abs(state.targetX - state.currentX) > 0.35 ||
        Math.abs(state.targetY - state.currentY) > 0.35
      ) {
        frameRef.current = window.requestAnimationFrame(stepInterpolation);
      } else {
        state.currentX = state.targetX;
        state.currentY = state.targetY;
        applyVars();
      }
    }

    function updateMetrics() {
      const rect = landing.getBoundingClientRect();
      state.width = Math.max(rect.width, 1);
      state.height = Math.max(rect.height, 1);
    }

    function handlePointerMove(event) {
      if (event.pointerType === "touch") return;
      const rect = landing.getBoundingClientRect();
      state.width = Math.max(rect.width, 1);
      state.height = Math.max(rect.height, 1);
      state.targetX = Math.min(state.width, Math.max(0, event.clientX - rect.left));
      state.targetY = Math.min(state.height, Math.max(0, event.clientY - rect.top));

      if (motionPreference.matches) {
        state.currentX = state.targetX;
        state.currentY = state.targetY;
        applyVars();
        return;
      }

      if (!frameRef.current) {
        frameRef.current = window.requestAnimationFrame(stepInterpolation);
      }
    }

    function handlePointerLeave() {
      updateMetrics();
      state.targetX = state.width * 0.5;
      state.targetY = state.height * 0.45;

      if (motionPreference.matches) {
        state.currentX = state.targetX;
        state.currentY = state.targetY;
        applyVars();
        return;
      }

      if (!frameRef.current) {
        frameRef.current = window.requestAnimationFrame(stepInterpolation);
      }
    }

    applyVars();
    landing.addEventListener("pointermove", handlePointerMove);
    landing.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("resize", updateMetrics);

    return () => {
      landing.removeEventListener("pointermove", handlePointerMove);
      landing.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("resize", updateMetrics);
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
    };
  }, []);

  useEffect(
    () => () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
      window.google?.accounts?.id?.cancel?.();
    },
    [],
  );

  return (
    <main
      aria-label="LEGENDS — Move Beyond Welcome"
      className={`legends-intro${isExiting ? " legends-intro--exiting" : ""}`}
      ref={landingRef}
    >
      <div aria-hidden="true" className="legends-intro__backdrop">
        <div className="legends-intro__gradient-field" />
        <div className="legends-intro__blob legends-intro__blob--primary" />
        <div className="legends-intro__blob legends-intro__blob--secondary" />
        <div className="legends-intro__blob legends-intro__blob--tertiary" />
        <div className="legends-intro__cursor-glow" />
        <div className="legends-intro__vignette" />
      </div>

      <section className="legends-intro__composition" aria-labelledby="intro-tagline">
        <div className="legends-intro__logo">
          <img
            alt="LEGENDS"
            decoding="async"
            src="/images/legends-footer-logo.svg"
          />
        </div>
        <h1 className="legends-intro__tagline" id="intro-tagline">
          MOVE <span>BEYOND.</span>
        </h1>
        <p className="legends-intro__statement">
          Step into the next generation of movement. Dark-first sneaker craft
          engineered for relentless momentum.
        </p>

        {isBackendWaking && !authError && (
          <div
            role="status"
            style={{
              maxWidth: "460px",
              margin: "0 auto 16px",
              textAlign: "center",
              background: "rgba(255, 103, 0, 0.12)",
              border: "1px solid rgba(255, 103, 0, 0.35)",
              color: "#ffb380",
              padding: "10px 16px",
              borderRadius: "8px",
              fontSize: "13px",
            }}
          >
            Waking backend server (Render free tier cold start)… please wait a moment.
          </div>
        )}

        {authError && (
          <div
            className="checkout-message checkout-message--error"
            role="alert"
            style={{
              maxWidth: "460px",
              margin: "0 auto 16px",
              textAlign: "center",
              background: "rgba(255, 60, 60, 0.12)",
              border: "1px solid rgba(255, 60, 60, 0.35)",
              color: "#ff7777",
              padding: "10px 16px",
              borderRadius: "8px",
              fontSize: "13px",
            }}
          >
            {authError}
          </div>
        )}

        <button
          className="legends-intro__explore"
          disabled={isExiting || isAuthenticating || (isCheckingBackend && !account.isAuthenticated)}
          onClick={handleExplore}
          type="button"
        >
          <span>
            {account.isAuthenticated
              ? "EXPLORE"
              : isAuthenticating
                ? "AUTHENTICATING…"
                : isCheckingBackend && isBackendWaking
                  ? "WAKING SERVER…"
                  : isCheckingBackend
                    ? "CONNECTING…"
                    : "EXPLORE"}
          </span>
          <svg aria-hidden="true" viewBox="0 0 20 20">
            <path d="M3.5 10h12m-5-5 5 5-5 5" />
          </svg>
        </button>

        <div
          ref={googleBtnContainerRef}
          style={{
            marginTop: "16px",
            display: googleClientId ? "flex" : "none",
            justifyContent: "center",
          }}
        />
      </section>

      <p className="legends-intro__caption">
        AN EXPERIENCE BY LEGENDS · SERIES 001—005
      </p>
    </main>
  );
}

export default IntroLanding;
