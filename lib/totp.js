import crypto from "node:crypto"

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

export const TOTP_COOKIE = "sa_totp"

function base32Decode(input) {
  const normalized = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "")
  if (!normalized) throw new Error("Empty secret")

  let bits = 0
  let value = 0
  const bytes = []

  for (const char of normalized) {
    const index = alphabet.indexOf(char)
    if (index < 0) throw new Error("Invalid secret")
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }

  return Buffer.from(bytes)
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(String(a))
  const right = Buffer.from(String(b))
  if (left.length !== right.length) return false
  return crypto.timingSafeEqual(left, right)
}

function codeForCounter(key, counter) {
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const digest = crypto.createHmac("sha1", key).update(buffer).digest()
  const offset = digest[digest.length - 1] & 15
  const value =
    ((digest[offset] & 127) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3]

  return String(value % 1000000).padStart(6, "0")
}

export function getTotpSecret() {
  return String(process.env.TOTP_SECRET || "").trim()
}

export function verifyTotpCode(secret, code, window = 1) {
  const candidate = String(code || "").replace(/\D/g, "")
  if (!secret || candidate.length !== 6) return false

  let key
  try {
    key = base32Decode(secret)
  } catch {
    return false
  }

  const step = Math.floor(Date.now() / 30000)
  for (let offset = -Math.abs(window); offset <= Math.abs(window); offset += 1) {
    const counter = step + offset
    if (counter < 0) continue
    if (timingSafeEqual(candidate, codeForCounter(key, counter))) return true
  }

  return false
}

export function totpCookieValue(secret) {
  const expires = Math.floor(Date.now() / 1000) + 600
  const signature = crypto.createHmac("sha256", secret).update(String(expires)).digest("hex")
  return `${expires}.${signature}`
}

export function isTotpCookieValid(secret, value) {
  if (!secret || !value) return false

  const [expires, signature] = String(value).split(".")
  if (!/^\d+$/.test(expires || "")) return false
  if (!/^[a-f0-9]{64}$/.test(signature || "")) return false

  const expected = crypto.createHmac("sha256", secret).update(expires).digest("hex")
  if (!timingSafeEqual(signature, expected)) return false
  return Number(expires) > Math.floor(Date.now() / 1000)
}
