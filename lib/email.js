import nodemailer from "nodemailer"

let cachedTransport = null

function smtpTransport() {
  const host = process.env.SMTP_HOST
  const user = process.env.SMTP_USER
  const password = process.env.SMTP_PASSWORD

  if (!host || !user || !password) return null

  if (!cachedTransport) {
    const port = Number(process.env.SMTP_PORT || 587)
    cachedTransport = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === "true" || port === 465,
      auth: { user, pass: password },
    })
  }

  return cachedTransport
}

export async function sendEmail({ to, subject, text, html, replyTo }) {
  const recipient = to || process.env.EMAIL_TO
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER
  if (!recipient || !from) throw new Error("Email recipient is not configured")

  const transport = smtpTransport()
  if (transport) {
    const info = await transport.sendMail({ from, to: recipient, subject, text, html, replyTo })
    return { id: info.messageId, messageId: info.messageId }
  }

  const url = process.env.EMAIL_API_URL
  const apiKey = process.env.EMAIL_API_KEY
  if (!url || !apiKey) throw new Error("Email provider is not configured")

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ from, to: recipient, subject, text, html, reply_to: replyTo }),
  })

  const payload = await response.text()
  if (!response.ok) throw new Error(`Email API failed with status ${response.status}`)

  try {
    return JSON.parse(payload)
  } catch {
    return { ok: true, raw: payload }
  }
}

