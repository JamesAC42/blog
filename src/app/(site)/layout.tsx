import { SiteShell } from "@/components/site/SiteShell";

/* Every public page: home, the articles index and posts render their own <main> inside. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>;
}
