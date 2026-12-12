/* Section label: number tag, animated glyph, title, optional sub-label (mockup .label). */

type Glyph = "target" | "orbit" | "slider" | "pin";

function LabelGlyph({ kind }: { kind: Glyph }) {
  switch (kind) {
    case "target":
      return (
        <svg className="lg lg-target" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <circle className="s p ring" cx="8" cy="8" r="4.6" style={{ strokeWidth: 1.2 }} />
          <path className="s" style={{ strokeWidth: 1.2 }} d="M8 .6v2.4M8 13v2.4M.6 8H3M13 8h2.4" />
          <circle className="f" cx="8" cy="8" r="1.5" />
        </svg>
      );
    case "orbit":
      return (
        <svg className="lg lg-orbit" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <g transform="rotate(-24 8 8)">
            <ellipse className="s" cx="8" cy="8" rx="7" ry="2.8" style={{ strokeWidth: 1.1 }} />
            <circle className="f moon" cx="15" cy="8" r="1.4" />
          </g>
          <circle className="f" cx="8" cy="8" r="2.3" />
        </svg>
      );
    case "slider":
      return (
        <svg className="lg lg-slider" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path className="s" style={{ strokeWidth: 1 }} d="M1 8h14" />
          <rect className="f knob" x="3" y="4.5" width="4" height="7" rx="2" />
        </svg>
      );
    case "pin":
      return (
        <svg className="lg lg-pin" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <use href="#gl-pinwheel" />
        </svg>
      );
  }
}

export function Label({ id, ix, glyph, title, sub }: { id: string; ix: string; glyph: Glyph; title: string; sub?: string }) {
  return (
    <h2 className="label" id={id}>
      <span className="w tag">
        <span className="ix" aria-hidden="true">
          {ix}
        </span>
        <LabelGlyph kind={glyph} />
        <span className="nm">{title}</span>
      </span>
      {sub ? <span className="sub">{sub}</span> : null}
    </h2>
  );
}
