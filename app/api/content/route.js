import { connectToDatabase } from "../../../lib/db"
import { isAdmin } from "../../../lib/auth"
import { recordAudit } from "../../../lib/audit"
import Content from "../../../models/Content"

export const runtime = "nodejs"

const kinds = ["guide", "law", "term", "post"]

const kindLabels = {
  guide: "guide",
  law: "law",
  term: "dictionary term",
  post: "blog post",
}

function slugify(value, fallback) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || fallback
}

function cleanImage(value) {
  const image = String(value || "").trim()
  return /^(https?:\/\/|\/|\.\/|assets\/|data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,)/i.test(image) ? image : ""
}

function view(item) {
  return {
    id: item._id?.toString() || "",
    kind: item.kind || "guide",
    title: item.title || "",
    slug: item.slug || "",
    summary: item.summary || "",
    body: item.body || "",
    category: item.category || "",
    icon: item.icon || "",
    bannerImage: cleanImage(item.bannerImage),
    author: item.author || "Editorial",
    status: item.status || "draft",
    order: item.order || 0,
    publishedAt: item.publishedAt || null,
    createdAt: item.createdAt || null,
    updatedAt: item.updatedAt || null,
  }
}

export async function GET(request) {
  try {
    await connectToDatabase()
    const { searchParams } = new URL(request.url)
    const kind = String(searchParams.get("kind") || "")
    const includeAll = searchParams.get("all") === "true" && (await isAdmin())
    const filter = {}
    if (kinds.includes(kind)) filter.kind = kind
    if (!includeAll) filter.status = "published"

    const items = await Content.find(filter)
      .sort({ order: 1, publishedAt: -1, createdAt: -1 })
      .lean()

    return Response.json({ items: items.map(view) })
  } catch {
    return Response.json({ error: "Unable to load content" }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    if (!(await isAdmin())) {
      return Response.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const kind = String(body?.kind || "")
    const title = String(body?.title || "").trim()
    const content = String(body?.body || "").trim()
    const status = body?.status === "published" ? "published" : "draft"

    if (!kinds.includes(kind)) {
      return Response.json({ error: "Invalid content type" }, { status: 400 })
    }
    if (!title || !content) {
      return Response.json({ error: "Title and content are required" }, { status: 400 })
    }

    const base = slugify(title, "item")
    const slug = slugify(body?.slug, base) + "-" + Math.random().toString(36).slice(2, 7)
    await connectToDatabase()

    const item = await Content.create({
      kind,
      title,
      slug,
      summary: String(body?.summary || "").trim(),
      body: content,
      category: String(body?.category || "").trim(),
      icon: String(body?.icon || "").trim(),
      bannerImage: cleanImage(body?.bannerImage),
      author: String(body?.author || "Editorial").trim(),
      status,
      order: Number(body?.order || 0),
      publishedAt: status === "published" ? new Date() : null,
    })

    await recordAudit(status === "published" ? `Published ${kindLabels[kind]}` : `Created draft ${kindLabels[kind]}`, title)
    return Response.json({ item: view(item) }, { status: 201 })
  } catch {
    return Response.json({ error: "Unable to create content" }, { status: 500 })
  }
}
