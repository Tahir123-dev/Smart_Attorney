import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const CACHE_ROOT = path.join(process.cwd(), "data", "chat-cache");
const USER_QUOTA = 200 * 1024 * 1024;
const CACHE_TTL = 30_000;
const RETENTION_DAYS = 10;
const locks = globalThis.__smartAttorneyChatCacheLocks || (globalThis.__smartAttorneyChatCacheLocks = new Map());

function hash(value) {
  return createHash("sha256").update(String(value || "")).digest("hex");
}

function userDirectory(profileId) {
  return path.join(CACHE_ROOT, hash(profileId));
}

function manifestPath(profileId) {
  return path.join(userDirectory(profileId), "manifest.json");
}

function entryPath(profileId, conversationId) {
  return path.join(userDirectory(profileId), `${hash(conversationId)}.json`);
}

function emptyManifest() {
  return { version: 1, bytes: 0, entries: {} };
}

function normalizeManifest(value) {
  const entries = value && typeof value.entries === "object" && value.entries ? value.entries : {};
  return { version: 1, bytes: Number(value?.bytes) || 0, entries };
}

function messageTime(message) {
  const value = new Date(message?.sentAt || message?.createdAt || "").getTime();
  return Number.isFinite(value) ? value : 0;
}

function dedupeMessages(messages) {
  const byId = new Map();
  messages.forEach((message, index) => {
    const key = String(message?.id || `${messageTime(message)}-${index}`);
    if (!byId.has(key)) byId.set(key, message);
  });
  return [...byId.values()].sort((left, right) => messageTime(left) - messageTime(right));
}

async function ensureUserDirectory(profileId) {
  await mkdir(userDirectory(profileId), { recursive: true });
}

async function readManifest(profileId) {
  try {
    return normalizeManifest(JSON.parse(await readFile(manifestPath(profileId), "utf8")));
  } catch {
    return emptyManifest();
  }
}

async function writeManifest(profileId, manifest) {
  await ensureUserDirectory(profileId);
  manifest.bytes = Object.values(manifest.entries).reduce((total, entry) => total + (Number(entry?.bytes) || 0), 0);
  const target = manifestPath(profileId);
  const temporary = `${target}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(manifest), "utf8");
  await rename(temporary, target);
}

async function withLock(key, operation) {
  const previous = locks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  const chained = previous.then(() => current);
  locks.set(key, chained);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (locks.get(key) === chained) locks.delete(key);
  }
}

async function trimManifest(profileId, manifest, keepKey) {
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const [key, entry] of Object.entries(manifest.entries)) {
    const newestAt = new Date(entry?.newestAt || "").getTime();
    if (key !== keepKey && Number.isFinite(newestAt) && newestAt < cutoff) {
      await unlink(path.join(userDirectory(profileId), path.basename(String(entry.file || "")))).catch(() => {});
      delete manifest.entries[key];
    }
  }

  let bytes = Object.values(manifest.entries).reduce((total, entry) => total + (Number(entry?.bytes) || 0), 0);
  const candidates = Object.entries(manifest.entries).sort((left, right) => {
    if (left[0] === keepKey) return 1;
    if (right[0] === keepKey) return -1;
    return Number(left[1]?.lastAccessedAt || 0) - Number(right[1]?.lastAccessedAt || 0);
  });
  for (const [key, entry] of candidates) {
    if (bytes <= USER_QUOTA) break;
    await unlink(path.join(userDirectory(profileId), path.basename(String(entry?.file || "")))).catch(() => {});
    delete manifest.entries[key];
    bytes -= Number(entry?.bytes) || 0;
  }
  manifest.bytes = Math.max(0, bytes);
}

export async function readCachedMessages(profileId, conversationId, maxAge = CACHE_TTL) {
  return withLock(`entry:${profileId}:${conversationId}`, async () => {
    const manifest = await readManifest(profileId);
    const entry = manifest.entries[conversationId];
    if (!entry?.file) return null;
    let payload;
    try {
      payload = JSON.parse(await readFile(path.join(userDirectory(profileId), path.basename(String(entry.file))), "utf8"));
    } catch {
      await unlink(path.join(userDirectory(profileId), path.basename(String(entry.file)))).catch(() => {});
      delete manifest.entries[conversationId];
      await writeManifest(profileId, manifest);
      return null;
    }
    const messages = Array.isArray(payload?.messages) ? payload.messages : [];
    const cachedAt = Number(payload?.cachedAt) || 0;
    entry.lastAccessedAt = Date.now();
    await writeManifest(profileId, manifest);
    return {
      messages,
      cachedAt,
      stale: maxAge >= 0 ? Date.now() - cachedAt > maxAge : false,
      newestAt: messageTime(messages[messages.length - 1]),
    };
  });
}

export async function writeCachedMessages(profileId, conversationId, messages) {
  return withLock(`entry:${profileId}:${conversationId}`, async () => {
    const manifest = await readManifest(profileId);
    let current = [];
    const existing = manifest.entries[conversationId];
    if (existing?.file) {
      try {
        const payload = JSON.parse(await readFile(path.join(userDirectory(profileId), path.basename(String(existing.file))), "utf8"));
        current = Array.isArray(payload?.messages) ? payload.messages : [];
      } catch {
        current = [];
      }
    }
    const merged = dedupeMessages([...current, ...(Array.isArray(messages) ? messages : [])]);
    const payload = { cachedAt: Date.now(), messages: merged };
    const serialized = JSON.stringify(payload);
    const bytes = Buffer.byteLength(serialized, "utf8");
    const file = path.basename(entryPath(profileId, conversationId));
    const temporary = path.join(userDirectory(profileId), `${file}.${randomUUID()}.tmp`);
    await ensureUserDirectory(profileId);
    await writeFile(temporary, serialized, "utf8");
    await rename(temporary, path.join(userDirectory(profileId), file));
    manifest.entries[conversationId] = {
      file,
      bytes,
      cachedAt: payload.cachedAt,
      lastAccessedAt: Date.now(),
      newestAt: messageTime(merged[merged.length - 1]),
      messageCount: merged.length,
    };
    await trimManifest(profileId, manifest, conversationId);
    await writeManifest(profileId, manifest);
    return merged;
  });
}

export async function invalidateUserCache(profileId) {
  return withLock(`invalidate-user:${profileId}`, async () => {
    await rm(userDirectory(profileId), { recursive: true, force: true }).catch(() => {});
  });
}

export async function invalidateConversationCache(conversationId) {
  return withLock("invalidate-conversation", async () => {
    let directories;
    try {
      directories = await readdir(CACHE_ROOT, { withFileTypes: true });
    } catch {
      return;
    }
    for (const directory of directories) {
      if (!directory.isDirectory()) continue;
      const directoryPath = path.join(CACHE_ROOT, directory.name);
      const manifestFilePath = path.join(directoryPath, "manifest.json");
      let manifest;
      try {
        manifest = normalizeManifest(JSON.parse(await readFile(manifestFilePath, "utf8")));
      } catch {
        manifest = emptyManifest();
      }
      let changed = false;
      for (const [key, entry] of Object.entries(manifest.entries)) {
        if (key !== String(conversationId)) continue;
        await unlink(path.join(directoryPath, path.basename(String(entry?.file || "")))).catch(() => {});
        delete manifest.entries[key];
        changed = true;
      }
      if (changed) {
        manifest.bytes = Object.values(manifest.entries).reduce((total, entry) => total + (Number(entry?.bytes) || 0), 0);
        const temporary = `${manifestFilePath}.${randomUUID()}.tmp`;
        await writeFile(temporary, JSON.stringify(manifest), "utf8");
        await rename(temporary, manifestFilePath);
      }
    }
  });
}
