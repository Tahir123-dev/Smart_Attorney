import Link from "next/link";
import type { BlogPost } from "@/lib/types";
import { FALLBACK_BANNER, ICON_PATHS, postUrl, safeUrl } from "@/lib/blog-data";

export function resolveBlogImage(post: BlogPost): string {
  const fallback = FALLBACK_BANNER[post.cat];
  const candidate = post.bannerImage || (fallback ? `assets/blog/${fallback}` : "");
  return safeUrl(candidate);
}

export function BlogCover({ post, big = false }: { post: BlogPost; big?: boolean }) {
  const src = resolveBlogImage(post);
  const icon = post.icon && ICON_PATHS[post.icon] ? post.icon : "scale";
  if (!src) return <span className="no-img" key={icon}>no img</span>;
  return <img className="cov-img" src={src} alt={big ? post.title : ""} loading="lazy" />;
}

export function BlogCard({ post, featured = false, href }: { post: BlogPost; featured?: boolean; href?: string }) {
  const hasImage = Boolean(post.bannerImage);
  return (
    <Link className={`card bp${featured ? " feat" : ""}${hasImage ? " has-img" : " no-img"}`} href={href || postUrl(post)}>
      <div className={`cov${hasImage ? " has-img" : " no-img"}`}>
        <BlogCover post={post} />
      </div>
      <div className="bt">
        <small>
          <span className="tag">{post.cat}</span>
          {post.min} min read
        </small>
        <h3>{post.title}</h3>
        <p>{post.excerpt}</p>
        <span className="rd">Read article</span>
      </div>
    </Link>
  );
}
