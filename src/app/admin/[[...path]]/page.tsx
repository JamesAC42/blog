import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import AdminApp from "@/admin/AdminApp";
import type { AdminBoot } from "@/admin/context";
import { buildInfo } from "@/admin/server/build";
import { getCopyDraft } from "@/admin/server/copy-draft";
import { parsePath } from "@/admin/shell";
import { getAdminSession } from "@/lib/auth-server";
import { getCopy, getCopyDoc, getProjectsDoc, getSettings } from "@/lib/content/site";
import "@/styles/admin.css";

export const metadata: Metadata = { title: "admin", robots: { index: false, follow: false } };

export default async function AdminPage({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const pathname = "/admin" + (path.length ? "/" + path.map(encodeURIComponent).join("/") : "");
  const session = await getAdminSession();
  if (!session) redirect("/login?next=" + encodeURIComponent(pathname));
  const where = parsePath(pathname);
  if (!where) notFound();

  const [copyDoc, copy, draft, projects, settings] = await Promise.all([getCopyDoc(), getCopy(), getCopyDraft(), getProjectsDoc(), getSettings()]);
  const boot: AdminBoot = {
    username: session.sub,
    copy: copyDoc,
    copyDraft: draft?.draft ?? null,
    projects,
    settings,
    ...buildInfo(),
  };
  return <AdminApp boot={boot} name={copy.text.name} badge={copy.text.badge} route={where.route} />;
}
