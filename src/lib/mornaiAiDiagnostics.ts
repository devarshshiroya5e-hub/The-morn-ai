import { auth } from "./firebase";
import { getMornAIApiBases } from "./mornaiAiRouting";

const RENDER_MORNAI_API = "https://the-morn-ai.onrender.com";
const configuredApiBase = String(
  import.meta.env.VITE_MORNAI_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "",
).replace(/\/$/, "");

export type MornAIAiDiagnostics = {
  status: "ready" | "degraded" | "signed_out" | "auth_error" | "unreachable" | "invalid_response";
  base?: string;
  httpStatus?: number;
  retryAfter?: string | null;
  diagnostics?: Record<string, unknown>;
  message?: string;
};

export type MornAIAiSmokeTest = {
  status: "ok" | "failed" | "signed_out" | "unreachable";
  base?: string;
  httpStatus?: number;
  reply?: string;
  message?: string;
};

function getBases(): string[] {
  const origin = window.location.origin.replace(/\/$/, "");
  const isLocal = origin.includes("localhost") || origin.includes("127.0.0.1");
  return getMornAIApiBases({
    origin,
    configuredBase: configuredApiBase,
    pinnedBase: null,
    renderBase: RENDER_MORNAI_API,
    isLocal,
  });
}

async function getAuthenticatedIdToken(): Promise<string | null> {
  await auth.authStateReady();
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}

async function callDiagnosticEndpoint(
  base: string,
  path: string,
  method: "GET" | "POST",
  timeoutMs: number,
  idToken: string,
): Promise<{ response: Response; payload: any }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(base + path, {
      method,
      headers: {
        Accept: "application/json",
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        Authorization: "Bearer " + idToken,
      },
      ...(method === "POST" ? { body: "{}" } : {}),
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: any = null;
    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch {
      payload = null;
    }
    return { response, payload };
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Verifies the authenticated user's quota-store write permission and checks
 * configured provider readiness. It does not invoke a model or consume quota.
 */
export async function getMornAIAiDiagnostics(): Promise<MornAIAiDiagnostics> {
  try {
    const idToken = await getAuthenticatedIdToken();
    if (!idToken) {
      return { status: "signed_out", message: "Sign in to check your AI configuration." };
    }

    let last: MornAIAiDiagnostics = {
      status: "unreachable",
      message: "The MornAI API could not be reached.",
    };

    for (const base of getBases()) {
      try {
        // Read the non-secret deployment fingerprint as well as AI readiness,
        // so a stale Render deploy is distinguishable from an environment problem.
        let backendHealth: Record<string, unknown> | null = null;
        try {
          const health = await callDiagnosticEndpoint(base, "/api/health", "GET", 6_000, idToken);
          if (health.response.ok && health.payload && typeof health.payload === "object") {
            backendHealth = {
              status: health.payload.status,
              timestamp: health.payload.timestamp,
              deployment: health.payload.deployment ?? null,
              requestBodyLimit: health.payload.requestBodyLimit,
            };
          }
        } catch {
          // Continue with authenticated AI diagnostics even if the optional health probe fails.
        }

        const { response, payload } = await callDiagnosticEndpoint(
          base, "/api/ai/status", "GET", 18_000, idToken,
        );
        if (!response.ok || !payload || typeof payload !== "object") {
          last = {
            status: response.status === 401 || response.status === 403 ? "auth_error" : "invalid_response",
            base,
            httpStatus: response.status,
            retryAfter: response.headers.get("Retry-After"),
            message: response.status === 401 || response.status === 403
              ? "Your sign-in session could not be verified. Refresh MornAI and sign in again."
              : "The MornAI API returned an unsuccessful diagnostic response.",
          };
          if (response.status === 401 || response.status === 403) return last;
          continue;
        }
        return {
          status: payload.status === "ready" ? "ready" : "degraded",
          base,
          httpStatus: response.status,
          diagnostics: {
            ...(payload as Record<string, unknown>),
            backendHealth,
          },
        };
      } catch (error) {
        last = {
          status: "unreachable",
          base,
          message: error instanceof Error && error.name === "AbortError"
            ? "The MornAI AI diagnostic timed out."
            : "The MornAI API could not be reached or returned invalid JSON.",
        };
      }
    }
    return last;
  } catch {
    return {
      status: "auth_error",
      message: "MornAI could not read the current sign-in session. Refresh the page and sign in again.",
    };
  }
}

/**
 * Runs one real, very small authenticated AI request through persistent quota
 * reservation and the configured provider fallback chain.
 */
export async function runMornAIAiSmokeTest(): Promise<MornAIAiSmokeTest> {
  try {
    const idToken = await getAuthenticatedIdToken();
    if (!idToken) {
      return { status: "signed_out", message: "Sign in to run the AI smoke test." };
    }

    let last: MornAIAiSmokeTest = {
      status: "unreachable",
      message: "The MornAI API could not be reached.",
    };

    for (const base of getBases()) {
      try {
        const { response, payload } = await callDiagnosticEndpoint(
          base, "/api/ai/smoke-test", "POST", 55_000, idToken,
        );
        if (response.ok && payload?.status === "ok") {
          return {
            status: "ok",
            base,
            httpStatus: response.status,
            reply: typeof payload.reply === "string"
              ? payload.reply.slice(0, 100)
              : "MornAI AI is operational.",
          };
        }
        last = {
          status: "failed",
          base,
          httpStatus: response.status,
          message: typeof payload?.error === "string"
            ? payload.error.slice(0, 240)
            : "The AI smoke test failed.",
        };
        if (response.status === 401 || response.status === 403) return last;
      } catch (error) {
        last = {
          status: "unreachable",
          base,
          message: error instanceof Error && error.name === "AbortError"
            ? "The AI smoke test timed out."
            : "The MornAI API could not be reached or returned invalid JSON.",
        };
      }
    }
    return last;
  } catch {
    return {
      status: "signed_out",
      message: "MornAI could not read the current sign-in session.",
    };
  }
}

declare global {
  interface Window {
    __MORNAI_AI_DIAGNOSTICS__?: () => Promise<MornAIAiDiagnostics>;
    __MORNAI_AI_SMOKE_TEST__?: () => Promise<MornAIAiSmokeTest>;
  }
}

// This lightweight module is imported by App.tsx so the support commands are
// available immediately, even before any lazy-loaded AI workspace is opened.
if (typeof window !== "undefined") {
  window.__MORNAI_AI_DIAGNOSTICS__ = getMornAIAiDiagnostics;
  window.__MORNAI_AI_SMOKE_TEST__ = runMornAIAiSmokeTest;
}
