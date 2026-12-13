const { spawnSync } = require("node:child_process");
const fs = require("node:fs");

const maxOldSpace = process.env.NODE_OPTIONS?.match(/--max-old-space-size=\S+/)?.[0] || "--max-old-space-size=384";
const env = {
  ...process.env,
  NODE_OPTIONS: maxOldSpace,
};

function run(command, args) {
  const result = spawnSync(command, args, {
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("vite", ["build"]);
run("node", ["scripts/prerender-home.cjs"]);

function verifyClientBundleHasNoServerSecrets() {
  const assetsDirectory = "dist/assets";
  if (!fs.existsSync(assetsDirectory)) {
    console.error("Security check failed: dist/assets is missing after the frontend build.");
    process.exit(1);
  }

  const forbiddenMarkers = [
    "OPENROUTER_API_KEY",
    "GROQ_API_KEY",
    "GEMINI_API_KEY",
    "FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON",
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    "FIREBASE_PRIVATE_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
    "STRIPE_SECRET_KEY",
    "-----BEGIN PRIVATE KEY-----",
  ];
  const secretPatterns = [
    /sk-or-v1-[A-Za-z0-9_-]{20,}/,
    /gsk_[A-Za-z0-9_-]{20,}/,
    /sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}/,
    /sk-ant-api03-[A-Za-z0-9_-]{20,}/,
    /sb_secret_[A-Za-z0-9_-]{20,}/,
    /(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}/,
    /github_pat_[A-Za-z0-9_]{20,}/,
    /-----BEGIN (?:RSA )?PRIVATE KEY-----/,
  ];

  const scan = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filePath = directory + "/" + entry.name;
      if (entry.isDirectory()) {
        scan(filePath);
      } else if (/\.(?:js|mjs|cjs|css|json|map)$/i.test(entry.name)) {
        const source = fs.readFileSync(filePath, "utf8");
        const marker = forbiddenMarkers.find((value) => source.includes(value));
        if (marker || secretPatterns.some((pattern) => pattern.test(source))) {
          console.error("Security check failed: server-only credentials or a provider secret pattern was found in " + filePath + ".");
          process.exit(1);
        }
      }
    }
  };

  scan(assetsDirectory);
  console.log("Verified frontend assets contain no server-only AI keys or service-account private keys.");
}

verifyClientBundleHasNoServerSecrets();

for (const file of ["sitemap.xml", "sitemap.xsl", "robots.txt"]) {
  const outputPath = "dist/" + file;
  if (!fs.existsSync(outputPath)) {
    console.error("Build verification failed: " + outputPath + " is missing. Ensure public/" + file + " exists so Vite copies it into dist.");
    process.exit(1);
  }
}

const sitemapPath = "dist/sitemap.xml";
const sitemap = fs.readFileSync(sitemapPath, "utf8");
const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const stylesheetInstruction = '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>';
const expectedPrelude = declaration + "\n" + stylesheetInstruction + "\n";
if (
  sitemap.charCodeAt(0) === 0xfeff ||
  !sitemap.startsWith(expectedPrelude) ||
  (sitemap.split("<?xml-stylesheet").length - 1) !== 1 || !sitemap.includes(stylesheetInstruction) ||
  /<!DOCTYPE/i.test(sitemap)
) {
  console.error("Build verification failed: sitemap.xml must be UTF-8 XML with the expected same-origin XSL presentation instruction and no DOCTYPE.");
  process.exit(1);
}

const stylesheetPath = "dist/sitemap.xsl";
const sitemapStylesheet = fs.readFileSync(stylesheetPath, "utf8");
if (
  !sitemapStylesheet.startsWith('<?xml version="1.0" encoding="UTF-8"?>') ||
  !sitemapStylesheet.includes('<xsl:stylesheet') ||
  !sitemapStylesheet.includes('xmlns:sitemap="http://www.sitemaps.org/schemas/sitemap/0.9"') ||
  !sitemapStylesheet.includes('href="{sitemap:loc}"') ||
  !sitemapStylesheet.includes("Search engine discovery") ||
  !sitemapStylesheet.includes("https://mornai.work.gd/") ||
  sitemapStylesheet.includes("themorn-ai.web.app")
) {
  console.error("Build verification failed: sitemap.xsl must render clickable links using only the canonical MornAI domain.");
  process.exit(1);
}

const namespace = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const expectedUrls = [
  "https://mornai.work.gd/",
  "https://mornai.work.gd/for-startup-founders/",
  "https://mornai.work.gd/for-skilled-contributors/",
  "https://mornai.work.gd/guides/",
  "https://mornai.work.gd/guides/hire-first-employee-startup/",
  "https://mornai.work.gd/guides/first-employee-equity/",
  "https://mornai.work.gd/guides/co-founder-or-freelancer/",
  "https://mornai.work.gd/guides/write-startup-job-description/",
  "https://mornai.work.gd/guides/where-to-find-startup-talent/",
  "https://mornai.work.gd/guides/startup-interview-questions/",
  "https://mornai.work.gd/guides/pay-freelancers-before-funding/",
  "https://mornai.work.gd/guides/build-mvp-with-freelancers/",
  "https://mornai.work.gd/guides/evaluate-a-freelancer/",
  "https://mornai.work.gd/guides/best-ai-workspace-for-startups/",
  "https://mornai.work.gd/guides/ai-assistant-as-co-founder/",
  "https://mornai.work.gd/guides/organize-startup-work-small-team/",
  "https://mornai.work.gd/guides/build-your-startup-team/",
  "https://mornai.work.gd/guides/video-editors-startup-work/",
  "https://mornai.work.gd/find-startup-co-founder/",
  "https://mornai.work.gd/ai-startup-workspace/",
  "https://mornai.work.gd/hire-startup-freelancers/",
  "https://mornai.work.gd/about/",
];

const openTag = "<urlset " + namespace + ">";
const bodyStart = sitemap.indexOf(openTag);
const bodyEnd = sitemap.lastIndexOf("</urlset>");
if (
  bodyStart < 0 ||
  bodyEnd < bodyStart ||
  sitemap.slice(bodyEnd + "</urlset>".length).trim() !== "" ||
  sitemap.slice(0, bodyStart).trim() !== declaration + "\n" + stylesheetInstruction
) {
  console.error("Build verification failed: sitemap.xml must contain one urlset root with the standard sitemap namespace.");
  process.exit(1);
}

const xmlBody = sitemap.slice(bodyStart + openTag.length, bodyEnd);
const blocks = [...xmlBody.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => match[1]);
const openCount = (xmlBody.match(/<url>/g) || []).length;
const closeCount = (xmlBody.match(/<\/url>/g) || []).length;
if (!blocks.length || blocks.length !== openCount || blocks.length !== closeCount) {
  console.error("Build verification failed: sitemap.xml contains malformed or empty URL entries.");
  process.exit(1);
}

const entryPattern = /^\s*<loc>([^<]+)<\/loc>\s*<changefreq>daily<\/changefreq>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>\s*$/;
const entries = blocks.map((block) => {
  const match = block.match(entryPattern);
  if (!match) {
    console.error("Build verification failed: every <url> must contain <loc>, <changefreq>daily</changefreq>, and <lastmod>YYYY-MM-DD</lastmod> in that order.");
    process.exit(1);
  }

  const lastmod = match[2];
  const parsedDate = new Date(lastmod + "T00:00:00Z");
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== lastmod) {
    console.error("Build verification failed: invalid lastmod date: " + lastmod);
    process.exit(1);
  }

  return { url: match[1].trim(), lastmod };
});

const urls = entries.map((entry) => entry.url);
if (new Set(urls).size !== urls.length) {
  console.error("Build verification failed: sitemap.xml contains duplicate URLs.");
  process.exit(1);
}

for (const url of urls) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    console.error("Build verification failed: sitemap.xml contains an invalid URL: " + url);
    process.exit(1);
  }

  if (parsed.origin !== "https://mornai.work.gd" || parsed.search || parsed.hash) {
    console.error("Build verification failed: sitemap.xml contains a URL outside the production origin or with query/fragment: " + url);
    process.exit(1);
  }
}

const sortedUrls = [...urls].sort();
const sortedExpectedUrls = [...expectedUrls].sort();
if (
  sortedUrls.length !== sortedExpectedUrls.length ||
  sortedUrls.some((url, index) => url !== sortedExpectedUrls[index])
) {
  console.error("Build verification failed: sitemap.xml does not contain the exact expected canonical URL set. Found: " + urls.join(", "));
  process.exit(1);
}

const robots = fs.readFileSync("dist/robots.txt", "utf8");
const sitemapDirectives = robots
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => /^Sitemap:/i.test(line));
if (
  sitemapDirectives.length !== 1 ||
  sitemapDirectives[0] !== "Sitemap: https://mornai.work.gd/sitemap.xml"
) {
  console.error("Build verification failed: robots.txt must advertise only https://mornai.work.gd/sitemap.xml.");
  process.exit(1);
}

console.log("Verified the styled XML sitemap (" + urls.length + " canonical URLs with daily changefreq, valid lastmod dates, and clickable browser links) and robots.txt.");
run("esbuild", [
  "server.ts",
  "--bundle",
  "--platform=node",
  "--format=cjs",
  "--packages=external",
  "--sourcemap",
  "--outfile=dist/server.cjs",
]);
