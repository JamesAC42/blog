import "server-only";
import { cache } from "react";
import { KV, kvGet, kvSet } from "./kv";
import {
  CopyDocSchema,
  ProjectsDocSchema,
  SettingsSchema,
  resolveCopy,
  type CopyDoc,
  type Project,
  type ProjectsDoc,
  type Settings,
  type SiteCopy,
} from "./schema";

/*
 * Readers are wrapped in React's cache(), so one request reads each document
 * once no matter how many components ask. A stored document that no longer
 * parses is treated as empty rather than breaking the page.
 */

export const getCopyDoc = cache(async (): Promise<CopyDoc> => {
  const row = await kvGet(KV.copy);
  const parsed = CopyDocSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : CopyDocSchema.parse({});
});

/** Site copy with built-in labels applied. */
export const getCopy = cache(async (): Promise<SiteCopy> => resolveCopy(await getCopyDoc()));

export async function saveCopyDoc(input: unknown): Promise<CopyDoc> {
  const doc = CopyDocSchema.parse(input);
  await kvSet(KV.copy, doc);
  return doc;
}

export const getProjectsDoc = cache(async (): Promise<ProjectsDoc> => {
  const row = await kvGet(KV.projects);
  const parsed = ProjectsDocSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : ProjectsDocSchema.parse({});
});

/** Projects the public page shows: visible ones that have a name. */
export const getVisibleProjects = cache(async (): Promise<{ now: Project[]; before: Project[] }> => {
  const doc = await getProjectsDoc();
  const ok = (p: Project) => p.visible && p.name.trim() !== "";
  return { now: doc.now.filter(ok), before: doc.before.filter(ok) };
});

export async function saveProjectsDoc(input: unknown): Promise<ProjectsDoc> {
  const doc = ProjectsDocSchema.parse(input);
  const ids = [...doc.now, ...doc.before].map((p) => p.id);
  if (new Set(ids).size !== ids.length) throw new Error("Two projects share an id");
  await kvSet(KV.projects, doc);
  return doc;
}

export const getSettings = cache(async (): Promise<Settings> => {
  const row = await kvGet(KV.settings);
  const parsed = SettingsSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : SettingsSchema.parse({});
});

export async function saveSettings(input: unknown): Promise<Settings> {
  const doc = SettingsSchema.parse(input);
  await kvSet(KV.settings, doc);
  return doc;
}
