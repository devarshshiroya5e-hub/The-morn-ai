import test from "node:test";
import assert from "node:assert/strict";
import { isRetryableFirestoreTransactionStatus,
  isNonBillableProviderHttpStatus,
  getSafeUsageCharge,
  getFirestoreQuotaDocumentName,
  estimateAiRequestReservation,
  estimateAiTokens,
  getAiQuotaDiagnostics,
  getDailyAiTokenLimit,
  getDailyAiRequestLimit,
} from "../server/aiUsageQuota";
import {
  buildCoFounderTransportBody,
  buildDailyBriefingTransportBody,
  buildRolePostTransportBody,
  buildRoadmapTransportBody,
} from "../src/lib/aiPromptContext";

test("large Co-Founder context is compacted before the HTTP body is sent", () => {
  const huge = "x".repeat(5_000);
  const body = buildCoFounderTransportBody({
    message: "What should I prioritize?",
    userProfile: {
      id: "firebase-user-id",
      role: "founder",
      name: "Founder",
      email: "private@example.test",
      avatarUrl: "data:image/png;base64," + huge,
      skills: Array.from({ length: 50 }, () => huge),
      onboarding: { goal: huge, motivation: huge, privateNotes: huge },
    },
    startup: {
      founderId: "firebase-user-id",
      name: "Northstar",
      pitch: huge,
      logoBase64: huge,
      privateMetadata: huge,
      members: Array.from({ length: 40 }, () => ({
        name: huge, role: huge, status: "active", skills: Array.from({ length: 40 }, () => huge),
        privateProfile: huge,
      })),
      openRoles: Array.from({ length: 40 }, () => ({
        title: huge, type: huge, description: huge, responsibilities: Array.from({ length: 30 }, () => huge),
        skills: Array.from({ length: 30 }, () => huge), privateNotes: huge,
      })),
      roadmap: Array.from({ length: 40 }, () => ({ title: huge, description: huge, phase: huge })),
      tasks: Array.from({ length: 40 }, () => ({ title: huge, description: huge, actionItems: [huge] })),
      historyLogs: Array.from({ length: 40 }, () => ({ title: huge, description: huge })),
    },
    chatHistory: Array.from({ length: 40 }, () => ({ sender: "ai", text: huge, attachment: huge })),
  });

  const serialized = JSON.stringify(body);
  assert.ok(Buffer.byteLength(serialized, "utf8") < 64 * 1024);
  const compactUser = body.userProfile as Record<string, unknown>;
  const compactStartup = body.startup as Record<string, unknown>;
  assert.equal(compactUser.id, "firebase-user-id");
  assert.equal(compactStartup.founderId, "firebase-user-id");
  assert.equal(body.message, "What should I prioritize?");
  assert.equal("email" in body.userProfile, false);
  assert.equal("avatarUrl" in body.userProfile, false);
  assert.equal("logoBase64" in body.startup, false);
  assert.equal("privateMetadata" in body.startup, false);
});

test("daily briefing transport excludes large profile images and unrelated Firestore data", () => {
  const huge = "x".repeat(5_000);
  const body = buildDailyBriefingTransportBody({
    currentUser: { name: "Founder", role: "founder", bio: huge, avatarUrl: huge, email: "private@example.test" },
    startups: Array.from({ length: 20 }, () => ({
      name: "Northstar", pitch: huge, logoBase64: huge,
      members: Array.from({ length: 20 }, () => ({ name: "Member", role: "Builder", status: "active" })),
    })),
    appointments: Array.from({ length: 40 }, () => ({ startupName: "Northstar", status: "pending", messageThread: huge })),
    connections: Array.from({ length: 100 }, () => ({ fromName: "Founder", toName: "Builder", privateDocument: huge })),
  });
  assert.ok(Buffer.byteLength(JSON.stringify(body), "utf8") < 64 * 1024);
  assert.equal("avatarUrl" in body.currentUser, false);
  assert.equal("email" in body.currentUser, false);
  assert.equal("logoBase64" in body.startups[0], false);
});

test("role and roadmap transport only includes prompt-relevant fields", () => {
  const huge = "x".repeat(8_000);
  const roleBody = buildRolePostTransportBody({
    targetRoleTitle: "Video Editor",
    startup: { name: "Northstar", pitch: huge, privateHistory: huge, logoBase64: huge },
    roleRequirements: { title: "Video Editor", skills: ["Editing"], scope: huge, privateFile: huge },
    partnership: { mode: "monthly", details: huge, paymentProof: huge, amount: 100 },
  });
  const roadmapBody = buildRoadmapTransportBody({
    startup: { name: "Northstar", pitch: huge, logoBase64: huge, historyLogs: [{ title: "Milestone", description: huge, private: huge }] },
  });
  assert.ok(Buffer.byteLength(JSON.stringify(roleBody), "utf8") < 12 * 1024);
  assert.ok(Buffer.byteLength(JSON.stringify(roadmapBody), "utf8") < 12 * 1024);
  assert.equal("privateHistory" in roleBody.startup, false);
  assert.equal("logoBase64" in roadmapBody.startup, false);
});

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
    billableFailedProviderAttempts: 2,
    nonBillableFailedProviderAttempts: 0,
    hasProviderUsage: true,
    actualTokens: 842,
  }, 5_000), 10_842);
});

test("billable-uncertain failures keep reservations while explicit provider rejections release them", () => {
  assert.equal(getSafeUsageCharge({
    providerAttempts: 3,
    billableFailedProviderAttempts: 2,
    nonBillableFailedProviderAttempts: 1,
    hasProviderUsage: false,
    actualTokens: 0,
  }, 5_000), 10_000);
  assert.equal(getSafeUsageCharge({
    providerAttempts: 2,
    billableFailedProviderAttempts: 0,
    nonBillableFailedProviderAttempts: 2,
    hasProviderUsage: false,
    actualTokens: 0,
  }, 5_000), 0);
  assert.equal(getSafeUsageCharge({
    providerAttempts: 0,
    billableFailedProviderAttempts: 0,
    nonBillableFailedProviderAttempts: 0,
    hasProviderUsage: false,
    actualTokens: 0,
  }, 5_000), 0);
});

test("provider HTTP rejections are classified without forgiving ambiguous timeouts", () => {
  for (const status of [400, 401, 402, 403, 404, 413, 422, 429]) {
    assert.equal(isNonBillableProviderHttpStatus(status), true, "status " + status);
  }
  for (const status of [408, 500, 502, 503]) {
    assert.equal(isNonBillableProviderHttpStatus(status), false, "status " + status);
  }
});

test("Firestore quota transactions retry concurrent first-write conflicts", () => {
  assert.equal(isRetryableFirestoreTransactionStatus("ABORTED"), true);
  assert.equal(isRetryableFirestoreTransactionStatus("FAILED_PRECONDITION"), true);
  assert.equal(isRetryableFirestoreTransactionStatus("ALREADY_EXISTS"), true);
  assert.equal(isRetryableFirestoreTransactionStatus("PERMISSION_DENIED"), false);
  assert.equal(isRetryableFirestoreTransactionStatus("INVALID_ARGUMENT"), false);
});

test("authenticated AI smoke tests consume only a small quota reservation", () => {
  const reservation = estimateAiRequestReservation("/api/ai/smoke-test", {});
  assert.ok(reservation > 0);
  assert.ok(reservation <= 150, "smoke-test reservation should remain small; got " + reservation);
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
