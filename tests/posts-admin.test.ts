/*
 * posts-admin: save, publish, schedule, unpublish, slugs and revisions, against a
 * real database. These tests run only when TEST_DATABASE_URL names a migrated
 * Postgres database (never the production one); every post made here is deleted
 * again at the end.
 *
 *   TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5433/blog_test npm test
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const TEST_DB = process.env.TEST_DATABASE_URL;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;
const describeDb = describe.skipIf(!TEST_DB);

type Admin = typeof import("@/lib/content/posts-admin");
type Posts = typeof import("@/lib/content/posts");
type Schema = typeof import("@/lib/content/schema");
let A: Admin;
let P: Posts;
let S: Schema;
let prisma: typeof import("@/lib/prisma").prisma;
const made: string[] = [];
const tag = `t${Date.now().toString(36)}`;

const draftOf = (over: Partial<import("@/lib/content/schema").PostDraft> = {}) => S.PostDraftSchema.parse(over);
const bodyFile = (id: string) => path.join(process.cwd(), "content", "blog", `${id}.md`);

async function newPost(over: Partial<import("@/lib/content/schema").PostDraft> = {}) {
  const { post } = await A.createDraft(over.title || over.markdown ? draftOf(over) : undefined);
  made.push(post.id);
  return post;
}

beforeAll(async () => {
  if (!TEST_DB) return;
  A = await import("@/lib/content/posts-admin");
  P = await import("@/lib/content/posts");
  S = await import("@/lib/content/schema");
  prisma = (await import("@/lib/prisma")).prisma;
});

afterAll(async () => {
  if (!TEST_DB) return;
  for (const id of made) await A.deletePost(id);
  await prisma.$disconnect();
});

describeDb("create", () => {
  it("makes an empty draft with a temporary unique slug and its own body path", async () => {
    const post = await newPost();
    expect(post.state).toBe("draft");
    expect(post.slug).toMatch(/^untitled-[0-9a-f]{8}$/);
    const row = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.markdownPath).toBe(`blog/${post.id}.md`);
    expect(row.status).toBe("DRAFT");
    const got = await A.getAdminPost(post.id);
    expect(got?.draft.markdown).toBe("");
    expect(got?.issues.map((i) => i.field)).toEqual(["title", "slug", "markdown"]);
  });
});

describeDb("save", () => {
  it("autosave of a draft stores the working copy and keeps the row current", async () => {
    const post = await newPost();
    const slug = `${tag}-first-words`;
    const r = await A.savePost(post.id, draftOf({ title: "First words", slug, tags: ["a", "b", "a"], category: "infra", excerpt: "x", markdown: "hello there" }), "autosave");
    expect(r.ok).toBe(true);
    const row = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.title).toBe("First words");
    expect(row.slug).toBe(slug);
    expect(row.tags).toEqual(["a", "b"]);
    expect(row.category).toBe("infra");
    expect(row.status).toBe("DRAFT");
    expect(S.PostDraftSchema.parse(row.draft).markdown).toBe("hello there");
    expect(existsSync(bodyFile(post.id))).toBe(false);
  });

  it("keeps the row's slug when the draft's slug is invalid or taken", async () => {
    const a = await newPost();
    const b = await newPost();
    const taken = `${tag}-taken`;
    await A.savePost(a.id, draftOf({ title: "A", slug: taken, markdown: "a" }), "autosave");
    const r1 = await A.savePost(b.id, draftOf({ title: "B", slug: taken, markdown: "b" }), "autosave");
    expect(r1.ok && r1.post.slug).toBe(b.slug);
    expect(r1.ok && r1.issues.find((i) => i.field === "slug")?.message).toMatch(/another post/);
    const r2 = await A.savePost(b.id, draftOf({ title: "B", slug: "Not A Slug!", markdown: "b" }), "autosave");
    expect(r2.ok && r2.post.slug).toBe(b.slug);
    expect(r2.ok && r2.issues.map((i) => i.field)).toContain("slug");
  });
});

describeDb("publish", () => {
  it("refuses an incomplete post with per-field issues", async () => {
    const post = await newPost();
    const r = await A.savePost(post.id, draftOf({}), "publish");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(422);
    expect(r.issues?.map((i) => i.field)).toEqual(["title", "slug", "markdown"]);
    expect((await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } })).status).toBe("DRAFT");
  });

  it("refuses a slug another post uses", async () => {
    const a = await newPost();
    const b = await newPost();
    const slug = `${tag}-dupe`;
    await A.savePost(a.id, draftOf({ title: "A", slug, markdown: "a" }), "publish");
    const r = await A.savePost(b.id, draftOf({ title: "B", slug, markdown: "b" }), "publish");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.issues?.[0]).toEqual({ field: "slug", message: "another post already uses this slug" });
  });

  it("writes the file, copies the details and goes live at noon UTC on the date", async () => {
    const post = await newPost();
    const slug = `${tag}-live`;
    const md = "## Day one\n\nSome words to count here.";
    const r = await A.savePost(post.id, draftOf({ title: " Live ", slug, date: "2025-12-03", aocYear: "2025", aocDay: "3", home: false, tags: ["x"], markdown: md }), "publish");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.post.state).toBe("published");
    expect(r.draft.date).toBe("2025-12-03");
    expect(readFileSync(bodyFile(post.id), "utf8")).toBe(md);
    const row = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(row.title).toBe("Live");
    expect(row.status).toBe("PUBLISHED");
    expect(row.publishedAt?.toISOString()).toBe("2025-12-03T12:00:00.000Z");
    expect(row.series).toBe("aoc-2025");
    expect(row.seriesIndex).toBe(3);
    expect(row.showOnHome).toBe(false);
    expect(row.wordCount).toBe(7);
    expect(row.readingMinutes).toBe(1);
    const pub = await P.getPublishedPost(slug);
    expect(pub?.markdown).toBe(md);
  });

  it("leaves the live version alone until the next publish, which keeps the time of day", async () => {
    const post = await newPost();
    const slug = `${tag}-edit`;
    await A.savePost(post.id, draftOf({ title: "Before", slug, date: "2025-01-02", markdown: "old body" }), "publish");
    await prisma.blogPost.update({ where: { id: post.id }, data: { publishedAt: new Date("2025-01-02T07:30:00Z") } });
    const before = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });

    const r = await A.savePost(post.id, draftOf({ title: "After", slug: `${slug}-new`, date: "2025-01-05", markdown: "new body" }), "autosave");
    expect(r.ok && r.post.hasChanges).toBe(true);
    const mid = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(mid.title).toBe("Before");
    expect(mid.slug).toBe(slug);
    expect(mid.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());
    expect(readFileSync(bodyFile(post.id), "utf8")).toBe("old body");
    expect((await P.getPublishedPost(slug))?.title).toBe("Before");
    expect((await A.getAdminPost(post.id))?.post.hasChanges).toBe(true);

    const p = await A.savePost(post.id, draftOf({ title: "After", slug: `${slug}-new`, date: "2025-01-05", markdown: "new body" }), "publish");
    expect(p.ok && p.post.hasChanges).toBe(false);
    const after = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(after.publishedAt?.toISOString()).toBe("2025-01-05T07:30:00.000Z");
    expect(await P.getPublishedPost(slug)).toBeNull();
    expect((await P.getPublishedPost(`${slug}-new`))?.markdown).toBe("new body");
  });

  it("never puts a published post in the future", () => {
    const now = new Date("2026-03-04T08:00:00Z");
    const draft = draftOf({ date: "2026-03-04" });
    expect(A.publishTime(draft, { publishedAt: null }, now)).toEqual(now);
    expect(A.publishTime(draftOf({ date: "2026-04-01" }), { publishedAt: null }, now)).toEqual(now);
    expect(A.publishTime(draftOf({ date: "" }), { publishedAt: null }, now)).toEqual(now);
    expect(A.publishTime(draftOf({ date: "2026-03-01" }), { publishedAt: null }, now).toISOString()).toBe("2026-03-01T12:00:00.000Z");
  });
});

describeDb("schedule and unpublish", () => {
  it("schedules only for a future time; a scheduled post is not public", async () => {
    const post = await newPost();
    const slug = `${tag}-later`;
    const past = await A.savePost(post.id, draftOf({ title: "Later", slug, markdown: "soon", schedule: new Date(Date.now() - 60_000).toISOString() }), "schedule");
    expect(!past.ok && past.issues?.map((i) => i.field)).toEqual(["schedule"]);
    const when = new Date(Date.now() + 864e5);
    const r = await A.savePost(post.id, draftOf({ title: "Later", slug, markdown: "soon", schedule: when.toISOString() }), "schedule");
    expect(r.ok && r.post.state).toBe("scheduled");
    expect(r.ok && r.post.publishedAt).toBe(when.toISOString());
    expect(await P.getPublishedPost(slug)).toBeNull();
    expect(existsSync(bodyFile(post.id))).toBe(true);
  });

  it("unpublish makes it a draft again and leaves the file", async () => {
    const post = await newPost();
    const slug = `${tag}-gone`;
    const d = draftOf({ title: "Gone", slug, markdown: "body" });
    await A.savePost(post.id, d, "publish");
    const r = await A.savePost(post.id, d, "unpublish");
    expect(r.ok && r.post.state).toBe("draft");
    expect(await P.getPublishedPost(slug)).toBeNull();
    expect(readFileSync(bodyFile(post.id), "utf8")).toBe("body");
  });
});

describeDb("revisions", () => {
  it("autosave keeps one version per five minutes; save and publish always keep one", async () => {
    const post = await newPost();
    const t0 = new Date();
    await A.savePost(post.id, draftOf({ title: "R", markdown: "one" }), "autosave", t0);
    await A.savePost(post.id, draftOf({ title: "R", markdown: "two" }), "autosave", new Date(t0.getTime() + 60_000));
    expect((await A.listRevisions(post.id))?.length).toBe(1);
    await A.savePost(post.id, draftOf({ title: "R", markdown: "three" }), "autosave", new Date(t0.getTime() + 6 * 60_000));
    await A.savePost(post.id, draftOf({ title: "R", markdown: "four words here now" }), "save", new Date(t0.getTime() + 6 * 60_000 + 1000));
    const list = (await A.listRevisions(post.id)) ?? [];
    expect(list.map((r) => r.kind)).toEqual(["manual", "autosave", "autosave"]);
    expect(list[0].words).toBe(4);
    const one = await A.getRevision(post.id, list[0].id);
    expect(one?.markdown).toBe("four words here now");
    expect(one?.meta?.title).toBe("R");
    expect(await A.getRevision(made[0], list[0].id)).toBeNull();
  });

  it("keeps the newest 50", async () => {
    const post = await newPost();
    const t0 = Date.now();
    for (let i = 0; i < 53; i++) await A.savePost(post.id, draftOf({ title: "N", markdown: `v${i}` }), "save", new Date(t0 + i * 1000));
    const list = (await A.listRevisions(post.id)) ?? [];
    expect(list.length).toBe(50);
    expect((await A.getRevision(post.id, list[0].id))?.markdown).toBe("v52");
    expect(await prisma.postRevision.count({ where: { postId: post.id } })).toBe(50);
  });
});

describeDb("posts from the previous site", () => {
  it("builds the working copy from the row and its old body file", async () => {
    const post = await newPost();
    const legacy = `blog/legacy-${tag}.md`;
    mkdirSync(path.join(process.cwd(), "content", "blog"), { recursive: true });
    writeFileSync(path.join(process.cwd(), "content", legacy), "old text");
    await prisma.blogPost.update({ where: { id: post.id }, data: { markdownPath: legacy, title: "Old", tags: ["t"] } });
    await prisma.$executeRaw`UPDATE "BlogPost" SET draft = NULL WHERE id = ${post.id}`;
    const got = await A.getAdminPost(post.id);
    expect(got?.draft.title).toBe("Old");
    expect(got?.draft.markdown).toBe("old text");
    expect(got?.draft.tags).toEqual(["t"]);
    expect(await A.deletePost(post.id)).toBe(true);
    expect(existsSync(path.join(process.cwd(), "content", legacy))).toBe(false);
  });

  it("publishing an old post again keeps its original date and time", async () => {
    const post = await newPost();
    // the previous site stored paths relative to the app folder
    const legacy = `content/blog/legacy2-${tag}.md`;
    writeFileSync(path.join(process.cwd(), legacy), "old body");
    const when = new Date("2025-09-10T15:00:00Z");
    await prisma.blogPost.update({ where: { id: post.id }, data: { markdownPath: legacy, title: "Old two", slug: `${tag}-old-two`, publishedAt: when } });
    await prisma.$executeRaw`UPDATE "BlogPost" SET draft = NULL WHERE id = ${post.id}`;
    const got = await A.getAdminPost(post.id);
    expect(got?.post.state).toBe("draft");
    expect(got?.post.date).toBe("2025-09-10");
    expect(got?.draft.date).toBe("2025-09-10");
    expect(got?.draft.markdown).toBe("old body");
    const r = await A.savePost(post.id, got!.draft, "publish");
    expect(r.ok).toBe(true);
    const after = await prisma.blogPost.findUniqueOrThrow({ where: { id: post.id } });
    expect(after.publishedAt?.toISOString()).toBe(when.toISOString());
    expect((await P.getPublishedPost(`${tag}-old-two`))?.markdown).toBe("old body");
    rmSync(path.join(process.cwd(), legacy), { force: true });
  });
});

describeDb("delete", () => {
  it("removes the row, its revisions and the body file", async () => {
    const post = await newPost();
    await A.savePost(post.id, draftOf({ title: "D", slug: `${tag}-del`, markdown: "x" }), "publish");
    expect(existsSync(bodyFile(post.id))).toBe(true);
    expect(await A.deletePost(post.id)).toBe(true);
    expect(existsSync(bodyFile(post.id))).toBe(false);
    expect(await prisma.postRevision.count({ where: { postId: post.id } })).toBe(0);
    expect(await A.deletePost(post.id)).toBe(false);
  });
});
