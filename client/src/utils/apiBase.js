const configuredUrl = import.meta.env?.VITE_API_URL?.trim().replace(/\/+$/, "") || "";

if (!configuredUrl && import.meta.env?.PROD) {
  console.error(
    "VITE_API_URL is not configured in the production build. Set VITE_API_URL in Vercel environment variables.",
  );
}

export const API_BASE_URL =
  configuredUrl || (import.meta.env?.PROD ? "/api" : "http://localhost:4000/api");
