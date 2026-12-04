export type LawyerRecord = {
  id?: string;
  name: string;
  area: string;
  city: string;
  type: string;
  rating: string | number;
  price: string | number;
  image?: string;
  bio?: string;
};

export type ContentKind = "guide" | "law" | "term" | "post";

export type ContentItem = {
  _id?: string;
  id?: string;
  slug?: string;
  kind?: ContentKind;
  title: string;
  summary?: string;
  category?: string;
  icon?: string;
  bannerImage?: string;
  body?: string;
  publishedAt?: string;
  createdAt?: string;
};

export type BlogPost = {
  id: string;
  cat: string;
  min: number;
  date: string;
  icon: string;
  bannerImage?: string;
  title: string;
  excerpt: string;
  body: string[];
};

export type ChatRole = "user" | "assistant";
export type ChatAttachmentKind = "image" | "file" | "audio" | "video";

export type ChatAttachment = {
  name: string;
  url: string;
  kind: ChatAttachmentKind;
  size?: number;
  mime?: string;
};

export type ChatMessage = {
  _id?: string;
  id?: string;
  role?: ChatRole;
  from?: string;
  to?: string;
  text?: string;
  body?: string;
  createdAt?: string;
  read?: boolean;
  kind?: string;
  attachments?: ChatAttachment[];
  meta?: Record<string, unknown>;
};

export type ChatPeer = {
  id: string;
  name: string;
  role?: string;
  image?: string;
  online?: boolean;
  unread?: number;
};

export type Conversation = {
  id: string;
  peer: ChatPeer;
  lastMessage?: ChatMessage;
  unread?: number;
};

