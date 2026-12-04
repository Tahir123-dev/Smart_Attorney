import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { BlogPostPage } from "@/components/blog/blog-post-page";
import { POSTS } from "@/lib/blog-data";

type SearchParams = Record<string, string | string[] | undefined>;

function requestedId(params: SearchParams): string {
  const value = params.id;
  return Array.isArray(value) ? value[0] || "" : value || "";
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const params = await searchParams;
  const id = requestedId(params);
  const post = POSTS.find((item) => item.id === id);
  return { title: post ? `${post.title} — Smart Attorney` : "Article — Smart Attorney" };
}

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const id = requestedId(params);
  return (
    <SiteChrome mode="post" className="page-blog">
      <BlogPostPage id={id} />
    </SiteChrome>
  );
}
