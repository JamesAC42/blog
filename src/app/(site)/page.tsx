import { Fragment } from "react";
import { getHomeData } from "@/components/site/data";
import { Divider } from "@/components/site/Divider";
import { AboutSection, BeforeSection, Hero, NowSection, WritingSection } from "@/components/site/HomeSections";
import type { DividerKind } from "@/components/site/ornaments";
import {
  ActivitySection,
  loadActivity,
  loadTelemetry,
  loadWatching,
  TelemetrySection,
  WatchingSection,
} from "@/components/viz";
import "@/styles/hero.css";
import "@/styles/filmstrip.css";

export default async function HomePage() {
  const [data, [activity, watching, telemetry]] = await Promise.all([
    getHomeData(),
    Promise.all([loadActivity(), loadWatching(), loadTelemetry()]),
  ]);
  const { copy } = data;

  /* sections after the hero, in mockup order, each with the divider it has in the mockup;
     the hero is always first, so every rendered section gets exactly one divider before it */
  const after: { key: string; dv: DividerKind; node: React.ReactNode }[] = [];
  if (data.show.now) after.push({ key: "now", dv: "dv-a", node: <NowSection data={data} /> });
  if (activity) after.push({ key: "activity", dv: "dv-b", node: <ActivitySection data={activity} copy={copy} /> });
  if (data.show.before) after.push({ key: "before", dv: "dv-c", node: <BeforeSection data={data} /> });
  if (data.show.writing) after.push({ key: "writing", dv: "dv-d", node: <WritingSection data={data} /> });
  if (data.show.about) after.push({ key: "about", dv: "dv-e", node: <AboutSection data={data} /> });
  if (watching) after.push({ key: "watching", dv: "dv-g", node: <WatchingSection data={watching} copy={copy} /> });
  if (telemetry) after.push({ key: "telemetry", dv: "dv-f", node: <TelemetrySection data={telemetry} copy={copy} /> });

  return (
    <>
      <div className="rail" aria-hidden="true">
        <div className="fill"></div>
      </div>
      <main id="home" className="home frame">
        <Hero data={data} commits={activity?.total ?? null} />
        {after.map((s) => (
          <Fragment key={s.key}>
            <Divider kind={s.dv} />
            {s.node}
          </Fragment>
        ))}
      </main>
    </>
  );
}
