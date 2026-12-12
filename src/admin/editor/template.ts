/*
 * The editor's markup (the mockup's .ed-root block). mountEditor injects it into
 * the empty element the admin shell gives it; editor.ts fills it in.
 */
export const EDITOR_HTML = `<div class="ed-root" data-ed-view="split">
  <div class="ed-bar">
    <a class="ed-back" href="/admin/posts">← posts</a>
    <textarea class="ed-title" rows="1" aria-label="Post title" placeholder="untitled" spellcheck="true"></textarea>
    <div class="ed-bar-meta">
      <span class="ed-pubstate" data-s="draft">draft</span>
      <span class="ed-status" data-state="unsaved" role="status" aria-live="polite">new</span>
      <span class="ed-count">0 words</span>
    </div>
    <div class="ed-bar-acts">
      <div class="ed-views" role="group" aria-label="View" data-keys="mod-shift-p">
        <button type="button" data-v="write" aria-pressed="false">write</button><button type="button" data-v="split" aria-pressed="true">split</button><button type="button" data-v="preview" aria-pressed="false">preview</button>
      </div>
      <button type="button" class="ed-btn ed-focus-btn" aria-pressed="false" data-keys="mod-.">focus</button>
      <button type="button" class="ed-btn" data-drawer="guide" aria-expanded="false" data-keys="mod-/">guide</button>
      <button type="button" class="ed-btn" data-drawer="hist" aria-expanded="false">history</button>
      <button type="button" class="ed-btn ed-details-btn" aria-expanded="false" aria-controls="ed-details">details</button>
      <div class="ed-pub">
        <button type="button" class="ed-btn ed-primary ed-pub-main" aria-expanded="false" aria-haspopup="dialog">publish</button><button type="button" class="ed-btn ed-primary ed-pub-more" aria-expanded="false" aria-haspopup="dialog" aria-label="More publish options"><svg viewBox="0 0 8 8" aria-hidden="true"><path d="M1.5 3 4 5.5 6.5 3"/></svg></button>
        <div class="ed-pub-pop" role="dialog" aria-label="Publish" hidden>
          <p class="ed-lab ed-pub-sum">before it goes out</p>
          <ul class="ed-checks"></ul>
          <div class="ed-pub-acts">
            <button type="button" class="ed-btn ed-primary ed-pub-now" data-pub="now">publish now</button>
            <button type="button" class="ed-btn" data-pub="schedule">schedule</button>
            <button type="button" class="ed-btn" data-pub="draft">save as draft</button>
            <button type="button" class="ed-btn" data-pub="unpublish">unpublish</button>
          </div>
          <div class="ed-sched" hidden>
            <label class="ed-field"><span class="ed-lab">goes out at</span><input type="datetime-local"></label>
            <button type="button" class="ed-btn ed-primary" data-pub="sched-ok">schedule it</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="ed-tools" role="toolbar" aria-label="Insert">
    <button type="button" data-t="h2" title="section heading">h2</button>
    <button type="button" data-t="h3" title="subheading">h3</button>
    <span class="ed-sep" aria-hidden="true"></span>
    <button type="button" data-t="bold" title="bold" data-keys="mod-b"><b>b</b></button>
    <button type="button" data-t="italic" title="italic" data-keys="mod-i"><i>i</i></button>
    <button type="button" data-t="strike" title="strikethrough" data-keys="mod-shift-x"><s>s</s></button>
    <button type="button" data-t="icode" title="inline code" data-keys="mod-e">\`c\`</button>
    <button type="button" data-t="link" title="link" data-keys="mod-k">link</button>
    <span class="ed-sep" aria-hidden="true"></span>
    <button type="button" data-t="ul" title="bullet list">- list</button>
    <button type="button" data-t="ol" title="numbered list">1. list</button>
    <button type="button" data-t="task" title="task list">[ ] task</button>
    <button type="button" data-t="quote" title="quote">&gt; quote</button>
    <button type="button" data-t="note" title="callout">callout</button>
    <span class="ed-sep" aria-hidden="true"></span>
    <button type="button" data-t="code" title="code block">code</button>
    <button type="button" data-t="table" title="table">table</button>
    <button type="button" data-t="image" title="image from media">image</button>
    <button type="button" data-t="math" title="display math">math</button>
    <button type="button" data-t="fn" title="footnote">footnote</button>
    <button type="button" data-t="sn" title="sidenote">sidenote</button>
    <span class="ed-sep" aria-hidden="true"></span>
    <button type="button" data-t="slash" title="all blocks">/ more</button>
    <button type="button" data-t="find" title="find and replace" data-keys="mod-f">find</button>
  </div>

  <div class="ed-restore" role="status" hidden><span class="ed-restore-t">restored draft</span><button type="button" class="ed-btn" data-act="undo">undo</button><button type="button" class="ed-btn ed-x-s" data-act="ok" aria-label="Dismiss">ok</button></div>

  <div class="ed-main">
    <section class="ed-pane ed-src" aria-label="Markdown source">
      <div class="ed-cm"></div>
      <ul class="ed-uploads" aria-live="polite"></ul>
      <div class="ed-drop" aria-hidden="true"><span>drop to upload</span></div>
      <button type="button" class="ed-focus-exit">esc · leave focus</button>
    </section>
    <section class="ed-pane ed-pv" aria-label="Preview" tabindex="-1">
      <p class="ed-pv-lab">preview</p>
      <div class="post article ed-post">
        <header class="a-head ed-pv-head">
          <p class="meta mono muted ax-meta ed-pv-meta"></p>
          <h1 class="ed-pv-title"></h1>
          <ul class="ax-tags mono ed-pv-tags" aria-label="Tags"></ul>
        </header>
        <div class="a-body prose"></div>
      </div>
    </section>
    <aside class="ed-details" id="ed-details" aria-label="Post details">
      <div class="ed-d-head"><p class="ed-lab">details</p><button type="button" class="ed-btn ed-details-close" aria-label="Close details">close</button></div>
      <div class="ed-d-sec">
        <p class="ed-lab">outline</p>
        <ol class="ed-outline"></ol>
      </div>
      <div class="ed-d-sec">
        <label class="ed-field"><span class="ed-lab">slug <button type="button" class="ed-slug-reset">from title</button></span><input data-f="slug" spellcheck="false" autocomplete="off"></label>
        <label class="ed-field"><span class="ed-lab">category</span>
          <select data-f="category"><option value="">choose one</option></select>
        </label>
        <div class="ed-field"><label class="ed-lab" for="ed-tag-in">tags</label>
          <div class="ed-tagbox"><ul class="ed-tags"></ul><input id="ed-tag-in" data-f="tag" placeholder="add, enter" autocomplete="off" spellcheck="false" list="ed-tag-list"><datalist id="ed-tag-list"></datalist></div>
        </div>
        <div class="ed-row2">
          <label class="ed-field"><span class="ed-lab">date</span><input type="date" data-f="date"></label>
          <label class="ed-field"><span class="ed-lab">updated</span><input type="date" data-f="updated" readonly tabindex="-1"></label>
        </div>
        <label class="ed-field"><span class="ed-lab">excerpt <span class="ed-ex-count" data-over="0">0 / 160</span></span><textarea data-f="excerpt" rows="3"></textarea></label>
        <div class="ed-row2 ed-aoc">
          <label class="ed-field"><span class="ed-lab">aoc year</span><input data-f="aocYear" inputmode="numeric" maxlength="4"></label>
          <label class="ed-field"><span class="ed-lab">day</span><input data-f="aocDay" inputmode="numeric" maxlength="2" placeholder="1 to 25"></label>
        </div>
        <label class="ed-check"><input type="checkbox" data-f="home"><span class="ed-box" aria-hidden="true"></span><span>show on home</span></label>
      </div>
      <div class="ed-d-sec">
        <p class="ed-lab">in search results</p>
        <div class="ed-card"><p class="ed-card-url"></p><p class="ed-card-t"></p><p class="ed-card-d"></p></div>
      </div>
    </aside>
  </div>

  <div class="ed-slash" hidden><p class="ed-lab">blocks · ↑↓ enter</p><ul class="ed-slash-list" id="ed-slash-list" role="listbox" aria-label="Blocks"></ul></div>

  <aside class="ed-drawer ed-guide" aria-label="Markdown guide" tabindex="-1" hidden>
    <div class="ed-dr-head"><p class="ed-lab">markdown guide · every block the renderer knows</p><button type="button" class="ed-btn ed-x">close</button></div>
    <label class="ed-field ed-g-search"><span class="ed-lab">search</span><input class="ed-g-q" type="search" placeholder="callout, table, footnote…" autocomplete="off"></label>
    <div class="ed-dr-body"><div class="ed-g-list"></div><p class="ed-empty ed-g-none" hidden>nothing matches that.</p></div>
  </aside>

  <aside class="ed-drawer ed-hist" aria-label="Version history" tabindex="-1" hidden>
    <div class="ed-dr-head"><p class="ed-lab">history · last 50 versions</p><button type="button" class="ed-btn ed-x">close</button></div>
    <div class="ed-dr-body">
      <ol class="ed-h-list"></ol>
      <div class="ed-h-pv"></div>
    </div>
  </aside>

  <aside class="ed-drawer ed-media" aria-label="Media" tabindex="-1" hidden>
    <div class="ed-dr-head"><p class="ed-lab">media</p><button type="button" class="ed-btn ed-x">close</button></div>
    <div class="ed-dr-body">
      <label class="ed-btn ed-m-up">upload an image<input class="ed-m-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" multiple></label>
      <p class="ed-note">or drop or paste one into the text.</p>
      <ul class="ed-m-grid"></ul>
    </div>
  </aside>

  <p class="ed-toast" role="status" aria-live="polite" hidden></p>
  <p class="ed-fail" hidden>the editor didn't load. reload the page to try again.</p>
</div>`;
