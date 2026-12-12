"use client";
/*
 * Small client wrappers: each renders its section's root element around the
 * server-rendered markup and starts the matching module in src/client/.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { init as initActivity } from "@/client/activity";
import { init as initShelf, type ShelfClient } from "@/client/shelf";
import { init as initTelemetry, type TelemetryClient } from "@/client/telemetry";
import type { ActivityData } from "@/lib/integrations/github-data";

function useInit<T>(init: (root: HTMLDivElement, data: T) => () => void, data: T) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    return init(root, data);
  }, [init, data]);
  return ref;
}

export function ActivityMount({ data, children }: { data: ActivityData; children: ReactNode }) {
  const ref = useInit(initActivity, data);
  return (
    <div className="gx-act" ref={ref}>
      {children}
    </div>
  );
}

export function TelemetryMount({ data, children }: { data: TelemetryClient; children: ReactNode }) {
  const ref = useInit(initTelemetry, data);
  return (
    <div className="tx-tel" ref={ref}>
      {children}
    </div>
  );
}

export function ShelfMount({ data, children }: { data: ShelfClient; children: ReactNode }) {
  const ref = useInit(initShelf, data);
  return (
    <div className="wx" ref={ref}>
      {children}
    </div>
  );
}
