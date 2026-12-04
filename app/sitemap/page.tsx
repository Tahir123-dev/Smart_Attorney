import type { Metadata } from "next";
import { SitemapPage } from "@/components/sitemap/sitemap-page";

export const metadata: Metadata = {
  title: "Site map — Smart Attorney",
};

export default function Page() {
  return <SitemapPage />;
}
