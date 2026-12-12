"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Bag } from "./dom";
import { initFilmstrips } from "./filmstrip";
import { initHero } from "./hero";
import { initMiku } from "./miku";
import { initName } from "./name";
import { initRail } from "./rail";
import { makeReadout } from "./readout";
import { initRuler } from "./ruler";
import { initSite } from "./site";

/*
 * Mount point for the public site's global behaviour. Everything is set up
 * against the current page's DOM and released on every pathname change, so
 * client-side navigation between home, the articles index and posts re-scans.
 */
export function SiteClient() {
  const pathname = usePathname();
  useEffect(() => {
    const bag = new Bag();
    const run = (f: (b: Bag) => void) => {
      try {
        f(bag);
      } catch (err) {
        console.error(err);
      }
    };
    run(initSite);
    run(initName);
    run(initHero);
    run(initFilmstrips);
    run(initRuler);
    run(initMiku);
    run((b) => {
      const box = document.querySelector<HTMLElement>("#writing .readout");
      const svg = box?.querySelector("svg");
      if (!box || !svg) return;
      const r = makeReadout(svg);
      r.set(Number(box.dataset.n) || 0);
      b.add(r.dispose);
    });
    // the rail measures sections last, after the pieces above have settled their sizes
    run(initRail);
    return () => bag.dispose();
  }, [pathname]);
  return null;
}
