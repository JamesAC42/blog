import "server-only";
import { prisma } from "@/lib/prisma";
import { renderArticle, type ArticleRender } from "@/lib/markdown/render";
import type { PostSummary, PublishedPost } from "@/lib/content/schema";

/*
 * Rendering a published post for its page. The HTML is cached in memory per post id + updatedAt,
 * with the stored size of uploaded images written onto their <img> tags so figures never shift.
 */

const CACHE_MAX = 64;
const cache = new Map<string, ArticleRender>();

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** width/height of uploaded images, by URL */
async function imageSizes(urls: string[]): Promise<Map<string, { w: number; h: number }>> {
  const out = new Map<string, { w: number; h: number }>();
  if (!urls.length) return out;
  try {
    const rows = await prisma.mediaAsset.findMany({ where: { url: { in: urls } }, select: { url: true, width: true, height: true } });
    for (const r of rows) if (r.width && r.height) out.set(r.url, { w: r.width, h: r.height });
  } catch {
    /* sizes are an enhancement; the page renders without them */
  }
  return out;
}

export async function getArticle(post: PublishedPost): Promise<ArticleRender> {
  const key = post.id + ":" + post.updatedAt.getTime();
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const r = renderArticle(post.markdown);
  const sizes = await imageSizes([...new Set(r.images.map(i => i.src).filter(Boolean))]);
  // figure images: intrinsic size (when known) and lazy loading, as the mockup's figure has
  const html = r.html.replace(/<img src="([^"]*)" alt="([^"]*)" decoding="async">/g, (_m, src: string, alt: string) => {
    const s = sizes.get(unesc(src));
    return `<img src="${src}"${s ? ` width="${s.w}" height="${s.h}"` : ""} alt="${alt}" loading="lazy" decoding="async">`;
  });
  const out = { ...r, html };
  for (const k of cache.keys()) if (k.startsWith(post.id + ":")) cache.delete(k);
  cache.set(key, out);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return out;
}

/**
 * Older and newer neighbours. A post in a series steps through its series; any other post steps
 * through the posts that are not in a series (as the mockup's post skips the daily entries).
 */
export function neighbours(posts: PostSummary[], post: PostSummary): { older: PostSummary | null; newer: PostSummary | null } {
  const list = post.series
    ? posts.filter(p => p.series === post.series).sort((a, b) => (b.seriesIndex ?? 0) - (a.seriesIndex ?? 0))
    : posts.filter(p => !p.series);
  const i = list.findIndex(p => p.id === post.id);
  if (i < 0) return { older: null, newer: null };
  return { older: list[i + 1] || null, newer: list[i - 1] || null };
}

/** "updated" date: the last time the post was published again, on a later day than its date. */
export async function republishedOn(post: PostSummary): Promise<string | null> {
  try {
    const revs = await prisma.postRevision.findMany({
      where: { postId: post.id, kind: "publish" },
      orderBy: { createdAt: "desc" },
      take: 2,
      select: { createdAt: true },
    });
    if (revs.length < 2) return null;
    const d = revs[0].createdAt.toISOString().slice(0, 10);
    return d > post.date ? d : null;
  } catch {
    return null;
  }
}

export { escAttr };
