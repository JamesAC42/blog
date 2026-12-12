import "@/styles/articles.css";
import type { Metadata } from "next";
import { getCopy, getSettings } from "@/lib/content/site";
import { listPublishedPosts } from "@/lib/content/posts";
import { getPostViews } from "@/lib/integrations/umami";
import { aocYears } from "@/components/post/aoc-markup";
import { aocCategory } from "@/components/post/data";
import {
  captionHTML,
  filtered,
  filtersHTML,
  listHTML,
  normalize,
  readoutSVG,
  type ArticlesData,
} from "@/components/post/articles-markup";
import { ArticlesMount } from "@/components/post/ArticlesMount";
import { AocMount } from "@/components/post/AocMount";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const { text } = await getCopy();
  return { title: text.s4_t || undefined, alternates: { canonical: "/articles" } };
}

/** The last value of a parameter (a submit button's value follows the hidden inputs of the form). */
const last = (v: string | string[] | undefined) => (Array.isArray(v) ? v[v.length - 1] : v) ?? null;

export default async function ArticlesPage({ searchParams }: Props) {
  const [sp, copy, settings, posts, views] = await Promise.all([searchParams, getCopy(), getSettings(), listPublishedPosts(), getPostViews()]);
  const { text } = copy;

  const used = new Set(posts.map(p => p.category).filter(Boolean));
  const data: ArticlesData = {
    posts: posts.map(p => ({
      slug: p.slug,
      title: p.title,
      date: p.date,
      cat: p.category || "",
      mins: Math.max(1, p.readingMinutes),
      views: views ? views[p.slug] || 0 : 0,
      series: p.series || "",
      day: p.seriesIndex ?? 0,
    })),
    cats: settings.categories.filter(c => used.has(c.id)).map(c => [c.id, c.name] as [string, string]),
    names: Object.fromEntries(settings.categories.map(c => [c.id, c.name])),
    aoc: aocYears(settings.aoc.years),
    aocCat: aocCategory(posts),
    views: !!views,
  };
  const st = normalize(data, { q: last(sp.q), cat: last(sp.cat), sort: last(sp.sort), page: last(sp.page) });
  const empty = data.posts.length === 0;
  const out = empty ? null : listHTML(data, st);
  // "<" escaped so the JSON can never close its script element
  const json = JSON.stringify(data).replace(/</g, "\\u003c");

  return (
    <main id="articles" className="articles frame">
      <section className="section ar" aria-labelledby="l-articles">
        <div className="ar-head grid">
          <div className="ar-lab">
            <h1 className="label" id="l-articles">
              <span className="w tag">
                <span className="ix" aria-hidden="true">04</span>
                <svg className="lg lg-slider" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path className="s" style={{ strokeWidth: 1 }} d="M1 8h14" />
                  <rect className="f knob" x="3" y="4.5" width="4" height="7" rx="2" />
                </svg>
                <span className="nm">{text.s4_t}</span>
              </span>
              <span className="sub">every post</span>
            </h1>
            <div className="readout ar-readout" aria-hidden="true">
              <svg width="44" height="28" viewBox="0 0 44 28" dangerouslySetInnerHTML={{ __html: readoutSVG(empty ? 0 : filtered(data, st).length) }} />
              <p>posts</p>
            </div>
          </div>
          {!empty && (
            <div className="body ar-ctl">
              <form className="ar-search" id="ar-form" role="search" action="/articles" method="get" autoComplete="off">
                {st.filter !== "all" && <input type="hidden" name="cat" value={st.filter} />}
                {st.sort !== "new" && <input type="hidden" name="sort" value={st.sort} />}
                <label className="mono" htmlFor="ar-q">search</label>
                <input id="ar-q" className="mono" type="search" name="q" defaultValue={st.q} placeholder="titles" spellCheck={false} aria-describedby="ar-count" />
                <kbd className="mono" aria-hidden="true">/</kbd>
              </form>
              <div className="ar-row2">
                {data.cats.length > 0 && (
                  <div
                    className="filters mono"
                    role="group"
                    aria-label="Filter posts by category"
                    id="ar-filters"
                    dangerouslySetInnerHTML={{ __html: filtersHTML(data, st) }}
                  />
                )}
                {data.views && (
                  <div className="ar-sort mono" role="group" aria-label="Sort posts">
                    <span className="muted">sort</span>
                    <button type="submit" form="ar-form" name="sort" value="new" data-sort="new" aria-pressed={st.sort === "new"}>newest</button>
                    <span className="ar-sep" aria-hidden="true">|</span>
                    <button type="submit" form="ar-form" name="sort" value="read" data-sort="read" aria-pressed={st.sort === "read"}>most read</button>
                  </div>
                )}
              </div>
              <p className="ar-cap mono" id="ar-count" aria-live="polite">{captionHTML(data, st)}</p>
            </div>
          )}
        </div>
        {out && (
          <>
            <div className="ar-list" id="ar-list" dangerouslySetInnerHTML={{ __html: out.list }} />
            <nav className="ar-pager grid mono" id="ar-pager" aria-label="Pages" dangerouslySetInnerHTML={{ __html: out.pager }} />
            <script type="application/json" id="ar-data" dangerouslySetInnerHTML={{ __html: json }} />
            <ArticlesMount id="articles" dataId="ar-data" />
            {data.aoc.length > 0 && <AocMount />}
          </>
        )}
      </section>
    </main>
  );
}
