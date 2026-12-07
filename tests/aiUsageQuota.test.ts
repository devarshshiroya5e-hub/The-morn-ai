import test from "node:test";
import assert from "node:assert/strict";
import { isRetryableFirestoreTransactionStatus,
  getSafeUsageCharge,
  getFirestoreQuotaDocumentName,
  estimateAiRequestReservation,
  estimateAiTokens,
  getAiQuotaDiagnostics,
  getDailyAiTokenLimit,
  getDailyAiRequestLimit,
} from "../server/aiUsageQuota";

test("Firestore quota writes use a resource name, not an HTTP URL", () => {
  assert.equal(
    getFirestoreQuotaDocumentName("test-user-123"),
    "projects/themorn-ai/databases/(default)/documents/aiUsage/test-user-123",
  );
  assert.equal(
    getFirestoreQuotaDocumentName("test-user-123").startsWith("https://"),
    false,
  );
});

test("Firestore quota document names safely encode a UID path segment", () => {
  assert.equal(
    getFirestoreQuotaDocumentName("uid with space"),
    "projects/themorn-ai/databases/(default)/documents/aiUsage/uid%20with%20space",
  );
});

test("a successful fallback charges reported usage instead of multiplying the reservation", () => {
  assert.equal(getSafeUsageCharge({
    providerAttempts: 3,
    providerFailures: true,
    hasProviderUsage: true,
    actualTokens: 842,
  }, 5_000), 842);
});

test("an entirely failed provider chain keeps conservative reservations", () => {
  assert.equal(getSafeUsageCharge({
    providerAttempts: 3,
    providerFailures: true,
    hasProviderUsage: false,
    actualTokens: 0,
  }, 5_000), 15_000);
  assert.equal(getSafeUsageCharge({
    providerAttempts: 0,
    providerFailures: false,
    hasProviderUsage: false,
    actualTokens: 0,
  }, 5_000), 0);
});

test("Firestore quota transactions retry concurrent first-write conflicts", () => {
  assert.equal(isRetryableFirestoreTransactionStatus("ABORTED"), true);
  assert.equal(isRetryableFirestoreTransactionStatus("FAILED_PRECONDITION"), true);
  assert.equal(isRetryableFirestoreTransactionStatus("ALREADY_EXISTS"), true);
  assert.equal(isRetryableFirestoreTransactionStatus("PERMISSION_DENIED"), false);
  assert.equal(isRetryableFirestoreTransactionStatus("INVALID_ARGUMENT"), false);
});

test("token estimator returns a conservative positive estimate for text", () => {
  assert.equal(estimateAiTokens(""), 0);
  assert.ok(estimateAiTokens("MornAI launch security check") > 0);
  assert.ok(estimateAiTokens("a".repeat(1400)) > estimateAiTokens("a".repeat(350)));
});

test("larger AI request bodies reserve more of the daily budget", () => {
  const small = estimateAiRequestReservation("/api/ai/co-founder-chat", { message: "hello" });
  const large = estimateAiRequestReservation("/api/ai/co-founder-chat", { message: "context ".repeat(2_000) });
  assert.ok(small > 0);
  assert.ok(large > small);
});

test("website source generation reserves more tokens than normal chat", () => {
  const chat = estimateAiRequestReservation("/api/ai/co-founder-chat", { message: "Create an execution plan." });
  const website = estimateAiRequestReservation("/api/ai/website-generate", { prompt: "Create a landing page." });
  assert.ok(website > chat);
});

test("daily limits default to the launch-safe configuration and can be overridden", () => {
  const previousTokenLimit = process.env.MORNAI_DAILY_TOKEN_LIMIT;
  const previousRequestLimit = process.env.MORNAI_DAILY_REQUEST_LIMIT;
  try {
    delete process.env.MORNAI_DAILY_TOKEN_LIMIT;
    delete process.env.MORNAI_DAILY_REQUEST_LIMIT;
    assert.equal(getDailyAiTokenLimit(), 30_000);
    assert.equal(getDailyAiRequestLimit(), 80);
    assert.deepEqual(getAiQuotaDiagnostics(), {
      dailyTokenLimit: 30_000,
      dailyRequestLimit: 80,
    });

    process.env.MORNAI_DAILY_TOKEN_LIMIT = "45000";
    process.env.MORNAI_DAILY_REQUEST_LIMIT = "120";
    assert.equal(getDailyAiTokenLimit(), 45_000);
    assert.equal(getDailyAiRequestLimit(), 120);

    // Thousands separators are common in dashboard settings and must not
    // silently turn 30,000 into 30 (then clamp to 1,000).
    process.env.MORNAI_DAILY_TOKEN_LIMIT = "30,000";
    assert.equal(getDailyAiTokenLimit(), 30_000);
    process.env.MORNAI_DAILY_REQUEST_LIMIT = "1,20";
    assert.equal(getDailyAiRequestLimit(), 120);

    process.env.MORNAI_DAILY_TOKEN_LIMIT = "999999";
    assert.equal(getDailyAiTokenLimit(), 100_000);
  } finally {
    if (previousTokenLimit === undefined) delete process.env.MORNAI_DAILY_TOKEN_LIMIT;
    else process.env.MORNAI_DAILY_TOKEN_LIMIT = previousTokenLimit;
    if (previousRequestLimit === undefined) delete process.env.MORNAI_DAILY_REQUEST_LIMIT;
    else process.env.MORNAI_DAILY_REQUEST_LIMIT = previousRequestLimit;
  }
});


test("daily briefing quota ignores unrelated Firestore metadata and image fields", () => {
  const compact = {
    currentUser: { name: "Founder", role: "founder", title: "Builder", skills: ["Product"] },
    startups: [{ name: "Northstar", industry: "SaaS", pitch: "Simple workflow software" }],
    appointments: [{ startupName: "Northstar", status: "pending", date: "2026-12-06" }],
    connections: [{ name: "Asha", role: "Designer", status: "connected" }],
  };
  const noisy = {
    ...compact,
    currentUser: {
      ...compact.currentUser,
      email: "founder@example.test",
      avatarUrl: "https://images.example.test/" + "x".repeat(8_000),
      privateFirestoreMetadata: "x".repeat(8_000),
    },
    startups: [{
      ...compact.startups[0],
      historyLogs: Array.from({ length: 30 }, () => ({ description: "x".repeat(1_000) })),
      logoBase64: "x".repeat(8_000),
    }],
    appointments: [{
      ...compact.appointments[0],
      fullMessageThread: "x".repeat(8_000),
      internalMetadata: "x".repeat(8_000),
    }],
    connections: [{
      ...compact.connections[0],
      profileDocument: "x".repeat(8_000),
    }],
  };

  const baseEstimate = estimateAiRequestReservation("/api/ai/daily-briefing", compact);
  const noisyEstimate = estimateAiRequestReservation("/api/ai/daily-briefing", noisy);
  assert.equal(noisyEstimate, baseEstimate);
  assert.ok(noisyEstimate < 30_000);
});

test("Co-Founder quota uses the compact prompt context, not the complete stored documents", () => {
  const compact = {
    startup: { name: "Northstar", problem: "Clinics lose time coordinating appointments." },
    userProfile: { id: "uid-1", role: "founder", name: "Founder", skills: ["Product"] },
    message: "Review the biggest risk.",
    chatHistory: [
      { sender: "user", text: "I am validating the problem." },
      { sender: "ai", text: "The customer interview data is important." },
      { sender: "user", text: "What should I test next?" },
      { sender: "ai", text: "Test the riskiest assumption first." },
    ],
  };
  const noisy = {
    ...compact,
    startup: {
      ...compact.startup,
      email: "private@example.test",
      privateFiles: "x".repeat(20_000),
      activityLogs: Array.from({ length: 20 }, () => ({ description: "x".repeat(1_000) })),
    },
    userProfile: {
      ...compact.userProfile,
      avatarUrl: "https://images.example.test/" + "x".repeat(5_000),
      privateMetadata: "x".repeat(10_000),
    },
    chatHistory: [
      ...Array.from({ length: 20 }, () => ({ sender: "ai", text: "Older archived chat".repeat(100) })),
      ...compact.chatHistory,
    ],
  };

  const baseEstimate = estimateAiRequestReservation("/api/ai/co-founder-chat", compact);
  const noisyEstimate = estimateAiRequestReservation("/api/ai/co-founder-chat", noisy);
  assert.equal(noisyEstimate, baseEstimate);
  assert.ok(noisyEstimate < 30_000);
});


test("daily briefing compacts multi-startup accounts below the default request budget", () => {
  const longText = "Startup context ".repeat(80);
  const body = {
    currentUser: {
      name: "Founder", role: "founder", bio: longText,
      skills: Array.from({ length: 30 }, () => longText),
      onboarding: { goal: longText, motivation: longText, industry: longText },
    },
    startups: Array.from({ length: 8 }, (_, index) => ({
      name: "Startup " + index,
      tagline: longText,
      industry: "SaaS",
      pitch: longText,
      problem: longText,
      solution: longText,
      targetCustomer: longText,
      businessModel: longText,
      currentChallenges: longText,
      currentGoals: longText,
      tractionDetails: longText,
      techStack: Array.from({ length: 20 }, () => longText),
      members: Array.from({ length: 20 }, () => ({ name: longText, role: longText, status: longText })),
      openRoles: Array.from({ length: 20 }, () => ({ title: longText, status: longText, description: longText })),
      roadmap: Array.from({ length: 20 }, () => ({ phase: longText, title: longText, status: longText, description: longText })),
      tasks: Array.from({ length: 20 }, () => ({ title: longText, status: longText, priority: longText, deadline: longText })),
    })),
    appointments: Array.from({ length: 30 }, () => ({
      startupName: longText, founderName: longText, talentName: longText,
      roleTitle: longText, status: longText, type: longText, date: longText,
      time: longText, pitchMessage: longText, aiPreparationBrief: longText,
    })),
    connections: Array.from({ length: 50 }, () => ({
      fromName: longText, toName: longText, roleTitle: longText,
      status: longText, startupName: longText, message: longText,
      reason: longText, createdAtClient: longText,
    })),
  };

  const estimate = estimateAiRequestReservation("/api/ai/daily-briefing", body);
  assert.ok(estimate < 30_000, "daily briefing estimate should remain below 30,000 tokens; got " + estimate);
});
