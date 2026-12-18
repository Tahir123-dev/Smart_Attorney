import { getServerSession } from "next-auth/next"
import { authOptions } from "./auth-options"

export {
  extractFastApiError,
  fetchAiBackend,
  getAiBackendHeaders,
  getAiBackendUrl,
  proxyAiJson,
} from "./ai-backend-core.mjs"

export async function requireAiBackendUser() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email && !session?.user?.id) return null
    return session.user
  } catch {
    return null
  }
}
