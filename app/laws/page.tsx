import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { ContentLibraryPage } from "@/components/blog/content-library-page";

export const metadata: Metadata = {
  title: "Laws — Smart Attorney",
};

export default function Page() {
  return (
    <SiteChrome mode="blog" className="page-blog" bare>
      <ContentLibraryPage
        kind="law"
        eyebrow="Know the rules"
        title="Laws"
        description="Plain-language explanations of Pakistani laws and the rights they give you. Every entry is managed from the admin panel."
        emptyTitle="No laws published yet"
        emptyText="Published laws will appear here as soon as they are added in the admin panel."
      />
    </SiteChrome>
  );
}
