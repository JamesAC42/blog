import type { AdminPost, IntegrationStatus, MediaListResponse, OverviewResponse } from "@/lib/admin/api-types";
import type { CopyDoc, ProjectsDoc, Settings } from "@/lib/content/schema";
import type { AdminRoute } from "./shell";

/** What the server page hands to the client app. */
export type AdminBoot = {
  username: string;
  copy: CopyDoc;
  /** saved but not published copy, or null */
  copyDraft: CopyDoc | null;
  projects: ProjectsDoc;
  settings: Settings;
  lot: string;
  built: string;
};

/** Data loaded in the browser. null = not loaded yet; "error" = the request failed. */
export type Loaded<T> = T | null | "error";

export type AdminState = {
  boot: AdminBoot;
  posts: Loaded<AdminPost[]>;
  media: Loaded<MediaListResponse>;
  integrations: Loaded<IntegrationStatus[]>;
  overview: Loaded<OverviewResponse>;
};

export type Ctx = {
  root: HTMLElement;
  /** aborts every listener the app added */
  signal: AbortSignal;
  S: AdminState;
  $<T extends Element = HTMLElement>(sel: string, c?: ParentNode): T | null;
  $$<T extends Element = HTMLElement>(sel: string, c?: ParentNode): T[];
  motion(): boolean;
  say(msg: string): void;
  toast(msg: string): void;
  navigate(path: string): void;
  route(): AdminRoute;
  /** forget a rendered panel so it is drawn again the next time it is shown (now, if it is showing) */
  invalidate(route: AdminRoute): void;
  /** load (or reload) data from the API, then redraw the panels that use it */
  load(what: "posts" | "media" | "integrations" | "overview"): Promise<void>;
  /** published copy changed: update the names in the shell */
  bindNames(): void;
  /** a timer that is cleared when the app is torn down */
  later(fn: () => void, ms: number): number;
};

/** One admin page: renders into its panel and handles delegated events. Handlers return true when they consumed the event. */
export type Page = {
  render(): void;
  click?(e: MouseEvent, t: Element): boolean | void;
  input?(e: Event, t: Element): boolean | void;
  change?(e: Event, t: Element): boolean | void;
  keydown?(e: KeyboardEvent, t: Element): boolean | void;
  focusin?(e: FocusEvent, t: Element): void;
  focusout?(e: FocusEvent, t: Element): void;
  /** true while something on the page has not been saved */
  dirty?(): boolean;
  /** Escape pressed with nothing else to close; true if the page handled it */
  escape?(): boolean;
  /** move focus to a named target (from the overview checklist) */
  focus?(key: string): void;
  destroy?(): void;
};
