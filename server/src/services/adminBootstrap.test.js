import assert from "node:assert/strict";
import test from "node:test";
import { validateAdminBootstrapConfig } from "./adminBootstrap.js";

test("allows admin/admin only outside production", () => {
  const devResult = validateAdminBootstrapConfig({
    isProduction: false,
    adminUsername: "admin",
    adminPassword: "admin",
  });
  assert.equal(devResult.allowed, true);
});

test("refuses weak default admin credentials in production", () => {
  const weakDefault = validateAdminBootstrapConfig({
    isProduction: true,
    adminUsername: "admin",
    adminPassword: "admin",
  });
  assert.equal(weakDefault.allowed, false);
  assert.match(weakDefault.reason, /NODE_ENV=production/);

  const shortPassword = validateAdminBootstrapConfig({
    isProduction: true,
    adminUsername: "admin",
    adminPassword: "short",
  });
  assert.equal(shortPassword.allowed, false);
});

test("accepts strong admin credentials in production", () => {
  const strong = validateAdminBootstrapConfig({
    isProduction: true,
    adminUsername: "legends-ops",
    adminPassword: "a-very-strong-production-password-2026",
  });
  assert.equal(strong.allowed, true);
});
