import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { buildInfo } from "@/admin/server/build";
import { barcode } from "@/admin/dom";
import { getAdminSession } from "@/lib/auth-server";
import { getCopy } from "@/lib/content/site";
import LoginForm from "./LoginForm";
import "@/styles/admin.css";

export const metadata: Metadata = { title: "sign in", robots: { index: false, follow: false } };

/** Only same-site admin paths are allowed as the place to go after signing in. */
function safeNext(v: string | string[] | undefined): string {
  const s = Array.isArray(v) ? v[0] : v;
  if (!s || !/^\/admin(?:[/?#]|$)/.test(s) || s.includes("\\") || s.startsWith("//")) return "/admin";
  return s;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = safeNext((await searchParams).next);
  if (await getAdminSession()) redirect(next);
  const { text } = await getCopy();
  const { lot } = buildInfo();
  return <LoginForm badge={text.badge} lot={lot} bars={barcode(lot)} next={next} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || ""} />;
}
