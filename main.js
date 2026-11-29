// Chalk (formerly MathPick) — writing and teaching math in Obsidian. Math-o-mir-style term picking:
// Option+click a term in raw LaTeX  → that term is inserted at the cursor.
// Option+drag over raw text         → the dragged span is inserted.
// Option+click a rendered equation  → the term under the click (whole equation on an operator or blank).
// Also: math stays left-to-right inside Hebrew (RTL) lines, both in the source and when rendered.
// Derivations: Enter at the end of a $$ block adds a row, lined up at "=" (aligned written for you);
// Enter on the empty row ends it. Command "Merge into one derivation" joins a run of $$ blocks.
const { Plugin, MarkdownView, Notice, loadMathJax } = require("obsidian");
const { EditorView, Decoration, ViewPlugin, Direction, keymap } = require("@codemirror/view");
const { RangeSetBuilder, Prec } = require("@codemirror/state");

// ---------- pure LaTeX term picker (tested in test.js) ----------

// Commands whose {args} are part of the term itself (clicking inside gives the whole term).
const DECOR = /^\\(underline|overline|hat|bar|tilde|dot|ddot|vec|widehat|widetilde|mathbb|mathcal|mathrm|mathbf|boldsymbol|operatorname\*?|text)$/;

function cmdEnd(s, i) { // s[i] === "\\"
  let j = i + 1;
  if (/[A-Za-z]/.test(s[j] || "")) { while (/[A-Za-z]/.test(s[j] || "")) j++; if (s[j] === "*") j++; }
  else j++;
  return j;
}
const skipWs = (s, j) => { while (s[j] === " ") j++; return j; };

// End index after the closer matching opener o at i. Other commands (\{, \lambda…) are skipped whole.
function close(s, i, o, c) {
  let d = 0;
  for (let j = i; j < s.length;) {
    if (s.startsWith(o, j)) { d++; j += o.length; }
    else if (s.startsWith(c, j)) { j += c.length; if (--d === 0) return j; }
    else if (s[j] === "\\") j = cmdEnd(s, j);
    else j++;
  }
  return s.length;
}

function arg(s, j) { // one sub/superscript argument
  j = skipWs(s, j);
  if (s[j] === "{") return close(s, j, "{", "}");
  if (s[j] === "\\") return cmdEnd(s, j);
  return j + 1;
}

// One term starting at i: {s, e, inner: [[a,b]...]} — inner ranges are recursed into.
function readTerm(s, i) {
  const c = s[i];
  let j, inner = [], callable = false;
  if (c === "\\") {
    const k = cmdEnd(s, i), name = s.slice(i, k);
    if (name === "\\left") {
      const d = s[k] === "\\" ? cmdEnd(s, k) : k + 1;   // after the \left delimiter
      j = close(s, i, "\\left", "\\right");              // just after "\right"
      const r = j - 6;
      inner.push([d, r]);
      j = s[j] === "\\" ? cmdEnd(s, j) : j + 1;          // \right delimiter
    } else if (name === "\\{") {
      j = close(s, i, "\\{", "\\}");
      inner.push([i + 2, j - 2]);
    } else if (DECOR.test(name)) {
      j = k;
      while (s[skipWs(s, j)] === "{") j = close(s, skipWs(s, j), "{", "}");
      callable = true;
    } else if (/^\\[A-Za-z]+\*?$/.test(name)) {
      j = k;
      while (s[skipWs(s, j)] === "{") { const g = skipWs(s, j); j = close(s, g, "{", "}"); inner.push([g + 1, j - 1]); }
      callable = inner.length === 0;  // \lambda, \rho … ; \frac{..}{..} is a container
    } else return null;               // \, \; \\ etc.
  } else if (/[A-Za-z0-9]/.test(c)) {
    j = i + 1;
    if (/\d/.test(c)) while (/[\d.]/.test(s[j] || "")) j++;
    callable = /[A-Za-z]/.test(c);
  } else if (c === "{") { j = close(s, i, "{", "}"); inner.push([i + 1, j - 1]); }
  else if (c === "(" || c === "[") { j = close(s, i, c, c === "(" ? ")" : "]"); inner.push([i + 1, j - 1]); }
  else return null;
  for (;;) { // subscripts, superscripts, primes
    const k = skipWs(s, j);
    if (s[k] === "_" || s[k] === "^") j = arg(s, k + 1);
    else if (s[k] === "'") j = k + 1;
    else break;
  }
  // ponytail: "(...)" right after a symbol counts as a function argument only if it holds no
  // + - = < > , — so V_{u}(a) is one term but p_{T}(\rho+\lambda_{s}) is not. Ambiguous by nature.
  if (callable && s[j] === "(") {
    const k = close(s, j, "(", ")");
    if (!/[+\-=<>,]/.test(s.slice(j + 1, k - 1))) { inner.push([j + 1, k - 1]); j = k; }
  }
  return { s: i, e: j, inner };
}

// The innermost meaningful term of LaTeX string s that covers character index pos.
function pickTerm(s, pos, from = 0, to = s.length) {
  let i = from;
  while (i < to) {
    const t = readTerm(s, i);
    if (!t) { i++; continue; }
    if (pos >= t.s && pos < t.e) {
      for (const [a, b] of t.inner) if (pos >= a && pos < b) { const r = pickTerm(s, pos, a, b); if (r) return r; }
      return s.slice(t.s, t.e);
    }
    i = t.e;
  }
  return null;
}

// Math ranges in a markdown doc: [{from, to}] of the LaTeX between the delimiters.
function mathRanges(doc) {
  const out = [], re = /(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$|(?<!\\)\$((?:\\.|[^$\\\n])+?)\$/g; // \$ is a literal dollar
  for (let m; (m = re.exec(doc));) {
    const d = m[1] !== undefined ? 2 : 1;
    out.push({ start: m.index, end: m.index + m[0].length, from: m.index + d, to: m.index + m[0].length - d, display: d === 2 });
  }
  return out;
}

// ---------- derivations: rows of a $$ block lined up at their first relation (tested in test.js) ----------

const REL = new Set(["\\le", "\\leq", "\\ge", "\\geq", "\\leqslant", "\\geqslant", "\\approx", "\\equiv", "\\ne", "\\neq",
  "\\iff", "\\implies", "\\Rightarrow", "\\Leftrightarrow"]);
const WRAP = /^\\begin\{(aligned|align\*?)\}([\s\S]*)\\end\{\1\}$/;   // Chalk writes aligned; Roy's old notes have align
const OTHER_ENV = /\\begin\{(align|alignat|gather|equation|multline|split|eqnarray)\*?\}/;  // display envs Chalk leaves alone

// Depth-0 view of a LaTeX row: braces, \left…\right and \begin…\end are skipped whole.
// rel = index of the first relation (":=" counts from the ":"), amp = has its own "&", breaks = indices of "\\".
function scan(s) {
  let depth = 0, rel = null, amp = false;
  const breaks = [];
  for (let j = 0; j < s.length;) {
    const c = s[j];
    if (c === "\\") {
      const k = cmdEnd(s, j), name = s.slice(j, k);
      if (name === "\\left" || name === "\\right") {
        depth += name === "\\left" ? 1 : -1;
        const d = skipWs(s, k);
        j = s[d] === "\\" ? cmdEnd(s, d) : d + 1;      // the delimiter, so \right> isn't a relation
        continue;
      }
      if (name === "\\begin" || name === "\\end") depth += name === "\\begin" ? 1 : -1;
      else if (depth === 0 && name === "\\\\") breaks.push(j);
      else if (depth === 0 && rel === null && REL.has(name)) rel = j;
      j = k;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (depth === 0 && c === "&") amp = true;
    else if (depth === 0 && rel === null && /[=<>]/.test(c)) rel = c === "=" && s[j - 1] === ":" ? j - 1 : j;
    j++;
  }
  return { rel, amp, breaks };
}

// One row with "&" before its first relation. A leading "&" (Chalk puts one on each new row) moves to the relation.
function alignRow(row) {
  let t = row.trim();
  const lead = t.startsWith("&");
  if (lead) t = t.slice(1).trimStart();
  t = wholeEquation(t);                         // an outer {…} hides the relation
  const { rel, amp } = scan(t);
  if (amp) return lead ? "&" + t : t;
  if (rel === null) return lead ? "&" + t : t;  // ponytail: a row with no relation stays as typed
  if (rel === 0) return "&" + t;
  return t.slice(0, rel).trimEnd() + " &" + t.slice(rel);
}

// Rows of a block's LaTeX: unwraps aligned/align, splits at top-level \\, drops empty rows (the stray leading \\).
function rowsOf(tex) {
  tex = tex.trim();
  const w = WRAP.exec(tex);
  if (w) tex = w[2];
  const rows = [];
  let a = 0;
  for (const b of [...scan(tex).breaks, tex.length]) { rows.push(tex.slice(a, b).trim()); a = b + 2; }
  return rows.filter((r) => r.replace(/^&/, "").trim());
}

const head = "$$\n\\begin{aligned}\n", tail = "\n\\end{aligned}\n$$";
const derivation = (rows) => head + rows.map(alignRow).join(" \\\\\n") + tail;

// Enter inside a $$ block, at the end of its last row → {from, to, insert, cursor}, or null for a plain Enter.
// Wraps the block in aligned the first time; Enter on an empty last row ends the derivation below the block.
function enterEdit(doc, pos) {
  const r = mathRanges(doc).find((m) => m.display && pos >= m.from && pos <= m.to);
  if (!r) return null;
  const tex = doc.slice(r.from, r.to), k = pos - r.from, rest = tex.slice(k);
  const line = tex.slice(tex.lastIndexOf("\n", k - 1) + 1, k).trim();
  const wrapped = /^\\begin\{aligned\}/.test(tex.trim()) && WRAP.test(tex.trim());
  if (wrapped ? !/^\s*\\end\{aligned\}\s*$/.test(rest) : /\S/.test(rest) || OTHER_ENV.test(tex)) return null;
  const rows = rowsOf(tex);
  if (!rows.length) return null;
  if (line === "" || line === "&") {
    if (!wrapped) return null;
    const text = derivation(rows);
    return { from: r.start, to: r.end, insert: text + "\n", cursor: r.start + text.length + 1 };
  }
  const before = head + rows.map(alignRow).join(" \\\\\n") + " \\\\\n&";
  return { from: r.start, to: r.end, insert: before + tail, cursor: r.start + before.length };
}

// The run of $$ blocks around pos (only blank lines between them) → one aligned block. {from, to, insert} or {error}.
function mergeEdit(doc, pos) {
  const ds = mathRanges(doc).filter((m) => m.display);
  const i = ds.findIndex((m) => pos >= m.start && pos <= m.end);
  if (i < 0) return { error: "Put the cursor in a $$ block." };
  let a = i, b = i;
  while (a > 0 && !/\S/.test(doc.slice(ds[a - 1].end, ds[a].start))) a--;
  while (b < ds.length - 1 && !/\S/.test(doc.slice(ds[b].end, ds[b + 1].start))) b++;
  const texs = ds.slice(a, b + 1).map((m) => doc.slice(m.from, m.to).trim());
  if (texs.some((t) => /\\(tag|label)\b/.test(t))) return { error: "A block has \\tag or \\label, which aligned can't hold." };
  if (texs.some((t) => OTHER_ENV.test(t) && !WRAP.test(t))) return { error: "A block uses another environment (gather, equation…)." };
  return { from: ds[a].start, to: ds[b].end, insert: derivation(texs.flatMap(rowsOf)) };
}

function wholeEquation(tex) {
  tex = tex.trim();
  if (tex.startsWith("{") && close(tex, 0, "{", "}") === tex.length) tex = tex.slice(1, -1).trim();
  return tex;
}

// ---------- rendered math (MathJax 4 tags every output element with data-latex = its own LaTeX) ----------

const SCRIPT = /^mjx-(msub|msup|msubsup|munder|mover|munderover)$/i;  // sub/superscripts and accents
const WHOLE = /^mjx-(math|mtable|mtr|mlabeledtr|mtd)$/i;

// LaTeX of the term under a click in rendered math, by the pickTerm rule: scripts and accents belong to
// their base; a \left/\right fence gives its group. null → caller inserts the whole equation.
function renderedTerm(el) {
  let n = el && el.closest && el.closest("[data-latex]");
  if (!n) return null;
  for (let p = n; p && !WHOLE.test(p.tagName); p = p.parentElement)
    if (SCRIPT.test(p.tagName) && p.hasAttribute("data-latex")) n = p;   // outermost script wins
  if (/^mjx-mo$/i.test(n.tagName)) {
    const g = n.parentElement;
    if (!g || !/^\\left/.test(g.getAttribute("data-latex") || "")) return null;  // = + - … → whole equation
    n = g;
  }
  if (WHOLE.test(n.tagName)) return null;
  return wholeEquation(n.getAttribute("data-latex")) || null;
}

// ---------- editor: keep math left-to-right inside RTL lines ----------

const ltrMath = Decoration.mark({ bidiIsolate: Direction.LTR, attributes: { style: "direction: ltr; unicode-bidi: isolate" } });
function isolateMath(view) {  // shortcut: rescans the whole note on each edit; fine for notes, upgrade if huge notes lag
  const b = new RangeSetBuilder();
  for (const m of mathRanges(view.state.doc.toString())) b.add(m.start, m.end, ltrMath);
  return b.finish();
}
const rtlMath = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = isolateMath(view); }
  update(u) { if (u.docChanged) this.decorations = isolateMath(u.view); }
}, {
  // Same wiring as CodeMirror's own bidiIsolates(): outer decorations wrap the syntax-highlight spans (else each
  // token is isolated alone and nothing changes); the facet makes cursor motion treat the span as one LTR run.
  provide: (p) => {
    const d = (v) => v.plugin(p)?.decorations ?? Decoration.none;
    return [EditorView.outerDecorations.of(d), Prec.lowest(EditorView.bidiIsolatedRanges.of(d))];
  },
});

// ---------- Obsidian glue ----------

class Chalk extends Plugin {
  onload() {
    this.drag = null;
    this.swallowClick = false;
    const opts = { capture: true };
    this.registerDomEvent(window, "mousedown", (e) => this.down(e), opts);
    this.registerDomEvent(window, "mouseup", (e) => this.up(e), opts);
    this.registerDomEvent(window, "click", (e) => {
      if (this.swallowClick) { this.swallowClick = false; this.stop(e); }
    }, opts);
    this.registerEditorExtension(rtlMath);
    this.registerEditorExtension(Prec.highest(keymap.of([{ key: "Enter", run: (view) => {
      const sel = view.state.selection;
      if (sel.ranges.length > 1 || !sel.main.empty || view.composing) return false;
      const ed = enterEdit(view.state.doc.toString(), sel.main.head);
      if (!ed) return false;
      view.dispatch({ changes: { from: ed.from, to: ed.to, insert: ed.insert }, selection: { anchor: ed.cursor },
        scrollIntoView: true, userEvent: "input" });
      return true;
    } }])));
    this.addCommand({ id: "merge-derivation", name: "Merge into one derivation", editorCallback: (editor) => {
      const ed = mergeEdit(editor.getValue(), editor.posToOffset(editor.getCursor()));
      if (ed.error) return new Notice(ed.error);
      editor.replaceRange(ed.insert, editor.offsetToPos(ed.from), editor.offsetToPos(ed.to));
    } });
    this.app.workspace.onLayoutReady(() => this.hebrewText());
  }

  // \text{מחיר} comes out letter-reversed unless MathJax sets text in the surrounding font as one run.
  async hebrewText() {
    await loadMathJax();
    const o = window.MathJax?.startup?.output?.options;
    if (!o) return;
    o.mtextInheritFont = true;
    this.register(() => { o.mtextInheritFont = false; });  // MathJax's default
  }

  stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }

  insert(text) {
    const editor = this.target;
    if (!editor || !text) return;
    editor.replaceSelection(text);
    editor.focus();
  }

  down(e) {
    if (!e.altKey || e.button !== 0) return;
    const cmEl = e.target.closest && e.target.closest(".cm-editor");
    if (!cmEl || e.target.closest(".cm-tooltip")) return; // Reading mode; Latex Suite's math-preview popup
    const view = EditorView.findFromDOM(cmEl);
    const md = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !md) return;
    const doc = view.state.doc.toString();

    const widget = e.target.closest(".math, .cm-embed-block");
    if (widget) {                                       // rendered equation → term under the click
      const p = view.posAtDOM(widget);
      const r = mathRanges(doc).find((m) => p >= m.start && p <= m.end);
      if (!r) return;
      this.stop(e); this.swallowClick = true;
      this.target = md.editor;
      this.insert(renderedTerm(e.target) || wholeEquation(doc.slice(r.from, r.to)));
      return;
    }

    const pos = this.charAt(view, e);
    if (pos == null || !mathRanges(doc).some((m) => pos >= m.from && pos < m.to)) return;
    this.stop(e); this.swallowClick = true;
    this.target = md.editor;
    this.drag = { view, doc, pos, x: e.clientX, y: e.clientY };
  }

  up(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.stop(e);
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) {
      const r = mathRanges(d.doc).find((m) => d.pos >= m.from && d.pos < m.to);
      const t = pickTerm(d.doc.slice(r.from, r.to), d.pos - r.from);
      this.insert(t);
    } else {
      const p2 = d.view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (p2 == null) return;
      this.insert(d.doc.slice(Math.min(d.pos, p2), Math.max(d.pos, p2)).trim());
    }
  }

  // Index of the character under the mouse (posAtCoords gives the nearest gap between chars).
  charAt(view, e) {
    let pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos == null) return null;
    const c = view.coordsAtPos(pos);
    if (c && e.clientX < c.left && pos > 0) pos--;
    return pos;
  }
}

module.exports = Chalk;
module.exports.pickTerm = pickTerm;
module.exports.mathRanges = mathRanges;
module.exports.wholeEquation = wholeEquation;
module.exports.renderedTerm = renderedTerm;
module.exports.alignRow = alignRow;
module.exports.rowsOf = rowsOf;
module.exports.enterEdit = enterEdit;
module.exports.mergeEdit = mergeEdit;
