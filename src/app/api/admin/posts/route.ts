import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-server";
import { createDraft, listAdminPosts } from "@/lib/content/posts-admin";
import { PostDraftSchema } from "@/lib/content/schema";
import type { PostCreateResponse, PostListResponse } from "@/lib/admin/api-types";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ posts: await listAdminPosts() } satisfies PostListResponse);
}

const CreateSchema = z.object({ draft: PostDraftSchema.optional() }).strict();

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const text = await request.text();
  let body: unknown = {};
  if (text.trim()) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
    }
  }
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid request", issues: parsed.error.issues }, { status: 400 });
  const { post, draft, issues } = await createDraft(parsed.data.draft);
  return NextResponse.json({ post, draft, issues } satisfies PostCreateResponse, { status: 201 });
}
