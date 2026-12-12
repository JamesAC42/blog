/*
 * Shapes exchanged between the admin (browser) and /api/admin. Types only, so
 * both sides can import this file.
 *
 * Conventions: JSON in, JSON out. A failed request answers
 * { error: string, issues?: unknown } with a 4xx/5xx status. Every route
 * requires the admin session (401) and, for writes, a same-site request (403).
 */
import type { CopyDoc, PostDraft, PostState, ProjectsDoc, Settings } from "@/lib/content/schema";

export type ApiError = { error: string; issues?: unknown };

/* ---- auth:  POST /api/admin/auth/login   POST /api/admin/auth/logout   GET /api/admin/auth/me ---- */
export type LoginRequest = { username: string; password: string; turnstileToken?: string };
export type MeResponse = { username: string };

/* ---- documents:  GET | PUT /api/admin/copy   /api/admin/projects   /api/admin/settings ---- */
export type CopyResponse = { copy: CopyDoc; updatedAt: string | null };
export type ProjectsResponse = { projects: ProjectsDoc; updatedAt: string | null };
export type SettingsResponse = { settings: Settings; updatedAt: string | null };

/* ---- media:  GET | POST (multipart "file", optional "alt") /api/admin/media   PATCH | DELETE /api/admin/media/[id] ---- */
export type MediaAssetDTO = {
  id: string;
  url: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string;
  createdAt: string;
  /** where the image is used: project names and post titles */
  usedBy: string[];
};
export type MediaListResponse = { assets: MediaAssetDTO[]; storage: "object-storage" | "local-disk" | "not-configured" };
export type MediaUploadResponse = { asset: MediaAssetDTO };

/* ---- posts:  GET | POST /api/admin/posts   GET | PUT | DELETE /api/admin/posts/[id]
 *              GET /api/admin/posts/[id]/revisions   GET /api/admin/posts/[id]/revisions/[rid] ---- */
export type AdminPost = {
  id: string;
  title: string;
  slug: string;
  state: PostState;
  category: string;
  tags: string[];
  /** YYYY-MM-DD it was or will be published; "" for a draft that has no date yet */
  date: string;
  publishedAt: string | null;
  updatedAt: string;
  /** last time the editor's working copy was saved */
  draftUpdatedAt: string | null;
  /** a published post whose working copy differs from what is live */
  hasChanges: boolean;
  words: number;
  minutes: number;
  series: string;
  seriesIndex: number | null;
  showOnHome: boolean;
  /** all-time views from Umami; null when unknown */
  views: number | null;
  /** views per day for the last seven days, oldest first; null when unknown */
  week: number[] | null;
};
export type PostListResponse = { posts: AdminPost[] };
/** Something that stops a working copy from being published (422 from publish / schedule, and listed with every save). */
export type PostIssue = { field: "title" | "slug" | "markdown" | "schedule" | "aoc"; message: string };
/** POST body (optional): a first working copy for the new draft. */
export type PostCreateRequest = { draft?: PostDraft };
export type PostCreateResponse = { post: AdminPost; draft: PostDraft; issues?: PostIssue[] };
export type PostResponse = {
  post: AdminPost;
  /** the editor's working copy (equals what is live when there are no unpublished changes) */
  draft: PostDraft;
  /** what would stop this working copy from being published; empty when it can go out */
  issues?: PostIssue[];
};
export type PostSaveAction = "autosave" | "save" | "publish" | "schedule" | "unpublish";
export type PostSaveRequest = { draft: PostDraft; action: PostSaveAction };
export type PostSaveResponse = { post: AdminPost; draft: PostDraft; savedAt: string; issues?: PostIssue[] };
export type RevisionDTO = { id: string; kind: string; title: string; createdAt: string; words: number };
export type RevisionListResponse = { revisions: RevisionDTO[] };
export type RevisionResponse = { revision: RevisionDTO & { markdown: string; meta: Partial<PostDraft> | null } };

/* ---- integrations:  GET /api/admin/integrations   POST /api/admin/integrations/refresh { name }
 *                     GET /api/admin/anilist/shows ---- */
export type IntegrationName = "github" | "umami" | "anilist";
export type IntegrationStatus = {
  name: IntegrationName;
  /** the server has what it needs (tokens in the environment, a username in settings) */
  configured: boolean;
  /** names of environment variables that are missing, for the setup page */
  missing: string[];
  /** when data was last fetched; null when never */
  fetchedAt: string | null;
  /** the last refresh failed and the page is showing an older copy */
  stale: boolean;
  /** one line for the setup page, e.g. "1,075 contributions in the last year" */
  summary: string;
};
export type IntegrationsResponse = { integrations: IntegrationStatus[] };
/** Every show on the AniList list (adult entries never included), for the "hide shows" list. */
export type AnilistShowDTO = { id: number; title: string; year: number | null; format: string; status: "done" | "prog" | "plan" | "paused" | "dropped"; genres: string[] };
export type AnilistShowsResponse = { user: string; shows: AnilistShowDTO[] };

/* ---- overview:  GET /api/admin/overview ---- */
export type OverviewResponse = {
  posts: { published: number; drafts: number; scheduled: number };
  projects: { now: number; before: number };
  media: number;
  integrations: IntegrationStatus[];
};
