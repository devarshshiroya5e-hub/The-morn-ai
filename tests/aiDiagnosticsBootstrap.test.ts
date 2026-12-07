import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const app = fs.readFileSync(path.join(root, "src", "App.tsx"), "utf8");
const diagnostics = fs.readFileSync(path.join(root, "src", "lib", "mornaiAiDiagnostics.ts"), "utf8");

test("AI diagnostics are loaded by the app shell before lazy workspaces open", () => {
  assert.match(app, /import ['"]\.\/lib\/mornaiAiDiagnostics['"]/);
  assert.match(diagnostics, /window\.__MORNAI_AI_DIAGNOSTICS__ = getMornAIAiDiagnostics/);
  assert.match(diagnostics, /window\.__MORNAI_AI_SMOKE_TEST__ = runMornAIAiSmokeTest/);
  assert.match(diagnostics, /"\/api\/health"/);
  assert.match(diagnostics, /backendHealth/);
});

test("AI diagnostics authenticate internally and never return Firebase credentials", () => {
  assert.match(diagnostics, /getIdToken\(\)/);
  assert.match(diagnostics, /Authorization:\s*"Bearer "\s*\+\s*idToken/);
  assert.match(diagnostics, /credentials:\s*"omit"/);
  assert.doesNotMatch(diagnostics, /console\.(?:log|info|error)\([^\n]*idToken/);
  assert.doesNotMatch(diagnostics, /return\s*\{[^}]*idToken/s);
});

test("diagnostic GET does not consume tokens; real smoke test uses the quota-protected POST route", () => {
  assert.match(diagnostics, /"\/api\/ai\/status",\s*"GET"/);
  assert.match(diagnostics, /"\/api\/ai\/smoke-test",\s*"POST"/);
});
