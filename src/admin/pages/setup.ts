import type { IntegrationName, IntegrationStatus, SettingsResponse } from "@/lib/admin/api-types";
import type { Settings } from "@/lib/content/schema";
import { api, errText, saver } from "../api";
import type { Ctx, Page } from "../context";
import { ago, attr, clone, closest, esc, handle, IC, pad, uniqueSlug } from "../dom";
import { sortable } from "../sortable";
import { createAnilist } from "./anilist";

/*
 * 06 setup: account, connections (Umami, GitHub, AniList), Advent of Code
 * stars, categories and tags. Settings save as they change; text fields save
 * when they lose focus (or on enter).
 */

/** The Advent of Code year that is running now (or ran last). */
export function currentAocYear(now = new Date()): number {
  return now.getUTCMonth() === 11 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}
/** Day d of a year unlocks at midnight EST (05:00 UTC) on 1..25 December. */
const unlocked = (year: number, day: number, now = Date.now()) => now >= Date.UTC(year, 11, day, 5);
const ordinal = (n: number) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

type Cat = { id: string | null; name: string };

export function createSetup(ctx: Ctx): Page {
  const { $, $$ } = ctx;
  const panel = () => $("#ad-p-setup") as HTMLElement;
  const settings: Settings = ctx.S.boot.settings;
  let cats: Cat[] = settings.categories.map((c) => ({ ...c }));
  let aocYear = Math.max(currentAocYear(), ...Object.keys(settings.aoc.years).map(Number));
  if (!settings.aoc.years[String(aocYear)]) {
    const ys = Object.keys(settings.aoc.years).map(Number);
    if (ys.length && !ys.includes(currentAocYear())) aocYear = currentAocYear();
  }
  let okMsg = "";
  let typing = false;
  const syncing = new Set<string>();

  const store = saver<Settings>(
    async (value) => {
      await api<SettingsResponse>("/api/admin/settings", { method: "PUT", json: { settings: value } });
    },
    (e) => {
      okMsg = "";
      ctx.toast("not saved · " + errText(e));
    },
    () => {
      if (okMsg) {
        ctx.toast(okMsg);
        if (/refresh/.test(okMsg)) void ctx.load("integrations");
      }
      okMsg = "";
      ctx.invalidate("overview");
      ctx.invalidate("posts");
    },
  );
  function persist(msg = "") {
    if (msg) okMsg = msg;
    settings.categories = cats.filter((c): c is { id: string; name: string } => !!c.id && !!c.name.trim()).map((c) => ({ id: c.id, name: c.name.trim() }));
    ctx.S.boot.settings = settings;
    store.save(clone(settings));
  }

  const statusOf = (n: IntegrationName): IntegrationStatus | null | "error" => {
    const all = ctx.S.integrations;
    if (all === null || all === "error") return all;
    return all.find((i) => i.name === n) || "error";
  };
  const wx = createAnilist(ctx, { settings: () => settings, persist, status: () => statusOf("anilist"), sync: (b) => void sync("anilist", b) });

  function stLine(n: IntegrationName) {
    const st = statusOf(n);
    if (st === null) return { on: false, text: "checking…" };
    if (st === "error") return { on: false, text: "status unavailable" };
    if (!st.configured) return { on: false, text: "not connected" };
    return { on: true, text: `connected${st.fetchedAt ? " · synced " + ago(st.fetchedAt) : ""}${st.stale ? " · last sync failed" : ""}` };
  }
  function envRow(label: string, n: IntegrationName, right: string) {
    const st = statusOf(n);
    const missing = st && st !== "error" ? st.missing : [];
    const left = st === null ? "checking…" : st === "error" ? "status unavailable" : missing.length ? "missing " + missing.join(", ") : '<span class="ad-dots">••••••••••••</span>';
    return `<div style="grid-column:1/-1"><div class="ad-f-top" style="padding-top:8px"><span>${label}</span><span>set on the server</span></div><div class="ad-static"><span>${missing.length ? esc(left) : left}</span><span>${esc(right)}</span></div>${st && st !== "error" && st.summary ? `<p class="ad-help">${esc(st.summary)}</p>` : ""}</div>`;
  }
  const sw = (id: string, attrName: string, on: boolean, label: string, ex = "") =>
    `<div class="ad-f ad-tog"><span id="${id}">${label}${ex ? `<small>${ex}</small>` : ""}</span><button class="ad-sw ad-k" type="button" role="switch" ${attrName} aria-labelledby="${id}" aria-checked="${on}"><i></i></button></div>`;
  function syncBtn(n: IntegrationName) {
    const st = statusOf(n);
    const ok = st && st !== "error" && st.configured;
    return `<button class="ad-btn ad-k" type="button" data-ad-sync="${n}"${ok ? "" : " disabled"}>${syncing.has(n) ? "syncing…" : "sync now"}</button>`;
  }

  function aocDays(): number[] {
    return settings.aoc.years[String(aocYear)] || new Array(25).fill(0);
  }

  function render() {
    const yrSet = new Set(Object.keys(settings.aoc.years));
    yrSet.add(String(aocYear));
    const yrs = [...yrSet].sort().reverse();
    const days = aocDays();
    const stars = days.reduce((a, b) => a + b, 0);
    const solved = days.filter((x) => x > 0).length;
    const locked = days.map((_, i) => !unlocked(aocYear, i + 1));
    const nOpen = locked.filter((l) => !l).length;
    const posts = Array.isArray(ctx.S.posts) ? ctx.S.posts : null;
    const um = stLine("umami");
    const gh = stLine("github");

    let h = '<div class="ad-pin"><header class="ad-ph"><h1 id="ad-h-setup" tabindex="-1"><span class="ad-crumb">account, connections, data</span>setup</h1></header>';
    h +=
      '<section class="ad-set"><header><h2>account</h2><p>one owner. no sign-ups.</p></header><div>' +
      `<div class="ad-f-row" style="--n:2"><div><div class="ad-f-top" style="padding-top:8px"><span>username</span><span>ADMIN_USERNAME</span></div><div class="ad-static"><span style="color:var(--ink)">${esc(ctx.S.boot.username)}</span><span>signed in</span></div></div>` +
      '<div><div class="ad-f-top" style="padding-top:8px"><span>password</span><span>ADMIN_PASSWORD_HASH</span></div><div class="ad-static"><span class="ad-dots" aria-hidden="true">••••••••••</span><span>set on the server</span></div></div></div></div></section>';
    h +=
      `<section class="ad-set"><header><h2>connections</h2><p>keys live in the server's environment, never in the admin.</p></header><div>` +
      `<div class="ad-conn" id="ad-umami"><h3>umami <span class="ad-st" data-s="${um.on ? "on" : "off"}"><i></i>${esc(um.text)}</span></h3>${syncBtn("umami")}` +
      `<div class="ad-wx-set">${sw("ad-uml-on", "data-ad-set=umami.on", settings.umami.on, "show 07 telemetry")}${sw("ad-uml-views", "data-ad-set=umami.views", settings.umami.views, "show views beside posts")}</div>` +
      envRow("website and api key", "umami", "views per post, 07 telemetry") +
      `</div>` +
      `<div class="ad-conn" id="ad-github"><h3>github <span class="ad-st" data-s="${gh.on ? "on" : "off"}"><i></i>${esc(gh.text)}</span></h3>${syncBtn("github")}` +
      `<div class="ad-f-row" style="--n:2;grid-column:1/-1"><div class="ad-f"><div class="ad-f-top"><label for="ad-gh-u">username</label><span>02 activity heatmap</span></div><input id="ad-gh-u" class="ad-in ad-mono" data-ad-ghu value="${esc(settings.github.username)}" placeholder="your-handle" autocomplete="off" spellcheck="false" maxlength="40"></div>` +
      `${envRow("token", "github", "read:user").replace('style="grid-column:1/-1"', "")}</div>` +
      `<div class="ad-wx-set">${sw("ad-ghl-on", "data-ad-set=github.on", settings.github.on, "show 02 activity")}${sw("ad-ghl-priv", "data-ad-set=github.privateNames", settings.github.privateNames, "print private repository names")}</div>` +
      `</div>` +
      wx.html() +
      "</div></section>";
    h +=
      '<section class="ad-set" id="ad-aoc"><header><h2>advent of code</h2><p>stars shown in 04 writing. click a day to cycle none, one, two.</p></header><div>' +
      `<div class="ad-aoc-h"><div class="ad-seg" role="group" aria-label="year">${yrs.map((y) => `<button type="button" class="ad-k" data-ad-year="${y}" aria-pressed="${String(aocYear) === y}">${y}</button>`).join("")}</div><span class="ad-m ad-mu" id="ad-aoc-sum">${solved} of ${days.length} days · ${stars} stars</span><button class="ad-btn ad-ghost ad-k" type="button" data-ad-addyear>${IC.plus}add year</button></div>` +
      '<ol class="ad-days" id="ad-days">' +
      days
        .map(
          (v, i) =>
            `<li><button type="button" class="ad-day ad-k" data-ad-day="${i}" data-v="${v}"${locked[i] ? " disabled" : ""} aria-label="day ${i + 1}, ${locked[i] ? "not unlocked yet" : v + (v === 1 ? " star" : " stars")}"><span>${pad(i + 1)}</span><span class="ad-stars">${IC.star}${IC.star}</span></button></li>`,
        )
        .join("") +
      `</ol><p class="ad-hint" style="margin-top:10px">${nOpen < 25 ? (nOpen ? `days after the ${ordinal(nOpen)} unlock at midnight EST.` : "days unlock at midnight EST from the 1st of december.") : ""}</p></div></section>`;
    h +=
      '<section class="ad-set"><header><h2>categories</h2><p>the filters in 04 writing, in this order.</p></header><div>' +
      '<ul class="ad-cats" id="ad-cats">' +
      cats
        .map((c, i) => {
          const n = posts && c.id ? posts.filter((p) => p.category === c.id).length : 0;
          const lock = !!n || (!posts && !!c.id);
          return `<li class="ad-cat" data-id="${i}">${handle(c.name || "category")}<div class="ad-cat-f ad-f" style="margin:0;padding:0"><label class="ad-vh" for="ad-cat-${i}">category name</label><input id="ad-cat-${i}" class="ad-in" data-ad-cat="${i}" value="${esc(c.name)}" placeholder="name" maxlength="40"></div><span class="ad-td">${c.id ? "/" + esc(c.id) : "not saved"}</span><span class="ad-td ad-num" style="text-align:right">${posts ? n + " posts" : ""}</span><button class="ad-x ad-k" type="button" data-ad-rmcat="${i}" aria-label="remove ${esc(c.name || "category")}"${lock ? ` disabled title="${posts ? "move its posts first" : "posts are not loaded"}" style="opacity:.3;cursor:not-allowed"` : ""}>✕</button></li>`;
        })
        .join("") +
      `</ul><div class="ad-add-row"><button class="ad-btn ad-k" type="button" data-ad-addcat>${IC.plus}add category</button><span class="ad-hint">a category with posts cannot be removed</span></div>` +
      `<div class="ad-dsec" style="margin-top:24px"><label for="ad-tag-in">tags</label><span>${settings.tags.length}</span></div>` +
      `<div class="ad-chips" id="ad-tags">${settings.tags.map((t, i) => `<span class="ad-chip">${esc(t)}<button type="button" class="ad-k" data-ad-rmtag="${i}" aria-label="remove tag ${esc(t)}">✕</button></span>`).join("")}<input id="ad-tag-in" placeholder="add a tag, then enter" autocomplete="off" maxlength="40"></div></div></section>`;
    h += "</div>";
    panel().innerHTML = h;
    sortable(
      $("#ad-cats"),
      {
        item: ".ad-cat",
        label: (it) => cats[+attr(it, "data-id")]?.name || "category",
        onEnd: (order) => {
          const act = document.activeElement;
          const li = act ? act.closest(".ad-cat") : null;
          const pos = li ? $$(".ad-cat").indexOf(li as HTMLElement) : -1;
          const next = order.map((i) => cats[+i]);
          if (next.every((c, i) => c === cats[i])) return;
          cats = next;
          persist();
          renderKeep(pos);
        },
      },
      ctx,
    );
    wx.load();
  }
  function renderKeep(pos: number) {
    const p = panel();
    const y = p.scrollTop;
    render();
    p.scrollTop = y;
    if (pos >= 0) $$(".ad-cat .ad-handle")[pos]?.focus({ preventScroll: true });
  }

  async function sync(n: IntegrationName, btn: HTMLElement) {
    if (syncing.has(n)) return;
    syncing.add(n);
    btn.textContent = "syncing…";
    try {
      await api("/api/admin/integrations/refresh", { method: "POST", json: { name: n } });
      ctx.toast("synced " + n);
    } catch (e) {
      ctx.toast(n + " sync failed · " + errText(e));
    } finally {
      syncing.delete(n);
      await ctx.load("integrations");
      if (n === "anilist") wx.load();
      $(`[data-ad-sync="${n}"], #ad-anilist [data-ad-wxsync]`)?.focus({ preventScroll: true });
    }
  }

  function addTag(raw: string) {
    const tv = raw.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
    if (!tv || settings.tags.includes(tv)) return false;
    if (settings.tags.length >= 200) {
      ctx.toast("200 tags at most");
      return false;
    }
    settings.tags.push(tv);
    persist();
    return true;
  }

  return {
    render,
    dirty: () => store.busy() || store.failed() || typing || wx.typing(),
    click(_e, t) {
      if (wx.click(t)) return true;
      let el: HTMLElement | null;
      if ((el = closest(t, "[data-ad-set]"))) {
        const [grp, key] = attr(el, "data-ad-set").split(".");
        const g = (settings as unknown as Record<string, Record<string, unknown>>)[grp];
        if (g && typeof g[key] === "boolean") {
          g[key] = !g[key];
          el.setAttribute("aria-checked", String(g[key]));
          persist();
        }
        return true;
      }
      if ((el = closest(t, "[data-ad-sync]"))) {
        void sync(attr(el, "data-ad-sync") as IntegrationName, el);
        return true;
      }
      if ((el = closest(t, "[data-ad-day]"))) {
        const d = +attr(el, "data-ad-day");
        const key = String(aocYear);
        const arr = (settings.aoc.years[key] = aocDays().slice());
        arr[d] = (arr[d] + 1) % 3;
        el.setAttribute("data-v", String(arr[d]));
        el.setAttribute("aria-label", `day ${d + 1}, ${arr[d]}${arr[d] === 1 ? " star" : " stars"}`);
        el.classList.remove("ad-pop");
        void el.offsetWidth;
        if (arr[d]) el.classList.add("ad-pop");
        const stars = arr.reduce((a, b) => a + b, 0);
        const solved = arr.filter((x) => x).length;
        const sum = $("#ad-aoc-sum");
        if (sum) sum.textContent = `${solved} of ${arr.length} days · ${stars} stars`;
        persist();
        return true;
      }
      if ((el = closest(t, "[data-ad-year]"))) {
        aocYear = +attr(el, "data-ad-year");
        renderKeep(-1);
        $(`[data-ad-year="${aocYear}"]`)?.focus({ preventScroll: true });
        return true;
      }
      if (closest(t, "[data-ad-addyear]")) {
        const ys = [...Object.keys(settings.aoc.years).map(Number), aocYear];
        const ny = Math.min(...ys) - 1;
        if (ny >= 2015) {
          settings.aoc.years[String(ny)] = new Array(25).fill(0);
          aocYear = ny;
          persist();
          renderKeep(-1);
          ctx.toast("added " + ny);
        }
        return true;
      }
      if (closest(t, "[data-ad-addcat]")) {
        if (cats.length >= 24) {
          ctx.toast("24 categories at most");
          return true;
        }
        cats.push({ id: null, name: "" });
        renderKeep(-1);
        const ci = $$("[data-ad-cat]");
        ci[ci.length - 1]?.focus();
        return true;
      }
      if ((el = closest(t, "[data-ad-rmcat]"))) {
        if ((el as HTMLButtonElement).disabled) return true;
        const [c] = cats.splice(+attr(el, "data-ad-rmcat"), 1);
        if (c?.id) persist();
        renderKeep(-1);
        return true;
      }
      if ((el = closest(t, "[data-ad-rmtag]"))) {
        settings.tags.splice(+attr(el, "data-ad-rmtag"), 1);
        persist();
        renderKeep(-1);
        $("#ad-tag-in")?.focus({ preventScroll: true });
        return true;
      }
      if (closest(t, "#ad-tags") && !closest(t, "button")) {
        $("#ad-tag-in")?.focus();
        return true;
      }
      return false;
    },
    input(_e, t) {
      if (wx.input(t)) return true;
      if (t instanceof HTMLInputElement && (t.hasAttribute("data-ad-ghu") || t.hasAttribute("data-ad-cat"))) {
        typing = true;
        if (t.hasAttribute("data-ad-cat")) {
          const c = cats[+attr(t, "data-ad-cat")];
          if (c) c.name = t.value;
        }
        return true;
      }
      return false;
    },
    change(_e, t) {
      if (wx.change(t)) return true;
      if (!(t instanceof HTMLInputElement)) return false;
      if (t.hasAttribute("data-ad-ghu")) {
        typing = false;
        const v = t.value.trim();
        if (v !== settings.github.username) {
          settings.github.username = v;
          persist("saved · github will refresh");
        }
        return true;
      }
      if (t.hasAttribute("data-ad-cat")) {
        typing = false;
        const i = +attr(t, "data-ad-cat");
        const c = cats[i];
        if (!c) return true;
        c.name = t.value.trim();
        if (!c.name) {
          if (c.id) ctx.toast("a category needs a name");
          return true;
        }
        if (!c.id) {
          c.id = uniqueSlug(c.name, cats.map((x) => x.id || ""), "category", 24);
          const id = cats[i].id;
          const row = t.closest(".ad-cat")?.querySelector(".ad-td");
          if (row && id) row.textContent = "/" + id;
          persist("added " + c.name);
        } else persist();
        return true;
      }
      return false;
    },
    keydown(e, t) {
      if (wx.keydown(e, t)) return true;
      if (t instanceof HTMLInputElement && (t.hasAttribute("data-ad-ghu") || t.hasAttribute("data-ad-cat")) && e.key === "Enter") {
        e.preventDefault();
        t.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
      if (t.id === "ad-tag-in" && t instanceof HTMLInputElement) {
        if (e.key === "Enter" || e.key === ",") {
          e.preventDefault();
          if (addTag(t.value)) {
            renderKeep(-1);
            $("#ad-tag-in")?.focus({ preventScroll: true });
          } else t.value = "";
        } else if (e.key === "Backspace" && !t.value && settings.tags.length) {
          const r = settings.tags.pop();
          persist();
          renderKeep(-1);
          $("#ad-tag-in")?.focus({ preventScroll: true });
          ctx.say("removed " + r);
        }
        return true;
      }
      return false;
    },
    focusout(_e, t) {
      wx.focusout(t);
    },
    focus(k) {
      const el = $("#ad-" + k);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: ctx.motion() ? "smooth" : "auto" });
      el.querySelector<HTMLElement>("input, textarea, button.ad-day:not([disabled]), button:not([disabled])")?.focus({ preventScroll: true });
    },
  };
}
