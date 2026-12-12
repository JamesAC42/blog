import type { CopyResponse } from "@/lib/admin/api-types";
import { COPY_GROUPS, COPY_TOGGLES, type CopyField, type CopyGroup } from "@/lib/content/copy-fields";
import type { CopyDoc, SiteLink } from "@/lib/content/schema";
import { api, errText } from "../api";
import type { Ctx, Page } from "../context";
import { ago, attr, clone, closest, esc, handle, IC, wc } from "../dom";
import { EASE, sortable } from "../sortable";

/*
 * 01 site copy: every string of the public site, grouped by where it appears,
 * with the page minimap and the unsaved-changes bar. Edits stay in the page
 * until they are saved as a draft (kept on the server, not live) or published.
 */

type Flat = Record<string, string>;
type FieldInfo = (CopyField & { g: string }) | { g: string; tog: 1; l: string; max?: undefined; md?: undefined };

const FIELDS: Record<string, FieldInfo> = {};
for (const g of COPY_GROUPS) {
  for (const item of g.f) {
    if ("row" in item) for (const f of item.f) FIELDS[f.k] = { ...f, g: g.id };
    else if ("togs" in item) for (const t of item.togs) FIELDS[t.k] = { g: g.id, tog: 1, l: t.l };
    else if ("k" in item) FIELDS[item.k] = { ...item, g: g.id };
  }
}
const COPY_FIELDS_NAME_DEF = (FIELDS.name as CopyField).def;
const isTog = (f: FieldInfo): f is { g: string; tog: 1; l: string } => "tog" in f;

export function toFlat(doc: CopyDoc | null | undefined): Flat {
  const out: Flat = {};
  for (const k of Object.keys(FIELDS)) {
    const f = FIELDS[k];
    if (isTog(f)) out[k] = doc?.toggles?.[k] === false ? "off" : "on";
    else out[k] = doc?.text?.[k] ?? "";
  }
  return out;
}
export function toDoc(flat: Flat, links: SiteLink[]): CopyDoc {
  const text: Record<string, string> = {};
  const toggles: Record<string, boolean> = {};
  for (const k of Object.keys(flat)) {
    const f = FIELDS[k];
    if (!f) continue;
    if (isTog(f)) toggles[k] = flat[k] !== "off";
    else if (flat[k].trim() !== "") text[k] = flat[k];
  }
  for (const k of COPY_TOGGLES) if (!(k in toggles)) toggles[k] = true;
  const ls = links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.label || l.url);
  return { text, toggles, links: ls };
}

const BLOCKS: [string, string, string?][] = [
  ["meta", "tab", "ad-mb-tab"], ["header", "header"], ["hero", "hero", "ad-mb-hero"], ["s1", "01 now", "ad-mb-sec"], ["s2", "02 activity", "ad-mb-sec"],
  ["s3", "03 before", "ad-mb-sec"], ["s4", "04 writing", "ad-mb-sec"], ["s5", "05 about", "ad-mb-sec"], ["wx", "06 watching", "ad-mb-sec"], ["s6", "07 telemetry", "ad-mb-sec"], ["footer", "footer"],
];

export type SitePage = Page & {
  /** published values (flat) and links, for the other pages */
  base(): Flat;
  baseLinks(): SiteLink[];
  changes(): number;
};

export function createSite(ctx: Ctx): SitePage {
  const { $, $$ } = ctx;
  const panel = () => $("#ad-p-site") as HTMLElement;
  let base: Flat = toFlat(ctx.S.boot.copy);
  let baseLinks: SiteLink[] = clone(ctx.S.boot.copy.links);
  let copy: Flat = ctx.S.boot.copyDraft ? toFlat(ctx.S.boot.copyDraft) : clone(base);
  let links: SiteLink[] = ctx.S.boot.copyDraft ? clone(ctx.S.boot.copyDraft.links) : clone(baseLinks);
  /** snapshot of what the server holds as draft ("" = no draft) */
  let draftSnap = ctx.S.boot.copyDraft ? snap() : "";
  let draftAt: string | null = null;
  let lastN = -1;
  let confirmKind: "discard" | "publish" | null = null;
  let busy = false;
  let focusG: string | null = null;
  let scrollRaf = 0;

  function snap() {
    return JSON.stringify(toDoc(copy, links));
  }
  const drafted = () => draftSnap !== "" && draftSnap === snap();
  const changed = (k: string) => copy[k] !== base[k];
  const linksChanged = () => JSON.stringify(links) !== JSON.stringify(baseLinks);
  const nChanges = () => Object.keys(copy).filter(changed).length + (linksChanged() ? 1 : 0);

  function fieldHTML(f: CopyField & { g: string }) {
    const v = copy[f.k] || "";
    const id = "ad-i-" + f.k;
    const cnt = f.max
      ? `<span class="ad-cnt${v.length > f.max ? " is-over" : ""}">${v.length} / ${f.max}</span>`
      : f.md ? `<span class="ad-cnt">${wc(v)} words</span>` : "";
    /* empty title and badge show the name, as the site does */
    const ph = (f.k === "title" || f.k === "badge" ? base.name || COPY_FIELDS_NAME_DEF : "") || f.def || f.ph || "";
    const tag =
      f.md || f.ta
        ? `<textarea id="${id}" class="ad-in${f.md ? " ad-md" : ""}${f.big ? " ad-big" : ""}" data-k="${f.k}" rows="${f.md ? 10 : f.ta}" placeholder="${esc(ph)}" spellcheck="true">${esc(v)}</textarea>`
        : `<input id="${id}" class="ad-in${f.big ? " ad-big" : ""}" data-k="${f.k}" type="text" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off"${f.k === "name_ko" ? ' lang="ko"' : ""}>`;
    return `<div class="ad-f${changed(f.k) ? " is-changed" : ""}" data-fk="${f.k}" data-g="${f.g}"><div class="ad-f-top"><label for="${id}"><i class="ad-chg" aria-hidden="true"></i>${esc(f.l)}</label><span><button class="ad-undo" type="button" data-undo="${f.k}">undo</button> ${cnt}</span></div>${tag}${f.help ? `<p class="ad-help">${esc(f.help)}</p>` : ""}</div>`;
  }

  function linkRows() {
    if (!links.length) return '<li class="ad-none-row" style="border:0;padding:8px 0">no links yet. add the first one below.</li>';
    return links
      .map(
        (l, i) =>
          `<li class="ad-lrow" data-id="${i}">${handle(l.label || "link")}` +
          `<div class="ad-f" data-g="s5" data-lf="label"><div class="ad-f-top"><label for="ad-ll-${i}">label</label>${l.label.length > 24 ? '<span class="ad-cnt is-over">' + l.label.length + " / 24</span>" : ""}</div><input id="ad-ll-${i}" class="ad-in" data-li="${i}" data-lk="label" value="${esc(l.label)}" placeholder="github" autocomplete="off"></div>` +
          `<div class="ad-f" data-g="s5" data-lf="url"><div class="ad-f-top"><label for="ad-lu-${i}">url</label></div><input id="ad-lu-${i}" class="ad-in ad-mono" data-li="${i}" data-lk="url" value="${esc(l.url)}" placeholder="https://" autocomplete="off" inputmode="url"></div>` +
          `<button class="ad-x ad-k" type="button" data-ad-rmlink="${i}" aria-label="remove ${esc(l.label || "link")}">✕</button></li>`,
      )
      .join("");
  }

  function groupHTML(g: CopyGroup) {
    let h = `<section class="ad-grp" id="ad-g-${g.id}" data-g="${g.id}"><div class="ad-grp-h"><span class="ad-code">${g.code}</span><h2>${esc(g.t)}</h2><p>${esc(g.note)}</p></div>`;
    for (const f of g.f) {
      if ("row" in f) h += `<div class="ad-f-row" style="--n:${f.row}">${f.f.map((x) => fieldHTML({ ...x, g: g.id })).join("")}</div>`;
      else if ("togs" in f) {
        h +=
          `<div class="ad-f-top" style="margin-top:6px"><span>${esc(f.l)}</span></div><div class="ad-togs">` +
          f.togs
            .map(
              (t) =>
                `<div class="ad-f ad-tog${changed(t.k) ? " is-changed" : ""}" data-fk="${t.k}" data-g="${g.id}"><span id="ad-tl-${t.k}"><i class="ad-chg" aria-hidden="true" style="margin-right:6px"></i>${esc(t.l)}<small>${esc(t.ex)}</small></span><span style="display:flex;gap:10px;align-items:center"><button class="ad-undo" type="button" data-undo="${t.k}">undo</button><button class="ad-sw" type="button" role="switch" data-k="${t.k}" aria-labelledby="ad-tl-${t.k}" aria-checked="${copy[t.k] === "on"}"><i></i></button></span></div>`,
            )
            .join("") +
          "</div>";
      } else if ("links" in f) {
        const c = linksChanged();
        h +=
          `<div class="ad-f-top" style="margin-top:14px" id="ad-links-h"><span class="ad-fl"><i class="ad-chg" id="ad-links-chg" aria-hidden="true"${c ? ' style="display:inline-block"' : ""}></i>elsewhere links</span><span><button class="ad-undo" type="button" id="ad-links-undo" data-undo="__links"${c ? ' style="display:inline"' : ""}>undo</button> <span class="ad-cnt" id="ad-links-n">${links.length + (links.length === 1 ? " link" : " links")}</span></span></div>` +
          `<ul class="ad-links" id="ad-links">${linkRows()}</ul><div class="ad-add-row"><button class="ad-btn ad-k" type="button" id="ad-addlink">${IC.plus}add link</button><span class="ad-hint">drag <span aria-hidden="true">⠿</span> or focus it and press <kbd class="ad-kbd">space</kbd> then arrows</span></div>`;
      } else h += fieldHTML({ ...f, g: g.id });
    }
    return h + "</section>";
  }

  function mb(b: [string, string, string?]) {
    return `<button type="button" class="ad-mb ad-k ${b[2] || ""}" data-mb="${b[0]}" aria-label="jump to ${b[1]}"><span>${b[1]}<i class="ad-mdot"></i></span>${b[0] === "meta" ? "" : "<u></u>" + (b[2] === "ad-mb-sec" || b[2] === "ad-mb-hero" ? "<u></u>" : "")}</button>`;
  }

  function render() {
    const anyText = Object.keys(base).some((k) => !isTog(FIELDS[k]) && base[k].trim() !== "");
    let h =
      `<div class="ad-pin"><header class="ad-ph"><h1 id="ad-h-site" tabindex="-1"><span class="ad-crumb">every word on the public site</span>site copy</h1>` +
      `<div class="ad-ph-act"><span class="ad-m ad-mu">${anyText ? "grouped by where they appear" : "empty fields stay hidden on the site"}</span></div></header>` +
      `<div class="ad-site-grid"><form class="ad-form" id="ad-site-form" novalidate>`;
    for (const g of COPY_GROUPS) h += groupHTML(g);
    h +=
      `</form><aside class="ad-map" aria-label="page map"><div class="ad-map-h"><span>home page</span><span id="ad-map-where">map</span></div><div class="ad-sheet">` +
      BLOCKS.map(mb).join("") +
      `</div><div class="ad-map-h" style="margin-top:12px"><span>post page</span></div><div class="ad-sheet ad-sheet-sub">${mb(["ui", "← labels →", ""])}</div><p class="ad-map-note">the block you are editing lights up. click one to jump.</p></aside></div>` +
      `<div class="ad-save is-clean" id="ad-save" role="region" aria-label="save"><span class="ad-n"><i aria-hidden="true"></i><span><span class="ad-roll" id="ad-roll"><span>0</span></span> <span id="ad-save-w">unsaved changes</span></span></span><span class="ad-note" id="ad-save-note"></span><span class="ad-acts" id="ad-acts"></span></div></div>`;
    panel().innerHTML = h;
    sortable(
      $("#ad-links"),
      {
        item: ".ad-lrow",
        label: (it) => links[+attr(it, "data-id")]?.label || "link",
        onEnd: (order) => {
          links = order.map((i) => links[+i]);
          refreshLinks(true);
        },
      },
      ctx,
    );
    updateSave(true);
    updateMap();
    onScroll();
  }

  function refreshLinks(keepFocus?: boolean) {
    const ul = $("#ad-links");
    if (!ul) return;
    const act = document.activeElement;
    let sel: number | null = null;
    if (keepFocus && act && ul.contains(act) && act.classList.contains("ad-handle")) {
      const li = act.closest(".ad-lrow");
      sel = li ? $$(".ad-lrow", ul).indexOf(li as HTMLElement) : null;
    }
    ul.innerHTML = linkRows();
    if (sel != null) $$(".ad-handle", ul)[sel]?.focus();
    linkMarks();
    ($("#ad-links-n") as HTMLElement).textContent = links.length + (links.length === 1 ? " link" : " links");
    updateSave();
  }
  function linkMarks() {
    const c = linksChanged();
    const chg = $("#ad-links-chg");
    const undo = $("#ad-links-undo");
    if (chg) chg.style.display = c ? "inline-block" : "";
    if (undo) undo.style.display = c ? "inline" : "";
  }

  function updateSave(force?: boolean) {
    const bar = $("#ad-save");
    const nav = $("#ad-nav-chg");
    const n = nChanges();
    if (nav) {
      nav.textContent = n ? "●" : "";
      nav.title = n ? n + " unsaved" : "";
    }
    if (!bar) return;
    if (n !== lastN || force) {
      const roll = $("#ad-roll") as HTMLElement;
      const old = lastN;
      roll.innerHTML = `<span>${n}</span>`;
      const first = roll.firstElementChild;
      if (!force && ctx.motion() && old >= 0 && first) first.animate([{ transform: `translateY(${n > old ? 100 : -100}%)` }, { transform: "none" }], { duration: 220, easing: EASE });
      lastN = n;
    }
    bar.classList.toggle("is-clean", n === 0);
    const d = drafted();
    ($("#ad-save-w") as HTMLElement).textContent = n === 0 ? "unsaved changes" : n === 1 ? (d ? "change in draft" : "unsaved change") : d ? "changes in draft" : "unsaved changes";
    const note = $("#ad-save-note");
    if (note) note.textContent = n === 0 ? "everything is live" : d ? `draft saved${draftAt ? " " + ago(draftAt) : ""} · not live yet` : "publish puts it on the live site";
    const acts = $("#ad-acts") as HTMLElement;
    if (confirmKind) {
      acts.innerHTML = `<span class="ad-confirm">${confirmKind === "discard" ? "discard " + n + "?" : "publish " + n + " to the live site?"} <button class="ad-btn ad-k${confirmKind === "discard" ? " ad-warn" : " ad-pri"}" type="button" data-ad-yes="${confirmKind}"${busy ? " disabled" : ""}>yes, ${confirmKind}</button><button class="ad-btn ad-ghost ad-k" type="button" data-ad-no>keep editing</button></span>`;
    } else {
      const dis = n === 0 || busy ? " disabled" : "";
      acts.innerHTML = `<button class="ad-btn ad-ghost ad-k" type="button" data-ad-act="discard"${dis}>discard</button><button class="ad-btn ad-k" type="button" data-ad-act="draft"${dis || (d ? " disabled" : "")}>save draft</button><button class="ad-btn ad-pri ad-k" type="button" data-ad-act="publish"${dis}>publish</button>`;
    }
    updateMapChanges();
  }

  function setField(k: string, v: string) {
    copy[k] = v;
    const f = $(`.ad-f[data-fk="${k}"]`);
    if (f) f.classList.toggle("is-changed", changed(k));
    confirmKind = null;
    updateSave();
  }
  function rerenderFields() {
    const p = panel();
    const y = p.scrollTop;
    render();
    p.scrollTop = y;
  }
  function updateMap() {
    $$(".ad-mb").forEach((b) => b.classList.toggle("is-focus", attr(b, "data-mb") === focusG));
    const w = $("#ad-map-where");
    if (w) {
      const g = COPY_GROUPS.find((x) => x.id === focusG);
      w.textContent = g ? "editing " + g.t : "map";
    }
  }
  function updateMapChanges() {
    const gs: Record<string, 1> = {};
    for (const k of Object.keys(copy)) if (changed(k)) gs[FIELDS[k].g] = 1;
    if (linksChanged()) gs.s5 = 1;
    $$(".ad-mb").forEach((b) => b.classList.toggle("has-chg", !!gs[attr(b, "data-mb")]));
  }
  function onScroll() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      const p = panel();
      if (p.hidden) return;
      const top = p.getBoundingClientRect().top + p.clientHeight * 0.3;
      let cur: string | null = null;
      $$(".ad-grp", p).forEach((g) => {
        if (g.getBoundingClientRect().top <= top) cur = attr(g, "data-g");
      });
      const c = cur || "meta";
      $$(".ad-mb").forEach((b) => b.classList.toggle("is-view", attr(b, "data-mb") === c));
    });
  }
  panel().addEventListener("scroll", onScroll, { passive: true, signal: ctx.signal });

  function countFor(inp: HTMLInputElement | HTMLTextAreaElement) {
    const f = FIELDS[attr(inp, "data-k")];
    if (!f || isTog(f)) return;
    const c = inp.closest(".ad-f")?.querySelector(".ad-cnt");
    if (!c) return;
    if (f.max) {
      c.textContent = inp.value.length + " / " + f.max;
      c.classList.toggle("is-over", inp.value.length > f.max);
    } else if (f.md) c.textContent = wc(inp.value) + " words";
  }

  /** first problem that would stop a publish, with the element to focus */
  function problem(): { msg: string; sel: string } | null {
    for (const k of Object.keys(copy)) {
      const f = FIELDS[k];
      if (!isTog(f) && f.max && copy[k].length > f.max) return { msg: `${f.l} is ${copy[k].length - f.max} over the limit`, sel: "#ad-i-" + k };
    }
    for (let i = 0; i < links.length; i++) {
      const l = links[i];
      if (l.label.trim().length > 24) return { msg: "a link label is longer than 24 characters", sel: "#ad-ll-" + i };
      if (l.url.trim().length > 300) return { msg: "a link url is longer than 300 characters", sel: "#ad-lu-" + i };
      if (!!l.label.trim() !== !!l.url.trim()) return { msg: l.label.trim() ? "a link needs a url" : "a link needs a label", sel: l.label.trim() ? "#ad-lu-" + i : "#ad-ll-" + i };
    }
    return null;
  }

  async function saveDraft() {
    if (busy) return;
    const p = problem();
    if (p && /longer|limit/.test(p.msg)) {
      ctx.toast("not saved · " + p.msg);
      $(p.sel)?.focus();
      return;
    }
    busy = true;
    updateSave(true);
    const doc = toDoc(copy, links);
    try {
      const res = await api<CopyResponse & { draftUpdatedAt?: string | null }>("/api/admin/copy", { method: "PUT", json: { draft: doc } });
      draftSnap = JSON.stringify(doc);
      draftAt = res.draftUpdatedAt || new Date().toISOString();
      ctx.toast("draft saved · not live yet");
    } catch (e) {
      ctx.toast("draft not saved · " + errText(e));
    } finally {
      busy = false;
      updateSave(true);
    }
  }

  async function publish() {
    const n = nChanges();
    const doc = toDoc(copy, links);
    busy = true;
    updateSave(true);
    try {
      const res = await api<CopyResponse>("/api/admin/copy", { method: "PUT", json: { copy: doc } });
      ctx.S.boot.copy = res.copy;
      ctx.S.boot.copyDraft = null;
      base = toFlat(res.copy);
      baseLinks = clone(res.copy.links);
      copy = clone(base);
      links = clone(baseLinks);
      draftSnap = "";
      draftAt = null;
      busy = false;
      ctx.bindNames();
      ctx.invalidate("projects");
      ctx.invalidate("overview");
      rerenderFields();
      ctx.toast("published " + n + (n === 1 ? " change" : " changes"));
    } catch (e) {
      busy = false;
      updateSave(true);
      ctx.toast("not published · " + errText(e));
    }
    $("#ad-h-site")?.focus({ preventScroll: true });
  }

  async function discard() {
    const n = nChanges();
    busy = true;
    updateSave(true);
    try {
      if (draftSnap) await api<CopyResponse>("/api/admin/copy", { method: "PUT", json: { draft: null } });
      ctx.S.boot.copyDraft = null;
      draftSnap = "";
      draftAt = null;
      copy = clone(base);
      links = clone(baseLinks);
      busy = false;
      rerenderFields();
      ctx.toast("discarded " + n + (n === 1 ? " change" : " changes"));
    } catch (e) {
      busy = false;
      updateSave(true);
      ctx.toast("not discarded · " + errText(e));
    }
    $("#ad-h-site")?.focus({ preventScroll: true });
  }

  return {
    render,
    base: () => base,
    baseLinks: () => baseLinks,
    changes: nChanges,
    dirty: () => busy || (nChanges() > 0 && !drafted()),
    click(_e, t) {
      let el: HTMLElement | null;
      if ((el = closest(t, "[data-undo]"))) {
        const k = attr(el, "data-undo");
        if (k === "__links") {
          links = clone(baseLinks);
          refreshLinks();
          return true;
        }
        setField(k, base[k]);
        const inp = $(`[data-k="${k}"]`);
        if (inp) {
          if (inp.classList.contains("ad-sw")) inp.setAttribute("aria-checked", String(copy[k] === "on"));
          else if (inp instanceof HTMLInputElement || inp instanceof HTMLTextAreaElement) {
            inp.value = copy[k];
            countFor(inp);
          }
          inp.focus();
        }
        ctx.say("restored " + FIELDS[k].l);
        return true;
      }
      if ((el = closest(t, ".ad-sw[data-k]"))) {
        const on = el.getAttribute("aria-checked") !== "true";
        el.setAttribute("aria-checked", String(on));
        setField(attr(el, "data-k"), on ? "on" : "off");
        return true;
      }
      if (closest(t, "#ad-addlink")) {
        if (links.length >= 12) {
          ctx.toast("twelve links at most");
          return true;
        }
        links.push({ label: "", url: "" });
        refreshLinks();
        const ins = $$('[data-lk="label"]');
        ins[ins.length - 1]?.focus();
        return true;
      }
      if ((el = closest(t, "[data-ad-rmlink]"))) {
        const li = +attr(el, "data-ad-rmlink");
        const nm = links[li]?.label;
        links.splice(li, 1);
        refreshLinks();
        const b = $$(".ad-lrow .ad-x")[Math.min(li, links.length - 1)] || $("#ad-addlink");
        b?.focus();
        ctx.say("removed " + (nm || "link"));
        return true;
      }
      if ((el = closest(t, "[data-ad-act]"))) {
        const a = attr(el, "data-ad-act");
        if (a === "draft") void saveDraft();
        else {
          if (a === "publish") {
            const p = problem();
            if (p) {
              ctx.toast("cannot publish · " + p.msg);
              $(p.sel)?.focus();
              return true;
            }
          }
          confirmKind = a === "discard" ? "discard" : "publish";
          updateSave(true);
          $("[data-ad-yes]")?.focus();
        }
        return true;
      }
      if (closest(t, "[data-ad-no]")) {
        confirmKind = null;
        updateSave(true);
        $('[data-ad-act="publish"]')?.focus();
        return true;
      }
      if ((el = closest(t, "[data-ad-yes]"))) {
        const kind = attr(el, "data-ad-yes");
        confirmKind = null;
        if (kind === "discard") void discard();
        else void publish();
        return true;
      }
      if ((el = closest(t, "[data-mb]"))) {
        const g = attr(el, "data-mb");
        const sec = $("#ad-g-" + g);
        if (sec) {
          sec.scrollIntoView({ block: "start", behavior: ctx.motion() ? "smooth" : "auto" });
          sec.querySelector<HTMLElement>("input, textarea, .ad-sw")?.focus({ preventScroll: true });
          focusG = g;
          updateMap();
        }
        return true;
      }
      return false;
    },
    input(_e, t) {
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return false;
      const k = attr(t, "data-k");
      if (k && FIELDS[k]) {
        countFor(t);
        setField(k, t.value);
        return true;
      }
      if (t.hasAttribute("data-li")) {
        const l = links[+attr(t, "data-li")];
        if (l) l[attr(t, "data-lk") === "url" ? "url" : "label"] = t.value;
        linkMarks();
        confirmKind = null;
        updateSave();
        return true;
      }
      return false;
    },
    keydown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && ctx.route() === "site") {
        e.preventDefault();
        if (nChanges() && !drafted()) void saveDraft();
        return true;
      }
      return false;
    },
    escape() {
      if (confirmKind) {
        confirmKind = null;
        updateSave(true);
        return true;
      }
      return false;
    },
    focusin(_e, t) {
      const f = closest(t, "#ad-p-site [data-g]");
      if (f) {
        const g = attr(f, "data-g");
        if (g !== focusG) {
          focusG = g;
          updateMap();
        }
      }
    },
    focus(k) {
      const el = k === "links" ? $("#ad-links-h") : $("#ad-i-" + k);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: ctx.motion() ? "smooth" : "auto" });
      const f = k === "links" ? $("#ad-links input") || $("#ad-addlink") : el;
      f?.focus({ preventScroll: true });
    },
    destroy() {
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
    },
  };
}
