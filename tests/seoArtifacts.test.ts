import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const siteOrigin = "https://mornai.work.gd";
const publicDir = path.join(root, "public");
const sitemap = fs.readFileSync(path.join(publicDir, "sitemap.xml"), "utf8");
const sitemapStylesheet = fs.readFileSync(path.join(publicDir, "sitemap.xsl"), "utf8");
const robots = fs.readFileSync(path.join(publicDir, "robots.txt"), "utf8");

const expectedUrls = [
  siteOrigin + "/",
  siteOrigin + "/for-startup-founders/",
  siteOrigin + "/for-skilled-contributors/",
  siteOrigin + "/guides/",
  siteOrigin + "/guides/hire-first-employee-startup/",
  siteOrigin + "/guides/first-employee-equity/",
  siteOrigin + "/guides/co-founder-or-freelancer/",
  siteOrigin + "/guides/write-startup-job-description/",
  siteOrigin + "/guides/where-to-find-startup-talent/",
  siteOrigin + "/guides/startup-interview-questions/",
  siteOrigin + "/guides/pay-freelancers-before-funding/",
  siteOrigin + "/guides/build-mvp-with-freelancers/",
  siteOrigin + "/guides/evaluate-a-freelancer/",
  siteOrigin + "/guides/best-ai-workspace-for-startups/",
  siteOrigin + "/guides/ai-assistant-as-co-founder/",
  siteOrigin + "/guides/organize-startup-work-small-team/",
  siteOrigin + "/guides/build-your-startup-team/",
  siteOrigin + "/guides/video-editors-startup-work/",
  siteOrigin + "/about/",
  siteOrigin + "/find-startup-co-founder/",
  siteOrigin + "/ai-startup-workspace/",
  siteOrigin + "/hire-startup-freelancers/",
];

function extractEntries(xml) {
  const blocks = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => match[1]);

  return blocks.map((block) => {
    const match = block.match(
      /^\s*<loc>([^<]+)<\/loc>\s*<changefreq>daily<\/changefreq>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>\s*$/
    );

    assert.ok(
      match,
      "each <url> must contain <loc>, <changefreq>daily</changefreq>, and <lastmod>YYYY-MM-DD</lastmod> in that order"
    );

    return {
      loc: match[1].trim(),
      changefreq: "daily",
      lastmod: match[2],
    };
  });
}

function assertExactValues(actual, expected, label) {
  assert.equal(new Set(actual).size, actual.length, label + " must not contain duplicates");
  assert.deepEqual([...actual].sort(), [...expected].sort(), label + " must contain the expected values");
}

const entries = extractEntries(sitemap);
const sitemapUrls = entries.map((entry) => entry.loc);

test("sitemap.xml uses the requested plain XML structure", () => {
  assert.ok(
    sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'),
    "XML declaration must be the first content"
  );
  assert.ok(sitemap.includes('<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>'), "sitemap must reference its same-origin browser stylesheet");
  assert.doesNotMatch(sitemap, /<!DOCTYPE/i, "sitemap must not contain a DOCTYPE");
  assert.match(
    sitemap,
    /<urlset\s+xmlns=["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']>/
  );
  assert.match(sitemap.trimEnd(), /<\/urlset>$/);
  assertExactValues(sitemapUrls, expectedUrls, "sitemap");
});

test("every URL has daily changefreq and a valid lastmod date", () => {
  for (const entry of entries) {
    assert.equal(entry.changefreq, "daily");
    const parsedDate = new Date(entry.lastmod + "T00:00:00Z");
    assert.ok(
      !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === entry.lastmod,
      "invalid lastmod date: " + entry.lastmod
    );
  }
});

test("all sitemap URLs are absolute HTTPS URLs on the canonical production host", () => {
  for (const value of sitemapUrls) {
    const url = new URL(value);
    assert.equal(url.origin, siteOrigin, "unexpected sitemap origin: " + value);
    assert.equal(url.search, "", "sitemap URL must not contain a query string: " + value);
    assert.equal(url.hash, "", "sitemap URL must not contain a fragment: " + value);
  }
});

test("every sitemap URL maps to a public page with a matching canonical URL", () => {
  for (const value of sitemapUrls) {
    const pathname = new URL(value).pathname;
    const relativePage = pathname === "/"
      ? "index.html"
      : path.join(pathname.replace(/^\/+|\/+$/g, ""), "index.html");
    const pagePath = pathname === "/"
      ? path.join(root, "index.html")
      : path.join(publicDir, relativePage);

    assert.ok(fs.existsSync(pagePath), "missing static page for " + value + ": " + relativePage);
    const html = fs.readFileSync(pagePath, "utf8");
    const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];

    assert.ok(canonical, "missing canonical URL in " + relativePage);
    assert.equal(canonical, value, "canonical does not match sitemap URL for " + relativePage);
    assert.match(
      html,
      /<meta\s+name=["']description["']\s+content=["'][^"']+["']/i,
      "missing meta description in " + relativePage
    );
  }
});

test("robots.txt advertises exactly one sitemap at the canonical root URL", () => {
  const directives = robots
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^Sitemap:/i.test(line));

  assert.deepEqual(directives, ["Sitemap: " + siteOrigin + "/sitemap.xml"]);
  assert.match(robots, /^User-agent: \*\s*\r?\nAllow: \/$/m);
});

test("homepage exposes the crawlable square MornAI favicon on the canonical host", () => {
  const homepage = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const faviconPath = path.join(publicDir, "mornai-logo.jpg");
  assert.ok(fs.existsSync(faviconPath), "MornAI favicon image must exist in public/");
  const faviconLink = homepage.split("\n").find((line) => line.includes('rel="icon"')) ?? "";
  assert.ok(faviconLink.includes('type="image/jpeg"'), "favicon must declare JPEG content type");
  assert.ok(faviconLink.includes('sizes="877x877"'), "favicon must declare its square dimensions");
  assert.ok(faviconLink.includes('href="https://mornai.work.gd/mornai-logo.jpg"'), "favicon must use the canonical domain");
  const faviconBytes = fs.readFileSync(faviconPath);
  assert.equal(faviconBytes[0], 0xff, "favicon must be a valid JPEG file");
  assert.equal(faviconBytes[1], 0xd8, "favicon must begin with the JPEG SOI marker");
  assert.ok(homepage.includes('"url": "https://mornai.work.gd/mornai-logo.jpg"'), "Organization schema must use the new-domain logo");
});

test("robots.txt and sitemap.xml request revalidation without stale caching", () => {
  const firebaseConfig = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8"));
  const hostingSites = Array.isArray(firebaseConfig.hosting) ? firebaseConfig.hosting : [firebaseConfig.hosting];
  const primaryHosting = hostingSites.find((entry) => entry.target === "primary");
  const headers = primaryHosting?.headers ?? [];
  const sitemapHeader = headers.find((entry) => entry.source === "/sitemap.xml")
    ?.headers.find((entry) => entry.key.toLowerCase() === "cache-control")?.value;
  const robotsHeader = headers.find((entry) => entry.source === "/robots.txt")
    ?.headers.find((entry) => entry.key.toLowerCase() === "cache-control")?.value;

  assert.match(sitemapHeader ?? "", /no-store/i);
  assert.match(robotsHeader ?? "", /no-store/i);
});

test("sitemap browser stylesheet displays clickable custom-domain links", () => {
  assert.ok(sitemapStylesheet.includes('<xsl:stylesheet'));
  assert.ok(sitemapStylesheet.includes('xmlns:sitemap="http://www.sitemaps.org/schemas/sitemap/0.9"'));
  assert.ok(sitemapStylesheet.includes('href="{sitemap:loc}"'), "each sitemap URL must render as a clickable link");
  assert.ok(sitemapStylesheet.includes('<xsl:value-of select="sitemap:loc"'));
  assert.ok(sitemapStylesheet.includes("Search engine discovery"));
  assert.ok(sitemapStylesheet.includes("XML Sitemap"));
  assert.ok(sitemapStylesheet.includes("Last Modified"));
  assert.ok(sitemapStylesheet.includes('href="https://mornai.work.gd/"'));
  assert.ok(!sitemapStylesheet.includes("themorn-ai.web.app"));
});

test("Firebase serves the sitemap stylesheet with an XSL content type", () => {
  const firebaseConfig = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8"));
  const hostingSites = Array.isArray(firebaseConfig.hosting) ? firebaseConfig.hosting : [firebaseConfig.hosting];
  const primaryHosting = hostingSites.find((entry) => entry.target === "primary");
  const headers = primaryHosting?.headers ?? [];
  const xslHeaders = headers.find((entry) => entry.source === "/sitemap.xsl")?.headers ?? [];
  const contentType = xslHeaders.find((entry) => entry.key.toLowerCase() === "content-type")?.value ?? "";
  const cacheControl = xslHeaders.find((entry) => entry.key.toLowerCase() === "cache-control")?.value ?? "";

  assert.ok(contentType.startsWith("text/xsl"), "sitemap stylesheet must be served as XSL");
  assert.ok(cacheControl.includes("no-store"), "sitemap stylesheet should not be served stale");
});

test("legacy Firebase web.app URLs redirect to the custom domain and preserve the full URL", () => {
  const pages = [
    path.join(root, "index.html"),
    path.join(publicDir, "for-startup-founders", "index.html"),
    path.join(publicDir, "for-skilled-contributors", "index.html"),
    path.join(publicDir, "guides", "index.html"),
    path.join(publicDir, "guides", "hire-first-employee-startup", "index.html"),
    path.join(publicDir, "guides", "first-employee-equity", "index.html"),
    path.join(publicDir, "guides", "co-founder-or-freelancer", "index.html"),
    path.join(publicDir, "guides", "write-startup-job-description", "index.html"),
    path.join(publicDir, "guides", "where-to-find-startup-talent", "index.html"),
    path.join(publicDir, "guides", "startup-interview-questions", "index.html"),
    path.join(publicDir, "guides", "pay-freelancers-before-funding", "index.html"),
    path.join(publicDir, "guides", "build-mvp-with-freelancers", "index.html"),
    path.join(publicDir, "guides", "evaluate-a-freelancer", "index.html"),
    path.join(publicDir, "guides", "best-ai-workspace-for-startups", "index.html"),
    path.join(publicDir, "guides", "ai-assistant-as-co-founder", "index.html"),
    path.join(publicDir, "guides", "organize-startup-work-small-team", "index.html"),
    path.join(publicDir, "guides", "build-your-startup-team", "index.html"),
    path.join(publicDir, "guides", "video-editors-startup-work", "index.html"),
    path.join(publicDir, "find-startup-co-founder", "index.html"),
    path.join(publicDir, "ai-startup-workspace", "index.html"),
    path.join(publicDir, "hire-startup-freelancers", "index.html"),
    path.join(publicDir, "about", "index.html"),
  ];

  for (const pagePath of pages) {
    const html = fs.readFileSync(pagePath, "utf8");
    assert.ok(html.includes('id="mornai-domain-migration"'), "missing legacy-domain redirect in " + pagePath);
    for (const host of ["themorn-ai.web.app", "mornai-primary.web.app", "mornai.web.app"]) {
      assert.ok(html.includes('"'+host+'"'), "missing redirect for Firebase alias " + host + " in " + pagePath);
    }
    assert.ok(html.includes('legacyHosts.indexOf(window.location.hostname) !== -1'), "redirect must use the explicit Firebase host allow-list in " + pagePath);
    assert.ok(html.includes('window.location.replace('), "legacy URL must be replaced in browser history in " + pagePath);
    assert.ok(html.includes('"https://mornai.work.gd"'), "redirect target must be the custom domain in " + pagePath);
    assert.ok(html.includes("window.location.pathname") && html.includes("window.location.search") && html.includes("window.location.hash"), "redirect must preserve path, query and hash in " + pagePath);
    assert.ok(!html.includes('"themorn-ai.firebaseapp.com"'), "do not redirect Firebase Auth callback hostname in " + pagePath);
  }
});


test("homepage declares one authoritative MornAI site name with Google-supported alternatives", () => {
  const homepage = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const jsonLd = homepage.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)?.[1];
  assert.ok(jsonLd, "homepage must include JSON-LD structured data");
  const graph = JSON.parse(jsonLd);
  const websiteNodes = graph["@graph"].filter((node) => node["@type"] === "WebSite");
  assert.equal(websiteNodes.length, 1, "use one WebSite node on the homepage");
  assert.equal(websiteNodes[0].name, "MornAI");
  assert.equal(websiteNodes[0].url, siteOrigin + "/");
  assert.deepEqual(websiteNodes[0].alternateName, ["Morn AI", "mornai.work.gd"]);
  assert.match(homepage, /<meta name="application-name" content="MornAI"/);
  assert.match(homepage, /<title>MornAI \| Startup Talent Marketplace &amp; AI Workspace<\/title>/);
  assert.match(homepage, /<meta property="og:site_name" content="MornAI"/);
});

test("MornAI web manifest uses the canonical branded identity and existing square logo", () => {
  const manifestPath = path.join(publicDir, "site.webmanifest");
  assert.ok(fs.existsSync(manifestPath), "web manifest must be deployed");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.name, "MornAI");
  assert.equal(manifest.short_name, "MornAI");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.icons[0].src, "/mornai-logo.jpg");
  assert.equal(manifest.icons[0].type, "image/jpeg");
  assert.equal(manifest.icons[0].sizes, "877x877");
});

test("Firebase deployment publishes both the primary site and the legacy 301 redirect site", () => {
  const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "firebase-deploy.yml"), "utf8");
  assert.match(workflow, /--only hosting:primary,hosting:legacy,firestore:rules,firestore:indexes/);
  const firebaseConfig = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8"));
  const legacy = firebaseConfig.hosting.find((entry) => entry.target === "legacy");
  assert.ok(legacy, "legacy Hosting target must exist");
  assert.deepEqual(legacy.redirects, [
    { source: "/", destination: "https://mornai.work.gd/", type: 301 },
    { source: "/:path*", destination: "https://mornai.work.gd/:path", type: 301 }
  ]);
});
