/* The editor's calls to /api/admin. */
import type {
  ApiError,
  MediaListResponse,
  MediaUploadResponse,
  PostCreateResponse,
  PostResponse,
  PostSaveAction,
  PostSaveResponse,
  RevisionListResponse,
  RevisionResponse,
  SettingsResponse,
} from "@/lib/admin/api-types";
import type { PostDraft } from "@/lib/content/schema";

/** A request that reached the server and was refused. Network failures stay plain TypeErrors. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public body: ApiError,
  ) {
    super(body.error || `HTTP ${status}`);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init, headers: { accept: "application/json", ...(init?.body && typeof init.body === "string" ? { "content-type": "application/json" } : {}), ...init?.headers } });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = body && typeof body === "object" && "error" in body ? (body as ApiError) : { error: res.statusText || `HTTP ${res.status}` };
    throw new HttpError(res.status, err);
  }
  return body as T;
}

export const getPost = (id: string) => call<PostResponse>(`/api/admin/posts/${encodeURIComponent(id)}`);
export const createPost = (draft: PostDraft) => call<PostCreateResponse>("/api/admin/posts", { method: "POST", body: JSON.stringify({ draft }) });
export const savePost = (id: string, draft: PostDraft, action: PostSaveAction, keepalive = false) =>
  call<PostSaveResponse>(`/api/admin/posts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ draft, action }), keepalive });
export const listRevisions = (id: string) => call<RevisionListResponse>(`/api/admin/posts/${encodeURIComponent(id)}/revisions`);
export const getRevision = (id: string, rid: string) => call<RevisionResponse>(`/api/admin/posts/${encodeURIComponent(id)}/revisions/${encodeURIComponent(rid)}`);
export const getSettings = () => call<SettingsResponse>("/api/admin/settings");
export const listMedia = () => call<MediaListResponse>("/api/admin/media");
export function uploadMedia(file: File, dims: { width: number; height: number } | null) {
  const fd = new FormData();
  fd.append("file", file, file.name || "pasted.png");
  fd.append("alt", "");
  if (dims) {
    fd.append("width", String(dims.width));
    fd.append("height", String(dims.height));
  }
  return call<MediaUploadResponse>("/api/admin/media", { method: "POST", body: fd });
}
