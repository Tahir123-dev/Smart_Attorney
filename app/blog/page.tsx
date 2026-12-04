import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { BlogPage } from "@/components/blog/blog-page";

export const metadata: Metadata = {
  title: "Blog — Smart Attorney",
};

export default function Page() {
  return (
    <SiteChrome mode="blog" className="page-blog">
      <BlogPage />
    </SiteChrome>
  );
}
