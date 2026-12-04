import crypto from "node:crypto"
import { normalizeEmail } from "./otp.js"

export const ADMIN_EMAIL = "smartattorneysite@gmail.com"

export function isAdminEmail(value) {
  return normalizeEmail(value) === ADMIN_EMAIL
}

export function verifyAdminPassword(password, stored) {
  const parts = String(stored || "").split(":")
  if (parts.length !== 3 || parts[0] !== "scrypt") return false

  const expected = Buffer.from(parts[2], "hex")
  const actual = crypto.scryptSync(String(password), parts[1], expected.length || 64)
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
}
