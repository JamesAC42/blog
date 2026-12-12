/*
 * The telemetry section's 24-hour dial: geometry shared by the server (first
 * paint, in UTC) and the browser (turned to the visitor's own hours).
 * Numbers from the mockup's generator (/home/user/work/tx-build/build.js).
 */

export const DIAL_R0 = 28;
export const DIAL_L = 46;

export type DialLine = { x1: string; y1: string; x2: string; y2: string };
export type Dial = {
  /** busiest hour, or -1 when every hour is empty */
  peak: number;
  bars: (DialLine & { h: number; v: number; zero: boolean; pk: boolean })[];
  hits: (DialLine & { h: number; v: number })[];
  /** where the peak's label goes */
  label: { x: string; y: string; anchor: "start" | "end" } | null;
};

const f = (n: number) => n.toFixed(1);
export const pad2 = (n: number) => (n < 10 ? "0" : "") + n;

export function dial(hours: readonly number[]): Dial {
  const H = Array.from({ length: 24 }, (_, h) => Math.max(0, hours[h] || 0));
  let peak = -1;
  H.forEach((v, h) => { if (v > 0 && (peak < 0 || v > H[peak])) peak = h; });
  const max = peak >= 0 ? H[peak] : 1;
  const R0 = DIAL_R0, L = DIAL_L;
  const angle = (h: number) => (h / 24) * 2 * Math.PI - Math.PI / 2;
  const bars = H.map((v, h) => {
    const a = angle(h), cs = Math.cos(a), sn = Math.sin(a);
    const r1 = R0 + (v ? Math.max(3, (v / max) * L) : 0.01);
    return { h, v, zero: !v, pk: h === peak, x1: f(cs * R0), y1: f(sn * R0), x2: f(cs * r1), y2: f(sn * r1) };
  });
  const hits = H.map((v, h) => {
    const a = angle(h), cs = Math.cos(a), sn = Math.sin(a);
    return { h, v, x1: f(cs * (R0 - 4)), y1: f(sn * (R0 - 4)), x2: f(cs * (R0 + L + 4)), y2: f(sn * (R0 + L + 4)) };
  });
  let label: Dial["label"] = null;
  if (peak >= 0) {
    const a = angle(peak), cs = Math.cos(a);
    // the mockup's peak sat on the right; a peak on the left side reads out to the left
    label = cs >= -0.01
      ? { x: f(cs * (R0 + L) + 6), y: f(Math.sin(a) * (R0 + L) + 4), anchor: "start" }
      : { x: f(cs * (R0 + L) - 6), y: f(Math.sin(a) * (R0 + L) + 4), anchor: "end" };
  }
  return { peak, bars, hits, label };
}

export function dialLabel(hours: readonly number[], peak: number): string {
  return "visits by hour over 30 days" + (peak >= 0 ? `, busiest at ${pad2(peak)}:00 with ${hours[peak]} ${hours[peak] === 1 ? "visit" : "visits"}` : "");
}
