import { Appointment, ConnectionRequest, Startup, User } from '../types';

export interface MornaiNotification {
  id: string;
  type: 'match' | 'message' | 'progress' | 'opportunity' | 'appointment' | 'connection';
  title: string;
  description: string;
  timestamp: number;
  action: string;
  startupId?: string;
}

export interface MornaiPreferences {
  lastVisitedAt?: number;
  savedTalentIds?: string[];
  savedStartupIds?: string[];
  followedStartupIds?: string[];
  readNotificationIds?: string[];
  dailyFocus?: string;
  dailyStreak?: number;
  lastActiveDate?: string;
  dailyActionsCompleted?: number;
  dailyTaskDate?: string;
  dailyTaskIds?: string[];
  completedDailyTaskIds?: string[];
  lastStreakDate?: string;
}

export type DailyTaskAction = 'workspace' | 'network' | 'messages' | 'ai' | 'appointments' | 'profile';

export interface DailyTask {
  id: DailyTaskAction;
  title: string;
  description: string;
}

export const normalizePreferences = (raw: unknown): MornaiPreferences => {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    lastVisitedAt: typeof value.lastVisitedAt === 'number' ? value.lastVisitedAt : undefined,
    savedTalentIds: Array.isArray(value.savedTalentIds) ? value.savedTalentIds.filter((id): id is string => typeof id === 'string') : [],
    savedStartupIds: Array.isArray(value.savedStartupIds) ? value.savedStartupIds.filter((id): id is string => typeof id === 'string') : [],
    followedStartupIds: Array.isArray(value.followedStartupIds) ? value.followedStartupIds.filter((id): id is string => typeof id === 'string') : [],
    readNotificationIds: Array.isArray(value.readNotificationIds) ? value.readNotificationIds.filter((id): id is string => typeof id === 'string') : [],
    dailyFocus: typeof value.dailyFocus === 'string' ? value.dailyFocus : undefined,
    dailyStreak: typeof value.dailyStreak === 'number' ? value.dailyStreak : 0,
    lastActiveDate: typeof value.lastActiveDate === 'string' ? value.lastActiveDate : undefined,
    dailyActionsCompleted: typeof value.dailyActionsCompleted === 'number' ? value.dailyActionsCompleted : 0,
    dailyTaskDate: typeof value.dailyTaskDate === 'string' ? value.dailyTaskDate : undefined,
    dailyTaskIds: Array.isArray(value.dailyTaskIds) ? value.dailyTaskIds.filter((id): id is string => typeof id === 'string') : [],
    completedDailyTaskIds: Array.isArray(value.completedDailyTaskIds) ? value.completedDailyTaskIds.filter((id): id is string => typeof id === 'string') : [],
    lastStreakDate: typeof value.lastStreakDate === 'string' ? value.lastStreakDate : undefined,
  };
};

const dateToTimestamp = (date?: string) => {
  if (!date) return Date.now();
  const parsed = new Date(date.includes('T') ? date : `${date}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? Date.now() : parsed.getTime();
};

export const scoreTalentForStartup = (talent: User, startup?: Startup | null) => {
  if (!startup) return 72;
  const skills = (talent.skills || []).map((skill) => skill.toLowerCase());
  const stack = (startup.techStack || []).map((skill) => skill.toLowerCase());
  const required = (startup.openRoles || []).flatMap((role) => role.status === 'open' ? role.skills : []).map((skill) => skill.toLowerCase());
  const matched = Array.from(new Set([...stack, ...required])).filter((skill) => skills.some((item) => item === skill || item.includes(skill) || skill.includes(item)));
  const skillScore = Math.min(45, matched.length * 7);
  const reputationScore = Math.min(25, Math.round((talent.reputationScore || 80) * 0.25));
  const activityScore = Math.min(20, Math.round((talent.completedMilestones || 0) * 0.7));
  return Math.min(98, Math.max(60, 55 + skillScore + reputationScore + activityScore));
};

export const scoreStartupForTalent = (startup: Startup, talent: User) => {
  const skills = (talent.skills || []).map((skill) => skill.toLowerCase());
  const roleSkills = (startup.openRoles || [])
    .filter((role) => role.status === 'open')
    .flatMap((role) => role.skills)
    .map((skill) => skill.toLowerCase());
  const matched = Array.from(new Set(roleSkills)).filter((skill) =>
    skills.some((item) => item === skill || item.includes(skill) || skill.includes(item))
  );
  const score = 68 + Math.min(25, matched.length * 7) + (startup.verified ? 4 : 0) + Math.min(3, startup.openRoles.length);
  return Math.min(98, score);
};

export const buildMornaiNotifications = (
  user: User,
  startups: Startup[],
  appointments: Appointment[],
  connections: ConnectionRequest[] = [],
  followedStartupIds: string[] = [],
  now = Date.now(),
): MornaiNotification[] => {
  const items: MornaiNotification[] = [];

  if (user.role === 'founder') {
    const owned = startups.filter((startup) => startup.founderId === user.id);
    owned.forEach((startup) => {
      startup.openRoles.filter((role) => role.status === 'open').forEach((role) => {
        const ts = dateToTimestamp(role.postedDate);
        items.push({
          id: `role-${role.id}`,
          type: 'opportunity',
          title: `${role.title} is still open`,
          description: `${role.applicantCount || 0} applicants or interested builders are attached to this opportunity.`,
          timestamp: ts,
          action: 'Review role',
          startupId: startup.id,
        });
      });
      const unfinished = startup.tasks.filter((task) => task.status !== 'done');
      if (unfinished.length) {
        items.push({
          id: `tasks-${startup.id}`,
          type: 'progress',
          title: `${unfinished.length} execution item${unfinished.length === 1 ? '' : 's'} need attention`,
          description: `Your startup still has work moving through the current roadmap.`,
          timestamp: now - 60_000,
          action: 'Open workspace',
          startupId: startup.id,
        });
      }
    });
  } else {
    startups
      .filter((startup) => startup.openRoles.some((role) => role.status === 'open'))
      .sort((a, b) => scoreStartupForTalent(b, user) - scoreStartupForTalent(a, user))
      .slice(0, 8)
      .forEach((startup) => {
        const score = scoreStartupForTalent(startup, user);
        items.push({
          id: `match-${startup.id}`,
          type: 'match',
          title: `${startup.name} matches your profile`,
          description: `${score}% fit with ${startup.openRoles.filter((role) => role.status === 'open').length} open opportunity${startup.openRoles.filter((role) => role.status === 'open').length === 1 ? '' : 'ies'}.`,
          timestamp: now - 45_000,
          action: 'Explore startup',
          startupId: startup.id,
        });
      });
  }

  connections.forEach((connection) => {
    const isIncoming = connection.toUserId === user.id;
    const isOutgoing = connection.fromUserId === user.id;

    if (!isIncoming && !isOutgoing) return;

    if (connection.status === 'pending') {
      if (isIncoming) {
        items.push({
          id: `connection-${connection.id}-pending-incoming`,
          type: 'connection',
          title: `${connection.fromName} wants to connect`,
          description: connection.startupName
            ? `${connection.fromName} reached out around ${connection.startupName}.`
            : 'A MornAI member wants to add you to their network.',
          timestamp: connection.createdAtClient || now,
          action: 'Review connection',
          startupId: connection.startupId,
        });
      }

      if (isOutgoing) {
        items.push({
          id: `connection-${connection.id}-pending-outgoing`,
          type: 'connection',
          title: `Connection request sent to ${connection.toName}`,
          description: connection.startupName
            ? `Your request around ${connection.startupName} is waiting for a response.`
            : 'Your connection request is waiting for a response.',
          timestamp: connection.createdAtClient || now,
          action: 'View connections',
          startupId: connection.startupId,
        });
      }
    }

    if (connection.status === 'accepted') {
      const otherName = isIncoming ? connection.fromName : connection.toName;
      items.push({
        id: `connection-${connection.id}-accepted`,
        type: 'connection',
        title: `You are now connected with ${otherName}`,
        description: connection.startupName
          ? `You are connected around ${connection.startupName}. You can continue the conversation from your network.`
          : 'You can now continue building the relationship from your MornAI network.',
        timestamp: connection.updatedAtClient || connection.createdAtClient || now,
        action: 'View connections',
        startupId: connection.startupId,
      });
    }
  });

  startups
    .filter((startup) => followedStartupIds.includes(startup.id))
    .forEach((startup) => {
      const freshRole = startup.openRoles.find((role) => role.status === 'open' && dateToTimestamp(role.postedDate) > now - 7 * 86400000);
      if (freshRole) {
        items.push({
          id: `followed-role-${startup.id}-${freshRole.id}`,
          type: 'opportunity',
          title: `New work at ${startup.name}`,
          description: `${freshRole.title} is open and matches a startup you're following.`,
          timestamp: dateToTimestamp(freshRole.postedDate),
          action: 'View opportunity',
          startupId: startup.id,
        });
      }
    });

  appointments
    .filter((appointment) => appointment.status === 'pending' || appointment.status === 'confirmed')
    .forEach((appointment) => {
      items.push({
        id: `appointment-${appointment.id}`,
        type: 'appointment',
        title: appointment.status === 'pending' ? 'A founder sync needs attention' : 'You have a founder sync coming up',
        description: `${appointment.startupName} • ${appointment.roleTitle} • ${appointment.date}`,
        timestamp: dateToTimestamp(appointment.date),
        action: 'Open sync',
        startupId: appointment.startupId,
      });
    });

  return items
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 24);
};

export const formatRelativeDate = (timestamp?: number) => {
  if (!timestamp) return 'recently';
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export const dateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const dailyTaskCatalog: Record<User['role'], Array<{
  id: DailyTaskAction;
  titles: string[];
  descriptions: string[];
}>> = {
  founder: [
    {
      id: 'workspace',
      titles: ['Review startup execution', 'Check your current sprint', 'Inspect team progress'],
      descriptions: ['Open your workspace and review the roadmap, open roles, or team progress.', 'Check the next milestone and identify anything blocking delivery.', 'Review the work moving across your startup today.'],
    },
    {
      id: 'network',
      titles: ['Find one useful contributor', 'Review your best-fit people', 'Strengthen your startup network'],
      descriptions: ['Open the people network and inspect contributors who fit your startup.', 'Review a few high-fit profiles before your next hiring decision.', 'Look for one person who could remove a current bottleneck.'],
    },
    {
      id: 'messages',
      titles: ['Continue a founder conversation', 'Clear one important conversation', 'Reconnect with your network'],
      descriptions: ['Open your inbox and continue a useful startup conversation.', 'Review your active messages and reply where a decision is waiting.', 'Continue one conversation that could move a collaboration forward.'],
    },
    {
      id: 'ai',
      titles: ['Pressure-test a startup decision', 'Ask MornAI for a sharper next step', 'Challenge your current strategy'],
      descriptions: ['Open AI Co-Founder and examine one decision in your startup context.', 'Use MornAI to turn a current bottleneck into a concrete next action.', 'Ask AI Co-Founder to challenge one assumption behind your plan.'],
    },
    {
      id: 'appointments',
      titles: ['Review your founder syncs', 'Check upcoming conversations', 'Keep your meetings moving'],
      descriptions: ['Open appointments and review pending or upcoming founder syncs.', 'Check whether any meeting request needs a response.', 'Review your next conversations and prepare for the most important one.'],
    },
    {
      id: 'profile',
      titles: ['Review your founder profile', 'Check your public startup identity', 'Strengthen your founder presence'],
      descriptions: ['Open your profile and check that your founder details are current.', 'Review how your experience and startup story appear to contributors.', 'Check your public profile for one detail that needs an update.'],
    },
  ],
  employee: [
    {
      id: 'workspace',
      titles: ['Review your active work', 'Check your contribution workspace', 'Plan your next deliverable'],
      descriptions: ['Open your workspace and review the work connected to your startup.', 'Check your active contribution and the next deliverable.', 'Review your current work so the next step is clear.'],
    },
    {
      id: 'network',
      titles: ['Explore one strong opportunity', 'Review your best-fit startups', 'Find a team worth approaching'],
      descriptions: ['Open the network and inspect opportunities that match your skills.', 'Review startup teams where your experience could be useful.', 'Explore one high-fit opportunity before reaching out.'],
    },
    {
      id: 'messages',
      titles: ['Continue a founder conversation', 'Reply to one useful message', 'Reconnect with a startup team'],
      descriptions: ['Open your inbox and continue a useful founder conversation.', 'Review your active messages and reply where a decision is waiting.', 'Continue one conversation that could move a collaboration forward.'],
    },
    {
      id: 'ai',
      titles: ['Plan your next contribution with AI', 'Ask MornAI how to improve your fit', 'Turn a work goal into next steps'],
      descriptions: ['Open MornAI and map one practical step for your next contribution.', 'Use MornAI to sharpen how you approach a startup opportunity.', 'Ask MornAI to break one professional goal into a concrete next action.'],
    },
    {
      id: 'appointments',
      titles: ['Review your founder syncs', 'Check upcoming conversations', 'Prepare for your next meeting'],
      descriptions: ['Open appointments and review pending or upcoming founder syncs.', 'Check whether any meeting request needs a response.', 'Review your next founder conversation and prepare one useful question.'],
    },
    {
      id: 'profile',
      titles: ['Review your skills profile', 'Check your proof of work', 'Strengthen your contributor profile'],
      descriptions: ['Open your profile and check that your skills and experience are current.', 'Review your public profile for one missing proof point.', 'Check whether your availability and skills reflect the work you want.'],
    },
  ],
};

const hashDailySeed = (value: string) => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

export const buildDailyTasks = (
  userId: string,
  role: User['role'],
  date: string,
  previousTaskIds: string[] = [],
): DailyTask[] => {
  const catalog = dailyTaskCatalog[role] || dailyTaskCatalog.employee;
  const workspaceTask = catalog.find((task) => task.id === 'workspace');
  if (!workspaceTask) return [];

  // A seeded shuffle makes today's two rotating missions stable for this user,
  // while changing the combination across users and calendar days.
  const candidates = catalog.filter((task) => task.id !== 'workspace');
  let seed = hashDailySeed(`${userId}|${date}`);
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const target = seed % (index + 1);
    [candidates[index], candidates[target]] = [candidates[target], candidates[index]];
  }

  const selected = [workspaceTask, ...candidates.slice(0, 2)];
  const previousRotatingIds = previousTaskIds.filter((id) => id !== 'workspace').sort();
  const selectedRotatingIds = selected.slice(1).map((task) => task.id).sort();
  const repeatedSet = previousRotatingIds.length === 2
    && previousRotatingIds[0] === selectedRotatingIds[0]
    && previousRotatingIds[1] === selectedRotatingIds[1];

  if (repeatedSet) {
    const replacement = candidates.find((task) =>
      !selected.some((chosen) => chosen.id === task.id)
      && !previousRotatingIds.includes(task.id),
    );
    if (replacement) selected[2] = replacement;
  }

  return selected.map((task) => {
    const titleIndex = hashDailySeed(`${userId}|${date}|${task.id}|title`) % task.titles.length;
    const descriptionIndex = hashDailySeed(`${userId}|${date}|${task.id}|description`) % task.descriptions.length;
    return {
      id: task.id,
      title: task.titles[titleIndex],
      description: task.descriptions[descriptionIndex],
    };
  });
};

export const ensureDailyTasks = (
  preferences: MornaiPreferences,
  userId: string,
  role: User['role'],
  date: string,
): MornaiPreferences => {
  const validIds = (preferences.dailyTaskIds || []).filter((id): id is DailyTaskAction =>
    dailyTaskCatalog[role].some((task) => task.id === id),
  );
  if (preferences.dailyTaskDate === date && validIds.length === 3 && new Set(validIds).size === 3) {
    return preferences;
  }

  const tasks = buildDailyTasks(userId, role, date, preferences.dailyTaskIds || []);
  return {
    ...preferences,
    dailyTaskDate: date,
    dailyTaskIds: tasks.map((task) => task.id),
    completedDailyTaskIds: [],
    dailyActionsCompleted: 0,
  };
};

export const getDailyTasks = (
  preferences: MornaiPreferences,
  userId: string,
  role: User['role'],
  date: string,
): DailyTask[] => {
  const ready = ensureDailyTasks(preferences, userId, role, date);
  const catalog = dailyTaskCatalog[role] || dailyTaskCatalog.employee;
  const byId = new Map(catalog.map((task) => {
    const titleIndex = hashDailySeed(`${userId}|${date}|${task.id}|title`) % task.titles.length;
    const descriptionIndex = hashDailySeed(`${userId}|${date}|${task.id}|description`) % task.descriptions.length;
    return [task.id, {
      id: task.id,
      title: task.titles[titleIndex],
      description: task.descriptions[descriptionIndex],
    } as DailyTask];
  }));
  return (ready.dailyTaskIds || [])
    .map((id) => byId.get(id as DailyTaskAction))
    .filter((task): task is DailyTask => Boolean(task));
};

const previousDateKey = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return dateKey(new Date(year, month - 1, day - 1, 12, 0, 0));
};

export const completeDailyTaskState = (
  preferences: MornaiPreferences,
  action: DailyTaskAction,
  date: string,
): MornaiPreferences => {
  if (preferences.dailyTaskDate !== date || !(preferences.dailyTaskIds || []).includes(action)) {
    return preferences;
  }

  const completed = preferences.completedDailyTaskIds || [];
  if (completed.includes(action)) return preferences;

  const nextCompleted = [...completed, action];
  const allDone = nextCompleted.length >= (preferences.dailyTaskIds || []).length;
  let dailyStreak = preferences.dailyStreak || 0;
  let lastStreakDate = preferences.lastStreakDate;

  if (allDone && lastStreakDate !== date) {
    dailyStreak = lastStreakDate === previousDateKey(date) ? dailyStreak + 1 : 1;
    lastStreakDate = date;
  }

  return {
    ...preferences,
    completedDailyTaskIds: nextCompleted,
    dailyActionsCompleted: nextCompleted.length,
    dailyStreak,
    lastStreakDate,
  };
};

export const nextDailyState = (preferences: MornaiPreferences) => {
  const today = dateKey();
  if (preferences.lastActiveDate === today) return preferences;

  // A visit records activity only. A streak is earned by completing all three
  // assigned missions, not by merely opening the app or clicking a dashboard tile.
  return {
    ...preferences,
    lastActiveDate: today,
  };
};
