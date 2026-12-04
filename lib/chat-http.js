export function chatError(message, status = 500, extra = {}) {
  return Response.json({ error: message, ...extra }, { status })
}

export async function readJson(request) {
  try {
    return await request.json()
  } catch {
    return {}
  }
}

export function chatUnauthorized() {
  return chatError("Sign in required", 401)
}

export function databaseUnavailable(error) {
  return chatError(
    error?.message || "Chat database is not configured",
    503,
    { code: "CHAT_DB_UNAVAILABLE" }
  )
}
