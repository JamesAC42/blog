import { getCopy, getSettings } from "@/lib/content/site";
import { listPublishedPosts } from "@/lib/content/posts";

/* RSS 2.0 feed of the published posts. */

export const dynamic = "force-dynamic";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://jamescrovo.com").replace(/\/+$/, "");

// XML 1.0 forbids most control characters; everything else is escaped
const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

export async function GET() {
  const [copy, settings, posts] = await Promise.all([getCopy(), getSettings(), listPublishedPosts()]);
  const names = new Map(settings.categories.map(c => [c.id, c.name]));
  const items = posts.map(p => {
    const link = `${SITE_URL}/articles/${encodeURIComponent(p.slug)}`;
    const cat = p.category ? names.get(p.category) : undefined;
    return [
      "    <item>",
      `      <title>${esc(p.title)}</title>`,
      `      <link>${esc(link)}</link>`,
      `      <guid isPermaLink="true">${esc(link)}</guid>`,
      `      <pubDate>${p.publishedAt.toUTCString()}</pubDate>`,
      p.excerpt ? `      <description>${esc(p.excerpt)}</description>` : "",
      cat ? `      <category>${esc(cat)}</category>` : "",
      "    </item>",
    ].filter(Boolean).join("\n");
  });
  const { title, desc } = copy.text;
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${esc(title || SITE_URL.replace(/^https?:\/\//, ""))}</title>`,
    `    <link>${esc(SITE_URL)}/</link>`,
    `    <description>${esc(desc || title || "")}</description>`,
    `    <atom:link href="${esc(SITE_URL)}/rss.xml" rel="self" type="application/rss+xml"/>`,
    posts[0] ? `    <lastBuildDate>${posts[0].publishedAt.toUTCString()}</lastBuildDate>` : "",
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].filter(Boolean).join("\n");
  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=600" },
  });
}
