import test from "node:test";
import assert from "node:assert/strict";
import {
  estimateAiRequestReservation,
  estimateAiTokens,
  getDailyAiTokenLimit,
  getDailyAiRequestLimit,
} from "../server/aiUsageQuota";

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

    process.env.MORNAI_DAILY_TOKEN_LIMIT = "45000";
    process.env.MORNAI_DAILY_REQUEST_LIMIT = "120";
    assert.equal(getDailyAiTokenLimit(), 45_000);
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
