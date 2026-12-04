"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/common/icons";
import { POSTS, loadPosts } from "@/lib/blog-data";
import type { BlogPost } from "@/lib/types";
import { BlogCard } from "./blog-card";

const PAGE_SIZE = 6;

export function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>(POSTS);
  const [ready, setReady] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);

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

  useEffect(() => {
    const readPage = () => {
      const value = parseInt(new URLSearchParams(window.location.search).get("page") || "", 10);
      setCurrentPage(Math.max(1, Number.isFinite(value) ? value : 1));
    };
    readPage();
    window.addEventListener("popstate", readPage);
    return () => window.removeEventListener("popstate", readPage);
  }, []);

  const animateList = () => {
    const node = document.getElementById("list");
    if (node && typeof node.animate === "function") {
      node.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 260 });
    }
  };

  const updatePage = (next: number, push: boolean, animate: boolean) => {
    const url = new URL(window.location.href);
    if (next > 1) url.searchParams.set("page", String(next));
    else url.searchParams.delete("page");
    if (push) window.history.pushState({}, "", url.toString());
    else window.history.replaceState({}, "", url.toString());
    setCurrentPage(next);
    if (animate) animateList();
  };

  const onSearch = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setInputValue(value);
    setQuery(value.trim().toLowerCase());
    updatePage(1, false, false);
  };

  const onCategory = (name: string) => {
    setCategory(name);
    updatePage(1, false, true);
  };

  const categories = ["All", ...Array.from(new Set(posts.map((post) => post.cat)))];
  const all = !query && category === "All";
  const results = posts.filter((post) =>
    (category === "All" || post.cat === category) &&
    (!query || `${post.title}${post.excerpt}${post.cat}`.toLowerCase().includes(query))
  );
  const pool = all ? results.slice(1) : results;
  const pages = Math.max(1, Math.ceil(pool.length / PAGE_SIZE));
  const activePage = Math.min(currentPage, pages);
  const shown = pool.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);
  const featured = all && activePage === 1 ? results[0] : null;
  const resultText = results.length === 0
    ? "No articles"
    : `${all ? "All articles" : `${results.length} article${results.length === 1 ? "" : "s"}`}${pages > 1 ? ` · page ${activePage} of ${pages}` : ""}`;

  const goToPage = (next: number) => {
    updatePage(next, true, true);
    document.getElementById("rc")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <main>
      <header className="bh">
        <div className="bh-top">
          <Link className="btn homeback" href="/#top"><ArrowLeftIcon style={{ width: 16, height: 16 }} /> Back to home</Link>
        </div>
          <span className="eyebrow">Blog</span>
        <h1>Legal explainers in plain language</h1>
        <p className="sub">Short guides on family, property, business and criminal matters. Read first, then talk to a lawyer when you are ready.</p>
        <div className="tools">
          <div className="fld">
            <input id="q" placeholder="Search by title, topic, or keyword" aria-label="Search articles" autoComplete="off" value={inputValue} onChange={onSearch} />
            <label htmlFor="q">Search articles</label>
          </div>
          <div className="cats" id="cats" role="group" aria-label="Filter by topic">
            {ready ? categories.map((name) => (
              <button type="button" key={name} className={name === category ? "on" : ""} onClick={() => onCategory(name)}>
                {name}
              </button>
            )) : null}
          </div>
        </div>
      </header>
      <div className="wrap" style={{ paddingTop: 0 }}>
        <div id="feat">{ready && featured ? <BlogCard post={featured} featured /> : null}</div>
        <p className="rc" id="rc">{ready ? resultText : ""}</p>
        <div className="grid" id="list">
          {ready ? shown.map((post) => <BlogCard key={post.id} post={post} />) : null}
        </div>
        <p className="empty" id="empty" hidden={ready ? results.length > 0 : true}>No articles match your search. Clear the search or pick another topic.</p>
        <div className="pager " id="pager" aria-label="Article pages">
          {ready && pages > 1 ? (
            <>
              <button type="button" data-page={activePage - 1} disabled={activePage === 1} onClick={() => goToPage(activePage - 1)}>
                ← Previous
              </button>
              <span>Page {activePage} of {pages}</span>
              <button type="button" data-page={activePage + 1} disabled={activePage === pages} onClick={() => goToPage(activePage + 1)}>
                Next →
              </button>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
