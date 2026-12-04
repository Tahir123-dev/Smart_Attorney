export type Role = "admin" | "lawyer" | "firm" | "user" | "client";

export type SessionUser = {
  id?: string;
  role?: Role | string;
  email?: string;
  name?: string;
  image?: string;
  profileImage?: string;
  mustSetup?: boolean;
  onboardingComplete?: boolean;
  approvalStatus?: string;
  profile?: Record<string, unknown>;
  [key: string]: unknown;
};

export type SessionResponse = {
  user?: SessionUser | null;
  [key: string]: unknown;
};

export type JsonRecord = Record<string, unknown>;

export type Lawyer = {
  id: string;
  name: string;
  area: string;
  city: string;
  type: string;
  rating: string | number;
  price: string | number;
  image?: string;
  bio?: string;
};

export type ChatAttachment = {
  id?: string;
  name: string;
  url: string;
  type?: string;
  size?: number;
  mime?: string;
  kind?: string;
};

export type ChatMessage = {
  id?: string;
  text?: string;
  mine?: boolean;
  status?: string;
  senderRole?: string;
  sentAt?: string;
  createdAt?: string;
  updatedAt?: string;
  attachments?: ChatAttachment[];
  conversationId?: string;
  [key: string]: unknown;
};

export type ChatPeer = {
  id: string;
  name: string;
  image?: string;
  avatarUrl?: string;
  initials?: string;
  firstName?: string;
  lastName?: string;
  role?: string;
  roleLabel?: string;
  firmName?: string;
  [key: string]: unknown;
};

export type Conversation = {
  id: string;
  kind?: string;
  peerId?: string;
  [key: string]: unknown;
};

export type AdminUser = {
  id?: string;
  name?: string;
  email: string;
  role: string;
  createdAt?: string;
  [key: string]: unknown;
};

export type VerificationUser = {
  name?: string;
  email: string;
  role?: string;
  barId?: string;
  registrationNo?: string;
  city?: string;
  [key: string]: unknown;
};

export type ContentItem = {
  id?: string;
  kind: string;
  title: string;
  category?: string;
  icon?: string;
  bannerImage?: string;
  summary?: string;
  body?: string;
  status?: string;
  order?: number;
  updatedAt?: string;
  author?: string;
  [key: string]: unknown;
};


export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function readNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function readBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function readArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function normalizeRole(role?: string | null): string {
  if (role === "client") return "user";
  return role || "user";
}

export function displayRole(role?: string | null): string {
  if (role === "admin") return "Super admin";
  if (role === "lawyer") return "Lawyer";
  if (role === "firm") return "Firm";
  return "Client";
}

export function firstName(name?: string | null, email?: string | null): string {
  const source = String(name || email || "User").trim();
  return source.split(/\s+/).filter(Boolean)[0] || source;
}

export function initials(name?: string | null, email?: string | null): string {
  const source = String(name || email || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}


export function fmtDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}
