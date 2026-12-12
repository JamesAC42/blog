import { z } from "zod";
import { body, fail, guard, ok } from "@/admin/server/http";
import { toDTO, usageMap } from "@/admin/server/media";
import type { MediaUploadResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { deleteObject } from "@/lib/storage";

/*
 * PATCH  { alt }  -> { asset }
 * DELETE          refuses with 409 { usedBy } while the image is used, unless ?force=1
 */

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };
const Id = z.string().uuid();
const Patch = z.object({ alt: z.string().trim().max(300) }).strict();

export async function PATCH(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("media PATCH", async () => {
    const id = Id.safeParse((await ctx.params).id);
    if (!id.success) return fail("no such image", 404);
    const b = await body(request, Patch);
    if ("res" in b) return b.res;
    const row = await prisma.mediaAsset.findUnique({ where: { id: id.data } });
    if (!row) return fail("no such image", 404);
    const next = await prisma.mediaAsset.update({ where: { id: id.data }, data: { alt: b.data.alt } });
    const uses = await usageMap();
    return ok<MediaUploadResponse>({ asset: toDTO(next, uses.get(next.url) ?? []) });
  });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("media DELETE", async () => {
    const id = Id.safeParse((await ctx.params).id);
    if (!id.success) return fail("no such image", 404);
    const row = await prisma.mediaAsset.findUnique({ where: { id: id.data } });
    if (!row) return fail("no such image", 404);
    const force = new URL(request.url).searchParams.get("force") === "1";
    const usedBy = (await usageMap()).get(row.url) ?? [];
    if (usedBy.length && !force) return fail("the image is still used", 409, { usedBy });
    await deleteObject(row.key);
    await prisma.mediaAsset.delete({ where: { id: row.id } });
    return ok({ ok: true });
  });
}
