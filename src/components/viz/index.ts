/*
 * The three home-page sections fed by other services. Each has a loader, which
 * returns null when the section is switched off, not set up, or has no data
 * (the section then does not render), and a server component that draws it
 * as a complete <section>.
 */
import "@/styles/activity.css";
import "@/styles/watching.css";
import "@/styles/telemetry.css";
import { getWatching } from "@/lib/integrations/anilist";
import { getActivity } from "@/lib/integrations/github";
import { getTelemetry } from "@/lib/integrations/umami";

export type { ActivityData } from "@/lib/integrations/github-data";
export type { WatchingData } from "@/lib/integrations/anilist-data";
export type { TelemetryData } from "@/lib/integrations/umami-data";
export { ActivitySection } from "./Activity";
export { WatchingSection } from "./Watching";
export { TelemetrySection } from "./Telemetry";

/** Never throws: a broken integration hides its section instead of breaking the page. */
async function safe<T>(name: string, load: () => Promise<T | null>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    console.warn(`[viz] ${name}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

export const loadActivity = () => safe("activity", getActivity);
export const loadWatching = () => safe("watching", getWatching);
export const loadTelemetry = () => safe("telemetry", getTelemetry);
