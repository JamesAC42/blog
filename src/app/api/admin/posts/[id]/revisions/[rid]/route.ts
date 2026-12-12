import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-server";
import { getRevision } from "@/lib/content/posts-admin";
import type { RevisionResponse } from "@/lib/admin/api-types";

type Ctx = { params: Promise<{ id: string; rid: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id, rid } = await ctx.params;
  const ok = z.uuid().safeParse(id).success && z.uuid().safeParse(rid).success;
  const revision = ok ? await getRevision(id, rid) : null;
  if (!revision) return NextResponse.json({ error: "revision not found" }, { status: 404 });
  return NextResponse.json({ revision } satisfies RevisionResponse);
}
