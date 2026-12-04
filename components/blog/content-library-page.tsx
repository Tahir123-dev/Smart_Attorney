"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/common/icons";
import { contentPostUrl, contentToPost, loadContent } from "@/lib/blog-data";
import type { BlogPost, ContentItem, ContentKind } from "@/lib/types";
import { BlogCard } from "./blog-card";

const PAGE_SIZE = 6;

type ContentLibraryPageProps = {
  kind: ContentKind;
  eyebrow: string;
  title: string;
  description: string;
  emptyTitle: string;
  emptyText: string;
};

type Entry = { item: ContentItem; post: BlogPost };

export function ContentLibraryPage({ kind, eyebrow, title, description, emptyTitle, emptyText }: ContentLibraryPageProps) {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    void loadContent(kind).then((next) => {
      if (!active) return;
      setItems(next);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [kind]);

  const entries = useMemo<Entry[]>(
    () => items.map((item) => ({ item, post: contentToPost(item, kind) })),
    [items, kind],
  );

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(entries.map((entry) => entry.post.cat).filter(Boolean)))],
    [entries],
  );

  const results = useMemo(() => {
    const query = search.trim().toLowerCase();
    return entries.filter(({ post }) => {
      const matchesCategory = category === "All" || post.cat === category;
      const matchesQuery = !query || `${post.title} ${post.excerpt} ${post.cat}`.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [entries, category, search]);

  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = results.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const featured = !search.trim() && category === "All" && visible.length ? visible[0] : null;
  const cards = featured ? visible.slice(1) : visible;

  return (
    <main>
      <header className="bh">
        <div className="wrap">
          <Link className="btn homeback" href="/#top">
            <ArrowLeftIcon style={{ width: 16, height: 16 }} />
            Back to home
          </Link>
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p className="lead">{description}</p>
          <div className="tools">
            <label className="fld">
              <span>Search</span>
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder={`Search ${title.toLowerCase()}`}
                aria-label={`Search ${title}`}
              />
            </label>
            <div className="cats">
              {categories.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`chip${category === option ? " on" : ""}`}
                  onClick={() => {
                    setCategory(option);
                    setPage(1);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>
      <section className="wrap pad">
        {loading ? <div className="empty">Loading {title.toLowerCase()}...</div> : null}
        {!loading && !results.length ? (
          <div className="empty">
            <h2>{emptyTitle}</h2>
            <p>{emptyText}</p>
          </div>
        ) : null}
        {featured ? (
          <BlogCard
            post={featured.post}
            featured
            href={contentPostUrl(featured.item, kind)}
          />
        ) : null}
        <div className="grid">
          {cards.map((entry, index) => (
            <BlogCard
              key={entry.item.id || entry.item.slug || entry.post.id || index}
              post={entry.post}
              href={contentPostUrl(entry.item, kind)}
            />
          ))}
        </div>
        {pageCount > 1 ? (
          <div className="chips">
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
              <button
                key={number}
                type="button"
                className={`chip${current === number ? " on" : ""}`}
                onClick={() => setPage(number)}
                aria-current={current === number ? "page" : undefined}
              >
                {number}
              </button>
            ))}
          </div>
        ) : null}
      </section>
    </main>
  );
}
