// Stubs Obsidian's modules so main.js loads under plain node (test.js, dev/export.js).
const Module = require("module");
const load = Module._load;
Module._load = (r, ...a) => (r === "obsidian" ? { Plugin: class {}, MarkdownView: class {}, Notice: class {}, Modal: class {}, Setting: class {}, TFolder: class {}, SuggestModal: class {}, PluginSettingTab: class {}, ItemView: class {}, editorInfoField: {} }
  : r === "@codemirror/view" ? { EditorView: {}, Decoration: { mark: () => ({}), line: () => ({}) }, ViewPlugin: { fromClass: () => ({}) }, WidgetType: class {}, Direction: {}, keymap: { of: (x) => x } }
  : r === "@codemirror/state" ? { RangeSetBuilder: class {}, StateField: { define: () => ({}) }, Prec: { lowest: (x) => x, highest: (x) => x } } : load(r, ...a));
