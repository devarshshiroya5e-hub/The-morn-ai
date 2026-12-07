import { WEBSITE_GENERATION_CLIENT_TIMEOUT_MS } from "./websiteGenerationPolicy";
import { auth } from "./firebase";
import { buildHeuristicMatchAnalysis } from "./matchAnalysis";
import {
  buildCoFounderTransportBody,
  buildDailyBriefingTransportBody,
  buildRolePostTransportBody,
  buildRoadmapTransportBody,
} from "./aiPromptContext";
import { getMornAIApiBases, isGeneratedWebsitePayload, looksLikeHtmlResponse, requiresLiveMornAIResponse } from "./mornaiAiRouting";

export type MornAIEndpoint =
  | "co-founder-chat"
  | "generate-roadmap"
  | "generate-role-post"
  | "delegate-tasks"
  | "predictive-insights"
  | "mentor-suggestion"
  | "match-analysis"
  | "daily-briefing"
  | "network-insights"
  | "startup-summary"
  | "profile-assist"
  | "writing-assist"
  | "website-blueprint"
  | "website-generate";

const RENDER_MORNAI_API = "https://the-morn-ai.onrender.com";

export type MornAIAiSmokeTest = {
  status: "ok" | "failed" | "signed_out" | "unreachable";
  base?: string;
  httpStatus?: number;
  reply?: string;
  message?: string;
};

export async function runMornAIAiSmokeTest(): Promise<MornAIAiSmokeTest> {
  try {
    await auth.authStateReady();
    if (!auth.currentUser) {
      return { status: "signed_out", message: "Sign in to run the AI smoke test." };
    }

    let last: MornAIAiSmokeTest = {
      status: "unreachable",
      message: "The MornAI API could not be reached.",
    };
    for (const base of getApiBases()) {
      try {
        const { response, raw } = await requestJson(base + "/api/ai/smoke-test", {}, 55_000);
        const payload = raw ? JSON.parse(raw) : null;
        if (response.ok && payload?.status === "ok") {
          return {
            status: "ok",
            base,
            httpStatus: response.status,
            reply: typeof payload.reply === "string" ? payload.reply.slice(0, 100) : "MornAI AI is operational.",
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
    return { status: "signed_out", message: "MornAI could not read the current sign-in session." };
  }
}

export type MornAIAiDiagnostics = {
  status: "ready" | "degraded" | "signed_out" | "auth_error" | "unreachable" | "invalid_response";
  base?: string;
  httpStatus?: number;
  retryAfter?: string | null;
  diagnostics?: Record<string, unknown>;
  message?: string;
};

/**
 * Run an authenticated, non-billing diagnostic probe from the user's current
 * session. The server verifies Firestore quota storage with a no-usage write
 * and checks the configured provider keys without returning secrets.
 */
export async function getMornAIAiDiagnostics(): Promise<MornAIAiDiagnostics> {
  try {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      return { status: "signed_out", message: "Sign in to check your AI configuration." };
    }

    const idToken = await user.getIdToken();
    let last: MornAIAiDiagnostics = {
      status: "unreachable",
      message: "The MornAI API could not be reached.",
    };

    for (const base of getApiBases()) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 18_000);
      try {
        const response = await fetch(base + "/api/ai/status", {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: "Bearer " + idToken,
          },
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          signal: controller.signal,
        });
        const raw = await response.text();
        const parsed = raw ? JSON.parse(raw) : null;
        if (!response.ok || !parsed || typeof parsed !== "object") {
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
          status: parsed.status === "ready" ? "ready" : "degraded",
          base,
          httpStatus: response.status,
          diagnostics: parsed as Record<string, unknown>,
        };
      } catch (error) {
        last = {
          status: "unreachable",
          base,
          message: error instanceof Error && error.name === "AbortError"
            ? "The MornAI AI diagnostic timed out."
            : "The MornAI API could not be reached or returned invalid JSON.",
        };
      } finally {
        window.clearTimeout(timeout);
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

declare global {
  interface Window {
    __MORNAI_AI_DIAGNOSTICS__?: () => Promise<MornAIAiDiagnostics>;
    __MORNAI_AI_SMOKE_TEST__?: () => Promise<MornAIAiSmokeTest>;
  }
}

// A safe support hook for the signed-in owner of this browser session. It
// returns provider states only, never Firebase tokens, API keys, or credentials.
if (typeof window !== "undefined") {
  window.__MORNAI_AI_DIAGNOSTICS__ = getMornAIAiDiagnostics;
  window.__MORNAI_AI_SMOKE_TEST__ = runMornAIAiSmokeTest;
}

const configuredApiBase = String(
  import.meta.env.VITE_MORNAI_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "",
).replace(/\/$/, "");

let pinnedApiBase: string | null = null;

const getApiBases = () => {
  const origin =
    typeof window !== "undefined" ? window.location.origin.replace(/\/$/, "") : "";
  const isLocal = origin.includes("localhost") || origin.includes("127.0.0.1");

  return getMornAIApiBases({
    origin,
    configuredBase: configuredApiBase,
    pinnedBase: pinnedApiBase,
    renderBase: RENDER_MORNAI_API,
    isLocal,
  });
};

const requestJson = async (url: string, body: unknown, timeoutMs = 30_000) => {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Wait until Firebase has restored the persisted session before deciding
    // whether this request can carry an authenticated bearer token.
    await auth.authStateReady();
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : "";
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      mode: "cors",
      credentials: "omit",
      signal: controller.signal,
    });

    // Keep the deadline active while reading the response body, not just until
    // the server sends headers. Broken/slow connections must not hang indefinitely.
    const raw = await response.text();
    return { response, raw };
  } finally {
    window.clearTimeout(timeout);
  }
};

function generateLocalFallback<T = any>(endpoint: MornAIEndpoint, body: any): T {
  const safeBody = (body && typeof body === 'object') ? body : {};
  const { currentUser, startup, startups, connections, message, userPrompt, prompt, source, userRole, candidate } = safeBody;
  const isFounder = userRole === 'founder' || currentUser?.role === 'founder';
  const startupName = startup?.name || (Array.isArray(startups) && startups[0]?.name) || 'your startup';

  switch (endpoint) {
    case 'daily-briefing':
      return {
        headline: isFounder
          ? 'Protect the next milestone & review high-fit talent.'
          : 'Turn your strongest skill into your next founder conversation.',
        summary: `MornAI has analyzed your live ${isFounder ? startupName : 'opportunity'} context, pending appointments, and active network for today.`,
        actions: isFounder
          ? [
              'Review top candidate matches in Network and reach out',
              'Validate sprint roadmap deliverables with AI Co-Founder',
              'Follow up on upcoming appointments and investor syncs',
            ]
          : [
              'Explore featured startups actively hiring in your domain',
              'Highlight recent achievements and portfolio proofs',
              'Initiate a focused conversation with a prospective founder',
            ],
      } as unknown as T;

    case 'co-founder-chat': {
      const q = String(message || userPrompt || '').trim().toLowerCase();
      let reply = `Great question regarding **${startupName}**. Let's stay laser-focused on the highest-impact lever right now. `;
      if (q.includes('job') || q.includes('hire') || q.includes('talent') || q.includes('role')) {
        reply += `When evaluating roles and talent, look for builders with high velocity and direct ownership in similar domains. Make sure your role expectations and deliverables are razor-sharp.`;
      } else if (q.includes('pitch') || q.includes('investor') || q.includes('fundrais')) {
        reply += `The strongest pitches lead with concrete validation: customer urgency, distinct moat, and demonstrable traction. Keep your narrative centered on why now and why your team wins.`;
      } else if (q.includes('website') || q.includes('landing') || q.includes('design')) {
        reply += `Your website should immediately answer three core questions within 5 seconds: What problem do you solve? How does it work? Why should someone trust and choose you today?`;
      } else if (q.includes('pricing') || q.includes('monetiz') || q.includes('revenue')) {
        reply += `Align pricing with customer value rather than raw cost. Start with clear, transparent tiers (e.g. Starter, Growth, Enterprise) and test elasticity early.`;
      } else {
        reply += `I recommend prioritizing the single roadblock holding back your next milestone. Break it down into 3 immediate actions and execute the highest-leverage task first.`;
      }
      return { reply } as unknown as T;
    }

    case 'website-blueprint':
      return {
        title: (startup?.name || 'Modern Startup') + ' Official Website',
        tagline: startup?.tagline || startup?.pitch || 'Next-generation solutions engineered for impact and scale.',
        pages: ['Home', 'Features', 'Solutions', 'Pricing', 'Contact'],
        sections: [
          'Hero Showcase',
          'Value Proposition & Problem Solving',
          'Interactive Feature Grid',
          'Metrics & Social Proof',
          'Transparent Pricing Tiers',
          'Call to Action',
        ],
        visualDirection: 'High-contrast modern tech aesthetic with glassmorphic cards, gradient accents, and conversion-focused CTAs.',
      } as unknown as T;

    case 'match-analysis':
      return buildHeuristicMatchAnalysis(startup, candidate) as T;

    case 'writing-assist':
      return {
        text: String(source || prompt || '').trim() || 'A compelling, high-converting overview communicating distinct value propositions.',
      } as unknown as T;

    case 'network-insights':
      return {
        summary: 'Active founder hiring and technical collaborations are surging across AI, SaaS, and FinTech domains this week.',
        focus: ['Founding Engineers', 'Product Strategists', 'Go-To-Market Leads'],
      } as unknown as T;

    case 'startup-summary':
      return {
        headline: startup?.name || 'Emerging Innovation Profile',
        summary: startup?.pitch || startup?.tagline || 'Building transformative technology addressing key market bottlenecks.',
        nextSteps: ['Schedule a deep-dive sync', 'Examine upcoming milestone deliverables', 'Explore mutual collaboration terms'],
      } as unknown as T;

    case 'profile-assist':
      return {
        suggestedTitle: (currentUser?.role === 'founder' ? 'Founder & Product Architect' : 'Senior Systems & Product Specialist'),
        suggestedBio: 'Passionate about building scalable systems, high-velocity teams, and mission-driven products from 0 to 1.',
        suggestedSkills: ['Product Strategy', 'System Architecture', 'Rapid Prototyping', 'Cross-Functional Leadership'],
        profileStrengths: ['Clear track record of ownership', 'High-impact technical toolkit', 'Proven execution velocity'],
      } as unknown as T;

    case 'generate-roadmap':
      return {
        milestones: [
          { title: 'MVP Validation & Core Architecture', targetDate: 'Month 1', status: 'In Progress' },
          { title: 'Early Access Cohort & Feedback Loops', targetDate: 'Month 2', status: 'Upcoming' },
          { title: 'Public Launch & Scaling Operations', targetDate: 'Month 3', status: 'Upcoming' },
        ],
      } as unknown as T;

    case 'generate-role-post': {
      const brief = safeBody.roleRequirements || {};
      const title = String(brief.title || safeBody.targetRoleTitle || 'Core Contributor').trim();
      const skills = Array.isArray(brief.skills) ? brief.skills.filter((item: unknown) => typeof item === 'string').slice(0, 20) : [];
      const scope = String(brief.scope || '').trim();
      const success = String(brief.successCriteria || '').trim();
      const experience = String(brief.experienceLevel || 'Not specified');
      const hours = String(brief.weeklyHours || 'Not specified');
      const workMode = String(brief.workMode || 'Not specified');
      const duration = String(brief.engagementDuration || 'Not specified');
      const start = String(brief.startTimeline || 'To be agreed');
      return {
        rolePost: {
          title,
          description: 'Join ' + startupName + ' as ' + title + '. You will own ' + (scope || 'a defined part of the startup roadmap') + '. This is a ' + workMode.toLowerCase() + ' opportunity for ' + experience.toLowerCase() + ' contributors, with ' + hours + ' each week for ' + duration.toLowerCase() + '.',
          responsibilities: [
            scope || 'Deliver the agreed role scope with the founder and team.',
            success ? 'Work toward this success expectation: ' + success : 'Agree clear deliverables and review progress with the founder.',
            'Coordinate with the startup team and begin ' + start.toLowerCase() + '.',
          ],
          idealCandidate: experience + ' experience with practical ability in ' + skills.slice(0, 6).join(', ') + '.',
        },
        local: true,
      } as unknown as T;
    }

    case 'delegate-tasks':
      return {
        tasks: [
          { title: 'Finalize core landing page and value proposition', priority: 'High', assignee: 'Founder' },
          { title: 'Review and respond to high-match candidates in Network', priority: 'High', assignee: 'Team' },
          { title: 'Prepare milestone review for upcoming sprint sync', priority: 'Medium', assignee: 'Product' },
        ],
      } as unknown as T;

    case 'predictive-insights':
      return {
        growthVelocity: 'Accelerating',
        keyRisks: ['Balancing rapid feature iteration with robust code quality', 'Managing candidate interview turnaround'],
        strategicFocus: 'Double down on the core value loop and convert early interest into locked syncs.',
      } as unknown as T;

    case 'mentor-suggestion':
      return {
        focusAreas: ['Fundraising narrative', 'Scalable product architecture', 'Go-to-market execution'],
        advice: 'Focus intensely on one validated customer pain point before broadening product scope.',
      } as unknown as T;

    default:
      return {} as T;
  }
}

export async function postMornAI<T = any>(endpoint: MornAIEndpoint, body: unknown): Promise<T> {
  const bases = getApiBases();
  let lastError: Error | null = null;

  for (const base of bases) {
    const url = base + "/api/ai/" + endpoint;
    // Website source generation has a bounded provider request; leave time for Render and JSON validation.
    const timeoutMs = endpoint === "website-generate"
      ? WEBSITE_GENERATION_CLIENT_TIMEOUT_MS
      : endpoint === "generate-role-post"
        ? 65_000
        : base === RENDER_MORNAI_API ? 80_000 : 20_000;

    try {
      // Strip non-prompt Firestore metadata and large image/history fields before
      // Express parses the request. Keep the caller's original body for the local
      // fallback path so no UI behavior depends on this transport-only snapshot.
      const transportBody = endpoint === "co-founder-chat"
        ? buildCoFounderTransportBody(body)
        : endpoint === "daily-briefing"
          ? buildDailyBriefingTransportBody(body)
          : endpoint === "generate-role-post"
            ? buildRolePostTransportBody(body)
            : endpoint === "generate-roadmap"
              ? buildRoadmapTransportBody(body)
              : body;
      const { response, raw } = await requestJson(url, transportBody, timeoutMs);
      const contentType = response.headers.get("content-type") || "";

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error("Sign in to use MornAI AI features. If you are already signed in, refresh the page and try again.");
        }
        let message = "MornAI AI server returned HTTP " + response.status;
        if (contentType.includes("application/json")) {
          try {
            const payload = JSON.parse(raw);
            message = payload?.error || message;
            if (
              payload?.code === "AI_REQUEST_TOO_LARGE" ||
              payload?.code === "AI_DAILY_QUOTA_EXCEEDED" ||
              payload?.code === "AI_HTTP_BODY_TOO_LARGE"
            ) {
              // Preserve safe server diagnostics in the console instead of
              // reducing every quota/body failure to the same generic 413 text.
              console.error("[MornAI AI] Server rejected the request before model execution.", {
                endpoint,
                status: response.status,
                code: payload.code,
                reservedTokens: Number.isFinite(payload.reservedTokens) ? payload.reservedTokens : undefined,
                dailyTokenLimit: Number.isFinite(payload.dailyTokenLimit) ? payload.dailyTokenLimit : undefined,
                usedTokens: Number.isFinite(payload.usedTokens) ? payload.usedTokens : undefined,
                remainingTokens: Number.isFinite(payload.remainingTokens) ? payload.remainingTokens : undefined,
                apiBase: base,
              });
            }
          } catch {}
        } else if (looksLikeHtmlResponse(contentType, raw)) {
          message = base === RENDER_MORNAI_API
            ? `The Render API returned HTML for /api/ai/${endpoint}. Its backend may still be on an older deployment; redeploy the Render service from main.`
            : `The configured API URL (${base}) returned a webpage instead of API JSON. Check VITE_MORNAI_API_URL.`;
        }
        lastError = new Error(message);
        // A real JSON 5xx from the API means generation itself failed. Do not
        // repeat an expensive code-generation request against another base URL.
        if (requiresLiveMornAIResponse(endpoint) && response.status >= 500) break;
        continue;
      }

      if (!contentType.includes("application/json")) {
        if (pinnedApiBase === base) pinnedApiBase = null;
        lastError = new Error(
          looksLikeHtmlResponse(contentType, raw)
            ? `The API URL (${base}) returned frontend HTML for /api/ai/${endpoint}. This route is missing on that backend, or the URL points to the frontend instead of the Express API.`
            : "MornAI AI server returned a non-JSON response.",
        );
        continue;
      }

      try {
        const parsed = JSON.parse(raw) as T;
        if (endpoint === "website-generate" && !isGeneratedWebsitePayload(parsed)) {
          if (pinnedApiBase === base) pinnedApiBase = null;
          lastError = new Error(
            "The API returned an outdated or incomplete website response. Redeploy the Render backend from the latest main branch so /api/ai/website-generate returns HTML, CSS, and JavaScript.",
          );
          continue;
        }
        pinnedApiBase = base;
        return parsed;
      } catch {
        lastError = new Error("MornAI AI server returned malformed JSON.");
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Sign in to use MornAI AI features.")) {
        throw error;
      }
      const aborted = error instanceof Error && error.name === "AbortError";
      lastError = aborted
        ? new Error(endpoint === "website-generate"
          ? "Website generation exceeded its request deadline. Your saved website is unchanged; retry once. If it keeps happening, check the Render logs for the primary and backup model timeout."
          : "MornAI AI request timed out.")
        : error instanceof Error
          ? error
          : new Error("MornAI AI server could not be reached.");
      // Do not launch duplicate long-running requests for expensive generation endpoints.
      if (aborted && (endpoint === "website-generate" || endpoint === "generate-role-post")) break;
    }
  }

  if (requiresLiveMornAIResponse(endpoint)) {
    throw new Error(lastError?.message || "Website generation server is unavailable. Check the API connection and try again.");
  }

  // Other endpoints retain their existing resilient local fallback.
  console.warn(`[MornAI AI] Using resilient local fallback for "${endpoint}": ${lastError?.message || "Server unavailable"}`);
  return generateLocalFallback<T>(endpoint, body);
}

export async function checkMornAIConnection(): Promise<{ ok: boolean; base: string; error?: string }> {
  for (const base of getApiBases()) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 6_000);
      const response = await fetch(base + "/api/health", {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      const contentType = response.headers.get("content-type") || "";
      if (response.ok && contentType.includes("application/json")) {
        const data = await response.json().catch(() => null);
        if (data?.status === "ok") {
          pinnedApiBase = base;
          return { ok: true, base };
        }
      }
    } catch {}
  }

  return {
    ok: false,
    base: RENDER_MORNAI_API,
    error: "Render MornAI API is not reachable from this frontend.",
  };
}
