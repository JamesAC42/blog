import { z } from "zod";
import { COPY_FIELDS, COPY_TOGGLES } from "./copy-fields";

/*
 * The site's editable content. Copy, projects and settings are three JSON
 * documents in SettingsKV; posts are rows in BlogPost. Everything here is
 * shared by the public pages, the admin and the API, so shapes are validated
 * once, on write.
 */

/* ---------- site copy ---------- */

/**
 * A link typed in the admin, made safe to use as an href. Web addresses, mail
 * links and paths on this site are kept; "example.com/x" gets https:// and a
 * bare email address gets mailto:. Anything else (javascript:, data: and so
 * on) becomes empty, and an empty link is not shown.
 */
export function safeHref(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  if (/^(https?:\/\/|mailto:)/i.test(v)) return v;
  if (/^[/#](?!\/)/.test(v)) return v;
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(v)) return "mailto:" + v;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]\S*)?$/i.test(v)) return "https://" + v;
  return "";
}
const Href = z.string().max(300).transform(safeHref);

export const LinkSchema = z.object({
  label: z.string().trim().max(24),
  url: Href,
});
export type SiteLink = z.infer<typeof LinkSchema>;

/** What is stored: only the fields James has filled in. */
export const CopyDocSchema = z.object({
  text: z.record(z.string(), z.string().max(20000)).default({}),
  toggles: z.record(z.string(), z.boolean()).default({}),
  links: z.array(LinkSchema).max(12).default([]),
});
export type CopyDoc = z.infer<typeof CopyDocSchema>;

/** What pages read: every key present, defaults applied. */
export type SiteCopy = {
  /** value for a key: what was entered, else the built-in label, else "" */
  text: Record<string, string>;
  toggles: Record<string, boolean>;
  links: SiteLink[];
};

export function resolveCopy(doc: CopyDoc | null | undefined): SiteCopy {
  const text: Record<string, string> = {};
  for (const k of Object.keys(COPY_FIELDS)) {
    const v = doc?.text?.[k];
    text[k] = typeof v === "string" && v.trim() !== "" ? v : COPY_FIELDS[k].def;
  }
  // derived fallbacks: the tab title and the badge follow the name
  if (!text.title) text.title = text.name;
  if (!text.badge) text.badge = text.name;
  const toggles: Record<string, boolean> = {};
  for (const k of COPY_TOGGLES) toggles[k] = doc?.toggles?.[k] ?? true;
  const links = (doc?.links ?? []).filter((l) => l.label.trim() && l.url.trim());
  return { text, toggles, links };
}

/* ---------- projects ---------- */

export const PROJECT_STATUS = ["live", "dev", "archived"] as const;
export const PROJECT_STATUS_LABEL: Record<(typeof PROJECT_STATUS)[number], string> = {
  live: "live",
  dev: "in development",
  archived: "archived",
};

export const ShotSchema = z.object({
  /** public URL of the image */
  src: z.string().trim().max(600),
  /** short caption shown under the filmstrip frame */
  cap: z.string().trim().max(120).default(""),
  alt: z.string().trim().max(300).default(""),
  w: z.number().int().positive().optional(),
  h: z.number().int().positive().optional(),
});
export type Shot = z.infer<typeof ShotSchema>;

export const ProjectSchema = z.object({
  /** stable id, also the anchor on the page */
  id: z.string().trim().min(1).max(60).regex(/^[a-z0-9][a-z0-9-]*$/),
  name: z.string().trim().max(60),
  /** one or two sentences shown in the row */
  desc: z.string().max(300).default(""),
  /** longer text shown when the row is open; blank line between paragraphs */
  long: z.string().max(4000).default(""),
  status: z.enum(PROJECT_STATUS).default("live"),
  /** year it started, as text ("2025") */
  since: z.string().trim().max(12).default(""),
  /** label of the main link ("hanbok.study") */
  linkLabel: z.string().trim().max(60).default(""),
  url: Href.default(""),
  /** source code link */
  src: Href.default(""),
  stack: z.array(z.string().trim().max(30)).max(16).default([]),
  visible: z.boolean().default(true),
  shots: z.array(ShotSchema).max(24).default([]),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectsDocSchema = z.object({
  now: z.array(ProjectSchema).max(60).default([]),
  before: z.array(ProjectSchema).max(120).default([]),
});
export type ProjectsDoc = z.infer<typeof ProjectsDocSchema>;

/* ---------- settings ---------- */

export const CategorySchema = z.object({
  id: z.string().trim().min(1).max(24).regex(/^[a-z0-9][a-z0-9-]*$/),
  name: z.string().trim().min(1).max(40),
});
export type Category = z.infer<typeof CategorySchema>;

export const SettingsSchema = z.object({
  anilist: z
    .object({
      username: z.string().trim().max(40).default("jamesac42"),
      /** show the section on the home page */
      on: z.boolean().default(true),
      /** include planned shows on the shelf */
      plan: z.boolean().default(true),
      /** genres left out of the genre list */
      hideGenres: z.array(z.string().max(40)).max(60).default(["Ecchi", "Hentai"]),
      /** AniList media ids left off the page */
      hidden: z.array(z.number().int()).max(2000).default([]),
    })
    .prefault({}),
  github: z
    .object({
      username: z.string().trim().max(40).default("JamesAC42"),
      /** show the activity section (needs GITHUB_TOKEN on the server) */
      on: z.boolean().default(true),
      /** print the names of private repositories; off shows them as "private" */
      privateNames: z.boolean().default(false),
    })
    .prefault({}),
  umami: z
    .object({
      /** show the telemetry section (needs UMAMI_* on the server) */
      on: z.boolean().default(true),
      /** show view counts beside posts */
      views: z.boolean().default(true),
    })
    .prefault({}),
  /** Advent of Code stars: year -> 25 entries of 0, 1 or 2 */
  aoc: z
    .object({
      years: z.record(z.string().regex(/^\d{4}$/), z.array(z.number().int().min(0).max(2)).length(25)).default({}),
    })
    .prefault({}),
  categories: z.array(CategorySchema).max(24).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(200).default([]),
});
export type Settings = z.infer<typeof SettingsSchema>;

/* ---------- posts ---------- */

/** The series id of an Advent of Code year, e.g. "aoc-2026". */
export const aocSeries = (year: number | string) => `aoc-${year}`;
export const aocYearOf = (series: string | null | undefined): number | null => {
  const m = /^aoc-(\d{4})$/.exec(series ?? "");
  return m ? Number(m[1]) : null;
};

/** The editor's working copy of a post (BlogPost.draft). */
export const PostDraftSchema = z.object({
  title: z.string().max(200).default(""),
  slug: z.string().trim().max(120).default(""),
  excerpt: z.string().max(400).default(""),
  category: z.string().trim().max(24).default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  /** publication date, YYYY-MM-DD; "" means the day it is published */
  date: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(""),
  /** time to go live for a scheduled post, ISO; "" when not scheduled */
  schedule: z.string().trim().max(40).default(""),
  /** Advent of Code year and day, "" when the post is not part of a year */
  aocYear: z.string().trim().regex(/^(\d{4})?$/).default(""),
  aocDay: z.string().trim().regex(/^(\d{1,2})?$/).default(""),
  /** list the post on the home page */
  home: z.boolean().default(true),
  markdown: z.string().max(400000).default(""),
});
export type PostDraft = z.infer<typeof PostDraftSchema>;

export type PostState = "draft" | "scheduled" | "published";

/** A published post as the public pages see it. */
export type PostSummary = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string | null;
  tags: string[];
  /** YYYY-MM-DD of publishedAt (UTC) */
  date: string;
  publishedAt: Date;
  updatedAt: Date;
  readingMinutes: number;
  series: string | null;
  seriesIndex: number | null;
  showOnHome: boolean;
};

export type PublishedPost = PostSummary & { markdown: string };
