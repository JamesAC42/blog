import Link from "next/link";
import { AocHomeStrips } from "@/components/post/AocStrip";
import type { PostSummary, Project } from "@/lib/content/schema";
import { renderAbout } from "./aboutMarkdown";
import type { HomeData } from "./data";
import { Label } from "./Label";
import { MIKU } from "./ornaments";
import { BeforeRow, NowRow } from "./ProjectRow";

const pad2 = (n: number) => String(n).padStart(2, "0");
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/* ---------- 00 hero ---------- */
export function Hero({ data, commits }: { data: HomeData; commits: number | null }) {
  const { text, toggles } = data.copy;
  const live = data.now.filter((p) => p.status === "live").length;
  const stats: { key: string; n: string; label: string }[] = [];
  if (toggles.st_projects && live > 0) stats.push({ key: "projects", n: pad2(live), label: plural(live, " project live", " projects live") });
  if (toggles.st_posts && data.postCount > 0)
    stats.push({ key: "posts", n: pad2(data.postCount), label: plural(data.postCount, " post", " posts") });
  if (toggles.st_commits && commits)
    stats.push({ key: "commits", n: commits.toLocaleString("en-US"), label: plural(commits, " commit in 12 months", " commits in 12 months") });
  return (
    <section className="section hero" id="hello" aria-label="Introduction">
      <div className="hx-hero">
        <h1 className="hx-vh">{text.name}</h1>
        <canvas className="hx-canvas" aria-hidden="true" data-name={text.name}></canvas>
        {text.hero && <p className="hx-lede">{text.hero}</p>}
        {stats.length > 0 && (
          <p className="hx-meta">
            {stats.map((s, i) =>
              i < stats.length - 1 ? (
                <span key={s.key} className="hx-opt">
                  <span data-hx={s.key}>{s.n}</span>
                  {s.label + " · "}
                </span>
              ) : (
                <span key={s.key}>
                  <span data-hx={s.key}>{s.n}</span>
                  {s.label}
                </span>
              ),
            )}
          </p>
        )}
      </div>
    </section>
  );
}

/* ---------- 01 now ---------- */
export function NowSection({ data }: { data: HomeData }) {
  const { text } = data.copy;
  return (
    <section className="section grid" id="work" aria-labelledby="l-now">
      <Label id="l-now" ix="01" glyph="target" title={text.s1_t} sub={text.s1_s} />
      <div className="body rows projects">
        {data.now.map((p: Project, i) => (
          <NowRow key={p.id} project={p} index={i} />
        ))}
      </div>
    </section>
  );
}

/* ---------- 03 before ---------- */
export function BeforeSection({ data }: { data: HomeData }) {
  const { text } = data.copy;
  return (
    <section className="section grid" id="before" aria-labelledby="l-before">
      <div className="gut ruler cold" aria-hidden="true"></div>
      <Label id="l-before" ix="03" glyph="orbit" title={text.s3_t} sub={text.s3_s} />
      <div className="body">
        <div className="rows projects">
          {data.before.map((p: Project) => (
            <BeforeRow key={p.id} project={p} />
          ))}
        </div>
        {text.earlier.trim() && <p className="earlier prose">{text.earlier}</p>}
      </div>
    </section>
  );
}

/* ---------- 04 writing ---------- */
function allPostsLabel(label: string, n: number) {
  // the mockup reads "all 47 posts →": the count goes after the first word, the arrow is decoration
  let rest = label.trim();
  let arrow = false;
  if (/\s*(→|&rarr;)$/.test(rest)) {
    arrow = true;
    rest = rest.replace(/\s*(→|&rarr;)$/, "");
  }
  const sp = rest.indexOf(" ");
  const head = sp === -1 ? rest : rest.slice(0, sp);
  const tail = sp === -1 ? "" : rest.slice(sp);
  return (
    <>
      {head} <span data-n="">{n}</span>
      {tail}
      {arrow && (
        <>
          {" "}
          <span aria-hidden="true">&rarr;</span>
        </>
      )}
    </>
  );
}

export async function WritingSection({ data }: { data: HomeData }) {
  const { text } = data.copy;
  const aoc = await AocHomeStrips();
  return (
    <section className="section grid" id="writing" aria-labelledby="l-writing">
      <div className="gut readout" aria-hidden="true" data-n={data.postCount}>
        <svg width="44" height="28" viewBox="0 0 44 28"></svg>
        {text.s4_s && <p>{text.s4_s}</p>}
      </div>
      <Label id="l-writing" ix="04" glyph="slider" title={text.s4_t} />
      <div className="body">
        {data.homePosts.length > 0 && (
          <ul className="posts" id="home-posts">
            {data.homePosts.map((p: PostSummary) => {
              const cat = p.category ? data.categories.get(p.category) : undefined;
              return (
                <li key={p.id} data-cat={p.category ?? undefined}>
                  <Link href={`/articles/${p.slug}`}>
                    <span className="d">{p.date}</span>
                    <span className="t">{p.title}</span>
                    {cat && <span className="c">{cat}</span>}
                    <svg className="pd" viewBox="0 0 10 2" aria-hidden="true" focusable="false">
                      <line x1="0" y1="1" x2="10" y2="1" />
                    </svg>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <p className="all-posts mono">
          <Link className="ul" href="/articles" id="all-posts-link">
            {allPostsLabel(text.ui_all || "all posts →", data.postCount)}
          </Link>
        </p>
        {aoc && (
          <div className="aoc-home" id="aoc-home">
            {aoc}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- 05 about ---------- */
export function AboutSection({ data }: { data: HomeData }) {
  const { text } = data.copy;
  // only web, mail and same-site links; anything else (javascript:, data:, //host) is dropped
  const links = data.copy.links.filter((l) => /^(https?:\/\/|mailto:|\/(?!\/))/i.test(l.url));
  const paras = renderAbout(text.about);
  return (
    <section className="section grid about" id="about" aria-labelledby="l-about">
      <Label id="l-about" ix="05" glyph="pin" title={text.s5_t} />
      <div className="body prose">
        <div className="aa">
          <span className="vh">ASCII art of Hatsune Miku</span>
          <pre aria-hidden="true" dangerouslySetInnerHTML={{ __html: MIKU }} />
          {text.miku && (
            <div className="cap" aria-hidden="true">
              {text.miku}
            </div>
          )}
        </div>
        {paras.map((html, i) => (
          <p key={i} dangerouslySetInnerHTML={{ __html: html }} />
        ))}
        {links.length > 0 && (
          <p className="elsewhere mono">
            <span className="k muted">elsewhere</span>
            {links.map((l, i) => {
              const ext = /^https?:\/\//i.test(l.url);
              return ext ? (
                <a key={i} className="ul" href={l.url} target="_blank" rel="noopener">
                  {l.label} ↗
                </a>
              ) : (
                <a key={i} className="ul" href={l.url}>
                  {l.label}
                </a>
              );
            })}
          </p>
        )}
      </div>
    </section>
  );
}
