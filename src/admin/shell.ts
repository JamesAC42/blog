import { barcode, esc } from "./dom";

/*
 * The admin shell (sidebar, empty panels, drawer, toast) as an HTML string, so
 * the server renders it before any script runs and the client module fills the
 * panels. Same DOM as the mockup's #ad-root.
 */

export type AdminRoute = "overview" | "site" | "projects" | "posts" | "editor" | "media" | "setup";

export type ShellProps = {
  /** name for the sidebar (copy "name") */
  name: string;
  /** name printed on the build label (copy "badge") */
  badge: string;
  lot: string;
  built: string;
};

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .map((w) => w[0] || "")
      .join("")
      .slice(0, 2) || "··"
  ).toUpperCase();
}

/** The label's top line, barcode and LOT line (sidebar and sign-in). */
export function labelHTML(badge: string, lot: string, built: string, bc = barcode(lot)): string {
  return (
    `<div class="ad-label-top"><b class="ad-label-name" data-ad-bind="badge">${esc(badge || "your name")}</b><span class="ad-label-rule" aria-hidden="true"></span></div>` +
    `<svg class="ad-bc" data-ad-bc viewBox="0 0 179 22" preserveAspectRatio="none" aria-hidden="true" focusable="false">${bc}</svg>` +
    `<p class="ad-label-lot"><span>LOT ${esc(lot)}</span>${built ? `<span>BUILT ${esc(built)}</span>` : ""}</p>`
  );
}

const NAV: [string, string, string, string, string?][] = [
  ["/admin", "overview", "00", "overview"],
  ["/admin/site", "site", "01", "site copy", '<span class="ad-badge" id="ad-nav-chg"></span>'],
  ["/admin/projects", "projects", "02", "projects"],
  ["/admin/posts", "posts", "03", "posts"],
  ["/admin/editor", "editor", "04", "write"],
  ["/admin/media", "media", "05", "media"],
  ["/admin/setup", "setup", "06", "setup"],
];

export function shellHTML(p: ShellProps): string {
  const nav = (n: (typeof NAV)[number]) =>
    `<li><a class="ad-k ad-inset" href="${n[0]}" data-r="${n[1]}" title="${n[1] === "editor" ? "write" : n[3]}"><b class="ad-code">${n[2]}</b><span>${n[3]}</span>${n[4] || ""}</a></li>`;
  const panel = (r: string) => `<section class="ad-panel" id="ad-p-${r}" aria-labelledby="ad-h-${r}" hidden></section>`;
  return (
    `<aside class="ad-side" id="ad-side">` +
    `<div class="ad-side-top">` +
    `<a class="ad-site ad-k" href="/admin" data-initials="${esc(initials(p.name))}"><span data-ad-bind="name">${esc(p.name || "your name")}</span><small>admin</small></a>` +
    `<span class="ad-here" id="ad-here">overview</span>` +
    `<button class="ad-btn ad-menu-btn ad-k" type="button" id="ad-menu" aria-expanded="false" aria-controls="ad-nav">menu</button>` +
    `</div>` +
    `<nav class="ad-nav" id="ad-nav" aria-label="Admin"><ol>${NAV.map(nav).join("")}</ol>` +
    `<div class="ad-sep" aria-hidden="true"></div>` +
    `<ol><li><a class="ad-k ad-inset" href="/admin/docs" data-r="docs" title="markdown guide"><b class="ad-code">md</b><span>markdown guide</span></a></li></ol></nav>` +
    `<div class="ad-side-foot">` +
    `<div class="ad-label" aria-label="build label">${labelHTML(p.badge, p.lot, p.built)}</div>` +
    `<div class="ad-foot-row">` +
    `<button class="ad-theme ad-k" type="button" id="ad-theme" aria-label="switch theme" title="switch theme"><i></i></button>` +
    `<span class="ad-foot-links"><a class="ad-link ad-k" href="/" target="_blank" rel="noopener">view site ↗</a><button class="ad-link ad-k" type="button" id="ad-signout">sign out</button></span>` +
    `</div></div></aside>` +
    `<div class="ad-main" id="ad-main">` +
    panel("overview") +
    panel("site") +
    panel("projects") +
    panel("posts") +
    `<section class="ad-panel ad-panel-editor" id="ad-p-editor" hidden></section>` +
    panel("media") +
    panel("setup") +
    `</div>` +
    `<aside class="ad-drawer" id="ad-drawer" aria-labelledby="ad-dr-h" aria-hidden="true"></aside>` +
    `<div class="ad-leave" id="ad-leave" role="alertdialog" aria-labelledby="ad-leave-t" hidden></div>` +
    `<div class="ad-toast" id="ad-toast" role="status" aria-live="polite"></div>` +
    `<div class="ad-vh" id="ad-live" aria-live="assertive"></div>`
  );
}

/** Admin path -> route. Returns null for a path the admin does not have. */
export function parsePath(pathname: string): { route: AdminRoute; sub: "docs" | null; postId: string | null } | null {
  const parts = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  if (parts[0] !== "admin") return null;
  const [, a, b, ...rest] = parts;
  if (rest.length) return null;
  if (!a) return { route: "overview", sub: null, postId: null };
  if (a === "editor") {
    if (b && !/^[A-Za-z0-9_-]{1,64}$/.test(b)) return null;
    return { route: "editor", sub: null, postId: b ? b : null };
  }
  if (b) return null;
  if (a === "docs") return { route: "editor", sub: "docs", postId: null };
  if (a === "site" || a === "projects" || a === "posts" || a === "media" || a === "setup") return { route: a, sub: null, postId: null };
  return null;
}
