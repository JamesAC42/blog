import "server-only";
import type { MediaAsset } from "@prisma/client";
import type { MediaAssetDTO } from "@/lib/admin/api-types";
import { readBody } from "@/lib/content/posts";
import { getProjectsDoc } from "@/lib/content/site";
import { prisma } from "@/lib/prisma";
import { usesLocalStorage } from "@/lib/storage";

/*
 * Media helpers for /api/admin/media: storage state, file type sniffing and
 * where each image is used (project screenshots, post bodies and drafts).
 */

export const MAX_BYTES = 10 * 1024 * 1024;

/** Names of the environment variables uploads still need (names only, never values). */
export function storageState(): { storage: "object-storage" | "local-disk" | "not-configured"; missing: string[] } {
  if (usesLocalStorage()) return { storage: "local-disk", missing: [] };
  const env = process.env;
  const missing: string[] = [];
  const endpoint = env.AWS_S3_ENDPOINT?.trim();
  if (!env.AWS_S3_BUCKET) missing.push("AWS_S3_BUCKET");
  if (!env.AWS_ACCESS_KEY_ID) missing.push("AWS_ACCESS_KEY_ID");
  if (!env.AWS_SECRET_ACCESS_KEY) missing.push("AWS_SECRET_ACCESS_KEY");
  if (!endpoint && !env.AWS_REGION && !env.AWS_DEFAULT_REGION) missing.push("AWS_REGION");
  if (endpoint && !env.AWS_S3_PUBLIC_BASE_URL?.trim()) missing.push("AWS_S3_PUBLIC_BASE_URL");
  return { storage: missing.length ? "not-configured" : "object-storage", missing };
}

/** Image type from the first bytes of the file; null for anything else (SVG included). */
export function sniffImage(b: Uint8Array): { mime: string; ext: string } | null {
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  const ascii = (i: number, s: string) => at(i, ...Array.from(s, (c) => c.charCodeAt(0)));
  if (b.length < 12) return null;
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: "image/png", ext: "png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return { mime: "image/webp", ext: "webp" };
  if (ascii(0, "GIF87a") || ascii(0, "GIF89a")) return { mime: "image/gif", ext: "gif" };
  if (ascii(4, "ftyp") && (ascii(8, "avif") || ascii(8, "avis"))) return { mime: "image/avif", ext: "avif" };
  return null;
}

/** url -> where it is used (project names, post titles) */
export async function usageMap(): Promise<Map<string, string[]>> {
  const map = new Map<string, Set<string>>();
  const add = (url: string, where: string) => {
    if (!map.has(url)) map.set(url, new Set());
    map.get(url)!.add(where);
  };
  const projects = await getProjectsDoc();
  for (const p of [...projects.now, ...projects.before]) for (const s of p.shots) add(s.src, p.name || "untitled project");
  const assets = await prisma.mediaAsset.findMany({ select: { url: true } });
  const urls = assets.map((a) => a.url);
  if (urls.length) {
    const posts = await prisma.blogPost.findMany({ select: { title: true, markdownPath: true, draft: true, status: true, coverImage: true } });
    for (const post of posts) {
      const body = post.status === "PUBLISHED" ? await readBody(post.markdownPath) : "";
      const draft = post.draft && typeof post.draft === "object" && "markdown" in post.draft ? String((post.draft as { markdown?: unknown }).markdown ?? "") : "";
      const text = body + "\n" + draft + "\n" + (post.coverImage || "");
      for (const u of urls) if (text.includes(u)) add(u, post.title || "untitled post");
    }
  }
  const out = new Map<string, string[]>();
  for (const [k, v] of map) out.set(k, [...v]);
  return out;
}

export function toDTO(a: MediaAsset, usedBy: string[] = []): MediaAssetDTO {
  return {
    id: a.id,
    url: a.url,
    name: a.name,
    mime: a.mime,
    size: a.size,
    width: a.width,
    height: a.height,
    alt: a.alt,
    createdAt: a.createdAt.toISOString(),
    usedBy,
  };
}
