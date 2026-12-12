import { PROJECT_STATUS_LABEL, type Project, type Shot } from "@/lib/content/schema";
import { ProjectGlyph } from "./ProjectGlyph";

const pad = (n: number) => String(n).padStart(2, "0");

/* screenshots without stored dimensions are laid out at 16:10 until they load */
const FALLBACK_W = 1600;
const FALLBACK_H = 1000;

/** Full-width draggable filmstrip (behaviour in src/client/filmstrip.ts). */
function Filmstrip({ project }: { project: Project }) {
  const shots = project.shots;
  const n = shots.length;
  const many = n > 1;
  const first = shots[0];
  const slide = (s: Shot, i: number) => {
    const w = s.w ?? FALLBACK_W;
    const h = s.h ?? FALLBACK_H;
    return (
      <figure
        key={i}
        className="sg-slide"
        data-cap={s.cap}
        style={{ "--sg-i": i, "--sg-nw": w, "--sg-nh": h } as React.CSSProperties}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- screenshots come from the media store */}
        <img src={s.src} width={w} height={h} loading="lazy" decoding="async" draggable={false} alt={s.alt} />
        {s.cap && <figcaption className="sg-vh">{s.cap}</figcaption>}
      </figure>
    );
  };
  return (
    <div className="sg" data-sg={project.id}>
      <div className="sg-band">
        {many ? (
          <div
            className="sg-track"
            tabIndex={0}
            role="region"
            aria-roledescription="carousel"
            aria-label={`${project.name} screenshots, ${n} images`}
          >
            {shots.map(slide)}
            <span className="sg-ret" aria-hidden="true"></span>
          </div>
        ) : (
          <div className="sg-track" role="group" aria-label={`${project.name} screenshot`}>
            {shots.map(slide)}
            <span className="sg-ret" aria-hidden="true"></span>
          </div>
        )}
        <div className="sg-bar">
          {many && (
            <span className="sg-ix" aria-hidden="true">
              <span className="sg-cur">
                <span>01</span>
              </span>
              <span className="sg-of">{` / ${pad(n)}`}</span>
            </span>
          )}
          <span className="sg-cap" aria-hidden="true">
            {first.cap}
          </span>
          {many && (
            <>
              <span className="sg-prog" aria-hidden="true">
                <span className="sg-thumb"></span>
              </span>
              <span className="sg-btns">
                <button type="button" className="sg-btn sg-prev" aria-label={`Previous ${project.name} screenshot`} disabled>
                  ←
                </button>
                <button type="button" className="sg-btn sg-next" aria-label={`Next ${project.name} screenshot`}>
                  →
                </button>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Long({ text }: { text: string }) {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!paras.length) return null;
  if (paras.length === 1) return <p className="prose">{paras[0]}</p>;
  return (
    <div className="prose">
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

function Panel({ project }: { project: Project }) {
  const p = project;
  return (
    <div className="panel">
      {p.shots.length > 0 && <Filmstrip project={p} />}
      <Long text={p.long} />
      <dl className="specs">
        <div>
          <dt>status</dt>
          <dd>
            <i className={p.status === "archived" ? "dot arc" : "dot"}></i>
            {PROJECT_STATUS_LABEL[p.status]}
          </dd>
        </div>
        {p.since && (
          <div>
            <dt>since</dt>
            <dd>{p.since}</dd>
          </div>
        )}
        {p.stack.length > 0 && (
          <div>
            <dt>stack</dt>
            <dd>{p.stack.join(" · ")}</dd>
          </div>
        )}
      </dl>
      {(p.url || p.src) && (
        <p className="links mono">
          {p.url && (
            <a className="ul" href={p.url} target="_blank" rel="noopener">
              visit ↗
            </a>
          )}
          {p.src && (
            <a className="ul" href={p.src} target="_blank" rel="noopener">
              source ↗
            </a>
          )}
        </p>
      )}
    </div>
  );
}

export function NowRow({ project, index }: { project: Project; index: number }) {
  const p = project;
  return (
    <details name="work" className="row now">
      <summary>
        <span className="r-name">{p.name}</span>
        <span className="r-desc">{p.desc}</span>
        <span className="r-meta">
          {p.linkLabel && (
            <>
              <ProjectGlyph index={index} name={p.name} />
              {p.linkLabel}
            </>
          )}
        </span>
        <span className="plus" aria-hidden="true">
          +
        </span>
      </summary>
      <Panel project={p} />
    </details>
  );
}

export function BeforeRow({ project }: { project: Project }) {
  const p = project;
  const year = /\d{4}/.exec(p.since)?.[0] ?? "";
  return (
    <details name="work" className="row before" data-year={year || undefined}>
      <summary>
        <span className="r-year">{p.since}</span>
        <span className="r-name">{p.name}</span>
        <span className="r-desc">{p.desc}</span>
        <span className="plus" aria-hidden="true">
          +
        </span>
      </summary>
      <Panel project={p} />
    </details>
  );
}
