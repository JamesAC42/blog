import { promises as fs } from "fs";
import path from "path";
import { localMediaPath, usesLocalStorage } from "@/lib/storage";

/*
 * Serves uploads kept on local disk (content/media). Local development only:
 * in production uploads live in object storage and this route answers 404.
 */

const TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

export async function GET(_request: Request, ctx: { params: Promise<{ key: string[] }> }) {
  if (!usesLocalStorage()) return new Response("Not found", { status: 404 });
  const { key } = await ctx.params;
  const type = TYPES[path.extname(key[key.length - 1] ?? "").toLowerCase()];
  if (!type) return new Response("Not found", { status: 404 });
  try {
    const body = await fs.readFile(localMediaPath(key.join("/")));
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
