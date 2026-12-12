import "server-only";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, SESSION_DAYS, verifyAdminJwt, type AdminSession } from "./auth";

/** The signed-in admin, or null. For server components and route handlers. */
export async function getAdminSession(): Promise<AdminSession | null> {
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  return token ? await verifyAdminJwt(token) : null;
}

/**
 * Guard for /api/admin route handlers. Checks the session and, for requests
 * that change something, that the request comes from this site (the cookie is
 * SameSite=Lax; this closes the remaining cross-site form cases).
 *
 *   const denied = await requireAdmin(request);
 *   if (denied) return denied;
 */
export async function requireAdmin(request: Request): Promise<NextResponse | null> {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !(await sameOrigin(request))) {
    return NextResponse.json({ error: "cross-site request refused" }, { status: 403 });
  }
  return null;
}

/** True when a state-changing request was sent by a page of this site. */
export async function sameOrigin(request: Request): Promise<boolean> {
  const h = await headers();
  const site = h.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function sessionCookie(token: string) {
  return {
    name: AUTH_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

export function clearedSessionCookie() {
  return { ...sessionCookie(""), maxAge: 0 };
}
