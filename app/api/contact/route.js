import { sendEmail } from "../../../lib/email"
import { connectToDatabase } from "../../../lib/db"
import { getChatProfile } from "../../../lib/chat-auth"
import EmailMessage from "../../../models/EmailMessage"
import Inquiry from "../../../models/Inquiry"

export const runtime = "nodejs"

export async function POST(request) {
  try {
    const body = await request.json()
    const name = String(body.name || "").trim()
    const email = String(body.email || "").trim()
    const subject = String(body.subject || "General inquiry").trim()
    const message = String(body.message || "").trim()

    if (!name || !email || !message) {
      return Response.json({ error: "Name, email, and message are required" }, { status: 400 })
    }

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return Response.json({ error: "A valid email is required" }, { status: 400 })
    }

    const profile = await getChatProfile(request).catch(() => null)
    const recipientId = String(body.recipientId || "").trim().slice(0, 200)
    const recipientName = String(body.recipientName || "").trim().slice(0, 200)
    const recipientEmail = String(body.recipientEmail || "").trim().slice(0, 200)
    const text = `Name: ${name}\nEmail: ${email}${recipientName ? `\nTo: ${recipientName}` : ""}\n\n${message}`
    const result = await sendEmail({
      to: process.env.EMAIL_TO,
      subject: `[Smart Attorney] ${subject}`,
      text,
      replyTo: email,
    })

    await connectToDatabase()
    await EmailMessage.create({
      direction: "outbound",
      from: process.env.EMAIL_FROM || "",
      to: process.env.EMAIL_TO || "",
      subject,
      text,
      providerId: String(result?.id || result?.messageId || ""),
      status: "sent",
    })
    await Inquiry.create({
      clientId: profile?.role === "client" ? String(profile.id || "") : "",
      clientName: name,
      email,
      company: String(body.company || "").trim().slice(0, 200),
      title: subject,
      practiceArea: String(body.practiceArea || "").trim().slice(0, 120),
      budget: String(body.budget || "").trim().slice(0, 120),
      urgency: String(body.urgency || "Standard").trim().slice(0, 40) || "Standard",
      description: message,
      status: "New",
      recipientId,
      recipientName,
      recipientEmail,
    })

    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: "Unable to send message" }, { status: 500 })
  }
}
