// Serves the harness and the built guard script: node e2e/serve.mjs
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const here = new URL(".", import.meta.url);
createServer((req, res) => {
  const f = req.url === "/guard.js" ? new URL("../.output/chrome-mv3/content-scripts/guard.js", here) : new URL(req.url === "/late" ? "late.html" : "harness.html", here);
  res.writeHead(200, { "content-type": req.url === "/guard.js" ? "text/javascript" : "text/html" });
  res.end(readFileSync(f));
}).listen(5178, () => console.log("harness on http://localhost:5178"));
