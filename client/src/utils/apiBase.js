const TRANSIENT_COLD_START_STATUSES = new Set([502, 503, 504]);

/**
 * Normalize VITE_API_URL so missing or duplicated /api suffixes cannot cause 404s.
 */
export function resolveApiBaseUrl(rawUrl = "", isProd = false) {
  const cleaned = (rawUrl || "").trim().replace(/\/+$/, "");
  if (!cleaned) {
    return isProd ? "/api" : "http://localhost:4000/api";
  }
  if (/(\/api)+$/i.test(cleaned)) {
    return `${cleaned.replace(/(\/api)+$/i, "")}/api`;
  }
  return `${cleaned}/api`;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch wrapper tailored for Render free-tier cold starts: applies a per-attempt timeout
 * and retries transient network errors / 502-504 wake-up responses on idempotent calls.
 */
export async function fetchWithColdStartRetry(url, options = {}, config = {}) {
  const {
    retries = 2,
    timeoutMs = 22000,
    retryDelayMs = 1500,
    retryOnColdStart = !options.method || options.method.toUpperCase() === "GET",
    fetchImpl = globalThis.fetch,
    onRetry,
  } = config;

  const maxAttempts = retryOnColdStart ? Math.max(1, retries + 1) : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const callerSignal = options.signal;
    const onCallerAbort = () => controller.abort();

    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort();
      } else {
        callerSignal.addEventListener("abort", onCallerAbort, { once: true });
      }
    }

    const timeoutId =
      timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const response = await fetchImpl(url, {
        ...options,
        signal: controller.signal,
      });

      if (
        attempt < maxAttempts &&
        retryOnColdStart &&
        TRANSIENT_COLD_START_STATUSES.has(response.status)
      ) {
        onRetry?.({ attempt, maxAttempts, status: response.status });
        await waitMs(retryDelayMs * attempt);
        continue;
      }

      return response;
    } catch (error) {
      if (callerSignal?.aborted || attempt >= maxAttempts || !retryOnColdStart) {
        throw error;
      }
      onRetry?.({ attempt, maxAttempts, error });
      await waitMs(retryDelayMs * attempt);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      callerSignal?.removeEventListener?.("abort", onCallerAbort);
    }
  }
}

const rawConfiguredUrl = import.meta.env?.VITE_API_URL || "";
const isProdBuild = Boolean(import.meta.env?.PROD);

export const API_BASE_URL = resolveApiBaseUrl(rawConfiguredUrl, isProdBuild);
