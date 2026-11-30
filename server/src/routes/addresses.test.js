import test from "node:test";
import assert from "node:assert/strict";
import { mapNominatimAddress } from "./addresses.js";

test("mapNominatimAddress maps full Nominatim response to address fields", () => {
  const result = mapNominatimAddress(
    {
      address: {
        house_number: "42B",
        road: "MG Road",
        neighbourhood: "Camp",
        suburb: "Pune Cantonment",
        city: "Pune",
        state: "Maharashtra",
        postcode: "411 001",
        country: "India",
      },
    },
    18.5204,
    73.8567,
  );

  assert.deepEqual(result.address, {
    houseFlat: "42B",
    street: "MG Road, Camp",
    locality: "Pune Cantonment",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
    latitude: 18.5204,
    longitude: 73.8567,
  });
  assert.equal(result.country, "India");
  assert.match(result.attribution, /OpenStreetMap/);
});

test("mapNominatimAddress handles missing optional components gracefully", () => {
  const result = mapNominatimAddress(
    {
      address: {
        town: "Alibag",
        state: "Maharashtra",
        country: "India",
      },
    },
    18.6414,
    72.8722,
  );

  assert.deepEqual(result.address, {
    street: "",
    locality: "Alibag",
    city: "Alibag",
    state: "Maharashtra",
    postalCode: "",
    latitude: 18.6414,
    longitude: 72.8722,
  });
  assert.equal(result.country, "India");
});

test("mapNominatimAddress returns null when address details are missing", () => {
  assert.equal(mapNominatimAddress({}, 18.5, 73.8), null);
  assert.equal(mapNominatimAddress(null, 18.5, 73.8), null);
});
