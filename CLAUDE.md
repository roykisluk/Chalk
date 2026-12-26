# Chalk — Obsidian plugin (formerly MathPick)

Math-o-mir-style term picking for Roy's Obsidian vault (iCloud, `iCloud~md~obsidian/Documents`).
- **Option+drag** over raw text → the dragged span is inserted.
- **Option+click (v0.9)** raw or rendered → the *item* under the click (`itemSpan` raw, `renderedItem` rendered, both
  through `itemRun`): the run between `+ − = , ;` at its level; a fraction part → all of it, the bar → the fraction;
  `=` → its right side to the next relation; `+`/`−` → the signed item; a bracket, `\left`, `√` → its group; a blank spot
  → the whole equation (outer `{…}` stripped). **Option+Cmd+click** → the old single symbol (`termSpan`/`termNode`).
  Holding Option draws a box (`.chalk-pick`) around what a click would take; hover and click both call `pickAt`.
- **Hebrew/RTL notes:** math stays left-to-right — in the source (CM6 bidi isolates) and rendered (`styles.css` +
  MathJax `mtextInheritFont`, so `\text{מחיר}` isn't letter-reversed).
- **Derivations (v0.3):** Enter at the end of a `$$` block's last row wraps it in `aligned` (first time), puts `&` before
  each row's first depth-0 relation and opens a new row pre-filled with `&`; Enter on that empty row ends the derivation
  below the block. Shift+Enter stays a plain newline. Steps aside in `align`/`cases`/other envs (Latex Suite owns those).
  Leaving the block by click or arrow (not Enter on the empty row) drops that empty `&` row too (`leaveEdit`, a CM6
  transactionFilter on selection-only moves; Cmd+Z brings it back).
  Command **Merge into one derivation**: the run of `$$` blocks around the cursor (only blank lines between) → one
  `aligned` block; refuses blocks with `\tag`/`\label` or gather/equation.
- **Date names:** a note Obsidian creates as "Untitled…" (New note) is renamed to today, `DD-MM-YY` like Roy's notes,
  then `_2`, `_3`… in the same folder (`dateName`). Existing notes are never renamed. Setting, off by default (Roy's vault: on).
- **Export PDF (v0.4):** commands *Export PDF* / *Export PDF without solutions* ask where to save `<note>.pdf` /
  `<note> - questions.pdf` (Electron save sheet; first next to the note, then the note's last folder, `data.json`
  `exportDir`) and open it; the dialog itself asks before replacing. Pipeline: `exportText` (Obsidian-only markdown → pandoc
  markdown) → `pandoc -t json` → `shapeAst` (all reshaping, in JS, tested) → `pandoc -f json` + lualatex with the
  `TEMPLATE` string in `main.js` (no Lua filter, no extra files). Each run of `$$` blocks → one `align`, plain rows lined
  up at `=`, `align`/`aligned` rows kept as typed, one number on the last row. Embeds resolved by Obsidian; Excalidraw
  drawings rendered on the spot with `ExcalidrawAutomate.getAPI().createPNG` (light, scale 2, printed at half the pixel
  width = the size Obsidian shows). Terminal twin: `node dev/export.js note.md out.pdf [--no-solutions] [--attachments DIR]`.
- **Presets:** front matter `chalk: recitation | problem-set | notes | slides` (command *Set note preset* adds the keys).
  recitation: `----` starts the next question ("שאלה N:"), title "פתרון תרגול N", "א." at a line start is bold;
  problem-set: `#` = question, `##` = part (א.); notes: English article. `> [!solution]` / `> [!reminder]` / other
  callouts → framed boxes. Language: Hebrew if the note has Hebrew text, else English; `lang: he|en` overrides (`hebrewOf`). No `chalk:` key:
  notes with Hebrew text export as recitation, others as notes; the editor's
  "שאלה N:" labels show only when the key is set. Command *New question* inserts `----`, a line for the screenshot (cursor there) and a `פתרון:` line
  ("Solution:" in English notes). **Solutions:** in recitation/problem-set notes a line `פתרון:` starts the solution,
  which runs to the next `----` or heading: the editor tints those lines (bar on the reading side) and they stay
  ordinary lines, so math renders live; the PDF frames them like `> [!solution]` (still supported) and drops them
  without solutions. Pasting (or dropping) a screenshot into a question that has no `פתרון:` yet adds one below it, cursor
  on the line after (`pasteSolution`).
- **Equation numbers (v0.9):** none automatic. Typing `tag` in a `$$` block → `\tag{N}` (`tagEdit`, a CM6 inputHandler on
  the "g"), N = its place among the note's numeric tags, which are renumbered in order in the same transaction. MathJax
  refuses `\tag` inside `aligned`, so there it goes after `\end{aligned}` (`splitTag`); Enter, leaving, Merge and the
  export all carry it there. The PDF prints every display as `align*`, a tag on the row it ends (`displayTex`).
- **Snippets (v0.5):** *Save selection as snippet* (trigger prefilled `;`, options `mA`) and *Snippets* (searchable
  table: New / Edit / Delete). They live in `Snippets/chalk.js` (JSON behind `export default`), inside the folder Latex
  Suite loads; the first use asks Roy, copies Latex Suite's settings snippets to `Snippets/latex-suite.js` and switches
  Latex Suite to that folder through its own `saveSettings` (its settings copy stays). Chalk never writes Latex Suite's
  `data.json` and only edits its own file; Latex Suite reloads the folder ~3 s after a change.
- **Slides (v0.7):** `chalk: slides` (English research talk). *Export PDF* writes a folder `<note> slides/` next to the
  note: `<note>.tex` (plain beamer 16:9, pdflatex- and lualatex-safe), its images and `<note>.pdf`. Roy sketches the talk
  here, then has Claude restyle the `.tex` (jambro, via Scholarship's `deck` skill) and edits it in VS Code. pandoc's
  beamer writer (`--slide-level=2`): `#` = section page, `##` = slide title, `----` = untitled slide, a `. . .` line =
  `\pause`. Callouts → `block` (`warning` → alertblock, `example` → exampleblock), math unnumbered (`align*`), images fill
  a `\linewidth × 0.7\textheight` box. A `.tex` edited since Chalk wrote it (sha1 in `data.json` `texHash`) is never
  overwritten. No Hebrew in slides yet.
- **Excalidraw (v0.6):** in a drawing, **T** (key position, so the Hebrew layout works) then a click opens a small
  Obsidian markdown editor there holding `$|$`: Latex Suite's snippets run in it and show its preview. Enter or a click
  elsewhere places the label (`labelTex`): math → a LaTeX image via `ea.addLaTex` (needs the **Excalidraw Extras**
  plugin, installed 2026-11-29), `\color{#rrggbb}{…}` in the current stroke colour, scale 1.3; any Hebrew → plain text.
  Esc cancels. Double-click a LaTeX label → the same editor with its source. The toolbar's A is still Excalidraw's text.
  A vertical **strip** on the left edge: Roy's 6 colours, solid/dashed/dotted (set the next stroke and the selection;
  labels are redrawn in the new colour), axes (click = origin, 360 up × 400 right, then the label editor opens at the top of the vertical axis — type, Enter —
  then at the end of the horizontal one; an empty Enter skips a label, Esc skips both). Tools Roy never
  used (rectangle, diamond, ellipse, image, sticky note) are hidden by CSS; their keys still work. A **laser** button
  sits at the end of Excalidraw's main toolbar (a copy of its eraser button, re-added by a MutationObserver when the
  toolbar is redrawn); **K** selects it by key position, so the Hebrew layout's ל works too.
  **D** = pencil the same way; **P** is swallowed (Roy, 2026-12-24); the diamond's key is 3, and both toolbar hints say so.

## Rules
- Source of truth is this folder. `./install.sh` runs `node test.js` then copies `main.js` + `manifest.json` + `styles.css`
  into the vault's `.obsidian/plugins/chalk/`. Never edit the vault copy.
- Plain JS, no build step. Obsidian's loader can't resolve relative `require`, so everything stays in `main.js`.
- Don't edit the vault's `community-plugins.json` or plugin `data.json` while Obsidian is running —
  it holds them in memory and overwrites them. Enable/configure in the app.
- `isDesktopOnly: false` since v0.11 (iPad with a keyboard). Node/Electron (`require("fs")`, `Buffer`…) only inside the
  export functions, never at load; `exportCmd` hides export where `Platform.isDesktopApp` is false.
- Option, not Ctrl: on a Mac Ctrl+click is right-click (and plain Cmd+click is CodeMirror's add-cursor).
- **Roadmap steps chain on their own (Roy, 2026-11-29).** The roadmap (v0.4 onward) is in Google Drive
  `Archive/Transfer/Chalk/CHALK-HANDOFF.md`. When a step works, its checks pass and it's pushed, update that file's status block,
  then start the next step in a fresh Claude session yourself, without asking: from inside herdr, `herdr pane split
  --current --direction down --cwd <this folder> --no-focus`, then `herdr agent start chalk-vX --kind claude --pane <id>`
  (it may report `agent_not_ready` while Claude's banner loads; read the pane, it's usually at its prompt), then
  `herdr agent prompt chalk-vX "/effort high"` (Roy wants these sessions on **high**; the `claude()` wrapper starts at
  medium), then `herdr agent prompt chalk-vX "Read <handoff> and continue with vX."`. `--timeout` needs `--wait`.
  Only questions that change *what* gets built go to Roy.

## Term rule (pickTerm)
Smallest term under the click. Sub/superscripts, primes and decorator args (`\underline{}`, `\hat{}`,
`\operatorname*{}`…) belong to the term. Containers (`\frac{}{}`, brackets, `\left…\right`, `\{…\}`,
function-call args) are recursed into, so clicking a bracket gives the whole group and clicking inside gives the inner term.
`(…)` after a symbol counts as its argument only if it holds no `+ - = < > ,` (heuristic, marked `ponytail:`).

## Rendered rule (renderedTerm)
MathJax 4 (Obsidian ≥1.15 ships 4.1.3) tags every output element with `data-latex` = its own LaTeX. From the clicked
glyph take the nearest `[data-latex]`, climb to the outermost sub/superscript/accent ancestor (scripts belong to the
term), a `\left`/`\right` fence gives its group, an operator or table/row gives null → whole equation.
Known difference from pickTerm: `W_h(k)` rendered gives `W_h` (MathJax has no node for the call).

## Testing in real Obsidian (Linux, no window)
Throwaway profile + vault under `~/snap/obsidian/common/` (the snap can read it), copy the plugin in, then
`xvfb-run -a obsidian --user-data-dir=<profile> --remote-debugging-port=9333 --ozone-platform=x11 --no-sandbox` and drive it
with `node dev/cdp.mjs eval '…'` / `shot`. Profile needs `obsidian.json` listing the vault with `open: true`; vault
`.obsidian/app.json` `{"rightToLeft": true}` for RTL. Settings opens as a second DevTools page — cdp.mjs picks `index.html`.
Stop it by PID, never `pkill -f <pattern>` (matches your own shell).

## Testing in real Obsidian (Mac)
Roy's standing OK (2026-11-29): use his real Obsidian freely while working on this repo, no need to ask. Quit Obsidian, then `open -a Obsidian --args --remote-debugging-port=9333`
opens his real vault with DevTools on, driven by the same `dev/cdp.mjs`. Work only in a throwaway note
(`app.vault.create("Chalk test.md", …)`), delete it after, then `osascript -e 'quit app "Obsidian"'`. A synthetic
`new KeyboardEvent("keydown", {key: "Enter", keyCode: 13, …})` on `cm.contentDOM` runs the CM6 keymaps (Chalk's and Latex
Suite's), so key handling can be tested without real typing.

## Lesson log
- 2026-11-12 — Built. No existing plugin among the 10,269 in obsidian-releases does click-to-insert
  (searched descriptions for latex/mathjax + click/insert/copy/macro). Parser tested (node test.js + a sweep over
  every position of "Two-sector model notes.md": 87 blocks, 7645 clicks, no crash).
- 2026-11-12 — Design choice: clicking inside a function argument (`G_A(\underline{Z_A})`) picks the argument,
  not the whole call; click the symbol or the `(` to get the whole call.
- 2026-11-12 — Roy verified in Obsidian: Option+click rendered equation, Option+click raw term, Option+drag,
  cursor stays put — all work. Repo: github.com/roykisluk/MathPick (public since; was private; renamed Chalk 2026-11-29).
- 2026-11-29 — v0.2 (Roy: "Option+click copies the whole block"). Cause: clicks on *rendered* math went to the
  whole-equation branch by design, and Live Preview renders almost everything. Fix: `renderedTerm` via MathJax 4's
  `data-latex`. Verified in real Obsidian 1.15.1 (Xvfb + DevTools): α→`x^\alpha`, p→`p_x`, `(`→`\left(…\right)`,
  `=`→whole equation, `\text{מחיר}`→`\text{מחיר}_x`.
- 2026-11-29 — Hebrew RTL, three separate bugs, all confirmed in Obsidian 1.15.1 with the plugin off, fixed with it on:
  (1) rendered math reversed in RTL lines (`0<α<1` → `1<α<0`): Obsidian has no direction rule for `mjx-container` →
  `styles.css`; (2) `\text{מחיר}` letter-reversed: MathJax places chars one by one → `mtextInheritFont = true` at runtime
  (read per render; reset to `false` on unload — restoring the "old" value left it on after a double load);
  (3) source scrambled (`$0 < \alpha < 1$` drawn as `1$ > \alpha > $0`): CM6 bidi isolates.
  Dead ends: a plain mark decoration (even `Prec.highest`) ends up *inside* Obsidian's syntax-highlight spans, so each
  token is isolated alone and nothing changes; the `bidiIsolatedRanges` facet alone draws nothing. What works is
  CodeMirror's own `bidiIsolates()` wiring: `EditorView.outerDecorations` + `Prec.lowest(bidiIsolatedRanges)`.
- 2026-11-29 — `mathRanges` skips escaped `\$`. Plugin styles stayed in the DOM after disable in the test (likely the
  double load when trusting the vault); harmless, not chased.
- 2026-11-29 — Regression run before commit, real Obsidian 1.15.1 + Latex Suite 1.14.5 (Roy's version) with conceal on,
  clicks placed from `cm.coordsAtPos` (not element centres): raw Option+click on a Hebrew line, an English line and
  inside `\begin{aligned}` rows, and Option+drag across `$0 < \alpha < 1$` on a Hebrew line — 7/7 exact. Live Preview
  inside the rendered `aligned` table: `\lambda`, `p_x`, `\partial`, `=`→whole block — 4/4. Latex Suite's preview-popup
  guard was not re-tested (code unchanged).
- 2026-11-29 — Renamed MathPick → **Chalk** (Roy): the plugin is growing into a writing/teaching tool (Hebrew, presets,
  export), and the picker is one feature of it. Plugin id `math-pick` → `chalk`, repo `roykisluk/Chalk` (GitHub redirects
  the old URL), folder `Roybox/Tools/Chalk`. Name checked free among the 11,055 obsidian-releases ids/names. The vault's old
  `.obsidian/plugins/math-pick/` must be disabled in the app and then deleted; it has no `data.json` to carry over.

- 2026-11-29 — Moved to the Mac (`Roybox/Tools/Chalk`, Obsidian 1.15.1). `install.sh` passes and installs to
  `.obsidian/plugins/chalk/`. Export spike (pandoc 3.13 + MacTeX 2026 lualatex, `culmus` in TeX Live) builds both
  `solutions=true/false` with David CLM + Nachlieli CLM embedded; page 1 looks like the Linux result (RTL title, numbered
  `align`, framed solution boxes). Math fonts come out as CM Type 1, not Latin Modern OpenType — fine for now.
- 2026-11-29 — Chalk enabled and Math Pick disabled by editing `community-plugins.json` while Obsidian was closed (Roy
  OK'd it this once); old `plugins/math-pick/` deleted. The list also enables `numerals`, which has no plugin folder.
- 2026-11-29 — What Roy finds clunky in Excalidraw: (1) math labels on graphs; (2) the colour/style panel doesn't close
  by itself; (3) the tools he wants are hidden behind the menu on the right, and the main toolbar holds ones he doesn't
  use. Not yet: drawing axes and curves, embed/export, speed.
- 2026-11-29 — v0.3 derivations. Roy chose **real LaTeX in the note** (not display-only) so iOS and the PDF see it.
  Latex Suite's Enter runs only in its `matrixShortcutsEnvNames` (exact names: `align`, `cases`… not `aligned`), so
  Chalk's Enter (Prec.highest) steps aside in any block that isn't plain or Chalk's `aligned`. Last-row trap: a rule
  that adds `&` only on Enter leaves the final row unaligned → each new row starts with `&`, and `alignRow` moves a
  leading `&` to the first relation. Sweep over Roy's 9 notes (scratch only, never committed): 156 runs merged, 415
  Enter edits, all rendered by MathJax 3.2 with zero errors. Found there: rows wrapped in an outer `{…}` hide their `=`
  → `alignRow` unwraps with `wholeEquation`. Merge can join unrelated equations that sit with only blank lines between
  them; it's user-triggered per run, so Cmd+Z is the answer.
  v0.4 watch-out: the spike's `mathpick.lua` turns multi-line `$$` into `align` and adds its own `&`; it must leave
  Chalk's `\begin{aligned}…&…` blocks alone or it will double-wrap.
- 2026-11-29 — Test fixtures and code comments had equations copied from "Two-sector model notes" (since the first
  commit, when the repo was private). Swapped for made-up ones with the same structure (Roy). Old commits still hold them.
- 2026-11-29 — v0.3 + v0.2 verified in Roy's real vault on the Mac (Obsidian 1.15.1, Latex Suite 1.14.5), throwaway note,
  keys sent as synthetic keydown events: `$$y = a + b|$$` + Enter → wrapped `aligned`, `y &= a + b \\` and a new `&` row;
  typing `= c`, Enter, Enter on the empty row → block closed, cursor on a new line below; renders 2 rows, 0 `mjx-merror`;
  one Cmd+Z undoes one Enter. Latex Suite still owns Enter inside `align` and `cases`; Shift+Enter is a plain newline;
  Merge joined `$$a = b$$` + `$$= c$$` and stopped at a text line. Hebrew line: `0 < α < 1` reads LTR, `\text{מחיר}`
  not reversed, every `mjx-container` computes `direction: ltr`; rendered Option+click on α → `x^\alpha`.
  Not checked on the Mac: Source mode readability.
- 2026-11-29 — v0.4 export + presets. Spike's Lua filter dropped: `pandoc -t json` → reshape in JS → `pandoc -f json`, so
  the math merging reuses the tested `rowsOf`/`alignRow`. Problems hit, each fixed:
  (1) `---` … `----` mid-note parsed as a pandoc *multiline table* (one became a longtable) → read with
  `-multiline_tables-simple_tables-grid_tables` (Obsidian has pipe tables only); `-yaml_metadata_block` too, front matter
  goes in from Obsidian's cache. (2) `text\n----` is a setext heading and swallows the line → `exportText` puts a blank line
  before every rule. (3) `\cancel` undefined (MathJax has it built in) → `cancel` package. (4) A display opening a
  paragraph gets an empty line above it → `\vspace{-\baselineskip}`; the starred form broke mdframed's top border.
  (5) Roy's old `align` rows with a leading `&` were re-aligned at `=` → rows from `align`/`aligned` keep `&` as typed.
  (6) Drawings came out page-wide (PNG has no dpi) → width = half the scale-2 pixels. (7) The "שאלה 1:" label on an image
  line read "1 שאלה:" → `unicode-bidi: plaintext`. Checks: all 9 of Roy's notes (scratch copies, never committed) build
  with zero LaTeX errors and no "Missing character" warnings (pandoc reports those as `[WARNING]`); real Obsidian 1.15.1:
  export with a pasted screenshot + an Excalidraw drawing in 1.5 s, labels, *New question*, *Set note preset*.
  Defaults Roy may want changed: one equation number per derivation (last row); PDF lands next to the note in the vault.
  Math is still CM Type 1 (no unicode-math). `==highlight==` prints literally.
  Export never overwrites a PDF it didn't write: the vault keeps source PDFs (exam sheets) beside notes, so the paths
  Chalk wrote are kept in its `data.json` (`exported`); any other existing `<note>.pdf` → a Notice, nothing written.
  Titles with `& % # _ { } $` print literally (pandoc escapes MetaString; checked).
- 2026-11-29 — v0.5 on-screen equation numbers. Live Preview draws each `$$` block as Obsidian's own
  `.math-block` widget (a direct child of `cm-content`, shown even while the cursor is inside the block, under the raw
  lines), so no CM decoration reaches it: a ViewPlugin maps each widget to its block with `posAtDOM` and sets
  `data-chalk-eq`; CSS `::after` draws it. Source mode: a line decoration on the closing `$$` (hidden in LP). Obsidian's
  MathJax has `tags: none`, so `\begin{equation}` shows no number of its own, but `\tag{A}` does (Chalk skips those).
  Check: each note's real export compiled with `\typeout{\the\value{equation}}` after every environment
  (`\theequation` prints `\babelsublr{1}` in Hebrew docs) — 2 synthetic + Roy's 9 notes, env-by-env equal. Real
  Obsidian: Hebrew/English side, typing a block into a run, scrolling 60 blocks away and back, cursor in block, Source mode.
  Note: blank-line-separated `$$` blocks are separate numbers (pandoc paragraphs), though *Merge* joins them.
  The without-solutions PDF numbers differently (solution boxes dropped); the editor shows the with-solutions numbers.
  `align*` blocks are numbered in the PDF (WRAP treats them as align) — left as is, flagged to Roy.
- 2026-11-29 — v0.5 snippets. Roy's Latex Suite snippets were its defaults plus `ovl` — no `;` model snippets exist yet
  (memory was wrong). Latex Suite only reads files when "Load snippets from file" is on, and then ignores its settings
  string, hence the one-time copy + switch. **Latex Suite 1.14.5 bug (latest release):** `wu()` yields an in-vault snippet
  file from the vault, then falls through to the adapter (`Qu` returns null for relative paths, `adapter.exists` never
  returns null), so every file loads twice: "Loaded 388 snippets" for 194. Harmless (identical copies) but it broke a
  count check → the setup check compares trigger sets instead. A hidden folder would avoid the double read but loses
  Latex Suite's vault watcher (no reload on edit) — not worth it. Snippets fire on **keydown**: CDP `Input.insertText`
  and synthetic `KeyboardEvent`s don't expand them; `node dev/cdp.mjs type ";fb"` (rawKeyDown/char/keyUp) does.
  Real-vault test (setup → New → Save selection → search → Edit in place → Delete → `;fb` expands, default `sr` too), then
  reverted: Latex Suite switched back via its settings, `Snippets/` deleted, and after quitting Obsidian its
  `data.json` restored from a scratch backup (saving through Latex Suite adds 20 default keys; none of Roy's changed).
  The table lists only Chalk's own snippets: the copied defaults have comments, regex literals and a function, which
  don't round-trip.
- 2026-11-29 — v0.6 Excalidraw. Roy's 36 drawings (scratch scan, nothing committed): 225 lines, 197 text labels, 56
  freedraw, 4 arrows, nothing else; 173 lines dashed/dotted; 6 colours; math typed as plain text ("theta1", "Qm=33").
  Roy's three complaints → T = math label with his snippets (his idea), the strip (style panel = tray mode's 🎨 popover,
  open until clicked again), hidden tools + laser/axes buttons (his picks). Problems hit, each fixed:
  (1) LaTeX in Excalidraw moved to the **Excalidraw Extras** plugin in 2.24; Obsidian's own MathJax is CHTML-only (no
  `tex2svg`), so there's no SVG without Extras. Installed with Roy's OK via `app.plugins.installPlugin` + `enablePluginAndSave`.
  Without Extras a drawing's labels don't render at all (checked) — iOS needs it enabled too (synced; not checked on iOS).
  (2) `\color[HTML]{E03131}` → merror in Extras' MathJax; `\color{#e03131}{…}` works.
  (3) Hebrew inside `\text{}` comes out letter-reversed in Extras' MathJax (our `mtextInheritFont` fix is Obsidian's
  MathJax only) → Hebrew labels stay Excalidraw text.
  (4) `ea.addElementsToView(false, true)` (save=true) left grey placeholders until the file was reopened; Excalidraw's own
  insert uses `(…, false, false, true)` → same here.
  (5) The label editor opened on pointerdown lost focus to the rest of the click → act on pointerup, swallow the click.
  (6) The strip in `view.contentEl` vanished after a restart: Excalidraw empties contentEl when it loads a file → strip
  lives in `view.containerEl`. Centred at the bottom it sat under the zoom island on a narrow pane → vertical, left edge.
  (7) Latex Suite already pops a live preview over the label editor, so Chalk's own preview row was dropped.
  Dead end: Excalidraw's "Markdown image" renders math through Obsidian's MathJax, but each label opens a sidebar
  editor and makes a ~700 KB SVG. Test trap: removing a `.modal-container` by hand leaves its focus-trap scope on
  Obsidian's keymap, which then blurs every focus elsewhere (looked like a Chalk bug) — close modals, or restart.
  Verified in Roy's real Obsidian (throwaway drawing, deleted after): T + click + `@aMC=w_1` → `\alpha MC=w_{1 }`, Enter
  places it; double-click edits in place; red swatch recolours a selected label; Hebrew layout's T (code KeyT) → "צרכן 1"
  as red text; axes; Esc; laser; dashed on a really-clicked line. The embed editor is an internal-API trick (`ponytail:`);
  if it breaks, T falls back to Excalidraw's text tool with a Notice.
  Second pass (after review): (8) the word rule turned `\color{green}` into `\color{\text{green}}` and `mc^2` into
  `\text{mc}^2` → name arguments of \color/\begin/\math…/\text… are skipped, and only words of 3+ letters go upright
  ("of" stays slanted); a kept space follows only a letter, digit or Chalk's own \text{}. (9) An edit took two undos
  (add new, then delete old) → the old label is marked deleted in the same `addElementsToView`: one undo. Also checked
  with real key events (`cdp.mjs key "א,KeyT"`): T typed inside the label editor and א inside Excalidraw's own text box
  are just letters; the strip appears on a freshly opened drawing.
  Defaults Roy may want changed: labels 1.3× (by eye); axes black, 360×400 (median of his); labels keep the font
  of the drawing's current text settings; editing or recolouring a label redraws it at 1.3× (a resize is lost).
- 2026-11-29 — v0.7 slides preset. Roy: research talks, beamer PDF, `##`/`----` slide breaks, `. . .` pauses; he'll
  sketch in Obsidian, then have Claude apply the jambro theme and edit in VS Code — so the `.tex` is the deliverable,
  kept plain (own 15-line template, not pandoc's ~100-line beamer default). Problems hit: (1) `. . .` between lines is
  text, not a pause (hard_line_breaks keeps it in the paragraph) → `exportText` gives it its own paragraph. (2) pandoc's
  tables write `\def\LTcaptype{none}`; without its template → "No counter 'none' defined" → `\newcounter{none}`.
  (3) Code blocks came out as pandoc's `Shaded`/`Highlighting` macros → `--syntax-highlighting=none` (plain verbatim).
  (4) (review) The hash was saved only after the PDF built, so a LaTeX error in the note left an unhashed .tex and the
  next export was refused as "edited" → the hash is saved in `finally` whenever this run wrote the .tex.
  Checks: synthetic deck (sections, pauses, callouts, code, image, table): lualatex via Chalk and bare `pdflatex` twice
  on the .tex alone in a clean folder — 0 `^!` errors, producer pdfTeX, 9 pages each. (A first pdflatex check was
  void: Roy's latexmkrc sends output to `.aux/`, so the PDF counted was the copied lualatex one.) **jambro:** the same
  .tex with its "Look only" lines swapped for `\usetheme{jambro}` + palette A + `jambro-cmmath` (TEXINPUTS as
  `giv_jambro/latexmkrc`) builds with 0 errors, but the `\AtBeginSection` section page vanishes (8 pages) — jambro's
  non-frame skip again; the restyle writes dividers out as literal frames. Real Obsidian 1.15.1: export → folder with
  .tex/.pdf/img0.png, re-export overwrites, an edited .tex is refused and kept; `\nosuchmacro` → export fails, fixed →
  exports (no false refusal), then edit → refused; no equation numbers or question labels in a slides note; test files
  and Chalk's `data.json` entries removed. Trap: `$$\frac{a$$` is not a LaTeX error test — pandoc reads unbalanced
  math as text. Not checked: Excalidraw drawings in slides (same `embed` path as the PDF export), Hebrew.
  Defaults Roy may want changed: folder next to the note; images ignore a set width; image files are `img0.png`… by
  order, so a re-export can swap them under a restyled copy left in the same folder.
- 2026-11-29 — Live demo of v0.2–v0.7 for Roy in his real Obsidian (CDP; `cdp.mjs click "x,y,1,alt"` now holds Option).
  All features worked. Two traps, neither a Chalk bug: (1) `$  $` (space after the opening `$`) is not math in Obsidian,
  so no snippet fires there — test inside `$x = $`. (2) **Latex Suite's auto Greek snippets fire inside a `;` trigger:**
  typing `;mux` gave `;\mu x` (its `mu` → `\mu` ran first). Triggers whose letters contain `mu`, `pi`, `nu`, `xi`, `eta`…
  can't be typed. Open: should *Save selection as snippet* warn about such triggers? (Roy's call.) Also: Escape, not
  `.modal-close-button`, closes the Snippets table cleanly — the close button left one modal holding focus.
- 2026-11-29 — Laser on Excalidraw's main toolbar (Roy). Excalidraw already maps K to the laser, but by letter, so on the
  Hebrew layout (ל on KeyK) nothing happened → Chalk's `drawKey` takes K by `e.code`, like T. The button is a clone of
  the eraser button (native look, Excalidraw's `ToolIcon--checked` for the pressed state, synced in `syncStrip`); the
  clone carried the eraser's "E" hint under the new "K" → `icon.empty()` before `setIcon`. The toolbar mounts after
  Chalk's strip and React can redraw it → a MutationObserver on `contentEl` re-adds it. Checked in Roy's Obsidian:
  click, K, ל, T still arms the label editor, pressed state follows the tool, button back after closing and reopening
  the drawing. Excalidraw's own "more tools" ⋮ shows the laser icon while it's active — that's its menu, not a copy.
  Demo files from the walkthrough deleted (Roy).
- 2026-11-29 — Roy: laser off the strip (the toolbar has it); axes without P/Q labels; vault `Excalidraw/` and
  `Snippets/` moved into `Archive/` (Obsidian's `fileManager.renameFile`; Latex Suite → `Archive/Snippets` via its
  `saveSettings(true)`, same 184 triggers before and after; Excalidraw's folder, library, template, scripts and fonts
  paths → `Archive/Excalidraw/…` via its `saveSettings`). Chalk follows Latex Suite's folder, so no code change for
  snippets. **Crisp lines by default:** Excalidraw has no sloppiness setting; its template (`templateFilePath`) gives new
  drawings their appState. `ea.create` with `style.roughness = 0` did *not* write `currentItemRoughness` → opened the
  template, `updateScene({appState: {currentItemRoughness: 0}})`, `view.save()`. A drawing made with Excalidraw's own
  create command then starts at 0, and Chalk's axes (which use the current roughness) come out at 0. Old drawings keep
  their saved sloppiness. A 0-byte `Untitled.md` at the vault root (18:58, during the demo) left alone — unclear origin.
- 2026-11-29 — Axes labels (Roy: "I'll type Y, Enter, X, Enter"): `labelEditor`/`placeLabel` take a `next` step, run after
  a label is placed (or skipped when empty), carried through the reopen-on-LaTeX-error path; Esc drops it. Checked:
  Y/X land at the old P/Q spots; Esc on the first editor leaves the axes and no labels. **Template trap:** the first
  template (made with `ea.create`) also froze black #000, hachure fill, Virgil font, sharp corners and grid 1, and a
  new drawing came up with orange strokes. Fixed by reading a plain new drawing's appState (template renamed away for a
  moment) and writing exactly that, roughness 0, into the template: a new drawing now differs from plain only there.
- 2026-11-29 — Roy's first real recitation note showed "(1)" a line below its derivation: he left each derivation
  by clicking out, so the empty `&` row Enter opens stayed (only Enter on that row removes it). The PDF already drops
  empty rows (`rowsOf`), only the editor showed it → `leaveEdit` drops it when the cursor leaves the block. In a
  transactionFilter, `[tr, {changes, sequential: true}]` keeps the clicked cursor position (checked: "aft|er line").
  Test trap: `editor:undo` via `executeCommandById` without editor focus does nothing — `editor.undo()` after focus works.
- 2026-11-29 — Date names (Roy: "auto name the note with today's date, _2, _3"). Format DD-MM-YY because his notes are
  named `05-11-26`, `05-11-26-2` (his old suffix is `-2`; he asked for `_2`). Hook: `vault.on("create")`, registered
  in `onLayoutReady` (before that, create fires for every file at load), basename `Untitled( N)?`, then
  `fileManager.renameFile`. Checked with Obsidian's New note twice → `29-11-26`, `29-11-26_2`; both deleted after.
- 2026-11-29 — **Derivations inside callouts were broken** (found while answering Roy's "do I type > [!solution] each
  time?"): Enter in a `> $$…$$` rewrote the block without the `> ` on its new lines, so it fell out of the box. Fix:
  `quoteOf` (the prefix before the block on its line), `unquote` before `rowsOf`/cursor math, `requote` on every line
  written; same in `leaveEdit` (regex tolerates `>`; the text before the closing `$$` ends in "> ") and `mergeEdit`
  (blank-line test on unquoted gaps). Checked in Obsidian: Enter, "= c", Enter, Enter → every line keeps "> ", cursor
  stays in the box, 0 merror. Obsidian itself continues "> " when Enter is pressed on a text line in a callout.
- 2026-11-29 — Roy: math in the `> [!solution]` box "doesn't render live". Obsidian's Live Preview shows a callout as
  one widget and, once the cursor is in it (a real click — a programmatic `setCursor` without focus leaves the widget
  drawn, which fooled the first probe), shows the whole callout as raw text. Not fixable from inside the callout →
  Roy chose a marker line: `פתרון:` up to the next `----`/heading. Editor: `solutionLines` (shares `eachLine` with
  `questionLabels`) + `solPlugin` line classes, and Obsidian's `.math-block` widgets get the class by `posAtDOM` (as
  `eqPlugin`). Export: `markSolutions` turns marker + following blocks into a `> [!solution]` BlockQuote, so `callout()`
  does the box and the drop. Trap: `טקסט\nפתרון:` (no blank line) is one pandoc paragraph → the marker is found after
  a LineBreak and the paragraph is split. Box spacing: mdframed boxes sat flush under the text line above (pre-existing);
  mdframed's `skipabove` then dropped the top border of a box holding an align → `\par\addvspace{6pt}` before the
  box in `chalkbox` instead. Roy's 9 notes still export with 0 warnings (scratch, deleted).
- 2026-11-29 — Roy: "auto add פתרון after pasting a screenshot". `pastePlugin` (ViewPlugin) looks at each change: an
  image embed inserted whole (`![[x.png]]` or `![](x.png)` — Roy's vault writes markdown links) in a questions note
  whose question (between the ----/headings around it) has no `פתרון:` → insert below it in a `setTimeout` (no
  dispatch inside an update). Checked with a real Cmd+V of the clipboard image (`cdp.mjs paste`: `commands: ["paste"]`
  on the key event): Obsidian saved `Archive/Attachments/Pasted image ….png`, the marker followed, cursor below it;
  probe note and image deleted. An embed typed through the link suggester also counts (one change) — fine for a
  question. Second screenshot in the same question: no second marker (unit test).

- 2026-11-29 — README cheatsheet + one demo GIF per feature (Roy: "inside the public repo"). Recorder `dev/demo.mjs`
  (`node dev/demo.mjs <name…|all>` → `docs/<name>.gif`), run against Roy's real Obsidian: a storyboard of CDP screenshots
  (one per step) cropped to the demo pane, with a drawn pointer + ⌥/T badge and a caption in the view header (CDP shots
  show no mouse). Made-up math only; the question screenshot is `dev/question.png` (made-up, rendered with lualatex).
  Everything it creates (notes, PDFs, slides folder, drawing, date-named note, `;dU` snippet, Chalk `data.json`
  `exported`/`texHash` entries) is removed in `finally`, and layout + zoom are restored; checked with `find -newer`.
  Traps: (1) Roy's window is zoomed ×1.728, so screenshot clips in CSS px were off → `webFrame.setZoomFactor(1)` while
  recording, plus an emulated 820×560 @2x window. (2) Obsidian's own `.metadata-container` rule beats a plain class
  selector → `!important`. (3) Toasts (Chalk's "wrote …pdf", Latex Suite's "reloaded 390 snippets") leaked into later
  demos → `.notice-container` hidden. (4) Excalidraw: an origin click near the bottom hit the zoom bar, so no axes, and
  the typed "p" then picked the pencil → the drawing demo uses a 700 px tall window; after a label editor closes, a
  synthetic `l` key didn't reach Excalidraw → `setActiveTool({type: "line"})`. (5) The view header showed the drawing's
  folder path (`Archive / Excalidraw / …`) → header title hidden. (6) `magick -font Helvetica-Bold` isn't found by name
  → the Arial Bold file path. **Found and fixed:** ⌥ click after a control word glued the terms (`x^\alpha` then
  `y^{1-\alpha}` → `x^\alphay^{…}`, an undefined `\alphay`) → `spaced()` in `insert` adds a space when a term starting
  with a letter follows `\word`.
- 2026-11-29 — Repo made English-first (Roy: "universal"): README rows say Question/Solution, Hebrew moved to an
  "RTL support" section at the bottom, recitation GIF re-recorded as an English note, `dev/question.png` now English.
  **Found and fixed:** an English recitation/problem-set note (`lang: en`) failed to export with "Option clash for
  package babel": `shapeAst` passed every front-matter key to pandoc, and pandoc's `common.latex` loads babel itself
  when `lang` is set → `lang` is no longer passed (Chalk picks the language via `hebrew`). Test added; English notes with
  no `lang` never hit it, which is why the 9-note sweep didn't. Open (Roy's call): recitation/problem-set still default to
  Hebrew unless `lang: en`.
- 2026-11-29 — **English is the default everywhere** (Roy: "just keep it always English"). `hebrewOf` reads only
  `lang: he`; the presets lost their `hebrew` flag. Hebrew labels, `פתרון:`, RTL PDF need `lang: he` now. None of Roy's
  notes had a `chalk: recitation/problem-set` key; his 12 Hebrew notes without a `chalk:` key used to export as Hebrew
  recitations and now get English labels unless `lang: he` is added (not done: his notes, his call).
- 2026-11-29 — Reversed the "always English" step within the hour: Roy asked whether Hebrew writing renders RTL
  anyway. Checked by exporting one Hebrew note both ways: Obsidian's editor shows Hebrew RTL by itself, but the PDF
  without `lang: he` was left-aligned, English-labelled, and sentence order around inline math was garbled. Roy chose
  **detect from text**: `hebrewOf(fm, text)` = `lang:` if set, else any Hebrew character in the note. English notes see
  no Hebrew; his 12 Hebrew notes without a `chalk:` key export as before, no front-matter edits. Known quirk: *New
  question* in a still-empty note types `Solution:` (the marker regex accepts both, so it still works).
- 2026-11-30 — **Community plugin release (v0.8.0).** Obsidian now takes new plugins through community.obsidian.md (sign in
  with the Obsidian account, link GitHub, automated review), not only a PR to `obsidian-releases`; that sign-in is Roy's.
  Prep: settings tab (`ChalkSettings`): date names and hidden Excalidraw tools now **off by default** (CSS scoped under
  `body.chalk-hide-tools`), strip colours editable — Roy's vault has both toggles on (set through `saveSettings` in his
  Obsidian). Settings share `data.json` with `exported`/`texHash`, so `this.settings` holds only the `DEFAULTS` keys and
  `saveSettings` merges into a fresh `loadData()` (spreading the whole data would write stale bookkeeping back).
  Review items fixed: `innerHTML` → `createSvg`, `workspace.activeLeaf` → `getActiveViewOfType(ItemView)` (Excalidraw's
  view is an ItemView; checked: strip, icons, laser, hidden tools), inline widths → CSS classes, short description.
  Not changed, may be flagged: internal `app.embedRegistry` (label editor) and `app.plugins`. A release needs the tag =
  manifest version with `main.js`, `manifest.json`, `styles.css` attached; `versions.json` maps version → minAppVersion.
- 2026-11-30 — Submitted at community.obsidian.md (Roy ticked the policy boxes): the entry went **live at once**, the
  automated review runs after (dashboard: community.obsidian.md/account/plugins/chalk). First results: fs and
  child_process flagged as *warnings* (inherent: pandoc export, .tex hashing), network/deps/obfuscation pass, and a
  *recommendation* for GitHub artifact attestations on release assets (needs releases built by a GitHub Action). New
  versions: bump manifest + versions.json, commit, `git tag <ver> && git push origin <ver>` →
  `.github/workflows/release.yml` tests, releases and attests (never `gh release create` by hand: no attestation).
  The dashboard picks releases up by itself.
- 2026-12-03 — **Arrow keys skipped lines in recitation notes** (Roy: "mouse clicking and arrows are not functioning
  well"). ArrowDown through his note went 17→19→20→22 and jumped whole `$$` blocks (42→52→65); with Chalk off every
  line was visited. Bisected by unregistering one extension at a time: the question labels. Cause: the label was a
  `display:block` `::before` inside the `.cm-line`, a box CodeMirror's height map doesn't know about, so vertical motion
  and hit-testing drifted after the first label. Fix: a `WidgetType` from a StateField (block widgets can't come from a
  ViewPlugin) — a block above the line, inline on a heading; padding, not margin (CM measures the border box). After:
  the down/up sweep matches Chalk-off line for line. Plain clicks: 86 glyph positions near labels land exactly with the
  fix — and 383/383 on 20 text lines of his note with the *old* code too, so no plain-click bug was found (Roy's
  complaint may have been the ⌥ clicks, redone below). Open: ask him what a bad plain click looked like.
  Test trap: CDP `Input.dispatchMouseEvent` takes CSS pixels — multiplying by Obsidian's zoom factor (1.58) made every
  click miss. And `setCursor` scrolls *later*, so coordinates read right after it are stale: dispatch the selection
  without scrolling, then scroll to the line you'll click.
- 2026-12-03 — **Auto equation numbers dropped** (Roy: "make it into a snippet 'tag'"). eqPlugin, `equationNumbers`,
  `countNumbers` and their CSS deleted; the PDF is `align*` + typed tags. MathJax: `\tag` inside `aligned` is an error
  ("\tag not allowed in aligned environment"), after `\end{aligned}` it works → the tag lives outside. Checked live with
  Latex Suite's default snippets: `tag` in a plain block, in an aligned row and in a callout, with a later tag renumbered.
  Not checked: Roy's own Latex Suite snippet set (it lives in `Archive/Snippets`; none starts with "ta"/"ag").
- 2026-12-03 — **⌥ click picks items, with a hover box** (Roy: "too specific… copy the whole item between +/- signs").
  Rendered: MathJax's CHTML is flat inside a row — `q_{2}(1-\mu)` is `msub mo( mn mo- mi mo)` siblings — so `itemRun`
  tracks bracket depth and treats a bracket group as part of the item next to it. A table row (`mjx-mtr`) is a level even
  without `data-latex` (cases rows have none); `\hat{y}`/`\underbrace{…}` come as a texatom whose latex starts with `\`
  → one atom; `{…}` texatoms are levels. Spaces are `mjx-mstyle`/`mjx-mtext` (`\;`, `\ `) and are trimmed off the ends.
  MathJax tags a cases row as `{cases}` → `latexOf` takes the env from the equation's source. Checked in a second,
  hidden Obsidian (own `--user-data-dir`, port 9334, window opacity 0) on a copy of Roy's 03-12-26 note: every glyph of
  26 blocks probed; real ⌥ clicks on 3 blocks (88+30+33 glyphs) insert exactly what the hover box shows; raw clicks in
  Source mode. Known: `\underbrace{\geq}_{…}` isn't seen as a relation, so the underbraced row is one item; `max \ \mu`
  joins `max` to its item.
- 2026-12-03 — **Derivations, second pass** (Roy: "test the aligned function more"). His two notes of the day showed
  what goes wrong in real use: rows left as `&q_{2}=3-…` (typed on Chalk's new row, then clicked away — only Enter ran
  `alignRow`), a stray `\\` after the last row, an empty `&` row left behind, and a constraints list deliberately lined
  up on the left (`& IR_{1}: u_1 = … \geq 0` on every row) that one Enter would have wrecked (every leading `&` moved to
  its `=`). Fixes: `alignRows` keeps a block as typed when its first row starts with `&` + a term, or two rows do (Chalk
  never puts `&` on a first row); `leaveEdit` now rewrites the block when it has empty rows, a trailing `\\` or a row
  that `alignRows` would move (spacing around `&` alone doesn't count); Enter at the end of a middle row opens a row below
  (`& \\`), Enter on an empty middle row ends the derivation; Enter inside the closing `}` of a row-final `\frac`
  (Latex Suite leaves the cursor there) counts as the end. Checked: `leaveEdit` over every block of 03-12-26,
  03-12-26_2 and T6 changes exactly the 7 broken blocks and leaves the left-lined list alone; real key presses in a
  hidden Obsidian with Roy's Latex Suite snippets (`dm` → block, `1/b` → `\frac`): new derivation, click away, arrow
  down/up away, middle-row insert, empty middle row, two undos, a callout, a Hebrew recitation with `tag`, Enter
  mid-row (plain newline), click in and out without typing (no change) — 0 MathJax errors.
  Test trap: `vault.modify` then typing at once types into the editor's *old* text — set it with `editor.setValue`.
- 2026-12-10 — Roy's six asks: (1) export asks where to save (`remote.dialog.showSaveDialog` on the Obsidian window;
  the old `exported` list is gone — the dialog confirms a replace; `texHash` keys stay vault-relative inside the vault,
  absolute outside). (2) **Row too far right until the next Enter:** Roy types a whole equation on Chalk's `&` row
  (`&x = 3`), so `x` sits right of the `=` column; only Enter ran `alignRow`. `liveAlign` (transactionFilter, not on
  undo/redo) moves the `&` as soon as a relation is in the row; left-lined lists untouched. (3) two spaces in math →
  `\quad` (`quadEdit`; also catches macOS's ". " substitution — Roy has it on — **not checked with a real double-space**,
  CDP keys don't trigger it). (4) **Root cause of "=_1" and "the sign trapped in the fraction":** Latex Suite's
  `>=`→`\geq` etc. leave no space, so `1` hits its `([A-Za-z])(\d)` subscript rule and `/` takes `\geq` as the
  numerator; `&` (Chalk's new row) isn't in `autofractionBreakingChars`. Fix: a window keydown (capture, before Latex
  Suite) puts a space in before a digit or `/` after `= & < > \geq…` (`spaceFirst`). Only digits and `/`: a space before
  letters would break `\le`→`\left`, `\in`→`\int`, `\to`→`\top`, and an eager space after `=` would break `=>`, `==`.
  (5) `enlargeEdit` after a ⌥ insert: plain `( )`/`[ ]` around a `\frac/\sqrt/\sum…` → `\left( \right)` (separate undo
  step). (6) ⌥ just above/below the glyphs → the whole side of the relation at that x (`renderedSide`); above a glyph,
  `elementFromPoint` gives mjx-math / mtd / mstyle, which used to mean "whole equation". Inside `\sqrt` the sqrt box is hit,
  so that still gives the root. Checked in a hidden second Obsidian (own profile, port 9334, Latex Suite + Roy's
  snippets): `x=3/4` on a new row → `x &= \frac{3}{4}`, `&1/2` → `& \frac{1}{2}`, `>=1 =>` → `\geq 1 \implies`,
  `x  y` → `x\quad y` (text outside math untouched), insert into `0.5(|+8)`, hover probes on a plain and an aligned
  block, export with the dialog stubbed (default path, remembered folder, cancel). `dev/cdp.mjs` takes `CDP_PORT`.
- 2026-12-10 — Roy, first real use: (a) ⌥ hover "too sensitive to the whole block": `renderedSide` gave up (→ whole
  equation) whenever x fell in a gap between atoms — MathJax's spacing around `=` and `+` belongs to no atom's box — or
  y missed every `mtr`. Now it takes the nearest non-sign atom and the nearest row; only beside the equation is it the
  whole block (probe grid over two blocks: whole only left/right of them). (b) Double space still gave ".": the old
  handler expected `". "` over the space; the fix checks the result instead (old char before the cursor " " and new
  text there ". "), whatever shape the change arrives in. Checked by editing CM's DOM text node to ". " (→ `\quad`) and
  " ." (a typed dot, kept). A real macOS substitution couldn't be produced: background CGEvent keys from cua landed
  scrambled. Roy to confirm.
- 2026-12-11 — **v0.11 iPad** (Roy: "function like it does on my Mac, with a keyboard attached"). No on-screen buttons; export
  stays on desktop (no pandoc/LaTeX there). The Mac mouse code is untouched; `touch()` sits beside it. Why each part exists:
  (1) a tap moves the cursor before its mousedown, so the term would land at the tap → ⌥ touch is taken at `touchstart`;
  ⌥ is read from the key events too (Chromium's simulated touches carry no `altKey`; iPadOS not known). (2) Excalidraw handles double
  taps itself and prevents the first touch on iOS, so no `dblclick` → `touch()` counts taps, opens the label on release.
  (3) A prevented touch sends no click, so `swallowClick` ate the next real tap → reset on every pointerdown. (4) Obsidian's
  `.is-tablet button:not(.clickable-icon)` padding crushed the strip → same specificity in `styles.css`. (5) `syncScroll is not a function`
  from the label editor's owner → no-op added. Lookbehind regexes need iPadOS 16.4.
  Checked in real Obsidian 1.15.1 (Xvfb) with `app.emulateMobile(true)` + CDP `Input.dispatchTouchEvent`, with Latex Suite, Excalidraw and Extras:
  ⌥ tap rendered/raw, ⌥ drag, plain tap, T, K, strip, axes, double-tap edit; then mouse picking on desktop. Traps: Excalidraw's
  welcome dialog swallows the first taps; `Platform.isDesktopApp` stays true in emulation, so hidden export is a unit test only.
  Released before a real-iPad check at Roy's request; Roy then went through the checklist on his iPad (⌥ tap, trackpad, Enter,
  double space, T, double-tap edit, K): "Works".
- 2026-12-13 — Roy: "fix this" on `pc_1+\frac{(1-p)c_2}{1+r} = 1`, `c_2 = 0 \iff …`, `c_1 = 0 \iff …`. Rows 2–3 are new
  statements, not `= …` steps, but `liveAlign` lined them up at `=`, so they hung under row 1's long left side. Roy chose
  **flush left**: a later row with its own left side (`x = 1` or Chalk's `&x = 1`, not `x &= 1` lined up by hand, not
  `= …`/`\iff …`) turns the block into a left-lined list (`ownSide` in `alignRows`; `liveAlign` now rewrites the other
  rows' lines instead of moving the row's `&`). Hand-aligned blocks are never flipped on leave. His 13-12-26 block
  rewritten by hand. Unit tests only, not re-checked in Obsidian.
- 2026-12-24 — Roy's exported recitation: an Excalidraw drawing ran off the page's left edge. Cause: pandoc wraps an image
  in `\pandocbounded` (shrink to the line/page) only when it has **no** width, and Chalk gives every drawing one (so does
  `![[x|868]]`). Fix: `shapeAst` wraps images that have a width in the same macro; smaller ones keep their size. Same
  page: payoffs like `0.4, -0.4` in a table printed as `0.4- ,0.4` (a cell with no Hebrew still took the page's RTL) →
  Hebrew-free cells go in `\foreignlanguage{english}` (`shapeCells`). Trap: replacing a node inside `each()` with a wrapper
  that holds a copy of it recurses forever → collect first. Also `<br>` was dropped (pandoc's LaTeX writer skips HTML), so
  a cell's lines ran together → `LineBreak`; but pandoc then stretches a narrow table to the full page width, so in
  those tables the lines are stacked in a small `tabular` instead. Checked by re-exporting Roy's 24-12-26_2 from his real
  Obsidian (`showSaveDialog` stubbed over CDP): 4 drawings fit, all payoffs right. Open: a cell mixing Hebrew and a
  plain `-3` still puts the minus on the wrong side (`$-3$` is fine). "Failed to load plugin chalk" showed once when the
  plugin was toggled over CDP right after install; not reproduced on a second toggle or a fresh start, cause unknown.
