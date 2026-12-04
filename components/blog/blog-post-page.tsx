"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { POSTS, formatDate, loadPosts } from "@/lib/blog-data";
import type { BlogPost } from "@/lib/types";
import { BlogCard, BlogCover } from "./blog-card";
import { renderBody } from "./blog-body";

export function BlogPostPage({ id }: { id: string }) {
  const [posts, setPosts] = useState<BlogPost[]>(POSTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    loadPosts().then((loaded) => {
      if (!active) return;
      setPosts(loaded);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const post = posts.find((item) => item.id === id);

  useEffect(() => {
    if (post) document.title = `${post.title} — Smart Attorney`;
  }, [post]);

  if (!ready) {
    return (
      <main>
        <article className="art" id="art" />
        <section className="rel" id="rel" />
      </main>
    );
  }

  if (!post) {
    return (
      <main>
        <article className="art" id="art">
          <div className="empty">
            <h1>Article not found</h1>
            <p className="sub" style={{ margin: "0 auto 22px" }}>This link may be old. Browse all articles instead.</p>
            <Link className="btn p" href="/blog">All articles</Link>
          </div>
        </article>
        <section className="rel" id="rel" />
      </main>
    );
  }

  const related = posts
    .filter((item) => item !== post)
    .sort((a, b) => Number(b.cat === post.cat) - Number(a.cat === post.cat))
    .slice(0, 3);
  const hasImage = Boolean(post.bannerImage);

  return (
    <main>
      <article className="art" id="art">
        <Link className="back" href="/blog">← All articles</Link>
        <div className={`cov big${hasImage ? " has-img" : " no-img"}`}>
          <BlogCover post={post} big />
        </div>
        <div className="am">
          <span className="tag">{post.cat}</span>
          <span>{formatDate(post.date)}</span>
          <span>{post.min} min read</span>
        </div>
        <h1>{post.title}</h1>
        <p className="sub">{post.excerpt}</p>
        <div className="prose">{renderBody(post.body)}</div>
        <div className="cta">
          <div>
            <h3>Need a lawyer for this?</h3>
            <p>Compare verified lawyers and firms by practice area and city.</p>
          </div>
          <Link className="btn p" href="/#market">Find a lawyer</Link>
        </div>
      </article>
      <section className="rel" id="rel">
        <span className="eyebrow">Keep reading</span>
        <h2>More from the legal desk</h2>
        <div className="grid">{related.map((item) => <BlogCard key={item.id} post={item} />)}</div>
        <div className="more"><Link className="btn" href="/blog">View all articles</Link></div>
      </section>
    </main>
  );
}
