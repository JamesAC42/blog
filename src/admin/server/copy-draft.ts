import "server-only";
import { kvDelete, kvGet, kvSet } from "@/lib/content/kv";
import { CopyDocSchema, type CopyDoc } from "@/lib/content/schema";

/*
 * Site copy saved as a draft from the admin ("save draft"): kept on the
 * server, never read by the public pages, cleared when the copy is published.
 */
const KEY = "v2.copy-draft";

export async function getCopyDraft(): Promise<{ draft: CopyDoc; updatedAt: Date } | null> {
  const row = await kvGet(KEY);
  if (!row) return null;
  const parsed = CopyDocSchema.safeParse(row.value);
  return parsed.success ? { draft: parsed.data, updatedAt: row.updatedAt } : null;
}

export async function saveCopyDraft(doc: CopyDoc | null): Promise<Date | null> {
  if (!doc) {
    await kvDelete(KEY);
    return null;
  }
  return kvSet(KEY, doc);
}
