import { z } from "zod";
import { getCopyDraft, saveCopyDraft } from "@/admin/server/copy-draft";
import { body, fail, guard, ok } from "@/admin/server/http";
import type { CopyResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { COPY_FIELDS, COPY_TOGGLES } from "@/lib/content/copy-fields";
import { kvGet, KV } from "@/lib/content/kv";
import { CopyDocSchema, type CopyDoc } from "@/lib/content/schema";
import { getCopyDoc, saveCopyDoc } from "@/lib/content/site";

/*
 * GET  -> { copy, updatedAt, draft, draftUpdatedAt }
 * PUT  { copy }          publish: replaces the live copy and clears the draft
 * PUT  { draft }         save a draft (not live); { draft: null } discards it
 * Only what was entered is stored: empty strings and unknown keys are dropped.
 */

const PutSchema = z.union([z.object({ copy: CopyDocSchema }).strict(), z.object({ draft: CopyDocSchema.nullable() }).strict()]);

function clean(doc: CopyDoc): CopyDoc | string {
  const text: Record<string, string> = {};
  for (const [k, v] of Object.entries(doc.text)) {
    const f = COPY_FIELDS[k];
    if (!f || v.trim() === "") continue;
    if (f.max && v.length > f.max) return `${f.l} is longer than ${f.max} characters`;
    text[k] = v;
  }
  const toggles: Record<string, boolean> = {};
  for (const k of COPY_TOGGLES) if (typeof doc.toggles[k] === "boolean") toggles[k] = doc.toggles[k];
  const links = doc.links.filter((l) => l.label || l.url);
  return { text, toggles, links };
}

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("copy GET", async () => {
    const [copy, row, draft] = await Promise.all([getCopyDoc(), kvGet(KV.copy), getCopyDraft()]);
    return ok<CopyResponse & { draft: CopyDoc | null; draftUpdatedAt: string | null }>({
      copy,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      draft: draft?.draft ?? null,
      draftUpdatedAt: draft?.updatedAt.toISOString() ?? null,
    });
  });
}

export async function PUT(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("copy PUT", async () => {
    const b = await body(request, PutSchema);
    if ("res" in b) return b.res;
    if ("copy" in b.data) {
      const doc = clean(b.data.copy);
      if (typeof doc === "string") return fail(doc, 400);
      const saved = await saveCopyDoc(doc);
      await saveCopyDraft(null);
      const row = await kvGet(KV.copy);
      return ok<CopyResponse & { draft: null; draftUpdatedAt: null }>({ copy: saved, updatedAt: row?.updatedAt.toISOString() ?? null, draft: null, draftUpdatedAt: null });
    }
    const d = b.data.draft ? clean(b.data.draft) : null;
    if (typeof d === "string") return fail(d, 400);
    const at = await saveCopyDraft(d);
    const [copy, row] = await Promise.all([getCopyDoc(), kvGet(KV.copy)]);
    return ok({ copy, updatedAt: row?.updatedAt.toISOString() ?? null, draft: d, draftUpdatedAt: at?.toISOString() ?? null });
  });
}
