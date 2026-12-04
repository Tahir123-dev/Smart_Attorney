const READABLE_TEXT = /\.(txt|md|csv|json|log|rtf|html?|xml|yaml|yml)$/i
const DOCX = /\.docx$/i
const PDF = /\.pdf$/i
const ZIP = /\.(zip|jar|cbz)$/i

function bytes(buffer) {
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
}

function label(name, text) {
  const value = String(text || "").trim()
  return value ? `--- ${name} ---\n${value}` : ""
}

async function loadPdfParse() {
  const loaded = await import("pdf-parse/lib/pdf-parse.js")
  return loaded.default || loaded
}

async function loadMammoth() {
  const loaded = await import("mammoth")
  return loaded.default || loaded
}

async function loadJsZip() {
  const loaded = await import("jszip")
  return loaded.default || loaded
}

export async function extractFileText({ buffer, fileName, fileType }) {
  const input = bytes(buffer)
  const name = String(fileName || "attachment")
  const type = String(fileType || "")
  const notices = []
  let text = ""

  try {
    if (READABLE_TEXT.test(name) || type.startsWith("text/")) {
      text = input.toString("utf8")
    } else if (PDF.test(name) || type === "application/pdf") {
      const pdfParse = await loadPdfParse()
      const result = await pdfParse(input)
      text = String(result?.text || "")
    } else if (DOCX.test(name) || type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const mammoth = await loadMammoth()
      const result = await mammoth.extractRawText({ buffer: input })
      text = String(result?.value || "")
    } else if (ZIP.test(name) || type === "application/zip" || type === "application/x-zip-compressed") {
      const JSZip = await loadJsZip()
      const zip = await JSZip.loadAsync(input)
      const parts = []
      let total = 0
      const entries = Object.values(zip.files).filter((entry) => !entry.dir).slice(0, 40)
      for (const entry of entries) {
        if (total >= 20000) {
          notices.push("Only the first 20,000 characters of the archive were read.")
          break
        }
        const extracted = await extractFileText({
          buffer: await entry.async("nodebuffer"),
          fileName: entry.name,
          fileType: "",
        })
        const block = label(entry.name, extracted.text)
        if (block) {
          parts.push(block.slice(0, 20000 - total))
          total += Math.min(block.length, 20000 - total)
        }
        notices.push(...extracted.notices.map((notice) => `${entry.name}: ${notice}`))
      }
      text = parts.join("\n\n")
    } else if (/\.doc$/i.test(name) || type === "application/msword") {
      notices.push("Legacy .doc files cannot be read here. Convert it to .docx, PDF or TXT and send it again.")
    } else {
      notices.push(`No text could be extracted from ${name}.`)
    }
  } catch (error) {
    notices.push(`Could not read ${name}: ${error instanceof Error ? error.message : "unknown error"}`)
  }

  return { text: text.slice(0, 30000), notices: [...new Set(notices)] }
}
