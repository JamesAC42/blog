import bcrypt from "bcrypt";
import { NextResponse } from "next/server";
import { z } from "zod";
import { signAdminJwt, verifyTurnstile } from "@/lib/auth";
import { sameOrigin, sessionCookie } from "@/lib/auth-server";

/*
 * POST { username, password, turnstileToken? } -> 204 + session cookie.
 * Every failure answers the same generic text. 5 failed attempts per IP per
 * 15 minutes, then 429. Nothing about credentials is ever logged.
 */

export const runtime = "nodejs";

const LoginSchema = z.object({
  username: z.string().max(200),
  password: z.string().max(500),
  turnstileToken: z.string().max(4096).optional(),
});

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();
/** a valid hash of a random string, so a compare always runs */
const DUMMY_HASH = "$2b$12$Fn5VvQK.0ZfeHt5SE0Ykku7JoN6nHRIOF9mg3o7BgEnCwEDofMwdS";

const GENERIC = "sign-in failed";
const deny = (status = 401) => NextResponse.json({ error: GENERIC }, { status, headers: { "Cache-Control": "no-store" } });

function clientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || "unknown";
}
function recent(ip: string, now: number): number[] {
  const list = (fails.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length) fails.set(ip, list);
  else fails.delete(ip);
  return list;
}
function prune(now: number) {
  if (fails.size < 5000) return;
  for (const ip of [...fails.keys()]) recent(ip, now);
}

export async function POST(request: Request) {
  const now = Date.now();
  prune(now);
  if (!(await sameOrigin(request))) return NextResponse.json({ error: "cross-site request refused" }, { status: 403 });
  const ip = clientIp(request);
  if (recent(ip, now).length >= MAX_FAILS) {
    return NextResponse.json({ error: "too many attempts. try again later" }, { status: 429, headers: { "Retry-After": String(WINDOW_MS / 1000) } });
  }
  const fail = () => {
    fails.set(ip, [...recent(ip, now), now]);
    return deny();
  };

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail();
  }
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) return fail();
  const { username, password, turnstileToken } = parsed.data;

  const isProd = process.env.NODE_ENV === "production";
  if (process.env.TURNSTILE_SECRET_KEY) {
    if (!turnstileToken || !(await verifyTurnstile(turnstileToken, ip === "unknown" ? undefined : ip))) return fail();
  } else if (isProd) {
    console.error("[auth] sign-in refused: the bot check is not configured on the server");
    return deny(503);
  }

  const expectedUser = process.env.ADMIN_USERNAME || "";
  const hash = process.env.ADMIN_PASSWORD_HASH || "";
  if (!expectedUser || !hash) {
    console.error("[auth] sign-in refused: the admin account is not configured on the server");
    await bcrypt.compare(password, DUMMY_HASH).catch(() => false);
    return deny(503);
  }
  // always compare, so the time taken does not tell whether the username was right
  const passOk = await bcrypt.compare(password, hash).catch(() => false);
  const userOk = username.length === expectedUser.length && username === expectedUser;
  if (!(passOk && userOk)) return fail();

  fails.delete(ip);
  const res = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  res.cookies.set(sessionCookie(await signAdminJwt(username)));
  return res;
}
