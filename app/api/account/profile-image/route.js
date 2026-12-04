import { getServerSession } from "next-auth/next"
import { promises as fs } from "node:fs"
import crypto from "node:crypto"
import path from "node:path"
import { authOptions } from "../../../../lib/auth-options"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp"
import User from "../../../../models/User"

export const runtime = "nodejs"

const types = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
}

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions)
    const email = normalizeEmail(session?.user?.email)
    if (!email) return Response.json({ error: "Unauthorized" }, { status: 401 })

    await connectToDatabase()
    const user = await User.findOne({ email }).lean()
    if (!user || !["lawyer", "firm"].includes(user.role)) {
      return Response.json({ error: "Only lawyers and firms can upload a profile image" }, { status: 403 })
    }

    const form = await request.formData().catch(() => null)
    const file = form?.get("file")
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return Response.json({ error: "Choose an image file" }, { status: 400 })
    }

    const extension = types[file.type]
    if (!extension) return Response.json({ error: "Use a PNG, JPG or WebP image" }, { status: 400 })

    const buffer = Buffer.from(await file.arrayBuffer())
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
      return Response.json({ error: "Image must be under 5 MB" }, { status: 400 })
    }

    const name = `${crypto.randomUUID().replace(/-/g, "")}.${extension}`
    const directory = path.join(process.cwd(), "public", "assets", "profile")
    await fs.mkdir(directory, { recursive: true })
    await fs.writeFile(path.join(directory, name), buffer)

    return Response.json({ url: `/assets/profile/${name}` }, { status: 201 })
  } catch {
    return Response.json({ error: "Unable to upload image" }, { status: 500 })
  }
}
