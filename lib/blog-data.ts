import type { BlogPost, ContentItem, ContentKind } from "./types";

export const ICON_PATHS: Record<string, string> = {
  scale: "M32 8v44M18 52h28M10 20h44M10 20l-6 16a8 8 0 0012 0zM54 20l-6 16a8 8 0 0012 0z",
  gavel: "M34 10l14 14-8 8-14-14zM30 30L10 50M8 54h24",
  house: "M8 30L32 10l24 20M14 26v28h36V26M26 54V38h12v16",
  build: "M14 54V14h28v40M42 26h10v28M22 22h4M30 22h4M22 32h4M30 32h4M22 42h4M30 42h4M8 54h48",
  key: "M22 32a10 10 0 1020 0 10 10 0 00-20 0zM42 32h14M52 32v8M60 32v6",
  shield: "M32 8l20 8v14c0 14-9 22-20 26C21 52 12 44 12 30V16zM23 32l7 7 12-14",
  scroll: "M18 10h30v38a6 6 0 006 6H20a6 6 0 01-6-6V16a6 6 0 016-6zM24 22h18M24 30h18M24 38h12",
};

const NOTE = "n:This is general information, not legal advice. Rules vary by religion, province and the facts of your case, so speak to a lawyer about your situation.";

export const FALLBACK_BANNER: Record<string, string> = {
  Family: "custody.svg",
  Business: "company.svg",
  Property: "land.svg",
  Criminal: "bail.svg",
};

export const POSTS: BlogPost[] = [
  {
    id: "custody-dispute",
    cat: "Family",
    min: 5,
    date: "2026-11-18",
    icon: "scale",
    bannerImage: "assets/blog/custody.svg",
    title: "Your rights in a custody dispute",
    excerpt: "Courts decide custody by what is best for the child. Here is what that means for you and how to prepare.",
    body: [
      "When parents separate, the first question is rarely who is right. Family courts in Pakistan decide custody (hizanat) and guardianship under the Guardians and Wards Act, 1890 and the Family Courts Act, 1964, and the test they apply is the welfare of the child.",
      "h:What the court looks at",
      "l:Who has cared for the child day to day|The child's age, health and schooling|Each parent's stability, home and income|The child's own wishes, when old enough to express them",
      "h:Personal law and the mother's preference",
      "Personal law traditionally gives mothers preference over young children. That preference is not absolute: a court can set it aside if the child's welfare points elsewhere.",
      "h:How to prepare",
      "l:Keep school, medical and expense records|Document the time you spend with the child|Keep the child out of the dispute|Speak to a family lawyer before you file or reply to a notice",
      NOTE,
    ],
  },
  {
    id: "register-company",
    cat: "Business",
    min: 7,
    date: "2026-11-12",
    icon: "build",
    bannerImage: "assets/blog/company.svg",
    title: "Registering a company: a checklist",
    excerpt: "From choosing a name to opening a bank account, every step in the order you will need it.",
    body: [
      "Companies in Pakistan are registered with the Securities and Exchange Commission of Pakistan (SECP) under the Companies Act, 2017. Most of the process can be completed online.",
      "h:Before you apply",
      "l:Pick two or three possible names and check they are available|Choose a structure: single-member, private limited or public limited|List the directors and shareholders with their CNICs|Fix a registered office address in Pakistan",
      "h:The filing",
      "l:Prepare the memorandum and articles of association|Submit the application and fee through the SECP portal|Collect your certificate of incorporation",
      "h:After incorporation",
      "l:Register for an NTN with the FBR, and for sales tax if it applies|Open a company bank account|Keep statutory registers and file annual returns on time",
      NOTE,
    ],
  },
  {
    id: "buying-land",
    cat: "Property",
    min: 6,
    date: "2026-11-05",
    icon: "house",
    bannerImage: "assets/blog/land.svg",
    title: "Five clauses to check before buying land",
    excerpt: "A sale agreement is not a transfer of ownership. These clauses protect your money before you pay.",
    body: [
      "Most land disputes start with a paper that looked complete. Before you hand over any payment, read the agreement for these five things.",
      "h:The five clauses",
      "l:<b>Title and seller:</b> the seller's name matches the revenue record (fard) and every co-owner signs|<b>Encumbrances:</b> a statement that the land is free of mortgage, litigation and other claims|<b>Payment schedule:</b> amounts, dates and how each receipt is recorded|<b>Possession and transfer date:</b> when you get possession and when the sale deed is registered|<b>Default and penalty:</b> what happens if either side backs out",
      "h:Ownership passes on registration",
      "A sale agreement alone does not make you the owner. Ownership moves through a registered sale deed followed by mutation (intiqal) in the revenue record. Confirm both, and if the plot is in a housing scheme, check its approval with the development authority.",
      NOTE,
    ],
  },
  {
    id: "bail-basics",
    cat: "Criminal",
    min: 6,
    date: "2026-10-29",
    icon: "gavel",
    bannerImage: "assets/blog/bail.svg",
    title: "After an arrest: how bail works",
    excerpt: "Your rights in the first 24 hours, and the difference between bailable and non-bailable offences.",
    body: [
      "After an arrest you have the right to consult a lawyer and to be produced before a magistrate within 24 hours, a protection found in Article 10 of the Constitution.",
      "h:Bailable and non-bailable offences",
      "For a bailable offence, bail is a matter of right. For a non-bailable offence the court decides, weighing the seriousness of the charge and the evidence. These rules sit in the Code of Criminal Procedure, 1898.",
      "h:Pre-arrest bail",
      "If you fear a case against you, a lawyer can ask the Sessions Court or High Court for pre-arrest bail before any arrest. It is an exceptional remedy, and you generally need to show the case may be motivated by bad faith.",
      "h:What to do right away",
      "l:Stay calm and never sign blank papers|Ask for the FIR number and the charges|Contact a criminal lawyer immediately|Note names, times and places",
      NOTE,
    ],
  },
  {
    id: "file-fir",
    cat: "Criminal",
    min: 5,
    date: "2026-10-22",
    icon: "shield",
    bannerImage: "assets/blog/fir.svg",
    title: "How to file an FIR, and what if police refuse",
    excerpt: "What an FIR is, what to bring, and where to go if the station will not register your complaint.",
    body: [
      "A First Information Report (FIR) is the written record that starts a police investigation into a cognizable offence. Under Section 154 of the Code of Criminal Procedure, police must record it.",
      "h:Before you go",
      "l:Write down what happened, when and where|List the names of the accused and any witnesses|Bring your CNIC and any evidence you have",
      "h:At the station",
      "l:Give the facts in your own words and ask that they are recorded as you state them|Read the report before you sign|Ask for a free copy, which is your right",
      "h:If police refuse",
      "You can write to the senior police officer of the district, or apply to the Justice of the Peace under Sections 22-A and 22-B of the Code to order registration. A lawyer can prepare that application quickly.",
      NOTE,
    ],
  },
  {
    id: "tenant-rights",
    cat: "Property",
    min: 5,
    date: "2026-10-15",
    icon: "key",
    bannerImage: "assets/blog/tenant.svg",
    title: "Tenant rights and the eviction notice",
    excerpt: "What a landlord can and cannot do, and how to respond when you are asked to leave.",
    body: [
      "Rent law differs by province (in Punjab, the Punjab Rented Premises Act, 2009 applies), but a few principles hold broadly.",
      "h:Protect yourself from day one",
      "l:Sign a written rent agreement and keep a copy|Pay by bank transfer or collect signed receipts|Photograph the property when you move in",
      "h:If you receive an eviction notice",
      "l:A landlord cannot lawfully remove you by force or cut off utilities|Eviction normally needs a legal ground and a process before a rent authority or court|Reply in writing and keep proof of delivery|Get legal advice before the deadline in the notice",
      NOTE,
    ],
  },
];

export function safeUrl(value: unknown): string {
  const source = typeof value === "string" ? value.trim() : "";
  if (!/^(https?:\/\/|\/|\.\/|assets\/|data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,)/i.test(source)) return "";
  const escaped = source.replace(/"/g, "%22");
  return escaped.startsWith("assets/") ? `/${escaped}` : escaped;
}

export function postUrl(post: Pick<BlogPost, "id">): string {
  return `/blog-post?id=${encodeURIComponent(post.id)}`;
}

export function contentPostUrl(item: ContentItem, kind: ContentKind): string {
  const id = encodeURIComponent(item.slug || item.id || "");
  if (kind === "term") return `/dictionary/${id}`;
  if (kind === "guide") return `/guides/${id}`;
  if (kind === "law") return `/laws/${id}`;
  return `/content-post?kind=post&id=${id}`;
}

export function contentToPost(item: ContentItem, kind: ContentKind = "post"): BlogPost {
  const fallback = FALLBACK_BANNER[item.category || ""] || "custody.svg";
  return {
    id: item.slug || item.id || "",
    cat: item.category || "General",
    min: 5,
    date: (item.publishedAt || item.createdAt || "").slice(0, 10),
    icon: item.icon && ICON_PATHS[item.icon] ? item.icon : kind === "term" ? "scroll" : "scale",
    bannerImage: safeUrl(item.bannerImage) || `assets/blog/${fallback}`,
    title: item.title,
    excerpt: item.summary || "",
    body: String(item.body || "").split(/\r?\n/).filter(Boolean),
  };
}

export async function loadContent(kind: ContentKind): Promise<ContentItem[]> {
  try {
    const response = await fetch(`/api/content?kind=${encodeURIComponent(kind)}`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { items?: ContentItem[] };
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export function formatDate(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function postsFromContent(items: ContentItem[]): BlogPost[] {
  const extra: BlogPost[] = items.map((item) => ({
    id: item.slug || item.id || "",
    cat: item.category || "General",
    min: 5,
    date: (item.publishedAt || item.createdAt || "").slice(0, 10),
    icon: item.icon && ICON_PATHS[item.icon] ? item.icon : "scale",
    bannerImage: safeUrl(item.bannerImage) || `assets/blog/${FALLBACK_BANNER[item.category || ""] || "custody.svg"}`,
    title: item.title,
    excerpt: item.summary || "",
    body: String(item.body || "").split(/\r?\n/).filter(Boolean),
  }));
  const seen: Record<string, boolean> = {};
  return extra.concat(POSTS).filter((post) => {
    if (seen[post.id]) return false;
    seen[post.id] = true;
    return true;
  });
}

export async function loadPosts(): Promise<BlogPost[]> {
  try {
    const response = await fetch("/api/content?kind=post", { credentials: "same-origin", cache: "no-store" });
    const data = (await response.json()) as { items?: ContentItem[] };
    const items = Array.isArray(data.items) ? data.items : [];
    return items.length ? postsFromContent(items) : POSTS;
  } catch {
    return POSTS;
  }
}
