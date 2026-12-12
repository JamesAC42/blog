import type { SiteCopy } from "@/lib/content/schema";
import type { ActivityData } from "@/lib/integrations/github-data";
import { ActivityMount } from "./mounts";

/*
 * 02 activity (mockup index.html 3492-3512). The heatmap depends on the
 * width, so src/client/activity.ts draws it; this renders the frame around it.
 */

const raw = (s: string) => ({ __html: s });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function ActivitySection({ data, copy }: { data: ActivityData; copy: SiteCopy }) {
  const t = copy.text;
  const startMs = Date.parse(data.start + "T00:00:00Z");
  const endMs = startMs + (data.counts.length - 1) * 864e5;
  const month = (ms: number) => `${MONTHS[new Date(ms).getUTCMonth()]} ${new Date(ms).getUTCFullYear()}`;
  const aria =
    `Commit activity, ${month(startMs)} to ${month(endMs)}: ${data.total} commits on ${data.active} active days, ` +
    `longest streak ${data.streak} days. Arrow keys step through days.`;
  const note = t.s2_note;

  return (
    <section className="section activity" id="activity" aria-labelledby="l-activity">
      <h2 className="label" id="l-activity">
        <span className="w tag">
          <span className="ix" aria-hidden="true">02</span>
          <svg className="lg lg-burst" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path className="s" d="M8 1v4M8 11v4M1 8h4M11 8h4M3 3l2.5 2.5M10.5 10.5 13 13M13 3l-2.5 2.5M5.5 10.5 3 13" />
          </svg>
          <span className="nm">{t.s2_t}</span>
        </span>
        {t.s2_s && <span className="sub">{t.s2_s}</span>}
      </h2>
      <div className="act-body">
        <ActivityMount data={data}>
          <div className="gx-main">
            <div className="gx-fig" tabIndex={0} role="group" aria-label={aria}>
              <svg className="gx-svg" aria-hidden="true" width="866" height="132"></svg>
            </div>
            <p className="gx-cap">
              <span className="gx-key">
                less{" "}
                <svg width="86" height="16" viewBox="0 0 86 16" aria-hidden="true">
                  <circle className="k0" cx="8" cy="8" r="1" />
                  <circle className="k1" cx="24" cy="8" r="3" />
                  <rect className="k2" x="35" y="3" width="10" height="10" rx="3" />
                  <rect className="k3" x="51" y="0" width="16" height="16" rx="5" />
                  <rect className="k3" x="70" y="0" width="16" height="16" rx="5" />
                  <rect className="k4" x="75.5" y="5.5" width="5" height="5" rx="1" />
                </svg>{" "}
                more
              </span>
              <span>
                {note}
                <span className="gx-span" data-lead={note ? "1" : undefined} dangerouslySetInnerHTML={raw("")} />
              </span>
            </p>
          </div>
          <div className="gx-ro">
            <svg className="gx-led" aria-hidden="true" width="115" height="35"></svg>
            <div className="gx-lines" aria-live="polite">
              <p className="gx-l1" dangerouslySetInnerHTML={raw("commits in 12 months")} />
              <p className="gx-l2" dangerouslySetInnerHTML={raw(`${data.active} active days · longest streak ${data.streak}`)} />
            </div>
            <button className="gx-replay" type="button" aria-pressed="false" dangerouslySetInnerHTML={raw("▶ replay the year")} />
          </div>
        </ActivityMount>
      </div>
    </section>
  );
}
