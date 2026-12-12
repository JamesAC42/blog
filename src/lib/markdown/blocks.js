// one list feeds the slash menu, the toolbar and the markdown guide, so they never disagree.
// {{c}} marks where the cursor lands after inserting; {{/c}} ends a selected range.
export const GROUPS = [
  ["text", "text"],
  ["structure", "structure"],
  ["code", "code"],
  ["media", "figures and media"],
  ["notes", "notes"],
  ["data", "data and math"],
  ["special", "special blocks"],
];

export const BLOCKS = [
  // text
  { id: "bold", group: "text", name: "bold", when: "a word the sentence leans on. use sparingly.", snippet: "**{{c}}strong words{{/c}}**", keys: "mod-b" },
  { id: "italic", group: "text", name: "italic", when: "a term on first use, a title, a quiet stress.", snippet: "*{{c}}emphasis{{/c}}*", keys: "mod-i" },
  { id: "strike", group: "text", name: "strikethrough", when: "something you used to do or no longer believe.", snippet: "~~{{c}}pull, install, build, restart{{/c}}~~", keys: "mod-shift-x" },
  { id: "icode", group: "text", name: "inline code", when: "commands, flags, file names, identifiers.", snippet: "`{{c}}docker compose up -d{{/c}}`", keys: "mod-e" },
  { id: "link", group: "text", name: "link", when: "external links get a small arrow; relative links stay plain.", snippet: "[{{c}}sshd manual{{/c}}](https://man.openbsd.org/sshd.8)", keys: "mod-k" },
  { id: "mark", group: "text", name: "highlight", when: "the one sentence a skimmer should not miss.", snippet: "==the new SHA is only written after the check passes==" },
  { id: "kbd", group: "text", name: "keys", when: "keyboard input the reader should press.", snippet: "press <kbd>Enter</kbd>, then <kbd>~</kbd> <kbd>.</kbd>" },
  { id: "abbr", group: "text", name: "abbreviation", when: "define once at the bottom; every use gets a dotted underline and a tooltip.", snippet: "All the building happens in CI.\n\n*[CI]: continuous integration" },
  // structure
  { id: "h2", group: "structure", name: "section heading", when: "a new part of the post. shows in the outline with a copyable anchor.", snippet: "## {{c}}The server only pulls", block: true, slash: "h2 heading section" },
  { id: "h3", group: "structure", name: "subheading", when: "a step inside a section.", snippet: "### {{c}}The workflow", block: true, slash: "h3 heading sub" },
  { id: "ul", group: "structure", name: "bullet list", when: "things with no order. enter continues the list, tab nests it.", snippet: "- {{c}}port forwarding\n- agent and X11 forwarding\n  - nested item", block: true, slash: "list bullet ul" },
  { id: "ol", group: "structure", name: "numbered list", when: "steps that happen in order.", snippet: "1. {{c}}build both images\n2. open an SSH connection\n3. run the entry script", block: true, slash: "list numbered ordered ol" },
  { id: "task", group: "structure", name: "task list", when: "what is done and what is still open.", snippet: "- [x] forced command on the deploy key\n- [ ] {{c}}rotate the key on a schedule", block: true, slash: "todo checkbox task" },
  { id: "quote", group: "structure", name: "quote", when: "someone else's words, or a note to yourself. nest with >>.", snippet: "> {{c}}If a deploy goes red, read the app logs before re-running it.", block: true, slash: "blockquote quote" },
  { id: "pull", group: "structure", name: "pull quote", when: "one line from the post, set large to break up a long read.", snippet: "> [!QUOTE]\n> {{c}}The worst they could do is deploy a commit I had already built.", block: true, slash: "pull quote big" },
  { id: "rule", group: "structure", name: "glyph rule", when: "a change of subject bigger than a heading.", snippet: "---\n", block: true, slash: "hr divider rule separator" },
  // code
  { id: "code", group: "code", name: "code block", when: "a file or excerpt. add a title, highlighted lines and line numbers in the fence.", snippet: "```bash title=\"deploy-entry.sh\" {2} showLineNumbers\n{{c}}set -euo pipefail\nread -r action sha <<< \"${SSH_ORIGINAL_COMMAND:-}\"\n```", block: true, slash: "code fence snippet" },
  { id: "diff", group: "code", name: "diff", when: "what changed. lines start with + or -; the title's extension picks the highlighting.", snippet: "```diff title=\"deploy.yml\"\n   run: |\n-    ssh root@host \"git pull && npm ci\"\n+    ssh deploy@host \"deploy $GITHUB_SHA\"{{c}}\n```", block: true, slash: "diff change patch" },
  { id: "term", group: "code", name: "terminal session", when: "commands and what they printed. $ starts a command, ! marks an error line.", snippet: "```console title=\"laptop\"\n$ ssh deploy@host \"deploy 3c1e9a7\"\n! usage: deploy <sha> | rollback\n$ echo $?\n2{{c}}\n```", block: true, slash: "terminal console shell session" },
  { id: "langs", group: "code", name: "languages", when: "highlighted: bash, yaml, python, typescript, javascript, json. anything else stays plain.", snippet: "```yaml\non:\n  push:\n    branches: [main]\n```" },
  // media
  { id: "image", group: "media", name: "image with caption", when: "a screenshot or photo. the quoted text becomes the caption; figures number themselves.", snippet: "![{{c}}describe the image for someone who can't see it](img/hanbok.webp \"what the reader should notice\")", block: true, slash: "image figure picture photo" },
  { id: "html", group: "media", name: "custom figure (html, svg)", when: "diagrams and one-off widgets. raw html passes through; an empty fig. label numbers itself.", snippet: "<figure class=\"ax-fig\">\n<svg viewBox=\"0 0 200 24\" width=\"200\" height=\"24\"><circle cx=\"8\" cy=\"12\" r=\"4\" fill=\"var(--accent)\"/><path d=\"M14 12H190\" stroke=\"var(--muted)\"/></svg>\n<figcaption class=\"ax-cap mono\"><span class=\"ax-fig-n\"></span>{{c}}a custom diagram</figcaption>\n</figure>", block: true, slash: "html svg custom figure diagram" },
  // notes
  { id: "note", group: "notes", name: "callout: note", when: "context the reader may want but the story can skip.", snippet: "> [!NOTE]\n> {{c}}I use restrict instead of listing every option.", block: true, slash: "callout note info" },
  { id: "warning", group: "notes", name: "callout: warning", when: "something that can break or hurt. use rarely so it keeps its weight.", snippet: "> [!WARNING]\n> {{c}}The docker group is as good as root on that machine.", block: true, slash: "callout warning caution" },
  { id: "result", group: "notes", name: "callout: result", when: "the outcome, a number, what happened in the end.", snippet: "> [!RESULT]\n> {{c}}Deployed **41** times since the rebuild, rolled back twice.", block: true, slash: "callout result outcome" },
  { id: "label", group: "notes", name: "callout with a custom label", when: "any callout can carry its own label after the kind.", snippet: "> [!NOTE] heads up\n> {{c}}This only applies to OpenSSH 7.2 and later.", block: true, slash: "callout label custom" },
  { id: "fn", group: "notes", name: "footnote", when: "a source or an aside, collected at the end with a link back.", snippet: "the host key is pinned[^pin] rather than learned.\n\n[^pin]: {{c}}It comes from a repository variable, not ssh-keyscan.", block: true, slash: "footnote reference note" },
  { id: "sn", group: "notes", name: "sidenote", when: "a short aside that sits in the margin on wide screens and opens inline on small ones.", snippet: "When I rebuilt the server this fall,^[{{c}}The old one was compromised in October.] I wanted the key to be boring.", block: true, slash: "sidenote margin aside" },
  // data and math
  { id: "table", group: "data", name: "table", when: "comparisons. right-align a column with ---: for numbers; n/a dims itself.", snippet: "| request | what happens | exit |\n| --- | --- | ---: |\n| `deploy <sha>` | pull, start, health check | 0 |\n| `rollback` | previous tag | 0 |\n| login | refused | n/a |{{c}}", block: true, slash: "table grid rows" },
  { id: "imath", group: "data", name: "inline math", when: "a symbol or short formula inside a sentence.", snippet: "a classifier that outputs ${{c}}p_\\theta(y \\mid x)$ is trained on" },
  { id: "math", group: "data", name: "display math", when: "an equation on its own line.", snippet: "$$\n{{c}}\\mathcal{L}(\\theta) = -\\frac{1}{N}\\sum_{i=1}^{N} \\log p_\\theta(y_i \\mid x_i)\n$$", block: true, slash: "math equation latex katex formula" },
  { id: "dl", group: "data", name: "definition list", when: "terms and what they mean: options, flags, glossary.", snippet: "`restrict`\n: {{c}}Turn off forwarding, terminals and ~/.ssh/rc.\n\n`command=`\n: Run this program for every session with this key.", block: true, slash: "definition glossary dl terms" },
  // special
  { id: "details", group: "special", name: "details", when: "long material most readers can skip. text after · goes to the right.", snippet: "<details>\n<summary>full script · deploy-entry.sh</summary>\n\n{{c}}Anything in here is hidden until opened, **markdown** included.\n\n</details>", block: true, slash: "details collapse fold spoiler" },
  { id: "grid", group: "special", name: "puzzle grid", when: "advent of code maps. O cells are the path, S and E the ends, # walls. change them with cells=, ends=, wall=.", snippet: "```grid title=\"day 16, sample\"\n#######\n#S.O..#\n#.#O#.#\n#..OOE#\n#######{{c}}\n```", block: true, slash: "grid puzzle advent aoc map" },
];

export const SHORTCUTS = [
  ["mod-b", "bold"], ["mod-i", "italic"], ["mod-k", "link"], ["mod-shift-x", "strikethrough"], ["mod-e", "inline code"],
  ["mod-s", "save now"], ["mod-z", "undo"], ["mod-shift-z", "redo"], ["mod-f", "find and replace"],
  ["mod-shift-p", "cycle write, split, preview"], ["mod-/", "markdown guide"], ["mod-.", "focus mode"], ["esc", "leave focus mode, close menus"],
  ["/", "block menu at the start of a line"], ["enter", "continue a list, quote or task"], ["tab", "nest a list item"],
  ["paste a url", "over a selection makes a link"], ["drop an image", "uploads and inserts it"],
];

export const clean = s => s.replace(/\{\{\/?c\}\}/g, "");
