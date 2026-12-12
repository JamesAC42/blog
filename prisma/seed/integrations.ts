import { readFileSync } from "fs";
import path from "path";
import type { Prisma, PrismaClient } from "@prisma/client";

/*
 * Example data for the home-page sections that read other services (GitHub
 * activity, Umami telemetry, AniList), written into the same cache rows the
 * live fetchers use, so the sections render locally without tokens or network.
 * Local development only, like everything under prisma/seed.
 *
 * The rows are dated a day back: older than their time to live, so the site
 * tries a refresh, which fails or is not configured locally, and the cache
 * hands back this copy.
 */

/* GitHub: the mockup's year of commits (index.html 6051-6062), 1,075 commits across 12 repositories */
const REPOS = ["nasfaqv2", "hanbok", "negi", "scraple", "carousel-generator", "nasfaq", "recipebook", "kirakissu", "blog", "studyos", "gymplan", "slide2note"];
const C = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1,0,9,0,0,0,0,0,0,2,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,4,6,1,0,3,2,0,5,6,4,0,0,0,1,3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,3,0,3,9,2,0,0,1,2,0,1,2,0,0,1,0,2,0,1,3,2,1,0,0,0,0,1,2,1,0,1,0,0,1,1,0,1,0,2,0,0,3,3,0,2,23,7,2,1,2,1,0,0,0,0,0,3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,23,0,0,0,0,0,0,0,0,8,8,3,0,0,0,0,0,2,50,0,0,0,0,0,0,0,0,1,3,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,0,0,0,0,0,0,2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2,0,0,0,0,0,0,0,0,0,0,0,0,12,0,0,3,24,15,2,17,19,33,21,18,8,7,9,16,12,32,8,1,5,17,7,0,0,0,0,0,0,4,0,0,0,0,0,0,0,0,5,21,32,9,47,0,0,6,45,18,27,31,30,15,5,13,3,21,23,79,6,29,0,0,0,1,0,4,4,1,0,1,1,0,14,10,4,0,0,3,1,6,7,18];
const T = "---------------1----b-6------7-----1---------------------a03-33-333---33-------------------1-------1-000--00-00--0-0-0000----000-0--00-0-0--00-0000000-----1-------------------------------2--------222-----22--------22-----------------------------------9-------9--------------0------------1--00000000000101111111------0--------00000--000000010800000---1-111-14-114--40101";
const START = Date.UTC(2025, 11, 7);

function activity() {
  const repos = REPOS.map((name) => ({ name, private: false, days: {} as Record<string, number> }));
  C.forEach((n, i) => {
    const r = parseInt(T.charAt(i), 36);
    if (!n || Number.isNaN(r)) return;
    repos[r].days[new Date(START + i * 864e5).toISOString().slice(0, 10)] = n;
  });
  return { user: "JamesAC42", start: new Date(START).toISOString().slice(0, 10), counts: C, repos };
}

/* Umami: the numbers in the mockup's telemetry section (index.html 3807-3884) */
const TELEMETRY = {
  day: { visits: 0, pageviews: 0 },
  week: { visits: 2, pageviews: 3 },
  month: { visits: 35, pageviews: 36 },
  all: { visits: 1307, pageviews: 1732 },
  avgVisit: 42,
  hours: [1, 2, 3, 4, 5, 7, 4, 2, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1],
  countries: [{ code: "us", n: 23 }, { code: "cn", n: 4 }, { code: "iq", n: 2 }, { code: "sg", n: 2 }, { code: "kr", n: 1 }],
  languages: [{ code: "en", n: 33 }, { code: "ko", n: 1 }, { code: "zh", n: 1 }],
  referrers: [{ name: "google", n: 2 }],
  pages: [{ path: "/", n: 21 }, { path: "/writing/deploy-key", n: 9 }, { path: "/work", n: 4 }],
};

/* view counts beside posts: the mockup's sample posts (index.html 4577-4602) */
const VIEWS: Record<string, number> = {
  "Advent of Code 2026, week one": 214,
  "A deploy key that can only say two words": 386,
  "112 to 8,261 requests a second on one core": 472,
  "A market price nobody can reverse-engineer": 198,
  "Moving media from S3 to R2 without breaking old links": 241,
  "Rebuilding everything after the server got hacked": 655,
  "Solving a 5×5 Scrabble board with a trie and a clock": 167,
  "Deploys that check their own pulse and roll back": 133,
  "Pinning a grammar mistake to its exact characters": 92,
  "Taste without a model: learning what I like from play counts": 310,
  "Advent of Code 2025, looking back": 147,
  "What six language models do on an imageboard": 528,
};
function aocViews(title: string): number | null {
  const m = /^Advent of Code (\d{4}), day (\d+)$/.exec(title);
  if (!m) return null;
  const seed = m[1] === "2026" ? 96 : 180, d = +m[2];
  return Math.round(seed / (1 + d * 0.22) + ((d * 37) % 11));
}

export async function seedIntegrations(prisma: PrismaClient): Promise<void> {
  const fetchedAt = new Date(Date.now() - 864e5).toISOString();
  const anilist = JSON.parse(readFileSync(path.join(__dirname, "anilist.json"), "utf8"));

  const posts = await prisma.blogPost.findMany({ where: { status: "PUBLISHED" }, select: { slug: true, title: true } });
  const views: Record<string, number> = {};
  for (const p of posts) {
    const v = VIEWS[p.title] ?? aocViews(p.title);
    if (v !== null && v !== undefined) views[p.slug] = v;
  }

  const rows: Record<string, unknown> = {
    github: activity(),
    anilist,
    umami: TELEMETRY,
    "umami-online": 1,
    "umami-views": views,
  };
  for (const [name, data] of Object.entries(rows)) {
    const key = `v2.cache.${name}`;
    const value = { data, fetchedAt } as Prisma.InputJsonValue;
    await prisma.settingsKV.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}
