import type { MetadataRoute } from "next";
import { listPublishedPosts } from "@/lib/content/posts";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://jamescrovo.com";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await listPublishedPosts();
  const newest = posts.reduce<Date | undefined>((m, p) => (!m || p.updatedAt > m ? p.updatedAt : m), undefined);
  return [
    { url: `${SITE_URL}/`, lastModified: newest },
    { url: `${SITE_URL}/articles`, lastModified: newest },
    ...posts.map((p) => ({ url: `${SITE_URL}/articles/${p.slug}`, lastModified: p.updatedAt })),
  ];
}
