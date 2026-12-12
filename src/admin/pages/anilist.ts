import type { AnilistShowDTO, AnilistShowsResponse, IntegrationStatus } from "@/lib/admin/api-types";
import type { Settings } from "@/lib/content/schema";
import { api } from "../api";
import type { Ctx } from "../context";
import { attr, closest, esc, shortDate } from "../dom";

/*
 * 06 watching: the AniList card on the setup page. Username, show on home,
 * planned shows, hidden genres and the searchable hide-a-show list. The show
 * list comes from /api/admin/anilist/shows (cached on the server).
 */

type WX = Settings["anilist"];
const WX_ST: Record<string, string> = { done: "finished", prog: "in progress", plan: "planned", paused: "paused", dropped: "dropped" };

export type AnilistCard = {
  html(): string;
  load(): void;
  click(t: Element): boolean;
  input(t: Element): boolean;
  change(t: Element): boolean;
  keydown(e: KeyboardEvent, t: Element): boolean;
  focusout(t: Element): void;
  typing(): boolean;
};

export function createAnilist(ctx: Ctx, opts: { settings: () => Settings; persist: (msg?: string) => void; status: () => IntegrationStatus | null | "error"; sync: (btn: HTMLElement) => void }): AnilistCard {
  const { $, $$ } = ctx;
  let shows: AnilistShowDTO[] | null = null;
  let showsState: "idle" | "loading" | "ok" | "error" = "idle";
  let wxQ = "";
  let wxF: "all" | "hid" = "all";
  const wxSug = { g: -1, s: -1 };
  let userTyping = false;

  const d = (): WX => opts.settings().anilist;
  const wxShow = (id: number) => (shows || []).find((s) => s.id === id) || null;
  function wxGenres() {
    const o = new Set<string>();
    (shows || []).forEach((s) => s.genres.forEach((g) => o.add(g)));
    return [...o].sort();
  }
  const wxCount = () => `${d().hidden.length} hidden · ${shows ? shows.length : 0} shows`;

  function wxRows() {
    if (!shows) return `<li class="ad-wx-none">${showsState === "loading" || showsState === "idle" ? "loading…" : "not connected"}</li>`;
    const q = wxQ.trim().toLowerCase();
    const hid = d().hidden;
    const list = shows.filter((s) => (wxF === "all" || hid.includes(s.id)) && (!q || s.title.toLowerCase().includes(q)));
    list.sort((a, b) => {
      const ha = hid.includes(a.id) ? 0 : 1;
      const hb = hid.includes(b.id) ? 0 : 1;
      if (ha !== hb) return ha - hb;
      return a.title.localeCompare(b.title);
    });
    if (!list.length) return `<li class="ad-wx-none">${wxF === "hid" && !q ? "nothing hidden" : "no show matches"}</li>`;
    return list
      .map((s) => {
        const h = hid.includes(s.id);
        return (
          `<li class="ad-wx-row${h ? " is-hid" : ""}"><span class="ad-wx-t">${esc(s.title)}</span><small>${[s.year, s.format ? s.format.replace("_", " ").toLowerCase() : "", WX_ST[s.status] || ""].filter(Boolean).join(" · ")}</small>` +
          `<button type="button" class="ad-btn ad-k" data-ad-wxtog="${s.id}" aria-pressed="${h}" aria-label="${h ? "show " : "hide "}${esc(s.title)}">${h ? "show" : "hide"}</button></li>`
        );
      })
      .join("");
  }
  function wxList() {
    const ul = $("#ad-wx-shows");
    const n = $("#ad-wx-n");
    if (ul) ul.innerHTML = wxRows();
    if (n) n.textContent = wxCount();
  }

  function html() {
    const w = d();
    const st = opts.status();
    const on = !!(st && st !== "error" && st.configured);
    const status =
      st === null ? "checking…" : st === "error" ? "status unavailable" : st.configured
        ? `connected${shows ? " · " + shows.length + " shows" : ""}${st.fetchedAt ? " · list last updated " + shortDate(st.fetchedAt) : ""}${st.stale ? " · last sync failed" : ""}`
        : "not connected";
    const sw = (k: "on" | "plan", label: string) =>
      `<div class="ad-f ad-tog"><span id="ad-wxl-${k}">${label}</span><button class="ad-sw ad-k" type="button" role="switch" data-ad-wx="${k}" aria-labelledby="ad-wxl-${k}" aria-checked="${w[k]}"><i></i></button></div>`;
    const gch = w.hideGenres.map((g, i) => `<span class="ad-chip">${esc(g)}<button type="button" class="ad-k" data-ad-wxrmg="${i}" aria-label="show ${esc(g)} again">✕</button></span>`);
    return (
      `<div class="ad-conn" id="ad-anilist"><h3>anilist <span class="ad-st" data-s="${on ? "on" : "off"}"><i></i>${esc(status)}</span></h3><button class="ad-btn ad-k" type="button" data-ad-wxsync${st && st !== "error" && st.configured ? "" : " disabled"}>sync now</button>` +
      `<div class="ad-f"><div class="ad-f-top"><label for="ad-wx-u">username</label><span>06 watching</span></div><input id="ad-wx-u" class="ad-in ad-mono" data-ad-wxu value="${esc(w.username)}" placeholder="your-handle" autocomplete="off" spellcheck="false" maxlength="40"></div>` +
      `<div class="ad-wx-set">${sw("on", "show on home")}${sw("plan", "show planned shows")}` +
      `<div class="ad-dsec"><label for="ad-wxg-in">genres hidden from the genre list</label><span>${gch.length}</span></div>` +
      `<div class="ad-wx-pick"><div class="ad-chips" id="ad-wxg">${gch.join("")}<input id="ad-wxg-in" placeholder="add a genre" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ad-wxg-sug"></div>` +
      `<ul class="ad-wx-sug" id="ad-wxg-sug" role="listbox" aria-label="genres hidden from the genre list" hidden></ul></div>` +
      `<div class="ad-dsec"><label for="ad-wxq">hide shows</label><span id="ad-wx-n">${wxCount()}</span></div>` +
      `<div class="ad-wx-browse"><div class="ad-wx-bar"><input id="ad-wxq" class="ad-in" type="search" placeholder="search your list, then hide what you do not want on the page" autocomplete="off" spellcheck="false" value="${esc(wxQ)}">` +
      `<div class="ad-seg" role="group" aria-label="which shows"><button type="button" class="ad-k" data-ad-wxf="all" aria-pressed="${wxF === "all"}">all</button><button type="button" class="ad-k" data-ad-wxf="hid" aria-pressed="${wxF === "hid"}">hidden</button></div></div>` +
      `<ul class="ad-wx-shows" id="ad-wx-shows" aria-label="shows">${wxRows()}</ul></div>` +
      `<p class="ad-hint ad-wx-hint">adult-rated entries are never shown<br>synced hourly and cached on the server</p></div></div>`
    );
  }
  function wxRefresh(focusSel?: string) {
    const c = $("#ad-anilist");
    if (!c) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = html();
    const n = tmp.firstElementChild;
    if (n) c.replaceWith(n);
    if (focusSel) $(focusSel)?.focus({ preventScroll: true });
  }

  type Opt = { v: string; t: string; m: string };
  function wxMatches(kind: "g" | "s", q0: string): Opt[] {
    const q = q0.trim().toLowerCase();
    if (kind === "g")
      return wxGenres()
        .filter((g) => !d().hideGenres.includes(g) && (!q || g.toLowerCase().includes(q)))
        .slice(0, 8)
        .map((g) => ({ v: g, t: g, m: "" }));
    if (!q || !shows) return [];
    const hit = shows.filter((s) => !d().hidden.includes(s.id) && s.title.toLowerCase().includes(q));
    hit.sort((a, b) => (a.title.toLowerCase().indexOf(q) === 0 ? 0 : 1) - (b.title.toLowerCase().indexOf(q) === 0 ? 0 : 1) || a.title.localeCompare(b.title));
    return hit.slice(0, 8).map((s) => ({ v: String(s.id), t: s.title, m: [s.year, s.format].filter(Boolean).join(" · ") }));
  }
  function wxOpen(kind: "g" | "s") {
    const id = kind === "g" ? "ad-wxg" : "ad-wxs";
    const inp = $<HTMLInputElement>("#" + id + "-in");
    const ul = $("#" + id + "-sug");
    if (!inp || !ul) return;
    const list = wxMatches(kind, inp.value);
    if (wxSug[kind] >= list.length) wxSug[kind] = list.length - 1;
    ul.innerHTML = list
      .map((o, i) => `<li role="option" id="${id}-o${i}" data-ad-wxadd="${kind}" data-v="${esc(o.v)}" aria-selected="${i === wxSug[kind]}"><span>${esc(o.t)}</span>${o.m ? `<small>${esc(o.m)}</small>` : ""}</li>`)
      .join("");
    ul.hidden = !list.length;
    inp.setAttribute("aria-expanded", String(!!list.length));
    if (wxSug[kind] >= 0 && list.length) inp.setAttribute("aria-activedescendant", `${id}-o${wxSug[kind]}`);
    else inp.removeAttribute("aria-activedescendant");
    ul.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }
  function wxClose(kind: "g" | "s") {
    const id = kind === "g" ? "ad-wxg" : "ad-wxs";
    const ul = $("#" + id + "-sug");
    const inp = $("#" + id + "-in");
    wxSug[kind] = -1;
    if (ul) ul.hidden = true;
    if (inp) {
      inp.setAttribute("aria-expanded", "false");
      inp.removeAttribute("aria-activedescendant");
    }
  }
  function wxAdd(kind: "g" | "s", v: string) {
    const w = d();
    if (kind === "g") {
      if (w.hideGenres.includes(v) || w.hideGenres.length >= 60) return;
      w.hideGenres.push(v);
      ctx.say("hiding " + v);
    } else {
      const n = +v;
      const s = wxShow(n);
      if (!s || w.hidden.includes(n)) return;
      w.hidden.push(n);
      ctx.say("hiding " + s.title);
    }
    opts.persist();
    wxSug[kind] = -1;
    wxRefresh(kind === "g" ? "#ad-wxg-in" : "#ad-wxs-in");
  }

  return {
    html,
    load() {
      if (showsState === "loading") return;
      showsState = "loading";
      api<AnilistShowsResponse>("/api/admin/anilist/shows")
        .then((r) => {
          shows = Array.isArray(r?.shows) ? r.shows : [];
          showsState = "ok";
        })
        .catch(() => {
          shows = null;
          showsState = "error";
        })
        .finally(() => {
          if ($("#ad-anilist")) {
            const a = document.activeElement;
            const keep = a && a.id && $("#ad-anilist")?.contains(a) ? "#" + a.id : undefined;
            wxRefresh(keep);
          }
        });
    },
    typing: () => userTyping,
    click(t) {
      if (!closest(t, "#ad-anilist")) return false;
      let el: HTMLElement | null;
      const w = d();
      if ((el = closest(t, "[data-ad-wx]"))) {
        const k = attr(el, "data-ad-wx") === "plan" ? "plan" : "on";
        w[k] = !w[k];
        el.setAttribute("aria-checked", String(w[k]));
        opts.persist();
        return true;
      }
      if ((el = closest(t, "[data-ad-wxadd]"))) {
        wxAdd(attr(el, "data-ad-wxadd") === "g" ? "g" : "s", attr(el, "data-v"));
        return true;
      }
      if ((el = closest(t, "[data-ad-wxrmg]"))) {
        const rg = w.hideGenres.splice(+attr(el, "data-ad-wxrmg"), 1)[0];
        opts.persist();
        wxRefresh("#ad-wxg-in");
        ctx.say("showing " + rg);
        return true;
      }
      if ((el = closest(t, "[data-ad-wxtog]"))) {
        const id = +attr(el, "data-ad-wxtog");
        const ix = w.hidden.indexOf(id);
        const sh = wxShow(id);
        if (ix >= 0) w.hidden.splice(ix, 1);
        else w.hidden.push(id);
        opts.persist();
        wxList();
        ctx.say((ix >= 0 ? "showing " : "hiding ") + (sh ? sh.title : id));
        ($(`[data-ad-wxtog="${id}"]`) || $("#ad-wxq"))?.focus({ preventScroll: true });
        return true;
      }
      if ((el = closest(t, "[data-ad-wxf]"))) {
        wxF = attr(el, "data-ad-wxf") === "hid" ? "hid" : "all";
        $$("[data-ad-wxf]").forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
        wxList();
        const ul0 = $("#ad-wx-shows");
        if (ul0) ul0.scrollTop = 0;
        return true;
      }
      if ((el = closest(t, "[data-ad-wxsync]"))) {
        opts.sync(el);
        return true;
      }
      if (t.id === "ad-wxg-in") {
        wxOpen("g");
        return true;
      }
      if ((el = closest(t, "#ad-wxg, #ad-wxs")) && !closest(t, "button")) {
        $("#" + el.id + "-in")?.focus();
        return true;
      }
      return false;
    },
    input(t) {
      if (!(t instanceof HTMLInputElement)) return false;
      if (t.hasAttribute("data-ad-wxu")) {
        userTyping = true;
        return true;
      }
      if (t.id === "ad-wxq") {
        wxQ = t.value;
        wxList();
        const ul1 = $("#ad-wx-shows");
        if (ul1) ul1.scrollTop = 0;
        return true;
      }
      if (t.id === "ad-wxg-in" || t.id === "ad-wxs-in") {
        const k = t.id === "ad-wxg-in" ? "g" : "s";
        wxSug[k] = t.value.trim() ? 0 : -1;
        wxOpen(k);
        return true;
      }
      return false;
    },
    change(t) {
      if (t instanceof HTMLInputElement && t.hasAttribute("data-ad-wxu")) {
        userTyping = false;
        const v = t.value.trim();
        if (v !== d().username) {
          d().username = v;
          opts.persist("saved · anilist will refresh");
        }
        return true;
      }
      return false;
    },
    focusout(t) {
      if (t.id === "ad-wxg-in") wxClose("g");
      else if (t.id === "ad-wxs-in") wxClose("s");
    },
    keydown(e, t) {
      if (t instanceof HTMLInputElement && t.hasAttribute("data-ad-wxu") && e.key === "Enter") {
        e.preventDefault();
        t.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
      if (!(t instanceof HTMLInputElement) || (t.id !== "ad-wxg-in" && t.id !== "ad-wxs-in")) return false;
      const k = t.id === "ad-wxg-in" ? "g" : "s";
      const list = wxMatches(k, t.value);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!list.length) return true;
        wxSug[k] = e.key === "ArrowDown" ? (wxSug[k] + 1) % list.length : wxSug[k] <= 0 ? list.length - 1 : wxSug[k] - 1;
        wxOpen(k);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const q = t.value.trim().toLowerCase();
        const pick = wxSug[k] >= 0 ? list[wxSug[k]] : list.find((o) => o.t.toLowerCase() === q);
        if (pick) wxAdd(k, pick.v);
        else if (k === "g" && q && !shows) {
          /* no list to suggest from: take the genre as typed */
          const g = t.value.trim().slice(0, 40);
          if (!d().hideGenres.includes(g)) {
            d().hideGenres.push(g);
            opts.persist();
            wxRefresh("#ad-wxg-in");
          }
        }
      } else if (e.key === "Escape") {
        const sug = $("#" + (k === "g" ? "ad-wxg" : "ad-wxs") + "-sug");
        if (!sug || sug.hidden) return false;
        e.preventDefault();
        e.stopPropagation();
        wxClose(k);
      } else if (e.key === "Backspace" && !t.value) {
        const arr = k === "g" ? d().hideGenres : d().hidden;
        if (!arr.length) return true;
        arr.pop();
        opts.persist();
        wxRefresh("#" + t.id);
      }
      return true;
    },
  };
}
