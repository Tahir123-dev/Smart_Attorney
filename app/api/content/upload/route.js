import { isAdmin } from "../../../../lib/auth"
import { recordAudit } from "../../../../lib/audit"
import { promises as fs } from "node:fs"
import path from "node:path"
import crypto from "node:crypto"

export const runtime = "nodejs"

const types = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif"
}

export async function POST(request) {
  try {
    if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 })

    const form = await request.formData().catch(() => null)
    const file = form?.get("file")
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return Response.json({ error: "Choose an image file" }, { status: 400 })
    }

    const ext = types[file.type]
    if (!ext) return Response.json({ error: "Use a PNG, JPG, WebP or GIF image" }, { status: 400 })

    const buffer = Buffer.from(await file.arrayBuffer())
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
      return Response.json({ error: "Image must be under 5 MB" }, { status: 400 })
    }

    const name = crypto.randomUUID().replace(/-/g, "") + "." + ext
    const dir = path.join(process.cwd(), "public", "assets", "blog", "uploads")
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, name), buffer)

    await recordAudit("Uploaded banner image", file.name || name)
    return Response.json({ url: "/assets/blog/uploads/" + name }, { status: 201 })
  } catch {
    return Response.json({ error: "Unable to upload image" }, { status: 500 })
  }
}
