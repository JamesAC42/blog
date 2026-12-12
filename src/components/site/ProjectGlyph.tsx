/*
 * The small animated marks beside a "now" row's link label. The mockup drew one
 * per project; projects have no glyph field, so rows take them in turn.
 * The tile shows the project's initial.
 */
const KINDS = ["han", "mkt", "tile", "eq", "chk"] as const;

export function ProjectGlyph({ index, name }: { index: number; name: string }) {
  const kind = KINDS[index % KINDS.length];
  switch (kind) {
    case "han":
      return (
        <svg className="g g-han" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <path className="s" style={{ "--i": 0 } as React.CSSProperties} pathLength={1} d="M3.6 1.4h2" />
          <path className="s" style={{ "--i": 1 } as React.CSSProperties} pathLength={1} d="M1.6 3.3h6" />
          <path className="s" style={{ "--i": 2 } as React.CSSProperties} pathLength={1} d="M4.6 4.6a1.7 1.7 0 1 0 0.01 0" />
          <path className="s" style={{ "--i": 3 } as React.CSSProperties} pathLength={1} d="M10.4 1v7.4M10.4 4.6h2.4" />
          <path className="s" style={{ "--i": 4 } as React.CSSProperties} pathLength={1} d="M3 9.6v3h9.4" />
        </svg>
      );
    case "mkt":
      return (
        <svg className="g g-mkt" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <path className="s" pathLength={1} d="M1 11 4 8.4 6.4 9.8 9 5.6 11 6.8 13 2.4" />
          <path className="s tick" pathLength={1} d="M10.6 2.2 13 2.4 13.2 4.8" />
        </svg>
      );
    case "tile":
      return (
        <svg className="g g-tile" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <g className="tile">
            <rect className="f" x="1.5" y="1.5" width="11" height="11" rx="1.6" />
            <text x="7" y="10" textAnchor="middle">
              {Array.from(name.trim())[0]?.toUpperCase() ?? ""}
            </text>
          </g>
        </svg>
      );
    case "eq":
      return (
        <svg className="g g-eq" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <rect className="f bar" x="2" y="6" width="2.4" height="7" rx=".5" />
          <rect className="f bar" x="5.8" y="2" width="2.4" height="11" rx=".5" />
          <rect className="f bar" x="9.6" y="8" width="2.4" height="5" rx=".5" />
        </svg>
      );
    case "chk":
      return (
        <svg className="g g-chk" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <rect className="st" x="1.6" y="1.6" width="10.8" height="10.8" rx="1.6" />
          <path className="s" pathLength={1} d="M4.4 7.2 6.3 9.1 9.8 5" />
        </svg>
      );
  }
}
