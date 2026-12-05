import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyTasks,
  completeDailyTaskState,
  ensureDailyTasks,
  nextDailyState,
} from "../src/components/mornaiSignals";
import type { DailyTaskAction, MornaiPreferences } from "../src/components/mornaiSignals";

const missions = (
  userId: string,
  date: string,
  role: "founder" | "employee" = "founder",
  previousTaskIds: string[] = [],
) => buildDailyTasks(userId, role, date, previousTaskIds);

test("daily missions are stable per user and date, and always include workspace", () => {
  const first = missions("user-a", "2026-12-05");
  assert.equal(first.length, 3);
  assert.equal(first[0].id, "workspace");
  assert.deepEqual(missions("user-a", "2026-12-05"), first);
});

test("daily missions are personalized across users and rotate across dates", () => {
  const userA = missions("user-a", "2026-12-05");
  const userB = missions("user-b", "2026-12-05");
  const tomorrow = missions("user-a", "2026-12-06", "founder", userA.map((task) => task.id));

  assert.notDeepEqual(userA.map((task) => task.id), userB.map((task) => task.id));
  assert.notDeepEqual(userA.slice(1).map((task) => task.id).sort(), tomorrow.slice(1).map((task) => task.id).sort());
  assert.notDeepEqual(userA.map((task) => task.title), tomorrow.map((task) => task.title));
});

test("daily task state persists selected missions and ignores non-assigned actions", () => {
  const date = "2026-12-05";
  const assigned = ensureDailyTasks({}, "user-a", "founder", date);
  assert.equal(assigned.dailyTaskIds?.length, 3);
  assert.equal(new Set(assigned.dailyTaskIds).size, 3);

  const unassigned = (["workspace", "network", "messages", "ai", "appointments", "profile"] as DailyTaskAction[])
    .find((action) => !assigned.dailyTaskIds?.includes(action));
  assert.ok(unassigned);

  const ignored = completeDailyTaskState(assigned, unassigned!, date);
  assert.equal(ignored, assigned);
});

test("streak increments only after all three assigned tasks and only once per date", () => {
  const date = "2026-12-05";
  let state: MornaiPreferences = ensureDailyTasks({}, "user-a", "founder", date);

  for (const action of state.dailyTaskIds!.slice(0, 2) as DailyTaskAction[]) {
    state = completeDailyTaskState(state, action, date);
  }
  assert.equal(state.dailyActionsCompleted, 2);
  assert.equal(state.dailyStreak || 0, 0);

  const finalAction = state.dailyTaskIds![2] as DailyTaskAction;
  state = completeDailyTaskState(state, finalAction, date);
  assert.equal(state.dailyActionsCompleted, 3);
  assert.equal(state.dailyStreak, 1);
  assert.equal(state.lastStreakDate, date);

  const duplicate = completeDailyTaskState(state, finalAction, date);
  assert.equal(duplicate, state);

  const tomorrow = "2026-12-06";
  let nextDay: MornaiPreferences = ensureDailyTasks(state, "user-a", "founder", tomorrow);
  for (const action of nextDay.dailyTaskIds! as DailyTaskAction[]) {
    nextDay = completeDailyTaskState(nextDay, action, tomorrow);
  }
  assert.equal(nextDay.dailyStreak, 2);
});

test("a missed day resets the streak and a login alone never awards progress", () => {
  const date = "2026-12-05";
  let state: MornaiPreferences = ensureDailyTasks({}, "user-a", "employee", date);
  for (const action of state.dailyTaskIds! as DailyTaskAction[]) {
    state = completeDailyTaskState(state, action, date);
  }
  assert.equal(state.dailyStreak, 1);

  const afterGapDate = "2026-12-07";
  let afterGap: MornaiPreferences = ensureDailyTasks(state, "user-a", "employee", afterGapDate);
  for (const action of afterGap.dailyTaskIds!.slice(0, 2) as DailyTaskAction[]) {
    afterGap = completeDailyTaskState(afterGap, action, afterGapDate);
  }
  assert.equal(afterGap.dailyStreak, 1);

  const visited = nextDailyState({
    lastActiveDate: "2026-12-06",
    dailyStreak: 9,
    dailyActionsCompleted: 3,
  });
  assert.equal(visited.dailyStreak, 9);
});
