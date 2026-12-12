import type { SiteCopy } from "@/lib/content/schema";
import type { ShelfKind, WatchingData } from "@/lib/integrations/anilist-data";
import { ShelfMount } from "./mounts";
import { dayText, keyHtml, num, type ShelfLabels } from "./shelf-markup";

/*
 * 06 watching (mockup index.html 3778-3806, module 7933-8354). The headline,
 * lists and caption are drawn here from the filtered list; the shelf itself
 * is drawn by src/client/shelf.ts because it depends on the width.
 */

const raw = (s: string) => ({ __html: s });
const r2 = (v: number) => Math.round(v * 100) / 100;

/* LED digits (5x7, the activity module's dot style) plus a one-column decimal point */
const FONT: Record<string, string[]> = {
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], 1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], 3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], 5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"], 7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"], 9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["0", "0", "0", "0", "0", "0", "1"],
};
function Led({ text }: { text: string }) {
  const LP = 5;
  const cols: (boolean[] | null)[] = [];
  for (let i = 0; i < text.length; i++) {
    const g = FONT[text.charAt(i)];
    if (!g) continue;
    for (let c = 0; c < g[0].length; c++) cols.push(g.map((row) => row.charAt(c) === "1"));
    if (i < text.length - 1) cols.push(null);
  }
  const w = cols.length * LP;
  return (
    <svg className="wx-led" aria-hidden="true" width={w} height={7 * LP} viewBox={`0 0 ${w} ${7 * LP}`}>
      {cols.map((col, c) =>
        col ? col.map((on, r) => <circle key={`${c}-${r}`} cx={LP / 2 + c * LP} cy={LP / 2 + r * LP} r={1.6} className={on ? "wx-lit" : ""} />) : null,
      )}
    </svg>
  );
}

function Glyph({ k, d, fav }: { k: ShelfKind; d: number; fav?: boolean }) {
  const c = d / 2, r = d / 2 - 0.5;
  return (
    <svg className="wx-gl" width={d} height={d} viewBox={`0 0 ${d} ${d}`} aria-hidden="true">
      {k === "done" ? (
        <circle className={fav ? "fv" : "f"} cx={c} cy={c} r={r} />
      ) : (
        <circle className="r" cx={c} cy={c} r={r} />
      )}
      {k === "prog" && <path className="f" d={`M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}Z`} />}
    </svg>
  );
}

export function WatchingSection({ data, copy }: { data: WatchingData; copy: SiteCopy }) {
  const t = copy.text;
  const labels: ShelfLabels = { done: t.wx_done, prog: t.wx_prog, plan: t.wx_plan, fav: t.wx_fav, score: t.wx_score, mean: t.wx_mean };
  const kinds: ShelfKind[] = data.plan ? ["done", "prog", "plan"] : ["done", "prog"];
  const word: Record<ShelfKind, string> = { done: t.wx_done, prog: t.wx_prog, plan: t.wx_plan };
  const parts = kinds.map((k) => `${data.counts[k]} ${word[k]}`);
  const l2 = `${num(data.episodes)} ${t.wx_eps}` + (data.scored ? ` · ${t.wx_mean} ${data.mean.toFixed(1)}` : "");
  const gmax = data.genres[0]?.n ?? 1;
  const favs = data.favs.map((i) => ({ i, x: data.dots[i] }));
  const from = [t.wx_cap, data.updated ? `${t.wx_upd} ${dayText(data.updated)}`.trim() : ""].filter(Boolean).join(" · ");

  return (
    <section className="section watching" id="watching" aria-labelledby="l-watching">
      <h2 className="label" id="l-watching">
        <span className="w tag">
          <span className="ix" aria-hidden="true">06</span>
          <svg className="lg lg-moon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <circle className="s" cx="8" cy="8" r="6.8" style={{ strokeWidth: 1 }} />
            <path className="f ph" d="M8 1.2A6.8 6.8 0 0 0 8 14.8Z" />
          </svg>
          <span className="nm">{t.wx_t}</span>
        </span>
        {t.wx_s && <span className="sub">{t.wx_s}</span>}
      </h2>
      <div className="wx-body">
        <ShelfMount data={{ dots: data.dots, y0: data.y0, y1: data.y1, labels }}>
          <div className="wx-head">
            <div className="wx-tg" role="group" aria-label="status">
              {kinds.map((k) => (
                <button key={k} type="button" className="wx-t wx-brk" data-wx-lens={`s:${k}`} aria-pressed="false">
                  <Glyph k={k} d={12} />
                  <b>{data.counts[k]}</b>
                  <span className="wx-m">{word[k]}</span>
                </button>
              ))}
            </div>
            <div className="wx-ro">
              <Led text={data.days} />
              <div className="wx-lines wx-m">
                <p className="wx-l1">{t.wx_days}</p>
                <p className="wx-l2">{l2}</p>
              </div>
            </div>
          </div>
          <div className="wx-chart" role="group" aria-label={`${data.dots.length} shows by release year: ${parts.join(", ")}`}>
            <div className="wx-plot">
              <svg className="wx-svg" width="0" height="0"></svg>
            </div>
            <div className="wx-rd wx-m" aria-live="polite" dangerouslySetInnerHTML={raw(keyHtml(labels))} />
          </div>
          <div className="wx-low">
            {data.genres.length > 0 && (
              <div className="wx-gen">
                <h3 className="wx-h wx-m">
                  <span>{t.wx_h_genres}</span>
                  <span>shows</span>
                </h3>
                <ul className="wx-list wx-m">
                  {data.genres.map((g) => (
                    <li key={g.name} className="wx-row" role="button" tabIndex={0} data-wx-lens={`g:${g.name}`} aria-pressed="false" style={{ ["--wx-w" as string]: `${r2((g.n / gmax) * 100)}%` }}>
                      <span>{g.name.toLowerCase()}</span>
                      <span className="wx-bar"></span>
                      <span className="wx-n">{g.n}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {favs.length > 0 && (
              <div className="wx-fav">
                <h3 className="wx-h wx-m">
                  <span>{t.wx_h_favs}</span>
                  <span>{t.wx_score}</span>
                </h3>
                <ul className="wx-list wx-m">
                  {favs.map(({ i, x }, n) => (
                    <li key={i} hidden={n >= 8 || undefined}>
                      <a className="wx-row" href={x.u} target="_blank" rel="noopener" data-wx-i={i} style={{ ["--wx-w" as string]: `${x.sc ? x.sc * 10 : 0}%` }}>
                        <span>{x.t}</span>
                        <span className="wx-bar"></span>
                        <span className="wx-n">{x.sc || "–"}</span>
                      </a>
                    </li>
                  ))}
                  {favs.length > 8 && (
                    <li>
                      <button type="button" className="wx-more wx-m" aria-expanded="false">
                        + {favs.length - 8} more
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            )}
            {data.updates.length > 0 && (
              <div className="wx-up">
                <h3 className="wx-h wx-m">
                  <span>{t.wx_h_upd}</span>
                  <span>eps</span>
                </h3>
                <ul className="wx-list wx-m">
                  {data.updates.map(({ i, upd }) => {
                    const x = data.dots[i];
                    return (
                      <li key={i}>
                        <a className="wx-row" href={x.u} target="_blank" rel="noopener" data-wx-i={i}>
                          <span>{dayText(upd)}</span>
                          <Glyph k={x.k} d={9} fav={!!x.fav && x.k === "done"} />
                          <span>{x.t}</span>
                          <span className="wx-n">
                            {x.p || 0}/{x.e || "?"}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
          <p className="wx-cap wx-m">
            <span className="wx-from">{from}</span>
            {t.wx_open && (
              <a className="wx-open" href={data.url} target="_blank" rel="noopener">
                {t.wx_open} ↗
              </a>
            )}
          </p>
        </ShelfMount>
      </div>
    </section>
  );
}
