import type { IntegrationsResponse, MediaListResponse, PostListResponse } from "@/lib/admin/api-types";
import { mountEditor, type EditorHandle } from "@/admin/editor";
import { COPY_FIELDS } from "@/lib/content/copy-fields";
import { api, SIGNED_OUT_EVENT } from "./api";
import type { AdminBoot, AdminState, Ctx, Page } from "./context";
import { attr, closest, esc } from "./dom";
import { createMedia } from "./pages/media";
import { createOverview, type Overview } from "./pages/overview";
import { createPosts } from "./pages/posts";
import { createProjects } from "./pages/projects";
import { createSetup } from "./pages/setup";
import { createSite } from "./pages/site";
import { initials, parsePath, type AdminRoute } from "./shell";

/*
 * The admin app. Mounted once on #ad-root (rendered by the server with the
 * shell); routes are real paths under /admin, navigated with the History API.
 * Returns a cleanup that removes every listener, timer and the editor.
 */

const NAMES: Record<AdminRoute, string> = { overview: "overview", site: "site copy", projects: "projects", posts: "posts", editor: "write", media: "media", setup: "setup" };

export function initAdmin(root: HTMLElement, boot: AdminBoot): () => void {
  const ac = new AbortController();
  const signal = ac.signal;
  const timers = new Set<number>();
  const reducedMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  const $ = <T extends Element = HTMLElement>(s: string, c?: ParentNode) => (c || root).querySelector(s) as T | null;
  const $$ = <T extends Element = HTMLElement>(s: string, c?: ParentNode) => Array.from((c || root).querySelectorAll(s)) as T[];
  const live = $("#ad-live") as HTMLElement;
  const toastEl = $("#ad-toast") as HTMLElement;
  let toastT = 0;
  let route: AdminRoute = "overview";
  let sub: "docs" | null = null;
  let firstRoute = true;
  let pendingFocus: string | null = null;
  let pendingNew = false;
  const rendered: Partial<Record<AdminRoute, boolean>> = {};
  let editor: { handle: EditorHandle; key: string | null } | null = null;
  let leaveGo: (() => void) | null = null;

  const S: AdminState = { boot, posts: null, media: null, integrations: null, overview: null };

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const ctx: Ctx = {
    root,
    signal,
    S,
    $,
    $$,
    motion: () => !reducedMQ.matches,
    say(msg) {
      live.textContent = "";
      later(() => (live.textContent = msg), 30);
    },
    toast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add("is-on");
      window.clearTimeout(toastT);
      toastT = later(() => toastEl.classList.remove("is-on"), msg.length > 48 ? 4200 : 2200);
    },
    navigate: (path) => navigate(path),
    route: () => route,
    invalidate(r) {
      rendered[r] = false;
      if (r !== route || r === "editor") return;
      const panel = $("#ad-p-" + r);
      const a = document.activeElement;
      /* never redraw under the owner's cursor; it is drawn when shown next */
      if (panel && a && panel.contains(a) && (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement)) return;
      if ($("#ad-drawer")?.classList.contains("is-open")) return;
      const y = panel ? panel.scrollTop : 0;
      PAGES[r]?.render();
      rendered[r] = true;
      if (panel) panel.scrollTop = y;
    },
    load,
    bindNames,
    later,
  };

  const site = createSite(ctx);
  const projects = createProjects(ctx, site.base);
  const posts = createPosts(ctx);
  const media = createMedia(ctx);
  const setup = createSetup(ctx);
  const overview = createOverview(ctx, site);
  const PAGES: Partial<Record<AdminRoute, Page>> = { overview, site, projects, posts, media, setup };
  const ALL: Page[] = [site, projects, posts, media, setup, overview];

  async function load(what: "posts" | "media" | "integrations" | "overview") {
    try {
      if (what === "posts") S.posts = (await api<PostListResponse>("/api/admin/posts")).posts;
      else if (what === "media") S.media = await api<MediaListResponse>("/api/admin/media");
      else if (what === "integrations") S.integrations = (await api<IntegrationsResponse>("/api/admin/integrations")).integrations;
      else {
        const ov = await api<Overview>("/api/admin/overview");
        S.overview = ov;
        if (S.integrations === null || S.integrations === "error") if (ov.integrations?.length) S.integrations = ov.integrations;
      }
    } catch {
      if (what === "posts") S.posts = "error";
      else if (what === "media") S.media = "error";
      else if (what === "integrations") S.integrations = S.integrations && S.integrations !== "error" ? S.integrations : "error";
      else S.overview = "error";
    }
    if (signal.aborted) return;
    const deps: Record<typeof what, AdminRoute[]> = { posts: ["posts", "overview", "setup"], media: ["media"], integrations: ["overview", "setup"], overview: ["overview"] };
    deps[what].forEach((r) => ctx.invalidate(r));
  }

  function bindNames() {
    const b = site.base();
    const name = b.name || COPY_FIELDS.name.def;
    const vals: Record<string, string> = { name, badge: b.badge || name };
    $$("[data-ad-bind]").forEach((el) => (el.textContent = vals[attr(el, "data-ad-bind")] || "your name"));
    $(".ad-site")?.setAttribute("data-initials", initials(name));
  }

  /* ---------- editor ---------- */
  function editorHost(postId: string | null) {
    return {
      postId,
      navigate(path: string) {
        const p = parsePath(new URL(path, location.origin).pathname);
        /* the editor created the draft it was opened for: same editor, new address */
        if (editor && editor.key === null && p && p.route === "editor" && p.postId && route === "editor") {
          editor.key = p.postId;
          history.replaceState(null, "", path);
          return;
        }
        navigate(path, true);
      },
      toast: (m: string) => ctx.toast(m),
    };
  }
  function syncEditor(postId: string | null) {
    const host = $("#ad-p-editor") as HTMLElement;
    if (route !== "editor") {
      if (editor) {
        try {
          editor.handle.destroy();
        } catch {
          /* the editor cleans up after itself */
        }
        editor = null;
        host.innerHTML = "";
      }
      return;
    }
    if (sub === "docs") {
      if (!editor) editor = { handle: mountEditor(host, editorHost(null)), key: null };
      editor.handle.openGuide();
      return;
    }
    if (editor && editor.key === postId) return;
    if (editor) {
      try {
        editor.handle.destroy();
      } catch {
        /* ignore */
      }
      host.innerHTML = "";
    }
    editor = { handle: mountEditor(host, editorHost(postId)), key: postId };
  }
  const editorDirty = () => {
    try {
      return !!editor && editor.handle.isDirty();
    } catch {
      return false;
    }
  };

  /* ---------- routing ---------- */
  function show() {
    const p = parsePath(location.pathname) || { route: "overview" as AdminRoute, sub: null, postId: null };
    const r = p.route;
    const changedRoute = r !== route || p.sub !== sub;
    route = r;
    sub = p.sub;
    root.setAttribute("data-route", r);
    if (sub === "docs") root.setAttribute("data-sub", "docs");
    else root.removeAttribute("data-sub");
    $$(".ad-nav a").forEach((a) => {
      if (attr(a, "data-r") === (sub === "docs" ? "docs" : r)) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    ($("#ad-here") as HTMLElement).textContent = sub === "docs" ? "markdown guide" : NAMES[r];
    document.title = `${sub === "docs" ? "markdown guide" : NAMES[r]} · admin`;
    $$(".ad-panel").forEach((el) => (el.hidden = el.id !== "ad-p-" + r));
    projects.closeDrawer();
    hideLeave();
    const side = $("#ad-side") as HTMLElement;
    side.classList.remove("is-open");
    $("#ad-menu")?.setAttribute("aria-expanded", "false");
    const page = PAGES[r];
    if (page && (r === "overview" || r === "media" || !rendered[r])) {
      page.render();
      rendered[r] = true;
    }
    syncEditor(p.postId);
    const panel = $("#ad-p-" + r) as HTMLElement;
    if (pendingFocus) {
      const pf = pendingFocus;
      pendingFocus = null;
      later(() => page?.focus?.(pf), 30);
    } else if (pendingNew) {
      pendingNew = false;
      later(() => projects.openNew("now"), 30);
    } else if (changedRoute && !firstRoute && r !== "editor") {
      panel.scrollTop = 0;
      $("h1", panel)?.focus({ preventScroll: true });
    }
    firstRoute = false;
  }

  function navigate(path: string, replace = false) {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || !parsePath(url.pathname)) {
      location.assign(url.href);
      return;
    }
    const go = () => {
      if (url.pathname + url.search !== location.pathname + location.search) {
        if (replace) history.replaceState(null, "", url.pathname + url.search);
        else history.pushState(null, "", url.pathname + url.search);
      }
      show();
    };
    const target = parsePath(url.pathname);
    const leavingEditor = route === "editor" && editor && !(target?.route === "editor" && (target.sub === "docs" || target.postId === editor.key || sub === "docs"));
    if (leavingEditor && editorDirty()) askLeave(go);
    else go();
  }

  /* ---------- leave confirm (admin style, no window.confirm) ---------- */
  function askLeave(go: () => void, what = "leave with unsaved changes?", yes = "yes, leave") {
    const box = $("#ad-leave") as HTMLElement;
    leaveGo = go;
    box.innerHTML = `<span class="ad-confirm"><span id="ad-leave-t">${esc(what)}</span><button class="ad-btn ad-warn ad-k" type="button" data-ad-leave-yes>${esc(yes)}</button><button class="ad-btn ad-ghost ad-k" type="button" data-ad-leave-no>keep editing</button></span>`;
    box.hidden = false;
    $("[data-ad-leave-no]", box)?.focus();
  }
  function hideLeave() {
    const box = $("#ad-leave");
    if (box && !box.hidden) {
      box.hidden = true;
      box.innerHTML = "";
    }
    leaveGo = null;
  }
  const anyDirty = () => editorDirty() || ALL.some((p) => p.dirty?.());

  async function signOut() {
    try {
      await api("/api/admin/auth/logout", { method: "POST" });
    } catch {
      /* the cookie is cleared server side; go anyway */
    }
    location.replace("/login");
  }

  function toggleTheme(btn: HTMLElement) {
    const d = document.documentElement;
    const cur = d.getAttribute("data-theme");
    const now = cur === "dark" || cur === "light" ? cur : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const next = now === "dark" ? "light" : "dark";
    const set = () => {
      d.setAttribute("data-theme", next);
      try {
        localStorage.setItem("theme", next);
      } catch {
        /* private mode */
      }
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready: Promise<void> } };
    if (!doc.startViewTransition || !ctx.motion()) return set();
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    d.classList.add("vt-theme");
    d.style.setProperty("--vt-x", x + "px");
    d.style.setProperty("--vt-y", y + "px");
    d.style.setProperty("--vt-r", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + "px");
    const t = doc.startViewTransition(set);
    t.ready.catch(() => {});
    t.finished.catch(() => {}).then(() => d.classList.remove("vt-theme"));
  }

  /* ---------- delegated events ---------- */
  const inEditor = (t: Element) => !!t.closest("#ad-p-editor");
  const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => root.addEventListener(type, fn, { signal });

  on("mousedown", (e) => {
    if (closest(e.target, ".ad-wx-sug")) e.preventDefault();
  });
  on("click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    let el: HTMLElement | null;
    if (closest(t, "[data-ad-leave-yes]")) {
      const go = leaveGo;
      hideLeave();
      go?.();
      return;
    }
    if (closest(t, "[data-ad-leave-no]")) {
      hideLeave();
      return;
    }
    if (closest(t, "#ad-signout")) {
      if (anyDirty()) askLeave(() => void signOut(), "sign out with unsaved changes?", "yes, sign out");
      else void signOut();
      return;
    }
    if ((el = closest(t, "#ad-theme"))) {
      toggleTheme(el);
      return;
    }
    if ((el = closest(t, "#ad-menu"))) {
      const side = $("#ad-side") as HTMLElement;
      const open = !side.classList.contains("is-open");
      side.classList.toggle("is-open", open);
      el.setAttribute("aria-expanded", String(open));
      if (open) {
        side.style.setProperty("--ad-navh", ($("#ad-nav") as HTMLElement).offsetHeight + "px");
        ($(".ad-nav a[aria-current]") || $(".ad-nav a"))?.focus();
      }
      return;
    }
    /* links inside the admin navigate without a reload */
    const a = closest<HTMLAnchorElement>(t, "a[href]");
    if (a && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !a.target && !a.hasAttribute("download")) {
      const url = new URL(a.href, location.href);
      if (url.origin === location.origin && parsePath(url.pathname)) {
        e.preventDefault();
        if (a.hasAttribute("data-ad-focus")) pendingFocus = attr(a, "data-ad-focus");
        if (a.hasAttribute("data-ad-new")) pendingNew = true;
        if (a.hasAttribute("data-ad-filter")) {
          posts.filter(attr(a, "data-ad-filter"));
          rendered.posts = false;
        } else if (parsePath(url.pathname)?.route === "posts" && route !== "posts") {
          posts.filter("all");
          rendered.posts = false;
        }
        navigate(url.pathname + url.search);
        return;
      }
    }
    if (inEditor(t)) return;
    for (const p of ALL) if (p.click?.(e, t)) return;
  });
  on("input", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || inEditor(t)) return;
    for (const p of ALL) if (p.input?.(e, t)) return;
  });
  on("change", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || inEditor(t)) return;
    for (const p of ALL) if (p.change?.(e, t)) return;
  });
  on("keydown", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (e.key === "Escape" && leaveGo) {
      e.preventDefault();
      hideLeave();
      return;
    }
    if (inEditor(t)) return;
    for (const p of ALL) if (p.keydown?.(e, t)) return;
    if (e.key === "Escape") {
      const pg = PAGES[route];
      if (pg?.escape?.()) return;
      const side = $("#ad-side") as HTMLElement;
      if (side.classList.contains("is-open")) {
        side.classList.remove("is-open");
        const mb = $("#ad-menu");
        mb?.setAttribute("aria-expanded", "false");
        mb?.focus();
      }
    }
  });
  on("submit", (e) => e.preventDefault());
  on("focusin", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t) for (const p of ALL) p.focusin?.(e, t);
  });
  on("focusout", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t) for (const p of ALL) p.focusout?.(e, t);
  });
  window.addEventListener("popstate", () => {
    if (route === "editor" && editorDirty()) {
      const p = parsePath(location.pathname);
      if (!(p?.route === "editor" && (p.postId === editor?.key || p.sub === "docs"))) {
        /* stay until the owner decides */
        const back = location.href;
        const prev = editor?.key ? `/admin/editor/${editor.key}` : "/admin/editor";
        history.pushState(null, "", prev);
        askLeave(() => {
          history.replaceState(null, "", back);
          show();
        });
        return;
      }
    }
    show();
  }, { signal });
  window.addEventListener(
    "beforeunload",
    (e) => {
      if (anyDirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    },
    { signal },
  );
  window.addEventListener(SIGNED_OUT_EVENT, () => location.replace("/login?next=" + encodeURIComponent(location.pathname)), { signal });

  /* ---------- start ---------- */
  bindNames();
  show();
  void load("posts");
  void load("media");
  void load("integrations");
  void load("overview");

  return () => {
    ac.abort();
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    window.clearTimeout(toastT);
    if (editor) {
      try {
        editor.handle.destroy();
      } catch {
        /* ignore */
      }
      editor = null;
    }
    ALL.forEach((p) => p.destroy?.());
  };
}
