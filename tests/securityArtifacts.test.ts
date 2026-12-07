import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const server = fs.readFileSync(path.join(root, "server.ts"), "utf8");
const firestoreRules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
const storageRules = fs.readFileSync(path.join(root, "storage.rules"), "utf8");
const aiClient = fs.readFileSync(path.join(root, "src", "lib", "mornaiAi.ts"), "utf8");
const aiQuota = fs.readFileSync(path.join(root, "server", "aiUsageQuota.ts"), "utf8");
const supabaseStorage = fs.readFileSync(path.join(root, "src", "lib", "supabaseStorage.ts"), "utf8");
const runtimeEntry = fs.readFileSync(path.join(root, "src", "main.tsx"), "utf8");
const pricingModal = fs.readFileSync(path.join(root, "src", "components", "PricingModal.tsx"), "utf8");
const buildScript = fs.readFileSync(path.join(root, "scripts", "render-build.cjs"), "utf8");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const packageLock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));

test("AI API requires a Firebase bearer token and sends it from the client", () => {
  assert.match(server, /app\.use\("\/api\/ai",\s*requireFirebaseAuth\)/);
  assert.match(server, /identitytoolkit\.googleapis\.com\/v1\/accounts:lookup/);
  assert.match(server, /getFirebaseWebApiKey/);
  assert.match(server, /themorn-ai\.firebaseapp\.com\/__\/firebase\/init\.json/);
  assert.match(server, /req\.headers\.authorization/);
  assert.match(aiClient, /Authorization\s*=\s*`Bearer \$\{idToken\}`/);
});

test("website code generation is rate-limited per signed-in account", () => {
  assert.match(server, /createRateLimiter\(2,\s*4 \* 60_000/);
  assert.match(server, /res\.locals\.authenticatedUser\?\.uid/);
});

test("Firebase Firestore uses the patched gRPC dependency in a single lockfile location", () => {
  assert.equal(packageJson.overrides?.["@firebase/firestore"]?.["@grpc/grpc-js"], "1.14.6");
  const grpcVersions = Object.entries(packageLock.packages ?? {})
    .filter(([packagePath]) => packagePath.endsWith("node_modules/@grpc/grpc-js"))
    .map(([, metadata]) => (metadata as { version?: string }).version);
  assert.deepEqual(grpcVersions, ["1.14.6"]);
});

test("Firestore keeps collaboration participant lists immutable on updates", () => {
  assert.match(firestoreRules, /request\.resource\.data\.participants == resource\.data\.participants/);
  assert.match(firestoreRules, /request\.resource\.data\.founderId == resource\.data\.founderId/);
  assert.match(firestoreRules, /request\.resource\.data\.callerId == resource\.data\.callerId/);
  assert.match(firestoreRules, /request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(\['status'\]\)/);
  assert.match(firestoreRules, /request\.resource\.data\.createdBy == request\.auth\.uid/);
  assert.match(firestoreRules, /request\.resource\.data\.senderId == request\.auth\.uid/);
  assert.match(firestoreRules, /resource\.data\.roomType != 'startup'[\s\S]*?isMember\(resource\.data\.startupId\)/);
  assert.match(firestoreRules, /request\.resource\.data\.createdBy == request\.auth\.uid[\s\S]*?startupExists\(request\.resource\.data\.startupId\)/);
});

test("Storage uploads are limited to supported raster images and ten megabytes", () => {
  assert.match(storageRules, /request\.resource\.size <= 10 \* 1024 \* 1024/);
  assert.match(storageRules, /contentType\.matches\('image\/\(png\|jpeg\|webp\)'\)/);
});


test("AI usage is persistently capped per account and protected against request floods", () => {
  assert.match(server, /app\.use\("\/api\/ai",\s*createAiRequestContext\(\)\)/);
  assert.match(server, /app\.use\("\/api\/ai",\s*enforceAiTokenQuota\)/);
  assert.match(server, /createRateLimiter\(20, 60_000/);
  assert.match(aiQuota, /DEFAULT_DAILY_TOKEN_LIMIT = 30_000/);
  assert.match(aiQuota, /DEFAULT_DAILY_REQUEST_LIMIT = 80/);
  assert.match(aiQuota, /MAX_ACTIVE_REQUESTS_PER_USER = 2/);
  assert.match(aiQuota, /MAX_ACTIVE_REQUESTS_GLOBAL = 12/);
  assert.match(aiQuota, /updateFirestoreQuota/);
  assert.match(aiQuota, /FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON_BASE64/);
  assert.match(firestoreRules, /match \/aiUsage\/\{userId\}\s*{\s*allow read, write: if false;/);
});

test("runtime error screen never renders raw exception details", () => {
  assert.match(runtimeEntry, /Reload MornAI/);
  assert.match(runtimeEntry, /technical details are not displayed here/);
  assert.doesNotMatch(runtimeEntry, /this\.state\.error\.message/);
  assert.doesNotMatch(runtimeEntry, /<pre/);
});

test("Pro pricing remains intact beneath a Coming Soon overlay", () => {
  assert.match(pricingModal, /Coming soon/);
  assert.match(pricingModal, /mornai-pricing-modal relative/);
  assert.match(pricingModal, /name: 'Pro'/);
  assert.match(pricingModal, /name: 'Team'/);
});

test("client source does not contain server-only provider credentials", () => {
  const walk = (directory: string): string[] => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    return entry.isDirectory()
      ? walk(filePath)
      : /\.(?:ts|tsx|js|jsx)$/i.test(entry.name) ? [filePath] : [];
  });
  const forbidden = /OPENROUTER_API_KEY|GROQ_API_KEY|GEMINI_API_KEY|FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON|sk-or-v1-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA )?PRIVATE KEY-----/;
  for (const filePath of walk(path.join(root, "src"))) {
    assert.doesNotMatch(fs.readFileSync(filePath, "utf8"), forbidden, filePath + " must not contain server credentials.");
  }
  assert.match(buildScript, /verifyClientBundleHasNoServerSecrets/);
});


test("AI request abuse controls run before JSON parsing and HTTPS responses enable HSTS", () => {
  const ipLimitIndex = server.indexOf('app.use("/api/ai", createRateLimiter(40, 60_000));');
  const bodyParserIndex = server.indexOf('app.use(express.json({ limit: "64kb" }));');
  assert.ok(ipLimitIndex >= 0 && bodyParserIndex > ipLimitIndex,
    "the unauthenticated AI IP limit must run before parsing request JSON");
  assert.match(server, /if \(req\.secure\) res\.setHeader\("Strict-Transport-Security", "max-age=31536000"\)/);

  const firebaseConfig = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8"));
  const hostingHeaders = firebaseConfig.hosting[0].headers.find((entry: { source: string }) => entry.source === "**")?.headers ?? [];
  assert.ok(hostingHeaders.some((header: { key: string; value: string }) =>
    header.key === "Strict-Transport-Security" && header.value === "max-age=31536000"));
});

test("Firestore remains deny-by-default and AI quotas cannot be read or changed by clients", () => {
  assert.match(firestoreRules, /match \/aiUsage\/\{userId\}\s*\{\s*allow read, write: if false;/);
  assert.match(firestoreRules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(firestoreRules, /match \/users\/\{userId\}\s*\{\s*allow read, create, update, delete: if isUser\(userId\);/);
});

test("frontend artifact secret scanning includes source maps and common server credential families", () => {
  assert.match(buildScript, /json\|map/);
  for (const marker of [
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "STRIPE_SECRET_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS",
  ]) {
    assert.ok(buildScript.includes(marker), "expected build scanner marker " + marker);
  }
});


test("client storage diagnostics never print account object paths or public image URLs", () => {
  assert.match(supabaseStorage, /console\.error\('MornAI public image verification failed:', errorCode\)/);
  assert.doesNotMatch(supabaseStorage, /console\.error\('MornAI public image verification failed:',\s*\{\s*objectPath,\s*publicUrl/);
  assert.doesNotMatch(supabaseStorage, /lastFailure \+ ' Public URL: ' \+ publicUrl/);
});
