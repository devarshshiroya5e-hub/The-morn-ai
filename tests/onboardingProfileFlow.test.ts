import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

test("the SEO homepage remains prerendered for search engines", () => {
  const prerender = read("scripts/prerender-home.cjs");
  const entry = read("scripts/prerender-entry.tsx");
  const html = read("index.html");

  assert.match(prerender, /renderToString|prerendered homepage/i);
  assert.match(entry, /PublicLandingShell/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /mornai-critical-brand-logo/);
});

test("the first paint constrains the logo before React and app CSS finish loading", () => {
  const brand = read("src/components/BrandLogo.tsx");
  const bootstrap = read("src/bootstrap.ts");
  const main = read("src/main.tsx");
  const html = read("index.html");

  assert.match(brand, /mornai-brand-logo/);
  assert.match(brand, /--mornai-logo-width/);
  assert.match(brand, /style=\{\{ display: 'block', width: '100%', height: '100%'/);
  assert.match(html, /id="mornai-critical-brand-logo"/);
  assert.match(bootstrap, /import '\.\/index\.css';/);
  assert.doesNotMatch(main, /import '\.\/index\.css';/);
});

test("signup requires and stores core profile answers", () => {
  const signup = read("src/components/AuthModal.tsx");

  assert.match(signup, /const progressSteps = 2/);
  assert.doesNotMatch(signup, /step === 3/);
  assert.doesNotMatch(signup, /Tell us about your startup/);
  assert.match(signup, /next=\{done\} label="Create my profile"/);
  assert.match(signup, /Country \/ region \(controls subscription currency\)/);
  assert.match(signup, /story\.trim\(\)\.length < 60/);
  assert.match(signup, /skills\.length < 3/);
  assert.match(signup, /experienceLevel/);
  assert.match(signup, /availability/);
  assert.match(signup, /workStyle/);
  assert.match(signup, /goal\.trim\(\)\.length < 30/);
  assert.match(signup, /contribution\.trim\(\)\.length < 40/);
  assert.match(signup, /countryCode,/);
  assert.match(signup, /bio: story\.trim\(\)/);
  assert.match(signup, /onboarding,/);
});

test("profile loads legacy stories and renders saved answers", () => {
  const profile = read("src/components/ProfilePage.tsx");
  const app = read("src/App.tsx");

  assert.match(profile, /currentUser\.bio \|\| currentUser\.onboarding\?\.story/);
  assert.match(profile, /onboarding: \{ \.\.\.onboardingState, story: bio\.trim\(\) \}/);
  assert.match(profile, /Your saved answers/);
  assert.match(profile, /ProfileAnswer label="Country \/ region"/);
  assert.match(profile, /skills\.length < 3/);
  assert.match(app, /raw\.onboarding\?\.story/);
});

test("startup and contributor context is optional until the user fills it in", () => {
  const profile = read("src/components/ProfilePage.tsx");

  assert.match(profile, /if \(startupName && startupName\.length < 2\)/);
  assert.match(profile, /if \(desiredRole && desiredRole\.length < 3\)/);
  assert.doesNotMatch(profile, /Startup name is required/);
  assert.doesNotMatch(profile, /Desired role is required/);
  assert.match(profile, /when provided/);
});
