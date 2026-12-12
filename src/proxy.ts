import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { AUTH_COOKIE, verifyAdminJwt } from "./lib/auth";

/*
 * First gate for the admin: no session, no /admin page and no /api/admin call.
 * This is a convenience (it redirects to the sign-in page early); it is not the
 * only check. Every admin route handler and the admin page verify the session
 * again themselves with requireAdmin() / getAdminSession().
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/admin");
  if (isApi && pathname.startsWith("/api/admin/auth/")) return NextResponse.next();

  const token = request.cookies.get(AUTH_COOKIE)?.value;
  const session = token ? await verifyAdminJwt(token) : null;
  if (session) return NextResponse.next();

  if (isApi) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/api/admin/:path*", "/admin/:path*"],
};
