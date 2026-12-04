import { createHash, randomInt } from "node:crypto"

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase()
}

export function isValidEmail(value) {
  return /^\S+@\S+\.\S+$/.test(String(value || ""))
}

export function generateOtpCode() {
  return randomInt(0, 1000000).toString().padStart(6, "0")
}

export function hashOtpCode(email, code) {
  const secret = process.env.NEXTAUTH_SECRET || ""
  return createHash("sha256").update(`${secret}:${normalizeEmail(email)}:${code}`).digest("hex")
}
