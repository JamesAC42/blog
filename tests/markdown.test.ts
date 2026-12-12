import { describe, expect, it } from "vitest";
import { createRenderer, renderArticle, countWords, slugify, LANGS } from "@/lib/markdown/render";
import { BLOCKS, GROUPS, SHORTCUTS, clean } from "@/lib/markdown/blocks";

const r = createRenderer();
// structure is asserted on the published form (no editor line markers)
const html = (src: string) => renderArticle(src).html;

describe("callouts and quotes", () => {
  it.each([
    ["NOTE", "note"],
    ["WARNING", "warning"],
    ["RESULT", "result"],
  ])("> [!%s] becomes an aside", (tag, kind) => {
    const out = html(`> [!${tag}]\n> Body text.`);
    expect(out).toContain(`<aside class="ax-call" data-kind="${kind}"`);
    expect(out).toContain(`<p class="ax-call-tag mono"><span>${kind}</span></p>`);
    expect(out).toContain("<p>Body text.</p>");
    expect(out).not.toContain("[!");
  });
  it("a callout can carry its own label", () => {
    expect(html("> [!NOTE] heads up\n> Body.")).toContain("<span>heads up</span>");
  });
  it("> [!QUOTE] becomes a pull quote", () => {
    const out = html("> [!QUOTE]\n> One line.");
    expect(out).toMatch(/^<figure class="ax-pull"[^>]*><blockquote>\n<p>One line\.<\/p>\n<\/blockquote><\/figure>/);
  });
  it("a plain quote is .ax-bq and nested quotes are bare", () => {
    const out = html("> outer\n>\n> > inner");
    expect(out).toMatch(/<blockquote class="ax-bq"/);
    expect(out).toMatch(/<\/p>\n<blockquote>\n<p>inner/);
  });
});

describe("notes", () => {
  it("[^id] is a numbered footnote with a link back", () => {
    const out = html("Claim[^a].\n\n[^a]: Source.");
    expect(out).toContain('<sup class="ax-fnref"><a href="#fn-1" id="fnref-1" aria-label="Footnote 1">[1]</a></sup>');
    expect(out).toContain('<section class="ax-fns" aria-label="Footnotes">');
    expect(out).toContain('<li id="fn-1">Source. <a class="ax-back mono" href="#fnref-1"');
  });
  it("^[text] is a sidenote and stays out of the footnote list", () => {
    const out = html("Text,^[The aside.] more.");
    expect(out).toContain('<button class="sn-ref" type="button" aria-expanded="false" aria-controls="sn-1" aria-label="Note 1">1</button>');
    expect(out).toContain('<span class="sidenote" id="sn-1" role="note"><span class="sn-num">1</span>The aside.</span>');
    expect(out).not.toContain("ax-fns");
  });
  it("footnotes and sidenotes are numbered separately", () => {
    const out = html("A^[side] B[^x] C^[side two]\n\n[^x]: foot");
    expect(out).toContain('id="sn-2"');
    expect(out).toContain('href="#fn-1"');
  });
});

describe("code", () => {
  it("title, highlighted lines and line numbers", () => {
    const out = html('```bash title="run.sh" {2,4-5} showLineNumbers\na\nb\nc\nd\ne\n```');
    expect(out).toMatch(/^<figure class="code ax-code ax-nums"/);
    expect(out).toContain('<div class="code-head"><button class="copy" type="button">copy</button><span>bash</span><span class="ax-file">run.sh</span></div>');
    const lines = out.match(/<span class="ax-ln[^"]*">/g) || [];
    expect(lines).toEqual([
      '<span class="ax-ln">', '<span class="ax-ln ax-hl">', '<span class="ax-ln">', '<span class="ax-ln ax-hl">', '<span class="ax-ln ax-hl">',
    ]);
  });
  it("highlighting maps to the article tones", () => {
    const out = html('```python\n# note\nx = "s"\n```');
    expect(out).toContain('<span class="ax-c"># note</span>');
    expect(out).toContain('<span class="ax-s">&quot;s&quot;</span>');
  });
  it("diff marks added and removed lines", () => {
    const out = html('```diff title="a.yml"\n keep: 1\n-old: 2\n+new: 3\n```');
    expect(out).toContain('class="code ax-code ax-diff"');
    expect(out).toContain('<span class="ax-ln ax-del"><span class="ax-dm">-</span>');
    expect(out).toContain('<span class="ax-ln ax-add"><span class="ax-dm">+</span>');
  });
  it("console is a terminal session with prompts and error lines", () => {
    const out = html("```console\n$ ls\nfile\n! oops\n```");
    expect(out).toContain('class="code ax-code ax-term"');
    expect(out).toContain('<span class="ax-pr" aria-hidden="true">$ </span><span class="ax-cmd">ls</span>');
    expect(out).toContain('<span class="ax-out">file</span>');
    expect(out).toContain('<span class="ax-err">oops</span>');
    expect(out).toContain("<span>terminal</span>");
  });
  it("grid marks path cells, ends and walls", () => {
    const out = html("```grid\n#SO.E#\n```");
    expect(out).toContain('class="code ax-code ax-grid"');
    expect(out).toContain('<span class="ax-wall">#</span><span class="ax-cell ax-end">S</span><span class="ax-cell">O</span>.<span class="ax-cell ax-end">E</span>');
  });
  it("code is escaped", () => {
    expect(html("```text\n<b>&\n```")).toContain("&lt;b&gt;&amp;");
  });
});

describe("figures and media", () => {
  it('![alt](src "caption") is a numbered figure in the column', () => {
    const out = html('![a cat](/m/cat.webp "the caption")');
    expect(out).toContain('<figure class="ax-fig ax-img"><div class="ax-frame"><img src="/m/cat.webp" alt="a cat" decoding="async"></div>');
    expect(out).toContain('<figcaption class="ax-cap mono"><span class="ax-fig-n">fig. 1</span>the caption</figcaption></figure>');
    expect(out).not.toContain("<p>");
  });
  it("raw HTML and inline SVG pass through; an empty fig label numbers itself", () => {
    const out = html('<figure class="ax-fig"><svg viewBox="0 0 2 2"><circle r="1"/></svg>\n<figcaption><span class="ax-fig-n"></span>x</figcaption></figure>');
    expect(out).toContain('<svg viewBox="0 0 2 2"><circle r="1"/></svg>');
    expect(out).toContain('<span class="ax-fig-n">fig. 1</span>');
  });
  it("everything after the first · goes to the right of a summary", () => {
    expect(html("<details>\n<summary>a · b · c</summary>\n\nx\n\n</details>")).toContain('a<span class="ax-sum-meta">b · c</span>');
  });
  it("details get the article classes", () => {
    const out = html("<details>\n<summary>full · meta</summary>\n\nbody\n\n</details>");
    expect(out).toContain('<details class="ax-details">');
    expect(out).toContain('<summary class="mono"><span class="ax-plus" aria-hidden="true"></span>full<span class="ax-sum-meta">meta</span></summary>');
  });
});

describe("math", () => {
  it("$inline$ renders KaTeX inline", () => {
    const out = html("area $\\pi r^2$ here");
    expect(out).toContain('<span class="katex">');
    expect(out).not.toContain("katex-display");
  });
  it("$$display$$ renders a centred display block", () => {
    const out = html("$$\n\\frac{a}{b}\n$$");
    expect(out).toMatch(/^<div class="ax-math"[^>]*><span class="katex-display">/);
  });
  it("prices are not math", () => {
    expect(html("costs $5 and $6")).not.toContain("katex");
  });
});

describe("inline elements and lists", () => {
  it("==mark==", () => expect(html("a ==b== c")).toContain("<mark>b</mark>"));
  it("<kbd>", () => expect(html("press <kbd>Enter</kbd>")).toContain("<kbd>Enter</kbd>"));
  it("abbreviations", () => expect(html("Plain HTML.\n\n*[HTML]: HyperText Markup Language")).toContain('<abbr title="HyperText Markup Language">HTML</abbr>'));
  it("strikethrough is <del>", () => expect(html("~~x~~")).toContain("<del>x</del>"));
  it("definition lists", () => {
    const out = html("term\n: meaning");
    expect(out).toContain('<dl class="ax-dl"');
    expect(out).toContain("<dt>term</dt>");
    expect(out).toContain("<dd>meaning</dd>");
  });
  it("GFM tables scroll in their own box; numbers right-aligned; n/a dimmed", () => {
    const out = html("| a | n |\n| --- | ---: |\n| x | 1 |\n| y | n/a |");
    expect(out).toContain('<div class="hscroll ax-tablewrap" tabindex="0" role="region" aria-label="Table"');
    expect(out).toContain('<table class="ax-table">');
    expect(out).toContain('<th scope="col" class="ax-num">n</th>');
    expect(out).toContain('<td class="ax-num ax-na">n/a</td>');
  });
  it("task lists", () => {
    const out = html("- [x] done\n- [ ] open");
    expect(out).toContain('<ul class="ax-tasks"');
    expect(out).toContain('<input type="checkbox" checked disabled aria-label="done"> done');
    expect(out).toContain('<input type="checkbox" disabled aria-label="not done"> open');
  });
  it("plain lists get their classes", () => {
    expect(html("- a")).toContain('<ul class="ax-ul"');
    expect(html("1. a")).toContain('<ol class="ax-ol"');
  });
  it("--- is the glyph row", () => expect(html("a\n\n---\n\nb")).toContain('<hr class="ax-hr"'));
  it("external links get the arrow, internal links stay plain", () => {
    expect(html("[x](https://e.com)")).toContain('<a href="https://e.com" class="ax-ext" rel="noopener">x<svg viewBox="0 0 8 8" aria-hidden="true">');
    expect(html("[x](/articles)")).toContain('<a href="/articles" class="ax-in">x</a>');
  });
});

describe("headings", () => {
  it("get ids, a copy-link anchor, and h1 becomes h2", () => {
    const res = renderArticle("# Top\n\n## Part `two`\n\n### Step\n\n#### Small\n\n## Part two");
    expect(res.html).toContain('<h2 id="top">Top<button class="ax-anchor" type="button" aria-label="Copy link to this section">#</button></h2>');
    expect(res.html).toContain('<h3 id="step"');
    expect(res.html).toContain('<h4 id="small">Small</h4>');
    expect(res.headings.map(h => [h.level, h.id])).toEqual([[2, "top"], [2, "part-two"], [3, "step"], [4, "small"], [2, "part-two-2"]]);
  });
  it("the editor's renderer marks top-level blocks with their source line", () => {
    expect(r.render("a\n\nb").html).toBe('<p data-ln="0">a</p>\n<p data-ln="2">b</p>\n');
  });
  it("slugify", () => expect(slugify("Héllo, World!  Again")).toBe("hello-world-again"));
});

describe("renderArticle", () => {
  it("adds words and minutes and drops editor line markers", () => {
    const body = Array.from({ length: 660 }, (_, i) => `w${i}`).join(" ");
    const a = renderArticle(`## Head\n\n${body}\n\n\`\`\`bash\nnot counted words here\n\`\`\``);
    expect(a.words).toBe(661);
    expect(a.minutes).toBe(3);
    expect(a.html).not.toContain("data-ln");
    expect(a.headings[0].id).toBe("head");
  });
  it("at least one minute", () => expect(renderArticle("hi").minutes).toBe(1));
  it("countWords matches the editor", () => {
    expect(countWords("It's a **test** of `code`, see [link](/x).")).toBe(8);
    expect(countWords("")).toBe(0);
  });
});

describe("guide data", () => {
  it("every block belongs to a group and renders without error", () => {
    const groups = new Set(GROUPS.map(g => g[0]));
    for (const b of BLOCKS) {
      expect(groups.has(b.group)).toBe(true);
      expect(html(clean(b.snippet))).not.toContain("ed-err");
    }
    expect(SHORTCUTS.length).toBeGreaterThan(0);
    expect(LANGS).toContain("grid");
  });
  it("clean removes cursor markers", () => expect(clean("a{{c}}b{{/c}}")).toBe("ab"));
});
