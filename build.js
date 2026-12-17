import { cpSync, copyFileSync, mkdirSync } from "node:fs";
import { build } from "esbuild";
mkdirSync("dist/assets", { recursive: true });
cpSync("public", "dist", { recursive: true });
for (const [from, to] of [
  ["maplibre-gl/dist/maplibre-gl.js", "maplibre-gl.js"],
  ["maplibre-gl/dist/maplibre-gl.css", "maplibre-gl.css"],
  ["jsqr/dist/jsQR.js", "jsQR.js"],
  ["leaflet/dist/leaflet.css", "leaflet.css"],
  ["leaflet/dist/leaflet.js", "leaflet.js"],
  [
    "@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2",
    "jakarta.woff2",
  ],
])
  copyFileSync("node_modules/" + from, "dist/assets/" + to);
copyFileSync("app/globals.css", "dist/app.css");
await build({
  entryPoints: ["app/index.jsx"],
  bundle: true,
  minify: true,
  target: "es2021",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  outfile: "dist/app.js",
});

// Fail before promotion if this release cannot create and restore a session.
if (process.env.VERCEL_ENV === "production")
  await import("./checks/accounts.js");
