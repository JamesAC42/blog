import { NextResponse } from "next/server";
import type { MeResponse } from "@/lib/admin/api-types";
import { getAdminSession } from "@/lib/auth-server";

/* GET -> { username } or 401. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ username: session.sub } satisfies MeResponse, { headers: { "Cache-Control": "no-store" } });
}
