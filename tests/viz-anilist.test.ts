import { describe, expect, it } from "vitest";
import { adminShows, normaliseAnilist, toWatching, type GqlAnilist, type GqlEntry } from "../src/lib/integrations/anilist-data";

const media = (id: number, o: Partial<GqlEntry["media"]> = {}): GqlEntry["media"] => ({
  id,
  title: { english: `Show ${id}`, romaji: `Shou ${id}` },
  siteUrl: `https://anilist.co/anime/${id}`,
  format: "TV",
  episodes: 12,
  duration: 24,
  startDate: { year: 2010 + (id % 5) },
  genres: ["Comedy"],
  isAdult: false,
  coverImage: { color: "#123456" },
  studios: { nodes: [{ name: "Studio A" }, { name: "Studio B" }] },
  ...o,
});
const entry = (status: string, m: GqlEntry["media"], o: Partial<GqlEntry> = {}): GqlEntry => ({ status, score: 0, progress: 0, updatedAt: 0, completedAt: null, media: m, ...o });

const answer: GqlAnilist = {
  data: {
    User: { name: "someone", favourites: { anime: { nodes: [{ id: 3 }, { id: 1 }] } } },
    MediaListCollection: {
      lists: [
        {
          isCustomList: false,
          entries: [
            entry("COMPLETED", media(1), { score: 9, progress: 12, completedAt: { year: 2019, month: 3 }, updatedAt: 1_576_400_000 }),
            entry("COMPLETED", media(2, { genres: ["Comedy", "Ecchi"] }), { score: 7, progress: 12 }),
            entry("COMPLETED", media(99, { isAdult: true, genres: ["Hentai"] }), { score: 10, progress: 2 }),
          ],
        },
        { isCustomList: true, entries: [entry("COMPLETED", media(50))] },
        {
          isCustomList: false,
          entries: [
            entry("CURRENT", media(3, { title: { romaji: "Only Romaji" } }), { progress: 6, updatedAt: 1_580_000_000 }),
            entry("PAUSED", media(4, { episodes: null }), { progress: 2 }),
            entry("PLANNING", media(5, { startDate: null, seasonYear: 2001 })),
            entry("PLANNING", media(6, { startDate: null, seasonYear: null })),
            entry("DROPPED", media(7)),
            entry("CURRENT", media(1)), // the same show twice: first one wins
          ],
        },
      ],
    },
  },
};

describe("normaliseAnilist", () => {
  const list = normaliseAnilist(answer)!;
  it("drops adult entries and custom lists, keeps each show once", () => {
    expect(list.shows.map((s) => s.id).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(JSON.stringify(list)).not.toContain("Hentai");
    expect(JSON.stringify(adminShows(list))).not.toContain('"id":99');
  });
  it("maps fields as the mockup's builder did", () => {
    const s1 = list.shows.find((s) => s.id === 1)!;
    expect(s1).toMatchObject({ t: "Show 1", f: "tv", e: 12, d: 24, p: 12, s: "done", sc: 9, st: "Studio A", fav: 2, done: "2019-03-01", upd: "2019-12-15", c: "#123456" });
    expect(list.shows.find((s) => s.id === 3)).toMatchObject({ t: "Only Romaji", s: "prog", fav: 1 });
    expect(list.shows.find((s) => s.id === 4)).toMatchObject({ s: "paused", e: null });
    expect(list.shows.find((s) => s.id === 5)!.y).toBe(2001);
    expect(list.shows.find((s) => s.id === 6)!.y).toBeNull();
    expect(list.user).toBe("someone");
    expect(list.url).toBe("https://anilist.co/user/someone/animelist");
  });
  it("sorts by year, then title", () => {
    const ys = list.shows.map((s) => s.y || 0);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  });
  it("answers null without a list", () => {
    expect(normaliseAnilist({ errors: [{ message: "x" }] })).toBeNull();
  });
});

describe("toWatching (owner's filters)", () => {
  const list = normaliseAnilist(answer)!;
  const all = { plan: true, hidden: [], hideGenres: [] };
  it("puts finished, in progress (incl. paused) and planned shows with a year on the shelf", () => {
    const w = toWatching(list, all)!;
    expect(w.counts).toEqual({ done: 2, prog: 2, plan: 1 });
    expect(w.dots).toHaveLength(5); // dropped and year-less shows stay off
    expect(w.episodes).toBe(32);
    expect(w.days).toBe(((32 * 24) / 1440).toFixed(1));
    expect(w.mean).toBe(8);
    expect(w.y0).toBe(2001);
    // stacks: finished before in progress before planned, finished by score
    const y2011 = w.dots.filter((d) => d.y === 2011);
    expect(y2011.map((d) => d.t)).toEqual(["Show 1"]);
    expect(w.favs.map((i) => w.dots[i].t)).toEqual(["Only Romaji", "Show 1"]);
    expect(w.updates.map((u) => w.dots[u.i].t)).toEqual(["Only Romaji", "Show 1"]);
    expect(w.updated).toBe(w.updates[0].upd);
  });
  it("plan: false removes planned shows and their totals", () => {
    const w = toWatching(list, { ...all, plan: false })!;
    expect(w.counts.plan).toBe(0);
    expect(w.dots.some((d) => d.k === "plan")).toBe(false);
    expect(w.plan).toBe(false);
  });
  it("hidden removes shows; totals follow", () => {
    const w = toWatching(list, { ...all, hidden: [1] })!;
    expect(w.dots.some((d) => d.t === "Show 1")).toBe(false);
    expect(w.counts.done).toBe(1);
    expect(w.mean).toBe(7);
  });
  it("hideGenres removes genres from the list, not the shows", () => {
    const w = toWatching(list, { ...all, hideGenres: ["ecchi"] })!;
    expect(w.genres.map((g) => g.name)).toEqual(["Comedy"]);
    expect(w.dots).toHaveLength(5);
    expect(w.dots.every((d) => !d.g.includes("Ecchi"))).toBe(true);
    expect(toWatching(list, all)!.genres.map((g) => g.name)).toContain("Ecchi");
  });
  it("answers null when nothing is left", () => {
    expect(toWatching(list, { ...all, hidden: [1, 2, 3, 4, 5, 6, 7] })).toBeNull();
  });
});
