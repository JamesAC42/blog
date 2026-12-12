import { describe, expect, it } from "vitest";
import { cleanPath, countriesOf, hoursOf, languagesOf, onlineOf, pagesOf, pairOf, referrersOf, siteName, viewsBySlug } from "../src/lib/integrations/umami-data";

describe("viewsBySlug", () => {
  it("counts /articles/<slug> and the old /blog/<slug> together", () => {
    expect(
      viewsBySlug([
        { x: "/articles/hello-world", y: 10 },
        { x: "/blog/hello-world", y: 5 },
        { x: "/articles/hello-world/?ref=x", y: 2 },
        { x: "https://example.com/blog/other#top", y: 3 },
        { x: "/articles/caf%C3%A9", y: 1 },
        { x: "/articles", y: 99 },
        { x: "/", y: 50 },
        { x: "/articles/a/b", y: 4 },
        { x: null, y: 4 },
      ]),
    ).toEqual({ "hello-world": 17, other: 3, café: 1 });
  });
});

describe("summary values", () => {
  it("reads both the old { value } and the new plain-number shapes", () => {
    expect(pairOf({ visits: { value: 12 }, pageviews: 30 })).toEqual({ visits: 12, pageviews: 30 });
    expect(pairOf({ visitors: 4, pageviews: { value: 9 } })).toEqual({ visits: 4, pageviews: 9 });
    expect(onlineOf({ visitors: 3 })).toBe(3);
    expect(onlineOf({ x: 2 })).toBe(2);
    expect(onlineOf([{ x: 1 }])).toBe(1);
    expect(onlineOf(null)).toBe(0);
  });
});

describe("lists", () => {
  it("hours of day from an hourly UTC series", () => {
    const h = hoursOf({ sessions: [{ x: "2026-12-01 05:00:00", y: 2 }, { x: "2026-12-02 05:00:00", y: 1 }, { x: "2026-12-02T23:00:00Z", y: 4 }] });
    expect(h[5]).toBe(3);
    expect(h[23]).toBe(4);
    expect(h.reduce((a, b) => a + b)).toBe(7);
  });
  it("countries, languages, referrers and pages", () => {
    expect(countriesOf([{ x: "US", y: 3 }, { x: "cn", y: 5 }, { x: "(unknown)", y: 9 }])).toEqual([{ code: "cn", n: 5 }, { code: "us", n: 3 }]);
    expect(languagesOf([{ x: "en-US", y: 3 }, { x: "en", y: 2 }, { x: "ko-KR", y: 1 }])).toEqual([{ code: "en", n: 5 }, { code: "ko", n: 1 }]);
    expect(siteName("www.google.com")).toBe("google");
    expect(siteName("news.ycombinator.com")).toBe("ycombinator");
    expect(siteName("bbc.co.uk")).toBe("bbc");
    expect(referrersOf([{ x: "google.com", y: 1 }, { x: "www.google.co.uk", y: 1 }, { x: "github.com", y: 1 }], null)).toEqual([{ name: "google", n: 2 }, { name: "github", n: 1 }]);
    expect(pagesOf([{ x: "/a/", y: 1 }, { x: "/a?x", y: 2 }, { x: "/", y: 1 }])).toEqual([{ path: "/a", n: 3 }, { path: "/", n: 1 }]);
    expect(cleanPath("https://x.dev/p/q/")).toBe("/p/q");
  });
});
