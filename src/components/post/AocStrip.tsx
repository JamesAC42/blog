import "@/styles/articles.css";
import { getSettings } from "@/lib/content/site";
import { listPublishedPosts } from "@/lib/content/posts";
import { aocYears, stripInnerHTML, type AocYear } from "./aoc-markup";
import { aocCategory, articlesHref } from "./data";
import { AocMount } from "./AocMount";

/*
 * Advent of Code star strips, rendered on the server; src/client/aoc.ts attaches the delegated handlers.
 */

/** One strip. With href the strip links into the articles index (the home strip). */
export function AocStrip({ y, href, id }: { y: AocYear; href?: string; id?: string }) {
  return (
    <div
      className={"aoc mono" + (href ? " aoc-link" : "")}
      id={id}
      data-year={y.year}
      data-href={href}
      dangerouslySetInnerHTML={{ __html: stripInnerHTML(y, href) }}
    />
  );
}

/**
 * The strip shown under the post list on the home page (the mockup's #aoc-home shows the latest
 * configured year only), or null when no year is configured.
 */
export async function AocHomeStrips(): Promise<React.ReactNode> {
  const settings = await getSettings();
  const years = aocYears(settings.aoc.years);
  if (!years.length) return null;
  const y = years[0];
  const cat = aocCategory(await listPublishedPosts());
  return (
    <>
      <AocStrip y={y} id="aoc" href={articlesHref({ cat: cat || undefined })} />
      <AocMount />
    </>
  );
}
