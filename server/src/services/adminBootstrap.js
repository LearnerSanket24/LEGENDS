import bcrypt from "bcryptjs";
import User from "../models/User.js";

const WEAK_ADMIN_PASSWORDS = new Set(["admin", "password", "123456", "12345678", "qwerty"]);

export function validateAdminBootstrapConfig({
  isProduction,
  adminUsername,
  adminPassword,
}) {
  if (!adminUsername || !adminPassword) {
    if (isProduction) {
      return {
        allowed: false,
        reason: "ADMIN_USERNAME and ADMIN_PASSWORD are required in production to bootstrap an administrator account.",
      };
    }
    return { allowed: false, reason: "Admin bootstrap credentials are not configured." };
  }

  if (isProduction) {
    if (
      WEAK_ADMIN_PASSWORDS.has(adminPassword.toLowerCase()) ||
      adminPassword.length < 12
    ) {
      return {
        allowed: false,
        reason: "Refusing weak or default admin credentials when NODE_ENV=production. Configure a strong ADMIN_PASSWORD (at least 12 characters).",
      };
    }
  }

  return { allowed: true };
}

export async function ensureAdminUser(appConfig) {
  const check = validateAdminBootstrapConfig(appConfig);
  if (!check.allowed) {
    if (appConfig.isProduction && (appConfig.adminUsername || appConfig.adminPassword)) {
      throw new Error(check.reason);
    }
    return { skipped: true, reason: check.reason };
  }

  const username = appConfig.adminUsername.trim().toLowerCase();
  const email = appConfig.adminEmail.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(appConfig.adminPassword, 12);

  const existing = await User.findOne({
    $or: [{ username }, { email }],
  }).select("+passwordHash");

  if (existing) {
    let changed = false;
    if (existing.role !== "admin") {
      existing.role = "admin";
      changed = true;
    }
    if (existing.username !== username) {
      existing.username = username;
      changed = true;
    }
    if (!(await bcrypt.compare(appConfig.adminPassword, existing.passwordHash))) {
      existing.passwordHash = passwordHash;
      changed = true;
    }
    if (!existing.fullName) {
      existing.fullName = "LEGENDS Administrator";
      changed = true;
    }
    if (changed) await existing.save();
    return { bootstrapped: true, updated: changed, username: existing.username };
  }

  await User.create({
    email,
    emailVerified: true,
    emailVerifiedAt: new Date(),
    fullName: "LEGENDS Administrator",
    username,
    role: "admin",
    phone: "",
    phoneVerified: false,
    phoneVerifiedAt: null,
    passwordHash,
  });

  return { bootstrapped: true, created: true, username };
}
