import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-server";
import { deletePost, getAdminPost, savePost } from "@/lib/content/posts-admin";
import { PostDraftSchema } from "@/lib/content/schema";
import type { PostResponse, PostSaveResponse } from "@/lib/admin/api-types";

type Ctx = { params: Promise<{ id: string }> };
const IdSchema = z.uuid();
const notFound = () => NextResponse.json({ error: "post not found" }, { status: 404 });

export async function GET(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!IdSchema.safeParse(id).success) return notFound();
  const found = await getAdminPost(id);
  if (!found) return notFound();
  return NextResponse.json(found satisfies PostResponse);
}

const SaveSchema = z
  .object({
    draft: PostDraftSchema,
    action: z.enum(["autosave", "save", "publish", "schedule", "unpublish"]),
  })
  .strict();

export async function PUT(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!IdSchema.safeParse(id).success) return notFound();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = SaveSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid request", issues: parsed.error.issues }, { status: 400 });
  const result = await savePost(id, parsed.data.draft, parsed.data.action);
  if (!result.ok) return NextResponse.json({ error: result.error, issues: result.issues }, { status: result.status });
  const { post, draft, savedAt, issues } = result;
  return NextResponse.json({ post, draft, savedAt, issues } satisfies PostSaveResponse);
}

export async function DELETE(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!IdSchema.safeParse(id).success || !(await deletePost(id))) return notFound();
  return NextResponse.json({ ok: true });
}
