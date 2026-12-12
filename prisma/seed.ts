/*
 * Sample content for LOCAL DEVELOPMENT ONLY.
 *
 * This fills an empty local database with the content of the design mockup
 * (site copy, projects, screenshots, posts and one long sample article) so every
 * page has something to show and there is text to copy from.
 *
 * It is never part of production: the Docker image does not contain
 * prisma/seed*, nothing runs it on deploy, and it refuses to run when
 * NODE_ENV is "production". The live site starts empty and is filled in from
 * the admin.
 *
 *   npm run seed            add the sample content
 *   npm run seed -- --reset remove what a previous seed added, then add it again
 */
import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { CopyDocSchema, ProjectsDocSchema, SettingsSchema } from "../src/lib/content/schema";
import { seedIntegrations } from "./seed/integrations";

const prisma = new PrismaClient();
const ROOT = path.join(__dirname, "..");
const SEED = path.join(__dirname, "seed");
const CONTENT = path.join(ROOT, "content");

type SeedPost = { date: string; title: string; cat: string; mins: number };
type SeedDraft = { id: string; date: string; title: string; cat: string; mins: number; status: string; words: number };
type SeedContent = {
  copy: unknown;
  projects: unknown;
  categories: { id: string; name: string }[];
  aoc: Record<string, number[]>;
  posts: SeedPost[];
  drafts: SeedDraft[];
};

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").slice(0, 80);

const SAMPLE_SLUG = "deploy-key-two-words";
const SAMPLE_TITLE = "A deploy key that can only say two words";

async function writeBody(id: string, markdown: string): Promise<string> {
  const rel = `blog/${id}.md`;
  const abs = path.join(CONTENT, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, markdown, "utf8");
  return rel;
}

const stub = (title: string) =>
  `This is a sample post for local development. Its title, "${title}", comes from the design mockup; the body is a stand-in.\n\n` +
  `The post [${SAMPLE_TITLE}](/articles/${SAMPLE_SLUG}) shows every element an article can use.\n\n## A heading\n\nA second paragraph so the page has a table of contents and a little length.\n`;

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The seed is sample content for local development and does not run in production.");
  }
  const reset = process.argv.includes("--reset");
  const content = JSON.parse(await fs.readFile(path.join(SEED, "content.json"), "utf8")) as SeedContent;
  const mediaInfo = JSON.parse(await fs.readFile(path.join(SEED, "media.json"), "utf8")) as Record<string, { w: number; h: number; size: number }>;
  const sample = await fs.readFile(path.join(SEED, "sample-article.md"), "utf8");

  if (reset) {
    await prisma.blogPost.deleteMany({ where: { markdownPath: { startsWith: "blog/" }, coverImage: "seed" } });
    await prisma.mediaAsset.deleteMany({ where: { key: { startsWith: "seed/" } } });
  } else if ((await prisma.blogPost.count({ where: { coverImage: "seed" } })) > 0) {
    console.log("Sample content is already here. Run `npm run seed -- --reset` to replace it.");
    return;
  }

  /* ---- images: copied to the local media folder and listed in the media library ---- */
  const mediaDir = path.join(CONTENT, "media", "seed");
  await fs.mkdir(mediaDir, { recursive: true });
  for (const [name, info] of Object.entries(mediaInfo)) {
    await fs.copyFile(path.join(SEED, "media", name), path.join(mediaDir, name));
    const key = `seed/${name}`;
    const data = { key, url: `/media/${key}`, name, mime: "image/webp", size: info.size, width: info.w, height: info.h, alt: "" };
    await prisma.mediaAsset.upsert({ where: { key }, create: data, update: data });
  }

  /* ---- site copy, projects, settings ---- */
  const kv = async (key: string, value: unknown) => {
    const json = value as Prisma.InputJsonValue;
    await prisma.settingsKV.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
  };
  await kv("v2.copy", CopyDocSchema.parse(content.copy));
  await kv("v2.projects", ProjectsDocSchema.parse(content.projects));
  await kv(
    "v2.settings",
    SettingsSchema.parse({
      categories: content.categories,
      aoc: { years: content.aoc },
      tags: ["ssh", "github-actions", "docker", "hanbok", "postgres", "caching", "advent-of-code"],
    }),
  );

  /* ---- posts ---- */
  const make = async (p: {
    title: string;
    slug?: string;
    date: string;
    cat: string;
    mins: number;
    body: string;
    status?: "DRAFT" | "PUBLISHED";
    series?: string;
    day?: number;
    excerpt?: string;
    tags?: string[];
    hour?: number;
  }) => {
    const id = randomUUID();
    const status = p.status ?? "PUBLISHED";
    const markdownPath = await writeBody(id, status === "PUBLISHED" ? p.body : "");
    const publishedAt = new Date(`${p.date}T${String(p.hour ?? 14).padStart(2, "0")}:00:00Z`);
    await prisma.blogPost.create({
      data: {
        id,
        title: p.title,
        slug: p.slug ?? slugify(p.title),
        excerpt: p.excerpt ?? "",
        tags: p.tags ?? [],
        coverImage: "seed", // marks rows this script made, so --reset removes only those
        markdownPath,
        status,
        publishedAt: status === "PUBLISHED" ? publishedAt : null,
        category: p.cat,
        series: p.series ?? null,
        seriesIndex: p.day ?? null,
        readingMinutes: p.mins,
        wordCount: p.mins * 220,
        showOnHome: !p.series,
        draft:
          status === "DRAFT"
            ? { title: p.title, slug: p.slug ?? slugify(p.title), excerpt: "", category: p.cat, tags: [], date: "", schedule: "", aocYear: "", aocDay: "", home: true, markdown: p.body }
            : undefined,
        draftUpdatedAt: status === "DRAFT" ? new Date() : null,
      },
    });
  };

  for (const p of content.posts) {
    const isSample = p.title === SAMPLE_TITLE;
    await make({
      ...p,
      slug: isSample ? SAMPLE_SLUG : undefined,
      body: isSample ? sample : stub(p.title),
      excerpt: isSample ? "The GitHub Actions key that deploys Hanbok can run one script, which understands two words: deploy a SHA, or roll back." : "",
      tags: isSample ? ["ssh", "github-actions", "docker", "hanbok"] : [],
    });
  }
  // Advent of Code: one post a day, collapsed into one series row per year on the articles page
  for (const [year, days] of [["2026", 10], ["2025", 25]] as const) {
    for (let d = 1; d <= days; d++) {
      const title = `Advent of Code ${year}, day ${d}`;
      await make({ title, date: `${year}-12-${String(d).padStart(2, "0")}`, cat: "aoc", mins: 3 + ((d * 5) % 6), body: stub(title), series: `aoc-${year}`, day: d, hour: 6 });
    }
  }
  for (const d of content.drafts) {
    if (d.status === "scheduled") {
      // a scheduled post is a published one whose date has not come yet
      const soon = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
      await make({ title: d.title, date: soon, cat: d.cat, mins: d.mins, body: stub(d.title) });
    } else {
      await make({ title: d.title, date: d.date, cat: d.cat, mins: d.mins, body: stub(d.title), status: "DRAFT" });
    }
  }

  /* ---- example data for the sections fed by other services ---- */
  await seedIntegrations(prisma);

  const counts = await Promise.all([prisma.blogPost.count(), prisma.mediaAsset.count()]);
  console.log(`Seeded sample content: ${counts[0]} posts, ${counts[1]} images, site copy, projects and settings.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
