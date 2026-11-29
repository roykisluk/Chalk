// Parser check: node test.js  (stubs Obsidian's modules; tests the pure picker only)
const Module = require("module");
const load = Module._load;
Module._load = (r, ...a) => (r === "obsidian" ? { Plugin: class {}, MarkdownView: class {}, Notice: class {} }
  : r === "@codemirror/view" ? { EditorView: {}, Decoration: { mark: () => ({}) }, ViewPlugin: { fromClass: () => ({}) }, Direction: {}, keymap: { of: (x) => x } }
  : r === "@codemirror/state" ? { RangeSetBuilder: class {}, Prec: { lowest: (x) => x, highest: (x) => x } } : load(r, ...a));
const assert = require("assert");
const { pickTerm, mathRanges, wholeEquation, renderedTerm, alignRow, rowsOf, enterEdit, mergeEdit } = require("./main.js");

// click at the first occurrence of `at` (offset k inside it)
const pick = (s, at, k = 0) => pickTerm(s, s.indexOf(at) + k);

const vu = String.raw`\rho V_{u}(a)=b+\sum_{i=1}^{N_{s}}\lambda_{i}^{u v}(\theta)[\operatorname*{m a x}\{V_{E i}(a)-V_{u}(a),0\}]`;
assert.strictEqual(pick(vu, String.raw`\lambda`), String.raw`\lambda_{i}^{u v}(\theta)`);
assert.strictEqual(pick(vu, String.raw`\theta`, 2), String.raw`\theta`);       // inside a function argument
assert.strictEqual(pick(vu, String.raw`\theta`, -1), String.raw`\lambda_{i}^{u v}(\theta)`);  // on its "("
assert.strictEqual(pick(vu, "V_{u}"), "V_{u}(a)");
assert.strictEqual(pick(vu, "V_{E i}", 4), "V_{E i}(a)");                 // click on the subscript
assert.strictEqual(pick(vu, String.raw`\sum`), String.raw`\sum_{i=1}^{N_{s}}`);
assert.strictEqual(pick(vu, String.raw`[\op`), vu.slice(vu.indexOf(String.raw`[\op`)));   // bracket → whole group
assert.strictEqual(pick(vu, String.raw`\{`), String.raw`\{V_{E i}(a)-V_{u}(a),0\}`);
assert.strictEqual(pick(vu, String.raw`\operatorname`), String.raw`\operatorname*{m a x}`);

const s = String.raw`S_{T}(\underline{R_{T}})=\frac{p_{T}l(\underline{R_{T}})-f_{T}-b}{\rho+ \lambda_{s}}=0`;
assert.strictEqual(pick(s, String.raw`\underline`), String.raw`\underline{R_{T}}`);
assert.strictEqual(pick(s, "R_{T}", 2), String.raw`\underline{R_{T}}`);        // inside decorator → whole
assert.strictEqual(pick(s, "p_{T}", 3), "p_{T}");                               // click the T
assert.strictEqual(pick(s, "l(", 0), String.raw`l(\underline{R_{T}})`);
assert.strictEqual(pick(s, String.raw`\frac`), s.slice(s.indexOf(String.raw`\frac`), s.lastIndexOf("=")));
assert.strictEqual(pick(s, String.raw`\lambda`), String.raw`\lambda_{s}`);    // inside \frac → inner term
assert.strictEqual(pick(s, "S_{T}"), String.raw`S_{T}(\underline{R_{T}})`);

const p = String.raw`p_{T}(\rho+\lambda_{s})>0`;
assert.strictEqual(pick(p, "p_{T}"), "p_{T}");                                  // no swallowing (\rho+...)
assert.strictEqual(pick(p, "("), String.raw`(\rho+\lambda_{s})`);

const l = String.raw`b+\lambda_{T}^{uv}(\theta)\left[ max\left\{  V_{ET}\left( \underline{R_{T}}-\frac{b}{\rho} \right)  \right\},0 \right]`;
assert.strictEqual(pick(l, String.raw`\left\{`), String.raw`\left\{  V_{ET}\left( \underline{R_{T}}-\frac{b}{\rho} \right)  \right\}`);
assert.strictEqual(pick(l, "V_{ET}"), "V_{ET}");

// markdown side: ranges, empty block, outer {…} wrapper
const doc = "x $a_1$ y\n$$\n\n$$\n$$\n{\\rho V_{u}=b}\n$$\n";
const r = mathRanges(doc);
assert.strictEqual(r.length, 3);
assert.strictEqual(doc.slice(r[0].from, r[0].to), "a_1");
assert.strictEqual(wholeEquation(doc.slice(r[1].from, r[1].to)), "");
assert.strictEqual(wholeEquation(doc.slice(r[2].from, r[2].to)), String.raw`\rho V_{u}=b`);
// \$ is a literal dollar, not a delimiter
const esc = String.raw`costs \$5 and $x$, and $a \$ b$`;
assert.deepStrictEqual(mathRanges(esc).map((m) => esc.slice(m.from, m.to)), ["x", String.raw`a \$ b`]);

// rendered side: a fake MathJax 4 tree for  y^{1-\alpha} + \left(I - p_x\right)  (same tags and data-latex as real output)
const el = (tag, latex, ...kids) => {
  const n = { tagName: tag.toUpperCase(), parentElement: null, attrs: latex == null ? {} : { "data-latex": latex },
    getAttribute: (k) => n.attrs[k] ?? null, hasAttribute: (k) => k in n.attrs,
    closest: () => { for (let p = n; p; p = p.parentElement) if (p.hasAttribute("data-latex")) return p; return null; } };
  for (const k of kids) k.parentElement = n;
  return n;
};
const alpha = el("mjx-mi", String.raw`\alpha`), y = el("mjx-mi", "y"), plus = el("mjx-mo", "+");
const x = el("mjx-mi", "x"), lf = el("mjx-mo", String.raw`\left(`), glyph = el("mjx-c", null);
const ysup = el("mjx-msup", String.raw`y^{1-\alpha}`, y, el("mjx-TeXAtom", "{1-\\alpha}", el("mjx-mn", "1"), el("mjx-mo", "-"), alpha));
const px = el("mjx-msub", "p_x", el("mjx-mi", "p"), x);
const I = el("mjx-mi", "I", glyph);
const grp = el("mjx-mrow", String.raw`\left(I - p_x\right)`, lf, I, el("mjx-mo", "-"), px, el("mjx-mo", String.raw`\right)`));
el("mjx-math", String.raw`y^{1-\alpha} + \left(I - p_x\right)`, ysup, plus, grp);
assert.strictEqual(renderedTerm(y), String.raw`y^{1-\alpha}`);        // base → with its script
assert.strictEqual(renderedTerm(alpha), String.raw`y^{1-\alpha}`);    // inside the script → whole term
assert.strictEqual(renderedTerm(x), "p_x");                            // subscript → its term
assert.strictEqual(renderedTerm(glyph), "I");                          // char box inside mjx-mi
assert.strictEqual(renderedTerm(lf), String.raw`\left(I - p_x\right)`);  // fence → group
assert.strictEqual(renderedTerm(plus), null);                          // operator → caller uses whole equation

// derivations: & before the first depth-0 relation
const R = String.raw;
assert.strictEqual(alignRow(R`\sum_{i=1}^N x_i = 1`), R`\sum_{i=1}^N x_i &= 1`);          // not inside _{i=1}
assert.strictEqual(alignRow(R`\left( a=b \right)=c`), R`\left( a=b \right) &=c`);         // & never inside \left…\right
assert.strictEqual(alignRow(R`\left< x \right> \leq y`), R`\left< x \right> &\leq y`);    // \right> isn't a relation; \leq whole
assert.strictEqual(alignRow(R`\leftarrow x \le y`), R`\leftarrow x &\le y`);              // \le is a whole command, not \left…
assert.strictEqual(alignRow(R`\text{a=b} + c > 0`), R`\text{a=b} + c &> 0`);
assert.strictEqual(alignRow(R`f(x) = \begin{cases} 1 & x>0 \\ 0 & x\le 0 \end{cases}`),
  R`f(x) &= \begin{cases} 1 & x>0 \\ 0 & x\le 0 \end{cases}`);                              // cases' own & and \\ ignored
assert.strictEqual(alignRow("x &= y"), "x &= y");                                            // already aligned
assert.strictEqual(alignRow("= 0"), "&= 0");
assert.strictEqual(alignRow("&= 0"), "&= 0");
assert.strictEqual(alignRow("& x^* = 5"), "x^* &= 5");                                       // Chalk's leading & moves
assert.strictEqual(alignRow("Y := C + I"), "Y &:= C + I");
assert.strictEqual(alignRow("+ c"), "+ c");
assert.strictEqual(alignRow(R`{\rho V = b + c}`), R`\rho V &= b + c`);                    // outer {…} unwrapped                                                  // no relation: as typed
assert.deepStrictEqual(rowsOf("\\begin{align}\n\\\\\na &= b \\\\\n&= c\n\\end{align}"), ["a &= b", "&= c"]);  // stray leading \\

// Enter: wrap on first use, add rows, end on the empty row; step aside elsewhere
const at = (d, mark = "|") => [d.replace(mark, ""), d.indexOf(mark)];
const apply = (d, e) => [d.slice(0, e.from) + e.insert + d.slice(e.to), e.cursor];
let [d0, c0] = at("text\n$$y = a + b|$$\nmore");
let [d1, c1] = apply(d0, enterEdit(d0, c0));
assert.strictEqual(d1, "text\n$$\n\\begin{aligned}\ny &= a + b \\\\\n&\n\\end{aligned}\n$$\nmore");
assert.strictEqual(d1.slice(c1 - 2, c1 + 1), "\n&\n");                                       // cursor after the new &
d1 = d1.slice(0, c1) + "= c" + d1.slice(c1); c1 += 3;
let [d2, c2] = apply(d1, enterEdit(d1, c1));
assert.strictEqual(d2, "text\n$$\n\\begin{aligned}\ny &= a + b \\\\\n&= c \\\\\n&\n\\end{aligned}\n$$\nmore");
let [d3, c3] = apply(d2, enterEdit(d2, c2));                                                // Enter on the empty row
assert.strictEqual(d3, "text\n$$\n\\begin{aligned}\ny &= a + b \\\\\n&= c\n\\end{aligned}\n$$\n\nmore");
assert.strictEqual(d3.slice(c3), "\nmore");                                                   // cursor on a new line below
assert.strictEqual(mathRanges(d3).length, 1);
assert.strictEqual(enterEdit(...at("$$a|=b$$")), null);                                      // not at the end
assert.strictEqual(enterEdit(...at("$a=b|$")), null);                                        // inline math
assert.strictEqual(enterEdit(...at("$$a=b$$|")), null);                                      // after the closing $$
assert.strictEqual(enterEdit(...at("$$|$$")), null);                                         // empty block
assert.strictEqual(enterEdit(...at("$$\na=b\n|\n$$")), null);                                // blank line, not wrapped
assert.strictEqual(enterEdit(...at("$$\n\\begin{align}\na &= b|\n\\end{align}\n$$")), null);  // Latex Suite owns align
assert.strictEqual(enterEdit(...at("$$\nx = \\begin{cases} a \\\\ b|\\end{cases}\n$$")), null); // and cases

// Merge: the run around the cursor, stopping at text
const md = "intro\n$$a = b$$\n\n$$= c$$\n$$\n\\begin{align}\n\\\\\nc &= d\n\\end{align}\n$$\nstep 2\n$$e = f$$";
const m = mergeEdit(md, md.indexOf("= c"));
assert.strictEqual(md.slice(0, m.from) + m.insert + md.slice(m.to),
  "intro\n$$\n\\begin{aligned}\na &= b \\\\\n&= c \\\\\nc &= d\n\\end{aligned}\n$$\nstep 2\n$$e = f$$");
assert.ok(mergeEdit("$$a = b \\tag{1}$$\n$$= c$$", 2).error);
assert.ok(mergeEdit("no math", 2).error);

console.log("all passed");
