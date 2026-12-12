import { NextResponse } from "next/server";
import { clearedSessionCookie, sameOrigin } from "@/lib/auth-server";

/* POST -> 204, clears the session cookie. */
export async function POST(request: Request) {
  if (!(await sameOrigin(request))) return NextResponse.json({ error: "cross-site request refused" }, { status: 403 });
  const res = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  res.cookies.set(clearedSessionCookie());
  return res;
}
