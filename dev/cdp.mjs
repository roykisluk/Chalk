// Drive a test Obsidian over DevTools (see CLAUDE.md "Testing in real Obsidian").
// node dev/cdp.mjs eval "<async js body>"   |   node dev/cdp.mjs type ";fb"   |   node dev/cdp.mjs shot out.png
// node dev/cdp.mjs click "x,y[,clicks[,alt]]" (CSS pixels; clicks=2 → double-click)   |   node dev/cdp.mjs key "א,KeyT" (key + position)   |   node dev/cdp.mjs paste
import fs from "fs";
const [, , cmd, arg] = process.argv;
const list = await (await fetch("http://localhost:" + (process.env.CDP_PORT || 9333) + "/json/list")).json();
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
} else if (cmd === "key") {            // one key with its physical position (Chalk's T is by position, for the Hebrew layout)
  const [key, code] = arg.split(",");
  for (const type of ["rawKeyDown", "char", "keyUp"])
    await send("Input.dispatchKeyEvent", { type, key, code, text: type === "char" ? key : undefined });
} else if (cmd === "click") {          // real mouse: pointer events reach Excalidraw's canvas as from a hand
  const [x, y, n = 1, mod] = arg.split(",");      // 4th field "alt" → Option held
  for (let c = 1; c <= +n; c++) for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, x: +x, y: +y, button: "left", clickCount: c, modifiers: mod === "alt" ? 1 : 0 });
} else if (cmd === "paste") {          // a real Cmd+V of whatever is on the clipboard (images too)
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "v", code: "KeyV", modifiers: 4, commands: ["paste"] });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "v", code: "KeyV", modifiers: 4 });
} else if (cmd === "shot") {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(arg, Buffer.from(r.result.data, "base64")); console.log("saved", arg);
}
ws.close();
