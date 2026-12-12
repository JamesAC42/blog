import "server-only";
import MarkdownIt from "markdown-it";

/*
 * The about text: paragraphs, bold, italic and links, nothing else. Raw HTML is
 * escaped, markdown-it's link validation drops javascript:/data: URLs, and
 * every link gets rel="noopener" (external ones open in a new tab, as the
 * mockup's links do).
 */
const md = new MarkdownIt("zero", { html: false, linkify: false, typographer: false }).enable(["emphasis", "link", "escape", "entity"]);

md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
  const tok = tokens[idx];
  const href = String(tok.attrGet("href") ?? "");
  tok.attrJoin("class", "ul");
  if (/^https?:\/\//i.test(href)) tok.attrSet("target", "_blank");
  tok.attrSet("rel", "noopener");
  return self.renderToken(tokens, idx, options);
};

/** One HTML string per paragraph (inline markup only), so each can be its own <p>. */
export function renderAbout(src: string): string[] {
  const env = {};
  const tokens = md.parse(src.replace(/\r\n?/g, "\n").trim(), env);
  const out: string[] = [];
  for (const t of tokens) {
    if (t.type === "inline" && t.children) {
      const html = md.renderer.renderInline(t.children, md.options, env).trim();
      if (html) out.push(html);
    }
  }
  return out;
}
