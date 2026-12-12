import type { ProjectsResponse } from "@/lib/admin/api-types";
import { COPY_FIELDS } from "@/lib/content/copy-fields";
import { PROJECT_STATUS, PROJECT_STATUS_LABEL, type Project, type ProjectsDoc, type Shot } from "@/lib/content/schema";
import { api, errText, saver } from "../api";
import type { Ctx, Page } from "../context";
import { attr, clone, closest, esc, handle, IC, pad, uniqueSlug } from "../dom";
import { bindDrop, sortable } from "../sortable";
import { UPLOAD_ACCEPT, precheck, uploadImage } from "../upload";

/*
 * 02 projects: the now and before lists, drag reorder, show/hide, and the edit
 * drawer with the screenshot manager. Every change is saved to the server at
 * once (the whole document, newest wins).
 */

type ListKey = "now" | "before";
type DShot = Shot & { pending?: boolean };
type Draft = Omit<Project, "shots"> & { shots: DShot[]; list: ListKey };

const LIMITS = { name: 40, desc: 120, long: 4000, linkLabel: 60, url: 300, src: 300 } as const;
const STATUS_OPTS: [string, string][] = PROJECT_STATUS.map((s) => [s, PROJECT_STATUS_LABEL[s]]);

export type ProjectsPage = Page & { closeDrawer(): void; openNew(list: "now" | "before"): void; doc(): ProjectsDoc };

export function createProjects(ctx: Ctx, copyBase: () => Record<string, string>): ProjectsPage {
  const { $, $$ } = ctx;
  const panel = () => $("#ad-p-projects") as HTMLElement;
  const drawer = $("#ad-drawer") as HTMLElement;
  let doc: ProjectsDoc = ctx.S.boot.projects;
  let D: Draft | null = null;
  let Dnew = false;
  let Dsel = 0;
  let Dreturn: Element | null = null;
  let okMsg = "";
  const blobs = new Set<string>();

  const store = saver<ProjectsDoc>(
    async (value) => {
      await api<ProjectsResponse>("/api/admin/projects", { method: "PUT", json: { projects: value } });
    },
    (e) => {
      okMsg = "";
      ctx.toast("not saved · " + errText(e));
    },
    () => {
      if (okMsg) ctx.toast(okMsg);
      okMsg = "";
      ctx.invalidate("overview");
      ctx.invalidate("media");
    },
  );
  function persist(msg = "") {
    okMsg = msg;
    ctx.S.boot.projects = doc;
    store.save(clone(doc));
  }

  function byId(id: string): { p: Project; list: ListKey; i: number } | null {
    for (const k of ["now", "before"] as const) {
      const i = doc[k].findIndex((p) => p.id === id);
      if (i >= 0) return { p: doc[k][i], list: k, i };
    }
    return null;
  }

  function projRow(p: Project) {
    const th = p.shots[0]
      ? `<img class="ad-pthumb" src="${esc(p.shots[0].src)}" alt="" loading="lazy" decoding="async">`
      : '<span class="ad-pthumb ad-none" aria-hidden="true">·</span>';
    return (
      `<li class="ad-prow${p.visible ? "" : " is-hidden"}" data-id="${esc(p.id)}">${handle(p.name)}` +
      `<button class="ad-popen ad-k" type="button" data-ad-open="${esc(p.id)}">${th}<span class="ad-ptx"><span class="ad-pn">${esc(p.name || "untitled")}</span><span class="ad-pd">${esc(p.desc || "no description yet")}</span></span></button>` +
      `<span class="ad-st" data-s="${p.status}"><i></i>${PROJECT_STATUS_LABEL[p.status]}</span><span class="ad-py">${esc(p.since || "····")}</span>` +
      `<button class="ad-sw ad-k" type="button" role="switch" data-ad-vis="${esc(p.id)}" aria-checked="${p.visible}" aria-label="show ${esc(p.name)} on the site" title="${p.visible ? "shown on the site" : "hidden from the site"}"><i></i></button></li>`
    );
  }

  function render() {
    const total = doc.now.length + doc.before.length;
    let h = `<div class="ad-pin"><header class="ad-ph"><h1 id="ad-h-projects" tabindex="-1"><span class="ad-crumb">${total} projects · ${doc.now.length} now · ${doc.before.length} before</span>projects</h1><div class="ad-ph-act"><button class="ad-btn ad-pri ad-k" type="button" data-ad-newp="now">${IC.plus}add project</button></div></header>`;
    if (!total) {
      h += `<div class="ad-empty"><span class="ad-empty-glyph">${IC.frame}</span><h3>no projects yet</h3><p>add the thing you are building now. it shows under 01 now with its screenshots, status and stack.</p><button class="ad-btn ad-pri ad-k" type="button" data-ad-newp="now">${IC.plus}add your first project</button><span class="ad-hint">older work goes under 03 before. you can move it later.</span></div>`;
    } else {
      const base = copyBase();
      ([["now", "01", "s1_s"], ["before", "03", "s3_s"]] as const).forEach(([key, code, sub]) => {
        const arr = doc[key];
        h +=
          `<section class="ad-sec"><div class="ad-sh"><h2><b>${code} ${key}</b>${esc(base[sub] || COPY_FIELDS[sub]?.ph || "")}</h2><span class="ad-m ad-mu">${arr.filter((p) => p.visible).length} shown · ${arr.length} total</span></div>` +
          '<div class="ad-pcol" aria-hidden="true"><span></span><span>project</span><span>status</span><span>since</span><span>show</span></div>' +
          `<ul class="ad-plist" data-list="${key}">${arr.length ? arr.map(projRow).join("") : '<li class="ad-none-row">empty. move a project here from its drawer, or add one.</li>'}</ul>` +
          `<div class="ad-add-row"><button class="ad-btn ad-k" type="button" data-ad-newp="${key}">${IC.plus}add to ${key}</button><span class="ad-hint">drag <span aria-hidden="true">⠿</span> to reorder, or <kbd class="ad-kbd">space</kbd> then arrows</span></div></section>`;
      });
    }
    h += "</div>";
    panel().innerHTML = h;
    $$(".ad-plist").forEach((ul) => {
      const key = attr(ul, "data-list") as ListKey;
      sortable(
        ul,
        {
          item: ".ad-prow",
          label: (it) => byId(attr(it, "data-id"))?.p.name || "project",
          onEnd: (order) => {
            const map = new Map(doc[key].map((p) => [p.id, p]));
            const next = order.map((id) => map.get(id)).filter((p): p is Project => !!p);
            if (next.map((p) => p.id).join() === doc[key].map((p) => p.id).join()) return;
            doc = { ...doc, [key]: next };
            persist();
          },
        },
        ctx,
      );
    });
  }

  /* ---------- drawer ---------- */
  function seg(name: string, opts: [string, string][], cur: string) {
    return `<div class="ad-seg" role="radiogroup" aria-label="${name}">${opts.map((o) => `<button type="button" role="radio" class="ad-k" data-seg="${name}" data-v="${o[0]}" aria-checked="${o[0] === cur}">${o[1]}</button>`).join("")}</div>`;
  }
  type DKey = "name" | "desc" | "long" | "linkLabel" | "url" | "src";
  function dField(k: DKey, l: string, ph: string, o: { md?: 1; mono?: 1; big?: 1; max?: number; right?: string } = {}) {
    const v = (D && D[k]) || "";
    const id = "ad-d-" + k;
    const inp = o.md
      ? `<textarea id="${id}" class="ad-in ad-md" data-dk="${k}" rows="6" placeholder="${esc(ph)}" style="min-height:130px">${esc(v)}</textarea>`
      : `<input id="${id}" class="ad-in${o.mono ? " ad-mono" : ""}${o.big ? " ad-big" : ""}" data-dk="${k}" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off">`;
    const cnt = o.max ? `<span class="ad-cnt${v.length > o.max ? " is-over" : ""}" data-cnt="${k}" data-max="${o.max}">${v.length} / ${o.max}</span>` : o.right || "";
    return `<div class="ad-f"><div class="ad-f-top"><label for="${id}">${l}</label>${cnt}</div>${inp}</div>`;
  }
  function shotsHTML() {
    if (!D) return "";
    return (
      D.shots
        .map(
          (s, i) =>
            `<li class="ad-shot${i === Dsel ? " is-sel" : ""}" data-id="${i}"><button class="ad-shot-b ad-k" type="button" data-ad-shot="${i}" aria-label="edit image ${i + 1}, ${esc(s.cap || "no caption")}"><img src="${esc(s.src)}" alt="" loading="lazy" decoding="async"${s.pending ? ' style="opacity:.5"' : ""}></button><span class="ad-shot-i">${pad(i + 1)}</span>${handle("image " + (i + 1))}<span class="ad-shot-cap">${s.pending ? "uploading…" : esc(s.cap || "no caption") + (i === 0 ? " · cover" : "")}</span></li>`,
        )
        .join("") +
      `<li class="ad-shot-addli"><label class="ad-shot-add" id="ad-shot-add">${IC.plus}<span>add image</span><span>drop or browse</span><input type="file" accept="${UPLOAD_ACCEPT}" multiple data-ad-file="shot"></label></li>`
    );
  }
  function shotEd() {
    if (!D) return "";
    const s = D.shots[Dsel];
    if (!s) return `<p class="ad-hint" style="margin-top:8px">${D.shots.length ? "pick an image to edit its caption and alt text." : "no screenshots yet. the first image is the cover."} png, jpeg, webp, gif or avif, up to 10 MB.</p>`;
    return (
      `<div class="ad-shot-ed"><div class="ad-shot-ed-h"><span>image ${pad(Dsel + 1)}${Dsel === 0 ? " · cover" : ""}</span><span>${s.pending ? "uploading…" : esc(s.src)}</span></div>` +
      `<div class="ad-f-row" style="--n:2"><div class="ad-f"><div class="ad-f-top"><label for="ad-sc">caption</label></div><input id="ad-sc" class="ad-in" data-sk="cap" value="${esc(s.cap)}" placeholder="shown under the image" maxlength="120"></div>` +
      `<div class="ad-f"><div class="ad-f-top"><label for="ad-sa">alt text</label></div><input id="ad-sa" class="ad-in" data-sk="alt" value="${esc(s.alt)}" placeholder="what it shows, for screen readers" maxlength="300"></div></div>` +
      `<div style="display:flex;justify-content:space-between;align-items:center;padding:2px 0 6px"><span class="ad-hint">${s.w && s.h ? s.w + "×" + s.h : ""}</span><button class="ad-btn ad-ghost ad-k" type="button" data-ad-rmshot="${Dsel}">remove image</button></div></div>`
    );
  }
  function renderDrawer() {
    if (!D) return;
    drawer.innerHTML =
      `<div class="ad-dh"><h2 id="ad-dr-h"><small>${Dnew ? "new project" : "edit project · " + D.list}</small>${esc(D.name || "untitled")}</h2><button class="ad-btn ad-ghost ad-k" type="button" data-ad-close aria-label="close drawer">close ✕</button></div>` +
      '<form class="ad-db" id="ad-dform" novalidate>' +
      dField("name", "name", "project name", { big: 1, max: LIMITS.name }) +
      dField("desc", "one line", "what it is, in one sentence", { max: LIMITS.desc }) +
      dField("long", "longer description", "how it works, what was hard. markdown works.", { md: 1, right: '<span class="ad-cnt">markdown</span>' }) +
      `<div class="ad-f-row" style="--n:2">${dField("linkLabel", "link label", "example.com")}${dField("url", "link url", "https://", { mono: 1 })}</div>` +
      dField("src", "source url", "https://github.com/…", { mono: 1 }) +
      `<div class="ad-dsec"><span>status</span><span>since</span></div><div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">${seg("status", STATUS_OPTS, D.status)}` +
      `<div class="ad-f" style="width:90px;margin:0;padding:0 4px"><label class="ad-vh" for="ad-d-since">since</label><input id="ad-d-since" class="ad-in ad-num" data-dk="since" value="${esc(D.since)}" placeholder="${new Date().getFullYear()}" inputmode="numeric" maxlength="4"></div></div>` +
      `<div class="ad-dsec"><span>list</span><span>shown on the site</span></div><div style="display:flex;justify-content:space-between;align-items:center;gap:12px">${seg("list", [["now", "01 now"], ["before", "03 before"]], D.list)}` +
      `<button class="ad-sw ad-k" type="button" role="switch" data-ad-dvis aria-checked="${D.visible}" aria-label="shown on the site"><i></i></button></div>` +
      `<div class="ad-dsec"><label for="ad-chip-in">stack</label><span>${D.stack.length}</span></div>` +
      `<div class="ad-chips" id="ad-chips">${D.stack.map((s, i) => `<span class="ad-chip">${esc(s)}<button type="button" class="ad-k" data-ad-rmchip="${i}" aria-label="remove ${esc(s)}">✕</button></span>`).join("")}<input id="ad-chip-in" placeholder="add, then enter" autocomplete="off" maxlength="30"></div>` +
      `<div class="ad-dsec"><span>screenshots</span><span>${D.shots.length} · drag to reorder</span></div>` +
      `<ul class="ad-shots" id="ad-shots">${shotsHTML()}</ul><div id="ad-shot-ed">${shotEd()}</div>` +
      `</form><div class="ad-df" id="ad-dfoot">${dFoot()}</div>`;
    sortable(
      $("#ad-shots"),
      {
        item: ".ad-shot",
        grid: true,
        label: (it) => "image " + (+attr(it, "data-id") + 1),
        onEnd: (order) => {
          if (!D) return;
          const cur = D.shots[Dsel];
          const shots = D.shots;
          D.shots = order.map((i) => shots[+i]);
          Dsel = Math.max(0, D.shots.indexOf(cur));
          refreshShots(true);
        },
      },
      ctx,
    );
    bindDrop($("#ad-shot-add"), addShots, ctx.signal);
  }
  function dFoot(confirmDel?: boolean) {
    if (!D) return "";
    if (confirmDel) return `<span class="ad-confirm ad-sp">delete ${esc(D.name || "this project")}? <button class="ad-btn ad-warn ad-k" type="button" data-ad-del-yes>yes, delete</button><button class="ad-btn ad-ghost ad-k" type="button" data-ad-del-no>keep</button></span>`;
    return (
      (Dnew ? '<span class="ad-sp ad-hint">not saved yet</span>' : '<button class="ad-btn ad-ghost ad-k ad-sp" type="button" data-ad-del>delete</button>') +
      `<button class="ad-btn ad-k" type="button" data-ad-close>cancel</button><button class="ad-btn ad-pri ad-k" type="button" data-ad-dsave>${Dnew ? "add project" : "save"}</button>`
    );
  }
  function refreshShots(keepFocus?: boolean) {
    const ul = $("#ad-shots");
    if (!ul || !D) return;
    const act = document.activeElement;
    const pos = keepFocus && act && ul.contains(act) && act.classList.contains("ad-handle") ? $$(".ad-shot", ul).indexOf(act.closest(".ad-shot") as HTMLElement) : -1;
    ul.innerHTML = shotsHTML();
    if (pos >= 0) {
      const li = $$(".ad-shot", ul)[pos];
      if (li) $(".ad-handle", li)?.focus();
    }
    ($("#ad-shot-ed") as HTMLElement).innerHTML = shotEd();
    bindDrop($("#ad-shot-add"), addShots, ctx.signal);
    const c = drawer.querySelectorAll(".ad-dsec")[3];
    if (c?.lastChild) c.lastChild.textContent = D.shots.length + " · drag to reorder";
  }
  function addShots(files: FileList) {
    if (!D) return;
    const target = D;
    let added = 0;
    for (const f of Array.from(files)) {
      const bad = precheck(f);
      if (bad) {
        ctx.toast(bad);
        continue;
      }
      if (target.shots.length >= 24) {
        ctx.toast("24 images at most");
        break;
      }
      const blob = URL.createObjectURL(f);
      blobs.add(blob);
      const shot: DShot = { src: blob, cap: f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 120), alt: "", pending: true };
      target.shots.push(shot);
      added++;
      uploadImage(f)
        .then((asset) => {
          shot.src = asset.url;
          if (asset.width) shot.w = asset.width;
          if (asset.height) shot.h = asset.height;
          shot.pending = false;
          ctx.invalidate("media");
        })
        .catch((e) => {
          const i = target.shots.indexOf(shot);
          if (i >= 0) target.shots.splice(i, 1);
          if (D === target) Dsel = Math.min(Dsel, target.shots.length - 1);
          ctx.toast("upload failed · " + errText(e));
        })
        .finally(() => {
          URL.revokeObjectURL(blob);
          blobs.delete(blob);
          if (D === target) refreshShots();
        });
    }
    if (added) {
      Dsel = target.shots.length - 1;
      refreshShots();
      ctx.say(`uploading ${added} ${added === 1 ? "image" : "images"}`);
    }
  }
  function openDrawer(id: string | null, list: ListKey | null, from?: Element | null) {
    const f = id ? byId(id) : null;
    Dnew = !f;
    const base: Project = f
      ? clone(f.p)
      : { id: "", name: "", desc: "", long: "", status: list === "before" ? "archived" : "dev", since: String(new Date().getFullYear()), linkLabel: "", url: "", src: "", stack: [], visible: true, shots: [] };
    D = { ...base, list: f ? f.list : list || "now" };
    Dsel = D.shots.length ? 0 : -1;
    Dreturn = from || document.activeElement;
    renderDrawer();
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    ctx.later(() => $("#ad-d-name")?.focus({ preventScroll: true }), ctx.motion() ? 120 : 0);
  }
  function closeDrawer() {
    if (!drawer.classList.contains("is-open")) return;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    const r = Dreturn;
    D = null;
    if (r instanceof HTMLElement && document.contains(r)) r.focus({ preventScroll: true });
  }
  function fail(msg: string, sel: string) {
    ctx.toast(msg);
    $(sel)?.focus();
  }
  function saveDrawer() {
    if (!D) return;
    const name = D.name.trim();
    if (!name) {
      const n = $<HTMLInputElement>("#ad-d-name");
      if (n) {
        n.focus();
        n.placeholder = "a name is needed";
      }
      return;
    }
    for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
      if (D[k].length > LIMITS[k]) return fail(`${k === "desc" ? "one line" : k === "long" ? "longer description" : k === "linkLabel" ? "link label" : k === "src" ? "source url" : k === "url" ? "link url" : "name"} is too long (${D[k].length} / ${LIMITS[k]})`, "#ad-d-" + k);
    }
    if (D.shots.some((s) => s.pending)) return ctx.toast("wait for the uploads to finish");
    const f = Dnew ? null : byId(D.id);
    const list = D.list;
    const taken = [...doc.now, ...doc.before].map((p) => p.id);
    const p: Project = {
      id: Dnew || !D.id ? uniqueSlug(name, taken, "project", 60) : D.id,
      name,
      desc: D.desc.trim(),
      long: D.long,
      status: D.status,
      since: D.since.trim(),
      linkLabel: D.linkLabel.trim(),
      url: D.url.trim(),
      src: D.src.trim(),
      stack: D.stack,
      visible: D.visible,
      shots: D.shots.map((s) => {
        const o: Shot = { src: s.src, cap: s.cap.trim(), alt: s.alt.trim() };
        if (s.w) o.w = s.w;
        if (s.h) o.h = s.h;
        return o;
      }),
    };
    const next: ProjectsDoc = { now: doc.now.slice(), before: doc.before.slice() };
    if (f) {
      if (f.list === list) next[list][f.i] = p;
      else {
        next[f.list].splice(f.i, 1);
        next[list].unshift(p);
      }
    } else next[list].unshift(p);
    doc = next;
    render();
    closeDrawer();
    $(`[data-ad-open="${CSS.escape(p.id)}"]`)?.focus({ preventScroll: false });
    persist((f ? "saved " : "added ") + p.name);
  }

  return {
    render,
    closeDrawer,
    openNew: (list) => openDrawer(null, list, $("[data-ad-newp]")),
    doc: () => doc,
    dirty: () => store.busy() || store.failed() || (!!D && drawer.classList.contains("is-open") && D.shots.some((s) => s.pending)),
    click(_e, t) {
      let el: HTMLElement | null;
      if ((el = closest(t, "[data-ad-open]"))) {
        openDrawer(attr(el, "data-ad-open"), null, el);
        return true;
      }
      if ((el = closest(t, "[data-ad-vis]"))) {
        const r = byId(attr(el, "data-ad-vis"));
        if (!r) return true;
        const p = { ...r.p, visible: !r.p.visible };
        const arr = doc[r.list].slice();
        arr[r.i] = p;
        doc = { ...doc, [r.list]: arr };
        el.setAttribute("aria-checked", String(p.visible));
        el.title = p.visible ? "shown on the site" : "hidden from the site";
        el.closest(".ad-prow")?.classList.toggle("is-hidden", !p.visible);
        const sec = el.closest(".ad-sec")?.querySelector(".ad-sh .ad-m");
        if (sec) sec.textContent = `${arr.filter((x) => x.visible).length} shown · ${arr.length} total`;
        ctx.say(p.name + (p.visible ? " shown" : " hidden"));
        persist();
        return true;
      }
      if ((el = closest(t, "[data-ad-newp]"))) {
        openDrawer(null, attr(el, "data-ad-newp") === "before" ? "before" : "now", el);
        return true;
      }
      if ((el = closest(t, ".ad-prow")) && !closest(t, "button")) {
        openDrawer(attr(el, "data-id"), null, $("[data-ad-open]", el));
        return true;
      }
      /* drawer */
      if (!D) return false;
      if (closest(t, "[data-ad-close]")) {
        closeDrawer();
        return true;
      }
      if (closest(t, "[data-ad-dsave]")) {
        saveDrawer();
        return true;
      }
      if (closest(t, "[data-ad-del]")) {
        ($("#ad-dfoot") as HTMLElement).innerHTML = dFoot(true);
        $("[data-ad-del-yes]")?.focus();
        return true;
      }
      if (closest(t, "[data-ad-del-no]")) {
        ($("#ad-dfoot") as HTMLElement).innerHTML = dFoot();
        $("[data-ad-del]")?.focus();
        return true;
      }
      if (closest(t, "[data-ad-del-yes]")) {
        const f0 = byId(D.id);
        const nm0 = D.name;
        if (f0) {
          const arr = doc[f0.list].slice();
          arr.splice(f0.i, 1);
          doc = { ...doc, [f0.list]: arr };
        }
        Dreturn = null;
        closeDrawer();
        render();
        $("#ad-h-projects")?.focus();
        persist("deleted " + nm0);
        return true;
      }
      if ((el = closest(t, "[data-seg]"))) {
        const sn = attr(el, "data-seg");
        const v = attr(el, "data-v");
        if (sn === "status" && (PROJECT_STATUS as readonly string[]).includes(v)) D.status = v as Project["status"];
        if (sn === "list" && (v === "now" || v === "before")) D.list = v;
        $$(`[data-seg="${sn}"]`, drawer).forEach((b) => b.setAttribute("aria-checked", String(b === el)));
        return true;
      }
      if ((el = closest(t, "[data-ad-dvis]"))) {
        D.visible = !D.visible;
        el.setAttribute("aria-checked", String(D.visible));
        return true;
      }
      if ((el = closest(t, "[data-ad-rmchip]"))) {
        D.stack.splice(+attr(el, "data-ad-rmchip"), 1);
        refreshChips();
        $("#ad-chip-in")?.focus();
        return true;
      }
      if ((el = closest(t, "[data-ad-shot]"))) {
        Dsel = +attr(el, "data-ad-shot");
        $$(".ad-shot", drawer).forEach((s, i) => s.classList.toggle("is-sel", i === Dsel));
        ($("#ad-shot-ed") as HTMLElement).innerHTML = shotEd();
        return true;
      }
      if ((el = closest(t, "[data-ad-rmshot]"))) {
        D.shots.splice(+attr(el, "data-ad-rmshot"), 1);
        Dsel = Math.min(Dsel, D.shots.length - 1);
        refreshShots();
        const nb = $$(".ad-shot-b", drawer)[Math.max(0, Dsel)] || $("#ad-shot-add input");
        nb?.focus();
        return true;
      }
      if (closest(t, "#ad-chips") && !closest(t, "button")) $("#ad-chip-in")?.focus();
      return false;
    },
    input(_e, t) {
      if (!D || !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return false;
      const k = attr(t, "data-dk");
      if (k) {
        if (k === "name" || k === "desc" || k === "long" || k === "linkLabel" || k === "url" || k === "src" || k === "since") D[k] = t.value;
        const cn = drawer.querySelector(`[data-cnt="${k}"]`);
        if (cn) {
          const max = +attr(cn, "data-max");
          cn.textContent = t.value.length + " / " + max;
          cn.classList.toggle("is-over", t.value.length > max);
        }
        if (k === "name") {
          const hd = $("#ad-dr-h");
          if (hd?.lastChild) hd.lastChild.textContent = t.value || "untitled";
        }
        return true;
      }
      const sk = attr(t, "data-sk");
      const s = D.shots[Dsel];
      if (sk && s) {
        if (sk === "cap") {
          s.cap = t.value;
          const cp = $$(".ad-shot-cap", drawer)[Dsel];
          if (cp) cp.textContent = (t.value || "no caption") + (Dsel === 0 ? " · cover" : "");
        } else s.alt = t.value;
        return true;
      }
      return false;
    },
    change(_e, t) {
      if (t instanceof HTMLInputElement && attr(t, "data-ad-file") === "shot" && t.files?.length) {
        addShots(t.files);
        t.value = "";
        return true;
      }
      return false;
    },
    keydown(e, t) {
      if (t.id === "ad-chip-in" && D && t instanceof HTMLInputElement) {
        if (e.key === "Enter" || e.key === ",") {
          e.preventDefault();
          const v = t.value.trim().slice(0, 30);
          if (v && D.stack.length >= 16) ctx.toast("16 at most");
          else if (v && !D.stack.includes(v)) {
            D.stack.push(v);
            refreshChips();
            ctx.say("added " + v);
          }
          t.value = "";
        } else if (e.key === "Backspace" && !t.value && D.stack.length) {
          const r = D.stack.pop();
          refreshChips();
          ctx.say("removed " + r);
        }
        return true;
      }
      if (e.key === "Escape" && drawer.classList.contains("is-open") && drawer.contains(t)) {
        e.preventDefault();
        closeDrawer();
        return true;
      }
      if (e.key === "Enter" && t.matches("#ad-dform input")) {
        e.preventDefault();
        saveDrawer();
        return true;
      }
      return false;
    },
    destroy() {
      for (const b of blobs) URL.revokeObjectURL(b);
      blobs.clear();
    },
  };

  function refreshChips() {
    const box = $("#ad-chips");
    const inp = $("#ad-chip-in");
    if (!box || !inp || !D) return;
    $$(".ad-chip", box).forEach((c) => c.remove());
    D.stack.forEach((s, i) => {
      const sp = document.createElement("span");
      sp.className = "ad-chip";
      sp.innerHTML = `${esc(s)}<button type="button" class="ad-k" data-ad-rmchip="${i}" aria-label="remove ${esc(s)}">✕</button>`;
      box.insertBefore(sp, inp);
    });
    const c = drawer.querySelectorAll(".ad-dsec")[2];
    if (c?.lastChild) c.lastChild.textContent = String(D.stack.length);
  }
}
