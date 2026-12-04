import crypto from "node:crypto"

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex")
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex")
  return `scrypt:${salt}:${hash}`
}

export function verifyPassword(password, stored) {
  const parts = String(stored || "").split(":")
  if (parts.length !== 3 || parts[0] !== "scrypt") return false

  const expected = Buffer.from(parts[2], "hex")
  if (!expected.length) return false
  const actual = crypto.scryptSync(String(password), parts[1], expected.length)
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
}
