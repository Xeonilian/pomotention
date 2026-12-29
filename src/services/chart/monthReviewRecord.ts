// monthReviewRecord.ts — 月回顾隐藏行的查找、稳定 id 新建、同月多余条收口
// 查找：有稳定 id 的未删条优先，否则取未删条里 id 最小的
// 收口：正文 lastModified 更新的写回留下的那条，其余 Activity/Task 软删

import type { Activity } from "@/core/types/Activity";
import type { Task } from "@/core/types/Task";
import {
  isMonthReviewActivity,
  monthReviewStableId,
  monthReviewTitle,
  parseMonthReviewTitle,
} from "@/core/monthReview";
import { useDataStore } from "@/stores/useDataStore";
import { taskService } from "@/services/task/taskService";

function liveReviewsForMonth(monthKey: string): Activity[] {
  const title = monthReviewTitle(monthKey);
  return useDataStore().activityList.filter((a) => !a.deleted && a.title === title);
}

function taskOf(act: Activity): Task | undefined {
  const dataStore = useDataStore();
  if (act.taskId != null) return dataStore.taskById.get(act.taskId);
  return dataStore.taskByActivityId.get(act.id);
}

/** 该月留下的那条：稳定 id 优先，否则未删条里 id 最小 */
export function findMonthReviewActivity(monthKey: string): Activity | undefined {
  const live = liveReviewsForMonth(monthKey);
  if (!live.length) return undefined;
  const stableId = monthReviewStableId(monthKey);
  if (stableId != null) {
    const stable = live.find((a) => a.id === stableId);
    if (stable) return stable;
  }
  return live.reduce((best, cur) => (cur.id < best.id ? cur : best));
}

export function readMonthReviewMarkdown(monthKey: string): string | null {
  const act = findMonthReviewActivity(monthKey);
  if (!act) return null;
  return taskOf(act)?.description ?? null;
}

function markDeleted(act: Activity, now: number): void {
  act.deleted = true;
  act.synced = false;
  act.lastModified = now;
  const task = taskOf(act);
  if (task && !task.deleted) {
    task.deleted = true;
    task.synced = false;
    task.lastModified = now;
  }
}

function ensureKeeperTask(act: Activity, monthKey: string, now: number): Task {
  const existing = taskOf(act);
  if (existing && !existing.deleted) return existing;
  const dataStore = useDataStore();
  const stableId = monthReviewStableId(monthKey);
  const task = taskService.createTaskFromActivity(act.id, act.title);
  // 稳定 id 行的 Task 与 Activity 同号；旧随机 id 行仍用新建时间戳
  if (stableId != null && act.id === stableId && !dataStore.taskById.has(stableId)) {
    task.id = stableId;
  }
  task.lastModified = now;
  dataStore.taskList = [...dataStore.taskList, task];
  act.taskId = task.id;
  return task;
}

/** 同月多条时收成一条；有改动返回 true */
export function collapseMonthReview(monthKey: string): boolean {
  const live = liveReviewsForMonth(monthKey);
  if (live.length <= 1) return false;

  const keeper = findMonthReviewActivity(monthKey);
  if (!keeper) return false;

  const now = Date.now();
  let newestTask: Task | undefined;
  for (const act of live) {
    const task = taskOf(act);
    if (!task || task.deleted) continue;
    if (!newestTask || task.lastModified > newestTask.lastModified) newestTask = task;
  }

  const keeperTask = ensureKeeperTask(keeper, monthKey, now);
  if (newestTask && newestTask.id !== keeperTask.id) {
    keeperTask.description = newestTask.description;
    keeperTask.synced = false;
    keeperTask.lastModified = newestTask.lastModified;
    keeper.synced = false;
    keeper.lastModified = now;
  }

  for (const act of live) {
    if (act.id !== keeper.id) markDeleted(act, now);
  }
  useDataStore().saveAllDebounced();
  return true;
}

/** 扫全部未删月回顾标题，把同月多余条收掉 */
export function collapseAllMonthReviews(): boolean {
  const keys = new Set<string>();
  for (const act of useDataStore().activityList) {
    if (act.deleted || !isMonthReviewActivity(act)) continue;
    const key = parseMonthReviewTitle(act.title);
    if (key) keys.add(key);
  }
  let changed = false;
  for (const key of keys) {
    if (collapseMonthReview(key)) changed = true;
  }
  return changed;
}

function reviveOrCreateStable(monthKey: string, markdown: string, now: number): void {
  const dataStore = useDataStore();
  const title = monthReviewTitle(monthKey);
  const stableId = monthReviewStableId(monthKey);
  const id =
    stableId != null && !dataStore.activityById.has(stableId)
      ? stableId
      : Date.now();

  const buried = stableId != null ? dataStore.activityById.get(stableId) : undefined;
  if (buried?.deleted && isMonthReviewActivity(buried)) {
    buried.deleted = false;
    buried.title = title;
    buried.class = "T";
    buried.status = "done";
    buried.parentId = null;
    buried.synced = false;
    buried.lastModified = now;
    const task = ensureKeeperTask(buried, monthKey, now);
    task.deleted = false;
    task.description = markdown;
    task.synced = false;
    task.lastModified = now;
    return;
  }

  const activity: Activity = {
    id,
    class: "T",
    title,
    status: "done",
    parentId: null,
    synced: false,
    deleted: false,
    lastModified: now,
  };
  dataStore.activityList.push(activity);
  const task = taskService.createTaskFromActivity(activity.id, activity.title);
  if (id === stableId && !dataStore.taskById.has(id)) task.id = id;
  task.description = markdown;
  task.lastModified = now;
  dataStore.taskList = [...dataStore.taskList, task];
  activity.taskId = task.id;
}

/** 无则建隐藏 T 类回顾；有则只改正文。写前先收口同月多余条。 */
export function saveMonthReviewMarkdown(monthKey: string, markdown: string): void {
  const dataStore = useDataStore();
  collapseMonthReview(monthKey);
  const now = Date.now();
  const existing = findMonthReviewActivity(monthKey);
  if (existing) {
    const task = ensureKeeperTask(existing, monthKey, now);
    task.description = markdown;
    task.synced = false;
    task.lastModified = now;
    existing.synced = false;
    existing.lastModified = now;
    dataStore.saveAllDebounced();
    return;
  }
  reviveOrCreateStable(monthKey, markdown, now);
  dataStore.saveAllDebounced();
}
