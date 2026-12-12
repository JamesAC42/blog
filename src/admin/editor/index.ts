/*
 * The article editor, mounted by the admin shell into an empty element.
 *
 * TEMPORARY STUB: replaced by the real editor.
 */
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

export function mountEditor(root: HTMLElement, _host: EditorHost): EditorHandle {
  root.textContent = "editor";
  return { destroy() { root.textContent = ""; }, isDirty: () => false, openGuide() {} };
}
