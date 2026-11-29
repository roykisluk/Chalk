// Export a note to PDF from the terminal, same code path as the plugin minus Excalidraw:
//   node dev/export.js note.md [out.pdf] [--no-solutions] [--attachments DIR]...
// Front matter: flat "key: value" lines only. Images are looked up next to the note and in each --attachments DIR.
require("./stub.js");
const fs = require("fs"), path = require("path"), os = require("os");
const { exportPdf } = require("../main.js");
const args = process.argv.slice(2), dirs = [];
for (let i = args.indexOf("--attachments"); i >= 0; i = args.indexOf("--attachments")) dirs.push(...args.splice(i, 2).slice(1));
const solutions = !args.includes("--no-solutions");
const [note, out = note.replace(/\.md$/, ".pdf")] = args.filter((a) => !a.startsWith("--"));
const text = fs.readFileSync(note, "utf8"), fm = {};
const m = /^---\n([\s\S]*?)\n---/.exec(text);
if (m) for (const l of m[1].split("\n")) { const k = /^([\w-]+):\s*"?(.*?)"?\s*$/.exec(l); if (k) fm[k[1]] = k[2] === "true" ? true : k[2] === "false" ? false : k[2]; }
const resolve = async (src) => {
  for (const d of [path.dirname(note), ...dirs]) { const p = path.join(d, src); if (fs.existsSync(p) && fs.statSync(p).isFile()) return { path: p }; }
  return null;
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chalk-"));
exportPdf({ text, fm, name: path.basename(note, ".md"), out: path.resolve(out), solutions, resolve, dir })
  .then(({ missing, warnings }) => {
    console.log("wrote", out, missing.length ? "\nmissing: " + missing.join(", ") : "", warnings ? "\n" + warnings : "");
    fs.rmSync(dir, { recursive: true });
  })
  .catch((e) => { console.error(e.message.split("\n").slice(-15).join("\n"), "\nkept", dir); process.exit(1); });
