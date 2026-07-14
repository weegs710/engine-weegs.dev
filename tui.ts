export {};

type NodeType = "static" | "file" | "folder" | "guestbook";

interface IndexEntry {
  slug: string;
  title: string;
  date: string;
}

interface GBEntry {
  id: string;
  name: string;
  message: string;
  website: string;
  timestamp: number;
  date: string;
}

interface TuiState {
  items: HTMLElement[];
  focused: number;
  open: boolean;
}

const state: TuiState = { items: [], focused: 0, open: false };
let isHomePage = false;

function getType(el: HTMLElement): NodeType {
  return (el.dataset["type"] as NodeType | undefined) ?? "static";
}

function rebuildItems(): void {
  state.items = Array.from(
    document.querySelectorAll<HTMLElement>(".tui-list .tui-item"),
  );
}

function init(): void {
  rebuildItems();
  isHomePage = !!document.querySelector('[data-page="home"]');

  if (!state.items.length) {
    if (isHomePage) void renderHome();
    return;
  }

  const output = document.getElementById("tui-output");
  if (output && !isHomePage) output.style.display = "none";

  setFocus(0);
  document.addEventListener("keydown", onKey);

  // event delegation handles dynamically inserted child items
  const list = document.querySelector<HTMLElement>(".tui-list");
  list?.addEventListener("click", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>(".tui-item");
    if (!item) return;
    const idx = state.items.indexOf(item);
    if (idx === -1) return;
    if (idx === state.focused && state.open && getType(item) !== "folder") {
      // closes output for touch devices that lack keyboard back-navigation
      back();
    } else {
      setFocus(idx);
      select();
    }
  });

  if (isHomePage) {
    void renderHome();
  } else {
    // preview first item: show content without locking j/k into scroll mode
    void previewFirst();
  }
}

async function previewFirst(): Promise<void> {
  const item = state.items[0];
  if (!item) return;
  const type = getType(item);
  const output = document.getElementById("tui-output");
  const hint = document.getElementById("tui-empty-hint");
  if (!output) return;

  if (type === "file") {
    const path = item.dataset["path"] ?? "";
    try {
      const res = await fetch(path, { cache: "no-store" });
      if (!res.ok) return;
      if (state.focused !== 0) return; // user navigated before fetch completed
      const md = await res.text();
      if (state.focused !== 0) return;
      if (hint) hint.style.display = "none";
      output.innerHTML = renderMarkdown(stripFrontmatter(md));
      output.style.display = "";
      termRender(output);
    } catch {
      // silent fail -- user can select explicitly
    }
  } else if (type === "static") {
    const contentId = item.dataset["content"];
    const tmpl = contentId
      ? (document.getElementById(contentId) as HTMLTemplateElement | null)
      : null;
    if (!tmpl) return;
    if (hint) hint.style.display = "none";
    output.innerHTML = "";
    output.appendChild(tmpl.content.cloneNode(true));
    output.style.display = "";
    termRender(output);
  }
  // guestbook: no auto-preview on load -- requires explicit selection
  // state.open stays false -- j/k continues to navigate the list
}

function onKey(e: KeyboardEvent): void {
  const target = e.target as HTMLElement;
  if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
  switch (e.key) {
    case "ArrowUp":
    case "k":
      e.preventDefault();
      // j/k scroll right pane when open, navigate list when closed
      if (state.open) scrollOutput(-60);
      else move(-1);
      break;
    case "ArrowDown":
    case "j":
      e.preventDefault();
      if (state.open) scrollOutput(60);
      else move(1);
      break;
    case "ArrowRight":
    case "l":
    case "Enter":
      e.preventDefault();
      select();
      break;
    case "ArrowLeft":
    case "h":
    case "Escape":
      e.preventDefault();
      back();
      break;
  }
}

function scrollOutput(delta: number): void {
  document
    .getElementById("tui-output")
    ?.scrollBy({ top: delta, behavior: "smooth" });
}

function move(delta: number): void {
  const next =
    (state.focused + delta + state.items.length) % state.items.length;
  setFocus(next);
  state.items[next].scrollIntoView({ block: "nearest" });
}

function setFocus(idx: number): void {
  state.items[state.focused]?.classList.remove("focused");
  state.focused = idx;
  state.items[idx]?.classList.add("focused");
}

function select(): void {
  const item = state.items[state.focused];
  if (!item) return;
  const type = getType(item);

  if (type === "folder") {
    void toggleFolder(item);
    return;
  }

  if (type === "file") {
    const path = item.dataset["path"] ?? "";
    const cmd = item.dataset["cmd"] ?? `open ${path}`;
    void openFile(path, cmd);
    return;
  }

  if (type === "guestbook") {
    const cmd = item.dataset["cmd"] ?? "http get /api/guestbook";
    void openGuestbook(cmd);
    return;
  }

  // static: legacy inline template behavior
  const contentId = item.dataset["content"];
  const tmpl = contentId
    ? (document.getElementById(contentId) as HTMLTemplateElement | null)
    : null;
  const output = document.getElementById("tui-output");
  if (!tmpl || !output) return;

  const cmdText = document.getElementById("tui-cmd-text");
  const cmdLine = document.getElementById("tui-cmd-line");
  const hint = document.getElementById("tui-empty-hint");

  if (cmdText) cmdText.textContent = item.dataset["cmd"] ?? contentId ?? "";
  if (cmdLine) cmdLine.style.visibility = "visible";
  if (hint) hint.style.display = "none";

  output.innerHTML = "";
  output.appendChild(tmpl.content.cloneNode(true));
  output.style.display = "";
  termRender(output);
  state.open = true;
}

async function openFile(path: string, cmd: string): Promise<void> {
  const output = document.getElementById("tui-output");
  if (!output) return;
  const cmdText = document.getElementById("tui-cmd-text");
  const cmdLine = document.getElementById("tui-cmd-line");
  const hint = document.getElementById("tui-empty-hint");

  if (cmdText) cmdText.textContent = cmd;
  if (cmdLine) cmdLine.style.visibility = "visible";
  if (hint) hint.style.display = "none";

  output.innerHTML = '<div class="md-loading">loading...</div>';
  output.style.display = "";
  state.open = true;

  try {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    if (path.endsWith(".nix")) {
      const filename = path.split("/").pop() ?? path;
      output.classList.add("nix-output");
      output.innerHTML = renderNix(filename, text);
    } else {
      output.classList.remove("nix-output");
      output.innerHTML = renderMarkdown(stripFrontmatter(text));
      termRender(output);
    }
  } catch {
    output.innerHTML = `<div class="md-error">error: failed to load ${escHtml(path)}</div>`;
  }
}

async function toggleFolder(item: HTMLElement): Promise<void> {
  const path = item.dataset["path"] ?? "";
  const expanded = item.dataset["expanded"] === "true";
  const arrow = item.querySelector<HTMLElement>(".folder-arrow");

  if (expanded) {
    // de-focus current item before removing it if it's a child of this folder
    state.items[state.focused]?.classList.remove("focused");

    Array.from(document.querySelectorAll<HTMLElement>("[data-parent]"))
      .filter((el) => el.dataset["parent"] === path)
      .forEach((el) => el.remove());

    item.dataset["expanded"] = "false";
    if (arrow) arrow.textContent = "+";

    rebuildItems();
    const folderIdx = state.items.indexOf(item);
    state.focused = folderIdx !== -1 ? folderIdx : 0;
    state.items[state.focused]?.classList.add("focused");

    if (state.open) back();
    return;
  }

  item.dataset["expanded"] = "true";
  if (arrow) arrow.textContent = "-";

  const loading = document.createElement("div");
  loading.className = "tui-item tui-item-child";
  loading.dataset["parent"] = path;
  loading.textContent = "  loading...";
  item.insertAdjacentElement("afterend", loading);
  rebuildItems();

  try {
    const res = await fetch(`${path}index.json`, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const entries = (await res.json()) as IndexEntry[];

    loading.remove();

    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "tui-item tui-item-child";
      empty.dataset["parent"] = path;
      empty.textContent = "  (empty)";
      item.insertAdjacentElement("afterend", empty);
    } else {
      let insertAfter: Element = item;
      for (const entry of entries) {
        const child = document.createElement("div");
        child.className = "tui-item tui-item-child";
        child.dataset["type"] = "file";
        child.dataset["parent"] = path;
        child.dataset["path"] = `${path}${entry.slug}`;
        child.dataset["cmd"] = `open ${path}${entry.slug}`;
        const date = entry.date
          ? `<span class="child-date">${escHtml(fmtDate(entry.date))}</span> `
          : "";
        child.innerHTML = `${date}${escHtml(entry.title)}`;
        insertAfter.insertAdjacentElement("afterend", child);
        insertAfter = child;
      }
    }
  } catch {
    loading.remove();
    const err = document.createElement("div");
    err.className = "tui-item tui-item-child";
    err.dataset["parent"] = path;
    err.textContent = "  error loading index";
    item.insertAdjacentElement("afterend", err);
  }

  rebuildItems();
  const folderIdx = state.items.indexOf(item);
  if (folderIdx !== -1 && folderIdx + 1 < state.items.length) {
    state.items[folderIdx]?.classList.remove("focused");
    state.focused = folderIdx + 1;
    state.items[state.focused]?.classList.add("focused");
  }
}

async function openGuestbook(cmd: string): Promise<void> {
  const output = document.getElementById("tui-output");
  if (!output) return;
  const cmdText = document.getElementById("tui-cmd-text");
  const cmdLine = document.getElementById("tui-cmd-line");
  const hint = document.getElementById("tui-empty-hint");

  if (cmdText) cmdText.textContent = cmd;
  if (cmdLine) cmdLine.style.visibility = "visible";
  if (hint) hint.style.display = "none";

  output.innerHTML = '<div class="md-loading tui-line">loading...</div>';
  output.style.display = "";
  state.open = true;

  try {
    const res = await fetch("/api/guestbook");
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { entries: GBEntry[] };
    output.innerHTML = renderGuestbook(data.entries);
    termRender(output);
    attachGuestbookForm(output);
  } catch {
    output.innerHTML = `<div class="md-error">error: failed to load guestbook</div>`;
  }
}

function renderGuestbook(entries: GBEntry[]): string {
  const tableHtml =
    entries.length === 0
      ? `<div class="md-p gb-empty tui-line">(no entries yet -- be the first)</div>`
      : `<table class="nu-table gb-table">
				<thead><tr>
					<th class="col-idx tui-line">#</th>
					<th class="tui-line">from</th>
					<th class="tui-line">message</th>
					<th class="tui-line">date</th>
				</tr></thead>
				<tbody>${entries
          .map((e, i) => {
            const fromCell = e.website
              ? `<a href="${escHtml(e.website)}" target="_blank" rel="noopener noreferrer">${escHtml(e.name)}</a>`
              : escHtml(e.name);
            return `<tr>
							<td class="col-idx tui-line">${i}</td>
							<td class="col-str gb-from tui-line">${fromCell}</td>
							<td class="col-msg tui-line">${escHtml(e.message)}</td>
							<td class="col-date tui-line">${escHtml(e.date)}</td>
						</tr>`;
          })
          .join("")}</tbody>
			</table>`;

  return `${tableHtml}
		<div class="gb-form-wrap tui-line">
			<div class="gb-form-header"><span class="p-arrow">❯</span> http post /api/guestbook $entry</div>
			<form id="gb-form" class="gb-form" autocomplete="off">
				<input type="text" name="hp" class="gb-hp" tabindex="-1" aria-hidden="true" />
				<div class="gb-field">
					<label class="gb-label">name</label>
					<input type="text" name="name" class="gb-input" maxlength="50" required placeholder="you" />
				</div>
				<div class="gb-field">
					<label class="gb-label">site</label>
					<input type="text" name="website" class="gb-input" maxlength="100" placeholder="optional" />
				</div>
				<div class="gb-field gb-field-msg">
					<label class="gb-label">msg</label>
					<textarea name="message" class="gb-input gb-textarea" maxlength="500" required placeholder="leave your mark..."></textarea>
				</div>
				<div class="gb-actions">
					<button type="submit" class="gb-btn">[ submit ]</button>
					<span class="gb-status" id="gb-status"></span>
				</div>
			</form>
		</div>`;
}

function attachGuestbookForm(container: HTMLElement): void {
  const form = container.querySelector<HTMLFormElement>("#gb-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = document.getElementById("gb-status");
    const btn = form.querySelector<HTMLButtonElement>(".gb-btn");
    const data = new FormData(form);

    if (btn) btn.textContent = "[ ... ]";
    if (status) status.textContent = "";

    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          message: data.get("message"),
          website: data.get("website"),
          hp: data.get("hp"),
        }),
      });
      const payload = (await res.json()) as { ok?: boolean; error?: string };

      if (!res.ok) {
        if (status) status.textContent = `error: ${payload.error ?? "unknown"}`;
        if (btn) btn.textContent = "[ submit ]";
        return;
      }

      // re-fetch and re-render full output with updated entries
      const listRes = await fetch("/api/guestbook");
      const listData = (await listRes.json()) as { entries: GBEntry[] };
      const output = document.getElementById("tui-output");
      if (!output) return;
      output.innerHTML = renderGuestbook(listData.entries);
      termRender(output);
      attachGuestbookForm(output);
    } catch {
      if (status) status.textContent = "error: network failure";
      if (btn) btn.textContent = "[ submit ]";
    }
  });
}

function back(): void {
  if (state.open) {
    state.open = false;
    if (isHomePage) {
      void renderHome();
      return;
    }
    const output = document.getElementById("tui-output");
    const hint = document.getElementById("tui-empty-hint");
    const cmdLine = document.getElementById("tui-cmd-line");
    if (output) {
      output.innerHTML = "";
      output.style.display = "none";
      output.classList.remove("nix-output");
    }
    if (hint) hint.style.display = "";
    if (cmdLine) cmdLine.style.visibility = "hidden";
    return;
  }

  // pane closed: if on a child item, collapse its parent folder
  const item = state.items[state.focused];
  if (!item?.dataset["parent"]) return;
  const parentPath = item.dataset["parent"];
  const parentItem = Array.from(
    document.querySelectorAll<HTMLElement>('.tui-item[data-type="folder"]'),
  ).find((el) => el.dataset["path"] === parentPath);
  if (parentItem) void toggleFolder(parentItem);
}

async function renderHome(): Promise<void> {
  const output = document.getElementById("tui-output");
  const hint = document.getElementById("tui-empty-hint");
  const cmdText = document.getElementById("tui-cmd-text");
  const cmdLine = document.getElementById("tui-cmd-line");
  if (!output) return;

  if (hint) hint.style.display = "none";
  if (cmdText) cmdText.textContent = "fastfetch";
  if (cmdLine) cmdLine.style.visibility = "visible";
  output.classList.remove("nix-output");
  output.style.display = "";
  output.innerHTML = buildHomeHtml(
    '<span class="md-loading">loading...</span>',
  );

  try {
    const idxRes = await fetch("content/news/index.json", {
      cache: "no-store",
    });
    if (!idxRes.ok) throw new Error(String(idxRes.status));
    const entries = (await idxRes.json()) as IndexEntry[];
    const latest = entries[0];
    if (!latest) {
      output.innerHTML = buildHomeHtml("");
      termRender(output);
      return;
    }
    const mdRes = await fetch(`content/news/${latest.slug}`, {
      cache: "no-store",
    });
    if (!mdRes.ok) throw new Error(String(mdRes.status));
    const md = await mdRes.text();
    output.innerHTML = buildHomeHtml(
      renderMarkdown(stripFrontmatter(md).trim()),
    );
    termRender(output);
  } catch {
    output.innerHTML = buildHomeHtml(
      '<span class="md-error">error: failed to load news</span>',
    );
  }
}

function buildHomeHtml(speechContent: string): string {
  return `<div class="home-layout">
  <div class="home-speech"><div class="home-speech-inner">${speechContent}</div></div>
  <div class="home-ff">
    <div class="home-avatar-wrap">
      <img class="home-avatar" src="pfp.webp" alt="avatar" />
      <img class="home-frame" src="pfp-frame.webp" alt="" aria-hidden="true" />
    </div>
    <div class="home-panel">
      <div class="ff-title">weegs<span class="ff-at">@</span>weegs.dev</div>
      <div class="ff-sep-line">──────────────────────</div>
      <div class="ff-map-row"><span class="ff-tree">├</span><a class="ff-site-link" href="gaming.html">gaming</a><span class="ff-comment">   # library of everything i play, played, and dropped</span></div>
      <div class="ff-map-row"><span class="ff-tree">└</span><a class="ff-site-link" href="stuff.html">my stuff</a><span class="ff-comment"> # projects, blog, rants, guestbook</span></div>
      <div class="ff-section-label">CONTACT</div>
      <div class="ff-map-row"><span class="ff-tree">├</span><span class="ff-label">github</span><a class="ff-contact-link" href="https://github.com/yourname" target="_blank" rel="noopener noreferrer">yourname</a></div>
      <div class="ff-map-row"><span class="ff-tree">├</span><span class="ff-label">codeberg</span><a class="ff-contact-link" href="https://codeberg.org/yourname" target="_blank" rel="noopener noreferrer">yourname</a></div>
      <div class="ff-map-row"><span class="ff-tree">├</span><span class="ff-label">discord</span><a class="ff-contact-link" href="https://discord.com/users/000000000000000000" target="_blank" rel="noopener noreferrer">yourname</a></div>
      <div class="ff-map-row"><span class="ff-tree">└</span><span class="ff-label">steam</span><a class="ff-contact-link" href="https://steamcommunity.com/id/yourname/" target="_blank" rel="noopener noreferrer">yourname</a></div>
    </div>
  </div>
</div>`;
}

function termRender(el: HTMLElement): void {
  Array.from(el.querySelectorAll<HTMLElement>(".tui-line")).forEach(
    (line, i) => {
      line.style.visibility = "hidden";
      setTimeout(() => {
        line.style.visibility = "visible";
      }, i * 22);
    },
  );
}

// ─── Markdown renderer ───

function stripFrontmatter(md: string): string {
  if (!md.startsWith("---")) return md;
  const end = md.indexOf("\n---", 3);
  if (end === -1) return md;
  return md.slice(end + 4).trimStart();
}

function fmtDate(raw: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return raw;
  return `${m[1]}/${m[2]}/${m[3]}`;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ─── Nix syntax highlighter ───

const NIX_KEYWORDS = new Set([
  "let",
  "in",
  "rec",
  "with",
  "inherit",
  "if",
  "then",
  "else",
  "assert",
  "import",
  "or",
]);
const NIX_NS = new Set(["lib", "pkgs", "config", "builtins", "options"]);
const NIX_BOOL = new Set(["true", "false"]);

function highlightNix(code: string): string {
  const out: string[] = [];
  let i = 0;
  const n = code.length;

  const span = (cls: string, text: string) => {
    const esc = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    out.push(`<span class="${cls}">${esc}</span>`);
  };
  const plain = (text: string) => {
    out.push(
      text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    );
  };

  while (i < n) {
    // line comment
    if (code[i] === "#") {
      const end = code.indexOf("\n", i);
      const text = end === -1 ? code.slice(i) : code.slice(i, end);
      span("nx-comment", text);
      i += text.length;
      continue;
    }

    // block comment
    if (code.slice(i, i + 2) === "/*") {
      const end = code.indexOf("*/", i + 2);
      const text = end === -1 ? code.slice(i) : code.slice(i, end + 2);
      span("nx-comment", text);
      i += text.length;
      continue;
    }

    // indented string ''...''
    if (code.slice(i, i + 2) === "''") {
      const end = code.indexOf("''", i + 2);
      const text = end === -1 ? code.slice(i) : code.slice(i, end + 2);
      span("nx-str", text);
      i += text.length;
      continue;
    }

    // double-quoted string with interpolation
    if (code[i] === '"') {
      let j = i + 1;
      let strBuf = '"';
      while (j < n && code[j] !== '"') {
        if (code[j] === "\\") {
          strBuf += code.slice(j, j + 2);
          j += 2;
          continue;
        }
        if (code.slice(j, j + 2) === "${") {
          if (strBuf) {
            span("nx-str", strBuf);
            strBuf = "";
          }
          let depth = 1;
          let k = j + 2;
          while (k < n && depth > 0) {
            if (code[k] === "{") depth++;
            else if (code[k] === "}") depth--;
            k++;
          }
          span("nx-interp", code.slice(j, k));
          j = k;
          continue;
        }
        strBuf += code[j];
        j++;
      }
      if (j < n) {
        strBuf += '"';
        j++;
      }
      if (strBuf) span("nx-str", strBuf);
      i = j;
      continue;
    }

    // angle-bracket path <nixpkgs>
    if (code[i] === "<" && i + 1 < n && /[a-zA-Z]/.test(code[i + 1])) {
      const end = code.indexOf(">", i + 1);
      if (end !== -1) {
        span("nx-path", code.slice(i, end + 1));
        i = end + 1;
        continue;
      }
    }

    // number
    if (/[0-9]/.test(code[i])) {
      let j = i;
      while (j < n && /[0-9]/.test(code[j])) j++;
      span("nx-num", code.slice(i, j));
      i = j;
      continue;
    }

    // identifier, keyword, namespace, boolean, null
    if (/[a-zA-Z_]/.test(code[i])) {
      let j = i;
      while (j < n && /[-a-zA-Z0-9_']/.test(code[j])) j++;
      const word = code.slice(i, j);
      if (NIX_BOOL.has(word)) span("nx-bool", word);
      else if (word === "null") span("nx-null", word);
      else if (NIX_KEYWORDS.has(word)) span("nx-kw", word);
      else if (NIX_NS.has(word)) span("nx-ns", word);
      else plain(word);
      i = j;
      continue;
    }

    // everything else: whitespace, operators, punctuation
    plain(code[i]);
    i++;
  }

  return out.join("");
}

function renderNix(filename: string, source: string): string {
  const highlighted = highlightNix(source);
  const lines = highlighted.split("\n");
  // drop trailing blank produced by a final newline
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const lineHtml = lines
    .map((line, idx) => {
      const code = line === "" ? "&nbsp;" : line;
      return `<div class="nix-line"><span class="nix-ln">${idx + 1}</span><span class="nix-code">${code}</span></div>`;
    })
    .join("");
  return `<div class="nix-view"><div class="nix-file-header">${escHtml(filename)}</div><div class="nix-body">${lineHtml}</div></div>`;
}

function inlineFmt(raw: string): string {
  return escHtml(raw)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, '<code class="md-code">$1</code>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}

const STATUS_TAGS = new Set([
  "wip",
  "active",
  "done",
  "deferred",
  "playing",
  "finished",
  "dropped",
  "paused",
  "todo",
  "archived",
]);

function cellClass(raw: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return "col-date";
  if (/^\d+(\.\d+)?$/.test(raw)) return "col-num";
  if (raw.includes("/") && !raw.includes(" ")) return "col-path";
  return "col-str";
}

function fmtCell(raw: string): string {
  const lower = raw.toLowerCase();
  if (STATUS_TAGS.has(lower))
    return `<span class="tag tag-${lower}">${escHtml(raw)}</span>`;
  return inlineFmt(raw);
}

function parseTableRow(line: string): string[] {
  return line
    .split("|")
    .slice(1, -1)
    .map((c) => c.trim());
}

function renderTable(headers: string[], rows: string[][]): string {
  const ths =
    `<th class="col-idx tui-line">#</th>` +
    headers.map((h) => `<th class="tui-line">${inlineFmt(h)}</th>`).join("");
  const trs = rows
    .map(
      (row, i) =>
        `<tr><td class="col-idx tui-line">${i}</td>${row
          .map(
            (cell) =>
              `<td class="${cellClass(cell)} tui-line">${fmtCell(cell)}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("");
  return `<table class="nu-table">\n<thead><tr>${ths}</tr></thead>\n<tbody>${trs}</tbody>\n</table>`;
}

function renderMarkdown(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let inCode = false;
  let codeLang = "";
  let codeLines: string[] = [];
  let tableHeaders: string[] | null = null;
  let tableRows: string[][] = [];

  const isSep = (l: string) => /^\|[\s\-|:]+\|$/.test(l);

  const flushTable = () => {
    if (tableHeaders !== null) {
      out.push(renderTable(tableHeaders, tableRows));
      tableHeaders = null;
      tableRows = [];
    }
  };

  for (const line of lines) {
    if (line.startsWith("```")) {
      flushTable();
      if (inCode) {
        const escaped = codeLines.map(escHtml).join("\n");
        const langLabel = codeLang
          ? `<div class="code-lang">${escHtml(codeLang)}</div>`
          : "";
        out.push(
          `<div class="md-codeblock tui-line">${langLabel}<pre class="code-pre">${escaped}</pre></div>`,
        );
        inCode = false;
        codeLines = [];
        codeLang = "";
      } else {
        inCode = true;
        codeLang = line.slice(3).trim();
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (line.startsWith("|")) {
      if (isSep(line)) continue;
      if (tableHeaders === null) {
        tableHeaders = parseTableRow(line);
      } else {
        tableRows.push(parseTableRow(line));
      }
      continue;
    } else {
      flushTable();
    }

    if (line.startsWith("# ")) {
      out.push(
        `<div class="md-h1 tui-line"><span class="md-hash"># </span>${inlineFmt(line.slice(2))}</div>`,
      );
    } else if (line.startsWith("## ")) {
      out.push(
        `<div class="md-h2 tui-line"><span class="md-hash">## </span>${inlineFmt(line.slice(3))}</div>`,
      );
    } else if (line.startsWith("### ")) {
      out.push(
        `<div class="md-h3 tui-line"><span class="md-hash">### </span>${inlineFmt(line.slice(4))}</div>`,
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      out.push(
        `<div class="md-li tui-line"><span class="md-bullet">•</span> ${inlineFmt(line.slice(2))}</div>`,
      );
    } else if (line.startsWith("  - ") || line.startsWith("  * ")) {
      out.push(
        `<div class="md-li md-li-nested tui-line"><span class="md-bullet">•</span> ${inlineFmt(line.slice(4))}</div>`,
      );
    } else if (line.trim() === "") {
      out.push('<div class="md-spacer"></div>');
    } else if (/^---+$/.test(line.trim())) {
      out.push('<hr class="md-hr tui-line" />');
    } else {
      out.push(`<div class="md-p tui-line">${inlineFmt(line)}</div>`);
    }
  }

  flushTable();
  return out.join("\n");
}

document.addEventListener("DOMContentLoaded", init);
