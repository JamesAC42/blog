import { SiteShell } from "@/components/site/SiteShell";
import { tracker } from "@/lib/integrations/tracker";

/* Every public page: home, the articles index and posts render their own <main> inside. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const t = tracker();
  return (
    <SiteShell>
      {children}
      {/* Page-view counting (Umami). Public pages only: the admin is never counted. */}
      {t && <script defer src={t.src} data-website-id={t.id} />}
    </SiteShell>
  );
}
