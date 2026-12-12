import type { AdminPost } from "@/lib/admin/api-types";
import { aocYearOf } from "@/lib/content/schema";
import { api, errText } from "../api";
import type { Ctx, Page } from "../context";
import { ago, attr, closest, esc, fmt, IC, spark } from "../dom";

/*
 * 03 posts: every post with its state, search, filters, sorting and pages.
 * A row opens the editor; the ✕ beside a row deletes the post after a confirm.
 */

type SortKey = "title" | "date" | "views";

export const seriesName = (s: string) => {
  const y = aocYearOf(s);
  return y ? `advent of code ${y}` : s;
};
/** date used for sorting and display: the publication date, else the last edit */
export const postDate = (p: AdminPost) => p.date || (p.draftUpdatedAt || p.updatedAt).slice(0, 10);

export function createPosts(ctx: Ctx): Page & { filter(status: string): void } {
  const { $, $$ } = ctx;
  const panel = () => $("#ad-p-posts") as HTMLElement;
  const P = { status: "all", cat: "all", q: "", sort: "date" as SortKey, dir: -1, page: 0 };
  let confirmId: string | null = null;

  const list = (): AdminPost[] => (Array.isArray(ctx.S.posts) ? ctx.S.posts : []);
  const cats = () => ctx.S.boot.settings.categories;
  const sortAttr = (k: SortKey) => (P.sort === k ? (P.dir > 0 ? "ascending" : "descending") : "none");
  const arrow = (k: SortKey) => (P.sort === k ? (P.dir > 0 ? " ↑" : " ↓") : "");

  function head(counts: Record<string, number>) {
    return `<div class="ad-pin"><header class="ad-ph"><h1 id="ad-h-posts" tabindex="-1"><span class="ad-crumb">${counts.published} published · ${counts.scheduled} scheduled · ${counts.draft} drafts</span>posts</h1><div class="ad-ph-act"><a class="ad-btn ad-k" href="/admin/docs">markdown guide</a><a class="ad-btn ad-pri ad-k" href="/admin/editor">${IC.plus}new post</a></div></header>`;
  }

  function render() {
    const all = list();
    const counts: Record<string, number> = { all: all.length, published: 0, scheduled: 0, draft: 0 };
    all.forEach((p) => (counts[p.state] = (counts[p.state] || 0) + 1));
    let h = head(counts);
    if (ctx.S.posts === null) {
      panel().innerHTML = h + '<div class="ad-none-row">loading posts…</div></div>';
      return;
    }
    if (ctx.S.posts === "error") {
      panel().innerHTML = h + '<div class="ad-none-row">posts could not be loaded. <button class="ad-link ad-acc ad-k" type="button" data-ad-reload="posts" style="background:none;border:0;padding:0;cursor:pointer">try again</button></div></div>';
      return;
    }
    if (!all.length) {
      h += `<div class="ad-empty"><span class="ad-empty-glyph">${IC.page}</span><h3>nothing written yet</h3><p>the editor saves a draft as you type. publish when it reads right, or schedule it for later.</p><a class="ad-btn ad-pri ad-k" href="/admin/editor">${IC.plus}write the first post</a><a class="ad-link ad-k" href="/admin/docs">what the markdown can do →</a></div></div>`;
      panel().innerHTML = h;
      return;
    }
    h +=
      `<div class="ad-tools"><div class="ad-search ad-f" style="margin:0;padding:0 0 0">${IC.search}<label class="ad-vh" for="ad-q">search posts</label><input id="ad-q" class="ad-in" type="search" placeholder="search titles" value="${esc(P.q)}" autocomplete="off"></div>` +
      '<div class="ad-seg" role="group" aria-label="status">' +
      [["all", "all"], ["published", "published"], ["scheduled", "scheduled"], ["draft", "drafts"]]
        .map((o) => `<button type="button" class="ad-k" data-pf="status" data-v="${o[0]}" aria-pressed="${P.status === o[0]}">${o[1]}<span class="ad-c">${counts[o[0]] || 0}</span></button>`)
        .join("") +
      "</div>" +
      (cats().length
        ? '<div class="ad-seg" role="group" aria-label="category">' +
          [["all", "any category"], ...cats().map((c) => [c.id, c.name])]
            .map((o) => `<button type="button" class="ad-k" data-pf="cat" data-v="${esc(o[0])}" aria-pressed="${P.cat === o[0]}">${esc(o[1])}</button>`)
            .join("") +
          "</div>"
        : "") +
      "</div>";
    h +=
      `<div class="ad-tbl" role="table" aria-label="posts"><div class="ad-tr ad-th" role="row"><span role="columnheader">status</span><span role="columnheader"><button type="button" class="ad-k" data-sort="title" aria-sort="${sortAttr("title")}">title${arrow("title")}</button></span><span role="columnheader">category</span><span role="columnheader"><button type="button" class="ad-k" data-sort="date" aria-sort="${sortAttr("date")}">date${arrow("date")}</button></span><span role="columnheader">read</span><span role="columnheader" style="justify-self:end"><button type="button" class="ad-k" data-sort="views" aria-sort="${sortAttr("views")}">views${arrow("views")}</button></span></div><div id="ad-rows"></div></div><div class="ad-pager" id="ad-pager"></div></div>`;
    panel().innerHTML = h;
    renderRows();
  }

  function rowHTML(p: AdminPost) {
    if (confirmId === p.id) {
      return `<div class="ad-trw" role="presentation" data-id="${esc(p.id)}"><div class="ad-tr ad-tconfirm" role="row"><span role="cell" class="ad-confirm">delete “${esc(p.title || "untitled")}”? <button class="ad-btn ad-warn ad-k" type="button" data-ad-pdel-yes="${esc(p.id)}">yes, delete</button><button class="ad-btn ad-ghost ad-k" type="button" data-ad-pdel-no>keep</button></span></div></div>`;
    }
    const catName = cats().find((c) => c.id === p.category)?.name || p.category;
    const smalls = (p.series ? `<small>${esc(seriesName(p.series))}</small>` : "") + (p.hasChanges ? "<small>unpublished changes</small>" : "");
    const views =
      p.state === "published"
        ? p.views == null
          ? ""
          : (p.week ? spark(p.week) : "") + `<b>${fmt(p.views)}</b>`
        : '<span class="ad-mu">not live</span>';
    const date = p.state === "draft" ? `<span title="last edited">${esc(ago(p.draftUpdatedAt || p.updatedAt))}</span>` : esc(p.date);
    return (
      `<div class="ad-trw" role="presentation" data-id="${esc(p.id)}"><a class="ad-tr ad-k ad-inset" role="row" href="/admin/editor/${encodeURIComponent(p.id)}"><span role="cell" class="ad-st" data-s="${p.state}"><i></i>${p.state}</span><span role="cell" class="ad-tt">${esc(p.title || "untitled")}${smalls}</span><span role="cell" class="ad-td">${esc(catName)}</span><span role="cell" class="ad-td">${date}</span><span role="cell" class="ad-td" title="${fmt(p.words)} words">${p.minutes} min</span><span role="cell" class="ad-td ad-r">${views}</span></a>` +
      `<button class="ad-x ad-k ad-tdel" type="button" data-ad-pdel="${esc(p.id)}" aria-label="delete ${esc(p.title || "untitled")}" title="delete">✕</button></div>`
    );
  }

  function renderRows() {
    const rows = $("#ad-rows");
    const pager = $("#ad-pager");
    if (!rows || !pager) return;
    const q = P.q.trim().toLowerCase();
    const items = list().filter((p) => (P.status === "all" || p.state === P.status) && (P.cat === "all" || p.category === P.cat) && (!q || p.title.toLowerCase().includes(q)));
    const key = (p: AdminPost): string | number => (P.sort === "title" ? p.title.toLowerCase() : P.sort === "views" ? (p.views ?? -1) : postDate(p));
    items.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      return (x < y ? -1 : x > y ? 1 : 0) * P.dir;
    });
    const per = 20;
    const pages = Math.max(1, Math.ceil(items.length / per));
    if (P.page >= pages) P.page = pages - 1;
    const slice = items.slice(P.page * per, P.page * per + per);
    rows.innerHTML = slice.length
      ? slice.map(rowHTML).join("")
      : '<div class="ad-none-row">no posts match. <button class="ad-link ad-acc ad-k" type="button" data-ad-clear style="background:none;border:0;padding:0;cursor:pointer">clear filters</button></div>';
    const anyViews = list().some((p) => p.views != null);
    pager.innerHTML =
      `<span>${items.length ? `${P.page * per + 1}–${P.page * per + slice.length} of ${items.length}` : "0 of 0"}${anyViews ? " · views from umami" : ""}</span>` +
      `<div><button class="ad-btn ad-k" type="button" data-page="-1"${P.page === 0 ? " disabled" : ""}>← newer</button><span class="ad-td" style="padding:0 6px;line-height:28px">${P.page + 1} / ${pages}</span><button class="ad-btn ad-k" type="button" data-page="1"${P.page >= pages - 1 ? " disabled" : ""}>older →</button></div>`;
  }

  async function remove(id: string) {
    const p = list().find((x) => x.id === id);
    const btn = $(`[data-ad-pdel-yes="${CSS.escape(id)}"]`);
    if (btn instanceof HTMLButtonElement) btn.disabled = true;
    try {
      await api(`/api/admin/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (Array.isArray(ctx.S.posts)) ctx.S.posts = ctx.S.posts.filter((x) => x.id !== id);
      confirmId = null;
      render();
      $("#ad-h-posts")?.focus({ preventScroll: true });
      ctx.toast("deleted " + (p?.title || "untitled"));
      ctx.invalidate("overview");
      ctx.invalidate("setup");
      ctx.invalidate("media");
    } catch (e) {
      if (btn instanceof HTMLButtonElement) btn.disabled = false;
      ctx.toast("not deleted · " + errText(e));
    }
  }

  return {
    render,
    filter(status) {
      P.status = status;
      P.page = 0;
    },
    click(_e, t) {
      let el: HTMLElement | null;
      if ((el = closest(t, "[data-pf]"))) {
        const k = attr(el, "data-pf");
        if (k === "status") P.status = attr(el, "data-v");
        else P.cat = attr(el, "data-v");
        P.page = 0;
        $$(`[data-pf="${k}"]`).forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
        renderRows();
        return true;
      }
      if ((el = closest(t, "[data-sort]"))) {
        const sk = attr(el, "data-sort") as SortKey;
        if (P.sort === sk) P.dir = -P.dir;
        else {
          P.sort = sk;
          P.dir = sk === "title" ? 1 : -1;
        }
        render();
        $(`[data-sort="${sk}"]`)?.focus();
        return true;
      }
      if ((el = closest(t, "[data-page]"))) {
        P.page += +attr(el, "data-page");
        renderRows();
        return true;
      }
      if (closest(t, "[data-ad-clear]")) {
        P.status = "all";
        P.cat = "all";
        P.q = "";
        render();
        return true;
      }
      if (closest(t, '[data-ad-reload="posts"]')) {
        ctx.S.posts = null;
        render();
        void ctx.load("posts");
        return true;
      }
      if ((el = closest(t, "[data-ad-pdel]"))) {
        confirmId = attr(el, "data-ad-pdel");
        renderRows();
        $("[data-ad-pdel-yes]")?.focus();
        return true;
      }
      if (closest(t, "[data-ad-pdel-no]")) {
        const id = confirmId;
        confirmId = null;
        renderRows();
        if (id) $(`[data-ad-pdel="${CSS.escape(id)}"]`)?.focus();
        return true;
      }
      if ((el = closest(t, "[data-ad-pdel-yes]"))) {
        void remove(attr(el, "data-ad-pdel-yes"));
        return true;
      }
      return false;
    },
    input(_e, t) {
      if (t.id === "ad-q" && t instanceof HTMLInputElement) {
        P.q = t.value;
        P.page = 0;
        renderRows();
        return true;
      }
      return false;
    },
    escape() {
      if (confirmId) {
        const id = confirmId;
        confirmId = null;
        renderRows();
        $(`[data-ad-pdel="${CSS.escape(id)}"]`)?.focus();
        return true;
      }
      return false;
    },
  };
}
