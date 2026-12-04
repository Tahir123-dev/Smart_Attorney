import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"

const API = process.env.TG_API_BASE || "https://api.telegram.org"
const TIMEOUT_MS = 25000
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const execFileAsync = promisify(execFile)

function token() {
  return process.env.TG_BOT_TOKEN || ""
}

function storageChat() {
  return process.env.TG_CHAT_ID || process.env.TG_CHANNEL_ID || ""
}

export function isTelegramConfigured() {
  return Boolean(token() && storageChat())
}

function apiUrl(method, query = "") {
  return `${API}/bot${token()}/${method}${query ? `?${query}` : ""}`
}

async function fetchWithTimeout(url, init = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function parseResult(response, method) {
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) {
    throw new Error(data?.description || `Telegram ${method} failed with ${response.status}`)
  }
  return data.result
}

async function curlBinary(url) {
  try {
    const { stdout } = await execFileAsync(
      "curl",
      ["-sSL", "--fail", "--max-time", String(Math.ceil(TIMEOUT_MS / 1000)), url],
      { encoding: "buffer", maxBuffer: 60 * 1024 * 1024 }
    )
    return Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout)
  } catch {
    throw new Error("Telegram request failed")
  }
}

async function botCall(methodName, { form, query = "" } = {}) {
  const url = apiUrl(methodName, query)
  const init = { method: form ? "POST" : "GET" }
  if (form) {
    init.headers = { "Content-Type": "application/x-www-form-urlencoded" }
    init.body = new URLSearchParams(
      Object.fromEntries(Object.entries(form).map(([key, value]) => [key, String(value)]))
    ).toString()
  }
  let response
  try {
    response = await fetchWithTimeout(url, init)
  } catch {
    if (form) throw new Error(`Telegram ${methodName} failed`)
    const data = JSON.parse((await curlBinary(url)).toString("utf8"))
    if (!data?.ok) throw new Error(data?.description || `Telegram ${methodName} failed`)
    return data.result
  }
  return parseResult(response, methodName)
}

function localRoot() {
  return path.join(process.cwd(), "data", "chat-storage")
}

function safeName(name) {
  return String(name || "file").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120)
}

async function writeLocal(buffer, requestedName) {
  const directory = localRoot()
  await mkdir(directory, { recursive: true })
  const name = `${Date.now()}-${randomUUID()}-${safeName(requestedName)}`
  await writeFile(path.join(directory, name), buffer)
  return name
}

async function sendDocument(storageKey, buffer, contentType) {
  const form = new FormData()
  form.append("chat_id", storageChat())
  form.append("disable_notification", "true")
  form.append("document", new Blob([buffer], { type: contentType || "application/octet-stream" }), storageKey)
  const response = await fetchWithTimeout(apiUrl("sendDocument"), { method: "POST", body: form })
  const result = await parseResult(response, "sendDocument")
  const document = result.document || result.audio || result.video || {}
  if (!document.file_id) throw new Error("Telegram upload did not return a file_id")
  return { objectId: document.file_id, messageId: result.message_id }
}

async function downloadBytes(objectId) {
  if (!isTelegramConfigured()) throw new Error("Telegram storage is not configured")
  const result = await botCall("getFile", { query: `file_id=${encodeURIComponent(objectId)}` })
  if (!result.file_path) throw new Error("Telegram file path unavailable")
  const url = `${API}/file/bot${token()}/${result.file_path}`
  try {
    const response = await fetchWithTimeout(url)
    if (response.ok) return Buffer.from(await response.arrayBuffer())
  } catch {}
  return curlBinary(url)
}

function sliceBuffer(buffer, start, end) {
  if (!Number.isInteger(start) && !Number.isInteger(end)) return buffer
  const from = Number.isInteger(start) ? Math.max(0, start) : 0
  const to = Number.isInteger(end) ? Math.min(buffer.length - 1, end) : buffer.length - 1
  return buffer.subarray(from, to + 1)
}

export async function uploadObject({ storageKey, buffer, contentType, fileName }) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (isTelegramConfigured()) {
    try {
      const result = await sendDocument(storageKey, bytes, contentType)
      return { provider: "telegram", objectId: result.objectId, messageId: result.messageId }
    } catch {}
  }
  const localName = await writeLocal(bytes, storageKey || fileName || "file")
  return { provider: "local", objectId: localName, messageId: null }
}

export async function putText({ text, storageKey }) {
  return uploadObject({
    storageKey,
    buffer: encoder.encode(String(text ?? "")),
    contentType: "text/plain",
    fileName: "message.txt",
  })
}

export async function getText(file) {
  if (!file) return ""
  if (file.storageProvider === "telegram") {
    return decoder.decode(await downloadBytes(file.objectId))
  }
  if (!file.storagePath) return ""
  const name = path.basename(file.storagePath)
  return (await readFile(path.join(localRoot(), name))).toString("utf8")
}

export async function readStoredText(objectId, storagePath, storageProvider) {
  return getText({ objectId, storagePath, storageProvider })
}

export async function downloadObject(file, { start, end } = {}) {
  const bytes = file.storageProvider === "telegram"
    ? await downloadBytes(file.objectId)
    : await readFile(path.join(localRoot(), path.basename(file.storagePath || file.objectId)))
  return sliceBuffer(bytes, start, end)
}

export async function deleteObject(file, messageId) {
  if (!file) return
  if (file.storageProvider === "telegram") {
    if (!isTelegramConfigured() || !messageId) return
    await botCall("deleteMessage", {
      form: { chat_id: storageChat(), message_id: messageId },
    })
    return
  }
  const name = path.basename(file.storagePath || file.objectId || "")
  if (!name) return
  await unlink(path.join(localRoot(), name)).catch(() => {})
}
