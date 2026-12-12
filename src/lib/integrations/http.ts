/*
 * The one way the integrations talk to other services: JSON over HTTPS with a
 * timeout and a plain, generic User-Agent (nothing that names the site's owner).
 */

export const USER_AGENT = "personal-site/2 (+server)";
const TIMEOUT_MS = 10_000;

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function fetchJson<T>(url: string, init: { method?: "GET" | "POST"; headers?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) {
    // the host and status only: response bodies can echo tokens or ids back
    throw new HttpError(`${new URL(url).host} answered ${res.status}`, res.status);
  }
  return (await res.json()) as T;
}
