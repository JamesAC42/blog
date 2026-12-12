import type { SiteCopy } from "@/lib/content/schema";
import type { TelemetryData } from "@/lib/integrations/umami-data";
import { dial, dialLabel, pad2 } from "./dial";
import { TelemetryMount } from "./mounts";
import { CELLS, GRID_COLS, LAND, POINTS, RINGS } from "./world-grid";

/*
 * 07 telemetry (mockup index.html 3807-3884). Everything here is drawn on the
 * server; src/client/telemetry.ts adds the highlights, the clock hand, the
 * dial's local hours and the LED counters.
 */

const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const pct = (n: number, max: number) => `${+((n / (max || 1)) * 100).toFixed(1)}%`;
const raw = (s: string) => ({ __html: s });

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
function nameOf(names: Intl.DisplayNames, code: string): string {
  try {
    const n = names.of(code.length === 2 && names === regionNames ? code.toUpperCase() : code);
    return n && n.toLowerCase() !== code.toLowerCase() ? n.toLowerCase() : "";
  } catch {
    return "";
  }
}

/** One map stroke per row of cells: "M x y h0 m dx 0 h0 ...", as in the mockup. */
function dotPath(cells: readonly number[]): string {
  let d = "", py: number | null = null, px = 0;
  for (const i of [...cells].sort((a, b) => a - b)) {
    const x = (i % GRID_COLS) * 10 + 5, y = Math.floor(i / GRID_COLS) * 10 + 5;
    if (y !== py) d += `M${x} ${y}h0`;
    else d += `m${x - px} 0h0`;
    px = x;
    py = y;
  }
  return d;
}

/* stroke width and opacity by how many visits a country has (one step per distinct count) */
const TIERS = [
  { sw: 6.8, swm: 8.8, o: 1 },
  { sw: 6, swm: 8, o: 0.82 },
  { sw: 5.4, swm: 7.6, o: 0.68 },
  { sw: 4.8, swm: 7, o: 0.56 },
];

function duration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${pad2(m)}:${pad2(r)}` : `${pad2(m)}:${pad2(r)}`;
}

type Row = { key: string; label: React.ReactNode; n: number };
function List({ head, unit, rows, note }: { head: string; unit: string; rows: Row[]; note?: string }) {
  const max = rows[0]?.n ?? 1;
  return (
    <div>
      <h3 className="tx-h">
        <span>{head}</span>
        <span>{unit}</span>
      </h3>
      <ul className="tx-list">
        {rows.map((r) => (
          <li className="tx-row" key={r.key}>
            <span>{r.label}</span>
            <span className="tx-bar" style={{ ["--tx-w" as string]: pct(r.n, max) }}></span>
            <span className="tx-n">{fmt(r.n)}</span>
          </li>
        ))}
        {note && (
          <li className="tx-row tx-note">
            <span>{note}</span>
            <span></span>
            <span></span>
          </li>
        )}
      </ul>
    </div>
  );
}

export function TelemetrySection({ data, copy }: { data: TelemetryData; copy: SiteCopy }) {
  const t = copy.text;

  /* ---- map ---- */
  const lit = data.countries.filter((c) => CELLS[c.code]?.length || POINTS[c.code] !== undefined);
  const distinct = [...new Set(lit.map((c) => c.n))];
  const litCells = new Set<number>();
  const shapes = lit.map((c) => {
    const cells = CELLS[c.code]?.length ? CELLS[c.code] : [POINTS[c.code]];
    cells.forEach((i) => litCells.add(i));
    const tier = TIERS[Math.min(TIERS.length - 1, distinct.indexOf(c.n))];
    return { ...c, d: dotPath(cells), tier, point: !CELLS[c.code]?.length };
  });
  const land = dotPath(LAND.filter((i) => !litCells.has(i)));
  const ringed = shapes.slice(0, 5).filter((s) => RINGS[s.code]);
  const top = data.countries.slice(0, 5);
  const counted = data.countries.reduce((s, c) => s + c.n, 0);
  const visits30 = data.month.visits;
  const nC = data.countries.length;
  const mapLabel = "world map of visits by country" + (top.length ? ": " + top.map((c) => `${nameOf(regionNames, c.code) || c.code} ${c.n}`).join(", ") : "");
  const readout =
    (nC ? `<b>${nC} ${nC === 1 ? "country" : "countries"}</b> · ` : "") +
    (counted && counted < visits30 ? `${fmt(counted)} of ${fmt(visits30)}` : fmt(visits30)) +
    ` ${visits30 === 1 ? "visit" : "visits"} in 30 days`;

  /* ---- dial ---- */
  const D = dial(data.hours);
  const peakText = D.peak >= 0 ? `${pad2(D.peak)}:00` : "";

  const cells: [string, number, number][] = [
    ["24 hours", data.day.visits, data.day.pageviews],
    ["7 days", data.week.visits, data.week.pageviews],
    ["30 days", data.month.visits, data.month.pageviews],
    ["all time", data.all.visits, data.all.pageviews],
  ];
  const counts: Record<string, number> = {};
  for (const c of lit) counts[c.code] = c.n;

  const referrerNote = data.referrers.length && data.referrers.length < 3 ? "no other referrers" : undefined;

  return (
    <section className="section telemetry" id="telemetry" aria-labelledby="l-telemetry">
      <h2 className="label" id="l-telemetry">
        <span className="w tag">
          <span className="ix" aria-hidden="true">07</span>
          <svg className="lg lg-globe" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <circle className="s" cx="8" cy="8" r="6.8" style={{ strokeWidth: 1 }} />
            <ellipse className="s p mer" cx="8" cy="8" rx="2.9" ry="6.8" style={{ strokeWidth: 1 }} />
            <path className="s" style={{ strokeWidth: 1 }} d="M1.2 8h13.6M2.3 4.4h11.4M2.3 11.6h11.4" />
          </svg>
          <span className="nm">{t.s6_t}</span>
        </span>
        {t.s6_s && <span className="sub">{t.s6_s}</span>}
      </h2>
      <div className="tel-body">
        <TelemetryMount data={{ hours: data.hours, counts }}>
          <div className="tx-top">
            <div className="tx-mapwrap">
              <svg className="tx-map" viewBox="0 0 1000 360" role="img" aria-label={mapLabel}>
                <path className="tx-land" d={land} />
                {shapes.map((s) => (
                  <path
                    key={s.code}
                    className="tx-c"
                    data-tx-c={s.code}
                    d={s.d}
                    style={{ ["--tx-sw" as string]: s.tier.sw, ["--tx-swm" as string]: s.tier.swm, ["--tx-o" as string]: s.tier.o }}
                  />
                ))}
                {ringed.map((s, i) => (
                  <circle
                    key={s.code}
                    className="tx-ring"
                    data-tx-c={s.code}
                    cx={RINGS[s.code][0].toFixed(1)}
                    cy={RINGS[s.code][1].toFixed(1)}
                    r={s.point ? 7 : 9}
                    style={i ? { animationDelay: `${(i * 0.6).toFixed(1)}s` } : undefined}
                  />
                ))}
                {shapes.map((s) => (
                  <path key={s.code} className="tx-hit" data-tx-c={s.code} d={s.d} />
                ))}
              </svg>
              <p className="tx-ro" aria-hidden="true">
                <span className="tx-rot" dangerouslySetInnerHTML={raw(readout)} />
              </p>
            </div>
            {top.length > 0 && (
              <div className="tx-geo">
                <h3 className="tx-h">
                  <span>countries</span>
                  <span>visits</span>
                </h3>
                <ul className="tx-list">
                  {top.map((c) => {
                    const tier = TIERS[Math.min(TIERS.length - 1, distinct.indexOf(c.n))] ?? TIERS[TIERS.length - 1];
                    const name = nameOf(regionNames, c.code);
                    const style: Record<string, string> = { "--tx-w": pct(c.n, top[0].n) };
                    if (tier.o !== 1) style["--tx-o"] = String(tier.o);
                    return (
                      <li key={c.code} className="tx-row" tabIndex={0} data-tx-c={c.code} style={style}>
                        <span>
                          {c.code} {name && <i>{name}</i>}
                        </span>
                        <span className="tx-bar"></span>
                        <span className="tx-n">{fmt(c.n)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <div className="tx-mid">
            <div className="tx-counts">
              <div className="tx-leds">
                <p className="tx-big">
                  <span className="tx-num" data-tx-n={data.all.visits} dangerouslySetInnerHTML={raw(fmt(data.all.visits))} />
                  <span className="tx-lab">visits, all time</span>
                </p>
                <p className="tx-big">
                  <span className="tx-num" data-tx-n={data.all.pageviews} dangerouslySetInnerHTML={raw(fmt(data.all.pageviews))} />
                  <span className="tx-lab">pageviews, all time</span>
                </p>
              </div>
              <dl className="tx-cells">
                {cells.map(([k, v, p]) => (
                  <div className="tx-cell" key={k}>
                    <dt>{k}</dt>
                    <dd>
                      {fmt(v)} <i>/ {fmt(p)}</i>
                    </dd>
                  </div>
                ))}
              </dl>
              <dl className="tx-cells">
                <div className="tx-cell">
                  <dt>online now</dt>
                  <dd>
                    <span className="tx-live" aria-hidden="true"></span>
                    {fmt(data.online)}
                  </dd>
                </div>
                <div className="tx-cell">
                  <dt>avg visit</dt>
                  <dd>{duration(data.avgVisit)}</dd>
                </div>
                {peakText && (
                  <div className="tx-cell">
                    <dt>busiest hour</dt>
                    <dd data-tx-busy="" dangerouslySetInnerHTML={raw(peakText)} />
                  </div>
                )}
              </dl>
              {t.s6_note && <p className="tx-lab">{t.s6_note}</p>}
            </div>
            <div className="tx-dialbox">
              <svg className="tx-dial" width="210" height="180" viewBox="-90 -90 210 180" role="img" aria-label={dialLabel(data.hours, D.peak)}>
                <circle className="tx-rim" r="24" />
                {D.bars.map((b) => (
                  <line key={b.h} className={"tx-hr" + (b.zero ? " tx-z" : "") + (b.pk ? " tx-pk" : "")} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} />
                ))}
                {D.hits.map((b) => (
                  <line key={b.h} className="tx-bh" data-tx-h={b.h} data-tx-v={b.v} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} />
                ))}
                <text x="0" y="-6" textAnchor="middle">
                  00
                </text>
                <text x="0" y="12" textAnchor="middle">
                  12
                </text>
                {D.label && (
                  <text className="tx-pkt" x={D.label.x} y={D.label.y} textAnchor={D.label.anchor === "end" ? "end" : undefined} dangerouslySetInnerHTML={raw(peakText)} />
                )}
                <g className="tx-handg">
                  <line className="tx-hand" x1="0" y1="-22" x2="0" y2="-80" />
                </g>
              </svg>
              <p className="tx-dialro tx-mono" aria-live="off">
                <span className="tx-dialt" dangerouslySetInnerHTML={raw("<b>by hour</b>" + (peakText ? ` · peak ${peakText}` : ""))} />
                <br />
                <span className="tx-now" dangerouslySetInnerHTML={raw("now --:--")} />
              </p>
            </div>
          </div>

          {(data.languages.length > 0 || data.referrers.length > 0 || data.pages.length > 0) && (
            <div className="tx-low">
              {data.languages.length > 0 && (
                <List
                  head="languages"
                  unit="visits"
                  rows={data.languages.map((l) => {
                    const name = nameOf(languageNames, l.code);
                    return { key: l.code, n: l.n, label: <>{l.code} {name && <i>{name}</i>}</> };
                  })}
                />
              )}
              {data.referrers.length > 0 && <List head="referrers" unit="visits" rows={data.referrers.map((r) => ({ key: r.name, n: r.n, label: r.name }))} note={referrerNote} />}
              {data.pages.length > 0 && <List head="pages" unit="views" rows={data.pages.map((p) => ({ key: p.path, n: p.n, label: p.path }))} />}
            </div>
          )}
        </TelemetryMount>
      </div>
    </section>
  );
}
