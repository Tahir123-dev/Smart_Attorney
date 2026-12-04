import type { Metadata } from "next";
import { SiteChrome } from "@/components/common/site-chrome";
import { ContentPostPage } from "@/components/blog/content-post-page";
import type { ContentKind } from "@/lib/types";

type SearchParams = Record<string, string | string[] | undefined>;

const KINDS: ContentKind[] = ["guide", "law", "term", "post"];

function requestedValue(params: SearchParams, key: string): string {
  const value = params[key];
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function requestedKind(params: SearchParams): ContentKind {
  const value = requestedValue(params, "kind") as ContentKind;
  return KINDS.includes(value) ? value : "guide";
}

export const metadata: Metadata = {
  title: "Content — Smart Attorney",
};

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  return (
    <SiteChrome mode="post" className="page-blog" bare>
      <ContentPostPage kind={requestedKind(params)} id={requestedValue(params, "id")} />
    </SiteChrome>
  );
}
