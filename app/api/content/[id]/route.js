import mongoose from "mongoose"
import { connectToDatabase } from "../../../../lib/db"
import { isAdmin } from "../../../../lib/auth"
import { recordAudit } from "../../../../lib/audit"
import Content from "../../../../models/Content"

export const runtime = "nodejs"

function cleanImage(value) {
  const image = String(value || "").trim()
  return /^(https?:\/\/|\/|\.\/|assets\/|data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,)/i.test(image) ? image : ""
}

const kindLabels = {
  guide: "guide",
  law: "law",
  term: "dictionary term",
  post: "blog post",
}

export async function PATCH(request, context) {
  try {
    if (!(await isAdmin())) {
      return Response.json({ error: "Unauthorized" }, { status: 401 })
    }
    const { id } = await context.params
    if (!mongoose.isValidObjectId(id)) {
      return Response.json({ error: "Invalid content id" }, { status: 400 })
    }

    const body = await request.json()
    const allowed = ["title", "summary", "body", "category", "icon", "author", "status", "order"]
    const updates = {}
    for (const key of allowed) {
      if (body[key] !== undefined) updates[key] = body[key]
    }
    if (body.bannerImage !== undefined) updates.bannerImage = cleanImage(body.bannerImage)
    if (updates.status === "published" && !body.publishedAt) updates.publishedAt = new Date()

    await connectToDatabase()
    const before = await Content.findById(id).lean()
    const item = await Content.findByIdAndUpdate(id, updates, { new: true, runValidators: true })
    if (!item) {
      return Response.json({ error: "Content not found" }, { status: 404 })
    }
    const label = kindLabels[before?.kind || item.kind] || "entry"
    const action = updates.status
      ? updates.status === "published"
        ? `Published ${label}`
        : `Unpublished ${label}`
      : `Updated ${label}`
    await recordAudit(action, item.title || before?.title || id)
    return Response.json({ item })
  } catch {
    return Response.json({ error: "Unable to update content" }, { status: 500 })
  }
}

export async function DELETE(_request, context) {
  try {
    if (!(await isAdmin())) {
      return Response.json({ error: "Unauthorized" }, { status: 401 })
    }
    const { id } = await context.params
    if (!mongoose.isValidObjectId(id)) {
      return Response.json({ error: "Invalid content id" }, { status: 400 })
    }

    await connectToDatabase()
    const before = await Content.findById(id).lean()
    const item = await Content.findByIdAndDelete(id)
    if (!item) {
      return Response.json({ error: "Content not found" }, { status: 404 })
    }
    await recordAudit(`Deleted ${kindLabels[before?.kind] || "entry"}`, before?.title || id)
    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: "Unable to delete content" }, { status: 500 })
  }
}
