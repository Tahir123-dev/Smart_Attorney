import { proxyAiJson } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  return proxyAiJson("/health", { method: "GET", timeoutMs: 5000 })
}
