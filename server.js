import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import handler from "./api/roam.js";
if (!fs.existsSync("dist/app.js")) await import("./build.js");
const files = path.resolve("dist"),
  types = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "text/javascript",
    ".webp": "image/webp",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".webmanifest": "application/manifest+json",
  };
function serve(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/roam") return handler(req, res);
  const file = path.resolve(
    files,
    "." + (url.pathname === "/" ? "/index.html" : url.pathname),
  );
  if (
    !file.startsWith(files + path.sep) ||
    !fs.statSync(file, { throwIfNoEntry: false })?.isFile()
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("Content-Type", types[path.extname(file)] || "text/plain");
  fs.createReadStream(file).pipe(res);
}
const tls = process.env.TLS_KEY && process.env.TLS_CERT;
const server = tls
  ? https.createServer(
      {
        key: fs.readFileSync(process.env.TLS_KEY),
        cert: fs.readFileSync(process.env.TLS_CERT),
      },
      serve,
    )
  : http.createServer(serve);
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log(
      "Roam is ready on " +
        (tls ? "https" : "http") +
        "://localhost:" +
        server.address().port,
    ),
);
