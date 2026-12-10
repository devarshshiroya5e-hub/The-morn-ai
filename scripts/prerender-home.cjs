// Pre-renders the public homepage into dist/index.html so search engines and
// first-time visitors receive the real page before the JavaScript app loads.
// The markup comes from the same components the browser uses, so the look and
// behaviour stay identical; src/main.tsx hydrates this markup on the client.
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const entry = "scripts/prerender-entry.tsx";
const bundleFile = "node_modules/.cache/mornai-prerender/landing.cjs";
const indexPath = "dist/index.html";
const emptyRoot = '<div id="root"></div>';

// Browser builds import images through Vite. In the Node bundle, resolve them to
// their public URL instead (public/mornai-logo.jpg is the same file as the source logo).
const imagesAsPublicUrls = {
  name: "images-as-public-urls",
  setup(build) {
    build.onResolve({ filter: /\.(jpe?g|png|svg)$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path),
      namespace: "public-url",
    }));
    build.onLoad({ filter: /.*/, namespace: "public-url" }, (args) => ({
      contents: `export default ${JSON.stringify("/" + path.basename(args.path))};`,
      loader: "js",
    }));
  },
};

(async () => {
  if (!fs.existsSync(indexPath)) {
    throw new Error("dist/index.html is missing. Run the frontend build first.");
  }

  fs.mkdirSync(path.dirname(bundleFile), { recursive: true });
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    jsx: "automatic",
    outfile: bundleFile,
    plugins: [imagesAsPublicUrls],
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "warning",
  });

  const { html } = require(path.resolve(bundleFile));
  if (typeof html !== "string" || html.length < 2000) {
    throw new Error("Prerendered homepage is unexpectedly small.");
  }

  const source = fs.readFileSync(indexPath, "utf8");
  if (source.split(emptyRoot).length !== 2) {
    throw new Error("Expected exactly one empty #root element in dist/index.html.");
  }

  // Use a replacer function so "$" sequences in the HTML are never interpreted.
  fs.writeFileSync(indexPath, source.replace(emptyRoot, () => `<div id="root">${html}</div>`));
  console.log(`Prerendered the public homepage (${html.length} characters of HTML).`);
})().catch((error) => {
  console.error("Prerender failed:", error && error.message ? error.message : error);
  process.exit(1);
});
