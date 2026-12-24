# Chalk

An Obsidian plugin for writing and teaching math. You can pick LaTeX terms by clicking, write derivations without typing
`align`, export problem sets, recitation handouts and beamer slides to PDF, and draw graphs in Excalidraw with LaTeX
labels. Works on desktop and on iPad with a keyboard (no PDF export there: see [iPad](#ipad)). Right-to-left (Hebrew) notes are supported too: see [RTL support](#rtl-support).

## Cheatsheet

| Do | Get |
|---|---|
| **⌥ click** math, raw or rendered | The item under the click is inserted at the cursor: the whole product between `+`, `−`, `=` and commas (`\mu q_{2}`, `q_{2}(1-\mu)`). A numerator or denominator gives all of it; the fraction bar gives the fraction. `=` gives its right side, `+`/`−` the signed item after it, a bracket or `√` its group. Holding ⌥ draws a box around what a click would take. Just above or below the symbols (rendered math) gives the whole side of the `=` there; a blank spot beside the equation gives all of it. Inserting a fraction or root inside plain `( )` or `[ ]` turns them into `\left( … \right)`. |
| **⌥⌘ click** | Just the single symbol under the click, with its sub/superscripts. |
| **⌥ drag** over raw LaTeX | The dragged span is inserted at the cursor. |
| **Enter** at the end of a `$$` block | The block becomes `aligned`, with `&` before the first relation, and a new `&` row opens (also from inside a `\frac{…}{…}` that ends the row). A new row lines up at its `=` as soon as you type it. **Enter** at the end of a middle row opens a row below it. **Enter** on an empty row ends the derivation. Clicking or arrowing out lines up the row you typed and drops empty rows. Rows you line up on the left (`& IR_1: …` on the first row) stay as typed. **Shift+Enter** is a plain newline. |
| Two spaces in math | `\quad`. |
| A digit or `/` right after `=`, `&`, `\geq`… in math | A space goes in first, so `/` doesn't pull the sign into the fraction and `\geq1` doesn't become `\geq_{1}`. |
| ⌘P **Merge into one derivation** | The `$$` blocks around the cursor (only blank lines between them) become one `aligned` block. |
| A new note (setting, off by default) | It is named by date: `DD-MM-YY`, then `_2`, `_3`. |
| ⌘P **Set note preset** | Adds front matter `chalk: recitation \| problem-set \| notes \| slides`. |
| `----` (recitation) | Starts the next question ("Question N."). In problem-set notes, `#` is a question and `##` a part. |
| ⌘P **New question** | Inserts `----`, a line for the screenshot, and `Solution:`. |
| A `Solution:` line | The solution runs to the next `----` or heading. It is tinted in the editor, framed in the PDF, and left out of the PDF without solutions. `> [!solution]` also works. |
| Paste a screenshot into a question | `Solution:` is added below it, if the question has none yet. |
| Type `tag` in a `$$` block | It becomes `\tag{N}`, numbered in order through the note (the later tags renumber). In an `aligned` block it goes after `\end{aligned}`. Equations are otherwise unnumbered, in the editor and the PDF. |
| ⌘P **Export PDF** / **…without solutions** | Asks where to save `<note>.pdf` / `<note> - questions.pdf` (first next to the note, then where that note's last export went) and builds it with pandoc + LuaLaTeX. |
| **Export PDF** with `chalk: slides` | Writes a plain beamer `.tex`, its images and its PDF where you save it (first offered: `<note> slides/`). `#` makes a section, `##` a slide, `----` an untitled slide, and a `. . .` line a pause. A `.tex` you have edited is never overwritten. |
| ⌘P **Save selection as snippet** / **Snippets** | Saves a Latex Suite snippet (default trigger `;…`, options `mA`), or opens a searchable table with New / Edit / Delete. |
| Excalidraw: **T**, then click | Opens a LaTeX label editor; your Latex Suite snippets work in it. **Enter** places the label in the current colour, **Esc** cancels. Double-click a label to edit it. |
| Excalidraw strip (left edge) | Your colours (set in Settings) and solid / dashed / dotted, for the next stroke and the selection. The axes button: click the origin, then type the y label, Enter, the x label, Enter. |
| Excalidraw: **K** | Laser pointer (it also has a toolbar button). |
| Excalidraw: **D** | Draw (the pencil), instead of Excalidraw's **P**, which does nothing. The diamond is **3**. |

## Demos

### ⌥ click a rendered term

![Option+click a rendered equation](docs/pick-rendered.gif)

### ⌥ click / ⌥ drag raw LaTeX

![Option+click and Option+drag in raw LaTeX](docs/pick-raw.gif)

### Derivations: Enter

![Enter turns a display block into an aligned derivation](docs/derivation.gif)

### Merge into one derivation

![Merge separate display blocks](docs/merge.gif)

### Recitation: preset, question, solution, PDF

![Recitation preset to PDF](docs/recitation.gif)

### Snippets

![Save selection as snippet, the table, the trigger](docs/snippets.gif)

### Date names

![New note named by date](docs/date-name.gif)

### Slides

![Slides preset to beamer PDF](docs/slides.gif)

Start from [templates/slides.md](templates/slides.md): a sample talk where each slide shows one feature.

### Excalidraw

![Strip, axes, LaTeX label, laser](docs/excalidraw.gif)

## Needs

- Obsidian (tested on desktop 1.15 and on an iPad).
- [Latex Suite](https://github.com/artisticat1/obsidian-latex-suite) for snippets.
- [Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin) with **Excalidraw Extras** for LaTeX labels.
- For PDF export (desktop only): [pandoc](https://pandoc.org) and LuaLaTeX.

To install by hand, copy `main.js`, `manifest.json` and `styles.css` from the latest
[release](https://github.com/roykisluk/Chalk/releases) into `<vault>/.obsidian/plugins/chalk/`, then enable Chalk
under Settings → Community plugins.

Settings → Chalk: name new notes by date, hide Excalidraw's shape tools (rectangle, diamond, ellipse, image, sticky
note; their keys still work, the diamond's is **3**), and the strip's colours. The first two are off by default.

From the terminal: `node dev/export.js note.md out.pdf [--no-solutions]`. To re-record the GIFs, start Obsidian with
`--remote-debugging-port=9333` and run `node dev/demo.mjs all`.

## iPad

With a keyboard attached, the keys are the same as on a Mac:

- **⌥ tap** or **⌥ drag** with a finger or Pencil picks math, like ⌥ click and ⌥ drag with a trackpad.
- In Excalidraw, **T** then a tap opens the label editor, and a double tap on a label edits it.
- PDF and slides export need pandoc and LaTeX, so those commands appear on desktop only.

Needs iPadOS 16.4 or later. Without a keyboard there is no way to hold ⌥, so picking isn't available.

## RTL support

Chalk was built for Hebrew teaching notes, and right-to-left notes work throughout:

- Math stays left-to-right in RTL lines, in the source and rendered, and `\text{…}` in Hebrew isn't letter-reversed.
- A note with Hebrew text is a Hebrew note, with no setting needed: questions read "שאלה N:", parts "א.", the
  solution marker is `פתרון:`. Notes without Hebrew are English. `lang: he` or `lang: en` in the front matter overrides.
- A Hebrew note's PDF is set right-to-left in David CLM / Nachlieli CLM (the `culmus` fonts, in TeX Live), with the math LTR.
- In Excalidraw, a Hebrew label stays plain text, and **T**, **K** and **D** work on the Hebrew keyboard layout.
- Slides are English only for now.

![Math stays left-to-right in a Hebrew note](docs/hebrew.gif)
