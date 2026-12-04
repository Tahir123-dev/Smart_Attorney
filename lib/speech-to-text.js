import { spawn } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

function pythonBinary() {
  const configured = process.env.STT_PYTHON
  if (configured) return configured
  return process.platform === "win32" ? "python" : "python3"
}

function runPython(script, audioPath) {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      STT_PYTHON: pythonBinary(),
      STT_SCRIPT: script,
      STT_AUDIO: audioPath,
    }
    const child =
      process.platform === "win32"
        ? spawn("cmd.exe", ["/d", "/c", '""%STT_PYTHON%" "%STT_SCRIPT%" "%STT_AUDIO%""'], {
            env,
            windowsVerbatimArguments: true,
          })
        : spawn("/bin/sh", ["-c", '"$STT_PYTHON" "$STT_SCRIPT" "$STT_AUDIO"'], { env })
    let stdout = ""
    let stderr = ""
    const timer = setTimeout(() => child.kill("SIGTERM"), 120000)

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString()
    })
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString()
    })
    child.on("error", (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(stderr.trim().split("\n").slice(-3).join(" ") || `STT exited with ${code}`))
        return
      }
      try {
        resolve(JSON.parse(stdout.trim().split("\n").pop() || "{}"))
      } catch {
        reject(new Error("STT returned invalid output"))
      }
    })
  })
}

export async function transcribeLocalAudio(buffer, fileName) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "smart-attorney-stt-"))
  const extension = path.extname(String(fileName || "")) || ".webm"
  const audioPath = path.join(temporaryDirectory, `voice${extension}`)
  const scriptPath = path.resolve(process.cwd(), "scripts", "transcribe.py")

  try {
    await writeFile(audioPath, bytes)
    return await runPython(scriptPath, audioPath)
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
