import "server-only";

/*
 * TEMPORARY STUB: replaced by the real Umami client.
 */

/** All-time views per post slug, or null when Umami is not set up or view counts are switched off. */
export async function getPostViews(): Promise<Record<string, number> | null> {
  return null;
}
