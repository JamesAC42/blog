// markdown -> article markup (same classes as the published post, so the article CSS applies).
// Isomorphic: used by the published article page (server) and the editor's live preview (browser).
import MarkdownIt from "markdown-it";
import type { Env as MdEnv, MarkdownItOptions, Renderer, StateBlock, StateCore, StateInline, Token } from "markdown-it";
import footnote from "markdown-it-footnote";
import deflist from "markdown-it-deflist";
import abbr from "markdown-it-abbr";
import mark from "markdown-it-mark";
import katex from "katex";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import yaml from "highlight.js/lib/languages/yaml";
import python from "highlight.js/lib/languages/python";
import typescript from "highlight.js/lib/languages/typescript";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import diff from "highlight.js/lib/languages/diff";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("python", python);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("diff", diff);

const ALIAS: Record<string, string> = { sh: "bash", shell: "bash", zsh: "bash", yml: "yaml", py: "python", ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", mjs: "javascript" };
const EXT: Record<string, string> = { sh: "bash", yml: "yaml", yaml: "yaml", py: "python", ts: "typescript", js: "javascript", json: "json" };
export const LANGS = ["bash", "yaml", "python", "typescript", "javascript", "json", "diff", "console", "text", "grid"];

export interface Heading { level: number; text: string; id: string; line: number }
export interface ImageRef { src: string; alt: string; line: number; figure?: boolean; wide?: boolean; cap?: string; n?: number }
export interface RenderOptions { idPrefix?: string; urlMap?: Record<string, string> | null }
export interface RenderResult { html: string; headings: Heading[]; images: ImageRef[] }
export interface ArticleRenderer { md: InstanceType<typeof MarkdownIt>; render(src: string, opts?: RenderOptions): RenderResult }

interface FootnoteEntry { label?: string; tokens?: Token[] }
interface FootnoteNum { fn?: number; sn?: number }
interface Env {
  idPrefix: string;
  urlMap: Record<string, string> | null;
  headings?: Heading[];
  images?: ImageRef[];
  footnotes?: { list?: FootnoteEntry[] };
  edNums?: Record<number, FootnoteNum>;
}
interface FigureMeta { figure: true; wide: boolean; cap: string; n: number; src: string; alt: string; line: number }
interface QuoteMeta { kind: string; label: string; top: boolean }

const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const slugify = (s: string): string => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/<[^>]+>/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").slice(0, 80);

/** Words in a Markdown source, counted exactly as the editor counts them. */
export const countWords = (s: string): number =>
  (s.replace(/```[\s\S]*?```/g, " ").replace(/<[^>]+>/g, " ").replace(/[#>*_`~=[\]()!|-]/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}'’.,:/-]*/gu) || []).length;

/* ---------- code highlighting ---------- */
const TONE: Record<string, string> = {
  comment: "c", quote: "c", meta: "c",
  keyword: "k", built_in: "k", literal: "k", "selector-tag": "k", type: "k", attr: "k", "title.function": "", params: "",
  string: "s", number: "s", regexp: "s", "template-variable": "s", subst: "",
};
function hlLines(code: string, language: string): string[] {
  const lang = ALIAS[language] || language;
  let html: string;
  if (lang && hljs.getLanguage(lang)) {
    try { html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value; } catch { html = esc(code); }
  } else html = esc(code);
  // split into lines, closing and reopening spans across line breaks; map hljs classes to article tones
  const out: string[] = [];
  let cur = "";
  const stack: string[] = [];
  const re = /(<span class="([^"]*)">)|(<\/span>)|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[1]) {
      const cls = m[2].replace(/^hljs-/, "").split(" ")[0].replace(/_$/, "");
      let t = TONE[cls] != null ? TONE[cls] : "";
      if (cls === "attr" && lang !== "yaml" && lang !== "json") t = "";
      const open = t ? `<span class="ax-${t}" data-q="${cls === "string" ? 1 : 0}">` : "<span>";
      stack.push(open); cur += open;
    } else if (m[3]) { stack.pop(); cur += "</span>"; }
    else {
      const parts = m[4].split("\n");
      parts.forEach((p, i) => {
        if (i > 0) { cur += "</span>".repeat(stack.length); out.push(cur); cur = stack.join(""); }
        cur += p;
      });
    }
  }
  out.push(cur);
  // only quoted strings get the string tone (as in the published post); bare words stay ink
  return out.map(l => l.replace(/<span class="ax-s" data-q="1">([^<]*)<\/span>/g, (_a, t: string) => /^\s*["'`]|["'`]\s*$/.test(t) || lang === "python" ? `<span class="ax-s">${t}</span>` : t)
    .replace(/ data-q="[01]"/g, "").replace(/<span>([^<]*)<\/span>/g, "$1"));
}

interface FenceInfo { lang: string; title: string; label: string; hl: Set<number>; nums: boolean; cells: string; ends: string; wall: string }
function parseInfo(infoRaw: string): FenceInfo {
  const info = (infoRaw || "").trim();
  const lang = (info.match(/^[\w+#.-]+/) || [""])[0].toLowerCase();
  const rest = info.slice(lang.length);
  const attr = (k: string) => { const m = rest.match(new RegExp(k + '="([^"]*)"')); return m ? m[1] : ""; };
  const hl = new Set<number>();
  const hm = rest.replace(/"[^"]*"/g, "").match(/\{([\d,\s-]+)\}/);
  if (hm) hm[1].split(",").forEach(r => {
    const [a, b] = r.trim().split("-").map(Number);
    if (!a) return;
    for (let i = a; i <= (b || a); i++) hl.add(i);
  });
  return { lang, title: attr("title"), label: attr("label"), hl, nums: /\bshowLineNumbers\b/.test(rest), cells: attr("cells") || "O", ends: attr("ends") || "SE", wall: attr("wall") || "#" };
}

function codeFigure(cls: string, label: string, file: string, lines: string[], ln: string): string {
  return `<figure class="${cls}"${ln}><div class="code-head"><button class="copy" type="button">copy</button><span>${esc(label)}</span>${file ? `<span class="ax-file">${esc(file)}</span>` : ""}</div><pre tabindex="0"><code>${lines.join("\n")}</code></pre></figure>\n`;
}

function renderFence(tok: Token, ln: string): string {
  const o = parseInfo(tok.info);
  const src = tok.content.replace(/\n$/, "");
  const raw = src.split("\n");
  if (o.lang === "math") return `<div class="ax-math"${ln}>${tex(src, true)}</div>\n`;
  if (o.lang === "console" || o.lang === "terminal") {
    const P = '<span class="ax-pr" aria-hidden="true">$ </span>';
    const L = raw.map(l => {
      if (/^\$ /.test(l)) return `<span class="ax-ln">${P}<span class="ax-cmd">${esc(l.slice(2))}</span></span>`;
      if (/^! /.test(l)) return `<span class="ax-ln"><span class="ax-err">${esc(l.slice(2))}</span></span>`;
      return `<span class="ax-ln"><span class="ax-out">${esc(l)}</span></span>`;
    });
    return codeFigure("code ax-code ax-term", o.label || "terminal", o.title, L, ln);
  }
  if (o.lang === "grid") {
    const rows = raw.map(r => `<span class="ax-ln">${[...r].map(ch => {
      if (o.ends.includes(ch)) return `<span class="ax-cell ax-end">${esc(ch)}</span>`;
      if (o.cells.includes(ch)) return `<span class="ax-cell">${esc(ch)}</span>`;
      if (o.wall.includes(ch)) return `<span class="ax-wall">${esc(ch)}</span>`;
      return esc(ch);
    }).join("")}</span>`);
    return codeFigure("code ax-code ax-grid", o.label || "text", o.title, rows, ln);
  }
  if (o.lang === "diff") {
    const ext = (o.title.match(/\.(\w+)$/) || [])[1];
    const inner = (ext && EXT[ext]) || "text";
    const body = hlLines(raw.map(l => l.slice(1)).join("\n"), inner);
    const L = raw.map((l, i) => {
      const k = l[0] === "+" ? " ax-add" : l[0] === "-" ? " ax-del" : "";
      const m = l[0] === "+" || l[0] === "-" ? l[0] : " ";
      return `<span class="ax-ln${k}"><span class="ax-dm">${m}</span>${body[i] || ""}</span>`;
    });
    return codeFigure("code ax-code ax-diff", o.label || "diff", o.title, L, ln);
  }
  const lang = o.lang || "text";
  const body = hlLines(src, lang);
  const L = body.map((h, i) => `<span class="ax-ln${o.hl.has(i + 1) ? " ax-hl" : ""}">${h}</span>`);
  return codeFigure("code ax-code" + (o.nums ? " ax-nums" : ""), o.label || lang, o.title, L, ln);
}

function tex(src: string, display: boolean): string {
  try { return katex.renderToString(src, { displayMode: display, throwOnError: false, output: "html", strict: "ignore" }); }
  catch { return `<code>${esc(src)}</code>`; }
}

/* ---------- math rules ---------- */
function mathInline(state: StateInline, silent: boolean): boolean {
  const s = state.src, p = state.pos;
  if (s[p] !== "$" || s[p + 1] === "$" || /\s/.test(s[p + 1] || " ")) return false;
  let e = p + 1;
  while ((e = s.indexOf("$", e)) !== -1) {
    if (s[e - 1] === "\\") { e++; continue; }
    if (/\s/.test(s[e - 1]) || /\d/.test(s[e + 1] || "")) { e++; continue; }
    break;
  }
  if (e === -1 || e === p + 1) return false;
  if (!silent) { const t = state.push("math_inline", "", 0); t.content = s.slice(p + 1, e); }
  state.pos = e + 1;
  return true;
}
function mathBlock(state: StateBlock, start: number, end: number, silent: boolean): boolean {
  const pos = state.bMarks[start] + state.tShift[start], max = state.eMarks[start];
  if (state.src.slice(pos, pos + 2) !== "$$") return false;
  const first = state.src.slice(pos + 2, max).trim();
  if (silent) return true;
  let line = start, done = false;
  const body: string[] = [];
  if (first.endsWith("$$") && first.length > 2) { body.push(first.slice(0, -2)); done = true; }
  else if (first) body.push(first);
  while (!done && ++line < end) {
    const l = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
    if (l.trim().endsWith("$$")) { body.push(l.trim().slice(0, -2)); done = true; break; }
    body.push(l);
  }
  const t = state.push("math_block", "div", 0);
  t.content = body.join("\n").trim(); t.map = [start, line + 1]; t.block = true;
  state.line = line + 1;
  return true;
}

/* ---------- the renderer ---------- */
const CALLOUT: Record<string, string> = { note: "note", tip: "note", info: "note", important: "note", warning: "warning", caution: "warning", danger: "warning", result: "result", success: "result", quote: "quote" };
const EXT_SVG = '<svg viewBox="0 0 8 8" aria-hidden="true"><path d="M2 6 6 2M3 2h3v3"/></svg>';

type Options = Required<MarkdownItOptions>;
/** Our view of markdown-it's shared env (plugins keep their state in it). */
const envOf = (env: MdEnv | undefined): Env => (env || {}) as unknown as Env;
/** Token meta is untyped storage; these keep the casts in one place. */
const setMeta = (t: Token, m: object | undefined) => { t.meta = (m || null) as Record<string, unknown> | null; };
const getMeta = <T,>(t: Token): Partial<T> => (t.meta || {}) as Partial<T>;
const attr = (t: Token, name: string): string => { const v = t.attrGet(name); return v == null ? "" : String(v); };

const lnAttr = (t: Token) => (t.map && t.level === 0 ? ` data-ln="${t.map[0]}"` : "");
const altOf = (t: Token) => (t.children || []).map(c => c.content).join("");

export function createRenderer(): ArticleRenderer {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false });
  md.use(footnote).use(deflist).use(abbr).use(mark);
  md.inline.ruler.after("escape", "math_inline", mathInline);
  md.block.ruler.after("blockquote", "math_block", mathBlock, { alt: ["paragraph", "reference", "blockquote", "list"] });
  const R = md.renderer.rules;
  R.math_inline = (t, i) => tex(t[i].content, false);
  R.math_block = (t, i) => `<div class="ax-math"${lnAttr(t[i])}>${tex(t[i].content, true)}</div>\n`;

  // post-process the token stream: classes, callouts, figures, tasks, ids, footnote numbering
  md.core.ruler.push("ed_article", (state: StateCore) => {
    const T = state.tokens, env = envOf(state.env), P = env.idPrefix || "";
    const used = new Set<string>();
    let fig = 0;
    const bqStack: QuoteMeta[] = [];
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (t.map && t.level === 0 && t.nesting !== -1) t.attrSet("data-ln", String(t.map[0]));
      if (t.type === "heading_open") {
        const inline = T[i + 1];
        const kids = inline.children || [];
        const txt = kids.filter(c => c.type === "text" || c.type === "code_inline").map(c => c.content).join("");
        let id = P + (slugify(txt) || "section"), n = 2;
        while (used.has(id)) id = P + slugify(txt) + "-" + n++;
        used.add(id);
        t.attrSet("id", id);
        if (t.tag === "h1") { t.tag = "h2"; T[i + 2].tag = "h2"; }
        if (t.tag === "h2" || t.tag === "h3") {
          const a = new state.Token("html_inline", "", 0);
          a.content = '<button class="ax-anchor" type="button" aria-label="Copy link to this section">#</button>';
          kids.push(a);
          inline.children = kids;
        }
        (env.headings = env.headings || []).push({ level: +t.tag[1], text: txt, id, line: t.map ? t.map[0] : 0 });
      } else if (t.type === "bullet_list_open" || t.type === "ordered_list_open") {
        // task list?
        let task = false, depth = 0;
        const closeType = t.type.replace("_open", "_close");
        for (let j = i + 1; j < T.length; j++) {
          const u = T[j];
          if (u.type === t.type) depth++;
          if (u.type === closeType) { if (!depth--) break; }
          if (depth === 0 && u.type === "inline" && T[j - 2] && T[j - 2].type === "list_item_open") {
            const m = /^\[([ xX])\]\s+/.exec(u.content);
            const kids = u.children || [];
            if (m && kids[0] && kids[0].type === "text") {
              task = true;
              kids[0].content = kids[0].content.replace(/^\[([ xX])\]\s+/, "");
              const box = new state.Token("html_inline", "", 0);
              const on = m[1] !== " ";
              box.content = `<input type="checkbox"${on ? " checked" : ""} disabled aria-label="${on ? "done" : "not done"}"> `;
              kids.unshift(box);
            }
          }
        }
        if (task) t.attrJoin("class", "ax-tasks");
        else if (t.level === 0 || t.type === "bullet_list_open") t.attrJoin("class", t.type === "ordered_list_open" ? "ax-ol" : "ax-ul");
      } else if (t.type === "blockquote_open") {
        let kind = "", label = "";
        const p = T[i + 1], inl = T[i + 2];
        if (p && p.type === "paragraph_open" && inl && inl.type === "inline") {
          const m = /^\[!(\w+)\][ \t]*([^\n]*)/.exec(inl.content);
          if (m && CALLOUT[m[1].toLowerCase()]) {
            kind = CALLOUT[m[1].toLowerCase()]; label = m[2].trim();
            const ch = inl.children || [];
            let k = 0;
            while (k < ch.length && ch[k].type !== "softbreak" && ch[k].type !== "hardbreak") k++;
            inl.children = ch.slice(k + 1);
            inl.content = inl.content.replace(/^[^\n]*\n?/, "");
            if (!inl.children.length) { T.splice(i + 1, 3); }
          }
        }
        const meta: QuoteMeta = { kind, label, top: bqStack.length === 0 };
        setMeta(t, meta);
        bqStack.push(meta);
      } else if (t.type === "blockquote_close") {
        setMeta(t, bqStack.pop());
      } else if (t.type === "paragraph_open" && T[i + 1] && T[i + 1].type === "inline") {
        const ch = (T[i + 1].children || []).filter(c => !(c.type === "text" && !c.content.trim()) && c.type !== "softbreak");
        const img = ch[0];
        const extra = ch.slice(1).map(c => c.content).join("").trim();
        if (img && img.type === "image" && (!extra || /^\{\.wide\}$/.test(extra))) {
          const cap = attr(img, "title");
          if (cap) fig++;
          const meta: FigureMeta = { figure: true, wide: !!extra, cap, n: fig, src: attr(img, "src"), alt: altOf(img), line: t.map ? t.map[0] : 0 };
          setMeta(t, meta);
          T[i + 1].children = [];
          setMeta(T[i + 2], meta);
          (env.images = env.images || []).push(meta);
        }
      } else if (t.type === "html_block") {
        t.content = t.content
          .replace(/<span class="ax-fig-n"><\/span>/g, () => `<span class="ax-fig-n">fig. ${++fig}</span>`)
          .replace(/<details>/g, '<details class="ax-details">')
          .replace(/<summary>([\s\S]*?)<\/summary>/g, (_a, s: string) => {
            const [main, ...rest] = s.split(" · ");
            const meta = rest.join(" · ");
            return `<summary class="mono"><span class="ax-plus" aria-hidden="true"></span>${main}${meta ? `<span class="ax-sum-meta">${meta}</span>` : ""}</summary>`;
          });
      } else if (t.type === "inline" && t.children) {
        for (const c of t.children) {
          if (c.type === "image") {
            (env.images = env.images || []).push({ src: attr(c, "src"), alt: altOf(c), line: t.map ? t.map[0] : 0 });
          }
        }
      }
    }
    // footnotes: labelled ones become numbered notes, inline ones (^[...]) become sidenotes
    const list = env.footnotes && env.footnotes.list;
    if (list) {
      const nums: Record<number, FootnoteNum> = {};
      let fn = 0, sn = 0;
      for (const t of T) if (t.type === "inline" && t.children) for (const c of t.children) {
        if (c.type !== "footnote_ref") continue;
        const id = getMeta<{ id: number }>(c).id as number;
        if (nums[id] == null) nums[id] = list[id].label === undefined ? { sn: ++sn } : { fn: ++fn };
      }
      env.edNums = nums;
      // drop inline footnotes from the footnote block
      const s = T.findIndex(t => t.type === "footnote_block_open");
      if (s >= 0) {
        const out: Token[] = [];
        let skip = false, kept = 0;
        for (let i = s + 1; i < T.length && T[i].type !== "footnote_block_close"; i++) {
          const t = T[i];
          if (t.type === "footnote_open") { skip = list[getMeta<{ id: number }>(t).id as number].label === undefined; if (!skip) kept++; }
          if (!skip) out.push(t);
          if (t.type === "footnote_close") skip = false;
        }
        const e = T.findIndex(t => t.type === "footnote_block_close");
        if (kept) T.splice(s + 1, e - s - 1, ...out);
        else T.splice(s, e - s + 1);
      }
    }
  });

  const quoteMeta = (t: Token) => getMeta<QuoteMeta>(t);
  const figMeta = (t: Token): FigureMeta | null => {
    const m = getMeta<FigureMeta>(t);
    return m.figure ? (m as FigureMeta) : null;
  };
  const idOf = (t: Token) => getMeta<{ id: number }>(t).id as number;
  const subOf = (t: Token) => { const n = getMeta<{ subId: number }>(t).subId || 0; return n > 0 ? "-" + n : ""; };
  const numOf = (env: Env, t: Token): FootnoteNum => (env.edNums && env.edNums[idOf(t)]) || {};

  R.blockquote_open = (t, i) => {
    const m = quoteMeta(t[i]);
    if (m.kind === "quote") return `<figure class="ax-pull"${lnAttr(t[i])}><blockquote>\n`;
    if (m.kind) return `<aside class="ax-call" data-kind="${m.kind}"${lnAttr(t[i])}><p class="ax-call-tag mono"><span>${esc(m.label || m.kind)}</span></p>\n`;
    return `<blockquote${m.top ? ' class="ax-bq"' : ""}${lnAttr(t[i])}>\n`;
  };
  R.blockquote_close = (t, i) => {
    const m = quoteMeta(t[i]);
    return m.kind === "quote" ? "</blockquote></figure>\n" : m.kind ? "</aside>\n" : "</blockquote>\n";
  };
  const paragraphOpen = (t: Token[], i: number, o: Options, env: Env, self: Renderer): string => {
    const m = figMeta(t[i]);
    if (m) {
      const src = (env.urlMap && env.urlMap[m.src]) || m.src;
      return `<figure class="ax-fig ax-img${m.wide ? " ax-wide" : ""}"${lnAttr(t[i])}><div class="ax-frame"><img src="${esc(src)}" alt="${esc(m.alt)}" decoding="async"></div>${m.cap ? `<figcaption class="ax-cap mono"><span class="ax-fig-n">fig. ${m.n}</span>${md.renderInline(m.cap)}</figcaption>` : ""}`;
    }
    return t[i].hidden ? "" : self.renderToken(t, i, o);
  };
  const paragraphClose = (t: Token[], i: number, o: Options, _env: Env, self: Renderer): string => (figMeta(t[i]) ? "</figure>\n" : self.renderToken(t, i, o));
  R.image = (t, i, _o, e) => {
    const env = envOf(e), src = attr(t[i], "src");
    return `<img src="${esc((env.urlMap && env.urlMap[src]) || src)}" alt="${esc(altOf(t[i]))}">`;
  };
  R.fence = (t, i) => renderFence(t[i], lnAttr(t[i]));
  R.code_block = (t, i) => codeFigure("code ax-code", "text", "", t[i].content.replace(/\n$/, "").split("\n").map(l => `<span class="ax-ln">${esc(l)}</span>`), lnAttr(t[i]));
  R.hr = (t, i) => `<hr class="ax-hr"${lnAttr(t[i])}>\n`;
  R.s_open = () => "<del>";
  R.s_close = () => "</del>";
  R.dl_open = (t, i) => `<dl class="ax-dl"${lnAttr(t[i])}>\n`;
  R.table_open = (t, i) => `<div class="hscroll ax-tablewrap" tabindex="0" role="region" aria-label="Table"${lnAttr(t[i])}><table class="ax-table">\n`;
  R.table_close = () => "</table></div>\n";
  const cell = (tag: "th" | "td") => (t: Token[], i: number) => {
    const st = attr(t[i], "style");
    const cls: string[] = [];
    if (/right/.test(st)) cls.push("ax-num");
    if (tag === "td" && t[i + 1] && t[i + 1].content === "n/a") cls.push("ax-na");
    return `<${tag}${tag === "th" ? ' scope="col"' : ""}${cls.length ? ` class="${cls.join(" ")}"` : /center/.test(st) ? ' style="text-align:center"' : ""}>`;
  };
  R.th_open = cell("th");
  R.td_open = cell("td");
  R.link_open = (t, i, o, _env, self) => {
    const href = attr(t[i], "href");
    if (/^https?:/.test(href)) { t[i].attrJoin("class", "ax-ext"); t[i].attrSet("rel", "noopener"); setMeta(t[i], { ext: true }); }
    else if (!/^#/.test(href)) t[i].attrJoin("class", "ax-in");
    return self.renderToken(t, i, o);
  };
  R.link_close = (t, i) => {
    // find matching open
    let d = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (t[j].type === "link_close") d++;
      if (t[j].type === "link_open") {
        if (!d) return (getMeta<{ ext: boolean }>(t[j]).ext ? EXT_SVG : "") + "</a>";
        d--;
      }
    }
    return "</a>";
  };
  // footnotes
  R.footnote_ref = (t, i, o, e) => {
    const env = envOf(e), P = env.idPrefix || "";
    const n = numOf(env, t[i]);
    if (n.sn) {
      const f = env.footnotes?.list?.[idOf(t[i])];
      const body = md.renderer.renderInline((f && f.tokens) || [], o, e);
      return `<button class="sn-ref" type="button" aria-expanded="false" aria-controls="${P}sn-${n.sn}" aria-label="Note ${n.sn}">${n.sn}</button><span class="sidenote" id="${P}sn-${n.sn}" role="note"><span class="sn-num">${n.sn}</span>${body}</span>`;
    }
    const sub = subOf(t[i]);
    return `<sup class="ax-fnref"><a href="#${P}fn-${n.fn}" id="${P}fnref-${n.fn}${sub}" aria-label="Footnote ${n.fn}">[${n.fn}]</a></sup>`;
  };
  R.footnote_block_open = () => '<section class="ax-fns" aria-label="Footnotes"><p class="ax-call-tag mono"><span>notes</span></p>\n<ol>\n';
  R.footnote_block_close = () => "</ol>\n</section>\n";
  R.footnote_open = (t, i, _o, e) => { const env = envOf(e); return `<li id="${env.idPrefix || ""}fn-${numOf(env, t[i]).fn || "x"}">`; };
  R.footnote_close = () => "</li>\n";
  R.footnote_anchor = (t, i, _o, e) => {
    const env = envOf(e), n = numOf(env, t[i]);
    const sub = subOf(t[i]);
    return ` <a class="ax-back mono" href="#${env.idPrefix || ""}fnref-${n.fn}${sub}" aria-label="Back to reference ${n.fn}">back</a>`;
  };
  // footnote paragraphs render without <p> inside the list item (as in the post)
  const inFootnote = (t: Token[], i: number): boolean => {
    for (let j = i; j >= 0; j--) {
      if (t[j].type === "footnote_close") return false;
      if (t[j].type === "footnote_open") return true;
    }
    return false;
  };
  R.paragraph_open = (t, i, o, e, self) => (inFootnote(t, i) ? "" : paragraphOpen(t, i, o, envOf(e), self));
  R.paragraph_close = (t, i, o, e, self) => (inFootnote(t, i) ? "" : paragraphClose(t, i, o, envOf(e), self));

  return {
    md,
    render(src: string, opts: RenderOptions = {}): RenderResult {
      const env: Env = { idPrefix: opts.idPrefix || "", urlMap: opts.urlMap || null };
      let html: string;
      try { html = md.render(src, env as unknown as MdEnv); }
      catch (e) { html = `<p class="ed-err">couldn't render: ${esc(e instanceof Error ? e.message : String(e))}</p>`; }
      return { html, headings: env.headings || [], images: env.images || [] };
    },
  };
}

export interface ArticleRender extends RenderResult { words: number; minutes: number }

let shared: ArticleRenderer | null = null;

/** Renders a published article body: the HTML plus outline, images, word count and reading time. */
export function renderArticle(markdown: string): ArticleRender {
  shared = shared || createRenderer();
  const out = shared.render(markdown);
  // the editor uses data-ln to sync its scroll position; the published page has no use for it
  const html = out.html.replace(/ data-ln="\d+"/g, "");
  const { headings, images } = out;
  const words = countWords(markdown);
  return { html, headings, images, words, minutes: Math.max(1, Math.round(words / 220)) };
}
