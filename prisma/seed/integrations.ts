import type { PrismaClient } from "@prisma/client";

/*
 * Example data for the home-page sections that read other services (GitHub
 * activity, Umami telemetry, AniList), written into the same cache rows the
 * live fetchers use, so the sections render locally without tokens or network.
 * Local development only, like everything under prisma/seed.
 */
export async function seedIntegrations(_prisma: PrismaClient): Promise<void> {
  // filled in with the integrations
}
