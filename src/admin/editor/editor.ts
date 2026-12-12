/*
 * The article editor: CodeMirror source, live article preview, details, autosave
 * to the server (with a copy in this browser), version history, publish
 * checklist, image uploads and the Markdown guide. Ported from the mockup's
 * editor (ed-build/src/app.js); loaded lazily by ./index.ts.
 */
import { EditorState, EditorSelection, Prec, type SelectionRange } from "@codemirror/state";
import { EditorView, keymap, drawSelection, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentLess } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting, HighlightStyle, indentUnit } from "@codemirror/language";
import { search, searchKeymap, openSearchPanel } from "@codemirror/search";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { tags as t } from "@lezer/highlight";
import "katex/dist/katex.min.css";
import "@/styles/article.css";
import { createRenderer, slugify, countWords, type RenderResult } from "@/lib/markdown/render";
import { BLOCKS, GROUPS, SHORTCUTS, clean, type Block } from "@/lib/markdown/blocks";
import type { AdminPost, MediaAssetDTO, PostIssue, RevisionDTO } from "@/lib/admin/api-types";
import type { Category, PostDraft } from "@/lib/content/schema";
import type { EditorHandle, EditorHost } from "./index";
import * as api from "./api";
import { lineDiff } from "./diff";

/* ---------- small helpers ---------- */
type Meta = Omit<PostDraft, "markdown"> & { slugTouched: boolean };
type LocalCopy = { draft: PostDraft; at: number; handoff?: number };
type Check = { ok: boolean; soft?: boolean; t: string; fix?: string; jumps?: Jump[] };
type Jump = { label: string; find?: string; line?: number; idx?: number; len?: number };

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REQUIRED = new Set(["title", "slug", "body", "aoc"]);
const AUTOSAVE_MS = 1500;
const RETRY_MS = [3000, 6000, 12000, 30000];
const UPLOAD_TYPES = /^image\/(png|jpeg|webp|gif|avif)$/;
const UPLOAD_MAX = 10 * 1024 * 1024;

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");
const keyLabel = (k: string) => k.replace(/mod/g, isMac ? "⌘" : "ctrl").replace(/shift/g, isMac ? "⇧" : "shift").replace(/-(?=.)/g, isMac ? "" : "+");
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmtTime = (d: number | string | Date) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const fmtDay = (d: number | string | Date) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }).toLowerCase();
const minutesOf = (w: number) => Math.max(1, Math.round(w / 220));
const pad = (n: number) => String(n).padStart(2, "0");
/** ISO time -> value of a datetime-local input, in this browser's time zone */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtWhen = (iso: string) => toLocalInput(iso).replace("T", " ");
const ENDMARK =
  '<div class="endmark" aria-hidden="true">' +
  '<svg viewBox="0 0 16 16"><path fill="currentColor" d="M8 .5C8.5 5.6 10.4 7.5 15.5 8 10.4 8.5 8.5 10.4 8 15.5 7.5 10.4 5.6 8.5.5 8 5.6 7.5 7.5 5.6 8 .5Z"/></svg>' +
  '<svg viewBox="0 0 16 16"><g fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><circle cx="8" cy="8" r="4.6"/><path d="M8 .6v2.4M8 13v2.4M.6 8H3M13 8h2.4"/></g><circle fill="currentColor" cx="8" cy="8" r="1.5"/></svg>' +
  '<svg viewBox="0 0 16 16"><path fill="currentColor" d="M8 .5C8.5 5.6 10.4 7.5 15.5 8 10.4 8.5 8.5 10.4 8 15.5 7.5 10.4 5.6 8.5.5 8 5.6 7.5 7.5 5.6 8 .5Z"/></svg>' +
  "</div>";
// the guide's image examples point at files that do not exist; show a neutral frame instead of a broken image
const EXAMPLE_IMG =
  "data:image/svg+xml," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#8884"/><path d="M0 0 640 360M640 0 0 360" stroke="#8886" stroke-width="1"/></svg>');
const EXAMPLE_MAP: Record<string, string> = Object.fromEntries(
  BLOCKS.flatMap((b) => [...clean(b.snippet).matchAll(/!\[[^\]]*\]\((\S+)/g)].map((m) => [m[1], EXAMPLE_IMG])),
);

const store = {
  get<T>(k: string): T | null {
    try {
      const v = localStorage.getItem("ed-" + k);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown): boolean {
    try {
      localStorage.setItem("ed-" + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem("ed-" + k);
    } catch {
      /* storage blocked */
    }
  },
};

function req<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`editor markup is missing ${sel}`);
  return el;
}
const closest = <T extends Element = HTMLElement>(e: Event, sel: string): T | null => (e.target instanceof Element ? e.target.closest<T>(sel) : null);

const emptyMeta = (): Meta => ({ title: "", slug: "", slugTouched: false, excerpt: "", category: "", tags: [], date: "", schedule: "", aocYear: "", aocDay: "", home: true });
const metaOf = (d: PostDraft): Meta => {
  const { markdown: _md, ...rest } = d;
  void _md;
  return { ...rest, tags: [...rest.tags], slugTouched: !!rest.slug && rest.slug !== slugify(rest.title) };
};
const sameDraft = (a: PostDraft, b: PostDraft) => JSON.stringify({ ...a, title: a.title.trim() }) === JSON.stringify({ ...b, title: b.title.trim() });

/* ---------- mount ---------- */
export async function mount(root: HTMLElement, host: EditorHost): Promise<EditorHandle> {
  const $ = <T extends Element = HTMLElement>(s: string) => req<T>(root, s);
  const $$ = <T extends Element = HTMLElement>(s: string) => [...root.querySelectorAll<T>(s)];
  const offs: (() => void)[] = [];
  function on<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void;
  function on(el: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions): void;
  function on(el: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) {
    el.addEventListener(type, fn, opts);
    offs.push(() => el.removeEventListener(type, fn, opts));
  }
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id: ReturnType<typeof setTimeout> | 0) => {
    if (!id) return;
    clearTimeout(id);
    timers.delete(id);
  };
  let destroyed = false;

  const R = createRenderer();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- load the post and the settings ---------- */
  let postId = host.postId;
  let post: AdminPost | null = null;
  let issues: PostIssue[] = [];
  let serverDraft: PostDraft | null = null;
  let categories: Category[] = [];
  let tagSuggestions: string[] = [];
  const settingsP = api.getSettings().then(
    (s) => {
      categories = s.settings.categories;
      tagSuggestions = s.settings.tags;
    },
    () => undefined,
  );
  if (postId) {
    try {
      const got = await api.getPost(postId);
      post = got.post;
      serverDraft = got.draft;
      issues = got.issues ?? [];
    } catch (e) {
      const fail = $(".ed-fail");
      fail.textContent = e instanceof api.HttpError && e.status === 404 ? "this post doesn't exist (any more)." : "the editor didn't load. reload the page to try again.";
      fail.hidden = false;
      return { destroy() {}, isDirty: () => false, openGuide() {} };
    }
  }
  await settingsP;
  if (destroyed) return { destroy() {}, isDirty: () => false, openGuide() {} };

  const localKey = () => "local-" + (postId ?? "new");
  let meta: Meta = serverDraft ? metaOf(serverDraft) : emptyMeta();
  let initial = serverDraft ? serverDraft.markdown : "";
  // a copy of unsaved work in this browser, newer than what the server has
  let restored: { at: number; prev: PostDraft } | null = null;
  let silentRestore = false;
  const local = store.get<LocalCopy>(localKey());
  if (local && local.draft && typeof local.draft.markdown === "string") {
    const serverAt = post ? Date.parse(post.draftUpdatedAt ?? post.updatedAt) : 0;
    const differs = !serverDraft || !sameDraft(local.draft, serverDraft);
    const hasText = !!(local.draft.markdown.trim() || local.draft.title.trim());
    if (differs && hasText && local.at > serverAt) {
      const prev = serverDraft ?? { ...emptyMeta(), markdown: "" };
      meta = { ...metaOf(local.draft), slugTouched: metaOf(local.draft).slugTouched };
      initial = local.draft.markdown;
      // handed over by this editor a moment ago (the shell remounted it): carry on without asking
      if (local.handoff && Date.now() - local.handoff < 20000) silentRestore = true;
      else restored = { at: local.at, prev };
    } else if (!differs || !hasText) store.del(localKey());
  }
  let lastSaved = post ? Date.parse(post.draftUpdatedAt ?? post.updatedAt) : 0;
  let dirty = false;
  let saving = false;
  let creating: Promise<boolean> | null = null;
  let saveAgain: "autosave" | "save" | null = null;
  let failures = 0;
  // changed in this editor (not just loaded): only then does destroy hand work over
  let touched = false;

  /* ---------- codemirror ---------- */
  const hl = HighlightStyle.define([
    { tag: t.heading1, fontWeight: "600", color: "var(--ink)" },
    { tag: [t.heading2, t.heading3, t.heading4, t.heading], fontWeight: "600", color: "var(--ink)" },
    { tag: t.processingInstruction, color: "var(--ed-marker)" },
    { tag: [t.meta, t.contentSeparator], color: "var(--ed-marker)" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strong, fontWeight: "600" },
    { tag: t.strikethrough, textDecoration: "line-through", color: "var(--muted)" },
    { tag: t.monospace, color: "var(--ed-code)" },
    { tag: [t.link, t.url], color: "var(--accent)" },
    { tag: t.quote, color: "color-mix(in srgb, var(--ink) 80%, var(--muted))" },
    { tag: [t.labelName, t.string], color: "var(--accent)" },
    { tag: [t.comment], color: "var(--muted)", fontStyle: "italic" },
    { tag: [t.angleBracket, t.tagName, t.attributeName], color: "var(--ed-marker)" },
  ]);
  const theme = EditorView.theme({
    "&": { height: "100%", color: "var(--ink)", backgroundColor: "transparent", fontSize: "15px" },
    ".cm-scroller": { fontFamily: '"Commit Mono", ui-monospace, Menlo, monospace', lineHeight: "1.7", overflowX: "hidden" },
    ".cm-content": { maxWidth: "70ch", margin: "0 auto", padding: "28px 24px 40vh", caretColor: "var(--accent)" },
    ".cm-line": { padding: "0" },
    "&.cm-focused": { outline: "none" },
    ".cm-cursor, .cm-dropCursor": { borderLeft: "2px solid var(--accent)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": { backgroundColor: "var(--ed-sel) !important" },
    ".cm-activeLine": { backgroundColor: "transparent" },
    ".cm-placeholder": { color: "var(--muted)" },
    ".cm-searchMatch": { backgroundColor: "var(--accent-soft)", outline: "1px solid color-mix(in srgb, var(--accent) 50%, transparent)" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, var(--accent) 35%, transparent)" },
    ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 10%, transparent)" },
  });
  const wrapSel =
    (l: string, r = l, ph = "text") =>
    (view: EditorView) => {
      const tr = view.state.changeByRange((range0) => {
        let range: SelectionRange = range0;
        // keep surrounding spaces outside the markers
        let sel = view.state.sliceDoc(range.from, range.to);
        const lead = sel.length - sel.trimStart().length;
        const trail = sel.length - sel.trimEnd().length;
        if (sel.trim()) range = EditorSelection.range(range.from + lead, range.to - trail);
        sel = view.state.sliceDoc(range.from, range.to);
        if (sel.startsWith(l) && sel.endsWith(r) && sel.length >= l.length + r.length) {
          const inner = sel.slice(l.length, sel.length - r.length);
          return { changes: { from: range.from, to: range.to, insert: inner }, range: EditorSelection.range(range.from, range.from + inner.length) };
        }
        const before = view.state.sliceDoc(range.from - l.length, range.from);
        const after = view.state.sliceDoc(range.to, range.to + r.length);
        if (before === l && after === r) {
          return {
            changes: [
              { from: range.from - l.length, to: range.from },
              { from: range.to, to: range.to + r.length },
            ],
            range: EditorSelection.range(range.from - l.length, range.to - l.length),
          };
        }
        const body = sel || ph;
        return { changes: { from: range.from, to: range.to, insert: l + body + r }, range: EditorSelection.range(range.from + l.length, range.from + l.length + body.length) };
      });
      view.dispatch(tr, { scrollIntoView: true, userEvent: "input" });
      return true;
    };
  const makeLink = (view: EditorView) => {
    const r = view.state.selection.main;
    const sel = view.state.sliceDoc(r.from, r.to);
    if (/^https?:\/\/\S+$/.test(sel)) {
      view.dispatch({ changes: { from: r.from, to: r.to, insert: `[](${sel})` }, selection: { anchor: r.from + 1 } });
    } else {
      const text = sel || "link text";
      const ins = `[${text}](https://)`;
      const urlAt = r.from + text.length + 3;
      view.dispatch({ changes: { from: r.from, to: r.to, insert: ins }, selection: sel ? { anchor: urlAt, head: urlAt + 8 } : { anchor: r.from + 1, head: r.from + 1 + text.length } });
    }
    return true;
  };
  const listRe = /^(\s*)([-*+]|\d+[.)])\s(\[[ xX]\]\s)?/;
  const tabList = (dir: number) => (view: EditorView) => {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const m = listRe.exec(line.text);
    const inFence = isInFence(view.state, line.number);
    if (!m && !inFence) return false;
    if (dir > 0) {
      const w = m ? Math.max(2, m[2].length + 1) : 2;
      if (m) view.dispatch({ changes: { from: line.from, insert: " ".repeat(w) } });
      else view.dispatch(view.state.replaceSelection("  "));
      return true;
    }
    return indentLess(view);
  };
  function isInFence(state: EditorState, n: number) {
    let inside = false;
    for (let i = 1; i < n; i++) if (/^\s*```/.test(state.doc.line(i).text)) inside = !inside;
    return inside;
  }
  const imageFiles = (list: FileList | null | undefined) => [...(list ?? [])].filter((f) => /^image\//.test(f.type));

  /* slash menu state lives above the view so the keymap can reach it */
  const slashEl = $(".ed-slash");
  const slashList = $(".ed-slash-list");
  const SLASH = BLOCKS.filter((b) => b.block);
  const slash = {
    open: false,
    items: [] as Block[],
    i: 0,
    check(): boolean {
      const st = view.state;
      const r = st.selection.main;
      if (!r.empty) return this.close();
      const line = st.doc.lineAt(r.head);
      const before = st.sliceDoc(line.from, r.head);
      const m = /^\/([\w ]{0,20})$/.exec(before);
      if (!m || isInFence(st, line.number)) return this.close();
      const q = m[1].trim().toLowerCase();
      this.items = SLASH.filter((b) => !q || (b.name + " " + b.slash).toLowerCase().includes(q));
      if (!this.items.length) return this.close();
      this.i = Math.min(this.i, this.items.length - 1);
      this.render();
      const co = view.coordsAtPos(r.head);
      const rb = root.getBoundingClientRect();
      if (co) {
        const below = co.bottom + 6 - rb.top;
        const h = Math.min(320, this.items.length * 34 + 30);
        const top = below + h > rb.height - 8 ? co.top - rb.top - h - 6 : below;
        slashEl.style.top = Math.max(8, top) + "px";
        slashEl.style.left = Math.max(8, Math.min(co.left - rb.left, rb.width - 300)) + "px";
      }
      slashEl.hidden = false;
      this.open = true;
      return false;
    },
    render() {
      slashList.innerHTML = this.items
        .map((b, i) => `<li role="option" id="ed-sl-${b.id}" aria-selected="${i === this.i}" data-i="${i}"><span class="ed-sl-n">${esc(b.name)}</span><span class="ed-sl-g">${esc(GROUPS.find((g) => g[0] === b.group)?.[1] ?? "")}</span></li>`)
        .join("");
      view.contentDOM.setAttribute("aria-activedescendant", "ed-sl-" + this.items[this.i].id);
      const sel = slashList.children[this.i];
      if (sel) sel.scrollIntoView({ block: "nearest" });
    },
    move(d: number) {
      if (!this.open) return false;
      this.i = (this.i + d + this.items.length) % this.items.length;
      this.render();
      return true;
    },
    pick(i?: number) {
      if (!this.open) return false;
      const b = this.items[i == null ? this.i : i];
      this.close();
      insertSnippet(b.snippet, { block: true, replaceLine: true });
      return true;
    },
    close(): boolean {
      if (!this.open) return false;
      slashEl.hidden = true;
      this.open = false;
      this.i = 0;
      view.contentDOM.removeAttribute("aria-activedescendant");
      return true;
    },
  };

  const view: EditorView = new EditorView({
    parent: $(".ed-cm"),
    state: EditorState.create({
      doc: initial,
      extensions: [
        Prec.highest(
          keymap.of([
            { key: "ArrowDown", run: () => slash.move(1) },
            { key: "ArrowUp", run: () => slash.move(-1) },
            { key: "Enter", run: () => slash.pick() },
            { key: "Tab", run: () => slash.pick() },
            { key: "Escape", run: () => slash.close() || leaveFocus() },
          ]),
        ),
        keymap.of([
          { key: "Mod-b", run: wrapSel("**", "**", "bold") },
          { key: "Mod-i", run: wrapSel("*", "*", "italic") },
          { key: "Mod-Shift-x", run: wrapSel("~~", "~~", "struck") },
          { key: "Mod-e", run: wrapSel("`", "`", "code") },
          { key: "Mod-k", run: makeLink },
          { key: "Mod-s", run: () => (saveNow("save"), true) },
          { key: "Mod-Shift-p", run: () => (cycleView(), true) },
          { key: "Mod-/", run: () => (toggleDrawer("guide"), true) },
          { key: "Mod-.", run: () => (toggleFocus(), true) },
          { key: "Tab", run: tabList(1) },
          { key: "Shift-Tab", run: tabList(-1) },
        ]),
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        indentUnit.of("  "),
        markdown({ base: markdownLanguage }),
        markdownLanguage.data.of({ closeBrackets: { brackets: ["(", "[", "{", "`"] } }),
        closeBrackets(),
        syntaxHighlighting(hl),
        theme,
        search({ top: true }),
        placeholder("start writing. type / at the start of a line for blocks."),
        EditorView.contentAttributes.of({ "aria-label": "post body, markdown", spellcheck: "true", autocorrect: "on", autocapitalize: "sentences" }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange();
          if (u.docChanged || u.selectionSet) slash.check();
          if (u.geometryChanged) queueMap();
        }),
        EditorView.domEventHandlers({
          paste(e, v) {
            const files = imageFiles(e.clipboardData?.files);
            if (files.length) {
              e.preventDefault();
              files.forEach(upload);
              return true;
            }
            const txt = e.clipboardData?.getData("text/plain");
            const r = v.state.selection.main;
            if (txt && /^https?:\/\/\S+$/.test(txt.trim()) && !r.empty) {
              e.preventDefault();
              const sel = v.state.sliceDoc(r.from, r.to);
              const end = r.from + sel.length + txt.trim().length + 4;
              v.dispatch({ changes: { from: r.from, to: r.to, insert: `[${sel}](${txt.trim()})` }, selection: { anchor: end }, userEvent: "input.paste" });
              later(() => v.dispatch({ selection: { anchor: Math.min(end, v.state.doc.length) } }), 0);
              return true;
            }
            return false;
          },
          drop(e, v) {
            const files = imageFiles(e.dataTransfer?.files);
            if (!files.length) return false;
            e.preventDefault();
            const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
            if (pos != null) v.dispatch({ selection: { anchor: v.state.doc.lineAt(pos).to } });
            files.forEach(upload);
            root.classList.remove("ed-dragging");
            return true;
          },
          dragover(e) {
            if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) {
              root.classList.add("ed-dragging");
              e.preventDefault();
            }
          },
          dragleave() {
            root.classList.remove("ed-dragging");
          },
          scroll() {
            syncFrom("ed");
          },
        }),
      ],
    }),
  });
  const doc = () => view.state.doc.toString();
  const draftNow = (): PostDraft => {
    const { slugTouched: _s, ...rest } = meta;
    void _s;
    return { ...rest, tags: [...rest.tags], markdown: doc() };
  };

  /* ---------- insertion helpers ---------- */
  function insertSnippet(snip: string, opts: { block?: boolean; replaceLine?: boolean } = {}) {
    const st = view.state;
    const r = st.selection.main;
    let from = r.from;
    let to = r.to;
    let text = snip;
    if (opts.block) {
      const line = st.doc.lineAt(from);
      if (opts.replaceLine) {
        from = line.from;
        to = line.to;
      } else if (line.text.trim()) {
        from = to = st.doc.lineAt(to).to;
      }
      const before = st.sliceDoc(Math.max(0, from - 2), from);
      const lineBefore = st.doc.lineAt(from);
      if (from > 0 && lineBefore.from !== from) text = "\n\n" + text;
      else if (from > 0 && before !== "\n\n" && st.doc.lineAt(from - 1).text.trim()) text = "\n" + text;
      const after = st.sliceDoc(to, to + 1);
      if (after && after !== "\n") text += "\n\n";
      else if (after === "\n" && st.sliceDoc(to + 1, to + 2) !== "\n") text += "\n";
    }
    const c = text.indexOf("{{c}}");
    const ce = text.indexOf("{{/c}}");
    const plain = clean(text);
    let anchor = from + plain.length;
    let head: number | undefined;
    if (c >= 0) {
      anchor = from + c;
      if (ce >= 0) head = from + ce - 5;
      else {
        // select the placeholder text up to the end of its line, so typing replaces it
        const eol = plain.indexOf("\n", c);
        const rest = plain.slice(c, eol < 0 ? plain.length : eol);
        if (rest && !/^[`$|]/.test(rest) && !/[|]$/.test(rest)) head = anchor + rest.length;
      }
    }
    view.dispatch({ changes: { from, to, insert: plain }, selection: { anchor, head: head ?? anchor }, scrollIntoView: true, userEvent: "input" });
    view.focus();
  }
  const lineIsEmpty = () => !view.state.doc.lineAt(view.state.selection.main.head).text.trim();

  on(slashList, "mousedown", (e) => {
    const li = closest(e, "li");
    if (li) {
      e.preventDefault();
      slash.pick(Number(li.dataset.i));
    }
  });
  view.contentDOM.setAttribute("aria-controls", "ed-slash-list");

  /* ---------- preview ---------- */
  const pvBody = $(".ed-pv .a-body");
  const pvScroll = $(".ed-pv");
  const outlineEl = $(".ed-outline");
  let lastRender: RenderResult = { html: "", headings: [], images: [] };
  let renderT: ReturnType<typeof setTimeout> | 0 = 0;
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  function renderPreview() {
    const res = R.render(doc(), { idPrefix: "ed-h-", urlMap: EXAMPLE_MAP });
    pvBody.innerHTML = res.html + ENDMARK;
    lastRender = res;
    outlineEl.innerHTML = res.headings.length
      ? res.headings.map((h) => `<li class="ed-ol-${h.level}"><button type="button" data-line="${h.line}" data-id="${esc(h.id)}">${esc(h.text)}</button></li>`).join("")
      : '<li class="ed-empty">headings show up here</li>';
    renderHead();
    queueMap();
  }
  function updatedDay(): string {
    if (!post || post.state === "draft" || !post.publishedAt) return "";
    const up = post.updatedAt.slice(0, 10);
    return up > post.publishedAt.slice(0, 10) ? up : "";
  }
  function renderHead() {
    const w = countWords(doc());
    const min = minutesOf(w);
    const upd = updatedDay();
    $(".ed-pv-meta").innerHTML = `<span>${esc(meta.date || "no date")}</span><span class="ax-dot" aria-hidden="true">·</span><span>${esc(meta.category ? catName(meta.category) : "no category")}</span><span class="ax-dot" aria-hidden="true">·</span><span>${min} min</span>${upd ? `<span class="ax-upd">updated ${esc(upd)}</span>` : ""}`;
    $(".ed-pv-title").textContent = meta.title || "untitled";
    $(".ed-pv-tags").innerHTML = meta.tags.map((x) => `<li>${esc(x)}</li>`).join("");
    $(".ed-count").textContent = `${w.toLocaleString("en")} words · ${min} min`;
  }
  // links inside the preview never navigate away from the editor
  on(pvScroll, "click", (e) => {
    const sn = closest(e, ".sn-ref");
    if (sn) {
      sn.setAttribute("aria-expanded", sn.getAttribute("aria-expanded") === "true" ? "false" : "true");
      return;
    }
    const cp = closest(e, ".copy");
    if (cp) {
      const code = cp.closest("figure")?.querySelector("code");
      const txt = code ? [...code.querySelectorAll(".ax-ln")].map((l) => l.textContent).join("\n") || code.textContent || "" : "";
      copyText(txt, cp);
      return;
    }
    const an = closest(e, ".ax-anchor");
    if (an) {
      e.preventDefault();
      const h = an.parentElement;
      if (h) jumpToLine(Number(h.dataset.ln));
      return;
    }
    const a = closest(e, "a[href]");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href") ?? "";
    if (href[0] === "#") {
      const el = document.getElementById(href.slice(1));
      if (el) {
        scrollPvTo(el);
        const li = el.closest("li") || el;
        li.classList.add("ax-flash");
        later(() => li.classList.remove("ax-flash"), 1600);
      }
    } else toast("links open in the published post");
  });
  function flashBtn(b: HTMLElement, txt: string) {
    const o = b.textContent;
    b.textContent = txt;
    later(() => (b.textContent = o), 1200);
  }
  function copyText(txt: string, btn: HTMLElement) {
    try {
      navigator.clipboard.writeText(txt).then(
        () => flashBtn(btn, "copied"),
        () => flashBtn(btn, "couldn't copy"),
      );
    } catch {
      flashBtn(btn, "couldn't copy");
    }
  }
  function scrollPvTo(el: Element) {
    const top = el.getBoundingClientRect().top - pvScroll.getBoundingClientRect().top + pvScroll.scrollTop - 60;
    pvScroll.scrollTo({ top, behavior: reduce.matches ? "auto" : "smooth" });
  }
  function jumpToLine(n: number, sel?: { anchor: number; head: number }) {
    const line = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, (n || 0) + 1)));
    view.dispatch({ selection: sel || { anchor: line.from, head: line.to }, effects: EditorView.scrollIntoView(sel ? sel.anchor : line.from, { y: "start", yMargin: 60 }) });
    if (root.dataset.edView === "preview") setView("split");
    view.focus();
  }
  on(outlineEl, "click", (e) => {
    const b = closest(e, "button[data-line]");
    if (!b) return;
    jumpToLine(Number(b.dataset.line));
    const h = b.dataset.id ? document.getElementById(b.dataset.id) : null;
    if (h) later(() => scrollPvTo(h), 30);
  });

  /* ---------- scroll sync: map source lines to preview blocks ---------- */
  let map: { line: number; top: number }[] = [];
  let mapT = 0;
  let lock = "";
  let lockT: ReturnType<typeof setTimeout> | 0 = 0;
  function queueMap() {
    cancelAnimationFrame(mapT);
    mapT = requestAnimationFrame(buildMap);
  }
  function buildMap() {
    const pr = pvScroll.getBoundingClientRect();
    const st = pvScroll.scrollTop;
    map = [...pvBody.querySelectorAll<HTMLElement>(":scope > [data-ln]")].map((el) => ({ line: Number(el.dataset.ln), top: el.getBoundingClientRect().top - pr.top + st }));
    map.unshift({ line: 0, top: 0 });
    map.sort((a, b) => a.line - b.line);
  }
  function edTopOf(line: number) {
    const n = Math.min(view.state.doc.lines, line + 1);
    return view.lineBlockAt(view.state.doc.line(n).from).top;
  }
  function syncFrom(src: "ed" | "pv") {
    if (root.dataset.edView !== "split" || lock === (src === "ed" ? "pv" : "ed")) return;
    lock = src;
    cancel(lockT);
    lockT = later(() => (lock = ""), 120);
    if (map.length < 2) return;
    const sc = view.scrollDOM;
    if (src === "ed") {
      const y = sc.scrollTop;
      // at the very end of a source that scrolls, show the end of the preview
      if (y > 0 && sc.scrollHeight > sc.clientHeight + 4 && y + sc.clientHeight >= sc.scrollHeight - 4) {
        pvScroll.scrollTop = pvScroll.scrollHeight;
        return;
      }
      let a = map[0];
      let b: (typeof map)[number] | null = null;
      for (const m of map) {
        if (edTopOf(m.line) <= y) a = m;
        else {
          b = m;
          break;
        }
      }
      const ay = edTopOf(a.line);
      const by = b ? edTopOf(b.line) : sc.scrollHeight;
      const f = by > ay ? (y - ay) / (by - ay) : 0;
      const bt = b ? b.top : pvScroll.scrollHeight;
      pvScroll.scrollTop = a.top + f * (bt - a.top);
    } else {
      const y = pvScroll.scrollTop;
      let a = map[0];
      let b: (typeof map)[number] | null = null;
      for (const m of map) {
        if (m.top <= y) a = m;
        else {
          b = m;
          break;
        }
      }
      const bt = b ? b.top : pvScroll.scrollHeight;
      const f = bt > a.top ? (y - a.top) / (bt - a.top) : 0;
      const ay = edTopOf(a.line);
      const by = b ? edTopOf(b.line) : sc.scrollHeight;
      sc.scrollTop = ay + f * (by - ay);
    }
  }
  on(pvScroll, "scroll", () => syncFrom("pv"), { passive: true });
  const ro = new ResizeObserver(queueMap);
  ro.observe(pvBody);

  /* ---------- autosave ---------- */
  const statusEl = $(".ed-status");
  let saveT: ReturnType<typeof setTimeout> | 0 = 0;
  let localT: ReturnType<typeof setTimeout> | 0 = 0;
  let failText = "";
  function setStatus(s: "saved" | "saving" | "unsaved" | "failed" | "new") {
    statusEl.dataset.state = s === "new" ? "unsaved" : s;
    statusEl.dataset.label = s;
    tickStatus();
  }
  function ago(ts: number) {
    const s = Math.round((Date.now() - ts) / 1000);
    return s < 5 ? "just now" : s < 60 ? s + "s ago" : s < 3600 ? Math.floor(s / 60) + "m ago" : fmtTime(ts);
  }
  function tickStatus() {
    const s = statusEl.dataset.label;
    statusEl.textContent = s === "saving" ? "saving…" : s === "unsaved" ? "unsaved" : s === "new" ? "new" : s === "failed" ? failText : "saved · " + ago(lastSaved);
  }
  const statusTick = setInterval(() => {
    if (statusEl.dataset.label === "saved") tickStatus();
  }, 5000);

  function writeLocal(extra: Partial<LocalCopy> = {}) {
    cancel(localT);
    const d = draftNow();
    if (!postId && !d.markdown.trim() && !d.title.trim()) return;
    store.set(localKey(), { draft: d, at: Date.now(), ...extra } satisfies LocalCopy);
  }
  function onChange() {
    touched = true;
    dirty = true;
    setStatus("unsaved");
    cancel(renderT);
    renderT = later(renderPreview, 140);
    cancel(localT);
    localT = later(() => writeLocal(), 300);
    cancel(saveT);
    saveT = later(() => saveNow("autosave"), AUTOSAVE_MS);
    if (restored) dismissRestore();
    if (!postId && !creating) void ensureCreated();
  }

  /** The first keystroke on a new post makes the draft on the server. */
  function ensureCreated(): Promise<boolean> {
    if (postId) return Promise.resolve(true);
    if (creating) return creating;
    const sent = draftNow();
    setStatus("saving");
    creating = api
      .createPost(sent)
      .then((res) => {
        if (destroyed && !postId) {
          // the shell went away mid-request: keep the new id with the local copy
          store.set("local-" + res.post.id, { draft: draftNow(), at: Date.now() } satisfies LocalCopy);
        }
        const oldKey = localKey();
        postId = res.post.id;
        post = res.post;
        serverDraft = res.draft;
        issues = res.issues ?? [];
        lastSaved = Date.now();
        failures = 0;
        store.del(oldKey);
        if (sameDraft(draftNow(), sent)) dirty = false;
        else writeLocal();
        setStatus(dirty ? "unsaved" : "saved");
        renderPubState();
        if (!destroyed) {
          writeLocal({ handoff: Date.now() });
          if (!dirty) store.del(localKey());
          rememberSelection();
          host.navigate(`/admin/editor/${postId}`);
        }
        return true;
      })
      .catch((e: unknown) => {
        saveFailed(e);
        return false;
      })
      .finally(() => {
        creating = null;
      });
    return creating;
  }

  function saveFailed(e: unknown) {
    failures++;
    const offline = !(e instanceof api.HttpError);
    failText = offline ? "offline · kept in this browser" : e.status === 401 ? "signed out · kept in this browser" : "not saved · kept in this browser";
    writeLocal();
    setStatus("failed");
    cancel(saveT);
    saveT = later(() => saveNow("autosave"), RETRY_MS[Math.min(failures - 1, RETRY_MS.length - 1)]);
  }

  async function saveNow(action: "autosave" | "save" = "autosave"): Promise<void> {
    cancel(saveT);
    if (destroyed) return;
    if (!postId) {
      if (!dirty && action === "autosave") return;
      if (!(await ensureCreated())) return;
      if (!dirty && action === "autosave") return;
    }
    if (saving) {
      saveAgain = saveAgain === "save" ? "save" : action;
      return;
    }
    if (!dirty && action === "autosave") return;
    const id = postId;
    if (!id) return;
    const sent = draftNow();
    saving = true;
    setStatus("saving");
    try {
      const res = await api.savePost(id, sent, action);
      post = res.post;
      serverDraft = res.draft;
      issues = res.issues ?? [];
      lastSaved = Date.parse(res.savedAt);
      failures = 0;
      if (sameDraft(draftNow(), sent)) {
        dirty = false;
        store.del(localKey());
      }
      setStatus(dirty ? "unsaved" : "saved");
      if (action === "save") toast("saved");
      renderPubState();
      if (!$(".ed-hist").hidden) void renderHistory();
      if (!pop.hidden) renderChecks();
    } catch (e) {
      saveFailed(e);
    } finally {
      saving = false;
    }
    if (saveAgain && !destroyed) {
      const again = saveAgain;
      saveAgain = null;
      void saveNow(again);
    } else if (dirty && !saveT && !destroyed && statusEl.dataset.label !== "failed") {
      saveT = later(() => saveNow("autosave"), AUTOSAVE_MS);
    }
  }
  async function settle() {
    cancel(saveT);
    if (creating) await creating;
    while (saving) await new Promise((r) => setTimeout(r, 50));
  }
  on(window, "beforeunload", (e) => {
    if (!dirty && !saving && !creating) return;
    writeLocal();
    e.preventDefault();
    (e as BeforeUnloadEvent).returnValue = "";
  });
  on(window, "online", () => {
    if (dirty) void saveNow("autosave");
  });

  /* ---------- restore notice ---------- */
  const restoreEl = $(".ed-restore");
  if (restored) {
    $(".ed-restore-t").textContent = "restored draft from " + fmtTime(restored.at);
    restoreEl.hidden = false;
  }
  function dismissRestore() {
    restoreEl.hidden = true;
    restored = null;
  }
  on(restoreEl, "click", (e) => {
    const b = closest(e, "button");
    if (!b) return;
    if (b.dataset.act === "undo" && restored) {
      const r = restored;
      loadDraft(r.prev);
      dismissRestore();
      store.del(localKey());
      return;
    }
    dismissRestore();
  });
  function setDoc(body: string) {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: body }, userEvent: "input.replace" });
  }
  /** Puts a whole working copy in the editor (one undo step for the text). */
  function loadDraft(d: PostDraft) {
    meta = metaOf(d);
    fillDetails();
    if (d.markdown !== doc()) setDoc(d.markdown);
    else onChange();
  }

  /* ---------- details column ---------- */
  const F = <T extends HTMLElement = HTMLInputElement>(n: string) => $<T>(`[data-f="${n}"]`);
  const titleEl = $<HTMLTextAreaElement>(".ed-title");
  const catSel = F<HTMLSelectElement>("category");
  F("aocYear").placeholder = String(new Date().getFullYear());
  function fillCategories() {
    const known = categories.some((c) => c.id === meta.category);
    catSel.innerHTML =
      '<option value="">choose one</option>' +
      categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("") +
      (meta.category && !known ? `<option value="${esc(meta.category)}">${esc(meta.category)}</option>` : "");
    catSel.value = meta.category;
    $("#ed-tag-list").innerHTML = tagSuggestions.map((x) => `<option value="${esc(x)}"></option>`).join("");
  }
  function fillDetails() {
    titleEl.value = meta.title;
    F("slug").value = meta.slug;
    fillCategories();
    F("date").value = meta.date;
    F("updated").value = updatedDay();
    F<HTMLTextAreaElement>("excerpt").value = meta.excerpt;
    F("aocYear").value = meta.aocYear;
    F("aocDay").value = meta.aocDay;
    F("home").checked = !!meta.home;
    renderTags();
    renderCard();
    renderHead();
    renderPubState();
    autoTitle();
  }
  function metaChanged() {
    onChange();
    renderCard();
    renderHead();
  }
  function autoTitle() {
    titleEl.style.height = "auto";
    titleEl.style.height = titleEl.scrollHeight + "px";
  }
  on(titleEl, "input", () => {
    meta.title = titleEl.value.replace(/\n/g, " ");
    if (!meta.slugTouched) {
      meta.slug = slugify(meta.title);
      F("slug").value = meta.slug;
    }
    autoTitle();
    metaChanged();
  });
  on(titleEl, "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      view.focus();
    }
  });
  const textFields = ["slug", "date", "excerpt", "aocYear", "aocDay"] as const;
  textFields.forEach((k) =>
    on(F(k), "input", () => {
      const v = F<HTMLInputElement | HTMLTextAreaElement>(k).value;
      if (k === "slug") {
        meta.slugTouched = true;
        meta.slug = slugify(v.replace(/-$/, "")) + (/-$/.test(v) ? "-" : "");
      } else if (k === "aocYear" || k === "aocDay") meta[k] = v.replace(/\D/g, "");
      else meta[k] = v;
      metaChanged();
    }),
  );
  on(catSel, "change", () => {
    meta.category = catSel.value;
    metaChanged();
  });
  on(F("slug"), "blur", () => {
    meta.slug = slugify(meta.slug) || slugify(meta.title);
    F("slug").value = meta.slug;
    renderCard();
  });
  on($(".ed-slug-reset"), "click", () => {
    meta.slugTouched = false;
    meta.slug = slugify(meta.title);
    F("slug").value = meta.slug;
    metaChanged();
  });
  on(F("home"), "change", () => {
    meta.home = F("home").checked;
    metaChanged();
  });
  const tagsEl = $(".ed-tags");
  const tagIn = F("tag");
  function renderTags() {
    tagsEl.innerHTML = meta.tags.map((x, i) => `<li><span>#${esc(x)}</span><button type="button" data-i="${i}" aria-label="remove tag ${esc(x)}">×</button></li>`).join("");
  }
  function addTag() {
    const v = slugify(tagIn.value);
    if (v && !meta.tags.includes(v) && meta.tags.length < 20) meta.tags.push(v.slice(0, 40));
    tagIn.value = "";
    renderTags();
    metaChanged();
  }
  on(tagsEl, "click", (e) => {
    const b = closest(e, "button");
    if (b) {
      meta.tags.splice(Number(b.dataset.i), 1);
      renderTags();
      metaChanged();
      tagIn.focus();
    }
  });
  on(tagIn, "keydown", (e) => {
    if ((e.key === "Enter" || e.key === ",") && tagIn.value.trim()) {
      e.preventDefault();
      addTag();
    } else if (e.key === "Backspace" && !tagIn.value && meta.tags.length) {
      meta.tags.pop();
      renderTags();
      metaChanged();
    }
  });
  // picking a suggestion from the list adds it at once
  on(tagIn, "input", (e) => {
    if (!(e instanceof InputEvent) || e.inputType === "insertReplacementText" || !e.inputType) {
      if (tagSuggestions.includes(tagIn.value)) addTag();
    }
  });
  function renderCard() {
    const n = meta.excerpt.length;
    const cc = $(".ed-ex-count");
    cc.textContent = `${n} / 160`;
    cc.dataset.over = n > 160 ? "1" : "0";
    $(".ed-card-url").textContent = `${window.location.host} › articles › ${meta.slug || "…"}`;
    $(".ed-card-t").textContent = meta.title || "untitled";
    $(".ed-card-d").textContent =
      (meta.date ? new Date(meta.date + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).toLowerCase() + " · " : "") +
      (n > 160 ? meta.excerpt.slice(0, 157) + "…" : meta.excerpt || "add an excerpt; search engines and the home page show it.");
    $(".ed-aoc").hidden = !(meta.category === "aoc" || /advent of code/i.test(catName(meta.category)) || meta.aocYear || meta.aocDay);
  }

  /* ---------- views, focus, drawers ---------- */
  const narrow = matchMedia("(max-width: 759px)");
  function setView(v0: string) {
    let v = v0 === "write" || v0 === "preview" ? v0 : "split";
    if (narrow.matches && v === "split") v = "write";
    root.dataset.edView = v;
    $$(".ed-views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
    if (v !== "write") {
      queueMap();
      later(() => syncFrom("ed"), 30);
    }
    store.set("view", v);
  }
  function cycleView() {
    const order = narrow.matches ? ["write", "preview"] : ["write", "split", "preview"];
    setView(order[(order.indexOf(root.dataset.edView ?? "") + 1) % order.length]);
  }
  on($(".ed-views"), "click", (e) => {
    const b = closest(e, "button");
    if (b?.dataset.v) setView(b.dataset.v);
  });
  on(narrow, "change", () => setView(root.dataset.edView ?? "split"));
  setView(store.get<string>("view") || (narrow.matches ? "write" : "split"));
  function toggleFocus(force?: boolean) {
    const want = force ?? !root.classList.contains("ed-focus");
    root.classList.toggle("ed-focus", want);
    $(".ed-focus-btn").setAttribute("aria-pressed", String(want));
    if (want) {
      slash.close();
      closeDrawers();
      closePop();
    }
    later(() => view.focus(), 0);
  }
  function leaveFocus() {
    if (root.classList.contains("ed-focus")) {
      toggleFocus(false);
      return true;
    }
    return false;
  }
  on($(".ed-focus-btn"), "click", () => toggleFocus());
  on($(".ed-focus-exit"), "click", () => toggleFocus(false));
  const detailsWide = matchMedia("(min-width: 1280px)");
  function setDetails(want: boolean) {
    root.classList.toggle("ed-details-on", want);
    $(".ed-details-btn").setAttribute("aria-expanded", String(want));
    queueMap();
  }
  setDetails(detailsWide.matches && store.get<boolean>("details") !== false);
  on($(".ed-details-btn"), "click", () => {
    const want = !root.classList.contains("ed-details-on");
    setDetails(want);
    if (detailsWide.matches) store.set("details", want);
  });
  on($(".ed-details-close"), "click", () => setDetails(false));

  const drawers = { guide: $(".ed-guide"), hist: $(".ed-hist"), media: $(".ed-media") };
  type DrawerName = keyof typeof drawers;
  let lastFocus: Element | null = null;
  function toggleDrawer(name: DrawerName, force?: boolean) {
    const d = drawers[name];
    const want = force ?? d.hidden;
    closeDrawers();
    if (want) {
      lastFocus = document.activeElement;
      d.hidden = false;
      if (name === "guide") buildGuide();
      if (name === "hist") void renderHistory();
      if (name === "media") void buildMedia();
      const f = d.querySelector<HTMLElement>("input, button:not(.ed-x)");
      later(() => (f || d).focus(), 0);
    }
    $$("[data-drawer]").forEach((b) => b.setAttribute("aria-expanded", String(!drawers[b.dataset.drawer as DrawerName].hidden)));
  }
  function closeDrawers() {
    let was = false;
    Object.values(drawers).forEach((d) => {
      if (!d.hidden) {
        was = true;
        d.hidden = true;
      }
    });
    $$("[data-drawer]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    if (was && lastFocus instanceof HTMLElement && root.contains(lastFocus)) lastFocus.focus();
    return was;
  }
  $$("[data-drawer]").forEach((b) => on(b, "click", () => toggleDrawer(b.dataset.drawer as DrawerName)));
  $$(".ed-drawer .ed-x").forEach((b) => on(b, "click", closeDrawers));
  on(root, "keydown", (e) => {
    if (e.defaultPrevented) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") {
      if (closePop() || closeDrawers()) {
        e.preventDefault();
        return;
      }
      if (leaveFocus()) e.preventDefault();
      return;
    }
    if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void saveNow("save");
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
      e.preventDefault();
      cycleView();
    } else if (mod && e.key === "/") {
      e.preventDefault();
      toggleDrawer("guide");
    } else if (mod && e.key === ".") {
      e.preventDefault();
      toggleFocus();
    }
  });
  on($(".ed-back"), "click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    host.navigate("/admin/posts");
  });

  /* ---------- toolbar ---------- */
  on($(".ed-tools"), "click", (e) => {
    const b = closest(e, "button");
    if (!b) return;
    const a = b.dataset.t;
    if (a === "bold") wrapSel("**", "**", "bold")(view);
    else if (a === "italic") wrapSel("*", "*", "italic")(view);
    else if (a === "strike") wrapSel("~~", "~~", "struck")(view);
    else if (a === "icode") wrapSel("`", "`", "code")(view);
    else if (a === "link") makeLink(view);
    else if (a === "image") return toggleDrawer("media");
    else if (a === "find") {
      openSearchPanel(view);
      return;
    } else if (a === "slash") {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      if (line.text.trim()) view.dispatch({ changes: { from: line.to, insert: "\n\n/" }, selection: { anchor: line.to + 3 } });
      else view.dispatch({ changes: { from: line.from, to: line.to, insert: "/" }, selection: { anchor: line.from + 1 } });
    } else {
      const blk = BLOCKS.find((x) => x.id === a);
      if (blk) insertSnippet(blk.snippet, { block: !!blk.block, replaceLine: !!blk.block && lineIsEmpty() });
    }
    view.focus();
  });

  /* ---------- guide ---------- */
  let guideBuilt = false;
  const guideList = $(".ed-g-list");
  const guideQ = $<HTMLInputElement>(".ed-g-q");
  function buildGuide() {
    if (guideBuilt) return;
    guideBuilt = true;
    let html = "";
    let k = 0;
    for (const [g, label] of GROUPS) {
      const items = BLOCKS.filter((b) => b.group === g);
      html += `<section class="ed-g-sec" data-g="${g}"><h3 class="ed-lab">${esc(label)}</h3>`;
      for (const b of items) {
        const src = clean(b.snippet);
        const out = R.render(src, { idPrefix: `ed-g${k++}-`, urlMap: EXAMPLE_MAP }).html;
        html += `<article class="ed-g-item" data-q="${esc((b.name + " " + b.when + " " + src + " " + (b.slash || "")).toLowerCase())}">
          <header><h4>${esc(b.name)}</h4>${b.keys ? `<kbd>${esc(keyLabel(b.keys))}</kbd>` : ""}${b.slash ? `<span class="ed-g-slash">/${esc(b.slash.split(" ")[0])}</span>` : ""}</header>
          <p class="ed-g-when">${esc(b.when)}</p>
          <div class="ed-g-src"><pre><code>${esc(src)}</code></pre><div class="ed-g-acts"><button type="button" class="ed-btn" data-copy="${b.id}">copy</button><button type="button" class="ed-btn" data-ins="${b.id}">insert at cursor</button></div></div>
          <div class="post article ed-g-out"><div class="a-body prose">${out}</div></div>
        </article>`;
      }
      html += "</section>";
    }
    html += `<section class="ed-g-sec" data-g="keys"><h3 class="ed-lab">shortcuts</h3><dl class="ed-keys">${SHORTCUTS.map(([key, d]) => `<div data-q="${esc((key + " " + d).toLowerCase())}"><dt><kbd>${esc(keyLabel(key))}</kbd></dt><dd>${esc(d)}</dd></div>`).join("")}</dl></section>`;
    guideList.innerHTML = html;
  }
  on(guideQ, "input", () => {
    const q = guideQ.value.trim().toLowerCase();
    let n = 0;
    $$(".ed-g-item, .ed-keys > div").forEach((it) => {
      const show = !q || (it.dataset.q ?? "").includes(q);
      it.hidden = !show;
      if (show) n++;
    });
    $$(".ed-g-sec").forEach((s) => (s.hidden = !s.querySelector(".ed-g-item:not([hidden]), .ed-keys > div:not([hidden])")));
    $(".ed-g-none").hidden = n > 0;
  });
  on(guideList, "click", (e) => {
    const c = closest(e, "[data-copy]");
    const ins = closest(e, "[data-ins]");
    if (c) {
      const b = BLOCKS.find((x) => x.id === c.dataset.copy);
      if (b) copyText(clean(b.snippet), c);
    } else if (ins) {
      const b = BLOCKS.find((x) => x.id === ins.dataset.ins);
      if (!b) return;
      closeDrawers();
      insertSnippet(b.snippet, { block: !!b.block, replaceLine: !!b.block && lineIsEmpty() });
      toast("inserted " + b.name);
    } else {
      const a = closest(e, "a[href]");
      if (a) e.preventDefault();
      const sn = closest(e, ".sn-ref");
      if (sn) sn.setAttribute("aria-expanded", sn.getAttribute("aria-expanded") === "true" ? "false" : "true");
    }
  });

  /* ---------- history ---------- */
  const histList = $(".ed-h-list");
  const histPv = $(".ed-h-pv");
  let hist: RevisionDTO[] = [];
  let histSel = "";
  const revCache = new Map<string, { markdown: string; meta: Partial<PostDraft> | null; title: string; createdAt: string }>();
  const emptyHist = () => '<li class="ed-empty">no versions yet. one is kept every 5 minutes while you write, on ⌘S and on publish.</li>'.replace("⌘S", keyLabel("mod-s"));
  const kindLabel: Record<string, string> = { manual: "saved", publish: "published", schedule: "scheduled" };
  async function renderHistory() {
    if (!postId) {
      histList.innerHTML = emptyHist();
      histPv.innerHTML = "";
      return;
    }
    try {
      hist = (await api.listRevisions(postId)).revisions;
    } catch {
      histList.innerHTML = '<li class="ed-empty">couldn\'t load the history. try again in a moment.</li>';
      return;
    }
    if (destroyed) return;
    if (!hist.length) {
      histList.innerHTML = emptyHist();
      histPv.innerHTML = "";
      return;
    }
    histList.innerHTML = hist
      .map((h, i) => {
        const prev = hist[i + 1];
        const d = prev ? h.words - prev.words : 0;
        const label = kindLabel[h.kind];
        return `<li><button type="button" data-id="${esc(h.id)}" aria-pressed="${h.id === histSel}"><span class="ed-h-t">${fmtTime(h.createdAt)}<i>${fmtDay(h.createdAt)}</i></span><span class="ed-h-w">${h.words.toLocaleString("en")} w</span><span class="ed-h-d" data-s="${d > 0 ? "+" : d < 0 ? "-" : "0"}">${prev ? (d > 0 ? "+" : d < 0 ? "−" : "±") + Math.abs(d) : "first"}</span>${label ? `<span class="ed-h-m">${label}</span>` : ""}</button></li>`;
      })
      .join("");
    if (histSel && hist.some((h) => h.id === histSel)) void showVersion(histSel);
  }
  async function revision(id: string) {
    const hit = revCache.get(id);
    if (hit) return hit;
    if (!postId) return null;
    const { revision: r } = await api.getRevision(postId, id);
    const v = { markdown: r.markdown, meta: r.meta, title: r.title, createdAt: r.createdAt };
    revCache.set(id, v);
    return v;
  }
  async function showVersion(id: string) {
    histSel = id;
    $$(".ed-h-list button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
    let v;
    try {
      v = await revision(id);
    } catch {
      v = null;
    }
    if (!v || destroyed || histSel !== id) {
      if (!v) histPv.innerHTML = '<p class="ed-empty">couldn\'t load that version.</p>';
      return;
    }
    const rows = lineDiff(doc(), v.markdown);
    const changed = rows.some((r) => r[0] !== " ");
    const out: string[] = [];
    if (!changed) out.push('<p class="ed-empty">same as what you have now.</p>');
    else {
      rows.forEach((r, k) => {
        if (r[0] === " ") {
          const near = rows.slice(Math.max(0, k - 2), k + 3).some((x) => x[0] !== " ");
          if (!near) {
            if (out[out.length - 1] !== '<span class="ed-d-gap">…</span>') out.push('<span class="ed-d-gap">…</span>');
            return;
          }
        }
        out.push(`<span class="ed-d" data-k="${r[0] === "+" ? "add" : r[0] === "-" ? "del" : "eq"}">${esc(r[1]) || " "}</span>`);
      });
    }
    histPv.innerHTML = `<p class="ed-lab">${fmtTime(v.createdAt)} compared with now · <span class="ed-d-key" data-k="add">in that version</span> <span class="ed-d-key" data-k="del">only in yours</span></p><pre class="ed-diff">${out.join("")}</pre><div class="ed-h-acts"><button type="button" class="ed-btn ed-primary" data-restore="${esc(id)}">restore this version</button></div>`;
  }
  on(histList, "click", (e) => {
    const b = closest(e, "button[data-id]");
    if (b?.dataset.id) void showVersion(b.dataset.id);
  });
  on(histPv, "click", async (e) => {
    const b = closest(e, "[data-restore]");
    if (!b?.dataset.restore) return;
    const v = await revision(b.dataset.restore).catch(() => null);
    if (!v) return;
    // keep what is in the editor now as a version, then load the old one (nothing live changes until publish)
    if (dirty) await saveNow("save");
    const cur = draftNow();
    const m = v.meta ?? {};
    loadDraft({ ...cur, ...m, title: m.title ?? v.title, tags: m.tags ?? cur.tags, markdown: v.markdown });
    closeDrawers();
    view.focus();
    toast("restored the version from " + fmtTime(v.createdAt) + " · " + keyLabel("mod-z") + " undoes");
  });

  /* ---------- images ---------- */
  const upEl = $(".ed-uploads");
  function measure(file: File): Promise<{ width: number; height: number } | null> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve(img.naturalWidth ? { width: img.naturalWidth, height: img.naturalHeight } : null);
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        resolve(null);
        URL.revokeObjectURL(url);
      };
      img.src = url;
    });
  }
  function uploadError(row: HTMLElement, text: string) {
    row.innerHTML = `<span>${esc(text)}</span><span class="ed-up-kb">ok</span>`;
    row.dataset.err = "1";
    row.style.cursor = "pointer";
    row.addEventListener("click", () => row.remove(), { once: true });
    later(() => row.remove(), 8000);
  }
  async function upload(file: File) {
    const name = (file.name || "pasted.png").toLowerCase().replace(/[^a-z0-9.]+/g, "-");
    const row = document.createElement("li");
    row.innerHTML = `<span class="ed-up-bar"></span><span>uploading ${esc(name)}</span><span class="ed-up-kb">${Math.max(1, Math.round(file.size / 1024))} KB</span>`;
    upEl.appendChild(row);
    if (!UPLOAD_TYPES.test(file.type)) return uploadError(row, `couldn't upload ${name} · png, jpeg, webp, gif or avif only`);
    if (file.size > UPLOAD_MAX) return uploadError(row, `couldn't upload ${name} · larger than 10 MB`);
    try {
      const dims = await measure(file);
      const { asset } = await api.uploadMedia(file, dims);
      if (destroyed) return;
      row.remove();
      insertSnippet(`![{{c}}](${asset.url} "")`, { block: true, replaceLine: lineIsEmpty() });
      renderPreview();
      toast("uploaded. describe it in the alt text");
    } catch (e) {
      if (destroyed) return;
      uploadError(row, `couldn't upload ${name} · ${e instanceof api.HttpError ? e.message : "no connection"}`);
    }
  }
  async function buildMedia() {
    const grid = $(".ed-m-grid");
    let assets: MediaAssetDTO[];
    try {
      assets = (await api.listMedia()).assets;
    } catch {
      grid.innerHTML = '<li class="ed-empty">couldn\'t load the media list.</li>';
      return;
    }
    if (destroyed) return;
    grid.innerHTML = assets.length
      ? assets
          .filter((a) => a.mime.startsWith("image/"))
          .map((a) => `<li><button type="button" data-img="${esc(a.url)}" data-alt="${esc(a.alt)}"><img src="${esc(a.url)}" alt="" loading="lazy" decoding="async" width="160" height="110"><span>${esc(a.name)}</span></button></li>`)
          .join("")
      : '<li class="ed-empty">no images yet.</li>';
  }
  on($(".ed-m-grid"), "click", (e) => {
    const b = closest(e, "[data-img]");
    if (!b?.dataset.img) return;
    closeDrawers();
    const alt = (b.dataset.alt ?? "").replace(/[[\]]/g, "");
    insertSnippet(`![{{c}}${alt}{{/c}}](${b.dataset.img} "")`, { block: true, replaceLine: lineIsEmpty() });
  });
  on($(".ed-m-file"), "change", (e) => {
    const input = e.target as HTMLInputElement;
    [...(input.files ?? [])].forEach(upload);
    input.value = "";
    closeDrawers();
  });

  /* ---------- publish ---------- */
  const pop = $(".ed-pub-pop");
  const pubMain = $(".ed-pub-main");
  const pubMore = $(".ed-pub-more");
  const schedBox = $(".ed-sched");
  const schedIn = $<HTMLInputElement>(".ed-sched input");
  let checkList: Check[] = [];
  let publishing = false;
  function closePop() {
    if (pop.hidden) return false;
    pop.hidden = true;
    pubMain.setAttribute("aria-expanded", "false");
    pubMore.setAttribute("aria-expanded", "false");
    return true;
  }
  const issueFor = (f: PostIssue["field"]) => issues.find((i) => i.field === f);
  function checks(): Check[] {
    const src = doc();
    const out: Check[] = [];
    out.push({ ok: !!meta.title.trim(), t: "title", fix: "title" });
    const slugIssue = issueFor("slug");
    const slugOk = SLUG_RE.test(meta.slug) && !(slugIssue && serverDraft?.slug === meta.slug);
    out.push({ ok: slugOk, t: slugOk ? "slug" : meta.slug ? (slugIssue?.message ?? "slug can only have lower-case letters, digits and single hyphens") : "slug", fix: "slug" });
    out.push({ ok: !!src.trim(), t: src.trim() ? "text" : "the post has no text", fix: "body" });
    out.push({ ok: !!meta.excerpt.trim() && meta.excerpt.length <= 160, t: meta.excerpt.length > 160 ? "excerpt is over 160 characters" : "excerpt", fix: "excerpt" });
    out.push({ ok: !!meta.category, t: "category", fix: "category" });
    const noAlt = lastRender.images.filter((i) => !i.alt.trim());
    out.push({
      ok: !noAlt.length,
      t: noAlt.length ? `${noAlt.length} image${noAlt.length > 1 ? "s" : ""} without alt text` : "every image has alt text",
      jumps: noAlt.map((i) => ({ label: i.src.split("/").pop() ?? i.src, find: "![](" + i.src, line: i.line })),
    });
    const defs = new Set([...src.matchAll(/^\[\^([^\]]+)\]:/gm)].map((m) => m[1]));
    const missing: { label: string; idx: number }[] = [];
    for (const m of src.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) if (!defs.has(m[1]) && !missing.some((x) => x.label === "[^" + m[1] + "]")) missing.push({ label: "[^" + m[1] + "]", idx: m.index ?? 0 });
    out.push({
      ok: !missing.length,
      t: missing.length ? `${missing.length} footnote${missing.length > 1 ? "s" : ""} without a definition` : "every footnote is defined",
      jumps: missing.map((x) => ({ label: x.label, idx: x.idx, len: x.label.length })),
    });
    const aocBad = !!meta.aocYear !== !!meta.aocDay || (!!meta.aocDay && (Number(meta.aocDay) < 1 || Number(meta.aocDay) > 25));
    if (aocBad) out.push({ ok: false, t: meta.aocYear && meta.aocDay ? "advent of code day is 1 to 25" : "advent of code needs both a year and a day", fix: meta.aocYear ? "aocDay" : "aocYear" });
    const sched = issueFor("schedule");
    if (sched) out.push({ ok: false, soft: true, t: sched.message });
    out.push({ ok: meta.tags.length > 0, t: "at least one tag", soft: true, fix: "tag" });
    if (post && post.state !== "draft" && meta.slug && meta.slug !== post.slug) out.push({ ok: false, soft: true, t: `the old address /articles/${post.slug} will stop working` });
    return out;
  }
  const blockers = (cs: Check[]) => cs.filter((c, i) => !c.ok && !c.soft && REQUIRED.has(c.fix === "aocYear" || c.fix === "aocDay" ? "aoc" : (c.fix ?? String(i)))).length;
  function renderChecks() {
    const cs = checks();
    checkList = cs;
    const bad = cs.filter((c) => !c.ok && !c.soft).length;
    const blocked = blockers(cs) > 0;
    $(".ed-checks").innerHTML = cs
      .map(
        (c, ci) =>
          `<li data-ok="${c.ok ? 1 : c.soft ? "soft" : 0}"><span class="ed-ck" aria-hidden="true"></span><span>${esc(c.t)}${c.ok ? "" : c.soft && c.fix ? " · optional" : ""}</span>${!c.ok && c.fix ? `<button type="button" class="ed-jump" data-fix="${c.fix}">fix</button>` : ""}${(c.jumps || []).map((j, k) => `<button type="button" class="ed-jump" data-c="${ci}" data-k="${k}">${esc(j.label)} →</button>`).join("")}</li>`,
      )
      .join("");
    $(".ed-pub-sum").textContent = bad ? `${bad} thing${bad > 1 ? "s" : ""} to look at before it goes out` : "ready to publish";
    const now = $<HTMLButtonElement>(".ed-pub-now");
    now.textContent = bad && !blocked ? "publish anyway" : "publish now";
    now.disabled = blocked || publishing;
    $<HTMLButtonElement>('[data-pub="sched-ok"]').disabled = blocked || publishing;
    $('[data-pub="unpublish"]').hidden = !post || post.state === "draft";
  }
  function openPop(focusMenu: boolean) {
    if (meta.schedule) schedIn.value = toLocalInput(meta.schedule);
    renderChecks();
    pop.hidden = false;
    (focusMenu ? pubMore : pubMain).setAttribute("aria-expanded", "true");
    later(() => (focusMenu ? pop.querySelector<HTMLElement>(".ed-pub-acts button:not(:disabled)") : pop.querySelector<HTMLElement>(".ed-pub-now:not(:disabled)"))?.focus(), 0);
    // the slug check needs the server: save what is here so the list is current
    if (dirty) void saveNow("autosave");
  }
  on(pubMain, "click", () => (pop.hidden ? openPop(false) : closePop()));
  on(pubMore, "click", () => (pop.hidden ? openPop(true) : closePop()));
  on(document, "pointerdown", (e) => {
    if (!pop.hidden && !closest(e, ".ed-pub")) closePop();
  });
  function fixField(f: string) {
    if (f === "title") return titleEl.focus();
    if (f === "body") return view.focus();
    setDetails(true);
    const el = F(f);
    later(() => {
      el.scrollIntoView({ block: "center" });
      el.focus();
    }, 30);
  }
  async function act(action: "publish" | "schedule" | "save" | "unpublish") {
    if (publishing) return;
    publishing = true;
    renderChecks();
    try {
      if (!postId && !(await ensureCreated())) return;
      await settle();
      const id = postId;
      if (!id) return;
      const sent = draftNow();
      setStatus("saving");
      const res = await api.savePost(id, sent, action);
      post = res.post;
      serverDraft = res.draft;
      issues = res.issues ?? [];
      lastSaved = Date.parse(res.savedAt);
      failures = 0;
      const typedSince = !sameDraft(draftNow(), sent);
      // publish fixes the date (and trims the title): take the server's values
      meta.date = res.draft.date;
      meta.schedule = res.draft.schedule;
      if (!typedSince) {
        meta.title = res.draft.title;
        dirty = false;
        store.del(localKey());
      }
      fillDetails();
      setStatus(dirty ? "unsaved" : "saved");
      closePop();
      if (action === "publish") toast(post.slug ? `published at /articles/${post.slug}` : "published");
      else if (action === "schedule") toast("scheduled for " + fmtWhen(res.post.publishedAt ?? sent.schedule));
      else if (action === "unpublish") toast("unpublished. it's a draft again");
      else toast("saved as a draft");
      revCache.clear();
    } catch (e) {
      if (e instanceof api.HttpError && e.status === 422) {
        const got = Array.isArray(e.body.issues) ? (e.body.issues as PostIssue[]) : [];
        issues = got.length ? got : issues;
        setStatus(dirty ? "unsaved" : "saved");
        toast("not published · " + e.message);
      } else {
        saveFailed(e);
        toast(e instanceof api.HttpError ? "couldn't reach the server · " + e.message : "couldn't reach the server · nothing was published");
      }
    } finally {
      publishing = false;
      if (!pop.hidden) renderChecks();
    }
  }
  on(pop, "click", (e) => {
    const j = closest(e, ".ed-jump");
    if (j) {
      closePop();
      if (j.dataset.fix) return fixField(j.dataset.fix);
      const c = checkList[Number(j.dataset.c)]?.jumps?.[Number(j.dataset.k)];
      if (!c) return;
      if (c.find) {
        const i = doc().indexOf(c.find);
        if (i >= 0) jumpToLine(0, { anchor: i + 2, head: i + 2 });
        else jumpToLine(c.line ?? 0);
      } else if (c.idx != null) jumpToLine(0, { anchor: c.idx, head: c.idx + (c.len ?? 0) });
      return;
    }
    const a = closest(e, "[data-pub]");
    if (!a) return;
    const which = a.dataset.pub;
    if (which === "schedule") {
      schedBox.hidden = !schedBox.hidden;
      if (!schedBox.hidden) schedIn.focus();
      return;
    }
    if (which === "sched-ok") {
      const v = schedIn.value;
      const at = v ? new Date(v) : null;
      if (!at || Number.isNaN(at.getTime())) return schedIn.focus();
      if (at.getTime() <= Date.now()) {
        toast("pick a time in the future");
        return schedIn.focus();
      }
      meta.schedule = at.toISOString();
      void act("schedule");
    } else if (which === "now") void act("publish");
    else if (which === "draft") void act("save");
    else if (which === "unpublish") void act("unpublish");
  });
  function renderPubState() {
    const s = post?.state ?? "draft";
    const el = $(".ed-pubstate");
    el.dataset.s = s;
    const changes = s !== "draft" && (post?.hasChanges || (dirty && !!serverDraft));
    el.textContent = (s === "scheduled" && post?.publishedAt ? "scheduled · " + fmtWhen(post.publishedAt) : s) + (changes ? " · unpublished changes" : "");
    $('[data-pub="unpublish"]').hidden = s === "draft";
    F("updated").value = updatedDay();
  }

  /* ---------- toast ---------- */
  const toastEl = $(".ed-toast");
  let toastT: ReturnType<typeof setTimeout> | 0 = 0;
  function toast(msg: string) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    cancel(toastT);
    toastT = later(() => (toastEl.hidden = true), 2600);
  }

  /* ---------- labels with this platform's keys ---------- */
  $$("[data-keys]").forEach((el) => {
    const k = keyLabel(el.dataset.keys ?? "");
    el.title = (el.title ? el.title + " " : "") + "(" + k + ")";
  });
  $$("[data-klabel]").forEach((el) => (el.textContent = keyLabel(el.dataset.klabel ?? "")));

  /* ---------- the cursor survives the shell swapping the page for /admin/editor/<id> ---------- */
  function rememberSelection() {
    if (!postId) return;
    const r = view.state.selection.main;
    try {
      sessionStorage.setItem("ed-sel-" + postId, JSON.stringify({ anchor: r.anchor, head: r.head, focus: view.hasFocus || document.activeElement === titleEl, title: document.activeElement === titleEl, at: Date.now() }));
    } catch {
      /* storage blocked */
    }
  }
  function restoreSelection() {
    if (!postId) return;
    try {
      const raw = sessionStorage.getItem("ed-sel-" + postId);
      sessionStorage.removeItem("ed-sel-" + postId);
      const s = raw ? (JSON.parse(raw) as { anchor: number; head: number; focus: boolean; title: boolean; at: number }) : null;
      if (!s || Date.now() - s.at > 20000) return;
      const len = view.state.doc.length;
      view.dispatch({ selection: { anchor: Math.min(s.anchor, len), head: Math.min(s.head, len) }, scrollIntoView: true });
      if (s.title) {
        titleEl.focus();
        titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length);
      } else if (s.focus) view.focus();
    } catch {
      /* storage blocked */
    }
  }

  fillDetails();
  renderPreview();
  if (post) {
    setStatus("saved");
  } else setStatus("new");
  if (restored || silentRestore) {
    dirty = true;
    setStatus("unsaved");
    renderPubState();
    // through the timer, so a mount that is torn down at once (React strict mode) sends nothing
    saveT = later(() => saveNow("autosave"), AUTOSAVE_MS);
  }
  root.classList.add("ed-ready");
  restoreSelection();
  view.requestMeasure();
  queueMap();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      // flush: keep a copy here, and send what the server has not seen yet
      if (touched && (dirty || saving)) {
        writeLocal({ handoff: Date.now() });
        rememberSelection();
        if (postId && dirty) {
          const d = draftNow();
          const small = JSON.stringify(d).length < 60000;
          api.savePost(postId, d, "autosave", small).then(
            (res) => {
              if (sameDraft(res.draft, d)) {
                const cur = store.get<LocalCopy>("local-" + postId);
                if (cur && sameDraft(cur.draft, d)) store.del("local-" + postId);
              }
            },
            () => undefined,
          );
        }
      }
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      clearInterval(statusTick);
      cancelAnimationFrame(mapT);
      ro.disconnect();
      offs.forEach((off) => off());
      view.destroy();
    },
    isDirty: () => dirty || saving || !!creating,
    openGuide() {
      toggleDrawer("guide", true);
    },
  };
}
