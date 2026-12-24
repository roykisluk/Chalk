// Chalk (formerly MathPick) — writing and teaching math in Obsidian. Math-o-mir-style term picking:
// Option+click a term in raw LaTeX  → that term is inserted at the cursor.
// Option+drag over raw text         → the dragged span is inserted.
// Option+click a rendered equation  → the term under the click (whole equation on an operator or blank).
// Also: math stays left-to-right inside Hebrew (RTL) lines, both in the source and when rendered.
// Derivations: Enter at the end of a $$ block adds a row, lined up at "=" (aligned written for you);
// Enter on the empty row ends it. Command "Merge into one derivation" joins a run of $$ blocks.
// Export PDF: pandoc + lualatex, by the note's preset (front matter "chalk: recitation | problem-set | notes | slides").
const { Plugin, MarkdownView, Notice, Modal, Setting, SuggestModal, TFolder, normalizePath, loadMathJax,
  setIcon, ItemView, PluginSettingTab, Platform } = require("obsidian");
const { EditorView, Decoration, ViewPlugin, WidgetType, Direction, keymap } = require("@codemirror/view");
const { RangeSetBuilder, Prec, EditorState, StateField } = require("@codemirror/state");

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
  // + - = < > , — so W_{h}(k) is one term but q_{A}(\delta+\mu_{n}) is not. Ambiguous by nature.
  if (callable && s[j] === "(") {
    const k = close(s, j, "(", ")");
    if (!/[+\-=<>,]/.test(s.slice(j + 1, k - 1))) { inner.push([j + 1, k - 1]); j = k; }
  }
  return { s: i, e: j, inner };
}

// The innermost meaningful term of LaTeX string s that covers character index pos: [start, end] or null.
function termSpan(s, pos, from = 0, to = s.length) {
  let i = from;
  while (i < to) {
    const t = readTerm(s, i);
    if (!t) { i++; continue; }
    if (pos >= t.s && pos < t.e) {
      for (const [a, b] of t.inner) if (pos >= a && pos < b) { const r = termSpan(s, pos, a, b); if (r) return r; }
      return [t.s, t.e];
    }
    i = t.e;
  }
  return null;
}
const pickTerm = (s, pos) => { const r = termSpan(s, pos); return r && s.slice(r[0], r[1]); };

// ---------- items (⌥ click): what sits between + − = , — the same rule for raw LaTeX and rendered math ----------

const MORE_REL = /^(:=|\\(to|gets|mapsto|sim|simeq|cong|propto|ll|gg|in|notin|subset|subseteq|supset|supseteq|lt|gt|rightarrow|leftarrow|Leftarrow|Longrightarrow|Longleftrightarrow|longrightarrow))$/;
// A LaTeX token's role in a row: "rel" (= < \leq \iff…), "add" (+ - \pm \mp), "sep" (, ; & : \\ \quad) or null (part of an item).
function kindOf(tok) {
  if (/^[=<>]$/.test(tok) || REL.has(tok) || MORE_REL.test(tok)) return "rel";
  if (/^([+\-−]|\\pm|\\mp)$/.test(tok)) return "add";
  if (/^([,;&:]|\\\\|\\q?quad|\\begin|\\end)$/.test(tok)) return "sep";
  return null;
}

// Items of a list of atoms (each with .kind: "rel" | "add" | "sep" | null, and .open/.close for flat brackets) →
// [first, last] atom indices for a click on atom k, or null (the caller takes the whole equation):
// an item → the run between signs; "=" → its right side, to the next relation; "+"/"−" → the signed item after it.
// Flat brackets (rendered "(" … ")") make their own level: a click inside stays inside, a bracket gives the group.
function itemRun(atoms, k) {
  const depth = [];
  for (let i = 0, d = 0; i < atoms.length; i++) { if (atoms[i].close) d--; depth.push(d); if (atoms[i].open) d++; }
  const mate = (i) => {   // the matching bracket of atom i
    const step = atoms[i].open ? 1 : -1;
    for (let j = i + step; j >= 0 && j < atoms.length; j += step) if (depth[j] === depth[i] && (atoms[j].open || atoms[j].close)) return j;
    return i;
  };
  const a = atoms[k];
  if (a.open || a.close) { const m = mate(k); return [Math.min(k, m), Math.max(k, m)]; }
  const d = depth[k];
  const right = (j, stop) => {   // a bracket group next to an item belongs to it: q_2(1-\mu)
    for (let n = j + 1; n < atoms.length && depth[n] >= d && !atoms[n].close; n = j + 1)
      if (atoms[n].open) j = mate(n); else if (stop(atoms[n].kind)) break; else j = n;
    return j;
  };
  const left = (j) => {
    for (let n = j - 1; n >= 0 && depth[n] >= d && !atoms[n].open; n = j - 1)
      if (atoms[n].close) j = mate(n); else if (atoms[n].kind) break; else j = n;
    return j;
  };
  if (a.kind === "rel" || a.kind === "add") {
    const end = right(k, a.kind === "rel" ? (x) => x === "rel" || x === "sep" : (x) => !!x);
    return end === k ? null : [a.kind === "rel" ? k + 1 : k, end];
  }
  if (a.kind) {     // a comma or & inside brackets → the bracket group
    for (let j = k - 1; j >= 0; j--) if (atoms[j].open && depth[j] === d - 1) return [j, mate(j)];
    return null;
  }
  return [left(k), right(k, (x) => !!x)];
}

// Raw LaTeX: atoms of s[from, to): terms (readTerm), tokens with a kind, and lone characters (| ! .).
function atomsOf(s, from, to) {
  const out = [];
  for (let i = from; i < to;) {
    if (/\s/.test(s[i])) { i++; continue; }
    let e = i + 1, kind = null;
    if (s[i] === "\\") { e = cmdEnd(s, i); kind = kindOf(s.slice(i, e)); if (/^\\(begin|end)$/.test(s.slice(i, e)) && s[skipWs(s, e)] === "{") e = close(s, skipWs(s, e), "{", "}"); }
    else if (s[i] === ":" && s[i + 1] === "=") { e = i + 2; kind = "rel"; }
    else kind = kindOf(s[i]);
    if (!kind && /^\\[,;:! ]$/.test(s.slice(i, e))) { i = e; continue; }   // a thin space is part of the item
    const t = !kind && readTerm(s, i);
    out.push(t ? { ...t, kind: null } : { s: i, e: Math.min(e, to), inner: [], kind });
    i = t ? t.e : e;
  }
  return out;
}
const FRAC = /^\\[dtc]?frac\b/;

// The deepest fraction part (numerator or denominator) around pos inside s[from, to) → [a, b] or null.
function fracPart(s, pos, from, to) {
  const t = atomsOf(s, from, to).find((x) => pos >= x.s && pos < x.e);
  const inn = t && t.inner.find(([a, b]) => pos >= a && pos < b);
  if (!inn) return null;
  return fracPart(s, pos, inn[0], inn[1]) || (FRAC.test(s.slice(t.s, t.e)) ? inn : null);
}

// ⌥ click in raw LaTeX: the item under character pos → [start, end] (trimmed) or null.
// A fraction part gives the whole numerator/denominator; \frac itself, a bracket or \sqrt gives that group.
function itemSpan(s, pos, from = 0, to = s.length) {
  const atoms = atomsOf(s, from, to), k = atoms.findIndex((x) => pos >= x.s && pos < x.e);
  if (k < 0) return null;
  const t = atoms[k], inn = t.inner.find(([a, b]) => pos >= a && pos < b);
  if (inn) {
    if (FRAC.test(s.slice(t.s, t.e))) return trimSpan(s, fracPart(s, pos, inn[0], inn[1]) || inn);
    const r = itemSpan(s, pos, inn[0], inn[1]);
    if (r) return r;
  }
  if (/^([({[]|\\(left|\{|sqrt|[dtc]?frac|binom)\b)/.test(s.slice(t.s, t.s + 6))) return [t.s, t.e];   // a group's own frame
  const r = itemRun(atoms, k);
  return r && trimSpan(s, [atoms[r[0]].s, atoms[r[1]].e]);
}
const trimSpan = (s, [a, b]) => { while (a < b && /\s/.test(s[a])) a++; while (b > a && /\s/.test(s[b - 1])) b--; return a < b ? [a, b] : null; };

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
// rel = index of the first relation (":=" counts from the ":"), amp = has its own "&", breaks = indices of "\\",
// depth = the nesting left open at the end.
function scan(s) {
  let depth = 0, rel = null, amp = false, ampAt = null;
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
    else if (depth === 0 && c === "&") { if (!amp) ampAt = j; amp = true; }
    else if (depth === 0 && rel === null && /[=<>]/.test(c)) rel = c === "=" && s[j - 1] === ":" ? j - 1 : j;
    j++;
  }
  return { rel, amp, ampAt, breaks, depth };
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

// Rows of a block's LaTeX: unwraps aligned/align, splits at top-level \\. rowsOf drops empty rows (a stray \\,
// Chalk's "&" row); allRows keeps them.
function allRows(tex) {
  tex = tex.trim();
  const w = WRAP.exec(tex);
  if (w) tex = w[2];
  const rows = [];
  let a = 0;
  for (const b of [...scan(tex).breaks, tex.length]) { rows.push(tex.slice(a, b).trim()); a = b + 2; }
  return rows;
}
const emptyRow = (r) => !r.replace(/^&/, "").trim();
const rowsOf = (tex) => allRows(tex).filter((r) => !emptyRow(r));

// A row without its first depth-0 "&".
const unamp = (r) => { const t = r.trim(), a = scan(t).ampAt; return a === null ? t : (t.slice(0, a).trimEnd() + " " + t.slice(a + 1).trimStart()).trim(); };
// A row after the first that starts a new statement: its own left side before the relation, not yet lined up by
// hand ("x = 1" or Chalk's "&x = 1"; "x &= 1" was lined up on purpose, "= 1" continues the chain).
const ownSide = (r) => { const s = r.trim().replace(/^&\s*/, ""), { rel, amp } = scan(s); return !amp && rel > 0; };

// Rows lined up at their relation — unless the block is lined up on the left (rows start with "&" and a term, as
// Roy types lists of constraints): its first row does, or two rows do. Chalk never puts "&" on a first row.
// A later row with its own left side (a new statement, not "= …") makes the block such a list (Roy, 2026-12-13).
function alignRows(rows) {
  const left = (r) => { const t = r.trim(); return t.startsWith("&") && !!t.slice(1).trim() && scan(t.slice(1).trim()).rel !== 0; };
  if (rows.length && (left(rows[0]) || rows.filter(left).length >= 2)) return rows.map((r) => r.trim());
  return rows.slice(1).some(ownSide) ? rows.map((r) => "&" + unamp(r)) : rows.map(alignRow);
}

// A block's own \tag{…} (depth 0: MathJax refuses one inside aligned, so it sits after \end{aligned}) →
// {body: tex without it, tag, at: where it was}; tag "" if none.
function splitTag(tex) {
  const re = /\s*\\tag\*?\{[^{}]*\}/g;
  for (let m; (m = re.exec(tex));)
    if (scan(tex.slice(0, m.index)).depth === 0) return { body: tex.slice(0, m.index) + tex.slice(m.index + m[0].length), tag: m[0].trim(), at: m.index, len: m[0].length };
  return { body: tex, tag: "", at: tex.length, len: 0 };
}

const head = "$$\n\\begin{aligned}\n", tail = (tag) => "\n\\end{aligned}" + (tag ? " " + tag : "") + "\n$$";
const derivation = (rows, tag) => head + alignRows(rows).join(" \\\\\n") + tail(tag);

// A $$ block inside a callout: q = the "> " before it on its line (or ""). unquote takes it off every line of the
// block's text, requote puts it back on every line Chalk writes.
function quoteOf(doc, start) {
  const ls = doc.lastIndexOf("\n", start - 1) + 1;
  return (/^[ \t]*(?:>[ \t]?)+/.exec(doc.slice(ls, start)) || [""])[0];
}
const unquote = (s, q) => (q ? s.replace(/\n[ \t]*(?:>[ \t]?)*/g, "\n") : s);
const requote = (s, q) => (q ? s.replace(/\n/g, "\n" + q) : s);

// Enter inside a $$ block at the end of a row → {from, to, insert, cursor}, or null for a plain Enter.
// Last row: wraps the block in aligned the first time and opens a new "&" row. A middle row of a derivation: a new
// "&" row below it. An empty row: ends the derivation below the block.
function enterEdit(doc, pos) {
  const r = mathRanges(doc).find((m) => m.display && pos >= m.from && pos <= m.to);
  if (!r) return null;
  const q = quoteOf(doc, r.start), raw = doc.slice(r.from, r.to);
  const { body: tex, tag, at, len } = splitTag(unquote(raw, q)), k0 = unquote(raw.slice(0, pos - r.from), q).length;
  let k = k0 <= at ? k0 : Math.max(at, k0 - len);
  k += /^[ \t]*(\}[ \t]*)*/.exec(tex.slice(k))[0].length;   // still inside \frac{…}{…|} at the end of the row: same as after it
  const rest = tex.slice(k), restLine = rest.split("\n")[0];
  const line = tex.slice(tex.lastIndexOf("\n", k - 1) + 1, k).trim();
  const wrapped = /^\\begin\{aligned\}/.test(tex.trim()) && WRAP.test(tex.trim());
  const last = /^\s*\\end\{aligned\}\s*$/.test(rest);
  const midRow = wrapped && !last && /^[ \t]*(\\\\)?[ \t]*$/.test(restLine) && /\\\\\s*$/.test(line + restLine) && !/\\begin\{aligned\}$/.test(line);
  if (wrapped ? !last && !midRow : /\S/.test(rest) || OTHER_ENV.test(tex)) return null;
  const rows = rowsOf(tex);
  if (!rows.length) return null;
  if (emptyRow(line.replace(/\\\\$/, ""))) {
    if (!wrapped) return null;
    const text = requote(derivation(rows, tag) + "\n", q);
    return { from: r.start, to: r.end, insert: text, cursor: r.start + text.length };
  }
  if (midRow) {                                         // a new row below this one; the rest stays as typed
    const end = pos + (k - Math.min(k0, k)) + restLine.length, ins = "\n" + q + "&";
    return { from: end, to: end, insert: ins + " \\\\", cursor: end + ins.length };
  }
  const before = requote(head + alignRows(rows).join(" \\\\\n") + " \\\\\n&", q);
  return { from: r.start, to: r.end, insert: before + requote(tail(tag), q), cursor: r.start + before.length };
}

// The cursor left a derivation (old → pos) → {from, to, insert} tidying it, or null: empty "&" rows (Chalk's row
// that Enter never closed) and a "\\" after the last row go, and a row still starting with Chalk's "&" (typed into,
// then clicked away) is lined up at its relation, as Enter would have done.
function leaveEdit(doc, old, pos) {
  const r = mathRanges(doc).find((m) => m.display && old >= m.start && old <= m.end);
  if (!r || (pos >= r.start && pos <= r.end)) return null;
  const q = quoteOf(doc, r.start), { body, tag } = splitTag(unquote(doc.slice(r.from, r.to), q));
  if (!/^\\begin\{aligned\}/.test(body.trim()) || !WRAP.test(body.trim())) return null;
  const all = allRows(body), rows = all.filter((x) => !emptyRow(x));
  const same = (x, y) => x.replace(/\s*&\s*/g, "&").trim() === y.replace(/\s*&\s*/g, "&").trim();   // spacing isn't a reason
  if (!rows.length || (all.length === rows.length && alignRows(rows).every((x, i) => same(x, rows[i])))) return null;
  return { from: r.start, to: r.end, insert: requote(derivation(rows, tag), q) };
}

// The run of $$ blocks around pos (only blank lines between them) → one aligned block. {from, to, insert} or {error}.
function mergeEdit(doc, pos) {
  const ds = mathRanges(doc).filter((m) => m.display);
  const i = ds.findIndex((m) => pos >= m.start && pos <= m.end);
  if (i < 0) return { error: "Put the cursor in a $$ block." };
  let a = i, b = i;
  const q = quoteOf(doc, ds[i].start), blank = (x, y) => !/\S/.test(unquote(doc.slice(x, y), q));
  while (a > 0 && blank(ds[a - 1].end, ds[a].start)) a--;
  while (b < ds.length - 1 && blank(ds[b].end, ds[b + 1].start)) b++;
  const parts = ds.slice(a, b + 1).map((m) => splitTag(unquote(doc.slice(m.from, m.to), q).trim())), tags = parts.filter((p) => p.tag);
  if (tags.length > 1) return { error: "Two blocks have a \\tag; one derivation takes one." };
  const texs = parts.map((p) => p.body.trim());
  if (texs.some((t) => /\\(tag|label)\b/.test(t))) return { error: "A block has \\tag or \\label inside, which aligned can't hold." };
  if (texs.some((t) => OTHER_ENV.test(t) && !WRAP.test(t))) return { error: "A block uses another environment (gather, equation…)." };
  return { from: ds[a].start, to: ds[b].end, insert: requote(derivation(texs.flatMap(rowsOf), tags[0]?.tag), q) };
}

// "tag" typed in a $$ block (its g about to go in at pos) → {changes} on the original doc, or null. "ta" becomes
// \tag{N}, N its place among the note's numbered tags, which are renumbered 1, 2, 3… in order (one undo). MathJax
// takes a \tag only at the top level, so typed inside aligned or braces it goes at the block's end. A block that
// already has a tag keeps it (the letters are typed as they are).
function tagEdit(doc, pos) {
  if (!/(^|[^A-Za-z\\])ta$/.test(doc.slice(Math.max(0, pos - 3), pos))) return null;
  const r = mathRanges(doc).find((m) => m.display && pos >= m.from && pos <= m.to);
  if (!r) return null;
  const tex = doc.slice(r.from, r.to);
  if (splitTag(tex).tag) return null;
  const inPlace = scan(tex.slice(0, pos - 2 - r.from)).depth === 0, at = inPlace ? pos : r.from + tex.replace(/[\s>]*$/, "").length;
  const tags = [...doc.matchAll(/\\tag\{(\d+)\}/g)].map((m) => ({ from: m.index + 5, to: m.index + 5 + m[1].length, n: +m[1] }));
  const n = tags.filter((t) => t.from < at).length + 1, changes = [];
  tags.forEach((t, i) => { const want = i + 1 + (t.from > at ? 1 : 0); if (want !== t.n) changes.push({ from: t.from, to: t.to, insert: String(want) }); });
  changes.push({ from: pos - 2, to: pos, insert: inPlace ? "\\tag{" + n + "}" : "" });
  if (!inPlace) changes.push({ from: at, insert: " \\tag{" + n + "}" });
  return { changes: changes.sort((a, b) => a.from - b.from) };
}

// The cursor's row in a derivation still starts with Chalk's "&" and now has its own left side and a relation (x
// typed, then =) → {changes} turning the other rows into a left-lined list, as Enter would, so the block lines up
// while it's typed. Left-lined lists (alignRows keeps them) are left alone. doc/pos are after the edit.
function liveAlign(doc, pos) {
  const ls = doc.lastIndexOf("\n", pos - 1) + 1, le = doc.indexOf("\n", pos) < 0 ? doc.length : doc.indexOf("\n", pos);
  const q = /^[ \t]*(?:>[ \t]?)*/.exec(doc.slice(ls, le))[0], lead = /^[ \t]*&[ \t]*/.exec(doc.slice(ls + q.length, le));
  if (!lead) return null;
  const rest = doc.slice(ls + q.length + lead[0].length, le), { rel, amp } = scan(rest);
  if (!rel || amp) return null;
  const r = mathRanges(doc).find((m) => m.display && pos >= m.from && pos <= m.to);
  if (!r) return null;
  const { body } = splitTag(unquote(doc.slice(r.from, r.to), quoteOf(doc, r.start)));
  if (!/^\\begin\{aligned\}/.test(body.trim()) || !WRAP.test(body.trim())) return null;
  const rows = rowsOf(body);
  const left = (x) => /^&\s*[^\s=<>]/.test(x.trim()) && !!scan(x.trim().slice(1)).rel, n = rows.filter(left).length;
  if (!rows.length || left(rows[0]) || n >= 2) return null;     // this row is the only one, so it's Chalk's new row
  const changes = [];                       // ponytail: one row per line, as Chalk writes them
  for (let a = r.from; a < r.to;) {
    let b = doc.indexOf("\n", a);
    if (b < 0 || b > r.to) b = r.to;
    const s = a + /^[ \t]*(?:>[ \t]?)*/.exec(doc.slice(a, b))[0].length, row = /^(.*?)(\s*\\\\\s*)?$/.exec(doc.slice(s, b))[1];
    if ((pos < a || pos > b) && row.trim() && !/^\\(begin|end)\{/.test(row.trim()) && !row.trim().startsWith("&"))
      changes.push({ from: s, to: s + row.length, insert: "&" + unamp(row) });
    a = b + 1;
  }
  return changes.length ? { changes } : null;
}

const inMath = (doc, pos) => mathRanges(doc).find((m) => pos >= m.from && pos <= m.to);
// pos inside a \text{…} of the math s (spaces there are real).
const inText = (s, k) => { const i = s.lastIndexOf("\\text{", k); return i >= 0 && close(s, i + 5, "{", "}") > k; };

// Space typed in math right after a space → "\quad " (the space stays the only typed char). {from, to, insert} or null.
function quadEdit(doc, pos) {
  const r = inMath(doc, pos);
  if (!r || doc[pos - 1] !== " " || doc[pos - 2] === "\\" || inText(doc.slice(r.from, r.to), pos - r.from)) return null;
  return { from: pos - 1, to: pos, insert: "\\quad " };
}

// About to type key at pos in math right after a relation or "&" → true if a space should go in first, so "/" doesn't
// pull the sign into a fraction and a digit isn't made its subscript (\geq1 → \geq_{1} by Latex Suite).
const REL_END = /(?:[=&<>]|\\(?:leq?|geq?|neq?|equiv|approx|sim|simeq|cong|propto|to|implies|impliedby|iff|Rightarrow|Leftarrow|Leftrightarrow|rightarrow|leftarrow|gg|ll|in|notin|subset|subseteq|supset|supseteq))$/;
function spaceFirst(doc, pos, key) {
  if (!/^[0-9/]$/.test(key)) return false;
  const r = inMath(doc, pos);
  return !!r && REL_END.test(doc.slice(r.from, pos)) && !inText(doc.slice(r.from, r.to), pos - r.from);
}

// pos just after a ⌥ click insert inside plain ( ) or [ ] whose content is now tall (\frac, \sqrt, \sum…) →
// {changes} making them \left( … \right), or null.
function enlargeEdit(doc, pos) {
  const r = inMath(doc, pos);
  if (!r) return null;
  const s = doc.slice(r.from, r.to), k = pos - r.from, stack = [];
  for (let i = 0; i < k; i++) {
    if (s[i] === "\\") { const e = cmdEnd(s, i); if (!/^\\(left|right|big|Big|bigg|Bigg)[lr]?$/.test(s.slice(i, e))) { i = e - 1; continue; }
      const d = skipWs(s, e); i = s[d] === "\\" ? cmdEnd(s, d) - 1 : d; continue; }
    if ("([{".includes(s[i])) stack.push(i);
    else if (")]}".includes(s[i])) stack.pop();
  }
  const o = stack.reverse().find((i) => s[i] !== "{");
  if (o === undefined) return null;
  const want = s[o] === "(" ? ")" : "]";
  let c = -1;
  for (let i = o + 1, d = 0; i < s.length; i++) {
    if (s[i] === "\\") { i = cmdEnd(s, i) - 1; continue; }
    if ("([{".includes(s[i])) d++;
    else if (")]}".includes(s[i])) { if (d === 0) { if (s[i] === want) c = i; break; } d--; }
  }
  if (c < 0 || !/\\(d?frac|sqrt|sum|prod|int|binom)\b/.test(s.slice(o + 1, c))) return null;
  return { changes: [{ from: r.from + o, insert: "\\left" }, { from: r.from + c, insert: "\\right" }] };
}

// A new note's name: today as DD-MM-YY (Roy's notes are named so), then _2, _3… while taken(name) says it exists.
function dateName(d, taken) {
  const two = (n) => String(n).padStart(2, "0"), base = two(d.getDate()) + "-" + two(d.getMonth() + 1) + "-" + two(d.getFullYear() % 100);
  let name = base;
  for (let n = 2; taken(name); n++) name = base + "_" + n;
  return name;
}

function wholeEquation(tex) {
  tex = tex.trim();
  if (tex.startsWith("{") && close(tex, 0, "{", "}") === tex.length) tex = tex.slice(1, -1).trim();
  return tex;
}

// ---------- Export PDF: note → pandoc JSON AST → reshaped here (tested in test.js) → lualatex ----------

// Presets (front matter "chalk: …"): the keys "Set note preset" adds, and whether the note is Hebrew by default.
const PRESETS = {
  recitation: { keys: ["course", "recitation", "date"], questions: true, desc: "---- starts the next question" },
  "problem-set": { keys: ["title", "course", "date"], questions: true, desc: "# is a question, ## a part; > [!solution] boxes" },
  notes: { keys: ["title", "author", "date"], desc: "Article, numbered sections" },
  slides: { keys: ["title", "author", "date"], desc: "## is a slide, ---- an untitled one, a \". . .\" line pauses (beamer)" },
};
const HEB = /[\u0590-\u05FF]/;
const presetOf = (fm, body) => (PRESETS[fm.chalk] ? fm.chalk : HEB.test(body) ? "recitation" : "notes");
const hebrewOf = (fm, text) => (fm.lang ? /^he/.test(fm.lang) : HEB.test(text));   // lang: he/en wins, else Hebrew text → Hebrew
const SEPARATOR = /^ {0,3}(-{3,}|\*{3,}|_{3,})[ \t]*$/;

// Obsidian-only markdown → what pandoc reads. Embeds become plain images with %-encoded targets (resolved later).
function exportText(md) {
  md = md.replace(/^---\n[\s\S]*?\n---[ \t]*(\n|$)/, "")         // front matter: passed separately
    .replace(/%%[\s\S]*?%%/g, "")                                  // Obsidian comments
    .replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, t, w) =>
      "![](" + encodeURIComponent(t.trim()).replace(/[()]/g, escape) + ")" + (/^\d+$/.test(w || "") ? "{width=" + w + "px}" : ""))
    .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, t, a) => a || t)
    .replace(new RegExp(SEPARATOR.source, "gm"), "\n$1")           // a rule, not a setext heading or list text
    .replace(/^[ \t]*\. \. \.[ \t]*$/gm, "\n. . .\n");                 // a slide pause is its own paragraph
  for (const r of mathRanges(md).reverse())                       // a blank line would end pandoc's $$ early
    if (r.display) md = md.slice(0, r.from) + md.slice(r.from, r.to).replace(/\n\s*\n/g, "\n") + md.slice(r.to);
  return md;
}

// A run of $$ blocks → LaTeX: one align*, plain rows lined up at "=". Unnumbered: a number is a \tag Roy typed
// (the "tag" trigger), on the row it ends. Blocks in gather/equation/… are kept as they are.
function displayTex(texs) {
  const out = [];
  let rows = [];
  const flush = () => { if (rows.length) out.push("\\begin{align*}\n" + rows.join(" \\\\\n") + "\n\\end{align*}"); rows = []; };
  for (let t of texs) {
    t = t.trim();
    if (!t) continue;
    if (OTHER_ENV.test(t) && !WRAP.test(t)) {
      flush();
      out.push(/^\\begin\{(?!split)/.test(t) ? t : "\\begin{equation*}\n" + t + "\n\\end{equation*}");
      continue;
    }
    const { body, tag } = splitTag(t), r = WRAP.test(body) ? rowsOf(body) : rowsOf(body).map(alignRow);   // align/aligned: "&" as typed
    if (tag && r.length) r[r.length - 1] += " " + tag;
    rows.push(...r);
  }
  flush();
  return out.join("\n");
}

const raw = (t, c) => ({ t, c: ["latex", c] });
const gap = (x) => x.t === "Space" || x.t === "SoftBreak" || x.t === "LineBreak";
const BOX_TITLE = { he: { solution: "פתרון", reminder: "תזכורת", note: "הערה", tip: "טיפ", example: "דוגמה", warning: "אזהרה" } };

function each(node, f) {  // every object in pandoc's JSON
  if (Array.isArray(node)) node.forEach((n) => each(n, f));
  else if (node && typeof node === "object") { f(node); each(node.c, f); }
}
function imageSources(ast) {
  const out = new Set();
  each(ast.blocks, (n) => { if (n.t === "Image") out.add(n.c[2][0]); });
  return [...out];
}

// Inlines: each run of display math (gaps between and around dropped) → one RawInline; "א." opening a line → bold.
function inlines(xs) {
  const out = [];
  let run = null, lineStart = true;
  for (const x of xs) {
    if (x.t === "Math" && x.c[0].t === "DisplayMath") {
      if (!run) { while (out.length && gap(out[out.length - 1])) out.pop(); out.push((run = [])); }
      run.push(x.c[1]);
      lineStart = true;
    } else if (run && gap(x)) continue;
    else {
      run = null;
      out.push(lineStart && x.t === "Str" && /^[א-ת]\.$/.test(x.c) ? { t: "Strong", c: [x] } : x);
      lineStart = x.t === "LineBreak";
    }
  }
  // A display that opens a paragraph gets an empty line above it from LaTeX; pull it back up.
  return out.map((x, i) => (Array.isArray(x) ? raw("RawInline", (i ? "" : "\\vspace{-\\baselineskip}\n") + displayTex(x)) : x));
}

// "> [!kind] title" → \begin{chalkbox}[kind]{title}; [!solution] is dropped when solutions are off.
function callout(b, o) {
  const first = b.c[0];
  const m = first && /^(Para|Plain)$/.test(first.t) && first.c[0] && first.c[0].t === "Str" && /^\[!([\w-]+)\][+-]?$/.exec(first.c[0].c);
  if (!m) { b.c = blocks(b.c, o); return [b]; }
  const kind = m[1].toLowerCase();
  if (kind === "solution" && !o.solutions) return [];
  const env = !o.slides ? "chalkbox" : kind === "warning" ? "alertblock" : kind === "example" ? "exampleblock" : "block";
  const rest = first.c.slice(1), br = rest.findIndex((x) => x.t === "LineBreak" || x.t === "SoftBreak");
  let title = br < 0 ? rest : rest.slice(0, br);
  while (title.length && gap(title[0])) title.shift();
  if (!title.length) {
    const t = (o.hebrew && BOX_TITLE.he[kind]) || kind[0].toUpperCase() + kind.slice(1);
    title = [{ t: "Str", c: t }];
  }
  const body = br < 0 ? b.c.slice(1) : [{ t: first.t, c: rest.slice(br + 1) }, ...b.c.slice(1)];
  const open = o.slides ? "\\begin{" + env + "}{" : "\\begin{chalkbox}[" + (/^(solution|reminder)$/.test(kind) ? kind : "chalk") + "]{";
  return [{ t: "Plain", c: [raw("RawInline", open), ...inlines(title), raw("RawInline", "}")] },
    ...blocks(body, o), raw("RawBlock", "\\end{" + env + "}")];
}

// An image embed was just inserted at pos (a pasted or dropped screenshot) → {from, insert, cursor} adding a "פתרון:"
// line below it, or null: only in notes with questions, and only if this question has no solution line yet.
const IMAGE = /!\[\[[^\]|]+\.(png|jpe?g|gif|webp|svg)(\|[^\]]*)?\]\]|!\[[^\]]*\]\([^)]+\.(png|jpe?g|gif|webp|svg)\)/i;
function pasteSolution(md, pos, inserted) {
  if (!IMAGE.test(inserted)) return null;
  const { fmText, fm } = noteMeta(md);
  if (!PRESETS[fm.chalk]?.questions) return null;
  const line = md.slice(0, pos).split("\n").length - 1, marks = [];
  let start = -1, stop = Infinity;                  // the question: between the ----/headings around the image
  eachLine(md, fmText, (i, l, plain) => {
    if (!plain) return;
    if (SEPARATOR.test(l) || /^#{1,6} /.test(l)) { if (i <= line) start = i; else stop = Math.min(stop, i); }
    else if (SOLUTION.test(l)) marks.push(i);
  });
  if (marks.some((i) => i > start && i < stop)) return null;
  const nl = md.indexOf("\n", pos + inserted.length), from = nl < 0 ? md.length : nl;
  const insert = "\n\n" + (hebrewOf(fm, md) ? "פתרון:" : "Solution:") + "\n";
  return { from, insert, cursor: from + insert.length };
}

// A "פתרון:" paragraph → the rest of its question (to the next ---- or heading) in a > [!solution] callout.
function markSolutions(bs) {
  const out = [];
  let box = null;
  for (const b of bs) {
    const x = /^(Para|Plain)$/.test(b.t) ? b.c : [], brk = (k) => k < 0 || k >= x.length || /Break$/.test(x[k].t);
    if (b.t === "HorizontalRule" || b.t === "Header") box = null;
    const j = x.findIndex((y, k) => y.t === "Str" && /^(פתרון|solution):$/i.test(y.c) && brk(k - 1) && brk(k + 1));
    if (j < 0) { (box ? box.c : out).push(b); continue; }
    if (j > 0) (box ? box.c : out).push({ t: b.t, c: x.slice(0, j - 1) });     // text before it (no blank line between)
    out.push((box = { t: "BlockQuote", c: [{ t: "Para", c: [{ t: "Str", c: "[!solution]" }] }] }));
    if (j + 2 <= x.length - 1) box.c.push({ t: b.t, c: x.slice(j + 2) });
  }
  return out;
}

function blocks(bs, o) {
  return bs.flatMap((b) => {
    if (b.t === "Para" || b.t === "Plain") b.c = inlines(b.c);
    else if (b.t === "Header") b.c[2] = inlines(b.c[2]);
    else if (b.t === "BlockQuote") return callout(b, o);
    else if (b.t === "BulletList") b.c = b.c.map((item) => blocks(item, o));
    else if (b.t === "OrderedList") b.c[1] = b.c[1].map((item) => blocks(item, o));
    else if (b.t === "Div") b.c[1] = blocks(b.c[1], o);
    return [b];
  });
}

// Table cells. With no Hebrew they read left to right in a Hebrew PDF too: "0.4, -0.4" came out as "0.4- ,0.4". A line
// break in a table that fits the page is stacked by hand: pandoc would stretch the whole table to the page width.
function shapeCells(table, hebrew) {
  const [, , specs, head, bodies, foot] = table.c, narrow = specs.every(([, w]) => w.t === "ColWidthDefault");
  for (const [, cells] of [...head[1], ...bodies.flatMap((b) => [...b[2], ...b[3]]), ...foot[1]])
    for (const cell of cells) for (const b of cell[4]) {
      if (!/^(Para|Plain)$/.test(b.t) || !b.c.length) continue;
      const ltr = hebrew && !HEB.test(JSON.stringify(b.c));
      if (narrow && b.c.some((x) => x.t === "LineBreak")) b.c = [raw("RawInline", "\\begin{tabular}[t]{@{}l@{}}"),
        ...b.c.map((x) => (x.t === "LineBreak" ? raw("RawInline", "\\\\{}") : x)), raw("RawInline", "\\end{tabular}")];
      if (ltr) b.c = [raw("RawInline", "\\foreignlanguage{english}{"), ...b.c, raw("RawInline", "}")];
    }
}

// o: {fm, text (the note, for the default preset), name, solutions, images: Map(src → file name in the export folder, or null)}. Mutates and returns ast.
function shapeAst(ast, o) {
  const fm = o.fm || {}, preset = presetOf(fm, o.text || "");
  const hebrew = hebrewOf(fm, o.text || "");
  o = { ...o, hebrew, slides: preset === "slides" };
  each(ast.blocks, (n) => {
    if (n.t !== "Image" || !o.images.has(n.c[2][0])) return;
    const f = o.images.get(n.c[2][0]);
    if (f) n.c[2][0] = f;
    else Object.assign(n, { t: "Code", c: [["", [], []], "[missing: " + decodeURIComponent(n.c[2][0]) + "]"] });
  });
  each(ast.blocks, (n) => { if (n.t === "RawInline" && /^<br\s*\/?>$/i.test(n.c[1])) { n.t = "LineBreak"; delete n.c; } });   // pandoc drops HTML
  let bs = blocks(PRESETS[preset].questions ? markSolutions(ast.blocks) : ast.blocks, o);
  if (o.slides) each(bs, (n) => {                   // plain beamer, for a later restyle: math unnumbered, images fit the slide
    if (n.t === "RawInline") n.c[1] = n.c[1].replace("\\vspace{-\\baselineskip}\n", "");
    // ponytail: every image fills a 0.7-height box (a set width is ignored); per-image sizes if sketches need them
    else if (n.t === "Image") Object.assign(n, raw("RawInline", "\\includegraphics[width=\\linewidth,height=0.7\\textheight,keepaspectratio]{" + n.c[2][0] + "}"));
  });
  else {                                            // pandoc shrinks an image to the page only when it has no width of its own
    const sized = [];                               // collected first: each() would walk into the wrapped copy
    each(bs, (n) => { if (n.t === "Image" && n.c[0][2].some(([k]) => k === "width")) sized.push(n); });
    for (const n of sized) Object.assign(n, { t: "Span", c: [["", [], []], [raw("RawInline", "\\pandocbounded{"), { ...n }, raw("RawInline", "}")]] });
  }
  each(bs, (n) => { if (n.t === "Table") shapeCells(n, hebrew); });
  if (preset === "recitation") {                    // each ---- starts the next question
    const segs = [[]];
    for (const b of bs) b.t === "HorizontalRule" ? segs.push([]) : segs[segs.length - 1].push(b);
    bs = segs.filter((s) => s.length).flatMap((s) => [raw("RawBlock", "\\question"), ...s]);
  }
  ast.blocks = bs;
  const str = (v) => ({ t: "MetaString", c: String(v) });
  const meta = {};
  // lang stays out: Chalk sets the language itself; pandoc's common.latex would load babel again ("Option clash").
  for (const [k, v] of Object.entries(fm)) if (k !== "lang" && v !== null && v !== "" && typeof v !== "object") meta[k] = typeof v === "boolean" ? { t: "MetaBool", c: v } : str(v);
  const title = fm.title || (preset === "recitation" && fm.recitation != null && fm.recitation !== ""
    ? (hebrew ? "פתרון תרגול " : "Recitation ") + fm.recitation : o.name);
  Object.assign(meta, { title: str(title), hebrew: { t: "MetaBool", c: hebrew }, questions: { t: "MetaBool", c: !!PRESETS[preset].questions } });
  ast.meta = meta;
  return ast;
}

const READ = "markdown+hard_line_breaks+lists_without_preceding_blankline-blank_before_header-blank_before_blockquote" +
  "-yaml_metadata_block-implicit_figures-raw_tex-auto_identifiers-multiline_tables-simple_tables-grid_tables";  // Obsidian has pipe tables only
// Homebrew's pandoc and MacTeX: Obsidian started from the Dock doesn't have them on PATH.
const TOOLS = "/opt/homebrew/bin:/usr/local/bin:/Library/TeX/texbin:";

// Writes the PDF to out → {missing: image links not found, warnings: pandoc's stderr}. Slides also write the beamer
// source (out with .tex) and its images beside the PDF.
// resolve(src) → Promise of {path} | {data: Buffer, ext, width (CSS px)} | null. dir: an empty scratch folder.
async function exportPdf({ text, fm, name, out, solutions, resolve, dir }) {
  const fs = require("fs"), path = require("path"), { execFile } = require("child_process");
  const run = (args) => new Promise((ok, fail) => execFile("pandoc", args,
    { cwd: dir, env: { ...process.env, PATH: TOOLS + (process.env.PATH || "") }, maxBuffer: 64 << 20 },
    (err, _o, e) => (err ? fail(new Error((e || err.message).trim())) : ok(e.trim()))));
  fs.writeFileSync(path.join(dir, "note.md"), exportText(text));
  const slides = presetOf(fm || {}, text) === "slides";
  fs.writeFileSync(path.join(dir, "chalk.latex"), slides ? BEAMER : TEMPLATE);
  await run(["note.md", "-f", READ, "-t", "json", "-o", "note.json"]);
  const ast = JSON.parse(fs.readFileSync(path.join(dir, "note.json"), "utf8"));
  const images = new Map(), widths = new Map();
  for (const src of imageSources(ast)) {
    if (/^https?:/.test(src)) continue;                // pandoc fetches these itself
    const r = await resolve(decodeURIComponent(src)).catch(() => null);
    if (!r) { images.set(src, null); continue; }
    const f = "img" + images.size + "." + (r.ext || path.extname(r.path).slice(1).toLowerCase());
    r.data ? fs.writeFileSync(path.join(dir, f), r.data) : fs.copyFileSync(r.path, path.join(dir, f));
    images.set(src, f);
    if (r.width) widths.set(f, r.width);
  }
  each(ast.blocks, (n) => {                           // drawings print at the size Obsidian shows them
    const w = n.t === "Image" && widths.get(images.get(n.c[2][0]));
    if (w && !n.c[0][2].some(([k]) => k === "width")) n.c[0][2].push(["width", w + "px"]);
  });
  shapeAst(ast, { fm, text, name, solutions, images });
  fs.writeFileSync(path.join(dir, "note.json"), JSON.stringify(ast));
  const args = ["note.json", "-f", "json", "--template=chalk.latex", ...(slides ? ["-t", "beamer", "--slide-level=2", "--syntax-highlighting=none"] : [])];
  if (slides) {
    await run([...args, "-o", out.replace(/\.pdf$/i, ".tex")]);
    for (const f of images.values()) if (f) fs.copyFileSync(path.join(dir, f), path.join(path.dirname(out), f));
  }
  const warnings = await run([...args, "-o", out, "--pdf-engine=lualatex"]);
  return { missing: [...images].filter(([, f]) => !f).map(([s]) => decodeURIComponent(s)), warnings };
}

// LaTeX template (pandoc syntax). Hebrew: David CLM text, Nachlieli CLM headings (TeX Live's culmus). mdframed, not
// tcolorbox (its frame shifts in RTL); lualatex, not xelatex (xelatex mirrors \tag as ")1(").
const TEMPLATE = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage{amsmath,amssymb,cancel}
$if(hebrew)$
\usepackage[bidi=basic,layout=sectioning.counters.lists.tabular,english,hebrew]{babel}
$else$
\usepackage[bidi=basic,hebrew,english]{babel}
\babelprovide[onchar=ids fonts]{hebrew}
$endif$
\babelfont{rm}{Latin Modern Roman}
\babelfont{sf}{Latin Modern Sans}
\babelfont[hebrew]{rm}{David CLM}
\babelfont[hebrew]{sf}{Nachlieli CLM}
\usepackage[margin=2.5cm]{geometry}
\setlength{\parindent}{0pt}
\setlength{\parskip}{4pt plus 2pt}
$common.latex()$
\usepackage{xcolor,mdframed,titlesec,fancyhdr}
$if(questions)$
\newcommand\hebletter[1]{\ifcase#1\or א\or ב\or ג\or ד\or ה\or ו\or ז\or ח\or ט\or י\fi}
$if(hebrew)$
\titleformat{\section}{\Large\bfseries\sffamily}{שאלה \thesection:}{0.5em}{}
\titleformat{\subsection}{\large\bfseries}{\hebletter{\value{subsection}}.}{0.5em}{}
$else$
\titleformat{\section}{\Large\bfseries\sffamily}{Question \thesection.}{0.5em}{}
\titleformat{\subsection}{\large\bfseries}{(\alph{subsection})}{0.5em}{}
$endif$
$endif$
\newcommand\question{\section{}}
\mdfdefinestyle{chalk}{linecolor=black!40,backgroundcolor=black!3,linewidth=0.6pt,innertopmargin=4pt,frametitlefont=\bfseries\sffamily}
\mdfdefinestyle{solution}{style=chalk,linecolor=blue!50!black,backgroundcolor=blue!3}
\mdfdefinestyle{reminder}{style=chalk,linecolor=orange!70!black,backgroundcolor=orange!4}
\newenvironment{chalkbox}[2][chalk]{\par\addvspace{6pt}\begin{mdframed}[style=#1,frametitle={#2}]}{\end{mdframed}\par\addvspace{4pt}}
\pagestyle{fancy}\fancyhf{}\renewcommand{\headrulewidth}{0pt}
\fancyhead[R]{\small\sffamily $if(hebrew)$$course$$else$$title$$endif$}\fancyhead[L]{\small\sffamily $if(hebrew)$$title$$else$$course$$endif$}
\fancyfoot[C]{\thepage}
$after-header-includes.latex()$
$hypersetup.latex()$
\begin{document}
\begin{center}
{\LARGE\bfseries\sffamily $title$\par}
$if(course)$\vspace{4pt}{\large $course$\par}$endif$
$if(author)$\vspace{2pt}{\small $author$\par}$endif$
$if(date)$\vspace{2pt}{\small $date$\par}$endif$
\end{center}
\vspace{1em}
$body$
\end{document}
`;

// Slides: plain beamer that pdflatex and lualatex both build, so a later pass can restyle it (Roy applies jambro).
const BEAMER = String.raw`% Sketch exported by Chalk from an Obsidian note. Plain beamer: restyle it (e.g. jambro) in place or in
% a copy of this whole folder. Chalk's next export overwrites this file only while it is unedited.
\documentclass[aspectratio=169,11pt]{beamer}
% The body needs these lines; keep them when you replace the preamble.
\usepackage{amsmath,amssymb,cancel,longtable,booktabs,array}
\providecommand{\tightlist}{\setlength{\itemsep}{0pt}\setlength{\parskip}{0pt}}
\newcounter{none}  % pandoc's tables: \def\LTcaptype{none}
% Look only:
\setbeamertemplate{navigation symbols}{}
\setbeamertemplate{footline}{\hfill\insertframenumber\,/\,\inserttotalframenumber\hspace{1em}\vspace{0.6em}}
\AtBeginSection{\frame{\sectionpage}}
\title{$title$}
\author{$author$}
\date{$date$}
\begin{document}
\frame{\titlepage}
$body$
\end{document}
`;

// Editor labels, so the note reads like the PDF: [{line, text}] — "שאלה N:" where a question starts, "א." on ##.
// Only for notes that name their preset: Roy's older Hebrew notes stay unlabelled.
// The front matter keys the editor reads (a cheap regex; export uses Obsidian's parser).
function noteMeta(md) {
  const fmText = (/^---\n([\s\S]*?)\n---/.exec(md) || [])[1] || "";
  const get = (k) => ((new RegExp("^" + k + ":[ \\t]*[\"']?([^\"'\\n]*)", "m").exec(fmText) || [])[1] || "").trim();
  return { fmText, fm: { chalk: get("chalk"), lang: get("lang") } };
}

// Each line after the front matter: f(index, text, plain), plain = outside code fences and $$ blocks.
function eachLine(md, fmText, f) {
  const lines = md.split("\n");
  let math = false, code = false;
  for (let i = fmText.split("\n").length + 2; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) code = !code;
    const wasMath = math;
    if (!code && (l.match(/(?<!\\)\$\$/g) || []).length % 2) math = !math;
    f(i, l, !code && !wasMath);
  }
}

function questionLabels(md) {
  const { fmText, fm } = noteMeta(md);
  if (!PRESETS[fm.chalk]?.questions) return [];
  const hebrew = hebrewOf(fm, md), out = [];
  const q = (k) => (hebrew ? "שאלה " + k + ":" : "Question " + k + ".");
  let n = 0, part = 0, open = fm.chalk === "recitation";
  eachLine(md, fmText, (i, l, plain) => {
    if (!plain) return;
    if (fm.chalk === "recitation") {
      if (SEPARATOR.test(l)) open = true;
      else if (open && l.trim()) { out.push({ line: i, text: q(++n) }); open = false; }
    } else if (/^# /.test(l)) { out.push({ line: i, text: q(++n) }); part = 0; }
    else if (/^## /.test(l)) out.push({ line: i, text: hebrew ? "אבגדהוזחטי"[part++ % 10] + "." : "(" + "abcdefghij"[part++ % 10] + ")" });
  });
  return out;
}

// A solution starts at a line "פתרון:" (or "Solution:") and runs to the next ---- or heading: [[first, last line]].
// Its lines stay ordinary markdown, so math renders live (a > [!solution] callout shows raw text while edited).
const SOLUTION = /^\s*(פתרון|solution):\s*$/i;
function solutionLines(md) {
  const { fmText, fm } = noteMeta(md);
  if (!PRESETS[fm.chalk]?.questions) return [];
  const out = [];
  let cur = null;
  const end = () => { if (cur) out.push(cur); cur = null; };
  eachLine(md, fmText, (i, l, plain) => {
    if (plain && (SEPARATOR.test(l) || /^#{1,6} /.test(l))) end();
    else if (plain && SOLUTION.test(l)) { end(); cur = [i, i]; }
    else if (cur && l.trim()) cur[1] = i;
  });
  end();
  return out;
}

// ---------- snippets: Chalk's own file in the folder Latex Suite loads snippets from (tested in test.js) ----------

const SNIPPET_DIR = "Snippets";
// Latex Suite runs each file in the folder as a JS module; Chalk's is a JSON array behind "export default", one a line.
const readSnippets = (text) => JSON.parse(text.replace(/^\s*export default/, "").replace(/;\s*$/, "").trim() || "[]");
const snippetFile = (list) => "export default [\n" + list.map((s) => "  " + JSON.stringify(s)).join(",\n") + "\n];\n";

// The list with s saved: in place of the snippet that had trigger `was` (or s's own trigger), else at the end.
// Another snippet with s's trigger is dropped (Latex Suite would run only one of them).
function putSnippet(list, s, was = s.trigger) {
  const clean = { trigger: s.trigger, replacement: s.replacement, options: s.options, ...(s.description ? { description: s.description } : {}) };
  const out = list.slice(), i = out.findIndex((x) => x.trigger === was);
  i < 0 ? out.push(clean) : (out[i] = clean);
  return out.filter((x) => x === clean || x.trigger !== s.trigger);
}

// Why Latex Suite would reject s, or null. One bad snippet makes it drop the whole folder (back to its settings).
function snippetError(s) {
  if (!s.trigger) return "The trigger is empty.";
  if (s.trigger.length < 2 && /A/.test(s.options)) return "Type the rest of the trigger: a one-character auto trigger fires on every " + s.trigger + " (\\; too).";
  if (!s.replacement) return "The replacement is empty.";
  if (/r/.test(s.options)) try { new RegExp(s.trigger + "$"); } catch (e) { return "Regex trigger: " + e.message; }
  return null;
}

// ---------- Excalidraw labels: what the T editor's text becomes (tested in test.js) ----------

const LABEL = /^\\color\{(#[0-9a-fA-F]{6})\}\{([\s\S]*)\}$/;   // how Chalk stores a label: colour around the source

// A command (with the {name} argument of the ones that take a name: \color{green}, \begin{cases}), or a word.
const NAMED_ARG = /(\\(?:begin|end|color|textcolor|operatorname\*?|math[a-z]+|text[a-z]*)\{[^{}]*\}|\\[A-Za-z]+)|[A-Za-z]{3,}/g;

// {text} for a plain label (any Hebrew: MathJax letter-reverses it), {tex} for a rendered one, null if empty.
// Math mode drops spaces and slants words, so words of 3+ letters go upright in \text{} (2 letters stay math: mc^2) and a
// space between two words stays a space. ponytail: skipped once the source has its own \text/\mathrm.
function labelTex(src, color) {
  const s = src.replace(/^\s*\$+|\$+\s*$/g, "").trim();
  if (!s) return null;
  if (HEB.test(s)) return { text: s };
  const t = /\\(text|mathrm|operatorname)\b/.test(s) ? s : s
    .replace(NAMED_ARG, (m, cmd) => (cmd ? m : "\\text{" + m + "}"))
    .replace(/(\\text\{[^{}]*\}|[A-Za-z0-9])\s+(?=[A-Za-z0-9]|\\text\{)/g,
      (m, c, i, str) => (/\\[A-Za-z]+$/.test(str.slice(0, i + c.length)) ? m : c + "\\ "));
  return { tex: "\\color{" + color + "}{" + t + "}" };
}

// A stored label back to what the editor shows, with its colour.
const labelSource = (tex) => { const m = LABEL.exec(tex); return m ? { src: m[2], color: m[1] } : { src: tex, color: null }; };

// ---------- rendered math (MathJax 4 tags every output element with data-latex = its own LaTeX) ----------

const SCRIPT = /^mjx-(msub|msup|msubsup|munder|mover|munderover)$/i;  // sub/superscripts and accents
const WHOLE = /^mjx-(math|mtable|mtr|mlabeledtr|mtd)$/i;

// LaTeX of the term under a click in rendered math, by the pickTerm rule: scripts and accents belong to
// their base; a \left/\right fence gives its group. null → caller inserts the whole equation.
// From the element under the click: n = the atom it belongs to (a script or accent goes with its base), level = the
// row or group n sits in (a \left…\right, {…}, √ or the equation itself).
function climb(L) {
  const inScript = (p) => {     // p sits in a script or accent box (before any level above it)
    for (let q = p.parentElement; q; q = q.parentElement) {
      if (/^mjx-(script|over|under)$/i.test(q.tagName)) return true;
      if (isLevel(q) || SCRIPT.test(q.tagName)) return false;
    }
    return false;
  };
  let n = L, level = null;
  for (let p = L.parentElement; p && !level; p = p.parentElement)
    if (SCRIPT.test(p.tagName) || (/^mjx-texatom$/i.test(p.tagName) && /^\s*\\/.test(p.getAttribute("data-latex") || ""))) n = p;
    else if (isLevel(p) && !inScript(p)) level = p;
  return { n, level };
}
const withScript = (g) => (g.parentElement && SCRIPT.test(g.parentElement.tagName) && g.parentElement.firstElementChild === g ? g.parentElement : g);
// ⌥⌘ click: the single symbol with its scripts; a \left/\right fence gives its group; an operator gives null.
function termNode(el) {
  const L = el && el.closest && el.closest("[data-latex]");
  if (!L) return null;
  let { n } = climb(L);
  if (/^mjx-mo$/i.test(n.tagName)) {
    const g = n.parentElement;
    if (!g || !/^\\left/.test(g.getAttribute("data-latex") || "")) return null;  // = + - … → whole equation
    n = withScript(g);
  }
  return WHOLE.test(n.tagName) ? null : n;
}
function renderedTerm(el) { const n = termNode(el); return (n && wholeEquation(n.getAttribute("data-latex"))) || null; }

// ⌥ click on rendered math: {latex, nodes} of the item under element el (the same rule as itemSpan), or null.
// Fractions first: inside a numerator/denominator → all of it; the bar → the whole fraction.
// Levels: the equation, a table row (aligned, cases), and groups — {…}, \left…\right, a numerator, √.
// A texatom for a command (\hat{y}, \underbrace{…}) is one atom, not a level.
const isLevel = (n) => /^mjx-(math|mtr|mlabeledtr)$/i.test(n.tagName) ||
  (/^mjx-(mrow|msqrt|mroot)$/i.test(n.tagName) && n.hasAttribute("data-latex")) || (/^mjx-texatom$/i.test(n.tagName) && /^\s*\{/.test(n.getAttribute("data-latex") || ""));
const isSpace = (n) => /^mjx-(mspace|mtext|mstyle)$/i.test(n.tagName) && /^\\[ ,;:!]?\s*$|^\\q?quad$/.test((n.getAttribute("data-latex") || "").trim() || "\\");
// A node's own LaTeX. MathJax tags an environment's row as "{cases}": take the env from the equation's source.
function latexOf(n) {
  const lx = n.getAttribute("data-latex"), env = /^\{(\w+\*?)\}$/.exec(lx.trim());
  if (isSpace(n)) return lx.trim() === "\\" ? "\\ " : lx.trim();
  const math = env && n.closest("mjx-math");
  if (!math) return lx.trim();
  const src = math.getAttribute("data-latex") || "", same = [...math.querySelectorAll("[data-latex]")].filter((x) => x.getAttribute("data-latex") === lx);
  let at = -1;
  for (let i = 0; i <= same.indexOf(n); i++) at = src.indexOf("\\begin{" + env[1] + "}", at + 1);
  if (at < 0) return lx.trim();
  const end = close(src, at, "\\begin{" + env[1] + "}", "\\end{" + env[1] + "}");
  return src.slice(at, end);
}
const joinLatex = (nodes) => nodes.reduce((acc, n) => acc + spaced(acc, latexOf(n)), "").trim();
const FENCE_OPEN = /^(\(|\[|\\\{|\\lbrace|\\langle|\\left.*)$/, FENCE_CLOSE = /^(\)|\]|\\\}|\\rbrace|\\rangle|\\right.*)$/;
function renderedItem(el) {
  const L = el && el.closest && el.closest("[data-latex]");
  if (!L) return null;
  const f = el.closest("mjx-mfrac"), part = el.closest("mjx-num, mjx-den");
  if (f && part && f.contains(part)) { const kids = [...part.children].filter((k) => k.hasAttribute("data-latex")); return kids.length ? { latex: joinLatex(kids), nodes: kids } : null; }
  if (f) return { latex: f.getAttribute("data-latex").trim(), nodes: [f] };
  if (/^mjx-m(sqrt|root)$/i.test(L.tagName)) return { latex: L.getAttribute("data-latex").trim(), nodes: [L] };   // the √ sign
  const { n, level } = climb(L);
  if (!level) return null;
  const atoms = [], flat = (x) => { for (const c of x.children) c.hasAttribute("data-latex") ? atoms.push(c) : flat(c); };
  flat(level);
  const k = atoms.findIndex((a) => a === n || a.contains(n));
  if (k < 0) return null;
  const info = atoms.map((a) => {
    const lx = (a.getAttribute("data-latex") || "").trim(), mo = /^mjx-mo$/i.test(a.tagName);
    const base = SCRIPT.test(a.tagName) && a.firstElementChild && /^mjx-mo$/i.test(a.firstElementChild.tagName) ? a.firstElementChild.getAttribute("data-latex") || "" : "";
    return { kind: mo || /^\\q?quad$/.test(lx) ? kindOf(lx) : null, open: mo && FENCE_OPEN.test(lx), close: (mo && FENCE_CLOSE.test(lx)) || FENCE_CLOSE.test(base.trim()) };
  });
  if ((info[k].open || info[k].close) && /^\\left/.test(level.getAttribute("data-latex") || "")) {   // a \left…\right fence → its group
    const g = withScript(level);
    return { latex: g.getAttribute("data-latex").trim(), nodes: [g] };
  }
  const r = itemRun(info, k), nodes = r ? atoms.slice(r[0], r[1] + 1) : [];
  while (nodes.length && isSpace(nodes[0])) nodes.shift();
  while (nodes.length && isSpace(nodes[nodes.length - 1])) nodes.pop();
  return nodes.length ? { latex: joinLatex(nodes), nodes } : null;
}

// ⌥ hover/click on a blank spot of rendered math (just above or below the glyphs) → the whole side of the relation
// nearest x, in the row nearest y: {latex, nodes}, or null (beside the equation: the whole equation, as before).
function renderedSide(math, x, y) {
  const M = math.getBoundingClientRect();
  if (x < M.left || x > M.right) return null;                  // beside the equation: all of it
  const far = (r, lo, hi, v) => (v < r[lo] ? r[lo] - v : v > r[hi] ? v - r[hi] : 0);
  const near = (ns, lo, hi, v) => ns.reduce((b, n) => (!b || far(n.getBoundingClientRect(), lo, hi, v) < far(b.getBoundingClientRect(), lo, hi, v) ? n : b), null);
  const level = near([...math.querySelectorAll("mjx-mtr")], "top", "bottom", y) || math;   // the row nearest y
  const atoms = [], flat = (n) => { for (const c of n.children) c.hasAttribute("data-latex") && !/^mjx-mtd$/i.test(c.tagName) ? atoms.push(c) : flat(c); };
  flat(level);
  const lx = (a) => (a.getAttribute("data-latex") || "").trim(), mo = (a) => /^mjx-mo$/i.test(a.tagName);
  const depth = [];
  for (let i = 0, d = 0; i < atoms.length; i++) { if (mo(atoms[i]) && FENCE_CLOSE.test(lx(atoms[i]))) d--; depth.push(d); if (mo(atoms[i]) && FENCE_OPEN.test(lx(atoms[i]))) d++; }
  const stop = (i) => depth[i] === 0 && mo(atoms[i]) && /^(rel|sep)$/.test(kindOf(lx(atoms[i])) || "");
  const hit = near(atoms.filter((n, i) => !stop(i) && !isSpace(n) && n.getBoundingClientRect().width), "left", "right", x);
  if (!hit) return null;                                        // the atom nearest x (gaps around = and + count)
  let a = atoms.indexOf(hit), b = a;
  while (a > 0 && !stop(a - 1)) a--;
  while (b < atoms.length - 1 && !stop(b + 1)) b++;
  const nodes = atoms.slice(a, b + 1);
  while (nodes.length && isSpace(nodes[0])) nodes.shift();
  while (nodes.length && isSpace(nodes[nodes.length - 1])) nodes.pop();
  return nodes.length ? { latex: joinLatex(nodes), nodes } : null;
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

// Question labels ("שאלה 2:", "א.") as widgets CodeMirror knows about: a block above the line, inline on a heading.
// (A display:block ::before inside the line made arrow keys skip lines and clicks land on the wrong one.)
class LabelWidget extends WidgetType {
  constructor(text, block) { super(); Object.assign(this, { text, block }); }
  eq(o) { return o.text === this.text && o.block === this.block; }
  toDOM() { return createEl(this.block ? "div" : "span", { cls: this.block ? "chalk-qlabel" : "chalk-qlabel chalk-qlabel-inline", text: this.text, attr: { dir: "auto" } }); }
}
function labelDecos(doc) {
  const b = new RangeSetBuilder();
  for (const { line, text } of questionLabels(doc.toString())) {
    const l = doc.line(line + 1), block = !/^#/.test(l.text);
    b.add(l.from, l.from, Decoration.widget({ widget: new LabelWidget(text, block), block, side: -1 }));
  }
  return b.finish();
}
const labelField = StateField.define({   // block widgets can't come from a ViewPlugin
  create: (st) => labelDecos(st.doc),
  update: (v, tr) => (tr.docChanged ? labelDecos(tr.state.doc) : v),
  provide: (f) => EditorView.decorations.from(f),
});

// Solution lines ("פתרון:" to the next ----) drawn like the PDF's box: a tint and a bar on the reading side. They stay
// ordinary lines, so math renders live; Obsidian's $$ widgets in them get the same class.
const solPlugin = ViewPlugin.fromClass(class {
  constructor(view) { this.scan(view); }
  update(u) {
    if (u.docChanged) this.scan(u.view);
    else u.view.requestMeasure({ key: this, read: () => null, write: () => this.paint(u.view) });  // widgets redrawn
  }
  scan(view) {
    const doc = view.state.doc, text = doc.toString(), b = new RangeSetBuilder(), lines = solutionLines(text);
    const { fm } = noteMeta(text);
    this.cls = "chalk-solution" + (lines.length && hebrewOf(fm, text) ? " chalk-solution-he" : "");
    this.ranges = lines.map(([a, z]) => [doc.line(a + 1).from, doc.line(z + 1).to]);
    for (const [a, z] of lines) for (let i = a; i <= z; i++)
      b.add(doc.line(i + 1).from, doc.line(i + 1).from, Decoration.line({ class: this.cls + (i === a ? " chalk-solution-mark" : "") }));
    this.decorations = b.finish();
    view.requestMeasure({ key: this, read: () => null, write: () => this.paint(view) });
  }
  paint(view) {
    for (const el of view.contentDOM.querySelectorAll(":scope > .math-block")) {
      const p = view.posAtDOM(el), on = this.ranges.some(([a, z]) => p >= a && p <= z);
      el.classList.remove("chalk-solution", "chalk-solution-he");
      if (on) el.classList.add(...this.cls.split(" "));
    }
  }
}, { decorations: (p) => p.decorations });

// After a screenshot lands in a question (paste or drop: the whole embed in one change), add its "פתרון:" line.
const pastePlugin = ViewPlugin.fromClass(class {
  update(u) {
    if (!u.docChanged) return;
    u.changes.iterChanges((_fa, _ta, fb, _tb, ins) => {
      const e = ins.length > 6 && pasteSolution(u.state.doc.toString(), fb, ins.toString());
      if (e) setTimeout(() => u.view.dispatch({ changes: { from: e.from, insert: e.insert }, selection: { anchor: e.cursor } }));
    });
  }
});

class PresetModal extends SuggestModal {
  constructor(app, pick) { super(app); this.pick = pick; this.setPlaceholder("Chalk preset for this note"); }
  getSuggestions(q) { return Object.keys(PRESETS).filter((k) => k.includes(q.toLowerCase())); }
  renderSuggestion(k, el) { el.createEl("div", { text: k }); el.createEl("small", { text: PRESETS[k].desc }); }
  onChooseSuggestion(k) { this.pick(k); }
}

// A yes/no question → Promise<boolean>.
function ask(app, title, text, yes) {
  return new Promise((done) => {
    const m = new Modal(app);
    m.titleEl.setText(title);
    m.contentEl.createEl("p", { text });
    new Setting(m.contentEl).addButton((b) => b.setButtonText("Cancel").onClick(() => m.close()))
      .addButton((b) => b.setButtonText(yes).setCta().onClick(() => { done(true); m.close(); }));
    m.onClose = () => done(false);       // a second done() is ignored
    m.open();
  });
}

class SnippetModal extends Modal {
  constructor(app, s, save) { super(app); this.s = { ...s }; this.save = save; }
  onOpen() {
    const s = this.s, c = this.contentEl;
    this.titleEl.setText("Snippet");
    new Setting(c).setName("Trigger").setDesc("What you type, e.g. ;lT").addText((t) => t.setValue(s.trigger).onChange((v) => (s.trigger = v)));
    new Setting(c).setName("Replacement").setDesc("What it becomes. $0 is where the cursor lands, ${1:x} a field you Tab to.")
      .addTextArea((t) => { t.setValue(s.replacement).onChange((v) => (s.replacement = v)); t.inputEl.rows = 4; t.inputEl.addClass("chalk-wide"); });
    new Setting(c).setName("Options").setDesc("m = in math, t = in text, A = expand without Tab, w = only as a whole word, r = regex trigger")
      .addText((t) => t.setValue(s.options).onChange((v) => (s.options = v)));
    new Setting(c).setName("Description").addText((t) => t.setValue(s.description || "").onChange((v) => (s.description = v)));
    new Setting(c).addButton((b) => b.setButtonText("Save").setCta().onClick(async () => {
      const err = snippetError(s);
      if (err) return new Notice("Chalk: " + err);
      if (await this.save(s)) this.close();
    }));
  }
  onClose() { this.contentEl.empty(); }
}

class SnippetTable extends Modal {
  constructor(plugin, path) { super(plugin.app); this.plugin = plugin; this.path = path; this.q = ""; }
  onOpen() {
    this.titleEl.setText("Chalk snippets");
    this.modalEl.addClass("chalk-table");
    const top = new Setting(this.contentEl).setDesc(this.path + ". Latex Suite reloads it a few seconds after a change.")
      .addSearch((t) => { t.setPlaceholder("Search").onChange((v) => { this.q = v.toLowerCase(); this.render(); }); setTimeout(() => t.inputEl.focus()); })
      .addButton((b) => b.setButtonText("New").onClick(() => this.edit({ trigger: ";", replacement: "", options: "mA" })));
    top.settingEl.style.borderTop = "none";
    this.list = this.contentEl.createDiv();
    this.render();
  }
  edit(s, was) {
    new SnippetModal(this.app, s, async (n) => (await this.plugin.writeSnippets(this.path, (l) => putSnippet(l, n, was))) && (this.render(), true)).open();
  }
  async render() {
    const all = await this.plugin.snippets(this.path), q = this.q;
    this.list.empty();
    const shown = all.filter((s) => [s.trigger, s.replacement, s.description || ""].some((x) => x.toLowerCase().includes(q)));
    if (!shown.length) this.list.createEl("p", { text: all.length ? "No match." : "No snippets yet: select some LaTeX and run “Save selection as snippet”." });
    for (const s of shown) {
      const row = new Setting(this.list).setName(s.trigger).setDesc(s.description || "");
      row.nameEl.style.fontFamily = "var(--font-monospace)";
      row.controlEl.createEl("code", { text: s.replacement.length > 60 ? s.replacement.slice(0, 60) + "…" : s.replacement });
      row.controlEl.createEl("small", { text: s.options });
      row.addButton((b) => b.setButtonText("Edit").onClick(() => this.edit(s, s.trigger)))
        .addButton((b) => b.setButtonText("Delete").setWarning().onClick(async () => {
          if (await this.plugin.writeSnippets(this.path, (l) => l.filter((x) => x.trigger !== s.trigger))) this.render();
        }));
    }
  }
  onClose() { this.contentEl.empty(); }
}

// ---------- Excalidraw: T = math label, Chalk strip (v0.6) ----------

const DEFAULTS = { dateNames: false, hideTools: false,
  ink: "#1e1e1e #e03131 #1971c2 #2f9e44 #6741d9 #f08c00" };   // strip colours, first = axes and labels
const DASH = { solid: "", dashed: "6 4", dotted: "1.5 3" };                         // SVG dasharray for each button
const AXES = { up: 360, right: 400 };       // median axis lengths in Roy's 36 drawings
const LABEL_SCALE = 1.3;                    // MathJax size next to Excalifont 20 (checked by eye)
// A small stroked icon: svgIcon(el, "line", {x1: …}) appends <svg><line …/></svg> to el.
function svgIcon(el, tag, attr) {
  const svg = el.createSvg("svg", { attr: { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none",
    stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round" } });
  svg.createSvg(tag, { attr });
}

// An Obsidian markdown editor outside a note, so Latex Suite's snippets run in it. Obsidian has no public API for
// this; it's the embed trick other plugins use. ponytail: internal API; if it breaks, T falls back to plain text.
let MarkdownEditor;
function markdownEditor(app, el) {
  if (!MarkdownEditor) {
    const tmp = app.embedRegistry.embedByExtension.md({ app, containerEl: createDiv(), state: {} }, null, "");
    tmp.editable = true; tmp.showEditor();
    MarkdownEditor = Object.getPrototypeOf(Object.getPrototypeOf(tmp.editMode)).constructor;
    tmp.unload();
  }
  const owner = { app, onMarkdownScroll() {}, syncScroll() {}, getMode: () => "source", file: null };
  const ed = new MarkdownEditor(app, el, owner);
  owner.editMode = ed; owner.editor = ed.editor;
  return ed;
}

// ---------- Obsidian glue ----------

class ChalkSettings extends PluginSettingTab {
  constructor(plugin) { super(plugin.app, plugin); this.plugin = plugin; }
  display() {
    const p = this.plugin, s = p.settings, el = this.containerEl, save = () => p.saveSettings();
    el.empty();
    new Setting(el).setName("Name new notes by date")
      .setDesc("A note created as \"Untitled\" is renamed to today's date (DD-MM-YY, then _2, _3…).")
      .addToggle((t) => t.setValue(s.dateNames).onChange((v) => { s.dateNames = v; save(); }));
    new Setting(el).setName("Hide Excalidraw shape tools")
      .setDesc("Hide rectangle, diamond, ellipse, image and sticky note from Excalidraw's toolbar. Their keys still work.")
      .addToggle((t) => t.setValue(s.hideTools).onChange((v) => {
        s.hideTools = v; document.body.toggleClass("chalk-hide-tools", v); save(); }));
    new Setting(el).setName("Excalidraw strip colours")
      .setDesc("Hex colours, space-separated. The first is used for axes. Applies to drawings opened after the change.")
      .addText((t) => t.setValue(s.ink).onChange((v) => { s.ink = v; save(); }));
  }
}

class Chalk extends Plugin {
  async onload() {
    const data = (await this.loadData()) || {};   // also holds export bookkeeping (exported, texHash)
    this.settings = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, data[k] ?? DEFAULTS[k]]));
    this.addSettingTab(new ChalkSettings(this));
    document.body.toggleClass("chalk-hide-tools", this.settings.hideTools);
    this.register(() => document.body.removeClass("chalk-hide-tools"));
    this.drag = null;
    this.swallowClick = false;
    const opts = { capture: true };
    this.registerDomEvent(window, "mousedown", (e) => this.down(e), opts);
    this.registerDomEvent(window, "mouseup", (e) => this.up(e), opts);
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"])   // iPad; not passive: touch() stops what it takes
      this.registerDomEvent(window, t, (e) => this.touch(e), { capture: true, passive: false });
    const look = (e) => this.hover(e);    // the ⌥ hover box
    this.registerDomEvent(window, "mousemove", look, { capture: true, passive: true });
    this.registerDomEvent(window, "keydown", look, opts);
    this.registerDomEvent(window, "keyup", look, opts);
    this.registerDomEvent(window, "blur", () => { if (this.mouse) this.mouse.alt = this.mouse.meta = false; if (this.box) this.box.hide(); });
    this.registerDomEvent(window, "scroll", () => this.box && this.box.hide(), { capture: true, passive: true });
    this.register(() => this.box && this.box.remove());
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
    // "tag" in a $$ block → \tag{N}, numbered in order through the note.
    this.registerEditorExtension(EditorView.inputHandler.of((view, from, to, text) => {
      const sel = view.state.selection;
      if (text !== "g" || from !== to || sel.ranges.length > 1) return false;
      const ed = tagEdit(view.state.doc.toString(), from);
      if (!ed) return false;
      const changes = view.state.changes(ed.changes);
      view.dispatch({ changes, selection: { anchor: changes.mapPos(from, 1) }, userEvent: "input" });
      return true;
    }));
    // Two spaces in math → \quad (macOS may turn the second space into ". ": same thing).
    this.registerEditorExtension(EditorView.inputHandler.of((view, from, to, text) => {
      const sel = view.state.selection, doc = view.state.doc.toString();
      if (sel.ranges.length > 1) return false;
      // macOS's "period with double-space": the earlier space comes back as ". " (as "." before it, or ". " over it).
      const head = sel.main.head, nd = doc.slice(0, from) + text + doc.slice(to), mac = doc[head - 1] === " " && nd.slice(head - 1, head + 1) === ". ";
      const ed = mac ? quadEdit(doc, head) : text === " " && from === to ? quadEdit(doc, from) : null;
      if (!ed) return false;
      view.dispatch({ changes: ed, selection: { anchor: ed.from + ed.insert.length }, userEvent: "input" });
      return true;
    }));
    // A derivation row typed after Chalk's "&" lines up at its relation as soon as the relation is typed.
    this.registerEditorExtension(EditorState.transactionFilter.of((tr) => {
      if (!tr.docChanged || tr.isUserEvent("undo") || tr.isUserEvent("redo") || !tr.selection || tr.selection.ranges.length > 1) return tr;
      const ed = liveAlign(tr.newDoc.toString(), tr.selection.main.head);
      return ed ? [tr, { changes: ed.changes, sequential: true }] : tr;
    }));
    // A digit or "/" typed right after = & \geq… in math gets a space first (keydown, before Latex Suite sees it).
    this.registerDomEvent(window, "keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.key.length !== 1) return;
      const cmEl = e.target.closest?.(".cm-editor"), view = cmEl && EditorView.findFromDOM(cmEl), sel = view?.state.selection;
      if (!view || sel.ranges.length > 1 || !sel.main.empty || !spaceFirst(view.state.doc.toString(), sel.main.head, e.key)) return;
      view.dispatch({ changes: { from: sel.main.head, insert: " " }, selection: { anchor: sel.main.head + 1 }, userEvent: "input" });
    }, opts);
    // Leaving a derivation by click or arrow drops its empty "&" row (the same tidy-up as Enter on that row).
    this.registerEditorExtension(EditorState.transactionFilter.of((tr) => {
      if (tr.docChanged || !tr.selection) return tr;
      const old = tr.startState.selection.main.head, pos = tr.selection.main.head;
      const doc = tr.startState.doc.toString(), ed = old !== pos && leaveEdit(doc, old, pos);
      return ed ? [tr, { changes: ed, sequential: true }] : tr;
    }));
    // A note Obsidian just made as "Untitled" (New note) is named by today's date instead.
    this.app.workspace.onLayoutReady(() => this.registerEvent(this.app.vault.on("create", (f) => {
      if (!this.settings.dateNames || f.extension !== "md" || !/^Untitled( \d+)?$/.test(f.basename)) return;
      const dir = f.parent && !f.parent.isRoot() ? f.parent.path + "/" : "";
      const name = dateName(new Date(), (n) => !!this.app.vault.getAbstractFileByPath(dir + n + ".md"));
      this.app.fileManager.renameFile(f, dir + name + ".md");
    })));
    this.addCommand({ id: "merge-derivation", name: "Merge into one derivation", editorCallback: (editor) => {
      const ed = mergeEdit(editor.getValue(), editor.posToOffset(editor.getCursor()));
      if (ed.error) return new Notice(ed.error);
      editor.replaceRange(ed.insert, editor.offsetToPos(ed.from), editor.offsetToPos(ed.to));
    } });
    this.registerEditorExtension(labelField);
    this.registerEditorExtension(solPlugin);
    this.registerEditorExtension(pastePlugin);
    this.addCommand({ id: "export-pdf", name: "Export PDF", checkCallback: (c) => this.exportCmd(c, true) });
    this.addCommand({ id: "export-pdf-questions", name: "Export PDF without solutions", checkCallback: (c) => this.exportCmd(c, false) });
    this.addCommand({ id: "set-preset", name: "Set note preset", editorCallback: (_e, view) => new PresetModal(this.app, (k) =>
      this.app.fileManager.processFrontMatter(view.file, (fm) => {
        fm.chalk = k;
        for (const key of PRESETS[k].keys) if (!(key in fm)) fm[key] = key === "date" ? new Date().toLocaleDateString("he-IL") : null;
      })).open() });
    this.addCommand({ id: "new-question", name: "New question", editorCallback: (editor) => {
      const line = editor.getCursor().line, text = editor.getLine(line);
      const rule = (text.trim() ? "\n" : "") + "\n----\n";     // blank line first, or "text\n----" is a heading
      const md = editor.getValue(), { fm } = noteMeta(md), mark = hebrewOf(fm, md) ? "פתרון:" : "Solution:";
      editor.replaceRange(rule + "\n\n" + mark + "\n", { line, ch: text.length });   // the answer starts below the marker
      editor.setCursor({ line: line + rule.split("\n").length - 1, ch: 0 });   // the line for the problem's screenshot
    } });
    this.addCommand({ id: "save-snippet", name: "Save selection as snippet", editorCallback: async (editor) => {
      const sel = editor.getSelection().trim();
      if (!sel) return new Notice("Chalk: select the LaTeX to save first.");
      const path = await this.snippetPath();
      if (path) new SnippetModal(this.app, { trigger: ";", replacement: sel, options: "mA" },
        (s) => this.writeSnippets(path, (l) => putSnippet(l, s))).open();
    } });
    this.addCommand({ id: "snippets", name: "Snippets", callback: async () => {
      const path = await this.snippetPath();
      if (path) new SnippetTable(this, path).open();
    } });
    this.app.workspace.onLayoutReady(() => this.hebrewText());

    // Excalidraw: T, then a click → label editor there; double-click a label → edit it; the strip at the bottom.
    this.armed = null;
    this.registerDomEvent(window, "keydown", (e) => this.drawKey(e), opts);
    this.registerDomEvent(window, "pointerdown", (e) => this.drawDown(e), opts);
    this.registerDomEvent(window, "dblclick", (e) => this.drawDouble(e), opts);
    const sync = () => setTimeout(() => { const v = this.drawView(); if (v) this.syncStrip(v); });
    this.registerDomEvent(window, "pointerup", (e) => { this.drawUp(e); sync(); }, opts);
    this.registerDomEvent(window, "keyup", sync, opts);
    const strips = () => this.app.workspace.getLeavesOfType("excalidraw").forEach((l) => this.strip(l.view));
    this.registerEvent(this.app.workspace.on("layout-change", strips));
    this.registerEvent(this.app.workspace.on("active-leaf-change", strips));
    this.app.workspace.onLayoutReady(strips);
    this.register(() => { this.disarm(); document.querySelectorAll(".chalk-strip, .chalk-label, .chalk-laser").forEach((el) => el.remove()); });
  }

  ink() { return this.settings.ink.split(/[\s,]+/).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c)); }
  async saveSettings() { await this.saveData({ ...(await this.loadData()), ...this.settings }); }

  // ----- Excalidraw -----

  drawView() {
    const v = this.app.workspace.getActiveViewOfType(ItemView);
    return v?.getViewType?.() === "excalidraw" && v.excalidrawAPI ? v : null;
  }

  toScene(view, x, y) {
    const s = view.excalidrawAPI.getAppState();
    return { x: (x - s.offsetLeft) / s.zoom.value - s.scrollX, y: (y - s.offsetTop) / s.zoom.value - s.scrollY };
  }

  toScreen(view, x, y) {
    const s = view.excalidrawAPI.getAppState();
    return { x: (x + s.scrollX) * s.zoom.value + s.offsetLeft, y: (y + s.scrollY) * s.zoom.value + s.offsetTop };
  }

  arm(view, kind) {
    this.disarm();
    this.armed = { view, kind };
    view.contentEl.addClass("chalk-armed");
    this.syncStrip(view);
  }

  disarm() {
    if (!this.armed) return;
    this.armed.view.contentEl.removeClass("chalk-armed");
    this.syncStrip(this.armed.view);
    this.armed = null;
  }

  // T arms the label editor (Excalidraw's text tool is the toolbar's A); K = laser; D = pencil, and P (Excalidraw's
  // pencil key) does nothing. By key position, so the Hebrew layout works too (Excalidraw's own keys read the letter).
  drawKey(e) {
    if (e.key === "Escape" && this.armed) return this.disarm();
    if (!/^Key[TKDP]$/.test(e.code) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat) return;
    if (e.target.closest?.("input, textarea, [contenteditable='true']") || document.querySelector(".modal-container")) return;
    const view = this.drawView();
    if (!view) return;
    this.stop(e);
    if (e.code === "KeyK") view.excalidrawAPI.setActiveTool({ type: "laser" });
    else if (e.code === "KeyD") view.excalidrawAPI.setActiveTool({ type: "freedraw" });
    else if (e.code === "KeyT") this.arm(view, "label");
  }

  drawDown(e) {
    this.swallowClick = false;   // a touch may never send the click an earlier press meant to swallow
    const a = this.armed;
    if (!a || e.target.closest?.(".chalk-strip")) return;
    this.disarm();
    if (e.button !== 0 || e.target.tagName !== "CANVAS" || !a.view.contentEl.contains(e.target)) return;
    this.stop(e);
    this.placing = a;            // acts on release: opening the editor now loses focus to the rest of the click
  }

  drawUp(e) {
    const a = this.placing;
    if (!a) return;
    this.placing = null;
    this.stop(e); this.swallowClick = true;
    const p = this.toScene(a.view, e.clientX, e.clientY);
    if (a.kind === "axes") this.axes(a.view, p);
    else this.labelEditor(a.view, e.clientX, e.clientY, p, "", null, null);
  }

  // The LaTeX label (Chalk's or Excalidraw's own) under a click: {view, el, eq} or null.
  labelAt(e) {
    const view = this.drawView();
    if (!view || e.target.tagName !== "CANVAS" || !view.contentEl.contains(e.target)) return null;
    const p = this.toScene(view, e.clientX, e.clientY);
    const el = view.excalidrawAPI.getSceneElements().filter((x) => x.type === "image" &&
      p.x >= x.x && p.x <= x.x + x.width && p.y >= x.y && p.y <= x.y + x.height).pop();
    const eq = el && view.excalidrawData?.getEquation?.(el.fileId);
    return eq ? { view, el, eq } : null;
  }

  // Double-click a LaTeX label → Chalk's editor with its source.
  drawDouble(e) {
    const hit = this.labelAt(e);
    if (!hit) return;
    const { view, el, eq } = hit;
    this.stop(e);
    const { src, color } = labelSource(eq.latex), at = this.toScreen(view, el.x, el.y);
    this.labelEditor(view, at.x, at.y, { x: el.x, y: el.y }, src, color, el);
  }

  // A small markdown editor at (x, y) on screen holding $src$ (Latex Suite previews it). Enter or a click elsewhere
  // places the label at scene point `at` (replacing `old`), then runs `next`; Esc cancels (and drops `next`).
  labelEditor(view, x, y, at, src, color, old, next) {
    color = color || view.excalidrawAPI.getAppState().currentItemStrokeColor;
    const box = document.body.createDiv({ cls: "chalk-label" });
    box.setCssStyles({ left: x + "px", top: y + "px" });
    let ed;
    try { ed = markdownEditor(this.app, box.createDiv()); } catch (err) {
      box.remove(); console.error("Chalk: label editor", err);
      new Notice("Chalk: couldn't open the label editor, so T is Excalidraw's text tool for now.");
      return view.excalidrawAPI.setActiveTool({ type: "text" });
    }
    let open = true;
    const close = (keep) => {
      if (!open) return;
      open = false;
      const text = ed.editor.getValue();
      window.removeEventListener("pointerdown", outside, true);
      ed.destroy(); box.remove();
      if (keep) this.placeLabel(view, at, text, color, old, x, y, next);
    };
    const outside = (e) => { if (!box.contains(e.target)) close(true); };
    window.addEventListener("pointerdown", outside, true);
    box.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { this.stop(e); close(true); }
      else if (e.key === "Escape") { this.stop(e); close(false); }
    }, true);
    box.addEventListener("keydown", (e) => e.stopPropagation());   // Excalidraw's shortcuts stay out of the editor
    ed.set("$" + src + "$", true);
    ed.editor.setCursor({ line: 0, ch: src.length + 1 });
    ed.editor.focus();
  }

  async placeLabel(view, at, src, color, old, x, y, next) {
    const r = labelTex(src, color);
    if (!r) return next?.();                        // empty: nothing to place, go on
    if (r.tex && !this.app.plugins.plugins["excalidraw-extras"])
      return new Notice("Chalk: math labels need the Excalidraw Extras plugin (Settings → Community plugins).", 10000);
    const ea = window.ExcalidrawAutomate.getAPI(view), st = view.excalidrawAPI.getAppState();
    try {
      Object.assign(ea.style, { strokeColor: color, fontFamily: st.currentItemFontFamily, fontSize: st.currentItemFontSize });
      if (r.text) ea.addText(at.x, at.y, r.text);
      else await ea.addLaTex(at.x, at.y, r.tex, LABEL_SCALE, LABEL_SCALE, { throwOnError: true });
      if (old) { ea.copyViewElementsToEAforEditing([old]); ea.getElement(old.id).isDeleted = true; }   // one update = one undo
      await ea.addElementsToView(false, false, true);   // save=false, as Excalidraw's own LaTeX insert (true leaves a placeholder)
    } catch (err) {
      new Notice("Chalk: " + (err.message || "MathJax couldn't read that LaTeX."), 8000);
      if (x != null) return this.labelEditor(view, x, y, at, src.replace(/^\s*\$+|\$+\s*$/g, ""), color, old, next);   // back, to fix it
    } finally { ea.destroy(); }
    next?.();
  }

  // Two axes from the clicked origin, then the label editor at the vertical axis's top and, after Enter, at the
  // horizontal axis's end (Roy types e.g. Y, Enter, X, Enter; an empty Enter skips one, Esc skips both).
  async axes(view, p) {
    const ea = window.ExcalidrawAutomate.getAPI(view);
    try {
      Object.assign(ea.style, { strokeColor: this.ink()[0], strokeWidth: 2, strokeStyle: "solid",
        roughness: view.excalidrawAPI.getAppState().currentItemRoughness });
      ea.addLine([[p.x, p.y - AXES.up], [p.x, p.y]]);
      ea.addLine([[p.x, p.y], [p.x + AXES.right, p.y]]);
      await ea.addElementsToView(false, false, true);
    } finally { ea.destroy(); }
    const label = (sx, sy, next) => {
      const at = this.toScreen(view, sx, sy);
      this.labelEditor(view, at.x, at.y, { x: sx, y: sy }, "", this.ink()[0], null, next);
    };
    label(p.x - 28, p.y - AXES.up - 12, () => label(p.x + AXES.right + 8, p.y - 10));
  }

  // Colour or dash for the next stroke and for what's selected. LaTeX labels are redrawn in the new colour.
  async style(view, props) {
    const api = view.excalidrawAPI, eqOf = (e) => e.type === "image" && view.excalidrawData?.getEquation?.(e.fileId);
    api.updateScene({ appState: props.strokeColor ? { currentItemStrokeColor: props.strokeColor } : { currentItemStrokeStyle: props.strokeStyle } });
    const ea = window.ExcalidrawAutomate.getAPI(view), sel = ea.getViewSelectedElements();
    try {
      const shapes = sel.filter((e) => !eqOf(e));
      if (shapes.length) {
        ea.copyViewElementsToEAforEditing(shapes);
        ea.getElements().forEach((e) => Object.assign(e, props));
        await ea.addElementsToView(false, false);
      }
    } finally { ea.destroy(); }
    if (props.strokeColor) for (const e of sel.filter(eqOf))
      await this.placeLabel(view, { x: e.x, y: e.y }, labelSource(eqOf(e).latex).src, props.strokeColor, e);
    this.syncStrip(view);
  }

  strip(view) {
    if (!view?.containerEl || view.containerEl.querySelector(":scope > .chalk-strip")) return;
    const bar = view.containerEl.createDiv({ cls: "chalk-strip" });   // not contentEl: Excalidraw empties that on load
    const mo = new MutationObserver(() => this.laserButton(view));    // the toolbar appears late and is redrawn
    mo.observe(view.contentEl, { childList: true, subtree: true });
    this.register(() => mo.disconnect());
    const btn = (label, data, run) => {
      const b = bar.createEl("button", { attr: { "aria-label": label } });
      Object.assign(b.dataset, data);
      b.onclick = () => run(b);
      return b;
    };
    for (const c of this.ink()) btn(c, { ink: c }, () => this.style(view, { strokeColor: c })).style.setProperty("--chalk-ink", c);
    for (const [s, dash] of Object.entries(DASH))
      svgIcon(btn(s, { dash: s }, () => this.style(view, { strokeStyle: s })), "line",
        { x1: 3, y1: 12, x2: 21, y2: 12, "stroke-dasharray": dash });
    svgIcon(btn("Axes: click where the origin goes", { arm: "axes" }, () => this.arm(view, "axes")), "polyline",
      { points: "5 3 5 19 21 19" });
    this.syncStrip(view);
  }

  // A laser button at the end of Excalidraw's main toolbar: a copy of its eraser button, so it looks native.
  laserButton(view) {
    const eraser = view.contentEl.querySelector('.App-toolbar [data-testid="toolbar-eraser"]');
    if (!eraser) return;
    let b = eraser.parentElement.querySelector(":scope > .chalk-laser");
    if (!b) {
      b = eraser.cloneNode(true);
      b.classList.add("chalk-laser");
      Object.assign(b.dataset, { testid: "toolbar-chalk-laser" });
      b.setAttribute("aria-label", "Laser pointer");
      b.setAttribute("aria-keyshortcuts", "K");
      b.title = "Laser pointer — K";
      const icon = b.querySelector(".ToolIcon__icon");
      icon.empty();
      setIcon(icon, "wand");
      icon.createSpan({ cls: "ToolIcon__keybinding", text: "K" });
      b.onclick = () => view.excalidrawAPI.setActiveTool({ type: "laser" });
      eraser.after(b);
    }
    for (const [tool, key] of [["freedraw", "D"], ["diamond", "3"]]) {   // the key hints on Excalidraw's own buttons
      const t = eraser.parentElement.querySelector(`[data-testid="toolbar-${tool}"] .ToolIcon__keybinding`)?.firstChild;
      if (t && t.data !== key) t.data = key;      // not setText: a new node would wake the observer again
    }
    const on = view.excalidrawAPI?.getAppState?.().activeTool.type === "laser";
    b.toggleClass("ToolIcon--checked", on);
    b.setAttribute("aria-pressed", String(on));
  }

  syncStrip(view) {
    this.laserButton(view);
    const bar = view.containerEl.querySelector(":scope > .chalk-strip"), st = view.excalidrawAPI?.getAppState?.();
    if (!bar || !st) return;
    for (const b of bar.children) b.toggleClass("is-active", b.dataset.ink === st.currentItemStrokeColor ||
      b.dataset.dash === st.currentItemStrokeStyle ||
      (!!b.dataset.arm && this.armed?.view === view && this.armed.kind === b.dataset.arm));
  }

  // Chalk's snippet file in the folder Latex Suite loads snippets from; the first time, Roy OKs moving there. null = no.
  async snippetPath() {
    const ls = this.app.plugins.plugins["obsidian-latex-suite"];
    if (!ls) return new Notice("Chalk: snippets need the Latex Suite plugin on."), null;
    const st = ls.settings, loc = normalizePath(st.snippetsFileLocation.trim() || "/");
    if (st.loadSnippetsFromFile) {
      if (this.app.vault.getAbstractFileByPath(loc) instanceof TFolder) return normalizePath(loc + "/chalk.js");
      new Notice("Chalk: Latex Suite loads snippets from the file " + loc + ". Point it at a folder instead " +
        "(Settings → Latex Suite → Snippets) and Chalk will keep chalk.js there.", 15000);
      return null;
    }
    const dir = SNIPPET_DIR;
    if (this.app.vault.getAbstractFileByPath(dir)) return new Notice("Chalk: a folder " + dir + " already exists; Latex Suite would read every file in it.", 10000), null;
    if (!(await ask(this.app, "Keep snippets in the vault?", "Latex Suite keeps your snippets inside its settings, where Chalk " +
      "can't add to them. Chalk will copy them to " + dir + "/latex-suite.js, keep its own in " + dir + "/chalk.js, and switch " +
      "Latex Suite to load that folder. The copy in Latex Suite's settings stays as it is (turn \"Load snippets from file\" " +
      "off to go back).", "Set up"))) return null;
    // Latex Suite 1.14.5 reads each in-vault snippet file twice (vault, then adapter), so compare triggers, not counts.
    const loaded = () => new Set(ls.CMSettings.snippets.all.map((x) => String(x.trigger)));
    const v = this.app.vault, before = loaded();
    await v.createFolder(dir);
    await v.create(dir + "/latex-suite.js", "// Copied from Latex Suite's settings by Chalk, " + new Date().toISOString().slice(0, 10) +
      ". Edit freely: Latex Suite reloads this folder on change.\nexport default " + st.snippets + "\n");
    await v.create(dir + "/chalk.js", snippetFile([]));
    Object.assign(st, { loadSnippetsFromFile: true, snippetsFileLocation: dir });
    await ls.saveSettings(true);                        // Latex Suite's own path, as its settings toggle does
    if (!st.loadSnippetsFromFile)                       // its own fallback when the files don't parse
      return new Notice("Chalk: Latex Suite couldn't read " + dir + "/ and went back to its settings.", 0), null;
    const after = loaded(), lost = [...before].filter((t) => !after.has(t));
    if (lost.length) {
      new Notice("Chalk: after the switch Latex Suite is missing " + lost.length + " snippet(s) (" + lost.slice(0, 5).join(" ") +
        "). Check Settings → Latex Suite; turning \"Load snippets from file\" off brings the old ones back.", 0);
      return null;
    }
    return dir + "/chalk.js";
  }

  async snippets(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f ? readSnippets(await this.app.vault.read(f)) : [];
  }

  // Rewrites Chalk's snippet file with change(list). false (and a Notice) if the file isn't Chalk's JSON any more.
  async writeSnippets(path, change) {
    try {
      const f = this.app.vault.getAbstractFileByPath(path) || (await this.app.vault.create(path, snippetFile([])));
      await this.app.vault.process(f, (t) => snippetFile(change(readSnippets(t))));
      return true;
    } catch (e) {
      new Notice("Chalk: couldn't update " + path + " (" + e.message + "). Chalk only writes the plain list it made.", 10000);
      return false;
    }
  }

  exportCmd(checking, solutions) {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!Platform.isDesktopApp || !view || !view.file) return false;   // pandoc and LaTeX don't run on iPad
    if (!checking) this.exportNote(view, solutions);
    return true;
  }

  // Asks where to save the PDF (first time: next to the note, "name.pdf" or "name - questions.pdf"; then where this
  // note's last export went), builds it and opens it. The save dialog asks before replacing a file. Slides write their
  // .tex and images beside the PDF; a .tex edited since Chalk wrote it is never overwritten.
  async exportNote(view, solutions) {
    const fs = require("fs"), path = require("path"), os = require("os"), adapter = this.app.vault.adapter;
    const file = view.file, name = file.basename + (solutions ? "" : " - questions"), text = view.getViewData();
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter || {}, slides = presetOf(fm, text) === "slides";
    const data = (await this.loadData()) || {}, last = (data.exportDir || {})[file.path];
    const near = adapter.getFullPath(normalizePath((file.parent ? file.parent.path : "") + (slides ? "/" + file.basename + " slides" : "")));
    const pick = await require("electron").remote.dialog.showSaveDialog(require("electron").remote.getCurrentWindow(), { title: "Export " + name + ".pdf",
      defaultPath: path.join(last && fs.existsSync(last) ? last : near, name + ".pdf"), filters: [{ name: "PDF", extensions: ["pdf"] }], properties: ["createDirectory"] });
    if (pick.canceled || !pick.filePath) return;
    const out = pick.filePath.replace(/(\.pdf)?$/i, ".pdf"), texFull = out.replace(/\.pdf$/i, ".tex");
    const vaultRel = path.relative(adapter.getBasePath(), texFull), texRel = vaultRel.startsWith("..") ? texFull : normalizePath(vaultRel);
    const hash = (s) => require("crypto").createHash("sha1").update(s).digest("hex"), t0 = Date.now();
    if (slides && fs.existsSync(texFull) && hash(fs.readFileSync(texFull, "utf8")) !== (data.texHash || {})[texRel])
      return new Notice("Chalk: " + texFull + " was edited after Chalk wrote it. Move or rename it to export again.", 10000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chalk-"));
    const busy = new Notice("Chalk: exporting " + name + ".pdf…", 0);
    try {
      if (slides) fs.mkdirSync(path.dirname(out), { recursive: true });
      const { missing, warnings } = await exportPdf({ text, name: file.basename, out, solutions, dir, fm,
        resolve: (src) => this.embed(src, file) });
      fs.rmSync(dir, { recursive: true, force: true });
      const d = (await this.loadData()) || {};
      await this.saveData({ ...d, exportDir: { ...d.exportDir, [file.path]: path.dirname(out) } });
      if (warnings) console.warn("Chalk export:", warnings);
      new Notice("Chalk: wrote " + name + ".pdf" + (missing.length ? "\nNot found: " + missing.join(", ") : ""), missing.length ? 10000 : 4000);
      require("electron").shell.openPath(out);
    } catch (e) {
      console.error("Chalk export failed; its files are in", dir, e);
      const msg = /ENOENT/.test(e.message) ? "pandoc not found (brew install pandoc)" : e.message.split("\n").slice(-4).join("\n");
      new Notice("Chalk: export failed. " + msg, 15000);
    } finally {
      busy.hide();
      if (slides && fs.existsSync(texFull) && fs.statSync(texFull).mtimeMs >= t0) {   // written this run, even if the PDF build then failed
        const d = (await this.loadData()) || {};
        await this.saveData({ ...d, texHash: { ...d.texHash, [texRel]: hash(fs.readFileSync(texFull, "utf8")) } });
      }
    }
  }

  // An embed, resolved the way Obsidian does. Excalidraw drawings are rendered now (auto-export is off in Roy's vault).
  async embed(src, from) {
    const mc = this.app.metadataCache, link = src.split("#")[0];
    const f = mc.getFirstLinkpathDest(link, from.path) || mc.getFirstLinkpathDest(link + ".md", from.path);
    if (!f) return null;
    if (f.extension !== "md") return { path: this.app.vault.adapter.getFullPath(f.path) };
    const ea = window.ExcalidrawAutomate?.getAPI?.();
    if (!ea) return null;
    try {
      if (!ea.isExcalidrawFile(f)) return null;
      const png = await ea.createPNG(f.path, 2, { withBackground: true, withTheme: false, isMask: false }, undefined, "light");
      const data = Buffer.from(await png.arrayBuffer());
      return { data, ext: "png", width: Math.round(data.readUInt32BE(16) / 2) };   // PNG header width, at scale 2
    } finally { ea.destroy?.(); }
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
    const c = editor.getCursor("from");
    editor.replaceSelection(spaced(editor.getLine(c.line).slice(0, c.ch), text));
    const big = enlargeEdit(editor.getValue(), editor.posToOffset(editor.getCursor()));   // ( ) around a \frac → \left( \right)
    if (big) editor.cm.dispatch({ changes: big.changes, userEvent: "input" });
    editor.focus();
  }

  // What ⌥ click at (x, y) on element t would insert: {text, rect, editor} (+ view, pos, doc on raw LaTeX), or null.
  // ⌥ alone takes the item (between + − =); ⌥⌘ the single symbol with its scripts. The hover box and the click
  // both ask here, so what lights up is what goes in.
  pickAt(t, x, y, fine) {
    const cmEl = t && t.closest && t.closest(".cm-editor");
    if (!cmEl || t.closest(".cm-tooltip")) return null;   // Reading mode; Latex Suite's math-preview popup
    const view = EditorView.findFromDOM(cmEl), md = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !md) return null;
    const doc = view.state.doc.toString(), editor = md.editor;
    const widget = t.closest(".math, .cm-embed-block");
    if (widget) {                                       // rendered equation
      const p = view.posAtDOM(widget), r = mathRanges(doc).find((m) => p >= m.start && p <= m.end);
      if (!r) return null;
      const n = fine && termNode(t), it = fine ? n && { latex: wholeEquation(n.getAttribute("data-latex")), nodes: [n] } : renderedItem(t);
      const L = t.closest("[data-latex]"), blank = !t.closest("mjx-c") && (!L || WHOLE.test(L.tagName) || /^mjx-m(style|table)$/i.test(L.tagName));
      const side = !fine && (blank || !it) && widget.querySelector("mjx-math"), sd = side && renderedSide(side, x, y);
      if (sd) return { text: sd.latex, rect: union(sd.nodes.map((k) => k.getBoundingClientRect())), editor };
      if (it && it.latex) return { text: it.latex, rect: union(it.nodes.map((k) => k.getBoundingClientRect())), editor };
      return { text: wholeEquation(doc.slice(r.from, r.to)), rect: (widget.querySelector("mjx-container") || widget).getBoundingClientRect(), editor };
    }
    const pos = this.charAt(view, x, y), r = pos != null && mathRanges(doc).find((m) => pos >= m.from && pos < m.to);
    if (!r) return null;
    const sp = (fine ? termSpan : itemSpan)(doc.slice(r.from, r.to), pos - r.from);
    const [a, b] = sp ? [r.from + sp[0], r.from + sp[1]] : [r.from, r.to];
    return { text: sp ? doc.slice(a, b) : wholeEquation(doc.slice(a, b)), rect: rangeRect(view, a, b), editor, view, pos, doc };
  }

  // The box around what ⌥ click would take, while ⌥ is held (redrawn once a frame at most).
  hover(e) {
    if (e) this.mouse = { x: e.clientX ?? this.mouse?.x, y: e.clientY ?? this.mouse?.y, alt: e.altKey, meta: e.metaKey };
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      const m = this.mouse, t = m && m.alt && m.x != null && document.elementFromPoint(m.x, m.y);
      const p = t && !this.drag && this.pickAt(t, m.x, m.y, m.meta);
      if (!p || !p.rect.width) return this.box && this.box.hide();
      this.box = this.box || document.body.createDiv({ cls: "chalk-pick" });
      Object.assign(this.box.style, { left: p.rect.left - 2 + "px", top: p.rect.top - 2 + "px", width: p.rect.width + 4 + "px", height: p.rect.height + 4 + "px" });
      this.box.show();
    });
  }

  down(e) {
    if (!e.altKey || e.button !== 0) return;
    const p = this.pickAt(e.target, e.clientX, e.clientY, e.metaKey);
    if (!p) return;
    this.stop(e); this.swallowClick = true;
    this.target = p.editor;
    if (p.view) this.drag = { ...p, x: e.clientX, y: e.clientY };   // raw LaTeX: a drag takes the span instead
    else this.insert(p.text);
  }

  up(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.stop(e);
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return this.insert(d.text);
    const p2 = d.view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (p2 != null) this.insert(d.doc.slice(Math.min(d.pos, p2), Math.max(d.pos, p2)).trim());
  }

  // Finger or Pencil with a keyboard (iPad): ⌥ tap / ⌥ drag pick as the mouse does, and a double tap edits a LaTeX label.
  // Taken at touchstart: later, iPadOS has already moved the cursor to the tap, and the term would land there.
  touch(e) {
    const t = e.changedTouches[0], type = e.type, one = e.touches.length === 1;
    const m = { target: t.target, clientX: t.clientX, clientY: t.clientY, button: 0, metaKey: e.metaKey || !!this.mouse?.meta,
      altKey: e.altKey || !!this.mouse?.alt,       // the key events' ⌥, in case the touch doesn't carry it
      preventDefault: () => e.preventDefault(), stopImmediatePropagation: () => e.stopImmediatePropagation() };
    if (type === "touchstart") {
      this.touched = null;
      if (!one) { this.drag = null; this.tap = null; return; }   // a second finger: scroll or zoom
      const last = this.tap, now = Date.now();
      this.tap = { x: t.clientX, y: t.clientY, at: now };
      this.swallowClick = false;
      this.down(m);
      if (this.swallowClick) this.touched = "pick";
      else if (last && now - last.at < 300 && Math.hypot(t.clientX - last.x, t.clientY - last.y) < 20 && this.labelAt(m)) {
        this.stop(e); this.touched = "label";      // opens on release, as T does
      }
      this.swallowClick = false;                   // a stopped touch sends no click
      return;
    }
    if (!this.touched) return;
    this.stop(e);
    if (type === "touchmove") return;
    if (type === "touchcancel") this.drag = null;
    else if (this.touched === "pick") this.up(m);
    else this.drawDouble(m);
    this.touched = this.tap = null;
  }

  // Index of the character under the mouse (posAtCoords gives the nearest gap between chars).
  charAt(view, x, y) {
    let pos = view.posAtCoords({ x, y });
    if (pos == null) return null;
    const c = view.coordsAtPos(pos);
    if (c && x < c.left && pos > 0) pos--;
    return pos;
  }
}

const union = (rs) => rs.reduce((u, r) => (u ? new DOMRect(Math.min(u.left, r.left), Math.min(u.top, r.top),
  Math.max(u.right, r.right) - Math.min(u.left, r.left), Math.max(u.bottom, r.bottom) - Math.min(u.top, r.top)) : r), null);
function rangeRect(view, a, b) {   // screen box of doc[a, b)
  try {
    const s = view.domAtPos(a), e = view.domAtPos(b), r = document.createRange();
    r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset);
    return r.getBoundingClientRect();
  } catch { return new DOMRect(); }
}

// x^\alpha + y would read as \alphay: a term starting with a letter after a control word gets a space.
function spaced(before, text) { return /\\[A-Za-z]+$/.test(before) && /^[A-Za-z]/.test(text) ? " " + text : text; }

module.exports = Chalk;
module.exports.spaced = spaced;
module.exports.pickTerm = pickTerm;
module.exports.itemSpan = itemSpan;
module.exports.mathRanges = mathRanges;
module.exports.wholeEquation = wholeEquation;
module.exports.renderedTerm = renderedTerm;
module.exports.renderedItem = renderedItem;
module.exports.alignRow = alignRow;
module.exports.rowsOf = rowsOf;
module.exports.enterEdit = enterEdit;
module.exports.mergeEdit = mergeEdit;
module.exports.leaveEdit = leaveEdit;
module.exports.tagEdit = tagEdit;
module.exports.liveAlign = liveAlign;
module.exports.quadEdit = quadEdit;
module.exports.spaceFirst = spaceFirst;
module.exports.enlargeEdit = enlargeEdit;
module.exports.dateName = dateName;
module.exports.exportText = exportText;
module.exports.displayTex = displayTex;
module.exports.shapeAst = shapeAst;
module.exports.exportPdf = exportPdf;
module.exports.questionLabels = questionLabels;
module.exports.solutionLines = solutionLines;
module.exports.pasteSolution = pasteSolution;
module.exports.readSnippets = readSnippets;
module.exports.snippetFile = snippetFile;
module.exports.putSnippet = putSnippet;
module.exports.snippetError = snippetError;
module.exports.labelTex = labelTex;
module.exports.labelSource = labelSource;
