/*
 * Advent of Code star strip markup, shared by the server components and the client modules.
 * Geometry never depends on the readout: stars sit in fixed 12px cells, the readout is a
 * fixed-width box with tabular digits and SVG marks instead of font glyphs.
 */

export const STAR_D = "M8 .5C8.5 5.6 10.4 7.5 15.5 8 10.4 8.5 8.5 10.4 8 15.5 7.5 10.4 5.6 8.5.5 8 5.6 7.5 7.5 5.6 8 .5Z";
export const STAR_H = "M8 15.5C7.5 10.4 5.6 8.5.5 8 5.6 7.5 7.5 5.6 8 .5Z";

/** One configured year, with how far it is unlocked. */
export type AocYear = {
  year: number;
  /** 25 entries: 0, 1 or 2 stars */
  days: number[];
  /** last unlocked day (1-25) */
  today: number;
  /** today's day when the year is running now (December of the current year), else 0 */
  live: number;
};

const pad2 = (n: number) => ("0" + n).slice(-2);

export function starSvg(n: number): string {
  return '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + (n === 2 ? '<path class="full" d="' + STAR_D + '"/>' :
    '<path class="o" d="' + STAR_D + '"/>' + (n === 1 ? '<path class="h" d="' + STAR_H + '"/>' : "")) + "</svg>";
}

/** The readout for one day: "day 07" plus two small stars, or "locked". */
export function readHTML(d: number, stars: number, locked: boolean): string {
  const dd = '<span class="rd-d">day ' + pad2(d) + "</span>";
  if (locked) return dd + '<span class="rd-s rd-l">locked</span>';
  return dd + '<span class="rd-s"><i class="' + (stars >= 1 ? "on" : "") + '">' + starSvg(stars >= 1 ? 2 : 0) + '</i><i class="' + (stars >= 2 ? "on" : "") + '">' + starSvg(stars >= 2 ? 2 : 0) + "</i></span>";
}

export const solvedCount = (y: AocYear) => y.days.filter((n, i) => n > 0 && i < y.today).length;

/** Inner HTML of a strip element (`<div class="aoc mono" data-year>`). countHref turns the count into a link. */
export function stripInnerHTML(y: AocYear, countHref?: string): string {
  const lis = y.days.map((n, i) => {
    const d = i + 1, lock = d > y.today, isToday = y.live === d;
    const lab = "day " + d + ", " + (lock ? "locked" : n === 2 ? "two stars" : n === 1 ? "one star" : "no stars") + (isToday ? ", today" : "");
    return '<li class="' + (lock ? "lock" : "s" + n) + (isToday ? " today" : "") + '" data-d="' + d + '" data-s="' + (lock ? 0 : n) + '" tabindex="' + (i === 0 ? 0 : -1) + '" aria-label="' + lab + '">' + starSvg(lock ? 0 : n) + "</li>";
  }).join("");
  const rest = y.today;
  const count = solvedCount(y) + " of 25";
  return '<span class="aoc-y">' + y.year + '</span><ol class="stars" aria-label="Advent of Code ' + y.year + ' progress, use arrow keys to read each day">' + lis +
    '</ol><span class="aoc-read" aria-hidden="true" data-rest="' + rest + '">' + readHTML(rest, y.days[rest - 1] || 0, false) + '</span><span class="aoc-n muted">' +
    (countHref ? '<a class="ul" href="' + countHref.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '">' + count + ' <span aria-hidden="true">&rarr;</span></a>' : count) + "</span>";
}

/** A whole strip element as HTML (used where the client builds the list). */
export function stripHTML(y: AocYear): string {
  return '<div class="aoc mono" data-year="' + y.year + '">' + stripInnerHTML(y) + "</div>";
}

/** The mini star row inside an articles-index series row. */
export function miniHTML(y: AocYear): string {
  return '<span class="ar-mini" aria-hidden="true">' + y.days.map((n, i) => '<i class="' + (i >= y.today ? "lk" : "s" + n) + '"></i>').join("") + "</span>";
}

/** Day of December in America/New_York (Advent of Code's clock), with the month and year. */
function nyDate(now: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value || 0);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** Builds the strips' data from settings. During December of the current year only the days so far are unlocked. */
export function aocYears(years: Record<string, number[]>, now = new Date()): AocYear[] {
  const ny = nyDate(now);
  return Object.keys(years)
    .filter(k => /^\d{4}$/.test(k) && Array.isArray(years[k]) && years[k].length === 25)
    .map(k => {
      const year = Number(k);
      const running = year === ny.y && ny.m === 12;
      const today = running ? Math.min(25, ny.d) : 25;
      return { year, days: years[k].map(n => (n === 1 || n === 2 ? n : 0)), today, live: running ? today : 0 };
    })
    .sort((a, b) => b.year - a.year);
}
