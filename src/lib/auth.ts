import { SignJWT, jwtVerify } from "jose";

/*
 * Admin sessions: one admin (ADMIN_USERNAME / ADMIN_PASSWORD_HASH), a signed
 * JWT in an httpOnly cookie. This file has no Node-only imports so the proxy
 * can use it; the cookie-reading helpers live in auth-server.ts.
 */

export const AUTH_COOKIE = "admin_token";
export const SESSION_DAYS = 7;

export type AdminSession = { sub: string };

let warnedShortSecret = false;

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  if (secret.length < 32 && !warnedShortSecret) {
    warnedShortSecret = true;
    console.warn("[auth] JWT_SECRET is shorter than 32 characters; use a longer random value");
  }
  return new TextEncoder().encode(secret);
}

export async function signAdminJwt(username: string): Promise<string> {
  return await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(username)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getJwtSecret());
}

export async function verifyAdminJwt(token: string): Promise<AdminSession | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (payload.role !== "admin" || typeof payload.sub !== "string") return null;
    return { sub: payload.sub };
  } catch {
    return null;
  }
}

/** Cloudflare Turnstile check for the sign-in form. */
export async function verifyTurnstile(token: string, ip?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return false;
  try {
    const formData = new FormData();
    formData.append("secret", secret);
    formData.append("response", token);
    if (ip) formData.append("remoteip", ip);
    const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await resp.json()) as { success?: boolean };
    return !!data.success;
  } catch {
    return false;
  }
}
