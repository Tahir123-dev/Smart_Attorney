import type { LawyerRecord } from "@/lib/types";

export type GuideItem = {
  title: string;
  category: string;
  icon: string;
  href: string;
};

export type LawItem = {
  title: string;
  summary: string;
  icon: string;
  className: string;
  href: string;
};

export type TermItem = {
  title: string;
  definition: string;
  href: string;
};

export type PricingPlan = {
  name: string;
  monthly: number;
  features: string[];
};

export type BlogCardData = {
  id: string;
  href: string;
  src: string;
  alt: string;
  small: string;
  title: string;
};

export type ChatMessageData =
  | { id: number; kind: "user"; text: string }
  | { id: number; kind: "answer"; text: string }
  | { id: number; kind: "plain"; text: string }
  | { id: number; kind: "greeting"; text: string }
  | { id: number; kind: "match"; category: string };

export type InquiryState =
  | { kind: "idle" | "sending" }
  | { kind: "error"; error: string }
  | { kind: "success"; firstName: string };

export const AREA_OPTIONS: string[] = ["All practice areas", "Family", "Criminal", "Corporate", "Property", "Immigration"];
export const CITY_OPTIONS: string[] = ["All cities", "Lahore", "Karachi", "Islamabad", "Faisalabad"];
export const TYPE_OPTIONS: string[] = ["Lawyers & firms", "Lawyer", "Firm"];
export const ROLE_OPTIONS: string[] = ["Client — I need a lawyer", "Lawyer — I want to join", "Law firm — register my firm"];
export const PRACTICE_OPTIONS: string[] = ["Family law", "Criminal law", "Corporate law", "Property law", "Immigration"];
export const URGENCY_OPTIONS: string[] = ["Just exploring", "Within a few weeks", "Urgent — within days", "Emergency — today"];

export const PRICING_PLANS: PricingPlan[] = [
  { name: "Starter", monthly: 0, features: ["Public profile", "3 service listings", "AI referral leads"] },
  { name: "Professional", monthly: 29, features: ["Unlimited services", "Priority in search", "Client messaging", "Verified badge"] },
  { name: "Firm", monthly: 99, features: ["Multi-lawyer team", "Firm page", "Analytics", "Dedicated support"] },
];

export const KB: { pattern: RegExp; answer: string; category: string }[] = [
  {
    pattern: /divorce|custody|marriage|khula|family/,
    answer: "Family matters usually involve a written notice and a family court filing. Custody decisions focus on the child's best interests.",
    category: "Family",
  },
  {
    pattern: /bail|arrest|fir|police|crime|criminal/,
    answer: "After an arrest you have the right to a lawyer and to be presented before a magistrate within 24 hours. Bail depends on the offence type.",
    category: "Criminal",
  },
  {
    pattern: /property|land|tenant|rent|plot/,
    answer: "For property, verify title documents, registration and any encumbrances before paying. Tenancy disputes follow the rent laws of your province.",
    category: "Property",
  },
  {
    pattern: /company|business|startup|register|tax/,
    answer: "Registering a business involves choosing a structure, a name check and filing with the regulator. A corporate lawyer can handle compliance.",
    category: "Corporate",
  },
];

export const GREETING = "Hello, I'm the Smart Attorney legal AI. Ask me anything and I'll explain it simply — then connect you to a lawyer only if you want.";

export const LAWYER_PAGE_SIZE = 8;

export function filteredValue(value: string): string {
  return /^All|^Lawyers &/.test(value) ? "" : value;
}

export function toLawyer(value: unknown, index: number): LawyerRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name : "";
  if (!name) return null;
  const rating = record.rating;
  const price = record.price;
  return {
    id: typeof record.id === "string" ? record.id : `lawyer-${index}`,
    name,
    area: typeof record.area === "string" ? record.area : "",
    city: typeof record.city === "string" ? record.city : "",
    type: typeof record.type === "string" ? record.type : "",
    rating: typeof rating === "string" || typeof rating === "number" ? rating : "",
    price: typeof price === "string" || typeof price === "number" ? price : "",
    image: typeof record.image === "string" ? record.image : "",
    bio: typeof record.bio === "string" ? record.bio : "",
  };
}

export function hasRating(value: string | number | undefined | null): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "string" && value.trim().length > 0;
}
