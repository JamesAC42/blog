import "server-only";

/*
 * The Umami page-view tracker for the public pages. These are the same script
 * and website id the previous site loaded, so counting carries on unbroken at
 * launch. UMAMI_SCRIPT_URL and UMAMI_WEBSITE_ID override them. Only production
 * loads it, so local development never adds visits.
 */
const OLD_SITE_SCRIPT = "https://umami.fukuin.dev/script.js";
const OLD_SITE_ID = "fbc72b8a-e538-45da-817a-f13ba83a2d0e";

export function tracker(): { src: string; id: string } | null {
  if (process.env.NODE_ENV !== "production") return null;
  const raw = (process.env.UMAMI_SCRIPT_URL ?? OLD_SITE_SCRIPT).trim();
  const id = (process.env.UMAMI_WEBSITE_ID || OLD_SITE_ID).trim();
  // UMAMI_SCRIPT_URL="" (or "off") switches tracking off.
  if (!raw || raw === "off" || !/^https:\/\//i.test(raw) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { src: raw, id };
}
