import "server-only";
import { promises as fs } from "fs";
import path from "path";
import type { BlogPost } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PostState, PostSummary, PublishedPost } from "./schema";

/*
 * Posts. The row holds the details; the published body is a Markdown file under
 * content/ (a volume in production), at the path stored in markdownPath. A post
 * is public when its status is PUBLISHED and publishedAt has passed, so a post
 * scheduled for later goes live by itself, with no job to run.
 */

export const CONTENT_DIR = path.join(process.cwd(), "content");

/** Absolute path of a stored markdownPath. Refuses anything outside content/. */
export function resolveContentPath(markdownPath: string): string {
  // The previous site stored paths relative to the app folder ("content/blog/x.md"),
  // and older rows may be absolute: keep only what follows the content folder.
  const norm = markdownPath.replace(/\\/g, "/");
  const at = norm.lastIndexOf("/content/");
  const rel = at >= 0 ? norm.slice(at + "/content/".length) : norm.replace(/^\/+/, "").replace(/^content\//, "");
  const abs = path.resolve(CONTENT_DIR, rel);
  if (abs !== CONTENT_DIR && !abs.startsWith(CONTENT_DIR + path.sep)) throw new Error("Path outside content/");
  return abs;
}

/** Where a post's published body is written. Stable for the life of the post. */
export const bodyPathFor = (id: string) => `blog/${id}.md`;

export async function readBody(markdownPath: string): Promise<string> {
  try {
    return await fs.readFile(resolveContentPath(markdownPath), "utf8");
  } catch {
    return "";
  }
}

export async function writeBody(markdownPath: string, markdown: string): Promise<void> {
  const abs = resolveContentPath(markdownPath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.tmp`;
  await fs.writeFile(tmp, markdown, "utf8");
  await fs.rename(tmp, abs);
}

export function postState(p: Pick<BlogPost, "status" | "publishedAt">, now = new Date()): PostState {
  if (p.status !== "PUBLISHED") return "draft";
  return p.publishedAt && p.publishedAt.getTime() > now.getTime() ? "scheduled" : "published";
}

const livePosts = (now: Date) => ({ status: "PUBLISHED" as const, publishedAt: { lte: now } });

function summary(p: BlogPost): PostSummary {
  const publishedAt = p.publishedAt ?? p.createdAt;
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt ?? "",
    category: p.category || null,
    tags: p.tags,
    date: publishedAt.toISOString().slice(0, 10),
    publishedAt,
    updatedAt: p.updatedAt,
    readingMinutes: p.readingMinutes,
    series: p.series || null,
    seriesIndex: p.seriesIndex,
    showOnHome: p.showOnHome,
  };
}

/** Every public post, newest first (within a day, later series entries first). */
export async function listPublishedPosts(): Promise<PostSummary[]> {
  const rows = await prisma.blogPost.findMany({
    where: livePosts(new Date()),
    orderBy: [{ publishedAt: "desc" }, { seriesIndex: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(summary);
}

export async function countPublishedPosts(): Promise<number> {
  return prisma.blogPost.count({ where: livePosts(new Date()) });
}

/** A public post with its body, or null when there is none at this slug. */
export async function getPublishedPost(slug: string): Promise<PublishedPost | null> {
  const row = await prisma.blogPost.findFirst({ where: { slug, ...livePosts(new Date()) } });
  if (!row) return null;
  return { ...summary(row), markdown: await readBody(row.markdownPath) };
}
