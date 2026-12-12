/*
 * Markup strings shared by the watching section's server component and its
 * client module (the readout's key is drawn by the server and restored by the
 * browser).
 */

export type ShelfLabels = { done: string; prog: string; plan: string; fav: string; score: string; mean: string };

export function esc(s: string | number): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
}

/** Phase glyph: an empty ring (planned), a half disc (in progress) or a disc (finished; accent-2 for a favourite). */
export function glyph(k: "done" | "prog" | "plan", d: number, fav?: boolean): string {
  const c = d / 2, r = d / 2 - 0.5;
  const body =
    k === "plan"
      ? `<circle class="r" cx="${c}" cy="${c}" r="${r}"/>`
      : k === "prog"
        ? `<circle class="r" cx="${c}" cy="${c}" r="${r}"/><path class="f" d="M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}Z"/>`
        : `<circle class="${fav ? "fv" : "f"}" cx="${c}" cy="${c}" r="${r}"/>`;
  return `<svg class="wx-gl" width="${d}" height="${d}" viewBox="0 0 ${d} ${d}" aria-hidden="true">${body}</svg>`;
}

/** The readout when nothing is pointed at: the key and the score ramp. */
export function keyHtml(L: ShelfLabels): string {
  return (
    `<div class="wx-key"><span>${glyph("plan", 9)}${esc(L.plan)}</span><span>${glyph("prog", 9)}${esc(L.prog)}</span><span>${glyph("done", 9)}${esc(L.done)}</span><span>${glyph("done", 9, true)}${esc(L.fav)}</span></div>` +
    `<div class="wx-ramp">${esc(L.score)} <svg width="58" height="9" viewBox="0 0 58 9" aria-hidden="true"><circle class="f" cx="4.5" cy="4.5" r="3.5" fill-opacity=".5"/><circle class="f" cx="16.5" cy="4.5" r="3.5" fill-opacity=".62"/><circle class="f" cx="28.5" cy="4.5" r="3.5" fill-opacity=".75"/><circle class="f" cx="40.5" cy="4.5" r="3.5" fill-opacity=".88"/><circle class="f" cx="52.5" cy="4.5" r="3"/><circle class="o" cx="52.5" cy="4.5" r="4"/></svg> 6–10</div>`
  );
}

const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "2026-12-03" -> "3 dec 2026" */
export function dayText(s: string | null): string {
  if (!s) return "";
  const p = s.split("-");
  return (+p[2] || 1) + " " + MON[(+p[1] || 1) - 1] + " " + p[0];
}
export function num(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** What a dot's state reads as: "finished 2017 · 9/10", "in progress · 3 of 12", "planned". */
export function stateLine(x: { k: "done" | "prog" | "plan"; done: string | null; sc: number; paused: boolean; p: number; e: number | null }, L: ShelfLabels): string {
  if (x.k === "done") return L.done + (x.done ? " " + x.done.slice(0, 4) : "") + (x.sc ? " · " + x.sc + "/10" : "");
  if (x.k === "prog") return (x.paused ? "paused" : L.prog) + " · " + (x.p || 0) + (x.e ? " of " + x.e : " eps");
  return L.plan;
}
