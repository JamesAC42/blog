import { motionOK } from "./dom";

/* ---------- theme (mockup: toggleTheme with the themeVT guard) ---------- */

type VT = { ready: Promise<void>; finished: Promise<void>; skipTransition(): void };
type DocWithVT = Document & { startViewTransition?: (cb: () => void) => VT };

function store(k: string, v: string) {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
}

export function currentTheme(): "dark" | "light" {
  const t = document.documentElement.getAttribute("data-theme");
  if (t === "dark" || t === "light") return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function setTheme(t: string) {
  document.documentElement.setAttribute("data-theme", t);
  store("theme", t);
}

let themeVT: VT | null = null;

export function toggleTheme(): void {
  const root = document.documentElement;
  const doc = document as DocWithVT;
  const next = currentTheme() === "dark" ? "light" : "dark";
  if (typeof doc.startViewTransition !== "function" || !motionOK()) {
    setTheme(next);
    return;
  }
  /* a second toggle while the reveal is still running must not start a second view transition (it can take the tab down): finish the first, then switch plainly */
  if (themeVT) {
    try {
      themeVT.skipTransition();
    } catch {
      /* already done */
    }
    setTheme(next);
    return;
  }
  const btn = document.getElementById("theme-btn");
  const r = btn ? btn.getBoundingClientRect() : { left: innerWidth, top: 0, width: 0, height: 0 };
  const x = r.left + r.width / 2,
    y = r.top + r.height / 2;
  const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add("vt-theme");
  /* the reveal is a CSS animation on the new snapshot, so the transition itself owns its lifetime */
  root.style.setProperty("--vt-x", x + "px");
  root.style.setProperty("--vt-y", y + "px");
  root.style.setProperty("--vt-r", rad + "px");
  const t = (themeVT = doc.startViewTransition(() => setTheme(next)));
  t.ready.catch(() => {});
  t.finished
    .catch(() => {})
    .then(() => {
      if (themeVT === t) themeVT = null;
      root.classList.remove("vt-theme");
    });
}
