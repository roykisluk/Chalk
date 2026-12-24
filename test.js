// Parser check: node test.js  (stubs Obsidian's modules; tests the pure functions only)
require("./dev/stub.js");
const assert = require("assert");
const { pickTerm, itemSpan, renderedItem, mathRanges, wholeEquation, renderedTerm, alignRow, rowsOf, enterEdit, mergeEdit, leaveEdit, dateName,
  exportText, displayTex, shapeAst, questionLabels, solutionLines, tagEdit, pasteSolution,
  readSnippets, snippetFile, putSnippet, snippetError, labelTex, labelSource, spaced } = require("./main.js");

// click at the first occurrence of `at` (offset k inside it)
const pick = (s, at, k = 0) => pickTerm(s, s.indexOf(at) + k);

const vu = String.raw`\delta W_{h}(k)=c+\sum_{j=1}^{M_{r}}\mu_{j}^{h g}(\phi)[\operatorname*{m a x}\{W_{F j}(k)-W_{h}(k),0\}]`;
assert.strictEqual(pick(vu, String.raw`\mu`), String.raw`\mu_{j}^{h g}(\phi)`);
assert.strictEqual(pick(vu, String.raw`\phi`, 2), String.raw`\phi`);       // inside a function argument
assert.strictEqual(pick(vu, String.raw`\phi`, -1), String.raw`\mu_{j}^{h g}(\phi)`);  // on its "("
assert.strictEqual(pick(vu, "W_{h}"), "W_{h}(k)");
assert.strictEqual(pick(vu, "W_{F j}", 4), "W_{F j}(k)");                 // click on the subscript
assert.strictEqual(pick(vu, String.raw`\sum`), String.raw`\sum_{j=1}^{M_{r}}`);
assert.strictEqual(pick(vu, String.raw`[\op`), vu.slice(vu.indexOf(String.raw`[\op`)));   // bracket → whole group
assert.strictEqual(pick(vu, String.raw`\{`), String.raw`\{W_{F j}(k)-W_{h}(k),0\}`);
assert.strictEqual(pick(vu, String.raw`\operatorname`), String.raw`\operatorname*{m a x}`);

const s = String.raw`G_{A}(\underline{Z_{A}})=\frac{q_{A}h(\underline{Z_{A}})-c_{A}-d}{\delta+ \mu_{n}}=0`;
assert.strictEqual(pick(s, String.raw`\underline`), String.raw`\underline{Z_{A}}`);
assert.strictEqual(pick(s, "Z_{A}", 2), String.raw`\underline{Z_{A}}`);        // inside decorator → whole
assert.strictEqual(pick(s, "q_{A}", 3), "q_{A}");                               // click the A
assert.strictEqual(pick(s, "h(", 0), String.raw`h(\underline{Z_{A}})`);
assert.strictEqual(pick(s, String.raw`\frac`), s.slice(s.indexOf(String.raw`\frac`), s.lastIndexOf("=")));
assert.strictEqual(pick(s, String.raw`\mu`), String.raw`\mu_{n}`);    // inside \frac → inner term
assert.strictEqual(pick(s, "G_{A}"), String.raw`G_{A}(\underline{Z_{A}})`);

const p = String.raw`q_{A}(\delta+\mu_{n})>0`;
assert.strictEqual(pick(p, "q_{A}"), "q_{A}");                                  // no swallowing (\delta+...)
assert.strictEqual(pick(p, "("), String.raw`(\delta+\mu_{n})`);

const l = String.raw`d+\mu_{A}^{gh}(\phi)\left[ max\left\{  W_{FA}\left( \underline{Z_{A}}-\frac{d}{\delta} \right)  \right\},0 \right]`;
assert.strictEqual(pick(l, String.raw`\left\{`), String.raw`\left\{  W_{FA}\left( \underline{Z_{A}}-\frac{d}{\delta} \right)  \right\}`);
assert.strictEqual(pick(l, "W_{FA}"), "W_{FA}");

// markdown side: ranges, empty block, outer {…} wrapper
const doc = "x $a_1$ y\n$$\n\n$$\n$$\n{\\delta W_{h}=c}\n$$\n";
const r = mathRanges(doc);
assert.strictEqual(r.length, 3);
assert.strictEqual(doc.slice(r[0].from, r[0].to), "a_1");
assert.strictEqual(wholeEquation(doc.slice(r[1].from, r[1].to)), "");
assert.strictEqual(wholeEquation(doc.slice(r[2].from, r[2].to)), String.raw`\delta W_{h}=c`);
// \$ is a literal dollar, not a delimiter
const esc = String.raw`costs \$5 and $x$, and $a \$ b$`;
assert.deepStrictEqual(mathRanges(esc).map((m) => esc.slice(m.from, m.to)), ["x", String.raw`a \$ b`]);

// rendered side: a fake MathJax 4 tree (scripts sit in an mjx-script box, as in real CHTML output) for  y^{1-\alpha} + \left(I - p_x\right)  (same tags and data-latex as real output)
const el = (tag, latex, ...kids) => {
  const n = { tagName: tag.toUpperCase(), parentElement: null, attrs: latex == null ? {} : { "data-latex": latex },
    getAttribute: (k) => n.attrs[k] ?? null, hasAttribute: (k) => k in n.attrs,
    closest: () => { for (let p = n; p; p = p.parentElement) if (p.hasAttribute("data-latex")) return p; return null; } };
  for (const k of kids) k.parentElement = n;
  return n;
};
const alpha = el("mjx-mi", String.raw`\alpha`), y = el("mjx-mi", "y"), plus = el("mjx-mo", "+");
const x = el("mjx-mi", "x"), lf = el("mjx-mo", String.raw`\left(`), glyph = el("mjx-c", null);
const ysup = el("mjx-msup", String.raw`y^{1-\alpha}`, y, el("mjx-script", null, el("mjx-TeXAtom", "{1-\\alpha}", el("mjx-mn", "1"), el("mjx-mo", "-"), alpha)));
const px = el("mjx-msub", "p_x", el("mjx-mi", "p"), el("mjx-script", null, x));
const I = el("mjx-mi", "I", glyph);
const grp = el("mjx-mrow", String.raw`\left(I - p_x\right)`, lf, I, el("mjx-mo", "-"), px, el("mjx-mo", String.raw`\right)`));
el("mjx-math", String.raw`y^{1-\alpha} + \left(I - p_x\right)`, ysup, plus, grp);
assert.strictEqual(renderedTerm(y), String.raw`y^{1-\alpha}`);        // base → with its script
assert.strictEqual(renderedTerm(alpha), String.raw`y^{1-\alpha}`);    // inside the script → whole term
assert.strictEqual(renderedTerm(x), "p_x");                            // subscript → its term
assert.strictEqual(renderedTerm(glyph), "I");                          // char box inside mjx-mi
assert.strictEqual(renderedTerm(lf), String.raw`\left(I - p_x\right)`);  // fence → group
assert.strictEqual(renderedTerm(plus), null);                          // operator → caller uses whole equation

// ⌥ click items, raw: between + − = , ; "=" → its right side; a sign → the signed item; fraction parts whole
const it = (s, at, k = 0) => { const r = itemSpan(s, s.indexOf(at) + k); return r && s.slice(...r); };
const row = String.raw`-5\mu+5-q_{2}-5\mu+\mu q_{2}-2+2\mu &=0`;
assert.deepStrictEqual([it(row, String.raw`\mu q`), it(row, "q_{2}", 2), it(row, "5"), it(row, "-"), it(row, "+"), it(row, "="), it(row, "&")],
  [String.raw`\mu q_{2}`, "q_{2}", String.raw`5\mu`, String.raw`-5\mu`, "+5", "0", null]);
const fr = String.raw`q_{2} &=\frac{3-8\mu}{1-\mu}= 3- \frac{5\mu}{1-\mu}`;
assert.deepStrictEqual([it(fr, "8"), it(fr, "1-"), it(fr, String.raw`\frac`), it(fr, "=", 0), it(fr, "= 3"), it(fr, "3- ")],
  [String.raw`3-8\mu`, String.raw`1-\mu`, String.raw`\frac{3-8\mu}{1-\mu}`, String.raw`\frac{3-8\mu}{1-\mu}`, String.raw`3- \frac{5\mu}{1-\mu}`, "3"]);
const pa = String.raw`q_{2}(1-\mu) = \left( \frac{50}{c} \right)^{2} + \sqrt{ q }c + \frac{\frac{a}{b}+c}{d}`;
assert.deepStrictEqual([it(pa, "q"), it(pa, "("), it(pa, "1"), it(pa, ")"), it(pa, "50"), it(pa, String.raw`\left`), it(pa, String.raw`\sqrt`), it(pa, " q ", 1), it(pa, "}c", 1), it(pa, "{a}", 1), it(pa, "+c", 1)],
  [String.raw`q_{2}(1-\mu)`, String.raw`(1-\mu)`, "1", String.raw`(1-\mu)`, "50", String.raw`\left( \frac{50}{c} \right)^{2}`, String.raw`\sqrt{ q }`, "q", String.raw`\sqrt{ q }c`, "a", String.raw`\frac{a}{b}+c`]);
assert.strictEqual(it(String.raw`u_{1}(q_{1},T_{1}) \geq 0`, ","), String.raw`(q_{1},T_{1})`);   // a comma in brackets → the group

// ⌥ click items, rendered: a fake MathJax 4 tree for  q_{2}(1-\mu) = \frac{3-8\mu}{1-\mu}
const dom = (tag, latex, ...kids) => {
  const n = el(tag, latex, ...kids);
  Object.assign(n, { children: kids, firstElementChild: kids[0] || null,
    contains: (x) => { for (let p = x; p; p = p.parentElement) if (p === n) return true; return false; },
    closest: (sel) => { for (let p = n; p; p = p.parentElement) if (sel === "[data-latex]" ? p.hasAttribute("data-latex") : sel.split(", ").includes(p.tagName.toLowerCase())) return p; return null; } });
  return n;
};
const mo = (x) => dom("mjx-mo", x), mi = (x) => dom("mjx-mi", x), mn = (x) => dom("mjx-mn", x);
const two = mn("2"), qsub = dom("mjx-msub", "q_{2}", mi("q"), dom("mjx-script", null, dom("mjx-texatom", "{2}", two)));
const one = mn("1"), mu = mi("\\mu"), minus = mo("-"), lp = mo("("), eq = mo("=");
const eight = mn("8"), num = dom("mjx-mrow", "3-8\\mu", mn("3"), mo("-"), eight, mi("\\mu"));
const bar = dom("mjx-line", null), den = dom("mjx-mrow", "1-\\mu", mn("1"), mo("-"), mi("\\mu"));
const frac = dom("mjx-mfrac", "\\frac{3-8\\mu}{1-\\mu}", dom("mjx-frac", null, dom("mjx-num", null, num), dom("mjx-dbox", null, bar, dom("mjx-den", null, den))));
dom("mjx-math", "x", qsub, lp, one, minus, mu, mo(")"), eq, frac);
const ri = (n) => renderedItem(n)?.latex ?? null;
assert.deepStrictEqual([ri(two), ri(one), ri(mu), ri(minus), ri(lp), ri(eq), ri(eight), ri(bar), ri(den.children[2])],
  ["q_{2}(1-\\mu)", "1", "\\mu", "-\\mu", "(1-\\mu)", "\\frac{3-8\\mu}{1-\\mu}", "3-8\\mu", "\\frac{3-8\\mu}{1-\\mu}", "1-\\mu"]);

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

// Leaving a derivation by click/arrow (not Enter on the empty row): its empty last "&" row goes
const lv = (d, from, to) => { const e = leaveEdit(d, from, to); return e && d.slice(0, e.from) + e.insert + d.slice(e.to); };
assert.strictEqual(lv(d2, c2, d2.length), "text\n$$\n\\begin{aligned}\ny &= a + b \\\\\n&= c\n\\end{aligned}\n$$\nmore");
assert.strictEqual(lv(d2, c2, 0), lv(d2, c2, d2.length));                                  // up or down
assert.strictEqual(leaveEdit(d2, c2, c2 - 3), null);                                         // still inside
assert.strictEqual(leaveEdit(d2, 2, d2.length), null);                                       // wasn't inside
assert.strictEqual(leaveEdit(d3, d3.indexOf("= c"), d3.length), null);                       // nothing empty to drop
assert.strictEqual(leaveEdit("$$\n\\begin{aligned}\n&\n\\end{aligned}\n$$\n", 20, 40), null);  // only row: left alone

// Inside a callout every line keeps its "> "
let [q0, k0] = at("> [!solution] x\n> $$y = a + b|$$\n> next");
let [q1, k1] = apply(q0, enterEdit(q0, k0));
assert.strictEqual(q1, "> [!solution] x\n> $$\n> \\begin{aligned}\n> y &= a + b \\\\\n> &\n> \\end{aligned}\n> $$\n> next");
assert.strictEqual(q1.slice(k1 - 3, k1), "> &");
q1 = q1.slice(0, k1) + "= c" + q1.slice(k1); k1 += 3;
let [q2, k2] = apply(q1, enterEdit(q1, k1));
assert.strictEqual(q2, "> [!solution] x\n> $$\n> \\begin{aligned}\n> y &= a + b \\\\\n> &= c \\\\\n> &\n> \\end{aligned}\n> $$\n> next");
assert.strictEqual(lv(q2, k2, q2.length), "> [!solution] x\n> $$\n> \\begin{aligned}\n> y &= a + b \\\\\n> &= c\n> \\end{aligned}\n> $$\n> next");
let [q3, k3] = apply(q2, enterEdit(q2, k2));                                                // Enter on the empty row
assert.strictEqual(q3, "> [!solution] x\n> $$\n> \\begin{aligned}\n> y &= a + b \\\\\n> &= c\n> \\end{aligned}\n> $$\n> \n> next");
assert.strictEqual(q3.slice(k3), "\n> next");                                                // still inside the box
const qm = "> $$a = b$$\n>\n> $$= c$$", qe = mergeEdit(qm, 3);
assert.strictEqual(qm.slice(0, qe.from) + qe.insert + qm.slice(qe.to), "> $$\n> \\begin{aligned}\n> a &= b \\\\\n> &= c\n> \\end{aligned}\n> $$");

// Merge: the run around the cursor, stopping at text
const md = "intro\n$$a = b$$\n\n$$= c$$\n$$\n\\begin{align}\n\\\\\nc &= d\n\\end{align}\n$$\nstep 2\n$$e = f$$";
const m = mergeEdit(md, md.indexOf("= c"));
assert.strictEqual(md.slice(0, m.from) + m.insert + md.slice(m.to),
  "intro\n$$\n\\begin{aligned}\na &= b \\\\\n&= c \\\\\nc &= d\n\\end{aligned}\n$$\nstep 2\n$$e = f$$");
assert.strictEqual(mergeEdit("$$a = b \\tag{1}$$\n$$= c$$", 2).insert, "$$\n\\begin{aligned}\na &= b \\\\\n&= c\n\\end{aligned} \\tag{1}\n$$");
assert.ok(mergeEdit("$$a = b \\tag{1}$$\n$$= c \\tag{2}$$", 2).error);
assert.ok(mergeEdit("no math", 2).error);

// Export: Obsidian markdown → what pandoc reads
assert.strictEqual(exportText("---\nchalk: notes\n---\nA %%hidden%%\n![[a b.png|300]] ![[x (1).png]] [[Note|alias]] [[Other]]"),
  "A \n![](a%20b.png){width=300px} ![](x%20%281%29.png) alias Other");
assert.strictEqual(exportText("$$\nx\n$$\n---\nnext"), "$$\nx\n$$\n\n---\nnext");          // a rule, not a setext heading
assert.strictEqual(exportText("$$\na\n\nb\n$$"), "$$\na\nb\n$$");                           // blank line inside $$

// Export: a run of $$ blocks → one align*, unnumbered; a typed \tag numbers the row it ends
assert.strictEqual(displayTex(["a = b", "= c"]), "\\begin{align*}\na &= b \\\\\n&= c\n\\end{align*}");
assert.strictEqual(displayTex(["\\begin{align}\n \\\\\n & \\pi = x = \\\\\n & 6\n\\end{align}"]),  // Roy's stray \; & as typed
  "\\begin{align*}\n& \\pi = x = \\\\\n& 6\n\\end{align*}");
assert.strictEqual(displayTex(["\\begin{aligned}\na &= b \\\\\n&= c\n\\end{aligned} \\tag{2}", "d = e \\tag{3}"]),
  "\\begin{align*}\na &= b \\\\\n&= c \\tag{2} \\\\\nd &= e \\tag{3}\n\\end{align*}");     // tag after aligned → its last row
assert.strictEqual(displayTex(["x = 1", "\\begin{gather} y \\end{gather}"]),
  "\\begin{align*}\nx &= 1\n\\end{align*}\n\\begin{gather} y \\end{gather}");
assert.strictEqual(displayTex(["\\begin{split} a &= b \\end{split}"]), "\\begin{equation*}\n\\begin{split} a &= b \\end{split}\n\\end{equation*}");

// "tag" → \tag{N}, numbered in order; in aligned it goes after \end{aligned}
const tg = (d) => { const at = d.indexOf("|"); d = d.replace("|", ""); const e = tagEdit(d, at); if (!e) return null;
  for (const c of [...e.changes].reverse()) d = d.slice(0, c.from) + c.insert + d.slice(c.to ?? c.from); return d; };
assert.strictEqual(tg("$$x = 1 ta|$$"), "$$x = 1 \\tag{1}$$");
assert.strictEqual(tg("$$a \\tag{1}$$ $$x ta|$$ $$b \\tag{2}$$ $$c \\tag{7}$$"), "$$a \\tag{1}$$ $$x \\tag{2}$$ $$b \\tag{3}$$ $$c \\tag{4}$$");
assert.strictEqual(tg("$$\n\\begin{aligned}\na &= b ta|\n\\end{aligned}\n$$"), "$$\n\\begin{aligned}\na &= b \n\\end{aligned} \\tag{1}\n$$");
assert.strictEqual(tg("> $$\n> \\begin{aligned}\n> a &= ta|\n> \\end{aligned}\n> $$"), "> $$\n> \\begin{aligned}\n> a &= \n> \\end{aligned} \\tag{1}\n> $$");
assert.strictEqual(tg("$$x \\tag{1} ta|$$"), null);       // one tag per block
assert.strictEqual(tg("$x ta|$"), null);                   // inline math takes no tag
assert.strictEqual(tg("$$\\beta = sta|$$"), null);         // part of a word
assert.strictEqual(tg("$$\\ta|$$"), null);
// Enter on a middle row opens a row below it; Enter on an empty row ends the derivation; left-aligned lists stay
const D = (...rows) => "$$\n\\begin{aligned}\n" + rows.join(" \\\\\n") + "\n\\end{aligned}\n$$";
const ent2 = (d) => { const [x, c] = at(d), e = enterEdit(x, c); if (!e) return null; const [y, k] = apply(x, e); return y.slice(0, k) + "|" + y.slice(k); };
assert.strictEqual(ent2(D("a &= b|", "&= c")), "$$\n\\begin{aligned}\na &= b \\\\\n&| \\\\\n&= c\n\\end{aligned}\n$$");   // cursor before the \\
assert.strictEqual(ent2("$$\n\\begin{aligned}\na &= b \\\\|\n&= c\n\\end{aligned}\n$$"), "$$\n\\begin{aligned}\na &= b \\\\\n&| \\\\\n&= c\n\\end{aligned}\n$$");
assert.strictEqual(ent2("$$\n\\begin{aligned}\na &= b \\\\\n&| \\\\\n&= c\n\\end{aligned}\n$$"), D("a &= b", "&= c") + "\n|");
assert.strictEqual(ent2(D("& IR: u = t \\geq 0", "&IC: u \\geq v|")), D("& IR: u = t \\geq 0", "&IC: u \\geq v", "&|").replace("&| \\\\", "&|"));
assert.strictEqual(ent2(D("a &= b", "&q = 8|")), D("&a = b", "&q = 8", "&|"));   // a new statement → left-lined list
assert.strictEqual(ent2(D("a &= b", "c &= d|")), D("a &= b", "c &= d", "&|"));     // lined up by hand: kept
assert.strictEqual(ent2(D("a &= b", "&\\iff c = d|")), D("a &= b", "&\\iff c = d", "&|"));   // continues the chain
assert.strictEqual(ent2("$$a = \\frac{1}{b|}$$"), D("a &= \\frac{1}{b}", "&|"));   // inside the last } still counts as the end
// Leaving tidies: the "&" row Chalk left lined up, empty rows and a trailing \\ dropped; left-aligned lists kept
const lv2 = (d) => { const e = leaveEdit(d, 20, d.length); return e && d.slice(0, e.from) + e.insert + d.slice(e.to); };
assert.strictEqual(lv2(D("q_{2}(1-\\mu) &= 3", "&q_{2}=3-\\mu") + "\nx"), D("&q_{2}(1-\\mu) = 3", "&q_{2}=3-\\mu") + "\nx");
assert.strictEqual(lv2("$$\n\\begin{aligned}\na &= b \\\\\n&= c \\\\\n\\end{aligned}\n$$\nx"), D("a &= b", "&= c") + "\nx");
assert.strictEqual(lv2(D("a &= b", "&", "&= c") + "\nx"), D("a &= b", "&= c") + "\nx");
assert.strictEqual(lv2(D("& IR: u = t", "&IC: u \\geq v") + "\nx"), null);
assert.strictEqual(lv2(D("a &= b", "& \\iff c = d") + "\nx"), null);

// Enter and leaving keep the tag after \end{aligned}
const ent = (d) => { const [x, c] = at(d), e = enterEdit(x, c); const [y, k] = apply(x, e); return y.slice(0, k) + "|" + y.slice(k); };
assert.strictEqual(ent("$$\nx = 1 \\tag{1}|\n$$"), "$$\n\\begin{aligned}\nx &= 1 \\\\\n&|\n\\end{aligned} \\tag{1}\n$$");
assert.strictEqual(ent("$$\n\\begin{aligned}\nx &= 1 \\\\\n&|\n\\end{aligned} \\tag{1}\n$$"), "$$\n\\begin{aligned}\nx &= 1\n\\end{aligned} \\tag{1}\n$$\n|");
assert.ok(leaveEdit("$$\n\\begin{aligned}\nx &= 1 \\\\\n&\n\\end{aligned} \\tag{1}\n$$\nafter", 30, 61));

// Export: the AST — questions at ----, part letters bold, solutions on/off, missing images
const S = (c) => ({ t: "Str", c }), M = (c) => ({ t: "Math", c: [{ t: "DisplayMath" }, c] }), BR = { t: "LineBreak" };
const note = () => ({ meta: {}, blocks: [
  { t: "Para", c: [S("א."), BR, M("x = 1"), BR, M("= 2"), BR, S("text")] },
  { t: "HorizontalRule" }, { t: "HorizontalRule" },
  { t: "BlockQuote", c: [{ t: "Para", c: [S("[!solution]"), { t: "Space" }, S("Full"), BR, S("body")] }] },
  { t: "Para", c: [{ t: "Image", c: [["", [], []], [], ["gone.png", ""]] }] }] });
const fm = { chalk: "recitation", lang: "he", recitation: 4, course: "Micro" };
let a = shapeAst(note(), { fm, name: "T4", solutions: true, images: new Map([["gone.png", null]]) });
assert.deepStrictEqual(a.blocks.map((b) => b.t === "RawBlock" ? b.c[1] : b.t),
  ["\\question", "Para", "\\question", "Plain", "Para", "\\end{chalkbox}", "Para"]);   // two rules in a row: one question
assert.deepStrictEqual(a.blocks[1].c.map((x) => x.t), ["Strong", "RawInline", "Str"]);
assert.strictEqual(a.blocks[1].c[1].c[1], "\\begin{align*}\nx &= 1 \\\\\n&= 2\n\\end{align*}");
assert.strictEqual(a.blocks[3].c[0].c[1], "\\begin{chalkbox}[solution]{");
assert.deepStrictEqual(a.blocks[3].c[1], S("Full"));
assert.strictEqual(a.blocks[6].c[0].t, "Code");                                         // missing image → placeholder
assert.strictEqual(a.meta.title.c, "פתרון תרגול 4");
assert.strictEqual(a.meta.hebrew.c, true);
a = shapeAst(note(), { fm, name: "T4", solutions: false, images: new Map() });
assert.ok(!a.blocks.some((b) => b.t === "Plain"));                                       // solution dropped
a = shapeAst(note(), { fm: {}, text: "English only", name: "N", solutions: true, images: new Map() });
assert.deepStrictEqual([a.meta.title.c, a.meta.hebrew.c, a.meta.questions.c], ["N", false, false]);  // no preset → notes
assert.ok(a.blocks.some((b) => b.t === "HorizontalRule"));
a = shapeAst(note(), { fm: { chalk: "recitation", lang: "en", recitation: 3 }, name: "N", solutions: true, images: new Map() });
assert.deepStrictEqual([a.meta.title.c, a.meta.hebrew.c, a.meta.lang], ["Recitation 3", false, undefined]);  // lang not passed to pandoc
a = shapeAst(note(), { fm: { chalk: "recitation", recitation: 3 }, text: "שאלה", name: "N", solutions: true, images: new Map() });
assert.strictEqual(a.meta.hebrew.c, true);                                                // Hebrew text → Hebrew
a = shapeAst(note(), { fm: { chalk: "recitation", lang: "en" }, text: "שאלה", name: "N", solutions: true, images: new Map() });
assert.strictEqual(a.meta.hebrew.c, false);                                               // lang: en wins
assert.strictEqual(pasteSolution("---\nchalk: recitation\n---\n----\nq\n![](x.png)", 31, "![](x.png)").insert, "\n\nSolution:\n");

// Export: an image with its own width still shrinks to the page; table cells with no Hebrew read left to right
const cell = (...c) => [["", [], []], { t: "AlignDefault" }, 1, 1, [{ t: "Plain", c }]];
const wide = () => ({ meta: {}, blocks: [
  { t: "Para", c: [{ t: "Image", c: [["", [], [["width", "868px"]]], [], ["a.png", ""]] }] },
  { t: "Table", c: [["", [], []], [null, []], [], [["", [], []], []],
    [[["", [], []], 0, [], [[["", [], []], [cell(S("שמאל")), cell(S("0.4,"), { t: "Space" }, S("-0.4"))]]]]], [["", [], []], []]] }] });
a = shapeAst(wide(), { fm: {}, text: "שאלה", name: "N", solutions: true, images: new Map() });
const span = a.blocks[1].c[0].c[1], cells = a.blocks[2].c[4][0][3][0][1];
assert.deepStrictEqual([span[0].c[1], span[1].t, span[1].c[2][0], span[2].c[1]], ["\\pandocbounded{", "Image", "a.png", "}"]);
assert.deepStrictEqual([cells[0][4][0].c.length, cells[1][4][0].c[0].c[1]], [1, "\\foreignlanguage{english}{"]);
a = shapeAst(wide(), { fm: { chalk: "notes", lang: "en" }, name: "N", solutions: true, images: new Map() });
assert.strictEqual(a.blocks[1].c[4][0][3][0][1][1][4][0].c.length, 3);                   // English PDF: cells untouched

a = shapeAst({ meta: {}, blocks: [{ t: "Para", c: [S("a"), { t: "RawInline", c: ["html", "<br>"] }, S("b")] }] }, { fm: {}, name: "N", solutions: true, images: new Map() });
assert.deepStrictEqual(a.blocks[0].c, [S("a"), BR, S("b")]);                              // <br>: a line break, as in Obsidian

const stacked = wide();
stacked.blocks[1].c[4][0][3][0][1][0][4][0].c = [S("a"), BR, S("b")];
a = shapeAst(stacked, { fm: { chalk: "notes", lang: "en" }, name: "N", solutions: true, images: new Map() });
assert.ok(!JSON.stringify(a.blocks[1]).includes("LineBreak"));                            // stacked in the cell, table stays narrow

// Slides: plain beamer for a later restyle — callouts → blocks, unnumbered math, images fit the slide, no questions
const deck = () => ({ meta: {}, blocks: [
  { t: "Para", c: [M("a = b"), BR, M("= c")] },
  { t: "BlockQuote", c: [{ t: "Para", c: [S("[!warning]"), { t: "Space" }, S("Careful"), BR, S("body")] }] },
  { t: "HorizontalRule" },
  { t: "Para", c: [{ t: "Image", c: [["", [], [["width", "300px"]]], [], ["a.png", ""]] }] }] });
a = shapeAst(deck(), { fm: { chalk: "slides", title: "Talk" }, name: "N", solutions: true, images: new Map([["a.png", "img0.png"]]) });
assert.strictEqual(a.blocks[0].c[0].c[1], "\\begin{align*}\na &= b \\\\\n&= c\n\\end{align*}");
assert.strictEqual(a.blocks[1].c[0].c[1], "\\begin{alertblock}{");
assert.strictEqual(a.blocks[a.blocks.length - 3].c[1], "\\end{alertblock}");
assert.strictEqual(a.blocks[a.blocks.length - 2].t, "HorizontalRule");                  // pandoc's beamer writer: a new slide
assert.strictEqual(a.blocks[a.blocks.length - 1].c[0].c[1], "\\includegraphics[width=\\linewidth,height=0.7\\textheight,keepaspectratio]{img0.png}");
assert.deepStrictEqual([a.meta.questions.c, a.meta.hebrew.c], [false, false]);
assert.strictEqual(exportText("a\n. . .\nb"), "a\n\n. . .\n\nb");                      // a pause is its own paragraph
assert.deepStrictEqual(questionLabels("---\nchalk: slides\n---\n# A\n## x"), []);

// Editor labels
const lab = (md) => questionLabels(md).map((l) => l.line + " " + l.text);
assert.deepStrictEqual(lab("---\nchalk: recitation\nlang: he\n---\n\nimg\n$$\n----\n$$\ntext\n\n----\n\n----\nnext\n```\n----\n```"),
  ["5 שאלה 1:", "14 שאלה 2:"]);                       // ---- inside $$ or code doesn't count; empty questions don't
assert.deepStrictEqual(lab("---\nchalk: problem-set\nlang: en\n---\n# A\n## x\n## y\n# B\n## z"),
  ["4 Question 1.", "5 (a)", "6 (b)", "7 Question 2.", "8 (a)"]);
assert.deepStrictEqual(lab("no front matter\n----\nx"), []);   // only notes that name their preset

// Solutions marked by a "פתרון:" line: to the next ---- or heading; ---- inside $$ doesn't end it
assert.deepStrictEqual(solutionLines("---\nchalk: recitation\n---\nq\nפתרון:\na\n$$\nx\n----\n$$\n\n----\nq2\nSolution:\nb\n\n"),
  [[4, 9], [13, 14]]);
assert.deepStrictEqual(solutionLines("---\nchalk: notes\n---\nפתרון:\na"), []);          // notes have no questions
a = shapeAst({ meta: {}, blocks: [
  { t: "Para", c: [S("q")] },
  { t: "Para", c: [S("פתרון:"), BR, S("first")] },
  { t: "Para", c: [S("more")] },
  { t: "HorizontalRule" },
  { t: "Para", c: [S("q2")] }] }, { fm: { chalk: "recitation", lang: "he" }, name: "R", solutions: true, images: new Map() });
assert.deepStrictEqual(a.blocks.map((b) => b.t === "RawBlock" ? b.c[1] : b.t),
  ["\\question", "Para", "Plain", "Para", "Para", "\\end{chalkbox}", "\\question", "Para"]);
assert.strictEqual(a.blocks[2].c[0].c[1], "\\begin{chalkbox}[solution]{");
assert.deepStrictEqual(a.blocks[2].c[1], S("פתרון"));
assert.deepStrictEqual(a.blocks[3].c, [S("first")]);
a = shapeAst({ meta: {}, blocks: [{ t: "Para", c: [S("q")] }, { t: "Para", c: [S("פתרון:")] }, { t: "Para", c: [S("a")] }] },
  { fm: { chalk: "recitation" }, name: "R", solutions: false, images: new Map() });
assert.deepStrictEqual(a.blocks.map((b) => b.t === "RawBlock" ? b.c[1] : b.t), ["\\question", "Para"]);   // dropped
a = shapeAst({ meta: {}, blocks: [{ t: "Para", c: [S("q"), BR, S("פתרון:"), BR, S("a")] }] },   // no blank line before it
  { fm: { chalk: "recitation" }, name: "R", solutions: false, images: new Map() });
assert.deepStrictEqual(a.blocks.map((b) => b.t === "RawBlock" ? b.c[1] : b.t), ["\\question", "Para"]);
assert.deepStrictEqual(a.blocks[1].c, [S("q")]);

// A pasted screenshot gets a "פתרון:" line below it, once per question
const ps = (md, img) => { const pos = md.indexOf("|"), d = md.replace("|", img), e = pasteSolution(d, pos, img);
  return e && d.slice(0, e.from) + e.insert + d.slice(e.from) + " @" + e.cursor; };
const RC = "---\nchalk: recitation\nlang: he\n---\n";
const shot = "![[Pasted image 1.png]]";
let out1 = ps(RC + "q1\n----\n|\nnext", shot);
assert.strictEqual(out1.split(" @")[0], RC + "q1\n----\n" + shot + "\n\nפתרון:\n\nnext");
assert.strictEqual(out1.split(" @")[0].slice(+out1.split(" @")[1]), "\nnext");               // cursor on the answer line
assert.strictEqual(ps(RC + "|", "![](Pasted%20image.png)").split(" @")[0], RC + "![](Pasted%20image.png)\n\nפתרון:\n");
assert.strictEqual(ps(RC + "----\n|\n\nפתרון:\n", shot), null);                               // New question already put one
assert.ok(ps(RC + "פתרון:\nold\n----\n|", shot));                                             // that one belongs to the last question
assert.strictEqual(ps(RC + "|", "![[notes.md]]"), null);                                      // not an image
assert.strictEqual(ps("---\nchalk: notes\n---\n|", shot), null);                              // notes have no questions

// Snippets: Chalk's file round-trips, and Latex Suite (which runs it as a JS module) reads the same list
const sn = [{ trigger: ";lT", replacement: String.raw`\lambda_{T}^{uv}(\theta)`, options: "mA" },
  { trigger: "fr", replacement: "\\frac{$0}{$1} \\\\ \"q\"", options: "mA", description: "fraction" }];
const file = snippetFile(sn);
assert.deepStrictEqual(readSnippets(file), sn);
assert.deepStrictEqual(new Function(file.replace(/^export default/, "return"))(), sn);
assert.deepStrictEqual(readSnippets(snippetFile([])), []);
assert.deepStrictEqual(readSnippets(""), []);
const T = (l) => l.map((s) => s.trigger + "=" + s.replacement);
assert.deepStrictEqual(T(putSnippet(sn, { trigger: ";x", replacement: "x", options: "mA", description: "" })), [";lT=" + sn[0].replacement, "fr=" + sn[1].replacement, ";x=x"]);
assert.ok(!("description" in putSnippet([], { trigger: "a", replacement: "b", options: "", description: "" })[0]));
assert.deepStrictEqual(T(putSnippet(sn, { trigger: ";lT", replacement: "new", options: "mA" })), [";lT=new", "fr=" + sn[1].replacement]);  // same trigger: replaced in place
assert.deepStrictEqual(T(putSnippet(sn, { trigger: "fr", replacement: "renamed", options: "mA" }, ";lT")), ["fr=renamed"]);  // edit onto another's trigger
assert.strictEqual(snippetError({ trigger: "", replacement: "x", options: "mA" }), "The trigger is empty.");
assert.match(snippetError({ trigger: ";", replacement: "x", options: "mA" }), /rest of the trigger/);   // the prefilled ";" alone
assert.strictEqual(snippetError({ trigger: ";a", replacement: "x", options: "mA" }), null);
assert.match(snippetError({ trigger: "(a", replacement: "x", options: "rmA" }), /^Regex trigger/);
assert.strictEqual(snippetError({ trigger: "(a)", replacement: "x", options: "rmA" }), null);

// Excalidraw labels (T): math rendered, Hebrew plain, words upright, colour around it and back
const RED = "#e03131", L = (s) => labelTex(s, RED);
assert.deepStrictEqual(L("$Q_m = 33$"), { tex: "\\color{#e03131}{Q_m = 33}" });
assert.deepStrictEqual(L("$\\theta x_{1} $"), { tex: "\\color{#e03131}{\\theta x_{1}}" });          // a command's separating space stays
assert.deepStrictEqual(L("$AC of 1 firm$"), { tex: "\\color{#e03131}{AC\\ of\\ 1\\ \\text{firm}}" });
assert.deepStrictEqual(L("Cost"), { tex: "\\color{#e03131}{\\text{Cost}}" });
assert.deepStrictEqual(L("$MC=w$"), { tex: "\\color{#e03131}{MC=w}" });
assert.deepStrictEqual(L("$\\text{AC of} q$"), { tex: "\\color{#e03131}{\\text{AC of} q}" });      // own \text: left alone
assert.deepStrictEqual(L("$פ׳ ביקוש$"), { text: "פ׳ ביקוש" });
assert.deepStrictEqual(L("$MR מצרפי$"), { text: "MR מצרפי" });
assert.deepStrictEqual(L("\\color{green}e=mc^2"), { tex: "\\color{#e03131}{\\color{green}e=mc^2}" });   // Excalidraw's own boilerplate
assert.deepStrictEqual(L("\\begin{cases} a & x \\end{cases}"), { tex: "\\color{#e03131}{\\begin{cases} a & x \\end{cases}}" });
assert.deepStrictEqual(L("\\frac{Cost}{q}"), { tex: "\\color{#e03131}{\\frac{\\text{Cost}}{q}}" });   // words inside \frac still upright
assert.strictEqual(L("$$"), null);
assert.deepStrictEqual(labelSource(L("$Q_m$").tex), { src: "Q_m", color: RED });
assert.deepStrictEqual(labelSource("e=mc^2"), { src: "e=mc^2", color: null });                    // a formula Chalk didn't make


// New notes are named by date, DD-MM-YY like Roy's notes, then _2, _3…
const day = new Date(2026, 10, 5), taken = new Set(["05-11-26", "05-11-26_2"]);
assert.strictEqual(dateName(day, () => false), "05-11-26");
assert.strictEqual(dateName(day, (n) => taken.has(n)), "05-11-26_3");
assert.strictEqual(spaced("= x^\\alpha", "y^{1-\\alpha}"), " y^{1-\\alpha}");   // not \\alphay
assert.strictEqual(spaced("= x^\\alpha", "\\beta"), "\\beta");
assert.strictEqual(spaced("= x^2", "y"), "y");
console.log("all passed");

// v0.10: live align, \quad, space before / or a digit, \left( \right) after an insert
{
  const { liveAlign, quadEdit, spaceFirst, enlargeEdit } = require("./main.js");
  const run = (d) => { const [x, k] = at(d), e = liveAlign(x, k); return e && e.changes.slice().sort((a, b) => b.from - a.from).reduce((t, c) => t.slice(0, c.from) + (c.insert || "") + t.slice(c.to ?? c.from), x); };
  const blk = (row) => "$$\n\\begin{aligned}\ny &= a + b \\\\\n" + row + "\n\\end{aligned}\n$$";
  const blkL = (row) => blk(row).replace("y &= a + b", "&y = a + b");
  assert.strictEqual(run(blk("&x =|")), blkL("&x ="));                         // a new statement: rows go left
  assert.strictEqual(run(blk("& x = 3|")), blkL("& x = 3"));
  assert.strictEqual(run("> $$\n> \\begin{aligned}\n> y &= a \\\\\n> &x =|\n> \\end{aligned}\n> $$"), "> $$\n> \\begin{aligned}\n> &y = a \\\\\n> &x =\n> \\end{aligned}\n> $$");
  assert.strictEqual(run(blk("&x|")), null);                                    // no relation yet
  assert.strictEqual(run(blk("&= c|")), null);                                  // already lined up
  assert.strictEqual(run(blk("&x \\leq|")), blkL("&x \\leq"));
  assert.strictEqual(run("$$\n\\begin{aligned}\n& IR: u = 1 \\\\\n& IC: v =|\n\\end{aligned}\n$$"), null);   // left-lined list
  assert.strictEqual(run("$$x =|$$"), null);
  const q = (d) => { const [x, k] = at(d), e = quadEdit(x, k); return e && x.slice(0, e.from) + e.insert + x.slice(e.to); };
  assert.strictEqual(q("$a = b |$"), "$a = b\\quad $");
  assert.strictEqual(q("$a = b|$"), null);
  assert.strictEqual(q("$a \\ |$"), null);
  assert.strictEqual(q("$\\text{a |}$"), null);
  assert.strictEqual(q("text |"), null);
  const sf = (d, key) => spaceFirst(...at(d), key);
  assert.ok(sf("$x \\geq|$", "1") && sf("$x =|$", "/") && sf("$$\n&|\n$$", "1"));
  assert.ok(!sf("$x \\geq|$", "a") && !sf("$x =|$", ">") && !sf("$x \\geq |$", "1") && !sf("x =|", "1") && !sf("$\\text{a=|}$", "1"));
  const en = (d) => { const [x, k] = at(d), e = enlargeEdit(x, k); return e && e.changes.slice().reverse().reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.from), x); };
  assert.strictEqual(en("$0.5(\\sqrt{25-z}|+8)$"), "$0.5\\left(\\sqrt{25-z}+8\\right)$");
  assert.strictEqual(en("$[\\frac{a}{b}|]$"), "$\\left[\\frac{a}{b}\\right]$");
  assert.strictEqual(en("$(a+b|)$"), null);                                    // not tall
  assert.strictEqual(en("$\\left(\\frac{a}{b}|\\right)$"), null);              // already sized
  assert.strictEqual(en("$(\\frac{a}{b}|$"), null);                            // not closed
  assert.strictEqual(en("$(x^{\\frac{1}{2}|})$"), "$\\left(x^{\\frac{1}{2}}\\right)$");
}
// iPad: ⌥ touch picks (⌥ known only from the key events), a plain touch doesn't, a double tap opens a label on release.
{
  const Chalk = require("./main.js"), { Platform } = require("obsidian"), log = [];
  const c = Object.assign(Object.create(Chalk.prototype), {
    pickAt: () => ({ text: "x" }), insert: (t) => log.push(t), drawDouble: () => log.push("edit"), labelAt: () => onLabel });
  let onLabel = null, stopped = 0;
  const touch = (type, x = 10, n = type === "touchend" ? 0 : 1) => c.touch({ type, changedTouches: [{ target: {}, clientX: x, clientY: 10 }],
    touches: Array(n), altKey: false, preventDefault() { stopped++; }, stopImmediatePropagation() {} });
  const tap = (x) => { touch("touchstart", x); touch("touchend", x); };
  tap(); tap();
  assert.deepStrictEqual([log, stopped], [[], 0]);              // plain taps are left to Obsidian
  c.mouse = { alt: true }; tap();
  assert.deepStrictEqual(log, ["x"]);
  assert.ok(stopped && !c.swallowClick);                        // the next tap's click isn't eaten
  c.mouse.alt = false; onLabel = {}; tap(); touch("touchstart");
  assert.deepStrictEqual(log, ["x"]);
  touch("touchend");
  assert.deepStrictEqual(log, ["x", "edit"]);
  tap(10); tap(200);
  assert.deepStrictEqual(log, ["x", "edit"]);                   // two taps apart are not a double tap
  c.app = { workspace: { getActiveViewOfType: () => ({ file: {} }) } };
  Platform.isDesktopApp = true; assert.strictEqual(c.exportCmd(true, true), true);
  Platform.isDesktopApp = false; assert.strictEqual(c.exportCmd(true, true), false);
}

console.log("v0.11 ok");
