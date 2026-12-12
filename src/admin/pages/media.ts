import type { MediaAssetDTO, MediaListResponse } from "@/lib/admin/api-types";
import { ApiFailure, api, errText } from "../api";
import type { Ctx, Page } from "../context";
import { attr, closest, esc, fmt, IC } from "../dom";
import { bindDrop } from "../sortable";
import { UPLOAD_ACCEPT, uploadImage } from "../upload";

/*
 * 05 media: every uploaded image with its size, where it is used, alt text and
 * a markdown snippet to paste. Upload by dropping or browsing; delete refuses
 * an image that is still in use unless confirmed again.
 */

type MediaList = MediaListResponse & { missing?: string[] };

export function createMedia(ctx: Ctx): Page {
  const { $ } = ctx;
  const panel = () => $("#ad-p-media") as HTMLElement;
  const altTimers = new Map<string, number>();
  /** id -> uses reported by the server when a delete was refused */
  const confirm = new Map<string, string[] | null>();
  let uploading = 0;

  const data = (): MediaList | null => (ctx.S.media && ctx.S.media !== "error" ? (ctx.S.media as MediaList) : null);
  const assets = () => data()?.assets || [];

  function dropHTML() {
    const d = data();
    if (d && d.storage === "not-configured") {
      const miss = d.missing?.length ? d.missing.join(", ") : "object storage settings";
      return `<div class="ad-drop is-off" id="ad-mdrop"><span>uploads are off until the server has ${esc(miss)}</span></div>`;
    }
    return `<div class="ad-drop" id="ad-mdrop"><span>drop images here, or</span><label class="ad-btn ad-k">browse<input type="file" accept="${UPLOAD_ACCEPT}" multiple data-ad-file="media"></label><span>${uploading ? `uploading ${uploading}…` : "png, jpeg, webp, gif or avif · up to 10 MB"}${d?.storage === "local-disk" ? " · saved to local disk" : ""}</span></div>`;
  }

  function actHTML(m: MediaAssetDTO) {
    if (confirm.has(m.id)) {
      const uses = confirm.get(m.id);
      return uses && uses.length
        ? `<span class="ad-confirm ad-mconfirm"><span>in ${esc(uses.join(", "))}</span><button class="ad-btn ad-warn ad-k" type="button" data-ad-mdel-yes="${esc(m.id)}" data-force="1">delete anyway</button><button class="ad-btn ad-ghost ad-k" type="button" data-ad-mdel-no="${esc(m.id)}">keep</button></span>`
        : `<span class="ad-confirm ad-mconfirm">delete? <button class="ad-btn ad-warn ad-k" type="button" data-ad-mdel-yes="${esc(m.id)}">yes, delete</button><button class="ad-btn ad-ghost ad-k" type="button" data-ad-mdel-no="${esc(m.id)}">keep</button></span>`;
    }
    return `<span class="ad-hint">${m.alt ? "" : "needs alt text"}</span><button class="ad-btn ad-ghost ad-k" type="button" data-ad-md="${esc(m.id)}">copy markdown</button>`;
  }

  function cardHTML(m: MediaAssetDTO) {
    return (
      `<li class="ad-mcard" data-id="${esc(m.id)}"><figure><img src="${esc(m.url)}" alt="" loading="lazy" decoding="async"><button class="ad-x ad-k ad-mdel" type="button" data-ad-mdel="${esc(m.id)}" aria-label="delete ${esc(m.name)}" title="delete">✕</button><figcaption><span class="ad-mname">${esc(m.name)}</span><span class="ad-mmeta">${m.width ? m.width + "×" + m.height : "…"} · ${fmt(Math.max(1, Math.round(m.size / 1024)))} KB</span><span class="ad-mmeta" title="${esc(m.usedBy.join(", "))}">${m.usedBy.length ? "in " + esc(m.usedBy.join(", ")) : "not used yet"}</span></figcaption></figure>` +
      `<div class="ad-f"><label class="ad-vh" for="ad-ma-${esc(m.id)}">alt text for ${esc(m.name)}</label><input id="ad-ma-${esc(m.id)}" class="ad-in" data-ad-alt="${esc(m.id)}" value="${esc(m.alt)}" placeholder="alt text" maxlength="300"></div>` +
      `<div class="ad-mact">${actHTML(m)}</div></li>`
    );
  }

  function render() {
    const list = assets();
    const d = data();
    let h = `<div class="ad-pin"><header class="ad-ph"><h1 id="ad-h-media" tabindex="-1"><span class="ad-crumb">${list.length} images · ${list.filter((m) => m.usedBy.length).length} in use</span>media</h1></header>` + dropHTML();
    if (ctx.S.media === null) h += '<div class="ad-none-row">loading images…</div>';
    else if (ctx.S.media === "error") h += '<div class="ad-none-row">images could not be loaded. <button class="ad-link ad-acc ad-k" type="button" data-ad-reload="media" style="background:none;border:0;padding:0;cursor:pointer">try again</button></div>';
    else if (!list.length)
      h += `<div class="ad-empty"><span class="ad-empty-glyph">${IC.image}</span><h3>no images yet</h3><p>screenshots for projects and figures for posts live here. each one gets alt text and a markdown snippet to paste.</p><span class="ad-hint">${d?.storage === "not-configured" ? "uploads start working once storage is set up" : "drop a file above to add one"}</span></div>`;
    else h += `<ul class="ad-mgrid">${list.map(cardHTML).join("")}</ul>`;
    h += "</div>";
    panel().innerHTML = h;
    bindDrop($("#ad-mdrop"), (f) => void addMedia(f), ctx.signal);
  }

  function refreshCard(id: string, focusSel?: string) {
    const m = assets().find((x) => x.id === id);
    const li = $(`.ad-mcard[data-id="${CSS.escape(id)}"]`);
    if (!m || !li) return;
    const act = li.querySelector(".ad-mact");
    if (act) act.innerHTML = actHTML(m);
    if (focusSel) li.querySelector<HTMLElement>(focusSel)?.focus();
  }

  async function addMedia(files: FileList) {
    const d = data();
    if (d && d.storage === "not-configured") {
      ctx.toast("uploads are off · storage is not set up on the server");
      return;
    }
    const list = Array.from(files);
    uploading += list.length;
    render();
    let ok = 0;
    for (const f of list) {
      try {
        const asset = await uploadImage(f);
        const cur = data();
        if (cur) cur.assets = [asset, ...cur.assets.filter((a) => a.id !== asset.id)];
        ok++;
      } catch (e) {
        ctx.toast("upload failed · " + errText(e));
      } finally {
        uploading--;
      }
    }
    if (ctx.route() === "media") render();
    else ctx.invalidate("media");
    if (ok) {
      ctx.toast(`uploaded ${ok} ${ok === 1 ? "image" : "images"}`);
      ctx.invalidate("overview");
    }
  }

  async function saveAlt(id: string, alt: string) {
    try {
      const res = await api<{ asset: MediaAssetDTO }>(`/api/admin/media/${encodeURIComponent(id)}`, { method: "PATCH", json: { alt } });
      const m = assets().find((x) => x.id === id);
      if (m) m.alt = res.asset.alt;
    } catch (e) {
      ctx.toast("alt text not saved · " + errText(e));
    }
  }
  function flushAlt(id: string, input: HTMLInputElement) {
    const t = altTimers.get(id);
    if (t) window.clearTimeout(t);
    altTimers.delete(id);
    void saveAlt(id, input.value.trim());
  }

  async function remove(id: string, force: boolean) {
    const m = assets().find((x) => x.id === id);
    try {
      await api(`/api/admin/media/${encodeURIComponent(id)}${force ? "?force=1" : ""}`, { method: "DELETE" });
      const cur = data();
      if (cur) cur.assets = cur.assets.filter((a) => a.id !== id);
      confirm.delete(id);
      render();
      $("#ad-h-media")?.focus({ preventScroll: true });
      ctx.toast("deleted " + (m?.name || "image"));
      ctx.invalidate("overview");
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 409) {
        const uses = Array.isArray(e.body?.usedBy) ? (e.body.usedBy as string[]) : ["a project or post"];
        confirm.set(id, uses);
        refreshCard(id, "[data-ad-mdel-no]");
        return;
      }
      ctx.toast("not deleted · " + errText(e));
    }
  }

  return {
    render,
    dirty: () => uploading > 0 || altTimers.size > 0,
    click(_e, t) {
      let el: HTMLElement | null;
      if ((el = closest(t, "[data-ad-md]"))) {
        const m = assets().find((x) => x.id === attr(el, "data-ad-md"));
        if (!m) return true;
        const alt = (el.closest(".ad-mcard")?.querySelector<HTMLInputElement>("[data-ad-alt]")?.value || "").trim();
        const md = `![${alt.replace(/[[\]]/g, "")}](${m.url})`;
        try {
          void navigator.clipboard?.writeText(md).catch(() => {});
        } catch {
          /* clipboard is optional */
        }
        const btn = el;
        btn.textContent = "copied";
        ctx.later(() => (btn.textContent = "copy markdown"), 1400);
        ctx.say("copied " + md);
        return true;
      }
      if ((el = closest(t, "[data-ad-mdel]"))) {
        const id = attr(el, "data-ad-mdel");
        const m = assets().find((x) => x.id === id);
        confirm.set(id, m && m.usedBy.length ? m.usedBy : null);
        refreshCard(id, "[data-ad-mdel-no]");
        return true;
      }
      if ((el = closest(t, "[data-ad-mdel-no]"))) {
        const id = attr(el, "data-ad-mdel-no");
        confirm.delete(id);
        refreshCard(id);
        $(`[data-ad-mdel="${CSS.escape(id)}"]`)?.focus();
        return true;
      }
      if ((el = closest(t, "[data-ad-mdel-yes]"))) {
        (el as HTMLButtonElement).disabled = true;
        void remove(attr(el, "data-ad-mdel-yes"), el.hasAttribute("data-force"));
        return true;
      }
      if (closest(t, '[data-ad-reload="media"]')) {
        ctx.S.media = null;
        render();
        void ctx.load("media");
        return true;
      }
      return false;
    },
    input(_e, t) {
      if (t instanceof HTMLInputElement && t.hasAttribute("data-ad-alt")) {
        const id = attr(t, "data-ad-alt");
        const hn = t.closest(".ad-mcard")?.querySelector(".ad-mact .ad-hint");
        if (hn) hn.textContent = t.value.trim() ? "" : "needs alt text";
        const prev = altTimers.get(id);
        if (prev) window.clearTimeout(prev);
        altTimers.set(
          id,
          ctx.later(() => {
            altTimers.delete(id);
            void saveAlt(id, t.value.trim());
          }, 700),
        );
        return true;
      }
      return false;
    },
    change(_e, t) {
      if (t instanceof HTMLInputElement && attr(t, "data-ad-file") === "media" && t.files?.length) {
        void addMedia(t.files);
        return true;
      }
      if (t instanceof HTMLInputElement && t.hasAttribute("data-ad-alt") && altTimers.has(attr(t, "data-ad-alt"))) {
        flushAlt(attr(t, "data-ad-alt"), t);
        return true;
      }
      return false;
    },
    escape() {
      const a = document.activeElement;
      const card = a instanceof Element ? a.closest(".ad-mcard") : null;
      const id = card ? attr(card, "data-id") : "";
      if (id && confirm.has(id)) {
        confirm.delete(id);
        refreshCard(id);
        $(`[data-ad-mdel="${CSS.escape(id)}"]`)?.focus();
        return true;
      }
      return false;
    },
  };
}
