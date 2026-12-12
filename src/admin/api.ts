/*
 * fetch() wrapper for /api/admin. Every failure becomes an ApiFailure with a
 * short message the admin can show as is.
 */

export class ApiFailure extends Error {
  status: number;
  body: Record<string, unknown> | null;
  constructor(message: string, status: number, body: Record<string, unknown> | null) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** Fired when a request comes back 401: the session ended. */
export const SIGNED_OUT_EVENT = "admin:signedout";

function issueText(issues: unknown): string {
  if (!Array.isArray(issues) || !issues.length) return "";
  const first = issues[0] as { path?: unknown[]; message?: string };
  const where = Array.isArray(first.path) && first.path.length ? first.path.join(".") + ": " : "";
  return where + (first.message || "");
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const opts: RequestInit = { credentials: "same-origin", cache: "no-store", ...rest };
  if (json !== undefined) {
    opts.body = JSON.stringify(json);
    opts.headers = { "Content-Type": "application/json", ...(rest.headers || {}) };
  }
  let res: Response;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new ApiFailure("no connection to the server", 0, null);
  }
  let body: Record<string, unknown> | null = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = null;
    }
  }
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new CustomEvent(SIGNED_OUT_EVENT));
    const msg = (body && typeof body.error === "string" ? body.error : "") || `request failed (${res.status})`;
    const detail = body ? issueText(body.issues) : "";
    throw new ApiFailure(detail ? `${msg} · ${detail}` : msg, res.status, body);
  }
  return body as T;
}

export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Saves a whole document, one request at a time; while one is in flight only
 * the latest pending value is kept, so the server always ends with the newest.
 */
export function saver<T>(send: (value: T) => Promise<void>, onError: (e: unknown) => void, onIdle?: () => void) {
  let pending: { value: T } | null = null;
  let running = false;
  let failed = false;
  async function pump() {
    if (running) return;
    running = true;
    while (pending) {
      const { value } = pending;
      pending = null;
      try {
        await send(value);
        failed = false;
      } catch (e) {
        failed = true;
        if (!pending) pending = { value };
        onError(e);
        break;
      }
    }
    running = false;
    if (!pending && onIdle) onIdle();
  }
  return {
    save(value: T) {
      pending = { value };
      void pump();
    },
    retry() {
      void pump();
    },
    /** something has not reached the server yet */
    busy: () => running || !!pending,
    failed: () => failed,
  };
}
