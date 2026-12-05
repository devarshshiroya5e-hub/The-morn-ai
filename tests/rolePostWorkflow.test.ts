import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const server = fs.readFileSync(path.join(root, "server.ts"), "utf8");
const aiClient = fs.readFileSync(path.join(root, "src", "lib", "mornaiAi.ts"), "utf8");
const workspace = fs.readFileSync(path.join(root, "src", "components", "FounderWorkspace.tsx"), "utf8");
const startupDetails = fs.readFileSync(path.join(root, "src", "components", "StartupDetailModal.tsx"), "utf8");
const types = fs.readFileSync(path.join(root, "src", "types.ts"), "utf8");
const app = fs.readFileSync(path.join(root, "src", "App.tsx"), "utf8");
const storageRules = fs.readFileSync(path.join(root, "storage.rules"), "utf8");

test("role post generation has a short provider deadline and server fallback", () => {
  assert.match(server, /requestTimeoutMs:\s*7_000/);
  assert.match(server, /maxKeyAttempts:\s*1/);
  assert.match(server, /if \(!generated\) return res\.json\(buildFallback\(\)\)/);
  assert.match(aiClient, /endpoint === "generate-role-post"[\s\S]{0,80}\? 14_000/);
  assert.match(aiClient, /case 'generate-role-post':[\s\S]{0,1800}rolePost:/);
});

test("role posts preserve founder-selected requirements and partnership terms", () => {
  for (const field of [
    "experienceLevel", "weeklyHours", "workMode", "engagementDuration",
    "startTimeline", "scope", "successCriteria", "startupCoverImage",
  ]) {
    assert.match(types, new RegExp(field + "\\?:"));
    assert.match(workspace, new RegExp(field + ":"));
  }
  assert.match(app, /openRoles: startup\.openRoles\.map\(\(role\) => \(\{\s*\.\.\.role/);
});

test("startup overview displays the saved hiring requirements", () => {
  for (const field of ["experienceLevel", "weeklyHours", "workMode", "engagementDuration", "scope", "successCriteria"]) {
    assert.ok(startupDetails.includes("role." + field), "Missing startup overview field: " + field);
  }
});

test("workspace image controls enforce the ten-megabyte limit and storage policy", () => {
  assert.match(workspace, /file\.size > 10 \* 1024 \* 1024/);
  assert.match(workspace, /Change logo/);
  assert.match(workspace, /Change wallpaper/);
  assert.match(storageRules, /request\.resource\.size <= 10 \* 1024 \* 1024/);
  assert.match(storageRules, /contentType\.matches\('image\/\(png\|jpeg\|webp\)'\)/);
});

test("workspace startup details editor covers editable business profile fields", () => {
  assert.match(workspace, /StartupDetailsEditorModal/);
  for (const field of [
    "name", "tagline", "industry", "stage", "pitch", "problem", "solution",
    "targetCustomer", "businessModel", "tractionDetails", "competitiveAdvantage",
    "foundingStory", "vision", "currentChallenges", "techStack", "website",
    "foundedYear", "location", "fundingRaised", "valuationUsd", "currencyCode",
  ]) {
    const present = field === "techStack"
      ? /techStack:\s*techStackInput/.test(workspace)
      : field === "valuationUsd"
        ? /draft\.valuationUsd/.test(workspace)
        : workspace.includes("'" + field + "'");
    assert.ok(present, "Missing editor field: " + field);
  }
});


test("workspace brand uploads use authenticated resumable storage and persist the resulting URLs", () => {
  assert.match(workspace, /auth\.currentUser\.uid !== currentUser\.id/);
  assert.match(workspace, /uploadBytesResumable/);
  assert.match(workspace, /onUpdateStartup\(updated\)/);
  assert.match(workspace, /setBrandAssetProgress\(progress\)/);
  assert.match(workspace, /startups\/\$\{startup\.id\}\/brand/);
  assert.match(app, /const batch = writeBatch\(db\)/);
});
