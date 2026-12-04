import { connectToDatabase } from "../../../../lib/db"
import EmailMessage from "../../../../models/EmailMessage"

export const runtime = "nodejs"

export async function POST(request) {
  try {
    const secret = process.env.EMAIL_WEBHOOK_SECRET

    if (secret && request.headers.get("x-email-webhook-secret") !== secret) {
      return Response.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const message = body.message || body
    const text = String(message.text || message.plain_text || "")

    await connectToDatabase()
    await EmailMessage.create({
      direction: "inbound",
      from: String(message.from || message.from_email || ""),
      to: String(message.to || message.to_email || ""),
      subject: String(message.subject || ""),
      text,
      html: String(message.html || ""),
      providerId: String(message.id || message.message_id || ""),
      status: "received",
    })

    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: "Unable to store message" }, { status: 500 })
  }
}
