import "server-only";
import { promises as fs } from "fs";
import { randomBytes, randomUUID } from "crypto";
import { Prisma, type BlogPost, type PostRevision } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { countWords } from "@/lib/markdown/render";
import { getPostViews } from "@/lib/integrations/umami";
import type { AdminPost, PostIssue, PostSaveAction, RevisionDTO } from "@/lib/admin/api-types";
import { PostDraftSchema, aocSeries, aocYearOf, type PostDraft } from "./schema";
import { bodyPathFor, postState, readBody, resolveContentPath, writeBody } from "./posts";

/*
 * The admin side of posts: the editor's working copy (BlogPost.draft), publishing
 * it to the live row and the body file, scheduling, unpublishing, deleting, and
 * the revision history.
 *
 *   draft      status DRAFT
 *   scheduled  status PUBLISHED, publishedAt in the future (goes live by itself)
 *   published  status PUBLISHED, publishedAt in the past
 *
 * For a post in draft state, saving also copies the details to the row so the
 * posts table stays current. For a published or scheduled post, the row and the
 * body file are only touched by publish / schedule / unpublish.
 */

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REVISION_KEEP = 50;
const AUTOSAVE_REVISION_EVERY_MS = 5 * 60 * 1000;

export const minutesFor = (words: number) => Math.max(1, Math.round(words / 220));
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** A working copy, normalised (defaults applied, tags de-duplicated). */
export function normalizeDraft(input: unknown): PostDraft {
  const parsed = PostDraftSchema.safeParse(input ?? {});
  const d = parsed.success ? parsed.data : PostDraftSchema.parse({});
  return { ...d, title: d.title.replace(/\s*\n\s*/g, " "), tags: [...new Set(d.tags)] };
}

/** The live version of a post as a working copy (what is published now). */
export function liveDraft(row: BlogPost, markdown: string, now = new Date()): PostDraft {
  const state = postState(row, now);
  const year = aocYearOf(row.series);
  return {
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt ?? "",
    category: row.category ?? "",
    tags: row.tags,
    // A draft that was published before (unpublished, or carried over from the
    // previous site) keeps its date, so publishing it again does not re-date it.
    date: row.publishedAt ? isoDay(row.publishedAt) : "",
    schedule: state === "scheduled" && row.publishedAt ? row.publishedAt.toISOString() : "",
    aocYear: year ? String(year) : "",
    aocDay: year && row.seriesIndex ? String(row.seriesIndex) : "",
    home: row.showOnHome,
    markdown,
  };
}

const sameDraft = (a: PostDraft, b: PostDraft) => JSON.stringify(normalizeDraft(a)) === JSON.stringify(normalizeDraft(b));

/** The editor's working copy: the stored draft, or one built from the row and its body file. */
async function workingCopy(row: BlogPost): Promise<{ draft: PostDraft; live: PostDraft | null }> {
  const live = row.status === "PUBLISHED" || !row.draft ? liveDraft(row, await readBody(row.markdownPath)) : null;
  if (row.draft) return { draft: normalizeDraft(row.draft), live };
  return { draft: live ?? liveDraft(row, ""), live };
}

function toAdminPost(row: BlogPost, draft: PostDraft, live: PostDraft | null, views: Record<string, number> | null, now = new Date()): AdminPost {
  const state = postState(row, now);
  const words = row.status === "PUBLISHED" ? row.wordCount : countWords(draft.markdown);
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    state,
    category: row.category ?? "",
    tags: row.tags,
    date: row.status === "PUBLISHED" && row.publishedAt ? isoDay(row.publishedAt) : draft.date,
    publishedAt: row.status === "PUBLISHED" && row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    draftUpdatedAt: row.draftUpdatedAt ? row.draftUpdatedAt.toISOString() : null,
    hasChanges: state !== "draft" && !!live && !!row.draft && !sameDraft(draft, live),
    words,
    minutes: row.status === "PUBLISHED" ? row.readingMinutes || minutesFor(words) : minutesFor(words),
    series: row.series ?? "",
    seriesIndex: row.seriesIndex,
    showOnHome: row.showOnHome,
    views: views && state === "published" ? (views[row.slug] ?? 0) : null,
    week: null,
  };
}

async function views(): Promise<Record<string, number> | null> {
  try {
    return await getPostViews();
  } catch {
    return null;
  }
}

/* ---------- reading ---------- */

/** Every post, the most recently edited first. */
export async function listAdminPosts(): Promise<AdminPost[]> {
  const [rows, v] = await Promise.all([prisma.blogPost.findMany(), views()]);
  const now = new Date();
  const posts = await Promise.all(
    rows.map(async (row) => {
      const { draft, live } = await workingCopy(row);
      return toAdminPost(row, draft, live, v, now);
    }),
  );
  const edited = (p: AdminPost) => Math.max(Date.parse(p.updatedAt), p.draftUpdatedAt ? Date.parse(p.draftUpdatedAt) : 0);
  return posts.sort((a, b) => edited(b) - edited(a));
}

export type AdminPostWithDraft = { post: AdminPost; draft: PostDraft; issues: PostIssue[] };

export async function getAdminPost(id: string): Promise<AdminPostWithDraft | null> {
  const row = await prisma.blogPost.findUnique({ where: { id } });
  if (!row) return null;
  const { draft, live } = await workingCopy(row);
  return { post: toAdminPost(row, draft, live, await views()), draft, issues: await publishIssues(id, draft) };
}

/* ---------- creating ---------- */

async function freeSlug(base: string, id: string | null): Promise<boolean> {
  const other = await prisma.blogPost.findFirst({ where: { slug: base, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  return !other;
}

/** Creates an empty draft (optionally with a first working copy), with a temporary unique slug. */
export async function createDraft(initial?: PostDraft): Promise<AdminPostWithDraft> {
  const draft = normalizeDraft(initial ?? {});
  for (let attempt = 0; attempt < 5; attempt++) {
    const temp = `untitled-${randomBytes(4).toString("hex")}`;
    const slug = SLUG_RE.test(draft.slug) && (await freeSlug(draft.slug, null)) ? draft.slug : temp;
    const id = randomUUID();
    try {
      const row = await prisma.blogPost.create({
        data: {
          id,
          title: draft.title,
          slug,
          excerpt: draft.excerpt,
          category: draft.category || null,
          tags: draft.tags,
          markdownPath: bodyPathFor(id),
          status: "DRAFT",
          showOnHome: draft.home,
          draft: draft as unknown as Prisma.InputJsonValue,
          draftUpdatedAt: new Date(),
        },
      });
      return { post: toAdminPost(row, draft, null, null), draft, issues: await publishIssues(row.id, draft) };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("could not find a free temporary slug");
}

/* ---------- validation ---------- */

/** What stops a working copy from being published. Empty when it can go out. */
export async function publishIssues(id: string, draft: PostDraft): Promise<PostIssue[]> {
  const issues: PostIssue[] = [];
  if (!draft.title.trim()) issues.push({ field: "title", message: "title is empty" });
  if (!draft.slug) issues.push({ field: "slug", message: "slug is empty" });
  else if (!SLUG_RE.test(draft.slug)) issues.push({ field: "slug", message: "slug can only have lower-case letters, digits and single hyphens" });
  else if (!(await freeSlug(draft.slug, id))) issues.push({ field: "slug", message: "another post already uses this slug" });
  if (!draft.markdown.trim()) issues.push({ field: "markdown", message: "the post has no text" });
  if (!!draft.aocYear !== !!draft.aocDay) issues.push({ field: "aoc", message: "advent of code needs both a year and a day" });
  else if (draft.aocDay && (Number(draft.aocDay) < 1 || Number(draft.aocDay) > 25)) issues.push({ field: "aoc", message: "advent of code day is 1 to 25" });
  return issues;
}

/** When a publish goes live: the draft's date (keeping the time of day of an earlier publish, else noon UTC), never later than now. */
export function publishTime(draft: PostDraft, row: Pick<BlogPost, "publishedAt">, now = new Date()): Date {
  if (!draft.date) return now;
  const [y, m, d] = draft.date.split("-").map(Number);
  const prev = row.publishedAt;
  const t = prev
    ? Date.UTC(y, m - 1, d, prev.getUTCHours(), prev.getUTCMinutes(), prev.getUTCSeconds())
    : Date.UTC(y, m - 1, d, 12);
  if (Number.isNaN(t)) return now;
  return t > now.getTime() ? now : new Date(t);
}

/* ---------- saving ---------- */

export type SaveResult =
  | { ok: true; post: AdminPost; draft: PostDraft; savedAt: string; issues: PostIssue[] }
  | { ok: false; status: number; error: string; issues?: PostIssue[] };

function revisionMeta(d: PostDraft): Prisma.InputJsonValue {
  const { markdown: _markdown, ...meta } = d;
  void _markdown;
  return meta as unknown as Prisma.InputJsonValue;
}

async function addRevision(tx: Prisma.TransactionClient, postId: string, kind: string, d: PostDraft, now: Date) {
  if (kind === "autosave") {
    const last = await tx.postRevision.findFirst({ where: { postId }, orderBy: { createdAt: "desc" } });
    if (last && now.getTime() - last.createdAt.getTime() < AUTOSAVE_REVISION_EVERY_MS) return;
    if (last && last.markdown === d.markdown && last.title === d.title) return;
  }
  await tx.postRevision.create({ data: { postId, kind, title: d.title, markdown: d.markdown, meta: revisionMeta(d), createdAt: now } });
  const old = await tx.postRevision.findMany({ where: { postId }, orderBy: { createdAt: "desc" }, skip: REVISION_KEEP, select: { id: true } });
  if (old.length) await tx.postRevision.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
}

/** Details copied to the row of a post in draft state, so the posts table is current. */
async function draftRowFields(id: string, row: BlogPost, d: PostDraft) {
  const wanted = d.slug || "";
  const slug = wanted && wanted !== row.slug && SLUG_RE.test(wanted) && (await freeSlug(wanted, id)) ? wanted : row.slug;
  return { title: d.title, slug, category: d.category || null, tags: d.tags, excerpt: d.excerpt, showOnHome: d.home };
}

function seriesFields(row: BlogPost, d: PostDraft) {
  if (d.aocYear && d.aocDay) return { series: aocSeries(d.aocYear), seriesIndex: Number(d.aocDay) };
  if (aocYearOf(row.series)) return { series: null, seriesIndex: null };
  return { series: row.series, seriesIndex: row.seriesIndex };
}

export async function savePost(id: string, input: PostDraft, action: PostSaveAction, now = new Date()): Promise<SaveResult> {
  const row = await prisma.blogPost.findUnique({ where: { id } });
  if (!row) return { ok: false, status: 404, error: "post not found" };
  const draft = normalizeDraft(input);
  const state = postState(row, now);

  try {
    if (action === "autosave" || action === "save") {
      const live = state === "draft" ? await draftRowFields(id, row, draft) : {};
      const saved = await prisma.$transaction(async (tx) => {
        const r = await tx.blogPost.update({
          where: { id },
          data: {
            ...live,
            draft: draft as unknown as Prisma.InputJsonValue,
            draftUpdatedAt: now,
            // the live row of a published post has not changed; keep its edit time
            ...(state === "draft" ? {} : { updatedAt: row.updatedAt }),
          },
        });
        await addRevision(tx, id, action === "save" ? "manual" : "autosave", draft, now);
        return r;
      });
      return done(saved, draft, now);
    }

    if (action === "unpublish") {
      const saved = await prisma.$transaction(async (tx) => {
        const r = await tx.blogPost.update({
          where: { id },
          data: { status: "DRAFT", draft: draft as unknown as Prisma.InputJsonValue, draftUpdatedAt: now, ...(await draftRowFields(id, row, draft)) },
        });
        await addRevision(tx, id, "autosave", draft, now);
        return r;
      });
      return done(saved, draft, now);
    }

    // publish | schedule
    const issues = await publishIssues(id, draft);
    let publishedAt: Date;
    if (action === "schedule") {
      const at = draft.schedule ? new Date(draft.schedule) : null;
      if (!at || Number.isNaN(at.getTime())) issues.push({ field: "schedule", message: "choose when it goes out" });
      else if (at.getTime() <= now.getTime()) issues.push({ field: "schedule", message: "the time to go out has to be in the future" });
      publishedAt = at ?? now;
    } else {
      publishedAt = publishTime(draft, row, now);
    }
    if (issues.length) return { ok: false, status: 422, error: issues[0].message, issues };

    const words = countWords(draft.markdown);
    const markdownPath = bodyPathFor(id);
    const published: PostDraft = {
      ...draft,
      date: isoDay(publishedAt),
      schedule: action === "schedule" ? publishedAt.toISOString() : "",
    };
    await writeBody(markdownPath, draft.markdown);
    const saved = await prisma.$transaction(async (tx) => {
      const r = await tx.blogPost.update({
        where: { id },
        data: {
          title: draft.title.trim(),
          slug: draft.slug,
          excerpt: draft.excerpt,
          category: draft.category || null,
          tags: draft.tags,
          markdownPath,
          status: "PUBLISHED",
          publishedAt,
          readingMinutes: minutesFor(words),
          wordCount: words,
          showOnHome: draft.home,
          ...seriesFields(row, draft),
          draft: { ...published, title: draft.title.trim() } as unknown as Prisma.InputJsonValue,
          draftUpdatedAt: now,
          updatedAt: now,
        },
      });
      await addRevision(tx, id, action, published, now);
      return r;
    });
    return done(saved, { ...published, title: draft.title.trim() }, now);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, status: 422, error: "another post already uses this slug", issues: [{ field: "slug", message: "another post already uses this slug" }] };
    }
    throw e;
  }
}

async function done(row: BlogPost, draft: PostDraft, now: Date): Promise<SaveResult> {
  const live = row.status === "PUBLISHED" ? liveDraft(row, await readBody(row.markdownPath), now) : null;
  return {
    ok: true,
    post: toAdminPost(row, draft, live, null, now),
    draft,
    savedAt: now.toISOString(),
    issues: await publishIssues(row.id, draft),
  };
}

/* ---------- deleting ---------- */

/** Removes the row (revisions cascade) and its body files. False when there was no such post. */
export async function deletePost(id: string): Promise<boolean> {
  const row = await prisma.blogPost.findUnique({ where: { id }, select: { id: true, markdownPath: true } });
  if (!row) return false;
  await prisma.blogPost.delete({ where: { id } });
  const paths = new Set([bodyPathFor(id)]);
  // a post carried over from the previous site may keep its body elsewhere under content/
  if (row.markdownPath && row.markdownPath.replace(/^content\//, "").startsWith("blog/")) paths.add(row.markdownPath);
  for (const p of paths) {
    try {
      await fs.unlink(resolveContentPath(p));
    } catch {
      /* already gone */
    }
  }
  return true;
}

/* ---------- revisions ---------- */

const revisionDTO = (r: Pick<PostRevision, "id" | "kind" | "title" | "createdAt" | "markdown">): RevisionDTO => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  createdAt: r.createdAt.toISOString(),
  words: countWords(r.markdown),
});

export async function listRevisions(postId: string): Promise<RevisionDTO[] | null> {
  const exists = await prisma.blogPost.findUnique({ where: { id: postId }, select: { id: true } });
  if (!exists) return null;
  const rows = await prisma.postRevision.findMany({
    where: { postId },
    orderBy: { createdAt: "desc" },
    take: REVISION_KEEP,
    select: { id: true, kind: true, title: true, createdAt: true, markdown: true },
  });
  return rows.map(revisionDTO);
}

export async function getRevision(postId: string, revisionId: string) {
  const r = await prisma.postRevision.findFirst({ where: { id: revisionId, postId } });
  if (!r) return null;
  const meta = r.meta && typeof r.meta === "object" && !Array.isArray(r.meta) ? PostDraftSchema.partial().safeParse(r.meta) : null;
  return { ...revisionDTO(r), markdown: r.markdown, meta: meta && meta.success ? meta.data : null };
}
