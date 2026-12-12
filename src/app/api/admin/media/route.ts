import { z } from "zod";
import { fail, guard, ok } from "@/admin/server/http";
import { MAX_BYTES, sniffImage, storageState, toDTO, usageMap } from "@/admin/server/media";
import type { MediaListResponse, MediaUploadResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { makeKey, uploadObject } from "@/lib/storage";

/*
 * GET  -> { assets (newest first, with usedBy), storage, missing }
 * POST multipart: file, optional alt, width, height (measured in the browser)
 */

export const runtime = "nodejs";

const Meta = z.object({
  alt: z.string().trim().max(300).default(""),
  width: z.coerce.number().int().positive().max(100000).optional(),
  height: z.coerce.number().int().positive().max(100000).optional(),
});

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("media GET", async () => {
    const [rows, uses] = await Promise.all([prisma.mediaAsset.findMany({ orderBy: { createdAt: "desc" } }), usageMap()]);
    const st = storageState();
    return ok<MediaListResponse & { missing: string[] }>({ assets: rows.map((r) => toDTO(r, uses.get(r.url) ?? [])), storage: st.storage, missing: st.missing });
  });
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("media POST", async () => {
    const st = storageState();
    if (st.storage === "not-configured") return fail(`uploads are off: the server is missing ${st.missing.join(", ")}`, 503, { missing: st.missing });
    const len = Number(request.headers.get("content-length") || 0);
    if (len > MAX_BYTES + 64 * 1024) return fail("the file is larger than 10 MB", 413);
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail("send the image as multipart form data", 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return fail("no file in the upload", 400);
    if (file.size > MAX_BYTES) return fail("the file is larger than 10 MB", 413);
    if (file.size === 0) return fail("the file is empty", 400);
    const meta = Meta.safeParse({
      alt: form.get("alt") ?? undefined,
      width: form.get("width") || undefined,
      height: form.get("height") || undefined,
    });
    if (!meta.success) return fail("width, height or alt text is not valid", 400);
    const buf = Buffer.from(await file.arrayBuffer());
    const kind = sniffImage(buf.subarray(0, 32));
    if (!kind) return fail("only png, jpeg, webp, gif or avif images", 415);
    const base = (file.name || "image").replace(/[\\/]/g, "_").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 120) || "image";
    const name = base.replace(/\.[a-z0-9]{1,5}$/i, "") + "." + kind.ext;
    const { url, key } = await uploadObject(makeKey("media", name), buf, kind.mime);
    const row = await prisma.mediaAsset.create({
      data: { key, url, name, mime: kind.mime, size: buf.length, width: meta.data.width ?? null, height: meta.data.height ?? null, alt: meta.data.alt },
    });
    return ok<MediaUploadResponse>({ asset: toDTO(row) }, 201);
  });
}
