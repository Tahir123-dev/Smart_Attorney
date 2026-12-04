import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { ContentLibraryPage } from "@/components/blog/content-library-page";

export const metadata: Metadata = {
  title: "Dictionary — Smart Attorney",
};

export default function Page() {
  return (
    <SiteChrome mode="blog" className="page-blog" bare>
      <ContentLibraryPage
        kind="term"
        eyebrow="Legal dictionary"
        title="Dictionary"
        description="Legal terms explained in everyday language. Every definition is managed from the admin panel."
        emptyTitle="No terms published yet"
        emptyText="Published terms will appear here as soon as they are added in the admin panel."
      />
    </SiteChrome>
  );
}
