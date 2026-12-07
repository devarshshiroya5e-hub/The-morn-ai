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
    ? body.startups.slice(0, 3).map((item) => {
        const startup = asRecord(item);
        return {
          ...pickFields(startup, [
            "name", "tagline", "industry", "stage", "pitch", "problem",
            "solution", "targetCustomer", "businessModel", "currentChallenges",
            "currentGoals", "tractionDetails",
          ], 260),
          techStack: pickStringList(startup.techStack, 8, 60),
          team: compactList(startup.members ?? startup.team, 3, ["name", "role", "status"], 90),
          openRoles: compactList(startup.openRoles, 3, ["title", "status", "description"], 150),
          roadmap: compactList(startup.roadmap, 3, ["phase", "title", "status", "description"], 150),
          tasks: compactList(startup.tasks, 3, ["title", "status", "priority", "deadline"], 120),
        };
      })
    : [];

  const appointments = Array.isArray(body.appointments)
    ? body.appointments.slice(0, 4).map((item) => pickFields(asRecord(item), [
        "startupName", "founderName", "talentName", "roleTitle", "status",
        "type", "date", "time", "pitchMessage", "aiPreparationBrief",
      ], 140))
    : [];

  const connections = Array.isArray(body.connections)
    ? body.connections.slice(0, 6).map((item) => pickFields(asRecord(item), [
        "fromName", "toName", "roleTitle", "status", "startupName",
        "message", "reason", "createdAtClient",
      ], 140))
    : [];

  return { currentUser, startups, appointments, connections };
}

/**
 * Compact the client-to-server transport payload before Express parses it.
 * The server will still re-validate and rebuild the final prompt context.
 */
export function buildDailyBriefingTransportBody(bodyInput: unknown) {
  return buildDailyBriefingContext(bodyInput);
}

function compactTransportMember(value: unknown) {
  const member = asRecord(value);
  const profile = asRecord(member.profileDetails);
  return {
    ...pickFields(member, ["name", "role", "status", "joinedDate", "equityOrStipend"], 180),
    skills: pickStringList(member.skills, 16, 120),
    profileDetails: pickFields(profile, [
      "story", "goal", "startupName", "startupStage", "industry", "availability",
      "workStyle", "experienceLevel", "profileTitle", "contribution", "motivation",
      "problem", "targetCustomer", "traction", "previousWins", "desiredRole",
      "focusAreas", "achievements", "idealStartup", "region", "countryCode",
    ], 250),
  };
}

function compactTransportRole(value: unknown) {
  const role = asRecord(value);
  return {
    ...pickFields(role, [
      "title", "type", "equityRange", "stipendRange", "commitment", "description",
      "idealCandidate", "status",
    ], 550),
    skills: pickStringList(role.skills, 16, 100),
    responsibilities: pickStringList(role.responsibilities, 8, 220),
    partnership: pickFields(asRecord(role.partnership), [
      "mode", "label", "equityPercent", "currencyCode", "unit", "milestone",
      "period", "details", "expectation",
    ], 220),
  };
}

function compactTransportMilestone(value: unknown) {
  const milestone = asRecord(value);
  return {
    ...pickFields(milestone, [
      "phase", "title", "description", "duration", "kpiTarget", "status", "riskFactors",
    ], 550),
    talentNeeded: pickStringList(milestone.talentNeeded, 10, 100),
  };
}

function compactTransportTask(value: unknown) {
  const task = asRecord(value);
  return {
    ...pickFields(task, [
      "title", "priority", "status", "deadline", "description", "aiMentoringTip",
    ], 500),
    estimatedHours: typeof task.estimatedHours === "number" && Number.isFinite(task.estimatedHours)
      ? task.estimatedHours : undefined,
    actionItems: pickStringList(task.actionItems, 8, 220),
  };
}

/** Remove large non-prompt fields before sending Co-Founder context over HTTP. */
export function buildCoFounderTransportBody(bodyInput: unknown) {
  const body = asRecord(bodyInput);
  const startup = asRecord(body.startup);
  const user = asRecord(body.userProfile);
  const startupFields = [
    "founderId", "name", "tagline", "industry", "stage", "pitch", "website",
    "foundedYear", "founderName", "location", "problem", "solution",
    "targetCustomer", "businessModel", "tractionDetails", "competitiveAdvantage",
    "foundingStory", "vision", "currentChallenges", "currentGoals", "fundingRaised",
    "valuationUsd", "currencyCode", "investorReadinessScore", "growthVelocityScore",
    "verified",
  ];
  const userFields = [
    "id", "role", "name", "title", "bio", "hourlyRate", "equityPreference",
    "reputationScore", "completedMilestones",
  ];

  return {
    startup: {
      ...pickFields(startup, startupFields, 1_200),
      techStack: pickStringList(startup.techStack, 30, 120),
      members: Array.isArray(startup.members)
        ? startup.members.slice(0, 16).map(compactTransportMember) : [],
      openRoles: Array.isArray(startup.openRoles)
        ? startup.openRoles.slice(0, 18).map(compactTransportRole) : [],
      roadmap: Array.isArray(startup.roadmap)
        ? startup.roadmap.slice(0, 12).map(compactTransportMilestone) : [],
      tasks: Array.isArray(startup.tasks)
        ? startup.tasks.slice(0, 16).map(compactTransportTask) : [],
      historyLogs: Array.isArray(startup.historyLogs)
        ? startup.historyLogs.slice(-12).map((item) =>
            pickFields(asRecord(item), ["date", "type", "title", "description", "impact"], 500),
          ) : [],
    },
    userProfile: {
      ...pickFields(user, userFields, 1_200),
      skills: pickStringList(user.skills, 30, 120),
      onboarding: pickFields(asRecord(user.onboarding), [
        "story", "goal", "startupName", "startupStage", "industry", "availability",
        "workStyle", "experienceLevel", "profileTitle", "contribution", "motivation",
        "problem", "targetCustomer", "traction", "previousWins", "desiredRole",
        "focusAreas", "achievements", "idealStartup", "region", "countryCode",
      ], 350),
    },
    message: String(body.message || body.userPrompt || "").trim().slice(0, 2_500),
    chatHistory: Array.isArray(body.chatHistory)
      ? body.chatHistory.slice(-4).map((entry) => {
          const item = asRecord(entry);
          return {
            sender: item.sender === "ai" ? "ai" : "user",
            text: String(item.text || "").slice(-450),
          };
        })
      : [],
  };
}

/** Compact large startup documents before role generation and roadmap requests. */
export function buildRolePostTransportBody(bodyInput: unknown) {
  const body = asRecord(bodyInput);
  const startup = asRecord(body.startup);
  const requirements = asRecord(body.roleRequirements);
  const partnership = asRecord(body.partnership);
  return {
    targetRoleTitle: String(body.targetRoleTitle || requirements.title || "").trim().slice(0, 120),
    startup: pickFields(startup, [
      "name", "industry", "stage", "tagline", "pitch", "problem", "solution",
      "targetCustomer", "businessModel",
    ], 1_200),
    roleRequirements: {
      ...pickFields(requirements, [
        "title", "experienceLevel", "weeklyHours", "workMode", "engagementDuration",
        "startTimeline", "scope", "successCriteria",
      ], 2_000),
      skills: pickStringList(requirements.skills, 20, 120),
    },
    partnership: {
      ...pickFields(partnership, [
        "mode", "label", "currencyCode", "equityPercent", "shareSplit",
        "vestingSchedule", "milestone", "details",
      ], 800),
      amount: typeof partnership.amount === "number" && Number.isFinite(partnership.amount)
        ? partnership.amount : undefined,
    },
  };
}

export function buildRoadmapTransportBody(bodyInput: unknown) {
  const body = asRecord(bodyInput);
  const startup = asRecord(body.startup);
  return {
    startup: {
      ...pickFields(startup, [
        "name", "stage", "industry", "pitch", "tagline", "problem", "solution",
        "targetCustomer", "businessModel", "currentGoals", "currentChallenges",
      ], 1_200),
      historyLogs: Array.isArray(startup.historyLogs)
        ? startup.historyLogs.slice(-12).map((item) =>
            pickFields(asRecord(item), ["date", "type", "title", "description", "impact"], 500),
          ) : [],
      members: Array.isArray(startup.members)
        ? startup.members.slice(0, 16).map((item) => pickFields(asRecord(item), ["name", "role"], 120))
        : [],
    },
  };
}
