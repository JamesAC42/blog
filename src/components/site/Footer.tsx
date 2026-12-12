import type { SiteCopy } from "@/lib/content/schema";

/* deterministic barcode from the build sha (same hash + xorshift as the mockup's admin label) */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed: number) {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
}
function bars(lot: string): { x: number; w: number }[] {
  const r = rng(hash(lot));
  const out: { x: number; w: number }[] = [];
  let x = 0;
  while (x < 177) {
    const w = r() < 0.35 ? 2 : 1;
    out.push({ x, w });
    x += w + (r() < 0.4 ? 2 : 1);
  }
  return out;
}

function buildInfo() {
  const sha = (process.env.NEXT_PUBLIC_BUILD_SHA || "").trim().slice(0, 7) || "dev";
  const env = (process.env.NEXT_PUBLIC_BUILD_DATE || "").trim();
  const date = /^\d{4}-\d{2}-\d{2}/.test(env) ? env.slice(0, 10) : new Date().toISOString().slice(0, 10);
  return { sha, date };
}

export function Footer({ copy }: { copy: SiteCopy }) {
  const { text } = copy;
  const { sha, date } = buildInfo();
  return (
    <footer className="site-foot frame grid">
      <div className="spec-wrap span2">
        <div className="spec">
          <div className="spec-top">
            <b className="spec-name">{text.badge}</b>
            <span className="spec-rule" aria-hidden="true"></span>
          </div>
          <div className="spec-mid">
            <svg className="spec-bc" viewBox="0 0 179 22" aria-hidden="true" focusable="false">
              {bars(sha).map((b) => (
                <rect key={b.x} x={b.x} width={b.w} height="22" />
              ))}
              <rect className="scan" x="0" width="1" height="22" />
            </svg>
            <span className="spec-dia">
              <svg viewBox="0 0 26 26" aria-hidden="true" focusable="false">
                <path d="M13 .7 25.3 13 13 25.3.7 13Z" />
              </svg>
              39
            </span>
          </div>
          <p className="spec-lot">
            LOT {sha} · BUILT {date}
          </p>
        </div>
      </div>
      {(text.foot || text.keys) && (
        <div className="foot-in span2">
          {text.foot && (
            <div className="foot-row">
              <span>{text.foot}</span>
            </div>
          )}
          {text.keys && <p className="keys">{text.keys}</p>}
        </div>
      )}
    </footer>
  );
}
