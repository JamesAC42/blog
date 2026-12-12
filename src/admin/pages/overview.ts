import type { OverviewResponse } from "@/lib/admin/api-types";
import type { SiteLink } from "@/lib/content/schema";
import type { Ctx, Page } from "../context";
import { ago, esc, fmt, IC, led, longDate, spark } from "../dom";
import { seriesName } from "./posts";
import { currentAocYear } from "./setup";

/*
 * 00 overview: the launch checklist (eight things that make the empty site
 * yours, each linking to the page that fixes it), Umami numbers, drafts and
 * the latest posts.
 */

export type UmamiSummary = { visits: number; pageviews: number; visitsAll?: number; online: number | null } | null;
export type Overview = OverviewResponse & { umami?: UmamiSummary };

type Item = { t: string; h: string; ok: boolean; go: string; f?: string };

export function createOverview(ctx: Ctx, copy: { base(): Record<string, string>; baseLinks(): SiteLink[] }): Page {
  const panel = () => ctx.$("#ad-p-overview") as HTMLElement;

  const integ = (n: string) => {
    const all = ctx.S.integrations;
    return Array.isArray(all) ? all.find((i) => i.name === n) || null : null;
  };

  function checklist(): Item[] {
    const base = copy.base();
    const posts = Array.isArray(ctx.S.posts) ? ctx.S.posts : [];
    const ov = ctx.S.overview && ctx.S.overview !== "error" ? ctx.S.overview : null;
    const pub = ov ? ov.posts.published : posts.filter((p) => p.state === "published").length;
    const projects = ctx.S.boot.projects;
    const year = currentAocYear();
    const stars = (ctx.S.boot.settings.aoc.years[String(year)] || []).some((v) => v > 0);
    return [
      { t: "hero line", h: "the sentence at the top of the home page", ok: !!base.hero?.trim(), go: "/admin/site", f: "hero" },
      { t: "about text", h: "a few paragraphs for 05 about", ok: !!base.about?.trim(), go: "/admin/site", f: "about" },
      { t: "first project", h: "shows under 01 now", ok: projects.now.length + projects.before.length > 0, go: "/admin/projects" },
      { t: "first post", h: "published, not draft", ok: pub > 0, go: "/admin/editor" },
      { t: "elsewhere links", h: "github, rss, wherever people find you", ok: copy.baseLinks().length > 0, go: "/admin/site", f: "links" },
      { t: "advent of code progress", h: "stars for " + year, ok: stars, go: "/admin/setup", f: "aoc" },
      { t: "umami connected", h: "views and the 07 telemetry block", ok: !!integ("umami")?.configured, go: "/admin/setup", f: "umami" },
      { t: "github token", h: "for the 02 activity heatmap", ok: !!integ("github")?.configured, go: "/admin/setup", f: "github" },
    ];
  }

  function render() {
    const cl = checklist();
    const n = cl.filter((c) => c.ok).length;
    const posts = Array.isArray(ctx.S.posts) ? ctx.S.posts : [];
    const cats = ctx.S.boot.settings.categories;
    const catName = (id: string) => cats.find((c) => c.id === id)?.name || id;
    const drafts = posts.filter((p) => p.state === "draft").sort((a, b) => ((b.draftUpdatedAt || b.updatedAt) > (a.draftUpdatedAt || a.updatedAt) ? 1 : -1));
    const latest = posts.filter((p) => p.state === "published").sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0)).slice(0, 5);
    const anyViews = posts.some((p) => p.views != null);
    const totalViews = posts.reduce((a, p) => a + (p.views || 0), 0);
    const um = integ("umami");
    const ov = ctx.S.overview && ctx.S.overview !== "error" ? (ctx.S.overview as Overview) : null;
    const stats = ov?.umami || null;
    const umOn = !!um?.configured;
    const loading = ctx.S.posts === null;

    let h =
      '<div class="ad-pin">' +
      `<header class="ad-ph"><h1 id="ad-h-overview" tabindex="-1"><span class="ad-crumb">${longDate(new Date())} · ${n === 8 ? "ready" : "launch prep"}</span>overview</h1>` +
      `<div class="ad-ph-act"><a class="ad-btn ad-k" href="/admin/projects" data-ad-new="project">${IC.plus}add project</a><a class="ad-btn ad-pri ad-k" href="/admin/editor">${IC.plus}new post</a></div></header>` +
      '<section class="ad-sec"><div class="ad-sh"><h2><b>launch</b>the site ships empty. these make it yours.</h2></div>' +
      `<div class="ad-ov-top"><div class="ad-count"><div class="ad-led${n === 8 ? " ad-led-done" : ""}" role="img" aria-label="${n} of 8 done">${led(n)}<span class="ad-of">of</span>${led(8)}</div>` +
      `<div class="ad-meter" aria-hidden="true">${cl.map((c) => `<i class="${c.ok ? "on" : ""}"></i>`).join("")}</div>` +
      `<p>${n === 8 ? "everything is in. ship it." : n === 0 ? "nothing yet. start at the top." : 8 - n + " left before launch"}</p></div>` +
      '<ol class="ad-check">' +
      cl
        .map(
          (c) =>
            `<li class="${c.ok ? "is-done" : ""}"><a class="ad-k ad-inset" href="${c.go}"${c.f ? ` data-ad-focus="${c.f}"` : ""}><span class="ad-ck" aria-hidden="true"></span><span class="ad-ct"><span>${c.t}</span><small>${c.h}</small></span><span class="ad-go">${c.ok ? "done · edit" : "add →"}</span><span class="ad-vh">${c.ok ? ", done" : ", not done"}</span></a></li>`,
        )
        .join("") +
      "</ol></div></section>";
    const v = (x: number | null | undefined) => (umOn ? (x == null ? "—" : fmt(x)) : "0");
    h +=
      `<section class="ad-sec"><div class="ad-sh"><h2><b>umami</b>last 30 days</h2><span class="ad-m ad-mu">${umOn ? (um?.fetchedAt ? "synced " + ago(um.fetchedAt) : "connected") : ctx.S.integrations === null ? "checking…" : "not connected"}</span></div>` +
      '<dl class="ad-specs">' +
      ([
        ["visits", v(stats?.visits), umOn && stats?.visitsAll ? "of " + fmt(stats.visitsAll) : ""],
        ["pageviews", v(stats?.pageviews), ""],
        ["post views", umOn && anyViews ? fmt(totalViews) : v(null), "all time"],
        ["online now", v(stats?.online), umOn && stats?.online ? "you" : ""],
      ] as const)
        .map((c) => `<div><dt>${c[0]}</dt><dd>${c[1]}${c[2] ? `<small>${c[2]}</small>` : ""}</dd></div>`)
        .join("") +
      "</dl></section>";
    h +=
      '<div class="ad-ov-grid"><section class="ad-sec"><div class="ad-sh"><h2><b>drafts</b>in progress</h2><a class="ad-link ad-k" href="/admin/posts" data-ad-filter="draft">all drafts →</a></div>' +
      (loading
        ? '<div class="ad-empty-line"><span>loading…</span></div>'
        : drafts.length
          ? '<ul class="ad-mini">' +
            drafts
              .slice(0, 6)
              .map(
                (p) =>
                  `<li><a class="ad-k ad-inset" href="/admin/editor/${encodeURIComponent(p.id)}"><span class="ad-mt">${esc(p.title || "untitled")}<small>edited ${esc(ago(p.draftUpdatedAt || p.updatedAt))}${p.category ? " · " + esc(catName(p.category)) : ""}${p.series ? " · " + esc(seriesName(p.series)) : ""}</small></span><span class="ad-td">${fmt(p.words)} words</span><span class="ad-link">open →</span></a></li>`,
              )
              .join("") +
            "</ul>"
          : '<div class="ad-empty-line"><span>no drafts. the editor saves one as you type.</span><a class="ad-link ad-acc ad-k" href="/admin/editor">start writing →</a></div>') +
      `</section><section class="ad-sec"><div class="ad-sh"><h2><b>latest</b>${anyViews ? "views from umami, 7 days" : "published"}</h2><a class="ad-link ad-k" href="/admin/posts">all posts →</a></div>` +
      (loading
        ? '<div class="ad-empty-line"><span>loading…</span></div>'
        : latest.length
          ? '<ul class="ad-mini">' +
            latest
              .map((p) => {
                const wk = p.week ? p.week.reduce((a, b) => a + b, 0) : null;
                return `<li><a class="ad-k ad-inset" href="/admin/editor/${encodeURIComponent(p.id)}"><span class="ad-mt">${esc(p.title || "untitled")}<small>${esc(p.date)}${p.views != null ? " · " + fmt(p.views) + " views" : ""}</small></span>${wk != null && p.week ? `<span title="${wk} views in 7 days">${spark(p.week)}</span><span class="ad-td ad-num">+${wk}</span>` : "<span></span><span></span>"}</a></li>`;
              })
              .join("") +
            "</ul>"
          : '<div class="ad-empty-line"><span>nothing published yet.</span><a class="ad-link ad-acc ad-k" href="/admin/editor">write the first post →</a></div>') +
      "</section></div></div>";
    panel().innerHTML = h;
  }

  return { render };
}
