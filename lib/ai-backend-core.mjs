export function getAiBackendUrl() {
  return String(
    process.env.AI_BACKEND_URL ||
      process.env.NEXT_PUBLIC_AI_BACKEND_URL ||
      "http://127.0.0.1:8000"
  ).replace(/\/+$/, "")
}

export function getAiBackendHeaders(user = null, extraHeaders = {}) {
  const headers = { ...(extraHeaders || {}) }
  const internalKey = String(process.env.INTERNAL_API_KEY || "").trim()
  if (internalKey) {
    headers["X-Internal-Api-Key"] = internalKey
  }
  if (user && typeof user === "object") {
    const userId = String(user.id || user.email || "").trim()
    if (userId) headers["X-User-Id"] = userId
    if (user.role) headers["X-User-Role"] = String(user.role).trim()
  }
  return headers
}

export function extractFastApiError(payload, fallback = "AI backend request failed") {
  if (!payload) return fallback
  if (typeof payload === "string") return payload
  if (typeof payload.detail === "string") return payload.detail
  if (Array.isArray(payload.detail)) {
    return payload.detail.map((item) => item?.msg || JSON.stringify(item)).join("; ")
  }
  if (typeof payload.error === "string") return payload.error
  return fallback
}

export async function fetchAiBackend(path, init = {}) {
  const baseUrl = getAiBackendUrl()
  const controller = new AbortController()
  const { timeoutMs = 60000, user = null, headers: extraHeaders, ...fetchInit } = init || {}
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const headers = getAiBackendHeaders(user, extraHeaders)
    const response = await fetch(`${baseUrl}${path}`, {
      ...fetchInit,
      headers,
      signal: controller.signal,
      cache: "no-store",
    })
    return response
  } finally {
    clearTimeout(timer)
  }
}

export async function proxyAiJson(path, init = {}) {
  try {
    const response = await fetchAiBackend(path, init)
    if (response.status === 204) {
      return Response.json({ ok: true }, { status: 200 })
    }
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { detail: text }
    }
    if (!response.ok) {
      return Response.json(
        { error: extractFastApiError(data, `AI backend error (${response.status})`) },
        { status: response.status }
      )
    }
    return Response.json(data, { status: response.status })
  } catch (error) {
    const message =
      error?.name === "AbortError"
        ? "AI backend request timed out"
        : "Unable to reach Python AI backend. Ensure the FastAPI service is running."
    return Response.json({ error: message }, { status: 503 })
  }
}
