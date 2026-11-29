// Drive a test Obsidian over DevTools (see CLAUDE.md "Testing in real Obsidian").
// node dev/cdp.mjs eval "<async js body>"   |   node dev/cdp.mjs type ";fb"   |   node dev/cdp.mjs shot out.png
import fs from "fs";
const [, , cmd, arg] = process.argv;
const list = await (await fetch("http://localhost:9333/json/list")).json();
const ws = new WebSocket(list.find((p) => p.type === "page" && p.url.includes("index.html")).webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
if (cmd === "eval") {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${arg} })()`, awaitPromise: true, returnByValue: true });
  console.log(JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description ?? r, null, 1));
} else if (cmd === "type") {             // real key presses, one char at a time (Latex Suite's snippets run on keydown)
  for (const text of arg) for (const type of ["rawKeyDown", "char", "keyUp"])
    await send("Input.dispatchKeyEvent", { type, key: text, text: type === "char" ? text : undefined });
} else if (cmd === "shot") {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(arg, Buffer.from(r.result.data, "base64")); console.log("saved", arg);
}
ws.close();
