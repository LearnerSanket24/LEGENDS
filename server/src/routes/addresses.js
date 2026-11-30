import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate.js";
import User from "../models/User.js";

const router = Router();
const NOMINATIM_ENDPOINT = "https://nominatim.openstreetmap.org/reverse";
const NOMINATIM_USER_AGENT = "LEGENDS-MoveBeyond-Ecommerce/1.0 (https://github.com/RushikeshNarote/E-Commerce-Website)";
const NOMINATIM_MIN_INTERVAL_MS = 1100;
const REVERSE_GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REVERSE_GEOCODE_CACHE_MAX = 500;

let nominatimQueue = Promise.resolve();
let lastNominatimRequestAt = 0;
const reverseGeocodeCache = new Map();

function scheduleNominatimRequest(task) {
  const run = nominatimQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimRequestAt;
    const waitMs = Math.max(0, NOMINATIM_MIN_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimRequestAt = Date.now();
    return task();
  });
  nominatimQueue = run.catch(() => {});
  return run;
}

export function mapNominatimAddress(data, latitude, longitude) {
  const addr = data?.address;
  if (!addr || typeof addr !== "object") return null;

  const houseFlat = [addr.house_number, addr.house_name, addr.building]
    .filter(Boolean)
    .join(", ");
  const street = [
    addr.road || addr.pedestrian || addr.footway || addr.residential || "",
    addr.neighbourhood || "",
  ]
    .filter(Boolean)
    .join(", ");
  const locality =
    addr.suburb ||
    addr.quarter ||
    addr.neighbourhood ||
    addr.city_district ||
    addr.town ||
    addr.village ||
    addr.hamlet ||
    "";
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.state_district ||
    addr.county ||
    "";
  const state = addr.state || addr.region || "";
  const postalCode = String(addr.postcode || "").replace(/\s+/g, "");
  const country = addr.country || "";

  return {
    address: {
      ...(houseFlat ? { houseFlat } : {}),
      street,
      locality,
      city,
      state,
      postalCode,
      latitude,
      longitude,
    },
    country,
    attribution: "© OpenStreetMap contributors",
    note: "Location results may be approximate. Review and correct every field before saving. Address data © OpenStreetMap contributors.",
  };
}
const phone = z.string().regex(/^[6-9][0-9]{9}$/);
const addressSchema = z.object({
  label: z.enum(["Home", "Work", "Other"]),
  recipientName: z.string().trim().min(2).max(100),
  phone,
  houseFlat: z.string().trim().min(1).max(100),
  street: z.string().trim().min(2).max(160),
  locality: z.string().trim().min(2).max(120),
  landmark: z.string().trim().max(120).optional().default(""),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  postalCode: z.string().regex(/^[1-9][0-9]{5}$/),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  isDefault: z.boolean().optional().default(false),
}).strict();

router.use(authenticate);

router.get("/", async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id).select("addresses");
    return response.json({ addresses: user.addresses });
  } catch (error) {
    return next(error);
  }
});

router.post("/", async (request, response, next) => {
  try {
    const input = addressSchema.parse(request.body);
    const user = await User.findById(request.user._id);
    if (input.isDefault || user.addresses.length === 0) {
      user.addresses.forEach((address) => { address.isDefault = false; });
      input.isDefault = true;
    }
    user.addresses.push(input);
    await user.save();
    return response.status(201).json({ address: user.addresses.at(-1), addresses: user.addresses });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:addressId", async (request, response, next) => {
  try {
    const input = addressSchema.partial().parse(request.body);
    const user = await User.findById(request.user._id);
    const address = user.addresses.id(request.params.addressId);
    if (!address) return response.status(404).json({ error: "Saved address not found." });
    if (input.isDefault) user.addresses.forEach((entry) => { entry.isDefault = false; });
    address.set(input);
    await user.save();
    return response.json({ address, addresses: user.addresses });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:addressId", async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id);
    const address = user.addresses.id(request.params.addressId);
    if (!address) return response.status(404).json({ error: "Saved address not found." });
    const wasDefault = address.isDefault;
    address.deleteOne();
    if (wasDefault && user.addresses.length) user.addresses[0].isDefault = true;
    await user.save();
    return response.json({ addresses: user.addresses });
  } catch (error) {
    return next(error);
  }
});

router.post("/:addressId/default", async (request, response, next) => {
  try {
    const user = await User.findById(request.user._id);
    const selected = user.addresses.id(request.params.addressId);
    if (!selected) return response.status(404).json({ error: "Saved address not found." });
    user.addresses.forEach((address) => { address.isDefault = address._id.equals(selected._id); });
    await user.save();
    return response.json({ addresses: user.addresses });
  } catch (error) {
    return next(error);
  }
});

router.post("/reverse-geocode", async (request, response, next) => {
  try {
    const { latitude, longitude } = z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }).parse(request.body);

    const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    const cached = reverseGeocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return response.json(cached.payload);
    }
    if (cached) {
      reverseGeocodeCache.delete(cacheKey);
    }

    const url = new URL(NOMINATIM_ENDPOINT);
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");

    let result;
    try {
      result = await scheduleNominatimRequest(() =>
        fetch(url, {
          headers: {
            "User-Agent": NOMINATIM_USER_AGENT,
            Accept: "application/json",
            "Accept-Language": "en",
          },
          signal: AbortSignal.timeout(8_000),
        }),
      );
    } catch (fetchError) {
      console.error("Nominatim reverse-geocoding request error:", fetchError?.message || fetchError);
      return response.status(502).json({
        error: "The OpenStreetMap address service is temporarily unavailable. Enter the address manually.",
      });
    }

    if (!result.ok) {
      console.error("Nominatim reverse-geocoding failed:", result.status);
      return response.status(502).json({
        error: "The OpenStreetMap address service could not resolve this location.",
      });
    }

    const data = await result.json().catch(() => null);
    if (!data || data.error) {
      return response.status(404).json({
        error: "No address was found for this location. Enter it manually.",
      });
    }

    const payload = mapNominatimAddress(data, latitude, longitude);
    if (!payload) {
      return response.status(404).json({
        error: "No address was found for this location. Enter it manually.",
      });
    }

    if (reverseGeocodeCache.size >= REVERSE_GEOCODE_CACHE_MAX) {
      const oldestKey = reverseGeocodeCache.keys().next().value;
      reverseGeocodeCache.delete(oldestKey);
    }
    reverseGeocodeCache.set(cacheKey, {
      payload,
      expiresAt: Date.now() + REVERSE_GEOCODE_CACHE_TTL_MS,
    });

    return response.json(payload);
  } catch (error) {
    return next(error);
  }
});

export default router;
