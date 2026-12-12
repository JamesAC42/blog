import { motionOK, svgEl } from "./dom";

/* Two-digit dot-matrix readout (the writing gutter; reusable for other counts). */
const FONT: Record<string, string[]> = {
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

/** Draws into an empty 44x28 svg; returns set(n) and a dispose for pending frames. */
export function makeReadout(svg: SVGSVGElement): { set: (n: number) => void; dispose: () => void } {
  const COLS = 11;
  const dots: SVGCircleElement[][] = [];
  svg.replaceChildren();
  for (let c = 0; c < COLS; c++) {
    dots[c] = [];
    if (c === 5) continue;
    for (let r = 0; r < 7; r++) {
      const el = svgEl("circle", { cx: 2 + c * 4, cy: 2 + r * 4, r: 1.35 });
      svg.appendChild(el);
      dots[c][r] = el;
    }
  }
  function litAt(str: string, c: number, r: number) {
    if (c === 5) return false;
    const digit = str.charAt(c < 5 ? 0 : 1),
      col = c < 5 ? c : c - 6;
    return FONT[digit][r].charAt(col) === "1";
  }
  let shown: string | null = null;
  let timers: number[] = [];
  function paintCol(str: string, c: number, mode?: "hd") {
    if (c === 5) return;
    for (let r = 0; r < 7; r++) dots[c][r].setAttribute("class", mode === "hd" ? "hd" : litAt(str, c, r) ? "on" : "");
  }
  function set(n: number) {
    const str = String(Math.max(0, Math.min(99, Math.floor(n)))).padStart(2, "0");
    if (str === shown) return;
    timers.forEach(clearTimeout);
    timers = [];
    if (shown === null || !motionOK()) {
      for (let c = 0; c < COLS; c++) paintCol(str, c);
      shown = str;
      return;
    }
    shown = str;
    for (let k = 0; k <= COLS; k++) {
      timers.push(
        window.setTimeout(() => {
          if (k < COLS) paintCol(str, k, "hd");
          if (k > 0) paintCol(str, k - 1);
        }, k * 26),
      );
    }
  }
  return {
    set,
    dispose: () => {
      timers.forEach(clearTimeout);
      timers = [];
    },
  };
}
