import { AsyncLocalStorage } from "node:async_hooks";
import { createSign } from "node:crypto";
import type { RequestHandler } from "express";
import { buildCoFounderRequestContext, buildDailyBriefingContext } from "../src/lib/aiPromptContext";

type AiRequestUsage = {
  providerAttempts: number;
  billableFailedProviderAttempts: number;
  nonBillableFailedProviderAttempts: number;
  hasProviderUsage: boolean;
  actualTokens: number;
};

type QuotaRecord = {
  dayKey: string;
  usedTokens: number;
  requestCount: number;
};

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
};

const PROJECT_ID = "themorn-ai";
const DEFAULT_DAILY_TOKEN_LIMIT = 30_000;
const DEFAULT_DAILY_REQUEST_LIMIT = 80;
const MAX_ACTIVE_REQUESTS_PER_USER = 2;
const MAX_ACTIVE_REQUESTS_GLOBAL = 12;
// Allow a primary provider plus a bounded chain of backup models without
// letting a single request fan out into an unbounded number of paid attempts.
const MAX_PROVIDER_ATTEMPTS_PER_REQUEST = 10;
const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const usageStorage = new AsyncLocalStorage<AiRequestUsage>();
const activeRequestsByUser = new Map<string, number>();
let activeRequestsGlobal = 0;
let cachedServiceAccount: ServiceAccount | null = null;
let cachedAccessToken: { value: string; expiresAt: number } | null = null;
let accessTokenRequest: Promise<string> | null = null;

// Local development can operate without a service account. Production fails
// closed rather than silently falling back to a restartable in-memory quota.
const localQuotaRecords = new Map<string, QuotaRecord>();

const OUTPUT_TOKEN_BUDGETS: Record<string, number> = {
  "co-founder-chat": 900,
  "generate-roadmap": 1_000,
  "generate-role-post": 1_400,
  "delegate-tasks": 1_100,
  "predictive-insights": 1_000,
  "mentor-suggestion": 350,
  "match-analysis": 450,
  "daily-briefing": 500,
  "network-insights": 500,
  "startup-summary": 500,
  "profile-assist": 800,
  "writing-assist": 1_300,
  "website-blueprint": 4_000,
  "website-generate": 8_500,
  "smoke-test": 40,
};

const PROMPT_OVERHEAD_BUDGETS: Record<string, number> = {
  "co-founder-chat": 1_800,
  "generate-roadmap": 1_200,
  "generate-role-post": 1_400,
  "delegate-tasks": 1_600,
  "predictive-insights": 1_400,
  "mentor-suggestion": 700,
  "match-analysis": 1_000,
  "daily-briefing": 1_200,
  "network-insights": 1_000,
  "startup-summary": 1_000,
  "profile-assist": 800,
  "writing-assist": 1_000,
  "website-blueprint": 2_000,
  "website-generate": 3_200,
  "smoke-test": 40,
};

function readPositiveInteger(value: string | undefined, fallback: number, minimum: number, maximum: number): number {
  // Render environment values are sometimes entered with thousands separators
  // (for example, "30,000"). parseInt would read that as 30 and silently clamp
  // the user's intended daily allowance to the 1,000-token minimum.
  const normalized = String(value ?? "").trim().replace(/[,_\s]/g, "");
  if (!normalized) return fallback;
  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return fallback;
  return Math.max(minimum, Math.min(maximum, parsed));
}

export function getDailyAiTokenLimit(): number {
  return readPositiveInteger(process.env.MORNAI_DAILY_TOKEN_LIMIT, DEFAULT_DAILY_TOKEN_LIMIT, 1_000, 100_000);
}

export function getDailyAiRequestLimit(): number {
  return readPositiveInteger(process.env.MORNAI_DAILY_REQUEST_LIMIT, DEFAULT_DAILY_REQUEST_LIMIT, 5, 500);
}

/** Safe runtime values for the public health endpoint; never expose credentials or user quota records. */
export function getAiQuotaDiagnostics() {
  return {
    dailyTokenLimit: getDailyAiTokenLimit(),
    dailyRequestLimit: getDailyAiRequestLimit(),
  };
}

/** Conservative token estimate for pre-flight budgeting, not provider billing telemetry. */
export function estimateAiTokens(value: string): number {
  return Math.ceil(Buffer.byteLength(value, "utf8") / 3.5);
}

function getRequestDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function getNextUtcResetSeconds(now = new Date()): number {
  const resetAt = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((resetAt - now.getTime()) / 1000));
}

function getEndpointName(originalUrl: string): string {
  const pathname = originalUrl.split("?")[0].replace(/\/+$/, "");
  return pathname.slice(pathname.lastIndexOf("/") + 1);
}

export function estimateAiRequestReservation(originalUrl: string, body: unknown): number {
  const endpoint = getEndpointName(originalUrl);
  const outputBudget = OUTPUT_TOKEN_BUDGETS[endpoint] ?? 1_000;
  const promptOverhead = PROMPT_OVERHEAD_BUDGETS[endpoint] ?? 1_000;

  // Estimate the same compact, prompt-relevant fields that these routes send to
  // the model. Raw Firestore documents can contain image URLs, metadata and
  // unrelated records that never enter the prompt and must not exhaust quota.
  let budgetRelevantBody = body ?? {};
  try {
    if (endpoint === "co-founder-chat") {
      budgetRelevantBody = buildCoFounderRequestContext(body);
    } else if (endpoint === "daily-briefing") {
      budgetRelevantBody = buildDailyBriefingContext(body);
    }
  } catch {
    // Keep the estimator fail-safe if malformed input cannot be summarized.
    budgetRelevantBody = body ?? {};
  }

  let serialized = "{}";
  try {
    serialized = JSON.stringify(budgetRelevantBody) || "{}";
  } catch {
    serialized = "{}";
  }

  const estimatedInput = estimateAiTokens(serialized) + promptOverhead;
  // Include headroom for tokenization differences and provider-specific wrappers.
  return Math.ceil((estimatedInput + outputBudget) * 1.15);
}

function encodeBase64Url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function getServiceAccount(): ServiceAccount {
  if (cachedServiceAccount) return cachedServiceAccount;

  const base64Value = String(process.env.FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON_BASE64 || "").trim();
  const directValue = String(
    process.env.FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    "",
  ).trim();
  const raw = base64Value ? Buffer.from(base64Value, "base64").toString("utf8") : directValue;

  if (!raw) {
    throw new Error("Missing server-only Firestore quota service-account configuration.");
  }

  let parsed: ServiceAccount;
  try {
    parsed = JSON.parse(raw) as ServiceAccount;
  } catch {
    throw new Error("Firestore quota service-account configuration is not valid JSON.");
  }

  if (
    parsed.project_id !== PROJECT_ID ||
    typeof parsed.client_email !== "string" ||
    !parsed.client_email.includes("@") ||
    typeof parsed.private_key !== "string" ||
    !parsed.private_key.includes("PRIVATE KEY")
  ) {
    throw new Error("Firestore quota service-account configuration is invalid or belongs to another project.");
  }

  cachedServiceAccount = parsed;
  return parsed;
}

async function getFirestoreAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedAccessToken && now < cachedAccessToken.expiresAt - 60_000) {
    return cachedAccessToken.value;
  }
  if (accessTokenRequest) return accessTokenRequest;

  accessTokenRequest = (async () => {
    const account = getServiceAccount();
    const tokenUri = account.token_uri || GOOGLE_TOKEN_URL;
    const issuedAt = Math.floor(Date.now() / 1000);
    const header = encodeBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = encodeBase64Url(JSON.stringify({
      iss: account.client_email,
      scope: FIRESTORE_SCOPE,
      aud: tokenUri,
      iat: issuedAt,
      exp: issuedAt + 3_600,
    }));
    const unsignedJwt = header + "." + claims;
    const signer = createSign("RSA-SHA256");
    signer.update(unsignedJwt);
    signer.end();
    const assertion = unsignedJwt + "." + signer.sign(account.private_key.replace(/\\n/g, "\n")).toString("base64url");

    const response = await fetch(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const payload = await response.json().catch(() => ({})) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!response.ok || typeof payload.access_token !== "string") {
      const errorCode = String(payload.error || "TOKEN_EXCHANGE_FAILED")
        .toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 48);
      throw new Error(
        "Google OAuth token exchange failed (HTTP " + response.status + "; " + errorCode + ").",
      );
    }

    const expiresIn = Number(payload.expires_in) || 3_600;
    cachedAccessToken = {
      value: payload.access_token,
      expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
    };
    return payload.access_token;
  })().finally(() => {
    accessTokenRequest = null;
  });

  return accessTokenRequest;
}

function firestoreDocumentsUrl(): string {
  return "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/(default)/documents";
}

/**
 * Firestore Document.name is a resource name, not an HTTP URL.
 * REST requests use firestoreDocumentsUrl() + the document path, while
 * CommitRequest Write.update.name must use this projects/... resource name.
 */
export function getFirestoreQuotaDocumentName(uid: string): string {
  return "projects/" + PROJECT_ID + "/databases/(default)/documents/aiUsage/" + encodeURIComponent(uid);
}

async function rollbackFirestoreTransaction(accessToken: string, transaction: string): Promise<void> {
  try {
    await fetch(firestoreDocumentsUrl() + ":rollback", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ transaction }),
      signal: AbortSignal.timeout(4_000),
    });
  } catch {
    // A rollback is best-effort; Firestore also expires abandoned transactions.
  }
}

function readIntegerField(fields: Record<string, any>, name: string): number {
  const value = Number(fields?.[name]?.integerValue ?? 0);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function readStringField(fields: Record<string, any>, name: string): string {
  return typeof fields?.[name]?.stringValue === "string" ? fields[name].stringValue : "";
}

/** Firestore can reject a concurrent first-write when another request creates the missing quota document first. */
export function isRetryableFirestoreTransactionStatus(status: unknown): boolean {
  return ["ABORTED", "FAILED_PRECONDITION", "ALREADY_EXISTS"]
    .includes(String(status || "").toUpperCase());
}

/**
 * Explicit provider 4xx rejections (authentication, invalid model/payload,
 * rate limit, etc.) are not successful inference requests. Do not charge users
 * a full token reservation for these responses. HTTP 408 remains conservative
 * because the provider may have accepted work before timing out.
 */
export function isNonBillableProviderHttpStatus(status: unknown): boolean {
  const code = Number(status);
  return Number.isInteger(code) && code >= 400 && code < 500 && code !== 408;
}

async function updateFirestoreQuota(
  uid: string,
  dayKey: string,
  mutate: (current: QuotaRecord) => QuotaRecord | null,
): Promise<{ record: QuotaRecord; written: boolean }> {
  const accessToken = await getFirestoreAccessToken();
  const documentUrl = firestoreDocumentsUrl() + "/aiUsage/" + encodeURIComponent(uid);
  const documentName = getFirestoreQuotaDocumentName(uid);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const beginResponse = await fetch(firestoreDocumentsUrl() + ":beginTransaction", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ options: { readWrite: {} } }),
      signal: AbortSignal.timeout(8_000),
    });
    const beginPayload = await beginResponse.json().catch(() => ({})) as {
      transaction?: string;
      error?: { status?: string; message?: string };
    };
    if (!beginResponse.ok || typeof beginPayload.transaction !== "string") {
      const status = String(beginPayload.error?.status || "UNKNOWN").toUpperCase();
      const message = String(beginPayload.error?.message || "Firestore transaction start failed")
        .replace(/[\r\n\t]+/g, " ").slice(0, 180);
      if (status === "ABORTED" && attempt < 3) continue;
      throw new Error(
        "Firestore beginTransaction failed (HTTP " + beginResponse.status +
        "; " + status + "): " + message,
      );
    }

    const transaction = beginPayload.transaction;
    const readResponse = await fetch(documentUrl + "?transaction=" + encodeURIComponent(transaction), {
      headers: { Authorization: "Bearer " + accessToken },
      signal: AbortSignal.timeout(8_000),
    });

    let exists = false;
    let fields: Record<string, any> = {};
    if (readResponse.ok) {
      const document = await readResponse.json() as { fields?: Record<string, any> };
      fields = document.fields || {};
      exists = true;
    } else if (readResponse.status !== 404) {
      const payload = await readResponse.json().catch(() => ({})) as {
        error?: { status?: string; message?: string };
      };
      await rollbackFirestoreTransaction(accessToken, transaction);
      const status = String(payload.error?.status || "UNKNOWN").toUpperCase();
      if (status === "ABORTED" && attempt < 3) continue;
      const message = String(payload.error?.message || "Firestore quota read failed")
        .replaceAll(documentUrl, "<quota-document>")
        .replaceAll(documentName, "<quota-document>")
        .replace(/[\r\n\t]+/g, " ").slice(0, 180);
      throw new Error(
        "Firestore quota read failed (HTTP " + readResponse.status +
        "; " + status + "): " + message,
      );
    }

    const previousDay = readStringField(fields, "dayKey");
    const currentDay = previousDay > dayKey ? previousDay : dayKey;
    const current: QuotaRecord = {
      dayKey: currentDay,
      usedTokens: previousDay === currentDay ? readIntegerField(fields, "usedTokens") : 0,
      requestCount: previousDay === currentDay ? readIntegerField(fields, "requestCount") : 0,
    };

    // Do not let a request that began before midnight UTC roll the quota record
    // backwards after another request has already opened the new day's budget.
    if (previousDay > dayKey) {
      await rollbackFirestoreTransaction(accessToken, transaction);
      return { record: current, written: false };
    }

    const next = mutate(current);
    if (!next) {
      await rollbackFirestoreTransaction(accessToken, transaction);
      return { record: current, written: false };
    }

    const commitResponse = await fetch(firestoreDocumentsUrl() + ":commit", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transaction,
        writes: [{
          update: {
            name: documentName,
            fields: {
              dayKey: { stringValue: dayKey },
              usedTokens: { integerValue: String(next.usedTokens) },
              requestCount: { integerValue: String(next.requestCount) },
              updatedAt: { timestampValue: new Date().toISOString() },
            },
          },
          currentDocument: { exists },
        }],
      }),
      signal: AbortSignal.timeout(8_000),
    });

    if (commitResponse.ok) return { record: next, written: true };

    const commitPayload = await commitResponse.json().catch(() => ({})) as {
      error?: { status?: string; message?: string; code?: number };
    };
    const firestoreStatus = String(commitPayload.error?.status || "UNKNOWN").toUpperCase();
    if (isRetryableFirestoreTransactionStatus(firestoreStatus) && attempt < 3) {
      // Start a fresh transaction and re-read the record. Another concurrent
      // request may have created the document after this transaction saw 404.
      continue;
    }

    // Preserve the actionable Firestore status in Render logs, but never log
    // the document path (which contains the Firebase UID).
    const safeMessage = String(commitPayload.error?.message || "Firestore commit failed")
      .replaceAll(documentUrl, "<quota-document>")
      .replaceAll(documentName, "<quota-document>")
      .slice(0, 240);
    throw new Error(
      "Firestore quota commit failed (HTTP " + commitResponse.status +
      "; " + firestoreStatus + "): " + safeMessage,
    );
  }

  throw new Error("Firestore AI quota transaction conflicted repeatedly.");
}

async function updateLocalQuota(
  uid: string,
  dayKey: string,
  mutate: (current: QuotaRecord) => QuotaRecord | null,
): Promise<{ record: QuotaRecord; written: boolean }> {
  const currentRecord = localQuotaRecords.get(uid);
  if (currentRecord && currentRecord.dayKey > dayKey) {
    return { record: { ...currentRecord }, written: false };
  }
  const current: QuotaRecord = currentRecord?.dayKey === dayKey
    ? { ...currentRecord }
    : { dayKey, usedTokens: 0, requestCount: 0 };
  const next = mutate(current);
  if (!next) return { record: current, written: false };
  localQuotaRecords.set(uid, next);
  return { record: next, written: true };
}

async function mutateQuota(
  uid: string,
  dayKey: string,
  mutate: (current: QuotaRecord) => QuotaRecord | null,
) {
  try {
    getServiceAccount();
    return await updateFirestoreQuota(uid, dayKey, mutate);
  } catch (error) {
    // Only allow restartable in-memory limits on local development machines.
    if (process.env.NODE_ENV !== "production" && /Missing server-only Firestore quota service-account/.test(error instanceof Error ? error.message : "")) {
      return updateLocalQuota(uid, dayKey, mutate);
    }
    throw error;
  }
}

/**
 * Verify the production quota store by committing a no-op update to the
 * authenticated user's own daily record. This changes only updatedAt and does
 * not consume tokens or requests, so it can safely run from the status route.
 */
export async function verifyAiQuotaStorage(uid: string): Promise<{ dayKey: string }> {
  const normalizedUid = String(uid || "").trim();
  if (!normalizedUid || normalizedUid.length > 128 || normalizedUid.includes("/")) {
    throw new Error("The authenticated user identifier is invalid for quota storage.");
  }

  const dayKey = getRequestDayKey();
  const result = await mutateQuota(normalizedUid, dayKey, (current) => ({ ...current }));
  if (!result.written) {
    throw new Error("Firestore quota storage probe did not commit a write.");
  }
  return { dayKey: result.record.dayKey };
}

export function createAiRequestContext(): RequestHandler {
  return (_req, _res, next) => {
    usageStorage.run({
      providerAttempts: 0,
      billableFailedProviderAttempts: 0,
      nonBillableFailedProviderAttempts: 0,
      hasProviderUsage: false,
      actualTokens: 0,
    }, next);
  };
}

export function markAiProviderAttempt(): void {
  const context = usageStorage.getStore();
  if (!context) return;
  if (context.providerAttempts >= MAX_PROVIDER_ATTEMPTS_PER_REQUEST) {
    throw new Error("MornAI reached the provider retry limit for this request.");
  }
  context.providerAttempts += 1;
}

export function markAiProviderFailure(usageMayHaveBeenBilled = true): void {
  const context = usageStorage.getStore();
  if (!context) return;
  if (usageMayHaveBeenBilled) context.billableFailedProviderAttempts += 1;
  else context.nonBillableFailedProviderAttempts += 1;
}

export function recordAiProviderUsage(tokens: number): void {
  const context = usageStorage.getStore();
  if (!context || !Number.isFinite(tokens) || tokens <= 0) return;
  context.hasProviderUsage = true;
  context.actualTokens += Math.ceil(tokens);
}

export function getSafeUsageCharge(context: AiRequestUsage, reservedTokens: number): number {
  if (context.providerAttempts === 0) return 0;

  // Charge actual usage for successful inference, plus conservative reserves
  // only for failed attempts whose billing outcome is uncertain (for example,
  // a timeout after dispatch). Explicit 4xx rejections release their reservation.
  const successfulUsage = context.hasProviderUsage
    ? Math.max(0, context.actualTokens)
    : 0;
  const billableFailedAttempts = Math.max(0, context.billableFailedProviderAttempts);
  const nonBillableFailedAttempts = Math.max(0, context.nonBillableFailedProviderAttempts);

  // If an attempted provider has no recorded outcome, keep one reservation for
  // it rather than accidentally treating an unclassified attempt as free.
  const unaccountedAttempts = Math.max(
    0,
    context.providerAttempts -
      billableFailedAttempts -
      nonBillableFailedAttempts -
      (context.hasProviderUsage ? 1 : 0),
  );
  return successfulUsage + (billableFailedAttempts + unaccountedAttempts) * reservedTokens;
}

function releaseActiveRequest(uid: string): void {
  const current = activeRequestsByUser.get(uid) || 0;
  if (current <= 1) activeRequestsByUser.delete(uid);
  else activeRequestsByUser.set(uid, current - 1);
  activeRequestsGlobal = Math.max(0, activeRequestsGlobal - 1);
}

export const enforceAiTokenQuota: RequestHandler = async (req, res, next) => {
  if (req.method !== "POST") {
    next();
    return;
  }

  const uid = String(res.locals.authenticatedUser?.uid || "");
  if (!uid) {
    res.status(401).json({ error: "Sign in to use MornAI AI features." });
    return;
  }

  const activeForUser = activeRequestsByUser.get(uid) || 0;
  if (activeForUser >= MAX_ACTIVE_REQUESTS_PER_USER || activeRequestsGlobal >= MAX_ACTIVE_REQUESTS_GLOBAL) {
    res.setHeader("Retry-After", "5");
    res.status(429).json({
      code: "AI_REQUESTS_BUSY",
      error: "MornAI is handling several requests right now. Wait a few seconds and try again.",
    });
    return;
  }

  activeRequestsByUser.set(uid, activeForUser + 1);
  activeRequestsGlobal += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    releaseActiveRequest(uid);
  };
  res.once("finish", release);
  res.once("close", release);

  const context = usageStorage.getStore();
  if (!context) {
    release();
    res.status(503).json({ error: "AI usage protection is unavailable. Please retry shortly." });
    return;
  }

  const dayKey = getRequestDayKey();
  const reservedTokens = estimateAiRequestReservation(req.originalUrl, req.body);
  const tokenLimit = getDailyAiTokenLimit();
  const requestLimit = getDailyAiRequestLimit();

  if (reservedTokens > tokenLimit) {
    console.warn("MornAI AI request exceeds its per-request daily budget.", {
      endpoint: getEndpointName(req.originalUrl),
      reservedTokens,
      tokenLimit,
    });
    release();
    res.status(413).json({
      code: "AI_REQUEST_TOO_LARGE",
      error: "This request is too large for the daily MornAI AI budget. Shorten the supplied context and try again.",
      reservedTokens,
      dailyTokenLimit: tokenLimit,
    });
    return;
  }

  let reservation: { record: QuotaRecord; written: boolean };
  try {
    reservation = await mutateQuota(uid, dayKey, (current) => {
      if (
        current.requestCount >= requestLimit ||
        current.usedTokens + reservedTokens > tokenLimit
      ) {
        return null;
      }
      return {
        dayKey,
        usedTokens: current.usedTokens + reservedTokens,
        requestCount: current.requestCount + 1,
      };
    });
  } catch (error) {
    release();
    console.error("MornAI AI quota storage unavailable:", error instanceof Error ? error.message : "unknown error");
    res.status(503).json({
      code: "AI_QUOTA_UNAVAILABLE",
      error: "MornAI AI protection is temporarily unavailable. Please try again shortly.",
    });
    return;
  }

  if (!reservation.written) {
    release();
    res.setHeader("Retry-After", String(getNextUtcResetSeconds()));
    res.status(429).json({
      code: "AI_DAILY_QUOTA_EXCEEDED",
      error: "You have reached today's MornAI AI usage limit. Your allowance resets at 00:00 UTC.",
      dailyTokenLimit: tokenLimit,
      usedTokens: reservation.record.usedTokens,
      remainingTokens: Math.max(0, tokenLimit - reservation.record.usedTokens),
      resetAt: new Date(Date.now() + getNextUtcResetSeconds() * 1000).toISOString(),
    });
    return;
  }

  res.setHeader("X-MornAI-AI-Daily-Limit", String(tokenLimit));
  res.setHeader("X-MornAI-AI-Tokens-Reserved", String(reservedTokens));
  res.setHeader("X-MornAI-AI-Tokens-Remaining", String(Math.max(0, tokenLimit - reservation.record.usedTokens)));

  let settled = false;
  const settle = async () => {
    if (settled) return;
    settled = true;
    const chargedTokens = getSafeUsageCharge(context, reservedTokens);
    try {
      await mutateQuota(uid, dayKey, (current) => {
        if (current.dayKey !== dayKey) return null;
        return {
          dayKey,
          usedTokens: Math.max(0, current.usedTokens - reservedTokens + chargedTokens),
          requestCount: current.requestCount,
        };
      });
    } catch (error) {
      // Keep the full reservation charged if settlement fails. This avoids
      // granting extra quota because the usage write could not be confirmed.
      console.error("MornAI AI quota settlement failed; reservation retained:", error instanceof Error ? error.message : "unknown error");
    }
  };

  res.once("finish", () => { void settle(); });
  res.once("close", () => { if (res.writableEnded) void settle(); });
  next();
};
