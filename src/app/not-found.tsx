import Link from "next/link";
import { SiteShell } from "@/components/site/SiteShell";

/* 404: the site chrome with a functional label and a way home (no prose). */
export default function NotFound() {
  return (
    <SiteShell>
      <main id="not-found" className="frame">
        <section className="section grid" aria-labelledby="l-404">
          <h1 className="label" id="l-404">
            <span className="w tag">
              <span className="ix">404</span>
              <span className="nm">not found</span>
            </span>
          </h1>
          <div className="body">
            <p className="mono">
              <Link className="ul" href="/">
                ← home
              </Link>
            </p>
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
