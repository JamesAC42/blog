import { $, Bag, motionOK } from "./dom";

/*
 * Header name: on hover / keyboard focus the Latin letters roll out and the
 * Korean name is typed in jamo by jamo, the way a Hangul IME composes it
 * (민혁: ㅁ 미 민 민ㅎ 민혀 민혁). Any enter/leave sequence just retargets:
 * compose up to the full name, or erase down to nothing.
 */

const INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";

type Step = { text: string; cmp: number };

/** Composition steps; cmp = index of the cell still being composed, -1 when none. */
export function imeSteps(word: string): Step[] {
  const chars = Array.from(word);
  const steps: Step[] = [{ text: "", cmp: -1 }];
  let done = "";
  chars.forEach((ch, i) => {
    const code = ch.codePointAt(0)! - 0xac00;
    const parts: string[] = [];
    if (code >= 0 && code < 11172) {
      const l = Math.floor(code / 588),
        v = Math.floor((code % 588) / 28),
        t = code % 28;
      parts.push(INITIALS[l], String.fromCharCode(0xac00 + l * 588 + v * 28));
      if (t) parts.push(ch);
    } else parts.push(ch);
    for (const p of parts) steps.push({ text: done + p, cmp: i });
    done += ch;
  });
  steps[steps.length - 1].cmp = -1;
  return steps;
}

export function initName(bag: Bag): void {
  const link = $<HTMLAnchorElement>(".site-head .name");
  const ko = link && $<HTMLElement>(".nm-ko", link);
  if (!link || !ko) return;
  const STEPS = imeSteps(ko.dataset.ko || "");
  const MAX = STEPS.length - 1;
  const cells = Array.from(ko.children) as HTMLElement[];
  let k = 0,
    want = 0,
    t = 0,
    hov = false,
    foc = false;
  const hoverMQ = window.matchMedia("(hover: hover)");
  function paint() {
    const step = STEPS[k];
    const txt = Array.from(step.text);
    cells.forEach((c, i) => {
      c.textContent = txt[i] ?? "";
      /* composition underline on the syllable being built; gone once it is complete */
      c.className = step.cmp === i ? "cmp" : "";
    });
  }
  function tick() {
    t = 0;
    if (k === want) {
      if (k === 0) link!.classList.remove("nm-on");
      return;
    }
    k += want > k ? 1 : -1;
    paint();
    if (k === 0 && want === 0) {
      link!.classList.remove("nm-on");
      return;
    }
    if (k !== want) t = bag.timeout(tick, want > k ? 62 : 35);
  }
  function update() {
    const on = hov || foc;
    bag.clearTimeout(t);
    t = 0;
    if (!motionOK()) {
      want = k = on ? MAX : k;
      paint();
      link!.classList.toggle("nm-on", on);
      if (!on) {
        want = 0;
        t = bag.timeout(() => {
          t = 0;
          if (!(hov || foc)) {
            k = 0;
            paint();
          }
        }, 220);
      }
      return;
    }
    if (on) {
      want = MAX;
      const fresh = !link!.classList.contains("nm-on");
      link!.classList.add("nm-on");
      /* first wait for the Latin letters to roll out (or most of them) */
      t = bag.timeout(tick, fresh && k === 0 ? 170 : k === 0 ? 90 : 0);
    } else {
      want = 0;
      if (k === 0) link!.classList.remove("nm-on");
      else t = bag.timeout(tick, 0);
    }
  }
  bag.on(link, "mouseenter", () => {
    if (hoverMQ.matches) {
      hov = true;
      update();
    }
  });
  bag.on(link, "mouseleave", () => {
    if (hov) {
      hov = false;
      update();
    }
  });
  bag.on(link, "focus", () => {
    let fv = false;
    try {
      fv = link.matches(":focus-visible");
    } catch {
      /* old browsers */
    }
    if (fv) {
      foc = true;
      update();
    }
  });
  bag.on(link, "blur", () => {
    if (foc) {
      foc = false;
      update();
    }
  });
  bag.add(() => {
    link.classList.remove("nm-on");
    k = 0;
    paint();
  });
}
