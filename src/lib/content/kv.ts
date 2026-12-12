import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/*
 * JSON documents in SettingsKV. Keys of the redesigned site start with "v2." so
 * they never collide with rows the previous site left behind.
 */
export const KV = {
  copy: "v2.copy",
  projects: "v2.projects",
  settings: "v2.settings",
  cache: (name: string) => `v2.cache.${name}`,
} as const;

export async function kvGet<T = unknown>(key: string): Promise<{ value: T; updatedAt: Date } | null> {
  const row = await prisma.settingsKV.findUnique({ where: { key } });
  return row ? { value: row.value as T, updatedAt: row.updatedAt } : null;
}

export async function kvSet(key: string, value: unknown): Promise<Date> {
  const json = value as Prisma.InputJsonValue;
  const row = await prisma.settingsKV.upsert({
    where: { key },
    create: { key, value: json },
    update: { value: json },
  });
  return row.updatedAt;
}

export async function kvDelete(key: string): Promise<void> {
  await prisma.settingsKV.deleteMany({ where: { key } });
}
