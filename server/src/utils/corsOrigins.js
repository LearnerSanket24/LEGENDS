function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Compile an explicit origin pattern from CLIENT_ORIGIN into an exact set entry
 * or a strict single-hostname-label wildcard matcher (e.g. https://*-team.vercel.app).
 * Bare "*" wildcards are never accepted so CORS stays locked to configured deployments.
 */
function parseOriginRule(rawRule) {
  const normalized = (rawRule || "").trim().replace(/\/+$/, "");
  if (!normalized || normalized === "*") return null;

  if (!normalized.includes("*")) {
    return { exact: normalized, regex: null };
  }

  let parsed;
  try {
    parsed = new URL(normalized.replace(/\*/g, "wildcard-placeholder"));
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const hostPattern = normalized
    .slice(`${parsed.protocol}//`.length)
    .split("*")
    .map(escapeRegex)
    .join("[a-z0-9-]+");

  return {
    exact: null,
    regex: new RegExp(`^${escapeRegex(parsed.protocol)}//${hostPattern}$`, "i"),
  };
}

export function createCorsOriginChecker(rawOrigins = [], { isProduction = false } = {}) {
  const exactOrigins = new Set();
  const patternMatchers = [];

  for (const raw of rawOrigins) {
    const rule = parseOriginRule(raw);
    if (!rule) continue;
    if (rule.exact) exactOrigins.add(rule.exact);
    if (rule.regex) patternMatchers.push(rule.regex);
  }

  if (!isProduction) {
    exactOrigins.add("http://localhost:5173");
    exactOrigins.add("http://127.0.0.1:5173");
  }

  return function isOriginAllowed(origin) {
    if (!origin) return true;
    const normalized = origin.trim().replace(/\/+$/, "");
    if (exactOrigins.has(normalized)) return true;
    return patternMatchers.some((regex) => regex.test(normalized));
  };
}
