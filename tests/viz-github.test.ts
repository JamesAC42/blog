import { describe, expect, it } from "vitest";
import { contributionDate, nextCursor, parseContributions, toActivity, type GqlContributions, type GqlRepoContributions } from "../src/lib/integrations/github-data";

const repo = (name: string, isPrivate: boolean, nodes: [string, number][], next: string | null = null): GqlRepoContributions => ({
  repository: { nameWithOwner: `someone/${name}`, name, isPrivate },
  contributions: { pageInfo: { hasNextPage: !!next, endCursor: next }, nodes: nodes.map(([occurredAt, commitCount]) => ({ occurredAt, commitCount })) },
});
// the calendar starts on a Wednesday (2026-01-07): the data starts on the Sunday before
const days = ["2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10", "2026-01-11"];
const counts = [3, 0, 5, 2, 1];
const page1: GqlContributions = {
  data: {
    user: {
      contributionsCollection: {
        contributionCalendar: { totalContributions: 11, weeks: [{ contributionDays: days.map((date, i) => ({ date, contributionCount: counts[i] })) }] },
        commitContributionsByRepository: [
          repo("public-a", false, [["2026-01-07T05:00:00Z", 2], ["2026-01-09T05:00:00Z", 1]], "Y3Vyc29yOjEwMA=="),
          repo("secret-x", true, [["2026-01-07T05:00:00Z", 1], ["2026-01-09T05:00:00Z", 2]]),
          repo("secret-y", true, [["2026-01-09T05:00:00Z", 2], ["2026-01-09T15:00:00Z", 2]]),
        ],
      },
    },
  },
};
const page2: GqlContributions = {
  data: { user: { contributionsCollection: { commitContributionsByRepository: [repo("public-a", false, [["2026-01-11T05:00:00Z", 1]])] } } },
};

describe("contributionDate", () => {
  it("reads the local day from GitHub's midnight-in-UTC timestamps", () => {
    expect(contributionDate("2026-03-05T05:00:00Z")).toBe("2026-03-05"); // UTC-5
    expect(contributionDate("2026-03-04T15:00:00Z")).toBe("2026-03-05"); // UTC+9
    expect(contributionDate("nope")).toBeNull();
  });
});

describe("parseContributions + toActivity", () => {
  const raw = parseContributions("someone", [page1, page2])!;
  it("pads the calendar to a Sunday and merges pages", () => {
    expect(nextCursor(page1)).toBe("Y3Vyc29yOjEwMA==");
    expect(nextCursor(page2)).toBeNull();
    expect(raw.start).toBe("2026-01-04");
    expect(raw.counts).toEqual([0, 0, 0, 3, 0, 5, 2, 1]);
    expect(raw.repos.find((r) => r.name === "public-a")!.days).toEqual({ "2026-01-07": 2, "2026-01-09": 1, "2026-01-11": 1 });
  });
  it("folds private repositories into one 'private' entry and never sends their names", () => {
    const a = toActivity(raw, false);
    expect(JSON.stringify(a)).not.toMatch(/secret/);
    expect(a.repos).toContain("private");
    const name = (i: number) => (a.lead[i] >= 0 ? a.repos[a.lead[i]] : null);
    expect(name(3)).toBe("public-a"); // 2 vs 1
    expect(name(5)).toBe("private"); // private 2+2 beats public 1 once folded
    expect(name(6)).toBe("private");
    expect(name(7)).toBe("public-a");
    expect(name(4)).toBeNull();
    expect(a).toMatchObject({ total: 11, active: 4, streak: 3 });
  });
  it("prints private names when the owner allows it", () => {
    const a = toActivity(raw, true);
    expect(a.repos).toEqual(expect.arrayContaining(["secret-y"]));
    expect(a.repos).not.toContain("private");
  });
  it("answers null without a calendar", () => {
    expect(parseContributions("someone", [page2])).toBeNull();
  });
});
