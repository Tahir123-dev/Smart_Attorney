import type { Metadata } from "next";
import { SitemapFullPage } from "@/components/sitemap/sitemap-full-page";

export const metadata: Metadata = {
  title: "Full site map — Smart Attorney",
};

export default function Page() {
  return <SitemapFullPage />;
}
