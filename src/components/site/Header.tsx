import Link from "next/link";
import type { HomeData } from "./data";

/*
 * Site header. The name's Latin letters roll out on hover and the Korean name
 * is typed into the empty cells by src/client/name.ts. Nav items exist only
 * for sections the home page renders; their hrefs work without JavaScript
 * and the client turns them into smooth scrolls when the target is on the page.
 */
export function Header({ data }: { data: HomeData }) {
  const { text } = data.copy;
  const name = text.name;
  const ko = Array.from(text.name_ko);
  const nav: { id: string; label: string }[] = [];
  if (data.show.now) nav.push({ id: "work", label: text.nav_work });
  if (data.show.writing) nav.push({ id: "writing", label: text.nav_writing });
  if (data.show.about) nav.push({ id: "about", label: text.nav_about });

  return (
    <header className="site-head frame grid">
      <Link className="name" href="/" data-scroll="top" aria-label={name}>
        <span className="nm-roll">
          <span className="nm-l nm-en" aria-hidden="true">
            {Array.from(name).map((ch, i) => (
              <span key={i} style={{ "--i": i } as React.CSSProperties}>
                {ch === " " ? " " : ch}
              </span>
            ))}
          </span>
          {ko.length > 0 && (
            <span className="nm-l nm-ko" aria-hidden="true" lang="ko" data-ko={text.name_ko}>
              {ko.map((_, i) => (
                <span key={i}></span>
              ))}
            </span>
          )}
        </span>
      </Link>
      <nav className="mono" aria-label="Site">
        {nav.map((n) => (
          <Link key={n.id} className="mlink" href={`/#${n.id}`} data-scroll={n.id}>
            {n.label}
          </Link>
        ))}
        <button className="theme-btn" type="button" aria-label="Switch theme" id="theme-btn">
          <span className="disc"></span>
        </button>
      </nav>
    </header>
  );
}
