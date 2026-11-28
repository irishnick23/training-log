import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
};
http
  .createServer(async (req, res) => {
    const root = resolve("dist"),
      url = new URL(req.url, "http://localhost");
    const file = resolve(
      root,
      "." +
        url.pathname.slice("/training-log".length) +
        (url.pathname.endsWith("/") ? "index.html" : ""),
    );
    if (
      !url.pathname.startsWith("/training-log/") ||
      !file.startsWith(root + sep)
    ) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(file);
      res
        .writeHead(200, {
          "Content-Length": data.length,
          "Content-Type": mime[extname(file)] ?? "application/octet-stream",
        })
        .end(data);
    } catch {
      res.writeHead(404).end();
    }
  })
  .listen(Number(process.env.TEST_PORT || 4191), "127.0.0.1");
