// Record the README's demo GIFs from a running Obsidian (CLAUDE.md "Testing in real Obsidian"):
// node dev/demo.mjs <name…|all>  → docs/<name>.gif. Each GIF is a storyboard: one screenshot per step, cropped to the
// demo note's pane (no file tree, no vault name), with a drawn pointer and a key caption (CDP shots show no mouse).
import fs from "fs"; import os from "os"; import path from "path"; import { execFileSync } from "child_process";
const list = await (await fetch("http://localhost:9333/json/list")).json();
const ws = new WebSocket(list.find((p) => p.type === "page" && p.url.includes("index.html")).webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (body, ...args) => {
  const r = await send("Runtime.evaluate", { expression: `(async (...a) => { ${body} })(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "eval failed");
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 820, H = 560;                                     // CSS px of the emulated window; shots are 2x, GIF is W wide

// --- page helpers, installed once ---------------------------------------------------------------------------------
await js(`
  const d = (window.chalkDemo ??= { notes: [], out: [] });
  d.style ??= document.head.appendChild(Object.assign(document.createElement("style"), { textContent: \`
    .cm-cursorLayer, .cm-cursor { animation: none !important; }
    #demo-ptr { position: fixed; z-index: 99999; pointer-events: none; width: 22px; height: 22px; }
    #demo-ptr .badge { position: absolute; left: 18px; top: 16px; font-family: var(--font-interface); font-size: 12px; font-weight: 600; color: #fff; background: #7048e8;
      border-radius: 5px; padding: 1px 5px; white-space: nowrap; }
    body.demo-nofm .metadata-container, .notice-container, .excalidraw .welcome-screen-center, .view-header-title-container { display: none !important; }
    #demo-cap { position: fixed; z-index: 99999; pointer-events: none; font-family: var(--font-interface); font-size: 15px; font-weight: 600; color: #fff;
      background: rgba(30,30,30,.85); border-radius: 8px; padding: 5px 12px; transform: translateX(-50%); white-space: nowrap; }\` }));
  d.ptr = (x, y, badge) => { document.getElementById("demo-ptr")?.remove(); if (x == null) return;
    const p = document.body.appendChild(Object.assign(document.createElement("div"), { id: "demo-ptr" }));
    p.innerHTML = '<svg viewBox="0 0 22 22" width="22" height="22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10 13 L16 13 Z" fill="#111" stroke="#fff" stroke-width="1.4"/></svg>'
      + (badge ? '<span class="badge">' + badge + '</span>' : "");
    Object.assign(p.style, { left: x - 3 + "px", top: y - 2 + "px" }); };
  d.cap = (text, r) => { document.getElementById("demo-cap")?.remove(); if (!text) return;
    const c = document.body.appendChild(Object.assign(document.createElement("div"), { id: "demo-cap", textContent: text }));
    Object.assign(c.style, { left: r.x + r.width / 2 + "px", top: r.y + 5 + "px" }); };   // in the view header, never over the note
  d.layout ??= app.workspace.getLayout(); d.zoom ??= require("electron").webFrame.getZoomFactor();
  require("electron").webFrame.setZoomFactor(1);             // Roy's window is zoomed: CSS px must equal screenshot px
  return true;`);
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
await js(`app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse();`);

let frames = [], clip = null, tmp;
const pane = () => js(`const r = document.querySelector(".workspace-leaf.mod-active .workspace-leaf-content").getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };`);
// open a throwaway note in a new tab, Live Preview, cursor at the "|" in text (removed)
async function note(name, text, { source = false, h = 330, fm = false } = {}) {
  await js(`document.body.toggleClass("demo-nofm", !a[0])`, fm);       // front matter hidden unless the demo is about it
  await js(`const [name, text, source] = a; const at = text.indexOf("|"), body = text.replace("|", "");
    const old = app.vault.getAbstractFileByPath(name); if (old) await app.vault.delete(old);
    const f = await app.vault.create(name, body); chalkDemo.notes.push(name);
    const leaf = app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: "markdown", state: { file: name, mode: "source", source }, active: true });
    app.workspace.setActiveLeaf(leaf, { focus: true });
    const ed = leaf.view.editor; ed.focus(); if (at >= 0) ed.setCursor(ed.offsetToPos(at));`, name, text, source);
  await sleep(900); clip = await pane(); clip.height = Math.min(clip.height, h);
}
const cap = (text) => js(`chalkDemo.cap(a[0], a[1])`, text, clip);
const ptr = (p, badge) => js(`chalkDemo.ptr(a[0], a[1], a[2])`, p?.x, p?.y, badge);
async function shot(ms = 1200) {
  await sleep(250);
  const r = await send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
  const f = path.join(tmp, `${String(frames.length).padStart(3, "0")}.png`);
  fs.writeFileSync(f, Buffer.from(r.result.data, "base64")); frames.push([f, ms]);
}
const mouse = (type, p, mods = 0, extra = {}) => send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", modifiers: mods, ...extra });
async function click(p, { alt = false, n = 1 } = {}) {
  await mouse("mouseMoved", p);
  for (let c = 1; c <= n; c++) { await mouse("mousePressed", p, alt ? 1 : 0, { clickCount: c }); await mouse("mouseReleased", p, alt ? 1 : 0, { clickCount: c }); }
  await sleep(300);
}
async function drag(a, b, { alt = false } = {}) {
  const m = alt ? 1 : 0; await mouse("mouseMoved", a); await mouse("mousePressed", a, m, { clickCount: 1 });
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", { x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }, m, { buttons: 1 });
  await mouse("mouseReleased", b, m, { clickCount: 1 }); await sleep(300);
}
async function type(text) {
  for (const ch of text) for (const t of ["rawKeyDown", "char", "keyUp"]) await send("Input.dispatchKeyEvent", { type: t, key: ch, text: t === "char" ? ch : undefined });
  await sleep(200);
}
async function key(k, { code = k, mods = 0, keyCode } = {}) {
  const base = { key: k, code, modifiers: mods, windowsVirtualKeyCode: keyCode };
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
  if (k.length === 1) await send("Input.dispatchKeyEvent", { type: "char", ...base, text: k });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base }); await sleep(300);
}
const enter = () => key("Enter", { keyCode: 13 });
// screen point of a substring in the active note (n-th match, offset into it)
const at = (s, off = Math.floor(s.length / 2), n = 0) => js(`const ed = app.workspace.activeEditor.editor, t = ed.getValue();
  let i = -1; for (let k = 0; k <= a[2]; k++) i = t.indexOf(a[0], i + 1); if (i < 0) throw new Error("not found: " + a[0]);
  const c = ed.cm.coordsAtPos(i + a[1]); return { x: c.left + 1, y: (c.top + c.bottom) / 2 };`, s, off, n);
// screen point of a rendered MathJax node by its data-latex
const glyph = (latex, n = 0) => js(`const e = [...document.querySelectorAll(".workspace-leaf.mod-active [data-latex]")].filter((e) => e.dataset.latex === a[0])[a[1]];
  if (!e) throw new Error("no glyph " + a[0]); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`, latex, n);
const cmd = (id) => js(`app.commands.executeCommandById(a[0])`, id);

function gif(name) {
  const args = frames.flatMap(([f, ms]) => ["-delay", String(Math.round(ms / 10)), f]);
  fs.mkdirSync("docs", { recursive: true });
  execFileSync("magick", [...args, "-resize", `${W}x`, "-loop", "0", "-layers", "Optimize", `docs/${name}.gif`]);
  console.log(`docs/${name}.gif`, frames.length, "frames", Math.round(fs.statSync(`docs/${name}.gif`).size / 1024), "KB");
}

// select a substring of the active note
const sel = (s) => js(`const ed = app.workspace.activeEditor.editor, i = ed.getValue().indexOf(a[0]);
  ed.setSelection(ed.offsetToPos(i), ed.offsetToPos(i + a[0].length));`, s);
const put = (text) => js(`app.workspace.activeEditor.editor.replaceSelection(a[0])`, text);
const cursorAfter = (s) => js(`const ed = app.workspace.activeEditor.editor, i = ed.getValue().indexOf(a[0]); ed.setCursor(ed.offsetToPos(i + a[0].length));`, s);
// ⌘P, type, show the match, Enter
async function palette(query, label = query) {
  await cmd("command-palette:open"); await sleep(400); await type(query); await cap("⌘P  " + label); await shot(1400); await enter(); await cap(null);
}
// export via Chalk (no Preview window: openPath stubbed), wait for the file
async function exported(command, rel) {
  await js(`const sh = require("electron").shell; chalkDemo.open ??= sh.openPath; sh.openPath = async () => "";
    chalkDemo.out.push(a[0]); const t = Date.now(); app.commands.executeCommandById(a[1]);
    for (let i = 0; i < 120; i++) { await new Promise((r) => setTimeout(r, 500));
      const st = await app.vault.adapter.stat(a[0]); if (st && st.mtime >= t) return; }
    throw new Error("no export: " + a[0]);`, rel, command);
  await sleep(500);
  return path.join(await js(`return app.vault.adapter.basePath`), rel);
}
// a frame showing PDF pages ([file, page] pairs), tiled, sized like the screenshots, with a title on top
function pdfFrame(title, pages, cols, ms = 3500, top) {   // top: keep only the top N px of each page (at 150 dpi), margins trimmed
  const pngs = pages.map(([f, pg], i) => { const o = path.join(tmp, `pdf${i}`);
    execFileSync("pdftoppm", ["-png", "-r", "150", "-f", String(pg), "-l", String(pg), "-singlefile", ...(top ? ["-H", String(top)] : []), f, o]);
    if (top) execFileSync("magick", [o + ".png", "-trim", "+repage", "-bordercolor", "white", "-border", "30", o + ".png"]);
    return o + ".png"; });
  const f = path.join(tmp, `${String(frames.length).padStart(3, "0")}.png`), size = `${clip.width * 2}x${clip.height * 2 - 90}`;
  execFileSync("magick", ["montage", ...pngs, "-tile", `${cols}x`, "-geometry", "+16+16", "-background", "#262626", f]);
  execFileSync("magick", [f, "-resize", size, "-background", "#262626", "-gravity", "center", "-extent", size,
    "-gravity", "north", "-splice", "0x90", "-fill", "white", "-font", "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "-pointsize", "40", "-annotate", "+0+24", title, f]);
  frames.push([f, ms]);
}
// files Obsidian makes during a demo (renamed Untitled notes, new drawings) → deleted at the end
const track = (re) => js(`chalkDemo.off?.(); const re = new RegExp(a[0]);
  const on = (f, old) => { if (re.test(old ?? f.path)) chalkDemo.notes.push(f.path); };
  const r1 = app.vault.on("create", on), r2 = app.vault.on("rename", on);
  chalkDemo.off = () => { app.vault.offref(r1); app.vault.offref(r2); };`, re.source);

// --- the demos ----------------------------------------------------------------------------------------------------
const demos = {
  async "pick-rendered"() {
    await note("Chalk demo.md", "Utility:\n\n$$U(x,y) = x^\\alpha y^{1-\\alpha}$$\n\nMarginal utility: $\\frac{\\partial U}{\\partial x} = |$\n", { h: 300 });
    await cap("cursor where the term goes"); await shot(1600);
    const p = await glyph("x^\\alpha"); await ptr(p, "⌥"); await cap("⌥ + click a rendered term"); await shot(1200);
    await click(p, { alt: true }); await shot(1600);
    const q = await glyph("y^{1-\\alpha}"); await ptr(q, "⌥"); await shot(1000);
    await click(q, { alt: true }); await cap("inserted at the cursor"); await shot(2400);
  },
  async "pick-raw"() {
    await note("Chalk demo.md", "$$\n\\begin{aligned}\nU &= x^\\alpha y^{1-\\alpha} \\\\\n&= |\n\\end{aligned}\n$$\n", { h: 360 });
    await cap("raw LaTeX: the equation you're editing"); await shot(1600);
    const p = await at("x^\\alpha", 0); await ptr(p, "⌥"); await cap("⌥ + click a term"); await shot(1200);
    await click(p, { alt: true }); await shot(1400);
    const a = await at("y^{1-\\alpha}", 0), b = await at("y^{1-\\alpha}", 12);
    await ptr(a, "⌥"); await cap("⌥ + drag any span"); await shot(900);
    await drag(a, b, { alt: true }); await ptr(b, "⌥"); await shot(2400);
  },
  async derivation() {
    await note("Chalk demo.md", "---\nchalk: notes\n---\n$$(a+b)^2 = (a+b)(a+b)|$$\n", { h: 330 });
    await cap("Enter at the end of a $$ block"); await shot(1600);
    await enter(); await cap("→ aligned, new row starts with &"); await shot(1600);
    await type(" = a^2 + ab + ba + b^2"); await shot(1200);
    await enter(); await type(" = a^2 + 2ab + b^2"); await cap("Enter, next step"); await shot(1400);
    await enter(); await cap("Enter on the empty row ends it"); await shot(1200);
    await enter(); await cap("rows lined up at =, one number"); await shot(2800);
  },
  async merge() {
    await note("Chalk demo.md", "---\nchalk: notes\n---\n$$\\pi(q) = pq - cq^2$$\n\n$$\\pi'(q) = p - 2cq = 0$$\n\n$$q^* = \\frac{p}{2c}$$\n\nText|\n", { h: 360 });
    await cap("three separate $$ blocks"); await shot(1800);
    await cursorAfter("pq - cq^2"); await palette("merge", "Merge into one derivation");
    await cursorAfter("Text"); await cap("one aligned block"); await shot(2800);
  },
  async hebrew() {
    await note("Chalk demo.md", "כאשר $0 < \\alpha < 1|$ הביקוש ל-$x$ יורד במחיר:\n\n$$\\text{ביקוש}_x = \\frac{\\alpha I}{p_x}$$\n\nסוף\n", { h: 260 });
    await cap("source stays left-to-right"); await shot(2200);
    await cursorAfter("סוף"); await cap("rendered too, and \\text{עברית} reads right"); await shot(2800);
  },
  async recitation() {
    await note("Chalk demo.md", "---\nlang: en\n---\n|", { h: 470, fm: true });   // recitation is Hebrew unless lang: en
    await palette("preset", "Set note preset → recitation"); await sleep(300); await type("rec"); await enter(); await sleep(500);
    await js(`const f = app.workspace.getActiveFile(); await app.fileManager.processFrontMatter(f, (fm) => { fm.course = "Microeconomics"; fm.recitation = 3; });
      const ed = app.workspace.activeEditor.editor; ed.focus(); ed.setCursor(ed.lastLine(), 0);`);
    await sleep(400); await cap("front matter added"); await shot(1400); await js(`document.body.addClass("demo-nofm")`);
    await type("----"); await enter(); await enter(); await cap("---- starts a question"); await shot(1400);
    await js(`chalkDemo.notes.push("chalk-demo-q1.png"); const old = app.vault.getAbstractFileByPath("chalk-demo-q1.png"); if (old) await app.vault.delete(old);
      await app.vault.createBinary("chalk-demo-q1.png", new Uint8Array(a[0]).buffer);`, [...fs.readFileSync("dev/question.png")]);
    await put("![[chalk-demo-q1.png]]"); await sleep(800); await cap("paste a screenshot → Solution: added"); await shot(2000);
    await put("Maximize utility subject to the budget constraint:\n$$x^* = \\frac{\\alpha I}{p_x}$$\n");
    await js(`const ed = app.workspace.activeEditor.editor; ed.setCursor(ed.lastLine(), 0);`); await sleep(600);
    await cap("solution lines tinted, live math, (1)"); await shot(2400);
    const a = await exported("chalk:export-pdf", "Chalk demo.pdf"), b = await exported("chalk:export-pdf-questions", "Chalk demo - questions.pdf");
    await cap(null); pdfFrame("Export PDF", [[a, 1]], 1, 3000, 820); pdfFrame("Export PDF without solutions", [[b, 1]], 1, 3000, 820);
  },
  async snippets() {
    await note("Chalk demo.md", "$$\\frac{\\partial U}{\\partial x}$$\n\nMarginal utility: $MU_x = $\n", { h: 420 });
    await sel("\\frac{\\partial U}{\\partial x}"); await sleep(300); await cap("select LaTeX"); await shot(1200);
    await js(`chalkDemo.snip = await app.plugins.plugins.chalk.snippetPath()`);
    await palette("save sel", "Save selection as snippet"); await sleep(400);
    await js(`const i = document.querySelector(".modal-container .modal input[type=text]"); i.value = ";dU"; i.dispatchEvent(new Event("input"));`);
    await cap("pick a trigger"); await shot(2000);
    await js(`[...document.querySelectorAll(".modal-container button")].find((b) => b.textContent === "Save").click();`); await sleep(500);
    await palette("chalk snippets", "Snippets"); await sleep(600); await cap("search, edit, delete"); await shot(2200);
    await key("Escape"); await sleep(4000);                  // Latex Suite reloads the file ~3 s after a change
    await cursorAfter("MU_x = "); await cap("type ;dU in math"); await type(";dU"); await sleep(400); await shot(2600);
  },
  async "date-name"() {
    await note("Chalk demo.md", "|", { h: 200 }); await track(/(^|\/)Untitled( \d+)?\.md$/);
    await palette("create new note", "New note"); await sleep(1200); clip = { ...(await pane()), height: 200 };
    await cap("named by today's date: DD-MM-YY, then _2, _3"); await shot(3000);
  },
  async slides() {
    await note("Chalk slides demo.md", "---\nchalk: slides\ntitle: Trade and wages\nauthor: A. Researcher\ndate: 2026\n---\n# Motivation\n\n## The question\n- Do export booms raise wages at home?\n\n. . .\n\n- Two sectors, one mobile factor\n\n## The model\n$$w = p_A F_L(L_A) = p_M G_L(L_M)$$\n|", { h: 470, fm: true });
    await cap("## = slide, . . . = pause"); await shot(2200);
    await palette("export pdf", "Export PDF");
    const f = await exported("chalk:export-pdf", "Chalk slides demo slides/Chalk slides demo.pdf");
    await cap(null); pdfFrame("beamer PDF (and its .tex)", [[f, 1], [f, 2], [f, 4], [f, 5]], 2, 4000);
  },
  async excalidraw() {
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: 700, deviceScaleFactor: 2, mobile: false });   // room for 360 px axes
    await track(/\.excalidraw\.md$/); await cmd("obsidian-excalidraw-plugin:excalidraw-autocreate-newtab"); await sleep(2500);
    clip = await pane();
    const strip = (sel) => js(`const r = document.querySelector(".workspace-leaf.mod-active .chalk-strip " + a[0]).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`, sel);
    await cap("Chalk's strip: colours, line styles, axes"); await shot(1800);
    const ax = await strip("[data-arm=axes]"); await ptr(ax); await click(ax); await cap("axes: click the origin"); await shot(1200);
    const o = { x: clip.x + 230, y: clip.y + clip.height - 110 }; await ptr(o); await click(o); await sleep(800);
    await ptr(null); await type("p"); await cap("label the axes: p, Enter"); await shot(1400);
    await enter(); await sleep(1200); await type("q"); await cap("q, Enter"); await shot(1200); await enter(); await sleep(1500); await shot(1000);
    const red = await strip('[data-ink="#e03131"]'); await ptr(red); await click(red);
    const da = await strip("[data-dash=dashed]"); await ptr(da); await click(da); await cap("red, dashed"); await shot(1200);
    await js(`app.workspace.activeLeaf.view.excalidrawAPI.setActiveTool({ type: "line" })`); const s = { x: o.x + 40, y: o.y - 300 }, e = { x: o.x + 340, y: o.y - 30 };
    await drag(s, e); await key("Escape"); await ptr(e); await cap("draw a line"); await shot(1200);
    const t = { x: e.x + 10, y: e.y - 40 }; await key("t", { code: "KeyT" }); await ptr(t, "T"); await click(t); await sleep(600);
    await ptr(null); await type("D_1"); await cap("T + click: a LaTeX label"); await shot(1400);
    await enter(); await sleep(1800); await cap("in the current colour"); await shot(2400);
    await key("k", { code: "KeyK" }); const l0 = { x: o.x + 60, y: o.y - 120 };
    await mouse("mouseMoved", l0); await mouse("mousePressed", l0, 0, { clickCount: 1 });
    for (let i = 1; i <= 12; i++) await mouse("mouseMoved", { x: l0.x + i * 18, y: l0.y + 30 * Math.sin(i / 2) }, 0, { buttons: 1 });
    await ptr({ x: l0.x + 216, y: l0.y + 30 * Math.sin(6) }); await cap("K: laser pointer"); await shot(1800);
    await mouse("mouseReleased", l0, 0, { clickCount: 1 }); await key("v", { code: "KeyV" });
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  },
};

const names = process.argv.slice(2);
try {
  for (const n of names[0] === "all" ? Object.keys(demos) : names) {
    frames = []; tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chalk-gif-"));
    await demos[n](); await ptr(null); await cap(null); gif(n);
  }
} finally {
  await js(`for (const n of chalkDemo.notes) { const f = app.vault.getAbstractFileByPath(n); if (f) await app.vault.delete(f); }
    chalkDemo.off?.(); if (chalkDemo.open) require("electron").shell.openPath = chalkDemo.open;
    const c = app.plugins.plugins.chalk, d = (await c.loadData()) || {}, mine = (p) => /^Chalk (slides )?demo/.test(p);
    for (const o of chalkDemo.out) { const top = o.split("/")[0];       // a PDF, or a slides folder
      if (await app.vault.adapter.exists(top)) o.includes("/") ? await app.vault.adapter.rmdir(top, true) : await app.vault.adapter.remove(top); }
    d.exported = (d.exported || []).filter((p) => !mine(p)); for (const k of Object.keys(d.texHash || {})) if (mine(k)) delete d.texHash[k];
    await c.saveData(d);
    if (chalkDemo.snip) await c.writeSnippets(chalkDemo.snip, (l) => l.filter((s) => s.trigger !== ";dU"));
    chalkDemo.ptr(); chalkDemo.cap(); document.body.removeClass("demo-nofm");
    document.head.querySelectorAll("style").forEach((s) => s.textContent.includes("#demo-ptr") && s.remove()); await app.workspace.changeLayout(chalkDemo.layout);
    require("electron").webFrame.setZoomFactor(chalkDemo.zoom); delete window.chalkDemo;`);
  await send("Emulation.clearDeviceMetricsOverride"); ws.close();
}
