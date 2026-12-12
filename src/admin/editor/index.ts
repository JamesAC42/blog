/*
 * The article editor, mounted by the admin shell into an empty element.
 *
 * This module is small on purpose: it puts the editor's markup in place (so the
 * frame and "loading the editor…" show at once) and loads the editor itself
 * (CodeMirror, the renderer, KaTeX, highlight.js) with a dynamic import, so none
 * of that lands in the public site's or the rest of the admin's bundles.
 */
import "@/styles/editor.css";
import { EDITOR_HTML } from "./template";

export type EditorHost = {
  /** post to open; null starts a new draft */
  postId: string | null;
  /** go to another admin page, e.g. "/admin/posts" or "/admin/editor/<id>" */
  navigate(path: string): void;
  /** show a short message in the admin's toast */
  toast(message: string): void;
};
export type EditorHandle = {
  /** remove listeners and DOM; flushes a pending autosave first */
  destroy(): void;
  /** true while there are changes the server has not confirmed */
  isDirty(): boolean;
  /** open the Markdown guide drawer */
  openGuide(): void;
};

export function mountEditor(root: HTMLElement, host: EditorHost): EditorHandle {
  root.innerHTML = EDITOR_HTML;
  const edRoot = root.firstElementChild as HTMLElement;
  let inner: EditorHandle | null = null;
  let destroyed = false;
  let guideWanted = false;

  import("./editor")
    .then((m) => m.mount(edRoot, host))
    .then((handle) => {
      if (destroyed) return handle.destroy();
      inner = handle;
      if (guideWanted) handle.openGuide();
    })
    .catch((e: unknown) => {
      if (destroyed) return;
      console.error(e);
      const fail = edRoot.querySelector<HTMLElement>(".ed-fail");
      if (fail) fail.hidden = false;
    });

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      inner?.destroy();
      inner = null;
      root.textContent = "";
    },
    isDirty: () => inner?.isDirty() ?? false,
    openGuide() {
      if (inner) inner.openGuide();
      else guideWanted = true;
    },
  };
}
