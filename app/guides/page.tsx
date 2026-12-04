import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { ContentLibraryPage } from "@/components/blog/content-library-page";

export const metadata: Metadata = {
  title: "Guides — Smart Attorney",
};

export default function Page() {
  return (
    <SiteChrome mode="blog" className="page-blog" bare>
      <ContentLibraryPage
        kind="guide"
        eyebrow="Practical guidance"
        title="Legal guides"
        description="Clear, step-by-step help for the legal matters people face most often. Every guide is managed from the admin panel."
        emptyTitle="No guides published yet"
        emptyText="Published guides will appear here as soon as they are added in the admin panel."
      />
    </SiteChrome>
  );
}
