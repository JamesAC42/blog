import "katex/dist/katex.min.css";
import "@/styles/article.css";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCopy, getSettings } from "@/lib/content/site";
import { getPublishedPost, listPublishedPosts } from "@/lib/content/posts";
import { getPostViews } from "@/lib/integrations/umami";
import { getArticle, neighbours, republishedOn } from "@/components/post/article";
import { PostMount } from "@/components/post/PostMount";

type Props = { params: Promise<{ slug: string }> };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) return {};
  const settings = await getSettings();
  const section = settings.categories.find(c => c.id === post.category)?.name;
  const description = post.excerpt || undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical: `/articles/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      url: `/articles/${post.slug}`,
      publishedTime: post.publishedAt.toISOString(),
      section,
      tags: post.tags.length ? post.tags : undefined,
    },
  };
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) notFound();

  const [copy, settings, posts, views, art, updated] = await Promise.all([
    getCopy(),
    getSettings(),
    listPublishedPosts(),
    getPostViews(),
    getArticle(post),
    republishedOn(post),
  ]);
  const { text } = copy;
  const category = settings.categories.find(c => c.id === post.category)?.name;
  const viewCount = views ? views[post.slug] : undefined;
  const { older, newer } = neighbours(posts, post);
  const toc = art.headings.filter(h => h.level === 2 || h.level === 3);

  // the end of the body: glyph row, then older / newer (rendered into the body so .a-body > * spacing applies)
  const nav = older || newer
    ? `<nav class="a-next ax-pn" aria-label="More posts">` +
      (older ? `<div><p class="mono muted">${esc(text.ui_older)}</p><a class="ul" href="/articles/${esc(older.slug)}">${esc(older.title)}</a></div>` : "<div></div>") +
      (newer ? `<div class="ax-newer"><p class="mono muted">${esc(text.ui_newer)}</p><a class="ul" href="/articles/${esc(newer.slug)}">${esc(newer.title)}</a></div>` : "") +
      `</nav>`
    : "";
  const tail =
    '<div class="endmark" aria-hidden="true"><svg viewBox="0 0 16 16"><use href="#gl-star"/></svg><svg viewBox="0 0 16 16"><use href="#gl-target"/></svg><svg viewBox="0 0 16 16"><use href="#gl-star"/></svg></div>' +
    nav;

  return (
    <main id="post" className="post frame">
      <div className="progress" aria-hidden="true"></div>
      <article className="article grid">
        <header className="a-head">
          {text.ui_back && (
            <Link className="mono mlink" href="/articles">
              {text.ui_back}
            </Link>
          )}
          <p className="meta mono muted ax-meta">
            <span>{post.date}</span>
            {category && (
              <>
                <span className="ax-dot" aria-hidden="true">·</span>
                <span>{category}</span>
              </>
            )}
            <span className="ax-dot" aria-hidden="true">·</span>
            <span>{post.readingMinutes || art.minutes} min</span>
            {viewCount != null && (
              <>
                <span className="ax-dot" aria-hidden="true">·</span>
                <span>{fmt(viewCount)} views</span>
              </>
            )}
            {updated && <span className="ax-upd">updated {updated}</span>}
          </p>
          <h1 id="post-title">{post.title}</h1>
          {post.tags.length > 0 && (
            <ul className="ax-tags mono" aria-label="Tags">
              {post.tags.map(t => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </header>

        {toc.length > 0 && (
          <aside className="toc-wrap">
            <nav className="toc mono" aria-label="On this page">
              {toc.map(h => (
                <a key={h.id} className={h.level === 3 ? "ax-sub" : undefined} href={`#${h.id}`}>
                  {h.text.toLowerCase()}
                </a>
              ))}
            </nav>
          </aside>
        )}

        <div className="a-body prose" dangerouslySetInnerHTML={{ __html: art.html + tail }} />
      </article>
      <PostMount id="post" key={post.id} />
    </main>
  );
}
