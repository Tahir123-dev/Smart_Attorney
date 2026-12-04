import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { ContentPostPage } from "@/components/blog/content-post-page";

export const metadata: Metadata = {
  title: "Law — Smart Attorney",
};

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <SiteChrome mode="post" className="page-blog" bare>
      <ContentPostPage kind="law" id={slug} />
    </SiteChrome>
  );
}
