"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/common/icons";
import { contentToPost, formatDate, loadContent } from "@/lib/blog-data";
import type { ContentItem, ContentKind } from "@/lib/types";
import { BlogCover } from "./blog-card";
import { renderBody } from "./blog-body";

const BACK: Record<ContentKind, { href: string; label: string }> = {
  guide: { href: "/guides", label: "guides" },
  law: { href: "/laws", label: "laws" },
  term: { href: "/dictionary", label: "dictionary" },
  post: { href: "/blog", label: "articles" },
};

export function ContentPostPage({ kind, id }: { kind: ContentKind; id: string }) {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void loadContent(kind).then((loaded) => {
      if (!active) return;
      setItems(loaded);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [kind]);

  const item = items.find((entry) => {
    const slug = entry.slug || entry.id || "";
    return slug === id || entry.id === id || entry.title === id;
  });
  const post = item ? contentToPost(item, kind) : null;
  const back = BACK[kind] || BACK.guide;

  useEffect(() => {
    if (post?.title) document.title = `${post.title} — Smart Attorney`;
  }, [post?.title]);

  return (
    <main>
      <header className="bh">
        <div className="wrap">
          <Link className="btn homeback" href="/#top">
            <ArrowLeftIcon style={{ width: 16, height: 16 }} />
            Back to home
          </Link>
        </div>
      </header>
      <article className="art" id="art">
        <Link className="back" href={back.href}>
          <ArrowLeftIcon style={{ width: 16, height: 16 }} />
          All {back.label}
        </Link>
        {!ready ? <div className="empty">Loading...</div> : null}
        {ready && !item ? (
          <div className="empty">
            <h1>Content not found</h1>
            <p className="sub" style={{ margin: "0 auto 22px" }}>This link may be old. Browse all {back.label} instead.</p>
            <Link className="btn p" href={back.href}>All {back.label}</Link>
          </div>
        ) : null}
        {ready && item && post ? (
          <>
            <div className={`cov big${post.bannerImage ? " has-img" : " no-img"}`}>
              <BlogCover post={post} big />
            </div>
            <div className="am">
              <span className="tag">{post.cat}</span>
              {post.date ? <span>{formatDate(post.date)}</span> : null}
              <span>{post.min} min read</span>
            </div>
            <h1>{item.title}</h1>
            <p className="sub">{item.summary || post.excerpt}</p>
            <div className="prose">{renderBody(post.body)}</div>
            <div className="cta">
              <div>
                <h3>Need a lawyer for this?</h3>
                <p>Compare verified lawyers and firms by practice area and city.</p>
              </div>
              <Link className="btn p" href="/#market">Find a lawyer</Link>
            </div>
          </>
        ) : null}
      </article>
    </main>
  );
}
