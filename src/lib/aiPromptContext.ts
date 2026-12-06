import { buildCoFounderContext } from "./coFounderContext";

type DataRecord = Record<string, unknown>;

const asRecord = (value: unknown): DataRecord =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as DataRecord
    : {};

function pickFields(
  source: DataRecord,
  fields: string[],
  maxLength = 350,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const field of fields) {
    const value = source[field];
    if (typeof value === "string") {
      const clean = value.trim().slice(0, maxLength);
      if (clean) result[field] = clean;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      result[field] = value;
    } else if (typeof value === "boolean") {
      result[field] = value;
    }
  }
  return result;
}

function pickStringList(value: unknown, maxItems = 8, maxLength = 100): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .slice(0, maxItems)
        .map((item) => item.trim().slice(0, maxLength))
        .filter(Boolean)
    : [];
}

function compactList(
  value: unknown,
  maxItems: number,
  fields: string[],
  maxLength = 220,
): Record<string, string | number | boolean>[] {
  return Array.isArray(value)
    ? value.slice(0, maxItems).map((item) => pickFields(asRecord(item), fields, maxLength))
    : [];
}

/**
 * Reuse exactly the compact startup/profile snapshot and history limits used by
 * the Co-Founder prompt. Large Firestore-only fields are intentionally ignored.
 */
export function buildCoFounderRequestContext(bodyInput: unknown) {
  const body = asRecord(bodyInput);
  const message = String(body.message || body.userPrompt || "").trim().slice(0, 2500);
  const safeHistory = Array.isArray(body.chatHistory)
    ? body.chatHistory.slice(-4).map((entry) => {
        const item = asRecord(entry);
        return {
          sender: item.sender === "ai" ? "ai" as const : "user" as const,
          text: String(item.text || "").slice(-450),
        };
      })
    : [];

  return {
    context: buildCoFounderContext(asRecord(body.userProfile).role === "founder" ? body.startup : null, body.userProfile),
    message,
    safeHistory,
  };
}

/**
 * Keep the daily briefing grounded while excluding large profile images,
 * Firestore metadata, message documents, and unrelated nested records.
 */
export function buildDailyBriefingContext(bodyInput: unknown) {
  const body = asRecord(bodyInput);
  const user = asRecord(body.currentUser);
  const onboarding = asRecord(user.onboarding);
  const currentUser: Record<string, any> = {
    ...pickFields(user, [
      "name", "role", "title", "bio", "experienceLevel", "availability",
      "workStyle", "goal", "motivation", "desiredRole",
    ], 450),
    skills: pickStringList(user.skills, 12, 100),
    onboarding: pickFields(onboarding, [
      "goal", "startupStage", "industry", "availability", "workStyle",
      "experienceLevel", "motivation", "desiredRole", "focusAreas",
    ], 220),
  };

  const startups = Array.isArray(body.startups)
    ? body.startups.slice(0, 8).map((item) => {
        const startup = asRecord(item);
        return {
          ...pickFields(startup, [
            "name", "tagline", "industry", "stage", "pitch", "problem",
            "solution", "targetCustomer", "businessModel", "currentChallenges",
            "currentGoals", "tractionDetails",
          ], 500),
          techStack: pickStringList(startup.techStack, 10, 70),
          team: compactList(startup.members, 6, ["name", "role", "status"], 100),
          openRoles: compactList(startup.openRoles, 6, ["title", "status", "description"], 180),
          roadmap: compactList(startup.roadmap, 4, ["phase", "title", "status", "description"], 180),
          tasks: compactList(startup.tasks, 4, ["title", "status", "priority", "deadline"], 140),
        };
      })
    : [];

  const appointments = Array.isArray(body.appointments)
    ? body.appointments.slice(0, 8).map((item) => pickFields(asRecord(item), [
        "startupName", "founderName", "contributorName", "roleTitle", "status",
        "type", "date", "time", "scheduledAt", "startTime", "purpose",
      ], 180))
    : [];

  const connections = Array.isArray(body.connections)
    ? body.connections.slice(0, 12).map((item) => pickFields(asRecord(item), [
        "name", "title", "role", "status", "startupName", "company",
        "message", "reason", "createdAt",
      ], 180))
    : [];

  return { currentUser, startups, appointments, connections };
}
