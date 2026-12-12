"use client";

import { memo, useEffect, useRef } from "react";
import type { AdminBoot } from "./context";
import { initAdmin } from "./app";
import { shellHTML, type AdminRoute } from "./shell";

type Props = { boot: AdminBoot; name: string; badge: string; route: AdminRoute };

/*
 * Mounts the admin: the server renders the shell markup (same string here, so
 * hydration matches) and the vanilla app takes over the DOM inside #ad-root.
 * React never re-renders the inside (the props never change).
 */
function AdminApp({ boot, name, badge, route }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    return initAdmin(root, boot);
  }, [boot]);
  return (
    <main id="admin">
      <div
        className="ad-shell"
        id="ad-root"
        data-route={route}
        ref={ref}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: shellHTML({ name, badge, lot: boot.lot, built: boot.built }) }}
      />
    </main>
  );
}

export default memo(AdminApp, () => true);
