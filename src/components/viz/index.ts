/*
 * The three home-page sections fed by other services. Each has a loader, which
 * returns null when the section is switched off, not set up, or has no data
 * (the section then does not render), and a server component that draws it.
 *
 * TEMPORARY STUBS: replaced by the real modules.
 */
import type { SiteCopy } from "@/lib/content/schema";

export type ActivityData = { total: number };
export type WatchingData = { user: string };
export type TelemetryData = { online: number };

export async function loadActivity(): Promise<ActivityData | null> {
  return null;
}
export async function loadWatching(): Promise<WatchingData | null> {
  return null;
}
export async function loadTelemetry(): Promise<TelemetryData | null> {
  return null;
}

type SectionProps<T> = { data: T; copy: SiteCopy };
export function ActivitySection(_props: SectionProps<ActivityData>): React.ReactNode {
  return null;
}
export function WatchingSection(_props: SectionProps<WatchingData>): React.ReactNode {
  return null;
}
export function TelemetrySection(_props: SectionProps<TelemetryData>): React.ReactNode {
  return null;
}
